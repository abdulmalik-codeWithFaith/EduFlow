"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { School, LayoutDashboard, UserCheck, BookOpen, Megaphone, X, LogOut } from "lucide-react";
import { getInitials } from "@/lib/utils";

const TEACHER_NAV = [
  { icon: LayoutDashboard, label: "Dashboard", href: "/teacher" },
  { icon: UserCheck, label: "My Classes", href: "/teacher/classes" },
  { icon: BookOpen, label: "Results Entry", href: "/teacher/results" },
  { icon: Megaphone, label: "Notices", href: "/teacher/notices" },
];

export default function TeacherSidebar({
  mobile,
  onClose,
  teacherName,
  subjectsLabel,
  schoolName,
  onLogout,
}: {
  mobile?: boolean;
  onClose?: () => void;
  teacherName: string;
  subjectsLabel: string;
  schoolName: string;
  onLogout: () => void;
}) {
  const pathname = usePathname();
  const isActive = (href: string) => (href === "/teacher" ? pathname === "/teacher" : pathname.startsWith(href));

  return (
    <aside className={`flex flex-col h-full bg-indigo-950 border-r border-indigo-900/60 ${mobile ? "w-full" : "w-60"}`}>
      <div className="flex items-center justify-between px-5 py-5 border-b border-indigo-900/60">
        <Link href="/teacher" className="flex items-center gap-2.5">
          <div className="w-8 h-8 bg-gradient-to-br from-indigo-400 to-violet-500 rounded-lg flex items-center justify-center">
            <School className="w-4 h-4 text-white" />
          </div>
          <span className="font-black text-lg text-white tracking-tight">Edu<span className="text-indigo-300">Flow</span></span>
        </Link>
        {mobile && <button onClick={onClose} className="text-indigo-400 hover:text-white"><X className="w-5 h-5" /></button>}
      </div>

      <div className="mx-3 mt-4 px-4 py-3 bg-indigo-900/50 rounded-xl border border-indigo-800/50">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 bg-gradient-to-br from-indigo-400 to-violet-500 rounded-xl flex items-center justify-center text-white text-xs font-black flex-shrink-0">
            {getInitials(teacherName)}
          </div>
          <div className="min-w-0">
            <p className="text-white text-xs font-black truncate">{teacherName}</p>
            <p className="text-indigo-400 text-xs truncate">{subjectsLabel}</p>
          </div>
        </div>
        <p className="text-indigo-500 text-[11px] mt-2 truncate">{schoolName}</p>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-0.5">
        <p className="text-xs font-bold text-indigo-600 uppercase tracking-widest px-3 mb-3">Menu</p>
        {TEACHER_NAV.map((item) => {
          const active = isActive(item.href);
          return (
            <Link
              key={item.label}
              href={item.href}
              onClick={onClose}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-all ${active ? "bg-indigo-500 text-white shadow-lg shadow-indigo-900/50" : "text-indigo-300 hover:text-white hover:bg-indigo-900/60"}`}
            >
              <item.icon className="w-4 h-4 flex-shrink-0" />
              {item.label}
              {active && <div className="ml-auto w-1.5 h-1.5 rounded-full bg-white/60" />}
            </Link>
          );
        })}
      </nav>

      <div className="px-3 py-4 border-t border-indigo-900/60">
        <button onClick={onLogout} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-indigo-900/60 group transition-all">
          <LogOut className="w-4 h-4 text-indigo-500 group-hover:text-red-400 transition-colors" />
          <span className="text-indigo-400 group-hover:text-white text-sm font-semibold transition-colors">Sign Out</span>
        </button>
      </div>
    </aside>
  );
}