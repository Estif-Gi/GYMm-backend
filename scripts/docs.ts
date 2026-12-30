import { writeFile } from "node:fs/promises";
import { ensureDirectory } from "../utils/filesystem";
import { z } from "zod";
process.env.JWT_SECRET ??= "documentation-generation-only-secret-key";
const s = await import("../validators/index");
const c = await import("../validators/common.validator");
const { paymentSchema } = await import("../validators/payments.validator");
const { ownerPermissionsSchema } = await import("../services/owner-permissions.service");
const { attendanceSchema } = await import("../validators/attendance.validator");
const { notificationSchema } =
  await import("../validators/notifications.validator");
type Endpoint = {
  method: string;
  path: string;
  roles: string;
  body?: z.ZodType;
  example?: unknown;
};
const endpoints: Endpoint[] = [];
const id = "507f1f77bcf86cd799439011";
const add = (
  method: string,
  path: string,
  roles: string,
  body?: z.ZodType,
  example?: unknown,
) => endpoints.push({ method, path, roles, body, example });
add("get", "/admin/gyms/{gymId}/overview", "SUPER_ADMIN; month=YYYY-MM in gym timezone");
add("get", "/admin/gyms/{gymId}/records/{kind}", "SUPER_ADMIN; kind selects members, trainers, cashiers, owners, payments, sessions, attendance, plans, workouts, catalog, invitations, audit. Filter month, search and payment=all|paid|unpaid|covered; cursor pagination.");
add("patch", "/admin/gyms/{gymId}/records/{kind}/{id}", "SUPER_ADMIN; audited gym access or session status change", z.object({status:z.enum(["ACTIVE","INACTIVE","DRAFT","PUBLISHED","CANCELED"])}), {status:"INACTIVE"});
add("get", "/admin/gyms/{gymId}/proofs/{id}", "SUPER_ADMIN; authenticated private receipt image");
add("post", "/gyms/{gymId}/members/register", "OWNER or CASHIER; register a member directly without an invitation or login session", z.object({login:c.loginSchema,displayName:z.string().trim().min(1).max(100)}), {login:"+251912345678",displayName:"New member"});
add("get", "/gyms/{gymId}/reports/analytics", "OWNER; gym-local daily/hourly attendance and non-void payment trends. Includes today through request time. days=7|30|90 (default 30), subjectType=MEMBER|TRAINER|ALL (default MEMBER). Payment data omitted when owner payment permission is disabled.");
const account = c.profileSchema.extend({
  login: c.loginSchema,
  password: z.string().min(12).max(128),
});
add("post", "/auth/signup", "Public", account.extend({login: c.phoneSchema}), {
  login: "+254712345678",
  displayName: "New member",
  password: "ChangeMeSecure123!",
});
add(
  "post",
  "/auth/login",
  "Public",
  z.object({ login: c.loginSchema, password: z.string().max(128) }),
  { login: "{{login}}", password: "{{password}}" },
);
add("post", "/auth/refresh", "Refresh cookie");
add("post", "/auth/logout", "Refresh cookie");
add(
  "post",
  "/auth/invitations/redeem",
  "Invitation token and matching account password",
  z.object({
    token: z.string().min(32),
    expectedRole: z.enum(["MEMBER", "CASHIER", "TRAINER"]),
    login: c.loginSchema,
    password: z.string().min(12).max(128),
    displayName: z.string().optional(),
  }),
  {
    token: "{{invitationToken}}",
    expectedRole: "MEMBER",
    login: "{{login}}",
    password: "{{password}}",
    displayName: "Invited member",
  },
);
add("get", "/me", "Authenticated");
add("patch", "/me", "Authenticated", c.profileSchema.partial(), {
  displayName: "Updated name",
});
add("get", "/me/gyms", "Authenticated");
for (const route of ["bootstrap", "membership-terms", "attendance"])
  add(
    "get",
    `/me/gyms/{gymId}/${route}`,
    "Own gym link, including historical records",
  );
add(
  "post",
  "/me/gyms/{gymId}/qr",
  "Active MEMBER or TRAINER",
  z.object({ subjectType: z.enum(["MEMBER", "TRAINER"]) }),
  { subjectType: "MEMBER" },
);
add("get", "/me/notifications", "Authenticated");
add("patch", "/me/notifications/{id}/read", "Recipient");
add(
  "post",
  "/me/push-subscriptions",
  "Authenticated",
  z.object({
    endpoint: z.url(),
    keys: z.object({ p256dh: z.string(), auth: z.string() }),
  }),
  {
    endpoint: "https://fcm.googleapis.com/fcm/send/REPLACE",
    keys: { p256dh: "REPLACE_FROM_BROWSER", auth: "REPLACE_FROM_BROWSER" },
  },
);
add("delete", "/me/push-subscriptions/{id}", "Subscription owner");
add("get", "/gyms", "Public");
add("get", "/gyms/{gymId}/public", "Public");
add("get", "/gyms/{gymId}/catalog/public", "Public");
add(
  "get",
  "/gyms/{gymId}/media/{id}/public",
  "Public, published catalog asset",
);
add(
  "patch",
  "/gyms/{gymId}/profile",
  "OWNER",
  s.gymSchema.omit({ slug: true, currency: true }).partial(),
  { name: "Updated gym", published: true },
);
add("get", "/gyms/{gymId}/theme", "Active gym role");
add("put", "/gyms/{gymId}/theme", "OWNER", c.themeSchema, {
  primary: "#16324F",
  secondary: "#547AA5",
  accent: "#FFB000",
  background: "#FFFFFF",
});
for (const resource of ["members", "trainers", "cashiers"]) {
  add(
    "get",
    `/gyms/{gymId}/${resource}`,
    resource === "members" ? "OWNER, CASHIER, assigned TRAINER" : "OWNER",
  );
  add(
    "post",
    `/gyms/{gymId}/${resource}`,
    resource === "members" ? "OWNER or CASHIER" : "OWNER",
    z.object({ login: c.loginSchema }),
    { login: "+254712345678" },
  );
  add(
    "patch",
    `/gyms/{gymId}/${resource}/{id}`,
    "OWNER",
    z.object({ status: z.enum(["ACTIVE", "INACTIVE"]) }),
    { status: "INACTIVE" },
  );
}
add(
  "get",
  "/gyms/{gymId}/members/{id}",
  "OWNER, CASHIER, assigned TRAINER, self MEMBER",
);
add(
  "patch",
  "/gyms/{gymId}/trainer-profile",
  "TRAINER self",
  s.trainerProfileSchema,
  { displayName: "Coach", bio: "Strength trainer", specialties: ["Strength"] },
);
add(
  "put",
  "/gyms/{gymId}/trainers/{id}/public-profile",
  "OWNER",
  z.object({
    trainerProfile: s.trainerProfileSchema,
    trainerVisible: z.boolean(),
  }),
  {
    trainerProfile: { displayName: "Coach", specialties: ["Strength"] },
    trainerVisible: true,
  },
);
add("get", "/gyms/{gymId}/assignments", "OWNER or TRAINER self");
add(
  "post",
  "/gyms/{gymId}/assignments",
  "OWNER",
  z.object({
    trainerGymUserId: c.oid,
    memberGymUserId: c.oid.optional(),
    sectionId: c.oid.optional(),
  }),
  {
    trainerGymUserId: "{{trainerGymUserId}}",
    memberGymUserId: "{{memberGymUserId}}",
  },
);
add("delete", "/gyms/{gymId}/assignments/{id}", "OWNER");
const resources = [
  ["sections", s.sectionSchema, { name: "Weight room", status: "ACTIVE" }],
  [
    "plans",
    s.planSchema,
    {
      name: "Monthly",
      priceMinor: 50000,
      currency: "ETB",
      durationUnit: "MONTH",
      durationCount: 1,
      visibility: "PUBLIC",
      active: true,
    },
  ],
  [
    "payment-destinations",
    s.destinationSchema,
    { type: "CASH", label: "Front desk", active: true },
  ],
  [
    "sessions",
    s.sessionSchema,
    {
      title: "Strength class",
      trainerGymUserIds: ["{{trainerGymUserId}}"],
      startsAt: "2026-12-01T07:00:00Z",
      endsAt: "2026-12-01T08:00:00Z",
      status: "PUBLISHED",
    },
  ],
  [
    "catalog",
    s.catalogSchema,
    {
      name: "Gym shirt",
      priceMinor: 150000,
      currency: "ETB",
      imageAssetIds: [],
      visibility: "PUBLIC",
      active: true,
    },
  ],
  [
    "workouts",
    s.workoutSchema,
    {
      title: "Beginner workout",
      steps: [{ instructions: "Warm up for five minutes" }],
      visibility: "PUBLIC",
      status: "PUBLISHED",
    },
  ],
] as const;
for (const [name, schema, example] of resources) {
  add(
    "get",
    `/gyms/{gymId}/${name}`,
    name === "payment-destinations"
      ? "OWNER or CASHIER"
      : name === "workouts"
        ? "OWNER or active MEMBER"
        : name === "sessions"
          ? "OWNER, CASHIER, assigned TRAINER, active MEMBER"
          : "Active gym role",
  );
  add("post", `/gyms/{gymId}/${name}`, "OWNER", schema, example);
  add("put", `/gyms/{gymId}/${name}/{id}`, "OWNER", schema, example);
}
add("post", "/gyms/{gymId}/payments", "OWNER or CASHIER", paymentSchema, {
  memberGymUserId: "{{memberGymUserId}}",
  planId: "{{planId}}",
  destinationId: "{{destinationId}}",
  amountMinor: 50000,
});
add("get", "/gyms/{gymId}/payments", "OWNER");
add("get", "/gyms/{gymId}/payments/{id}", "OWNER or recording CASHIER");
add(
  "post",
  "/gyms/{gymId}/payments/{id}/void",
  "OWNER",
  z.object({ reason: z.string().min(3).max(500) }),
  { reason: "Payment recorded in error" },
);
add(
  "get",
  "/gyms/{gymId}/membership-terms",
  "OWNER, CASHIER, assigned TRAINER, self MEMBER",
);
for (const name of ["payments", "expiry", "attendance"])
  add("get", `/gyms/{gymId}/reports/${name}`, "OWNER");
add("post", "/gyms/{gymId}/attendance", "OWNER or CASHIER", attendanceSchema, {
  subjectGymUserId: "{{memberGymUserId}}",
  subjectType: "MEMBER",
});
add(
  "get",
  "/gyms/{gymId}/attendance",
  "OWNER, CASHIER, assigned TRAINER, self MEMBER",
);
add(
  "post",
  "/gyms/{gymId}/notifications",
  "OWNER or TRAINER",
  notificationSchema,
  {
    title: "Gym announcement",
    body: "See you at training",
    memberGymUserIds: ["{{memberGymUserId}}"],
  },
);
add("post", "/gyms/{gymId}/media", "OWNER or CASHIER (proof only)");
add(
  "get",
  "/gyms/{gymId}/media/{id}",
  "OWNER; own proof for CASHIER; published guide image for active MEMBER",
);
add("post", "/gyms/{gymId}/media/{id}/publish", "OWNER, catalog only");
add("get", "/admin/users", "SUPER_ADMIN");
add(
  "post",
  "/admin/users",
  "SUPER_ADMIN",
  account.extend({
    platformRole: z.enum(["USER", "SUPER_ADMIN"]).default("USER"),
  }),
  {
    login: "+254712345671",
    displayName: "Gym owner",
    password: "ChangeMeSecure123!",
    platformRole: "USER",
  },
);
add(
  "patch",
  "/admin/users/{id}",
  "SUPER_ADMIN",
  c.profileSchema.partial().extend({
    status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
    platformRole: z.enum(["USER", "SUPER_ADMIN"]).optional(),
  }),
  { status: "INACTIVE" },
);
add("get", "/admin/gyms", "SUPER_ADMIN");
add(
  "post",
  "/admin/gyms",
  "SUPER_ADMIN",
  s.gymSchema.extend({ ownerUserId: c.oid, ownerPermissions: ownerPermissionsSchema.optional() }),
  {
    name: "Example gym",
    slug: "example-gym",
    ownerUserId: "{{ownerUserId}}",
    published: true,
  },
);
add(
  "patch",
  "/admin/gyms/{id}",
  "SUPER_ADMIN",
  s.gymSchema
    .omit({ currency: true })
    .partial()
    .extend({ active: z.boolean().optional(), ownerPermissions: ownerPermissionsSchema.optional() }),
  { active: false },
);
add(
  "put",
  "/admin/gyms/{id}/owners",
  "SUPER_ADMIN",
  z.object({ userId: c.oid, active: z.boolean().default(true) }),
  { userId: "{{ownerUserId}}", active: true },
);
add("get", "/admin/audit-events", "SUPER_ADMIN");
const paths: Record<string, any> = {};
const items: any[] = [];
for (const e of endpoints) {
  const parameters: any[] = [...e.path.matchAll(/\{(\w+)\}/g)].map((m) => ({
    name: m[1],
    in: "path",
    required: true,
    schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" },
    example: id,
  }));
  const query = (
    name: string,
    schema: any,
    required = false,
    example?: unknown,
  ) => parameters.push({ name, in: "query", required, schema, example });
  if (
    e.method === "get" &&
    !e.path.endsWith("/public") &&
    !e.path.endsWith("/theme") &&
    !e.path.endsWith("/bootstrap") &&
    !e.path.includes("/media/") &&
    e.path !== "/me" &&
    !e.path.endsWith("/{id}") &&
    !e.path.endsWith("/reports/payments") &&
    !e.path.endsWith("/reports/analytics")
  ) {
    query("after", { type: "string" });
    query("limit", { type: "integer", minimum: 1, maximum: 100, default: 25 });
  }
  if (e.path === "/gyms") query("search", { type: "string", maxLength: 80 });
  if (e.path.endsWith("/membership-terms") && !e.path.startsWith("/me"))
    query("memberGymUserId", { type: "string" }, true, "{{memberGymUserId}}");
  if (
    e.path.endsWith("/attendance") &&
    e.method === "get" &&
    !e.path.startsWith("/me") &&
    !e.path.includes("/reports")
  )
    query("subjectGymUserId", { type: "string" }, false, "{{memberGymUserId}}");
  if (e.path.includes("/assignments") && e.method !== "post")
    query(
      "type",
      { type: "string", enum: ["member", "section"] },
      e.method === "delete",
      "member",
    );
  if (e.path.endsWith("/reports/analytics")) {
    query("days", { type: "string", enum: ["7", "30", "90"], default: "30" });
    query("subjectType", { type: "string", enum: ["MEMBER", "TRAINER", "ALL"], default: "MEMBER" });
  }
  if (e.path.endsWith("/reports/payments")) {
    query(
      "from",
      { type: "string", format: "date-time" },
      true,
      "2026-01-01T00:00:00Z",
    );
    query(
      "to",
      { type: "string", format: "date-time" },
      true,
      "2027-01-01T00:00:00Z",
    );
  }
  if (e.path.endsWith("/media") && e.method === "post")
    query(
      "category",
      { type: "string", enum: ["PROOF", "CATALOG", "WORKOUT"] },
      true,
      "PROOF",
    );
  if (e.path.endsWith("/payments") && e.method === "post")
    parameters.push({
      in: "header",
      name: "Idempotency-Key",
      required: true,
      schema: { type: "string", maxLength: 128 },
      example: "{{idempotencyKey}}",
    });
  const publicRoute =
    e.roles.startsWith("Public") || e.path.startsWith("/auth/");
  let body: any = e.body
    ? {
        required: true,
        content: {
          "application/json": {
            schema: z.toJSONSchema(e.body, {
              target: "openapi-3.0",
              io: "input",
              unrepresentable: "any",
            }),
            example: e.example,
          },
        },
      }
    : undefined;
  if (e.path.endsWith("/media") && e.method === "post")
    body = {
      required: true,
      content: Object.fromEntries(
        ["image/png", "image/jpeg", "image/webp"].map((type) => [
          type,
          {
            schema: {
              type: "string",
              format: "binary",
              description: "Maximum 5 MiB; signature must match MIME type.",
            },
          },
        ]),
      ),
    };
  let success =
    e.method === "post" ? "201" : e.method === "delete" ? "204" : "200";
  if (e.method === "post" && /\/(members|trainers|cashiers)$/.test(e.path))
    success = "202";
  if (
    e.path === "/auth/logout" ||
    (e.path.endsWith("/owners") && e.method === "put")
  )
    success = "204";
  if (
    e.method === "post" &&
    (["/auth/login", "/auth/refresh", "/auth/invitations/redeem"].includes(
      e.path,
    ) ||
      /\/(qr|attendance|void|publish)$/.test(e.path))
  )
    success = "200";
  const view =
    e.path === "/me"
      ? "MemberAccount"
      : e.path === "/gyms/{gymId}/public"
        ? "PublicGym"
        : undefined;
  const operation = {
    operationId: e.method + e.path.replace(/[^a-zA-Z0-9]/g, "_"),
    summary: `${e.method.toUpperCase()} ${e.path}`,
    description: `Access: ${e.roles}. All gym records are scoped to the route gym. List responses use ascending _id cursors.`,
    tags: [e.path.split("/")[1]],
    security:
      e.roles === "Refresh cookie"
        ? [{ refreshCookie: [] }]
        : publicRoute
          ? []
          : [{ bearerAuth: [] }],
    parameters,
    ...(body ? { requestBody: body } : {}),
    responses: {
      [success]: {
        description: e.path.endsWith("/media/{id}")
          ? "Authorized image bytes"
          : "Successful response",
        ...(view
          ? {
              content: {
                "application/json": {
                  schema: { $ref: `#/components/schemas/${view}` },
                },
              },
            }
          : {}),
      },
      "400": { description: "Validation or workflow error" },
      "401": { description: "Authentication failed" },
      "403": {
        description: "Role, ownership, assignment or membership denied",
      },
      "404": { description: "Scoped record not found" },
      "409": {
        description:
          "Uniqueness, idempotency, daily limit or dependent renewal conflict",
      },
      "429": { description: "Rate limited" },
    },
  };
  (paths["/api/v1" + e.path] ??= {})[e.method] = operation;
  let url =
    "{{baseUrl}}/api/v1" +
    e.path
      .replace(/\{gymId\}/g, "{{gymId}}")
      .replace(/\{id\}/g, "{{recordId}}");
  const queryParams = parameters
    .filter((p) => p.in === "query" && p.required)
    .map((p) => `${p.name}=${p.example ?? ""}`);
  if (queryParams.length) url += "?" + queryParams.join("&");
  const header = [
    { key: "X-CSRF-Protection", value: "1" },
    ...parameters
      .filter((p) => p.in === "header")
      .map((p) => ({ key: p.name, value: p.example })),
  ];
  if (e.body) header.push({ key: "Content-Type", value: "application/json" });
  const item: any = {
    name: `${e.method.toUpperCase()} ${e.path}`,
    request: {
      method: e.method.toUpperCase(),
      header,
      url,
      description: operation.description,
      auth: publicRoute ? { type: "noauth" } : undefined,
      ...(e.body
        ? {
            body: {
              mode: "raw",
              raw: JSON.stringify(e.example ?? {}, null, 2),
              options: { raw: { language: "json" } },
            },
          }
        : {}),
    },
  };
  if (body && !e.body) {
    item.request.header.push({ key: "Content-Type", value: "image/png" });
    item.request.body = { mode: "file", file: { src: "" } };
  }
  const scripts = [
    'pm.test("No server error", () => pm.expect(pm.response.code).to.be.below(500));',
  ];
  if (
    [
      "/auth/signup",
      "/auth/login",
      "/auth/refresh",
      "/auth/invitations/redeem",
    ].includes(e.path)
  )
    scripts.push(
      'if (pm.response.code < 300) { const b = pm.response.json(); if (b.accessToken) pm.collectionVariables.set("accessToken", b.accessToken); }',
    );
  if (e.path.endsWith("/qr"))
    scripts.push(
      'if (pm.response.code === 200) pm.collectionVariables.set("qrToken", pm.response.json().token);',
    );
  if (e.path.match(/\/(members|trainers|cashiers)$/) && e.method === "post")
    scripts.push(
      'if (pm.response.code === 202) pm.visualizer.set(\'<img src="{{qr}}" alt="Invitation QR">\', {qr: pm.response.json().invitationQrCode});',
    );
  for (const [suffix, variable] of [
    ["/plans", "planId"],
    ["/payment-destinations", "destinationId"],
    ["/admin/gyms", "gymId"],
    ["/admin/users", "ownerUserId"],
    ["/media", "proofAssetId"],
  ] as const)
    if (e.path.endsWith(suffix) && e.method === "post")
      scripts.push(
        `if (pm.response.code === 201) { const b = pm.response.json(); pm.collectionVariables.set("${variable}", b.id || b._id); }`,
      );
  item.event = [
    { listen: "test", script: { type: "text/javascript", exec: scripts } },
  ];
  items.push(item);
}
for (const health of ["live", "ready"])
  paths[`/health/${health}`] = {
    get: {
      summary: `Process ${health} probe`,
      security: [],
      responses: {
        200: { description: "Healthy" },
        503: { description: "Database unavailable" },
      },
    },
  };
paths["/"] = {
  get: {
    summary: "API discovery",
    security: [],
    responses: {
      200: {
        description: "API base URL, health checks, and public directory links",
      },
    },
  },
};
const spec = {
  openapi: "3.1.0",
  info: {
    title: "Multi-gym MVP API",
    version: "1.0.0",
    description:
      "Amounts are integer minor units. UTC timestamps, exclusive membership endAt. Member, trainer and cashier invitations return invitationQrCode (PNG data URL). All roles use international phone logins. Owner permissions are controlled by admins per gym. Image uploads are optimized to WebP. Repeat check-ins return ALREADY_CHECKED_IN_TODAY (409), using the gym timezone. Refresh token in HttpOnly cookie; include X-CSRF-Protection: 1 for non-browser cookie requests. Private proof uses authenticated binary reads.",
  },
  servers: [{ url: "http://localhost:3000" }],
  components: {
    securitySchemes: {
      bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
      refreshCookie: { type: "apiKey", in: "cookie", name: "refresh" },
    },
    schemas: {
      PublicGym: {
        type: "object",
        properties: {
          id: { type: "string" },
          name: { type: "string" },
          slug: { type: "string" },
          theme: z.toJSONSchema(c.themeSchema),
        },
      },
      MemberAccount: {
        type: "object",
        properties: {
          id: { type: "string" },
          login: { type: "string" },
          displayName: { type: "string" },
          phone: { type: "string" },
          bio: { type: "string" },
          status: { type: "string" },
        },
      },
      StaffGymUser: {
        type: "object",
        properties: {
          id: { type: "string" },
          userId: { type: "string" },
          roles: { type: "array", items: { type: "string" } },
          memberNumber: { type: "string" },
          status: { type: "string" },
        },
      },
      PlatformUser: {
        allOf: [
          { $ref: "#/components/schemas/MemberAccount" },
          {
            type: "object",
            properties: {
              platformRole: { type: "string" },
              lastLoginAt: { type: "string", format: "date-time" },
              lastSeenAt: { type: "string", format: "date-time" },
            },
          },
        ],
      },
      Error: { type: "object", properties: { error: { type: "string" } } },
    },
  },
  paths,
};
const groups = [...new Set(endpoints.map((e) => e.path.split("/")[1]))].map(
  (name) => ({
    name,
    item: items.filter((_, i) => endpoints[i]!.path.split("/")[1] === name),
  }),
);
const collection = {
  info: {
    name: "Multi-gym MVP API",
    schema:
      "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
    description:
      "Set baseUrl, login and password. Login captures accessToken and cookies. Set gymId/memberGymUserId/trainerGymUserId from responses. Keep idempotencyKey unchanged for retries; change for a new payment. Binary uploads require selecting a local image. Requests include CSRF protection header.",
  },
  auth: {
    type: "bearer",
    bearer: [{ key: "token", value: "{{accessToken}}", type: "string" }],
  },
  variable: Object.entries({
    baseUrl: "http://localhost:3000",
    login: "+254712345674",
    password: "",
    accessToken: "",
    gymId: "",
    recordId: "",
    ownerUserId: "",
    memberGymUserId: "",
    trainerGymUserId: "",
    planId: "",
    destinationId: "",
    proofAssetId: "",
    invitationToken: "",
    qrToken: "",
    idempotencyKey: "payment-001",
  }).map(([key, value]) => ({ key, value, type: "string" })),
  item: groups,
};
await ensureDirectory("docs");
await ensureDirectory("postman");
await writeFile("docs/openapi.json", JSON.stringify(spec, null, 2) + "\n");
await writeFile(
  "postman/gym-api.postman_collection.json",
  JSON.stringify(collection, null, 2) + "\n",
);
console.log(
  `Generated OpenAPI for ${endpoints.length + 3} operations and the Postman API collection.`,
);
