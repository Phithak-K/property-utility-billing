import Link from "next/link";
import { Home } from "lucide-react";

export default function NotFound() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-8 shadow-xs text-center space-y-4">
        <div className="text-4xl font-extrabold text-indigo-600 font-mono">404</div>
        <div>
          <h1 className="text-lg font-bold text-slate-900">ไม่พบหน้าที่คุณต้องการ</h1>
          <p className="text-sm text-slate-600 mt-1">
            หน้าเว็บนี้อาจถูกย้ายหรือไม่มีอยู่ในระบบ Dorm Billing Engine
          </p>
        </div>
        <Link
          href="/"
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold bg-slate-900 text-white hover:bg-slate-800"
        >
          <Home className="h-4 w-4" />
          กลับหน้าภาพรวม
        </Link>
      </div>
    </div>
  );
}
