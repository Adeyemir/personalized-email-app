# Irgbs implementation plan

Status: approved with owner-requested simplifications on 2026-11-16. Implementation phases 1–7 complete; live provider setup and visual browser QA remain external verification steps.

Project directory: `/Users/ade/irgbs`. The owner approved this plan with the simplifications incorporated below. Proceed through the seven phases without another planning approval. Each phase ends with typecheck, lint, tests, and a short report; any failed check is fixed before proceeding.

## 1. Scope and technology

One owner, approximately 3,000 contacts, consent-based bulk email, simple drafts, bounded queue processing, and delivery status. No signup, extra users, segmentation, tracking pixels, click tracking, automation builder, or marketing platform features.

- Latest stable Next.js App Router and React available at implementation time, TypeScript strict mode, Tailwind CSS, Node runtime for database, hashing, and Resend operations. Pin installed versions in the lockfile.
- Postgres on Neon, using Drizzle ORM and `pg` for real transactions, connection pooling, and row locks. Supabase Postgres remains compatible; no Supabase Auth dependency. TLS with certificate verification for hosted databases. Commit generated SQL migrations; do not use schema push in production.
- Official `resend` SDK; Zod at every external input boundary; Vitest unit and Postgres integration tests. Local Postgres via Docker Compose, dedicated test database, and CI Postgres service.
- Bcrypt admin password hash and `jose` signed session cookie. No admin credentials or signing secrets in browser code.
- Vercel deployment; external scheduler calls the protected processor. No process-local queue, timers, rate-limit counters, or post-response background work.
- All branding comes from environment configuration. `APP_NAME=Irgbs` appears only as an example configuration value, not a hardcoded UI label or company identity.

## 2. Verified platform constraints

Documentation checked on 2026-11-16; verify again when implementing the relevant phase.

1. Current Next.js uses `proxy.ts` for the request interception previously named middleware. Use it for the required middleware auth layer, with independent page/data/handler checks. [Next.js proxy convention](https://nextjs.org/docs/app/api-reference/file-conventions/proxy).
2. Vercel Hobby legacy Cron Jobs allow each job to run once per day with imprecise timing. An external POST scheduler and owner-operated Process now are the primary paths; frequent Vercel Cron is not required. [Vercel Cron usage](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing).
3. Vercel Functions have a 4.5 MB request payload limit. The approved 1 MiB single-request CSV limit stays comfortably below that ceiling, including multipart overhead. [Vercel Function limits](https://vercel.com/docs/functions/limitations).
4. Resend supports idempotency keys for email sends but retains them for 24 hours. Use a stable per-message key and three bounded retries. There is no stored payload, claim fencing token, or custom 23-hour recovery mechanism; document the provider retention limit and the ordinary uncertainty around crashed external requests. [Resend idempotency](https://resend.com/docs/dashboard/emails/idempotency-keys).
5. Resend signature verification requires the unmodified raw request body and the `svix-id`, `svix-timestamp`, and `svix-signature` headers. Use the official SDK verifier before payload validation or database writes. [Resend verification](https://resend.com/docs/webhooks/verify-webhooks-requests).

## 3. Folder structure

```text
irgbs/
  PLAN.md
  README.md
  .env.example
  package.json
  package-lock.json
  next.config.ts
  tsconfig.json
  eslint.config.mjs
  vitest.config.ts
  drizzle.config.ts
  docker-compose.yml
  drizzle/                            # committed SQL migrations and metadata
  scripts/
    hash-password.ts                  # hidden interactive password input
    migrate.ts
  src/
    instrumentation.ts                # startup env validation
    proxy.ts                          # request-level auth gate
    app/
      layout.tsx
      globals.css
      login/page.tsx
      unsubscribe/[token]/page.tsx
      (owner)/
        layout.tsx                    # require owner session
        page.tsx                      # dashboard
        contacts/page.tsx
        compose/page.tsx
        drafts/page.tsx
        sent/page.tsx
        campaigns/[id]/page.tsx        # delivery dashboard
        campaigns/[id]/edit/page.tsx
      api/
        auth/{login,logout,session}/route.ts
        contacts/route.ts
        contacts/[id]/route.ts
        contacts/import/route.ts      # single file; dryRun preview then re-upload to confirm
        campaigns/route.ts
        campaigns/[id]/...             # edit, preview, queue, pause, resume
        dashboard/route.ts
        queue/{process,process-now}/route.ts
        webhooks/resend/route.ts
        unsubscribe/[token]/route.ts   # public one-click POST
    components/
      ui/                             # buttons, fields, dialogs, pagination
      app-shell.tsx
      contacts/
      campaigns/
    db/
      client.ts
      schema.ts
    lib/
      env.ts
      auth/{session,password,rate-limit}.ts
      security/{origin,headers,secrets}.ts
      validation/                     # Zod schemas and shared bounds
      contacts/{csv,imports,service}.ts
      campaigns/{service,stats}.ts
      email/{render,resend}.ts
      queue/{claim,process,budget,retry}.ts
      webhooks/{verify,events,apply}.ts
      unsubscribe.ts
    test/
      unit/
      integration/
      fixtures/                       # synthetic contacts and signed events
  .github/workflows/
    ci.yml
    process-queue.yml                  # optional external schedule example
```

Small modules share business logic between server-rendered pages and handlers. Pages query services directly rather than making HTTP calls to their own API. Authenticated responses are dynamic and private/no-store.

## 4. Full database schema

All timestamps are `timestamptz`, stored in UTC. IDs are database-generated UUIDs unless specified. `created_at`/`updated_at` default to `now()`; updates explicitly maintain `updated_at`. Text lengths are checked in Zod and SQL. Foreign-key deletes use RESTRICT unless specified. All queries are parameterized, including raw locking SQL.

### Enumerations

```text
contact_status:  active | unsubscribed | bounced | complained | suppressed
campaign_status: draft | queued | sending | paused | sent | failed
message_status:  queued | sending | sent | delivered | bounced | complained | failed | suppressed
```

`suppressed` is a proposed addition: for messages it distinguishes a deliberate skip from a provider failure; for contacts it records provider suppression without falsely labeling an address as bounced. The requested Unsubscribed campaign count is an independent attribute, not a delivery status.

### contacts

| Column | Definition |
| --- | --- |
| id | uuid primary key |
| email | varchar(254), not null, unique, CHECK email = lower(btrim(email)) |
| first_name, last_name | varchar(100), nullable |
| status | contact_status, not null, default active |
| consented_at | timestamptz, not null; records owner attestation at add/import |
| unsubscribed_at | timestamptz, nullable, permanent suppression evidence |
| bounced_at, complained_at | timestamptz, nullable |
| suppressed_at | timestamptz, nullable; provider suppression evidence |
| suppression_reason | text, nullable, maximum 4,000 characters |
| deleted_at | timestamptz, nullable; deletion hides row and prevents sending |
| created_at, updated_at | timestamptz, not null |

Indexes: unique email; `(status, created_at, id)` for visible contacts. Search initially uses bounded parameterized ILIKE on email/names; no search service for this scale.

Delete is a soft delete: preserve suppression, old message relationships, and unsubscribe links. Importing or adding an existing address never reactivates it. A deleted address remains a duplicate and is not silently restored. There is no resubscribe operation. Email may be corrected only before any campaign message references the contact; afterwards, delete and add the corrected address to preserve old-message identity. Name edits remain allowed. UI explains these constraints.

### campaigns

| Column | Definition |
| --- | --- |
| id | uuid primary key |
| name | varchar(150), not null |
| subject | varchar(200), not null, no CR/LF |
| body | text, not null, maximum 100,000 characters |
| body_document | nullable jsonb; restricted validated visual-editor document with paragraphs, text, hard breaks, bold/italic and HTTP(S) links; null retains the legacy body renderer |
| email_design | jsonb, not null, default simple layout; validated logo, accent, heading, optional HTTPS button, and up to three body-image references/descriptions |
| recipient_selection | jsonb, not null, default `{"mode":"all"}`; either all active contacts or a validated unique list of up to 10,000 contact UUIDs; saved with the draft |
| status | campaign_status, not null, default draft |
| version | integer, not null, default 1, positive; optimistic edit/send checks |
| sender_snapshot | jsonb, nullable until queued; frozen sender name/address, reply-to, postal address, app URL/name |
| last_error | text, nullable, bounded sanitized operational error |
| created_at, updated_at | timestamptz, not null |
| started_at, completed_at | timestamptz, nullable |

Index: `(status, created_at, id)`. Sent content and sender snapshot are immutable. Only drafts can be edited/deleted; deleting a draft has no message rows to cascade.

### Email media storage (owner-approved addition)

Image uploads and reusable layouts add two bounded tables. `email_assets`: id uuid primary key, filename varchar(120), mime_type varchar(30) restricted to image/jpeg or image/png, content bytea, bytes integer with 1 MiB bound and octet-length consistency, width/height integers 1–1600, created_at timestamptz. A transaction/advisory lock bounds the library to 100 images/64 MiB. Input uploads are at most 2 MiB, signature-checked, decoded/re-encoded with Sharp with a 16-megapixel input limit, orientation normalized, metadata stripped, and dimensions bounded. No public asset route is added.

`email_templates`: id uuid primary key, name varchar(100) unique, design jsonb, created_at timestamptz. At most 20 named layouts. Templates copy only visual settings and the logo; applying one preserves campaign text, recipient scope, and body images. Each campaign saves a separate email_design copy. Existing campaigns default to the plain layout. Used images are immutable and cannot be deleted while referenced by any campaign or template; reference checks and shared asset locks protect concurrent saves/deletion. Up to three body images plus one logo are sent with a 3 MiB aggregate limit for unique files. Individual Resend sends include CID attachments; no temporary-tunnel image URLs, remote-fetch surface, video upload, or new storage credentials are introduced. Auth, origin checks, queue constraints, suppression and mandatory footers are unchanged.

Additional owner-only routes: GET/POST `/api/email-assets` (metadata library/bounded multipart upload); GET/DELETE `/api/email-assets/[id]` (private normalized image/read or unused-image removal); GET/POST `/api/email-templates` (list/save); DELETE `/api/email-templates/[id]`. State-changing requests use the existing handler authentication and origin guard. Branded settings are Zod-validated, all text/attributes are escaped, and the button permits only HTTPS without credentials. The existing preview uses authenticated image fetches and local data URLs inside its sandbox; sent emails use the same renderer with CID references.

### messages

| Column | Definition |
| --- | --- |
| id | uuid primary key |
| campaign_id | uuid, not null, FK campaigns |
| contact_id | uuid, not null, FK contacts |
| status | message_status, not null, default queued |
| recipient_email | varchar(254), not null; address snapshot |
| recipient_first_name, recipient_last_name | varchar(100), nullable; personalization snapshot |
| provider_message_id | text, nullable, unique when present |
| error | text, nullable, max 4,000 characters; safe error/bounce detail |
| error_code | varchar(100), nullable; distinguishes retries, suppression, unknown outcome |
| unsubscribe_token | varchar(64), not null, unique; 32 cryptographically random bytes encoded base64url |
| unsubscribed_at | timestamptz, nullable; records use of this message's link |
| attempt_count | integer, not null, default 0, CHECK 0..4; initial attempt plus at most three retries |
| next_attempt_at | timestamptz, not null, default now() |
| claimed_at, lease_expires_at | timestamptz, nullable |
| queued_at | timestamptz, not null, default now() |
| sent_at, delivered_at, bounced_at, complained_at, failed_at, delayed_at | timestamptz, nullable |
| last_provider_event_at | timestamptz, nullable |
| updated_at | timestamptz, not null |

Constraints: UNIQUE `(campaign_id, contact_id)`; sending requires nonnull claimed_at/lease_expires_at; attempt count records dispatch attempts; a claim that never starts a provider request releases its unused attempt. Stable Resend idempotency key is derived from message UUID, not attempt or worker ID. Reconstruct requests deterministically from immutable campaign/sender/recipient snapshots, token, and a fixed renderer; retries use the same provider key.

Indexes: partial queue index `(next_attempt_at, queued_at, id)` WHERE status = queued; partial stale-claim index `(lease_expires_at)` WHERE status = sending; `(campaign_id, status, id)`; `(contact_id)`; provider ID and token unique indexes.

### webhook_events

| Column | Definition |
| --- | --- |
| provider_event_id | text primary key; verified `svix-id`, not `data.email_id` |
| type | varchar(100), not null |
| provider_message_id | text, nullable; extracted `data.email_id` |
| event_created_at | timestamptz, not null |
| payload | jsonb, not null; verified payload only |
| received_at | timestamptz, not null, default now() |
| processed_at | timestamptz, nullable |
| processing_error | text, nullable, bounded |

Indexes: `(provider_message_id)` and partial `(received_at)` WHERE processed_at IS NULL. Persistent inbox permits events arriving before the provider ID is saved to be applied later. Avoid placing payloads or addresses in logs.

DAILY_SEND_CAP and BATCH_SIZE are validated env values only; there is no settings table or send-budget ledger. Suggested defaults: daily cap 100, batch size 10.

### rate_limit_buckets

`key_hash varchar(64) not null`, `window_start timestamptz not null`, `attempts integer not null CHECK (> 0)`, `expires_at timestamptz not null`, primary key `(key_hash, window_start)`; expiry index.

Atomic Postgres upsert counters for login, test sends, and expensive upload starts; identifiers HMAC-hashed with a server secret. Login has both per-client and global account ceilings so rotating IPs cannot evade account protection. No raw IP/email storage. Expired rows are cleaned by bounded maintenance during queue processing and relevant requests.

## 5. Status flows and display semantics

### Contacts

```text
new consented address -> active
active -> unsubscribed | bounced | complained | suppressed
any status -> deleted_at set (hidden and suppressed)
```

Suppression is permanent in this app. Complaint/bounce/unsubscribe evidence timestamps are retained even if a later event changes the displayed contact status. Eligibility requires active, not deleted, and no suppression timestamps. No edit/import can clear suppression. The same eligibility predicate is reused for counting, enqueueing, and final pre-send checks.

### Messages

```text
queued -> sending -> sent -> delivered
                 -> queued       (bounded transient retry)
                 -> failed       (permanent error or exhausted retries)
queued/sending -> suppressed      (not eligible before external call)
sent -> bounced | complained | failed
delivered -> complained           (or authoritative later bounce)
```

`email.delivery_delayed` records `delayed_at` and a displayed delay note while retaining sent status. Resend handles its own delivery retries; the app must not send a second message for a delivery delay.

Provider updates use an explicit transition matrix, not only timestamp comparison: complained dominates; bounce/suppression are terminal negative outcomes; delivered cannot regress to sent/delayed/failed; a delayed positive delivery may correct an earlier failed outcome; no sent event can undo a terminal outcome. A complaint always suppresses the contact even when its timestamp is older than another event. Preserve evidence timestamps separately. Worker responses also use guarded transitions, so they cannot overwrite a webhook's stronger state.

### Campaigns

```text
draft -> queued -> sending -> sent
            \        \-> paused -> queued (resume)
             \------------> failed (fatal campaign configuration error)
```

- Confirmation/enqueue is one transaction locking the draft; repeated send requests cannot enqueue twice.
- Daily cap exhaustion leaves work queued/sending with a visible next-day waiting reason; it is not a failure.
- Pause prevents further dispatch; an already in-flight request may complete. Resume uses existing rows, never rebuilds recipients.
- Sent means dispatch is complete: no queued/sending rows remain. Delivery events can still update recipients afterward. Individual failures do not make the whole campaign failed; fatal domain/auth configuration errors stop the campaign with a visible error. All-zero acceptance after terminal failures is failed rather than a misleading successful send.
- Completion checks run transactionally after worker and webhook updates; a paused campaign can finish if only its in-flight work remained. A fatal failed campaign is not silently retried; fix configuration and create a new draft if needed.

### Dashboard counts

- Pending = queued + sending. Sent = accepted and still awaiting a terminal delivery outcome. Delivered, bounced, failed, complained, suppressed use their corresponding current statuses.
- Show the seven requested cards. Also show complained/suppressed counts where needed so Total reconciles with exclusive delivery categories.
- Unsubscribed counts messages whose own unsubscribe link was used (`messages.unsubscribed_at`); it overlaps delivery statuses and is labeled accordingly. Contact suppression affects every campaign regardless of which old link was clicked.
- Progress is dispatch completion: `(total - queued - sending) / total`; show accepted, failed, and skipped results separately. A completed dispatch never implies every email was delivered.
- Home shows active/unsubscribed/bounced contacts, complaint count, completed sent campaigns, and the last five non-draft campaigns with delivery numbers. Deleted contacts are excluded from contact totals.

## 6. API routes and authorization

Every owner handler calls `requireSession()` itself. All owner mutations also require matching `Origin` against canonical `APP_URL`; no permissive CORS. Middleware/proxy provides an additional gate. Only the exact public/secret endpoints below bypass owner session checks. Public framework assets needed to render login are allowed. Do not exempt arbitrary `/api/webhooks/*` handlers by convention.

| Method | Route | Access and purpose |
| --- | --- | --- |
| POST | /api/auth/login | Public entry-point exception; origin check, persistent rate limit, Zod credentials, generic failures |
| POST | /api/auth/logout | Owner + origin; clear cookie |
| GET | /api/auth/session | Owner; safe current owner metadata |
| GET, POST | /api/contacts | Owner; paginated search/filter or consented single add |
| GET | /api/contacts/recipients | Owner; searchable paginated eligible contacts for the Compose checkbox picker |
| PATCH, DELETE | /api/contacts/[id] | Owner; edit names/eligible email or soft delete |
| POST | /api/contacts/import | Owner; multipart file, consent, dryRun=true for preview; resend same file with dryRun=false to import |
| GET, POST | /api/campaigns | Owner; paginated status list or create draft |
| GET, PATCH, DELETE | /api/campaigns/[id] | Owner; detail, optimistic draft edit, draft delete |
| POST | /api/campaigns/[id]/preview | Owner; safe sample rendering, no send |
| POST | /api/campaigns/[id]/test | Owner; rate-limited send only to ADMIN_EMAIL |
| GET | /api/campaigns/[id]/send-summary | Owner; exact eligible count, draft version, daily cap, available budget |
| POST | /api/campaigns/[id]/send | Owner; validate confirmation/count/version and enqueue atomically |
| POST | /api/campaigns/[id]/pause | Owner; pause dispatch |
| POST | /api/campaigns/[id]/resume | Owner; resume existing work |
| GET | /api/campaigns/[id]/messages | Owner; paginated status/search/error detail |
| GET | /api/dashboard | Owner; totals and latest five campaigns |
| POST | /api/queue/process | Secret only; constant-time `Authorization: Bearer QUEUE_SECRET` validation |
| POST | /api/queue/process-now | Owner + origin; invoke same processor server-side without exposing QUEUE_SECRET |
| POST | /api/webhooks/resend | Public transport; verified Svix signature required |
| POST | /api/unsubscribe/[token] | Public; token capability; RFC 8058 one-click form POST |

Public pages: `/login` and `/unsubscribe/[token]`. All other pages require a session. The login API is an explicit necessary exception to the brief's general API-auth rule; otherwise login would be impossible. The unsubscribe POST is also necessarily public.

GET unsubscribe renders a confirmation form without mutation to avoid link-scanner unsubscriptions. One button click submits the public POST and completes the unsubscribe without login. List-Unsubscribe uses the same token at the POST endpoint; `List-Unsubscribe-Post: List-Unsubscribe=One-Click` requests unsubscribe directly, without cookies, origin requirements, or another confirmation. Validate content type, bounded token, and expected form value. Browser confirmation also posts a bounded validated form. Repeated valid requests succeed idempotently; invalid tokens give a generic unavailable response.

All list inputs have Zod-validated IDs, enums, search length <=200, and bounded page sizes (default 25, max 100). Owner JSON bodies are size-limited. Unsupported methods return 405; malformed input 400/422; unauthenticated APIs 401; rate limits 429; concurrent stale state 409.

## 7. Contact import and composing

CSV parser handles UTF-8 BOM, CRLF, quoted commas, embedded newlines, missing optional columns, empty lines, and malformed records. `email` is required; `first_name`/`last_name` optional; header aliases are matched without case, spaces, underscores or hyphens; extra columns are ignored and listed in preview, and duplicate mapped headers use the first column with a warning. Missing email columns report discovered headers and accepted aliases. Server enforces 1 MiB (1,048,576 bytes) and at most 5,000 data records. One bounded multipart request carries the file, required consent, and a strict dryRun boolean; no temporary upload tables or storage. Any decoding/structural error rejects the file rather than silently misaligning columns.

Preview categories are disjoint: invalid first, duplicates among valid normalized addresses second, remaining valid/new rows third. Show duplicate counts split between file duplicates and already-stored contacts. Suppressed/deleted addresses count as existing duplicates. Show a bounded preview and line-specific errors. The browser retains the file after dryRun preview and sends it again to confirm; the server parses and validates it again. Preview returns a digest and counts; confirmation checks that digest and returns an updated preview/409 if counts changed. A database unique constraint plus ON CONFLICT DO NOTHING provides the final concurrency guard. Repeating confirmation creates no duplicate contacts and never updates an existing contact's status or names.

Compose now uses a small visual editor for paragraphs/newlines, bold, italic, and links. Formatting is immediately visible; toolbar actions do not insert stars or raw link codes. The document is a bounded, validated JSON tree stored alongside matching readable body text. Unknown nodes/marks, unsafe link protocols, and mismatched body/document values are rejected. Legacy drafts convert safely into visible formatting on open, and legacy queued/sent campaigns retain their existing small-formatting renderer. No raw HTML is trusted. Only `{{first_name}}` is supported in body and subject, with fallback `there`; unknown placeholders are flagged. Escape all text/attributes and substitutions, and allow only HTTP/HTTPS link destinations without credentials. Do not let substituted names introduce formatting, URLs, or HTML. Subject rejects header injection. Generate both HTML and text; both include postal address and the appropriate campaign unsubscribe URL or dummy test footer.

Preview and actual sends share one renderer. Mobile preview uses a synthetic sample contact and remains isolated from executable HTML. Saving never sends. Test sends are clearly labeled, limited to ADMIN_EMAIL, and do not create contact message rows or consume the application's campaign cap; they still use Resend's provider quota. Test emails use a plain dummy footer marked “Test email — unsubscribe link appears in campaign emails” plus the postal address; no unsubscribe capability, fake functional link, or one-click headers. Real campaign mail always has working unsubscribe links and headers.

Compose offers all active contacts or selected contacts. The picker supports name/email search, checkboxes, selection across pages, page-scoped selection, and clearing choices. Recipient mode and IDs are saved with the draft; an empty selected list is rejected and never becomes an all-contact send. Existing drafts default to all. Older content-edit requests that omit recipient selection preserve the existing selection.

Send confirmation shows the exact eligible recipient count, configured daily cap, remaining budget, and that remaining recipients wait for later days. Selected contacts that are deleted, suppressed, or missing are excluded with a count notice. Queue creation uses a consistent database snapshot and the stored selection; if the count/version or confirmed contact identities differ, return 409 and reopen confirmation. An HMAC confirmation binds campaign/version to the eligible contact IDs. Selected sends require this confirmation; existing all-contact API clients remain compatible. Zero-recipient sends are rejected. Each message has exactly one To recipient. Dispatch still rechecks permanent suppression immediately before sending.

## 8. Queue processing and concurrency

1. Authenticate before any queue/database work. Both protected entry points call one processor implementation.
2. Bound each invocation to one batch and a ~45-second work budget with short provider timeouts. No fire-and-forget promises. Default batch 10, maximum configurable 100; stop early before deadline.
3. Inside the claim transaction, acquire a fixed Postgres advisory transaction lock shared by every worker, count messages whose sent_at is today in UTC, and read cap/batch size from validated env. Also subtract currently sending rows with no sent_at: these outstanding claims occupy capacity until resolved, preventing a second worker from claiming the same remaining allowance. This uses only messages, not budget tables. Claim up to min(BATCH_SIZE, remaining capacity) with FOR UPDATE SKIP LOCKED and commit sending status, claimed_at, and a five-minute lease together. Index sent_at for the daily count. Count sending rows across campaigns, including paused campaigns with in-flight work. All reclaim and finalization paths use the same advisory-lock discipline where they affect capacity.
4. On expired leases, requeue only after the previous invocation's configured maximum duration has elapsed. No fencing token: five-minute lease exceeds the bounded invocation lifetime. A worker must still verify its lease timestamp/status before each send and cannot continue beyond its work budget. Keep the provider idempotency key stable across lease recovery and retries.
5. Immediately before each send, recheck campaign state and contact eligibility. Serialize the bounded provider call with a contact row lock; unsubscribe, delete, and suppression mutations take the same lock. Once unsubscribe commits, a later send cannot pass eligibility. An already accepted provider request cannot be recalled.
6. Reconstruct the request deterministically from immutable campaign/sender/recipient snapshots and the message token. Use a per-message Resend idempotency key. Honor rate limits/Retry-After and short timeouts; no assumed account-specific throughput. Guard UTC rollover and check the send allowance again before starting another call. Keep unresolved claims conservatively occupying capacity.
7. Store provider ID and sent_at, using guarded transitions so a worker response cannot overwrite a stronger webhook state. Preserve sent_at through subsequent delivered/bounced/failed states so those messages continue to count for their send day. Apply unmatched verified webhook inbox events after the provider ID commits.
8. Retry eligible timeouts, 429s, and 5xx failures with exponential backoff/jitter and Retry-After: initial attempt plus at most three retries. After exhaustion, mark failed with the bounded error text. Permanent errors fail immediately; key/domain errors stop the campaign. Provider daily-quota exhaustion waits for the next UTC day rather than spinning. No custom idempotency-window logic or stored send_payload.
9. Mark ineligible recipients suppressed with a reason, finalize campaigns after dispatch work ends, and return counts without addresses. Process pending webhook inbox events and expired rate-limit buckets even when the send cap is reached.

The count of sent_at today is the requested daily-cap basis. Counting outstanding sending rows as occupied slots is necessary to preserve that cap between claim and provider response without another table. Resend's account-level limits also include test sends, which are excluded from the application's campaign cap. Database claims and provider idempotency reduce duplicate delivery; a database cannot atomically commit a third-party API call. Document the provider's 24-hour key retention rather than claiming unlimited exactly-once delivery.

## 9. Webhooks and suppression

Authenticate signature on raw bytes before JSON validation or persistence. Use the verified Svix event ID as the inbox primary key. Insert and apply effects transactionally with row locks; duplicate inserts are acknowledged without repeating effects. If the original event remains unprocessed, duplicate receipt or maintenance can retry it. Database failures return a retryable non-2xx response. A verified unmatched event remains pending for reconciliation; test-send events are recognized by signed provider payload tags and ignored for contact metrics.

Verified payload schemas require `type`, top-level `created_at`, and `data.email_id`; tolerate additional provider fields. Match only by `data.email_id = messages.provider_message_id`, never recipient email or the RFC Message-ID. Unmatched events cannot suppress an arbitrary contact by an email string.

| Official event | Application effect | Payload documentation |
| --- | --- | --- |
| email.sent | Set accepted/sent evidence without regressing stronger state | [Sent](https://resend.com/docs/webhooks/emails/sent) |
| email.delivered | Set delivered timestamp/state when transition permits | [Delivered](https://resend.com/docs/webhooks/emails/delivered) |
| email.delivery_delayed | Record delay, retain delivery evidence, no application resend | [Delivery delayed](https://resend.com/docs/webhooks/emails/delivery-delayed) |
| email.bounced | Record `data.bounce.message`, optional diagnostic details/type/subType; suppress contact on hard/permanent rejection | [Bounced](https://resend.com/docs/webhooks/emails/bounced) |
| email.complained | Record complained; permanently suppress contact, including post-delivery complaints | [Complained](https://resend.com/docs/webhooks/emails/complained) |
| email.failed | Record `data.failed.reason` and failed state if permitted; no blind resend of provider-accepted messages | [Failed](https://resend.com/docs/webhooks/emails/failed) |
| email.suppressed | Record `data.suppressed.message/type`, suppressed outcome; block this contact from future sends conservatively | [Suppressed](https://resend.com/docs/webhooks/emails/suppressed) |

For provider suppression without a bounce/complaint subtype, set contact suppressed and retain the explicit provider-suppression reason. Soft/temporary bounce evidence must not incorrectly become permanent hard-bounce evidence. No open/click events or tracking features are enabled.

## 10. Security implementation

- Session: signed, issuer/audience/expiry-checked token containing only owner identity, issued time, expiry, and a credential-version fingerprint. Eight-hour absolute lifetime. Rotating SESSION_SECRET or admin password invalidates sessions. No password/hash in token. Production cookie `__Host-irgbs-session`, Secure, HttpOnly, SameSite=Lax, Path=/, no Domain. Local HTTP uses a development-only cookie name/security exception documented explicitly.
- Login: bcrypt comparison with dummy comparison for a wrong email, generic error response, minimum password-hash validation, persistent per-client limit (e.g. 5 attempts/15 minutes) and account-wide ceiling. Only trust IP headers supplied/overwritten by the documented deployment proxy; fail conservatively without a reliable client identifier. Do not log credentials/addresses or expose account existence.
- CSRF: exact canonical Origin validation on every owner mutation, including login/logout and uploads. Reject absent/untrusted origin on browser state changes; SameSite cookies are defense in depth. Webhook signature, queue secret, and unsubscribe capability authenticate their separate non-cookie protocols.
- Zod schemas for env, body/query/path/form data, upload metadata/rows, verified webhook envelopes, and secret/header structure. Bound request bytes before parsing. Normalize email once through a shared function. Never trust client-supplied sender, HTML, counts, status, or ADMIN_EMAIL destination.
- Email renderer accepts no raw HTML; text/attribute escaping and link-protocol allowlist. Treat contact values as literal data. React escapes contact tables and error text. No arbitrary dangerouslySetInnerHTML outside audited generated preview rendering.
- Server-only imports for DB, auth, Resend, and env; no secret-prefixed NEXT_PUBLIC variables. Expose only allowlisted branding values through server props.
- Validate all requested env vars during server startup; errors list missing/invalid variable names, never values. Production APP_URL must be HTTPS; SESSION_SECRET/QUEUE_SECRET must contain at least 32 bytes of entropy. Bcrypt hash and sender/header fields get explicit format checks.
- Security headers: CSP with nonces compatible with Next.js, frame-ancestors none, X-Content-Type-Options nosniff, Referrer-Policy no-referrer, restrictive Permissions-Policy, production HSTS. Unsubscribe pages have no third-party assets/analytics, no-store and noindex to avoid token leakage.
- Secrets are compared in constant time. No URL query secrets for scheduler auth. Sensitive responses and redirects do not contain secret values. Token URLs never enter application info logs.
- Database connection is server-only, least-privilege runtime role without public anonymous database access. Migration credentials are handled separately in deployment instructions if needed. Parameterized SQL only. Lock ordering and bounded timeouts are consistent across workers/webhooks/unsubscribe to avoid deadlocks; retry safe transaction serialization failures.
- All owner pages and APIs independently reject invalid/expired sessions even if proxy is bypassed. Auth tests enumerate routes and exact exceptions.

## 11. UI implementation approach

Design brief: a mobile-friendly private web utility for one owner. Goal: import consented contacts and send with clear control over recipients, progress, and failures. Tone: quiet, legible, operational. The key decision surfaces are preview-before-import, exact-count send confirmation, and per-message delivery detail.

Per owner instruction, skip Refero/design research. Keep the app interface minimal with readable type, thin borders, clear buttons, and accessible controls. Do not invent a company logo or decorative app imagery. Owner-uploaded email images and logos are supported by the later media addition; no visual exploration workflow is required.

Owner navigation: Dashboard, Contacts, Compose, Drafts, Sent. Responsive sidebar/compact mobile navigation; visible focus states; labels and inline errors; accessible confirmation dialogs; clear empty/loading/error states. Tables have search/filter/page controls, and horizontal scrolling where needed. Status is conveyed with text as well as color.

Campaign detail includes requested cards, dispatch progress, filtered recipient table, errors/delay reasons, Pause/Resume, Process now, remaining daily budget, and next reset time. Refresh every ten seconds while queued/sending/paused; also refresh delivery metrics while viewing completed campaigns with outstanding sent recipients so late delivery updates remain visible. Stop polling when hidden/unmounted, prevent overlapping fetches, and offer manual refresh. No charting package is necessary.

## 12. Build phases and acceptance checks

After approval, run `npm run typecheck`, `npm run lint`, and `npm test` after EVERY phase. Integration tests require actual test Postgres; never silently skip them or substitute an in-memory database for locking tests. Run `npm run build` for the final pass and earlier when framework/config changes warrant it. Report actual commands/results and any external credential dependency honestly.

| Phase | Deliverables | Meaningful verification |
| --- | --- | --- |
| 1 | Next/TS/Tailwind setup, env example/validation, full schema/migrations, local/test DB, auth, request proxy, headers, CI | Fresh migrations; invalid env; credential/session expiry/tamper; login throttling across instances; origin checks; private route rejection |
| 2 | Single-request CSV dryRun preview/confirmation, consent, contacts table/CRUD, suppression-preserving soft delete | Parser fixtures, bytes/row bounds, UTF-8/quoted newlines, normalization, in-file/DB/racing duplicates, missing consent, re-upload/digest/tamper checks |
| 3 | Compose, safe formatting/personalization, preview, draft edit/delete, Resend test send | Placeholder fallback/escaping, URL/header injection, preview parity, draft version conflict, test-to-owner only and cap exclusion |
| 4 | Atomic enqueue, worker/claims/retries/global budget, Process now, pause/resume, unsubscribe footer/headers/page | Two concurrent workers, five-minute lease recovery, stable provider-key reuse, three retries, UTC cap/rollover across campaigns, no sending inline, suppression immediately before send, old token/idempotent one-click |
| 5 | Signature-verified durable inbox, webhook transitions and suppression | Real signed fixtures; forged/missing/altered/stale signatures rejected; duplicate transaction effects; delivery-before-sent; complaint-after-delivery; event-before-provider-save; no worker downgrade |
| 6 | Home totals, drafts/sent lists, campaign detail, mobile/accessibility pass, polling | Correct disjoint/overlapping counts and progress; search/filter/pagination; 10-second polling/cleanup; rendered desktop/mobile review |
| 7 | Complete README, external scheduler examples, deployment/env checklist, final security review | All checks plus production build; clean DB install; auth/CSRF route matrix; full mocked-provider workflow and credentialed live smoke test when configured |

Focused tests use a fake Resend adapter to assert outbound attempts/payloads and failure timing without emailing real contacts. Real SDK signature verification is exercised with known signed payloads. Queue/budget tests use multiple independent Postgres connections and concurrent transactions, asserting one provider acceptance per message and no cap overrun. A live smoke test uses only the owner's explicitly configured address, after the sending domain and webhook are configured; no bulk live send is part of implementation verification.

## 13. README and deployment deliverables

- Local prerequisites, install, local Postgres startup, migration generation/application, dev server, tests, typecheck/lint/build, production start.
- All required env vars: APP_NAME, APP_URL, DATABASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD_HASH, SESSION_SECRET, RESEND_API_KEY, RESEND_WEBHOOK_SECRET, SENDER_NAME, SENDER_EMAIL, REPLY_TO_EMAIL, POSTAL_ADDRESS, DAILY_SEND_CAP, BATCH_SIZE, QUEUE_SECRET. Explain UTC reset, default warm-up budget, provider quota including tests, and deployment secret handling.
- Password-hash command with hidden input, bcrypt cost, escaping `$` characters as `\$` in Next.js `.env` files (quotes alone are insufficient), cryptographically random session/queue secrets, and credential rotation.
- Add/verify a sending domain in Resend; copy that domain's actual generated SPF/DKIM records rather than invent values. Explain DMARC alignment and a cautious monitoring policy, avoiding duplicate SPF records; keep DNS setup specific to current Resend official docs verified in phase 7.
- Register `https://APP_URL/api/webhooks/resend`, select the documented events above, copy signing secret, verify replay/delivery, and troubleshoot unmatched events without logging contact data. Disable open/click tracking.
- Scheduler instructions with POST and Authorization header: cron-job.org example and GitHub Actions workflow (repository secrets for URL/QUEUE_SECRET, bounded curl timeout, scheduled plus workflow_dispatch). Explain scheduler delays, overlap safety, retries, and that each invocation processes at most a batch. Process now uses owner auth and the same queue logic.
- Explain why daily Vercel Hobby Cron alone does not drain frequent batches; no misleading GET-to-POST cron configuration. No deployment depends on Vercel Cron support.
- Vercel deployment: project import, supported Node version, region near database, pooled Postgres connection, migration-before-production workflow, all env scopes, custom HTTPS APP_URL, request/proxy behavior, function work budget, 1 MiB single-request CSV uploads, webhook deployment accessibility, preview deployments prevented from sending production campaigns.
- Operations: a practical warm-up table (days 1–3: 25/day; days 4–7: 50/day; week 2: 100/day; increase only with healthy bounce/complaint results and provider allowance), default DAILY_SEND_CAP=100 with explicit instructions to lower it for a new domain, pause/resume, date rollover, permanent suppression, soft deletion, old unsubscribe links, backup/restore preserving tokens, transient retries and provider idempotency retention, no promise to recall in-flight mail.
- Final smoke-test checklist: login -> import preview/consent -> draft -> test -> one-recipient controlled campaign -> process -> signed sent/delivered events -> unsubscribe -> verify next campaign suppresses the address; forged webhook and private unauthenticated requests rejected.

## 14. Approved simplifications and phase status

The owner approved implementation on 2026-11-16 with: 1 MiB/5,000-row CSV dryRun and re-upload; messages-based daily counting under an advisory lock; env-only cap/batch settings; SKIP LOCKED and a five-minute lease without fencing/payload/window machinery; at most three retries; dummy test footer; no Refero research; DAILY_SEND_CAP=100 example and a README warm-up schedule. Auth, CSRF/origin checks, verified/idempotent webhooks, non-mutating unsubscribe GET, public one-click POST, permanent suppression, final eligibility checks, and soft deletion remain required.

Phase 1 is complete. No additional plan approval is required for the remaining approved phases.

### Phase 1 results

- Installed and pinned Next.js 16.4.6, strict TypeScript, Tailwind, Drizzle/Postgres, Resend SDK, Zod, bcrypt, jose, and Vitest.
- Generated the five-table SQL migration and applied it to both real local development and test Postgres databases. Added Docker setup and CI checks.
- Implemented signed eight-hour sessions, credential-rotation invalidation, production cookie protections, persistent concurrent login throttling, proxy and handler auth, origin checks, bounded JSON parsing, certificate-verified database connections, and security headers/CSP nonces.
- Added minimal login and authenticated shell, a hidden-input password-hash command, startup env validation, `.env.example` with DAILY_SEND_CAP=100, and setup/warm-up README.
- Verification: typecheck passed; lint passed; 35 unit/integration tests passed; production build passed; real production HTTP smoke passed for login/logout, protected pages/APIs, cookie flags, CSRF rejection, headers, CSP nonces, and no secrets in HTML. Migration regeneration reports no schema drift. Dependency audit reports zero vulnerabilities after targeted patched development dependency overrides.
- The build uses Next.js's supported Webpack backend: Turbopack's CSS-worker IPC binding is denied by this workspace even on the escalated retry. No application functionality depends on the bundler choice.
- Build and smoke checks used synthetic test configuration. No owner password, real Resend key, or production database has been created/configured. Fill `.env.local` using README before running the owner app. No email was sent.
- Subsequent phases are recorded below.

### Phase 2 results

Implemented 1 MiB/5,000-row UTF-8 CSV parsing, consent-required dryRun preview and re-upload confirmation, duplicate reporting, normalized contact CRUD, search/filter/pagination, and soft deletion. Preview confirmation is bound to the file and counts without temporary import tables. Suppressed/deleted contacts are never reactivated. Typecheck and lint passed; 47 tests passed at the phase checkpoint.

### Phase 3 results

Implemented compose, draft save/edit/delete, optimistic version checks, shared live preview/rendering, safe simple formatting and links, literal escaped personalization with the fallback there, and tests restricted to ADMIN_EMAIL with a dummy footer. No test email creates contact message rows. Typecheck and lint passed; 53 tests passed at the phase checkpoint.

### Phase 4 results

Implemented enqueue-only send confirmation; SKIP LOCKED claiming; a five-minute lease; messages-based UTC cap under a Postgres advisory lock with in-flight capacity counted; stable provider idempotency keys; initial attempt plus three retries; pause/resume; owner/secret processor routes; visible postal/unsubscribe footers and RFC one-click headers. GET unsubscribe does not mutate; public POST is permanent/idempotent and old tokens survive soft deletion. Eligibility is rechecked under the contact lock. Typecheck and lint passed; 63 tests passed at the phase checkpoint. Real sends are conservatively paced using the existing rate-limit table, and fatal provider configuration errors close remaining unsent rows with an error.

### Phase 5 results

Implemented raw-body official SDK/Svix verification, a durable idempotent event inbox, matching by provider message ID, reconciliation of events arriving before provider IDs are saved, delivery timestamps/reasons, out-of-order transitions, and bounce/complaint/provider suppression. Worker and webhook mutations preserve stronger delivery evidence. Typecheck and lint passed; 70 tests passed at the phase checkpoint.

### Phase 6 results

Implemented home totals and last five campaigns, drafts/sent screens, delivery cards, dispatch progress, filtered/paginated recipient status/error tables, pause/resume, manual processing, UTC daily allowance, and ten-second visible-page refresh. Added accessible labels/dialogs, responsive table overflow, error/empty states, and minimal Tailwind styling without design research. Typecheck and lint passed; 71 tests passed at the phase checkpoint.

### Phase 7 results

Completed README setup/env/hash escaping, actual-domain SPF/DKIM and DMARC instructions with official links, webhook registration, warm-up table with the requested default cap 100, cron-job.org and GitHub Actions POST scheduling, Vercel deployment, operational boundaries, and troubleshooting. Added the scheduler workflow, formatted source, disabled incoming-request logs, enumerated handler auth/origin checks, and tested the complete import -> draft -> owner test -> enqueue -> fake-provider send -> signed delivery -> unsubscribe flow.

Final verification: typecheck passed; lint passed; 89 tests passed against real isolated Postgres; production build passed; migration regeneration found no drift; dependency installation audit reported zero vulnerabilities. No real email was sent and no production account was deployed. Final automated checks use a separate irgbs_verification_test database so they do not clear the running preview's records.

The Browser skill was attempted, but its runtime reported no available browser and discovery returned an empty list. Visual desktop/mobile inspection could not be completed; this is explicitly unverified rather than claimed as passed. Production HTTP and handler integration checks cover behavior and headers. Real Resend delivery/DNS verification requires the owner's actual configuration; the local preview uses synthetic credentials only.

Current local preview: http://localhost:3107 (owner@example.test / synthetic-owner-password-only). Keep these demo credentials local; configure the real owner account and provider before production use.

### Subsequent UI and CSV refinements

The owner requested a component refresh while retaining the zinc palette. The UI uses focused contact/import dialogs, shared buttons/status/modal/empty-state/pagination components, a sidebar, and functional compose formatting and viewport preview controls. Reference decisions are recorded in UI-DIRECTION.md. Business/security rules remain unchanged.

CSV headers now accept common email/first-name/last-name aliases, ignore case and separators, strip BOM/header whitespace, and ignore other columns with preview notices. Duplicate mapped columns use the first and warn. Missing email errors list discovered headers and accepted names. Tests include a synthetic nine-column people-100.csv fixture; no downloaded contact data is copied into the repository.

Verification for the UI/header refinement: typecheck and lint passed; all 114 tests passed on the isolated verification database; production build passed. Authenticated localhost HTTP checks confirmed all five main screens render the new shared shell, and CSV dry-run requests return ignored-column and duplicate-header notices plus a useful missing-email error. No contacts were imported by those checks. The downloaded people-100.csv parses as 100 valid contacts with one invalid record (record 102); the repository fixture contains 100 entirely synthetic contacts in the same nine-column format.

The browser runtime still reports no available browser, so desktop/mobile visual inspection remains unverified. The source includes responsive layouts, semantic controls, native focus-trapped dialogs, visible keyboard focus, and reduced-motion styles. The running preview at localhost:3107 serves the refreshed UI; restart tooling is documented in README.

### European hosting and unavailable DNS access

The owner requested European hosting and currently cannot access their domain DNS. Vercel Functions are configured for Frankfurt (`fra1`) in vercel.json; the hosted Postgres database should be created in Frankfurt too. Deployment can use Vercel's own public URL. Resend's default test sender supports only owner-account email tests until a domain is verified; no domain-access workaround or bulk-send bypass is implemented. Strict EU-only data residency remains a separate provider decision: Resend documents US account/log/metadata storage even with Ireland dispatch. README records the fast setup path and primary sources. No cloud account has been provisioned and no deployment has occurred.

Owner clarification: the requirement is an overseas/European sending location, not strict EU-only account-data storage. Target Resend domain sending region is Ireland (eu-west-1), with Vercel Functions and hosted Postgres in Frankfurt. This region must be selected when the verified domain is configured in Resend; changing application hosting alone does not select the email sending route. No guarantee is made about country labels or third-party IP geolocation. Sending-domain DNS access or another owned verified domain remains necessary for the full mailing list.

### Selected-recipient sending

Implemented the owner's approved choice between all active contacts and a manual selection. Compose uses a searchable, paginated checkbox picker with selections preserved across pages. Drafts store the mode and UUIDs in campaigns.recipient_selection via migration 0001; older content edits preserve the selection. Confirmation counts only eligible contacts and binds recipient identities to the draft/version. The queue uses only the saved scope and retains suppression checks before dispatch. Each message still has one To recipient, and test sends still go only to ADMIN_EMAIL.

Typecheck, lint, all 125 unit/integration tests, and the production build passed. Database tests used only the isolated local irgbs_verification_test database. Applied the additive migration to the linked Frankfurt Neon database and restarted the local production-mode server behind the existing HTTPS tunnel. Authenticated live HTTP checks verified picker access, draft save/reload, selection persistence, zero message rows on save, exact selected-recipient confirmation, and removal of the temporary verification draft. No emails were sent and no existing campaigns or contacts were changed by these checks. The browser runtime reports no connected browser; rendered desktop/mobile visual review remains unverified. Vercel deployment and sending-domain verification remain outstanding.

### Image uploads and reusable brand layouts

Implemented authenticated device uploads and a reusable private image library in the existing Postgres database. Body images are saved as structured references/descriptions, displayed as removable cards below the text, and rendered with logo/colour/heading/button options from a copied campaign design. Named saved layouts preserve message content, body photos, and recipient choices when applied. Sending uses official Resend CID attachments without public image hosting. No video upload, raw HTML editing, external file storage, or extra env variables are introduced.

Typecheck, lint, the production build, and all 134 unit/integration tests pass. Tests cover file spoofing/corruption/limits, image normalization/metadata stripping, private reads and origin checks, safe rendering, persisted references, template copying, deletion protection, and test/queue attachment parity. Applied migration 0002 to Neon and restarted the local production-mode app. Live authenticated HTTP checks verified upload, private image decoding, layout save, campaign image/design persistence, zero queue rows on save, CID deduplication, and used-image deletion rejection. The temporary campaign, template, and asset were removed; no emails were sent or existing records changed. Browser visual inspection remains unavailable in this workspace; actual client image rendering should be checked with the owner's next test email.

### Visual text formatting

Replaced the formatting-code textarea with a minimal Tiptap 3.34 visual editor. Bold/italic modify text marks immediately instead of inserting stars; links use a dialog; Undo/Redo and keyboard shortcuts are available. Only paragraphs, text, hard breaks, bold/italic, and safe HTTP(S) links are enabled. The owner requested this change to avoid confusing formatting codes. Existing drafts convert the supported legacy syntax into the editor; queued/sent legacy content retains its renderer. Migration 0003 adds nullable campaigns.body_document; new rich documents are validated, bounded, matched against readable body text, and rendered through escaping rather than trusted HTML. Image/brand/recipient/queue/suppression behavior is retained.

Typecheck, lint, the production build, and all 144 tests pass, including real headless editor command tests and integration checks for document persistence, legacy conversion, unsafe links/nodes, escaped personalization, and test/queue rendering. Applied migration 0003 to Neon and restarted the local app behind the existing HTTPS tunnel. Live authenticated HTTP checks verified the new controls replace the textarea, rich draft save/reload, readable text without star codes, rendered bold/italic/link output, and zero queued messages. The temporary verification draft was removed; no emails were sent and existing records were preserved. No browser is connected, so no rendered browser interaction/screenshot review is claimed.

### Sharper app components

Refined the interface at the owner's request while retaining the approved zinc/white palette and page layout. Replaced the initial-letter badge with a shared neutral mail mark on login and navigation; app names still come from APP_NAME. Introduced shared corner-radius roles, stronger active navigation, clearer labels, modestly larger small text, sharper buttons/fields/cards/dialogs, and more direct login/footer copy. No email renderer, database, environment, or sending behavior changes were made for this refinement.

Typecheck, lint, the production build, and the existing 144 tests pass. Restarted the local preview and verified the login, all five main pages, delivered stylesheet tokens, and continued rejection of unauthenticated contact access through read-only HTTP checks. No records changed and no emails were sent. No browser connection is available, so rendered visual review remains unverified; the owner can review the live preview.
