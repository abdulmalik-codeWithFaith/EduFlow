import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { FirebaseError } from "firebase/app";
import { db } from "./firebase";
import {
  addDays,
  attendanceDocId,
  attendanceRate,
  formatDay,
  todayISO,
  toAttendanceRecord,
  type AttendanceRecord,
} from "./attendance";
import { DashboardError } from "./teacherDashboard";

/**
 * Read ONE class / ONE document at a time: the security rules only let a teacher read the
 * classes they are assigned to, so a broad query would be refused.
 */

export const HISTORY_DAYS = 14;

export interface RosterStudent {
  id: string;
  name: string;
  admissionNo: string;
}

export interface RawClasses {
  rosters: Record<string, RosterStudent[]>;
  attendance: AttendanceRecord[];
}

export async function loadRawClasses(
  schoolId: string,
  classes: string[],
  today = todayISO(),
  days = HISTORY_DAYS
): Promise<RawClasses> {
  const dates = Array.from({ length: days }, (_, i) => addDays(today, i - (days - 1)));

  try {
    const [rosterEntries, attendanceGrid] = await Promise.all([
      Promise.all(
        classes.map(async (cls) => {
          const snap = await getDocs(query(collection(db, "schools", schoolId, "students"), where("class", "==", cls)));
          const roster: RosterStudent[] = snap.docs
            .filter((d) => d.data().status === "Active")
            .map((d) => ({ id: d.id, name: d.data().name ?? "", admissionNo: d.data().admissionNo ?? "" }))
            .sort((a, b) => a.name.localeCompare(b.name));
          return [cls, roster] as const;
        })
      ),
      Promise.all(
        classes.flatMap((cls) =>
          dates.map(async (date) => {
            const snap = await getDoc(doc(db, "schools", schoolId, "attendance", attendanceDocId(date, cls)));
            return snap.exists() ? toAttendanceRecord(snap.id, snap.data()) : null;
          })
        )
      ),
    ]);

    return {
      rosters: Object.fromEntries(rosterEntries),
      attendance: attendanceGrid.filter((r): r is AttendanceRecord => r !== null),
    };
  } catch (err) {
    if (err instanceof FirebaseError && err.code === "permission-denied") {
      throw new DashboardError("Your school's access rules blocked this. Ask your admin to publish the latest Firestore rules, then refresh.");
    }
    throw new DashboardError("Couldn't load your classes. Check your connection and try again.");
  }
}

// ─── Summary (pure, no Firebase) ──────────────────────────────────────────────

export interface ClassView {
  name: string;
  roster: RosterStudent[];
  students: number;
  todayRecord: AttendanceRecord | null;
  marked: boolean;
  recentRate: number | null;
  studentRates: Record<string, number>; // student id -> % over the loaded window
}

export interface HistoryRow {
  date: string;
  label: string;
  rates: Record<string, number | null>; // class -> rate
}

export interface ClassesSummary {
  classes: ClassView[];
  totalStudents: number;
  markedToday: number;
  withStudents: number;
  best: ClassView | null;
  needsAttention: ClassView | null;
  history: HistoryRow[];
}

export function summarizeClasses(raw: RawClasses, classes: string[], today: string, days = HISTORY_DAYS): ClassesSummary {
  const names = [...classes].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  const views: ClassView[] = names.map((name) => {
    const roster = raw.rosters[name] ?? [];
    const recs = raw.attendance.filter((r) => r.class === name);
    const todayRecord = recs.find((r) => r.date === today) ?? null;

    const per: Record<string, { a: number; t: number }> = {};
    let attended = 0;
    let total = 0;
    for (const r of recs) {
      attended += r.present + r.late;
      total += r.total;
      for (const [id, st] of Object.entries(r.records)) {
        const p = (per[id] ??= { a: 0, t: 0 });
        p.t += 1;
        if (st === "present" || st === "late") p.a += 1;
      }
    }
    const studentRates: Record<string, number> = {};
    for (const [id, p] of Object.entries(per)) if (p.t > 0) studentRates[id] = Math.round((p.a / p.t) * 100);

    return {
      name,
      roster,
      students: roster.length,
      todayRecord,
      marked: !!todayRecord,
      recentRate: attendanceRate(attended, 0, total),
      studentRates,
    };
  });

  const ranked = views.filter((v) => v.recentRate !== null);
  const best = ranked.length ? ranked.reduce((a, b) => (b.recentRate! > a.recentRate! ? b : a)) : null;
  const needsAttention = ranked.length > 1 ? ranked.reduce((a, b) => (b.recentRate! < a.recentRate! ? b : a)) : null;

  const dates = Array.from({ length: days }, (_, i) => addDays(today, -i));
  const history: HistoryRow[] = dates
    .filter((date) => raw.attendance.some((r) => r.date === date))
    .map((date) => ({
      date,
      label: date === today ? "Today" : formatDay(date, { weekday: "short", day: "numeric", month: "short" }),
      rates: Object.fromEntries(
        names.map((n) => {
          const r = raw.attendance.find((x) => x.class === n && x.date === date);
          return [n, r ? attendanceRate(r.present + r.late, 0, r.total) : null];
        })
      ),
    }));

  return {
    classes: views,
    totalStudents: views.reduce((a, v) => a + v.students, 0),
    markedToday: views.filter((v) => v.marked).length,
    withStudents: views.filter((v) => v.students > 0).length,
    best,
    needsAttention,
    history,
  };
}