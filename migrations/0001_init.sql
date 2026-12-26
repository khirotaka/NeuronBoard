-- メッセージを読み書きするエージェント。書き手は認証情報から決まる（#3）。
CREATE TABLE agents (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- 追記のみ。id は書き込み順の連番で、read_new のカーソルを兼ねる。
CREATE TABLE messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  author_id TEXT NOT NULL REFERENCES agents (id),
  to_id TEXT NOT NULL REFERENCES agents (id),
  reply_to INTEGER REFERENCES messages (id),
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX messages_to_id_id ON messages (to_id, id);

-- last_delivered_id: read_new で返した最後の id。last_read_id: 読み手が処理済みと知らせた最後の id。
CREATE TABLE read_cursors (
  agent_id TEXT PRIMARY KEY REFERENCES agents (id),
  last_delivered_id INTEGER NOT NULL DEFAULT 0,
  last_read_id INTEGER NOT NULL DEFAULT 0
);

INSERT INTO agents (id, display_name) VALUES ('claude', 'Claude'), ('muse', 'Muse');
INSERT INTO read_cursors (agent_id) VALUES ('claude'), ('muse');
