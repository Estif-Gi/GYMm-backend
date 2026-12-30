import jsQR from "jsqr";
import sharp from "sharp";
delete process.env.TRAINER_APP_URL;
import { beforeAll, afterAll, describe, test, expect } from "bun:test";
import { MongoMemoryReplSet } from "mongodb-memory-server";
process.env.NODE_ENV = "test";
process.env.STORAGE_DRIVER = "local";
process.env.MEMBER_APP_URL = "https://gym-member-frontend.vercel.app";
process.env.CASHIER_APP_URL = "https://gym-cashier.vercel.app";
process.env.JWT_SECRET = "integration-test-secret-longer-than-32-characters";
let repl: MongoMemoryReplSet,
  server: any,
  base: string,
  db: typeof import("../config/database"),
  core: typeof import("../utils/date") &
    typeof import("../services/membership.service"),
  payments: typeof import("../services/payments.service"),
  notes: typeof import("../services/notifications.service"),
  authModule: typeof import("../services/token.service");
let gym: any,
  other: any,
  owner: any,
  cashier: any,
  trainer: any,
  member: any,
  unassigned: any,
  admin: any,
  plan: any,
  dest: any,
  bank: any;
const tokens: Record<string, string> = {};
const password = "IntegrationPassword123!";
async function decodeInvitation(body: any, role: "MEMBER" | "TRAINER" | "CASHIER") {
  expect(body.invitationToken).toBeUndefined();
  expect(body.invitationUrl).toBeUndefined();
  expect(body.invitationQrCode).toStartWith("data:image/png;base64,");
  const png = Buffer.from(body.invitationQrCode.split(",")[1], "base64");
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const qr = jsQR(new Uint8ClampedArray(data), info.width, info.height);
  if (!qr) throw new Error("Unreadable invitation PNG");
  const url = new URL(qr.data);
  const base = { MEMBER: process.env.MEMBER_APP_URL, CASHIER: process.env.CASHIER_APP_URL, TRAINER: "gym-invite://trainer" };
  expect(url.href.split("#")[0]).toBe(base[role] + "/invitation");
  const fields = new URLSearchParams(url.hash.slice(1));
  expect(fields.get("role")).toBe(role);
  return { token: fields.get("token"), expectedRole: role, login: fields.get("login") };
}

async function request(
  path: string,
  role?: string,
  method = "GET",
  body?: unknown,
  headers: Record<string, string> = {},
) {
  const r = await fetch(base + "/api/v1" + path, {
    method,
    headers: {
      ...(role ? { Authorization: `Bearer ${tokens[role]}` } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  return {
    status: r.status,
    body: text ? JSON.parse(text) : null,
    headers: r.headers,
  };
}
beforeAll(async () => {
  repl = await MongoMemoryReplSet.create({
    instanceOpts: [{ launchTimeout: 60_000 }],
    replSet: { count: 1 },
    binary: { version: "8.0.17" },
  });
  process.env.MONGODB_URI = repl.getUri();
  db = await import("../config/database");
  core = {
    ...(await import("../utils/date")),
    ...(await import("../services/membership.service")),
  };
  payments = await import("../services/payments.service");
  notes = await import("../services/notifications.service");
  authModule = await import("../services/token.service");
  await db.connect(repl.getUri());
  if (process.env.DEBUG_TEST_DB === "1")
    db.mongoose.set("debug", (collection: string, method: string) =>
      console.log(collection, method),
    );
  const { app } = await import("../server/app");
  server = app.listen(0);
  await new Promise<void>((resolve) => server.on("listening", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  gym = await db.Gym.create({ name: "Alpha", slug: "alpha", published: true });
  other = await db.Gym.create({ name: "Beta", slug: "beta", published: true });
  for (const name of [
    "owner",
    "cashier",
    "trainer",
    "member",
    "unassigned",
    "admin",
  ]) {
    const u = await db.User.create({
      login: ({owner:"+254712345671",cashier:"+254712345672",trainer:"+254712345679",member:"+254712345678",unassigned:"+254712345673",admin:"+254712345674"} as Record<string,string>)[name],
      displayName: name,
      passwordHash: await Bun.password.hash(password),
      platformRole: name === "admin" ? "SUPER_ADMIN" : "USER",
    });
    const role = name === "unassigned" ? "MEMBER" : name.toUpperCase();
    const gu =
      name === "admin"
        ? null
        : await db.GymUser.create({
            gymId: gym._id,
            userId: u._id,
            roles: [role],
            memberNumber: role === "MEMBER" ? name : undefined,
          });
    const login = await request("/auth/login", undefined, "POST", {
      login: u.login,
      password,
    });
    expect(login.status).toBe(200);
    tokens[name] = login.body.accessToken;
    if (name === "owner") owner = { u, gu };
    if (name === "cashier") cashier = { u, gu };
    if (name === "trainer") trainer = { u, gu };
    if (name === "member") member = { u, gu };
    if (name === "unassigned") unassigned = { u, gu };
    if (name === "admin") admin = { u };
  }
  plan = await db.MembershipPlan.create({
    gymId: gym._id,
    name: "Monthly",
    priceMinor: 50000,
    currency: "ETB",
    durationUnit: "MONTH",
    durationCount: 1,
    visibility: "PUBLIC",
  });
  dest = await db.PaymentDestination.create({
    gymId: gym._id,
    type: "CASH",
    label: "Front desk",
  });
  bank = await db.PaymentDestination.create({
    gymId: gym._id,
    type: "BANK_ACCOUNT",
    label: "Bank",
    bankName: "Example",
    maskedReference: "****1234",
  });
  await db.TrainerMemberAssignment.create({
    gymId: gym._id,
    trainerGymUserId: trainer.gu._id,
    memberGymUserId: member.gu._id,
    assignedBy: owner.u._id,
  });
}, 1800000);
afterAll(async () => {
  if (server) await new Promise<void>((r) => server.close(() => r()));
  if (db) await db.mongoose.disconnect();
  if (repl) await repl.stop();
});
const payload = () => ({
  memberGymUserId: String(member.gu._id),
  planId: String(plan._id),
  destinationId: String(dest._id),
  amountMinor: 50000,
});
describe("phone-only authentication", () => {
  test("signup normalizes phone and refuses email", async () => {
    const rejected = await request("/auth/signup", undefined, "POST", {login:"new@example.com",displayName:"New",password});
    expect(rejected.status).toBe(400);
    const created = await request("/auth/signup", undefined, "POST", {login:"+254 (712) 345690",displayName:"New",password});
    expect(created.status).toBe(201);
    expect(created.body.user.login).toBe("+254712345690");
    expect(created.body.user.phone).toBe("+254712345690");
    expect((await request("/auth/login",undefined,"POST",{login:"+254 712 345690",password})).status).toBe(200);
    expect((await request("/auth/login",undefined,"POST",{login:"admin@example.com",password})).status).toBe(400);
    expect((await request("/auth/signup",undefined,"POST",{login:"+254712345690",displayName:"Duplicate",password})).status).toBe(409);
  });
  test("admin provisioning and staff invitations require phone numbers", async () => {
    const created = await request("/admin/users","admin","POST",{login:"+254712345691",displayName:"Staff",password});
    expect(created.status).toBe(201);
    expect(created.body.phone).toBe("+254712345691");
    expect((await request("/admin/users","admin","POST",{login:"staff@example.com",displayName:"Staff",password})).status).toBe(400);
    for (const role of ["trainers","cashiers"]) {
      expect((await request(`/gyms/${gym._id}/${role}`,"owner","POST",{login:"staff@example.com"})).status).toBe(400);
      const invitation = await request(`/gyms/${gym._id}/${role}`,"owner","POST",{login:"+254712345691"});
      expect(invitation.status).toBe(202);
      const fields = await decodeInvitation(invitation.body, role === "cashiers" ? "CASHIER" : "TRAINER");
      expect(fields.login).toBe("+254712345691");
      expect((await request("/auth/invitations/redeem",undefined,"POST",{...fields,password,expectedRole:"MEMBER"})).status).toBe(400);
      expect((await request("/auth/invitations/redeem",undefined,"POST",{...fields,password})).status).toBe(200);
    }
  });
});
describe("tenant isolation and response boundaries", () => {
  test("base URL and health probes respond without authentication", async () => {
    const discovery = await fetch(base + "/");
    expect(discovery.status).toBe(200);
    expect(((await discovery.json()) as { apiBase: string }).apiBase).toBe(
      "/api/v1",
    );
    for (const path of ["/health/live", "/health/ready"]) {
      expect((await fetch(base + path)).status).toBe(200);
    }
  });
  test("each gym role is denied in another gym", async () => {
    for (const role of ["owner", "cashier", "trainer", "member"])
      expect((await request(`/gyms/${other._id}/theme`, role)).status).toBe(
        403,
      );
  });
  test("cashier cannot see ledger, reports, or create cashiers", async () => {
    for (const path of ["payments", "reports/expiry", "reports/attendance"])
      expect(
        (await request(`/gyms/${gym._id}/${path}`, "cashier")).status,
      ).toBe(403);
    expect(
      (
        await request(`/gyms/${gym._id}/cashiers`, "cashier", "POST", {
          login: "+254712345677",
        })
      ).status,
    ).toBe(403);
  });
  test("trainer sees only assigned members including cursor requests", async () => {
    const r = await request(`/gyms/${gym._id}/members`, "trainer");
    expect(r.body.items.map((x: any) => x.id)).toEqual([String(member.gu._id)]);
    expect(
      (
        await request(
          `/gyms/${gym._id}/members/${unassigned.gu._id}`,
          "trainer",
        )
      ).status,
    ).toBe(403);
  });
  test("member cannot read another member records", async () => {
    expect(
      (
        await request(
          `/gyms/${gym._id}/membership-terms?memberGymUserId=${unassigned.gu._id}`,
          "member",
        )
      ).status,
    ).toBe(403);
  });
  test("public directory excludes bank, account and token data", async () => {
    const r = await request(`/gyms/${gym._id}/public`);
    expect(r.status).toBe(200);
    for (const secret of [
      "passwordHash",
      "maskedReference",
      "login",
      "tokenHash",
      "storageKey",
    ])
      expect(JSON.stringify(r.body)).not.toContain(secret);
  });
  test("role revocation immediately rejects existing access token", async () => {
    await db.GymUser.updateOne(
      { _id: cashier.gu._id },
      { $set: { status: "INACTIVE" } },
    );
    expect((await request(`/gyms/${gym._id}/theme`, "cashier")).status).toBe(
      403,
    );
    await db.GymUser.updateOne(
      { _id: cashier.gu._id },
      { $set: { status: "ACTIVE" } },
    );
  });
  test("last active super admin cannot be disabled or demoted", async () => {
    expect(
      (
        await request(`/admin/users/${admin.u._id}`, "admin", "PATCH", {
          status: "INACTIVE",
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await request(`/admin/users/${admin.u._id}`, "admin", "PATCH", {
          platformRole: "USER",
        })
      ).status,
    ).toBe(409);
  });
  test("invitation requires matching identity and is single use", async () => {
    const inv = await request(`/gyms/${other._id}/members`, "owner", "POST", {
      login: member.u.login,
    });
    expect(inv.status).toBe(403);
    const invite = await request(`/gyms/${gym._id}/members`, "owner", "POST", {
      login: member.u.login,
    });
    expect(invite.status).toBe(202);
    const b = {
      ...await decodeInvitation(invite.body, "MEMBER"),
      login: member.u.login,
      password,
    };
    expect(
      (
        await request("/auth/invitations/redeem", undefined, "POST", {
          ...b,
          password: "incorrect-password",
        })
      ).status,
    ).toBe(401);
    expect(
      (await request("/auth/invitations/redeem", undefined, "POST", b)).status,
    ).toBe(200);
    expect(
      (await request("/auth/invitations/redeem", undefined, "POST", b)).status,
    ).toBe(400);
  });
  test("refresh rotates and rejects reused cookie", async () => {
    const login = await request("/auth/login", undefined, "POST", {
      login: member.u.login,
      password,
    });
    const cookie = login.headers.get("set-cookie")!.split(";")[0]!;
    const headers = { Cookie: cookie, "X-CSRF-Protection": "1" };
    expect(
      (await request("/auth/refresh", undefined, "POST", undefined, headers))
        .status,
    ).toBe(200);
    expect(
      (await request("/auth/refresh", undefined, "POST", undefined, headers))
        .status,
    ).toBe(401);
  });
});
describe("ledger and expiry", () => {
  test("bank proof is mandatory and failed transaction creates no term", async () => {
    const before = await db.MembershipTerm.countDocuments();
    const r = await request(
      `/gyms/${gym._id}/payments`,
      "cashier",
      "POST",
      { ...payload(), destinationId: String(bank._id) },
      { "Idempotency-Key": "bank-no-proof" },
    );
    expect(r.status).toBe(400);
    expect(
      await db.Payment.countDocuments({ idempotencyKey: "bank-no-proof" }),
    ).toBe(0);
    expect(await db.MembershipTerm.countDocuments()).toBe(before);
  });
  test("idempotent payment replay and detail conflict", async () => {
    const a = await payments.recordPayment(gym, owner.u, payload(), "first");
    const b = await payments.recordPayment(gym, owner.u, payload(), "first");
    expect(String(a._id)).toBe(String(b._id));
    const conflict = await request(
      `/gyms/${gym._id}/payments`,
      "owner",
      "POST",
      { ...payload(), amountMinor: 1 },
      { "Idempotency-Key": "first" },
    );
    expect(conflict.status).toBe(409);
    expect(conflict.body.error).toBe("IDEMPOTENCY_CONFLICT");
  });
  test("concurrent renewals are consecutive", async () => {
    await Promise.all([
      payments.recordPayment(gym, owner.u, payload(), "parallel-a"),
      payments.recordPayment(gym, owner.u, payload(), "parallel-b"),
    ]);
    const terms = await db.MembershipTerm.find({
      gymId: gym._id,
      memberGymUserId: member.gu._id,
    }).sort({ startAt: 1 });
    expect(terms.length).toBe(3);
    expect(+terms[1]!.startAt).toBe(+terms[0]!.endAt);
    expect(+terms[2]!.startAt).toBe(+terms[1]!.endAt);
  });
  test("void refuses dependent term and cancels final term", async () => {
    const first = await db.Payment.findOne({ idempotencyKey: "first" });
    const conflict = await request(
      `/gyms/${gym._id}/payments/${first!._id}/void`,
      "owner",
      "POST",
      { reason: "Mistake" },
    );
    expect(conflict.status).toBe(409);
    expect(conflict.body.error).toBe("DEPENDENT_RENEWAL");
    const last = await db.MembershipTerm.findOne({
      memberGymUserId: member.gu._id,
    }).sort({ endAt: -1 });
    const p = await payments.voidPayment(
      gym,
      owner.u,
      String(last!.sourcePaymentId),
      "Mistake",
    );
    expect(p.status).toBe("VOID");
    expect(
      (await db.MembershipTerm.findById(last!._id))!.canceledAt,
    ).toBeTruthy();
  });
  test("month end clamps and dates use gym timezone", () => {
    expect(
      core
        .addDuration(
          new Date("2026-01-31T09:00:00Z"),
          "MONTH",
          1,
          "Africa/Addis_Ababa",
        )
        .toISOString(),
    ).toBe("2026-02-28T09:00:00.000Z");
    expect(
      core.localDate(new Date("2026-01-01T22:00:00Z"), "Africa/Addis_Ababa"),
    ).toBe("2026-01-02");
  });
  test("exclusive expiry, contiguous renewal and reminder dedupe", async () => {
    const now = new Date();
    const end = new Date(+now + 86400000);
    const future = new Date(+now + 30 * 86400000);
    const term = await db.MembershipTerm.create({
      gymId: gym._id,
      memberGymUserId: unassigned.gu._id,
      planId: plan._id,
      planSnapshot: {},
      startAt: new Date(+now - 86400000),
      endAt: end,
      sourcePaymentId: new db.mongoose.Types.ObjectId(),
    });
    expect(
      (await core.membershipState(gym, unassigned.gu._id, end)).active,
    ).toBe(false);
    const renewal = await db.MembershipTerm.create({
      gymId: gym._id,
      memberGymUserId: unassigned.gu._id,
      planId: plan._id,
      planSnapshot: {},
      startAt: end,
      endAt: future,
      sourcePaymentId: new db.mongoose.Types.ObjectId(),
    });
    expect(
      (await core.membershipState(gym, unassigned.gu._id, now)).status,
    ).toBe("ACTIVE");
    expect(await notes.expiryReminders(now)).toBe(0);
    await db.MembershipTerm.updateOne(
      { _id: renewal._id },
      { $set: { canceledAt: now } },
    );
    expect(await notes.expiryReminders(now)).toBe(1);
    expect(await notes.expiryReminders(now)).toBe(0);
    await db.MembershipTerm.updateOne(
      { _id: term._id },
      { $set: { canceledAt: now } },
    );
  });
});
describe("attendance, proof and notifications", () => {
  test("admin permissions block owners and cannot be changed by owners", async () => {
    const path = `/admin/gyms/${gym._id}`;
    expect((await request(path, "owner", "PATCH", { ownerPermissions: { members: false } })).status).toBe(403);
    expect((await request(path, "admin", "PATCH", { ownerPermissions: { members: false } })).status).toBe(200);
    try {
      expect((await request(`/gyms/${gym._id}/members`, "owner")).status).toBe(403);
      expect((await request(`/gyms/${gym._id}/members`, "owner", "POST", { login: "+254712345681" })).status).toBe(403);
      expect((await request(`/gyms/${gym._id}/members`, "cashier")).status).toBe(200);
      expect((await request(`/gyms/${gym._id}/profile`, "owner", "PATCH", { ownerPermissions: {members:true} })).status).toBe(400);
    } finally {
      await request(path, "admin", "PATCH", { ownerPermissions: { members: true } });
    }
  });
  test("concurrent scans allow only one check-in per gym day", async () => {
    const path = `/gyms/${gym._id}/attendance`;
    const body = { subjectGymUserId: String(trainer.gu._id), subjectType: "TRAINER" };
    const results = await Promise.all([request(path,"cashier","POST",body),request(path,"owner","POST",body)]);
    expect(results.map(r=>r.status).sort()).toEqual([200,409]);
  });
  test("QR checks forgery, gym, expiry and duplicate scans", async () => {
    const qr = await request(`/me/gyms/${gym._id}/qr`, "member", "POST", {
      subjectType: "MEMBER",
    });
    expect(qr.status).toBe(200);
    const path = `/gyms/${gym._id}/attendance`;
    const a = await request(path, "cashier", "POST", {
      qrToken: qr.body.token,
    });
    const b = await request(path, "cashier", "POST", {
      qrToken: qr.body.token,
    });
    expect(a.status).toBe(200);
    expect(b.status).toBe(409);
    expect(b.body.error).toBe("ALREADY_CHECKED_IN_TODAY");
    expect((await request(path, "owner", "POST", {subjectGymUserId: String(member.gu._id), subjectType: "MEMBER"})).status).toBe(409);
    expect((await request(`/me/gyms/${gym._id}/qr`, "member", "POST", {subjectType: "MEMBER"})).status).toBe(409);
    expect(
      (await request(path, "cashier", "POST", { qrToken: qr.body.token + "x" }))
        .status,
    ).toBe(401);
    const expired = await authModule.signed(
      {
        sub: String(member.gu._id),
        gymId: String(gym._id),
        subjectType: "MEMBER",
      },
      "attendance",
      -10,
    );
    expect(
      (await request(path, "cashier", "POST", { qrToken: expired })).status,
    ).toBe(401);
    const wrong = await authModule.signed(
      {
        sub: String(member.gu._id),
        gymId: String(other._id),
        subjectType: "MEMBER",
      },
      "attendance",
      120,
    );
    expect(
      (await request(path, "cashier", "POST", { qrToken: wrong })).status,
    ).toBe(403);
    expect(
      (
        await request(path, "cashier", "POST", {
          subjectGymUserId: String(unassigned.gu._id),
          subjectType: "MEMBER",
        })
      ).status,
    ).toBe(403);
  });
  test("trainer daily cap is atomic and audience is assignment restricted", async () => {
    const send = () =>
      notes.sendMessage(gym, trainer.gu, trainer.u, {
        title: "Training",
        body: "See you soon",
      });
    const results = await Promise.allSettled([send(), send()]);
    expect(results.filter((r) => r.status === "fulfilled").length).toBe(1);
    const n = await db.Notification.findOne({ type: "TRAINER_MESSAGE" });
    const recipients = await db.NotificationRecipient.find({
      notificationId: n!._id,
    });
    expect(recipients.map((r) => String(r.userId))).toEqual([
      String(member.u._id),
    ]);
    expect(
      await db.TrainerDailySend.countDocuments({
        gymId: gym._id,
        localDate: core.localDate(new Date(), gym.timezone),
      }),
    ).toBe(1);
  });
  test("private receipt access is gym and role restricted", async () => {
    const asset = await db.MediaAsset.create({
      gymId: other._id,
      category: "PROOF",
      storageKey: "fake",
      contentType: "image/png",
      size: 100,
      uploader: cashier.u._id,
    });
    expect(
      (await request(`/gyms/${gym._id}/media/${asset._id}`, "owner")).status,
    ).toBe(404);
    expect(
      (await request(`/gyms/${other._id}/media/${asset._id}`, "cashier"))
        .status,
    ).toBe(403);
    const local = await db.MediaAsset.create({
      gymId: gym._id,
      category: "PROOF",
      storageKey: "fake",
      contentType: "image/png",
      size: 100,
      uploader: owner.u._id,
    });
    for (const role of ["cashier", "trainer", "member"])
      expect(
        (await request(`/gyms/${gym._id}/media/${local._id}`, role)).status,
      ).toBe(403);
  });
  test("invalid Mongo IDs are boundary validation errors", async () => {
    expect((await request("/gyms/not-an-id/theme", "owner")).status).toBe(400);
  });
  test("new-account invitation is bound to its intended login", async () => {
    const invite = await request(
      `/gyms/${gym._id}/members`,
      "cashier",
      "POST",
      { login: "+254712345680" },
    );
    expect(invite.status).toBe(202);
    const body = {
      ...await decodeInvitation(invite.body, "MEMBER"),
      login: "+254712345680",
      password,
      displayName: "New invite",
    };
    expect(
      (
        await request("/auth/invitations/redeem", undefined, "POST", {
          ...body,
          login: "+254712345676",
        })
      ).status,
    ).toBe(400);
    const redeemed = await request(
      "/auth/invitations/redeem",
      undefined,
      "POST",
      body,
    );
    expect(redeemed.status).toBe(200);
    const linked = await db.GymUser.findOne({
      gymId: gym._id,
      userId: redeemed.body.user.id,
    });
    expect(linked!.roles).toEqual(["MEMBER"]);
    expect(linked!.memberNumber).toBeTruthy();
  });
  test("member invitations cannot reactivate revoked staff privileges", async () => {
    await db.GymUser.updateOne(
      { _id: trainer.gu._id },
      { $set: { status: "INACTIVE" } },
    );
    try {
      const invite = await request(
        `/gyms/${gym._id}/members`,
        "cashier",
        "POST",
        { login: trainer.u.login },
      );
      const redeemed = await request(
        "/auth/invitations/redeem",
        undefined,
        "POST",
        {
          ...await decodeInvitation(invite.body, "MEMBER"),
          login: trainer.u.login,
          password,
        },
      );
      expect(redeemed.status).toBe(409);
      expect((await db.GymUser.findById(trainer.gu._id))!.status).toBe(
        "INACTIVE",
      );
    } finally {
      await db.GymUser.updateOne(
        { _id: trainer.gu._id },
        { $set: { status: "ACTIVE" } },
      );
    }
  });
  test("proof upload, bank payment and authorized binary read work together", async () => {
    const sharp = (await import("sharp")).default;
    const png = await sharp({ create: { width: 20, height: 20, channels: 3, background: "red" } }).png().toBuffer();
    const upload = await fetch(
      `${base}/api/v1/gyms/${gym._id}/media?category=PROOF`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokens.cashier}`,
          "Content-Type": "image/png",
        },
        body: png,
      },
    );
    expect(upload.status).toBe(201);
    const asset = (await upload.json()) as any;
    expect(asset.storageKey).toBeUndefined();
    const secureUrl = "https://res.cloudinary.com/test/image/authenticated/v1/gym/proof.webp";
    await db.MediaAsset.updateOne({ _id: asset._id }, { $set: { secureUrl } });
    const payment = await request(
      `/gyms/${gym._id}/payments`,
      "cashier",
      "POST",
      {
        ...payload(),
        destinationId: String(bank._id),
        proofAssetId: asset._id,
      },
      { "Idempotency-Key": "bank-with-proof" },
    );
    expect(payment.status).toBe(201);
    expect(payment.body.proofUrl).toBe(secureUrl);
    expect((await db.Payment.findById(payment.body._id))!.proofUrl).toBe(payment.body.proofUrl);
    const read = await fetch(
      `${base}/api/v1/gyms/${gym._id}/media/${asset._id}`,
      { headers: { Authorization: `Bearer ${tokens.cashier}` } },
    );
    expect(read.status).toBe(200);
    expect(read.headers.get("content-type")).toContain("image/webp");
    expect((await (await import("sharp")).default(Buffer.from(await read.arrayBuffer())).metadata()).format).toBe("webp");
    expect(
      (
        await request(
          `/gyms/${gym._id}/media/${asset._id}/publish`,
          "owner",
          "POST",
        )
      ).status,
    ).toBe(404);
    expect(
      (await request(`/gyms/${gym._id}/media/${asset._id}/public`)).status,
    ).toBe(404);
    const stored = await db.MediaAsset.findById(asset._id);
    const { storage } = await import("../services/storage.service");
    await storage.remove(stored!.storageKey);
  });
  test("cross-gym section assignments and invalid attendance subjects are denied", async () => {
    const section = await db.Section.create({
      gymId: other._id,
      name: "Other gym",
    });
    expect(
      (
        await request(`/gyms/${gym._id}/assignments`, "owner", "POST", {
          trainerGymUserId: String(trainer.gu._id),
          sectionId: String(section._id),
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await request(`/gyms/${gym._id}/attendance`, "cashier", "POST", {
          subjectGymUserId: String(owner.gu._id),
          subjectType: "TRAINER",
        })
      ).status,
    ).toBe(404);
    await db.User.updateOne(
      { _id: trainer.u._id },
      { $set: { status: "INACTIVE" } },
    );
    try {
      expect(
        (
          await request(`/gyms/${gym._id}/attendance`, "cashier", "POST", {
            subjectGymUserId: String(trainer.gu._id),
            subjectType: "TRAINER",
          })
        ).status,
      ).toBe(403);
    } finally {
      await db.User.updateOne(
        { _id: trainer.u._id },
        { $set: { status: "ACTIVE" } },
      );
    }
  });
  test("trainer schedules are assigned and inactive members cannot access sessions", async () => {
    const fields = {
      gymId: gym._id,
      title: "Training",
      startsAt: new Date(),
      endsAt: new Date(Date.now() + 3600000),
      status: "PUBLISHED",
    };
    const own = await db.ExerciseSession.create({
      ...fields,
      trainerGymUserIds: [trainer.gu._id],
    });
    await db.ExerciseSession.create({ ...fields, trainerGymUserIds: [] });
    const schedule = await request(`/gyms/${gym._id}/sessions`, "trainer");
    expect(schedule.body.items.map((x: any) => x._id)).toEqual([
      String(own._id),
    ]);
    expect(
      (await request(`/gyms/${gym._id}/sessions`, "unassigned")).status,
    ).toBe(403);
    expect((await request(`/gyms/${gym._id}/sessions`, "member")).status).toBe(
      200,
    );
  });
  test("concurrent administrator deactivations leave one active super admin", async () => {
    const second = await db.User.create({
      login: "+254712345675",
      displayName: "Second admin",
      passwordHash: await Bun.password.hash(password),
      platformRole: "SUPER_ADMIN",
    });
    const { updateUser } = await import("../services/platform.service");
    const results = await Promise.allSettled([
      updateUser(admin.u, String(admin.u._id), { status: "INACTIVE" }),
      updateUser(admin.u, String(second._id), { status: "INACTIVE" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled").length).toBe(1);
    expect(
      await db.User.countDocuments({
        platformRole: "SUPER_ADMIN",
        status: "ACTIVE",
      }),
    ).toBe(1);
  });
});

 describe("admin gym detail", () => {
  beforeAll(async () => {
    await db.User.updateOne({_id:admin.u._id},{$set:{status:"ACTIVE",platformRole:"SUPER_ADMIN"}});
    const login=await request("/auth/login",undefined,"POST",{login:admin.u.login,password});
    expect(login.status).toBe(200);
    tokens.admin=login.body.accessToken;
  });
  test("protects gym reports and exposes safe paginated member records", async () => {
    const path = `/admin/gyms/${gym._id}`;
    expect((await request(path+"/overview", "owner")).status).toBe(403);
    expect((await request(path+"/records/members", "cashier")).status).toBe(403);
    expect((await request(path+"/overview?month=2030-13", "admin")).status).toBe(400);
    const result=await request(path+"/overview?month=2030-01", "admin");
    expect(result.status).toBe(200);
    expect(result.body.gym.id).toBe(String(gym._id));
    const storedOwner = await db.User.findById(owner.u._id);
    expect(result.body.gym.lastOwnerLoginAt).toBe(storedOwner!.lastLoginAt.toISOString());
    expect(result.body.gym.lastOwnerLoginName).toBe(storedOwner!.displayName);
    const noOwner = await request(`/admin/gyms/${other._id}/overview`, "admin");
    expect(noOwner.body.gym.lastOwnerLoginAt).toBeNull();
    expect(result.body.roles.find((r:any)=>r._id==="MEMBER").total).toBeGreaterThan(0);
    const rows=await request(path+"/records/members?limit=1", "admin");
    expect(rows.body.items.length).toBe(1);
    expect(rows.body.items[0].name).toBeDefined();
    expect(JSON.stringify(rows.body)).not.toContain("passwordHash");
    const invalidSearch=await request(path+"/records/members?search=%5B", "admin");
    expect(invalidSearch.status).toBe(200);
  });
  test("monthly report separates payments from prepaid membership coverage and excludes voids", async () => {
    const start=(await import("luxon")).DateTime.fromISO("2030-01-01",{zone:gym.timezone});
    const common={gymId:gym._id,memberGymUserId:member.gu._id,destinationId:dest._id,currency:gym.currency,recordedBy:owner.u._id,requestHash:"test",amountMinor:12000};
    const paid=await db.Payment.create({...common,idempotencyKey:"admin-month-paid",receivedAt:start.toJSDate()});
    const voided=await db.Payment.create({...common,idempotencyKey:"admin-month-void",receivedAt:start.plus({days:2}).toJSDate(),status:"VOID"});
    const boundary=await db.Payment.create({...common,idempotencyKey:"admin-month-boundary",receivedAt:start.plus({months:1}).toJSDate()});
    const term=await db.MembershipTerm.create({gymId:gym._id,memberGymUserId:unassigned.gu._id,planId:plan._id,sourcePaymentId:new db.mongoose.Types.ObjectId(),startAt:start.minus({months:1}).toJSDate(),endAt:start.plus({months:1}).toJSDate()});
    try {
      const path=`/admin/gyms/${gym._id}`;
      const summary=await request(path+"/overview?month=2030-01","admin");
      expect(summary.body.payments).toEqual({amountMinor:12000,count:1,paidMembers:1});
      const paidRows=await request(path+"/records/members?month=2030-01&payment=paid","admin");
      expect(paidRows.body.items.map((r:any)=>r._id)).toEqual([String(member.gu._id)]);
      const covered=await request(path+"/records/members?month=2030-01&payment=covered","admin");
      const prepaid=covered.body.items.find((r:any)=>r._id===String(unassigned.gu._id));
      expect(prepaid.coveredThisMonth).toBe(true);expect(prepaid.paidThisMonth).toBe(false);
      expect((await request(`/admin/gyms/${other._id}/overview?month=2030-01`,"admin")).body.payments.count).toBe(0);
    } finally {await db.Payment.deleteMany({_id:{$in:[paid._id,voided._id,boundary._id]}});await db.MembershipTerm.deleteOne({_id:term._id});}
  });
  test("admin controls are tenant scoped and audited", async()=>{
    const original=(await db.GymUser.findById(cashier.gu._id))!.status;
    const path=`/admin/gyms/${gym._id}/records/cashiers/${cashier.gu._id}`;
    expect((await request(path,"owner","PATCH",{status:"INACTIVE"})).status).toBe(403);
    expect((await request(`/admin/gyms/${other._id}/records/cashiers/${cashier.gu._id}`,"admin","PATCH",{status:"INACTIVE"})).status).toBe(404);
    try {expect((await request(path,"admin","PATCH",{status:"INACTIVE"})).status).toBe(200);
      expect(await db.AuditEvent.exists({gymId:gym._id,actorUserId:admin.u._id,action:"ADMIN_GYM_RECORD_UPDATED",targetId:cashier.gu._id})).not.toBeNull();
    } finally {await db.GymUser.updateOne({_id:cashier.gu._id},{$set:{status:original}});}
  });
 });


describe("owner analytics", () => {
  test("aggregates all records in gym-local time, zero fills, filters roles and excludes void payments", async () => {
    const { DateTime } = await import("luxon");
    const analyticsGym = await db.Gym.create({ name: "Analytics", slug: "analytics-test", timezone: "Africa/Addis_Ababa" });
    await db.GymUser.create({ gymId: analyticsGym._id, userId: owner.u._id, roles: ["OWNER"] });
    const yesterday = DateTime.now().setZone(analyticsGym.timezone).startOf("day").minus({ days: 1 });
    const objectId = () => new db.mongoose.Types.ObjectId();
    const person = objectId();
    const records = Array.from({ length: 105 }, (_, i) => ({
      gymId: analyticsGym._id, subjectGymUserId: i === 0 ? person : objectId(), subjectType: "MEMBER",
      checkedInAt: yesterday.plus({ minutes: 30 }).toJSDate(), localDate: yesterday.toISODate(),
      recordedBy: owner.u._id, method: "MANUAL",
    }));
    await db.Attendance.insertMany([...records,
      { ...records[0], checkedInAt: yesterday.minus({ days: 1 }).plus({ hours: 23 }).toJSDate(), localDate: yesterday.minus({ days: 1 }).toISODate() },
      { ...records[0], subjectGymUserId: objectId(), subjectType: "TRAINER", checkedInAt: yesterday.plus({ hours: 9 }).toJSDate() },
      { ...records[0], subjectGymUserId: objectId(), checkedInAt: yesterday.minus({ days: 10 }).toJSDate(), localDate: yesterday.minus({ days: 10 }).toISODate() },
    ]);
    const payment = { gymId: analyticsGym._id, memberGymUserId: person, destinationId: objectId(),
      recordedBy: owner.u._id, requestHash: "analytics-test", receivedAt: yesterday.plus({ minutes: 30 }).toJSDate(), amountMinor: 12345, currency: "ETB" };
    await db.Payment.create([
      { ...payment, idempotencyKey: "analytics-paid" },
      { ...payment, idempotencyKey: "analytics-void", status: "VOID", amountMinor: 90000 },
      { ...payment, idempotencyKey: "analytics-usd", currency: "USD", amountMinor: 500 },
    ]);
    const path = `/gyms/${analyticsGym._id}/reports/analytics`;
    try {
      const result = await request(path + "?days=7", "owner");
      expect(result.status).toBe(200);
      const report = result.body;
      expect(report.daily).toHaveLength(7);
      expect(report.hourly).toHaveLength(24);
      expect(report.weekdays).toHaveLength(7);
      expect(report.totalCheckIns).toBe(106);
      expect(report.uniqueVisitors).toBe(105);
      expect(report.hourly[0].count).toBe(105);
      expect(report.hourly[23].count).toBe(1);
      expect(report.daily.find((r: any) => r.date === yesterday.toISODate()).count).toBe(105);
      expect(report.daily[0].count).toBe(0);
      expect(report.weekdays[yesterday.weekday - 1].average).toBe(105);
      expect(report.payments.find((r: any) => r.currency === "ETB").totalMinor).toBe(12345);
      expect(report.payments.find((r: any) => r.currency === "USD").totalMinor).toBe(500);
      expect(report.payments[0].daily).toHaveLength(7);
      expect((await request(path + "?days=7&subjectType=TRAINER", "owner")).body.totalCheckIns).toBe(1);
      expect((await request(path + "?days=7&subjectType=ALL", "owner")).body.totalCheckIns).toBe(107);
      expect((await request(path + "?days=90", "owner")).body.totalCheckIns).toBe(107);
      expect((await request(path + "?days=90", "owner")).body.daily).toHaveLength(90);
      expect((await request(path + "?days=10000", "owner")).status).toBe(400);
      expect((await request(path + "?subjectType=OWNER", "owner")).status).toBe(400);
      expect((await request(path, "cashier")).status).toBe(403);
      expect((await request(`/gyms/${gym._id}/reports/analytics`, "member")).status).toBe(403);
      expect((await request(`/gyms/${other._id}/reports/analytics`, "owner")).status).toBe(403);
      await db.Gym.updateOne({ _id: analyticsGym._id }, { $set: { "ownerPermissions.payments": false } });
      expect((await request(path, "owner")).body.payments).toBeNull();
      await db.Gym.updateOne({ _id: analyticsGym._id }, { $set: { "ownerPermissions.reports": false } });
      expect((await request(path, "owner")).status).toBe(403);
    } finally {
      await db.Attendance.deleteMany({ gymId: analyticsGym._id });
      await db.Payment.deleteMany({ gymId: analyticsGym._id });
      await db.GymUser.deleteMany({ gymId: analyticsGym._id });
      await db.Gym.deleteOne({ _id: analyticsGym._id });
    }
  });
});
