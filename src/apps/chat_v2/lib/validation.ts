import { ChatV2Error } from './errors';

export const NAME_MAX = 30;
export const PASSWORD_MIN = 4;
export const PASSWORD_MAX = 32;
export const DURATION_MIN = 1;
export const DURATION_MAX = 60;
export const USERNAME_MAX = 20;
export const COMMENT_MAX = 500;

const length = (text: string): number => [...text].length; // Unicodeコードポイント数

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// ルーム作成の入力
export function validateRoomInput(body: unknown): { name: string; password: string; durationMinutes: number } {
  const data = isPlainObject(body) ? body : {};
  if (typeof data.name !== 'string' || length(data.name.trim()) === 0) throw new ChatV2Error('INVALID_NAME');
  const name = data.name.trim();
  if (length(name) > NAME_MAX) throw new ChatV2Error('NAME_TOO_LONG');

  if (typeof data.password !== 'string' || length(data.password.trim()) === 0) throw new ChatV2Error('PASSWORD_REQUIRED');
  const password = data.password.trim();
  if (length(password) < PASSWORD_MIN || length(password) > PASSWORD_MAX) throw new ChatV2Error('INVALID_PASSWORD');

  // 維持時間：1〜60の整数だけ（数値または整数だけの文字列）。未入力・0・61・小数は拒否
  const raw = data.durationMinutes;
  let duration: number;
  if (typeof raw === 'number') duration = raw;
  else if (typeof raw === 'string' && /^[0-9]+$/.test(raw.trim())) duration = Number(raw.trim());
  else throw new ChatV2Error('INVALID_DURATION');
  if (!Number.isInteger(duration) || duration < DURATION_MIN || duration > DURATION_MAX) throw new ChatV2Error('INVALID_DURATION');

  return { name, password, durationMinutes: duration };
}

// 入室時のパスワード（未入力の判定だけ。照合は membershipService）
export function readJoinPassword(value: unknown): string {
  if (typeof value !== 'string' || value.trim().length === 0) throw new ChatV2Error('PASSWORD_REQUIRED');
  return value.trim();
}

export function readRoomId(value: unknown): number {
  const id = typeof value === 'number' ? value : typeof value === 'string' && /^[1-9][0-9]*$/.test(value) ? Number(value) : NaN;
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) throw new ChatV2Error('ROOM_NOT_FOUND');
  return id;
}

// 投稿の入力（V1と同じ上限）
export function validateMessageInput(payload: unknown): { username: string; comment: string } {
  const data = isPlainObject(payload) ? payload : {};
  if (typeof data.username !== 'string' || length(data.username.trim()) === 0) throw new ChatV2Error('INVALID_USERNAME');
  const username = data.username.trim();
  if (length(username) > USERNAME_MAX) throw new ChatV2Error('USERNAME_TOO_LONG');
  if (typeof data.comment !== 'string' || length(data.comment.trim()) === 0) throw new ChatV2Error('INVALID_COMMENT');
  const comment = data.comment.trim();
  if (length(comment) > COMMENT_MAX) throw new ChatV2Error('COMMENT_TOO_LONG');
  return { username, comment };
}
