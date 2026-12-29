"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Droplets, Save, Zap } from "lucide-react";
import { api, ApiError, type MeterRow, type UtilityType } from "@/lib/api";
import { currentBillingPeriod } from "@/lib/format";

interface DraftValue {
  prev: string;
  curr: string;
}

type MeterFilter = "ALL" | UtilityType | "ANOMALY";

export default function MetersPage() {
  const [period, setPeriod] = useState<string>(currentBillingPeriod);
  const [filter, setFilter] = useState<MeterFilter>("ALL");
  const [rows, setRows] = useState<MeterRow[]>([]);
  const [drafts, setDrafts] = useState<Record<string, DraftValue>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [loading, setLoading] = useState(true);

  const rowKey = (r: MeterRow) => `${r.room_id}:${r.utility_type}`;

  const applyReadings = useCallback((readings: MeterRow[]) => {
    setRows(readings);
    const nextDrafts: Record<string, DraftValue> = {};
    for (const r of readings) {
      nextDrafts[`${r.room_id}:${r.utility_type}`] = {
        prev: r.prev_reading,
        curr: r.curr_reading,
      };
    }
    setDrafts(nextDrafts);
  }, []);

  const refreshMeters = useCallback(
    async (targetPeriod: string) => {
      setLoading(true);
      try {
        const res = await api.listMeters(targetPeriod);
        applyReadings(res.readings);
      } catch (err) {
        setMessage({
          type: "err",
          text: err instanceof Error ? err.message : "โหลดข้อมูลมิเตอร์ไม่สำเร็จ",
        });
      } finally {
        setLoading(false);
      }
    },
    [applyReadings]
  );

  useEffect(() => {
    let active = true;
    api
      .listMeters(period)
      .then((res) => {
        if (!active) return;
        applyReadings(res.readings);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setMessage({
          type: "err",
          text: err instanceof Error ? err.message : "โหลดข้อมูลมิเตอร์ไม่สำเร็จ",
        });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [period, applyReadings]);

  async function handleSave(row: MeterRow) {
    const key = rowKey(row);
    const draft = drafts[key];
    if (!draft) return;

    const prevStr = draft.prev.trim();
    const currStr = draft.curr.trim();
    const prevNum = Number(prevStr);
    const currNum = Number(currStr);

    if (prevStr === "" || currStr === "" || Number.isNaN(prevNum) || Number.isNaN(currNum)) {
      setMessage({ type: "err", text: "กรุณากรอกตัวเลขมิเตอร์ที่ถูกต้อง" });
      return;
    }
    if (prevNum < 0 || currNum < 0) {
      setMessage({ type: "err", text: "เลขมิเตอร์ต้องไม่ติดลบ" });
      return;
    }
    if (currNum < prevNum) {
      setMessage({
        type: "err",
        text: `ห้อง ${row.room_number} (${row.utility_type}): เลขมิเตอร์ปัจจุบัน (${currStr}) น้อยกว่าเลขครั้งก่อน (${prevStr}) ไม่ได้`,
      });
      return;
    }

    setSavingKey(key);
    setMessage(null);
    try {
      const saved = await api.recordMeter({
        room_id: row.room_id,
        billing_period: period,
        utility_type: row.utility_type,
        prev_reading: prevStr,
        curr_reading: currStr,
        recorded_by: "staff-ui",
      });
      setMessage({
        type: "ok",
        text: saved.is_anomaly
          ? `บันทึกมิเตอร์ห้อง ${row.room_number} (${row.utility_type}) แล้ว — พบความผิดปกติ: ${saved.anomaly_note}`
          : `บันทึกมิเตอร์ห้อง ${row.room_number} (${row.utility_type}) เรียบร้อยแล้ว`,
      });
      await refreshMeters(period);
    } catch (err) {
      const text =
        err instanceof ApiError
          ? `ปฏิเสธการบันทึก (HTTP ${err.status}): ${err.message}`
          : "เกิดข้อผิดพลาดในการบันทึกมิเตอร์";
      setMessage({ type: "err", text });
    } finally {
      setSavingKey(null);
    }
  }

  const filteredRows = rows.filter((r) => {
    if (filter === "ALL") return true;
    if (filter === "ANOMALY") return r.is_anomaly;
    return r.utility_type === filter;
  });

  const anomalyCount = rows.filter((r) => r.is_anomaly).length;

  const computeRowState = (row: MeterRow) => {
    const key = rowKey(row);
    const draft = drafts[key] ?? {
      prev: row.prev_reading,
      curr: row.curr_reading,
    };
    const empty = draft.prev.trim() === "" || draft.curr.trim() === "";
    const prevNum = Number(draft.prev);
    const currNum = Number(draft.curr);
    const validNumbers = !empty && !Number.isNaN(prevNum) && !Number.isNaN(currNum);
    const diff = validNumbers ? currNum - prevNum : 0;
    const invalidRollback = validNumbers && (diff < 0 || prevNum < 0 || currNum < 0);
    const dirty =
      draft.prev !== row.prev_reading || draft.curr !== row.curr_reading;
    return { key, draft, empty, validNumbers, diff, invalidRollback, dirty };
  };

  return (
    <div className="space-y-5 sm:space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            จดมิเตอร์รายเดือน (Monthly Meter Recording)
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            คำนวณหน่วยใช้งานแบบ Real-time พร้อมตรวจสอบเลขมิเตอร์ถอยหลังและแจ้งเตือนการใช้งานพุ่งเกิน 200%
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <label htmlFor="meter-period" className="text-xs sm:text-sm font-medium text-slate-700">
            รอบบิล:
          </label>
          <input
            id="meter-period"
            type="month"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm font-mono font-medium text-slate-900"
          />
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
        {(
          [
            { id: "ALL", label: `ทั้งหมด (${rows.length})` },
            { id: "ELECTRIC", label: "ไฟฟ้า (Electric)" },
            { id: "WATER", label: "น้ำประปา (Water)" },
            { id: "ANOMALY", label: `ผิดปกติ (${anomalyCount})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              filter === tab.id
                ? "bg-slate-900 text-white border-slate-900"
                : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {message && (
        <div
          className={`p-3.5 sm:p-4 rounded-xl border text-xs sm:text-sm flex items-start gap-2 ${
            message.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-900"
          }`}
        >
          {message.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      {/* Mobile Floor-Walk Card View (< md) */}
      <div className="md:hidden space-y-3">
        {loading && rows.length === 0
          ? Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="bg-white rounded-xl border border-slate-200 p-4 animate-pulse space-y-3"
              >
                <div className="h-4 w-32 bg-slate-200 rounded" />
                <div className="grid grid-cols-2 gap-2">
                  <div className="h-10 bg-slate-100 rounded-lg" />
                  <div className="h-10 bg-slate-100 rounded-lg" />
                </div>
              </div>
            ))
          : filteredRows.map((row) => {
              const { key, draft, empty, diff, invalidRollback, dirty } =
                computeRowState(row);

              return (
                <div
                  key={key}
                  className={`bg-white rounded-xl border p-4 shadow-xs space-y-3 ${
                    invalidRollback
                      ? "border-rose-300"
                      : row.is_anomaly
                        ? "border-rose-200"
                        : "border-slate-200"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-slate-900">
                        ห้อง {row.room_number}
                      </div>
                      <div className="text-xs text-slate-500">{row.tenant_name}</div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {row.utility_type === "ELECTRIC" ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                          <Zap className="h-3 w-3" /> ไฟฟ้า
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-sky-50 text-sky-800 border border-sky-200">
                          <Droplets className="h-3 w-3" /> น้ำประปา
                        </span>
                      )}
                      {row.is_anomaly && (
                        <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-800 border border-rose-200">
                          <AlertTriangle className="h-3 w-3" /> พุ่ง
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        เลขครั้งก่อน
                      </label>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        min="0"
                        value={draft.prev}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [key]: { prev: e.target.value, curr: draft.curr },
                          }))
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-right text-sm text-slate-900 bg-slate-50"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        เลขปัจจุบัน
                      </label>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        min="0"
                        value={draft.curr}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [key]: { prev: draft.prev, curr: e.target.value },
                          }))
                        }
                        className={`w-full px-3 py-2 rounded-lg border font-mono text-right text-sm ${
                          invalidRollback
                            ? "border-rose-500 bg-rose-50 text-rose-900"
                            : "border-slate-300 bg-white text-slate-900"
                        }`}
                      />
                    </div>
                  </div>

                  {row.is_anomaly && row.anomaly_note && (
                    <p className="text-[11px] text-rose-700 bg-rose-50 rounded-lg px-2.5 py-1.5">
                      {row.anomaly_note}
                    </p>
                  )}

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-3">
                    <div className="text-xs">
                      <span className="text-slate-500">ใช้ไป: </span>
                      {invalidRollback ? (
                        <span className="text-rose-600 font-semibold">
                          เลขถอยหลัง ({diff.toFixed(2)})
                        </span>
                      ) : (
                        <span className="font-mono font-bold text-slate-900">
                          {empty ? "—" : `${diff.toFixed(2)} หน่วย`}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={savingKey === key || invalidRollback || empty}
                      onClick={() => void handleSave(row)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-white disabled:opacity-40 ${
                        dirty
                          ? "bg-indigo-600 hover:bg-indigo-700"
                          : "bg-slate-800 hover:bg-slate-900"
                      }`}
                    >
                      <Save className="h-3.5 w-3.5" />
                      {savingKey === key ? "กำลังบันทึก..." : "บันทึก"}
                    </button>
                  </div>
                </div>
              );
            })}

        {!loading && filteredRows.length === 0 && (
          <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
            ไม่พบรายการมิเตอร์ตามตัวกรองที่เลือก
          </div>
        )}
      </div>

      {/* Tablet & Desktop Table View (md and up) */}
      <div className="hidden md:block bg-[var(--ops-surface)] rounded-xl border border-[var(--ops-border)] overflow-hidden">
        <div className="px-4 py-2 border-b border-[var(--ops-border)] bg-[var(--ops-surface-subtle)]/50 text-[11px] text-[var(--ops-ink-muted)] flex items-center justify-between">
          <span>เคล็ดลับ: กรอกเลขปัจจุบันแล้วกด <kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-300 font-semibold text-slate-700">Enter</kbd> เพื่อบันทึกและเลื่อนไปยังแถวถัดไปทันที</span>
          <span className="tabular-nums">ทั้งหมด {filteredRows.length} รายการ</span>
        </div>
        <div className="overflow-auto max-h-[68vh]">
          <table className="w-full text-sm text-left">
            <thead className="sticky top-0 z-10 bg-[var(--ops-surface-subtle)] border-b border-[var(--ops-border)] text-[var(--ops-ink-muted)] text-xs uppercase">
              <tr>
                <th className="px-4 py-3.5 font-semibold">ห้อง / ผู้เช่า</th>
                <th className="px-4 py-3.5 font-semibold">ประเภท</th>
                <th className="px-4 py-3.5 font-semibold">เลขครั้งก่อน</th>
                <th className="px-4 py-3.5 font-semibold">เลขปัจจุบัน</th>
                <th className="px-4 py-3.5 font-semibold text-right">หน่วยที่ใช้</th>
                <th className="px-4 py-3.5 font-semibold">สถานะ</th>
                <th className="px-4 py-3.5 font-semibold text-right">บันทึก</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ops-border)]/70">
              {filteredRows.map((row, rowIdx) => {
                const { key, draft, empty, diff, invalidRollback, dirty } =
                  computeRowState(row);

                return (
                  <tr key={key} className="hover:bg-[var(--ops-surface-subtle)]/65 transition-colors">
                    <td className="px-4 py-3">
                      <div className="font-bold text-[var(--ops-ink)] tabular-nums">ห้อง {row.room_number}</div>
                      <div className="text-xs text-[var(--ops-ink-muted)]">{row.tenant_name}</div>
                    </td>
                    <td className="px-4 py-3">
                      {row.utility_type === "ELECTRIC" ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                          <Zap className="h-3 w-3" /> ไฟฟ้า
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-sky-50 text-sky-800 border border-sky-200">
                          <Droplets className="h-3 w-3" /> น้ำประปา
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        min="0"
                        aria-label={`เลขครั้งก่อน ห้อง ${row.room_number} ${row.utility_type}`}
                        value={draft.prev}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [key]: { prev: e.target.value, curr: draft.curr },
                          }))
                        }
                        className="w-28 px-2.5 py-1.5 rounded-lg border border-[var(--ops-border)] tabular-nums text-right text-[var(--ops-ink)] bg-[var(--ops-surface-subtle)]/60"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        min="0"
                        data-meter-curr-idx={rowIdx}
                        aria-label={`เลขปัจจุบัน ห้อง ${row.room_number} ${row.utility_type}`}
                        value={draft.curr}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [key]: { prev: draft.prev, curr: e.target.value },
                          }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !invalidRollback && !empty) {
                            e.preventDefault();
                            void handleSave(row).then(() => {
                              const nextInput = document.querySelector<HTMLInputElement>(
                                `input[data-meter-curr-idx="${rowIdx + 1}"]`
                              );
                              nextInput?.focus();
                              nextInput?.select();
                            });
                          }
                        }}
                        className={`w-28 px-2.5 py-1.5 rounded-lg border tabular-nums text-right ${
                          invalidRollback
                            ? "border-rose-500 bg-rose-50 text-rose-900"
                            : "border-[var(--ops-border)] bg-white text-[var(--ops-ink)]"
                        }`}
                      />
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-bold">
                      {invalidRollback ? (
                        <span className="text-rose-600 text-xs">
                          เลขถอยหลัง ({diff.toFixed(2)})
                        </span>
                      ) : (
                        <span className="text-[var(--ops-ink)]">
                          {empty ? "—" : diff.toFixed(2)}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {row.is_anomaly ? (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-800 border border-rose-200"
                          title={row.anomaly_note}
                        >
                          <AlertTriangle className="h-3 w-3" /> พุ่งผิดปกติ
                        </span>
                      ) : dirty ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-800 border border-blue-200">
                          มีการแก้ไข
                        </span>
                      ) : row.recorded ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                          บันทึกแล้ว
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">รอบันทึก</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        disabled={savingKey === key || invalidRollback || empty}
                        onClick={() => void handleSave(row)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--ops-accent)] text-white hover:bg-[var(--ops-accent-hover)] disabled:opacity-40"
                      >
                        <Save className="h-3.5 w-3.5" />
                        {savingKey === key ? "กำลังบันทึก..." : "บันทึก"}
                      </button>
                    </td>
                  </tr>
                );
              })}
              {!loading && filteredRows.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-[var(--ops-ink-muted)]">
                    ไม่พบรายการมิเตอร์ตามตัวกรองที่เลือก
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
