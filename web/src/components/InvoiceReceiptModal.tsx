"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { CheckCircle2, Printer, QrCode, X } from "lucide-react";
import type { Invoice } from "@/lib/api";
import { formatTHB, formatTimestamp } from "@/lib/format";
import {
  buildPromptPayPayload,
  DEFAULT_PROMPTPAY_ID,
  formatPromptPayDisplay,
} from "@/lib/promptpay";

interface InvoiceReceiptModalProps {
  invoice: Invoice | null;
  onClose: () => void;
}

export function InvoiceReceiptModal({
  invoice,
  onClose,
}: InvoiceReceiptModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>("");

  const isPaid = invoice?.status === "PAID";
  const isVoid = invoice?.status === "VOID";
  const showQR = Boolean(invoice && !isPaid && !isVoid);

  useEffect(() => {
    if (!invoice || !showQR) {
      Promise.resolve().then(() => setQrDataUrl(""));
      return;
    }

    let active = true;
    const payload = buildPromptPayPayload(
      DEFAULT_PROMPTPAY_ID,
      invoice.total_amount
    );
    QRCode.toDataURL(payload, {
      width: 220,
      margin: 1,
      color: { dark: "#0f172a", light: "#ffffff" },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl("");
      });

    return () => {
      active = false;
    };
  }, [invoice, showQR]);

  useEffect(() => {
    if (!invoice) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [invoice, onClose]);

  if (!invoice) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/65 p-0 sm:p-4 print:static print:bg-transparent print:p-0"
      role="dialog"
      aria-modal="true"
      aria-label={`ใบแจ้งหนี้ ${invoice.invoice_code}`}
    >
      <div className="print-receipt bg-white w-full sm:max-w-xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-slate-200 shadow-2xl print:shadow-none print:border-0 print:max-h-none print:rounded-none">
        {/* Top Action Bar (Hidden when printing) */}
        <div className="print:hidden sticky top-0 z-10 bg-white/95 border-b border-slate-200 px-5 py-3.5 flex items-center justify-between gap-2">
          <div className="text-sm font-bold text-slate-900">
            {isPaid ? "ใบเสร็จรับเงิน (Receipt)" : "ใบแจ้งหนี้ & ชำระเงิน (Invoice)"}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800"
            >
              <Printer className="h-3.5 w-3.5" />
              พิมพ์ / PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="ปิดหน้าต่าง"
              className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Printable Document Body */}
        <div className="p-6 sm:p-8 space-y-6 text-slate-900">
          {/* Header */}
          <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-5">
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/logo-residence.webp"
                alt="Baan Sukjai Residence Logo"
                width={44}
                height={44}
                className="h-11 w-11 rounded-xl object-cover border border-slate-200 shrink-0"
              />
              <div>
                <div className="text-lg font-bold tracking-tight">
                  บ้านสุขใจ เรสซิเดนซ์
                </div>
                <div className="text-xs text-slate-500">
                  Baan Sukjai Residence • Dorm Billing Engine
                </div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-sm font-bold uppercase tracking-wide text-slate-900">
                {isPaid ? "ใบเสร็จรับเงิน / RECEIPT" : "ใบแจ้งหนี้ / INVOICE"}
              </div>
              <div className="font-mono text-xs text-slate-600 mt-0.5">
                {invoice.invoice_code}
              </div>
            </div>
          </div>

          {/* Meta Grid */}
          <div className="grid grid-cols-2 gap-4 text-xs sm:text-sm bg-slate-50 rounded-xl p-4 border border-slate-200/80">
            <div>
              <div className="text-slate-500 text-xs">ห้องพัก / ผู้เช่า</div>
              <div className="font-bold text-slate-900 mt-0.5">
                ห้อง {invoice.room_number} (ชั้น {invoice.floor})
              </div>
              <div className="text-slate-700">{invoice.tenant_name || "—"}</div>
            </div>
            <div className="text-right">
              <div className="text-slate-500 text-xs">รอบบิล / กำหนดชำระ</div>
              <div className="font-mono font-bold text-slate-900 mt-0.5">
                {invoice.billing_period}
              </div>
              <div className="text-slate-700 tabular-nums">
                ครบกำหนด: {invoice.due_date}
              </div>
            </div>
          </div>

          {/* Itemized Breakdown */}
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500 uppercase">
                <th className="py-2 text-left font-semibold">รายการ (Description)</th>
                <th className="py-2 text-right font-semibold">จำนวนเงิน (THB)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              <tr>
                <td className="py-2.5 text-slate-700">ค่าเช่าห้องพักรายเดือน</td>
                <td className="py-2.5 text-right font-medium">
                  {formatTHB(invoice.rent_amount)}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 text-slate-700">ค่าส่วนกลาง (คำนวณตามพื้นที่)</td>
                <td className="py-2.5 text-right font-medium">
                  {formatTHB(invoice.common_fee_amount)}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 text-slate-700">ค่าน้ำประปา</td>
                <td className="py-2.5 text-right font-medium">
                  {formatTHB(invoice.water_amount)}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 text-slate-700">ค่าไฟฟ้า</td>
                <td className="py-2.5 text-right font-medium">
                  {formatTHB(invoice.electric_amount)}
                </td>
              </tr>
              {Number(invoice.late_fee_amount) > 0 && (
                <tr>
                  <td className="py-2.5 text-rose-700">ค่าปรับชำระล่าช้า</td>
                  <td className="py-2.5 text-right font-medium text-rose-700">
                    {formatTHB(invoice.late_fee_amount)}
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-900">
                <td className="pt-3 text-base font-bold">ยอดสุทธิ (Total)</td>
                <td className="pt-3 text-right text-xl font-bold tabular-nums">
                  {formatTHB(invoice.total_amount)}
                </td>
              </tr>
            </tfoot>
          </table>

          {/* PromptPay QR Section (for UNPAID / OVERDUE) or Paid Stamp */}
          {showQR && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5 flex flex-col sm:flex-row items-center gap-5">
              <div className="bg-white p-2.5 rounded-xl border border-slate-200 shrink-0">
                {qrDataUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={qrDataUrl}
                    alt={`PromptPay QR สำหรับ ${invoice.invoice_code}`}
                    width={176}
                    height={176}
                    className="h-44 w-44 block"
                  />
                ) : (
                  <div className="h-44 w-44 flex items-center justify-center text-slate-400 text-xs">
                    กำลังสร้าง QR...
                  </div>
                )}
              </div>
              <div className="space-y-1.5 text-center sm:text-left">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-blue-900 bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-full">
                  <QrCode className="h-3.5 w-3.5" />
                  Thai QR PromptPay (EMVCo)
                </div>
                <div className="text-sm font-bold text-slate-900 pt-1">
                  สแกนชำระด้วยแอปธนาคารได้ทุกธนาคาร
                </div>
                <div className="text-xs text-slate-600 tabular-nums">
                  พร้อมเพย์: <strong className="text-slate-900">{formatPromptPayDisplay(DEFAULT_PROMPTPAY_ID)}</strong>
                </div>
                <div className="text-xs text-slate-600 tabular-nums">
                  ยอดเงินล็อกอัตโนมัติ:{" "}
                  <strong className="text-slate-900">{formatTHB(invoice.total_amount)}</strong>
                </div>
                <p className="text-[11px] text-slate-500 pt-1">
                  หลังโอนเงินแล้ว กรุณาแจ้งสลิปให้สำนักงานหอพักเพื่อยืนยันสถานะชำระเงิน
                </p>
              </div>
            </div>
          )}

          {isPaid && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-emerald-900">
                <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0" />
                <div>
                  <div className="text-sm font-bold">ชำระเงินเรียบร้อยแล้ว (PAID)</div>
                  <div className="text-xs text-emerald-800 tabular-nums">
                    บันทึกการชำระเมื่อ: {formatTimestamp(invoice.paid_at)}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
