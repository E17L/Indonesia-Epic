-- Custom migration: business invariants that Drizzle cannot express.
-- See docs/DECISIONS.md §3 (D7, D3, D11, BR-5, BR-10, R9) and docs/DATABASE.md §7.3.

-- D7: updated_at maintenance --------------------------------------------------
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
--> statement-breakpoint
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'users','partner_tiers','partner_agencies','tour_schedules','schedule_partner_prices',
    'bookings','booking_participants','b2b_invoices','payments','email_outbox'
  ] LOOP
    EXECUTE format('CREATE TRIGGER trg_%1$s_updated_at BEFORE UPDATE ON %1$I FOR EACH ROW EXECUTE FUNCTION set_updated_at()', t);
  END LOOP;
END;
$$;
--> statement-breakpoint

-- D11: booking status state machine ------------------------------------------
CREATE OR REPLACE FUNCTION enforce_booking_status_transition() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = OLD.status THEN
    RETURN NEW;
  END IF;
  IF NOT (
       (OLD.status = 'pending_payment' AND NEW.status IN ('partially_paid','confirmed','expired','cancelled'))
    OR (OLD.status = 'partially_paid'  AND NEW.status IN ('confirmed','cancelled'))
    OR (OLD.status = 'confirmed'       AND NEW.status IN ('completed','cancelled'))
    OR (OLD.status = 'completed'       AND NEW.status IN ('cancelled'))
    OR (OLD.status = 'expired'         AND NEW.status IN ('confirmed'))
  ) THEN
    RAISE EXCEPTION 'INVALID_BOOKING_STATUS_TRANSITION: % -> %', OLD.status, NEW.status
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER trg_bookings_status_transition
  BEFORE UPDATE OF status ON bookings
  FOR EACH ROW EXECUTE FUNCTION enforce_booking_status_transition();
--> statement-breakpoint

-- BR-5: booking snapshots are immutable ---------------------------------------
CREATE OR REPLACE FUNCTION enforce_booking_snapshot_immutability() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.schedule_id, NEW.wp_package_id, NEW.package_title_snapshot, NEW.adult_count, NEW.child_count,
      NEW.pricing_tier_snapshot, NEW.price_source, NEW.applied_discount_percent,
      NEW.unit_public_price_adult, NEW.unit_public_price_child,
      NEW.unit_applied_price_adult, NEW.unit_applied_price_child,
      NEW.total_public_amount, NEW.total_amount, NEW.currency, NEW.payment_plan,
      NEW.booking_reference, NEW.partner_agency_id)
     IS DISTINCT FROM
     (OLD.schedule_id, OLD.wp_package_id, OLD.package_title_snapshot, OLD.adult_count, OLD.child_count,
      OLD.pricing_tier_snapshot, OLD.price_source, OLD.applied_discount_percent,
      OLD.unit_public_price_adult, OLD.unit_public_price_child,
      OLD.unit_applied_price_adult, OLD.unit_applied_price_child,
      OLD.total_public_amount, OLD.total_amount, OLD.currency, OLD.payment_plan,
      OLD.booking_reference, OLD.partner_agency_id)
  THEN
    RAISE EXCEPTION 'BOOKING_SNAPSHOT_IMMUTABLE' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER trg_bookings_snapshot_immutable
  BEFORE UPDATE ON bookings
  FOR EACH ROW EXECUTE FUNCTION enforce_booking_snapshot_immutability();
--> statement-breakpoint

-- D3: B2B booker must belong to the booking agency ----------------------------
CREATE OR REPLACE FUNCTION enforce_b2b_booker_agency() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.booking_channel = 'b2b_partner'
     AND NEW.user_id IS NOT NULL
     AND NEW.partner_agency_id IS NOT NULL
     AND NOT EXISTS (
    SELECT 1 FROM users u
    WHERE u.id = NEW.user_id
      AND u.partner_agency_id = NEW.partner_agency_id
      AND u.role IN ('agency_admin','agency_agent')
  ) THEN
    RAISE EXCEPTION 'B2B_BOOKER_AGENCY_MISMATCH' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER trg_bookings_b2b_booker
  BEFORE INSERT OR UPDATE OF user_id, booking_channel ON bookings
  FOR EACH ROW EXECUTE FUNCTION enforce_b2b_booker_agency();
--> statement-breakpoint

-- BR-10: financial records are never hard-deleted ------------------------------
CREATE OR REPLACE FUNCTION prevent_hard_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'HARD_DELETE_FORBIDDEN on %', TG_TABLE_NAME USING ERRCODE = 'restrict_violation';
END;
$$;
--> statement-breakpoint
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['bookings','payments','b2b_invoices','refunds','booking_status_history','audit_logs'] LOOP
    EXECUTE format('CREATE TRIGGER trg_%1$s_no_delete BEFORE DELETE ON %1$I FOR EACH ROW EXECUTE FUNCTION prevent_hard_delete()', t);
  END LOOP;
END;
$$;
--> statement-breakpoint

-- FR-16 / DATABASE.md §7.3: idempotent expiration & capacity release ----------
CREATE OR REPLACE FUNCTION expire_pending_bookings() RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
  v_count integer;
BEGIN
  WITH expired AS (
    UPDATE bookings
       SET status = 'expired'
     WHERE status = 'pending_payment'
       AND expires_at < now()
    RETURNING id, schedule_id, (adult_count + child_count) AS released_slots
  ),
  history AS (
    INSERT INTO booking_status_history (booking_id, old_status, new_status, reason)
    SELECT id, 'pending_payment', 'expired', 'Expired by pg_cron' FROM expired
  ),
  expired_payments AS (
    UPDATE payments p
       SET status = 'expired'
      FROM expired e
     WHERE p.booking_id = e.id
       AND p.status = 'pending'
  ),
  released AS (
    SELECT schedule_id, SUM(released_slots)::int AS total_released
      FROM expired
     GROUP BY schedule_id
  ),
  capacity AS (
    UPDATE tour_schedules ts
       SET reserved_slots = GREATEST(0, ts.reserved_slots - r.total_released)
      FROM released r
     WHERE ts.id = r.schedule_id
  )
  SELECT COUNT(*) INTO v_count FROM expired;
  RETURN v_count;
END;
$$;
--> statement-breakpoint

-- R9: capacity reconciliation --------------------------------------------------
CREATE OR REPLACE VIEW v_schedule_capacity_drift AS
SELECT ts.id AS schedule_id,
       ts.reserved_slots,
       COALESCE(SUM(b.adult_count + b.child_count), 0)::int AS expected_reserved_slots
  FROM tour_schedules ts
  LEFT JOIN bookings b
    ON b.schedule_id = ts.id
   AND b.status IN ('pending_payment','partially_paid','confirmed','completed')
 GROUP BY ts.id, ts.reserved_slots
HAVING ts.reserved_slots <> COALESCE(SUM(b.adult_count + b.child_count), 0);
--> statement-breakpoint

-- ADR-02: RLS as defence-in-depth (no policies => deny for anon/authenticated) -
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'users','partner_tiers','partner_agencies','tour_schedules','schedule_partner_prices','bookings',
    'booking_participants','payments','b2b_invoices','payment_webhook_events','booking_access_tokens',
    'booking_status_history','refunds','notification_logs','audit_logs','email_outbox','agency_invitations'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END;
$$;
--> statement-breakpoint

-- Reference data: placeholder tiers (DECISIONS.md B-01) -------------------------
INSERT INTO partner_tiers (name, default_discount_percent, description) VALUES
  ('Bronze', 10, 'Placeholder default tier'),
  ('Silver', 15, 'Placeholder'),
  ('Gold',   20, 'Placeholder')
ON CONFLICT (name) DO NOTHING;
--> statement-breakpoint

-- pg_cron schedule (Supabase). Skipped where pg_cron is unavailable
-- (e.g. embedded test Postgres); tests call expire_pending_bookings() directly.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron') THEN
    CREATE EXTENSION IF NOT EXISTS pg_cron;
    PERFORM cron.schedule('expire-pending-bookings', '* * * * *', 'SELECT expire_pending_bookings()');
  END IF;
END;
$$;
