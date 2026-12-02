"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  Menu,
  Download,
  FileText,
  UserCheck,
  Wallet,
  Award,
  Users,
  BarChart3,
  Printer,
  RefreshCw,
  CheckCircle,
  AlertCircle,
  AlertTriangle,
  Loader2,
  TrendingUp,
  TrendingDown,
  ArrowUpRight,
  ClipboardList,
} from "lucide-react";
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  RadarChart,
  Radar,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
} from "recharts";
import AdminSidebar from "@/components/AdminSidebar";
import { useSchoolAdmin } from "@/lib/useSchoolAdmin";
import { logoutUser } from "@/lib/loginUser";
import { csvCell, downloadCsv } from "@/lib/csv";
import { avatarColorFor, getInitials } from "@/lib/utils";
import { listPeriods, naira, type Period } from "@/lib/fees";
import { buildRows, classSubjectsFromTeachers, gradeDistribution, subjectAverages } from "@/lib/results";
import {
  attendanceSummary,
  classComparison,
  currentStudents,
  feeSummary,
  genderBreakdown,
  loadReportData,
  money,
  resultsSummary,
  type ReportData,
} from "@/lib/reports";

// ─── Small components ─────────────────────────────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function ChartTip({ active, payload, label, fmt }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2.5 text-xs shadow-xl">
      <p className="text-slate-400 font-semibold mb-1.5">{label}</p>
      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
      {payload.map((p: any) =>
        p.value == null ? null : (
          <p key={p.name} style={{ color: p.color ?? p.stroke }} className="font-bold">
            {p.name}: {fmt ? fmt(p.value, p.name) : p.value}
          </p>
        )
      )}
    </div>
  );
}

const pct = (v: number, _n?: string) => `${v}%`;
const naira2 = (v: number) => naira(v);

function MetricCard({
  label,
  value,
  sub,
  icon: Icon,
  color,
  delay,
}: {
  label: string;
  value: string;
  sub: string;
  icon: React.ElementType;
  color: string;
  delay: number;
}) {
  return (
    <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay, duration: 0.45, ease: [0.22, 1, 0.36, 1] }} className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm">
      <div className={`w-11 h-11 ${color} rounded-xl flex items-center justify-center mb-4`}>
        <Icon className="w-5 h-5" />
      </div>
      <p className="text-2xl font-black text-slate-900 mb-0.5">{value}</p>
      <p className="text-sm font-semibold text-slate-700 mb-0.5">{label}</p>
      <p className="text-xs text-slate-400">{sub}</p>
    </motion.div>
  );
}

function StatBox({ label, value, sub, tone = "slate" }: { label: string; value: string; sub: string; tone?: "slate" | "good" | "warn" }) {
  const badge = tone === "good" ? "bg-emerald-50 text-emerald-700" : tone === "warn" ? "bg-red-50 text-red-600" : "bg-slate-100 text-slate-600";
  return (
    <div className="bg-white border border-slate-100 rounded-2xl p-4 shadow-sm">
      <p className="text-2xl font-black text-slate-900 mb-0.5 truncate">{value}</p>
      <p className="text-sm font-bold text-slate-700">{label}</p>
      <span className={`mt-2 inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-full ${badge}`}>
        {tone === "good" && <TrendingUp className="w-3 h-3" />}
        {tone === "warn" && <TrendingDown className="w-3 h-3" />}
        {sub}
      </span>
    </div>
  );
}

function Empty({ text, height = 200 }: { text: string; height?: number }) {
  return (
    <div className="flex items-center justify-center text-center px-6" style={{ height }}>
      <p className="text-sm text-slate-400">{text}</p>
    </div>
  );
}

function ExportCard({
  label,
  desc,
  icon: Icon,
  color,
  delay,
  disabledReason,
  onExport,
}: {
  label: string;
  desc: string;
  icon: React.ElementType;
  color: string;
  delay: number;
  disabledReason?: string;
  onExport: () => void;
}) {
  const [done, setDone] = useState(false);
  return (
    <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay, duration: 0.4, ease: [0.22, 1, 0.36, 1] }} className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all flex flex-col gap-4">
      <div className="flex items-start justify-between">
        <div className={`w-11 h-11 rounded-xl flex items-center justify-center border ${color}`}><Icon className="w-5 h-5" /></div>
        <button
          onClick={() => {
            onExport();
            setDone(true);
            setTimeout(() => setDone(false), 2000);
          }}
          disabled={!!disabledReason}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black transition-all disabled:opacity-40 disabled:cursor-not-allowed ${done ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 hover:bg-slate-200 text-slate-700"}`}
        >
          {done ? <><CheckCircle className="w-3.5 h-3.5" />Downloaded</> : <><Download className="w-3.5 h-3.5" />CSV</>}
        </button>
      </div>
      <div>
        <p className="font-black text-slate-900 text-sm">{label}</p>
        <p className="text-xs text-slate-400 mt-0.5">{disabledReason ?? desc}</p>
      </div>
    </motion.div>
  );
}

const rateTone = (r: number | null) => (r === null ? "text-slate-300" : r >= 90 ? "text-emerald-600" : r >= 75 ? "text-amber-600" : "text-red-600");
const rateBar = (r: number | null) => (r === null ? "bg-slate-200" : r >= 90 ? "bg-emerald-500" : r >= 75 ? "bg-amber-400" : "bg-red-400");

// ─── Main Page ────────────────────────────────────────────────────────────────

type Tab = "overview" | "attendance" | "fees" | "results" | "export";

export default function ReportsPage() {
  const router = useRouter();
  const { loading: authLoading, admin, school } = useSchoolAdmin();
  const schoolId = school?.id;

  const periods = useMemo(() => listPeriods(6), []);
  const [period, setPeriod] = useState<Period>(periods[0]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<Tab>("overview");

  const [data, setData] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!schoolId) return;
    setLoading(true);
    setError(null);
    try {
      setData(await loadReportData(schoolId, period));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the report data.");
    } finally {
      setLoading(false);
    }
  }, [schoolId, period]);

  useEffect(() => {
    load();
  }, [load]);

  // ── Calculated figures ──────────────────────────────────────────────────────

  const calc = useMemo(() => {
    if (!data) return null;
    const subjectsByClass = classSubjectsFromTeachers(data.teachers);
    const rows = buildRows(data.students, data.results, subjectsByClass);
    const att = attendanceSummary(data.attendance, period);
    const fees = feeSummary(data.students, data.classFees, data.payments, period);
    const res = resultsSummary(rows);
    const classes = classComparison(data.students, data.teachers, att, fees, rows);
    const gender = genderBreakdown(data.students);
    const subjects = subjectAverages(rows);
    const grades = gradeDistribution(rows);
    const trend = att.byMonth.map((m, i) => ({ month: m.month, attendance: m.rate, feeRate: fees.byMonth[i]?.cumulativeRate ?? null }));
    return { rows, att, fees, res, classes, gender, subjects, grades, trend };
  }, [data, period]);

  const handleLogout = async () => {
    await logoutUser().catch(() => {});
    router.replace("/login");
  };

  // ── Exports (real CSV files) ────────────────────────────────────────────────

  const save = (name: string, header: string[], lines: (string | number | null)[][]) =>
    downloadCsv(`${name}-${period.id}.csv`, [header.map(csvCell).join(","), ...lines.map((l) => l.map((v) => csvCell(String(v ?? ""))).join(","))].join("\r\n"));

  const exportFullAcademic = () => {
    if (!data || !calc) return;
    const lines = currentStudents(data.students)
      .sort((a, b) => a.class.localeCompare(b.class, undefined, { numeric: true }) || a.name.localeCompare(b.name))
      .map((s) => {
        const a = calc.att.perStudent.get(s.id);
        const f = calc.fees.perStudent.get(s.id);
        const r = calc.rows.find((x) => x.id === s.id);
        return [
          s.name, s.admissionNo, s.class, s.gender,
          a && a.total ? Math.round((a.attended / a.total) * 100) : "",
          f?.fee ?? "", f?.paid ?? "", f?.balance ?? "", f?.status ?? "",
          r && r.entered ? r.average : "", r && r.entered ? r.grade : "", r?.position || "", r?.status ?? "",
        ];
      });
    save("full-academic-report", ["Student", "Admission No", "Class", "Gender", "Attendance %", "Term Fee", "Paid", "Balance", "Fee Status", "Average %", "Grade", "Position", "Result Status"], lines);
  };

  const exportAttendance = () => {
    if (!calc) return;
    save("attendance-summary", ["Class", "Teacher(s)", "Days Marked", "Attended", "Absent", "Rate %"],
      calc.classes.map((c) => { const a = calc.att.byClass[c.class]; return [c.class, c.teachers, a?.days ?? 0, a?.attended ?? 0, a?.absent ?? 0, a?.rate ?? ""]; }));
  };

  const exportFees = () => {
    if (!data || !calc?.fees.hasStructure) return;
    const lines = currentStudents(data.students)
      .filter((s) => calc.fees.perStudent.has(s.id))
      .sort((a, b) => (calc.fees.perStudent.get(b.id)!.balance) - (calc.fees.perStudent.get(a.id)!.balance))
      .map((s) => { const f = calc.fees.perStudent.get(s.id)!; return [s.name, s.admissionNo, s.class, s.parentName, s.parentPhone, f.fee, f.paid, f.balance, f.status]; });
    save("fee-collection", ["Student", "Admission No", "Class", "Parent", "Parent Phone", "Term Fee", "Paid", "Balance", "Status"], lines);
  };

  const exportResults = () => {
    if (!calc) return;
    const withScores = calc.rows.filter((r) => r.entered > 0);
    const subjects = [...new Set(withScores.flatMap((r) => r.scores.map((s) => s.subject)))];
    save("results-transcript", ["Student", "Admission No", "Class", ...subjects, "Total", "Average", "Grade", "Position", "Status"],
      withScores.map((r) => [r.name, r.admissionNo, r.class, ...subjects.map((sub) => r.scores.find((s) => s.subject === sub)?.total ?? ""), r.totalScore, r.average, r.grade, r.position || "", r.status]));
  };

  const exportClasses = () => {
    if (!calc) return;
    save("class-performance", ["Class", "Students", "Teacher(s)", "Attendance %", "Fee Collection %", "Average Score %"],
      calc.classes.map((c) => [c.class, c.students, c.teachers, c.attendance ?? "", c.feeRate ?? "", c.avgScore ?? ""]));
  };

  // ── Guard ───────────────────────────────────────────────────────────────────

  if (authLoading || !admin || !school) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 gap-3">
        <Loader2 className="w-7 h-7 text-emerald-600 animate-spin" />
        <p className="text-sm text-slate-500 font-medium">Loading…</p>
      </div>
    );
  }

  const sidebarProps = { schoolName: school.name, adminName: admin.name, adminEmail: admin.email, onLogout: handleLogout };
  const noStudents = !!calc && calc.gender.total === 0;

  const bestClass = calc ? [...calc.classes].filter((c) => c.attendance !== null).sort((a, b) => b.attendance! - a.attendance!)[0] : undefined;
  const worstClass = calc ? [...calc.classes].filter((c) => c.attendance !== null).sort((a, b) => a.attendance! - b.attendance!)[0] : undefined;
  const attClasses = calc ? calc.classes.filter((c) => c.attendance !== null) : [];

  const tabs: { id: Tab; label: string }[] = [
    { id: "overview", label: "Overview" },
    { id: "attendance", label: "Attendance" },
    { id: "fees", label: "Fees" },
    { id: "results", label: "Results" },
    { id: "export", label: "Export Reports" },
  ];

  return (
    <div className="flex h-screen print:h-auto print:block bg-slate-50 overflow-hidden print:overflow-visible">
      <div className="hidden lg:flex flex-shrink-0 print:hidden"><AdminSidebar {...sidebarProps} /></div>
      <AnimatePresence>
        {sidebarOpen && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSidebarOpen(false)} className="fixed inset-0 bg-black/60 z-40 lg:hidden print:hidden" />
            <motion.div initial={{ x: -280 }} animate={{ x: 0 }} exit={{ x: -280 }} transition={{ type: "spring", damping: 28, stiffness: 260 }} className="fixed left-0 top-0 bottom-0 w-72 z-50 lg:hidden print:hidden">
              <AdminSidebar mobile onClose={() => setSidebarOpen(false)} {...sidebarProps} />
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <div className="flex-1 flex flex-col overflow-hidden print:overflow-visible">
        <header className="flex items-center justify-between px-6 py-4 bg-white border-b border-slate-100 gap-4 flex-shrink-0 flex-wrap print:border-0">
          <div className="flex items-center gap-4">
            <button onClick={() => setSidebarOpen(true)} className="lg:hidden p-2 text-slate-500 rounded-lg hover:bg-slate-100 print:hidden"><Menu className="w-5 h-5" /></button>
            <div>
              <h1 className="text-lg font-black text-slate-900">Reports &amp; Analytics</h1>
              <p className="text-xs text-slate-400 mt-0.5">
                {school.name} · {period.label}
                {data && <span className="print:hidden"> · updated {data.loadedAt.toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true })}</span>}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:gap-3 flex-wrap print:hidden">
            <select
              value={period.id}
              onChange={(e) => setPeriod(periods.find((p) => p.id === e.target.value) ?? periods[0])}
              className="px-3 py-2.5 text-sm font-bold border-2 border-slate-200 rounded-xl bg-white text-slate-700 outline-none focus:border-emerald-400"
            >
              {periods.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
            <button onClick={load} disabled={loading} className="flex items-center gap-2 px-3 sm:px-4 py-2.5 border-2 border-slate-200 hover:border-slate-300 disabled:opacity-60 text-slate-700 font-bold rounded-xl text-sm transition-all">
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} /> <span className="hidden sm:inline">Refresh</span>
            </button>
            <button onClick={() => window.print()} disabled={loading || !calc} className="flex items-center gap-2 px-3 sm:px-4 py-2.5 border-2 border-slate-200 hover:border-slate-300 disabled:opacity-60 text-slate-700 font-bold rounded-xl text-sm transition-all">
              <Printer className="w-4 h-4" /> <span className="hidden sm:inline">Print / PDF</span>
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto print:overflow-visible px-4 md:px-6 py-6 space-y-6">
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
              <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
              <span className="flex-1">{error}</span>
              <button onClick={load} className="font-bold underline">Retry</button>
            </div>
          )}

          {loading && !calc ? (
            <div className="bg-white border border-slate-100 rounded-2xl py-24 flex flex-col items-center gap-3 shadow-sm">
              <Loader2 className="w-6 h-6 text-emerald-600 animate-spin" />
              <p className="text-sm text-slate-500">Crunching your numbers…</p>
            </div>
          ) : !calc ? null : noStudents ? (
            <div className="bg-white border border-slate-100 rounded-2xl py-16 px-6 text-center shadow-sm">
              <div className="w-16 h-16 bg-emerald-50 rounded-2xl flex items-center justify-center mx-auto mb-4"><Users className="w-8 h-8 text-emerald-500" /></div>
              <h3 className="font-black text-slate-900 text-lg">Nothing to report yet</h3>
              <p className="text-sm text-slate-500 mt-1 max-w-sm mx-auto">Reports are built from your students, attendance, fees and results. Add students to get started.</p>
              <Link href="/dashboard/students" className="inline-flex mt-6 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl text-sm">Go to Students</Link>
            </div>
          ) : (
            <div className={loading ? "opacity-60 transition-opacity" : "transition-opacity"}>
              <div className="space-y-6">
                {/* KPI cards */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <MetricCard label="Total Students" value={calc.gender.total.toLocaleString()} sub={`${data!.students.filter((s) => s.status === "Active").length} active`} icon={Users} color="bg-blue-100 text-blue-600" delay={0} />
                  <MetricCard label="Avg Attendance" value={calc.att.overallRate === null ? "—" : `${calc.att.overallRate}%`} sub={calc.att.days ? `Over ${calc.att.days} school day${calc.att.days === 1 ? "" : "s"}` : "No attendance recorded"} icon={UserCheck} color="bg-emerald-100 text-emerald-600" delay={0.06} />
                  <MetricCard label="Fee Collection" value={calc.fees.hasStructure ? money(calc.fees.collected) : "—"} sub={calc.fees.hasStructure ? `${calc.fees.rate ?? 0}% of ${money(calc.fees.expected)} expected` : "Fees not set for this term"} icon={Wallet} color="bg-amber-100 text-amber-600" delay={0.12} />
                  <MetricCard label="Academic Average" value={calc.res.average === null ? "—" : `${calc.res.average}%`} sub={`${calc.res.complete} complete result${calc.res.complete === 1 ? "" : "s"}`} icon={Award} color="bg-violet-100 text-violet-600" delay={0.18} />
                </div>

                {/* Tabs */}
                <div className="flex gap-1 bg-slate-100 p-1 rounded-xl w-fit max-w-full overflow-x-auto print:hidden">
                  {tabs.map((t) => (
                    <button key={t.id} onClick={() => setActiveTab(t.id)} className={`px-4 py-2 rounded-lg text-sm font-bold transition-all whitespace-nowrap ${activeTab === t.id ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>{t.label}</button>
                  ))}
                </div>

                <AnimatePresence mode="wait">
                  {/* ── OVERVIEW ── */}
                  {activeTab === "overview" && (
                    <motion.div key="ov" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-5">
                      <div className="grid lg:grid-cols-3 gap-5">
                        <div className="lg:col-span-2 bg-white border border-slate-100 rounded-2xl p-5 shadow-sm">
                          <div className="flex items-center justify-between mb-5 flex-wrap gap-2">
                            <div>
                              <h3 className="font-black text-slate-900 text-sm">Attendance vs Fee Collection</h3>
                              <p className="text-xs text-slate-400 mt-0.5">Monthly attendance rate, and fees collected so far as % of the term total</p>
                            </div>
                            <div className="flex gap-4 text-xs">
                              <span className="flex items-center gap-1.5 text-slate-500 font-medium"><span className="w-3 h-1 bg-emerald-500 rounded inline-block" />Attendance</span>
                              <span className="flex items-center gap-1.5 text-slate-500 font-medium"><span className="w-3 h-1 bg-amber-500 rounded inline-block" />Fees collected</span>
                            </div>
                          </div>
                          {calc.trend.every((t) => t.attendance === null && t.feeRate === null) ? (
                            <Empty text="Record attendance and fee payments to see this trend." height={210} />
                          ) : (
                            <ResponsiveContainer width="100%" height={210}>
                              <LineChart data={calc.trend}>
                                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                                <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
                                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "#94a3b8" }} axisLine={false} tickLine={false} unit="%" />
                                <Tooltip content={<ChartTip fmt={pct} />} />
                                <Line type="monotone" dataKey="attendance" stroke="#10b981" strokeWidth={2.5} dot={{ fill: "#10b981", r: 4 }} name="Attendance" connectNulls />
                                <Line type="monotone" dataKey="feeRate" stroke="#f59e0b" strokeWidth={2.5} dot={{ fill: "#f59e0b", r: 4 }} name="Fees collected" strokeDasharray="6 3" connectNulls />
                              </LineChart>
                            </ResponsiveContainer>
                          )}
                        </div>

                        <div className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm">
                          <h3 className="font-black text-slate-900 text-sm mb-1">Student Demographics</h3>
                          <p className="text-xs text-slate-400 mb-4">Gender breakdown</p>
                          <ResponsiveContainer width="100%" height={160}>
                            <PieChart>
                              <Pie
                                data={[
                                  { name: "Male", value: calc.gender.male, color: "#3b82f6" },
                                  { name: "Female", value: calc.gender.female, color: "#ec4899" },
                                  ...(calc.gender.other ? [{ name: "Other", value: calc.gender.other, color: "#94a3b8" }] : []),
                                ]}
                                cx="50%" cy="50%" innerRadius={48} outerRadius={72} paddingAngle={4} dataKey="value"
                              >
                                {["#3b82f6", "#ec4899", "#94a3b8"].map((c) => <Cell key={c} fill={c} />)}
                              </Pie>
                              <Tooltip formatter={(v) => [`${v} students`]} contentStyle={{ borderRadius: 10, fontSize: 11 }} />
                            </PieChart>
                          </ResponsiveContainer>
                          <div className="space-y-2 mt-2">
                            {[
                              { name: "Male", n: calc.gender.male, color: "#3b82f6" },
                              { name: "Female", n: calc.gender.female, color: "#ec4899" },
                              ...(calc.gender.other ? [{ name: "Other", n: calc.gender.other, color: "#94a3b8" }] : []),
                            ].map((g) => (
                              <div key={g.name} className="flex items-center justify-between">
                                <div className="flex items-center gap-2"><div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: g.color }} /><span className="text-xs font-semibold text-slate-600">{g.name}</span></div>
                                <span className="text-xs font-black text-slate-800">{g.n} <span className="text-slate-400 font-normal">({Math.round((g.n / calc.gender.total) * 100)}%)</span></span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm">
                        <div className="flex items-center justify-between mb-5 flex-wrap gap-2">
                          <div>
                            <h3 className="font-black text-slate-900 text-sm">Class Performance Comparison</h3>
                            <p className="text-xs text-slate-400 mt-0.5">Attendance rate, fee collection rate and academic average per class</p>
                          </div>
                          <div className="flex gap-3 text-xs">
                            {[["#10b981", "Attendance"], ["#f59e0b", "Fee rate"], ["#6366f1", "Avg score"]].map(([c, l]) => (
                              <span key={l} className="flex items-center gap-1.5 text-slate-500 font-medium"><span className="w-3 h-3 rounded-sm inline-block" style={{ backgroundColor: c }} />{l}</span>
                            ))}
                          </div>
                        </div>
                        <ResponsiveContainer width="100%" height={230}>
                          <BarChart data={calc.classes} barGap={3}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                            <XAxis dataKey="class" tick={{ fontSize: 11, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
                            <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "#94a3b8" }} axisLine={false} tickLine={false} unit="%" />
                            <Tooltip content={<ChartTip fmt={pct} />} />
                            <Bar dataKey="attendance" fill="#10b981" radius={[4, 4, 0, 0]} name="Attendance" maxBarSize={22} />
                            <Bar dataKey="feeRate" fill="#f59e0b" radius={[4, 4, 0, 0]} name="Fee rate" maxBarSize={22} />
                            <Bar dataKey="avgScore" fill="#6366f1" radius={[4, 4, 0, 0]} name="Avg score" maxBarSize={22} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>

                      <div className="grid lg:grid-cols-2 gap-5">
                        <div className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm">
                          <h3 className="font-black text-slate-900 text-sm mb-1">Subject Performance</h3>
                          <p className="text-xs text-slate-400 mb-3">Average score per subject, all classes</p>
                          {calc.subjects.length < 3 ? (
                            <Empty text="Enter scores for at least 3 subjects to see the radar." height={220} />
                          ) : (
                            <ResponsiveContainer width="100%" height={230}>
                              <RadarChart data={calc.subjects.slice(0, 8).map((s) => ({ subject: s.subject.split(" ")[0], score: s.average }))}>
                                <PolarGrid stroke="#e2e8f0" />
                                <PolarAngleAxis dataKey="subject" tick={{ fontSize: 10, fill: "#94a3b8" }} />
                                <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fontSize: 9, fill: "#94a3b8" }} />
                                <Radar name="Avg score" dataKey="score" stroke="#6366f1" fill="#6366f1" fillOpacity={0.2} strokeWidth={2} />
                                <Tooltip />
                              </RadarChart>
                            </ResponsiveContainer>
                          )}
                        </div>

                        <div className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm">
                          <div className="flex items-center gap-2 mb-4"><Award className="w-5 h-5 text-amber-500" /><h3 className="font-black text-slate-900 text-sm">Top 5 Students This Term</h3></div>
                          {calc.res.top.length === 0 ? (
                            <Empty text="No student has every subject entered yet." height={200} />
                          ) : (
                            <div className="space-y-3">
                              {calc.res.top.map((s, i) => (
                                <div key={s.id} className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl">
                                  <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-black flex-shrink-0 ${i === 0 ? "bg-amber-400 text-white" : i === 1 ? "bg-slate-300 text-slate-700" : i === 2 ? "bg-orange-400 text-white" : "bg-slate-200 text-slate-600"}`}>{i + 1}</div>
                                  <div className={`w-9 h-9 ${avatarColorFor(s.name)} rounded-xl flex items-center justify-center text-white text-xs font-black flex-shrink-0`}>{getInitials(s.name)}</div>
                                  <div className="flex-1 min-w-0"><p className="font-bold text-slate-900 text-sm truncate">{s.name}</p><p className="text-xs text-slate-400">{s.class}</p></div>
                                  <div className="text-right"><p className="font-black text-emerald-600 text-sm">{s.average}%</p><p className="text-xs text-slate-400">Avg</p></div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {/* ── ATTENDANCE ── */}
                  {activeTab === "attendance" && (
                    <motion.div key="att" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-5">
                      {calc.att.days === 0 ? (
                        <div className="bg-white border border-slate-100 rounded-2xl py-16 px-6 text-center shadow-sm">
                          <UserCheck className="w-10 h-10 text-slate-200 mx-auto mb-3" />
                          <p className="font-black text-slate-800">No attendance recorded for {period.label}</p>
                          <Link href="/dashboard/attendance" className="inline-flex mt-4 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl text-sm">Open Attendance</Link>
                        </div>
                      ) : (
                        <>
                          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                            <StatBox label="School Days" value={String(calc.att.days)} sub="With attendance marked" />
                            <StatBox label="Term Average" value={`${calc.att.overallRate}%`} sub={calc.att.overallRate! >= 85 ? "Above the 85% target" : "Below the 85% target"} tone={calc.att.overallRate! >= 85 ? "good" : "warn"} />
                            <StatBox label="Best Class" value={bestClass?.class ?? "—"} sub={bestClass ? `${bestClass.attendance}% rate` : "No data"} tone="good" />
                            <StatBox label="Needs Attention" value={attClasses.length > 1 ? worstClass!.class : "—"} sub={attClasses.length > 1 ? `${worstClass!.attendance}% — lowest` : "Needs 2+ classes"} tone={attClasses.length > 1 ? "warn" : "slate"} />
                          </div>

                          <div className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm">
                            <h3 className="font-black text-slate-900 text-sm mb-1">Monthly Attendance</h3>
                            <p className="text-xs text-slate-400 mb-5">Student-days attended vs absent, per month</p>
                            <ResponsiveContainer width="100%" height={240}>
                              <AreaChart data={calc.att.byMonth}>
                                <defs>
                                  <linearGradient id="pGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#10b981" stopOpacity={0.2} /><stop offset="95%" stopColor="#10b981" stopOpacity={0} /></linearGradient>
                                  <linearGradient id="aGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#ef4444" stopOpacity={0.15} /><stop offset="95%" stopColor="#ef4444" stopOpacity={0} /></linearGradient>
                                </defs>
                                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                                <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
                                <YAxis tick={{ fontSize: 11, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
                                <Tooltip content={<ChartTip />} />
                                <Area type="monotone" dataKey="attended" stroke="#10b981" strokeWidth={2.5} fill="url(#pGrad)" name="Attended" />
                                <Area type="monotone" dataKey="absent" stroke="#ef4444" strokeWidth={2} fill="url(#aGrad)" name="Absent" />
                              </AreaChart>
                            </ResponsiveContainer>
                          </div>

                          <div className="bg-white border border-slate-100 rounded-2xl shadow-sm overflow-hidden">
                            <div className="px-5 py-4 border-b border-slate-100"><h3 className="font-black text-slate-900 text-sm">Class-by-Class Breakdown</h3></div>
                            <div className="overflow-x-auto">
                              <table className="w-full text-sm">
                                <thead><tr className="bg-slate-50 border-b border-slate-100">{["Class", "Teacher", "Rate", "Attended", "Absent", "Days", "Status"].map((h) => <th key={h} className="text-left px-4 py-3 text-xs font-black text-slate-500 uppercase tracking-wide">{h}</th>)}</tr></thead>
                                <tbody className="divide-y divide-slate-50">
                                  {calc.classes.map((c) => {
                                    const a = calc.att.byClass[c.class];
                                    return (
                                      <tr key={c.class} className="hover:bg-slate-50 transition-colors">
                                        <td className="px-4 py-3"><span className="font-black text-slate-900 bg-slate-100 px-2.5 py-1 rounded-lg text-xs">{c.class}</span></td>
                                        <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">{c.teachers}</td>
                                        <td className="px-4 py-3">
                                          <div className="flex items-center gap-2">
                                            <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden"><div className={`h-full rounded-full ${rateBar(c.attendance)}`} style={{ width: `${c.attendance ?? 0}%` }} /></div>
                                            <span className={`text-xs font-black ${rateTone(c.attendance)}`}>{c.attendance === null ? "—" : `${c.attendance}%`}</span>
                                          </div>
                                        </td>
                                        <td className="px-4 py-3 text-xs font-semibold text-emerald-700">{a?.attended ?? "—"}</td>
                                        <td className="px-4 py-3 text-xs font-semibold text-red-600">{a?.absent ?? "—"}</td>
                                        <td className="px-4 py-3 text-xs text-slate-500">{a?.days ?? 0}</td>
                                        <td className="px-4 py-3">
                                          {c.attendance === null ? <span className="text-xs text-slate-400">Not marked</span> : <span className={`text-xs font-bold px-2 py-0.5 rounded-md ${c.attendance >= 90 ? "bg-emerald-50 text-emerald-700" : c.attendance >= 75 ? "bg-amber-50 text-amber-700" : "bg-red-50 text-red-600"}`}>{c.attendance >= 90 ? "▲ Good" : c.attendance >= 75 ? "● Monitor" : "▼ Low"}</span>}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        </>
                      )}
                    </motion.div>
                  )}

                  {/* ── FEES ── */}
                  {activeTab === "fees" && (
                    <motion.div key="fees" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-5">
                      {!calc.fees.hasStructure ? (
                        <div className="bg-white border border-slate-100 rounded-2xl py-16 px-6 text-center shadow-sm">
                          <Wallet className="w-10 h-10 text-slate-200 mx-auto mb-3" />
                          <p className="font-black text-slate-800">No fees set for {period.label}</p>
                          <p className="text-sm text-slate-500 mt-1">Set each class&apos;s fee on the Fees page and this report fills in automatically.</p>
                          <Link href="/dashboard/fees" className="inline-flex mt-4 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl text-sm">Open Fees</Link>
                        </div>
                      ) : (
                        <>
                          {calc.fees.unassigned > 0 && (
                            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                              <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                              {calc.fees.unassigned} student{calc.fees.unassigned === 1 ? " is" : "s are"} in a class with no fee set and {calc.fees.unassigned === 1 ? "isn't" : "aren't"} counted.
                            </div>
                          )}
                          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                            <StatBox label="Total Expected" value={money(calc.fees.expected)} sub={`${Object.values(calc.fees.byClass).reduce((a, c) => a + c.students, 0)} students`} />
                            <StatBox label="Collected" value={money(calc.fees.collected)} sub={`${calc.fees.rate ?? 0}% of target`} tone="good" />
                            <StatBox label="Outstanding" value={money(calc.fees.outstanding)} sub={`${calc.fees.defaulters} not fully paid`} tone={calc.fees.outstanding > 0 ? "warn" : "good"} />
                            <StatBox label="Defaulters" value={String(calc.fees.defaulters)} sub="Students with a balance" tone={calc.fees.defaulters > 0 ? "warn" : "good"} />
                          </div>

                          <div className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm">
                            <h3 className="font-black text-slate-900 text-sm mb-1">Collected Per Month</h3>
                            <p className="text-xs text-slate-400 mb-5">By date paid · {period.label}</p>
                            {calc.fees.collected === 0 ? <Empty text="No payments recorded for this term yet." height={240} /> : (
                              <ResponsiveContainer width="100%" height={240}>
                                <BarChart data={calc.fees.byMonth}>
                                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
                                  <YAxis tick={{ fontSize: 11, fill: "#94a3b8" }} axisLine={false} tickLine={false} tickFormatter={(v) => (v >= 1_000_000 ? `₦${v / 1_000_000}M` : `₦${v / 1000}k`)} />
                                  <Tooltip content={<ChartTip fmt={naira2} />} />
                                  <Bar dataKey="collected" fill="#10b981" radius={[6, 6, 0, 0]} name="Collected" maxBarSize={44} />
                                </BarChart>
                              </ResponsiveContainer>
                            )}
                          </div>

                          <div className="bg-white border border-slate-100 rounded-2xl shadow-sm overflow-hidden">
                            <div className="px-5 py-4 border-b border-slate-100"><h3 className="font-black text-slate-900 text-sm">Collection by Class</h3></div>
                            <div className="overflow-x-auto">
                              <table className="w-full text-sm">
                                <thead><tr className="bg-slate-50 border-b border-slate-100">{["Class", "Students", "Fee", "Expected", "Collected", "Outstanding", "Rate"].map((h) => <th key={h} className="text-left px-4 py-3 text-xs font-black text-slate-500 uppercase tracking-wide">{h}</th>)}</tr></thead>
                                <tbody className="divide-y divide-slate-50">
                                  {Object.entries(calc.fees.byClass).sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true })).map(([cls, c]) => (
                                    <tr key={cls} className="hover:bg-slate-50 transition-colors">
                                      <td className="px-4 py-3"><span className="font-black text-slate-900 bg-slate-100 px-2.5 py-1 rounded-lg text-xs">{cls}</span></td>
                                      <td className="px-4 py-3 text-xs text-slate-600">{c.students}</td>
                                      <td className="px-4 py-3 text-xs font-semibold text-slate-700 whitespace-nowrap">{naira(c.fee)}</td>
                                      <td className="px-4 py-3 text-xs font-semibold text-slate-700 whitespace-nowrap">{naira(c.expected)}</td>
                                      <td className="px-4 py-3 text-xs font-black text-emerald-700 whitespace-nowrap">{naira(c.collected)}</td>
                                      <td className="px-4 py-3 text-xs font-black text-red-600 whitespace-nowrap">{c.outstanding > 0 ? naira(c.outstanding) : "—"}</td>
                                      <td className="px-4 py-3">
                                        <div className="flex items-center gap-2">
                                          <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden"><div className={`h-full rounded-full ${rateBar(c.rate)}`} style={{ width: `${c.rate ?? 0}%` }} /></div>
                                          <span className={`text-xs font-black ${rateTone(c.rate)}`}>{c.rate ?? 0}%</span>
                                        </div>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        </>
                      )}
                    </motion.div>
                  )}

                  {/* ── RESULTS ── */}
                  {activeTab === "results" && (
                    <motion.div key="res" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-5">
                      {calc.res.complete === 0 ? (
                        <div className="bg-white border border-slate-100 rounded-2xl py-16 px-6 text-center shadow-sm">
                          <Award className="w-10 h-10 text-slate-200 mx-auto mb-3" />
                          <p className="font-black text-slate-800">No complete results for {period.label}</p>
                          <p className="text-sm text-slate-500 mt-1">A result counts once every subject has a score.</p>
                          <Link href="/dashboard/results" className="inline-flex mt-4 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl text-sm">Open Results</Link>
                        </div>
                      ) : (
                        <>
                          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                            <StatBox label="School Average" value={`${calc.res.average}%`} sub={`${calc.res.complete} of ${calc.res.total} students`} />
                            <StatBox label="Passed (≥50%)" value={String(calc.res.passed)} sub={`${Math.round((calc.res.passed / calc.res.complete) * 100)}% of complete results`} tone="good" />
                            <StatBox label="Below 40%" value={String(calc.res.failed)} sub="Need intervention" tone={calc.res.failed > 0 ? "warn" : "good"} />
                            <StatBox label="Grade A" value={String(calc.res.gradeA)} sub="Average 70% and above" tone="good" />
                          </div>

                          <div className="grid lg:grid-cols-2 gap-5">
                            <div className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm">
                              <h3 className="font-black text-slate-900 text-sm mb-1">Average by Class</h3>
                              <p className="text-xs text-slate-400 mb-4">Complete results only</p>
                              <ResponsiveContainer width="100%" height={Math.max(200, calc.classes.filter((c) => c.avgScore !== null).length * 36)}>
                                <BarChart data={calc.classes.filter((c) => c.avgScore !== null)} layout="vertical">
                                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" horizontal={false} />
                                  <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 10, fill: "#94a3b8" }} axisLine={false} tickLine={false} unit="%" />
                                  <YAxis dataKey="class" type="category" tick={{ fontSize: 11, fill: "#64748b", fontWeight: 700 }} axisLine={false} tickLine={false} width={52} />
                                  <Tooltip content={<ChartTip fmt={pct} />} />
                                  <Bar dataKey="avgScore" fill="#6366f1" radius={[0, 6, 6, 0]} name="Average" maxBarSize={20} />
                                </BarChart>
                              </ResponsiveContainer>
                            </div>
                            <div className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm">
                              <h3 className="font-black text-slate-900 text-sm mb-1">Grade Distribution</h3>
                              <p className="text-xs text-slate-400 mb-4">By overall grade</p>
                              <div className="space-y-2.5">
                                {calc.grades.map((g) => {
                                  const total = calc.grades.reduce((a, x) => a + x.count, 0);
                                  const p = total ? Math.round((g.count / total) * 100) : 0;
                                  return (
                                    <div key={g.grade}>
                                      <div className="flex justify-between text-xs mb-1"><span className="font-bold text-slate-700">{g.label}</span><span className="text-slate-500">{g.count} ({p}%)</span></div>
                                      <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden"><div className="h-full rounded-full" style={{ width: `${p}%`, backgroundColor: g.color }} /></div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        </>
                      )}
                    </motion.div>
                  )}

                  {/* ── EXPORT ── */}
                  {activeTab === "export" && (
                    <motion.div key="exp" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-6">
                      <div className="bg-gradient-to-br from-slate-900 to-slate-800 rounded-2xl p-6 flex items-center justify-between gap-4 flex-wrap">
                        <div>
                          <h3 className="font-black text-white text-base mb-1">{period.label}</h3>
                          <p className="text-slate-400 text-sm">Download spreadsheets (CSV, opens in Excel or Google Sheets), or print this page to save a PDF.</p>
                        </div>
                        <button onClick={() => window.print()} className="flex items-center gap-2 px-6 py-3 bg-emerald-500 hover:bg-emerald-400 text-white font-black rounded-xl text-sm shadow-lg shadow-emerald-900/40 transition-colors flex-shrink-0">
                          <Printer className="w-4 h-4" /> Print / Save PDF
                        </button>
                      </div>

                      <div>
                        <h3 className="font-black text-slate-800 text-sm mb-4">Spreadsheet Reports</h3>
                        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                          <ExportCard label="Full Academic Report" desc="One row per student: attendance, fees and results" icon={FileText} color="bg-blue-50 text-blue-700 border-blue-200" delay={0} onExport={exportFullAcademic} />
                          <ExportCard label="Attendance Summary" desc="Attendance per class for the term" icon={UserCheck} color="bg-emerald-50 text-emerald-700 border-emerald-200" delay={0.06} disabledReason={calc.att.days === 0 ? "No attendance recorded this term" : undefined} onExport={exportAttendance} />
                          <ExportCard label="Fee Collection Report" desc="Every student's fee, payments, balance and status" icon={Wallet} color="bg-amber-50 text-amber-700 border-amber-200" delay={0.12} disabledReason={!calc.fees.hasStructure ? "No fees set for this term" : undefined} onExport={exportFees} />
                          <ExportCard label="Results Transcript" desc="Subject totals, average, grade and position" icon={Award} color="bg-violet-50 text-violet-700 border-violet-200" delay={0.18} disabledReason={calc.rows.every((r) => r.entered === 0) ? "No scores entered this term" : undefined} onExport={exportResults} />
                          <ExportCard label="Class Performance Report" desc="Attendance, fee rate and average per class" icon={BarChart3} color="bg-teal-50 text-teal-700 border-teal-200" delay={0.24} onExport={exportClasses} />
                          <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }} className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all flex flex-col gap-4">
                            <div className="flex items-start justify-between">
                              <div className="w-11 h-11 rounded-xl flex items-center justify-center border bg-rose-50 text-rose-700 border-rose-200"><ClipboardList className="w-5 h-5" /></div>
                              <Link href="/dashboard/results" className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-black bg-slate-100 hover:bg-slate-200 text-slate-700">Open <ArrowUpRight className="w-3.5 h-3.5" /></Link>
                            </div>
                            <div>
                              <p className="font-black text-slate-900 text-sm">Student Report Cards</p>
                              <p className="text-xs text-slate-400 mt-0.5">Printed one student at a time from Results → open a student → Print / Save PDF</p>
                            </div>
                          </motion.div>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}