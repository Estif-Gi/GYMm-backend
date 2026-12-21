# Multi-Gym MVP Backend — End-to-End Testing & Verification Guide

This guide provides a complete, step-by-step test scenario to verify the Multi-Gym backend API from start to finish. It is designed for developers, testers, and QA engineers to run either manually (via Postman, cURL, or HTTP clients) or in automated test suites.

---

## 1. Executive Status: What Is Done vs. What Needs More Work

Before executing the test scenarios, review the current readiness of each architectural component:

| Feature / Domain | Status | What Is Done & Working | What Needs More Work / Limitations |
| :--- | :---: | :--- | :--- |
| **Authentication & Tokens** | ✅ **Done** | • Public user signup (`/auth/signup`)<br>• Login with Argon2id password verification (`/auth/login`)<br>• 15-minute access JWT tokens & rotating 30-day refresh cookies (`/auth/refresh`)<br>• Secure logout with token revocation (`/auth/logout`)<br>• Role revocation immediately invalidates existing access | • **No password reset/forgot-password flow**.<br>• **No email ownership verification** on public signup (no verification email/OTP). |
| **Platform Administration** | ✅ **Done** | • Dedicated Super Admin platform gate (`requireSuperAdmin`)<br>• Gym provisioning (`POST /admin/gyms`)<br>• Gym owner assignment (`PUT /admin/gyms/:id/owners`)<br>• User management & platform role assignment<br>• Immutable audit log (`GET /admin/audit-events`)<br>• Protection preventing demotion/disabling of the last super admin | • No self-service gym creation without platform admin intervention (intentional for multi-tenant B2B model). |
| **Gym & Resource Setup** | ✅ **Done** | • Gym profiles, operating hours, and timezones (`/gyms/:id/profile`)<br>• Custom theme branding (`/gyms/:id/theme`)<br>• Sections (`/sections`)<br>• Membership plans (`/plans`)<br>• Cash & Bank payment destinations (`/payment-destinations`)<br>• Workout guides (`/workouts`)<br>• Exercise schedules (`/sessions`)<br>• Merchandise catalog (`/catalog`) | • **No `DELETE` endpoints for resources** (e.g., cannot delete an outdated plan, session, or section; only `PUT` updates are available).<br>• No resource archival/soft-delete flag on all entities. |
| **Staff & Member Enrollment** | ✅ **Done** | • Owner invites Cashier & Trainer (`POST /cashiers`, `/trainers`)<br>• Owner & Cashier invite Member (`POST /members`)<br>• 72-hour single-use secure invitation tokens<br>• Unified redemption flow (`/auth/invitations/redeem`) for new and existing users<br>• Scoped member/staff directories with cursor pagination | • **No email delivery mechanism**: Tokens are returned in API response and must be manually delivered.<br>• No self-service cancellation of pending invitations before 72-hour expiry. |
| **Ledger, Billing & Terms** | ✅ **Done** | • Strict integer minor currency units (`amountMinor` in ETB/USD)<br>• Cash & Bank transfer payment recording with idempotency (`Idempotency-Key`)<br>• Required bank payment slip/proof attachment (`proofAssetId`)<br>• Consecutive term appending for prepaid renewals<br>• Month-end date clamping (e.g., Jan 31 + 1 mo = Feb 28)<br>• Payment voiding (`/void`) with term cancellation<br>• Conservative void rejection if dependent terms exist | • **No online payment gateway integration** (no Stripe, Chapa, Telebirr, PayPal). Strictly manual cash/bank-transfer recording.<br>• **One full plan per payment**: No partial payments, installments, refunds, or split tender. |
| **Trainer Assignments & Comms** | ✅ **Done** | • Owner assigns Trainer to Member (`/assignments`)<br>• Trainer sees only assigned members (`/members`)<br>• Trainer targeted member broadcast announcements (`/notifications`) with gym-local daily rate limit<br>• Trainer public profile configuration (`/trainers/:id/public-profile`) | • No member-to-trainer direct messaging (one-way announcements only).<br>• No private session booking calendar. |
| **Attendance & QR Check-in** | ✅ **Done** | • Member temporary QR code generation (`/me/gyms/:id/qr`) valid for 2 minutes<br>• Cashier QR scan or manual member check-in (`/attendance`)<br>• Automatic membership activity verification (rejects check-in if membership is inactive or expired)<br>• Gym-local calendar day duplicate check-in prevention<br>• Member and staff attendance history | • **No check-out timestamp** or duration tracking (records check-in time only).<br>• No capacity limit or automated turnstile/hardware gate integration. |
| **Reporting** | ✅ **Done** | • Payment ledger summary report (`/reports/payments`) with gross, voided, and net totals by destination<br>• Membership expiry report (`/reports/expiry`)<br>• Attendance report (`/reports/attendance`) | • **JSON output only**: No built-in export to CSV, PDF, or Excel sheets. |
| **Storage & Media** | ⚠️ **Partial** | • Binary raw upload (`POST /media`) with MIME and magic bytes verification (PNG, JPEG, WebP up to 5MB)<br>• Private bank proof storage<br>• Public catalog image publication | • Default storage is local disk (`./storage`). AWS S3 driver is implemented but requires deployment credentials.<br>• **No image resizing, thumbnailing, or compression**. |
| **Notifications & Jobs** | ⚠️ **Partial** | • Background job runner (`scripts/jobs.ts`) for expiry reminders & push delivery<br>• In-app notification inbox (`/me/notifications`)<br>• Web Push VAPID subscriptions (`/me/push-subscriptions`) | • **No SMS or Email notifications**.<br>• Web push requires valid browser endpoints and external VAPID keys; silently skips if keys are not set. |
| **Security & Operations** | ⚠️ **Partial** | • Express 5 + Helmet headers<br>• Origin validation & strict CSRF checks (`X-CSRF-Protection: 1`)<br>• Rate limiting on API and Auth routes | • In-memory rate limiting: does not scale horizontally across multiple instances (requires Redis for multi-node deployments).<br>• Automatic `.env` fallback loader added to [config/env.ts](file:///c:/Users/mulewave/OneDrive/Desktop/dem/GYM/GYM%20backend/config/env.ts) to prevent Bun Windows loading failures. |

---

## 2. Testing Environment & Prerequisites

### 2.1 Starting the Server
Open a terminal in the project root (`GYM backend`):
```bash
bun api/server.ts
```
*(Or `npm run dev` if you prefer the file watcher).*

Wait for the startup confirmation in your console:
```text
MongoDB is ready.
Gym API listening at http://localhost:3000; health: /health/live; API: /api/v1
```

### 2.2 Global Headers & Configuration
For all requests made via Postman, cURL, or Insomnia, follow these rules:
1. **Base URL**: `http://localhost:3000`
2. **API Version Prefix**: All business endpoints begin with `/api/v1`.
3. **Common Headers**:
   ```http
   Content-Type: application/json
   X-CSRF-Protection: 1
   ```
4. **Origin Header**:
   * Either omit the `Origin` header completely, or set it to `http://localhost:5173`. Any other origin will return `403 ORIGIN_DENIED`.
5. **Authorization**:
   * For protected endpoints, supply the Bearer token received during login:
     ```http
     Authorization: Bearer <accessToken>
     ```

---

## 3. Step-by-Step End-to-End Test Scenario

Follow these 10 phases in sequential order to test the complete lifecycle of the platform.

```mermaid
flowchart TD
    A["Phase 1: Super Admin Bootstrap & Login"] --> B["Phase 2: Provision Gym & Assign Owner"]
    B --> C["Phase 3: Owner Configures Plans, Sections & Destinations"]
    C --> D["Phase 4: Staff Invitation & Activation (Cashier & Trainer)"]
    D --> E["Phase 5: Member Invitation & Acceptance"]
    E --> F["Phase 6: Payment Recording & Membership Term Activation"]
    F --> G["Phase 7: Trainer-Member Assignment & Notifications"]
    G --> H["Phase 8: Member QR Code & Attendance Check-in"]
    H --> I["Phase 9: Financial & Attendance Reports"]
    I --> J["Phase 10: Security Boundary & Isolation Tests"]
```

---

### Phase 1: Health Probes & Super Admin Bootstrap

#### Step 1.1: Health & Discovery Checks
Verify the API is accessible without authentication:
* **Request**: `GET http://localhost:3000/`
* **Response**: `200 OK`
  ```json
  {
    "name": "Multi-gym API",
    "version": "1.0.0",
    "apiBase": "/api/v1",
    "health": "/health/live",
    "readiness": "/health/ready",
    "publicGyms": "/api/v1/gyms"
  }
  ```
* **Readiness Check**: `GET http://localhost:3000/health/ready`
* **Response**: `200 OK` (`{"status":"ready"}`)

#### Step 1.2: Super Admin Login
Login as the bootstrapped platform administrator:
* **Endpoint**: `POST http://localhost:3000/api/v1/auth/login`
* **Headers**: `Content-Type: application/json`, `X-CSRF-Protection: 1`
* **Body**:
  ```json
  {
    "login": "jane.doe@example.com",
    "password": "IntegrationPassword123!"
  }
  ```
* **Expected Response**: `200 OK`
  ```json
  {
    "accessToken": "eyJhbGciOiJIUzI1NiIsIn..."
  }
  ```
  *(Copy this `accessToken` as **`ADMIN_TOKEN`**).*

---

### Phase 2: Gym Provisioning & Owner Assignment

#### Step 2.1: Create a New User to Become Gym Owner
Super Admin creates a user account for the prospective gym owner:
* **Endpoint**: `POST http://localhost:3000/api/v1/admin/users`
* **Headers**:
  * `Authorization: Bearer <ADMIN_TOKEN>`
  * `Content-Type: application/json`
* **Body**:
  ```json
  {
    "login": "owner@pulsefitness.com",
    "displayName": "Abebe Bikila",
    "password": "OwnerSecurePassword123!",
    "phone": "+251911223344",
    "platformRole": "USER"
  }
  ```
* **Expected Response**: `201 Created`
  ```json
  {
    "id": "674bd010a123456789012345",
    "login": "owner@pulsefitness.com",
    "displayName": "Abebe Bikila",
    "platformRole": "USER",
    "status": "ACTIVE"
  }
  ```
  *(Copy `id` as **`OWNER_USER_ID`**).*

#### Step 2.2: Provision the Gym
Super Admin creates the gym entity and links the owner:
* **Endpoint**: `POST http://localhost:3000/api/v1/admin/gyms`
* **Headers**: `Authorization: Bearer <ADMIN_TOKEN>`, `Content-Type: application/json`
* **Body**:
  ```json
  {
    "ownerUserId": "<OWNER_USER_ID>",
    "name": "Pulse Fitness Hub",
    "slug": "pulse-fitness",
    "currency": "ETB",
    "timezone": "Africa/Addis_Ababa",
    "description": "Premier fitness and wellness center",
    "location": "Bole Road, Addis Ababa",
    "published": true,
    "openingHours": [
      { "day": 1, "opens": "06:00", "closes": "22:00" },
      { "day": 2, "opens": "06:00", "closes": "22:00" },
      { "day": 3, "opens": "06:00", "closes": "22:00" },
      { "day": 4, "opens": "06:00", "closes": "22:00" },
      { "day": 5, "opens": "06:00", "closes": "22:00" },
      { "day": 6, "opens": "08:00", "closes": "20:00" }
    ]
  }
  ```
* **Expected Response**: `201 Created`
  ```json
  {
    "id": "674bd020a123456789012346",
    "name": "Pulse Fitness Hub",
    "slug": "pulse-fitness",
    "currency": "ETB",
    "timezone": "Africa/Addis_Ababa"
  }
  ```
  *(Copy `id` as **`GYM_ID`**).*

---

### Phase 3: Owner Setup & Resource Configuration

#### Step 3.1: Owner Login
Login as the newly assigned gym owner:
* **Endpoint**: `POST http://localhost:3000/api/v1/auth/login`
* **Body**:
  ```json
  {
    "login": "owner@pulsefitness.com",
    "password": "OwnerSecurePassword123!"
  }
  ```
* **Expected Response**: `200 OK`
  *(Copy this `accessToken` as **`OWNER_TOKEN`**).*

#### Step 3.2: Verify Gym Affiliation
* **Endpoint**: `GET http://localhost:3000/api/v1/me/gyms`
* **Headers**: `Authorization: Bearer <OWNER_TOKEN>`
* **Expected Response**: `200 OK` containing `GYM_ID` with role `["OWNER"]`.

#### Step 3.3: Configure Brand Theme
* **Endpoint**: `PUT http://localhost:3000/api/v1/gyms/<GYM_ID>/theme`
* **Headers**: `Authorization: Bearer <OWNER_TOKEN>`, `Content-Type: application/json`
* **Body**:
  ```json
  {
    "primary": "#1E40AF",
    "secondary": "#3B82F6",
    "accent": "#F59E0B",
    "background": "#F3F4F6"
  }
  ```
* **Expected Response**: `200 OK`

#### Step 3.4: Create Payment Destinations
Create both Cash and Bank Account destinations:
1. **Cash Front Desk**:
   * **Endpoint**: `POST http://localhost:3000/api/v1/gyms/<GYM_ID>/payment-destinations`
   * **Headers**: `Authorization: Bearer <OWNER_TOKEN>`, `Content-Type: application/json`
   * **Body**:
     ```json
     {
       "type": "CASH",
       "label": "Reception Cash Drawer",
       "active": true
     }
     ```
   * **Expected Response**: `201 Created` *(Copy `_id` as **`CASH_DEST_ID`**)*.

2. **Commercial Bank of Ethiopia Account**:
   * **Endpoint**: `POST http://localhost:3000/api/v1/gyms/<GYM_ID>/payment-destinations`
   * **Body**:
     ```json
     {
       "type": "BANK_ACCOUNT",
       "label": "CBE Main Account",
       "bankName": "Commercial Bank of Ethiopia",
       "maskedReference": "****5678",
       "active": true
     }
     ```
   * **Expected Response**: `201 Created` *(Copy `_id` as **`BANK_DEST_ID`**)*.

#### Step 3.5: Create Sections & Membership Plans
1. **Gym Section**:
   * **Endpoint**: `POST http://localhost:3000/api/v1/gyms/<GYM_ID>/sections`
   * **Body**:
     ```json
     {
       "name": "Main Gym Floor & Free Weights",
       "description": "Power racks, dumbbells, and cardio machines",
       "status": "ACTIVE"
     }
     ```
   * **Expected Response**: `201 Created` *(Copy `_id` as **`SECTION_ID`**)*.

2. **Monthly Membership Plan**:
   * **Endpoint**: `POST http://localhost:3000/api/v1/gyms/<GYM_ID>/plans`
   * **Body**:
     ```json
     {
       "name": "Standard Monthly Gym Access",
       "description": "Unlimited access to gym floor and cardio area",
       "priceMinor": 250000,
       "currency": "ETB",
       "durationUnit": "MONTH",
       "durationCount": 1,
       "visibility": "PUBLIC",
       "active": true
     }
     ```
     *(Note: `250000` ETB minor units = 2,500.00 ETB).*
   * **Expected Response**: `201 Created` *(Copy `_id` as **`PLAN_ID`**)*.

---

### Phase 4: Staff Invitation & Activation

#### Step 4.1: Owner Invites a Cashier
* **Endpoint**: `POST http://localhost:3000/api/v1/gyms/<GYM_ID>/cashiers`
* **Headers**: `Authorization: Bearer <OWNER_TOKEN>`, `Content-Type: application/json`
* **Body**:
  ```json
  {
    "login": "cashier@pulsefitness.com"
  }
  ```
* **Expected Response**: `202 Accepted`
  ```json
  {
    "status": "PENDING",
    "invitationId": "...",
    "invitationQrCode": "data:image/png;base64,...",
    "expiresAt": "2026-12-03T15:00:00.000Z"
  }
  ```
  *(Decode the QR locally and use its fragment token as **`CASHIER_INVITE_TOKEN`**)*.

#### Step 4.2: Owner Invites a Trainer
* **Endpoint**: `POST http://localhost:3000/api/v1/gyms/<GYM_ID>/trainers`
* **Headers**: `Authorization: Bearer <OWNER_TOKEN>`, `Content-Type: application/json`
* **Body**:
  ```json
  {
    "login": "trainer@pulsefitness.com"
  }
  ```
* **Expected Response**: `202 Accepted`
  *(Decode the QR locally and use its fragment token as **`TRAINER_INVITE_TOKEN`**)*.

#### Step 4.3: Cashier Redeems Invitation
Cashier sets their password and displays name:
* **Endpoint**: `POST http://localhost:3000/api/v1/auth/invitations/redeem`
* **Headers**: `Content-Type: application/json`, `X-CSRF-Protection: 1`
* **Body**:
  ```json
  {
    "expectedRole": "CASHIER",
    "token": "<CASHIER_INVITE_TOKEN>",
    "login": "cashier@pulsefitness.com",
    "displayName": "Kidist Tesfaye",
    "password": "CashierSecurePassword123!"
  }
  ```
* **Expected Response**: `200 OK`

#### Step 4.4: Trainer Redeems Invitation
* **Endpoint**: `POST http://localhost:3000/api/v1/auth/invitations/redeem`
* **Body**:
  ```json
  {
    "expectedRole": "TRAINER",
    "token": "<TRAINER_INVITE_TOKEN>",
    "login": "trainer@pulsefitness.com",
    "displayName": "Coach Dawit",
    "password": "TrainerSecurePassword123!"
  }
  ```
* **Expected Response**: `200 OK`

#### Step 4.5: Staff Login & Token Extraction
1. Login Cashier (`POST /auth/login` with `cashier@pulsefitness.com`) ➔ Save **`CASHIER_TOKEN`**.
2. Login Trainer (`POST /auth/login` with `trainer@pulsefitness.com`) ➔ Save **`TRAINER_TOKEN`**.
3. To obtain the Trainer's gym role ID, call:
   * `GET http://localhost:3000/api/v1/me/gyms/<GYM_ID>/bootstrap` with `TRAINER_TOKEN`.
   * Save the returned `id` as **`TRAINER_GYM_USER_ID`**.

---

### Phase 5: Member Invitation & Enrollment

#### Step 5.1: Cashier Invites a New Member
Cashiers have permissions to invite members:
* **Endpoint**: `POST http://localhost:3000/api/v1/gyms/<GYM_ID>/members`
* **Headers**: `Authorization: Bearer <CASHIER_TOKEN>`, `Content-Type: application/json`
* **Body**:
  ```json
  {
    "login": "sara.kebede@example.com"
  }
  ```
* **Expected Response**: `202 Accepted`
  *(Decode the QR locally and use its fragment token as **`MEMBER_INVITE_TOKEN`**)*.

#### Step 5.2: Member Redeems Invitation
* **Endpoint**: `POST http://localhost:3000/api/v1/auth/invitations/redeem`
* **Body**:
  ```json
  {
    "expectedRole": "MEMBER",
    "token": "<MEMBER_INVITE_TOKEN>",
    "login": "sara.kebede@example.com",
    "displayName": "Sara Kebede",
    "password": "MemberSecurePassword123!"
  }
  ```
* **Expected Response**: `200 OK`

#### Step 5.3: Member Login
* **Endpoint**: `POST http://localhost:3000/api/v1/auth/login`
* **Body**:
  ```json
  {
    "login": "sara.kebede@example.com",
    "password": "MemberSecurePassword123!"
  }
  ```
* **Expected Response**: `200 OK`
  *(Copy `accessToken` as **`MEMBER_TOKEN`**)*.

#### Step 5.4: Cashier Looks Up Member's Gym-User ID
Cashier queries the gym member directory to get the member's gym-scoped ID:
* **Endpoint**: `GET http://localhost:3000/api/v1/gyms/<GYM_ID>/members`
* **Headers**: `Authorization: Bearer <CASHIER_TOKEN>`
* **Expected Response**: `200 OK`
  ```json
  {
    "items": [
      {
        "id": "674bd050a123456789012350",
        "memberNumber": "PULSE-001",
        "displayName": "Sara Kebede",
        "status": "ACTIVE"
      }
    ],
    "nextCursor": null
  }
  ```
  *(Copy `id` as **`MEMBER_GYM_USER_ID`**)*.

---

### Phase 6: Payments, Ledger & Membership Terms

#### Step 6.1: Record a Cash Payment
Cashier records payment received from Sara for the 1-month plan:
* **Endpoint**: `POST http://localhost:3000/api/v1/gyms/<GYM_ID>/payments`
* **Headers**:
  * `Authorization: Bearer <CASHIER_TOKEN>`
  * `Idempotency-Key: payment-pulse-001`
  * `Content-Type: application/json`
* **Body**:
  ```json
  {
    "memberGymUserId": "<MEMBER_GYM_USER_ID>",
    "planId": "<PLAN_ID>",
    "destinationId": "<CASH_DEST_ID>",
    "amountMinor": 250000,
    "externalReference": "REC-2026-001"
  }
  ```
* **Expected Response**: `201 Created`
  ```json
  {
    "id": "674bd060a123456789012360",
    "amountMinor": 250000,
    "currency": "ETB",
    "status": "RECORDED",
    "destinationId": "<CASH_DEST_ID>"
  }
  ```
  *(Save `id` as **`PAYMENT_ID`**)*.

#### Step 6.2: Test Payment Idempotency
Send the **exact same request** with `Idempotency-Key: payment-pulse-001` again.
* **Expected Response**: `200 OK` or `201 Created` returning the exact same payment record (no duplicate charged).
* *Conflict Test*: Send the same `Idempotency-Key: payment-pulse-001` with modified `amountMinor: 300000`.
* **Expected Response**: `409 Conflict` (`{"error":"IDEMPOTENCY_CONFLICT"}`).

#### Step 6.3: Verify Member's Membership Term
Member checks their active terms:
* **Endpoint**: `GET http://localhost:3000/api/v1/me/gyms/<GYM_ID>/membership-terms`
* **Headers**: `Authorization: Bearer <MEMBER_TOKEN>`
* **Expected Response**: `200 OK`
  ```json
  [
    {
      "planId": "<PLAN_ID>",
      "startAt": "2026-11-30T12:00:00.000Z",
      "endAt": "2026-12-30T12:00:00.000Z",
      "canceledAt": null
    }
  ]
  ```

---

### Phase 7: Trainer-Member Assignment & Notifications

#### Step 7.1: Owner Assigns Trainer to Member
* **Endpoint**: `POST http://localhost:3000/api/v1/gyms/<GYM_ID>/assignments`
* **Headers**: `Authorization: Bearer <OWNER_TOKEN>`, `Content-Type: application/json`
* **Body**:
  ```json
  {
    "trainerGymUserId": "<TRAINER_GYM_USER_ID>",
    "memberGymUserId": "<MEMBER_GYM_USER_ID>"
  }
  ```
* **Expected Response**: `201 Created`

#### Step 7.2: Trainer Verifies Member Access
Trainer queries member directory:
* **Endpoint**: `GET http://localhost:3000/api/v1/gyms/<GYM_ID>/members`
* **Headers**: `Authorization: Bearer <TRAINER_TOKEN>`
* **Expected Response**: `200 OK` showing **only** Sara Kebede (`MEMBER_GYM_USER_ID`). (Other unassigned members are hidden from this trainer).

#### Step 7.3: Trainer Sends In-App Announcement
Trainer broadcasts a message to their assigned active members:
* **Endpoint**: `POST http://localhost:3000/api/v1/gyms/<GYM_ID>/notifications`
* **Headers**: `Authorization: Bearer <TRAINER_TOKEN>`, `Content-Type: application/json`
* **Body**:
  ```json
  {
    "title": "Leg Day Routine Scheduled",
    "body": "Welcome to week 1! Tomorrow we start with squats and core conditioning at 8:00 AM."
  }
  ```
* **Expected Response**: `201 Created`

#### Step 7.4: Member Reads Notification
* **Endpoint**: `GET http://localhost:3000/api/v1/me/notifications`
* **Headers**: `Authorization: Bearer <MEMBER_TOKEN>`
* **Expected Response**: `200 OK` showing the announcement.
* Mark read: `PATCH http://localhost:3000/api/v1/me/notifications/<NOTIFICATION_ID>/read` ➔ `200 OK`.

---

### Phase 8: Daily Check-in & Attendance Verification

#### Step 8.1: Member Generates Attendance QR Code
Member opens their app at the front desk:
* **Endpoint**: `POST http://localhost:3000/api/v1/me/gyms/<GYM_ID>/qr`
* **Headers**: `Authorization: Bearer <MEMBER_TOKEN>`, `Content-Type: application/json`
* **Body**:
  ```json
  {
    "subjectType": "MEMBER"
  }
  ```
* **Expected Response**: `200 OK`
  ```json
  {
    "token": "eyJhbGciOiJIUzI1NiIsIn...",
    "expiresAt": "2026-11-30T15:02:00.000Z"
  }
  ```
  *(Save `token` as **`QR_TOKEN`** — note this token expires in 2 minutes).*

#### Step 8.2: Cashier Scans QR Code
Cashier records check-in:
* **Endpoint**: `POST http://localhost:3000/api/v1/gyms/<GYM_ID>/attendance`
* **Headers**: `Authorization: Bearer <CASHIER_TOKEN>`, `Content-Type: application/json`
* **Body**:
  ```json
  {
    "qrToken": "<QR_TOKEN>"
  }
  ```
* **Expected Response**: `200 OK`
  ```json
  {
    "_id": "674bd080a123456789012380",
    "gymId": "<GYM_ID>",
    "subjectGymUserId": "<MEMBER_GYM_USER_ID>",
    "subjectType": "MEMBER",
    "localDate": "2026-11-30",
    "checkedInAt": "2026-11-30T15:00:30.000Z",
    "method": "QR"
  }
  ```

#### Step 8.3: Verify Duplicate Check-in Prevention
Resend the exact same check-in request with `<QR_TOKEN>` within the same calendar day:
* **Expected Response**: `200 OK` returning the **same** attendance record (no duplicate check-ins created for the same local day).

---

### Phase 9: Reporting & Financial Overview

#### Step 9.1: Owner Generates Payment Summary
* **Endpoint**: `GET http://localhost:3000/api/v1/gyms/<GYM_ID>/reports/payments?from=2026-01-01T00:00:00.000Z&to=2026-12-31T23:59:59.000Z`
* **Headers**: `Authorization: Bearer <OWNER_TOKEN>`
* **Expected Response**: `200 OK`
  ```json
  [
    {
      "_id": {
        "destinationId": "<CASH_DEST_ID>",
        "currency": "ETB"
      },
      "grossMinor": 250000,
      "voidedMinor": 0,
      "netMinor": 250000
    }
  ]
  ```

#### Step 9.2: Owner Checks Expiry Report
* **Endpoint**: `GET http://localhost:3000/api/v1/gyms/<GYM_ID>/reports/expiry`
* **Headers**: `Authorization: Bearer <OWNER_TOKEN>`
* **Expected Response**: `200 OK`
  ```json
  {
    "items": [
      {
        "memberGymUserId": "<MEMBER_GYM_USER_ID>",
        "memberNumber": "PULSE-001",
        "status": "ACTIVE",
        "active": true,
        "effectiveExpiry": "2026-12-30T12:00:00.000Z"
      }
    ],
    "nextCursor": null
  }
  ```

---

### Phase 10: Security Boundary & Negative Test Matrix

Execute these tests to confirm access controls and defensive rules:

| Test Case | Actor Token | Request Details | Expected Code | Expected Error / Behavior |
| :--- | :---: | :--- | :---: | :--- |
| **Financial Ledger Access** | Cashier | `GET /gyms/<GYM_ID>/payments` | `403 Forbidden` | Cashier cannot inspect full ledger |
| **Financial Reports Access** | Cashier | `GET /gyms/<GYM_ID>/reports/payments` | `403 Forbidden` | Only Owner can run financial reports |
| **Create Cashier** | Cashier | `POST /gyms/<GYM_ID>/cashiers` | `403 Forbidden` | Only Owner can invite staff |
| **Unassigned Member Data** | Trainer | `GET /gyms/<GYM_ID>/members/<OTHER_MEMBER>` | `403 Forbidden` | Trainer cannot view unassigned members |
| **Cross-Tenant Access** | Owner | `GET /gyms/<OTHER_GYM_ID>/theme` | `403 Forbidden` | Owner cannot view or manage other gyms |
| **Member Peek** | Member | `GET /gyms/<GYM_ID>/membership-terms?memberGymUserId=<OTHER>` | `403 Forbidden` | Members can only read their own terms |
| **Bank Payment Without Proof** | Cashier | `POST /gyms/<GYM_ID>/payments` with `destinationId: BANK` and no `proofAssetId` | `400 Bad Request` | Bank transfers strictly require proof asset |
| **Dependent Void Rejection** | Owner | Create Renewal Term ➔ Void 1st Payment | `409 Conflict` | `{"error":"DEPENDENT_RENEWAL"}` |
| **Forged / Tampered QR** | Cashier | `POST /gyms/<GYM_ID>/attendance` with bad token `qrToken: "invalid..."` | `401 Unauthorized` | Invalid signature / verification error |
| **Inactive Membership Check-in** | Cashier | Check-in member whose membership expired | `403 Forbidden` | `{"error":"MEMBERSHIP_INACTIVE"}` |
| **Unallowed Origin Header** | Any | Any request with header `Origin: http://untrusted-site.com` | `403 Forbidden` | `{"error":"ORIGIN_DENIED"}` |

---

## 4. Background Jobs Testing

The background job script processes expiry notifications and delivers push messages:

Run the script directly from your terminal:
```bash
bun --env-file=.env scripts/jobs.ts
```

**Expected Terminal Output**:
```json
{
  "remindersCreated": 0,
  "push": 0
}
```
* If a member is within the gym's configured `reminderLeadDays` (default: 3 days before expiry), `remindersCreated` will increment and generate inbox notifications.
* If Web Push VAPID credentials are configured, `push` reports the count of successfully sent Web Push messages.

---

## 5. Summary & Next Steps for Production

### Ready for Testing
1. All core REST contracts, multi-tenant scoping, and role authorization gates are **verified and functioning**.
2. Strict minor-unit currency handling, consecutive term extensions, month-end calendar clamping, and idempotency guarantees operate safely within database transactions.

### Recommended Next Steps Before Production
1. **Email Service Integration**: Implement an SMTP or transactional email provider (e.g. Resend, SendGrid, Amazon SES) in `services/email.service.ts` to automatically email the 72-hour invitation links.
2. **Resource Archival**: Add `DELETE` or soft-delete `active: false` endpoints for membership plans and exercise sessions.
3. **Shared Rate Limiting**: If deploying behind a load balancer with multiple API replicas, migrate `express-rate-limit` from in-memory to Redis.
4. **Export Formats**: Add CSV/Excel streaming endpoints for ledger and attendance reports.
