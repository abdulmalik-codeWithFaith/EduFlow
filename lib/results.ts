import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore";
import { FirebaseError } from "firebase/app";
import { db } from "./firebase";
import { SUBJECTS, type Teacher } from "./teachers";
import type { Student } from "./students";

/**
 * Data model: one document per student per term
 *   schools/{id}/results/{periodId}_{studentId}
 *   { periodId, studentId, studentName, admissionNo, class,
 *     scores: [{ subject, ca, exam }], remark, status: "draft" | "published" }
 * Totals, grades, averages and positions are DERIVED, never stored, so they can't go stale.
 * A class's subjects come from the subjects its teachers are assigned to (Teachers page).
 */

export const CA_MAX = 30;
export const EXAM_MAX = 70;

export type ResultStatus = "Published" | "Draft" | "Pending";

export interface ScoreEntry {
  subject: string;
  ca: number | null;
  exam: number | null;
}

export interface ResultDoc {
  id: string;
  periodId: string;
  studentId: string;
  scores: ScoreEntry[];
  remark: string;
  status: "draft" | "published";
}

export interface SubjectScore {
  subject: string;
  ca: number | null;
  exam: number | null;
  total: number | null;
  grade: string;
  remark: string;
}

export interface ResultRow {
  id: string; // student id
  name: string;
  admissionNo: string;
  class: string;
  gender: string;
  scores: SubjectScore[];
  entered: number;
  expected: number;
  complete: boolean;
  totalScore: number;
  average: number;
  grade: string;
  position: number; // 0 = not ranked yet
  outOf: number;
  remark: string;
  status: ResultStatus;
}

export class ResultError extends Error {}

// ─── Grading ──────────────────────────────────────────────────────────────────

export function gradeFromScore(s: number | null): { grade: string; remark: string } {
  if (s === null) return { grade: "—", remark: "—" };
  if (s >= 70) return { grade: "A", remark: "Excellent" };
  if (s >= 60) return { grade: "B", remark: "Very Good" };
  if (s >= 50) return { grade: "C", remark: "Good" };
  if (s >= 45) return { grade: "D", remark: "Pass" };
  if (s >= 40) return { grade: "E", remark: "Below Average" };
  return { grade: "F", remark: "Fail" };
}

export function suggestRemark(average: number, name: string) {
  const first = name.replace(/^(mr|mrs|ms|miss|dr)\.?\s+/i, "").split(" ")[0] || "This student";
  if (average >= 70) return `${first} has had an excellent term. Keep up the outstanding work.`;
  if (average >= 60) return `A very good result. ${first} should aim even higher next term.`;
  if (average >= 50) return `A good effort. ${first} can improve with more consistent revision.`;
  if (average >= 45) return `A fair pass. ${first} needs to work harder, especially in weaker subjects.`;
  return `${first} needs significant improvement and extra support next term.`;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

// ─── Building the result rows ─────────────────────────────────────────────────

/** class -> subjects, taken from the subjects its teachers are assigned to */
export function classSubjectsFromTeachers(teachers: Teacher[]): Record<string, string[]> {
  const sets: Record<string, Set<string>> = {};
  for (const t of teachers) {
    if (t.status === "Suspended") continue;
    for (const c of t.classes) {
      sets[c] ??= new Set();
      for (const s of t.subjects) sets[c].add(s);
    }
  }
  const out: Record<string, string[]> = {};
  for (const [c, set] of Object.entries(sets)) {
    out[c] = [...set].sort((a, b) => SUBJECTS.indexOf(a) - SUBJECTS.indexOf(b));
  }
  return out;
}

export function buildRows(
  students: Student[],
  docs: ResultDoc[],
  subjectsByClass: Record<string, string[]>
): ResultRow[] {
  const byStudent = new Map(docs.map((d) => [d.studentId, d]));
  const classSize: Record<string, number> = {};
  for (const s of students) if (s.status !== "Graduated") classSize[s.class] = (classSize[s.class] ?? 0) + 1;

  const rows: ResultRow[] = students
    .filter((s) => s.status !== "Graduated")
    .map((s) => {
      const d = byStudent.get(s.id) ?? null;
      const stored = d?.scores ?? [];
      const names = [...new Set([...(subjectsByClass[s.class] ?? []), ...stored.map((e) => e.subject)])];
      const scores: SubjectScore[] = names.map((subject) => {
        const e = stored.find((x) => x.subject === subject);
        const ca = e?.ca ?? null;
        const exam = e?.exam ?? null;
        const total = ca !== null && exam !== null ? ca + exam : null;
        return { subject, ca, exam, total, ...gradeFromScore(total) };
      });
      const filled = scores.filter((x) => x.total !== null);
      const totalScore = filled.reduce((a, x) => a + (x.total ?? 0), 0);
      const average = filled.length ? round1(totalScore / filled.length) : 0;
      return {
        id: s.id,
        name: s.name,
        admissionNo: s.admissionNo,
        class: s.class,
        gender: s.gender,
        scores,
        entered: filled.length,
        expected: scores.length,
        complete: scores.length > 0 && filled.length === scores.length,
        totalScore,
        average,
        grade: filled.length ? gradeFromScore(average).grade : "—",
        position: 0,
        outOf: classSize[s.class] ?? 0,
        remark: d?.remark ?? "",
        status: (!d ? "Pending" : d.status === "published" ? "Published" : "Draft") as ResultStatus,
      };
    });

  // Position within each class, by average, only among complete results. Ties share a position.
  const byClass: Record<string, ResultRow[]> = {};
  for (const r of rows) if (r.complete) (byClass[r.class] ??= []).push(r);
  for (const list of Object.values(byClass)) {
    list.sort((a, b) => b.average - a.average);
    list.forEach((r, i) => {
      r.position = i > 0 && list[i - 1].average === r.average ? list[i - 1].position : i + 1;
    });
  }
  return rows;
}

export const ordinal = (n: number) => {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10 > 3 ? 0 : n % 10] ?? "th"}`;
};

// ─── Firestore ────────────────────────────────────────────────────────────────

const resultsCol = (schoolId: string) => collection(db, "schools", schoolId, "results");
export const resultDocId = (periodId: string, studentId: string) => `${periodId}_${studentId}`;

function mapFirebaseError(err: unknown): ResultError {
  if (err instanceof ResultError) return err;
  if (err instanceof FirebaseError) {
    if (err.code === "permission-denied")
      return new ResultError("You don't have permission to do that. Check that your school is approved.");
    if (err.code === "unavailable" || err.code === "network-request-failed")
      return new ResultError("Network error. Check your connection and try again.");
  }
  return new ResultError("Something went wrong. Please try again.");
}

export function subscribeResults(
  schoolId: string,
  periodId: string,
  onData: (docs: ResultDoc[]) => void,
  onError: (message: string) => void
): Unsubscribe {
  return onSnapshot(
    query(resultsCol(schoolId), where("periodId", "==", periodId)),
    (snap) =>
      onData(
        snap.docs.map((d) => {
          const data = d.data();
          const scores: ScoreEntry[] = Array.isArray(data.scores)
            ? data.scores.map((e: Partial<ScoreEntry>) => ({
                subject: String(e.subject ?? ""),
                ca: typeof e.ca === "number" ? e.ca : null,
                exam: typeof e.exam === "number" ? e.exam : null,
              }))
            : [];
          return {
            id: d.id,
            periodId: data.periodId ?? periodId,
            studentId: data.studentId ?? "",
            scores,
            remark: data.remark ?? "",
            status: data.status === "published" ? "published" : "draft",
          } as ResultDoc;
        })
      ),
    (err) => onError(mapFirebaseError(err).message)
  );
}

/** Saving always returns the result to Draft, so edited marks are never shown to parents unreviewed. */
export async function saveResult(
  schoolId: string,
  periodId: string,
  student: { id: string; name: string; admissionNo: string; class: string },
  scores: ScoreEntry[],
  remark: string,
  uid: string
) {
  for (const e of scores) {
    if (!SUBJECTS.includes(e.subject)) throw new ResultError(`Unknown subject: ${e.subject}`);
    if (e.ca !== null && (!Number.isInteger(e.ca) || e.ca < 0 || e.ca > CA_MAX))
      throw new ResultError(`${e.subject}: CA must be a whole number from 0 to ${CA_MAX}.`);
    if (e.exam !== null && (!Number.isInteger(e.exam) || e.exam < 0 || e.exam > EXAM_MAX))
      throw new ResultError(`${e.subject}: Exam must be a whole number from 0 to ${EXAM_MAX}.`);
  }
  if (scores.every((e) => e.ca === null && e.exam === null)) throw new ResultError("Enter at least one score.");
  if (remark.length > 300) throw new ResultError("The remark is too long (300 characters max).");

  try {
    await setDoc(doc(resultsCol(schoolId), resultDocId(periodId, student.id)), {
      periodId,
      studentId: student.id,
      studentName: student.name,
      admissionNo: student.admissionNo,
      class: student.class,
      scores,
      remark: remark.trim(),
      status: "draft",
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    throw mapFirebaseError(err);
  }
}

export async function setResultStatus(
  schoolId: string,
  periodId: string,
  studentId: string,
  status: "draft" | "published",
  uid: string
) {
  try {
    await updateDoc(doc(resultsCol(schoolId), resultDocId(periodId, studentId)), {
      status,
      ...(status === "published" ? { publishedAt: serverTimestamp(), publishedBy: uid } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    throw mapFirebaseError(err);
  }
}

/** Publishes in small batches (each write costs a rules lookup, capped per batch). */
export async function publishMany(schoolId: string, periodId: string, studentIds: string[], uid: string) {
  const CHUNK = 10;
  let done = 0;
  try {
    for (let i = 0; i < studentIds.length; i += CHUNK) {
      const batch = writeBatch(db);
      for (const id of studentIds.slice(i, i + CHUNK)) {
        batch.update(doc(resultsCol(schoolId), resultDocId(periodId, id)), {
          status: "published",
          publishedAt: serverTimestamp(),
          publishedBy: uid,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      done += Math.min(CHUNK, studentIds.length - i);
    }
  } catch (err) {
    const e = mapFirebaseError(err);
    throw new ResultError(done > 0 ? `${e.message} (${done} of ${studentIds.length} were published before the error.)` : e.message);
  }
  return done;
}

// ─── Analysis helpers ─────────────────────────────────────────────────────────

export function classAverages(rows: ResultRow[]) {
  const g: Record<string, number[]> = {};
  for (const r of rows) if (r.complete) (g[r.class] ??= []).push(r.average);
  return Object.entries(g)
    .map(([cls, v]) => ({ class: cls, average: round1(v.reduce((a, b) => a + b, 0) / v.length), students: v.length }))
    .sort((a, b) => a.class.localeCompare(b.class, undefined, { numeric: true }));
}

export function subjectAverages(rows: ResultRow[]) {
  const g: Record<string, number[]> = {};
  for (const r of rows) for (const s of r.scores) if (s.total !== null) (g[s.subject] ??= []).push(s.total);
  return Object.entries(g)
    .map(([subject, v]) => ({ subject, average: round1(v.reduce((a, b) => a + b, 0) / v.length), students: v.length }))
    .sort((a, b) => b.average - a.average);
}

export const GRADE_BANDS = [
  { grade: "A", label: "A (70–100)", color: "#10b981" },
  { grade: "B", label: "B (60–69)", color: "#3b82f6" },
  { grade: "C", label: "C (50–59)", color: "#f59e0b" },
  { grade: "D", label: "D (45–49)", color: "#f97316" },
  { grade: "E", label: "E (40–44)", color: "#ef4444" },
  { grade: "F", label: "F (0–39)", color: "#dc2626" },
];

export function gradeDistribution(rows: ResultRow[]) {
  const counts: Record<string, number> = {};
  for (const r of rows) if (r.complete) counts[r.grade] = (counts[r.grade] ?? 0) + 1;
  return GRADE_BANDS.map((b) => ({ ...b, count: counts[b.grade] ?? 0 }));
}

// ─── Report card printing ─────────────────────────────────────────────────────

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Opens a print-ready report card. Choose "Save as PDF" in the print dialog for a PDF. */
export function printReportCard(r: ResultRow, schoolName: string, periodLabel: string) {
  const w = window.open("", "_blank", "width=820,height=1000");
  if (!w) return false;
  const rows = r.scores
    .map(
      (s) => `<tr><td>${esc(s.subject)}</td><td class="c">${s.ca ?? "—"}</td><td class="c">${s.exam ?? "—"}</td>
      <td class="c b">${s.total ?? "—"}</td><td class="c b">${esc(s.grade)}</td><td>${esc(s.remark)}</td></tr>`
    )
    .join("");
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(r.name)} — Report Card</title>
<style>
  body{font-family:system-ui,Arial,sans-serif;max-width:720px;margin:28px auto;color:#0f172a;padding:0 16px}
  h1{margin:0;font-size:22px;text-align:center} .sub{text-align:center;color:#64748b;margin:4px 0 20px;font-size:13px}
  .info{display:grid;grid-template-columns:1fr 1fr;gap:6px 24px;font-size:13px;margin-bottom:16px}
  .info span{color:#64748b} table{width:100%;border-collapse:collapse;font-size:13px}
  th,td{border:1px solid #cbd5e1;padding:7px 9px;text-align:left} th{background:#f1f5f9;font-size:11px;text-transform:uppercase}
  .c{text-align:center} .b{font-weight:700}
  .sum{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:16px 0}
  .sum div{border:1px solid #cbd5e1;border-radius:8px;padding:10px;text-align:center}
  .sum b{display:block;font-size:18px} .sum small{color:#64748b}
  .remark{border:1px solid #cbd5e1;border-radius:8px;padding:12px;font-size:13px;margin-top:8px}
  .sign{display:flex;justify-content:space-between;margin-top:48px;font-size:12px;color:#64748b}
  .sign div{border-top:1px solid #94a3b8;padding-top:6px;width:42%;text-align:center}
  .draft{color:#b45309;text-align:center;font-weight:700;margin-bottom:10px}
  @media print{body{margin:0}}
</style></head><body>
  <h1>${esc(schoolName)}</h1><div class="sub">Student Report Card · ${esc(periodLabel)}</div>
  ${r.status !== "Published" ? '<div class="draft">DRAFT — NOT YET PUBLISHED</div>' : ""}
  <div class="info">
    <div><span>Name: </span><b>${esc(r.name)}</b></div><div><span>Class: </span><b>${esc(r.class)}</b></div>
    <div><span>Admission No: </span>${esc(r.admissionNo)}</div><div><span>Gender: </span>${esc(r.gender)}</div>
  </div>
  <table><thead><tr><th>Subject</th><th class="c">CA (${CA_MAX})</th><th class="c">Exam (${EXAM_MAX})</th><th class="c">Total</th><th class="c">Grade</th><th>Remark</th></tr></thead>
  <tbody>${rows}</tbody></table>
  <div class="sum">
    <div><b>${r.totalScore}</b><small>Total score</small></div>
    <div><b>${r.entered ? r.average + "%" : "—"}</b><small>Average</small></div>
    <div><b>${r.position ? ordinal(r.position) + " / " + r.outOf : "—"}</b><small>Position</small></div>
    <div><b>${esc(r.grade)}</b><small>Overall grade</small></div>
  </div>
  ${r.remark ? `<div class="remark"><b>Class teacher's remark:</b> ${esc(r.remark)}</div>` : ""}
  <div class="sign"><div>Class Teacher</div><div>Principal</div></div>
  <script>window.onload=function(){window.print()}</script>
</body></html>`);
  w.document.close();
  return true;
}

// ─── Teacher submissions ("I've finished entering my subject for this class") ──

export interface SubmissionDoc {
  id: string;
  periodId: string;
  class: string;
  subject: string;
  teacherName: string;
  status: "draft" | "submitted";
  submittedAt: Date | null;
  students: number;
}

export const subjectSlug = (subject: string) =>
  subject.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** One submission per term + class + subject, e.g. 2026-1_SS2A_mathematics */
export const submissionId = (periodId: string, cls: string, subject: string) =>
  `${periodId}_${cls.replace(/\s/g, "")}_${subjectSlug(subject)}`;

export function subscribeSubmissions(
  schoolId: string,
  periodId: string,
  onData: (docs: SubmissionDoc[]) => void,
  onError: (message: string) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, "schools", schoolId, "resultSubmissions"), where("periodId", "==", periodId)),
    (snap) =>
      onData(
        snap.docs.map((d) => {
          const data = d.data({ serverTimestamps: "estimate" });
          return {
            id: d.id,
            periodId: data.periodId ?? periodId,
            class: data.class ?? "",
            subject: data.subject ?? "",
            teacherName: data.teacherName ?? "",
            status: data.status === "submitted" ? "submitted" : "draft",
            submittedAt: data.submittedAt?.toDate ? data.submittedAt.toDate() : null,
            students: typeof data.students === "number" ? data.students : 0,
          } as SubmissionDoc;
        })
      ),
    (err) => onError(mapFirebaseError(err).message)
  );
}