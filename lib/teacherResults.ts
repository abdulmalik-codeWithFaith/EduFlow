import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
} from "firebase/firestore";
import { FirebaseError } from "firebase/app";
import { db } from "./firebase";
import { SUBJECTS } from "./teachers";
import { CA_MAX, EXAM_MAX, resultDocId, submissionId, type ScoreEntry } from "./results";
import type { Period } from "./fees";

/**
 * A teacher enters ONE subject for ONE class. Scores are written into the same per-student result
 * records the admin's Results page uses, so they appear there immediately (as Draft).
 * A published result is frozen: the security rules refuse a teacher edit unless the admin unpublishes it.
 */

export class TeacherResultsError extends Error {}

export interface EntryStudent {
  id: string;
  name: string;
  admissionNo: string;
  ca: number | null;
  exam: number | null;
  locked: boolean; // result already published
}

export interface EntrySheet {
  students: EntryStudent[];
  submitted: boolean;
  submittedAt: Date | null;
}

interface RawResult {
  studentId: string;
  status: string;
  scores: ScoreEntry[];
}

/** Pure: combine the class roster with any saved scores for this subject. */
export function buildEntryStudents(
  roster: { id: string; name: string; admissionNo: string }[],
  results: RawResult[],
  subject: string
): EntryStudent[] {
  const byStudent = new Map(results.map((r) => [r.studentId, r]));
  return roster.map((s) => {
    const r = byStudent.get(s.id);
    const e = r?.scores.find((x) => x.subject === subject);
    return {
      id: s.id,
      name: s.name,
      admissionNo: s.admissionNo,
      ca: e?.ca ?? null,
      exam: e?.exam ?? null,
      locked: r?.status === "published",
    };
  });
}

function mapError(err: unknown): TeacherResultsError {
  if (err instanceof TeacherResultsError) return err;
  if (err instanceof FirebaseError) {
    if (err.code === "permission-denied")
      return new TeacherResultsError(
        "Your school's access rules blocked this. A published result can't be changed — ask your admin to unpublish it, or to publish the latest Firestore rules."
      );
    if (err.code === "unavailable" || err.code === "network-request-failed")
      return new TeacherResultsError("Network error. Check your connection and try again.");
  }
  return new TeacherResultsError("Something went wrong. Please try again.");
}

export async function loadEntrySheet(schoolId: string, period: Period, cls: string, subject: string): Promise<EntrySheet> {
  try {
    const [studentSnap, resultSnap, subSnap] = await Promise.all([
      getDocs(query(collection(db, "schools", schoolId, "students"), where("class", "==", cls))),
      getDocs(query(collection(db, "schools", schoolId, "results"), where("periodId", "==", period.id), where("class", "==", cls))),
      getDoc(doc(db, "schools", schoolId, "resultSubmissions", submissionId(period.id, cls, subject))),
    ]);

    const roster = studentSnap.docs
      .filter((d) => d.data().status === "Active")
      .map((d) => ({ id: d.id, name: d.data().name ?? "", admissionNo: d.data().admissionNo ?? "" }))
      .sort((a, b) => a.name.localeCompare(b.name));

    const results: RawResult[] = resultSnap.docs.map((d) => ({
      studentId: d.data().studentId ?? "",
      status: d.data().status ?? "draft",
      scores: Array.isArray(d.data().scores)
        ? d.data().scores.map((e: Partial<ScoreEntry>) => ({
            subject: String(e.subject ?? ""),
            ca: typeof e.ca === "number" ? e.ca : null,
            exam: typeof e.exam === "number" ? e.exam : null,
          }))
        : [],
    }));

    const sub = subSnap.exists() ? subSnap.data() : null;
    return {
      students: buildEntryStudents(roster, results, subject),
      submitted: sub?.status === "submitted",
      submittedAt: sub?.submittedAt?.toDate ? sub.submittedAt.toDate() : null,
    };
  } catch (err) {
    throw mapError(err);
  }
}

export interface EntryRow {
  id: string;
  name: string;
  admissionNo: string;
  ca: number | null;
  exam: number | null;
}

/** Small transactions (5 students each): read the current record, replace only THIS subject's entry. */
export async function saveEntryRows(
  schoolId: string,
  period: Period,
  cls: string,
  subject: string,
  rows: EntryRow[],
  by: { uid: string; name: string }
) {
  if (!SUBJECTS.includes(subject)) throw new TeacherResultsError(`Unknown subject: ${subject}`);
  for (const r of rows) {
    if (r.ca !== null && (!Number.isInteger(r.ca) || r.ca < 0 || r.ca > CA_MAX))
      throw new TeacherResultsError(`${r.name}: CA must be a whole number from 0 to ${CA_MAX}.`);
    if (r.exam !== null && (!Number.isInteger(r.exam) || r.exam < 0 || r.exam > EXAM_MAX))
      throw new TeacherResultsError(`${r.name}: Exam must be a whole number from 0 to ${EXAM_MAX}.`);
  }

  const CHUNK = 5;
  let done = 0;
  try {
    for (let i = 0; i < rows.length; i += CHUNK) {
      const chunk = rows.slice(i, i + CHUNK);
      await runTransaction(db, async (tx) => {
        const refs = chunk.map((r) => doc(db, "schools", schoolId, "results", resultDocId(period.id, r.id)));
        const snaps = await Promise.all(refs.map((ref) => tx.get(ref)));

        chunk.forEach((r, idx) => {
          const snap = snaps[idx];
          const entry: ScoreEntry = { subject, ca: r.ca, exam: r.exam };

          if (snap.exists()) {
            if (snap.data().status === "published") {
              throw new TeacherResultsError(`${r.name}'s result is published and can't be changed. Ask your admin to unpublish it first.`);
            }
            const existing: ScoreEntry[] = Array.isArray(snap.data().scores) ? snap.data().scores : [];
            const scores = existing.some((e) => e.subject === subject)
              ? existing.map((e) => (e.subject === subject ? entry : e))
              : [...existing, entry];
            tx.update(refs[idx], { scores, updatedBy: by.uid, updatedAt: serverTimestamp() });
          } else {
            tx.set(refs[idx], {
              periodId: period.id,
              studentId: r.id,
              studentName: r.name,
              admissionNo: r.admissionNo,
              class: cls,
              scores: [entry],
              remark: "",
              status: "draft",
              updatedBy: by.uid,
              updatedAt: serverTimestamp(),
            });
          }
        });
      });
      done += chunk.length;
    }
  } catch (err) {
    const e = mapError(err);
    throw new TeacherResultsError(done > 0 ? `${e.message} (${done} of ${rows.length} students were saved before the error.)` : e.message);
  }
}

export async function setSubmission(
  schoolId: string,
  period: Period,
  cls: string,
  subject: string,
  status: "draft" | "submitted",
  studentCount: number,
  by: { uid: string; name: string }
) {
  try {
    await setDoc(doc(db, "schools", schoolId, "resultSubmissions", submissionId(period.id, cls, subject)), {
      periodId: period.id,
      class: cls,
      subject,
      teacherUid: by.uid,
      teacherName: by.name,
      status,
      students: studentCount,
      ...(status === "submitted" ? { submittedAt: serverTimestamp() } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    throw mapError(err);
  }
}

/** Which of my classes have I already submitted for this subject? */
export async function loadSubmissionStatuses(schoolId: string, period: Period, classes: string[], subject: string) {
  try {
    const entries = await Promise.all(
      classes.map(async (cls) => {
        const snap = await getDoc(doc(db, "schools", schoolId, "resultSubmissions", submissionId(period.id, cls, subject)));
        return [cls, snap.exists() && snap.data().status === "submitted"] as const;
      })
    );
    return Object.fromEntries(entries) as Record<string, boolean>;
  } catch {
    return {} as Record<string, boolean>;
  }
}