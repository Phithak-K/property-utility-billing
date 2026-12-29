"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2, KeyRound, Lock, Phone, ShieldCheck, User } from "lucide-react";
import { useAuth } from "@/lib/auth";

type LoginTab = "TENANT" | "OWNER";

export default function LoginPage() {
  const router = useRouter();
  const { loginOwner, loginTenant } = useAuth();

  const [tab, setTab] = useState<LoginTab>("TENANT");
  const [roomNumber, setRoomNumber] = useState("");
  const [phone, setPhone] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      if (tab === "TENANT") {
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
    <div className="min-h-screen bg-[var(--boutique-canvas)] flex flex-col justify-center px-4 py-10">
      <div className="max-w-md w-full mx-auto space-y-6">
        <div className="text-center space-y-2">
          <div className="h-12 w-12 rounded-2xl bg-[var(--ops-rail)] text-white font-display-serif font-bold text-xl flex items-center justify-center mx-auto">
            DB
          </div>
          <h1 className="font-display-serif text-2xl font-semibold text-[var(--boutique-ink)]">
            เข้าสู่ระบบแยกตามสิทธิ์การใช้งาน
          </h1>
          <p className="text-sm text-[var(--boutique-ink-muted)]">
            ผู้เช่าดูได้เฉพาะบิลห้องของตนเอง • เจ้าของจัดการระบบทั้งหมด
          </p>
        </div>

        <div className="bg-[var(--boutique-surface)] rounded-2xl border border-[var(--boutique-border)] shadow-xs overflow-hidden">
          {/* Role Switch Tabs */}
          <div className="grid grid-cols-2 border-b border-[var(--boutique-border)] bg-[var(--boutique-sand)]/55 p-1.5 gap-1.5">
            <button
              type="button"
              onClick={() => {
                setTab("TENANT");
                setError(null);
              }}
              className={`py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors flex items-center justify-center gap-1.5 ${
                tab === "TENANT"
                  ? "bg-white text-[var(--boutique-ink)] shadow-xs"
                  : "text-[var(--boutique-ink-muted)] hover:text-[var(--boutique-ink)]"
              }`}
            >
              <Building2 className="h-4 w-4" />
              ผู้เช่า (Tenant)
            </button>
            <button
              type="button"
              onClick={() => {
                setTab("OWNER");
                setError(null);
              }}
              className={`py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors flex items-center justify-center gap-1.5 ${
                tab === "OWNER"
                  ? "bg-[var(--ops-rail)] text-white shadow-xs"
                  : "text-[var(--boutique-ink-muted)] hover:text-[var(--boutique-ink)]"
              }`}
            >
              <ShieldCheck className="h-4 w-4" />
              เจ้าของหอพัก (Owner)
            </button>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="p-6 space-y-4">
            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
                {error}
              </div>
            )}

            {tab === "TENANT" ? (
              <>
                <div>
                  <label
                    htmlFor="tenant-room"
                    className="block text-xs font-semibold text-[var(--boutique-ink)] mb-1.5"
                  >
                    เลขห้องพัก
                  </label>
                  <div className="relative">
                    <Building2 className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="tenant-room"
                      type="text"
                      required
                      value={roomNumber}
                      onChange={(e) => setRoomNumber(e.target.value)}
                      placeholder="เช่น 101"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[var(--boutique-border)] bg-white text-sm text-[var(--boutique-ink)]"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="tenant-phone"
                    className="block text-xs font-semibold text-[var(--boutique-ink)] mb-1.5"
                  >
                    เบอร์โทรศัพท์ที่ลงทะเบียนไว้ (หรือ 4 ตัวท้าย)
                  </label>
                  <div className="relative">
                    <Phone className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="tenant-phone"
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="เช่น 081-234-5601 หรือ 5601"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[var(--boutique-border)] bg-white text-sm text-[var(--boutique-ink)]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 rounded-xl text-sm font-semibold bg-[var(--boutique-terracotta)] hover:bg-[var(--boutique-terracotta-hover)] text-white disabled:opacity-50 transition-colors"
                >
                  {submitting ? "กำลังตรวจสอบ..." : "เข้าสู่ระบบผู้เช่า"}
                </button>

                <div className="pt-2 border-t border-[var(--boutique-border)] flex items-center justify-between text-xs text-[var(--boutique-ink-muted)]">
                  <span>บัญชีทดสอบผู้เช่า: ห้อง 101 / 081-234-5601</span>
                  <button
                    type="button"
                    onClick={() => {
                      setRoomNumber("101");
                      setPhone("081-234-5601");
                    }}
                    className="font-semibold text-[var(--boutique-terracotta)] hover:underline shrink-0"
                  >
                    กรอกอัตโนมัติ
                  </button>
                </div>
              </>
            ) : (
              <>
                <div>
                  <label
                    htmlFor="owner-user"
                    className="block text-xs font-semibold text-[var(--boutique-ink)] mb-1.5"
                  >
                    ชื่อผู้ใช้ (Username)
                  </label>
                  <div className="relative">
                    <User className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="owner-user"
                      type="text"
                      required
                      autoComplete="username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="admin"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[var(--boutique-border)] bg-white text-sm text-[var(--boutique-ink)]"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="owner-pass"
                    className="block text-xs font-semibold text-[var(--boutique-ink)] mb-1.5"
                  >
                    รหัสผ่าน (Password)
                  </label>
                  <div className="relative">
                    <Lock className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="owner-pass"
                      type="password"
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[var(--boutique-border)] bg-white text-sm text-[var(--boutique-ink)]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 rounded-xl text-sm font-semibold bg-[var(--ops-accent)] hover:bg-[var(--ops-accent-hover)] text-white disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
                >
                  <KeyRound className="h-4 w-4" />
                  {submitting ? "กำลังเข้าสู่ระบบ..." : "เข้าสู่ระบบเจ้าของหอพัก"}
                </button>

                <div className="pt-2 border-t border-[var(--boutique-border)] flex items-center justify-between text-xs text-[var(--boutique-ink-muted)]">
                  <span>บัญชีทดสอบเจ้าของ: admin / admin1234</span>
                  <button
                    type="button"
                    onClick={() => {
                      setUsername("admin");
                      setPassword("admin1234");
                    }}
                    className="font-semibold text-[var(--ops-accent)] hover:underline shrink-0"
                  >
                    กรอกอัตโนมัติ
                  </button>
                </div>
              </>
            )}
          </form>
        </div>

        <div className="text-center">
          <Link
            href="/tenant"
            className="text-xs font-medium text-[var(--boutique-ink-muted)] hover:text-[var(--boutique-ink)] hover:underline"
          >
            ← กลับไปดูข้อมูลห้องพักและอัตราค่าน้ำ-ไฟ (ไม่ต้องเข้าสู่ระบบ)
          </Link>
        </div>
      </div>
    </div>
  );
}
