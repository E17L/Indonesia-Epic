CREATE TABLE "newsletter_subscribers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" varchar(255) NOT NULL,
	"locale" varchar(10) DEFAULT 'en' NOT NULL,
	"source" varchar(50) DEFAULT 'storefront_home' NOT NULL,
	"status" varchar(20) DEFAULT 'subscribed' NOT NULL,
	"provider_contact_id" varchar(255),
	"subscribed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"unsubscribed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_newsletter_status" CHECK (status IN ('subscribed', 'unsubscribed'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_newsletter_subscribers_email_lower" ON "newsletter_subscribers" USING btree (lower("email"));--> statement-breakpoint
CREATE INDEX "idx_newsletter_subscribers_status" ON "newsletter_subscribers" USING btree ("status","subscribed_at");