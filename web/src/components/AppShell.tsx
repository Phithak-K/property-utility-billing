"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AuthProvider, useAuth } from "@/lib/auth";
import { Sidebar } from "@/components/Sidebar";

interface AppShellProps {
  children: React.ReactNode;
}

function GuardedShell({ children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, ready } = useAuth();

  const isLoginPage = pathname === "/login";
  const isTenantZone = pathname.startsWith("/tenant");
  const isOwnerZone = !isLoginPage && !isTenantZone;

  useEffect(() => {
    if (!ready) return;

    // Owner routes strictly require OWNER role
    if (isOwnerZone) {
      if (!user) {
        router.replace("/login");
        return;
      }
      if (user.role === "TENANT") {
        router.replace("/tenant");
        return;
      }
    }

    // Already authenticated users on /login go straight to their own zone
    if (isLoginPage && user) {
      router.replace(user.role === "OWNER" ? "/" : "/tenant");
    }
  }, [ready, user, isOwnerZone, isLoginPage, router]);

  if (isLoginPage) {
    return <div id="main-content">{children}</div>;
  }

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

  // Block rendering Owner UI until OWNER session is verified
  if (!ready || !user || user.role !== "OWNER") {
    return (
      <div className="min-h-screen bg-[var(--ops-canvas)] flex items-center justify-center p-6">
        <div className="text-sm text-[var(--ops-ink-muted)] animate-pulse">
          กำลังตรวจสอบสิทธิ์ผู้ดูแลระบบ...
        </div>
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

export function AppShell({ children }: AppShellProps) {
  return (
    <AuthProvider>
      <GuardedShell>{children}</GuardedShell>
    </AuthProvider>
  );
}
