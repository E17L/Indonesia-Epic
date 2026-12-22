/**
 * Transactional core schema — mirrors docs/DATABASE.md with the corrections
 * recorded in docs/DECISIONS.md §3. Business invariants that Drizzle cannot
 * express (triggers, functions, pg_cron) live in custom SQL migrations.
 */
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().defaultRandom();
const ts = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => ts("created_at").notNull().defaultNow();
const updatedAt = () => ts("updated_at").notNull().defaultNow();
const money = (name: string, precision = 14) =>
  numeric(name, { precision, scale: 2, mode: "number" });

/* ------------------------------------------------------------------ */
/* Enumerations (CHECK-based, see DATABASE.md)                         */
/* ------------------------------------------------------------------ */
export const USER_ROLES = ["customer", "agency_admin", "agency_agent", "ops_admin", "super_admin"] as const;
export const AGENCY_STATUSES = ["pending_approval", "approved", "rejected", "suspended"] as const;
export const SCHEDULE_STATUSES = ["active", "inactive"] as const; // C6: `full` is derived
export const BOOKING_CHANNELS = ["b2c_guest", "b2c_registered", "b2b_partner"] as const;
export const PAYMENT_PLANS = ["full", "dp", "b2b_credit"] as const;
export const BOOKING_STATUSES = ["pending_payment", "partially_paid", "confirmed", "expired", "cancelled", "completed"] as const;
/** Statuses that hold seats in tour_schedules.reserved_slots. */
export const CAPACITY_HOLDING_STATUSES = ["pending_payment", "partially_paid", "confirmed", "completed"] as const;
export const PRICE_SOURCES = ["public", "agency_override", "tier_override", "tier_discount"] as const;
export const PAYMENT_TYPES = ["full", "dp", "balance", "invoice_settlement"] as const;
export const PAYMENT_METHODS = ["doku", "bank_transfer_manual"] as const; // C5
export const PAYMENT_STATUSES = ["pending", "paid", "failed", "expired", "refunded"] as const;
export const INVOICE_STATUSES = ["unpaid", "partially_paid", "paid", "overdue", "void"] as const;
export const REFUND_STATUSES = ["pending", "processed", "failed"] as const;
export const NOTIFICATION_STATUSES = ["sent", "delivered", "bounced", "failed"] as const;
export const OUTBOX_STATUSES = ["pending", "sending", "sent", "failed"] as const;
export const INVITATION_ROLES = ["agency_admin", "agency_agent"] as const;
export const NEWSLETTER_STATUSES = ["subscribed", "unsubscribed"] as const;

export type UserRole = (typeof USER_ROLES)[number];
export type BookingStatus = (typeof BOOKING_STATUSES)[number];
export type BookingChannel = (typeof BOOKING_CHANNELS)[number];
export type PriceSource = (typeof PRICE_SOURCES)[number];

const inList = (col: string, values: readonly string[]) =>
  sql.raw(`${col} IN (${values.map((v) => `'${v}'`).join(", ")})`);

/* ------------------------------------------------------------------ */
/* A. users                                                            */
/* ------------------------------------------------------------------ */
export const users = pgTable(
  "users",
  {
    id: id(), // Phase 3: equals auth.users.id (ADR-02)
    email: varchar("email", { length: 255 }).notNull(),
    fullName: varchar("full_name", { length: 255 }).notNull(),
    phone: varchar("phone", { length: 50 }),
    role: varchar("role", { length: 50 }).$type<UserRole>().notNull().default("customer"),
    partnerAgencyId: uuid("partner_agency_id").references((): AnyPgColumn => partnerAgencies.id, {
      onDelete: "restrict", // C3
    }),
    isActive: boolean("is_active").notNull().default(true),
    emailVerifiedAt: ts("email_verified_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("uq_users_email_lower").on(sql`lower(${t.email})`), // D8
    index("idx_users_partner_agency").on(t.partnerAgencyId),
    check("chk_users_role", inList("role", USER_ROLES)),
    check(
      "chk_b2b_user_agency",
      sql`(role IN ('agency_admin','agency_agent') AND partner_agency_id IS NOT NULL) OR (role NOT IN ('agency_admin','agency_agent') AND partner_agency_id IS NULL)`,
    ),
  ],
);

/* ------------------------------------------------------------------ */
/* B. partner_tiers                                                    */
/* ------------------------------------------------------------------ */
export const partnerTiers = pgTable(
  "partner_tiers",
  {
    id: id(),
    name: varchar("name", { length: 50 }).notNull().unique(),
    defaultDiscountPercent: numeric("default_discount_percent", { precision: 5, scale: 2, mode: "number" })
      .notNull()
      .default(0),
    description: text("description"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  () => [
    check("chk_tier_discount_range", sql`default_discount_percent >= 0 AND default_discount_percent <= 100`),
  ],
);

/* ------------------------------------------------------------------ */
/* C. partner_agencies                                                 */
/* ------------------------------------------------------------------ */
export const partnerAgencies = pgTable(
  "partner_agencies",
  {
    id: id(),
    agencyCode: varchar("agency_code", { length: 50 }).notNull().unique(),
    companyName: varchar("company_name", { length: 255 }).notNull(),
    legalBusinessName: varchar("legal_business_name", { length: 255 }),
    taxIdNpwp: varchar("tax_id_npwp", { length: 50 }),
    businessLicenseNumber: varchar("business_license_number", { length: 100 }),
    contactEmail: varchar("contact_email", { length: 255 }).notNull(),
    contactPhone: varchar("contact_phone", { length: 50 }).notNull(),
    address: text("address"),
    logoUrl: text("logo_url"),
    voucherFooterNote: text("voucher_footer_note"),
    tierId: uuid("tier_id")
      .notNull()
      .references(() => partnerTiers.id, { onDelete: "restrict" }),
    status: varchar("status", { length: 50 }).notNull().default("pending_approval"),
    allowCreditPayment: boolean("allow_credit_payment").notNull().default(false),
    creditLimit: money("credit_limit").notNull().default(0),
    creditUsed: money("credit_used").notNull().default(0),
    paymentTermsDays: integer("payment_terms_days").notNull().default(0),
    approvedBy: uuid("approved_by").references((): AnyPgColumn => users.id, { onDelete: "set null" }),
    approvedAt: ts("approved_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("idx_partner_agencies_tier").on(t.tierId),
    index("idx_partner_agencies_status").on(t.status),
    check("chk_agency_status", inList("status", AGENCY_STATUSES)),
    check("chk_agency_credit_limit", sql`credit_limit >= 0`),
    check("chk_agency_credit_used", sql`credit_used >= 0 AND credit_used <= credit_limit`),
    check("chk_agency_terms", sql`payment_terms_days >= 0`),
  ],
);

/* ------------------------------------------------------------------ */
/* D. tour_schedules — shared capacity pool                            */
/* ------------------------------------------------------------------ */
export const tourSchedules = pgTable(
  "tour_schedules",
  {
    id: id(),
    wpPackageId: varchar("wp_package_id", { length: 100 }).notNull(),
    packageSlug: varchar("package_slug", { length: 255 }).notNull(),
    departureDate: date("departure_date").notNull(),
    returnDate: date("return_date").notNull(),
    bookingCutoffAt: ts("booking_cutoff_at").notNull(),
    capacity: integer("capacity").notNull(),
    reservedSlots: integer("reserved_slots").notNull().default(0),
    publicPriceAdult: money("public_price_adult", 12).notNull(),
    publicPriceChild: money("public_price_child", 12).notNull(),
    currency: varchar("currency", { length: 10 }).notNull().default("IDR"),
    allowDp: boolean("allow_dp").notNull().default(false),
    dpPercentage: numeric("dp_percentage", { precision: 5, scale: 2, mode: "number" }),
    status: varchar("status", { length: 50 }).notNull().default("active"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("idx_tour_schedules_lookup").on(t.wpPackageId, t.departureDate, t.status),
    check("chk_schedule_status", inList("status", SCHEDULE_STATUSES)),
    check("chk_schedule_dates", sql`return_date >= departure_date`),
    check("chk_schedule_capacity", sql`capacity > 0`),
    check("chk_schedule_reserved", sql`reserved_slots >= 0 AND reserved_slots <= capacity`),
    check("chk_schedule_prices", sql`public_price_adult >= 0 AND public_price_child >= 0`),
    check("chk_schedule_dp_range", sql`dp_percentage IS NULL OR (dp_percentage > 0 AND dp_percentage < 100)`),
    check(
      "chk_schedule_dp_config",
      sql`(allow_dp = false AND dp_percentage IS NULL) OR (allow_dp = true AND dp_percentage IS NOT NULL)`,
    ),
  ],
);

/* ------------------------------------------------------------------ */
/* E. schedule_partner_prices                                          */
/* ------------------------------------------------------------------ */
export const schedulePartnerPrices = pgTable(
  "schedule_partner_prices",
  {
    id: id(),
    scheduleId: uuid("schedule_id")
      .notNull()
      .references(() => tourSchedules.id, { onDelete: "cascade" }),
    tierId: uuid("tier_id").references(() => partnerTiers.id, { onDelete: "cascade" }),
    partnerAgencyId: uuid("partner_agency_id").references(() => partnerAgencies.id, { onDelete: "cascade" }),
    netPriceAdult: money("net_price_adult", 12).notNull(),
    netPriceChild: money("net_price_child", 12).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("uq_schedule_tier_price").on(t.scheduleId, t.tierId).where(sql`tier_id IS NOT NULL`),
    uniqueIndex("uq_schedule_agency_price")
      .on(t.scheduleId, t.partnerAgencyId)
      .where(sql`partner_agency_id IS NOT NULL`),
    check(
      "chk_partner_price_target",
      sql`(tier_id IS NOT NULL AND partner_agency_id IS NULL) OR (tier_id IS NULL AND partner_agency_id IS NOT NULL)`,
    ),
    check("chk_partner_price_values", sql`net_price_adult >= 0 AND net_price_child >= 0`),
  ],
);

/* ------------------------------------------------------------------ */
/* F. bookings                                                         */
/* ------------------------------------------------------------------ */
export const bookings = pgTable(
  "bookings",
  {
    id: id(),
    bookingReference: varchar("booking_reference", { length: 50 }).notNull().unique(),
    bookingChannel: varchar("booking_channel", { length: 50 }).$type<BookingChannel>().notNull(),
    /** Booker. For B2B this is `booked_by_user_id` (FR-10). */
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    partnerAgencyId: uuid("partner_agency_id").references(() => partnerAgencies.id, { onDelete: "restrict" }),
    agencyBookingRef: varchar("agency_booking_ref", { length: 100 }),
    scheduleId: uuid("schedule_id")
      .notNull()
      .references(() => tourSchedules.id, { onDelete: "restrict" }),
    wpPackageId: varchar("wp_package_id", { length: 100 }).notNull(),
    packageTitleSnapshot: varchar("package_title_snapshot", { length: 255 }).notNull(),
    contactName: varchar("contact_name", { length: 255 }).notNull(),
    contactEmail: varchar("contact_email", { length: 255 }).notNull(),
    contactPhone: varchar("contact_phone", { length: 50 }).notNull(),
    adultCount: integer("adult_count").notNull(),
    childCount: integer("child_count").notNull().default(0),
    pricingTierSnapshot: varchar("pricing_tier_snapshot", { length: 50 }),
    priceSource: varchar("price_source", { length: 30 }).$type<PriceSource>().notNull().default("public"), // D12
    appliedDiscountPercent: numeric("applied_discount_percent", { precision: 5, scale: 2, mode: "number" }), // D12
    unitPublicPriceAdult: money("unit_public_price_adult", 12).notNull(),
    unitPublicPriceChild: money("unit_public_price_child", 12).notNull(),
    unitAppliedPriceAdult: money("unit_applied_price_adult", 12).notNull(),
    unitAppliedPriceChild: money("unit_applied_price_child", 12).notNull(),
    totalPublicAmount: money("total_public_amount").notNull(),
    totalAmount: money("total_amount").notNull(),
    currency: varchar("currency", { length: 10 }).notNull().default("IDR"),
    paymentPlan: varchar("payment_plan", { length: 50 }).notNull().default("full"),
    status: varchar("status", { length: 50 }).$type<BookingStatus>().notNull().default("pending_payment"),
    expiresAt: ts("expires_at"),
    balanceDueAt: ts("balance_due_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("idx_bookings_schedule").on(t.scheduleId),
    index("idx_bookings_channel_created").on(t.bookingChannel, t.createdAt.desc()),
    index("idx_bookings_agency_created").on(t.partnerAgencyId, t.createdAt.desc()),
    index("idx_bookings_user_created").on(t.userId, t.createdAt.desc()),
    index("idx_bookings_email_created").on(sql`lower(${t.contactEmail})`, t.createdAt.desc()),
    index("idx_bookings_expiration_worker").on(t.status, t.expiresAt).where(sql`status = 'pending_payment'`),
    index("idx_bookings_balance_due").on(t.balanceDueAt).where(sql`status = 'partially_paid'`),
    check("chk_booking_channel", inList("booking_channel", BOOKING_CHANNELS)),
    check("chk_booking_status", inList("status", BOOKING_STATUSES)),
    check("chk_booking_plan", inList("payment_plan", PAYMENT_PLANS)),
    check("chk_booking_price_source", inList("price_source", PRICE_SOURCES)),
    check("chk_booking_pax", sql`adult_count >= 1 AND child_count >= 0`),
    check(
      "chk_booking_amounts",
      sql`unit_public_price_adult >= 0 AND unit_public_price_child >= 0 AND unit_applied_price_adult >= 0 AND unit_applied_price_child >= 0 AND total_public_amount >= 0 AND total_amount >= 0`,
    ),
    check(
      "chk_booking_discount",
      sql`applied_discount_percent IS NULL OR (applied_discount_percent >= 0 AND applied_discount_percent <= 100)`,
    ),
    check(
      "chk_booking_channel_identity",
      sql`(booking_channel = 'b2b_partner' AND partner_agency_id IS NOT NULL AND user_id IS NOT NULL) OR (booking_channel = 'b2c_registered' AND partner_agency_id IS NULL AND user_id IS NOT NULL) OR (booking_channel = 'b2c_guest' AND partner_agency_id IS NULL AND user_id IS NULL)`,
    ),
    check(
      "chk_booking_credit_channel",
      sql`payment_plan <> 'b2b_credit' OR booking_channel = 'b2b_partner'`,
    ),
    check("chk_booking_pending_expiry", sql`status <> 'pending_payment' OR expires_at IS NOT NULL`),
  ],
);

/* ------------------------------------------------------------------ */
/* G. booking_participants                                             */
/* ------------------------------------------------------------------ */
export const bookingParticipants = pgTable(
  "booking_participants",
  {
    id: id(),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => bookings.id, { onDelete: "cascade" }),
    fullName: varchar("full_name", { length: 255 }).notNull(),
    participantType: varchar("participant_type", { length: 20 }).$type<"adult" | "child">().notNull(),
    identityNumber: varchar("identity_number", { length: 100 }),
    specialRequests: text("special_requests"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("idx_participants_booking").on(t.bookingId),
    check("chk_participant_type", sql`participant_type IN ('adult','child')`),
  ],
);

/* ------------------------------------------------------------------ */
/* I. b2b_invoices (declared before payments for FK)                   */
/* ------------------------------------------------------------------ */
export const b2bInvoices = pgTable(
  "b2b_invoices",
  {
    id: id(),
    invoiceNumber: varchar("invoice_number", { length: 100 }).notNull().unique(),
    partnerAgencyId: uuid("partner_agency_id")
      .notNull()
      .references(() => partnerAgencies.id, { onDelete: "restrict" }),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => bookings.id, { onDelete: "restrict" }),
    amountDue: money("amount_due", 12).notNull(),
    amountPaid: money("amount_paid", 12).notNull().default(0),
    dueDate: date("due_date").notNull(),
    status: varchar("status", { length: 50 }).notNull().default("unpaid"),
    settledAt: ts("settled_at"),
    verifiedBy: uuid("verified_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("idx_b2b_invoices_agency_status").on(t.partnerAgencyId, t.status, t.dueDate),
    uniqueIndex("uq_b2b_invoice_active_booking").on(t.bookingId).where(sql`status <> 'void'`), // D5
    check("chk_invoice_status", inList("status", INVOICE_STATUSES)),
    check("chk_invoice_amount_due", sql`amount_due > 0`),
    check("chk_invoice_amount_paid", sql`amount_paid >= 0 AND amount_paid <= amount_due`),
  ],
);

/* ------------------------------------------------------------------ */
/* H. payments                                                         */
/* ------------------------------------------------------------------ */
export const payments = pgTable(
  "payments",
  {
    id: id(),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => bookings.id, { onDelete: "restrict" }),
    b2bInvoiceId: uuid("b2b_invoice_id").references(() => b2bInvoices.id, { onDelete: "set null" }),
    paymentType: varchar("payment_type", { length: 50 }).notNull(),
    paymentMethod: varchar("payment_method", { length: 50 }).notNull(),
    provider: varchar("provider", { length: 50 }), // C11: no default
    idempotencyKey: varchar("idempotency_key", { length: 255 }).notNull().unique(),
    invoiceNumber: varchar("invoice_number", { length: 100 }).notNull().unique(),
    providerReference: varchar("provider_reference", { length: 255 }),
    amount: money("amount", 12).notNull(),
    paymentUrl: text("payment_url"),
    status: varchar("status", { length: 50 }).notNull().default("pending"),
    paidAt: ts("paid_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("idx_payments_booking_status").on(t.bookingId, t.status),
    index("idx_payments_invoice").on(t.b2bInvoiceId),
    index("idx_payments_provider_ref").on(t.providerReference),
    check("chk_payment_type", inList("payment_type", PAYMENT_TYPES)),
    check("chk_payment_method", inList("payment_method", PAYMENT_METHODS)),
    check("chk_payment_status", inList("status", PAYMENT_STATUSES)),
    check("chk_payment_amount", sql`amount > 0`),
  ],
);

/* ------------------------------------------------------------------ */
/* J. payment_webhook_events                                           */
/* ------------------------------------------------------------------ */
export const paymentWebhookEvents = pgTable(
  "payment_webhook_events",
  {
    id: id(),
    paymentId: uuid("payment_id").references(() => payments.id, { onDelete: "set null" }),
    eventId: varchar("event_id", { length: 255 }).notNull().unique(),
    eventType: varchar("event_type", { length: 100 }).notNull(),
    payload: jsonb("payload").notNull(),
    processed: boolean("processed").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("idx_webhook_events_payment").on(t.paymentId)],
);

/* ------------------------------------------------------------------ */
/* K. booking_access_tokens                                            */
/* ------------------------------------------------------------------ */
export const bookingAccessTokens = pgTable(
  "booking_access_tokens",
  {
    id: id(),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => bookings.id, { onDelete: "cascade" }),
    tokenHash: varchar("token_hash", { length: 255 }).notNull().unique(),
    expiresAt: ts("expires_at").notNull(),
    usedAt: ts("used_at"),
    createdAt: createdAt(),
  },
  (t) => [index("idx_access_tokens_booking").on(t.bookingId)],
);

/* ------------------------------------------------------------------ */
/* L. booking_status_history                                           */
/* ------------------------------------------------------------------ */
export const bookingStatusHistory = pgTable(
  "booking_status_history",
  {
    id: id(),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => bookings.id, { onDelete: "cascade" }),
    oldStatus: varchar("old_status", { length: 50 }),
    newStatus: varchar("new_status", { length: 50 }).notNull(),
    reason: text("reason"),
    changedBy: uuid("changed_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("idx_status_history_booking").on(t.bookingId, t.createdAt)],
);

/* ------------------------------------------------------------------ */
/* M. refunds                                                          */
/* ------------------------------------------------------------------ */
export const refunds = pgTable(
  "refunds",
  {
    id: id(),
    paymentId: uuid("payment_id")
      .notNull()
      .references(() => payments.id, { onDelete: "restrict" }),
    amount: money("amount", 12).notNull(),
    reason: text("reason").notNull(),
    status: varchar("status", { length: 50 }).notNull().default("pending"),
    processedBy: uuid("processed_by").references(() => users.id, { onDelete: "set null" }),
    processedAt: ts("processed_at"),
    createdAt: createdAt(),
  },
  (t) => [
    index("idx_refunds_payment").on(t.paymentId),
    check("chk_refund_status", inList("status", REFUND_STATUSES)),
    check("chk_refund_amount", sql`amount > 0`),
  ],
);

/* ------------------------------------------------------------------ */
/* N. notification_logs                                                */
/* ------------------------------------------------------------------ */
export const notificationLogs = pgTable(
  "notification_logs",
  {
    id: id(),
    bookingId: uuid("booking_id").references(() => bookings.id, { onDelete: "set null" }),
    partnerAgencyId: uuid("partner_agency_id").references(() => partnerAgencies.id, { onDelete: "set null" }),
    recipientEmail: varchar("recipient_email", { length: 255 }).notNull(),
    templateName: varchar("template_name", { length: 100 }).notNull(),
    providerMessageId: varchar("provider_message_id", { length: 255 }),
    status: varchar("status", { length: 50 }).notNull().default("sent"),
    createdAt: createdAt(),
  },
  (t) => [
    index("idx_notification_logs_booking").on(t.bookingId),
    index("idx_notification_logs_provider_msg").on(t.providerMessageId),
    check("chk_notification_status", inList("status", NOTIFICATION_STATUSES)),
  ],
);

/* ------------------------------------------------------------------ */
/* ADR-09 additions                                                    */
/* ------------------------------------------------------------------ */
export const auditLogs = pgTable(
  "audit_logs",
  {
    id: id(),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    action: varchar("action", { length: 100 }).notNull(),
    entityType: varchar("entity_type", { length: 50 }).notNull(),
    entityId: uuid("entity_id"),
    beforeData: jsonb("before_data"),
    afterData: jsonb("after_data"),
    reason: text("reason"),
    createdAt: createdAt(),
  },
  (t) => [
    index("idx_audit_entity").on(t.entityType, t.entityId, t.createdAt),
    index("idx_audit_actor").on(t.actorUserId, t.createdAt),
  ],
);

export const emailOutbox = pgTable(
  "email_outbox",
  {
    id: id(),
    bookingId: uuid("booking_id").references(() => bookings.id, { onDelete: "set null" }),
    partnerAgencyId: uuid("partner_agency_id").references(() => partnerAgencies.id, { onDelete: "set null" }),
    recipientEmail: varchar("recipient_email", { length: 255 }).notNull(),
    templateName: varchar("template_name", { length: 100 }).notNull(),
    locale: varchar("locale", { length: 10 }).notNull().default("en"),
    payload: jsonb("payload").notNull(),
    status: varchar("status", { length: 20 }).notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: ts("next_attempt_at").notNull().defaultNow(),
    lastError: text("last_error"),
    notificationLogId: uuid("notification_log_id").references(() => notificationLogs.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("idx_email_outbox_due").on(t.status, t.nextAttemptAt).where(sql`status IN ('pending','failed')`),
    check("chk_outbox_status", inList("status", OUTBOX_STATUSES)),
  ],
);

export const agencyInvitations = pgTable(
  "agency_invitations",
  {
    id: id(),
    partnerAgencyId: uuid("partner_agency_id")
      .notNull()
      .references(() => partnerAgencies.id, { onDelete: "cascade" }),
    email: varchar("email", { length: 255 }).notNull(),
    role: varchar("role", { length: 50 }).notNull(),
    tokenHash: varchar("token_hash", { length: 255 }).notNull().unique(),
    invitedBy: uuid("invited_by").references(() => users.id, { onDelete: "set null" }),
    expiresAt: ts("expires_at").notNull(),
    acceptedAt: ts("accepted_at"),
    revokedAt: ts("revoked_at"),
    createdAt: createdAt(),
  },
  (t) => [
    index("idx_invitations_agency").on(t.partnerAgencyId),
    uniqueIndex("uq_invitation_open_email")
      .on(t.partnerAgencyId, sql`lower(${t.email})`)
      .where(sql`accepted_at IS NULL AND revoked_at IS NULL`),
    check("chk_invitation_role", inList("role", INVITATION_ROLES)),
  ],
);

/* ------------------------------------------------------------------ */
/* Newsletter mailing list subscribers                                 */
/* ------------------------------------------------------------------ */
export const newsletterSubscribers = pgTable(
  "newsletter_subscribers",
  {
    id: id(),
    email: varchar("email", { length: 255 }).notNull(),
    locale: varchar("locale", { length: 10 }).notNull().default("en"),
    source: varchar("source", { length: 50 }).notNull().default("storefront_home"),
    status: varchar("status", { length: 20 }).notNull().default("subscribed"),
    providerContactId: varchar("provider_contact_id", { length: 255 }),
    subscribedAt: ts("subscribed_at").notNull().defaultNow(),
    unsubscribedAt: ts("unsubscribed_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("uq_newsletter_subscribers_email_lower").on(sql`lower(${t.email})`),
    index("idx_newsletter_subscribers_status").on(t.status, t.subscribedAt),
    check("chk_newsletter_status", inList("status", NEWSLETTER_STATUSES)),
  ],
);
