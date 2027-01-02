CREATE TABLE IF NOT EXISTS managed_content (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  content_type TEXT NOT NULL,
  slug TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT', 'PENDING', 'PUBLISHED', 'ARCHIVED')),
  created_by INTEGER,
  updated_by INTEGER,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(created_by) REFERENCES members(id) ON DELETE SET NULL,
  FOREIGN KEY(updated_by) REFERENCES members(id) ON DELETE SET NULL,
  UNIQUE(content_type, slug)
);

CREATE INDEX IF NOT EXISTS idx_managed_content_type_status
  ON managed_content(content_type, status, updated_at);
