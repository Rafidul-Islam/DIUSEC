-- 004_payments.sql — bKash tokenized-checkout payments + registration paid flag.
-- Backward compatible: new table + additive column only.

CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id UUID REFERENCES registrations(id) ON DELETE SET NULL,
  provider TEXT NOT NULL DEFAULT 'bkash',
  amount NUMERIC(10,2) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL DEFAULT 'BDT',
  merchant_invoice_no TEXT NOT NULL UNIQUE,
  payer_reference TEXT,
  bkash_payment_id TEXT UNIQUE,
  bkash_url TEXT,
  trx_id TEXT,
  status TEXT NOT NULL DEFAULT 'INITIATED'
    CHECK (status IN ('INITIATED','COMPLETED','FAILED','CANCELLED','EXPIRED')),
  raw_callback JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_payments_registration ON payments(registration_id);
CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_invoice ON payments(merchant_invoice_no);
DROP TRIGGER IF EXISTS trg_payments_updated ON payments;
CREATE TRIGGER trg_payments_updated BEFORE UPDATE ON payments
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Paid flag on registrations so admins (and the status tracker) can see
-- payment state without joining. Defaults UNPAID; set to PAID only after
-- verified bKash execute. Never blocks approval — policy stays with admins.
ALTER TABLE registrations ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'UNPAID'
  CHECK (payment_status IN ('UNPAID','PAID'));
