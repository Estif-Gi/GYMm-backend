# Multi-gym MVP backend

Express 5, TypeScript strict mode, Bun, and Mongoose. One API process and a separate one-shot job command. No frontend or online payment processor.

## Run locally

1. Install Bun and Docker Desktop (or supply a MongoDB replica-set URI).
2. Run `bun install`, then copy `.env.example` to `.env` and set a random `JWT_SECRET` of at least 32 characters.
3. Run `docker compose up -d --wait`. The development MongoDB binds only to localhost and automatically initializes a single-node replica set. It has no authentication; use authenticated MongoDB with TLS in production.
4. Set `BOOTSTRAP_LOGIN` and a unique `BOOTSTRAP_PASSWORD` (at least 16 characters) in your environment. Run `bun run bootstrap` once. Remove these variables afterward. This command refuses to run when a super admin already exists and serializes concurrent bootstrap attempts.
5. Run `bun run dev`, or `bun run dev:nodemon` to use the supplied `nodemon.json`. Production: `bun run start`.
6. Run `bun run jobs` on a schedule, for example every five minutes. It generates expiry inbox notifications and processes up to 100 push recipients per run. Multiple job processes can run safely; push delivery is at least once and can duplicate after a crash.

Other commands:

For MongoDB Atlas, set `MONGODB_URI` in the ignored local `.env` and percent-encode special characters in the password. If Bun's SRV lookup fails on your network, set `MONGODB_DNS_SERVERS` to a comma-separated list of reachable DNS resolver IPs. Leave it unset to use the system resolver.

```sh
bun run typecheck
bun test --timeout 120000
bun run docs
```

Tests launch an isolated MongoDB replica set with `mongodb-memory-server`; the first run downloads MongoDB 8.0.17. They never use the configured application database. Docker is not required for tests.

On Windows, the default archive includes large debug-symbol files. To fetch only the server executable instead, run `python scripts/fetch-test-mongo.py`, then in PowerShell run `$env:MONGOMS_SYSTEM_BINARY = (Resolve-Path '.cache/mongodb/mongod.exe').Path` before the tests. The helper fetches the official archive by HTTP ranges and validates the ZIP entry CRC.

## API and Postman

Import `docs/openapi.json` into an OpenAPI viewer and `postman/gym-api.postman_collection.json` into Postman. The collection captures login tokens and common created IDs. Set the collection's login/password, authenticate as the appropriate account, and select `gymId`. All API routes start with `/api/v1`; health probes are `/health/live` and `/health/ready`.

Open `http://localhost:3000/` for API discovery, `http://localhost:3000/health/live` for the process check, or `http://localhost:3000/api/v1/gyms` for the public gym directory. Wait for the terminal's `Gym API listening` message before making requests: startup first connects to MongoDB and initializes indexes. Protected endpoints require a bearer token. Run commands explicitly load the project-root `.env`; restart a running server after changing the entry point or environment.

Recommended flow: bootstrap administrator → create owner account → provision gym → owner creates plans, payment destinations, and staff/member invitations → redeem invitations → read the member directory to obtain gym-user IDs → record a payment → generate the member QR → cashier checks in the member.

Use `recordId` for the specific record targeted by an update/read. `memberGymUserId` and `trainerGymUserId` are gym-role record IDs, not global user IDs. Change `idempotencyKey` for a new payment, retain it for a retry. Bank payment JSON must include `proofAssetId` returned from a raw image upload. The collection's media request uses binary file mode: choose a file and set its matching MIME type. Notifications from trainers omit `memberGymUserIds`; their audience is resolved from assignments.

## Authorization and identity

Every protected request rechecks the global account and auth session; gym routes additionally recheck the current active gym role. Access tokens live for 15 minutes. Refresh tokens are random, hashed in MongoDB, rotate on use, expire after 30 days, and are revoked on logout. Account deactivation revokes sessions. TTL cleanup does not replace request-time expiration checks. Last-seen writes are throttled to five minutes.

All account creation and login use normalized international phone numbers as the login identifier. Gym enrollment never links an existing account without acceptance. Staff receive a single-use 72-hour invitation token to deliver directly to the intended person through a trusted channel. This MVP does not send email. Existing users must supply their current password and matching login when redeeming; new users prove possession of the delivered token and set their password. Tokens must never be included in logs or public links without appropriate handling. A revoked inviter cannot grant access. Previously deactivated gym links require explicit owner reactivation; redeeming a member invitation cannot revive staff privileges. Public signup alone does not verify ownership of a phone number.

Cashiers can invite members, see operational directory and schedules, record payments, read their own receipts and payments, and record check-ins. They cannot list the ledger or reports, invite staff, or change plans. Trainers see assigned members and their own schedule, can check their own attendance history, and edit explicitly allowed public-profile fields. Owners control trainer-directory visibility. Trainer messages target currently assigned active subscriptions and are limited by a database-unique gym-local date key. Members retain their own term and attendance history via `/me/gyms/:gymId/...` even after expiry or gym-role deactivation.

Platform administration is separate from gym authorization. Super admins do not implicitly gain access to gym finances. Removing/demoting the final active super admin is transactionally rejected. The platform admin UI can use a fixed platform theme; selected-gym bootstrap returns only that gym's theme. Audit events have no edit or delete API.

## Ledger and time rules

All amounts are safe integer minor units with explicit ISO currency codes. Gym currency is fixed after provisioning. Payments snapshot both plan and destination. Bank references must already be masked (at least four asterisks and at most four final digits); full banking details are not stored. One full plan per payment; no refunds, partial payments, or split tender.

A stable `GymUser.revision` write serializes payment/void/reminder decisions within transactions. Concurrent renewals append consecutive terms. A valid future prepaid term extends the latest term. `endAt` is exclusive. Dates are stored in UTC; duration arithmetic happens in the gym's IANA timezone. Calendar months clamp to the last valid day (January 31 + one month = February 28/29); subsequent renewals start from that clamped date. Calendar days preserve local wall time across DST.

Idempotency is gym-wide: an identical normalized payment request returns the original payment; changed details yield 409. Voiding cancels the linked term and preserves both records. If any later valid term exists, voiding is conservatively refused; no ledger cascade or refund is performed. Reports show gross, voided, and net totals by destination and currency, using payment recording dates in the requested half-open UTC interval.

Expiry status is derived on read. Contiguous prepaid terms extend the effective expiry, suppressing premature reminders. Jobs re-resolve expiry while holding the same member lock. Dedupe includes member, effective expiry, and reminder threshold; missed runs are covered while the membership is still active. Attendance uniqueness uses the gym-local day. QRs contain only opaque gym-role IDs, gym ID, subject type, purpose and timing, and expire after two minutes.

## Storage, browser security, and deployment

Local assets live outside the web root in `storage/`. To use a private S3-compatible bucket set `STORAGE_DRIVER=s3`, `S3_BUCKET`, `S3_REGION`, optional `S3_ENDPOINT`, and standard AWS credentials. Keep the bucket private; the API streams authorized reads. Uploads accept raw PNG, JPEG or WebP bodies up to 5 MiB and check MIME and magic bytes. Proof remains private and cannot be published. Catalog images require owner publication and a published catalog reference. Workout images are served only through an accessible published guide. There is no image transcoding or malware scanner in this MVP.

Set exact comma-separated `ALLOWED_ORIGINS`. Credentialed CORS, same-site refresh cookies, origin validation, Fetch Metadata checks, and the `X-CSRF-Protection: 1` header protect cookie mutations. Production refresh cookies are Secure and HttpOnly, with SameSite=Strict. Deploy API and web clients on the same site; truly cross-site cookies are intentionally unsupported. Non-browser clients using the refresh cookie must send `X-CSRF-Protection: 1`. Bearer tokens should be held in client memory. Terminate HTTPS at a trusted proxy; default Express proxy trust is disabled. Rate limits use process-local memory and must be replaced with a shared store before horizontally scaling.

Optional Web Push requires VAPID settings. Browser subscriptions stay private and support multiple devices. Supported endpoint hosts are FCM, Mozilla, Apple, and Windows push services; arbitrary URLs are rejected to avoid server-side request forgery. Push retries use exponential backoff and remove 404/410 subscriptions. In-app inbox writes always happen independently of push credentials. No delivery is guaranteed when a device or browser does not support Web Push.

## Project layout

- `api/`: Express application composition and server entry point.
- `config/`: validated environment settings, database connection, and transaction helper.
- `constants/`: shared role definitions.
- `routes/`: declarative endpoints, grouped by feature.
- `controllers/`: request validation, workflow invocation, and HTTP responses.
- `middleware/`: authentication, gym access, platform access, CSRF, and error handling.
- `model/`: one Mongoose model per file, with schema definitions and indexes.
- `serializers/`: explicit public, member, staff, and administrator response projections.
- `services/`: payment, attendance, membership, notification, storage, and other workflows.
- `validators/`: reusable Zod request schemas.
- `utils/`: error, date, pagination, and async-handler helpers.
- `types/`: Express request type declarations.
- `scripts/jobs.ts`, `scripts/bootstrap.ts`: separately runnable operational commands.
- `scripts/docs.ts`: regenerates OpenAPI and the Postman collection.
- `tests/integration.test.ts`: replica-set integration tests.

See `docs/architecture.md` for dependency boundaries and where to add a feature. The development and production entry point is `api/server.ts`; existing Bun commands and `nodemon.json` use the new layout. Vercel uses the root `index.ts` entry point, which initializes MongoDB and exports the Express app for serverless requests.

Before production, connect your trusted invitation delivery channel, configure infrastructure backups and credentials, and apply your operational deployment policies. Historical ledgers and attendance are preserved; deactivation is used instead of deletion.

## Verification

Verified after the folder refactor on Windows with Bun 1.3.14 and an isolated MongoDB 8.0.17 replica set: TypeScript checking passed; 32 tests passed with 107 assertions. OpenAPI documents 81 operations, including API discovery and two health probes; the Postman collection covers the versioned API. Docker Compose could not be exercised because Docker was unavailable in this environment. Private S3 and live Web Push delivery require deployment credentials and were not exercised; local proof upload/read and transactional in-app notifications were tested.


### Member invitations, media and owner permissions

All registrations, logins, administrator provisioning, and staff/member invitations use international phone numbers such as `+254712345678` as `login`. Spaces, parentheses and hyphens are normalized. Email login is rejected for every role. New phone accounts also populate the contact phone field. Password authentication and existing role restrictions remain in place.

Member, cashier and trainer invitations return a downloadable PNG data URL in invitationQrCode alongside invitation metadata. Recipients scan the QR or choose an image in their app. The app reads the phone and single-use token and submits them with expectedRole and a password. Invitations expire after 72 hours. Member and cashier invitation links use https://gymm-member-frontend.vercel.app and https://gym-cashier.vercel.app. These destinations are fixed in the invitation controller so stale environment settings cannot generate localhost links. The in-app scanners read the invitation fragment independently of its origin and support older codes without a role field. The server still checks the expected role at redemption. Until TRAINER_APP_URL is set, trainer QR codes use gym-invite://trainer/invitation and require the trainer app scanner. When deploying, add the trainer origin to ALLOWED_ORIGINS and set TRAINER_APP_URL for camera links.

Every image upload is decoded with Sharp, auto-oriented, resized to at most 1920 � 1920 without enlargement, stripped of metadata, and encoded as WebP at quality 78. The 5 MiB input limit and 40-million-pixel decode limit apply. Set `STORAGE_DRIVER=cloudinary` and the server-only `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET`. Cloudinary assets are authenticated; existing API media authorization remains in force. Old local files remain readable when switching from local storage to Cloudinary. Existing S3 assets require retaining or migrating the original storage configuration.

In the admin gym create/edit drawer, Owner permissions controls access to settings, members, staff, attendance, payments, resources, media, notifications, and reports. These switches apply to all owners of that gym and are enforced server-side, including owners with additional roles. Existing gyms default to all areas enabled. The API accepts `ownerPermissions` only on admin gym create/update endpoints. Owners see disabled navigation after reloading their gym.

Attendance returns HTTP 409 / `ALREADY_CHECKED_IN_TODAY` on a repeat QR or manual check-in. The unique index makes simultaneous attempts safe. A day follows the gym's configured timezone. Already checked-in users cannot generate another attendance QR that day.

Deploy the backend and changed member, owner, cashier, and admin frontends together. Configure the Cloudinary variables, `STORAGE_DRIVER`, and `MEMBER_APP_URL` in the backend hosting environment; local `.env` settings are not automatically deployed.


### Transition existing accounts to phone login

Before deploying phone-only authentication, run `bun run migrate:phones` to review existing accounts. The command derives login numbers from their stored contact phone, normalizes formatting, and reports missing numbers or duplicates by user ID. It makes no changes by default. Supply corrections with `--mapping phones.json`, where the JSON object maps user IDs to international phone numbers (for example `{"USER_ID":"+254712345678"}`). Keep that file private.

Once the dry run reports no problems, run `bun run migrate:phones --mapping phones.json --apply` (omit `--mapping` if no corrections are needed). The command changes all planned logins in a transaction and preserves passwords, roles, and gym affiliations. Missing or conflicting numbers block the entire migration. Existing email invitation tokens should be replaced with new phone-addressed invitations. For a new installation, `BOOTSTRAP_LOGIN` must also be an international phone number.
