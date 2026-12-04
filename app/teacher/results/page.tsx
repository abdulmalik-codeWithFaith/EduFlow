"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  Menu,
  Save,
  Loader2,
  CheckCircle,
  AlertCircle,
  Search,
  BookOpen,
  ArrowUpDown,
  Lock,
  GraduationCap,
} from "lucide-react";
import TeacherSidebar from "@/components/TeacherSidebar";
import { useTeacher } from "@/lib/useTeacher";
import { logoutUser } from "@/lib/loginUser";
import { avatarColorFor, getInitials } from "@/lib/utils";
import { listPeriods } from "@/lib/fees";
import { CA_MAX, EXAM_MAX, gradeFromScore } from "@/lib/results";
import {
  TeacherResultsError,
  loadEntrySheet,
  loadSubmissionStatuses,
  saveEntryRows,
  setSubmission,
  type EntrySheet,
} from "@/lib/teacherResults";

type Draft = Record<string, { ca: string; exam: string }>;

const toDraft = (sheet: EntrySheet): Draft =>
  Object.fromEntries(sheet.students.map((s) => [s.id, { ca: s.ca === null ? "" : String(s.ca), exam: s.exam === null ? "" : String(s.exam) }]));

const totalOf = (d?: { ca: string; exam: string }) => (d && d.ca !== "" && d.exam !== "" ? parseInt(d.ca, 10) + parseInt(d.exam, 10) : null);

const gradeColor = (g: string) =>
  g === "A" ? "bg-emerald-50 text-emerald-700 border-emerald-200" : g === "B" ? "bg-blue-50 text-blue-700 border-blue-200" : g === "C" ? "bg-amber-50 text-amber-700 border-amber-200" : "bg-red-50 text-red-700 border-red-200";

export default function TeacherResultsPage() {
  const router = useRouter();
  const { loading: authLoading, teacher, school } = useTeacher();
  const schoolId = school?.id;

  const periods = useMemo(() => listPeriods(3), []);
  const classes = useMemo(() => [...(teacher?.classes ?? [])].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })), [teacher?.classes]);
  const subjects = teacher?.subjects ?? [];

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [period, setPeriod] = useState(periods[0]);
  const [cls, setCls] = useState<string>("");
  const [subject, setSubject] = useState<string>("");

  const [sheet, setSheet] = useState<EntrySheet | null>(null);
  const [draft, setDraft] = useState<Draft>({});
  const [submittedMap, setSubmittedMap] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [search, setSearch] = useState("");
  const [sortByScore, setSortByScore] = useState<"asc" | "desc" | null>(null);

  // Default the selections once the teacher's record has loaded
  useEffect(() => {
    if (!cls && classes.length) setCls(classes[0]);
    if (!subject && subjects.length) setSubject(subjects[0]);
  }, [classes, subjects, cls, subject]);

  const load = useCallback(async () => {
    if (!schoolId || !cls || !subject) return;
    setLoading(true);
    setLoadError(null);
    setNotice(null);
    try {
      const s = await loadEntrySheet(schoolId, period, cls, subject);
      setSheet(s);
      setDraft(toDraft(s));
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Couldn't load the class.");
    } finally {
      setLoading(false);
    }
  }, [schoolId, period, cls, subject]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!schoolId || !subject || classes.length === 0) return;
    let cancelled = false;
    loadSubmissionStatuses(schoolId, period, classes, subject).then((m) => !cancelled && setSubmittedMap(m));
    return () => {
      cancelled = true;
    };
  }, [schoolId, period, classes, subject, sheet?.submitted]);

  // ── Derived ─────────────────────────────────────────────────────────────────

  const base = useMemo(() => (sheet ? toDraft(sheet) : {}), [sheet]);
  const changed = useMemo(
    () => (sheet ? sheet.students.filter((s) => !s.locked && (draft[s.id]?.ca !== base[s.id]?.ca || draft[s.id]?.exam !== base[s.id]?.exam)) : []),
    [sheet, draft, base]
  );
  const dirty = changed.length > 0;

  const stats = useMemo(() => {
    if (!sheet) return null;
    const totals = sheet.students.map((s) => totalOf(draft[s.id])).filter((t): t is number => t !== null);
    const avg = totals.length ? Math.round((totals.reduce((a, b) => a + b, 0) / totals.length) * 10) / 10 : 0;
    return { filled: totals.length, total: sheet.students.length, avg, passed: totals.filter((t) => t >= 50).length };
  }, [sheet, draft]);

  const visible = useMemo(() => {
    if (!sheet) return [];
    const q = search.trim().toLowerCase();
    const list = sheet.students.filter((s) => !q || s.name.toLowerCase().includes(q) || s.admissionNo.toLowerCase().includes(q));
    if (!sortByScore) return list;
    return [...list].sort((a, b) => ((totalOf(draft[a.id]) ?? -1) - (totalOf(draft[b.id]) ?? -1)) * (sortByScore === "asc" ? 1 : -1));
  }, [sheet, search, sortByScore, draft]);

  const complete = !!stats && stats.total > 0 && stats.filled === stats.total;
  const isSubmitted = !!sheet?.submitted && !dirty;

  // ── Actions ─────────────────────────────────────────────────────────────────

  const update = (id: string, field: "ca" | "exam", raw: string) => {
    const max = field === "ca" ? CA_MAX : EXAM_MAX;
    const digits = raw.replace(/\D/g, "");
    const next = digits === "" ? "" : String(Math.min(max, parseInt(digits, 10)));
    setDraft((p) => ({ ...p, [id]: { ...p[id], [field]: next } }));
    setNotice(null);
  };

  const by = teacher ? { uid: teacher.uid, name: teacher.name } : null;

  const save = async (): Promise<boolean> => {
    if (!schoolId || !sheet || !by) return false;
    if (!dirty) return true;
    setSaving(true);
    setNotice(null);
    try {
      await saveEntryRows(
        schoolId, period, cls, subject,
        changed.map((s) => ({
          id: s.id, name: s.name, admissionNo: s.admissionNo,
          ca: draft[s.id].ca === "" ? null : parseInt(draft[s.id].ca, 10),
          exam: draft[s.id].exam === "" ? null : parseInt(draft[s.id].exam, 10),
        })),
        by
      );
      // Editing after a submission reopens it, so the admin knows the marks changed
      if (sheet.submitted) await setSubmission(schoolId, period, cls, subject, "draft", sheet.students.length, by);
      await load();
      setNotice({ ok: true, text: "Draft saved." });
      return true;
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : "Could not save." });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const submit = async () => {
    if (!schoolId || !sheet || !by || !complete) return;
    setSubmitting(true);
    try {
      if (dirty && !(await save())) return;
      await setSubmission(schoolId, period, cls, subject, "submitted", sheet.students.length, by);
      await load();
      setNotice({ ok: true, text: "Submitted. Your admin can see that this class is ready." });
    } catch (err) {
      setNotice({ ok: false, text: err instanceof TeacherResultsError || err instanceof Error ? err.message : "Could not submit." });
    } finally {
      setSubmitting(false);
    }
  };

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

  const subjectsLabel = subjects.length ? subjects.slice(0, 2).join(", ") + (subjects.length > 2 ? ` +${subjects.length - 2}` : "") : "No subjects yet";
  const sidebarProps = { teacherName: teacher.name, subjectsLabel, schoolName: school.name, onLogout: handleLogout };
  const nothingAssigned = classes.length === 0 || subjects.length === 0;

  const statCards = stats
    ? [
        { label: "Class", value: cls, color: "text-indigo-700 bg-indigo-50 border-indigo-100" },
        { label: "Scores Entered", value: `${stats.filled}/${stats.total}`, color: stats.filled === stats.total && stats.total > 0 ? "text-emerald-700 bg-emerald-50 border-emerald-100" : "text-amber-700 bg-amber-50 border-amber-100" },
        { label: "Class Average", value: stats.filled ? `${stats.avg}%` : "—", color: "text-blue-700 bg-blue-50 border-blue-100" },
        { label: "Passing Rate", value: stats.filled ? `${Math.round((stats.passed / stats.filled) * 100)}%` : "—", color: "text-violet-700 bg-violet-50 border-violet-100" },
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
        <header className="flex items-center justify-between px-6 py-4 bg-white border-b border-slate-100 gap-4 flex-shrink-0 flex-wrap">
          <div className="flex items-center gap-4">
            <button onClick={() => setSidebarOpen(true)} className="lg:hidden p-2 text-slate-500 rounded-lg hover:bg-slate-100"><Menu className="w-5 h-5" /></button>
            <div>
              <h1 className="text-lg font-black text-slate-900">Results Entry</h1>
              <p className="text-xs text-slate-400 mt-0.5">{subject || "—"} · CA out of {CA_MAX} + Exam out of {EXAM_MAX}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {subjects.length > 1 && (
              <select value={subject} onChange={(e) => setSubject(e.target.value)} className="px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white text-slate-700 outline-none focus:border-indigo-400 font-semibold">
                {subjects.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            )}
            <select value={period.id} onChange={(e) => setPeriod(periods.find((p) => p.id === e.target.value) ?? periods[0])} className="px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white text-slate-700 outline-none focus:border-indigo-400 font-semibold">
              {periods.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto px-4 md:px-6 py-6 space-y-5">
          {nothingAssigned ? (
            <div className="bg-white border border-slate-100 rounded-2xl py-16 px-6 text-center shadow-sm">
              <div className="w-16 h-16 bg-indigo-50 rounded-2xl flex items-center justify-center mx-auto mb-4"><GraduationCap className="w-8 h-8 text-indigo-500" /></div>
              <h3 className="font-black text-slate-900 text-lg">{classes.length === 0 ? "No classes assigned yet" : "No subjects assigned yet"}</h3>
              <p className="text-sm text-slate-500 mt-1 max-w-sm mx-auto">Your school admin assigns your classes and subjects on the Teachers page.</p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap gap-3">
                {classes.map((c) => (
                  <button key={c} onClick={() => { setCls(c); setSearch(""); }} className={`flex items-center gap-2.5 px-4 py-3 rounded-xl border-2 transition-all font-bold text-sm ${cls === c ? "border-indigo-500 bg-indigo-50 text-indigo-700 shadow-sm" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"}`}>
                    <span className={`w-7 h-7 rounded-lg flex items-center justify-center text-[10px] font-black ${cls === c ? "bg-indigo-500 text-white" : "bg-slate-100 text-slate-600"}`}>{c.replace(/\s/g, "")}</span>
                    {c}
                    <span className={`text-xs px-2 py-0.5 rounded-full border font-bold ${submittedMap[c] ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-slate-100 text-slate-600 border-slate-200"}`}>{submittedMap[c] ? "Submitted" : "Open"}</span>
                  </button>
                ))}
              </div>

              {loadError && (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600"><AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" /><span className="flex-1">{loadError}</span><button onClick={load} className="font-bold underline">Retry</button></div>
              )}

              {loading && !sheet ? (
                <div className="bg-white border border-slate-100 rounded-2xl py-24 flex flex-col items-center gap-3 shadow-sm"><Loader2 className="w-6 h-6 text-indigo-600 animate-spin" /><p className="text-sm text-slate-500">Loading {cls}…</p></div>
              ) : !sheet || !stats ? null : sheet.students.length === 0 ? (
                <div className="bg-white border border-slate-100 rounded-2xl py-16 px-6 text-center shadow-sm">
                  <BookOpen className="w-10 h-10 text-slate-200 mx-auto mb-2" />
                  <p className="font-bold text-slate-600">{cls} has no active students yet</p>
                  <p className="text-sm text-slate-400 mt-1">Your admin adds students on the Students page.</p>
                </div>
              ) : (
                <div className={`space-y-5 ${loading ? "opacity-60 transition-opacity" : "transition-opacity"}`}>
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    {statCards.map((s, i) => (
                      <motion.div key={s.label} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06 }} className={`border rounded-2xl p-4 shadow-sm ${s.color}`}>
                        <p className="text-xl font-black">{s.value}</p>
                        <p className="text-xs font-bold mt-0.5 opacity-80">{s.label}</p>
                      </motion.div>
                    ))}
                  </div>

                  <div className="flex items-start gap-3 px-4 py-3 bg-indigo-50 border border-indigo-200 rounded-xl">
                    <AlertCircle className="w-4 h-4 text-indigo-500 flex-shrink-0 mt-0.5" />
                    <p className="text-xs text-indigo-700 font-medium">
                      <span className="font-black">Score breakdown:</span> CA ({CA_MAX} marks) + Exam ({EXAM_MAX} marks) = 100. Save a draft any time; submit once every student has both scores. Your marks appear in the admin&apos;s Results page as soon as you save. A <span className="font-black">published</span> result is locked.
                    </p>
                  </div>

                  <div className="bg-white border border-slate-100 rounded-2xl shadow-sm overflow-hidden">
                    <div className="flex items-center gap-3 px-5 py-4 border-b border-slate-100 flex-wrap">
                      <div className="flex items-center gap-2.5 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 flex-1 min-w-40 max-w-xs">
                        <Search className="w-4 h-4 text-slate-400 flex-shrink-0" />
                        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search student…" className="text-sm bg-transparent outline-none text-slate-700 placeholder:text-slate-400 w-full" />
                      </div>
                      <button onClick={() => setSortByScore(sortByScore === "desc" ? "asc" : "desc")} className="flex items-center gap-1.5 px-3 py-2 border border-slate-200 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-50 transition-all"><ArrowUpDown className="w-3.5 h-3.5" /> Sort by score</button>
                      <div className="ml-auto flex items-center gap-2">
                        <motion.button onClick={save} disabled={saving || submitting || !dirty} whileHover={{ scale: dirty ? 1.02 : 1 }} whileTap={{ scale: dirty ? 0.97 : 1 }} className="flex items-center gap-2 px-4 py-2 border-2 border-slate-200 hover:border-indigo-300 text-slate-700 font-bold rounded-xl text-sm transition-all disabled:opacity-50 disabled:cursor-not-allowed">
                          {saving ? <><Loader2 className="w-3.5 h-3.5 animate-spin" />Saving…</> : <><Save className="w-3.5 h-3.5" />Save Draft{dirty ? ` (${changed.length})` : ""}</>}
                        </motion.button>
                        <motion.button onClick={submit} disabled={submitting || saving || isSubmitted || !complete} title={complete ? "" : "Enter CA and exam for every student first"} whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.97 }} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-black rounded-xl text-sm shadow-md transition-colors">
                          {submitting ? <><Loader2 className="w-3.5 h-3.5 animate-spin" />Submitting…</> : isSubmitted ? <><CheckCircle className="w-3.5 h-3.5" />Submitted</> : <><BookOpen className="w-3.5 h-3.5" />Submit to Admin</>}
                        </motion.button>
                      </div>
                    </div>

                    {notice && (
                      <div className={`mx-5 mt-4 flex items-start gap-2 rounded-xl border px-4 py-2.5 text-sm ${notice.ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-600"}`}>
                        {notice.ok ? <CheckCircle className="w-4 h-4 mt-0.5 flex-shrink-0" /> : <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />}{notice.text}
                      </div>
                    )}

                    <div className="overflow-x-auto mt-2">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="bg-slate-50 border-y border-slate-100">
                            <th className="text-left px-4 py-3.5 text-xs font-black text-slate-500 uppercase tracking-wide">Student</th>
                            <th className="px-4 py-3.5 text-xs font-black text-slate-500 uppercase tracking-wide text-center">CA<span className="text-slate-300 font-normal">/{CA_MAX}</span></th>
                            <th className="px-4 py-3.5 text-xs font-black text-slate-500 uppercase tracking-wide text-center">Exam<span className="text-slate-300 font-normal">/{EXAM_MAX}</span></th>
                            <th className="px-4 py-3.5 text-xs font-black text-slate-500 uppercase tracking-wide text-center">Total</th>
                            <th className="px-4 py-3.5 text-xs font-black text-slate-500 uppercase tracking-wide text-center">Grade</th>
                            <th className="px-4 py-3.5 text-xs font-black text-slate-500 uppercase tracking-wide text-center hidden sm:table-cell">Remark</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50">
                          {visible.map((s) => {
                            const d = draft[s.id] ?? { ca: "", exam: "" };
                            const total = totalOf(d);
                            const { grade, remark } = gradeFromScore(total);
                            return (
                              <tr key={s.id} className="hover:bg-slate-50/70 transition-colors">
                                <td className="px-4 py-3">
                                  <div className="flex items-center gap-3">
                                    <div className={`w-8 h-8 ${avatarColorFor(s.name)} rounded-lg flex items-center justify-center text-white text-xs font-black flex-shrink-0`}>{getInitials(s.name)}</div>
                                    <div>
                                      <p className="font-bold text-slate-900 text-sm whitespace-nowrap flex items-center gap-1.5">{s.name}{s.locked && <span title="Published — locked" className="inline-flex items-center gap-1 text-[10px] font-black text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded"><Lock className="w-3 h-3" />Published</span>}</p>
                                      <p className="text-xs text-slate-400">{s.admissionNo}</p>
                                    </div>
                                  </div>
                                </td>
                                {(["ca", "exam"] as const).map((f) => (
                                  <td key={f} className="px-3 py-3 text-center">
                                    <input inputMode="numeric" value={d[f]} onChange={(e) => update(s.id, f, e.target.value)} disabled={s.locked} placeholder="—" aria-label={`${s.name} ${f}`} className="w-16 text-center px-2 py-1.5 border border-slate-200 rounded-lg text-sm font-bold text-slate-900 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-50 disabled:bg-slate-50 disabled:text-slate-400 disabled:cursor-not-allowed transition-all" />
                                  </td>
                                ))}
                                <td className="px-4 py-3 text-center"><span className={`text-sm font-black ${total === null ? "text-slate-300" : total >= 50 ? "text-emerald-700" : "text-red-600"}`}>{total ?? "—"}</span></td>
                                <td className="px-4 py-3 text-center">{grade !== "—" ? <span className={`inline-flex items-center justify-center w-8 h-8 text-sm font-black rounded-lg border ${gradeColor(grade)}`}>{grade}</span> : <span className="text-slate-300">—</span>}</td>
                                <td className="px-4 py-3 text-center text-xs font-semibold text-slate-500 whitespace-nowrap hidden sm:table-cell">{remark}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                      {visible.length === 0 && <div className="py-12 text-center"><p className="text-sm font-bold text-slate-400">No students match</p></div>}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
          <p className="text-xs text-slate-400 pb-2">Need to change something that&apos;s published? Ask your admin to unpublish it, then edit. <Link href="/teacher" className="font-bold text-indigo-600 hover:underline">Back to dashboard</Link></p>
        </main>
      </div>
    </div>
  );
}