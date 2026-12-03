// V2の公開用エラーコード（画面・ackに返すのはこのコードだけ）
export type ChatV2ErrorCode =
  | 'INVALID_NAME' | 'NAME_TOO_LONG'
  | 'PASSWORD_REQUIRED' | 'INVALID_PASSWORD'
  | 'INVALID_DURATION'
  | 'ROOM_LIMIT_REACHED' | 'ROOM_NAME_TAKEN'
  | 'ROOM_NOT_FOUND' | 'ROOM_ENDED'
  | 'WRONG_PASSWORD' | 'TOO_MANY_ATTEMPTS' | 'ROOM_FULL'
  | 'ALREADY_IN_ROOM' | 'REJOIN_INVALID' | 'NOT_IN_ROOM'
  | 'INVALID_USERNAME' | 'USERNAME_TOO_LONG' | 'INVALID_COMMENT' | 'COMMENT_TOO_LONG'
  | 'SAVE_FAILED' | 'DB_UNAVAILABLE' | 'INTERNAL_ERROR';

export class ChatV2Error extends Error {
  readonly code: ChatV2ErrorCode;
  constructor(code: ChatV2ErrorCode) {
    super(code);
    this.name = 'ChatV2Error';
    this.code = code;
  }
}

export function isDbUnavailable(error: unknown): boolean {
  const err = error as { code?: unknown; message?: unknown };
  const code = typeof err?.code === 'string' ? err.code : '';
  const message = typeof err?.message === 'string' ? err.message : '';
  return code.startsWith('08') || ['ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', 'ECONNRESET', '57P01', '57P03'].includes(code)
    || /timeout|Connection terminated/i.test(message);
}

// 想定外のエラーを公開用コードに変換（ChatV2Errorはそのまま）
export function toPublicCode(error: unknown, fallback: ChatV2ErrorCode = 'INTERNAL_ERROR'): ChatV2ErrorCode {
  if (error instanceof ChatV2Error) return error.code;
  return isDbUnavailable(error) ? 'DB_UNAVAILABLE' : fallback;
}

// ログは段階・エラー種別・インスタンスだけ（パスワード・トークン・本文・接続文字列は出さない）
export function logChatV2Error(stage: string, error: unknown, instanceId?: string): void {
  const err = error as { name?: unknown; code?: unknown };
  console.error('[chat-v2]', JSON.stringify({
    instanceId,
    stage,
    name: typeof err?.name === 'string' ? err.name : undefined,
    code: typeof err?.code === 'string' ? err.code : undefined,
  }));
}
