"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Ban,
  Bell,
  CheckCircle2,
  ClockAlert,
  Download,
  FileCheck2,
  Play,
  Printer,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import {
  api,
  type BillingRunResult,
  type Invoice,
  type InvoiceStatus,
} from "@/lib/api";
import { InvoiceReceiptModal } from "@/components/InvoiceReceiptModal";
import { currentBillingPeriod, formatTHB, formatTimestamp } from "@/lib/format";

const invoiceStatusBadge: Record<InvoiceStatus, string> = {
  PAID: "bg-emerald-50 text-emerald-800 border-emerald-200",
  PENDING_VERIFY: "bg-blue-50 text-blue-800 border-blue-200",
  UNPAID: "bg-amber-50 text-amber-800 border-amber-200",
  OVERDUE: "bg-rose-50 text-rose-800 border-rose-200",
  VOID: "bg-slate-100 text-slate-500 border-slate-300 line-through",
};

export default function InvoicesPage() {
  const [period, setPeriod] = useState<string>(currentBillingPeriod);
  const [statusFilter, setStatusFilter] = useState<"ALL" | InvoiceStatus>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [checkingOverdue, setCheckingOverdue] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmVoid, setConfirmVoid] = useState<Invoice | null>(null);
  const [verifySlipInvoice, setVerifySlipInvoice] = useState<Invoice | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [receiptInvoice, setReceiptInvoice] = useState<Invoice | null>(null);
  const [runResult, setRunResult] = useState<BillingRunResult | null>(null);
  const [notifyFeedback, setNotifyFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refreshInvoices = useCallback(async (targetPeriod: string) => {
    setLoading(true);
    setError(null);
    try {
      const list = await api.listInvoices(targetPeriod);
      setInvoices(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "โหลดใบแจ้งหนี้ไม่สำเร็จ");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    api
      .listInvoices(period)
      .then((list) => {
        if (!active) return;
        setInvoices(list);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "โหลดใบแจ้งหนี้ไม่สำเร็จ");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [period]);

  async function handleGenerateBills() {
    setGenerating(true);
    setError(null);
    try {
      const res = await api.generateInvoices(period, "admin-ui");
      setRunResult(res);
      await refreshInvoices(period);
    } catch (err) {
      setError(err instanceof Error ? err.message : "ออกบิลรายเดือนไม่สำเร็จ");
    } finally {
      setGenerating(false);
    }
  }

  async function handleCheckOverdue() {
    setCheckingOverdue(true);
    setError(null);
    setNotifyFeedback(null);
    try {
      const res = await api.processOverdueInvoices();
      setNotifyFeedback(
        res.updated_count > 0
          ? `ตรวจพบบิลเกินกำหนด ${res.updated_count} รายการ — เปลี่ยนเป็น OVERDUE และบวกค่าปรับรวม ${formatTHB(res.total_late_fees)} แล้ว`
          : `ตรวจสอบ ณ วันที่ ${res.checked_date}: ยังไม่มีบิลค้างชำระที่เกินกำหนด`
      );
      await refreshInvoices(period);
    } catch (err) {
      setError(err instanceof Error ? err.message : "ตรวจสอบบิลเลยกำหนดไม่สำเร็จ");
    } finally {
      setCheckingOverdue(false);
    }
  }

  async function handleMarkPaid(id: string) {
    setBusyId(id);
    setError(null);
    try {
      await api.markInvoicePaid(id);
      setVerifySlipInvoice(null);
      await refreshInvoices(period);
    } catch (err) {
      setError(err instanceof Error ? err.message : "อัปเดตสถานะชำระเงินไม่สำเร็จ");
    } finally {
      setBusyId(null);
    }
  }

  async function handleRejectSlip() {
    if (!verifySlipInvoice) return;
    const id = verifySlipInvoice.id;
    setBusyId(id);
    setError(null);
    try {
      await api.rejectInvoiceSlip(
        id,
        rejectReason.trim() || "สลิปไม่ถูกต้องหรือไม่ชัดเจน กรุณาแนบใหม่อีกครั้ง"
      );
      setVerifySlipInvoice(null);
      setRejectReason("");
      setNotifyFeedback(`ปฏิเสธสลิปบิล ${verifySlipInvoice.invoice_code} แล้ว — ผู้เช่าสามารถแนบใหม่ได้`);
      await refreshInvoices(period);
    } catch (err) {
      setError(err instanceof Error ? err.message : "ปฏิเสธสลิปไม่สำเร็จ");
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmVoid() {
    if (!confirmVoid) return;
    const id = confirmVoid.id;
    setBusyId(id);
    setError(null);
    try {
      await api.voidInvoice(id);
      setConfirmVoid(null);
      await refreshInvoices(period);
    } catch (err) {
      setError(err instanceof Error ? err.message : "ยกเลิกใบแจ้งหนี้ไม่สำเร็จ");
    } finally {
      setBusyId(null);
    }
  }

  async function handleNotify(inv: Invoice) {
    setBusyId(inv.id);
    setError(null);
    setNotifyFeedback(null);
    try {
      const res = await api.notifyInvoice(inv.id);
      setNotifyFeedback(
        res.delivered
          ? `ส่งแจ้งเตือนบิล ${inv.invoice_code} (ห้อง ${inv.room_number}) ผ่าน LINE สำเร็จแล้ว`
          : `โหมดทดสอบ (LINE Dry-Run) สำหรับห้อง ${inv.room_number}: เตรียมข้อความแจ้งบิล ${inv.invoice_code} ยอด ${formatTHB(inv.total_amount)} เรียบร้อยแล้ว`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "ส่งแจ้งเตือนไม่สำเร็จ");
    } finally {
      setBusyId(null);
    }
  }

  const pendingSlipCount = invoices.filter(
    (inv) => inv.status === "PENDING_VERIFY"
  ).length;

  const q = searchQuery.trim().toLowerCase();
  const filtered = invoices.filter((inv) => {
    if (statusFilter !== "ALL" && inv.status !== statusFilter) return false;
    if (
      q &&
      !inv.room_number.toLowerCase().includes(q) &&
      !inv.tenant_name.toLowerCase().includes(q) &&
      !inv.invoice_code.toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });

  return (
    <div className="space-y-5 sm:space-y-6 max-w-7xl mx-auto">
      {/* Header & Primary Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            ใบแจ้งหนี้ & ออกบิลรายเดือน (Invoices)
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            ระบบออกบิลแบบ Idempotent (กดซ้ำได้โดยไม่สร้างบิลซ้ำ) พร้อม Export CSV รองรับภาษาไทยบน Excel
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
          <input
            type="month"
            value={period}
            onChange={(e) => {
              setPeriod(e.target.value);
              setRunResult(null);
            }}
            className="col-span-2 sm:col-span-1 px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-mono font-medium text-slate-900"
          />
          <button
            type="button"
            onClick={() => void handleGenerateBills()}
            disabled={generating}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-[var(--ops-accent)] text-white hover:bg-[var(--ops-accent-hover)] disabled:opacity-50"
          >
            <Play className="h-4 w-4 shrink-0" />
            <span>{generating ? "กำลังออกบิล..." : "Generate Bills"}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleCheckOverdue()}
            disabled={checkingOverdue}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-[var(--ops-surface)] border border-amber-300 text-amber-800 hover:bg-amber-50 disabled:opacity-50"
            title="ตรวจบิลเกินกำหนดและคิดค่าปรับล่าช้า"
          >
            <ClockAlert className="h-4 w-4 shrink-0" />
            <span>{checkingOverdue ? "กำลังตรวจ..." : "ตรวจเลยกำหนด"}</span>
          </button>
          <a
            href={api.getInvoicesExportUrl(period)}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-emerald-700 text-white hover:bg-emerald-800"
          >
            <Download className="h-4 w-4 shrink-0" />
            <span>Export CSV</span>
          </a>
          <button
            type="button"
            onClick={() => void refreshInvoices(period)}
            className="hidden sm:inline-flex p-2 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50"
            title="รีเฟรช"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {(["ALL", "PENDING_VERIFY", "UNPAID", "OVERDUE", "PAID", "VOID"] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                statusFilter === st
                  ? "bg-slate-900 text-white border-slate-900"
                  : st === "PENDING_VERIFY" && pendingSlipCount > 0
                    ? "bg-blue-50 text-blue-800 border-blue-300 hover:bg-blue-100"
                    : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
              }`}
            >
              {st === "ALL"
                ? `ทั้งหมด (${invoices.length})`
                : st === "PENDING_VERIFY"
                  ? `รอตรวจสลิป (${pendingSlipCount})`
                  : st}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-64">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ค้นหาเลขบิล, ห้อง, ผู้เช่า..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400"
          />
        </div>
      </div>

      {runResult && (
        <div className="p-4 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-950 text-xs sm:text-sm space-y-2">
          <div className="font-semibold">
            ผลการรัน Billing Engine รอบบิล {runResult.billing_period} (Idempotent):
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-mono">
            <span>ห้องที่มีผู้เช่า: {runResult.total_rooms}</span>
            <span className="text-emerald-700 font-bold">
              สร้างใหม่: {runResult.created_count}
            </span>
            <span className="text-slate-700">
              ข้าม (มีบิลแล้ว): {runResult.skipped_count}
            </span>
            {runResult.missing_meters_count > 0 && (
              <span className="text-amber-800 font-bold">
                ยังไม่จดมิเตอร์: {runResult.missing_meters_count}
              </span>
            )}
            <span className="text-indigo-900 font-bold">
              ยอดบิลใหม่: {formatTHB(runResult.total_billed)}
            </span>
          </div>
          {runResult.missing_meter_rooms && runResult.missing_meter_rooms.length > 0 && (
            <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              <strong>ข้ามการออกบิลเนื่องจากยังจดมิเตอร์ไม่ครบ:</strong>{" "}
              {runResult.missing_meter_rooms.join(", ")}
            </div>
          )}
        </div>
      )}

      {notifyFeedback && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs sm:text-sm flex items-center justify-between gap-2">
          <span>{notifyFeedback}</span>
          <button
            type="button"
            onClick={() => setNotifyFeedback(null)}
            className="text-emerald-700 hover:text-emerald-950 font-semibold text-xs shrink-0"
          >
            ปิด
          </button>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
          {error}
        </div>
      )}

      {/* Mobile Card View (< md) */}
      <div className="md:hidden space-y-3">
        {loading && invoices.length === 0
          ? Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="bg-white rounded-xl border border-slate-200 p-4 animate-pulse space-y-3"
              >
                <div className="h-4 w-36 bg-slate-200 rounded" />
                <div className="h-16 bg-slate-100 rounded-lg" />
              </div>
            ))
          : filtered.map((inv) => {
              const isBusy = busyId === inv.id;
              return (
                <div
                  key={inv.id}
                  className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono font-bold text-slate-900 text-sm truncate">
                        {inv.invoice_code}
                      </div>
                      <div className="text-xs text-slate-600 mt-0.5">
                        ห้อง {inv.room_number} • {inv.tenant_name}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        ครบกำหนด {inv.due_date}
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${invoiceStatusBadge[inv.status]}`}
                    >
                      {inv.status}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 rounded-lg p-3">
                    <div className="flex justify-between">
                      <span className="text-slate-500">ค่าเช่า</span>
                      <span className="font-mono text-slate-800">{formatTHB(inv.rent_amount)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">ส่วนกลาง</span>
                      <span className="font-mono text-slate-800">{formatTHB(inv.common_fee_amount)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">ค่าน้ำ</span>
                      <span className="font-mono text-sky-700">{formatTHB(inv.water_amount)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">ค่าไฟ</span>
                      <span className="font-mono text-amber-700">{formatTHB(inv.electric_amount)}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-xs font-medium text-slate-500">ยอดสุทธิ</span>
                    <span className="text-base font-mono font-bold text-slate-900">
                      {formatTHB(inv.total_amount)}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setReceiptInvoice(inv)}
                      className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg text-xs font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      ใบแจ้งหนี้ / QR
                    </button>
                    {inv.status === "PENDING_VERIFY" && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setVerifySlipInvoice(inv);
                          setRejectReason("");
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
                      >
                        <FileCheck2 className="h-3.5 w-3.5" />
                        ตรวจสลิป
                      </button>
                    )}
                    {(inv.status === "UNPAID" || inv.status === "OVERDUE") && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleMarkPaid(inv.id)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {isBusy ? "กำลังบันทึก..." : "Mark as Paid"}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmVoid(inv)}
                          className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg text-xs font-semibold bg-white border border-rose-300 text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          Void
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}

        {!loading && filtered.length === 0 && (
          <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
            ไม่พบใบแจ้งหนี้ในรอบบิล {period}
          </div>
        )}
      </div>

      {/* Tablet & Desktop Table View (md and up) */}
      <div className="hidden md:block bg-[var(--ops-surface)] rounded-xl border border-[var(--ops-border)] overflow-hidden">
        <div className="overflow-auto max-h-[70vh]">
          <table className="w-full text-sm text-left">
            <thead className="sticky top-0 z-10 bg-[var(--ops-surface-subtle)] border-b border-[var(--ops-border)] text-[var(--ops-ink-muted)] text-xs uppercase">
              <tr>
                <th className="px-4 py-3.5 font-semibold">เลขที่บิล / ห้อง</th>
                <th className="px-4 py-3.5 font-semibold text-right">ค่าเช่า</th>
                <th className="px-4 py-3.5 font-semibold text-right">ส่วนกลาง</th>
                <th className="px-4 py-3.5 font-semibold text-right">ค่าน้ำ</th>
                <th className="px-4 py-3.5 font-semibold text-right">ค่าไฟ</th>
                <th className="px-4 py-3.5 font-semibold text-right">ยอดรวม</th>
                <th className="px-4 py-3.5 font-semibold">สถานะ</th>
                <th className="px-4 py-3.5 font-semibold text-right">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ops-border)]/70">
              {filtered.map((inv) => {
                const isBusy = busyId === inv.id;
                return (
                  <tr key={inv.id} className="hover:bg-[var(--ops-surface-subtle)]/65 transition-colors">
                    <td className="px-4 py-3.5">
                      <div className="font-mono font-bold text-[var(--ops-ink)] text-xs sm:text-sm">
                        {inv.invoice_code}
                      </div>
                      <div className="text-xs text-[var(--ops-ink-muted)] tabular-nums">
                        ห้อง {inv.room_number} • {inv.tenant_name} • ครบกำหนด {inv.due_date}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-right tabular-nums text-[var(--ops-ink)]">
                      {formatTHB(inv.rent_amount)}
                    </td>
                    <td className="px-4 py-3.5 text-right tabular-nums text-[var(--ops-ink)]">
                      {formatTHB(inv.common_fee_amount)}
                    </td>
                    <td className="px-4 py-3.5 text-right tabular-nums text-sky-800">
                      {formatTHB(inv.water_amount)}
                    </td>
                    <td className="px-4 py-3.5 text-right tabular-nums text-amber-800">
                      {formatTHB(inv.electric_amount)}
                    </td>
                    <td className="px-4 py-3.5 text-right tabular-nums font-bold text-[var(--ops-ink)]">
                      {formatTHB(inv.total_amount)}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${invoiceStatusBadge[inv.status]}`}
                      >
                        {inv.status}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setReceiptInvoice(inv)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50"
                          title="ดูใบแจ้งหนี้ / PromptPay QR / พิมพ์"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          พิมพ์ / QR
                        </button>
                        {inv.status === "PENDING_VERIFY" && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setVerifySlipInvoice(inv);
                          setRejectReason("");
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
                      >
                        <FileCheck2 className="h-3.5 w-3.5" />
                        ตรวจสลิป
                      </button>
                    )}
                    {(inv.status === "UNPAID" || inv.status === "OVERDUE") && (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleNotify(inv)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold bg-white border border-sky-300 text-sky-800 hover:bg-sky-50 disabled:opacity-50"
                              title="ส่งแจ้งบิลผ่าน LINE"
                            >
                              <Bell className="h-3.5 w-3.5" />
                              แจ้งบิล
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleMarkPaid(inv.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-50"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Mark as Paid
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmVoid(inv)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold bg-white border border-rose-300 text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                            >
                              <Ban className="h-3.5 w-3.5" />
                              Void
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!loading && filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-[var(--ops-ink-muted)]">
                    ยังไม่มีใบแจ้งหนี้ในรอบบิล {period} — กด &ldquo;Generate Bills&rdquo; เพื่อสร้างบิล
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Confirm Void Modal */}
      {confirmVoid && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="ยืนยันการยกเลิกใบแจ้งหนี้"
        >
          <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                ยืนยันการยกเลิกใบแจ้งหนี้ (Void)
              </h2>
              <button
                type="button"
                onClick={() => setConfirmVoid(null)}
                aria-label="ปิด"
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-sm text-slate-700">
              <p>
                คุณต้องการยกเลิกบิล{" "}
                <strong className="font-mono text-slate-900">
                  {confirmVoid.invoice_code}
                </strong>{" "}
                (ห้อง {confirmVoid.room_number} • ยอด{" "}
                {formatTHB(confirmVoid.total_amount)}) ใช่หรือไม่?
              </p>
              <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-3">
                การยกเลิกจะถูกบันทึกใน Audit Trail และไม่สามารถเปลี่ยนสถานะกลับได้
              </p>
              <div className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmVoid(null)}
                  className="px-4 py-2.5 sm:py-2 rounded-lg text-sm font-medium border border-slate-300 text-slate-700 hover:bg-slate-50"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  disabled={busyId === confirmVoid.id}
                  onClick={() => void handleConfirmVoid()}
                  className="px-4 py-2.5 sm:py-2 rounded-lg text-sm font-semibold bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  {busyId === confirmVoid.id ? "กำลังยกเลิก..." : "ยืนยัน Void บิล"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Owner Slip Verification Modal */}
      {verifySlipInvoice && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/65 p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`ตรวจสอบสลิป ${verifySlipInvoice.invoice_code}`}
        >
          <div className="bg-white w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-slate-200 shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  ตรวจสอบสลิปโอนเงิน
                </h2>
                <div className="text-xs text-slate-500 font-mono">
                  {verifySlipInvoice.invoice_code} • ห้อง {verifySlipInvoice.room_number} ({verifySlipInvoice.tenant_name})
                </div>
              </div>
              <button
                type="button"
                onClick={() => setVerifySlipInvoice(null)}
                aria-label="ปิด"
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="flex items-center justify-between rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 text-sm">
                <div>
                  <div className="text-xs text-slate-500">ยอดที่ต้องได้รับ</div>
                  <div className="text-lg font-bold tabular-nums text-slate-900">
                    {formatTHB(verifySlipInvoice.total_amount)}
                  </div>
                </div>
                <div className="text-right text-xs text-slate-500 tabular-nums">
                  <div>แนบสลิปเมื่อ</div>
                  <div className="font-medium text-slate-800">
                    {formatTimestamp(verifySlipInvoice.slip_submitted_at)}
                  </div>
                </div>
              </div>

              {verifySlipInvoice.payment_slip_data ? (
                <div className="rounded-xl border border-slate-200 bg-slate-100 p-2 flex justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={verifySlipInvoice.payment_slip_data}
                    alt={`สลิปโอนเงิน ${verifySlipInvoice.invoice_code}`}
                    className="max-h-80 w-auto rounded-lg object-contain"
                  />
                </div>
              ) : (
                <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 rounded-xl">
                  ไม่พบรูปภาพสลิป
                </div>
              )}

              <div>
                <label
                  htmlFor="slip-reject-reason"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  เหตุผลหากต้องการปฏิเสธสลิป (เว้นว่างได้ถ้าอนุมัติ)
                </label>
                <input
                  id="slip-reject-reason"
                  type="text"
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="เช่น ยอดโอนไม่ตรงกับใบแจ้งหนี้ หรือรูปสลิปไม่ชัด"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900"
                />
              </div>

              <div className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
                <button
                  type="button"
                  disabled={busyId === verifySlipInvoice.id}
                  onClick={() => void handleRejectSlip()}
                  className="px-4 py-2.5 sm:py-2 rounded-lg text-sm font-semibold bg-white border border-rose-300 text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                >
                  ปฏิเสธสลิป
                </button>
                <button
                  type="button"
                  disabled={busyId === verifySlipInvoice.id}
                  onClick={() => void handleMarkPaid(verifySlipInvoice.id)}
                  className="px-4 py-2.5 sm:py-2 rounded-lg text-sm font-semibold bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  ยืนยันรับเงิน (PAID)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <InvoiceReceiptModal
        invoice={receiptInvoice}
        onClose={() => setReceiptInvoice(null)}
      />
    </div>
  );
}
