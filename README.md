# Property Utility Billing (`dorm-billing-engine`)

ระบบบริหารจัดการบิลหอพักและอพาร์ตเมนต์ครบวงจร ตั้งแต่การจัดการห้องพัก, จดมิเตอร์รายเดือน, ตั้งค่าอัตราค่าน้ำ-ไฟ, ออกบิลอัตโนมัติแบบ Idempotent, สแกนจ่าย PromptPay QR, แนบและตรวจสลิปโอนเงิน (`PENDING_VERIFY`) ไปจนถึงออกใบเสร็จ A4/PDF และบันทึกประวัติการแก้ไขแบบถาวร (Immutable Audit Trail)

---

## Tech Stack (อ้างอิงจากโค้ดจริง)

- **Backend (`/api`):** Go 1.23+, Chi v5 (`go-chi/chi/v5`), PostgreSQL 16 via `pgx/v5` + `sqlc` (ไม่ใช้ ORM), `shopspring/decimal`, `robfig/cron/v3`, `golang.org/x/crypto/bcrypt`, Structured JSON Logging (`log/slog`)
- **Frontend (`/web`):** Next.js 16 (App Router, React 19, TypeScript Strict — 0 explicit `any`), Tailwind CSS v4 (OKLCH Design Tokens), `qrcode` (Thai PromptPay EMVCo), Vitest
- **Infrastructure & CI:** Docker Compose (Multi-Stage Non-Root Dockerfiles + `healthcheck` ครบ `db`, `api`, `web`), GitHub Actions CI (`go vet`, `go test -race` บน `postgres:16-alpine` จริง, `vitest`, `eslint`, `tsc --noEmit`, `next build`)

---

## จุดเด่นเชิงวิศวกรรม (Engineering Guarantees)

### 1. ความแม่นยำทางการเงินและกฎธุรกิจหน้างานจริง
- **Decimal-Exact 100% (`shopspring/decimal`):** ค่าเช่า, ค่าส่วนกลาง (`area_sqm × rate`), ค่าน้ำแบบคงที่/ขั้นต่ำ, ค่าไฟขั้นบันได (`TIERED`), ค่าปรับล่าช้า และยอดรวมทุกบิล คำนวณด้วย Decimal ทั้งหมดและส่งออกผ่าน JSON เป็นสตริงทศนิยม 2 ตำแหน่งเสมอ (เช่น `"4500.00"`)
- **Idempotent Billing + Re-billing หลัง Void:** ออกบิลห้องที่มีผู้เช่าพร้อมกันด้วย Goroutine Worker Pool ภายใต้ PostgreSQL Transaction และ Partial Unique Index (`UNIQUE(idempotency_key) WHERE status <> 'VOID'`) ทำให้รันซ้ำได้โดยไม่เกิดบิลซ้ำ และสามารถออกบิลทดแทน (`-R2`, `-R3`) ได้หากมีการ Void บิลผิด
- **Meter Integrity & Lock:**
  - ปฏิเสธเลขมิเตอร์ถอยหลัง (`curr_reading < prev_reading`) ทั้งระดับ API (`HTTP 400`) และ DB `CHECK` Constraint
  - แจ้งเตือนอัตโนมัติเมื่อหน่วยใช้งานพุ่งเกิน `200%` เทียบกับเดือนก่อนหน้า
  - ห้ามออกบิลหากห้องนั้นยังจดมิเตอร์น้ำหรือไฟไม่ครบ (ข้ามและแจ้งรายชื่อห้องที่ขาดมิเตอร์)
  - ล็อกการแก้ไขเลขมิเตอร์เมื่อมีบิลที่ยังไม่ถูก Void (`HTTP 409 Conflict`)
- **Payment Lifecycle ครบวงจร (`UNPAID` → `PENDING_VERIFY` → `PAID` / `OVERDUE` / `VOID`):**
  - ผู้เช่าสแกน **PromptPay EMVCo QR** (ล็อกยอดเงินอัตโนมัติ + Checksum `CRC-16/CCITT-FALSE`) และแนบสลิปโอนเงิน (ย่อรูปฝั่ง Client อัตโนมัติ)
  - เจ้าของตรวจสอบสลิปเพื่ออนุมัติ (`PAID`) หรือปฏิเสธพร้อมเหตุผลเพื่อให้ผู้เช่าแนบใหม่
  - ห้าม Void บิลที่ชำระเงินแล้ว (`PAID`) ทั้งระดับ SQL และ UI
  - **Check-out Guard:** เตือน (`HTTP 409`) ก่อนย้ายออก (`OCCUPIED` → `VACANT`/`MAINTENANCE`) หากห้องยังมีบิลค้างชำระ
- **Automation & Export:**
  - Cron รายเดือนออกบิล (`BILLING_CRON`) และ Cron รายวันตรวจบิลเกินกำหนด + คิดค่าปรับ (`OVERDUE_CRON`, `LATE_FEE_AMOUNT`)
  - ส่งแจ้งเตือนบิลผ่าน **LINE Messaging API v2** (รองรับโหมด Dry-Run เมื่อไม่ได้ใส่ Token)
  - Export CSV (`/api/invoices/export`) พร้อม **UTF-8 BOM** (`\ufeff`) สำหรับ Excel ภาษาไทย และป้องกัน CSV Formula Injection (`=`, `+`, `-`, `@`)

### 2. ความปลอดภัยและการแยกสิทธิ์ (RBAC & Security Hardening)
- **แยกสิทธิ์เด็ดขาดระหว่าง `OWNER` และ `TENANT`:**
  - เซสชันใช้ HMAC-SHA256 JWT เก็บใน **`HttpOnly` + `SameSite=Lax` Cookie** (`dorm_session`) ไม่เก็บ Token ใน `localStorage`
  - **Rate Limiting:** จำกัดคำขอเข้าสู่ระบบไม่เกิน `10 ครั้ง/นาที ต่อ IP` (`HTTP 429` + `Retry-After`)
  - **Owner Password:** ตรวจสอบด้วย `bcrypt.CompareHashAndPassword` (รองรับ `OWNER_PASSWORD_HASH`)
  - **Tenant Privacy & Revocation:** `/api/public/rooms` ตัดชื่อ/เบอร์โทรผู้เช่าออกทั้งหมด, `/api/tenant/*` ตรวจ `room_id` กัน IDOR และตัดสิทธิ์ทันทีหากห้องถูกย้ายออกหรือเปลี่ยนผู้เช่าใหม่
- **Observability & Audit Trail:**
  - Structured JSON Logging (`log/slog`) ครบทั้ง HTTP Request Logger, Cron, Seed และ Notifier
  - ตาราง `audit_logs` แบบ Append-Only บันทึก `before_data` / `after_data` ครอบคลุม 10 เหตุการณ์ (`METER_RECORDED`, `METER_UPDATED`, `INVOICE_GENERATED`, `INVOICE_PAID`, `INVOICE_VOIDED`, `TARIFF_UPDATED`, `INVOICE_OVERDUE`, `SLIP_SUBMITTED`, `SLIP_REJECTED`, `ROOM_UPDATED`)

---

## แผนภาพสถาปัตยกรรมระบบ (Architecture)

```mermaid
flowchart LR
    Tenant["ผู้เช่า (TENANT)"] --> TenantUI["Boutique Tenant Portal\n(/tenant, /login)"]
    Owner["เจ้าของหอพัก (OWNER)"] --> OpsUI["Owner Operations Workspace\n(/, /rooms, /meters, /invoices, /tariffs, /audit)"]
    TenantUI --> Web["Next.js 16 Web\n(:3002 -> :3000)"]
    OpsUI --> Web
    Web -->|HttpOnly Cookie + JSON| API["Go 1.23 API + slog JSON\n(:8002 -> :8080)"]
    Cron["robfig/cron/v3\nMonthly Bill & Daily Overdue"] --> Engine["Billing & Overdue Services"]
    API --> Engine
    API --> MeterSvc["Meter & Tariff Services"]
    API --> Notifier["LINE Messaging API v2\n& UTF-8 BOM CSV"]
    Engine -->|pgx/v5 Tx + sqlc| PG[("PostgreSQL 16\n(:5435 -> :5432)")]
    MeterSvc -->|pgx/v5 Tx + sqlc| PG
```

---

## แผนภาพโครงสร้างฐานข้อมูล (ER Diagram — Migrations `000001`–`000006`)

```mermaid
erDiagram
    rooms ||--o{ meter_readings : "บันทึกมิเตอร์"
    rooms ||--o{ invoices : "ออกใบแจ้งหนี้"
    utility_tariffs ||..o{ invoices : "ใช้อัตราคำนวณ"

    rooms {
        uuid id PK
        varchar room_number UK
        int floor
        numeric area_sqm
        numeric base_rent
        numeric common_fee_per_sqm
        varchar status
        varchar tenant_name
        varchar tenant_phone
        timestamptz updated_at
    }

    utility_tariffs {
        uuid id PK
        varchar utility_type
        varchar calc_mode
        jsonb rate_config
        date effective_from
        boolean is_active
    }

    meter_readings {
        uuid id PK
        uuid room_id FK
        char billing_period
        varchar utility_type
        numeric prev_reading
        numeric curr_reading
        numeric usage_units
        boolean is_anomaly
        text anomaly_note
        varchar recorded_by
        timestamptz created_at
    }

    invoices {
        uuid id PK
        varchar invoice_code UK
        uuid room_id FK
        char billing_period
        numeric rent_amount
        numeric common_fee_amount
        numeric water_amount
        numeric electric_amount
        numeric late_fee_amount
        numeric total_amount
        varchar status
        varchar idempotency_key "Partial UK (status != VOID)"
        date due_date
        timestamptz paid_at
        text payment_slip_data
        timestamptz slip_submitted_at
        text slip_reject_reason
        timestamptz created_at
    }

    audit_logs {
        uuid id PK
        varchar entity_type
        uuid entity_id
        varchar action
        varchar actor
        jsonb before_data
        jsonb after_data
        timestamptz created_at
    }
```

---

## ตัวอย่างภาพบรรยากาศโครงการ (Boutique Tenant Portal Assets)

| บรรยากาศส่วนกลางโครงการ | ห้องชั้น 1 (Garden Courtyard) | ห้องชั้น 3 (Skyline Quiet) |
| :---: | :---: | :---: |
| ![Courtyard](web/public/images/hero-residence.webp) | ![Floor 1](web/public/images/room-floor-1.webp) | ![Floor 3](web/public/images/room-floor-3.webp) |

---

## พอร์ตและบัญชีทดลองใช้งาน (Quick Start)

| บริการ | Container Port | Host Port | URL / Connection |
| :--- | :---: | :---: | :--- |
| **Web (Next.js 16)** | `3000` | `3002` | `http://localhost:3002/login` (และ `/tenant`) |
| **API (Go 1.23)** | `8080` | `8002` | `http://localhost:8002/api/health` |
| **PostgreSQL 16** | `5432` | `5435` | `postgres://dorm_user:dorm_secret@localhost:5435/dorm_billing` |

### บัญชีทดลอง (สร้างให้อัตโนมัติเมื่อ `AUTO_SEED=true`)
| บทบาท | หน้าเข้าสู่ระบบ | ข้อมูลล็อกอินตัวอย่าง | สิทธิ์การเข้าถึง |
| :--- | :--- | :--- | :--- |
| **เจ้าของหอพัก (`OWNER`)** | `/login` (แท็บเจ้าของ) | `admin` / `admin1234` | `/`, `/rooms`, `/meters`, `/invoices`, `/tariffs`, `/audit` |
| **ผู้เช่า (`TENANT`)** | `/login` (แท็บผู้เช่า) | ห้อง `101` / `081-234-5601` (หรือห้อง `102` / `081-234-5602` ที่มีบิลรอชำระ) | `/tenant` (เห็นเฉพาะบิลและสลิปของห้องตนเอง) |

### สั่งรันทั้งหมดด้วย Docker Compose
```bash
cp .env.example .env
docker compose up --build -d
docker compose ps   # ตรวจสอบสถานะ healthy ทั้ง db, api, web
```

---

## คำสั่งทดสอบและพัฒนาในเครื่อง (Local Verification)

### Backend (`/api`)
```bash
cd api
go vet ./...
go test -v -race ./...
# รันพร้อม PostgreSQL 16 Integration Test:
# INTEGRATION_DATABASE_URL="postgres://dorm_user:dorm_secret@localhost:5435/dorm_billing_it?sslmode=disable" go test -v ./...
```

### Frontend (`/web`)
```bash
cd web
npm install
npm test            # Vitest unit tests (promptpay.ts, format.ts)
npm run typecheck   # tsc --noEmit (strict, 0 any)
npm run lint        # eslint .
npm run build       # next build
```

---

## รายการ API Endpoints (แบ่งตามสิทธิ์)

### Public & Auth
| Method | Endpoint | คำอธิบาย |
| :--- | :--- | :--- |
| `GET` | `/api/health` | สถานะ DB Ping, Uptime และ Cron Schedule |
| `GET` | `/api/public/rooms` | ข้อมูลห้องพักสาธารณะ (ไม่มีชื่อ/เบอร์โทรผู้เช่า) |
| `GET` | `/api/public/tariffs` | อัตราค่าน้ำ-ค่าไฟปัจจุบัน |
| `POST` | `/api/auth/login` | เข้าสู่ระบบเจ้าของ (Rate Limited + `bcrypt` + `HttpOnly` Cookie) |
| `POST` | `/api/auth/tenant-login` | เข้าสู่ระบบผู้เช่าด้วยเลขห้อง + เบอร์โทร (Rate Limited + `HttpOnly` Cookie) |
| `POST` | `/api/auth/logout` | ล้าง `HttpOnly` Session Cookie |
| `GET` | `/api/auth/me` | ตรวจสอบ Session ปัจจุบัน |

### Tenant Only (`role: TENANT`)
| Method | Endpoint | คำอธิบาย |
| :--- | :--- | :--- |
| `GET` | `/api/tenant/me` | ดึงข้อมูลห้องและประวัติบิลเฉพาะห้องของผู้เช่าที่ล็อกอิน (ตัดสิทธิ์ทันทีหลังย้ายออก) |
| `POST` | `/api/tenant/invoices/{id}/slip` | แนบสลิปโอนเงิน (`UNPAID`/`OVERDUE` → `PENDING_VERIFY`) |

### Owner Only (`role: OWNER`)
| Method | Endpoint | คำอธิบาย |
| :--- | :--- | :--- |
| `GET` | `/api/dashboard/summary` | KPI ผู้บริหาร, อัตราการเข้าพัก, มิเตอร์ผิดปกติ และเปรียบเทียบ 2 เดือน |
| `GET` | `/api/rooms` | รายชื่อห้องพักและข้อมูลผู้เช่าทั้งหมด |
| `PATCH` | `/api/rooms/{id}` | อัปเดตสถานะห้อง/ผู้เช่า พร้อม Check-out Guard (`409` เมื่อมียอดค้าง) + `ROOM_UPDATED` Audit |
| `GET` | `/api/tariffs` | ดูอัตราค่าน้ำ-ค่าไฟที่ใช้งานอยู่ |
| `POST` | `/api/tariffs` | บันทึกอัตราค่าน้ำ-ค่าไฟเวอร์ชันใหม่ + `TARIFF_UPDATED` Audit |
| `GET` | `/api/meters?period=YYYY-MM` | ดึงรายการมิเตอร์รายเดือน (เติม `prev_reading` จากเดือนก่อนอัตโนมัติ) |
| `POST` | `/api/meters` | บันทึก/แก้ไขมิเตอร์ (กันเลขถอยหลัง, แจ้งเตือน >200%, ล็อกเมื่อออกบิลแล้ว) |
| `GET` | `/api/invoices?period=YYYY-MM` | ดึงใบแจ้งหนี้ทั้งหมดหรือกรองตามรอบบิล |
| `POST` | `/api/invoices/generate` | ออกบิลรายเดือนแบบ Idempotent (ข้ามห้องที่ยังจดมิเตอร์ไม่ครบ) |
| `POST` | `/api/invoices/process-overdue` | ตรวจบิลเกินกำหนดและคิดค่าปรับล่าช้า (`OVERDUE`) |
| `POST` | `/api/invoices/{id}/pay` | ยืนยันรับเงิน (`PAID`) รองรับจาก `UNPAID`, `OVERDUE`, `PENDING_VERIFY` |
| `POST` | `/api/invoices/{id}/reject-slip` | ปฏิเสธสลิปโอนเงินพร้อมเหตุผล (`SLIP_REJECTED`) |
| `POST` | `/api/invoices/{id}/void` | ยกเลิกบิล (`VOID`) เฉพาะบิลที่ยังไม่ชำระเงิน |
| `POST` | `/api/invoices/{id}/notify` | ส่งแจ้งเตือนบิลผ่าน LINE Messaging API v2 (หรือ Dry-Run) |
| `GET` | `/api/invoices/export?period=YYYY-MM` | ดาวน์โหลด CSV (UTF-8 BOM + ป้องกัน Formula Injection) |
| `GET` | `/api/audit-logs?limit=100` | ประวัติการแก้ไขแบบ Append-Only |
