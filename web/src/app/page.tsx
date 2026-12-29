"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  Building2,
  Clock,
  RefreshCw,
  TrendingUp,
} from "lucide-react";
import { api, type DashboardSummary, type HealthResponse } from "@/lib/api";
import { formatDecimal, formatTHB } from "@/lib/format";
import { RevenueChart } from "@/components/RevenueChart";

export default function ExecutiveSummaryPage() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function refreshData() {
    setLoading(true);
    setError(null);
    try {
      const [sumRes, healthRes] = await Promise.all([
        api.getDashboardSummary(),
        api.getHealth(),
      ]);
      setSummary(sumRes);
      setHealth(healthRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "ไม่สามารถเชื่อมต่อ API ได้");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    Promise.all([api.getDashboardSummary(), api.getHealth()])
      .then(([sumRes, healthRes]) => {
        if (!active) return;
        setSummary(sumRes);
        setHealth(healthRes);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "ไม่สามารถเชื่อมต่อ API ได้");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const revThis = Number(summary?.revenue_this_month ?? "0");
  const revLast = Number(summary?.revenue_last_month ?? "0");
  const revDeltaPct =
    revLast > 0 ? (((revThis - revLast) / revLast) * 100).toFixed(1) : "0.0";

  return (
    <div className="space-y-5 sm:space-y-6 max-w-7xl mx-auto">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            ภาพรวมผู้บริหาร (Executive Summary)
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            สรุปรายได้, ยอดค้างชำระ, อัตราการเข้าพัก และการแจ้งเตือนมิเตอร์ผิดปกติ
            {summary ? ` — รอบบิล ${summary.current_period}` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {health && (
            <div
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium border ${
                health.database === "ok"
                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                  : "bg-rose-50 text-rose-800 border-rose-200"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  health.database === "ok" ? "bg-emerald-500" : "bg-rose-500"
                }`}
              />
              DB: {health.database.toUpperCase()} • Cron:{" "}
              {health.cron.active ? "ON" : "OFF"}
            </div>
          )}
          <button
            type="button"
            onClick={() => void refreshData()}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 active:bg-slate-100 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            รีเฟรช
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <strong>ไม่สามารถโหลดข้อมูลได้:</strong> {error}
          </div>
          <button
            type="button"
            onClick={() => void refreshData()}
            className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 self-start sm:self-auto"
          >
            ลองเชื่อมต่อใหม่
          </button>
        </div>
      )}

      {/* Asymmetric KPI Strip (Impeccable hierarchy — primary revenue focus + operational bar) */}
      <div className="bg-[var(--ops-surface)] rounded-xl border border-[var(--ops-border)] overflow-hidden">
        {loading && !summary ? (
          <div className="p-6 grid grid-cols-1 lg:grid-cols-4 gap-6 animate-pulse">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="space-y-2.5">
                <div className="h-3 w-28 bg-slate-200 rounded" />
                <div className="h-7 w-32 bg-slate-200 rounded" />
                <div className="h-3 w-36 bg-slate-100 rounded" />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[var(--ops-border)]">
            {/* Primary Metric: Monthly Revenue */}
            <div className="lg:col-span-4 p-5 sm:p-6 bg-[var(--ops-surface-subtle)]/55 flex flex-col justify-between">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-[var(--ops-ink-muted)]">
                <span>ยอดเรียกเก็บเดือนนี้ (Revenue)</span>
                <TrendingUp className="h-4 w-4 text-[var(--ops-accent)] shrink-0" />
              </div>
              <div className="mt-3 text-3xl font-bold tracking-tight text-[var(--ops-ink)] tabular-nums">
                {summary ? formatTHB(summary.revenue_this_month) : "—"}
              </div>
              <div className="mt-2 text-xs text-[var(--ops-ink-muted)] tabular-nums">
                เดือนก่อน: {summary ? formatTHB(summary.revenue_last_month) : "—"}{" "}
                <span
                  className={`font-semibold ${
                    Number(revDeltaPct) >= 0 ? "text-emerald-700" : "text-rose-700"
                  }`}
                >
                  ({Number(revDeltaPct) >= 0 ? "+" : ""}
                  {revDeltaPct}%)
                </span>
              </div>
            </div>

            {/* Operational Triad */}
            <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[var(--ops-border)]">
              <div className="p-5 flex flex-col justify-between">
                <div className="flex items-center justify-between text-xs font-medium text-[var(--ops-ink-muted)]">
                  <span>ยอดค้างชำระรวม</span>
                  <Banknote className="h-4 w-4 text-amber-600 shrink-0" />
                </div>
                <div className="mt-2.5 text-2xl font-bold text-amber-700 tabular-nums">
                  {summary ? formatTHB(summary.unpaid_balance) : "—"}
                </div>
                <div className="mt-2 text-xs text-[var(--ops-ink-muted)] flex items-center justify-between gap-2">
                  <span>UNPAID & OVERDUE</span>
                  <Link
                    href="/invoices"
                    className="text-[var(--ops-accent)] hover:underline font-semibold inline-flex items-center gap-0.5 shrink-0"
                  >
                    ดูบิล <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>
              </div>

              <div className="p-5 flex flex-col justify-between">
                <div className="flex items-center justify-between text-xs font-medium text-[var(--ops-ink-muted)]">
                  <span>อัตราการเข้าพัก</span>
                  <Building2 className="h-4 w-4 text-emerald-600 shrink-0" />
                </div>
                <div className="mt-2.5 text-2xl font-bold text-[var(--ops-ink)] tabular-nums">
                  {summary ? `${summary.occupancy_rate_percent}%` : "—"}
                </div>
                <div className="mt-2 text-xs text-[var(--ops-ink-muted)] tabular-nums">
                  {summary
                    ? `เช่า ${summary.occupied_rooms}/${summary.total_rooms} (ว่าง ${summary.vacant_rooms}, ซ่อม ${summary.maintenance_rooms})`
                    : "—"}
                </div>
              </div>

              <div className="p-5 flex flex-col justify-between">
                <div className="flex items-center justify-between text-xs font-medium text-[var(--ops-ink-muted)]">
                  <span>มิเตอร์ผิดปกติ</span>
                  <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
                </div>
                <div
                  className={`mt-2.5 text-2xl font-bold tabular-nums ${
                    (summary?.anomaly_count ?? 0) > 0
                      ? "text-rose-700"
                      : "text-emerald-700"
                  }`}
                >
                  {summary ? `${summary.anomaly_count} รายการ` : "—"}
                </div>
                <div className="mt-2 text-xs text-[var(--ops-ink-muted)] flex items-center justify-between gap-2">
                  <span>พุ่งเกิน 200%</span>
                  <Link
                    href="/meters"
                    className="text-[var(--ops-accent)] hover:underline font-semibold inline-flex items-center gap-0.5 shrink-0"
                  >
                    ตรวจสอบ <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Comparison Chart + Anomaly Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
        <div className="lg:col-span-2">
          {summary ? (
            <RevenueChart data={summary.comparison} />
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 p-6 h-56 animate-pulse flex flex-col justify-center gap-4">
              <div className="h-4 w-48 bg-slate-200 rounded" />
              <div className="h-7 w-full bg-slate-100 rounded-lg" />
              <div className="h-7 w-5/6 bg-slate-100 rounded-lg" />
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-6 shadow-xs flex flex-col">
          <div className="flex items-center gap-2 mb-4">
            <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0" />
            <h2 className="text-base font-semibold text-slate-900">
              รายการมิเตอร์ผิดปกติ
            </h2>
          </div>

          {summary && summary.anomalies.length > 0 ? (
            <div className="space-y-3 flex-1">
              {summary.anomalies.map((item, idx) => (
                <div
                  key={`${item.room_number}-${item.utility_type}-${idx}`}
                  className="p-3.5 rounded-lg bg-rose-50 border border-rose-200"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-rose-950">
                      ห้อง {item.room_number} ({item.utility_type})
                    </span>
                    <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded bg-rose-100 text-rose-800 shrink-0">
                      {formatDecimal(item.usage_units)} หน่วย
                    </span>
                  </div>
                  <p className="text-xs text-rose-800 mt-1.5 leading-relaxed">
                    {item.note}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center text-sm text-slate-500 py-8 text-center">
              ไม่พบการใช้งานมิเตอร์ผิดปกติในรอบบิลนี้
            </div>
          )}

          {health?.cron.next_run_at && (
            <div className="mt-4 pt-4 border-t border-slate-100 text-xs text-slate-500 flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                Cron ถัดไป: {new Date(health.cron.next_run_at).toLocaleString("th-TH")}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
