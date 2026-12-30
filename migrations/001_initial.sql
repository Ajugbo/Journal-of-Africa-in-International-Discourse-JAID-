CREATE TABLE IF NOT EXISTS submissions (
  id BIGSERIAL PRIMARY KEY,
  reference TEXT UNIQUE NOT NULL,
  author_name TEXT NOT NULL,
  email TEXT NOT NULL,
  country TEXT NOT NULL,
  institution TEXT NOT NULL,
  manuscript_key TEXT NOT NULL,
  original_filename TEXT NOT NULL,
  file_size BIGINT NOT NULL,
  declarations JSONB NOT NULL,
  review_status TEXT NOT NULL DEFAULT 'submitted'
    CHECK (review_status IN ('submitted', 'under_review', 'revision_requested', 'accepted', 'rejected')),
  editor_decision TEXT,
  fee_currency TEXT NOT NULL CHECK (fee_currency IN ('NGN', 'USD')),
  fee_amount NUMERIC(12, 2),
  payment_status TEXT NOT NULL DEFAULT 'unpaid'
    CHECK (payment_status IN ('unpaid', 'pending', 'paid', 'refunded')),
  payment_reference TEXT UNIQUE,
  payment_link_hash TEXT,
  payment_link_expires_at TIMESTAMPTZ,
  payment_verified_at TIMESTAMPTZ,
  provider_transaction_id TEXT,
  payment_admin_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS issues (
  id BIGSERIAL PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  volume INTEGER NOT NULL,
  number INTEGER NOT NULL,
  year INTEGER NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  published BOOLEAN NOT NULL DEFAULT FALSE,
  published_at DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS articles (
  id BIGSERIAL PRIMARY KEY,
  issue_id BIGINT REFERENCES issues(id) ON DELETE SET NULL,
  slug TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  abstract TEXT NOT NULL,
  keywords TEXT NOT NULL DEFAULT '',
  authors JSONB NOT NULL DEFAULT '[]'::jsonb,
  body TEXT NOT NULL,
  doi TEXT,
  first_page TEXT,
  last_page TEXT,
  language TEXT NOT NULL DEFAULT 'en',
  published BOOLEAN NOT NULL DEFAULT FALSE,
  published_at DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS submissions_created_at_idx ON submissions (created_at DESC);
CREATE INDEX IF NOT EXISTS articles_published_idx ON articles (published, published_at DESC);
CREATE INDEX IF NOT EXISTS issues_published_idx ON issues (published, year DESC, number DESC);
