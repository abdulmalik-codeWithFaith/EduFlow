import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  type Unsubscribe,
} from "firebase/firestore";
import { FirebaseError } from "firebase/app";
import { db } from "./firebase";
import { CLASSES } from "./students";

/**
 * Data model: ONE document per class per day
 *   schools/{schoolId}/attendance/{YYYY-MM-DD}_{CLASS}   e.g. 2026-11-30_SS2A
 *   { date, class, records: { [studentId]: "present"|"absent"|"late" }, present, absent, late, total, ... }
 * A single document keeps every save to one write (cheap, atomic, one rules lookup).
 */

export type AttendanceStatus = "present" | "absent" | "late";

export interface AttendanceRecord {
  id: string;
  date: string; // YYYY-MM-DD
  class: string;
  records: Record<string, AttendanceStatus>;
  present: number;
  absent: number;
  late: number;
  total: number;
  markedByName: string;
}

export interface DaySummary {
  date: string;
  present: number;
  absent: number;
  late: number;
  total: number;
  rate: number | null;
}

export class AttendanceError extends Error {}

// ─── Date helpers (local time, so Nigeria's UTC+1 doesn't shift the day) ─────

export function toISODate(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export const todayISO = () => toISODate(new Date());

const parseISO = (iso: string) => new Date(`${iso}T00:00:00`);

export function addDays(iso: string, n: number) {
  const d = parseISO(iso);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

/** Matches getAcademicSession: Sep–Dec, Jan–Apr, May–Aug */
export function termStart(iso: string) {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  if (m >= 9) return `${y}-09-01`;
  if (m <= 4) return `${y}-01-01`;
  return `${y}-05-01`;
}

export function formatDay(iso: string, opts: Intl.DateTimeFormatOptions) {
  return parseISO(iso).toLocaleDateString("en-GB", opts);
}

// ─── Maths ────────────────────────────────────────────────────────────────────

/** Late students were in school, so they count as attended. */
export function attendanceRate(present: number, late: number, total: number) {
  return total > 0 ? Math.round(((present + late) / total) * 100) : null;
}

export function summarizeDays(records: AttendanceRecord[]): Record<string, DaySummary> {
  const out: Record<string, DaySummary> = {};
  for (const r of records) {
    const s = (out[r.date] ??= { date: r.date, present: 0, absent: 0, late: 0, total: 0, rate: null });
    s.present += r.present;
    s.absent += r.absent;
    s.late += r.late;
    s.total += r.total;
  }
  for (const s of Object.values(out)) s.rate = attendanceRate(s.present, s.late, s.total);
  return out;
}

export const attendanceDocId = (date: string, cls: string) => `${date}_${cls.replace(/\s/g, "")}`;

// ─── Firestore ────────────────────────────────────────────────────────────────

const attendanceCol = (schoolId: string) => collection(db, "schools", schoolId, "attendance");

function mapFirebaseError(err: unknown): AttendanceError {
  if (err instanceof AttendanceError) return err;
  if (err instanceof FirebaseError) {
    if (err.code === "permission-denied")
      return new AttendanceError("You don't have permission to do that. Check that your school is approved.");
    if (err.code === "unavailable" || err.code === "network-request-failed")
      return new AttendanceError("Network error. Check your connection and try again.");
  }
  return new AttendanceError("Something went wrong. Please try again.");
}

/** Live attendance documents for a date range (inclusive). */
export function subscribeAttendance(
  schoolId: string,
  fromDate: string,
  toDate: string,
  onData: (records: AttendanceRecord[]) => void,
  onError: (message: string) => void
): Unsubscribe {
  const q = query(attendanceCol(schoolId), where("date", ">=", fromDate), where("date", "<=", toDate));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            date: data.date ?? "",
            class: data.class ?? "",
            records: (data.records ?? {}) as Record<string, AttendanceStatus>,
            present: data.present ?? 0,
            absent: data.absent ?? 0,
            late: data.late ?? 0,
            total: data.total ?? 0,
            markedByName: data.markedByName ?? "",
          };
        })
      );
    },
    (err) => onError(mapFirebaseError(err).message)
  );
}

export async function saveAttendance(
  schoolId: string,
  date: string,
  cls: string,
  records: Record<string, AttendanceStatus>,
  by: { uid: string; name: string }
) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new AttendanceError("Invalid date.");
  if (date > todayISO()) throw new AttendanceError("You can't mark attendance for a future date.");
  if (!CLASSES.includes(cls)) throw new AttendanceError("Unknown class.");

  const values = Object.values(records);
  if (values.length === 0) throw new AttendanceError("Mark at least one student.");

  const present = values.filter((v) => v === "present").length;
  const absent = values.filter((v) => v === "absent").length;
  const late = values.filter((v) => v === "late").length;

  try {
    await setDoc(doc(attendanceCol(schoolId), attendanceDocId(date, cls)), {
      date,
      class: cls,
      records,
      present,
      absent,
      late,
      total: values.length,
      markedBy: by.uid,
      markedByName: by.name,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    throw mapFirebaseError(err);
  }
}