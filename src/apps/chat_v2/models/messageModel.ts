import { pool } from '../../../../db';

export const HISTORY_LIMIT = 20;

export type ChatV2Message = { roomId: number; id: number; username: string; comment: string; createdAt: string };
type Row = { room_id: number; id: string; username: string; comment: string; created_at: Date };

const toMessage = (row: Row): ChatV2Message => ({
  roomId: row.room_id,
  id: Number(row.id),
  username: row.username,
  comment: row.comment,
  createdAt: new Date(row.created_at).toISOString(),
});

export async function insertMessage(roomId: number, username: string, comment: string): Promise<ChatV2Message> {
  const result = await pool.query<Row>(
    `INSERT INTO chat_v2_messages (room_id, username, comment) VALUES ($1, $2, $3)
     RETURNING room_id, id, username, comment, created_at`,
    [roomId, username, comment]
  );
  return toMessage(result.rows[0]);
}

// ルームの最新20件を選び、古い順に返す
export async function selectLatestMessages(roomId: number): Promise<ChatV2Message[]> {
  const result = await pool.query<Row>(
    `SELECT room_id, id, username, comment, created_at FROM (
       SELECT room_id, id, username, comment, created_at FROM chat_v2_messages
       WHERE room_id = $1 ORDER BY id DESC LIMIT $2
     ) AS latest ORDER BY id ASC`,
    [roomId, HISTORY_LIMIT]
  );
  return result.rows.map(toMessage);
}

// 複数台の同期：指定したルームの、指定IDより新しい投稿
export async function selectMessagesAfter(roomIds: number[], afterId: number): Promise<ChatV2Message[]> {
  if (roomIds.length === 0) return [];
  const result = await pool.query<Row>(
    `SELECT room_id, id, username, comment, created_at FROM chat_v2_messages
     WHERE room_id = ANY($1::int[]) AND id > $2 ORDER BY id ASC LIMIT 200`,
    [roomIds, afterId]
  );
  return result.rows.map(toMessage);
}

export async function selectMaxMessageId(): Promise<number> {
  const result = await pool.query<{ max_id: string | null }>('SELECT MAX(id) AS max_id FROM chat_v2_messages');
  return Number(result.rows[0]?.max_id ?? 0);
}
