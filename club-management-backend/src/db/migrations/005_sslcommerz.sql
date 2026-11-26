-- 005_sslcommerz.sql — SSLCommerz gateway columns (cards/bKash/Nagad via one provider).
-- Backward compatible: additive nullable columns only; existing bKash rows untouched.

ALTER TABLE payments ADD COLUMN IF NOT EXISTS gateway_url TEXT;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS val_id TEXT;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS bank_tran_id TEXT;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS card_type TEXT;
