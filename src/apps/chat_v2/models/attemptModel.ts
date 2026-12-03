import { pool } from '../../../../db';

export const ATTEMPT_LIMIT = 5;          // 失敗の上限回数
export const ATTEMPT_WINDOW_MINUTES = 5; // この時間内の失敗を数える（＝制限時間）

export async function countRecentFailures(roomId: number, clientKey: string): Promise<number> {
  const result = await pool.query<{ count: string }>(
    `SELECT COUNT(*) AS count FROM chat_v2_join_failures
     WHERE room_id = $1 AND client_key = $2 AND failed_at > NOW() - ($3 * INTERVAL '1 minute')`,
    [roomId, clientKey, ATTEMPT_WINDOW_MINUTES]
  );
  return Number(result.rows[0].count);
}

export async function recordFailure(roomId: number, clientKey: string): Promise<void> {
  await pool.query('INSERT INTO chat_v2_join_failures (room_id, client_key) VALUES ($1, $2)', [roomId, clientKey]);
}
