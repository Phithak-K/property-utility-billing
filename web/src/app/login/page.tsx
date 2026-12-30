"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Phone,
  QrCode,
  ShieldCheck,
  Sparkles,
  User,
} from "lucide-react";
import { useAuth } from "@/lib/auth";

type LoginTab = "TENANT" | "OWNER";

const tenantHighlights = [
  {
    icon: QrCode,
    title: "สแกนจ่าย PromptPay QR ล็อกยอดอัตโนมัติ",
    desc: "ไม่ต้องพิมพ์ยอดเงินเอง ลดความผิดพลาดและตรวจสอบได้ทันที",
  },
  {
    icon: CheckCircle2,
    title: "ดูบิลและพิมพ์ใบเสร็จ PDF ย้อนหลังได้ทุกเดือน",
    desc: "แจกแจงค่าเช่า ส่วนกลาง ค่าน้ำ-ค่าไฟครบทุกรายการ",
  },
  {
    icon: Lock,
    title: "เป็นส่วนตัว 100% เห็นเฉพาะห้องของคุณ",
    desc: "ยืนยันตัวตนด้วยเลขห้องและเบอร์โทรที่ลงทะเบียนไว้",
  },
];

const ownerHighlights = [
  {
    icon: ShieldCheck,
    title: "Decimal-Exact & Idempotent Billing",
    desc: "คำนวณค่าน้ำ-ไฟขั้นบันไดแม่นยำ ออกบิลซ้ำไม่เกิดบิลซ้อน",
  },
  {
    icon: Sparkles,
    title: "แจ้งเตือนมิเตอร์ผิดปกติ & คิดค่าปรับอัตโนมัติ",
    desc: "ตรวจจับหน่วยใช้งานพุ่งเกิน 200% และอัปเดตบิลค้างชำระรายวัน",
  },
  {
    icon: KeyRound,
    title: "HttpOnly Session + Immutable Audit Trail",
    desc: "ป้องกัน XSS และบันทึกประวัติการแก้ไขก่อน-หลังทุกรายการ",
  },
];

export default function LoginPage() {
  const router = useRouter();
  const { loginOwner, loginTenant } = useAuth();

  const [tab, setTab] = useState<LoginTab>("TENANT");
  const [roomNumber, setRoomNumber] = useState("");
  const [phone, setPhone] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isTenant = tab === "TENANT";
  const highlights = isTenant ? tenantHighlights : ownerHighlights;

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      if (isTenant) {
        await loginTenant(roomNumber, phone);
        router.replace("/tenant");
      } else {
        await loginOwner(username, password);
        router.replace("/");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "เข้าสู่ระบบไม่สำเร็จ");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[var(--boutique-canvas)]">
      {/* Left Editorial Brand Panel (Adapts smoothly between Warm Boutique Tenant & Deep Cobalt Owner) */}
      <section
        className={`lg:col-span-6 xl:col-span-7 relative overflow-hidden px-6 py-10 sm:px-10 lg:px-14 lg:py-14 flex flex-col justify-between text-white transition-colors duration-300 ${
          isTenant
            ? "bg-[oklch(24%_0.036_44)]"
            : "bg-[oklch(17.5%_0.028_258)]"
        }`}
      >
        {/* Subtle Architectural Background (Real courtyard photo for Tenant, precision grid for Owner) */}
        {isTenant ? (
          <>
            <Image
              src="/images/hero-residence.webp"
              alt="Baan Sukjai Residence Courtyard"
              fill
              priority
              sizes="(max-width: 1024px) 100vw, 58vw"
              className="object-cover opacity-35"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[oklch(20%_0.032_44)] via-[oklch(22%_0.032_44)]/75 to-[oklch(20%_0.032_44)]/55"
            />
          </>
        ) : (
          <>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-[0.07]"
              style={{
                backgroundImage:
                  "linear-gradient(to right, currentColor 1px, transparent 1px), linear-gradient(to bottom, currentColor 1px, transparent 1px)",
                backgroundSize: "48px 48px",
              }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-32 -right-32 h-96 w-96 rounded-full opacity-20"
              style={{
                background:
                  "radial-gradient(circle, oklch(58% 0.16 258), transparent 70%)",
              }}
            />
          </>
        )}

        {/* Top Brand Header */}
        <div className="relative z-10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Image
              src={isTenant ? "/images/logo-residence.webp" : "/images/logo-engine.webp"}
              alt={isTenant ? "Baan Sukjai Residence Logo" : "Dorm Billing Engine Logo"}
              width={40}
              height={40}
              className="h-10 w-10 rounded-xl object-cover shrink-0 ring-1 ring-white/25"
            />
            <div className="leading-tight">
              <div className="font-display-serif font-semibold text-base tracking-tight">
                {isTenant ? "Baan Sukjai Residence" : "Dorm Billing Engine"}
              </div>
              <div className="text-xs text-white/65">
                {isTenant
                  ? "บ้านสุขใจ เรสซิเดนซ์ • Tenant Portal"
                  : "Owner Operations Suite"}
              </div>
            </div>
          </div>

          <Link
            href="/tenant"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-white/80 hover:text-white px-3 py-1.5 rounded-full border border-white/15 hover:border-white/30 transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>ชมห้องพัก</span>
          </Link>
        </div>

        {/* Center Editorial Headline & Highlights */}
        <div className="relative z-10 my-10 lg:my-0 space-y-8 max-w-xl">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-xs font-semibold tracking-wide text-white/90">
              <span
                className={`h-2 w-2 rounded-full ${
                  isTenant ? "bg-amber-300" : "bg-emerald-400"
                }`}
              />
              {isTenant ? "พื้นที่ส่วนตัวสำหรับผู้พักอาศัย" : "ศูนย์ควบคุมสำหรับเจ้าของหอพัก"}
            </div>

            <h1
              className="font-display-serif font-semibold tracking-tight leading-[1.15]"
              style={{ fontSize: "clamp(1.75rem, 3.2vw, 2.85rem)" }}
            >
              {isTenant ? (
                <>
                  อยู่สบาย โปร่งใส
                  <br />
                  เช็กบิลและชำระเงินในคลิกเดียว
                </>
              ) : (
                <>
                  บริหารบิลหอพักแม่นยำ
                  <br />
                  ระดับทศนิยมทุกสตางค์
                </>
              )}
            </h1>
          </div>

          <div className="hidden sm:grid grid-cols-1 gap-4 pt-2">
            {highlights.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="flex items-start gap-3.5 rounded-xl bg-white/[0.06] border border-white/10 p-4"
                >
                  <div className="h-9 w-9 rounded-lg bg-white/10 flex items-center justify-center shrink-0 mt-0.5">
                    <Icon className="h-4 w-4 text-white" />
                  </div>
                  <div className="space-y-0.5">
                    <div className="text-sm font-semibold text-white">
                      {item.title}
                    </div>
                    <div className="text-xs text-white/70 leading-relaxed">
                      {item.desc}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom Footnote */}
        <div className="relative z-10 hidden lg:flex items-center justify-between text-xs text-white/55 border-t border-white/10 pt-5">
          <span>แยกสิทธิ์ผู้เช่าและเจ้าของ 100% (RBAC + HttpOnly Cookie)</span>
          <span>PostgreSQL 16 • Go 1.23 • Next.js 16</span>
        </div>
      </section>

      {/* Right Clean Form Surface */}
      <section className="lg:col-span-6 xl:col-span-5 flex flex-col justify-center px-5 py-10 sm:px-10 lg:px-12 xl:px-16 bg-[var(--boutique-surface)]">
        <div className="w-full max-w-md mx-auto space-y-7 animate-reveal">
          <div className="space-y-1.5">
            <h2 className="text-2xl font-bold tracking-tight text-[var(--boutique-ink)]">
              เข้าสู่ระบบ
            </h2>
            <p className="text-sm text-[var(--boutique-ink-muted)]">
              เลือกบทบาทของคุณเพื่อเข้าสู่พื้นที่การทำงานที่ถูกต้อง
            </p>
          </div>

          {/* Segmented Role Switcher */}
          <div
            role="tablist"
            aria-label="เลือกสิทธิ์การเข้าสู่ระบบ"
            className="grid grid-cols-2 p-1 rounded-xl bg-[var(--boutique-sand)]/75 border border-[var(--boutique-border)] gap-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={isTenant}
              onClick={() => {
                setTab("TENANT");
                setError(null);
              }}
              className={`py-2.5 px-3 rounded-lg text-xs sm:text-sm font-semibold transition-all flex items-center justify-center gap-2 ${
                isTenant
                  ? "bg-white text-[var(--boutique-ink)] shadow-xs"
                  : "text-[var(--boutique-ink-muted)] hover:text-[var(--boutique-ink)]"
              }`}
            >
              <Building2 className="h-4 w-4" />
              ผู้เช่า (Tenant)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={!isTenant}
              onClick={() => {
                setTab("OWNER");
                setError(null);
              }}
              className={`py-2.5 px-3 rounded-lg text-xs sm:text-sm font-semibold transition-all flex items-center justify-center gap-2 ${
                !isTenant
                  ? "bg-[var(--ops-rail)] text-white shadow-xs"
                  : "text-[var(--boutique-ink-muted)] hover:text-[var(--boutique-ink)]"
              }`}
            >
              <ShieldCheck className="h-4 w-4" />
              เจ้าของหอพัก (Owner)
            </button>
          </div>

          {/* Form */}
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            {error && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm font-medium"
              >
                {error}
              </div>
            )}

            {isTenant ? (
              <>
                <div className="space-y-1.5">
                  <label
                    htmlFor="tenant-room"
                    className="block text-xs font-semibold text-[var(--boutique-ink)]"
                  >
                    เลขห้องพัก
                  </label>
                  <div className="relative">
                    <Building2 className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="tenant-room"
                      type="text"
                      required
                      value={roomNumber}
                      onChange={(e) => setRoomNumber(e.target.value)}
                      placeholder="เช่น 101"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[var(--boutique-border)] bg-white text-sm text-[var(--boutique-ink)] placeholder:text-slate-400 transition-colors focus:border-[var(--boutique-terracotta)]"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="tenant-phone"
                    className="block text-xs font-semibold text-[var(--boutique-ink)]"
                  >
                    เบอร์โทรศัพท์ที่ลงทะเบียนไว้ (หรือเลข 4 ตัวท้าย)
                  </label>
                  <div className="relative">
                    <Phone className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="tenant-phone"
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="เช่น 081-234-5601 หรือ 5601"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[var(--boutique-border)] bg-white text-sm text-[var(--boutique-ink)] placeholder:text-slate-400 transition-colors focus:border-[var(--boutique-terracotta)]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 rounded-xl text-sm font-semibold bg-[var(--boutique-terracotta)] hover:bg-[var(--boutique-terracotta-hover)] text-white disabled:opacity-50 transition-colors flex items-center justify-center gap-2 mt-2"
                >
                  <span>{submitting ? "กำลังตรวจสอบ..." : "เข้าสู่พื้นที่ผู้เช่า"}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </>
            ) : (
              <>
                <div className="space-y-1.5">
                  <label
                    htmlFor="owner-user"
                    className="block text-xs font-semibold text-[var(--boutique-ink)]"
                  >
                    ชื่อผู้ใช้ (Username)
                  </label>
                  <div className="relative">
                    <User className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="owner-user"
                      type="text"
                      required
                      autoComplete="username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="admin"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[var(--ops-border)] bg-white text-sm text-[var(--ops-ink)] placeholder:text-slate-400 transition-colors focus:border-[var(--ops-accent)]"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="owner-pass"
                    className="block text-xs font-semibold text-[var(--boutique-ink)]"
                  >
                    รหัสผ่าน (Password)
                  </label>
                  <div className="relative">
                    <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="owner-pass"
                      type={showPassword ? "text" : "password"}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pl-10 pr-11 py-2.5 rounded-xl border border-[var(--ops-border)] bg-white text-sm text-[var(--ops-ink)] placeholder:text-slate-400 transition-colors focus:border-[var(--ops-accent)]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 rounded-xl text-sm font-semibold bg-[var(--ops-accent)] hover:bg-[var(--ops-accent-hover)] text-white disabled:opacity-50 transition-colors flex items-center justify-center gap-2 mt-2"
                >
                  <span>{submitting ? "กำลังเข้าสู่ระบบ..." : "เข้าสู่ระบบเจ้าของหอพัก"}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </>
            )}
          </form>

          {/* Subtle Demo Helper Card */}
          <div className="rounded-xl border border-dashed border-[var(--boutique-border)] bg-[var(--boutique-canvas)] p-3.5 flex items-center justify-between gap-3">
            <div className="text-xs text-[var(--boutique-ink-muted)] leading-snug">
              <div className="font-semibold text-[var(--boutique-ink)]">
                บัญชีสำหรับทดลองใช้งาน (Demo)
              </div>
              <div className="mt-0.5 tabular-nums">
                {isTenant
                  ? "ห้อง 101 • เบอร์ 081-234-5601"
                  : "Username: admin • Password: admin1234"}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                if (isTenant) {
                  setRoomNumber("101");
                  setPhone("081-234-5601");
                } else {
                  setUsername("admin");
                  setPassword("admin1234");
                }
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors shrink-0 ${
                isTenant
                  ? "border-[var(--boutique-terracotta)]/30 text-[var(--boutique-terracotta)] bg-white hover:bg-orange-50"
                  : "border-[var(--ops-accent)]/30 text-[var(--ops-accent)] bg-white hover:bg-blue-50"
              }`}
            >
              กรอกให้เลย
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
