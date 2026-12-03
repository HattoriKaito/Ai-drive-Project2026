# リアルタイムチャット V2 実装手順書（docs/chat_v2/03_implementation_plan.md）

- 根拠：docs/chat_v2/01_requirements.md、docs/chat_v2/02_design.md
- 作業ブランチ：feature/chat-v2
- 起動・ビルド：`npm run dev`、`npm run build`、`npm start`。2 台目：PowerShell で `$env:PORT=3001; npm run dev`
- DB：既存の db.ts（DATABASE_URL）。新しい環境変数なし

| 工程 | REQ／DES | 新規作成・変更ファイル | 作業 | 確認手順 | 期待結果 | 失敗時に見る場所 | 結果 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A 準備・一覧・作成・5 部屋 | REQ-001〜005、016／DES-001〜004、008 | sql/chat_v2/050、lib/（errors・validation・password）、models/roomModel・seatModel、services/roomService、chatV2Controller・chatV2Router、views/chat_v2/index.ejs、public/chat_v2/（app・api・roomList・messages・style）、index.ts | V1 の動作確認、SQL 適用、一覧・作成・入力検証、作成時のロックと件数確認 | /chat/v2/ を開く。不正入力・1 分と 60 分の作成・4 部屋から同時作成・6 部屋目・1 分ルームの終了後の作成 | 不正入力は 400、同時作成は成功 1 件、6 部屋目は 409、終了後は枠を再利用 | Network の /api/chat/v2/rooms、chat_v2_rooms | 合格（2026-12-03、Local） |
| B パスワード・席 | REQ-006〜009／DES-003、004、007 | services/membershipService、models/attemptModel・seatModel、chatV2Socket、public/chat_v2/（socket・session） | 照合・試行制限、席の確保（ルーム単位のロック）・解放、満席表示 | 未入力・不一致・正しい入力、4 席から同時入室、満席時の別ルーム、明示退出 | 同時入室は成功 1 件・合計 5 席、退出で 1 席戻る | ack の code、chat_v2_seats | 合格（2026-12-03、Local） |
| C 履歴・投稿・配信・移動 | REQ-010〜012／DES-006 | services/messageService、models/messageModel、chatV2Socket、public/chat_v2/roomChat・app | 保存してから配信、最新 20 件、ルーム移動時の破棄 | A 室 2 接続・B 室 1 接続で投稿、22 件から履歴、移動中の A 室の投稿 | A 室だけに各 1 件、履歴 20 件昇順、移動後に A 室の投稿なし | message:new の roomId、chat_v2_messages | 合格（2026-12-03、Local） |
| D 切断・再接続・終了 | REQ-005、013、014／DES-003、004、006 | chatV2Socket（終了の検知）、membershipService（rejoin）、app.js・session.js | 席の保持、トークンでの再入室、終了時の通知と席の解放 | 切断中の席数、再入室後の席数・履歴、再読み込み、1 分ルームの終了後の投稿・再入室 | 席数は変わらない、切断中の投稿が履歴に出る、終了後はすべて拒否 | ack、一覧の seatsUsed、[chat-v2] ログ | 合格（2026-12-03、Local） |
| E 複数インスタンス・Preview・回帰 | REQ-015、016／DES-005 | なし（設定とテスト） | ローカル 2 プロセス、Vercel Preview、既存機能の確認 | 3000 と 3001 で同時作成・同時入室・配信・再入室、Preview で入室と再入室 | 上限を守る、同じルームだけに配信、同じ席を使う | ack の instanceId、Vercel のログ | 回帰は合格。2 プロセス・Preview は未実施 |

## 進捗メモ
- 2026-12-03 A〜D を実装（ファイル構成は 02_design.md の DES-CHAT-V2-008。ブラウザ側に messages.js を追加し設計書へ反映）。検証環境（DB なし）で型検査・画面・入力拒否を確認後、Claude が内蔵ブラウザで localhost:3000 に対して A〜D のテストを実施（04_test_results.md）
- 2026-12-03 E：ローカル 2 プロセスで同時入室・配信・別インスタンスでの再入室を確認。試験中に room:leave の ack を受け取れない不具合を発見し、chatV2Socket.ts に splitArgs を追加して修正
