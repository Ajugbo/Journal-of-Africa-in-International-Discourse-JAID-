CREATE TABLE IF NOT EXISTS page_content (
  page_key TEXT PRIMARY KEY,
  content JSONB NOT NULL,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS page_content_revisions (
  id BIGSERIAL PRIMARY KEY,
  page_key TEXT NOT NULL REFERENCES page_content(page_key) ON DELETE CASCADE,
  content JSONB NOT NULL,
  version INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS page_content_revisions_lookup_idx
  ON page_content_revisions (page_key, id DESC);
