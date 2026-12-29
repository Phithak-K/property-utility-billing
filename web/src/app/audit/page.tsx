"use client";

import { useEffect, useState } from "react";
import { RefreshCw, ShieldAlert } from "lucide-react";
import { api, type AuditLog } from "@/lib/api";
import { formatTimestamp } from "@/lib/format";

const actionColor: Record<AuditLog["action"], string> = {
  METER_RECORDED: "bg-sky-50 text-sky-800 border-sky-200",
  METER_UPDATED: "bg-amber-50 text-amber-800 border-amber-200",
  INVOICE_GENERATED: "bg-indigo-50 text-indigo-800 border-indigo-200",
  INVOICE_PAID: "bg-emerald-50 text-emerald-800 border-emerald-200",
  INVOICE_VOIDED: "bg-rose-50 text-rose-800 border-rose-200",
};

type ActionFilter = "ALL" | AuditLog["action"];

function compactJSON(obj: Record<string, unknown> | null): string {
  if (!obj) return "—";
  return JSON.stringify(obj, null, 2);
}

export default function AuditTrailPage() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [actionFilter, setActionFilter] = useState<ActionFilter>("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function refreshLogs() {
    setLoading(true);
    setError(null);
    try {
      const data = await api.listAuditLogs(100);
      setLogs(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "โหลดประวัติการใช้งานไม่สำเร็จ");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    api
      .listAuditLogs(100)
      .then((data) => {
        if (!active) return;
        setLogs(data);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "โหลดประวัติการใช้งานไม่สำเร็จ");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filtered =
    actionFilter === "ALL"
      ? logs
      : logs.filter((l) => l.action === actionFilter);

  return (
    <div className="space-y-5 sm:space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            ประวัติการแก้ไข (Immutable Audit Trail)
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            บันทึกการเปลี่ยนแปลงข้อมูลมิเตอร์และใบแจ้งหนี้แบบ Append-Only (อ่านอย่างเดียว)
          </p>
        </div>

        <button
          type="button"
          onClick={() => void refreshLogs()}
          className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 self-start sm:self-auto"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          รีเฟรช
        </button>
      </div>

      {/* Action Filter Pills */}
      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
        {(
          [
            "ALL",
            "INVOICE_GENERATED",
            "INVOICE_PAID",
            "INVOICE_VOIDED",
            "METER_RECORDED",
            "METER_UPDATED",
          ] as const
        ).map((act) => (
          <button
            key={act}
            type="button"
            onClick={() => setActionFilter(act)}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold border transition-colors ${
              actionFilter === act
                ? "bg-slate-900 text-white border-slate-900"
                : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
            }`}
          >
            {act === "ALL" ? `ทั้งหมด (${logs.length})` : act}
          </button>
        ))}
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {/* Mobile Card View (< md) */}
      <div className="md:hidden space-y-3">
        {loading && logs.length === 0
          ? Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="bg-white rounded-xl border border-slate-200 p-4 animate-pulse space-y-2"
              >
                <div className="h-4 w-36 bg-slate-200 rounded" />
                <div className="h-3 w-48 bg-slate-100 rounded" />
              </div>
            ))
          : filtered.map((log) => (
              <div
                key={log.id}
                className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900">
                      {formatTimestamp(log.created_at)}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono truncate">
                      actor: {log.actor} • {log.entity_type}
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border shrink-0 ${actionColor[log.action]}`}
                  >
                    {log.action}
                  </span>
                </div>

                <details className="group">
                  <summary className="text-xs font-medium text-indigo-600 cursor-pointer select-none">
                    ดูข้อมูล Before / After JSON
                  </summary>
                  <div className="mt-2 space-y-2">
                    <div>
                      <div className="text-[10px] font-semibold uppercase text-slate-500 mb-1">
                        Before
                      </div>
                      <pre className="text-[11px] font-mono bg-slate-50 border border-slate-200 rounded-lg p-2.5 overflow-x-auto max-h-40 text-slate-700">
                        {compactJSON(log.before_data)}
                      </pre>
                    </div>
                    <div>
                      <div className="text-[10px] font-semibold uppercase text-slate-500 mb-1">
                        After
                      </div>
                      <pre className="text-[11px] font-mono bg-slate-50 border border-slate-200 rounded-lg p-2.5 overflow-x-auto max-h-40 text-slate-900">
                        {compactJSON(log.after_data)}
                      </pre>
                    </div>
                  </div>
                </details>
              </div>
            ))}

        {!loading && filtered.length === 0 && (
          <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
            ไม่พบบันทึก Audit Log ตามตัวกรองที่เลือก
          </div>
        )}
      </div>

      {/* Tablet & Desktop Table View (md and up) */}
      <div className="hidden md:block bg-[var(--ops-surface)] rounded-xl border border-[var(--ops-border)] overflow-hidden">
        <div className="overflow-auto max-h-[70vh]">
          <table className="w-full text-sm text-left align-top">
            <thead className="sticky top-0 z-10 bg-[var(--ops-surface-subtle)] border-b border-[var(--ops-border)] text-[var(--ops-ink-muted)] text-xs uppercase">
              <tr>
                <th className="px-4 py-3.5 font-semibold">เวลา / ผู้ดำเนินการ</th>
                <th className="px-4 py-3.5 font-semibold">การกระทำ</th>
                <th className="px-4 py-3.5 font-semibold">ข้อมูลก่อน (Before)</th>
                <th className="px-4 py-3.5 font-semibold">ข้อมูลหลัง (After)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ops-border)]/70">
              {filtered.map((log) => (
                <tr key={log.id} className="hover:bg-[var(--ops-surface-subtle)]/65 transition-colors">
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <div className="font-medium text-[var(--ops-ink)] tabular-nums">
                      {formatTimestamp(log.created_at)}
                    </div>
                    <div className="text-xs text-[var(--ops-ink-muted)] font-mono mt-0.5">
                      actor: {log.actor}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono">
                      {log.entity_type} • {log.entity_id.slice(0, 8)}
                    </div>
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${actionColor[log.action]}`}
                    >
                      {log.action}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 max-w-xs">
                    <pre className="text-[11px] font-mono bg-[var(--ops-surface-subtle)]/60 border border-[var(--ops-border)] rounded-lg p-2.5 overflow-x-auto max-h-36 text-[var(--ops-ink-muted)]">
                      {compactJSON(log.before_data)}
                    </pre>
                  </td>
                  <td className="px-4 py-3.5 max-w-xs">
                    <pre className="text-[11px] font-mono bg-[var(--ops-surface-subtle)]/60 border border-[var(--ops-border)] rounded-lg p-2.5 overflow-x-auto max-h-36 text-[var(--ops-ink)]">
                      {compactJSON(log.after_data)}
                    </pre>
                  </td>
                </tr>
              ))}
              {!loading && filtered.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-[var(--ops-ink-muted)]">
                    ไม่พบบันทึก Audit Log ตามตัวกรองที่เลือก
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
