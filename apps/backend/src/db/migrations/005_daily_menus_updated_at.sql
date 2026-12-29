-- Daily menus are upserted by admins and need an updated_at timestamp.
ALTER TABLE daily_menus ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
