"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Building2,
  ClipboardList,
  FileSpreadsheet,
  Gauge,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useAuth } from "@/lib/auth";

const navItems = [
  { href: "/", label: "ภาพรวม", fullLabel: "ภาพรวมผู้บริหาร", sub: "Executive Summary", icon: LayoutDashboard },
  { href: "/rooms", label: "ห้องพัก", fullLabel: "ห้องพัก & ผู้เช่า", sub: "Rooms & Tenants", icon: Building2 },
  { href: "/meters", label: "มิเตอร์", fullLabel: "จดมิเตอร์รายเดือน", sub: "Meter Readings", icon: Gauge },
  { href: "/invoices", label: "ใบแจ้งหนี้", fullLabel: "ใบแจ้งหนี้ & บิล", sub: "Invoices & Billing", icon: FileSpreadsheet },
  { href: "/tariffs", label: "เรตน้ำ-ไฟ", fullLabel: "อัตราค่าน้ำ-ค่าไฟ", sub: "Utility Tariffs", icon: SlidersHorizontal },
  { href: "/audit", label: "ประวัติ", fullLabel: "ประวัติการแก้ไข", sub: "Audit Trail", icon: ClipboardList },
];

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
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

  async function handleLogout() {
    await logout();
    setDrawerOpen(false);
    router.replace("/login");
  }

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
    </nav>
  );

  const renderFooter = () => (
    <div className="px-4 py-4 border-t border-[var(--ops-rail-border)] space-y-3">
      <div className="flex items-center gap-2 text-xs text-slate-300">
        <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
        <span className="truncate font-medium">
          {user?.display_name ?? "Owner"}
        </span>
      </div>
      <button
        type="button"
        onClick={handleLogout}
        className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold bg-white/8 text-slate-200 hover:bg-rose-500/20 hover:text-rose-200 transition-colors"
      >
        <LogOut className="h-3.5 w-3.5" />
        ออกจากระบบ (Logout)
      </button>
    </div>
  );

  return (
    <>
      {/* Desktop Persistent Sidebar (lg and up) */}
      <aside className="hidden lg:flex w-64 shrink-0 border-r border-[var(--ops-rail-border)] bg-[var(--ops-rail)] text-slate-100 flex-col sticky top-0 h-screen">
        <div className="px-6 py-5 border-b border-[var(--ops-rail-border)]">
          <div className="flex items-center gap-3">
            <Image
              src="/images/logo-engine.webp"
              alt="Dorm Billing Engine Logo"
              width={36}
              height={36}
              className="h-9 w-9 rounded-lg object-cover shrink-0 ring-1 ring-white/15"
            />
            <div className="min-w-0">
              <div className="text-sm font-bold tracking-tight text-white truncate">
                Dorm Billing Engine
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                Owner Operations Only
              </div>
            </div>
          </div>
        </div>

        {renderLinks()}
        {renderFooter()}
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
              Owner Workspace
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-200 bg-white/8 hover:bg-rose-500/25 px-2.5 py-1.5 rounded-lg shrink-0"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>ออก</span>
        </button>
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
                <Image
                  src="/images/logo-engine.webp"
                  alt="Dorm Billing Engine Logo"
                  width={32}
                  height={32}
                  className="h-8 w-8 rounded-lg object-cover shrink-0 ring-1 ring-white/15"
                />
                <div>
                  <div className="text-sm font-bold text-white">
                    Dorm Billing Engine
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Owner Operations Only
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
            {renderFooter()}
          </div>
        </div>
      )}

      {/* Mobile Bottom Tab Bar (< md) */}
      <nav
        aria-label="แถบนำทางด้านล่าง"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-[var(--ops-surface)] border-t border-[var(--ops-border)] px-1 py-1.5 grid grid-cols-5"
      >
        {navItems.slice(0, 5).map((item) => {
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
