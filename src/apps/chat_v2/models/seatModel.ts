import type { PoolClient } from 'pg';
import { pool } from '../../../../db';
import { ACTIVE_ROOM } from './roomModel';

export async function countActiveSeats(client: PoolClient, roomId: number): Promise<number> {
  const result = await client.query<{ count: string }>(
    'SELECT COUNT(*) AS count FROM chat_v2_seats WHERE room_id = $1 AND released_at IS NULL',
    [roomId]
  );
  return Number(result.rows[0].count);
}

export async function insertSeat(client: PoolClient, roomId: number, tokenHash: string): Promise<number> {
  const result = await client.query<{ id: string }>(
    'INSERT INTO chat_v2_seats (room_id, token_hash) VALUES ($1, $2) RETURNING id',
    [roomId, tokenHash]
  );
  return Number(result.rows[0].id);
}

// 再入室：トークンのハッシュで、開催中ルームの解放されていない席を探す
export async function findSeatByToken(roomId: number, tokenHash: string): Promise<number | null> {
  const result = await pool.query<{ id: string }>(
    `SELECT s.id FROM chat_v2_seats s JOIN chat_v2_rooms r ON r.id = s.room_id
     WHERE s.room_id = $1 AND s.token_hash = $2 AND s.released_at IS NULL AND ${ACTIVE_ROOM}`,
    [roomId, tokenHash]
  );
  return result.rows[0] ? Number(result.rows[0].id) : null;
}

// 入室資格：席が解放されておらず、ルームが開催中なら、そのルームIDを返す
export async function findActiveSeatRoom(seatId: number): Promise<number | null> {
  const result = await pool.query<{ room_id: number }>(
    `SELECT s.room_id FROM chat_v2_seats s JOIN chat_v2_rooms r ON r.id = s.room_id
     WHERE s.id = $1 AND s.released_at IS NULL AND ${ACTIVE_ROOM}`,
    [seatId]
  );
  return result.rows[0]?.room_id ?? null;
}

export async function releaseSeat(seatId: number): Promise<void> {
  await pool.query('UPDATE chat_v2_seats SET released_at = NOW() WHERE id = $1 AND released_at IS NULL', [seatId]);
}

// 終了したルームに残っている席を解放
export async function releaseSeatsOfEndedRooms(): Promise<number> {
  const result = await pool.query(
    `UPDATE chat_v2_seats s SET released_at = NOW()
     FROM chat_v2_rooms r
     WHERE r.id = s.room_id AND s.released_at IS NULL AND NOT (${ACTIVE_ROOM})`
  );
  return result.rowCount ?? 0;
}
