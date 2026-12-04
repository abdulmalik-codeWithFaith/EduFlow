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
import { periodForDate } from "./fees";
import { formatWhen, isUrgentNotice, toAnnouncement, type Announcement } from "./announcements";

/**
 * Everything here is read ONE CLASS / ONE DOCUMENT at a time, because the security rules only
 * let a teacher read data for the classes they are assigned to. (A broad query would be refused.)
 */

export interface RawDashboard {
  rosters: Record<string, number>; // class -> students (not graduated)
  attendance: AttendanceRecord[]; // last 7 days, my classes only
  results: Record<string, { subjects: Record<string, number | null> }[]>; // class -> per-student subject totals
  notices: Announcement[];
}

export interface TeacherRef {
  classes: string[];
  subjects: string[];
}

export class DashboardError extends Error {}

const NOTICE_AUDIENCES = ["All", "Teachers", "Teachers & Students"] as const;

export async function loadRawDashboard(schoolId: string, teacher: TeacherRef, today = todayISO()): Promise<RawDashboard> {
  const school = (name: string) => collection(db, "schools", schoolId, name);
  const period = periodForDate(today);
  const dates = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));

  try {
    const [rosterEntries, attendanceGrid, resultEntries, noticeSets] = await Promise.all([
      Promise.all(
        teacher.classes.map(async (cls) => {
          const snap = await getDocs(query(school("students"), where("class", "==", cls)));
          return [cls, snap.docs.filter((d) => d.data().status !== "Graduated").length] as const;
        })
      ),
      Promise.all(
        teacher.classes.flatMap((cls) =>
          dates.map(async (date) => {
            const id = attendanceDocId(date, cls);
            const snap = await getDoc(doc(db, "schools", schoolId, "attendance", id));
            return snap.exists() ? toAttendanceRecord(snap.id, snap.data()) : null;
          })
        )
      ),
      Promise.all(
        teacher.classes.map(async (cls) => {
          const snap = await getDocs(query(school("results"), where("periodId", "==", period.id), where("class", "==", cls)));
          const students = snap.docs.map((d) => {
            const subjects: Record<string, number | null> = {};
            const scores = Array.isArray(d.data().scores) ? d.data().scores : [];
            for (const e of scores) {
              subjects[String(e.subject)] =
                typeof e.ca === "number" && typeof e.exam === "number" ? e.ca + e.exam : null;
            }
            return { subjects };
          });
          return [cls, students] as const;
        })
      ),
      Promise.all(
        NOTICE_AUDIENCES.map(async (aud) => {
          const snap = await getDocs(query(school("announcements"), where("status", "==", "published"), where("audience", "==", aud)));
          return snap.docs.map((d) => toAnnouncement(d.id, d.data()));
        })
      ),
    ]);

    return {
      rosters: Object.fromEntries(rosterEntries),
      attendance: attendanceGrid.filter((r): r is AttendanceRecord => r !== null),
      results: Object.fromEntries(resultEntries),
      notices: noticeSets.flat(),
    };
  } catch (err) {
    if (err instanceof FirebaseError && err.code === "permission-denied") {
      throw new DashboardError(
        "Your school's access rules blocked this. Ask your admin to publish the latest Firestore rules, then refresh."
      );
    }
    throw new DashboardError("Couldn't load your dashboard. Check your connection and try again.");
  }
}

// ─── Summary (pure, no Firebase) ──────────────────────────────────────────────

export interface ClassSummary {
  name: string;
  students: number;
  todayRecord: AttendanceRecord | null;
  marked: boolean;
  resultsDone: number;
  resultsPending: boolean;
  avgScore: number | null;
}

export interface TeacherDashboard {
  classes: ClassSummary[];
  totalStudents: number;
  weekRate: number | null;
  resultsPending: number;
  week: { date: string; day: string; rate: number | null }[];
  recent: AttendanceRecord[];
  notices: { id: string; title: string; from: string; when: string; urgent: boolean }[];
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function summarizeDashboard(raw: RawDashboard, teacher: TeacherRef, today: string, now: Date): TeacherDashboard {
  const classNames = [...teacher.classes].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  const classes: ClassSummary[] = classNames.map((name) => {
    const students = raw.rosters[name] ?? 0;
    const todayRecord = raw.attendance.find((r) => r.class === name && r.date === today) ?? null;

    const docs = raw.results[name] ?? [];
    const totals: number[] = [];
    let done = 0;
    for (const d of docs) {
      const mine = teacher.subjects.map((s) => d.subjects[s] ?? null);
      mine.forEach((t) => t !== null && totals.push(t));
      if (teacher.subjects.length > 0 && mine.every((t) => t !== null)) done++;
    }
    const resultsDone = Math.min(done, students);

    return {
      name,
      students,
      todayRecord,
      marked: !!todayRecord,
      resultsDone,
      resultsPending: students > 0 && teacher.subjects.length > 0 && resultsDone < students,
      avgScore: totals.length ? round1(totals.reduce((a, b) => a + b, 0) / totals.length) : null,
    };
  });

  const dates = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const week = dates.map((date) => {
    const recs = raw.attendance.filter((r) => r.date === date);
    const attended = recs.reduce((a, r) => a + r.present + r.late, 0);
    const total = recs.reduce((a, r) => a + r.total, 0);
    return { date, day: date === today ? "Today" : formatDay(date, { weekday: "short" }), rate: attendanceRate(attended, 0, total) };
  });

  const attendedAll = raw.attendance.reduce((a, r) => a + r.present + r.late, 0);
  const totalAll = raw.attendance.reduce((a, r) => a + r.total, 0);

  const live = raw.notices
    .filter((n) => n.publishAt && n.publishAt.getTime() <= now.getTime())
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || (b.publishAt!.getTime() - a.publishAt!.getTime()))
    .slice(0, 5)
    .map((n) => ({
      id: n.id,
      title: n.title,
      from: n.authorName || "Admin",
      when: formatWhen(n.publishAt, now),
      urgent: isUrgentNotice(n),
    }));

  return {
    classes,
    totalStudents: classes.reduce((a, c) => a + c.students, 0),
    weekRate: attendanceRate(attendedAll, 0, totalAll),
    resultsPending: classes.filter((c) => c.resultsPending).length,
    week,
    recent: [...raw.attendance].sort((a, b) => b.date.localeCompare(a.date) || a.class.localeCompare(b.class)).slice(0, 6),
    notices: live,
  };
}

export function greeting(now = new Date()) {
  const h = now.getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}