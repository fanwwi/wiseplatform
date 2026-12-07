-- Additive migration: store AES-256-GCM encrypted generated password on users for Admin-only retrieval
ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "encrypted_generated_password" TEXT;
