"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  Droplets,
  Plus,
  Save,
  Trash2,
  Zap,
} from "lucide-react";
import {
  api,
  type TariffCalcMode,
  type TariffTier,
  type UtilityTariff,
  type UtilityType,
} from "@/lib/api";
import { formatTHB } from "@/lib/format";

interface EditableTariff {
  calcMode: TariffCalcMode;
  unitRate: string;
  minimumCharge: string;
  tiers: { upTo: string; rate: string }[];
  effectiveFrom: string;
}

function toEditable(t: UtilityTariff): EditableTariff {
  return {
    calcMode: t.calc_mode,
    unitRate: t.rate_config.unit_rate ?? "0.00",
    minimumCharge: t.rate_config.minimum_charge ?? "0.00",
    tiers:
      t.rate_config.tiers && t.rate_config.tiers.length > 0
        ? t.rate_config.tiers.map((tier) => ({
            upTo: tier.up_to ?? "",
            rate: tier.rate,
          }))
        : [
            { upTo: "150", rate: "7.00" },
            { upTo: "400", rate: "8.00" },
            { upTo: "", rate: "9.00" },
          ],
    effectiveFrom: new Date().toISOString().slice(0, 10),
  };
}

function simulateCharge(units: number, ed: EditableTariff): number {
  if (Number.isNaN(units) || units < 0) return 0;
  let total = 0;

  if (ed.calcMode === "FLAT") {
    const rate = Number(ed.unitRate) || 0;
    total = units * rate;
  } else {
    let remaining = units;
    let prevLimit = 0;
    for (const tier of ed.tiers) {
      if (remaining <= 0) break;
      const rate = Number(tier.rate) || 0;
      let band = remaining;
      if (tier.upTo.trim() !== "") {
        const limit = Number(tier.upTo);
        if (!Number.isNaN(limit) && limit > prevLimit) {
          band = Math.min(remaining, limit - prevLimit);
          prevLimit = limit;
        }
      }
      total += band * rate;
      remaining -= band;
    }
  }

  const minCharge = Number(ed.minimumCharge) || 0;
  return Math.max(total, minCharge);
}

export default function TariffsPage() {
  const [water, setWater] = useState<EditableTariff | null>(null);
  const [electric, setElectric] = useState<EditableTariff | null>(null);
  const [simWaterUnits, setSimWaterUnits] = useState("10");
  const [simElecUnits, setSimElecUnits] = useState("250");
  const [saving, setSaving] = useState<UtilityType | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    api
      .listTariffs()
      .then((list) => {
        if (!active) return;
        const w = list.find((t) => t.utility_type === "WATER");
        const e = list.find((t) => t.utility_type === "ELECTRIC");
        if (w) setWater(toEditable(w));
        if (e) setElectric(toEditable(e));
      })
      .catch((err: unknown) => {
        if (active) {
          setNotice({
            type: "err",
            text: err instanceof Error ? err.message : "โหลดอัตราค่าน้ำ-ไฟไม่สำเร็จ",
          });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function saveTariff(type: UtilityType, ed: EditableTariff) {
    setSaving(type);
    setNotice(null);
    try {
      const tiersPayload: TariffTier[] | undefined =
        ed.calcMode === "TIERED"
          ? ed.tiers.map((t) => ({
              up_to: t.upTo.trim() === "" ? null : t.upTo.trim(),
              rate: t.rate.trim(),
            }))
          : undefined;

      const updated = await api.updateTariff({
        utility_type: type,
        calc_mode: ed.calcMode,
        effective_from: ed.effectiveFrom,
        rate_config: {
          unit_rate: ed.calcMode === "FLAT" ? ed.unitRate.trim() : undefined,
          minimum_charge: ed.minimumCharge.trim() || "0.00",
          tiers: tiersPayload,
        },
      });

      if (type === "WATER") setWater(toEditable(updated));
      if (type === "ELECTRIC") setElectric(toEditable(updated));

      setNotice({
        type: "ok",
        text: `บันทึกอัตรา${type === "WATER" ? "ค่าน้ำประปา" : "ค่าไฟฟ้า"}ใหม่เรียบร้อยแล้ว (มีผลกับการออกบิลครั้งถัดไป และบันทึกลง Audit Trail แล้ว)`,
      });
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "บันทึกอัตราค่าบริการไม่สำเร็จ",
      });
    } finally {
      setSaving(null);
    }
  }

  const renderCard = (
    type: UtilityType,
    ed: EditableTariff | null,
    setEd: React.Dispatch<React.SetStateAction<EditableTariff | null>>,
    simUnits: string,
    setSimUnits: React.Dispatch<React.SetStateAction<string>>
  ) => {
    const isWater = type === "WATER";
    const simCost = ed ? simulateCharge(Number(simUnits), ed) : 0;

    return (
      <section className="bg-[var(--ops-surface)] rounded-xl border border-[var(--ops-border)] overflow-hidden flex flex-col">
        <div className="px-5 py-4 border-b border-[var(--ops-border)] bg-[var(--ops-surface-subtle)]/60 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {isWater ? (
              <Droplets className="h-5 w-5 text-sky-700" />
            ) : (
              <Zap className="h-5 w-5 text-amber-700" />
            )}
            <div>
              <h2 className="text-base font-bold text-[var(--ops-ink)]">
                {isWater ? "อัตราค่าน้ำประปา (Water Tariff)" : "อัตราค่าไฟฟ้า (Electric Tariff)"}
              </h2>
              <p className="text-xs text-[var(--ops-ink-muted)]">
                การปรับอัตราจะสร้างเวอร์ชันใหม่โดยไม่กระทบใบแจ้งหนี้ที่ออกไปแล้ว
              </p>
            </div>
          </div>
        </div>

        {loading || !ed ? (
          <div className="p-6 space-y-3 animate-pulse">
            <div className="h-10 bg-slate-100 rounded-lg" />
            <div className="h-24 bg-slate-100 rounded-lg" />
          </div>
        ) : (
          <div className="p-5 space-y-5 flex-1 flex flex-col justify-between">
            <div className="space-y-4">
              {/* Calc Mode + Minimum Charge */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[var(--ops-ink)] mb-1.5">
                    รูปแบบการคิดราคา
                  </label>
                  <select
                    value={ed.calcMode}
                    onChange={(e) =>
                      setEd((prev) =>
                        prev
                          ? { ...prev, calcMode: e.target.value as TariffCalcMode }
                          : prev
                      )
                    }
                    className="w-full px-3 py-2 rounded-lg border border-[var(--ops-border)] bg-white text-sm text-[var(--ops-ink)]"
                  >
                    <option value="FLAT">ราคาคงที่ต่อหน่วย (FLAT)</option>
                    <option value="TIERED">อัตราก้าวหน้าขั้นบันได (TIERED)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--ops-ink)] mb-1.5">
                    ค่าบริการขั้นต่ำ (บาท/เดือน)
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    value={ed.minimumCharge}
                    onChange={(e) =>
                      setEd((prev) =>
                        prev ? { ...prev, minimumCharge: e.target.value } : prev
                      )
                    }
                    className="w-full px-3 py-2 rounded-lg border border-[var(--ops-border)] bg-white text-sm tabular-nums text-right text-[var(--ops-ink)]"
                  />
                </div>
              </div>

              {ed.calcMode === "FLAT" ? (
                <div>
                  <label className="block text-xs font-semibold text-[var(--ops-ink)] mb-1.5">
                    อัตราต่อหน่วย (บาท/หน่วย)
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    value={ed.unitRate}
                    onChange={(e) =>
                      setEd((prev) =>
                        prev ? { ...prev, unitRate: e.target.value } : prev
                      )
                    }
                    className="w-full px-3 py-2 rounded-lg border border-[var(--ops-border)] bg-white text-sm tabular-nums text-right text-[var(--ops-ink)]"
                  />
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[var(--ops-ink)]">
                      ขั้นบันได (แถวสุดท้ายให้เว้นช่อง &ldquo;ถึงหน่วยที่&rdquo; ว่างไว้สำหรับหน่วยส่วนเกิน)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setEd((prev) =>
                          prev
                            ? {
                                ...prev,
                                tiers: [
                                  ...prev.tiers.slice(0, -1),
                                  { upTo: "500", rate: "8.50" },
                                  ...prev.tiers.slice(-1),
                                ],
                              }
                            : prev
                        )
                      }
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ops-accent)] hover:underline shrink-0"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      เพิ่มขั้น
                    </button>
                  </div>

                  <div className="space-y-2">
                    {ed.tiers.map((tier, idx) => (
                      <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                        <div className="col-span-5">
                          <input
                            type="number"
                            inputMode="decimal"
                            step="1"
                            min="0"
                            placeholder="ไม่จำกัด (ขั้นสุดท้าย)"
                            value={tier.upTo}
                            onChange={(e) =>
                              setEd((prev) => {
                                if (!prev) return prev;
                                const next = [...prev.tiers];
                                next[idx] = { upTo: e.target.value, rate: tier.rate };
                                return { ...prev, tiers: next };
                              })
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ops-border)] bg-white text-xs tabular-nums text-right text-[var(--ops-ink)]"
                          />
                        </div>
                        <div className="col-span-5">
                          <input
                            type="number"
                            inputMode="decimal"
                            step="0.01"
                            min="0"
                            placeholder="บาท/หน่วย"
                            value={tier.rate}
                            onChange={(e) =>
                              setEd((prev) => {
                                if (!prev) return prev;
                                const next = [...prev.tiers];
                                next[idx] = { upTo: tier.upTo, rate: e.target.value };
                                return { ...prev, tiers: next };
                              })
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ops-border)] bg-white text-xs tabular-nums text-right text-[var(--ops-ink)]"
                          />
                        </div>
                        <div className="col-span-2 flex justify-end">
                          {ed.tiers.length > 1 && (
                            <button
                              type="button"
                              aria-label="ลบขั้นบันได"
                              onClick={() =>
                                setEd((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        tiers: prev.tiers.filter((_, i) => i !== idx),
                                      }
                                    : prev
                                )
                              }
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Live Cost Simulator */}
              <div className="rounded-xl bg-[var(--ops-surface-subtle)] border border-[var(--ops-border)] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-[var(--ops-ink-muted)]">
                  <Calculator className="h-4 w-4 text-[var(--ops-accent)] shrink-0" />
                  <span>ทดลองคำนวณเมื่อใช้</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    value={simUnits}
                    onChange={(e) => setSimUnits(e.target.value)}
                    className="w-20 px-2 py-1 rounded-md border border-[var(--ops-border)] bg-white text-xs font-semibold tabular-nums text-right text-[var(--ops-ink)]"
                  />
                  <span>หน่วย</span>
                </div>
                <div className="text-sm font-bold tabular-nums text-[var(--ops-ink)]">
                  = {formatTHB(simCost.toFixed(2))}
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-[var(--ops-border)] flex justify-end">
              <button
                type="button"
                disabled={saving === type}
                onClick={() => void saveTariff(type, ed)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-[var(--ops-accent)] hover:bg-[var(--ops-accent-hover)] text-white disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                {saving === type ? "กำลังบันทึก..." : "บันทึกอัตราใหม่"}
              </button>
            </div>
          </div>
        )}
      </section>
    );
  };

  return (
    <div className="space-y-5 sm:space-y-6 max-w-6xl mx-auto">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-[var(--ops-ink)] tracking-tight">
          ตั้งค่าอัตราค่าน้ำ-ค่าไฟ (Utility Tariffs)
        </h1>
        <p className="text-xs sm:text-sm text-[var(--ops-ink-muted)] mt-1">
          ปรับอัตราค่าน้ำประปาและค่าไฟฟ้าแบบคงที่หรือขั้นบันได พร้อมระบบจำลองค่าใช้จ่ายก่อนบันทึก
        </p>
      </div>

      {notice && (
        <div
          className={`p-4 rounded-xl border text-xs sm:text-sm flex items-start gap-2 ${
            notice.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-900"
          }`}
        >
          {notice.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {renderCard("WATER", water, setWater, simWaterUnits, setSimWaterUnits)}
        {renderCard("ELECTRIC", electric, setElectric, simElecUnits, setSimElecUnits)}
      </div>
    </div>
  );
}
