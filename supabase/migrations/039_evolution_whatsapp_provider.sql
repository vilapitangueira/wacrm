-- ============================================================
-- 039_evolution_whatsapp_provider.sql — Evolution API as a second
-- WhatsApp provider
--
-- WACRM has so far been hard-wired to the official Meta WhatsApp
-- Business Cloud API (docs/INTEGRATION_AUDIT.md §1). This migration
-- adds the schema needed for `whatsapp_config` to alternatively hold
-- an Evolution API connection (self-hosted, QR-code pairing, no Meta
-- Business Manager required) — see docs/WHATSAPP_PROVIDERS.md.
--
-- Additive only:
--   - `provider` discriminator, default 'meta' so every existing row
--     keeps behaving exactly as before.
--   - Evolution-specific columns, all nullable (a Meta row never
--     populates them).
--   - `phone_number_id` / `access_token` become nullable (an
--     Evolution row never populates them) — enforced instead by a
--     provider-conditional CHECK constraint below, so "Meta row
--     missing its Meta fields" is still impossible.
--
-- `UNIQUE(account_id)` (migration 017) is untouched: still one
-- WhatsApp connection per account, now either provider.
--
-- Idempotent — safe to run multiple times.
-- ============================================================

ALTER TABLE whatsapp_config
  ADD COLUMN IF NOT EXISTS provider TEXT NOT NULL DEFAULT 'meta',
  ADD COLUMN IF NOT EXISTS evolution_base_url TEXT,
  ADD COLUMN IF NOT EXISTS evolution_instance_name TEXT,
  ADD COLUMN IF NOT EXISTS evolution_api_key TEXT,
  ADD COLUMN IF NOT EXISTS evolution_webhook_secret TEXT,
  ADD COLUMN IF NOT EXISTS qr_code TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'whatsapp_config_provider_chk'
  ) THEN
    ALTER TABLE whatsapp_config
      ADD CONSTRAINT whatsapp_config_provider_chk CHECK (provider IN ('meta', 'evolution'));
  END IF;
END $$;

ALTER TABLE whatsapp_config ALTER COLUMN phone_number_id DROP NOT NULL;
ALTER TABLE whatsapp_config ALTER COLUMN access_token DROP NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'whatsapp_config_provider_fields_chk'
  ) THEN
    ALTER TABLE whatsapp_config
      ADD CONSTRAINT whatsapp_config_provider_fields_chk CHECK (
        (provider = 'meta'
          AND phone_number_id IS NOT NULL
          AND access_token IS NOT NULL)
        OR
        (provider = 'evolution'
          AND evolution_base_url IS NOT NULL
          AND evolution_instance_name IS NOT NULL
          AND evolution_api_key IS NOT NULL)
      );
  END IF;
END $$;

COMMENT ON COLUMN whatsapp_config.provider IS
  'Which WhatsApp gateway this account is connected through: meta (official Cloud API) or evolution (self-hosted Evolution API).';
COMMENT ON COLUMN whatsapp_config.evolution_api_key IS
  'Encrypted (AES-256-GCM, same scheme as access_token) Evolution instance API key.';
COMMENT ON COLUMN whatsapp_config.evolution_webhook_secret IS
  'Encrypted shared secret Evolution must send back in the X-Webhook-Secret header — Evolution has no built-in request signing like Meta''s x-hub-signature-256.';
COMMENT ON COLUMN whatsapp_config.qr_code IS
  'Transient base64 QR PNG for the pairing flow; cleared once status becomes connected.';
