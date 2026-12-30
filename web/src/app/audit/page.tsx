"use client";

import { useEffect, useState } from "react";
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Code2,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import { api, type AuditLog } from "@/lib/api";
import { formatDecimal, formatTHB, formatTimestamp } from "@/lib/format";

const actionMeta: Record<
  AuditLog["action"],
  { label: string; cls: string }
> = {
  METER_RECORDED: {
    label: "จดมิเตอร์ใหม่",
    cls: "bg-sky-50 text-sky-800 border-sky-200",
  },
  METER_UPDATED: {
    label: "แก้ไขเลขมิเตอร์",
    cls: "bg-amber-50 text-amber-800 border-amber-200",
  },
  INVOICE_GENERATED: {
    label: "ออกใบแจ้งหนี้",
    cls: "bg-indigo-50 text-indigo-800 border-indigo-200",
  },
  INVOICE_PAID: {
    label: "รับชำระเงินแล้ว",
    cls: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  INVOICE_VOIDED: {
    label: "ยกเลิกใบแจ้งหนี้",
    cls: "bg-rose-50 text-rose-800 border-rose-200",
  },
  TARIFF_UPDATED: {
    label: "ปรับอัตราค่าน้ำ-ไฟ",
    cls: "bg-violet-50 text-violet-800 border-violet-200",
  },
  INVOICE_OVERDUE: {
    label: "เลยกำหนดชำระ / คิดค่าปรับ",
    cls: "bg-orange-50 text-orange-800 border-orange-200",
  },
  SLIP_SUBMITTED: {
    label: "ผู้เช่าแนบสลิปโอนเงิน",
    cls: "bg-blue-50 text-blue-800 border-blue-200",
  },
  SLIP_REJECTED: {
    label: "ปฏิเสธสลิปโอนเงิน",
    cls: "bg-rose-50 text-rose-800 border-rose-200",
  },
  ROOM_UPDATED: {
    label: "อัปเดตห้องพัก/ผู้เช่า",
    cls: "bg-teal-50 text-teal-800 border-teal-200",
  },
};

type ActionFilter = "ALL" | AuditLog["action"];

const FIELD_LABELS: Record<string, string> = {
  status: "สถานะ",
  paid_at: "เวลาชำระ",
  total_amount: "ยอดรวม",
  rent_amount: "ค่าเช่า",
  water_amount: "ค่าน้ำ",
  electric_amount: "ค่าไฟ",
  prev_reading: "เลขครั้งก่อน",
  curr_reading: "เลขปัจจุบัน",
  usage_units: "หน่วยที่ใช้",
  is_anomaly: "แจ้งเตือนผิดปกติ",
  anomaly_note: "หมายเหตุผิดปกติ",
  recorded_by: "ผู้บันทึก",
};

const IGNORED_DIFF_KEYS = new Set(["id", "created_at", "updated_at", "room_id", "idempotency_key"]);

function readStr(obj: Record<string, unknown> | null, key: string): string {
  if (!obj) return "";
  const val = obj[key];
  if (val === null || val === undefined) return "";
  return String(val);
}

function formatFieldValue(key: string, val: unknown): string {
  if (val === null || val === undefined || val === "") return "—";
  const str = String(val);
  if (key.endsWith("_amount")) return formatTHB(str);
  if (key === "prev_reading" || key === "curr_reading" || key === "usage_units") {
    return `${formatDecimal(str)} หน่วย`;
  }
  if (key === "paid_at") return formatTimestamp(str);
  if (key === "is_anomaly") return val === true ? "ผิดปกติ (>200%)" : "ปกติ";
  return str;
}

interface DiffItem {
  field: string;
  label: string;
  before: string;
  after: string;
}

function extractDiffs(log: AuditLog): DiffItem[] {
  const before = log.before_data;
  const after = log.after_data;
  if (!before || !after) return [];

  const keys = Array.from(new Set([...Object.keys(before), ...Object.keys(after)]));
  const diffs: DiffItem[] = [];

  for (const key of keys) {
    if (IGNORED_DIFF_KEYS.has(key)) continue;
    const bVal = before[key];
    const aVal = after[key];
    if (JSON.stringify(bVal) !== JSON.stringify(aVal)) {
      diffs.push({
        field: key,
        label: FIELD_LABELS[key] ?? key,
        before: formatFieldValue(key, bVal),
        after: formatFieldValue(key, aVal),
      });
    }
  }
  return diffs;
}

function summarizeRecord(log: AuditLog): { title: string; subtitle: string } {
  const data = log.after_data ?? log.before_data;
  if (log.entity_type === "INVOICE") {
    const code = readStr(data, "invoice_code") || log.entity_id.slice(0, 8);
    const period = readStr(data, "billing_period");
    const total = readStr(data, "total_amount");
    return {
      title: code,
      subtitle: [
        period ? `รอบบิล ${period}` : "",
        total ? `ยอด ${formatTHB(total)}` : "",
      ]
        .filter(Boolean)
        .join(" • "),
    };
  }

  if (log.entity_type === "METER_READING") {
    const ut = readStr(data, "utility_type");
    const period = readStr(data, "billing_period");
    const usage = readStr(data, "usage_units");
    const prev = readStr(data, "prev_reading");
    const curr = readStr(data, "curr_reading");
    return {
      title: ut === "ELECTRIC" ? "มิเตอร์ไฟฟ้า" : ut === "WATER" ? "มิเตอร์น้ำประปา" : "มิเตอร์",
      subtitle: [
        period ? `รอบบิล ${period}` : "",
        prev && curr ? `${formatDecimal(prev)} → ${formatDecimal(curr)}` : "",
        usage ? `(${formatDecimal(usage)} หน่วย)` : "",
      ]
        .filter(Boolean)
        .join(" • "),
    };
  }

  return {
    title: `${log.entity_type} #${log.entity_id.slice(0, 8)}`,
    subtitle: "",
  };
}

function compactJSON(obj: Record<string, unknown> | null): string {
  if (!obj) return "— (ไม่มีข้อมูลก่อนหน้า)";
  return JSON.stringify(obj, null, 2);
}

export default function AuditTrailPage() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [actionFilter, setActionFilter] = useState<ActionFilter>("ALL");
  const [expandedId, setExpandedId] = useState<string | null>(null);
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
          <h1 className="text-xl sm:text-2xl font-bold text-[var(--ops-ink)] tracking-tight">
            ประวัติการแก้ไข (Immutable Audit Trail)
          </h1>
          <p className="text-xs sm:text-sm text-[var(--ops-ink-muted)] mt-1">
            สรุปความเปลี่ยนแปลงของบิลและมิเตอร์แบบอ่านง่าย พร้อมกดดูข้อมูล JSON ต้นฉบับได้ทุกรายการ
          </p>
        </div>

        <button
          type="button"
          onClick={() => void refreshLogs()}
          className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium bg-[var(--ops-surface)] border border-[var(--ops-border)] text-[var(--ops-ink)] hover:bg-[var(--ops-surface-subtle)] self-start sm:self-auto"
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
            "TARIFF_UPDATED",
            "INVOICE_OVERDUE",
            "SLIP_SUBMITTED",
            "SLIP_REJECTED",
            "ROOM_UPDATED",
          ] as const
        ).map((act) => (
          <button
            key={act}
            type="button"
            onClick={() => setActionFilter(act)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              actionFilter === act
                ? "bg-[var(--ops-rail)] text-white border-[var(--ops-rail)]"
                : "bg-[var(--ops-surface)] text-[var(--ops-ink)] border-[var(--ops-border)] hover:bg-[var(--ops-surface-subtle)]"
            }`}
          >
            {act === "ALL" ? `ทั้งหมด (${logs.length})` : actionMeta[act].label}
          </button>
        ))}
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {/* Clean Scannable Audit List (Works seamlessly across Desktop, Tablet, and Mobile) */}
      <div className="bg-[var(--ops-surface)] rounded-xl border border-[var(--ops-border)] overflow-hidden">
        {loading && logs.length === 0 ? (
          <div className="divide-y divide-[var(--ops-border)]/70">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="p-4 sm:p-5 animate-pulse flex items-center justify-between gap-4">
                <div className="space-y-2 flex-1">
                  <div className="h-4 w-48 bg-slate-200 rounded" />
                  <div className="h-3 w-72 bg-slate-100 rounded" />
                </div>
                <div className="h-6 w-24 bg-slate-100 rounded-full" />
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-[var(--ops-ink-muted)]">
            ไม่พบบันทึก Audit Log ตามตัวกรองที่เลือก
          </div>
        ) : (
          <div className="divide-y divide-[var(--ops-border)]/70">
            {filtered.map((log) => {
              const meta = actionMeta[log.action];
              const summary = summarizeRecord(log);
              const diffs = extractDiffs(log);
              const isOpen = expandedId === log.id;

              return (
                <div
                  key={log.id}
                  className="p-4 sm:px-5 sm:py-4 hover:bg-[var(--ops-surface-subtle)]/45 transition-colors"
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    {/* Left: Timestamp + Action + Entity Summary */}
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-4 min-w-0">
                      <div className="sm:w-40 shrink-0">
                        <div className="text-xs font-semibold text-[var(--ops-ink)] tabular-nums">
                          {formatTimestamp(log.created_at)}
                        </div>
                        <div className="text-[11px] text-[var(--ops-ink-muted)] truncate">
                          โดย: <span className="font-medium">{log.actor}</span>
                        </div>
                      </div>

                      <div className="shrink-0">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border ${meta.cls}`}
                        >
                          {meta.label}
                        </span>
                      </div>

                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[var(--ops-ink)] truncate">
                          {summary.title}
                        </div>
                        {summary.subtitle && (
                          <div className="text-xs text-[var(--ops-ink-muted)] tabular-nums">
                            {summary.subtitle}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Right: Concise Visual Diffs + Raw JSON Toggle */}
                    <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2">
                      {diffs.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {diffs.slice(0, 2).map((d) => (
                            <span
                              key={d.field}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--ops-surface-subtle)] border border-[var(--ops-border)] text-xs tabular-nums"
                            >
                              <span className="text-[var(--ops-ink-muted)]">{d.label}:</span>
                              <span className="text-slate-500 line-through">{d.before}</span>
                              <ArrowRight className="h-3 w-3 text-slate-400 shrink-0" />
                              <span className="font-semibold text-[var(--ops-ink)]">{d.after}</span>
                            </span>
                          ))}
                          {diffs.length > 2 && (
                            <span className="text-[11px] text-[var(--ops-ink-muted)]">
                              +{diffs.length - 2} รายการ
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-[var(--ops-ink-muted)]">
                          สร้างรายการใหม่
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => setExpandedId(isOpen ? null : log.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-[var(--ops-border)] bg-[var(--ops-surface)] text-[var(--ops-ink-muted)] hover:text-[var(--ops-ink)] hover:bg-[var(--ops-surface-subtle)] shrink-0"
                      >
                        <Code2 className="h-3.5 w-3.5" />
                        <span>JSON</span>
                        {isOpen ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Expanded Raw JSON Drawer (Only when clicked — zero nested scrollbars by default) */}
                  {isOpen && (
                    <div className="mt-4 pt-4 border-t border-[var(--ops-border)] grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--ops-ink-muted)] mb-1.5">
                          ข้อมูลก่อนหน้า (Before)
                        </div>
                        <pre className="text-xs font-mono bg-[var(--ops-surface-subtle)] border border-[var(--ops-border)] rounded-lg p-3 overflow-x-auto text-[var(--ops-ink-muted)]">
                          {compactJSON(log.before_data)}
                        </pre>
                      </div>
                      <div>
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--ops-ink-muted)] mb-1.5">
                          ข้อมูลหลังแก้ไข (After)
                        </div>
                        <pre className="text-xs font-mono bg-[var(--ops-surface-subtle)] border border-[var(--ops-border)] rounded-lg p-3 overflow-x-auto text-[var(--ops-ink)]">
                          {compactJSON(log.after_data)}
                        </pre>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
