CREATE TABLE decks (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL CHECK (trim(name) <> ''),
  kind        TEXT NOT NULL CHECK (kind IN ('language', 'general')),
  locale      TEXT,
  voice_id    TEXT,
  cover_word  TEXT NOT NULL DEFAULT '',
  cover_color TEXT NOT NULL,
  autoplay    INTEGER NOT NULL DEFAULT 0,
  new_per_day INTEGER NOT NULL DEFAULT 10 CHECK (new_per_day >= 0),
  modes       TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  CHECK ((kind = 'language') = (locale IS NOT NULL))
);

-- AUTOINCREMENT: o id de um cartão apagado nunca volta, porque o histórico continua apontando para ele.
CREATE TABLE cards (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  deck_id             INTEGER NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
  front               TEXT NOT NULL CHECK (trim(front) <> ''),
  -- Frente em minúsculas e sem espaços sobrando, para achar repetidos.
  front_key           TEXT NOT NULL,
  back                TEXT NOT NULL DEFAULT '',
  example             TEXT NOT NULL DEFAULT '',
  example_translation TEXT NOT NULL DEFAULT '',
  notes               TEXT NOT NULL DEFAULT '',
  created_at          INTEGER NOT NULL
);
CREATE INDEX cards_deck_front ON cards(deck_id, front_key);

CREATE TABLE tags (
  id   INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE
);
CREATE TABLE card_tags (
  card_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  tag_id  INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (card_id, tag_id)
) WITHOUT ROWID;
CREATE INDEX card_tags_tag ON card_tags(tag_id);

CREATE TABLE schedules (
  card_id        INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  mode           TEXT NOT NULL CHECK (mode IN ('read', 'listen', 'produce', 'dictation')),
  due            INTEGER NOT NULL,
  stability      REAL NOT NULL,
  difficulty     REAL NOT NULL,
  scheduled_days REAL NOT NULL,
  learning_steps INTEGER NOT NULL,
  reps           INTEGER NOT NULL,
  lapses         INTEGER NOT NULL,
  state          INTEGER NOT NULL CHECK (state BETWEEN 0 AND 3),
  last_review    INTEGER,
  PRIMARY KEY (card_id, mode)
) WITHOUT ROWID;
CREATE INDEX schedules_due ON schedules(due);

-- Sem chave estrangeira de propósito: apagar um cartão não apaga a sequência nem as estatísticas.
CREATE TABLE reviews (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  card_id     INTEGER NOT NULL,
  deck_id     INTEGER NOT NULL,
  mode        TEXT NOT NULL,
  rating      INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 4),
  reviewed_at INTEGER NOT NULL,
  duration_ms INTEGER NOT NULL,
  before      TEXT,
  after       TEXT NOT NULL
);
CREATE INDEX reviews_at ON reviews(reviewed_at);

-- Preferências em JSON. Nunca guardar chaves ou senhas aqui.
CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
) WITHOUT ROWID;
