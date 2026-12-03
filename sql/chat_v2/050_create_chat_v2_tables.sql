-- リアルタイムチャット V2（docs/chat_v2/02_design.md DES-CHAT-V2-003）
-- V1 の chat_messages・chat_room_seats や既存テーブルは変更しない

-- ルーム（開催中＝ended_at IS NULL AND ends_at > NOW()）
CREATE TABLE IF NOT EXISTS chat_v2_rooms (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 30 AND char_length(btrim(name)) > 0),
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ends_at TIMESTAMPTZ NOT NULL,
  ended_at TIMESTAMPTZ,
  CHECK (ends_at > created_at AND ends_at <= created_at + INTERVAL '60 minutes')
);
CREATE INDEX IF NOT EXISTS chat_v2_rooms_ends_at_idx ON chat_v2_rooms (ends_at);

-- 席（1タブ1行。明示退出・ルーム終了で released_at を記録）
CREATE TABLE IF NOT EXISTS chat_v2_seats (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  room_id INTEGER NOT NULL REFERENCES chat_v2_rooms (id),
  token_hash TEXT NOT NULL UNIQUE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  released_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS chat_v2_seats_room_id_active_idx ON chat_v2_seats (room_id) WHERE released_at IS NULL;

-- 投稿（ルームにひも付く）
CREATE TABLE IF NOT EXISTS chat_v2_messages (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  room_id INTEGER NOT NULL REFERENCES chat_v2_rooms (id),
  username TEXT NOT NULL CHECK (char_length(username) BETWEEN 1 AND 20 AND char_length(btrim(username)) > 0),
  comment TEXT NOT NULL CHECK (char_length(comment) BETWEEN 1 AND 500 AND char_length(btrim(comment)) > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS chat_v2_messages_room_id_id_idx ON chat_v2_messages (room_id, id DESC);

-- パスワードの失敗記録（試行制限。接続元はハッシュで保存）
CREATE TABLE IF NOT EXISTS chat_v2_join_failures (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  room_id INTEGER NOT NULL REFERENCES chat_v2_rooms (id),
  client_key TEXT NOT NULL,
  failed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS chat_v2_join_failures_lookup_idx ON chat_v2_join_failures (room_id, client_key, failed_at);

-- 講師が検証環境でルームを終了する場合（要確認）
-- UPDATE chat_v2_rooms SET ended_at = NOW() WHERE id = <ルームID>;
