ALTER TABLE payments ADD COLUMN request_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_member_request_key
  ON payments(member_id, request_key)
  WHERE request_key IS NOT NULL;
