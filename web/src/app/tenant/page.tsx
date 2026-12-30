"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Droplets,
  FileCheck2,
  Lock,
  LogIn,
  LogOut,
  Printer,
  QrCode,
  Receipt,
  ShieldCheck,
  Upload,
  Zap,
} from "lucide-react";
import {
  api,
  type Invoice,
  type PublicRoom,
  type TenantPortalData,
  type UtilityTariff,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDecimal, formatTHB, formatTimestamp } from "@/lib/format";
import { compressSlipImage } from "@/lib/image-compress";
import { InvoiceReceiptModal } from "@/components/InvoiceReceiptModal";

const floorAmbience: Record<
  number,
  { title: string; image: string; accent: string }
> = {
  1: {
    title: "Garden Courtyard Wing",
    image: "/images/room-floor-1.webp",
    accent: "ชั้น 1 • ใกล้สวนและพื้นที่ส่วนกลาง",
  },
  2: {
    title: "Terrace Breeze Wing",
    image: "/images/room-floor-2.webp",
    accent: "ชั้น 2 • ระเบียงโปร่ง รับแสงธรรมชาติ",
  },
  3: {
    title: "Skyline Quiet Wing",
    image: "/images/room-floor-3.webp",
    accent: "ชั้น 3 • เงียบสงบ พื้นที่กว้างพิเศษ",
  },
};

export default function TenantPortalPage() {
  const router = useRouter();
  const { user, ready, logout } = useAuth();

  const [publicRooms, setPublicRooms] = useState<PublicRoom[]>([]);
  const [publicTariffs, setPublicTariffs] = useState<UtilityTariff[]>([]);
  const [tenantData, setTenantData] = useState<TenantPortalData | null>(null);
  const [receiptInvoice, setReceiptInvoice] = useState<Invoice | null>(null);
  const [uploadingSlip, setUploadingSlip] = useState(false);
  const [slipNotice, setSlipNotice] = useState<string | null>(null);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [loadingBills, setLoadingBills] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Public room catalog + active tariffs (contains ZERO tenant PII)
  useEffect(() => {
    let active = true;
    Promise.all([api.listPublicRooms(), api.listPublicTariffs()])
      .then(([roomList, tariffList]) => {
        if (!active) return;
        setPublicRooms(roomList);
        setPublicTariffs(tariffList);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : "โหลดข้อมูลห้องพักไม่สำเร็จ");
        }
      })
      .finally(() => {
        if (active) setLoadingRooms(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Private tenant bills: ONLY loaded when authenticated as TENANT
  useEffect(() => {
    if (!ready) return;
    if (!user || user.role !== "TENANT") {
      Promise.resolve().then(() => setTenantData(null));
      return;
    }

    let active = true;
    Promise.resolve().then(() => {
      if (active) setLoadingBills(true);
    });

    api
      .getTenantMe()
      .then((data) => {
        if (active) {
          setTenantData(data);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : "โหลดข้อมูลบิลของคุณไม่สำเร็จ");
        }
      })
      .finally(() => {
        if (active) setLoadingBills(false);
      });

    return () => {
      active = false;
    };
  }, [ready, user]);

  async function handleLogout() {
    await logout();
    setTenantData(null);
    router.replace("/login");
  }

  async function handleSlipFileChange(
    invoiceId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setUploadingSlip(true);
    setError(null);
    setSlipNotice(null);
    try {
      const dataUrl = await compressSlipImage(file);
      await api.submitTenantSlip(invoiceId, dataUrl);
      const refreshed = await api.getTenantMe();
      setTenantData(refreshed);
      setSlipNotice("ส่งสลิปโอนเงินเรียบร้อยแล้ว รอเจ้าของหอพักตรวจสอบและยืนยัน");
    } catch (err) {
      setError(err instanceof Error ? err.message : "ส่งสลิปโอนเงินไม่สำเร็จ");
    } finally {
      setUploadingSlip(false);
    }
  }

  const vacantRooms = publicRooms.filter((r) => r.status === "VACANT");
  const waterTariff = publicTariffs.find((t) => t.utility_type === "WATER");
  const electricTariff = publicTariffs.find((t) => t.utility_type === "ELECTRIC");
  const myInvoices = tenantData?.invoices ?? [];
  const latestInvoice = myInvoices[0] ?? null;

  return (
    <div className="min-h-screen flex flex-col">
      {/* Boutique Tenant / Public Navigation (Strict Role Separation — no Owner links for Tenants) */}
      <header className="sticky top-0 z-30 bg-[var(--boutique-canvas)] border-b border-[var(--boutique-border)]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Image
              src="/images/logo-residence.webp"
              alt="Baan Sukjai Residence Logo"
              width={36}
              height={36}
              className="h-9 w-9 rounded-full object-cover border border-[var(--boutique-border)] shrink-0"
            />
            <div className="leading-tight min-w-0">
              <div className="font-display-serif font-semibold text-base text-[var(--boutique-ink)] truncate">
                Baan Sukjai Residence
              </div>
              <div className="text-[11px] text-[var(--boutique-ink-muted)] truncate">
                บ้านสุขใจ เรสซิเดนซ์ • Tenant Portal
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

            {user?.role === "TENANT" ? (
              <div className="flex items-center gap-2">
                <span className="hidden md:inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-[var(--boutique-sand)] text-[var(--boutique-ink)]">
                  ห้อง {user.room_number} • {user.display_name}
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs sm:text-sm font-semibold border border-[var(--boutique-border)] bg-[var(--boutique-surface)] text-[var(--boutique-ink)] hover:bg-rose-50 hover:text-rose-800 hover:border-rose-200 transition-colors"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>ออกจากระบบ</span>
                </button>
              </div>
            ) : (
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs sm:text-sm font-semibold bg-[var(--boutique-terracotta)] hover:bg-[var(--boutique-terracotta-hover)] text-white transition-colors"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>เข้าสู่ระบบ</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Asymmetric Hero + Private Tenant Statement Panel */}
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
                ผู้เช่าสามารถเข้าสู่ระบบด้วยเลขห้องและเบอร์โทรศัพท์เพื่อตรวจสอบยอดค่าเช่า
                ค่าส่วนกลาง และบิลค่าน้ำ-ไฟของห้องตนเองได้อย่างเป็นส่วนตัว
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <a
                  href="#rooms-showcase"
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-full text-sm font-semibold bg-[var(--boutique-terracotta)] hover:bg-[var(--boutique-terracotta-hover)] text-white transition-colors"
                >
                  <span>ชมห้องพักทั้งหมด ({publicRooms.length})</span>
                  <ArrowRight className="h-4 w-4" />
                </a>
                <a
                  href="#utility-rates"
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-full text-sm font-semibold border border-[var(--boutique-border)] bg-[var(--boutique-surface)] text-[var(--boutique-ink)] hover:bg-[var(--boutique-sand)] transition-colors"
                >
                  ดูอัตราค่าน้ำ-ค่าไฟ
                </a>
              </div>

              {/* Editorial Courtyard Photo Preview */}
              <div className="relative aspect-[16/9] w-full rounded-2xl overflow-hidden border border-[var(--boutique-border)] mt-4">
                <Image
                  src="/images/hero-residence.webp"
                  alt="บรรยากาศส่วนกลาง บ้านสุขใจ เรสซิเดนซ์"
                  fill
                  priority
                  sizes="(max-width: 1024px) 100vw, 55vw"
                  className="object-cover"
                />
              </div>
            </div>

            {/* Right Panel: Strict Tenant-Only Personal Bill */}
            <div
              className="lg:col-span-5 animate-reveal"
              style={{ ["--stagger" as string]: 2 }}
            >
              <div className="rounded-2xl bg-[var(--boutique-surface)] border border-[var(--boutique-border)] p-5 sm:p-6 shadow-xs space-y-5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Receipt className="h-5 w-5 text-[var(--boutique-terracotta)]" />
                    <h2 className="text-base font-semibold text-[var(--boutique-ink)]">
                      บิลรายเดือนของฉัน (My Statement)
                    </h2>
                  </div>
                  {user?.role === "TENANT" && (
                    <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-[var(--boutique-sand)] text-[var(--boutique-ink)]">
                      ห้อง {user.room_number}
                    </span>
                  )}
                </div>

                {error && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                    {error}
                  </div>
                )}

                {user?.role !== "TENANT" ? (
                  <div className="py-5 space-y-4 text-center">
                    <div className="h-12 w-12 rounded-2xl bg-[var(--boutique-sand)] text-[var(--boutique-ink)] flex items-center justify-center mx-auto">
                      <Lock className="h-5 w-5" />
                    </div>
                    <div className="space-y-1">
                      <div className="text-sm font-semibold text-[var(--boutique-ink)]">
                        ข้อมูลบิลสงวนสิทธิ์เฉพาะเจ้าของห้อง
                      </div>
                      <p className="text-xs text-[var(--boutique-ink-muted)] max-w-xs mx-auto">
                        กรุณาเข้าสู่ระบบผู้เช่าด้วยเลขห้องและเบอร์โทรศัพท์ที่ลงทะเบียนไว้เพื่อดูบิลและประวัติการชำระเงินของคุณ
                      </p>
                    </div>
                    <Link
                      href="/login"
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-[var(--boutique-terracotta)] hover:bg-[var(--boutique-terracotta-hover)] text-white transition-colors w-full"
                    >
                      <LogIn className="h-4 w-4" />
                      เข้าสู่ระบบผู้เช่าเพื่อดูบิลของฉัน
                    </Link>
                  </div>
                ) : loadingBills ? (
                  <div className="space-y-3 animate-pulse py-4">
                    <div className="h-4 w-36 bg-[var(--boutique-sand)] rounded" />
                    <div className="h-28 bg-[var(--boutique-sand)] rounded-xl" />
                  </div>
                ) : latestInvoice ? (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between border-b border-[var(--boutique-border)] pb-3">
                      <div>
                        <div className="text-xs text-[var(--boutique-ink-muted)]">
                          ผู้เช่า: {tenantData?.room.tenant_name} • รอบบิล {latestInvoice.billing_period}
                        </div>
                        <div className="text-sm font-semibold font-mono text-[var(--boutique-ink)]">
                          {latestInvoice.invoice_code}
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${
                          latestInvoice.status === "PAID"
                            ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                            : latestInvoice.status === "PENDING_VERIFY"
                              ? "bg-blue-50 text-blue-800 border border-blue-200"
                              : "bg-amber-50 text-amber-900 border border-amber-200"
                        }`}
                      >
                        {latestInvoice.status === "PAID" ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : latestInvoice.status === "PENDING_VERIFY" ? (
                          <FileCheck2 className="h-3.5 w-3.5" />
                        ) : (
                          <Clock className="h-3.5 w-3.5" />
                        )}
                        {latestInvoice.status === "PAID"
                          ? "ชำระแล้ว"
                          : latestInvoice.status === "PENDING_VERIFY"
                            ? "รอตรวจสลิป"
                            : "รอชำระเงิน"}
                      </span>
                    </div>

                    {slipNotice && (
                      <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-medium">
                        {slipNotice}
                      </div>
                    )}

                    {latestInvoice.slip_reject_reason && (
                      <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-start gap-2">
                        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
                        <div>
                          <div className="font-semibold">สลิปครั้งก่อนไม่ผ่านการตรวจสอบ:</div>
                          <div className="mt-0.5">{latestInvoice.slip_reject_reason}</div>
                        </div>
                      </div>
                    )}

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

                    <div className="space-y-2.5">
                      <button
                        type="button"
                        onClick={() => setReceiptInvoice(latestInvoice)}
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-[var(--boutique-terracotta)] hover:bg-[var(--boutique-terracotta-hover)] text-white transition-colors"
                      >
                        {latestInvoice.status === "PAID" ? (
                          <>
                            <Printer className="h-4 w-4" />
                            ดู / พิมพ์ใบเสร็จรับเงิน (PDF)
                          </>
                        ) : (
                          <>
                            <QrCode className="h-4 w-4" />
                            สแกนจ่าย PromptPay / พิมพ์ใบแจ้งหนี้
                          </>
                        )}
                      </button>

                      {(latestInvoice.status === "UNPAID" ||
                        latestInvoice.status === "OVERDUE") && (
                        <label
                          className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border border-[var(--boutique-border)] bg-[var(--boutique-canvas)] hover:bg-[var(--boutique-sand)] text-[var(--boutique-ink)] transition-colors cursor-pointer ${
                            uploadingSlip ? "opacity-50 pointer-events-none" : ""
                          }`}
                        >
                          <Upload className="h-4 w-4" />
                          <span>
                            {uploadingSlip
                              ? "กำลังอัปโหลดสลิป..."
                              : "แนบสลิปโอนเงินเพื่อยืนยันการชำระ"}
                          </span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            className="sr-only"
                            disabled={uploadingSlip}
                            onChange={(e) =>
                              void handleSlipFileChange(latestInvoice.id, e)
                            }
                          />
                        </label>
                      )}

                      {latestInvoice.status === "PENDING_VERIFY" && (
                        <div className="rounded-xl bg-blue-50/80 border border-blue-200 p-3 flex items-center gap-3">
                          {latestInvoice.payment_slip_data && (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              src={latestInvoice.payment_slip_data}
                              alt="สลิปโอนเงินที่แนบไว้"
                              className="h-12 w-12 rounded-lg object-cover border border-blue-200 shrink-0"
                            />
                          )}
                          <div className="text-xs text-blue-950">
                            <div className="font-semibold">
                              ส่งสลิปแล้ว — รอเจ้าของหอพักตรวจสอบ
                            </div>
                            <div className="text-blue-800/80 tabular-nums mt-0.5">
                              แนบเมื่อ: {formatTimestamp(latestInvoice.slip_submitted_at)}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {myInvoices.length > 1 && (
                      <div className="pt-3 border-t border-[var(--boutique-border)] space-y-2">
                        <div className="text-xs font-semibold text-[var(--boutique-ink-muted)]">
                          ประวัติบิลย้อนหลังของห้อง {user.room_number}
                        </div>
                        <div className="space-y-1.5">
                          {myInvoices.slice(1, 4).map((inv) => (
                            <button
                              key={inv.id}
                              type="button"
                              onClick={() => setReceiptInvoice(inv)}
                              className="w-full flex items-center justify-between text-xs py-2 px-2.5 rounded-lg bg-[var(--boutique-canvas)] hover:bg-[var(--boutique-sand)]/70 transition-colors"
                            >
                              <span className="font-mono text-[var(--boutique-ink)]">
                                {inv.billing_period}
                              </span>
                              <span className="tabular-nums font-semibold">
                                {formatTHB(inv.total_amount)}
                              </span>
                              <span
                                className={`font-semibold ${
                                  inv.status === "PAID"
                                    ? "text-emerald-700"
                                    : "text-amber-700"
                                }`}
                              >
                                {inv.status === "PAID" ? "ใบเสร็จ →" : "สแกนจ่าย →"}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="py-6 text-center text-sm text-[var(--boutique-ink-muted)]">
                    ยังไม่มีใบแจ้งหนี้สำหรับห้อง {user.room_number}
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Public Room Showcase (No Tenant PII exposed) */}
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
                แสดงเฉพาะข้อมูลห้องพักและสถานะว่างเพื่อความเป็นส่วนตัวของผู้พักอาศัยทุกท่าน
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {loadingRooms && publicRooms.length === 0
                ? Array.from({ length: 6 }).map((_, i) => (
                    <div
                      key={i}
                      className="rounded-2xl border border-[var(--boutique-border)] bg-[var(--boutique-canvas)] p-5 h-52 animate-pulse"
                    />
                  ))
                : publicRooms.map((rm, idx) => {
                    const wing = floorAmbience[rm.floor] ?? floorAmbience[1];
                    const isVacant = rm.status === "VACANT";

                    return (
                      <article
                        key={rm.id}
                        className="group boutique-card animate-reveal rounded-2xl border border-[var(--boutique-border)] bg-[var(--boutique-canvas)] overflow-hidden flex flex-col"
                        style={{ ["--stagger" as string]: Math.min(idx, 6) }}
                      >
                        <div className="relative aspect-[16/10] w-full overflow-hidden bg-[var(--boutique-sand)]">
                          <Image
                            src={wing?.image ?? "/images/room-floor-1.webp"}
                            alt={`ห้องพัก ${rm.room_number} — ${wing?.title ?? ""}`}
                            fill
                            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                            className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                          />
                          <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/55 to-transparent" />
                          <div className="absolute top-3 right-3">
                            <span
                              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold shadow-xs ${
                                isVacant
                                  ? "bg-[var(--boutique-sage)] text-white"
                                  : rm.status === "OCCUPIED"
                                    ? "bg-white/95 text-[var(--boutique-ink)]"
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
                          <div className="absolute bottom-3 left-4 text-white">
                            <div className="text-[11px] font-medium text-white/85">
                              {wing?.title}
                            </div>
                            <div className="font-display-serif text-xl font-semibold leading-tight">
                              Room {rm.room_number}
                            </div>
                          </div>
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
                              <span className="text-xs font-semibold text-[var(--boutique-sage)]">
                                ติดต่อสำนักงานหอพัก
                              </span>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
            </div>
          </div>
        </section>

        {/* Transparent Live Utility Rates */}
        <section
          id="utility-rates"
          className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="rounded-2xl border border-[var(--boutique-border)] bg-[var(--boutique-surface)] p-6 space-y-3">
              <div className="flex items-center gap-2 text-sky-800 font-semibold text-sm">
                <Droplets className="h-4 w-4" />
                <span>
                  อัตราค่าน้ำประปา (Water Tariff — {waterTariff?.calc_mode ?? "FLAT"})
                </span>
              </div>
              {waterTariff?.calc_mode === "TIERED" && waterTariff.rate_config.tiers ? (
                <div className="grid grid-cols-3 gap-2 pt-1 tabular-nums">
                  {waterTariff.rate_config.tiers.map((tier, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl bg-[var(--boutique-canvas)] p-3 border border-[var(--boutique-border)]"
                    >
                      <div className="text-[11px] text-[var(--boutique-ink-muted)]">
                        {tier.up_to ? `≤ ${tier.up_to} หน่วย` : "ส่วนเกิน"}
                      </div>
                      <div className="text-base font-bold text-[var(--boutique-ink)] mt-0.5">
                        {formatTHB(tier.rate)}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-2xl font-bold tabular-nums text-[var(--boutique-ink)]">
                  {formatTHB(waterTariff?.rate_config.unit_rate ?? "18.00")}{" "}
                  <span className="text-sm font-normal text-[var(--boutique-ink-muted)]">
                    / หน่วย
                  </span>
                </div>
              )}
              <p className="text-sm text-[var(--boutique-ink-muted)] tabular-nums">
                คิดตามหน่วยมิเตอร์จริง ขั้นต่ำ{" "}
                {formatTHB(waterTariff?.rate_config.minimum_charge ?? "100.00")} ต่อเดือน
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--boutique-border)] bg-[var(--boutique-surface)] p-6 space-y-3">
              <div className="flex items-center gap-2 text-amber-800 font-semibold text-sm">
                <Zap className="h-4 w-4" />
                <span>
                  อัตราค่าไฟฟ้า (Electric Tariff — {electricTariff?.calc_mode ?? "TIERED"})
                </span>
              </div>
              {electricTariff?.calc_mode === "FLAT" ? (
                <div className="text-2xl font-bold tabular-nums text-[var(--boutique-ink)]">
                  {formatTHB(electricTariff.rate_config.unit_rate ?? "7.00")}{" "}
                  <span className="text-sm font-normal text-[var(--boutique-ink-muted)]">
                    / หน่วย
                  </span>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2 pt-1 tabular-nums">
                  {(
                    electricTariff?.rate_config.tiers ?? [
                      { up_to: "150", rate: "7.00" },
                      { up_to: "400", rate: "8.00" },
                      { up_to: null, rate: "9.00" },
                    ]
                  ).map((tier, idx, arr) => {
                    const prev = idx > 0 ? arr[idx - 1]?.up_to : null;
                    const label = tier.up_to
                      ? prev
                        ? `${Number(prev) + 1}–${tier.up_to} หน่วย`
                        : `0–${tier.up_to} หน่วย`
                      : prev
                        ? `${Number(prev) + 1}+ หน่วย`
                        : "ทุกหน่วย";
                    return (
                      <div
                        key={idx}
                        className="rounded-xl bg-[var(--boutique-canvas)] p-3 border border-[var(--boutique-border)]"
                      >
                        <div className="text-[11px] text-[var(--boutique-ink-muted)]">
                          {label}
                        </div>
                        <div className="text-base font-bold text-[var(--boutique-ink)] mt-0.5">
                          {formatTHB(tier.rate)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </section>
      </main>

      <InvoiceReceiptModal
        invoice={receiptInvoice}
        onClose={() => setReceiptInvoice(null)}
      />

      <footer className="border-t border-[var(--boutique-border)] py-6 text-xs text-[var(--boutique-ink-muted)]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[var(--boutique-sage)]" />
            <span>Baan Sukjai Residence • ระบบแยกสิทธิ์ผู้เช่าและเจ้าของหอพัก</span>
          </div>
          {!user && (
            <Link href="/login" className="font-semibold text-[var(--boutique-ink)] hover:underline">
              เข้าสู่ระบบ (ผู้เช่า / เจ้าของหอพัก) →
            </Link>
          )}
        </div>
      </footer>
    </div>
  );
}
