"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  School,
  LayoutDashboard,
  Users,
  UserCheck,
  CreditCard,
  BookOpen,
  Megaphone,
  BarChart3,
  Settings,
  X,
  LogOut,
  GraduationCap,
} from "lucide-react";
import { getInitials } from "@/lib/utils";

const navItems = [
  { icon: LayoutDashboard, label: "Dashboard", href: "/dashboard" },
  { icon: Users, label: "Students", href: "/dashboard/students" },
  { icon: GraduationCap, label: "Teachers", href: "/dashboard/teachers" },
  { icon: UserCheck, label: "Attendance", href: "/dashboard/attendance" },
  { icon: CreditCard, label: "Fees", href: "/dashboard/fees" },
  { icon: BookOpen, label: "Results", href: "/dashboard/results" },
  { icon: Megaphone, label: "Announcements", href: "/dashboard/announcements" },
  { icon: BarChart3, label: "Reports", href: "/dashboard/reports" },
  { icon: Settings, label: "Settings", href: "/dashboard/settings" },
];

export default function AdminSidebar({
  mobile,
  onClose,
  schoolName,
  adminName,
  adminEmail,
  onLogout,
}: {
  mobile?: boolean;
  onClose?: () => void;
  schoolName: string;
  adminName: string;
  adminEmail: string;
  onLogout: () => void;
}) {
  const pathname = usePathname();

  const isActive = (href: string) =>
    href === "/dashboard" ? pathname === "/dashboard" : pathname.startsWith(href);

  return (
    <aside
      className={`flex flex-col h-full bg-slate-950 border-r border-slate-800 ${
        mobile ? "w-full" : "w-64"
      }`}
    >
      <div className="flex items-center justify-between px-6 py-5 border-b border-slate-800">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="w-8 h-8 bg-gradient-to-br from-emerald-400 to-teal-500 rounded-lg flex items-center justify-center">
            <School className="w-4 h-4 text-white" />
          </div>
          <span className="font-black text-lg text-white tracking-tight">
            Edu<span className="text-emerald-400">Flow</span>
          </span>
        </Link>
        {mobile && (
          <button onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <div className="px-4 py-3 mx-3 mt-4 bg-slate-900 rounded-xl border border-slate-800">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 bg-emerald-500/20 rounded-lg flex items-center justify-center flex-shrink-0">
            <School className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="min-w-0">
            <p className="text-white text-xs font-bold truncate">{schoolName}</p>
            <p className="text-slate-500 text-xs">School Admin</p>
          </div>
        </div>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
        <p className="text-xs font-bold text-slate-600 uppercase tracking-widest px-3 mb-3">
          Main Menu
        </p>
        {navItems.map((item) => {
          const active = isActive(item.href);
          return (
            <Link
              key={item.label}
              href={item.href}
              onClick={onClose}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-all
                ${
                  active
                    ? "bg-emerald-600 text-white shadow-lg shadow-emerald-900/50"
                    : "text-slate-400 hover:text-white hover:bg-slate-800"
                }`}
            >
              <item.icon className="w-4 h-4 flex-shrink-0" />
              {item.label}
              {active && <div className="ml-auto w-1.5 h-1.5 rounded-full bg-white/60" />}
            </Link>
          );
        })}
      </nav>

      <div className="px-3 py-4 border-t border-slate-800">
        <div className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-800 group transition-all">
          <div className="w-8 h-8 bg-emerald-600 rounded-lg flex items-center justify-center text-white text-xs font-black flex-shrink-0">
            {getInitials(adminName, adminEmail)}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-white text-xs font-bold truncate">{adminName}</p>
            <p className="text-slate-500 text-xs truncate">{adminEmail}</p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            aria-label="Sign out"
            title="Sign out"
            className="p-1 -m-1 rounded-md"
          >
            <LogOut className="w-4 h-4 text-slate-600 hover:text-red-400 group-hover:text-red-400 transition-colors flex-shrink-0" />
          </button>
        </div>
      </div>
    </aside>
  );
}