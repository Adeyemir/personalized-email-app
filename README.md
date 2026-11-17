# Irgbs

A private, single-owner bulk email app for about 3,000 consented contacts. Import CSV, compose drafts, send a test to yourself, queue controlled batches, and inspect each message's delivery status. There are no public signups, multiple users, tracking pixels, click tracking, or automation builders.

## Local setup

Requirements: Node.js 22+, npm, Docker Desktop (or an existing Postgres server), and a Resend account with a sending domain.

```sh
npm ci
npm run db:up
cp .env.example .env.local
npm run hash-password
```

The hash command uses hidden input, bcrypt cost 12, a minimum of 12 characters, and a maximum of 72 UTF-8 bytes. Copy the printed **.env.local assignment**: it escapes each `$` as `\$`, because quotes alone do not prevent Next.js variable expansion. For a Vercel environment variable, use the separately printed raw hash without quotes or backslashes. Generate the session and queue secrets separately:

```sh
openssl rand -hex 32
openssl rand -hex 32
```

Fill every variable in `.env.local`, including actual provider credentials. Create the Resend webhook entry for your intended public URL to obtain its signing secret before starting the app. It does not need to receive events until you send mail. For local webhook testing use a temporary HTTPS tunnel to your local server; update its endpoint/signing secret when the URL changes.

```sh
npm run db:migrate
npm run dev
```

Open [localhost:3000](http://localhost:3000) and log in with your configured ADMIN_EMAIL and password. The Docker service binds Postgres to loopback on port 55432 and creates separate `irgbs` and `irgbs_test` databases on first initialization. Existing database volumes are retained. If you provide your own server or use a previously initialized volume without a test database, create `irgbs_test` separately. Migration generation/application is explicit; app startup never changes your database.

An incomplete configuration fails at startup with variable names, without exposing values. Use a real production database and credentials for deployment; automated checks use synthetic configuration. The temporary development preview shared during implementation uses synthetic credentials and is not a configured sending environment.

## Local demo preview

For a local look before setting up your real credentials, start Docker/Postgres with `npm run db:up`, then run `npm run preview`. Open [localhost:3107](http://localhost:3107) and use `owner@example.test` / `synthetic-owner-password-only`. This is a local-only demo with synthetic credentials; real email sending is not configured. The preview creates/applies migrations to a separate `irgbs_preview` database, while automated tests use a database ending in `_test`. Your preview contacts and drafts survive test runs. Restarting the demo invalidates previous demo sessions; sign in again when needed.

## Environment variables

| Variable                  | Purpose                                                                                    |
| ------------------------- | ------------------------------------------------------------------------------------------ |
| APP_NAME                  | Display name; example Irgbs, no fixed company identity                                     |
| APP_URL                   | Canonical origin, no path/query; HTTP only on loopback in development, HTTPS in production |
| DATABASE_URL              | Private Postgres URL, pooled URL recommended for hosted runtime                            |
| DATABASE_URL_UNPOOLED     | Optional direct Postgres URL for migrations and Drizzle tooling; falls back to DATABASE_URL |
| ADMIN_EMAIL               | The only owner account and only test-email destination                                     |
| ADMIN_PASSWORD_HASH       | Bcrypt hash, cost 12–16; changing it invalidates existing sessions                         |
| SESSION_SECRET            | Independently generated random secret with at least 32 bytes of entropy                    |
| RESEND_API_KEY            | Server-side sending key for your verified domain                                           |
| RESEND_WEBHOOK_SECRET     | Signing secret from the exact webhook endpoint entry                                       |
| SENDER_NAME, SENDER_EMAIL | Sender identity, from your verified domain                                                 |
| REPLY_TO_EMAIL            | Monitored reply destination                                                                |
| POSTAL_ADDRESS            | Required visible postal address in every email                                             |
| DAILY_SEND_CAP            | Global UTC campaign cap; `.env.example` is 100                                             |
| BATCH_SIZE                | Maximum messages claimed per invocation; default example 10, allowed 1–100                 |
| QUEUE_SECRET              | Separate random bearer secret for external queue requests                                  |
| TEST_DATABASE_URL         | Optional dedicated test database override; its name must end in `_test`                    |

Branding is supplied from server configuration. No secrets use NEXT_PUBLIC variables. Hosted database connections enforce certificate-verified TLS, even if the URL requests weaker sslmode. Loopback local Postgres uses plain local TCP. Use a least-privilege application role with table DML access and a separate migration role for schema changes; do not expose the database through an anonymous web API. Neon setup writes the pooled runtime URL to DATABASE_URL and the direct migration URL to DATABASE_URL_UNPOOLED in your ignored `.env.local`. Migration scripts and Drizzle tooling prefer DATABASE_URL_UNPOOLED when supplied. Keep TEST_DATABASE_URL pointed at a separate local test database.

## Sending-domain DNS

1. In [Resend Domains](https://resend.com/domains), add your domain or a sending subdomain such as `updates.example.com`, and select a suitable region.
2. Open the domain's Records tab. Copy the **exact** SPF and DKIM records generated for that domain, including host names, values, record types, and any MX priority. They may include TXT, MX, or CNAME records. Values are domain- and region-specific; do not substitute generic records from examples.
3. Publish those records at your DNS provider. CNAME records must be DNS-only, without HTTP proxying. Do not add multiple SPF TXT policies to the same hostname; if one already exists, reconcile it with the provider's instructions. Resend's sending/return-path records do not require replacing your normal inbound mailbox MX records.
4. Wait until Resend shows the domain verified. Set SENDER_EMAIL to an address on that verified sending domain and REPLY_TO_EMAIL to a monitored mailbox. Disable open and click tracking in the domain settings.
5. Add a DMARC TXT policy at the appropriate `_dmarc` hostname. Begin with monitoring, for example `v=DMARC1; p=none; rua=mailto:dmarc-reports@example.com` after replacing the domain/report mailbox with yours. Verify SPF/DKIM alignment and `dmarc=pass` from every legitimate sender before tightening to quarantine/reject. Keep only one DMARC record for that hostname.

Follow the current official [domain setup](https://resend.com/docs/add-a-domain) and [DMARC guide](https://resend.com/docs/dashboard/domains/dmarc); confirm generated values in your own dashboard. Instructions were checked on 2026-11-16.

## Webhooks

Create a webhook in [Resend Webhooks](https://resend.com/webhooks):

```text
https://YOUR_APP_HOST/api/webhooks/resend
```

Subscribe to `email.sent`, `email.delivered`, `email.delivery_delayed`, `email.bounced`, `email.complained`, `email.failed`, and `email.suppressed`. Copy that entry's signing secret to RESEND_WEBHOOK_SECRET and redeploy. The endpoint is public so Resend can call it; deployment protection must not block it. Invalid/missing Svix signatures are rejected before database writes. Verification uses the raw body and the official SDK, as described in [Resend verification](https://resend.com/docs/webhooks/verify-webhooks-requests).

Use the webhook dashboard to inspect delivery attempts and replay an event. Duplicates are safe. Verified events arriving before their provider ID is saved remain in the inbox and are replayed during queue processing, including when the send cap is exhausted. Match uses `data.email_id`, never a recipient address. Delivery delays are handled by Resend; the application does not resend accepted mail because of a delay. Hard bounces and complaints permanently suppress the contact. Open/click events are not enabled.

### Local webhook testing with an HTTPS tunnel

Deployment is not required to receive real webhook updates locally. With an authenticated ngrok agent installed, run this in one terminal:

```sh
ngrok http http://127.0.0.1:3000 --inspect=false
```

Request inspection is disabled to avoid storing webhook payloads and login submissions in the local inspector. Set APP_URL in `.env.local` to the HTTPS origin ngrok displays, without a trailing path. Register that origin plus `/api/webhooks/resend` in Resend with the seven events listed above, and save the real signing secret as RESEND_WEBHOOK_SECRET. An API key with full access can also register the webhook through the official SDK; do not print the returned signing secret.

For the public tunnel, run the local app in production mode so session cookies are Secure and the development server is not exposed:

```sh
npm run build
npm run start -- --hostname 127.0.0.1 --port 3000
```

Log in through the HTTPS tunnel URL. The origin checks expect APP_URL, so use that URL for the app instead of localhost during this test. Both the app and ngrok must remain running, and the computer must remain awake. If the tunnel origin changes, update APP_URL and the registered webhook endpoint, then restart the app. Keep each webhook's signing secret paired with its endpoint; disable the temporary webhook in Resend when local testing is finished.

Until your own sending domain is verified, use SENDER_EMAIL=onboarding@resend.dev and set ADMIN_EMAIL to the email associated with your Resend account. This permits only tests to that account email; keep REPLY_TO_EMAIL as your monitored mailbox. Domain verification is still required to send to the contact list, and the test domain does not establish your chosen European sending region. See [Resend testing restrictions](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain) and [ngrok agent commands](https://ngrok.com/docs/agent/cli).

## Visual email editor

Bold and italic are shown directly while writing. Select words and press **Bold** or **Italic**, or toggle a format before typing. Ctrl/Cmd+B and Ctrl/Cmd+I work, with Undo/Redo controls in the toolbar. The link button opens a dialog for visible text and a full HTTP/HTTPS address; it does not insert formatting codes. Use Enter for a new paragraph and Shift+Enter for a line break. Images still use the private upload/library flow below.

Older drafts are converted from the previously supported simple formatting into the visual editor when opened. Save the draft to persist the structured document. Existing queued/sent legacy messages retain their renderer. New messages store readable text plus a restricted JSON document, rather than trusted raw HTML. The server validates paragraphs, text, hard breaks, bold/italic marks, and safe links, bounds document complexity, checks text/document consistency, and escapes all content and substitutions when generating emails. Plain-text alternatives retain readable link destinations. Apply migration `0003_visual_email_editor.sql` before running this version. No new environment variables are needed.

## Images and reusable brand layouts

In Compose, use the **Add image** icon in the formatting toolbar. Choose **Upload image**, select a PNG/JPEG from your device, add an accessible description, and insert it. Images appear as removable cards beneath the message and render below its text in the live preview and sent email. You can reuse uploaded images from the private library. Removing an image from a draft keeps the library copy; deleting an unused library image removes its stored file.

Open **Layout & branding** and choose **Branded email** to add a logo, accent colour, heading, and optional HTTPS button. Save a named layout to reuse it in other drafts. Applying a saved layout preserves the current subject, message, body images, and recipients. Each campaign stores its own copy; deleting a saved layout does not change existing campaigns. App identity still comes from APP_NAME; sender identity and the postal footer remain environment-controlled.

Uploads are limited to 2 MiB PNG/JPEG and 16 megapixels. The server checks file signatures, decodes and re-encodes images with Sharp, removes metadata, and resizes to fit 1600 × 1600. Each optimized file must be at most 1 MiB. Emails allow three body images plus a logo, totaling at most 3 MiB of unique image data. The library is bounded to 100 images/64 MiB, and 20 saved layouts. SVG, arbitrary HTML, remote image downloads, and video uploads are not supported; link to a hosted video with text or the branded button.

Images are stored in the existing Postgres database and sent as Resend CID inline attachments using the individual send endpoint. No new storage account, public image endpoint, or extra env variable is needed. Email image display does not depend on the tunnel staying online, though unsubscribe and app links still need a reachable app. Recipients' email clients may block images until the recipient allows them. Keep images small because embedding increases email size and database bandwidth. A larger library may eventually warrant separate object storage.

Asset and template routes require the owner session; mutations also require the correct origin. Private image responses use no-store and nosniff. Used images cannot be deleted from under drafts, queued/sent campaigns, or saved layouts. Image references are validated and locked during draft/template saves and again before enqueue. Queued campaign content/design and image bytes remain stable for provider idempotency. All sender, cap, suppression, unsubscribe, signature, and per-recipient privacy behavior is retained. Apply migration `0002_email_images_and_templates.sql` before running the updated app; existing campaigns default to the simple layout. See [Resend inline images](https://resend.com/docs/dashboard/emails/embed-inline-images).

## Choosing recipients

In Compose, choose **All active contacts** or **Selected contacts**. For a selected send, click **Choose contacts**, search by name/email, and tick recipients. Choices remain selected across pages and searches. **Select this page** affects only the visible page; **Clear selection** removes every choice. Save the draft to preserve its recipient selection when you leave and reopen it.

The confirmation shows the exact number of eligible recipients, daily cap, and remaining allowance. Selected contacts who have unsubscribed, bounced, complained, been suppressed, or been deleted are excluded. Empty selections never fall back to sending to everyone. If the draft or confirmed recipients change, review a fresh confirmation before sending. Sending still creates one separate message per contact, without CC/BCC lists. **Send test** always goes only to the configured admin email and does not send to the selected contacts.

Apply the committed `0001_recipient_selection.sql` migration before running the updated app. Existing campaigns default to all active contacts; already queued messages remain unchanged.

## Queue scheduling and manual processing

Click **Process now** on the dashboard or campaign detail page to run one bounded batch using your owner session. It uses the same processor as scheduled requests. Clicking Send in Compose only queues recipients, and never sends inline.

The external endpoint is **POST** `/api/queue/process` with `Authorization: Bearer QUEUE_SECRET`. No cookie or browser origin is needed. A manual command, with the secret in a local environment variable, is:

```sh
curl --fail-with-body --silent --show-error \
  --connect-timeout 10 --max-time 65 \
  --request POST \
  --header "Authorization: Bearer $QUEUE_SECRET" \
  "${APP_URL%/}/api/queue/process"
```

Do not put the secret in a query string, paste it into public logs, or enable shell tracing. Rotate QUEUE_SECRET and update your scheduler if it is exposed.

**cron-job.org:** create a job for your production endpoint, choose POST, add the Authorization header, and run every 1–5 minutes. Use a timeout of at least 60 seconds if supported. Each call handles at most BATCH_SIZE messages and may stop early near its work deadline. If the scheduler times out first, overlapping/repeated invocations remain protected by row claims and provider idempotency. Monitor job failures rather than assuming every scheduled run happened.

**GitHub Actions:** the included [.github/workflows/process-queue.yml](.github/workflows/process-queue.yml) runs every five minutes and supports manual dispatch. Add repository secrets `IRGBS_APP_URL` and `IRGBS_QUEUE_SECRET`. Scheduled workflows run from the default branch; actual start times can be delayed. If using a public repository, follow GitHub's scheduled-workflow activity requirements. Protect access to repository secrets.

Vercel's legacy Hobby Cron Jobs are limited to daily invocation per job with imprecise timing, so they are not the primary scheduler. There is no broken GET cron pointing at a POST handler. See [current Vercel limits](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing). External calls still use your Vercel function allowance.

The processor has a 45-second work budget, 60-second route maximum, eight-second provider timeout, and five-minute claim lease. SKIP LOCKED prevents simultaneous claims. A Postgres advisory lock protects the UTC sent_at count and outstanding in-flight capacity across campaigns and workers. Real provider requests share one pacing slot per database-clock second, with a pause between attempts; 429/5xx failures honor backoff and Retry-After. Transient failures receive at most three retries after the initial attempt. Permanent errors fail immediately. Fatal API-key/domain errors stop the campaign and close remaining unsent rows with a reason.

Every retry uses a stable per-message Resend idempotency key and deterministic frozen campaign/sender/recipient inputs. Resend retains keys for [24 hours](https://resend.com/docs/dashboard/emails/idempotency-keys). As requested, there is no stored request payload, fencing token, or special 23-hour retry mechanism. A server crash around an external API call can leave acceptance uncertain; investigate provider logs before manually creating a replacement campaign. Database transactions cannot promise unlimited exactly-once delivery across a third-party service. Avoid changing the email renderer during an active campaign.

## Daily cap and new-domain warm-up

The default DAILY_SEND_CAP is **100**. For a new domain, lower it to **25** before starting. This is a conservative starting schedule, not a guarantee of delivery. Increase only when delivery results are healthy and the allowance fits your current provider plan.

| Period        |           DAILY_SEND_CAP | Action                                                        |
| ------------- | -----------------------: | ------------------------------------------------------------- |
| Days 1–3      |                       25 | Begin with recently engaged, consented contacts               |
| Days 4–7      |                       50 | Increase only with healthy delivery results                   |
| Week 2        |                      100 | Continue watching bounces and complaints                      |
| Week 3 onward | 100 or gradual increases | Stay within provider daily/monthly limits; avoid sudden jumps |

Change env values and redeploy to adjust the cap or batch size. The app counts messages with sent_at today in UTC, irrespective of their later delivery state. Outstanding sending claims occupy remaining capacity until resolved. At midnight UTC the next day's allowance becomes available; work continues on the next scheduler/manual call. Attempts are deferred briefly near the midnight boundary. Daily provider quota errors wait for the next UTC day.

Test emails do not create contact-message rows or consume the application's campaign cap, but **do consume Resend's quota**, as may other activity on the account. Check your actual provider allowance and leave room for tests. The application does not increase your Resend plan's daily/monthly limits.

## Contacts, unsubscribe, and statuses

CSV uses UTF-8, at most **1 MiB (1,048,576 bytes)** and **5,000 data rows**. An email column is required; first and last names are optional. Headers ignore case, spaces, underscores, and hyphens. Email aliases: email, e-mail, email address, mail. First-name aliases: first name, firstname, first, given name. Last-name aliases: last name, lastname, last, surname, family name. Extra columns are ignored and listed in preview; duplicate matches use the first column and show a warning. A missing email column reports the headers found and the accepted names. Preview also reports valid/duplicate/invalid counts and sample errors. Confirmation re-uploads and revalidates the file. Consent is mandatory for imports and single additions. Duplicate addresses are never reactivated or silently overwritten.

Email addresses are lowercased and trimmed. Deleting a contact hides and suppresses it while retaining message history and old unsubscribe tokens. It is not a full erasure operation. Suppressed addresses cannot be reactivated in this app. Email correction is allowed only before any message history and without suppression; afterwards delete and add the corrected address. Names remain editable.

Every campaign email includes a postal address, visible unsubscribe link, List-Unsubscribe header and one-click POST header. Opening the visible GET link does not mutate data, to avoid link-scanner unsubscribes. Pressing Confirm needs no login. Mail clients can POST `List-Unsubscribe=One-Click` directly to the header URL. Old tokens remain valid and repeated requests are idempotent. Restore contacts/messages/tokens together from backups. The sender rechecks eligibility under a contact lock immediately before dispatch. An already accepted/in-flight email cannot be recalled.

Test emails have a plain dummy footer, not a functional unsubscribe capability. They are sent only to ADMIN_EMAIL. Draft body supports **bold**, _italic_, links, and `{{first_name}}` with the fallback `there`. Raw HTML and substituted values are escaped.

Pending includes queued and sending. Sent means accepted by the provider, not yet a terminal delivery result. Campaign completion means dispatch completed, including any failed or suppressed recipients; delivery events may arrive afterward. Unsubscribed is a separate, overlapping count of uses of that campaign's message links. Complained and suppressed are shown separately so the delivery totals reconcile. The campaign page refreshes status every ten seconds while visible. Pause stops subsequent sends; an in-flight request may finish. Resume uses existing message rows, not a new recipient list.

## Fast deployment while domain access is unavailable

The app can be hosted before your sending domain is verified. `vercel.json` pins Vercel Functions to Frankfurt (`fra1`); create the Neon database in AWS Europe (Frankfurt), `aws-eu-central-1`, to keep application/database round trips close. Use the Vercel-provided public URL until your own domain is accessible. Account creation and the real database/API credentials are still required; no production deployment has been made.

For an initial owner-only email test, Resend permits `SENDER_EMAIL=onboarding@resend.dev` without verifying your own domain. Set ADMIN_EMAIL to the exact email address on your Resend account, and use that same address for REPLY_TO_EMAIL if it receives replies. This sender cannot deliver a bulk campaign to other recipients. Keep real campaigns unsent until you regain DNS access and verify an owned domain. The existing consent and suppression controls still apply.

For this project, the owner clarified the requirement as abroad/European email dispatch rather than strict EU-only storage. Choose **Ireland (`eu-west-1`)** when adding the sending domain in Resend; keep the application and database in Frankfurt. The sender display name/address remains the configured SENDER_NAME/SENDER_EMAIL. A country label or any particular result in third-party IP-geolocation tools is not guaranteed.

Hosting locality is distinct from full data residency. Vercel serves static assets through a global CDN. Resend's Ireland sending region only controls dispatch; Resend documents that account data, email metadata, logs, and API records remain in the United States. If the owner's requirement is strict EU-only processing/storage, review the provider choices before uploading real contact lists rather than claiming that the Frankfurt setting satisfies it.

Official references: [Vercel regions configuration](https://vercel.com/docs/functions/configuring-functions/region), [Neon regions](https://neon.com/docs/introduction/regions), [Resend test-domain limits](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain), and [Resend data residency](https://resend.com/docs/dashboard/domains/regions).

## Vercel deployment

1. Create a Neon or Supabase Postgres database in Frankfurt, matching the configured Vercel `fra1` region. Use the private pooled runtime URL with certificate-verified TLS; keep migration privileges separate where possible.
2. Import this repository into Vercel as a Next.js project, use Node.js 22+, and build with `npm run build`. The supported Webpack backend is used because Turbopack CSS-worker IPC is restricted in this development workspace; no feature depends on the bundler.
3. Set every required env variable for Production. Use the raw bcrypt hash in the Vercel env UI. Set APP_URL to your final HTTPS origin and keep preview sending credentials/databases separate. Sending is explicitly disabled when VERCEL_ENV is preview.
4. Apply committed migrations against production with the migration connection in a controlled job before the release. Do not run schema push or database migrations on every serverless cold start. Back up before future schema migrations.
5. Deploy, attach the canonical HTTPS domain, register/update the Resend webhook, and ensure deployment protection permits provider/scheduler requests. Configure the external scheduler with the matching QUEUE_SECRET.
6. Complete the small controlled smoke test below before queueing your full list. Startup errors list missing env names without printing values.

The app validates sessions in both proxy and page/route handlers. Owner mutations require exact canonical Origin; scheduler, webhook, and unsubscribe endpoints use their separate secret/signature/token protocols. Sessions use an eight-hour signed httpOnly, Secure, SameSite cookie in production. Local HTTP has a development-only cookie exception. Rotating the password hash or SESSION_SECRET invalidates sessions; logout clears the browser cookie. Login limits are stored in Postgres. Only Vercel's overwritten client IP header is trusted; other deployments share a conservative bucket unless a trusted proxy adapter is added.

Application logs do not print contact addresses, tokens, or secrets, and Next incoming-request logging is disabled. Restrict platform access-log retention and visibility because infrastructure may still record request paths. Unsubscribe responses are private/no-store/noindex with no-referrer, and there are no third-party analytics. Security headers include CSP script nonces, frame restrictions, nosniff, and production HSTS.

## Checks and troubleshooting

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

Full tests require real test Postgres and fail if unavailable. TEST_DATABASE_URL must name a database ending in `_test`; tests truncate application data there. Never use production or a database containing contacts you need. `npm run test:unit` runs without Postgres. CI supplies Postgres and synthetic build configuration. Targeted dev dependency overrides pin patched esbuild/minimatch versions; the generator, lint, and tests verify compatibility.

After editing the schema, run `npm run db:generate`, review and commit the SQL/metadata, then `npm run db:migrate` in the target environment. `db:generate` with no changes should produce no new migrations.

If login fails, check the hash escaping for local env, canonical Origin, and persistent rate limits (five attempts per client/15 minutes plus an account-wide ceiling). If sending stops, inspect the campaign/recipient error, provider credentials/domain verification, quota, and scheduler results. If statuses stop at sent, check webhook delivery attempts, signing secret, URL accessibility, and event subscriptions. Run Process now to reconcile unmatched inbox events. Never clear suppression records to solve a delivery issue.

Production smoke test: log in; import a small consented CSV; preview counts; save a draft; test to yourself; queue a one-recipient controlled list; process a batch; confirm signed sent/delivered updates; unsubscribe using an old link; verify that address cannot be queued again. Check unsigned webhook rejection and unauthenticated API rejection. Automated tests use an injected fake sender and real signed webhook fixtures; they do not email real contacts.
