-- Stage 4-7 completion: payment-safe activation, curated menus, delivery flow,
-- support replies, feedback responses and per-user notification reads.

-- ── Subscriptions ───────────────────────────────────────────────────────────
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS address_id UUID REFERENCES addresses(id) ON DELETE SET NULL;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS price_amount NUMERIC(10,2) NOT NULL DEFAULT 0;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS currency CHAR(3) NOT NULL DEFAULT 'INR';
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS activated_at TIMESTAMPTZ;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;
UPDATE subscriptions s
SET price_amount = p.monthly_price
FROM plans p
WHERE s.plan_id = p.id AND s.price_amount = 0;

-- ── Users / food / staff ────────────────────────────────────────────────────
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE food_items ADD COLUMN IF NOT EXISTS image_url TEXT;
ALTER TABLE delivery_staff ADD COLUMN IF NOT EXISTS email TEXT;

-- ── Orders ──────────────────────────────────────────────────────────────────
ALTER TABLE orders ADD COLUMN IF NOT EXISTS address_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS ready_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ;
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_status_check;
ALTER TABLE orders ADD CONSTRAINT orders_status_check CHECK (
  status IN ('PREPARING','READY','ASSIGNED','ACCEPTED','PICKED_UP','OUT_FOR_DELIVERY','DELIVERED','CANCELLED','FAILED')
);

-- Remove accidental duplicate generated orders (keep the earliest row) before
-- enforcing database-level idempotency for scheduled meal generation.
DELETE FROM orders older
USING orders newer
WHERE older.subscription_id IS NOT NULL
  AND older.subscription_id = newer.subscription_id
  AND older.order_date = newer.order_date
  AND older.meal_type = newer.meal_type
  AND (older.created_at > newer.created_at
       OR (older.created_at = newer.created_at AND older.id > newer.id));

CREATE UNIQUE INDEX IF NOT EXISTS uq_orders_subscription_date_meal
  ON orders (subscription_id, order_date, meal_type)
  WHERE subscription_id IS NOT NULL;

-- ── Payments / events ───────────────────────────────────────────────────────
CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_razorpay_order
  ON payments (razorpay_order_id) WHERE razorpay_order_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_razorpay_payment
  ON payments (razorpay_payment_id) WHERE razorpay_payment_id IS NOT NULL;
ALTER TABLE payment_events ADD COLUMN IF NOT EXISTS provider_event_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_events_provider_event
  ON payment_events (provider_event_id) WHERE provider_event_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_payment_events_payment ON payment_events (payment_id, created_at DESC);

-- ── Delivery ────────────────────────────────────────────────────────────────
ALTER TABLE delivery_assignments ADD COLUMN IF NOT EXISTS out_for_delivery_at TIMESTAMPTZ;
ALTER TABLE delivery_assignments ADD COLUMN IF NOT EXISTS failed_at TIMESTAMPTZ;
ALTER TABLE delivery_assignments ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
CREATE INDEX IF NOT EXISTS idx_delivery_assignments_staff_status
  ON delivery_assignments (delivery_staff_id, status, assigned_at DESC);

-- ── Support tickets ─────────────────────────────────────────────────────────
ALTER TABLE support_tickets ADD COLUMN IF NOT EXISTS admin_response TEXT;
ALTER TABLE support_tickets ADD COLUMN IF NOT EXISTS responded_by TEXT;
ALTER TABLE support_tickets ADD COLUMN IF NOT EXISTS responded_at TIMESTAMPTZ;

-- ── Ratings / reviews ───────────────────────────────────────────────────────
ALTER TABLE ratings ADD COLUMN IF NOT EXISTS admin_response TEXT;
ALTER TABLE ratings ADD COLUMN IF NOT EXISTS responded_by TEXT;
ALTER TABLE ratings ADD COLUMN IF NOT EXISTS responded_at TIMESTAMPTZ;
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS admin_response TEXT;
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS responded_by TEXT;
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS responded_at TIMESTAMPTZ;

-- ── Per-user read tracking (needed for broadcast announcements) ─────────────
CREATE TABLE IF NOT EXISTS notification_reads (
  notification_id UUID NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(firebase_uid) ON DELETE CASCADE,
  read_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (notification_id, user_id)
);
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS created_by TEXT;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS reference_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS uq_notifications_reference_key
  ON notifications (reference_key) WHERE reference_key IS NOT NULL;
