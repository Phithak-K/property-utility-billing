"use client";

import { usePathname } from "next/navigation";
import { Sidebar } from "@/components/Sidebar";

interface AppShellProps {
  children: React.ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const pathname = usePathname();
  const isTenantZone = pathname.startsWith("/tenant");

  if (isTenantZone) {
    return (
      <div
        id="main-content"
        className="min-h-screen bg-[var(--boutique-canvas)] text-[var(--boutique-ink)]"
      >
        {children}
      </div>
    );
  }

  return (
    <div className="flex flex-col lg:flex-row min-h-screen bg-[var(--ops-canvas)] text-[var(--ops-ink)]">
      <Sidebar />
      <main
        id="main-content"
        className="flex-1 min-w-0 px-4 py-5 sm:px-6 lg:px-8 lg:py-7 pb-24 md:pb-8"
      >
        {children}
      </main>
    </div>
  );
}
