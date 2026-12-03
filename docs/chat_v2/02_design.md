# リアルタイムチャット V2 設計書（docs/chat_v2/02_design.md）

- 根拠：docs/chat_v2/01_requirements.md、V1 の docs/chat/03_design.md と src/apps/chat/

## DES-CHAT-V2-001 画面遷移と V1 との共存（REQ-001、012、016）
```
/chat/v2/ を開く
  ├─ sessionStorage に再入室トークンあり → 再入室を試す ─ 成功 → 会話画面
  │                                                     └ 失敗 → トークン削除 → 一覧
  └─ なし → 一覧（ルーム一覧＋作成フォーム）
一覧 ─ ルームを選ぶ → パスワード入力 → 入室成功 → 会話画面
会話画面 ─ 退出 → 一覧（席を解放）
         ─ ルーム終了 → 「終了しました」→ 一覧
         ─ 切断 → 「再接続中…」（投稿不可）→ 再接続 → 自動で再入室
```
- 1 枚の HTML（views/chat_v2/index.ejs）で一覧と会話を切り替える。1 タブが入室できるのは 1 ルームだけで、移動は「退出 → 一覧 → 別のルームに入室」
- V1 とは URL・Socket.IO の名前空間・テーブルを分ける。V1：/chat、既定の名前空間「/」、chat_*。V2：/chat/v2/、名前空間「/chat-v2」、chat_v2_*。V1 の部屋は V2 の 5 部屋に数えない

## DES-CHAT-V2-002 HTTP と Socket.IO の分担（REQ-001〜015）
| 通信 | URL・イベント | 役割 |
| --- | --- | --- |
| HTTP | GET /chat/v2、/chat/v2/ | 画面 |
| HTTP | GET /api/chat/v2/rooms | 開催中のルーム一覧（id、name、endsAt、seatsUsed、seatsMax）。パスワード・ハッシュは返さない |
| HTTP | POST /api/chat/v2/rooms | 作成。`{name, password, durationMinutes}` → 201 `{item}`、400（項目ごとのコード）、409 ROOM_NAME_TAKEN、409 ROOM_LIMIT_REACHED |
| Socket（/chat-v2） | room:join `{roomId, password}` | 入室。ack `{ok, room, token, messages}`／`{ok:false, code}`（PASSWORD_REQUIRED、WRONG_PASSWORD、TOO_MANY_ATTEMPTS、ROOM_FULL、ROOM_ENDED、ALREADY_IN_ROOM、DB_UNAVAILABLE） |
| Socket | room:rejoin `{roomId, token}` | 同じ席で再入室。ack `{ok, room, messages}`／REJOIN_INVALID、ROOM_ENDED |
| Socket | room:leave | 明示退出（席を解放） |
| Socket | message:send `{username, comment}` | 投稿。ack `{ok, id}`／NOT_IN_ROOM、入力エラー、ROOM_ENDED、SAVE_FAILED |
| Socket | message:new（サーバー → ルーム） | 保存済みの新着 `{roomId, id, username, comment, createdAt}` |
| Socket | room:ended（サーバー → ルーム） | ルーム終了の通知 |

- パスワードは HTTP の URL にも Socket の再入室にも使わない（入室時の 1 回だけ Socket の本文で送る）

## DES-CHAT-V2-003 データ（REQ-002、005〜009、011、013、014）
sql/chat_v2/050_create_chat_v2_tables.sql
| テーブル | 主な列 | 役割 |
| --- | --- | --- |
| chat_v2_rooms | id、name、password_hash、created_at、ends_at（作成時に確定）、ended_at（講師が SQL で終了したとき） | 開催中＝`ended_at IS NULL AND ends_at > NOW()` |
| chat_v2_seats | id、room_id（FK）、token_hash（一意）、joined_at、released_at | 有効な席＝`released_at IS NULL` かつルームが開催中。1 タブ 1 行 |
| chat_v2_messages | id、room_id（FK）、username、comment、created_at | 投稿はルームにひも付く |
| chat_v2_join_failures | id、room_id（FK）、client_key（接続元 IP の SHA-256）、failed_at | パスワード試行制限 |

- 終了の判定は時刻で行うため、終了処理を実行しなくても、終了したルームは一覧・席数・入室・投稿の対象から外れる（＝席と作成枠が自動的に解放される）。各サーバーは 5 秒ごとに終了したルームの席に released_at を記録し、入室中の接続に room:ended を送る
- パスワード：`crypto.scrypt`（ランダムな 16 バイトのソルト）で `scrypt$ソルト$ハッシュ` 形式で保存し、照合は `timingSafeEqual`
- 再入室トークン：入室成功時にサーバーが 32 バイトの乱数を作り、ブラウザ（sessionStorage）に渡す。DB には SHA-256 だけを保存
- 入室資格：履歴の取得と投稿のたびに、接続が持つ席 ID で「席が解放されていない・ルームが開催中」を DB で確認する。投稿の保存先ルームはブラウザの指定ではなく、席から決める

## DES-CHAT-V2-004 上限を守る処理順（REQ-004、008、015）
共有状態は Neon だけ。上限の確認と作成・確保を、同じトランザクション内でロックを取って一続きに行うため、サーバーが複数台でも同時操作で上限を超えない。

作成（最大 5 部屋）
1. 入力検証（ここで失敗すればロックは取らない）
2. パスワードのハッシュを作る（重い処理をロックの外で行う）
3. BEGIN → `pg_advisory_xact_lock(hashtext('chat_v2:rooms'))`
4. 開催中の件数を数える → 5 なら ROOM_LIMIT_REACHED
5. 開催中に同名があれば ROOM_NAME_TAKEN
6. INSERT（ends_at = NOW() + 維持時間）→ COMMIT

入室（各 5 席）
1. ルームが開催中か確認
2. 試行制限：同じルーム・接続元で直近 5 分の失敗が 5 回以上 → TOO_MANY_ATTEMPTS
3. パスワード照合（ロックの外）。不一致なら失敗を記録して WRONG_PASSWORD
4. BEGIN → `pg_advisory_xact_lock(hashtext('chat_v2:room:' || id))`
5. ルームが開催中か再確認 → 有効な席を数える → 5 なら ROOM_FULL
6. 席を INSERT（トークンのハッシュ）→ COMMIT

二重に数えない条件
| 場面 | 条件 |
| --- | --- |
| 再接続・再読み込み | トークンで既存の席を探して使う。INSERT しない |
| 別インスタンスへの再接続 | 席は DB にあるため、どのサーバーでも同じトークンで同じ席を使える |
| 同じ接続から入室を連打 | 接続が席を持っている、または入室処理中なら ALREADY_IN_ROOM |
| 退出 | released_at を記録。次の入室は新しい席として上限を再確認 |

## DES-CHAT-V2-005 複数インスタンスの配信（REQ-010、015）
| 候補 | 内容 | 判断 |
| --- | --- | --- |
| Socket.IO＋Redis Adapter | Redis の Pub/Sub でサーバー間に配信 | 不採用。Redis（Upstash など）の追加と接続情報の管理が必要。V1 で DB 同期が動いている |
| DB 同期 | 各サーバーが 2 秒ごとに、自分の接続がいるルームの「最後に確認した ID より新しい投稿」を取得して配信 | 採用。V1 と同じ方式。別インスタンス間の遅れは最大約 2 秒 |
- 自分で保存した投稿はすぐ配信し、ID を記録して二重配信を防ぐ。ブラウザも ID で重複を除く
- Vercel：index.ts の httpServer.listen で起動（V1 と同じ）。トランスポートは WebSocket だけ（`transports: ['websocket']`）。当初は Socket.IO の既定（polling で始めて WebSocket に切り替え）だったが、本番では polling の続きの要求が別インスタンスに届いて 400 になり、接続まで 10 秒前後かかったため変更した（TST-CHAT-V2-021）。インスタンスの識別のため、各サーバーは起動時に instanceId を作り、入室の ack と `[chat-v2]` ログに含める
- 共有サービス（Neon）障害時：DB_UNAVAILABLE を返し、画面は「サーバーに接続できません」と表示して投稿を止める
- Preview での検証：入室・送受信・再入室を確認し、ack の instanceId が異なる 2 接続を得られた場合だけ「別インスタンス」と判定する。得られなければ未実施とし、ローカル 2 プロセスの結果を別に記録する

## DES-CHAT-V2-006 投稿・履歴・移動（REQ-010〜012、014）
- 保存してから配信：入室資格の確認 → 入力検証 → INSERT → ルームへ message:new
- 最新 20 件を古い順：ID 降順で 20 件取り、古い順に並べ直す
- 重複除去：ブラウザは入室処理中に届いた message:new を一時保存し、履歴と ID でまとめる
- ルーム移動：退出時にサーバーは Socket.IO のルームから外す。ブラウザは「現在のルーム ID」と一致しない message:new と、退出前に送った要求の遅れた ack を捨て、表示をクリアしてから移動先を表示する

## DES-CHAT-V2-007 セキュリティ（REQ-007、016）
- 試行制限：DES-CHAT-V2-004 の手順 2〜3。接続元 IP は x-forwarded-for の先頭（なければ接続のアドレス）を SHA-256 にして保存し、IP そのものは保存しない
- エスケープ：EJS は <%= %>、ブラウザは textContent のみ
- 秘密情報：パスワード・トークン・接続文字列はログ・応答・URL に出さない。ログは段階・エラー種別・instanceId のみ

## DES-CHAT-V2-008 ファイル分割（REQ-017）
サーバー（src/apps/chat_v2/）
| ファイル | 責務 | 参照先 |
| --- | --- | --- |
| chatV2Router.ts | 画面と HTTP API の URL | chatV2Controller |
| chatV2Controller.ts | HTTP の入力を受けて応答に変換 | roomService |
| chatV2Socket.ts | /chat-v2 名前空間のイベントの入口、接続ごとの状態、定期処理（終了検知・同期） | roomService、membershipService、messageService |
| services/roomService.ts | ルーム管理：一覧、作成（5 部屋）、終了の検知 | roomModel、password |
| services/membershipService.ts | 入退室：パスワード照合、試行制限、席の確保・再入室・解放、入室資格の確認 | roomModel、seatModel、attemptModel、password |
| services/messageService.ts | 会話：入力検証、保存、履歴、新着の差分 | messageModel、seatModel |
| models/roomModel.ts | chat_v2_rooms の SQL | db.ts |
| models/seatModel.ts | chat_v2_seats の SQL | db.ts |
| models/messageModel.ts | chat_v2_messages の SQL | db.ts |
| models/attemptModel.ts | chat_v2_join_failures の SQL | db.ts |
| lib/password.ts | パスワード・トークンのハッシュと照合 | crypto |
| lib/validation.ts | 入力の長さ・型の検証 | ― |
| lib/errors.ts | 公開用エラーコード | ― |

ブラウザ（public/chat_v2/、ES モジュール。画面は views/chat_v2/index.ejs）
| ファイル | 責務 |
| --- | --- |
| app.js | 入口。画面の切り替えと状態（現在のルーム・トークン） |
| api.js | HTTP（一覧・作成） |
| socket.js | Socket.IO の接続とイベントの送受信（ack のタイムアウト） |
| roomList.js | 一覧と作成フォーム、入室フォームの表示 |
| roomChat.js | 会話画面（履歴・新着の描画、ID での重複除去） |
| session.js | sessionStorage の再入室トークン |
| messages.js | エラーコードから画面の案内文への変換（各ファイルで共通に使う） |

処理のたどり方
| 操作 | 経路 |
| --- | --- |
| 作成 | roomList.js → api.js → POST /api/chat/v2/rooms → chatV2Router → chatV2Controller → roomService → password・roomModel |
| 入室 | roomList.js → app.js → socket.js（room:join）→ chatV2Socket → membershipService → roomModel・attemptModel・password・seatModel → messageService（履歴）→ app.js → roomChat.js |
| 投稿 | roomChat.js → socket.js（message:send）→ chatV2Socket → membershipService（資格）→ messageService → messageModel → 名前空間のルームへ message:new → roomChat.js |
| 退出 | roomChat.js → app.js → socket.js（room:leave）→ chatV2Socket → membershipService → seatModel → session.js（トークン削除）→ roomList.js |

index.ts の変更：`initChat(httpServer)` の戻り値（Socket.IO サーバー）を `initChatV2(io)` に渡し、/chat/v2 の Router を登録するだけ。

## 要確認
- 講師によるルーム終了の方法（SQL の UPDATE で ended_at を設定する想定）
- Vercel の Preview で WebSocket に切り替わるか、別インスタンスに振り分けられたことを確認できるか
