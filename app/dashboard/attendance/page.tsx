"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  Search,
  Menu,
  X,
  CheckCircle,
  Clock,
  Download,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  AlertCircle,
  Save,
  RefreshCw,
  Loader2,
  BarChart3,
  Users,
} from "lucide-react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
} from "recharts";
import AdminSidebar from "@/components/AdminSidebar";
import { useSchoolAdmin } from "@/lib/useSchoolAdmin";
import { logoutUser } from "@/lib/loginUser";
import { csvCell, downloadCsv } from "@/lib/csv";
import { avatarColorFor, getAcademicSession, getInitials } from "@/lib/utils";
import { CLASSES, subscribeStudents, type Student } from "@/lib/students";
import { subscribeTeachers, type Teacher } from "@/lib/teachers";
import {
  AttendanceError,
  addDays,
  attendanceRate,
  formatDay,
  saveAttendance,
  subscribeAttendance,
  summarizeDays,
  termStart,
  todayISO,
  type AttendanceRecord,
  type AttendanceStatus,
} from "@/lib/attendance";

// ─── Types ────────────────────────────────────────────────────────────────────

interface ClassRow {
  class: string;
  teacher: string;
  roster: Student[];
  record?: AttendanceRecord;
  total: number;
  present: number;
  absent: number;
  late: number;
  marked: boolean;
  rate: number | null;
}

const rateColor = (r: number) => (r >= 90 ? "text-emerald-600" : r >= 75 ? "text-amber-600" : "text-red-600");
const rateBar = (r: number) => (r >= 90 ? "bg-emerald-500" : r >= 75 ? "bg-amber-400" : "bg-red-400");

// ─── Mark Attendance Modal ────────────────────────────────────────────────────

function MarkAttendanceModal({
  row,
  date,
  onClose,
  onSave,
}: {
  row: ClassRow;
  date: string;
  onClose: () => void;
  onSave: (records: Record<string, AttendanceStatus>) => Promise<void>;
}) {
  const students = useMemo(
    () => [...row.roster].sort((a, b) => a.name.localeCompare(b.name)),
    [row.roster]
  );

  // Pre-fill when re-marking an existing record
  const [attendance, setAttendance] = useState<Record<string, AttendanceStatus>>(() => {
    const initial: Record<string, AttendanceStatus> = {};
    if (row.record) {
      for (const s of row.roster) {
        const v = row.record.records[s.id];
        if (v) initial[s.id] = v;
      }
    }
    return initial;
  });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mark = (id: string, status: AttendanceStatus) =>
    setAttendance((p) => {
      const next = { ...p };
      if (next[id] === status) delete next[id];
      else next[id] = status;
      return next;
    });

  const markAll = (status: AttendanceStatus) => {
    const all: Record<string, AttendanceStatus> = {};
    students.forEach((s) => (all[s.id] = status));
    setAttendance(all);
  };

  const counts = useMemo(() => {
    const vals = Object.values(attendance);
    const present = vals.filter((v) => v === "present").length;
    const absent = vals.filter((v) => v === "absent").length;
    const late = vals.filter((v) => v === "late").length;
    return { present, absent, late, unmarked: students.length - present - absent - late };
  }, [attendance, students]);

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
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4"
      onClick={saving ? undefined : onClose}
    >
      <motion.div
        initial={{ scale: 0.94, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.94, y: 20 }}
        transition={{ type: "spring", damping: 28, stiffness: 280 }}
        className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 flex-shrink-0">
          <div>
            <h2 className="font-black text-slate-900 text-lg">Mark Attendance — {row.class}</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Teacher: {row.teacher} ·{" "}
              {date === todayISO() ? "Today, " : ""}
              {formatDay(date, { weekday: "long", day: "numeric", month: "long" })}
            </p>
          </div>
          <button onClick={onClose} className="p-2 rounded-xl hover:bg-slate-100 text-slate-500">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-4 gap-3 px-6 py-4 border-b border-slate-100 flex-shrink-0">
          {[
            { label: "Present", count: counts.present, color: "text-emerald-600 bg-emerald-50" },
            { label: "Absent", count: counts.absent, color: "text-red-600 bg-red-50" },
            { label: "Late", count: counts.late, color: "text-amber-600 bg-amber-50" },
            { label: "Unmarked", count: counts.unmarked, color: "text-slate-600 bg-slate-100" },
          ].map((s) => (
            <div key={s.label} className={`${s.color} rounded-xl px-3 py-2.5 text-center`}>
              <div className="text-xl font-black">{s.count}</div>
              <div className="text-xs font-semibold mt-0.5">{s.label}</div>
            </div>
          ))}
        </div>

        <div className="px-6 py-3 border-b border-slate-100 flex items-center gap-2 flex-shrink-0 flex-wrap">
          <span className="text-xs font-bold text-slate-500 mr-1">Mark all as:</span>
          {(["present", "absent", "late"] as AttendanceStatus[]).map((s) => (
            <button
              key={s}
              onClick={() => markAll(s)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all border capitalize ${
                s === "present"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                  : s === "absent"
                  ? "border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
                  : "border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100"
              }`}
            >
              {s}
            </button>
          ))}
          <button onClick={() => setAttendance({})} className="ml-auto text-xs text-slate-400 hover:text-slate-700 font-semibold flex items-center gap-1">
            <RefreshCw className="w-3.5 h-3.5" /> Clear all
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          <div className="space-y-2">
            {students.map((student, i) => {
              const s = attendance[student.id] ?? null;
              return (
                <motion.div
                  key={student.id}
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: Math.min(i, 15) * 0.02 }}
                  className={`flex items-center gap-4 p-3 rounded-xl border-2 transition-all ${
                    s === "present"
                      ? "bg-emerald-50 border-emerald-200"
                      : s === "absent"
                      ? "bg-red-50 border-red-200"
                      : s === "late"
                      ? "bg-amber-50 border-amber-200"
                      : "bg-white border-slate-100 hover:border-slate-200"
                  }`}
                >
                  <div className={`w-9 h-9 ${avatarColorFor(student.name)} rounded-xl flex items-center justify-center text-white text-xs font-black flex-shrink-0`}>
                    {getInitials(student.name)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-slate-900 text-sm truncate">{student.name}</p>
                    <p className="text-xs text-slate-400">{student.admissionNo}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {(
                      [
                        ["present", "P", "emerald"],
                        ["absent", "A", "red"],
                        ["late", "L", "amber"],
                      ] as [AttendanceStatus, string, string][]
                    ).map(([val, lbl, col]) => (
                      <button
                        key={lbl}
                        onClick={() => mark(student.id, val)}
                        aria-label={`Mark ${student.name} ${val}`}
                        className={`w-8 h-8 rounded-lg text-xs font-black transition-all border-2 ${
                          s === val
                            ? col === "emerald"
                              ? "bg-emerald-500 text-white border-emerald-500"
                              : col === "red"
                              ? "bg-red-500 text-white border-red-500"
                              : "bg-amber-500 text-white border-amber-500"
                            : col === "emerald"
                            ? "border-emerald-200 text-emerald-600 hover:bg-emerald-50"
                            : col === "red"
                            ? "border-red-200 text-red-600 hover:bg-red-50"
                            : "border-amber-200 text-amber-600 hover:bg-amber-50"
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </motion.div>
              );
            })}
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-100 flex-shrink-0 space-y-3">
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-600">
              <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
              {error}
            </div>
          )}
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-400">
              {counts.unmarked > 0 ? (
                <>
                  Mark the remaining <span className="font-bold text-slate-700">{counts.unmarked}</span> student
                  {counts.unmarked === 1 ? "" : "s"} to save
                </>
              ) : (
                "Everyone is marked — ready to save"
              )}
            </p>
            <div className="flex gap-3">
              <button onClick={onClose} disabled={saving} className="px-5 py-2.5 border-2 border-slate-200 hover:border-slate-300 disabled:opacity-60 text-slate-700 font-bold rounded-xl text-sm transition-all">
                Cancel
              </button>
              <motion.button
                onClick={handleSave}
                disabled={saving || saved || counts.unmarked > 0}
                whileHover={{ scale: saving || counts.unmarked > 0 ? 1 : 1.02 }}
                whileTap={{ scale: saving || counts.unmarked > 0 ? 1 : 0.98 }}
                className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-black rounded-xl text-sm flex items-center gap-2 shadow-md shadow-emerald-100 transition-colors"
              >
                {saving ? (
                  <><Loader2 className="w-4 h-4 animate-spin" /> Saving…</>
                ) : saved ? (
                  <><CheckCircle className="w-4 h-4" /> Saved!</>
                ) : (
                  <><Save className="w-4 h-4" /> Save Attendance</>
                )}
              </motion.button>
            </div>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}

// ─── Chart tooltip ────────────────────────────────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function ChartTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2.5 text-xs shadow-xl">
      <p className="text-slate-400 font-semibold mb-1">{label}</p>
      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
      {payload.map((p: any) =>
        p.value == null ? null : (
          <p key={p.name} style={{ color: p.color }} className="font-bold capitalize">
            {p.name}: {p.value}%
          </p>
        )
      )}
    </div>
  );
}

function EmptyChart({ text }: { text: string }) {
  return (
    <div className="h-[200px] flex items-center justify-center text-center px-6">
      <p className="text-sm text-slate-400">{text}</p>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AttendancePage() {
  const router = useRouter();
  const { loading: authLoading, admin, school } = useSchoolAdmin();
  const schoolId = school?.id;

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"overview" | "mark" | "history">("overview");
  const [selectedDate, setSelectedDate] = useState(todayISO);
  const [filterMark, setFilterMark] = useState<"all" | "marked" | "unmarked">("all");
  const [searchClass, setSearchClass] = useState("");
  const [markingClass, setMarkingClass] = useState<string | null>(null);

  const [students, setStudents] = useState<Student[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [weekRecords, setWeekRecords] = useState<AttendanceRecord[]>([]);
  const [termRecords, setTermRecords] = useState<AttendanceRecord[]>([]);
  const [rosterLoading, setRosterLoading] = useState(true);
  const [weekLoading, setWeekLoading] = useState(true);
  const [termLoading, setTermLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Students + teachers (live)
  useEffect(() => {
    if (!schoolId) return;
    setRosterLoading(true);
    const unsubS = subscribeStudents(
      schoolId,
      (list) => {
        setStudents(list);
        setRosterLoading(false);
      },
      (m) => {
        setLoadError(m);
        setRosterLoading(false);
      }
    );
    const unsubT = subscribeTeachers(schoolId, setTeachers, () => {});
    return () => {
      unsubS();
      unsubT();
    };
  }, [schoolId]);

  // The 7 days ending on the selected date (also contains the selected day itself)
  useEffect(() => {
    if (!schoolId) return;
    setWeekLoading(true);
    return subscribeAttendance(
      schoolId,
      addDays(selectedDate, -6),
      selectedDate,
      (list) => {
        setWeekRecords(list);
        setLoadError(null);
        setWeekLoading(false);
      },
      (m) => {
        setLoadError(m);
        setWeekLoading(false);
      }
    );
  }, [schoolId, selectedDate]);

  // Whole term — only fetched while the History tab is open, to save reads
  useEffect(() => {
    if (!schoolId || activeTab !== "history") return;
    setTermLoading(true);
    return subscribeAttendance(
      schoolId,
      termStart(selectedDate),
      selectedDate,
      (list) => {
        setTermRecords(list);
        setTermLoading(false);
      },
      (m) => {
        setLoadError(m);
        setTermLoading(false);
      }
    );
  }, [schoolId, selectedDate, activeTab]);

  const isToday = selectedDate === todayISO();

  // ── Derived data ────────────────────────────────────────────────────────────

  const rows: ClassRow[] = useMemo(() => {
    const active = students.filter((s) => s.status === "Active");
    const dayRecords = weekRecords.filter((r) => r.date === selectedDate);

    return CLASSES.flatMap((cls) => {
      const roster = active.filter((s) => s.class === cls);
      const record = dayRecords.find((r) => r.class === cls);
      if (roster.length === 0 && !record) return [];

      const names = teachers.filter((t) => t.classes.includes(cls)).map((t) => t.name);
      const teacher = names.length === 0 ? "No teacher assigned" : names.length === 1 ? names[0] : `${names[0]} +${names.length - 1}`;

      const total = record ? record.total : roster.length;
      return [
        {
          class: cls,
          teacher,
          roster,
          record,
          total,
          present: record?.present ?? 0,
          absent: record?.absent ?? 0,
          late: record?.late ?? 0,
          marked: !!record,
          rate: record ? attendanceRate(record.present, record.late, record.total) : null,
        },
      ];
    });
  }, [students, teachers, weekRecords, selectedDate]);

  const totals = useMemo(() => {
    const m = rows.filter((r) => r.marked);
    const present = m.reduce((a, r) => a + r.present, 0);
    const absent = m.reduce((a, r) => a + r.absent, 0);
    const late = m.reduce((a, r) => a + r.late, 0);
    const total = m.reduce((a, r) => a + r.total, 0);
    return { present, absent, late, marked: m.length, rate: attendanceRate(present, late, total) };
  }, [rows]);

  const unmarkedRows = rows.filter((r) => !r.marked);

  const filteredRows = useMemo(() => {
    const q = searchClass.trim().toLowerCase();
    return rows.filter((r) => {
      if (filterMark === "marked" && !r.marked) return false;
      if (filterMark === "unmarked" && r.marked) return false;
      if (q && !r.class.toLowerCase().includes(q) && !r.teacher.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [rows, filterMark, searchClass]);

  const weekDays = useMemo(() => {
    const summaries = summarizeDays(weekRecords);
    return Array.from({ length: 7 }, (_, i) => {
      const date = addDays(selectedDate, i - 6);
      const s = summaries[date];
      return {
        date,
        day: date === todayISO() ? "Today" : formatDay(date, { weekday: "short" }),
        rate: s?.rate ?? null,
        present: s?.present ?? 0,
        absent: s?.absent ?? 0,
        late: s?.late ?? 0,
        hasData: !!s,
      };
    });
  }, [weekRecords, selectedDate]);

  const withData = weekDays.filter((d) => d.hasData && d.rate !== null);
  const bestDay = withData.length ? withData.reduce((a, b) => (b.rate! > a.rate! ? b : a)) : null;
  const worstDay = withData.length > 1 ? withData.reduce((a, b) => (b.rate! < a.rate! ? b : a)) : null;

  const termStats = useMemo(() => {
    const present = termRecords.reduce((a, r) => a + r.present, 0);
    const late = termRecords.reduce((a, r) => a + r.late, 0);
    const total = termRecords.reduce((a, r) => a + r.total, 0);

    const byMonth: Record<string, { present: number; late: number; total: number }> = {};
    for (const r of termRecords) {
      const k = r.date.slice(0, 7);
      const m = (byMonth[k] ??= { present: 0, late: 0, total: 0 });
      m.present += r.present;
      m.late += r.late;
      m.total += r.total;
    }
    const months = Object.keys(byMonth)
      .sort()
      .map((k) => ({
        month: formatDay(`${k}-01`, { month: "short" }),
        rate: attendanceRate(byMonth[k].present, byMonth[k].late, byMonth[k].total),
      }));

    return { average: attendanceRate(present, late, total), months };
  }, [termRecords]);

  // ── Actions ─────────────────────────────────────────────────────────────────

  const handleLogout = async () => {
    await logoutUser().catch(() => {});
    router.replace("/login");
  };

  const handleSave = async (records: Record<string, AttendanceStatus>) => {
    if (!schoolId || !admin || !markingClass) throw new AttendanceError("Not signed in.");
    await saveAttendance(schoolId, selectedDate, markingClass, records, { uid: admin.uid, name: admin.name });
  };

  const handleExport = () => {
    if (rows.length === 0) return;
    const header = ["Date", "Class", "Teacher", "Students", "Present", "Absent", "Late", "Rate %", "Status"];
    const lines = rows.map((r) =>
      [
        selectedDate, r.class, r.teacher, String(r.total), String(r.present), String(r.absent),
        String(r.late), r.rate === null ? "" : String(r.rate), r.marked ? "Marked" : "Pending",
      ]
        .map(csvCell)
        .join(",")
    );
    downloadCsv(`attendance-${selectedDate}.csv`, [header.map(csvCell).join(","), ...lines].join("\r\n"));
  };

  const openMark = (cls: string) => setMarkingClass(cls);

  // ── Guard / loading ─────────────────────────────────────────────────────────

  if (authLoading || !admin || !school) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 gap-3">
        <Loader2 className="w-7 h-7 text-emerald-600 animate-spin" />
        <p className="text-sm text-slate-500 font-medium">Loading…</p>
      </div>
    );
  }

  const sidebarProps = {
    schoolName: school.name,
    adminName: admin.name,
    adminEmail: admin.email,
    onLogout: handleLogout,
  };

  const loading = rosterLoading || weekLoading;
  const markingRow = rows.find((r) => r.class === markingClass) ?? null;

  const statCards = [
    { label: "Overall Rate", value: totals.rate === null ? "—" : `${totals.rate}%`, sub: isToday ? "Today" : "Selected day", big: true },
    { label: "Present", value: totals.present.toLocaleString(), sub: "Students in", textColor: "text-emerald-700", bg: "bg-emerald-50" },
    { label: "Absent", value: totals.absent.toLocaleString(), sub: "Not in school", textColor: "text-red-700", bg: "bg-red-50" },
    { label: "Late", value: totals.late.toLocaleString(), sub: "Came late", textColor: "text-amber-700", bg: "bg-amber-50" },
    { label: "Classes Marked", value: `${totals.marked}/${rows.length}`, sub: "Completed", textColor: "text-blue-700", bg: "bg-blue-50" },
  ];

  return (
    <div className="flex h-screen bg-slate-50 overflow-hidden">
      <div className="hidden lg:flex flex-shrink-0">
        <AdminSidebar {...sidebarProps} />
      </div>

      <AnimatePresence>
        {sidebarOpen && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSidebarOpen(false)} className="fixed inset-0 bg-black/60 z-40 lg:hidden" />
            <motion.div initial={{ x: -280 }} animate={{ x: 0 }} exit={{ x: -280 }} transition={{ type: "spring", damping: 28, stiffness: 260 }} className="fixed left-0 top-0 bottom-0 w-72 z-50 lg:hidden">
              <AdminSidebar mobile onClose={() => setSidebarOpen(false)} {...sidebarProps} />
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Header */}
        <header className="flex items-center justify-between px-6 py-4 bg-white border-b border-slate-100 gap-4 flex-shrink-0">
          <div className="flex items-center gap-4">
            <button onClick={() => setSidebarOpen(true)} className="lg:hidden p-2 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-slate-100">
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <h1 className="text-lg font-black text-slate-900">Attendance Management</h1>
              <p className="text-xs text-slate-400 mt-0.5">
                {formatDay(selectedDate, { weekday: "long", day: "numeric", month: "long", year: "numeric" })} ·{" "}
                {getAcademicSession().split("· ")[1]}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <input
              type="date"
              value={selectedDate}
              max={todayISO()}
              onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white text-slate-700 outline-none focus:border-emerald-400 transition-all"
            />
            <button
              onClick={handleExport}
              disabled={rows.length === 0}
              className="flex items-center gap-2 px-3 sm:px-4 py-2.5 border-2 border-slate-200 hover:border-slate-300 disabled:opacity-50 disabled:cursor-not-allowed text-slate-700 font-bold rounded-xl text-sm transition-all"
            >
              <Download className="w-4 h-4" /> <span className="hidden sm:inline">Export Report</span>
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto px-4 md:px-6 py-6 space-y-6">
          {loadError && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
              <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
              {loadError}
            </div>
          )}

          {loading ? (
            <div className="bg-white border border-slate-100 rounded-2xl py-24 flex flex-col items-center gap-3 shadow-sm">
              <Loader2 className="w-6 h-6 text-emerald-600 animate-spin" />
              <p className="text-sm text-slate-500">Loading attendance…</p>
            </div>
          ) : rows.length === 0 ? (
            <div className="bg-white border border-slate-100 rounded-2xl py-16 px-6 text-center shadow-sm">
              <div className="w-16 h-16 bg-emerald-50 rounded-2xl flex items-center justify-center mx-auto mb-4">
                <Users className="w-8 h-8 text-emerald-500" />
              </div>
              <h3 className="font-black text-slate-900 text-lg">No classes to mark yet</h3>
              <p className="text-sm text-slate-500 mt-1 max-w-sm mx-auto">
                Attendance is taken per class, so add your students first. Classes appear here as soon as they have students.
              </p>
              <Link href="/dashboard/students" className="inline-flex mt-6 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl text-sm">
                Go to Students
              </Link>
            </div>
          ) : (
            <>
              {/* Stat cards */}
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                {statCards.map((s, i) => (
                  <motion.div
                    key={s.label}
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.07, duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                    className={`rounded-2xl p-5 shadow-sm ${s.big ? "bg-emerald-600 shadow-emerald-200" : `${s.bg} border border-slate-100`}`}
                  >
                    <div className={`text-2xl font-black mb-0.5 ${s.big ? "text-white" : s.textColor}`}>{s.value}</div>
                    <div className={`text-sm font-bold ${s.big ? "text-white/90" : "text-slate-700"}`}>{s.label}</div>
                    <div className={`text-xs mt-0.5 ${s.big ? "text-white/70" : "text-slate-400"}`}>{s.sub}</div>
                    {s.big && (
                      <div className="mt-3 h-2 bg-white/20 rounded-full overflow-hidden">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${totals.rate ?? 0}%` }}
                          transition={{ duration: 1, delay: 0.5, ease: "easeOut" }}
                          className="h-full bg-white rounded-full"
                        />
                      </div>
                    )}
                  </motion.div>
                ))}
              </div>

              {/* Unmarked alert */}
              {unmarkedRows.length > 0 && (
                <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex items-start gap-3 p-4 bg-amber-50 border border-amber-200 rounded-2xl">
                  <AlertTriangle className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold text-amber-800 text-sm">
                      {unmarkedRows.length} class{unmarkedRows.length === 1 ? "" : "es"} haven&apos;t marked attendance {isToday ? "yet" : "for this day"}
                    </p>
                    <p className="text-xs text-amber-700 mt-0.5">{unmarkedRows.map((r) => r.class).join(", ")}</p>
                  </div>
                  <button
                    onClick={() => {
                      setActiveTab("mark");
                      setFilterMark("unmarked");
                    }}
                    className="ml-auto text-xs font-black text-amber-700 bg-amber-100 hover:bg-amber-200 px-3 py-1.5 rounded-lg transition-all whitespace-nowrap"
                  >
                    Mark now
                  </button>
                </motion.div>
              )}

              {/* Tabs */}
              <div className="flex gap-1 bg-slate-100 p-1 rounded-xl w-fit max-w-full overflow-x-auto">
                {(["overview", "mark", "history"] as const).map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setActiveTab(tab)}
                    className={`px-4 py-2 rounded-lg text-sm font-bold transition-all whitespace-nowrap ${activeTab === tab ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}
                  >
                    {tab === "mark" ? "Mark Attendance" : tab === "history" ? "History & Trends" : "Overview"}
                  </button>
                ))}
              </div>

              <AnimatePresence mode="wait">
                {/* ── OVERVIEW ── */}
                {activeTab === "overview" && (
                  <motion.div key="overview" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-5">
                    <div className="grid lg:grid-cols-2 gap-5">
                      <div className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm">
                        <h3 className="font-black text-slate-900 text-sm mb-1">Last 7 Days</h3>
                        <p className="text-xs text-slate-400 mb-5">Daily attendance rate</p>
                        {withData.length === 0 ? (
                          <EmptyChart text="No attendance has been marked in the last 7 days." />
                        ) : (
                          <ResponsiveContainer width="100%" height={200}>
                            <AreaChart data={weekDays}>
                              <defs>
                                <linearGradient id="aGrad" x1="0" y1="0" x2="0" y2="1">
                                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.2} />
                                  <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                                </linearGradient>
                              </defs>
                              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                              <XAxis dataKey="day" tick={{ fontSize: 11, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
                              <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "#94a3b8" }} axisLine={false} tickLine={false} unit="%" />
                              <Tooltip content={<ChartTooltip />} />
                              <Area type="monotone" dataKey="rate" stroke="#10b981" strokeWidth={2.5} fill="url(#aGrad)" name="rate" dot={{ fill: "#10b981", r: 4 }} connectNulls />
                            </AreaChart>
                          </ResponsiveContainer>
                        )}
                      </div>

                      <div className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm">
                        <h3 className="font-black text-slate-900 text-sm mb-1">Rate by Class</h3>
                        <p className="text-xs text-slate-400 mb-5">Classes marked on {formatDay(selectedDate, { day: "numeric", month: "short" })}</p>
                        {totals.marked === 0 ? (
                          <EmptyChart text="No class has been marked for this day yet." />
                        ) : (
                          <ResponsiveContainer width="100%" height={200}>
                            <BarChart data={rows.filter((r) => r.marked)}>
                              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                              <XAxis dataKey="class" tick={{ fontSize: 10, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
                              <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "#94a3b8" }} axisLine={false} tickLine={false} unit="%" />
                              <Tooltip content={<ChartTooltip />} />
                              <Bar dataKey="rate" fill="#6366f1" radius={[6, 6, 0, 0]} name="rate" maxBarSize={32} />
                            </BarChart>
                          </ResponsiveContainer>
                        )}
                      </div>
                    </div>

                    <div className="bg-white border border-slate-100 rounded-2xl shadow-sm overflow-hidden">
                      <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                        <h3 className="font-black text-slate-900 text-sm">{isToday ? "Today's" : "Daily"} Class Summary</h3>
                        <div className="flex items-center gap-1 text-xs font-semibold">
                          <span className="text-slate-400">{totals.marked} marked</span>
                          <span className="text-slate-300 mx-1">·</span>
                          <span className="text-amber-600">{rows.length - totals.marked} pending</span>
                        </div>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b border-slate-50 bg-slate-50">
                              {["Class", "Teacher", "Present", "Absent", "Late", "Rate", "Status"].map((h) => (
                                <th key={h} className="text-left px-4 py-3 text-xs font-black text-slate-500 uppercase tracking-wide">{h}</th>
                              ))}
                              <th className="px-4 py-3 text-right text-xs font-black text-slate-500 uppercase tracking-wide">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-50">
                            {rows.map((c, i) => (
                              <motion.tr key={c.class} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: Math.min(i, 14) * 0.03 }} className="hover:bg-slate-50 transition-colors">
                                <td className="px-4 py-3">
                                  <span className="font-black text-slate-900 bg-slate-100 px-2.5 py-1 rounded-lg text-xs">{c.class}</span>
                                </td>
                                <td className="px-4 py-3 text-xs text-slate-600 font-medium whitespace-nowrap">{c.teacher}</td>
                                {c.marked ? (
                                  <>
                                    <td className="px-4 py-3"><span className="text-xs font-black text-emerald-700 bg-emerald-50 px-2 py-1 rounded-md">{c.present}</span></td>
                                    <td className="px-4 py-3"><span className="text-xs font-black text-red-700 bg-red-50 px-2 py-1 rounded-md">{c.absent}</span></td>
                                    <td className="px-4 py-3"><span className="text-xs font-black text-amber-700 bg-amber-50 px-2 py-1 rounded-md">{c.late}</span></td>
                                    <td className="px-4 py-3">
                                      <div className="flex items-center gap-2">
                                        <div className="w-14 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                          <div className={`h-full rounded-full ${rateBar(c.rate ?? 0)}`} style={{ width: `${c.rate ?? 0}%` }} />
                                        </div>
                                        <span className={`text-xs font-black ${rateColor(c.rate ?? 0)}`}>{c.rate}%</span>
                                      </div>
                                    </td>
                                  </>
                                ) : (
                                  <td colSpan={4} className="px-4 py-3 text-xs text-slate-400">{c.total} students — not marked yet</td>
                                )}
                                <td className="px-4 py-3">
                                  {c.marked ? (
                                    <span className="inline-flex items-center gap-1 text-xs font-bold bg-emerald-50 text-emerald-700 px-2.5 py-1 rounded-full border border-emerald-200"><CheckCircle className="w-3 h-3" /> Marked</span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 text-xs font-bold bg-amber-50 text-amber-700 px-2.5 py-1 rounded-full border border-amber-200"><Clock className="w-3 h-3" /> Pending</span>
                                  )}
                                </td>
                                <td className="px-4 py-3 text-right">
                                  <button
                                    onClick={() => openMark(c.class)}
                                    disabled={c.roster.length === 0}
                                    className={`text-xs font-bold px-3 py-1.5 rounded-lg transition-all disabled:opacity-40 disabled:cursor-not-allowed ${c.marked ? "bg-slate-100 text-slate-600 hover:bg-slate-200" : "bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm"}`}
                                  >
                                    {c.marked ? "Re-mark" : "Mark"}
                                  </button>
                                </td>
                              </motion.tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* ── MARK ── */}
                {activeTab === "mark" && (
                  <motion.div key="mark" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-5">
                    <div className="bg-white border border-slate-100 rounded-2xl p-4 shadow-sm flex flex-wrap items-center gap-3">
                      <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 flex-1 min-w-48">
                        <Search className="w-4 h-4 text-slate-400 flex-shrink-0" />
                        <input value={searchClass} onChange={(e) => setSearchClass(e.target.value)} placeholder="Search class or teacher…" className="text-sm bg-transparent outline-none text-slate-700 placeholder:text-slate-400 w-full" />
                      </div>
                      <div className="flex gap-1 bg-slate-100 p-1 rounded-xl">
                        {(["all", "marked", "unmarked"] as const).map((f) => (
                          <button key={f} onClick={() => setFilterMark(f)} className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize transition-all ${filterMark === f ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>
                            {f}
                          </button>
                        ))}
                      </div>
                    </div>

                    {filteredRows.length === 0 ? (
                      <div className="bg-white border border-slate-100 rounded-2xl py-16 text-center shadow-sm">
                        <p className="font-bold text-slate-500">No classes match</p>
                        <p className="text-sm text-slate-400 mt-1">Try a different search or filter</p>
                      </div>
                    ) : (
                      <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                        {filteredRows.map((c, i) => (
                          <motion.div
                            key={c.class}
                            initial={{ opacity: 0, y: 16 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: Math.min(i, 12) * 0.05 }}
                            className={`bg-white border-2 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all cursor-pointer group ${c.marked ? "border-emerald-200 hover:border-emerald-300" : "border-slate-200 hover:border-amber-300"}`}
                            onClick={() => c.roster.length > 0 && openMark(c.class)}
                          >
                            <div className="flex items-center justify-between mb-3">
                              <span className="font-black text-slate-900 text-base">{c.class}</span>
                              {c.marked ? <CheckCircle className="w-5 h-5 text-emerald-500" /> : <Clock className="w-5 h-5 text-amber-500" />}
                            </div>
                            <p className="text-xs text-slate-500 mb-3 truncate">{c.teacher}</p>
                            <div className="grid grid-cols-3 gap-2 mb-4 text-center">
                              <div className="bg-emerald-50 rounded-lg py-1.5">
                                <div className="text-sm font-black text-emerald-700">{c.marked ? c.present : "–"}</div>
                                <div className="text-xs text-emerald-600">Present</div>
                              </div>
                              <div className="bg-red-50 rounded-lg py-1.5">
                                <div className="text-sm font-black text-red-700">{c.marked ? c.absent : "–"}</div>
                                <div className="text-xs text-red-600">Absent</div>
                              </div>
                              <div className="bg-amber-50 rounded-lg py-1.5">
                                <div className="text-sm font-black text-amber-700">{c.marked ? c.late : "–"}</div>
                                <div className="text-xs text-amber-600">Late</div>
                              </div>
                            </div>
                            <div className="h-2 bg-slate-100 rounded-full overflow-hidden mb-2">
                              <div className={`h-full rounded-full transition-all ${rateBar(c.rate ?? 0)}`} style={{ width: `${c.rate ?? 0}%` }} />
                            </div>
                            <div className="flex items-center justify-between">
                              <span className={`text-xs font-black ${c.rate === null ? "text-slate-400" : rateColor(c.rate)}`}>{c.rate === null ? "Not marked" : `${c.rate}%`}</span>
                              <span className="text-xs text-slate-400">{c.total} students</span>
                            </div>
                            <div className={`mt-4 w-full py-2 rounded-xl text-xs font-black text-center transition-all ${c.marked ? "bg-slate-100 text-slate-600 group-hover:bg-slate-200" : "bg-emerald-600 text-white group-hover:bg-emerald-700 shadow-sm"}`}>
                              {c.marked ? "Re-mark Attendance" : "Mark Attendance"}
                            </div>
                          </motion.div>
                        ))}
                      </div>
                    )}
                  </motion.div>
                )}

                {/* ── HISTORY ── */}
                {activeTab === "history" && (
                  <motion.div key="history" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-5">
                    <div className="grid lg:grid-cols-3 gap-5">
                      {[
                        { label: "Best Day (last 7 days)", value: bestDay ? formatDay(bestDay.date, { weekday: "long" }) : "—", sub: bestDay ? `${bestDay.rate}% attendance rate` : "No data yet", icon: TrendingUp, color: "text-emerald-600 bg-emerald-100" },
                        { label: "Lowest Day (last 7 days)", value: worstDay ? formatDay(worstDay.date, { weekday: "long" }) : "—", sub: worstDay ? `${worstDay.rate}% attendance rate` : "Needs 2+ days of data", icon: TrendingDown, color: "text-red-600 bg-red-100" },
                        { label: "Term Average", value: termLoading ? "…" : termStats.average === null ? "—" : `${termStats.average}%`, sub: termStats.average === null ? "No data yet" : termStats.average >= 85 ? "Above the 85% target" : "Below the 85% target", icon: BarChart3, color: "text-blue-600 bg-blue-100" },
                      ].map((s, i) => (
                        <motion.div key={s.label} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.08 }} className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm flex items-center gap-4">
                          <div className={`w-12 h-12 ${s.color} rounded-xl flex items-center justify-center flex-shrink-0`}>
                            <s.icon className="w-6 h-6" />
                          </div>
                          <div>
                            <p className="text-xs text-slate-400 font-medium">{s.label}</p>
                            <p className="font-black text-slate-900 text-lg leading-tight">{s.value}</p>
                            <p className="text-xs text-slate-500">{s.sub}</p>
                          </div>
                        </motion.div>
                      ))}
                    </div>

                    <div className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm">
                      <h3 className="font-black text-slate-900 text-sm mb-1">Term Trend</h3>
                      <p className="text-xs text-slate-400 mb-5">Monthly average attendance this term</p>
                      {termLoading ? (
                        <div className="h-[200px] flex items-center justify-center"><Loader2 className="w-5 h-5 text-emerald-600 animate-spin" /></div>
                      ) : termStats.months.length === 0 ? (
                        <EmptyChart text="No attendance has been recorded this term yet." />
                      ) : (
                        <ResponsiveContainer width="100%" height={200}>
                          <BarChart data={termStats.months}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                            <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
                            <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "#94a3b8" }} axisLine={false} tickLine={false} unit="%" />
                            <Tooltip content={<ChartTooltip />} />
                            <Bar dataKey="rate" fill="#6366f1" radius={[6, 6, 0, 0]} name="rate" maxBarSize={40} />
                          </BarChart>
                        </ResponsiveContainer>
                      )}
                    </div>

                    <div className="bg-white border border-slate-100 rounded-2xl shadow-sm overflow-hidden">
                      <div className="px-5 py-4 border-b border-slate-100">
                        <h3 className="font-black text-slate-900 text-sm">Weekly Breakdown</h3>
                        <p className="text-xs text-slate-400 mt-0.5">Day-by-day summary — the 7 days ending {formatDay(selectedDate, { day: "numeric", month: "short" })}</p>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b border-slate-50 bg-slate-50">
                              {["Day", "Present", "Late", "Absent", "Rate", "Status"].map((h) => (
                                <th key={h} className="text-left px-4 py-3 text-xs font-black text-slate-500 uppercase tracking-wide">{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-50">
                            {[...weekDays].reverse().map((d) => (
                              <tr key={d.date} className="hover:bg-slate-50 transition-colors">
                                <td className="px-4 py-3">
                                  <span className="font-bold text-sm text-slate-800">{formatDay(d.date, { weekday: "short", day: "numeric", month: "short" })}</span>
                                  {d.day === "Today" && <span className="ml-2 text-xs bg-emerald-100 text-emerald-700 font-bold px-2 py-0.5 rounded-full">Today</span>}
                                </td>
                                {d.hasData ? (
                                  <>
                                    <td className="px-4 py-3 font-semibold text-slate-700">{d.present.toLocaleString()}</td>
                                    <td className="px-4 py-3 font-semibold text-slate-700">{d.late}</td>
                                    <td className="px-4 py-3 font-semibold text-slate-700">{d.absent}</td>
                                    <td className="px-4 py-3">
                                      <div className="flex items-center gap-2">
                                        <div className="w-20 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                          <div className={`h-full rounded-full ${rateBar(d.rate ?? 0)}`} style={{ width: `${d.rate ?? 0}%` }} />
                                        </div>
                                        <span className={`text-xs font-black ${rateColor(d.rate ?? 0)}`}>{d.rate}%</span>
                                      </div>
                                    </td>
                                    <td className="px-4 py-3">
                                      {(d.rate ?? 0) >= 90 ? <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full">Excellent</span>
                                        : (d.rate ?? 0) >= 80 ? <span className="text-xs font-bold text-amber-700 bg-amber-50 px-2.5 py-1 rounded-full">Good</span>
                                        : <span className="text-xs font-bold text-red-700 bg-red-50 px-2.5 py-1 rounded-full">Low</span>}
                                    </td>
                                  </>
                                ) : (
                                  <td colSpan={5} className="px-4 py-3 text-xs text-slate-400">No attendance recorded</td>
                                )}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </>
          )}
        </main>
      </div>

      <AnimatePresence>
        {markingRow && (
          <MarkAttendanceModal
            key={`${markingRow.class}-${selectedDate}`}
            row={markingRow}
            date={selectedDate}
            onClose={() => setMarkingClass(null)}
            onSave={handleSave}
          />
        )}
      </AnimatePresence>
    </div>
  );
}