import { pool } from '../../../../db';
import { ChatV2Error } from '../lib/errors';
import { hashPassword } from '../lib/password';
import { validateRoomInput } from '../lib/validation';
import {
  MAX_ROOMS,
  listActiveRooms,
  countActiveRooms,
  activeNameExists,
  insertRoom,
  findEndedRoomIds,
  type RoomSummary,
} from '../models/roomModel';
import { releaseSeatsOfEndedRooms } from '../models/seatModel';

// ルーム管理：一覧・作成（最大5部屋）・終了の検知

export function listRooms(): Promise<RoomSummary[]> {
  return listActiveRooms();
}

// 作成：入力検証 → ハッシュ（ロックの外）→ ロック → 件数・同名の確認 → 作成
export async function createRoom(body: unknown): Promise<RoomSummary> {
  const input = validateRoomInput(body);
  const passwordHash = await hashPassword(input.password);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(hashtext('chat_v2:rooms'))"); // 作成を1件ずつ実行
    if ((await countActiveRooms(client)) >= MAX_ROOMS) throw new ChatV2Error('ROOM_LIMIT_REACHED');
    if (await activeNameExists(client, input.name)) throw new ChatV2Error('ROOM_NAME_TAKEN');
    const room = await insertRoom(client, input.name, passwordHash, input.durationMinutes);
    await client.query('COMMIT');
    return room;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

// 指定したルームのうち終了したものを返す（あわせて終了ルームの席を解放）
export async function detectEndedRooms(roomIds: number[]): Promise<number[]> {
  const ended = await findEndedRoomIds(roomIds);
  await releaseSeatsOfEndedRooms();
  return ended;
}
