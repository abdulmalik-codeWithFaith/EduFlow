"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  Menu,
  Bell,
  Users,
  Clock,
  CheckCircle,
  AlertTriangle,
  AlertCircle,
  BookMarked,
  UserCheck,
  ArrowRight,
  RefreshCw,
  Loader2,
  GraduationCap,
} from "lucide-react";
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar } from "recharts";
import TeacherSidebar from "@/components/TeacherSidebar";
import { useTeacher } from "@/lib/useTeacher";
import { logoutUser } from "@/lib/loginUser";
import { getAcademicSession } from "@/lib/utils";
import { todayISO, formatDay } from "@/lib/attendance";
import {
  greeting,
  loadRawDashboard,
  summarizeDashboard,
  type RawDashboard,
} from "@/lib/teacherDashboard";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function Tip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-indigo-950 border border-indigo-800 rounded-xl px-3 py-2 text-xs shadow-xl">
      <p className="text-indigo-400 mb-1">{label}</p>
      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
      {payload.map((p: any) => (p.value == null ? null : <p key={p.name} className="font-black text-white">{p.value}%</p>))}
    </div>
  );
}

function EmptyChart({ text }: { text: string }) {
  return <div className="h-[180px] flex items-center justify-center text-center px-6"><p className="text-sm text-slate-400">{text}</p></div>;
}

export default function TeacherDashboard() {
  const router = useRouter();
  const { loading: authLoading, teacher, school } = useTeacher();
  const schoolId = school?.id;

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [raw, setRaw] = useState<RawDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);

  const classesKey = teacher?.classes.join("|") ?? "";
  const subjectsKey = teacher?.subjects.join("|") ?? "";

  const load = useCallback(async () => {
    if (!schoolId || !teacher) return;
    setLoading(true);
    setError(null);
    try {
      setRaw(await loadRawDashboard(schoolId, { classes: teacher.classes, subjects: teacher.subjects }));
      setLoadedAt(new Date());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load your dashboard.");
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolId, classesKey, subjectsKey]);

  useEffect(() => {
    load();
  }, [load]);

  const today = todayISO();
  const now = useMemo(() => new Date(), [raw]); // eslint-disable-line react-hooks/exhaustive-deps
  const data = useMemo(
    () => (raw && teacher ? summarizeDashboard(raw, { classes: teacher.classes, subjects: teacher.subjects }, today, now) : null),
    [raw, teacher, today, now]
  );

  const handleLogout = async () => {
    await logoutUser().catch(() => {});
    router.replace("/login");
  };

  if (authLoading || !teacher || !school) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 gap-3">
        <Loader2 className="w-7 h-7 text-indigo-600 animate-spin" />
        <p className="text-sm text-slate-500 font-medium">Loading…</p>
      </div>
    );
  }

  const subjectsLabel = teacher.subjects.length ? teacher.subjects.slice(0, 2).join(", ") + (teacher.subjects.length > 2 ? ` +${teacher.subjects.length - 2}` : "") : "No subjects yet";
  const sidebarProps = { teacherName: teacher.name, subjectsLabel, schoolName: school.name, onLogout: handleLogout };
  const unmarked = data ? data.classes.filter((c) => c.students > 0 && !c.marked) : [];
  const noClasses = teacher.classes.length === 0;
  const hasWeekData = !!data && data.week.some((w) => w.rate !== null);
  const scoreData = data ? data.classes.filter((c) => c.avgScore !== null).map((c) => ({ class: c.name, avg: c.avgScore })) : [];

  const stats = [
    { label: "My Classes", value: String(teacher.classes.length), sub: "Assigned to you", icon: Users, color: "bg-indigo-100 text-indigo-600" },
    { label: "Total Students", value: data ? String(data.totalStudents) : "…", sub: "Across my classes", icon: BookMarked, color: "bg-blue-100 text-blue-600" },
    { label: "Avg Attendance", value: data ? (data.weekRate === null ? "—" : `${data.weekRate}%`) : "…", sub: "Last 7 days", icon: UserCheck, color: "bg-emerald-100 text-emerald-600" },
    { label: "Results Pending", value: data ? String(data.resultsPending) : "…", sub: "Classes to finish", icon: Clock, color: "bg-amber-100 text-amber-600" },
  ];

  return (
    <div className="flex h-screen bg-slate-50 overflow-hidden">
      <div className="hidden lg:flex flex-shrink-0"><TeacherSidebar {...sidebarProps} /></div>

      <AnimatePresence>
        {sidebarOpen && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSidebarOpen(false)} className="fixed inset-0 bg-black/60 z-40 lg:hidden" />
            <motion.div initial={{ x: -260 }} animate={{ x: 0 }} exit={{ x: -260 }} transition={{ type: "spring", damping: 28, stiffness: 260 }} className="fixed left-0 top-0 bottom-0 w-64 z-50 lg:hidden">
              <TeacherSidebar mobile onClose={() => setSidebarOpen(false)} {...sidebarProps} />
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <div className="flex-1 flex flex-col overflow-hidden">
        <header className="flex items-center justify-between px-6 py-4 bg-white border-b border-slate-100 gap-4 flex-shrink-0">
          <div className="flex items-center gap-4">
            <button onClick={() => setSidebarOpen(true)} className="lg:hidden p-2 text-slate-500 rounded-lg hover:bg-slate-100"><Menu className="w-5 h-5" /></button>
            <div>
              <h1 className="text-lg font-black text-slate-900">{greeting()}, {teacher.name.split(" ").slice(0, 2).join(" ")} 👋</h1>
              <p className="text-xs text-slate-400 mt-0.5">{formatDay(today, { weekday: "long", day: "numeric", month: "long" })} · {getAcademicSession().split("· ")[1]}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={load} disabled={loading} title={loadedAt ? `Updated ${loadedAt.toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true })}` : "Refresh"} className="p-2.5 rounded-xl hover:bg-slate-100 text-slate-500 disabled:opacity-60 transition-colors">
              <RefreshCw className={`w-5 h-5 ${loading ? "animate-spin" : ""}`} />
            </button>
            <Link href="/teacher/notices" className="relative p-2.5 rounded-xl hover:bg-slate-100 text-slate-500 transition-colors" title="Notices">
              <Bell className="w-5 h-5" />
              {data && data.notices.some((n) => n.urgent) && <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-red-500 rounded-full" />}
            </Link>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto px-4 md:px-6 py-6 space-y-6">
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
              <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
              <span className="flex-1">{error}</span>
              <button onClick={load} className="font-bold underline">Retry</button>
            </div>
          )}

          {noClasses ? (
            <div className="bg-white border border-slate-100 rounded-2xl py-16 px-6 text-center shadow-sm">
              <div className="w-16 h-16 bg-indigo-50 rounded-2xl flex items-center justify-center mx-auto mb-4"><GraduationCap className="w-8 h-8 text-indigo-500" /></div>
              <h3 className="font-black text-slate-900 text-lg">No classes assigned yet</h3>
              <p className="text-sm text-slate-500 mt-1 max-w-sm mx-auto">Your school admin assigns your classes and subjects on the Teachers page. They&apos;ll appear here as soon as that&apos;s done.</p>
            </div>
          ) : loading && !data ? (
            <div className="bg-white border border-slate-100 rounded-2xl py-24 flex flex-col items-center gap-3 shadow-sm">
              <Loader2 className="w-6 h-6 text-indigo-600 animate-spin" />
              <p className="text-sm text-slate-500">Loading your classes…</p>
            </div>
          ) : !data ? null : (
            <div className={`space-y-6 ${loading ? "opacity-60 transition-opacity" : "transition-opacity"}`}>
              {unmarked.length > 0 && (
                <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="flex items-center gap-3 px-5 py-4 bg-amber-50 border border-amber-200 rounded-2xl">
                  <AlertTriangle className="w-5 h-5 text-amber-500 flex-shrink-0" />
                  <p className="text-sm font-bold text-amber-800 flex-1">
                    {unmarked.length} class{unmarked.length > 1 ? "es haven't" : " hasn't"} been marked today — <span className="font-black">{unmarked.map((c) => c.name).join(", ")}</span>
                  </p>
                  <Link href="/teacher/classes" className="text-xs font-black text-amber-700 bg-amber-100 hover:bg-amber-200 px-3 py-1.5 rounded-lg transition-all whitespace-nowrap">Mark now →</Link>
                </motion.div>
              )}

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {stats.map((s, i) => (
                  <motion.div key={s.label} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.07, ease: [0.22, 1, 0.36, 1] }} className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm">
                    <div className={`w-11 h-11 ${s.color} rounded-xl flex items-center justify-center mb-3`}><s.icon className="w-5 h-5" /></div>
                    <p className="text-2xl font-black text-slate-900">{s.value}</p>
                    <p className="text-sm font-bold text-slate-700 mt-0.5">{s.label}</p>
                    <p className="text-xs text-slate-400">{s.sub}</p>
                  </motion.div>
                ))}
              </div>

              <div className="grid lg:grid-cols-3 gap-5">
                <div className="lg:col-span-2 bg-white border border-slate-100 rounded-2xl shadow-sm overflow-hidden">
                  <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
                    <div>
                      <h3 className="font-black text-slate-900 text-sm">My Classes Today</h3>
                      <p className="text-xs text-slate-400 mt-0.5">Mark attendance for each class</p>
                    </div>
                    <Link href="/teacher/classes" className="text-xs font-black text-indigo-600 hover:underline flex items-center gap-1">View all <ArrowRight className="w-3.5 h-3.5" /></Link>
                  </div>
                  <div className="divide-y divide-slate-50">
                    {data.classes.map((cls, i) => (
                      <motion.div key={cls.name} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.06 }} className="flex items-center gap-4 px-5 py-4 hover:bg-slate-50/70 transition-colors">
                        <div className={`w-11 h-11 rounded-xl flex items-center justify-center text-xs font-black flex-shrink-0 ${cls.marked ? "bg-emerald-100 text-emerald-700" : "bg-indigo-100 text-indigo-700"}`}>{cls.name.replace(/\s/g, "")}</div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="font-black text-slate-900 text-sm">{cls.name}</p>
                            {teacher.subjects.slice(0, 2).map((s) => <span key={s} className="text-xs font-bold bg-slate-100 text-slate-600 px-2 py-0.5 rounded-md">{s}</span>)}
                          </div>
                          <p className="text-xs text-slate-400 mt-0.5">
                            {cls.students} student{cls.students === 1 ? "" : "s"}
                            {cls.todayRecord ? ` · ${cls.todayRecord.present + cls.todayRecord.late} in, ${cls.todayRecord.absent} absent` : ""}
                            {cls.avgScore !== null ? ` · avg ${cls.avgScore}%` : ""}
                          </p>
                        </div>
                        {cls.students === 0 ? (
                          <span className="text-xs text-slate-400">No students</span>
                        ) : cls.marked ? (
                          <span className="flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200"><CheckCircle className="w-3 h-3" /> Marked</span>
                        ) : (
                          <Link href={`/teacher/classes?class=${encodeURIComponent(cls.name)}`} className="text-xs font-black bg-indigo-600 text-white px-3 py-1.5 rounded-lg hover:bg-indigo-700 transition-colors shadow-sm">Mark</Link>
                        )}
                      </motion.div>
                    ))}
                  </div>
                </div>

                <div className="bg-white border border-slate-100 rounded-2xl shadow-sm overflow-hidden">
                  <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
                    <h3 className="font-black text-slate-900 text-sm">Notices</h3>
                    <Link href="/teacher/notices" className="text-xs font-black text-indigo-600 hover:underline">See all</Link>
                  </div>
                  {data.notices.length === 0 ? (
                    <p className="text-sm text-slate-400 text-center py-12 px-4">No notices for teachers right now.</p>
                  ) : (
                    <div className="divide-y divide-slate-50">
                      {data.notices.map((n, i) => (
                        <motion.div key={n.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.07 }} className="px-5 py-3.5 hover:bg-slate-50 transition-colors">
                          <div className="flex items-start gap-2">
                            {n.urgent && <span className="w-1.5 h-1.5 rounded-full bg-red-500 mt-1.5 flex-shrink-0" />}
                            <div>
                              <p className="text-sm font-bold text-slate-900 leading-snug">{n.title}</p>
                              <p className="text-xs text-slate-400 mt-1">{n.from} · {n.when}</p>
                            </div>
                          </div>
                        </motion.div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="grid lg:grid-cols-2 gap-5">
                <div className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm">
                  <h3 className="font-black text-slate-900 text-sm mb-1">Attendance — Last 7 Days</h3>
                  <p className="text-xs text-slate-400 mb-4">Combined rate across my {teacher.classes.length} class{teacher.classes.length === 1 ? "" : "es"}</p>
                  {!hasWeekData ? <EmptyChart text="No attendance marked in the last 7 days." /> : (
                    <ResponsiveContainer width="100%" height={180}>
                      <AreaChart data={data.week}>
                        <defs><linearGradient id="tGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#6366f1" stopOpacity={0.2} /><stop offset="95%" stopColor="#6366f1" stopOpacity={0} /></linearGradient></defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                        <XAxis dataKey="day" tick={{ fontSize: 11, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "#94a3b8" }} axisLine={false} tickLine={false} unit="%" />
                        <Tooltip content={<Tip />} />
                        <Area type="monotone" dataKey="rate" stroke="#6366f1" strokeWidth={2.5} fill="url(#tGrad)" dot={{ fill: "#6366f1", r: 4 }} connectNulls name="rate" />
                      </AreaChart>
                    </ResponsiveContainer>
                  )}
                </div>

                <div className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm">
                  <h3 className="font-black text-slate-900 text-sm mb-1">Class Average Scores</h3>
                  <p className="text-xs text-slate-400 mb-4">{subjectsLabel} · {getAcademicSession().split("· ")[1]}</p>
                  {scoreData.length === 0 ? <EmptyChart text="Scores appear here once you enter results." /> : (
                    <ResponsiveContainer width="100%" height={180}>
                      <BarChart data={scoreData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                        <XAxis dataKey="class" tick={{ fontSize: 11, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "#94a3b8" }} axisLine={false} tickLine={false} unit="%" />
                        <Tooltip content={<Tip />} />
                        <Bar dataKey="avg" fill="#6366f1" radius={[6, 6, 0, 0]} maxBarSize={44} name="avg" />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </div>

              <div className="bg-white border border-slate-100 rounded-2xl shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100"><h3 className="font-black text-slate-900 text-sm">Recent Attendance</h3></div>
                {data.recent.length === 0 ? (
                  <p className="text-sm text-slate-400 text-center py-12">Nothing marked yet this week.</p>
                ) : (
                  <div className="divide-y divide-slate-50">
                    {data.recent.map((r, i) => (
                      <motion.div key={r.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.05 }} className="flex items-center gap-4 px-5 py-3.5 hover:bg-slate-50 transition-colors">
                        <div className="w-9 h-9 bg-emerald-50 text-emerald-600 rounded-xl flex items-center justify-center flex-shrink-0"><CheckCircle className="w-4 h-4" /></div>
                        <p className="flex-1 text-sm text-slate-700 font-medium"><span className="font-black">{r.class}</span> — {r.present} present, {r.late} late, {r.absent} absent{r.markedByName ? ` · by ${r.markedByName}` : ""}</p>
                        <p className="text-xs text-slate-400 flex-shrink-0">{r.date === today ? "Today" : formatDay(r.date, { weekday: "short", day: "numeric", month: "short" })}</p>
                      </motion.div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}