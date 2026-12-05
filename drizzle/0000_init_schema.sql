CREATE TABLE "agency_invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"partner_agency_id" uuid NOT NULL,
	"email" varchar(255) NOT NULL,
	"role" varchar(50) NOT NULL,
	"token_hash" varchar(255) NOT NULL,
	"invited_by" uuid,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agency_invitations_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "chk_invitation_role" CHECK (role IN ('agency_admin', 'agency_agent'))
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_user_id" uuid,
	"action" varchar(100) NOT NULL,
	"entity_type" varchar(50) NOT NULL,
	"entity_id" uuid,
	"before_data" jsonb,
	"after_data" jsonb,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "b2b_invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invoice_number" varchar(100) NOT NULL,
	"partner_agency_id" uuid NOT NULL,
	"booking_id" uuid NOT NULL,
	"amount_due" numeric(12, 2) NOT NULL,
	"amount_paid" numeric(12, 2) DEFAULT 0 NOT NULL,
	"due_date" date NOT NULL,
	"status" varchar(50) DEFAULT 'unpaid' NOT NULL,
	"settled_at" timestamp with time zone,
	"verified_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "b2b_invoices_invoice_number_unique" UNIQUE("invoice_number"),
	CONSTRAINT "chk_invoice_status" CHECK (status IN ('unpaid', 'partially_paid', 'paid', 'overdue', 'void')),
	CONSTRAINT "chk_invoice_amount_due" CHECK (amount_due > 0),
	CONSTRAINT "chk_invoice_amount_paid" CHECK (amount_paid >= 0 AND amount_paid <= amount_due)
);
--> statement-breakpoint
CREATE TABLE "booking_access_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid NOT NULL,
	"token_hash" varchar(255) NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "booking_access_tokens_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "booking_participants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid NOT NULL,
	"full_name" varchar(255) NOT NULL,
	"participant_type" varchar(20) NOT NULL,
	"identity_number" varchar(100),
	"special_requests" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_participant_type" CHECK (participant_type IN ('adult','child'))
);
--> statement-breakpoint
CREATE TABLE "booking_status_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid NOT NULL,
	"old_status" varchar(50),
	"new_status" varchar(50) NOT NULL,
	"reason" text,
	"changed_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bookings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_reference" varchar(50) NOT NULL,
	"booking_channel" varchar(50) NOT NULL,
	"user_id" uuid,
	"partner_agency_id" uuid,
	"agency_booking_ref" varchar(100),
	"schedule_id" uuid NOT NULL,
	"wp_package_id" varchar(100) NOT NULL,
	"package_title_snapshot" varchar(255) NOT NULL,
	"contact_name" varchar(255) NOT NULL,
	"contact_email" varchar(255) NOT NULL,
	"contact_phone" varchar(50) NOT NULL,
	"adult_count" integer NOT NULL,
	"child_count" integer DEFAULT 0 NOT NULL,
	"pricing_tier_snapshot" varchar(50),
	"price_source" varchar(30) DEFAULT 'public' NOT NULL,
	"applied_discount_percent" numeric(5, 2),
	"unit_public_price_adult" numeric(12, 2) NOT NULL,
	"unit_public_price_child" numeric(12, 2) NOT NULL,
	"unit_applied_price_adult" numeric(12, 2) NOT NULL,
	"unit_applied_price_child" numeric(12, 2) NOT NULL,
	"total_public_amount" numeric(14, 2) NOT NULL,
	"total_amount" numeric(14, 2) NOT NULL,
	"currency" varchar(10) DEFAULT 'IDR' NOT NULL,
	"payment_plan" varchar(50) DEFAULT 'full' NOT NULL,
	"status" varchar(50) DEFAULT 'pending_payment' NOT NULL,
	"expires_at" timestamp with time zone,
	"balance_due_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bookings_booking_reference_unique" UNIQUE("booking_reference"),
	CONSTRAINT "chk_booking_channel" CHECK (booking_channel IN ('b2c_guest', 'b2c_registered', 'b2b_partner')),
	CONSTRAINT "chk_booking_status" CHECK (status IN ('pending_payment', 'partially_paid', 'confirmed', 'expired', 'cancelled', 'completed')),
	CONSTRAINT "chk_booking_plan" CHECK (payment_plan IN ('full', 'dp', 'b2b_credit')),
	CONSTRAINT "chk_booking_price_source" CHECK (price_source IN ('public', 'agency_override', 'tier_override', 'tier_discount')),
	CONSTRAINT "chk_booking_pax" CHECK (adult_count >= 1 AND child_count >= 0),
	CONSTRAINT "chk_booking_amounts" CHECK (unit_public_price_adult >= 0 AND unit_public_price_child >= 0 AND unit_applied_price_adult >= 0 AND unit_applied_price_child >= 0 AND total_public_amount >= 0 AND total_amount >= 0),
	CONSTRAINT "chk_booking_discount" CHECK (applied_discount_percent IS NULL OR (applied_discount_percent >= 0 AND applied_discount_percent <= 100)),
	CONSTRAINT "chk_booking_channel_identity" CHECK ((booking_channel = 'b2b_partner' AND partner_agency_id IS NOT NULL AND user_id IS NOT NULL) OR (booking_channel = 'b2c_registered' AND partner_agency_id IS NULL AND user_id IS NOT NULL) OR (booking_channel = 'b2c_guest' AND partner_agency_id IS NULL AND user_id IS NULL)),
	CONSTRAINT "chk_booking_credit_channel" CHECK (payment_plan <> 'b2b_credit' OR booking_channel = 'b2b_partner'),
	CONSTRAINT "chk_booking_pending_expiry" CHECK (status <> 'pending_payment' OR expires_at IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "email_outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid,
	"partner_agency_id" uuid,
	"recipient_email" varchar(255) NOT NULL,
	"template_name" varchar(100) NOT NULL,
	"locale" varchar(10) DEFAULT 'en' NOT NULL,
	"payload" jsonb NOT NULL,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_error" text,
	"notification_log_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_outbox_status" CHECK (status IN ('pending', 'sending', 'sent', 'failed'))
);
--> statement-breakpoint
CREATE TABLE "notification_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid,
	"partner_agency_id" uuid,
	"recipient_email" varchar(255) NOT NULL,
	"template_name" varchar(100) NOT NULL,
	"provider_message_id" varchar(255),
	"status" varchar(50) DEFAULT 'sent' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_notification_status" CHECK (status IN ('sent', 'delivered', 'bounced', 'failed'))
);
--> statement-breakpoint
CREATE TABLE "partner_agencies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agency_code" varchar(50) NOT NULL,
	"company_name" varchar(255) NOT NULL,
	"legal_business_name" varchar(255),
	"tax_id_npwp" varchar(50),
	"business_license_number" varchar(100),
	"contact_email" varchar(255) NOT NULL,
	"contact_phone" varchar(50) NOT NULL,
	"address" text,
	"logo_url" text,
	"voucher_footer_note" text,
	"tier_id" uuid NOT NULL,
	"status" varchar(50) DEFAULT 'pending_approval' NOT NULL,
	"allow_credit_payment" boolean DEFAULT false NOT NULL,
	"credit_limit" numeric(14, 2) DEFAULT 0 NOT NULL,
	"credit_used" numeric(14, 2) DEFAULT 0 NOT NULL,
	"payment_terms_days" integer DEFAULT 0 NOT NULL,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "partner_agencies_agency_code_unique" UNIQUE("agency_code"),
	CONSTRAINT "chk_agency_status" CHECK (status IN ('pending_approval', 'approved', 'rejected', 'suspended')),
	CONSTRAINT "chk_agency_credit_limit" CHECK (credit_limit >= 0),
	CONSTRAINT "chk_agency_credit_used" CHECK (credit_used >= 0 AND credit_used <= credit_limit),
	CONSTRAINT "chk_agency_terms" CHECK (payment_terms_days >= 0)
);
--> statement-breakpoint
CREATE TABLE "partner_tiers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(50) NOT NULL,
	"default_discount_percent" numeric(5, 2) DEFAULT 0 NOT NULL,
	"description" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "partner_tiers_name_unique" UNIQUE("name"),
	CONSTRAINT "chk_tier_discount_range" CHECK (default_discount_percent >= 0 AND default_discount_percent <= 100)
);
--> statement-breakpoint
CREATE TABLE "payment_webhook_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"payment_id" uuid,
	"event_id" varchar(255) NOT NULL,
	"event_type" varchar(100) NOT NULL,
	"payload" jsonb NOT NULL,
	"processed" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_webhook_events_event_id_unique" UNIQUE("event_id")
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid NOT NULL,
	"b2b_invoice_id" uuid,
	"payment_type" varchar(50) NOT NULL,
	"payment_method" varchar(50) NOT NULL,
	"provider" varchar(50),
	"idempotency_key" varchar(255) NOT NULL,
	"invoice_number" varchar(100) NOT NULL,
	"provider_reference" varchar(255),
	"amount" numeric(12, 2) NOT NULL,
	"payment_url" text,
	"status" varchar(50) DEFAULT 'pending' NOT NULL,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payments_idempotency_key_unique" UNIQUE("idempotency_key"),
	CONSTRAINT "payments_invoice_number_unique" UNIQUE("invoice_number"),
	CONSTRAINT "chk_payment_type" CHECK (payment_type IN ('full', 'dp', 'balance', 'invoice_settlement')),
	CONSTRAINT "chk_payment_method" CHECK (payment_method IN ('doku', 'bank_transfer_manual')),
	CONSTRAINT "chk_payment_status" CHECK (status IN ('pending', 'paid', 'failed', 'expired', 'refunded')),
	CONSTRAINT "chk_payment_amount" CHECK (amount > 0)
);
--> statement-breakpoint
CREATE TABLE "refunds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"payment_id" uuid NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"reason" text NOT NULL,
	"status" varchar(50) DEFAULT 'pending' NOT NULL,
	"processed_by" uuid,
	"processed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_refund_status" CHECK (status IN ('pending', 'processed', 'failed')),
	CONSTRAINT "chk_refund_amount" CHECK (amount > 0)
);
--> statement-breakpoint
CREATE TABLE "schedule_partner_prices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"schedule_id" uuid NOT NULL,
	"tier_id" uuid,
	"partner_agency_id" uuid,
	"net_price_adult" numeric(12, 2) NOT NULL,
	"net_price_child" numeric(12, 2) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_partner_price_target" CHECK ((tier_id IS NOT NULL AND partner_agency_id IS NULL) OR (tier_id IS NULL AND partner_agency_id IS NOT NULL)),
	CONSTRAINT "chk_partner_price_values" CHECK (net_price_adult >= 0 AND net_price_child >= 0)
);
--> statement-breakpoint
CREATE TABLE "tour_schedules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"wp_package_id" varchar(100) NOT NULL,
	"package_slug" varchar(255) NOT NULL,
	"departure_date" date NOT NULL,
	"return_date" date NOT NULL,
	"booking_cutoff_at" timestamp with time zone NOT NULL,
	"capacity" integer NOT NULL,
	"reserved_slots" integer DEFAULT 0 NOT NULL,
	"public_price_adult" numeric(12, 2) NOT NULL,
	"public_price_child" numeric(12, 2) NOT NULL,
	"currency" varchar(10) DEFAULT 'IDR' NOT NULL,
	"allow_dp" boolean DEFAULT false NOT NULL,
	"dp_percentage" numeric(5, 2),
	"status" varchar(50) DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_schedule_status" CHECK (status IN ('active', 'inactive')),
	CONSTRAINT "chk_schedule_dates" CHECK (return_date >= departure_date),
	CONSTRAINT "chk_schedule_capacity" CHECK (capacity > 0),
	CONSTRAINT "chk_schedule_reserved" CHECK (reserved_slots >= 0 AND reserved_slots <= capacity),
	CONSTRAINT "chk_schedule_prices" CHECK (public_price_adult >= 0 AND public_price_child >= 0),
	CONSTRAINT "chk_schedule_dp_range" CHECK (dp_percentage IS NULL OR (dp_percentage > 0 AND dp_percentage < 100)),
	CONSTRAINT "chk_schedule_dp_config" CHECK ((allow_dp = false AND dp_percentage IS NULL) OR (allow_dp = true AND dp_percentage IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" varchar(255) NOT NULL,
	"full_name" varchar(255) NOT NULL,
	"phone" varchar(50),
	"role" varchar(50) DEFAULT 'customer' NOT NULL,
	"partner_agency_id" uuid,
	"is_active" boolean DEFAULT true NOT NULL,
	"email_verified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_users_role" CHECK (role IN ('customer', 'agency_admin', 'agency_agent', 'ops_admin', 'super_admin')),
	CONSTRAINT "chk_b2b_user_agency" CHECK ((role IN ('agency_admin','agency_agent') AND partner_agency_id IS NOT NULL) OR (role NOT IN ('agency_admin','agency_agent') AND partner_agency_id IS NULL))
);
--> statement-breakpoint
ALTER TABLE "agency_invitations" ADD CONSTRAINT "agency_invitations_partner_agency_id_partner_agencies_id_fk" FOREIGN KEY ("partner_agency_id") REFERENCES "public"."partner_agencies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agency_invitations" ADD CONSTRAINT "agency_invitations_invited_by_users_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "b2b_invoices" ADD CONSTRAINT "b2b_invoices_partner_agency_id_partner_agencies_id_fk" FOREIGN KEY ("partner_agency_id") REFERENCES "public"."partner_agencies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "b2b_invoices" ADD CONSTRAINT "b2b_invoices_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "b2b_invoices" ADD CONSTRAINT "b2b_invoices_verified_by_users_id_fk" FOREIGN KEY ("verified_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_access_tokens" ADD CONSTRAINT "booking_access_tokens_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_participants" ADD CONSTRAINT "booking_participants_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_status_history" ADD CONSTRAINT "booking_status_history_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_status_history" ADD CONSTRAINT "booking_status_history_changed_by_users_id_fk" FOREIGN KEY ("changed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_partner_agency_id_partner_agencies_id_fk" FOREIGN KEY ("partner_agency_id") REFERENCES "public"."partner_agencies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_schedule_id_tour_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."tour_schedules"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_outbox" ADD CONSTRAINT "email_outbox_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_outbox" ADD CONSTRAINT "email_outbox_partner_agency_id_partner_agencies_id_fk" FOREIGN KEY ("partner_agency_id") REFERENCES "public"."partner_agencies"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_outbox" ADD CONSTRAINT "email_outbox_notification_log_id_notification_logs_id_fk" FOREIGN KEY ("notification_log_id") REFERENCES "public"."notification_logs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_logs" ADD CONSTRAINT "notification_logs_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_logs" ADD CONSTRAINT "notification_logs_partner_agency_id_partner_agencies_id_fk" FOREIGN KEY ("partner_agency_id") REFERENCES "public"."partner_agencies"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_agencies" ADD CONSTRAINT "partner_agencies_tier_id_partner_tiers_id_fk" FOREIGN KEY ("tier_id") REFERENCES "public"."partner_tiers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_agencies" ADD CONSTRAINT "partner_agencies_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_webhook_events" ADD CONSTRAINT "payment_webhook_events_payment_id_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_b2b_invoice_id_b2b_invoices_id_fk" FOREIGN KEY ("b2b_invoice_id") REFERENCES "public"."b2b_invoices"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_payment_id_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_processed_by_users_id_fk" FOREIGN KEY ("processed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_partner_prices" ADD CONSTRAINT "schedule_partner_prices_schedule_id_tour_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."tour_schedules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_partner_prices" ADD CONSTRAINT "schedule_partner_prices_tier_id_partner_tiers_id_fk" FOREIGN KEY ("tier_id") REFERENCES "public"."partner_tiers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_partner_prices" ADD CONSTRAINT "schedule_partner_prices_partner_agency_id_partner_agencies_id_fk" FOREIGN KEY ("partner_agency_id") REFERENCES "public"."partner_agencies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_partner_agency_id_partner_agencies_id_fk" FOREIGN KEY ("partner_agency_id") REFERENCES "public"."partner_agencies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_invitations_agency" ON "agency_invitations" USING btree ("partner_agency_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_invitation_open_email" ON "agency_invitations" USING btree ("partner_agency_id",lower("email")) WHERE accepted_at IS NULL AND revoked_at IS NULL;--> statement-breakpoint
CREATE INDEX "idx_audit_entity" ON "audit_logs" USING btree ("entity_type","entity_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_audit_actor" ON "audit_logs" USING btree ("actor_user_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_b2b_invoices_agency_status" ON "b2b_invoices" USING btree ("partner_agency_id","status","due_date");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_b2b_invoice_active_booking" ON "b2b_invoices" USING btree ("booking_id") WHERE status <> 'void';--> statement-breakpoint
CREATE INDEX "idx_access_tokens_booking" ON "booking_access_tokens" USING btree ("booking_id");--> statement-breakpoint
CREATE INDEX "idx_participants_booking" ON "booking_participants" USING btree ("booking_id");--> statement-breakpoint
CREATE INDEX "idx_status_history_booking" ON "booking_status_history" USING btree ("booking_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_bookings_schedule" ON "bookings" USING btree ("schedule_id");--> statement-breakpoint
CREATE INDEX "idx_bookings_channel_created" ON "bookings" USING btree ("booking_channel","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_bookings_agency_created" ON "bookings" USING btree ("partner_agency_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_bookings_user_created" ON "bookings" USING btree ("user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_bookings_email_created" ON "bookings" USING btree (lower("contact_email"),"created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_bookings_expiration_worker" ON "bookings" USING btree ("status","expires_at") WHERE status = 'pending_payment';--> statement-breakpoint
CREATE INDEX "idx_bookings_balance_due" ON "bookings" USING btree ("balance_due_at") WHERE status = 'partially_paid';--> statement-breakpoint
CREATE INDEX "idx_email_outbox_due" ON "email_outbox" USING btree ("status","next_attempt_at") WHERE status IN ('pending','failed');--> statement-breakpoint
CREATE INDEX "idx_notification_logs_booking" ON "notification_logs" USING btree ("booking_id");--> statement-breakpoint
CREATE INDEX "idx_notification_logs_provider_msg" ON "notification_logs" USING btree ("provider_message_id");--> statement-breakpoint
CREATE INDEX "idx_partner_agencies_tier" ON "partner_agencies" USING btree ("tier_id");--> statement-breakpoint
CREATE INDEX "idx_partner_agencies_status" ON "partner_agencies" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_webhook_events_payment" ON "payment_webhook_events" USING btree ("payment_id");--> statement-breakpoint
CREATE INDEX "idx_payments_booking_status" ON "payments" USING btree ("booking_id","status");--> statement-breakpoint
CREATE INDEX "idx_payments_invoice" ON "payments" USING btree ("b2b_invoice_id");--> statement-breakpoint
CREATE INDEX "idx_payments_provider_ref" ON "payments" USING btree ("provider_reference");--> statement-breakpoint
CREATE INDEX "idx_refunds_payment" ON "refunds" USING btree ("payment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_schedule_tier_price" ON "schedule_partner_prices" USING btree ("schedule_id","tier_id") WHERE tier_id IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_schedule_agency_price" ON "schedule_partner_prices" USING btree ("schedule_id","partner_agency_id") WHERE partner_agency_id IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_tour_schedules_lookup" ON "tour_schedules" USING btree ("wp_package_id","departure_date","status");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_users_email_lower" ON "users" USING btree (lower("email"));--> statement-breakpoint
CREATE INDEX "idx_users_partner_agency" ON "users" USING btree ("partner_agency_id");