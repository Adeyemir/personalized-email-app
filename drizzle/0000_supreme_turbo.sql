CREATE TYPE "public"."campaign_status" AS ENUM('draft', 'queued', 'sending', 'paused', 'sent', 'failed');--> statement-breakpoint
CREATE TYPE "public"."contact_status" AS ENUM('active', 'unsubscribed', 'bounced', 'complained', 'suppressed');--> statement-breakpoint
CREATE TYPE "public"."message_status" AS ENUM('queued', 'sending', 'sent', 'delivered', 'bounced', 'complained', 'failed', 'suppressed');--> statement-breakpoint
CREATE TABLE "campaigns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(150) NOT NULL,
	"subject" varchar(200) NOT NULL,
	"body" text NOT NULL,
	"status" "campaign_status" DEFAULT 'draft' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"sender_snapshot" jsonb,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	CONSTRAINT "campaigns_name_bound" CHECK (length(btrim("campaigns"."name")) > 0),
	CONSTRAINT "campaigns_subject_safe" CHECK (length(btrim("campaigns"."subject")) > 0 AND position(chr(10) in "campaigns"."subject") = 0 AND position(chr(13) in "campaigns"."subject") = 0),
	CONSTRAINT "campaigns_body_bound" CHECK (length("campaigns"."body") <= 100000),
	CONSTRAINT "campaigns_version_positive" CHECK ("campaigns"."version" > 0),
	CONSTRAINT "campaigns_error_bound" CHECK (length("campaigns"."last_error") <= 4000)
);
--> statement-breakpoint
CREATE TABLE "contacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" varchar(254) NOT NULL,
	"first_name" varchar(100),
	"last_name" varchar(100),
	"status" "contact_status" DEFAULT 'active' NOT NULL,
	"consented_at" timestamp with time zone NOT NULL,
	"unsubscribed_at" timestamp with time zone,
	"bounced_at" timestamp with time zone,
	"complained_at" timestamp with time zone,
	"suppressed_at" timestamp with time zone,
	"suppression_reason" text,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contacts_email_unique" UNIQUE("email"),
	CONSTRAINT "contacts_normalized_email" CHECK ("contacts"."email" = lower(btrim("contacts"."email")) AND length("contacts"."email") > 0),
	CONSTRAINT "contacts_reason_bound" CHECK (length("contacts"."suppression_reason") <= 4000)
);
--> statement-breakpoint
CREATE TABLE "messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid NOT NULL,
	"contact_id" uuid NOT NULL,
	"status" "message_status" DEFAULT 'queued' NOT NULL,
	"recipient_email" varchar(254) NOT NULL,
	"recipient_first_name" varchar(100),
	"recipient_last_name" varchar(100),
	"provider_message_id" text,
	"error" text,
	"error_code" varchar(100),
	"unsubscribe_token" varchar(64) NOT NULL,
	"unsubscribed_at" timestamp with time zone,
	"attempt_count" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"claimed_at" timestamp with time zone,
	"lease_expires_at" timestamp with time zone,
	"queued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"bounced_at" timestamp with time zone,
	"complained_at" timestamp with time zone,
	"failed_at" timestamp with time zone,
	"delayed_at" timestamp with time zone,
	"last_provider_event_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "messages_provider_message_id_unique" UNIQUE("provider_message_id"),
	CONSTRAINT "messages_unsubscribe_token_unique" UNIQUE("unsubscribe_token"),
	CONSTRAINT "messages_attempt_count_bound" CHECK ("messages"."attempt_count" BETWEEN 0 AND 4),
	CONSTRAINT "messages_token_length" CHECK (length("messages"."unsubscribe_token") >= 43),
	CONSTRAINT "messages_error_bound" CHECK (length("messages"."error") <= 4000),
	CONSTRAINT "messages_sending_lease" CHECK ("messages"."status" <> 'sending' OR ("messages"."claimed_at" IS NOT NULL AND "messages"."lease_expires_at" > "messages"."claimed_at"))
);
--> statement-breakpoint
CREATE TABLE "rate_limit_buckets" (
	"key_hash" varchar(64) NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"attempts" integer NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "rate_limit_buckets_key_hash_window_start_pk" PRIMARY KEY("key_hash","window_start"),
	CONSTRAINT "rate_limit_positive" CHECK ("rate_limit_buckets"."attempts" > 0)
);
--> statement-breakpoint
CREATE TABLE "webhook_events" (
	"provider_event_id" text PRIMARY KEY NOT NULL,
	"type" varchar(100) NOT NULL,
	"provider_message_id" text,
	"event_created_at" timestamp with time zone NOT NULL,
	"payload" jsonb NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone,
	"processing_error" text,
	CONSTRAINT "webhook_error_bound" CHECK (length("webhook_events"."processing_error") <= 4000)
);
--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "campaigns_status_created_idx" ON "campaigns" USING btree ("status","created_at","id");--> statement-breakpoint
CREATE INDEX "contacts_status_created_idx" ON "contacts" USING btree ("status","created_at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "messages_campaign_contact_unique" ON "messages" USING btree ("campaign_id","contact_id");--> statement-breakpoint
CREATE INDEX "messages_due_idx" ON "messages" USING btree ("next_attempt_at","queued_at","id") WHERE "messages"."status" = 'queued';--> statement-breakpoint
CREATE INDEX "messages_leases_idx" ON "messages" USING btree ("lease_expires_at") WHERE "messages"."status" = 'sending';--> statement-breakpoint
CREATE INDEX "messages_campaign_status_idx" ON "messages" USING btree ("campaign_id","status","id");--> statement-breakpoint
CREATE INDEX "messages_contact_idx" ON "messages" USING btree ("contact_id");--> statement-breakpoint
CREATE INDEX "messages_sent_at_idx" ON "messages" USING btree ("sent_at") WHERE "messages"."sent_at" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "rate_limit_expiry_idx" ON "rate_limit_buckets" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "webhook_provider_idx" ON "webhook_events" USING btree ("provider_message_id");--> statement-breakpoint
CREATE INDEX "webhook_pending_idx" ON "webhook_events" USING btree ("received_at") WHERE "webhook_events"."processed_at" IS NULL;