# Backend architecture

The project uses root-level layers, following the reference layout. The API remains one deployable application; jobs and administrator bootstrap run as separate commands against the same services and models.

```text
api/             Application composition and server startup
config/          Environment and MongoDB connection
constants/       Shared role definitions
controllers/     HTTP request handlers grouped by feature
middleware/      Authentication, authorization, CSRF, errors
model/           Individual Mongoose models and indexes
routes/          Endpoint registration grouped by feature
serializers/     Explicit response projections
services/        Business workflows and storage adapters
validators/      Reusable Zod validation schemas
utils/           Errors, dates, pagination, async handlers
types/           Express request type augmentation
scripts/         Bootstrap, jobs, API artifact generation
tests/           Unit and replica-set integration tests
docs/            Architecture and generated OpenAPI
postman/         Generated Postman collection
```

## Request flow

`api/app.ts` configures HTTP security, parsers, rate limiting, and route mounting. Public gym endpoints mount before authentication in `routes/index.ts`. Protected routes run account authentication before their handlers check gym roles, ownership, and assignments. Platform administration has a separate super-admin gate.

Routes register methods and URLs against named controllers. Controllers validate request inputs, authorize access, invoke services or simple scoped model operations, and shape HTTP responses. Shared business workflows live in services: payment and void transactions, membership calculations, attendance, invitations/session helpers, notification delivery, and storage. Simple CRUD remains in the corresponding controller.

Models describe persistence and indexes. `model/schema.factory.ts` contains common schema construction primitives, and `model/index.ts` exports the model set. `config/database.ts` initializes models and indexes before accepting requests and provides the shared transaction helper. Its model exports also support integration-test fixtures.

Serializers control which fields leave the API. Validators define reusable request contracts. Utilities contain small cross-cutting functions; they do not own HTTP route registration.

## Adding or changing a feature

1. Define persistence and indexes in `model/<entity>.model.ts`, exporting the model from `model/index.ts`.
2. Add reusable input schemas in `validators/` and business workflows in `services/`.
3. Add named handlers in `controllers/`, including gym scope and ownership checks.
4. Register endpoints in the corresponding `routes/` module, then mount a new group in `routes/index.ts` if needed.
5. Add safe response projections to `serializers/` when exposing a new record type.
6. Update `scripts/docs.ts` and regenerate OpenAPI/Postman with `bun run docs`.
7. Run `bun run typecheck` and the applicable tests.

## Operational entry points

- `bun run dev`: watches `api/server.ts` and its imports.
- `bun run dev:nodemon`: watches all application layers using `nodemon.json`.
- `bun run start`: starts `api/server.ts`.
- `bun run jobs`: executes `scripts/jobs.ts`.
- `bun run bootstrap`: executes `scripts/bootstrap.ts`.

Local `.env` and storage settings continue to resolve from the project root. Keep credentials out of source files and generated documentation. Integration tests create their own replica set and explicitly pass its URI; they do not connect to the configured Atlas database.
