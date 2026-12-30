import type { Metadata, Viewport } from "next";
import { Fraunces, Noto_Sans_Thai, Plus_Jakarta_Sans } from "next/font/google";
import { AppShell } from "@/components/AppShell";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-jakarta",
  display: "swap",
});

const fraunces = Fraunces({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-fraunces",
  display: "swap",
});

const notoThai = Noto_Sans_Thai({
  subsets: ["thai", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-noto-thai",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Dorm Billing Engine — ระบบบริหารบิลหอพักและอพาร์ตเมนต์",
  description:
    "Smart Dormitory & Apartment Recurring Billing System with Decimal-Exact Calculations, Idempotent Monthly Invoicing & Boutique Tenant Portal",
  icons: {
    icon: "/images/logo-engine.webp",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#141824",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="th"
      className={`${jakarta.variable} ${fraunces.variable} ${notoThai.variable}`}
    >
      <body className="antialiased overflow-x-hidden">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:rounded-lg focus:bg-[var(--ops-accent)] focus:text-white focus:text-sm focus:font-semibold"
        >
          ข้ามไปยังเนื้อหาหลัก (Skip to content)
        </a>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
