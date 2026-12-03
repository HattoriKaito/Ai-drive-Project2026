import type { PoolClient } from 'pg';
import { pool } from '../../../../db';

export const MAX_ROOMS = 5;
export const MAX_SEATS = 5;

// 開催中の条件（終了時刻を過ぎた・講師が終了したルームは含めない）
export const ACTIVE_ROOM = 'r.ended_at IS NULL AND r.ends_at > NOW()';

export type RoomSummary = { id: number; name: string; endsAt: string; seatsUsed: number; seatsMax: number };
export type RoomAuth = { id: number; name: string; endsAt: string; passwordHash: string };

type SummaryRow = { id: number; name: string; ends_at: Date; seats_used: string };

// 開催中のルーム一覧（パスワード・ハッシュは返さない）
export async function listActiveRooms(): Promise<RoomSummary[]> {
  const result = await pool.query<SummaryRow>(
    `SELECT r.id, r.name, r.ends_at,
            (SELECT COUNT(*) FROM chat_v2_seats s WHERE s.room_id = r.id AND s.released_at IS NULL) AS seats_used
     FROM chat_v2_rooms r
     WHERE ${ACTIVE_ROOM}
     ORDER BY r.id`
  );
  return result.rows.map((row) => ({
    id: row.id,
    name: row.name,
    endsAt: new Date(row.ends_at).toISOString(),
    seatsUsed: Number(row.seats_used),
    seatsMax: MAX_SEATS,
  }));
}

// 作成（呼び出し側がロックを取ったトランザクション内で使う）
export async function countActiveRooms(client: PoolClient): Promise<number> {
  const result = await client.query<{ count: string }>(`SELECT COUNT(*) AS count FROM chat_v2_rooms r WHERE ${ACTIVE_ROOM}`);
  return Number(result.rows[0].count);
}

export async function activeNameExists(client: PoolClient, name: string): Promise<boolean> {
  const result = await client.query(`SELECT 1 FROM chat_v2_rooms r WHERE ${ACTIVE_ROOM} AND r.name = $1`, [name]);
  return (result.rowCount ?? 0) > 0;
}

export async function insertRoom(client: PoolClient, name: string, passwordHash: string, durationMinutes: number): Promise<RoomSummary> {
  const result = await client.query<{ id: number; name: string; ends_at: Date }>(
    `INSERT INTO chat_v2_rooms (name, password_hash, ends_at)
     VALUES ($1, $2, NOW() + ($3 * INTERVAL '1 minute'))
     RETURNING id, name, ends_at`,
    [name, passwordHash, durationMinutes]
  );
  const row = result.rows[0];
  return { id: row.id, name: row.name, endsAt: new Date(row.ends_at).toISOString(), seatsUsed: 0, seatsMax: MAX_SEATS };
}

// 開催中のルームの照合用情報（なければ null）
export async function findActiveRoomAuth(roomId: number, client?: PoolClient): Promise<RoomAuth | null> {
  const db = client ?? pool;
  const result = await db.query<{ id: number; name: string; ends_at: Date; password_hash: string }>(
    `SELECT r.id, r.name, r.ends_at, r.password_hash FROM chat_v2_rooms r WHERE r.id = $1 AND ${ACTIVE_ROOM}`,
    [roomId]
  );
  const row = result.rows[0];
  return row ? { id: row.id, name: row.name, endsAt: new Date(row.ends_at).toISOString(), passwordHash: row.password_hash } : null;
}

// 指定したルームのうち、開催中でなくなったもの
export async function findEndedRoomIds(roomIds: number[]): Promise<number[]> {
  if (roomIds.length === 0) return [];
  const result = await pool.query<{ id: number }>(
    `SELECT r.id FROM chat_v2_rooms r WHERE r.id = ANY($1::int[]) AND NOT (${ACTIVE_ROOM})`,
    [roomIds]
  );
  return result.rows.map((row) => row.id);
}
