"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Building2,
  ClipboardList,
  ExternalLink,
  FileSpreadsheet,
  Gauge,
  LayoutDashboard,
  Menu,
  ShieldCheck,
  X,
} from "lucide-react";

const navItems = [
  { href: "/", label: "ภาพรวม", fullLabel: "ภาพรวมผู้บริหาร", sub: "Executive Summary", icon: LayoutDashboard },
  { href: "/rooms", label: "ห้องพัก", fullLabel: "ห้องพัก & ผู้เช่า", sub: "Rooms & Tenants", icon: Building2 },
  { href: "/meters", label: "มิเตอร์", fullLabel: "จดมิเตอร์รายเดือน", sub: "Meter Readings", icon: Gauge },
  { href: "/invoices", label: "ใบแจ้งหนี้", fullLabel: "ใบแจ้งหนี้ & บิล", sub: "Invoices & Billing", icon: FileSpreadsheet },
  { href: "/audit", label: "ประวัติ", fullLabel: "ประวัติการแก้ไข", sub: "Audit Trail", icon: ClipboardList },
];

export function Sidebar() {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const currentItem =
    navItems.find((item) =>
      item.href === "/" ? pathname === "/" : pathname.startsWith(item.href)
    ) ?? navItems[0];

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen]);

  const renderLinks = (onSelect?: () => void) => (
    <nav className="flex-1 px-3 py-4 space-y-1" aria-label="เมนูหลักผู้ดูแล">
      {navItems.map((item) => {
        const Icon = item.icon;
        const active =
          item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);

        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onSelect}
            className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg transition-colors ${
              active
                ? "bg-[var(--ops-accent)] text-white"
                : "text-slate-300 hover:bg-white/8 hover:text-white"
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <div className="leading-tight min-w-0">
              <div className="text-sm font-medium truncate">{item.fullLabel}</div>
              <div
                className={`text-[11px] truncate ${
                  active ? "text-blue-100" : "text-slate-400"
                }`}
              >
                {item.sub}
              </div>
            </div>
          </Link>
        );
      })}

      <div className="pt-4 mt-4 border-t border-[var(--ops-rail-border)]">
        <Link
          href="/tenant"
          onClick={onSelect}
          className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg text-amber-200/90 hover:bg-white/8 hover:text-amber-100 transition-colors"
        >
          <div className="leading-tight min-w-0">
            <div className="text-xs font-semibold truncate">มุมมองผู้เช่า / หน้าโครงการ</div>
            <div className="text-[11px] text-slate-400 truncate">Boutique Tenant Portal</div>
          </div>
          <ExternalLink className="h-3.5 w-3.5 shrink-0" />
        </Link>
      </div>
    </nav>
  );

  return (
    <>
      {/* Desktop Persistent Sidebar (lg and up) */}
      <aside className="hidden lg:flex w-64 shrink-0 border-r border-[var(--ops-rail-border)] bg-[var(--ops-rail)] text-slate-100 flex-col sticky top-0 h-screen">
        <div className="px-6 py-5 border-b border-[var(--ops-rail-border)]">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-[var(--ops-accent)] flex items-center justify-center font-bold text-white shrink-0">
              DB
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold tracking-tight text-white truncate">
                Dorm Billing Engine
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                Owner Operations Workspace
              </div>
            </div>
          </div>
        </div>

        {renderLinks()}

        <div className="px-4 py-4 border-t border-[var(--ops-rail-border)] text-xs text-slate-400 flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
          <span>Decimal-Exact • Idempotent</span>
        </div>
      </aside>

      {/* Mobile & Tablet Top Header (< lg) */}
      <header className="lg:hidden sticky top-0 z-30 bg-[var(--ops-rail)] text-white border-b border-[var(--ops-rail-border)] px-4 h-14 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="เปิดเมนูนำทาง"
            className="p-2 -ml-2 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white min-h-[44px] min-w-[44px] flex items-center justify-center"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <div className="text-sm font-bold leading-tight truncate">
              {currentItem?.fullLabel ?? "Dorm Billing"}
            </div>
            <div className="text-[11px] text-slate-400 leading-tight truncate">
              Operations Workspace
            </div>
          </div>
        </div>

        <Link
          href="/tenant"
          className="inline-flex items-center gap-1 text-xs font-medium text-amber-200 bg-white/8 hover:bg-white/14 px-2.5 py-1.5 rounded-lg shrink-0"
        >
          <span>Tenant View</span>
          <ExternalLink className="h-3 w-3" />
        </Link>
      </header>

      {/* Mobile & Tablet Slide-Over Drawer (< lg) */}
      {drawerOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex"
          role="dialog"
          aria-modal="true"
          aria-label="เมนูนำทาง"
        >
          <div
            className="fixed inset-0 bg-slate-950/65"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative z-10 w-72 max-w-[82vw] bg-[var(--ops-rail)] text-slate-100 h-full flex flex-col shadow-2xl">
            <div className="px-5 py-4 border-b border-[var(--ops-rail-border)] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-lg bg-[var(--ops-accent)] flex items-center justify-center font-bold text-white text-xs">
                  DB
                </div>
                <div>
                  <div className="text-sm font-bold text-white">
                    Dorm Billing Engine
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Operations Workspace
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="ปิดเมนู"
                className="p-2 rounded-lg text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {renderLinks(() => setDrawerOpen(false))}

            <div className="px-4 py-4 border-t border-[var(--ops-rail-border)] text-xs text-slate-400 flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>Decimal-Exact • Idempotent</span>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Tab Bar (< md) */}
      <nav
        aria-label="แถบนำทางด้านล่าง"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-[var(--ops-surface)] border-t border-[var(--ops-border)] px-1 py-1.5 grid grid-cols-5"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active =
            item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);

          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-lg text-[11px] font-medium transition-colors ${
                active
                  ? "text-[var(--ops-accent)] bg-blue-50/70 font-semibold"
                  : "text-[var(--ops-ink-muted)] hover:text-[var(--ops-ink)]"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className="truncate max-w-full px-0.5">{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </>
  );
}
