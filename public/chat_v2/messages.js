// 公開用エラーコード → 画面の案内（固定の文言）
export const MESSAGES = {
  INVALID_NAME: 'ルーム名を入力してください。',
  NAME_TOO_LONG: 'ルーム名が長すぎます。',
  PASSWORD_REQUIRED: 'パスワードを入力してください。',
  INVALID_PASSWORD: 'パスワードの文字数が範囲外です。',
  INVALID_DURATION: '維持時間は1〜60の整数（分）で入力してください。',
  ROOM_LIMIT_REACHED: '開催中のルームが上限（5部屋）に達しているため作成できません。',
  ROOM_NAME_TAKEN: '同じ名前のルームが開催中です。別の名前にしてください。',
  ROOM_NOT_FOUND: 'ルームが見つかりません。',
  ROOM_ENDED: 'このルームは終了しました。',
  WRONG_PASSWORD: 'パスワードが違います。',
  TOO_MANY_ATTEMPTS: 'パスワードの失敗が続いたため、しばらく入室できません（5分後に再試行してください）。',
  ROOM_FULL: 'このルームは満席です（5人まで）。',
  ALREADY_IN_ROOM: '入室処理中です。少し待ってから操作してください。',
  REJOIN_INVALID: '前回の入室情報が使えないため、もう一度パスワードを入力してください。',
  NOT_IN_ROOM: '入室していないため送信できません。',
  INVALID_USERNAME: 'ユーザー名を入力してください。',
  USERNAME_TOO_LONG: 'ユーザー名が長すぎます。',
  INVALID_COMMENT: 'コメントを入力してください。',
  COMMENT_TOO_LONG: 'コメントが長すぎます。',
  SAVE_FAILED: '投稿を保存できませんでした。もう一度送信してください。',
  DB_UNAVAILABLE: 'サーバーに接続できません。時間をおいて再試行してください。',
  NETWORK_ERROR: '通信できませんでした。接続を確認してください。',
  TIMEOUT: '応答がありませんでした。再接続後の表示を確認してから、必要なら操作し直してください。',
  INTERNAL_ERROR: '予期しないエラーが発生しました。',
};

export const messageFor = (code) => MESSAGES[code] || MESSAGES.INTERNAL_ERROR;
