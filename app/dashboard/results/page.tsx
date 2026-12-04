"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  Search,
  Menu,
  X,
  Download,
  ChevronLeft,
  ChevronRight,
  ArrowUpDown,
  Loader2,
  CheckCircle,
  AlertTriangle,
  AlertCircle,
  Eye,
  Pencil,
  Save,
  TrendingUp,
  TrendingDown,
  Award,
  Printer,
  ClipboardList,
  BookOpen,
  Users,
  Sparkles,
  EyeOff,
} from "lucide-react";
import {
  BarChart,
  Bar,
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
import { subscribeStudents, type Student } from "@/lib/students";
import { subscribeTeachers, type Teacher } from "@/lib/teachers";
import { listPeriods, type Period } from "@/lib/fees";
import {
  CA_MAX,
  EXAM_MAX,
  GRADE_BANDS,
  ResultError,
  buildRows,
  classAverages,
  classSubjectsFromTeachers,
  gradeDistribution,
  gradeFromScore,
  ordinal,
  printReportCard,
  publishMany,
  saveResult,
  setResultStatus,
  subjectAverages,
  subscribeResults,
  subscribeSubmissions,
  suggestRemark,
  submissionId,
  type ResultDoc,
  type ResultRow,
  type ResultStatus,
  type ScoreEntry,
  type SubmissionDoc,
} from "@/lib/results";

// ─── Small components ─────────────────────────────────────────────────────────

function GradeBadge({ grade }: { grade: string }) {
  const map: Record<string, string> = {
    A: "bg-emerald-50 text-emerald-700 border-emerald-200",
    B: "bg-blue-50 text-blue-700 border-blue-200",
    C: "bg-amber-50 text-amber-700 border-amber-200",
    D: "bg-orange-50 text-orange-700 border-orange-200",
    E: "bg-red-50 text-red-600 border-red-200",
    F: "bg-red-100 text-red-700 border-red-300",
  };
  return (
    <span className={`inline-flex items-center justify-center w-8 h-8 text-sm font-black rounded-lg border ${map[grade] ?? "bg-slate-100 text-slate-500 border-slate-200"}`}>
      {grade}
    </span>
  );
}

function StatusPill({ status }: { status: ResultStatus }) {
  const map = {
    Published: "bg-emerald-50 text-emerald-700 border-emerald-200",
    Draft: "bg-amber-50 text-amber-700 border-amber-200",
    Pending: "bg-slate-100 text-slate-600 border-slate-200",
  };
  const dots = { Published: "bg-emerald-500", Draft: "bg-amber-500", Pending: "bg-slate-400" };
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-full border ${map[status]}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${dots[status]}`} />
      {status}
    </span>
  );
}

const avgColor = (a: number) => (a >= 70 ? "text-emerald-600" : a >= 50 ? "text-amber-600" : "text-red-600");

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function ChartTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2.5 text-xs shadow-xl">
      <p className="text-slate-400 font-semibold mb-1">{label}</p>
      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
      {payload.map((p: any) => (
        <p key={p.name} style={{ color: p.color }} className="font-bold">{p.name}: {p.value}%</p>
      ))}
    </div>
  );
}

// ─── Enter Scores Modal ───────────────────────────────────────────────────────

function EnterScoresModal({
  row,
  period,
  onClose,
  onSave,
}: {
  row: ResultRow;
  period: Period;
  onClose: () => void;
  onSave: (scores: ScoreEntry[], remark: string) => Promise<void>;
}) {
  const [vals, setVals] = useState<Record<string, { ca: string; exam: string }>>(() => {
    const v: Record<string, { ca: string; exam: string }> = {};
    for (const s of row.scores) v[s.subject] = { ca: s.ca === null ? "" : String(s.ca), exam: s.exam === null ? "" : String(s.exam) };
    return v;
  });
  const [remark, setRemark] = useState(row.remark);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = (subject: string, field: "ca" | "exam", raw: string) => {
    const max = field === "ca" ? CA_MAX : EXAM_MAX;
    const digits = raw.replace(/\D/g, "");
    const next = digits === "" ? "" : String(Math.min(max, parseInt(digits, 10)));
    setVals((p) => ({ ...p, [subject]: { ...p[subject], [field]: next } }));
    setError(null);
  };

  const computed = useMemo(
    () =>
      row.scores.map((s) => {
        const v = vals[s.subject] ?? { ca: "", exam: "" };
        const total = v.ca !== "" && v.exam !== "" ? parseInt(v.ca, 10) + parseInt(v.exam, 10) : null;
        return { subject: s.subject, total, ...gradeFromScore(total) };
      }),
    [vals, row.scores]
  );

  const totals = useMemo(() => {
    const filled = computed.filter((s) => s.total !== null);
    const sum = filled.reduce((a, s) => a + (s.total ?? 0), 0);
    return { sum, avg: filled.length ? Math.round((sum / filled.length) * 10) / 10 : 0, filled: filled.length };
  }, [computed]);

  const handleSave = async () => {
    if (saving || saved) return;
    setSaving(true);
    setError(null);
    try {
      const entries: ScoreEntry[] = row.scores.map((s) => {
        const v = vals[s.subject] ?? { ca: "", exam: "" };
        return {
          subject: s.subject,
          ca: v.ca === "" ? null : parseInt(v.ca, 10),
          exam: v.exam === "" ? null : parseInt(v.exam, 10),
        };
      });
      await onSave(entries, remark);
      setSaved(true);
      setTimeout(onClose, 800);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
    } finally {
      setSaving(false);
    }
  };

  const noSubjects = row.scores.length === 0;

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4" onClick={saving ? undefined : onClose}>
      <motion.div
        initial={{ scale: 0.94, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.94, y: 20 }}
        transition={{ type: "spring", damping: 28, stiffness: 280 }}
        className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 ${avatarColorFor(row.name)} rounded-xl flex items-center justify-center text-white text-sm font-black`}>{getInitials(row.name)}</div>
            <div>
              <h2 className="font-black text-slate-900">{row.name}</h2>
              <p className="text-xs text-slate-400">{row.class} · {row.admissionNo} · {period.label}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-xl hover:bg-slate-100 text-slate-500"><X className="w-5 h-5" /></button>
        </div>

        {noSubjects ? (
          <div className="p-10 text-center">
            <BookOpen className="w-12 h-12 text-slate-200 mx-auto mb-3" />
            <p className="font-black text-slate-800">No subjects for {row.class} yet</p>
            <p className="text-sm text-slate-500 mt-1 max-w-sm mx-auto">
              A class&apos;s subjects come from its teachers. Assign teachers (with their subjects) to {row.class} on the Teachers page, then come back.
            </p>
            <Link href="/dashboard/teachers" className="inline-flex mt-5 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl text-sm">Go to Teachers</Link>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-3 px-6 py-3 border-b border-slate-100 flex-shrink-0 bg-slate-50">
              <div className="text-center"><p className="text-xl font-black text-slate-900">{totals.sum}</p><p className="text-xs text-slate-500">Total Score</p></div>
              <div className="text-center"><p className={`text-xl font-black ${totals.filled ? avgColor(totals.avg) : "text-slate-300"}`}>{totals.filled ? `${totals.avg}%` : "—"}</p><p className="text-xs text-slate-500">Average</p></div>
              <div className="text-center"><p className="text-xl font-black text-slate-900">{totals.filled}/{row.scores.length}</p><p className="text-xs text-slate-500">Subjects Entered</p></div>
            </div>

            <div className="flex-1 overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-white z-10">
                  <tr className="border-b border-slate-100">
                    <th className="text-left px-6 py-3 text-xs font-black text-slate-500 uppercase tracking-wide">Subject</th>
                    <th className="px-3 py-3 text-xs font-black text-slate-500 uppercase tracking-wide text-center">CA<span className="text-slate-300 font-normal">/{CA_MAX}</span></th>
                    <th className="px-3 py-3 text-xs font-black text-slate-500 uppercase tracking-wide text-center">Exam<span className="text-slate-300 font-normal">/{EXAM_MAX}</span></th>
                    <th className="px-3 py-3 text-xs font-black text-slate-500 uppercase tracking-wide text-center">Total</th>
                    <th className="px-3 py-3 text-xs font-black text-slate-500 uppercase tracking-wide text-center">Grade</th>
                    <th className="px-3 py-3 text-xs font-black text-slate-500 uppercase tracking-wide text-center hidden sm:table-cell">Remark</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {row.scores.map((s, i) => {
                    const c = computed[i];
                    const v = vals[s.subject] ?? { ca: "", exam: "" };
                    return (
                      <tr key={s.subject} className="hover:bg-slate-50 transition-colors">
                        <td className="px-6 py-2.5 font-semibold text-slate-800 text-sm">{s.subject}</td>
                        <td className="px-3 py-2.5 text-center">
                          <input inputMode="numeric" value={v.ca} onChange={(e) => update(s.subject, "ca", e.target.value)} placeholder="—" aria-label={`${s.subject} CA`} className="w-16 text-center px-2 py-1.5 border border-slate-200 rounded-lg text-sm font-bold text-slate-900 outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-50 transition-all" />
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <input inputMode="numeric" value={v.exam} onChange={(e) => update(s.subject, "exam", e.target.value)} placeholder="—" aria-label={`${s.subject} exam`} className="w-16 text-center px-2 py-1.5 border border-slate-200 rounded-lg text-sm font-bold text-slate-900 outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-50 transition-all" />
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <span className={`font-black text-sm ${c.total === null ? "text-slate-300" : c.total >= 50 ? "text-emerald-700" : "text-red-600"}`}>{c.total ?? "—"}</span>
                        </td>
                        <td className="px-3 py-2.5 text-center">{c.grade !== "—" ? <GradeBadge grade={c.grade} /> : <span className="text-slate-300">—</span>}</td>
                        <td className="px-3 py-2.5 text-center text-xs font-semibold text-slate-500 hidden sm:table-cell">{c.remark}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="px-6 py-4 border-t border-slate-100 flex-shrink-0 space-y-3">
              {row.status === "Published" && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
                  <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  This result is published. Saving moves it back to Draft, so publish it again when you&apos;re done.
                </div>
              )}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold text-slate-600">Class Teacher&apos;s Remark</label>
                  <button type="button" disabled={totals.filled === 0} onClick={() => setRemark(suggestRemark(totals.avg, row.name))} className="flex items-center gap-1 text-xs font-bold text-emerald-600 hover:underline disabled:opacity-40 disabled:no-underline">
                    <Sparkles className="w-3 h-3" /> Suggest
                  </button>
                </div>
                <textarea value={remark} onChange={(e) => setRemark(e.target.value)} rows={2} maxLength={300} placeholder="Write a remark for this student…" className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm text-slate-800 placeholder:text-slate-400 outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-50 transition-all resize-none" />
              </div>
              {error && (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-600">
                  <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  {error}
                </div>
              )}
              <div className="flex gap-3">
                <button onClick={onClose} disabled={saving} className="flex-1 py-2.5 border-2 border-slate-200 hover:border-slate-300 disabled:opacity-60 text-slate-700 font-bold rounded-xl text-sm transition-all">Cancel</button>
                <motion.button onClick={handleSave} disabled={saving || saved} whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }} className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-70 text-white font-black rounded-xl text-sm flex items-center justify-center gap-2 shadow-md transition-colors">
                  {saving ? <><Loader2 className="w-4 h-4 animate-spin" /> Saving…</> : saved ? <><CheckCircle className="w-4 h-4" /> Saved!</> : <><Save className="w-4 h-4" /> Save Scores</>}
                </motion.button>
              </div>
            </div>
          </>
        )}
      </motion.div>
    </motion.div>
  );
}

// ─── Result Drawer ────────────────────────────────────────────────────────────

function ResultDrawer({
  row,
  period,
  schoolName,
  onClose,
  onPublish,
  onUnpublish,
  onEdit,
}: {
  row: ResultRow;
  period: Period;
  schoolName: string;
  onClose: () => void;
  onPublish: () => Promise<void>;
  onUnpublish: () => Promise<void>;
  onEdit: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);

  const radarData = row.scores.filter((s) => s.total !== null).slice(0, 8).map((s) => ({ subject: s.subject.split(" ")[0], score: s.total ?? 0 }));

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/60 z-50 flex justify-end" onClick={onClose}>
      <motion.div initial={{ x: 500 }} animate={{ x: 0 }} exit={{ x: 500 }} transition={{ type: "spring", damping: 28, stiffness: 260 }} className="w-full max-w-lg bg-white h-full overflow-y-auto shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 bg-white border-b border-slate-100 px-6 py-4 flex items-center justify-between z-10">
          <h2 className="font-black text-slate-900">Result Sheet</h2>
          <button onClick={onClose} className="p-2 rounded-xl hover:bg-slate-100 text-slate-500"><X className="w-5 h-5" /></button>
        </div>

        <div className="px-6 py-5 border-b border-slate-100 bg-gradient-to-br from-slate-50 to-white">
          <div className="flex items-center gap-4 mb-4">
            <div className={`w-14 h-14 ${avatarColorFor(row.name)} rounded-2xl flex items-center justify-center text-white text-xl font-black`}>{getInitials(row.name)}</div>
            <div className="min-w-0">
              <h3 className="font-black text-slate-900 text-lg truncate">{row.name}</h3>
              <p className="text-sm text-slate-500">{row.class} · {row.admissionNo}</p>
              <div className="mt-1"><StatusPill status={row.status} /></div>
            </div>
          </div>
          <div className="grid grid-cols-4 gap-3">
            {[
              { label: "Total", value: row.entered ? row.totalScore : "—" },
              { label: "Average", value: row.entered ? `${row.average}%` : "—" },
              { label: "Position", value: row.position ? `${ordinal(row.position)}/${row.outOf}` : "—" },
              { label: "Grade", value: row.grade },
            ].map((s) => (
              <div key={s.label} className="bg-white border border-slate-100 rounded-xl p-3 text-center shadow-sm">
                <p className="font-black text-slate-900 text-sm">{s.value}</p>
                <p className="text-xs text-slate-500 mt-0.5">{s.label}</p>
              </div>
            ))}
          </div>
          {!row.complete && row.expected > 0 && (
            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-3">
              {row.entered} of {row.expected} subjects entered. Position and publishing need every subject filled in.
            </p>
          )}
        </div>

        {radarData.length >= 3 && (
          <div className="px-6 py-4 border-b border-slate-100">
            <p className="text-xs font-black text-slate-400 uppercase tracking-widest mb-3">Performance Radar</p>
            <ResponsiveContainer width="100%" height={200}>
              <RadarChart data={radarData}>
                <PolarGrid stroke="#e2e8f0" />
                <PolarAngleAxis dataKey="subject" tick={{ fontSize: 10, fill: "#94a3b8" }} />
                <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fontSize: 9, fill: "#94a3b8" }} />
                <Radar name="Score" dataKey="score" stroke="#10b981" fill="#10b981" fillOpacity={0.2} strokeWidth={2} />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        )}

        <div className="px-6 py-4 border-b border-slate-100">
          <p className="text-xs font-black text-slate-400 uppercase tracking-widest mb-3">Subject Breakdown</p>
          {row.scores.length === 0 ? (
            <p className="text-sm text-slate-500">No subjects are set up for this class yet.</p>
          ) : (
            <div className="space-y-2">
              {row.scores.map((s) => (
                <div key={s.subject} className="flex items-center gap-3">
                  <div className="w-28 text-xs font-semibold text-slate-600 flex-shrink-0 truncate">{s.subject}</div>
                  <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                    <motion.div initial={{ width: 0 }} animate={{ width: `${s.total ?? 0}%` }} transition={{ duration: 0.6, ease: "easeOut" }} className={`h-full rounded-full ${(s.total ?? 0) >= 70 ? "bg-emerald-500" : (s.total ?? 0) >= 50 ? "bg-amber-400" : "bg-red-400"}`} />
                  </div>
                  <div className="w-10 text-right">
                    <span className={`text-xs font-black ${s.total === null ? "text-slate-300" : avgColor(s.total)}`}>{s.total ?? "—"}</span>
                  </div>
                  <div className="w-8 flex-shrink-0">{s.grade !== "—" && <GradeBadge grade={s.grade} />}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        {row.remark && (
          <div className="px-6 py-4 border-b border-slate-100">
            <p className="text-xs font-black text-slate-400 uppercase tracking-widest mb-2">Teacher&apos;s Remark</p>
            <p className="text-sm text-slate-700 italic bg-slate-50 rounded-xl px-4 py-3 border border-slate-100">&ldquo;{row.remark}&rdquo;</p>
          </div>
        )}

        <div className="px-6 py-4 space-y-3">
          {error && <p className="text-sm text-red-600">{error}</p>}
          {blocked && <p className="text-xs text-red-500">Your browser blocked the print window. Allow pop-ups for this site and try again.</p>}
          <div className="grid grid-cols-2 gap-3">
            <button onClick={onEdit} className="flex items-center justify-center gap-2 py-2.5 border-2 border-slate-200 hover:border-slate-300 text-slate-700 font-bold rounded-xl text-sm transition-all">
              <Pencil className="w-4 h-4" /> Enter / Edit
            </button>
            <button onClick={() => setBlocked(!printReportCard(row, schoolName, period.label))} disabled={row.entered === 0} className="flex items-center justify-center gap-2 py-2.5 bg-blue-50 hover:bg-blue-100 disabled:opacity-50 disabled:cursor-not-allowed text-blue-700 font-bold rounded-xl text-sm transition-all">
              <Printer className="w-4 h-4" /> Print / Save PDF
            </button>
          </div>
          {row.status === "Draft" && (
            <button onClick={() => run(onPublish)} disabled={busy || !row.complete} title={row.complete ? "" : "Fill in every subject first"} className="w-full flex items-center justify-center gap-2 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-black rounded-xl text-sm shadow-md transition-colors">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />} Publish Result
            </button>
          )}
          {row.status === "Published" && (
            <button onClick={() => run(onUnpublish)} disabled={busy} className="w-full flex items-center justify-center gap-2 py-2.5 bg-amber-50 hover:bg-amber-100 disabled:opacity-60 text-amber-700 font-bold rounded-xl text-sm transition-colors">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <EyeOff className="w-4 h-4" />} Unpublish (back to Draft)
            </button>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}

// ─── Teacher submissions ──────────────────────────────────────────────────────

function SubmissionsPanel({
  subjectsByClass,
  subs,
  periodId,
}: {
  subjectsByClass: Record<string, string[]>;
  subs: SubmissionDoc[];
  periodId: string;
}) {
  const byId = new Map(subs.map((s) => [s.id, s]));
  const rows = Object.entries(subjectsByClass)
    .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
    .flatMap(([cls, subjects]) => subjects.map((subject) => ({ cls, subject, sub: byId.get(submissionId(periodId, cls, subject)) })));
  if (rows.length === 0) return null;
  const done = rows.filter((r) => r.sub?.status === "submitted").length;

  return (
    <div className="bg-white border border-slate-100 rounded-2xl shadow-sm overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
        <div>
          <h3 className="font-black text-slate-900 text-sm">Teacher Submissions</h3>
          <p className="text-xs text-slate-400">Which subject teachers have finished entering scores</p>
        </div>
        <span className="text-xs font-black text-slate-600 bg-slate-100 px-2.5 py-1 rounded-full">{done} of {rows.length} submitted</span>
      </div>
      <div className="overflow-x-auto max-h-72 overflow-y-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-slate-50"><tr className="border-b border-slate-100">{["Class", "Subject", "Teacher", "Status"].map((h) => <th key={h} className="text-left px-4 py-2.5 text-xs font-black text-slate-500 uppercase tracking-wide">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-50">
            {rows.map((r) => (
              <tr key={`${r.cls}-${r.subject}`} className="hover:bg-slate-50">
                <td className="px-4 py-2.5"><span className="text-xs font-black bg-slate-100 text-slate-700 px-2 py-0.5 rounded-md">{r.cls}</span></td>
                <td className="px-4 py-2.5 text-xs font-semibold text-slate-700">{r.subject}</td>
                <td className="px-4 py-2.5 text-xs text-slate-500">{r.sub?.teacherName || "—"}</td>
                <td className="px-4 py-2.5">
                  {r.sub?.status === "submitted" ? <span className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">Submitted</span>
                    : r.sub ? <span className="text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">Reopened</span>
                    : <span className="text-xs font-bold text-slate-500 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-full">Not submitted</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

const ITEMS_PER_PAGE = 8;
type SortField = "name" | "class" | "totalScore" | "average" | "position" | "grade" | "status";

export default function ResultsPage() {
  const router = useRouter();
  const { loading: authLoading, admin, school } = useSchoolAdmin();
  const schoolId = school?.id;

  const periods = useMemo(() => listPeriods(6), []);
  const [period, setPeriod] = useState<Period>(periods[0]);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"overview" | "records" | "analysis">("overview");

  const [students, setStudents] = useState<Student[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [docs, setDocs] = useState<ResultDoc[]>([]);
  const [subs, setSubs] = useState<SubmissionDoc[]>([]);
  const [studentsLoading, setStudentsLoading] = useState(true);
  const [docsLoading, setDocsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "warn"; text: string } | null>(null);
  const [publishingAll, setPublishingAll] = useState(false);

  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState("All");
  const [filterClass, setFilterClass] = useState("All");
  const [analysisClass, setAnalysisClass] = useState("All");
  const [sortField, setSortField] = useState<SortField>("name");
  const [sortAsc, setSortAsc] = useState(true);
  const [page, setPage] = useState(1);

  const [enteringId, setEnteringId] = useState<string | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);

  useEffect(() => {
    if (!schoolId) return;
    const u1 = subscribeStudents(
      schoolId,
      (l) => {
        setStudents(l);
        setStudentsLoading(false);
      },
      (m) => {
        setLoadError(m);
        setStudentsLoading(false);
      }
    );
    const u2 = subscribeTeachers(schoolId, setTeachers, () => {});
    return () => {
      u1();
      u2();
    };
  }, [schoolId]);

  useEffect(() => {
    if (!schoolId) return;
    setDocsLoading(true);
    return subscribeResults(
      schoolId,
      period.id,
      (l) => {
        setDocs(l);
        setLoadError(null);
        setDocsLoading(false);
      },
      (m) => {
        setLoadError(m);
        setDocsLoading(false);
      }
    );
  }, [schoolId, period.id]);

  useEffect(() => {
    if (!schoolId) return;
    return subscribeSubmissions(schoolId, period.id, setSubs, () => {});
  }, [schoolId, period.id]);

  // ── Derived ─────────────────────────────────────────────────────────────────

  const subjectsByClass = useMemo(() => classSubjectsFromTeachers(teachers), [teachers]);
  const rows = useMemo(() => buildRows(students, docs, subjectsByClass), [students, docs, subjectsByClass]);

  const stats = useMemo(() => {
    const done = rows.filter((r) => r.complete);
    const avg = done.length ? done.reduce((a, r) => a + r.average, 0) / done.length : 0;
    return {
      published: rows.filter((r) => r.status === "Published").length,
      draft: rows.filter((r) => r.status === "Draft").length,
      pending: rows.filter((r) => r.status === "Pending").length,
      avg: Math.round(avg * 10) / 10,
    };
  }, [rows]);

  const publishable = useMemo(() => rows.filter((r) => r.status === "Draft" && r.complete), [rows]);
  const incompleteDrafts = stats.draft - publishable.length;

  const classOptions = useMemo(() => [...new Set(rows.map((r) => r.class))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })), [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = rows.filter((r) => {
      if (q && !r.name.toLowerCase().includes(q) && !r.admissionNo.toLowerCase().includes(q) && !r.class.toLowerCase().includes(q)) return false;
      if (filterStatus !== "All" && r.status !== filterStatus) return false;
      if (filterClass !== "All" && r.class !== filterClass) return false;
      return true;
    });
    return [...list].sort((a, b) => {
      let cmp: number;
      if (sortField === "totalScore" || sortField === "average") cmp = a[sortField] - b[sortField];
      else if (sortField === "position") cmp = (a.position || 9999) - (b.position || 9999);
      else cmp = String(a[sortField]).localeCompare(String(b[sortField]), undefined, { sensitivity: "base", numeric: true });
      return sortAsc ? cmp : -cmp;
    });
  }, [rows, search, filterStatus, filterClass, sortField, sortAsc]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);
  const paginated = filtered.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);
  const pageStart = Math.max(1, Math.min(page - 2, totalPages - 4));
  const pageNumbers = Array.from({ length: Math.min(5, totalPages) }, (_, i) => pageStart + i);

  const classAvg = useMemo(() => classAverages(rows), [rows]);
  const gradeDist = useMemo(() => gradeDistribution(rows), [rows]);
  const topPerformers = useMemo(() => rows.filter((r) => r.complete).sort((a, b) => b.average - a.average).slice(0, 5), [rows]);
  const analysisRows = useMemo(() => (analysisClass === "All" ? rows : rows.filter((r) => r.class === analysisClass)), [rows, analysisClass]);
  const subjectAvg = useMemo(() => subjectAverages(analysisRows), [analysisRows]);
  const atRisk = useMemo(() => rows.filter((r) => r.complete && r.average < 40).length, [rows]);

  const enteringRow = rows.find((r) => r.id === enteringId) ?? null;
  const viewingRow = rows.find((r) => r.id === viewingId) ?? null;

  const toggleSort = (f: SortField) => {
    if (sortField === f) setSortAsc(!sortAsc);
    else {
      setSortField(f);
      setSortAsc(true);
    }
  };

  // ── Actions ─────────────────────────────────────────────────────────────────

  const handleLogout = async () => {
    await logoutUser().catch(() => {});
    router.replace("/login");
  };

  const handleSaveScores = async (scores: ScoreEntry[], remark: string) => {
    if (!schoolId || !admin || !enteringRow) throw new ResultError("Not signed in.");
    await saveResult(schoolId, period.id, { id: enteringRow.id, name: enteringRow.name, admissionNo: enteringRow.admissionNo, class: enteringRow.class }, scores, remark, admin.uid);
  };

  const publishOne = async (row: ResultRow) => {
    if (!schoolId || !admin) throw new ResultError("Not signed in.");
    if (!row.complete) throw new ResultError("Fill in every subject before publishing.");
    await setResultStatus(schoolId, period.id, row.id, "published", admin.uid);
  };

  const unpublishOne = async (row: ResultRow) => {
    if (!schoolId || !admin) throw new ResultError("Not signed in.");
    await setResultStatus(schoolId, period.id, row.id, "draft", admin.uid);
  };

  const handlePublishAll = async () => {
    if (!schoolId || !admin || publishable.length === 0 || publishingAll) return;
    setPublishingAll(true);
    setNotice(null);
    try {
      const n = await publishMany(schoolId, period.id, publishable.map((r) => r.id), admin.uid);
      setNotice({
        kind: incompleteDrafts > 0 ? "warn" : "ok",
        text: `Published ${n} result${n === 1 ? "" : "s"}.${incompleteDrafts > 0 ? ` ${incompleteDrafts} draft${incompleteDrafts === 1 ? " was" : "s were"} skipped because not every subject is filled in.` : ""}`,
      });
    } catch (err) {
      setNotice({ kind: "warn", text: err instanceof Error ? err.message : "Could not publish." });
    } finally {
      setPublishingAll(false);
    }
  };

  const handleExport = () => {
    const withScores = rows.filter((r) => r.entered > 0);
    if (withScores.length === 0) return;
    const subjects = [...new Set(withScores.flatMap((r) => r.scores.map((s) => s.subject)))];
    const header = ["Student", "Admission No", "Class", ...subjects, "Total", "Average", "Grade", "Position", "Status", "Remark"];
    const lines = withScores.map((r) =>
      [
        r.name, r.admissionNo, r.class,
        ...subjects.map((sub) => { const t = r.scores.find((s) => s.subject === sub)?.total; return t === null || t === undefined ? "" : String(t); }),
        String(r.totalScore), String(r.average), r.grade, r.position ? String(r.position) : "", r.status, r.remark,
      ].map(csvCell).join(",")
    );
    downloadCsv(`results-${period.id}.csv`, [header.map(csvCell).join(","), ...lines].join("\r\n"));
  };

  // ── Guard / loading ─────────────────────────────────────────────────────────

  if (authLoading || !admin || !school) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 gap-3">
        <Loader2 className="w-7 h-7 text-emerald-600 animate-spin" />
        <p className="text-sm text-slate-500 font-medium">Loading…</p>
      </div>
    );
  }

  const sidebarProps = { schoolName: school.name, adminName: admin.name, adminEmail: admin.email, onLogout: handleLogout };
  const loading = studentsLoading || docsLoading;
  const noStudents = !studentsLoading && rows.length === 0;
  const noSubjects = Object.keys(subjectsByClass).length === 0;

  return (
    <div className="flex h-screen bg-slate-50 overflow-hidden">
      <div className="hidden lg:flex flex-shrink-0"><AdminSidebar {...sidebarProps} /></div>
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
        <header className="flex items-center justify-between px-6 py-4 bg-white border-b border-slate-100 gap-4 flex-shrink-0 flex-wrap">
          <div className="flex items-center gap-4">
            <button onClick={() => setSidebarOpen(true)} className="lg:hidden p-2 text-slate-500 rounded-lg hover:bg-slate-100"><Menu className="w-5 h-5" /></button>
            <div>
              <h1 className="text-lg font-black text-slate-900">Results Management</h1>
              <p className="text-xs text-slate-400 mt-0.5">{period.label} · {stats.published} result{stats.published === 1 ? "" : "s"} published</p>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
            <select
              value={period.id}
              onChange={(e) => {
                setPeriod(periods.find((p) => p.id === e.target.value) ?? periods[0]);
                setPage(1);
                setNotice(null);
              }}
              className="px-3 py-2.5 text-sm font-bold border-2 border-slate-200 rounded-xl bg-white text-slate-700 outline-none focus:border-emerald-400"
            >
              {periods.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
            <button onClick={handleExport} disabled={rows.every((r) => r.entered === 0)} className="flex items-center gap-2 px-3 sm:px-4 py-2.5 border-2 border-slate-200 hover:border-slate-300 disabled:opacity-50 disabled:cursor-not-allowed text-slate-700 font-bold rounded-xl text-sm transition-all">
              <Download className="w-4 h-4" /> <span className="hidden sm:inline">Export</span>
            </button>
            <motion.button whileHover={{ scale: publishable.length ? 1.02 : 1 }} whileTap={{ scale: publishable.length ? 0.98 : 1 }} onClick={handlePublishAll} disabled={publishable.length === 0 || publishingAll} className="flex items-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold rounded-xl text-sm shadow-md transition-colors">
              {publishingAll ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
              <span className="hidden sm:inline">Publish Complete Drafts</span><span className="sm:hidden">Publish</span>
              {publishable.length > 0 && <span className="bg-white/25 px-1.5 rounded-md text-xs">{publishable.length}</span>}
            </motion.button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto px-4 md:px-6 py-6 space-y-6">
          {loadError && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600"><AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />{loadError}</div>
          )}
          {notice && (
            <div className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-sm ${notice.kind === "ok" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-800"}`}>
              {notice.kind === "ok" ? <CheckCircle className="w-4 h-4 mt-0.5 flex-shrink-0" /> : <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />}
              <span className="flex-1">{notice.text}</span>
              <button onClick={() => setNotice(null)}><X className="w-4 h-4" /></button>
            </div>
          )}

          {loading ? (
            <div className="bg-white border border-slate-100 rounded-2xl py-24 flex flex-col items-center gap-3 shadow-sm">
              <Loader2 className="w-6 h-6 text-emerald-600 animate-spin" />
              <p className="text-sm text-slate-500">Loading results…</p>
            </div>
          ) : noStudents ? (
            <div className="bg-white border border-slate-100 rounded-2xl py-16 px-6 text-center shadow-sm">
              <div className="w-16 h-16 bg-emerald-50 rounded-2xl flex items-center justify-center mx-auto mb-4"><Users className="w-8 h-8 text-emerald-500" /></div>
              <h3 className="font-black text-slate-900 text-lg">No students yet</h3>
              <p className="text-sm text-slate-500 mt-1 max-w-sm mx-auto">Results are recorded per student, so add your students first.</p>
              <Link href="/dashboard/students" className="inline-flex mt-6 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl text-sm">Go to Students</Link>
            </div>
          ) : (
            <>
              {noSubjects && (
                <div className="flex items-start gap-3 p-4 bg-amber-50 border border-amber-200 rounded-2xl">
                  <AlertTriangle className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
                  <p className="text-sm text-amber-800 flex-1"><span className="font-bold">No subjects are set up yet.</span> A class&apos;s subjects come from the subjects its teachers are assigned to.</p>
                  <Link href="/dashboard/teachers" className="text-xs font-black text-amber-700 bg-amber-100 hover:bg-amber-200 px-3 py-1.5 rounded-lg whitespace-nowrap">Open Teachers</Link>
                </div>
              )}

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  { label: "Published", value: stats.published, sub: "Ready for parents", icon: CheckCircle, cls: "bg-emerald-100 text-emerald-600", val: "text-emerald-700" },
                  { label: "Drafts", value: stats.draft, sub: `${publishable.length} ready to publish`, icon: ClipboardList, cls: "bg-amber-100 text-amber-600", val: "text-amber-700" },
                  { label: "Pending Entry", value: stats.pending, sub: "No scores entered", icon: AlertTriangle, cls: "bg-red-100 text-red-600", val: "text-red-700" },
                  { label: "Average Score", value: stats.avg ? `${stats.avg}%` : "—", sub: "Complete results only", icon: TrendingUp, cls: "bg-blue-100 text-blue-600", val: "text-blue-700" },
                ].map((s, i) => (
                  <motion.div key={s.label} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.07 }} className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm flex items-center gap-4">
                    <div className={`w-12 h-12 ${s.cls} rounded-xl flex items-center justify-center flex-shrink-0`}><s.icon className="w-5 h-5" /></div>
                    <div>
                      <div className={`text-2xl font-black ${s.val}`}>{s.value}</div>
                      <div className="text-sm font-bold text-slate-700">{s.label}</div>
                      <div className="text-xs text-slate-400">{s.sub}</div>
                    </div>
                  </motion.div>
                ))}
              </div>

              <div className="flex gap-1 bg-slate-100 p-1 rounded-xl w-fit max-w-full overflow-x-auto">
                {(["overview", "records", "analysis"] as const).map((tab) => (
                  <button key={tab} onClick={() => setActiveTab(tab)} className={`px-4 py-2 rounded-lg text-sm font-bold transition-all whitespace-nowrap ${activeTab === tab ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>
                    {tab === "records" ? "Student Results" : tab === "analysis" ? "Analysis" : "Overview"}
                  </button>
                ))}
              </div>

              <AnimatePresence mode="wait">
                {/* ── OVERVIEW ── */}
                {activeTab === "overview" && (
                  <motion.div key="ov" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-5">
                    <div className="grid lg:grid-cols-2 gap-5">
                      <div className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm">
                        <h3 className="font-black text-slate-900 text-sm mb-1">Average Score by Class</h3>
                        <p className="text-xs text-slate-400 mb-4">{period.label}</p>
                        {classAvg.length === 0 ? (
                          <div className="h-[200px] flex items-center justify-center text-center px-6"><p className="text-sm text-slate-400">Class averages appear once students have every subject entered.</p></div>
                        ) : (
                          <ResponsiveContainer width="100%" height={Math.max(200, classAvg.length * 34)}>
                            <BarChart data={classAvg} layout="vertical">
                              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" horizontal={false} />
                              <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 10, fill: "#94a3b8" }} axisLine={false} tickLine={false} unit="%" />
                              <YAxis dataKey="class" type="category" tick={{ fontSize: 11, fill: "#64748b", fontWeight: 700 }} axisLine={false} tickLine={false} width={52} />
                              <Tooltip content={<ChartTooltip />} />
                              <Bar dataKey="average" fill="#10b981" radius={[0, 6, 6, 0]} name="average" maxBarSize={20} />
                            </BarChart>
                          </ResponsiveContainer>
                        )}
                      </div>

                      <div className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm">
                        <h3 className="font-black text-slate-900 text-sm mb-1">Grade Distribution</h3>
                        <p className="text-xs text-slate-400 mb-4">Complete results, by overall grade</p>
                        <div className="space-y-2.5">
                          {gradeDist.map((g) => {
                            const total = gradeDist.reduce((a, x) => a + x.count, 0);
                            const pct = total ? Math.round((g.count / total) * 100) : 0;
                            return (
                              <div key={g.grade}>
                                <div className="flex justify-between text-xs mb-1">
                                  <span className="font-bold text-slate-700">{g.label}</span>
                                  <span className="text-slate-500">{g.count} student{g.count === 1 ? "" : "s"} ({pct}%)</span>
                                </div>
                                <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                                  <motion.div initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.7, ease: "easeOut" }} className="h-full rounded-full" style={{ backgroundColor: g.color }} />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    <SubmissionsPanel subjectsByClass={subjectsByClass} subs={subs} periodId={period.id} />

                    <div className="bg-white border border-slate-100 rounded-2xl shadow-sm overflow-hidden">
                      <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-3">
                        <Award className="w-5 h-5 text-amber-500" />
                        <div>
                          <h3 className="font-black text-slate-900 text-sm">Top Performers</h3>
                          <p className="text-xs text-slate-400">Students with every subject entered</p>
                        </div>
                      </div>
                      {topPerformers.length === 0 ? (
                        <p className="text-sm text-slate-500 text-center py-12">No complete results yet.</p>
                      ) : (
                        <div className="divide-y divide-slate-50">
                          {topPerformers.map((r, i) => (
                            <div key={r.id} className="flex items-center gap-4 px-5 py-3.5 hover:bg-slate-50 transition-colors">
                              <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black flex-shrink-0 ${i === 0 ? "bg-amber-400 text-white" : i === 1 ? "bg-slate-300 text-slate-700" : i === 2 ? "bg-orange-400 text-white" : "bg-slate-100 text-slate-600"}`}>{i + 1}</div>
                              <div className={`w-9 h-9 ${avatarColorFor(r.name)} rounded-xl flex items-center justify-center text-white text-xs font-black flex-shrink-0`}>{getInitials(r.name)}</div>
                              <div className="flex-1 min-w-0">
                                <p className="font-bold text-slate-900 text-sm truncate">{r.name}</p>
                                <p className="text-xs text-slate-400">{r.class}</p>
                              </div>
                              <div className="text-right flex items-center gap-3">
                                <p className="font-black text-emerald-600">{r.average}%</p>
                                <GradeBadge grade={r.grade} />
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}

                {/* ── RECORDS ── */}
                {activeTab === "records" && (
                  <motion.div key="rec" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-4">
                    <div className="bg-white border border-slate-100 rounded-2xl p-4 shadow-sm space-y-3">
                      <div className="flex items-center gap-3 flex-wrap">
                        <div className="flex-1 min-w-48 flex items-center gap-2.5 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
                          <Search className="w-4 h-4 text-slate-400 flex-shrink-0" />
                          <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search student, admission no or class…" className="text-sm text-slate-700 placeholder:text-slate-400 bg-transparent outline-none w-full" />
                          {search && <button onClick={() => setSearch("")}><X className="w-4 h-4 text-slate-400" /></button>}
                        </div>
                        <select value={filterStatus} onChange={(e) => { setFilterStatus(e.target.value); setPage(1); }} className="px-3 py-2.5 text-sm border border-slate-200 rounded-xl bg-white text-slate-700 outline-none focus:border-emerald-400 font-semibold">
                          {["All", "Published", "Draft", "Pending"].map((o) => <option key={o} value={o}>{o === "All" ? "All statuses" : o}</option>)}
                        </select>
                        <select value={filterClass} onChange={(e) => { setFilterClass(e.target.value); setPage(1); }} className="px-3 py-2.5 text-sm border border-slate-200 rounded-xl bg-white text-slate-700 outline-none focus:border-emerald-400 font-semibold">
                          <option value="All">All Classes</option>
                          {classOptions.map((c) => <option key={c} value={c}>{c}</option>)}
                        </select>
                      </div>
                      <p className="text-xs text-slate-400">Showing <span className="font-bold text-slate-700">{filtered.length}</span> of <span className="font-bold text-slate-700">{rows.length}</span> students</p>
                    </div>

                    <div className="bg-white border border-slate-100 rounded-2xl shadow-sm overflow-hidden">
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b border-slate-100 bg-slate-50">
                              {([["Student", "name"], ["Class", "class"], ["Total", "totalScore"], ["Average", "average"], ["Position", "position"], ["Grade", "grade"], ["Status", "status"]] as [string, SortField][]).map(([label, field]) => (
                                <th key={label} onClick={() => toggleSort(field)} className="text-left px-4 py-3.5 text-xs font-black text-slate-500 uppercase tracking-wide cursor-pointer hover:text-slate-800 select-none whitespace-nowrap">
                                  <div className="flex items-center gap-1.5">{label}<ArrowUpDown className={`w-3 h-3 ${sortField === field ? "text-emerald-500" : "text-slate-300"}`} /></div>
                                </th>
                              ))}
                              <th className="px-4 py-3.5 text-right text-xs font-black text-slate-500 uppercase tracking-wide">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-50">
                            {paginated.map((r, i) => (
                              <motion.tr key={r.id} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04 }} className="hover:bg-slate-50/80 transition-colors">
                                <td className="px-4 py-3.5">
                                  <div className="flex items-center gap-3">
                                    <div className={`w-9 h-9 ${avatarColorFor(r.name)} rounded-xl flex items-center justify-center text-white text-xs font-black flex-shrink-0`}>{getInitials(r.name)}</div>
                                    <div>
                                      <p className="font-bold text-slate-900 whitespace-nowrap">{r.name}</p>
                                      <p className="text-xs text-slate-400">{r.admissionNo}</p>
                                    </div>
                                  </div>
                                </td>
                                <td className="px-4 py-3.5"><span className="text-xs font-bold bg-slate-100 text-slate-700 px-2.5 py-1 rounded-lg">{r.class}</span></td>
                                <td className="px-4 py-3.5 font-black text-slate-900">{r.entered ? r.totalScore : "—"}</td>
                                <td className="px-4 py-3.5"><span className={`font-black text-sm ${r.entered ? avgColor(r.average) : "text-slate-300"}`}>{r.entered ? `${r.average}%` : "—"}</span></td>
                                <td className="px-4 py-3.5 font-semibold text-slate-700 whitespace-nowrap">{r.position ? `${ordinal(r.position)} / ${r.outOf}` : "—"}</td>
                                <td className="px-4 py-3.5">{r.grade !== "—" ? <GradeBadge grade={r.grade} /> : <span className="text-slate-300 text-sm">—</span>}</td>
                                <td className="px-4 py-3.5"><StatusPill status={r.status} /></td>
                                <td className="px-4 py-3.5">
                                  <div className="flex items-center justify-end gap-1">
                                    <button onClick={() => setViewingId(r.id)} className="p-1.5 rounded-lg hover:bg-emerald-50 text-slate-400 hover:text-emerald-600 transition-colors" title="View"><Eye className="w-4 h-4" /></button>
                                    <button onClick={() => setEnteringId(r.id)} className="p-1.5 rounded-lg hover:bg-blue-50 text-slate-400 hover:text-blue-600 transition-colors" title="Enter scores"><Pencil className="w-4 h-4" /></button>
                                  </div>
                                </td>
                              </motion.tr>
                            ))}
                          </tbody>
                        </table>
                        {filtered.length === 0 && (
                          <div className="py-16 text-center"><BookOpen className="w-12 h-12 text-slate-200 mx-auto mb-3" /><p className="font-bold text-slate-500">No results found</p></div>
                        )}
                      </div>
                      {totalPages > 1 && (
                        <div className="flex items-center justify-between px-4 py-3.5 border-t border-slate-100">
                          <p className="text-xs text-slate-500">Page <span className="font-bold">{page}</span> of <span className="font-bold">{totalPages}</span> · {filtered.length} results</p>
                          <div className="flex items-center gap-1.5">
                            <button disabled={page === 1} onClick={() => setPage((p) => p - 1)} className="p-2 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50 text-slate-600"><ChevronLeft className="w-4 h-4" /></button>
                            {pageNumbers.map((p) => (
                              <button key={p} onClick={() => setPage(p)} className={`w-8 h-8 rounded-lg text-xs font-bold ${page === p ? "bg-emerald-600 text-white" : "border border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{p}</button>
                            ))}
                            <button disabled={page === totalPages} onClick={() => setPage((p) => p + 1)} className="p-2 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50 text-slate-600"><ChevronRight className="w-4 h-4" /></button>
                          </div>
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}

                {/* ── ANALYSIS ── */}
                {activeTab === "analysis" && (
                  <motion.div key="an" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-5">
                    <div className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm">
                      <div className="flex items-center justify-between gap-3 mb-5 flex-wrap">
                        <div>
                          <h3 className="font-black text-slate-900 text-sm">Subject Performance</h3>
                          <p className="text-xs text-slate-400 mt-0.5">Average score per subject</p>
                        </div>
                        <select value={analysisClass} onChange={(e) => setAnalysisClass(e.target.value)} className="px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white text-slate-700 outline-none focus:border-emerald-400 font-semibold">
                          <option value="All">All classes</option>
                          {classOptions.map((c) => <option key={c} value={c}>{c}</option>)}
                        </select>
                      </div>
                      {subjectAvg.length === 0 ? (
                        <div className="h-[220px] flex items-center justify-center"><p className="text-sm text-slate-400">No complete subject scores to analyse yet.</p></div>
                      ) : (
                        <ResponsiveContainer width="100%" height={240}>
                          <BarChart data={subjectAvg}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                            <XAxis dataKey="subject" tick={{ fontSize: 10, fill: "#94a3b8" }} axisLine={false} tickLine={false} interval={0} angle={-25} textAnchor="end" height={60} />
                            <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "#94a3b8" }} axisLine={false} tickLine={false} unit="%" />
                            <Tooltip content={<ChartTooltip />} />
                            <Bar dataKey="average" radius={[6, 6, 0, 0]} name="average" maxBarSize={40} fill="#6366f1" />
                          </BarChart>
                        </ResponsiveContainer>
                      )}
                    </div>

                    <div className="grid sm:grid-cols-3 gap-4">
                      {[
                        { label: "Highest Scoring Subject", value: subjectAvg[0]?.subject ?? "—", sub: subjectAvg[0] ? `${subjectAvg[0].average}% average` : "No data yet", color: "text-emerald-600 bg-emerald-50", icon: TrendingUp },
                        { label: "Needs Attention", value: subjectAvg.length > 1 ? subjectAvg[subjectAvg.length - 1].subject : "—", sub: subjectAvg.length > 1 ? `${subjectAvg[subjectAvg.length - 1].average}% average` : "Needs 2+ subjects", color: "text-red-600 bg-red-50", icon: TrendingDown },
                        { label: "Students at Risk", value: String(atRisk), sub: "Complete results below 40%", color: "text-amber-600 bg-amber-50", icon: AlertTriangle },
                      ].map((s) => (
                        <div key={s.label} className={`${s.color} rounded-2xl p-5 flex items-center gap-4`}>
                          <div className="w-12 h-12 bg-white/60 rounded-xl flex items-center justify-center flex-shrink-0"><s.icon className="w-6 h-6" /></div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold opacity-70">{s.label}</p>
                            <p className="text-xl font-black truncate">{s.value}</p>
                            <p className="text-xs opacity-70">{s.sub}</p>
                          </div>
                        </div>
                      ))}
                    </div>

                    <p className="text-xs text-slate-400">Grading scale: {GRADE_BANDS.map((b) => b.label).join(" · ")}</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </>
          )}
        </main>
      </div>

      <AnimatePresence>
        {enteringRow && <EnterScoresModal key={`${enteringRow.id}-${period.id}`} row={enteringRow} period={period} onClose={() => setEnteringId(null)} onSave={handleSaveScores} />}
      </AnimatePresence>
      <AnimatePresence>
        {viewingRow && !enteringRow && (
          <ResultDrawer
            row={viewingRow}
            period={period}
            schoolName={school.name}
            onClose={() => setViewingId(null)}
            onPublish={() => publishOne(viewingRow)}
            onUnpublish={() => unpublishOne(viewingRow)}
            onEdit={() => setEnteringId(viewingRow.id)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}