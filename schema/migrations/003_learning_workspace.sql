/* =========================================================
   003 — Learning workspace records (2027 pathways)
   One learning record per member, plus issued certificates.
   ========================================================= */

CREATE TABLE IF NOT EXISTS learner_records (
  member_id INTEGER PRIMARY KEY,
  payload TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(member_id) REFERENCES members(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS learner_certificates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id INTEGER NOT NULL,
  pathway TEXT NOT NULL,
  pathway_name TEXT NOT NULL,
  learner_name TEXT NOT NULL,
  certificate_id TEXT NOT NULL UNIQUE,
  issued_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(member_id) REFERENCES members(id) ON DELETE CASCADE,
  UNIQUE(member_id, pathway)
);

CREATE INDEX IF NOT EXISTS idx_learner_certificates_member
  ON learner_certificates(member_id);
