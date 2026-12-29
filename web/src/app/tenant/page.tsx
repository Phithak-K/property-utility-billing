"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Droplets,
  Receipt,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { api, type Invoice, type Room } from "@/lib/api";
import { formatDecimal, formatTHB } from "@/lib/format";

const floorAmbience: Record<number, { title: string; tone: string; accent: string }> = {
  1: {
    title: "Garden Courtyard Wing",
    tone: "bg-[oklch(94%_0.025_145)] text-[oklch(32%_0.07_150)]",
    accent: "ชั้น 1 • ใกล้สวนและพื้นที่ส่วนกลาง",
  },
  2: {
    title: "Terrace Breeze Wing",
    tone: "bg-[oklch(94%_0.026_72)] text-[oklch(36%_0.07_52)]",
    accent: "ชั้น 2 • ระเบียงโปร่ง รับแสงธรรมชาติ",
  },
  3: {
    title: "Skyline Quiet Wing",
    tone: "bg-[oklch(93.5%_0.02_235)] text-[oklch(33%_0.07_245)]",
    accent: "ชั้น 3 • เงียบสงบ พื้นที่กว้างพิเศษ",
  },
};

export default function TenantPortalPage() {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [selectedRoomNumber, setSelectedRoomNumber] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([api.listRooms(), api.listInvoices()])
      .then(([roomList, invList]) => {
        if (!active) return;
        setRooms(roomList);
        setInvoices(invList);
        const firstOccupied = roomList.find((r) => r.status === "OCCUPIED");
        if (firstOccupied) {
          setSelectedRoomNumber(firstOccupied.room_number);
        }
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "ไม่สามารถโหลดข้อมูลได้ในขณะนี้");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const occupiedRooms = rooms.filter((r) => r.status === "OCCUPIED");
  const vacantRooms = rooms.filter((r) => r.status === "VACANT");

  const roomInvoices = invoices.filter(
    (inv) => inv.room_number === selectedRoomNumber && inv.status !== "VOID"
  );
  const latestInvoice = roomInvoices[0] ?? null;

  return (
    <div className="min-h-screen flex flex-col">
      {/* Boutique Public Navigation */}
      <header className="sticky top-0 z-30 bg-[var(--boutique-canvas)] border-b border-[var(--boutique-border)]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-full bg-[var(--boutique-terracotta)] text-white flex items-center justify-center font-display-serif font-semibold text-base shrink-0">
              B
            </div>
            <div className="leading-tight min-w-0">
              <div className="font-display-serif font-semibold text-base text-[var(--boutique-ink)] truncate">
                Baan Sukjai Residence
              </div>
              <div className="text-[11px] text-[var(--boutique-ink-muted)] truncate">
                บ้านสุขใจ เรสซิเดนซ์ • Tenant & Living Portal
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <a
              href="#rooms-showcase"
              className="hidden sm:inline-block text-sm font-medium text-[var(--boutique-ink-muted)] hover:text-[var(--boutique-ink)] transition-colors"
            >
              ห้องพัก
            </a>
            <a
              href="#utility-rates"
              className="hidden sm:inline-block text-sm font-medium text-[var(--boutique-ink-muted)] hover:text-[var(--boutique-ink)] transition-colors"
            >
              อัตราค่าน้ำ-ไฟ
            </a>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs sm:text-sm font-semibold bg-[var(--boutique-ink)] text-[var(--boutique-surface)] hover:opacity-90 transition-opacity"
            >
              <span>Owner Workspace</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Asymmetric Hero + Live Tenant Statement Lookup */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-14 sm:pt-16 sm:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
            {/* Left Editorial Intro */}
            <div
              className="lg:col-span-7 space-y-6 animate-reveal"
              style={{ ["--stagger" as string]: 0 }}
            >
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--boutique-sand)] text-xs font-semibold text-[var(--boutique-ink)]">
                <span className="h-2 w-2 rounded-full bg-[var(--boutique-sage)]" />
                {vacantRooms.length > 0
                  ? `พร้อมเข้าอยู่ ${vacantRooms.length} ห้องในเดือนนี้`
                  : "เปิดให้ตรวจสอบบิลและลงชื่อรอห้องว่าง"}
              </div>

              <h1
                className="font-display-serif font-semibold tracking-tight text-[var(--boutique-ink)] leading-[1.15]"
                style={{ fontSize: "clamp(2rem, 4vw, 3.25rem)" }}
              >
                ที่พักอาศัยโปร่งสบาย
                <br />
                พร้อมบิลค่าน้ำ-ไฟที่โปร่งใสทุกสตางค์
              </h1>

              <p className="text-base sm:text-lg text-[var(--boutique-ink-muted)] max-w-[56ch] leading-relaxed">
                ตรวจสอบยอดค่าเช่า ค่าส่วนกลาง และหน่วยมิเตอร์น้ำ-ไฟรายเดือนได้ด้วยตนเอง
                คำนวณแม่นยำตามอัตราขั้นบันไดจริง ไม่มีค่าธรรมเนียมแอบแฝง
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <a
                  href="#rooms-showcase"
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-full text-sm font-semibold bg-[var(--boutique-terracotta)] hover:bg-[var(--boutique-terracotta-hover)] text-white transition-colors"
                >
                  <span>ชมห้องพักทั้งหมด ({rooms.length})</span>
                  <ArrowRight className="h-4 w-4" />
                </a>
                <a
                  href="#utility-rates"
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-full text-sm font-semibold border border-[var(--boutique-border)] bg-[var(--boutique-surface)] text-[var(--boutique-ink)] hover:bg-[var(--boutique-sand)] transition-colors"
                >
                  ดูอัตราค่าน้ำ-ค่าไฟ
                </a>
              </div>

              <div className="pt-4 grid grid-cols-3 gap-4 max-w-md border-t border-[var(--boutique-border)]">
                <div>
                  <div className="text-xl sm:text-2xl font-semibold tabular-nums text-[var(--boutique-ink)]">
                    {rooms.length || 12}
                  </div>
                  <div className="text-xs text-[var(--boutique-ink-muted)]">ห้องพัก 3 ชั้น</div>
                </div>
                <div>
                  <div className="text-xl sm:text-2xl font-semibold tabular-nums text-[var(--boutique-ink)]">
                    24–36
                  </div>
                  <div className="text-xs text-[var(--boutique-ink-muted)]">ตร.ม. กว้างขวาง</div>
                </div>
                <div>
                  <div className="text-xl sm:text-2xl font-semibold tabular-nums text-[var(--boutique-sage)]">
                    100%
                  </div>
                  <div className="text-xs text-[var(--boutique-ink-muted)]">มิเตอร์ตรวจสอบได้</div>
                </div>
              </div>
            </div>

            {/* Right Interactive Tenant Statement Card */}
            <div
              className="lg:col-span-5 animate-reveal"
              style={{ ["--stagger" as string]: 2 }}
            >
              <div className="rounded-2xl bg-[var(--boutique-surface)] border border-[var(--boutique-border)] p-5 sm:p-6 shadow-xs space-y-5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Receipt className="h-5 w-5 text-[var(--boutique-terracotta)]" />
                    <h2 className="text-base font-semibold text-[var(--boutique-ink)]">
                      ตรวจสอบบิลรายเดือน (Tenant Bill)
                    </h2>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="tenant-room-select"
                    className="block text-xs font-semibold text-[var(--boutique-ink-muted)] mb-1.5"
                  >
                    เลือกเลขห้องพักของคุณ
                  </label>
                  <select
                    id="tenant-room-select"
                    value={selectedRoomNumber}
                    onChange={(e) => setSelectedRoomNumber(e.target.value)}
                    disabled={loading || occupiedRooms.length === 0}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--boutique-border)] bg-[var(--boutique-canvas)] text-sm font-medium text-[var(--boutique-ink)]"
                  >
                    {occupiedRooms.length === 0 && (
                      <option value="">กำลังโหลดรายชื่อห้อง...</option>
                    )}
                    {occupiedRooms.map((r) => (
                      <option key={r.id} value={r.room_number}>
                        ห้อง {r.room_number} (ชั้น {r.floor}) — {r.tenant_name}
                      </option>
                    ))}
                  </select>
                </div>

                {error && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                    {error}
                  </div>
                )}

                {loading ? (
                  <div className="space-y-3 animate-pulse py-4">
                    <div className="h-4 w-36 bg-[var(--boutique-sand)] rounded" />
                    <div className="h-24 bg-[var(--boutique-sand)] rounded-xl" />
                  </div>
                ) : latestInvoice ? (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between border-b border-[var(--boutique-border)] pb-3">
                      <div>
                        <div className="text-xs text-[var(--boutique-ink-muted)]">
                          รอบบิล {latestInvoice.billing_period}
                        </div>
                        <div className="text-sm font-semibold font-mono text-[var(--boutique-ink)]">
                          {latestInvoice.invoice_code}
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${
                          latestInvoice.status === "PAID"
                            ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                            : "bg-amber-50 text-amber-900 border border-amber-200"
                        }`}
                      >
                        {latestInvoice.status === "PAID" ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : (
                          <Clock className="h-3.5 w-3.5" />
                        )}
                        {latestInvoice.status === "PAID" ? "ชำระแล้ว" : "รอชำระเงิน"}
                      </span>
                    </div>

                    <dl className="space-y-2 text-sm">
                      <div className="flex justify-between">
                        <dt className="text-[var(--boutique-ink-muted)]">ค่าเช่าห้อง</dt>
                        <dd className="tabular-nums font-medium">
                          {formatTHB(latestInvoice.rent_amount)}
                        </dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-[var(--boutique-ink-muted)]">ค่าส่วนกลาง</dt>
                        <dd className="tabular-nums font-medium">
                          {formatTHB(latestInvoice.common_fee_amount)}
                        </dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-[var(--boutique-ink-muted)]">ค่าน้ำประปา</dt>
                        <dd className="tabular-nums font-medium">
                          {formatTHB(latestInvoice.water_amount)}
                        </dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-[var(--boutique-ink-muted)]">ค่าไฟฟ้า</dt>
                        <dd className="tabular-nums font-medium">
                          {formatTHB(latestInvoice.electric_amount)}
                        </dd>
                      </div>
                    </dl>

                    <div className="pt-3 border-t border-[var(--boutique-border)] flex items-baseline justify-between">
                      <div>
                        <div className="text-xs font-semibold text-[var(--boutique-ink-muted)]">
                          ยอดสุทธิที่ต้องชำระ
                        </div>
                        <div className="text-[11px] text-[var(--boutique-ink-muted)] tabular-nums">
                          ครบกำหนด {latestInvoice.due_date}
                        </div>
                      </div>
                      <div className="text-2xl font-bold tabular-nums text-[var(--boutique-ink)]">
                        {formatTHB(latestInvoice.total_amount)}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="py-6 text-center text-sm text-[var(--boutique-ink-muted)]">
                    ยังไม่มีใบแจ้งหนี้สำหรับห้องนี้
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Boutique Room Showcase */}
        <section
          id="rooms-showcase"
          className="border-t border-[var(--boutique-border)] bg-[var(--boutique-surface)] py-14 sm:py-20"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-[var(--boutique-terracotta)]">
                  Room Collection
                </div>
                <h2 className="font-display-serif text-2xl sm:text-3xl font-semibold text-[var(--boutique-ink)] mt-1">
                  ห้องพักและอัตราค่าเช่า
                </h2>
              </div>
              <p className="text-sm text-[var(--boutique-ink-muted)] max-w-md">
                ทุกห้องคำนวณค่าส่วนกลางตามพื้นที่จริง พร้อมระบบจดมิเตอร์รายเดือนที่ตรวจสอบย้อนหลังได้
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {loading && rooms.length === 0
                ? Array.from({ length: 6 }).map((_, i) => (
                    <div
                      key={i}
                      className="rounded-2xl border border-[var(--boutique-border)] bg-[var(--boutique-canvas)] p-5 h-52 animate-pulse"
                    />
                  ))
                : rooms.map((rm, idx) => {
                    const wing = floorAmbience[rm.floor] ?? floorAmbience[1];
                    const isVacant = rm.status === "VACANT";

                    return (
                      <article
                        key={rm.id}
                        className="boutique-card animate-reveal rounded-2xl border border-[var(--boutique-border)] bg-[var(--boutique-canvas)] overflow-hidden flex flex-col"
                        style={{ ["--stagger" as string]: Math.min(idx, 6) }}
                      >
                        <div className={`px-5 py-4 ${wing?.tone ?? ""} flex items-center justify-between`}>
                          <div>
                            <div className="text-xs font-semibold opacity-85">
                              {wing?.title}
                            </div>
                            <div className="font-display-serif text-xl font-semibold mt-0.5">
                              Room {rm.room_number}
                            </div>
                          </div>
                          <span
                            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                              isVacant
                                ? "bg-[var(--boutique-sage)] text-white"
                                : rm.status === "OCCUPIED"
                                  ? "bg-white/80 text-[var(--boutique-ink)]"
                                  : "bg-amber-100 text-amber-900"
                            }`}
                          >
                            {isVacant
                              ? "ว่างพร้อมเข้าอยู่"
                              : rm.status === "OCCUPIED"
                                ? "มีผู้เช่าแล้ว"
                                : "กำลังปรับปรุง"}
                          </span>
                        </div>

                        <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                          <div className="space-y-1.5">
                            <div className="text-xs text-[var(--boutique-ink-muted)] flex items-center gap-1.5">
                              <Building2 className="h-3.5 w-3.5" />
                              <span>{wing?.accent}</span>
                            </div>
                            <div className="text-sm text-[var(--boutique-ink)] tabular-nums">
                              พื้นที่ใช้สอย <strong>{formatDecimal(rm.area_sqm)} ตร.ม.</strong> • ส่วนกลาง{" "}
                              {formatTHB(rm.common_fee_total)}/เดือน
                            </div>
                          </div>

                          <div className="pt-3 border-t border-[var(--boutique-border)] flex items-baseline justify-between">
                            <div>
                              <span className="text-lg font-bold tabular-nums text-[var(--boutique-ink)]">
                                {formatTHB(rm.base_rent)}
                              </span>
                              <span className="text-xs text-[var(--boutique-ink-muted)]"> / เดือน</span>
                            </div>
                            {isVacant && (
                              <Link
                                href="/rooms"
                                className="text-xs font-semibold text-[var(--boutique-terracotta)] hover:underline inline-flex items-center gap-1"
                              >
                                จัดการจอง <ArrowRight className="h-3 w-3" />
                              </Link>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
            </div>
          </div>
        </section>

        {/* Transparent Utility Rates */}
        <section
          id="utility-rates"
          className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="rounded-2xl border border-[var(--boutique-border)] bg-[var(--boutique-surface)] p-6 space-y-3">
              <div className="flex items-center gap-2 text-sky-800 font-semibold text-sm">
                <Droplets className="h-4 w-4" />
                <span>อัตราค่าน้ำประปา (Water Tariff — Flat Rate)</span>
              </div>
              <div className="text-2xl font-bold tabular-nums text-[var(--boutique-ink)]">
                ฿18.00 <span className="text-sm font-normal text-[var(--boutique-ink-muted)]">/ หน่วย</span>
              </div>
              <p className="text-sm text-[var(--boutique-ink-muted)]">
                คิดตามหน่วยมิเตอร์จริง ขั้นต่ำ ฿100.00 ต่อเดือน
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--boutique-border)] bg-[var(--boutique-surface)] p-6 space-y-3">
              <div className="flex items-center gap-2 text-amber-800 font-semibold text-sm">
                <Zap className="h-4 w-4" />
                <span>อัตราค่าไฟฟ้า (Electric Tariff — Tiered)</span>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-1 tabular-nums">
                <div className="rounded-xl bg-[var(--boutique-canvas)] p-3 border border-[var(--boutique-border)]">
                  <div className="text-[11px] text-[var(--boutique-ink-muted)]">0–150 หน่วย</div>
                  <div className="text-base font-bold text-[var(--boutique-ink)] mt-0.5">฿7.00</div>
                </div>
                <div className="rounded-xl bg-[var(--boutique-canvas)] p-3 border border-[var(--boutique-border)]">
                  <div className="text-[11px] text-[var(--boutique-ink-muted)]">151–400 หน่วย</div>
                  <div className="text-base font-bold text-[var(--boutique-ink)] mt-0.5">฿8.00</div>
                </div>
                <div className="rounded-xl bg-[var(--boutique-canvas)] p-3 border border-[var(--boutique-border)]">
                  <div className="text-[11px] text-[var(--boutique-ink-muted)]">401+ หน่วย</div>
                  <div className="text-base font-bold text-[var(--boutique-ink)] mt-0.5">฿9.00</div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--boutique-border)] py-6 text-xs text-[var(--boutique-ink-muted)]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[var(--boutique-sage)]" />
            <span>Baan Sukjai Residence • Powered by Dorm Billing Engine</span>
          </div>
          <Link href="/" className="font-semibold text-[var(--boutique-ink)] hover:underline">
            เข้าสู่ระบบผู้ดูแล (Owner Operations) →
          </Link>
        </div>
      </footer>
    </div>
  );
}
