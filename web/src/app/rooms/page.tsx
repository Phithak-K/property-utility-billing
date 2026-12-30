"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Building2, Pencil, Phone, RefreshCw, Search, User, X } from "lucide-react";
import { api, ApiError, type Room, type RoomStatus } from "@/lib/api";
import { formatDecimal, formatTHB } from "@/lib/format";

const statusBadge: Record<RoomStatus, { label: string; shortLabel: string; cls: string }> = {
  OCCUPIED: {
    label: "มีผู้เช่า (OCCUPIED)",
    shortLabel: "มีผู้เช่า",
    cls: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  VACANT: {
    label: "ห้องว่าง (VACANT)",
    shortLabel: "ห้องว่าง",
    cls: "bg-slate-100 text-slate-700 border-slate-300",
  },
  MAINTENANCE: {
    label: "ซ่อมบำรุง (MAINTENANCE)",
    shortLabel: "ซ่อมบำรุง",
    cls: "bg-amber-50 text-amber-800 border-amber-200",
  },
};

export default function RoomsPage() {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [filterStatus, setFilterStatus] = useState<"ALL" | RoomStatus>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Edit modal state
  const [editingRoom, setEditingRoom] = useState<Room | null>(null);
  const [editStatus, setEditStatus] = useState<RoomStatus>("OCCUPIED");
  const [editTenantName, setEditTenantName] = useState("");
  const [editTenantPhone, setEditTenantPhone] = useState("");
  const [checkoutWarning, setCheckoutWarning] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  async function refreshRooms() {
    setLoading(true);
    setError(null);
    try {
      const data = await api.listRooms();
      setRooms(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "โหลดข้อมูลห้องพักไม่สำเร็จ");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    api
      .listRooms()
      .then((data) => {
        if (!active) return;
        setRooms(data);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "โหลดข้อมูลห้องพักไม่สำเร็จ");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function openEditModal(room: Room) {
    setEditingRoom(room);
    setEditStatus(room.status);
    setEditTenantName(room.tenant_name);
    setEditTenantPhone(room.tenant_phone);
    setCheckoutWarning(null);
  }

  async function submitRoomUpdate(forceCheckout = false) {
    if (!editingRoom) return;
    setSavingEdit(true);
    setError(null);
    try {
      const updated = await api.updateRoom(editingRoom.id, {
        status: editStatus,
        tenant_name: editStatus === "OCCUPIED" ? editTenantName.trim() : "",
        tenant_phone: editStatus === "OCCUPIED" ? editTenantPhone.trim() : "",
        force_checkout: forceCheckout,
      });
      setRooms((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setEditingRoom(null);
      setCheckoutWarning(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setCheckoutWarning(err.message);
      } else {
        setError(err instanceof Error ? err.message : "บันทึกข้อมูลห้องไม่สำเร็จ");
      }
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleSaveRoom(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await submitRoomUpdate(false);
  }

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filtered = rooms.filter((r) => {
    if (filterStatus !== "ALL" && r.status !== filterStatus) return false;
    if (
      normalizedQuery &&
      !r.room_number.toLowerCase().includes(normalizedQuery) &&
      !r.tenant_name.toLowerCase().includes(normalizedQuery)
    ) {
      return false;
    }
    return true;
  });

  const counts = {
    ALL: rooms.length,
    OCCUPIED: rooms.filter((r) => r.status === "OCCUPIED").length,
    VACANT: rooms.filter((r) => r.status === "VACANT").length,
    MAINTENANCE: rooms.filter((r) => r.status === "MAINTENANCE").length,
  };

  return (
    <div className="space-y-5 sm:space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            ห้องพัก & ผู้เช่า (Rooms & Tenants)
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            รายชื่อห้องพักทั้ง {rooms.length} ห้อง พร้อมค่าเช่าพื้นฐานและค่าส่วนกลางคำนวณตามพื้นที่
          </p>
        </div>

        <button
          type="button"
          onClick={() => void refreshRooms()}
          className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 self-start sm:self-auto"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          รีเฟรช
        </button>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {(["ALL", "OCCUPIED", "VACANT", "MAINTENANCE"] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setFilterStatus(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                filterStatus === st
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
              }`}
            >
              {st === "ALL" ? "ทั้งหมด" : statusBadge[st].shortLabel} ({counts[st]})
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-64">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ค้นหาเลขห้อง หรือชื่อผู้เช่า..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
          />
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
          {error}
        </div>
      )}

      {/* Mobile Card View (< md) */}
      <div className="md:hidden space-y-3">
        {loading && rooms.length === 0
          ? Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="bg-white rounded-xl border border-slate-200 p-4 animate-pulse space-y-3"
              >
                <div className="h-4 w-28 bg-slate-200 rounded" />
                <div className="h-3 w-44 bg-slate-100 rounded" />
                <div className="h-3 w-36 bg-slate-100 rounded" />
              </div>
            ))
          : filtered.map((rm) => {
              const badge = statusBadge[rm.status];
              return (
                <div
                  key={rm.id}
                  className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="h-9 w-9 rounded-lg bg-indigo-50 text-indigo-700 font-bold flex items-center justify-center shrink-0">
                        <Building2 className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="font-bold text-slate-900">
                          ห้อง {rm.room_number}
                        </div>
                        <div className="text-xs text-slate-500">
                          ชั้น {rm.floor} • {formatDecimal(rm.area_sqm)} ตร.ม.
                        </div>
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${badge.cls}`}
                    >
                      {badge.shortLabel}
                    </span>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-sm">
                    {rm.tenant_name ? (
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900 flex items-center gap-1.5 truncate">
                          <User className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          <span className="truncate">{rm.tenant_name}</span>
                        </div>
                        <div className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                          <Phone className="h-3 w-3 text-slate-400 shrink-0" />
                          {rm.tenant_phone || "-"}
                        </div>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400">— ไม่มีผู้เช่า —</span>
                    )}

                    <button
                      type="button"
                      onClick={() => openEditModal(rm)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 text-slate-700 hover:bg-slate-50 shrink-0"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      แก้ไข
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-xs">
                    <div className="bg-slate-50 rounded-lg p-2.5">
                      <div className="text-slate-500">ค่าเช่า/เดือน</div>
                      <div className="font-mono font-bold text-slate-900 mt-0.5">
                        {formatTHB(rm.base_rent)}
                      </div>
                    </div>
                    <div className="bg-slate-50 rounded-lg p-2.5">
                      <div className="text-slate-500">ค่าส่วนกลาง</div>
                      <div className="font-mono font-semibold text-slate-800 mt-0.5">
                        {formatTHB(rm.common_fee_total)}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}

        {!loading && filtered.length === 0 && (
          <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
            ไม่พบห้องพักตามตัวกรองที่เลือก
          </div>
        )}
      </div>

      {/* Tablet & Desktop Table View (md and up) */}
      <div className="hidden md:block bg-[var(--ops-surface)] rounded-xl border border-[var(--ops-border)] overflow-hidden">
        <div className="overflow-auto max-h-[70vh]">
          <table className="w-full text-sm text-left">
            <thead className="sticky top-0 z-10 bg-[var(--ops-surface-subtle)] border-b border-[var(--ops-border)] text-[var(--ops-ink-muted)] text-xs uppercase">
              <tr>
                <th className="px-5 py-3.5 font-semibold">ห้อง / ชั้น</th>
                <th className="px-5 py-3.5 font-semibold">สถานะ</th>
                <th className="px-5 py-3.5 font-semibold">ผู้เช่า</th>
                <th className="px-5 py-3.5 font-semibold text-right">พื้นที่ (ตร.ม.)</th>
                <th className="px-5 py-3.5 font-semibold text-right">ค่าเช่า/เดือน</th>
                <th className="px-5 py-3.5 font-semibold text-right">ค่าส่วนกลาง</th>
                <th className="px-5 py-3.5 font-semibold text-right">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ops-border)]/70">
              {filtered.map((rm) => {
                const badge = statusBadge[rm.status];
                return (
                  <tr key={rm.id} className="hover:bg-[var(--ops-surface-subtle)]/65 transition-colors">
                    <td className="px-5 py-3.5">
                      <div className="font-bold text-[var(--ops-ink)] tabular-nums">
                        ห้อง {rm.room_number}
                      </div>
                      <div className="text-xs text-[var(--ops-ink-muted)]">ชั้น {rm.floor}</div>
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      {rm.tenant_name ? (
                        <div>
                          <div className="font-medium text-[var(--ops-ink)] flex items-center gap-1.5">
                            <User className="h-3.5 w-3.5 text-slate-400" />
                            {rm.tenant_name}
                          </div>
                          <div className="text-xs text-[var(--ops-ink-muted)] flex items-center gap-1.5 mt-0.5 tabular-nums">
                            <Phone className="h-3 w-3 text-slate-400" />
                            {rm.tenant_phone || "-"}
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-400 text-xs">— ไม่มีผู้เช่า —</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right tabular-nums text-[var(--ops-ink)]">
                      {formatDecimal(rm.area_sqm)}
                    </td>
                    <td className="px-5 py-3.5 text-right tabular-nums font-semibold text-[var(--ops-ink)]">
                      {formatTHB(rm.base_rent)}
                    </td>
                    <td className="px-5 py-3.5 text-right tabular-nums text-[var(--ops-ink)]">
                      <div>{formatTHB(rm.common_fee_total)}</div>
                      <div className="text-[11px] text-[var(--ops-ink-muted)]">
                        ({rm.common_fee_per_sqm} ฿/ตร.ม.)
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => openEditModal(rm)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-[var(--ops-border)] text-[var(--ops-ink)] hover:bg-[var(--ops-surface-subtle)]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        แก้ไข
                      </button>
                    </td>
                  </tr>
                );
              })}
              {!loading && filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-[var(--ops-ink-muted)]">
                    ไม่พบห้องพักตามตัวกรองที่เลือก
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Room Modal */}
      {editingRoom && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`แก้ไขห้อง ${editingRoom.room_number}`}
        >
          <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                แก้ไขห้อง {editingRoom.room_number} (ชั้น {editingRoom.floor})
              </h2>
              <button
                type="button"
                onClick={() => setEditingRoom(null)}
                aria-label="ปิดหน้าต่าง"
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveRoom(e)} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  สถานะห้องพัก
                </label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as RoomStatus)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900"
                >
                  <option value="OCCUPIED">มีผู้เช่า (OCCUPIED)</option>
                  <option value="VACANT">ห้องว่าง (VACANT)</option>
                  <option value="MAINTENANCE">ซ่อมบำรุง (MAINTENANCE)</option>
                </select>
              </div>

              {editStatus === "OCCUPIED" && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      ชื่อ-นามสกุลผู้เช่า
                    </label>
                    <input
                      type="text"
                      required
                      value={editTenantName}
                      onChange={(e) => setEditTenantName(e.target.value)}
                      placeholder="เช่น สมชาย ใจดี"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      เบอร์โทรศัพท์
                    </label>
                    <input
                      type="tel"
                      value={editTenantPhone}
                      onChange={(e) => setEditTenantPhone(e.target.value)}
                      placeholder="เช่น 081-234-5678"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900"
                    />
                  </div>
                </>
              )}

              {checkoutWarning && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs space-y-2.5">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                    <span className="leading-relaxed">{checkoutWarning}</span>
                  </div>
                  <button
                    type="button"
                    disabled={savingEdit}
                    onClick={() => void submitRoomUpdate(true)}
                    className="w-full py-2 rounded-lg text-xs font-semibold bg-amber-700 hover:bg-amber-800 text-white disabled:opacity-50"
                  >
                    {savingEdit ? "กำลังบันทึก..." : "ยืนยันย้ายออกทั้งที่มียอดค้างชำระ"}
                  </button>
                </div>
              )}

              <div className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingRoom(null)}
                  className="px-4 py-2.5 sm:py-2 rounded-lg text-sm font-medium border border-slate-300 text-slate-700 hover:bg-slate-50"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-4 py-2.5 sm:py-2 rounded-lg text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {savingEdit ? "กำลังบันทึก..." : "บันทึกการเปลี่ยนแปลง"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
