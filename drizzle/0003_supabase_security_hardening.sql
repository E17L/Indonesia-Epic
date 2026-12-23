-- Supabase & Postgres security hardening:
-- 1. Enable RLS + updated_at trigger on newsletter_subscribers (matches ADR-02).
-- 2. Switch v_schedule_capacity_drift to security_invoker = true (Postgres 15+).
-- 3. Pin search_path on all custom functions and restrict PUBLIC/Data-API access.

ALTER TABLE "newsletter_subscribers" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER trg_newsletter_subscribers_updated_at
  BEFORE UPDATE ON "newsletter_subscribers"
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
ALTER VIEW "public"."v_schedule_capacity_drift" SET (security_invoker = true);
--> statement-breakpoint
ALTER FUNCTION "public"."set_updated_at"() SET search_path = public, pg_temp;
--> statement-breakpoint
ALTER FUNCTION "public"."enforce_booking_status_transition"() SET search_path = public, pg_temp;
--> statement-breakpoint
ALTER FUNCTION "public"."enforce_booking_snapshot_immutability"() SET search_path = public, pg_temp;
--> statement-breakpoint
ALTER FUNCTION "public"."enforce_b2b_booker_agency"() SET search_path = public, pg_temp;
--> statement-breakpoint
ALTER FUNCTION "public"."prevent_hard_delete"() SET search_path = public, pg_temp;
--> statement-breakpoint
ALTER FUNCTION "public"."expire_pending_bookings"() SET search_path = public, pg_temp;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "public"."expire_pending_bookings"() FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION "public"."expire_pending_bookings"() FROM anon;
    REVOKE ALL ON TABLE "public"."v_schedule_capacity_drift" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON FUNCTION "public"."expire_pending_bookings"() FROM authenticated;
    REVOKE ALL ON TABLE "public"."v_schedule_capacity_drift" FROM authenticated;
  END IF;
END;
$$;
