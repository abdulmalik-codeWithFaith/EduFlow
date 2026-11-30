import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore";
import { FirebaseError } from "firebase/app";
import { db } from "./firebase";
import { CLASSES } from "./students";
import { todayISO } from "./attendance";

/**
 * Data model
 *   schools/{id}/feeStructures/{periodId}  { classFees: { "SS 2A": 45000, ... } }
 *   schools/{id}/payments/{auto}           one document per payment (never edited or deleted, only voided)
 *   schools/{id}/counters/receipts         { next: 124 }   -> receipt numbers RCP-000124
 * Fee records (expected / paid / balance / status) are DERIVED from students + fee structure + payments,
 * so they can never drift out of sync with the payment history.
 */

export type FeeStatus = "Paid" | "Partial" | "Unpaid";
export type PaymentMethod = "Bank Transfer" | "Cash" | "POS" | "Online" | "Cheque";
export const PAYMENT_METHODS: PaymentMethod[] = ["Bank Transfer", "Cash", "POS", "Online", "Cheque"];

export interface Payment {
  id: string;
  studentId: string;
  studentName: string;
  admissionNo: string;
  class: string;
  amount: number;
  method: PaymentMethod;
  reference: string;
  paidOn: string; // YYYY-MM-DD
  periodId: string;
  status: "confirmed" | "voided";
  receiptNo: string;
  recordedByName: string;
  voidReason: string;
  createdAt: Date | null;
}

export class FeeError extends Error {}

// ─── Money ────────────────────────────────────────────────────────────────────

export const round2 = (n: number) => Math.round(n * 100) / 100;
export const naira = (n: number) => `₦${round2(n).toLocaleString()}`;

export function feeStatusFor(fee: number, paid: number): FeeStatus {
  if (paid >= fee) return "Paid";
  return paid > 0 ? "Partial" : "Unpaid";
}

// ─── Terms ────────────────────────────────────────────────────────────────────

export interface Period {
  id: string; // e.g. "2026-1" = First Term 2026/2027
  label: string;
  short: string;
  startYear: number;
  term: 1 | 2 | 3;
  start: string;
  end: string;
}

const TERM_NAMES = ["First", "Second", "Third"];

function makePeriod(startYear: number, term: 1 | 2 | 3): Period {
  const dates = {
    1: [`${startYear}-09-01`, `${startYear}-12-31`],
    2: [`${startYear + 1}-01-01`, `${startYear + 1}-04-30`],
    3: [`${startYear + 1}-05-01`, `${startYear + 1}-08-31`],
  }[term];
  return {
    id: `${startYear}-${term}`,
    label: `${TERM_NAMES[term - 1]} Term ${startYear}/${startYear + 1}`,
    short: `${TERM_NAMES[term - 1]} Term`,
    startYear,
    term,
    start: dates[0],
    end: dates[1],
  };
}

/** Same calendar as the rest of the app: Sep–Dec, Jan–Apr, May–Aug */
export function periodForDate(iso: string): Period {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  if (m >= 9) return makePeriod(y, 1);
  if (m <= 4) return makePeriod(y - 1, 2);
  return makePeriod(y - 1, 3);
}

export function previousPeriod(p: Period): Period {
  if (p.term === 1) return makePeriod(p.startYear - 1, 3);
  return makePeriod(p.startYear, (p.term - 1) as 1 | 2);
}

export function listPeriods(count = 6): Period[] {
  const out: Period[] = [periodForDate(todayISO())];
  while (out.length < count) out.push(previousPeriod(out[out.length - 1]));
  return out;
}

export function periodMonths(p: Period) {
  const startMonth = Number(p.start.slice(5, 7));
  const startY = Number(p.start.slice(0, 4));
  return Array.from({ length: 4 }, (_, i) => {
    const m0 = startMonth - 1 + i;
    const year = startY + Math.floor(m0 / 12);
    const month = (m0 % 12) + 1;
    const key = `${year}-${String(month).padStart(2, "0")}`;
    const label = new Date(year, month - 1, 1).toLocaleDateString("en-GB", { month: "short" });
    return { key, label };
  });
}

// ─── Firestore ────────────────────────────────────────────────────────────────

const paymentsCol = (schoolId: string) => collection(db, "schools", schoolId, "payments");
const structureDoc = (schoolId: string, periodId: string) =>
  doc(db, "schools", schoolId, "feeStructures", periodId);

function mapFirebaseError(err: unknown): FeeError {
  if (err instanceof FeeError) return err;
  if (err instanceof FirebaseError) {
    if (err.code === "permission-denied")
      return new FeeError("You don't have permission to do that. Check that your school is approved.");
    if (err.code === "unavailable" || err.code === "network-request-failed")
      return new FeeError("Network error. Check your connection and try again.");
    if (err.code === "not-found") return new FeeError("That student no longer exists.");
  }
  return new FeeError("Something went wrong. Please try again.");
}

export function subscribeFeeStructure(
  schoolId: string,
  periodId: string,
  onData: (classFees: Record<string, number> | null) => void,
  onError: (message: string) => void
): Unsubscribe {
  return onSnapshot(
    structureDoc(schoolId, periodId),
    (snap) => {
      if (!snap.exists()) return onData(null);
      const raw = (snap.data().classFees ?? {}) as Record<string, unknown>;
      const fees: Record<string, number> = {};
      for (const [k, v] of Object.entries(raw)) if (typeof v === "number") fees[k] = v;
      onData(fees);
    },
    (err) => onError(mapFirebaseError(err).message)
  );
}

export async function getFeeStructure(schoolId: string, periodId: string) {
  try {
    const snap = await getDoc(structureDoc(schoolId, periodId));
    return snap.exists() ? ((snap.data().classFees ?? {}) as Record<string, number>) : null;
  } catch (err) {
    throw mapFirebaseError(err);
  }
}

export async function saveFeeStructure(
  schoolId: string,
  periodId: string,
  classFees: Record<string, number>,
  uid: string
) {
  for (const [cls, amt] of Object.entries(classFees)) {
    if (!CLASSES.includes(cls)) throw new FeeError(`Unknown class: ${cls}`);
    if (!Number.isFinite(amt) || amt < 0 || amt > 10_000_000) throw new FeeError(`Invalid fee for ${cls}.`);
  }
  try {
    await setDoc(structureDoc(schoolId, periodId), {
      periodId,
      classFees,
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    throw mapFirebaseError(err);
  }
}

export function subscribePayments(
  schoolId: string,
  periodId: string,
  onData: (payments: Payment[]) => void,
  onError: (message: string) => void
): Unsubscribe {
  return onSnapshot(
    query(paymentsCol(schoolId), where("periodId", "==", periodId)),
    (snap) => {
      const list: Payment[] = snap.docs.map((d) => {
        const data = d.data({ serverTimestamps: "estimate" });
        return {
          id: d.id,
          studentId: data.studentId ?? "",
          studentName: data.studentName ?? "",
          admissionNo: data.admissionNo ?? "",
          class: data.class ?? "",
          amount: typeof data.amount === "number" ? data.amount : 0,
          method: (data.method as PaymentMethod) ?? "Cash",
          reference: data.reference ?? "",
          paidOn: data.paidOn ?? "",
          periodId: data.periodId ?? periodId,
          status: data.status === "voided" ? "voided" : "confirmed",
          receiptNo: data.receiptNo ?? "",
          recordedByName: data.recordedByName ?? "",
          voidReason: data.voidReason ?? "",
          createdAt: data.createdAt?.toDate ? data.createdAt.toDate() : null,
        };
      });
      onData(list);
    },
    (err) => onError(mapFirebaseError(err).message)
  );
}

export interface RecordPaymentInput {
  studentId: string;
  studentName: string;
  admissionNo: string;
  class: string;
  parentName: string;
  amount: number;
  method: PaymentMethod;
  reference: string;
  paidOn: string;
  periodId: string;
}

/**
 * One transaction: next receipt number + payment document + (optionally) the student's feeStatus.
 * `newStudentStatus` is only passed for the CURRENT term so back-payments for old terms don't change it.
 */
export async function recordPayment(
  schoolId: string,
  input: RecordPaymentInput,
  by: { uid: string; name: string },
  newStudentStatus: FeeStatus | null
) {
  if (!Number.isFinite(input.amount) || input.amount <= 0) throw new FeeError("Enter a valid amount.");
  if (!PAYMENT_METHODS.includes(input.method)) throw new FeeError("Choose a payment method.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.paidOn) || input.paidOn > todayISO())
    throw new FeeError("The payment date can't be in the future.");

  const counterRef = doc(db, "schools", schoolId, "counters", "receipts");
  const studentRef = doc(db, "schools", schoolId, "students", input.studentId);
  const payRef = doc(paymentsCol(schoolId));

  try {
    const receiptNo = await runTransaction(db, async (tx) => {
      const counter = await tx.get(counterRef);
      const n = counter.exists() && typeof counter.data().next === "number" ? counter.data().next : 1;
      const no = `RCP-${String(n).padStart(6, "0")}`;

      tx.set(counterRef, { next: n + 1 });
      tx.set(payRef, {
        studentId: input.studentId,
        studentName: input.studentName,
        admissionNo: input.admissionNo,
        class: input.class,
        parentName: input.parentName,
        amount: round2(input.amount),
        method: input.method,
        reference: input.reference.trim(),
        paidOn: input.paidOn,
        periodId: input.periodId,
        status: "confirmed",
        receiptNo: no,
        recordedBy: by.uid,
        recordedByName: by.name,
        createdAt: serverTimestamp(),
      });
      if (newStudentStatus) tx.update(studentRef, { feeStatus: newStudentStatus });
      return no;
    });
    return receiptNo;
  } catch (err) {
    throw mapFirebaseError(err);
  }
}

/** Payments are never deleted. A mistake is voided with a reason, and stays visible in the history. */
export async function voidPayment(
  schoolId: string,
  payment: Payment,
  reason: string,
  uid: string,
  newStudentStatus: FeeStatus | null
) {
  if (reason.trim().length < 3) throw new FeeError("Please give a reason for voiding this payment.");
  try {
    const batch = writeBatch(db);
    batch.update(doc(paymentsCol(schoolId), payment.id), {
      status: "voided",
      voidReason: reason.trim(),
      voidedBy: uid,
      voidedAt: serverTimestamp(),
    });
    if (newStudentStatus) {
      batch.update(doc(db, "schools", schoolId, "students", payment.studentId), { feeStatus: newStudentStatus });
    }
    await batch.commit();
  } catch (err) {
    throw mapFirebaseError(err);
  }
}

// ─── Reminders ────────────────────────────────────────────────────────────────

/** "0803 111 2222" / "+234 803 111 2222" -> "2348031112222" (what wa.me expects) */
export function whatsappNumber(phone: string) {
  const d = phone.replace(/\D/g, "");
  if (d.startsWith("234")) return d;
  if (d.startsWith("0")) return `234${d.slice(1)}`;
  if (d.length === 10) return `234${d}`;
  return d;
}

export function reminderMessage(p: {
  parentName: string;
  studentName: string;
  cls: string;
  balance: number;
  periodLabel: string;
  schoolName: string;
}) {
  return (
    `Dear ${p.parentName}, this is a friendly reminder from ${p.schoolName}. ` +
    `${p.studentName} (${p.cls}) has an outstanding balance of ${naira(p.balance)} for the ${p.periodLabel}. ` +
    `Kindly make payment at your earliest convenience. Thank you.`
  );
}

// ─── Receipt printing ─────────────────────────────────────────────────────────

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function printReceipt(p: Payment, schoolName: string, periodLabel: string) {
  const w = window.open("", "_blank", "width=480,height=640");
  if (!w) return false;
  const date = new Date(`${p.paidOn}T00:00:00`).toLocaleDateString("en-GB", {
    day: "numeric", month: "long", year: "numeric",
  });
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(p.receiptNo)}</title>
<style>
  body{font-family:system-ui,Arial,sans-serif;max-width:380px;margin:24px auto;color:#0f172a}
  h1{font-size:18px;margin:0;text-align:center} .sub{text-align:center;color:#64748b;font-size:12px;margin:4px 0 16px}
  .row{display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px dashed #cbd5e1;font-size:13px}
  .row span:first-child{color:#64748b} .amt{font-size:22px;font-weight:800;text-align:center;margin:16px 0}
  .void{color:#dc2626;text-align:center;font-weight:700;border:2px solid #dc2626;padding:6px;margin-bottom:12px}
  .foot{text-align:center;color:#94a3b8;font-size:11px;margin-top:20px}
</style></head><body>
  <h1>${esc(schoolName)}</h1><div class="sub">Official Fee Receipt</div>
  ${p.status === "voided" ? '<div class="void">VOIDED</div>' : ""}
  <div class="amt">${esc(naira(p.amount))}</div>
  <div class="row"><span>Receipt No.</span><span>${esc(p.receiptNo)}</span></div>
  <div class="row"><span>Date paid</span><span>${esc(date)}</span></div>
  <div class="row"><span>Student</span><span>${esc(p.studentName)}</span></div>
  <div class="row"><span>Admission No.</span><span>${esc(p.admissionNo)}</span></div>
  <div class="row"><span>Class</span><span>${esc(p.class)}</span></div>
  <div class="row"><span>Term</span><span>${esc(periodLabel)}</span></div>
  <div class="row"><span>Method</span><span>${esc(p.method)}</span></div>
  ${p.reference ? `<div class="row"><span>Reference</span><span>${esc(p.reference)}</span></div>` : ""}
  <div class="row"><span>Received by</span><span>${esc(p.recordedByName)}</span></div>
  <div class="foot">Generated by EduFlow</div>
  <script>window.onload=function(){window.print()}</script>
</body></html>`);
  w.document.close();
  return true;
}