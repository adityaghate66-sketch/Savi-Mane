-- SaviMane Stage 3 initial schema (PostgreSQL 14+).
-- Uses built-in gen_random_uuid() (available in PostgreSQL 13+, no extension needed).

CREATE TABLE IF NOT EXISTS food_items (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  diet TEXT NOT NULL CHECK (diet IN ('VEG', 'NON_VEG')),
  cuisine TEXT NOT NULL CHECK (cuisine IN ('NORTH_INDIAN', 'SOUTH_INDIAN')),
  meal_type TEXT NOT NULL CHECK (meal_type IN ('BREAKFAST', 'LUNCH', 'DINNER')),
  ingredients JSONB NOT NULL DEFAULT '[]'::jsonb,
  nutrition JSONB NOT NULL DEFAULT '{}'::jsonb,
  image_key TEXT NOT NULL,
  allergens JSONB NOT NULL DEFAULT '[]'::jsonb,
  spice_level TEXT NOT NULL,
  portion TEXT NOT NULL,
  rating NUMERIC(2,1) NOT NULL DEFAULT 4.5 CHECK (rating >= 0 AND rating <= 5),
  rating_count INTEGER NOT NULL DEFAULT 0 CHECK (rating_count >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_chef_special BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_food_items_menu_pool
  ON food_items (diet, cuisine, meal_type, sort_order)
  WHERE is_active = TRUE;

CREATE TABLE IF NOT EXISTS plans (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  tagline TEXT NOT NULL,
  diet TEXT NOT NULL CHECK (diet IN ('VEG', 'NON_VEG')),
  cuisine TEXT NOT NULL CHECK (cuisine IN ('NORTH_INDIAN', 'SOUTH_INDIAN')),
  monthly_price NUMERIC(10,2) NOT NULL CHECK (monthly_price >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  duration_days INTEGER NOT NULL CHECK (duration_days > 0),
  meals_per_day INTEGER NOT NULL CHECK (meals_per_day > 0),
  total_meals INTEGER NOT NULL CHECK (total_meals > 0),
  per_meal_price NUMERIC(10,2) NOT NULL CHECK (per_meal_price >= 0),
  nutrition_per_day JSONB NOT NULL DEFAULT '{}'::jsonb,
  meal_details JSONB NOT NULL DEFAULT '[]'::jsonb,
  delivery_details JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_popular BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_plans_filter
  ON plans (diet, cuisine, sort_order)
  WHERE is_active = TRUE;

-- Accounts are keyed by the REAL Firebase UID (verified via firebase-admin).
CREATE TABLE IF NOT EXISTS users (
  firebase_uid TEXT PRIMARY KEY,
  display_name TEXT NOT NULL DEFAULT '',
  email TEXT,
  phone_e164 TEXT,
  food_preference TEXT NOT NULL DEFAULT 'VEG' CHECK (food_preference IN ('VEG', 'NON_VEG')),
  cuisine TEXT NOT NULL DEFAULT 'NORTH_INDIAN' CHECK (cuisine IN ('NORTH_INDIAN', 'SOUTH_INDIAN')),
  notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  selected_address_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS addresses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL REFERENCES users(firebase_uid) ON DELETE CASCADE,
  label TEXT NOT NULL CHECK (char_length(btrim(label)) BETWEEN 1 AND 40),
  line1 TEXT NOT NULL CHECK (char_length(btrim(line1)) BETWEEN 3 AND 160),
  line2 TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL CHECK (char_length(btrim(city)) BETWEEN 2 AND 80),
  pincode TEXT NOT NULL CHECK (pincode ~ '^[0-9]{6}$'),
  landmark TEXT NOT NULL DEFAULT '',
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enforce at most ONE default address per user at the database level.
CREATE UNIQUE INDEX IF NOT EXISTS uq_addresses_one_default_per_user
  ON addresses (user_id) WHERE is_default = TRUE;
CREATE INDEX IF NOT EXISTS idx_addresses_user
  ON addresses (user_id, created_at ASC);

-- Circular reference (users.selected_address_id -> addresses.id) added AFTER
-- both tables exist. ON DELETE SET NULL ensures deleting an address never breaks.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_users_selected_address'
  ) THEN
    ALTER TABLE users
      ADD CONSTRAINT fk_users_selected_address
      FOREIGN KEY (selected_address_id) REFERENCES addresses(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS favorites (
  user_id TEXT NOT NULL REFERENCES users(firebase_uid) ON DELETE CASCADE,
  food_id TEXT NOT NULL REFERENCES food_items(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, food_id)
);

CREATE SEQUENCE IF NOT EXISTS support_ticket_seq START WITH 100001;

CREATE TABLE IF NOT EXISTS support_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_code TEXT NOT NULL UNIQUE DEFAULT ('REQ-' || nextval('support_ticket_seq')),
  user_id TEXT NOT NULL REFERENCES users(firebase_uid) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('Plans', 'Delivery', 'Payment', 'Preferences')),
  message TEXT NOT NULL CHECK (char_length(btrim(message)) BETWEEN 10 AND 2000),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_support_tickets_user_created
  ON support_tickets (user_id, created_at DESC);
