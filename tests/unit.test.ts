import { test, expect } from "bun:test";
process.env.JWT_SECRET ??= "unit-test-secret-longer-than-32-characters";
process.env.STORAGE_DRIVER = "local";
const { addDuration, localDate } = await import("../utils/date");
const { themeSchema, oid } = await import("../validators/common.validator");
const { imageType } = await import("../services/storage.service");
const { paymentSchema } = await import("../validators/payments.validator");
const { userView, trainerView } = await import("../serializers/index");
test("member phone login normalizes formatting and requires country code", async () => {
  const { phoneSchema, loginSchema } = await import("../validators/common.validator");
  expect(phoneSchema.parse(" +254 (712) 345-678 ")).toBe("+254712345678");
  expect(phoneSchema.safeParse("member@example.com").success).toBe(false);
  expect(phoneSchema.safeParse("0712345678").success).toBe(false);
  expect(loginSchema.safeParse("Owner@Example.com").success).toBe(false);
});
test("image conversion produces bounded WebP and rejects corrupt content", async () => {
  const sharp = (await import("sharp")).default;
  const { optimizeImage } = await import("../services/image.service");
  const input = await sharp({ create: { width: 2500, height: 1000, channels: 3, background: "red" } }).png().toBuffer();
  const output = await optimizeImage(input);
  const meta = await sharp(output).metadata();
  expect(meta.format).toBe("webp");
  expect(meta.width).toBe(1920);
  expect(output.length).toBeLessThan(input.length);
  await expect(optimizeImage(Buffer.from("89504e470d0a1a0a0000000000000000", "hex"))).rejects.toThrow();
});
test("calendar days preserve local time through DST", () => {
  expect(
    addDuration(
      new Date("2026-03-07T17:00:00Z"),
      "DAY",
      1,
      "America/New_York",
    ).toISOString(),
  ).toBe("2026-03-08T16:00:00.000Z");
});
test("leap year month clamp and local day boundary", () => {
  expect(
    addDuration(
      new Date("2028-01-31T09:00:00Z"),
      "MONTH",
      1,
      "Africa/Addis_Ababa",
    ).toISOString(),
  ).toBe("2028-02-29T09:00:00.000Z");
  expect(
    localDate(new Date("2026-12-31T22:00:00Z"), "Africa/Addis_Ababa"),
  ).toBe("2027-01-01");
});
test("images reject disguised and oversized uploads", () => {
  expect(() =>
    imageType(Buffer.from("<svg>not an accepted image</svg>")),
  ).toThrow();
  expect(() => imageType(Buffer.alloc(5 * 1024 * 1024 + 1))).toThrow();
  expect(
    imageType(Buffer.from("89504e470d0a1a0a0000000000000000", "hex")),
  ).toBe("image/png");
});
test("IDs, brand colors, amounts and unknown fields are validated", () => {
  expect(oid.safeParse("invalid").success).toBe(false);
  expect(
    themeSchema.safeParse({
      primary: "red",
      secondary: "#FFFFFF",
      accent: "#000000",
      background: "#FFFFFF",
    }).success,
  ).toBe(false);
  const body = {
    memberGymUserId: "507f1f77bcf86cd799439011",
    planId: "507f1f77bcf86cd799439012",
    destinationId: "507f1f77bcf86cd799439013",
    amountMinor: 1,
  };
  expect(paymentSchema.safeParse({ ...body, amountMinor: 1.5 }).success).toBe(
    false,
  );
  expect(
    paymentSchema.safeParse({ ...body, recordedBy: "attacker" }).success,
  ).toBe(false);
});
test("public response projections exclude credentials and injected private fields", () => {
  const input = {
    _id: "id",
    login: "+254712345678",
    displayName: "A",
    passwordHash: "secret",
    platformRole: "SUPER_ADMIN",
    trainerProfile: {
      displayName: "Coach",
      passwordHash: "secret",
      phone: "private",
    },
  };
  expect(JSON.stringify(userView(input))).not.toContain("secret");
  expect(JSON.stringify(userView(input))).not.toContain("SUPER_ADMIN");
  expect(JSON.stringify(trainerView(input))).not.toContain("private");
  expect(JSON.stringify(trainerView(input))).not.toContain("secret");
});
test("OpenAPI and Postman cover the same operations and expose cookie security", async () => {
  const spec = await Bun.file("docs/openapi.json").json();
  const collection = await Bun.file(
    "postman/gym-api.postman_collection.json",
  ).json();
  const operations = Object.entries(spec.paths)
    .filter(([path]) => path.startsWith("/api/v1"))
    .flatMap(([path, methods]) =>
      Object.keys(methods as object).map(
        (method) => `${method.toUpperCase()} ${path.replace("/api/v1", "")}`,
      ),
    );
  const requests = collection.item.flatMap((group: any) =>
    group.item.map((item: any) => item.name),
  );
  expect(new Set(requests)).toEqual(new Set(operations));
  expect(spec.paths["/api/v1/auth/login"].post.responses["200"]).toBeDefined();
  expect(
    spec.paths["/api/v1/gyms/{gymId}/members"].post.responses["202"],
  ).toBeDefined();
  expect(spec.paths["/api/v1/auth/refresh"].post.security).toEqual([
    { refreshCookie: [] },
  ]);
});

test("phone migration detects missing numbers and normalized collisions", async () => {
  const { planPhoneMigration } = await import("../services/phone-migration.service");
  const users = [{_id:"one",login:"one@example.com",phone:"+254 (712) 345678"},{_id:"two",login:"two@example.com"}];
  expect(planPhoneMigration(users).problems).toHaveLength(1);
  expect(planPhoneMigration(users,{two:"+254712345678"}).problems).toHaveLength(1);
  const valid = planPhoneMigration(users,{two:"+254712345679"});
  expect(valid.problems).toHaveLength(0);
  expect(valid.changes.map(c=>c.login)).toEqual(["+254712345678","+254712345679"]);
});
