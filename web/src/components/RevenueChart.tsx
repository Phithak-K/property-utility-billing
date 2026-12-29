"use client";

import type { MonthlyComparisonPoint } from "@/lib/api";
import { formatTHB } from "@/lib/format";

interface RevenueChartProps {
  data: MonthlyComparisonPoint[];
}

export function RevenueChart({ data }: RevenueChartProps) {
  const maxVal = Math.max(
    1,
    ...data.map((d) => Number(d.total_billed) || 0)
  );

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-6 shadow-xs">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            เปรียบเทียบยอดเรียกเก็บรายเดือน
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Monthly Billing Comparison — ยอดชำระแล้วเทียบกับยอดค้างชำระ
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-xs font-medium text-slate-600 shrink-0">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600 inline-block" />
            ชำระแล้ว (Paid)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-amber-500 inline-block" />
            ค้างชำระ (Unpaid)
          </span>
        </div>
      </div>

      <div className="space-y-5">
        {data.map((point) => {
          const billed = Number(point.total_billed) || 0;
          const paid = Number(point.total_paid) || 0;
          const unpaid = Number(point.unpaid_amount) || 0;
          const paidPct = maxVal > 0 ? (paid / maxVal) * 100 : 0;
          const unpaidPct = maxVal > 0 ? (unpaid / maxVal) * 100 : 0;
          const collectionRate =
            billed > 0 ? Math.round((paid / billed) * 100) : 0;

          return (
            <div key={point.period} className="space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1.5 text-sm">
                <div className="flex items-center justify-between sm:justify-start gap-2">
                  <span className="font-semibold text-slate-900 font-mono">
                    รอบบิล {point.period}
                  </span>
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                    เก็บได้ {collectionRate}%
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  <span className="text-emerald-700 font-medium">
                    ชำระ: {formatTHB(point.total_paid)}
                  </span>
                  <span className="text-amber-700 font-medium">
                    ค้าง: {formatTHB(point.unpaid_amount)}
                  </span>
                  <span className="text-slate-900 font-bold">
                    รวม: {formatTHB(point.total_billed)}
                  </span>
                </div>
              </div>
              <div className="h-7 w-full bg-slate-100 rounded-lg overflow-hidden flex">
                {billed > 0 ? (
                  <>
                    <div
                      className="bg-emerald-600 h-full transition-all duration-300"
                      style={{ width: `${paidPct}%` }}
                      title={`Paid: ${formatTHB(point.total_paid)}`}
                    />
                    <div
                      className="bg-amber-500 h-full transition-all duration-300"
                      style={{ width: `${unpaidPct}%` }}
                      title={`Unpaid: ${formatTHB(point.unpaid_amount)}`}
                    />
                  </>
                ) : (
                  <div className="h-full w-full flex items-center px-3 text-xs text-slate-400">
                    ยังไม่มีข้อมูลบิลในรอบนี้
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
