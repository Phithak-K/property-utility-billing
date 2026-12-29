# Property Utility Billing (`dorm-billing-engine`)

ระบบบริหารจัดการบิลหอพักและอพาร์ตเมนต์รายเดือน (**Smart Dormitory & Apartment Recurring Billing System**) พัฒนาด้วย **Go 1.23+ (`chi`, `pgx/v5`, `sqlc`, `shopspring/decimal`, `robfig/cron/v3`)**, **PostgreSQL 16** และ **Next.js 16 (App Router, React 19, Strict TypeScript, Tailwind CSS)**

---

## จุดเด่นทางวิศวกรรม (Engineering Guarantees)

- **คำนวณการเงินแม่นยำด้วย Decimal (Zero Floating-Point):** ค่าเช่า, ค่าส่วนกลาง (`พื้นที่ ตร.ม. × อัตราต่อ ตร.ม.`), ค่าน้ำแบบเหมา/ขั้นต่ำ, ค่าไฟแบบขั้นบันได (Tiered) และยอดรวมทุกบิลคำนวณด้วย `shopspring/decimal` และส่งออกผ่าน JSON เป็นสตริงทศนิยม 2 ตำแหน่งเสมอ (เช่น `"4500.00"`)
- **ระบบออกบิลรายเดือนแบบ Idempotent:** ประมวลผลออกบิลห้องที่มีผู้เช่าพร้อมกันด้วย Go Goroutine Worker Pool ภายใต้ PostgreSQL Transaction และบังคับ `UNIQUE(idempotency_key)` (`room_id:billing_period`) ร่วมกับ `ON CONFLICT DO NOTHING` — กดออกบิลซ้ำหรือ Cron รันซ้ำจะ **ไม่สร้างบิลซ้ำ 100%**
- **ตรวจสอบความถูกต้องของมิเตอร์ & แจ้งเตือนผิดปกติ:** ปฏิเสธเลขมิเตอร์ถอยหลัง (`curr_reading < prev_reading`) ทั้งระดับ API (HTTP 400) และ PostgreSQL `CHECK` Constraint พร้อมแจ้งเตือนอัตโนมัติเมื่อหน่วยใช้งานพุ่งเกิน `200%` เทียบกับเดือนก่อนหน้า
- **บันทึกประวัติการแก้ไขแบบถาวร (Immutable Audit Trail):** ตาราง `audit_logs` แบบ Append-Only เก็บข้อมูลก่อน-หลัง (`before_data` / `after_data` ในรูปแบบ JSONB) ทุกครั้งที่มีการจด/แก้ไขมิเตอร์, ออกบิล, รับชำระ หรือยกเลิกบิล
- **ส่งออก CSV รองรับ Excel ภาษาไทยและปลอดภัย:** Endpoint `/api/invoices/export?period=YYYY-MM` แนบ **UTF-8 BOM** (`\ufeff`) เพื่อไม่ให้ภาษาไทยเพี้ยนบน Microsoft Excel และป้องกัน CSV Formula Injection (`=`, `+`, `-`, `@`)
- **ออกแบบ UX/UI แบบ Two-Zone Hybrid & Responsive ทุกหน้าจอ:**
  - **Public / Tenant Boutique Portal (`/tenant`):** โทนสว่างอบอุ่น โปร่งสบาย ให้ผู้เช่าตรวจสอบบิลรายเดือนของห้องตนเอง ดูห้องว่าง และอัตราค่าน้ำ-ไฟได้อย่างโปร่งใส
  - **Owner Operations Workspace (`/`, `/rooms`, `/meters`, `/invoices`, `/audit`):** โทน High-Contrast เน้นความเร็วและความแม่นยำ ใช้ตัวเลขจัดแนว `tabular-nums`, หัวตารางติดหนึบ (Sticky Header), กด `Enter` จดมิเตอร์ข้ามแถวได้ทันที พร้อม Card View บนมือถือและแท็บเล็ต
- **ความปลอดภัยระดับ Production:** Dockerfiles แบบ Multi-Stage รันด้วย Non-Root User ทั้ง `api` และ `web`, กำหนด CORS Allowlist ผ่าน `CORS_ORIGINS` และแนบ Security Headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`)

---

## แผนภาพสถาปัตยกรรมระบบ (Architecture Diagram)

```mermaid
flowchart LR
    Tenant["ผู้เช่า / ผู้สนใจห้องพัก"] --> TenantUI["Tenant Boutique Portal\n(/tenant)"]
    Owner["เจ้าของหอพัก / เจ้าหน้าที่"] --> OpsUI["Owner Operations Workspace\n(/, /rooms, /meters, /invoices, /audit)"]
    TenantUI --> Web["Next.js 16 Web App\n(localhost:3002 -> :3000)"]
    OpsUI --> Web
    Web -->|Typed REST JSON| API["Go 1.23 API Server\n(localhost:8002 -> :8080)"]
    Cron["robfig/cron/v3\nMonthly Scheduler"] --> Engine["Idempotent Billing Engine\n(Goroutine Worker Pool)"]
    API --> Engine
    API --> MeterSvc["Meter Validation &\nAnomaly Service"]
    API --> CSV["UTF-8 BOM CSV\nSanitized Exporter"]
    Engine -->|pgx/v5 Tx + sqlc| PG[("PostgreSQL 16\n(localhost:5435 -> :5432)")]
    MeterSvc -->|pgx/v5 Tx + sqlc| PG
```

---

## แผนภาพโครงสร้างฐานข้อมูล (ER Diagram)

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
        varchar idempotency_key UK
        date due_date
        timestamptz paid_at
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

## ตารางพอร์ตที่ใช้งาน (Port Allocation)

| บริการ (Service) | พอร์ตใน Container | พอร์ตบนเครื่อง (Host) | ลิงก์ / การเชื่อมต่อ |
| :--- | :---: | :---: | :--- |
| **Web (Next.js 16)** | `3000` | `3002` | `http://localhost:3002` (และ `/tenant`) |
| **API (Go 1.23)** | `8080` | `8002` | `http://localhost:8002/api/health` |
| **PostgreSQL 16** | `5432` | `5435` | `postgres://dorm_user:dorm_secret@localhost:5435/dorm_billing` |

---

## วิธีเริ่มต้นใช้งานด้วย Docker Compose

1. คัดลอกไฟล์ตั้งค่าสภาพแวดล้อม (ไม่บังคับ ระบบมีค่าเริ่มต้นพร้อมใช้งาน):
   ```bash
   cp .env.example .env
   ```
2. สั่ง Build และรันทุกบริการ (ระบบจะรัน SQL Migration และสร้างข้อมูลตัวอย่าง 12 ห้อง + ประวัติบิล 2 เดือนให้อัตโนมัติ):
   ```bash
   docker compose up --build -d
   ```
3. เปิดใช้งานผ่านเบราว์เซอร์:
   - **หน้าผู้ดูแลระบบ (Owner Dashboard):** http://localhost:3002
   - **หน้าผู้เช่าและแสดงห้องพัก (Tenant Portal):** http://localhost:3002/tenant
   - **ตรวจสอบสถานะระบบ (API Health):** http://localhost:8002/api/health

---

## การพัฒนาและรันตรวจสอบในเครื่อง (Local Development)

### Backend (`/api`)
```bash
cd api
go vet ./...
go test -v -race ./...
go run ./cmd/server
```

### Frontend (`/web`)
```bash
cd web
npm install
npm run lint
npm run typecheck
npm run build
npm run dev
```

---

## รายการ API Endpoints

| Method | Endpoint | คำอธิบาย |
| :--- | :--- | :--- |
| `GET` | `/api/health` | ตรวจสอบการเชื่อมต่อ DB, เวลาทำงานของเซิร์ฟเวอร์ และสถานะ Cron |
| `GET` | `/api/dashboard/summary` | สรุปตัวเลขผู้บริหาร, อัตราการเข้าพัก, รายการผิดปกติ และข้อมูลเปรียบเทียบ 2 เดือน |
| `GET` | `/api/rooms` | ดึงรายชื่อห้องพักทั้งหมดพร้อมข้อมูลผู้เช่าและค่าส่วนกลาง |
| `PATCH` | `/api/rooms/{id}` | แก้ไขสถานะห้องพัก (`OCCUPIED` / `VACANT` / `MAINTENANCE`) และข้อมูลผู้เช่า |
| `GET` | `/api/meters?period=YYYY-MM` | ดึงข้อมูลมิเตอร์ตามรอบบิล (เติม `prev_reading` จากเดือนก่อนให้อัตโนมัติ) |
| `POST` | `/api/meters` | บันทึก/แก้ไขเลขมิเตอร์ (ตรวจเลขถอยหลัง + แจ้งเตือนยอดพุ่ง >200%) |
| `GET` | `/api/invoices?period=YYYY-MM` | ดึงรายการใบแจ้งหนี้ทั้งหมดหรือกรองตามรอบบิล |
| `POST` | `/api/invoices/generate` | สั่งออกบิลรายเดือนแบบ Idempotent ให้ห้องที่มีผู้เช่าทุกห้อง |
| `POST` | `/api/invoices/{id}/pay` | เปลี่ยนสถานะใบแจ้งหนี้เป็น `PAID` พร้อมบันทึก Audit Log |
| `POST` | `/api/invoices/{id}/void` | ยกเลิกใบแจ้งหนี้ (`VOID`) พร้อมบันทึก Audit Log |
| `GET` | `/api/invoices/export?period=YYYY-MM` | ดาวน์โหลดไฟล์ CSV (UTF-8 BOM + ป้องกัน Formula Injection) |
| `GET` | `/api/audit-logs?limit=100` | ดึงประวัติการเปลี่ยนแปลงข้อมูลแบบอ่านอย่างเดียว |
