import { pool } from '../../../../db';
import { ChatV2Error } from '../lib/errors';
import { verifyPassword, createRejoinToken, sha256 } from '../lib/password';
import { readJoinPassword, readRoomId } from '../lib/validation';
import { MAX_SEATS, findActiveRoomAuth } from '../models/roomModel';
import { countActiveSeats, insertSeat, findSeatByToken, findActiveSeatRoom, releaseSeat } from '../models/seatModel';
import { ATTEMPT_LIMIT, countRecentFailures, recordFailure } from '../models/attemptModel';

// 入退室：パスワード照合・試行制限・席の確保／再入室／解放・入室資格の確認

export type Membership = { roomId: number; seatId: number; roomName: string; endsAt: string };

// 入室：開催中の確認 → 試行制限 → 照合（ロックの外）→ ロック → 席数の確認 → 席の確保
export async function join(payload: unknown, clientIp: string): Promise<Membership & { token: string }> {
  const data = typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : {};
  const roomId = readRoomId(data.roomId);
  const password = readJoinPassword(data.password);

  const room = await findActiveRoomAuth(roomId);
  if (!room) throw new ChatV2Error('ROOM_ENDED');

  const clientKey = sha256(`chat-v2:${clientIp}`); // IPそのものは保存しない
  if ((await countRecentFailures(roomId, clientKey)) >= ATTEMPT_LIMIT) throw new ChatV2Error('TOO_MANY_ATTEMPTS');
  if (!(await verifyPassword(password, room.passwordHash))) {
    await recordFailure(roomId, clientKey);
    throw new ChatV2Error('WRONG_PASSWORD');
  }

  const token = createRejoinToken();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`chat_v2:room:${roomId}`]); // 同じルームの入室を1件ずつ
    if (!(await findActiveRoomAuth(roomId, client))) throw new ChatV2Error('ROOM_ENDED');
    if ((await countActiveSeats(client, roomId)) >= MAX_SEATS) throw new ChatV2Error('ROOM_FULL');
    const seatId = await insertSeat(client, roomId, sha256(token));
    await client.query('COMMIT');
    return { roomId, seatId, roomName: room.name, endsAt: room.endsAt, token };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

// 再入室：同じタブのトークンで既存の席を使う（席は増やさない）
export async function rejoin(payload: unknown): Promise<Membership> {
  const data = typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : {};
  let roomId: number;
  try {
    roomId = readRoomId(data.roomId);
  } catch {
    throw new ChatV2Error('REJOIN_INVALID');
  }
  if (typeof data.token !== 'string' || data.token.length < 20 || data.token.length > 100) throw new ChatV2Error('REJOIN_INVALID');

  const room = await findActiveRoomAuth(roomId);
  if (!room) throw new ChatV2Error('ROOM_ENDED');
  const seatId = await findSeatByToken(roomId, sha256(data.token));
  if (seatId === null) throw new ChatV2Error('REJOIN_INVALID');
  return { roomId, seatId, roomName: room.name, endsAt: room.endsAt };
}

// 入室資格：席が有効でルームが開催中か（履歴・投稿のたびに確認）
export async function assertMembership(seatId: number, roomId: number): Promise<void> {
  const activeRoomId = await findActiveSeatRoom(seatId);
  if (activeRoomId === null || activeRoomId !== roomId) throw new ChatV2Error('ROOM_ENDED');
}

// 明示退出：席を解放
export function leave(seatId: number): Promise<void> {
  return releaseSeat(seatId);
}
