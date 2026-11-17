import { sql } from "drizzle-orm";
import type { RecipientSelection } from "@/lib/campaigns/recipients";
import { plainDesign, type EmailDesign } from "@/lib/email/design";
import type { EmailDocument } from "@/lib/email/document";
import {
  pgTable,
  pgEnum,
  uuid,
  varchar,
  text,
  timestamp,
  integer,
  jsonb,
  index,
  uniqueIndex,
  check,
  primaryKey,
  customType,
} from "drizzle-orm/pg-core";
const time = (name: string) => timestamp(name, { withTimezone: true });
export const contactStatus = pgEnum("contact_status", [
  "active",
  "unsubscribed",
  "bounced",
  "complained",
  "suppressed",
]);
export const campaignStatus = pgEnum("campaign_status", [
  "draft",
  "queued",
  "sending",
  "paused",
  "sent",
  "failed",
]);
export const messageStatus = pgEnum("message_status", [
  "queued",
  "sending",
  "sent",
  "delivered",
  "bounced",
  "complained",
  "failed",
  "suppressed",
]);

export const contacts = pgTable(
  "contacts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: varchar("email", { length: 254 }).notNull().unique(),
    firstName: varchar("first_name", { length: 100 }),
    lastName: varchar("last_name", { length: 100 }),
    status: contactStatus("status").notNull().default("active"),
    consentedAt: time("consented_at").notNull(),
    unsubscribedAt: time("unsubscribed_at"),
    bouncedAt: time("bounced_at"),
    complainedAt: time("complained_at"),
    suppressedAt: time("suppressed_at"),
    suppressionReason: text("suppression_reason"),
    deletedAt: time("deleted_at"),
    createdAt: time("created_at").notNull().defaultNow(),
    updatedAt: time("updated_at").notNull().defaultNow(),
  },
  (t) => [
    check(
      "contacts_normalized_email",
      sql`${t.email} = lower(btrim(${t.email})) AND length(${t.email}) > 0`,
    ),
    check("contacts_reason_bound", sql`length(${t.suppressionReason}) <= 4000`),
    index("contacts_status_created_idx").on(t.status, t.createdAt, t.id),
  ],
);
export type SenderSnapshot = {
  name: string;
  email: string;
  replyTo: string;
  postalAddress: string;
  appUrl: string;
  appName: string;
};
export const campaigns = pgTable(
  "campaigns",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: varchar("name", { length: 150 }).notNull(),
    subject: varchar("subject", { length: 200 }).notNull(),
    body: text("body").notNull(),
    bodyDocument: jsonb("body_document").$type<EmailDocument>(),
    emailDesign: jsonb("email_design")
      .$type<EmailDesign>()
      .notNull()
      .default(plainDesign),
    recipientSelection: jsonb("recipient_selection")
      .$type<RecipientSelection>()
      .notNull()
      .default({ mode: "all" }),
    status: campaignStatus("status").notNull().default("draft"),
    version: integer("version").notNull().default(1),
    senderSnapshot: jsonb("sender_snapshot").$type<SenderSnapshot>(),
    lastError: text("last_error"),
    createdAt: time("created_at").notNull().defaultNow(),
    updatedAt: time("updated_at").notNull().defaultNow(),
    startedAt: time("started_at"),
    completedAt: time("completed_at"),
  },
  (t) => [
    check("campaigns_name_bound", sql`length(btrim(${t.name})) > 0`),
    check(
      "campaigns_subject_safe",
      sql`length(btrim(${t.subject})) > 0 AND position(chr(10) in ${t.subject}) = 0 AND position(chr(13) in ${t.subject}) = 0`,
    ),
    check("campaigns_body_bound", sql`length(${t.body}) <= 100000`),
    check("campaigns_version_positive", sql`${t.version} > 0`),
    check("campaigns_error_bound", sql`length(${t.lastError}) <= 4000`),
    index("campaigns_status_created_idx").on(t.status, t.createdAt, t.id),
  ],
);
const binary = customType<{ data: Buffer }>({ dataType: () => "bytea" });
export const emailAssets = pgTable(
  "email_assets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    filename: varchar("filename", { length: 120 }).notNull(),
    mimeType: varchar("mime_type", { length: 30 }).notNull(),
    content: binary("content").notNull(),
    bytes: integer("bytes").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (t) => [
    check(
      "email_assets_size",
      sql`${t.bytes} > 0 AND ${t.bytes} <= 1048576 AND octet_length(${t.content}) = ${t.bytes}`,
    ),
    check(
      "email_assets_type",
      sql`${t.mimeType} IN ('image/jpeg','image/png')`,
    ),
    check(
      "email_assets_dimensions",
      sql`${t.width} BETWEEN 1 AND 1600 AND ${t.height} BETWEEN 1 AND 1600`,
    ),
  ],
);
export const emailTemplates = pgTable("email_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 100 }).notNull().unique(),
  design: jsonb("design").$type<EmailDesign>().notNull(),
  createdAt: time("created_at").notNull().defaultNow(),
});
export const messages = pgTable(
  "messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    campaignId: uuid("campaign_id")
      .notNull()
      .references(() => campaigns.id, { onDelete: "restrict" }),
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "restrict" }),
    status: messageStatus("status").notNull().default("queued"),
    recipientEmail: varchar("recipient_email", { length: 254 }).notNull(),
    recipientFirstName: varchar("recipient_first_name", { length: 100 }),
    recipientLastName: varchar("recipient_last_name", { length: 100 }),
    providerMessageId: text("provider_message_id").unique(),
    error: text("error"),
    errorCode: varchar("error_code", { length: 100 }),
    unsubscribeToken: varchar("unsubscribe_token", { length: 64 })
      .notNull()
      .unique(),
    unsubscribedAt: time("unsubscribed_at"),
    attemptCount: integer("attempt_count").notNull().default(0),
    nextAttemptAt: time("next_attempt_at").notNull().defaultNow(),
    claimedAt: time("claimed_at"),
    leaseExpiresAt: time("lease_expires_at"),
    queuedAt: time("queued_at").notNull().defaultNow(),
    sentAt: time("sent_at"),
    deliveredAt: time("delivered_at"),
    bouncedAt: time("bounced_at"),
    complainedAt: time("complained_at"),
    failedAt: time("failed_at"),
    delayedAt: time("delayed_at"),
    lastProviderEventAt: time("last_provider_event_at"),
    updatedAt: time("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("messages_campaign_contact_unique").on(
      t.campaignId,
      t.contactId,
    ),
    check(
      "messages_attempt_count_bound",
      sql`${t.attemptCount} BETWEEN 0 AND 4`,
    ),
    check("messages_token_length", sql`length(${t.unsubscribeToken}) >= 43`),
    check("messages_error_bound", sql`length(${t.error}) <= 4000`),
    check(
      "messages_sending_lease",
      sql`${t.status} <> 'sending' OR (${t.claimedAt} IS NOT NULL AND ${t.leaseExpiresAt} > ${t.claimedAt})`,
    ),
    index("messages_due_idx")
      .on(t.nextAttemptAt, t.queuedAt, t.id)
      .where(sql`${t.status} = 'queued'`),
    index("messages_leases_idx")
      .on(t.leaseExpiresAt)
      .where(sql`${t.status} = 'sending'`),
    index("messages_campaign_status_idx").on(t.campaignId, t.status, t.id),
    index("messages_contact_idx").on(t.contactId),
    index("messages_sent_at_idx")
      .on(t.sentAt)
      .where(sql`${t.sentAt} IS NOT NULL`),
  ],
);
export const webhookEvents = pgTable(
  "webhook_events",
  {
    providerEventId: text("provider_event_id").primaryKey(),
    type: varchar("type", { length: 100 }).notNull(),
    providerMessageId: text("provider_message_id"),
    eventCreatedAt: time("event_created_at").notNull(),
    payload: jsonb("payload").notNull(),
    receivedAt: time("received_at").notNull().defaultNow(),
    processedAt: time("processed_at"),
    processingError: text("processing_error"),
  },
  (t) => [
    check("webhook_error_bound", sql`length(${t.processingError}) <= 4000`),
    index("webhook_provider_idx").on(t.providerMessageId),
    index("webhook_pending_idx")
      .on(t.receivedAt)
      .where(sql`${t.processedAt} IS NULL`),
  ],
);
export const rateLimitBuckets = pgTable(
  "rate_limit_buckets",
  {
    keyHash: varchar("key_hash", { length: 64 }).notNull(),
    windowStart: time("window_start").notNull(),
    attempts: integer("attempts").notNull(),
    expiresAt: time("expires_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.keyHash, t.windowStart] }),
    check("rate_limit_positive", sql`${t.attempts} > 0`),
    index("rate_limit_expiry_idx").on(t.expiresAt),
  ],
);
