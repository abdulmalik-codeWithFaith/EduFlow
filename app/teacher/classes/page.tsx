"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  Menu,
  X,
  Search,
  CheckCircle,
  Clock,
  Save,
  Loader2,
  RefreshCw,
  Users,
  AlertTriangle,
  AlertCircle,
  GraduationCap,
} from "lucide-react";
import TeacherSidebar from "@/components/TeacherSidebar";
import { useTeacher } from "@/lib/useTeacher";
import { logoutUser } from "@/lib/loginUser";
import { avatarColorFor, getInitials } from "@/lib/utils";
import { AttendanceError, formatDay, saveAttendance, todayISO, type AttendanceStatus } from "@/lib/attendance";
import {
  HISTORY_DAYS,
  loadRawClasses,
  summarizeClasses,
  type ClassView,
  type RawClasses,
} from "@/lib/teacherClasses";

const rateTone = (r: number | null) => (r === null ? "text-slate-400" : r >= 90 ? "text-emerald-600" : r >= 80 ? "text-amber-600" : "text-red-600");
const rateBar = (r: number | null) => (r === null ? "bg-slate-200" : r >= 90 ? "bg-emerald-500" : r >= 80 ? "bg-amber-400" : "bg-red-400");

// ─── Mark Attendance Modal ────────────────────────────────────────────────────

function MarkModal({
  cls,
  subjectsLabel,
  onClose,
  onSave,
}: {
  cls: ClassView;
  subjectsLabel: string;
  onClose: () => void;
  onSave: (records: Record<string, AttendanceStatus>) => Promise<void>;
}) {
  const [attendance, setAttendance] = useState<Record<string, AttendanceStatus>>(() => {
    const initial: Record<string, AttendanceStatus> = {};
    if (cls.todayRecord) for (const s of cls.roster) if (cls.todayRecord.records[s.id]) initial[s.id] = cls.todayRecord.records[s.id];
    return initial;
  });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const mark = (id: string, status: AttendanceStatus) =>
    setAttendance((p) => {
      const next = { ...p };
      if (next[id] === status) delete next[id];
      else next[id] = status;
      return next;
    });

  const markAll = (status: AttendanceStatus) => {
    const all: Record<string, AttendanceStatus> = {};
    cls.roster.forEach((s) => (all[s.id] = status));
    setAttendance(all);
  };

  const counts = useMemo(() => {
    const v = Object.values(attendance);
    const present = v.filter((x) => x === "present").length;
    const absent = v.filter((x) => x === "absent").length;
    const late = v.filter((x) => x === "late").length;
    return { present, absent, late, unmarked: cls.roster.length - present - absent - late };
  }, [attendance, cls.roster.length]);

  const q = search.trim().toLowerCase();
  const filtered = cls.roster.filter((s) => !q || s.name.toLowerCase().includes(q) || s.admissionNo.toLowerCase().includes(q));

  const handleSave = async () => {
    if (saving || saved || counts.unmarked > 0) return;
    setSaving(true);
    setError(null);
    try {
      await onSave(attendance);
      setSaved(true);
      setTimeout(onClose, 800);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save attendance.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4" onClick={saving ? undefined : onClose}>
      <motion.div initial={{ scale: 0.94, y: 20 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.94, y: 20 }} transition={{ type: "spring", damping: 28, stiffness: 280 }} className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 flex-shrink-0">
          <div>
            <h2 className="font-black text-slate-900 text-lg">Mark Attendance — {cls.name}</h2>
            <p className="text-xs text-slate-400 mt-0.5">{subjectsLabel} · Today, {formatDay(todayISO(), { weekday: "long", day: "numeric", month: "long" })}</p>
          </div>
          <button onClick={onClose} className="p-2 rounded-xl hover:bg-slate-100 text-slate-500"><X className="w-5 h-5" /></button>
        </div>

        <div className="grid grid-cols-4 gap-3 px-6 py-3 border-b border-slate-100 flex-shrink-0 bg-slate-50">
          {[
            { label: "Present", count: counts.present, cls: "text-emerald-700 bg-emerald-100" },
            { label: "Absent", count: counts.absent, cls: "text-red-700 bg-red-100" },
            { label: "Late", count: counts.late, cls: "text-amber-700 bg-amber-100" },
            { label: "Unmarked", count: counts.unmarked, cls: "text-slate-600 bg-slate-200" },
          ].map((s) => (
            <div key={s.label} className={`${s.cls} rounded-xl px-3 py-2 text-center`}>
              <div className="text-xl font-black">{s.count}</div>
              <div className="text-xs font-semibold">{s.label}</div>
            </div>
          ))}
        </div>

        <div className="px-6 py-3 border-b border-slate-100 flex items-center gap-3 flex-shrink-0 flex-wrap">
          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 flex-1 min-w-40">
            <Search className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search student…" className="text-xs bg-transparent outline-none text-slate-700 placeholder:text-slate-400 w-full" />
          </div>
          <span className="text-xs font-bold text-slate-400">Mark all:</span>
          {(["present", "absent", "late"] as AttendanceStatus[]).map((s) => (
            <button key={s} onClick={() => markAll(s)} className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all border capitalize ${s === "present" ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100" : s === "absent" ? "border-red-200 bg-red-50 text-red-700 hover:bg-red-100" : "border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100"}`}>{s}</button>
          ))}
          <button onClick={() => setAttendance({})} title="Clear all" className="text-xs text-slate-400 hover:text-slate-700 font-semibold flex items-center gap-1"><RefreshCw className="w-3.5 h-3.5" /></button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          <div className="space-y-2">
            {filtered.map((student, i) => {
              const s = attendance[student.id] ?? null;
              const rate = cls.studentRates[student.id];
              return (
                <motion.div key={student.id} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: Math.min(i, 15) * 0.02 }} className={`flex items-center gap-4 p-3 rounded-xl border-2 transition-all ${s === "present" ? "bg-emerald-50 border-emerald-200" : s === "absent" ? "bg-red-50 border-red-200" : s === "late" ? "bg-amber-50 border-amber-200" : "bg-white border-slate-100 hover:border-slate-200"}`}>
                  <div className={`w-9 h-9 ${avatarColorFor(student.name)} rounded-xl flex items-center justify-center text-white text-xs font-black flex-shrink-0`}>{getInitials(student.name)}</div>
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-slate-900 text-sm truncate">{student.name}</p>
                    <p className="text-xs text-slate-400">{student.admissionNo}{rate !== undefined && <> · <span className={`font-semibold ${rate >= 75 ? "text-emerald-600" : "text-red-500"}`}>{rate}% last {HISTORY_DAYS} days</span></>}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {([["present", "P", "emerald"], ["absent", "A", "red"], ["late", "L", "amber"]] as [AttendanceStatus, string, string][]).map(([val, lbl, col]) => (
                      <button key={lbl} onClick={() => mark(student.id, val)} aria-label={`Mark ${student.name} ${val}`} className={`w-8 h-8 rounded-lg text-xs font-black transition-all border-2 ${s === val ? (col === "emerald" ? "bg-emerald-500 text-white border-emerald-500" : col === "red" ? "bg-red-500 text-white border-red-500" : "bg-amber-500 text-white border-amber-500") : col === "emerald" ? "border-emerald-200 text-emerald-600 hover:bg-emerald-50" : col === "red" ? "border-red-200 text-red-600 hover:bg-red-50" : "border-amber-200 text-amber-600 hover:bg-amber-50"}`}>{lbl}</button>
                    ))}
                  </div>
                </motion.div>
              );
            })}
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-100 flex-shrink-0 space-y-3">
          {error && <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-600"><AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />{error}</div>}
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-400">{counts.unmarked > 0 ? <>Mark the remaining <span className="font-bold text-slate-700">{counts.unmarked}</span> to save</> : "Everyone is marked — ready to save"}</p>
            <div className="flex gap-3">
              <button onClick={onClose} disabled={saving} className="px-5 py-2.5 border-2 border-slate-200 hover:border-slate-300 disabled:opacity-60 text-slate-700 font-bold rounded-xl text-sm transition-all">Cancel</button>
              <motion.button onClick={handleSave} disabled={saving || saved || counts.unmarked > 0} whileHover={{ scale: saving || counts.unmarked > 0 ? 1 : 1.02 }} whileTap={{ scale: saving || counts.unmarked > 0 ? 1 : 0.98 }} className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-black rounded-xl text-sm flex items-center gap-2 shadow-md transition-colors">
                {saving ? <><Loader2 className="w-4 h-4 animate-spin" />Saving…</> : saved ? <><CheckCircle className="w-4 h-4" />Saved!</> : <><Save className="w-4 h-4" />Save Attendance</>}
              </motion.button>
            </div>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

function ClassesContent() {
  const router = useRouter();
  const params = useSearchParams();
  const wantedClass = params.get("class");
  const { loading: authLoading, teacher, school } = useTeacher();
  const schoolId = school?.id;

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"today" | "history">("today");
  const [raw, setRaw] = useState<RawClasses | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [markingName, setMarkingName] = useState<string | null>(null);
  const autoOpened = useRef(false);

  const classesKey = teacher?.classes.join("|") ?? "";

  const load = useCallback(async () => {
    if (!schoolId || !teacher) return;
    setLoading(true);
    setError(null);
    try {
      setRaw(await loadRawClasses(schoolId, teacher.classes));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load your classes.");
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolId, classesKey]);

  useEffect(() => {
    load();
  }, [load]);

  const today = todayISO();
  const summary = useMemo(() => (raw && teacher ? summarizeClasses(raw, teacher.classes, today) : null), [raw, teacher, today]);

  // Arriving from the dashboard's "Mark" button: open that class straight away
  useEffect(() => {
    if (!summary || autoOpened.current || !wantedClass) return;
    autoOpened.current = true;
    const target = summary.classes.find((c) => c.name === wantedClass);
    if (target && target.students > 0) setMarkingName(target.name);
    router.replace("/teacher/classes");
  }, [summary, wantedClass, router]);

  const handleLogout = async () => {
    await logoutUser().catch(() => {});
    router.replace("/login");
  };

  const markingClass = summary?.classes.find((c) => c.name === markingName) ?? null;

  const handleSave = async (records: Record<string, AttendanceStatus>) => {
    if (!schoolId || !teacher || !markingName) throw new AttendanceError("Not signed in.");
    try {
      await saveAttendance(schoolId, todayISO(), markingName, records, { uid: teacher.uid, name: teacher.name });
    } catch (err) {
      if (err instanceof AttendanceError && /permission/i.test(err.message)) {
        throw new AttendanceError("Your school's access rules blocked saving. Ask your admin to publish the latest Firestore rules.");
      }
      throw err;
    }
    await load();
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
  const unmarked = summary ? summary.classes.filter((c) => c.students > 0 && !c.marked) : [];
  const noClasses = teacher.classes.length === 0;

  const stats = summary
    ? [
        { label: "Total Students", value: String(summary.totalStudents), color: "text-indigo-700 bg-indigo-50 border-indigo-200" },
        { label: "Marked Today", value: `${summary.markedToday}/${summary.withStudents}`, color: "text-emerald-700 bg-emerald-50 border-emerald-200" },
        { label: "Best Attendance", value: summary.best ? `${summary.best.name} · ${summary.best.recentRate}%` : "—", color: "text-blue-700 bg-blue-50 border-blue-200" },
        { label: "Needs Attention", value: summary.needsAttention ? `${summary.needsAttention.name} · ${summary.needsAttention.recentRate}%` : "—", color: "text-amber-700 bg-amber-50 border-amber-200" },
      ]
    : [];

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
              <h1 className="text-lg font-black text-slate-900">My Classes &amp; Attendance</h1>
              <p className="text-xs text-slate-400 mt-0.5">{formatDay(today, { weekday: "long", day: "numeric", month: "long" })}{summary ? ` · ${summary.markedToday}/${summary.withStudents} classes marked` : ""}</p>
            </div>
          </div>
          <button onClick={load} disabled={loading} title="Refresh" className="p-2.5 rounded-xl hover:bg-slate-100 text-slate-500 disabled:opacity-60 transition-colors"><RefreshCw className={`w-5 h-5 ${loading ? "animate-spin" : ""}`} /></button>
        </header>

        <main className="flex-1 overflow-y-auto px-4 md:px-6 py-6 space-y-5">
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
              <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" /><span className="flex-1">{error}</span><button onClick={load} className="font-bold underline">Retry</button>
            </div>
          )}

          {noClasses ? (
            <div className="bg-white border border-slate-100 rounded-2xl py-16 px-6 text-center shadow-sm">
              <div className="w-16 h-16 bg-indigo-50 rounded-2xl flex items-center justify-center mx-auto mb-4"><GraduationCap className="w-8 h-8 text-indigo-500" /></div>
              <h3 className="font-black text-slate-900 text-lg">No classes assigned yet</h3>
              <p className="text-sm text-slate-500 mt-1 max-w-sm mx-auto">Your school admin assigns your classes on the Teachers page.</p>
            </div>
          ) : loading && !summary ? (
            <div className="bg-white border border-slate-100 rounded-2xl py-24 flex flex-col items-center gap-3 shadow-sm"><Loader2 className="w-6 h-6 text-indigo-600 animate-spin" /><p className="text-sm text-slate-500">Loading your classes…</p></div>
          ) : !summary ? null : (
            <div className={`space-y-5 ${loading ? "opacity-60 transition-opacity" : "transition-opacity"}`}>
              {unmarked.length > 0 && (
                <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="flex items-center gap-3 px-5 py-4 bg-amber-50 border border-amber-200 rounded-2xl">
                  <AlertTriangle className="w-5 h-5 text-amber-500 flex-shrink-0" />
                  <p className="text-sm font-bold text-amber-800 flex-1">Pending today: <span className="font-black">{unmarked.map((c) => c.name).join(", ")}</span></p>
                </motion.div>
              )}

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {stats.map((s, i) => (
                  <motion.div key={s.label} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06 }} className={`border rounded-2xl p-4 shadow-sm ${s.color}`}>
                    <p className="text-xl font-black truncate">{s.value}</p>
                    <p className="text-xs font-bold mt-0.5 opacity-80">{s.label}</p>
                  </motion.div>
                ))}
              </div>

              <div className="flex gap-1 bg-slate-100 p-1 rounded-xl w-fit">
                {(["today", "history"] as const).map((t) => (
                  <button key={t} onClick={() => setActiveTab(t)} className={`px-4 py-2 rounded-lg text-sm font-bold transition-all ${activeTab === t ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>{t === "today" ? "Today's Classes" : "Attendance History"}</button>
                ))}
              </div>

              <AnimatePresence mode="wait">
                {activeTab === "today" && (
                  <motion.div key="today" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="grid sm:grid-cols-2 gap-4">
                    {summary.classes.map((cls, i) => (
                      <motion.div key={cls.name} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.07 }} className={`bg-white border-2 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all ${cls.marked ? "border-emerald-200" : "border-slate-200 hover:border-indigo-300"}`}>
                        <div className="flex items-start justify-between mb-4">
                          <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-xs font-black ${cls.marked ? "bg-emerald-100 text-emerald-700" : "bg-indigo-100 text-indigo-700"}`}>{cls.name.replace(/\s/g, "")}</div>
                          {cls.students === 0 ? <span className="text-xs font-bold text-slate-400 bg-slate-100 px-2.5 py-1 rounded-full">No students</span>
                            : cls.marked ? <span className="flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200"><CheckCircle className="w-3 h-3" /> Marked</span>
                            : <span className="flex items-center gap-1 text-xs font-bold text-amber-700 bg-amber-50 px-2.5 py-1 rounded-full border border-amber-200"><Clock className="w-3 h-3" /> Pending</span>}
                        </div>
                        <h3 className="font-black text-slate-900 text-lg">{cls.name}</h3>
                        <p className="text-xs text-slate-500 mt-0.5">{subjectsLabel}</p>
                        <div className="flex items-center gap-3 mt-3 text-xs text-slate-500">
                          <span className="flex items-center gap-1"><Users className="w-3.5 h-3.5" />{cls.students} student{cls.students === 1 ? "" : "s"}</span>
                          {cls.todayRecord && <><span>·</span><span>{cls.todayRecord.present + cls.todayRecord.late} in, {cls.todayRecord.absent} absent</span></>}
                        </div>
                        <div className="mt-4">
                          <div className="flex justify-between text-xs mb-1.5">
                            <span className="text-slate-500 font-medium">Last {HISTORY_DAYS} days</span>
                            <span className={`font-black ${rateTone(cls.recentRate)}`}>{cls.recentRate === null ? "No data" : `${cls.recentRate}%`}</span>
                          </div>
                          <div className="h-2 bg-slate-100 rounded-full overflow-hidden"><motion.div initial={{ width: 0 }} animate={{ width: `${cls.recentRate ?? 0}%` }} transition={{ duration: 0.8, ease: "easeOut", delay: i * 0.1 }} className={`h-full rounded-full ${rateBar(cls.recentRate)}`} /></div>
                        </div>
                        <button onClick={() => setMarkingName(cls.name)} disabled={cls.students === 0} className={`mt-4 w-full py-2.5 rounded-xl text-sm font-black transition-all disabled:opacity-40 disabled:cursor-not-allowed ${cls.marked ? "bg-slate-100 text-slate-600 hover:bg-slate-200" : "bg-indigo-600 text-white hover:bg-indigo-700 shadow-md shadow-indigo-100"}`}>
                          {cls.marked ? "Re-mark Attendance" : "Mark Attendance"}
                        </button>
                      </motion.div>
                    ))}
                  </motion.div>
                )}

                {activeTab === "history" && (
                  <motion.div key="history" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                    <div className="bg-white border border-slate-100 rounded-2xl shadow-sm overflow-hidden">
                      <div className="px-5 py-4 border-b border-slate-100">
                        <h3 className="font-black text-slate-900 text-sm">Attendance History</h3>
                        <p className="text-xs text-slate-400 mt-0.5">Attendance rate per class — the last {HISTORY_DAYS} days</p>
                      </div>
                      {summary.history.length === 0 ? (
                        <p className="text-sm text-slate-400 text-center py-14">No attendance recorded in the last {HISTORY_DAYS} days.</p>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-sm">
                            <thead>
                              <tr className="bg-slate-50 border-b border-slate-100">
                                <th className="text-left px-4 py-3 text-xs font-black text-slate-500 uppercase tracking-wide">Date</th>
                                {summary.classes.map((c) => <th key={c.name} className="px-4 py-3 text-xs font-black text-slate-500 uppercase tracking-wide text-center">{c.name}</th>)}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-50">
                              {summary.history.map((row, i) => (
                                <motion.tr key={row.date} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: Math.min(i, 10) * 0.04 }} className="hover:bg-slate-50 transition-colors">
                                  <td className="px-4 py-3 text-xs font-bold text-slate-700 whitespace-nowrap">{row.label}</td>
                                  {summary.classes.map((c) => {
                                    const rate = row.rates[c.name];
                                    return (
                                      <td key={c.name} className="px-4 py-3 text-center">
                                        {rate === null || rate === undefined ? <span className="text-xs text-slate-300">—</span> : <span className={`text-xs font-black px-2.5 py-1 rounded-full ${rate >= 90 ? "bg-emerald-50 text-emerald-700" : rate >= 80 ? "bg-amber-50 text-amber-700" : "bg-red-50 text-red-700"}`}>{rate}%</span>}
                                      </td>
                                    );
                                  })}
                                </motion.tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
        </main>
      </div>

      <AnimatePresence>
        {markingClass && <MarkModal key={markingClass.name} cls={markingClass} subjectsLabel={subjectsLabel} onClose={() => setMarkingName(null)} onSave={handleSave} />}
      </AnimatePresence>
    </div>
  );
}

export default function TeacherClassesPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-slate-50"><Loader2 className="w-6 h-6 text-indigo-600 animate-spin" /></div>}>
      <ClassesContent />
    </Suspense>
  );
}