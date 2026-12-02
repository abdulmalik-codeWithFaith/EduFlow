import { subscribeStudents, type Student } from "./students";
import { subscribeTeachers, type Teacher } from "./teachers";
import { subscribeAttendance, attendanceRate, todayISO, type AttendanceRecord } from "./attendance";
import {
  periodMonths,
  round2,
  feeStatusFor,
  subscribeFeeStructure,
  subscribePayments,
  type FeeStatus,
  type Payment,
  type Period,
} from "./fees";
import { subscribeResults, type ResultDoc, type ResultRow } from "./results";

/**
 * Reports read the data the other modules already write. Nothing here is stored:
 * every figure is calculated from students, attendance, payments and results,
 * so a report can never disagree with the page it came from.
 */

export interface ReportData {
  students: Student[];
  teachers: Teacher[];
  attendance: AttendanceRecord[];
  payments: Payment[];
  classFees: Record<string, number> | null;
  results: ResultDoc[];
  loadedAt: Date;
}

/** Takes the first snapshot of a live subscription, then stops listening. */
function once<T>(
  subscribe: (onData: (d: T) => void, onError: (m: string) => void) => () => void
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let unsub: (() => void) | null = null;
    let finished = false;
    const finish = (fn: () => void) => {
      if (finished) return;
      finished = true;
      if (unsub) unsub();
      fn();
    };
    unsub = subscribe(
      (d) => finish(() => resolve(d)),
      (m) => finish(() => reject(new Error(m)))
    );
    if (finished) unsub();
  });
}

export async function loadReportData(schoolId: string, period: Period): Promise<ReportData> {
  const today = todayISO();
  const end = period.end < today ? period.end : today;

  const [students, teachers, attendance, payments, classFees, results] = await Promise.all([
    once<Student[]>((ok, err) => subscribeStudents(schoolId, ok, err)),
    once<Teacher[]>((ok, err) => subscribeTeachers(schoolId, ok, err)),
    once<AttendanceRecord[]>((ok, err) => subscribeAttendance(schoolId, period.start, end, ok, err)),
    once<Payment[]>((ok, err) => subscribePayments(schoolId, period.id, ok, err)),
    once<Record<string, number> | null>((ok, err) => subscribeFeeStructure(schoolId, period.id, ok, err)),
    once<ResultDoc[]>((ok, err) => subscribeResults(schoolId, period.id, ok, err)),
  ]);

  return { students, teachers, attendance, payments, classFees, results, loadedAt: new Date() };
}

// ─── Students ─────────────────────────────────────────────────────────────────

export function currentStudents(students: Student[]) {
  return students.filter((s) => s.status !== "Graduated");
}

export function genderBreakdown(students: Student[]) {
  const list = currentStudents(students);
  const male = list.filter((s) => s.gender === "Male").length;
  const female = list.filter((s) => s.gender === "Female").length;
  return { male, female, other: list.length - male - female, total: list.length };
}

// ─── Attendance ───────────────────────────────────────────────────────────────

export interface ClassAttendance {
  attended: number;
  absent: number;
  total: number;
  rate: number | null;
  days: number;
}

export function attendanceSummary(records: AttendanceRecord[], period: Period) {
  let attended = 0;
  let absent = 0;
  const dates = new Set<string>();
  const byClass: Record<string, ClassAttendance> = {};
  const perStudent = new Map<string, { attended: number; total: number }>();
  const monthTotals: Record<string, { attended: number; absent: number }> = {};

  for (const r of records) {
    const a = r.present + r.late;
    attended += a;
    absent += r.absent;
    dates.add(r.date);

    const c = (byClass[r.class] ??= { attended: 0, absent: 0, total: 0, rate: null, days: 0 });
    c.attended += a;
    c.absent += r.absent;
    c.total += r.total;
    c.days += 1;

    const m = (monthTotals[r.date.slice(0, 7)] ??= { attended: 0, absent: 0 });
    m.attended += a;
    m.absent += r.absent;

    for (const [studentId, status] of Object.entries(r.records)) {
      const s = perStudent.get(studentId) ?? { attended: 0, total: 0 };
      s.total += 1;
      if (status === "present" || status === "late") s.attended += 1;
      perStudent.set(studentId, s);
    }
  }

  for (const c of Object.values(byClass)) c.rate = attendanceRate(c.attended, 0, c.total);

  const byMonth = periodMonths(period).map((m) => {
    const t = monthTotals[m.key];
    return {
      key: m.key,
      month: m.label,
      attended: t?.attended ?? 0,
      absent: t?.absent ?? 0,
      rate: t ? attendanceRate(t.attended, 0, t.attended + t.absent) : null,
    };
  });

  return {
    days: dates.size,
    overallRate: attendanceRate(attended, 0, attended + absent),
    byMonth,
    byClass,
    perStudent,
  };
}

// ─── Fees ─────────────────────────────────────────────────────────────────────

export interface ClassFees {
  fee: number;
  students: number;
  expected: number;
  collected: number;
  outstanding: number;
  rate: number | null;
}

export function feeSummary(
  students: Student[],
  classFees: Record<string, number> | null,
  payments: Payment[],
  period: Period
) {
  const empty = {
    hasStructure: false,
    expected: 0,
    collected: 0,
    outstanding: 0,
    defaulters: 0,
    rate: null as number | null,
    byClass: {} as Record<string, ClassFees>,
    perStudent: new Map<string, { fee: number; paid: number; balance: number; status: FeeStatus }>(),
    byMonth: periodMonths(period).map((m) => ({ key: m.key, month: m.label, collected: 0, cumulativeRate: null as number | null })),
    unassigned: 0,
  };
  if (!classFees) return empty;

  const confirmed = payments.filter((p) => p.status === "confirmed");
  const paidBy = new Map<string, number>();
  for (const p of confirmed) paidBy.set(p.studentId, round2((paidBy.get(p.studentId) ?? 0) + p.amount));

  const byClass: Record<string, ClassFees> = {};
  const perStudent = new Map<string, { fee: number; paid: number; balance: number; status: FeeStatus }>();
  let expected = 0;
  let collected = 0;
  let outstanding = 0;
  let defaulters = 0;
  let unassigned = 0;

  for (const s of currentStudents(students)) {
    const fee = classFees[s.class];
    if (fee === undefined) {
      unassigned++;
      continue;
    }
    const paid = paidBy.get(s.id) ?? 0;
    const balance = Math.max(0, round2(fee - paid));
    const counted = Math.min(paid, fee);
    const status = feeStatusFor(fee, paid);

    perStudent.set(s.id, { fee, paid, balance, status });
    expected = round2(expected + fee);
    collected = round2(collected + counted);
    outstanding = round2(outstanding + balance);
    if (status !== "Paid") defaulters++;

    const c = (byClass[s.class] ??= { fee, students: 0, expected: 0, collected: 0, outstanding: 0, rate: null });
    c.students += 1;
    c.expected = round2(c.expected + fee);
    c.collected = round2(c.collected + counted);
    c.outstanding = round2(c.outstanding + balance);
  }
  for (const c of Object.values(byClass)) c.rate = c.expected > 0 ? Math.round((c.collected / c.expected) * 100) : null;

  const monthSums: Record<string, number> = {};
  for (const p of confirmed) monthSums[p.paidOn.slice(0, 7)] = round2((monthSums[p.paidOn.slice(0, 7)] ?? 0) + p.amount);

  const currentMonth = todayISO().slice(0, 7);
  let running = 0;
  const byMonth = periodMonths(period).map((m) => {
    const c = monthSums[m.key] ?? 0;
    running = round2(running + c);
    return {
      key: m.key,
      month: m.label,
      collected: c,
      cumulativeRate: m.key <= currentMonth && expected > 0 ? Math.min(100, Math.round((running / expected) * 100)) : null,
    };
  });

  return {
    hasStructure: true,
    expected,
    collected,
    outstanding,
    defaulters,
    rate: expected > 0 ? Math.round((collected / expected) * 100) : null,
    byClass,
    perStudent,
    byMonth,
    unassigned,
  };
}

// ─── Results ──────────────────────────────────────────────────────────────────

export function resultsSummary(rows: ResultRow[]) {
  const done = rows.filter((r) => r.complete);
  const avg = done.length ? Math.round((done.reduce((a, r) => a + r.average, 0) / done.length) * 10) / 10 : null;
  return {
    complete: done.length,
    total: rows.length,
    average: avg,
    passed: done.filter((r) => r.average >= 50).length,
    failed: done.filter((r) => r.average < 40).length,
    gradeA: done.filter((r) => r.average >= 70).length,
    top: [...done].sort((a, b) => b.average - a.average).slice(0, 5),
  };
}

// ─── Per-class comparison ─────────────────────────────────────────────────────

export interface ClassRow {
  class: string;
  students: number;
  teachers: string;
  attendance: number | null;
  feeRate: number | null;
  avgScore: number | null;
}

export function classComparison(
  students: Student[],
  teachers: Teacher[],
  att: ReturnType<typeof attendanceSummary>,
  fees: ReturnType<typeof feeSummary>,
  rows: ResultRow[]
): ClassRow[] {
  const classes = [...new Set(currentStudents(students).map((s) => s.class))].sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true })
  );
  return classes.map((cls) => {
    const names = teachers.filter((t) => t.status !== "Suspended" && t.classes.includes(cls)).map((t) => t.name);
    const done = rows.filter((r) => r.class === cls && r.complete);
    return {
      class: cls,
      students: currentStudents(students).filter((s) => s.class === cls).length,
      teachers: names.length === 0 ? "—" : names.length === 1 ? names[0] : `${names[0]} +${names.length - 1}`,
      attendance: att.byClass[cls]?.rate ?? null,
      feeRate: fees.byClass[cls]?.rate ?? null,
      avgScore: done.length ? Math.round((done.reduce((a, r) => a + r.average, 0) / done.length) * 10) / 10 : null,
    };
  });
}

export const money = (n: number) =>
  n >= 1_000_000 ? `₦${(n / 1_000_000).toFixed(1)}M` : n >= 100_000 ? `₦${Math.round(n / 1000)}k` : `₦${round2(n).toLocaleString()}`;