"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  Search,
  Menu,
  X,
  Plus,
  Download,
  Filter,
  ChevronLeft,
  ChevronRight,
  CheckCircle,
  XCircle,
  Clock,
  ArrowUpDown,
  Loader2,
  Send,
  AlertTriangle,
  AlertCircle,
  TrendingUp,
  Wallet,
  Receipt,
  Banknote,
  Eye,
  CreditCard,
  MessageSquare,
  Printer,
  Settings2,
  Copy,
  Ban,
  Users,
} from "lucide-react";
import { XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar } from "recharts";
import AdminSidebar from "@/components/AdminSidebar";
import { useSchoolAdmin } from "@/lib/useSchoolAdmin";
import { logoutUser } from "@/lib/loginUser";
import { csvCell, downloadCsv } from "@/lib/csv";
import { avatarColorFor, getInitials } from "@/lib/utils";
import { todayISO } from "@/lib/attendance";
import { CLASSES, subscribeStudents, type Student } from "@/lib/students";
import {
  FeeError,
  PAYMENT_METHODS,
  feeStatusFor,
  getFeeStructure,
  listPeriods,
  naira,
  periodMonths,
  previousPeriod,
  printReceipt,
  recordPayment,
  reminderMessage,
  round2,
  saveFeeStructure,
  subscribeFeeStructure,
  subscribePayments,
  voidPayment,
  whatsappNumber,
  type FeeStatus,
  type Payment,
  type PaymentMethod,
  type Period,
} from "@/lib/fees";

// ─── Types ────────────────────────────────────────────────────────────────────

interface FeeRecord {
  id: string;
  student: Student;
  studentName: string;
  admissionNo: string;
  class: string;
  parentName: string;
  parentPhone: string;
  termFee: number;
  amountPaid: number;
  balance: number;
  status: FeeStatus;
  lastPayment: Payment | null;
}

type SortField = "studentName" | "class" | "termFee" | "amountPaid" | "balance" | "lastPayment" | "status";

const STATUS_ORDER: Record<FeeStatus, number> = { Unpaid: 0, Partial: 1, Paid: 2 };

// ─── Status Badge ─────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: FeeStatus }) {
  const map = {
    Paid: { cls: "bg-emerald-50 text-emerald-700 border-emerald-200", Icon: CheckCircle },
    Partial: { cls: "bg-amber-50 text-amber-700 border-amber-200", Icon: Clock },
    Unpaid: { cls: "bg-red-50 text-red-600 border-red-200", Icon: XCircle },
  };
  const { cls, Icon } = map[status];
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full border ${cls}`}>
      <Icon className="w-3 h-3" />
      {status}
    </span>
  );
}

function ModalShell({
  children,
  onClose,
  busy,
  maxWidth = "max-w-md",
}: {
  children: React.ReactNode;
  onClose: () => void;
  busy?: boolean;
  maxWidth?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4"
      onClick={busy ? undefined : onClose}
    >
      <motion.div
        initial={{ scale: 0.94, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.94, y: 20 }}
        transition={{ type: "spring", damping: 28, stiffness: 280 }}
        className={`bg-white rounded-2xl shadow-2xl w-full ${maxWidth} max-h-[90vh] overflow-y-auto`}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </motion.div>
    </motion.div>
  );
}

function ModalHeader({
  icon: Icon,
  iconCls,
  title,
  subtitle,
  onClose,
}: {
  icon: React.ElementType;
  iconCls: string;
  title: string;
  subtitle: string;
  onClose: () => void;
}) {
  return (
    <div className="flex items-center justify-between px-6 py-5 border-b border-slate-100">
      <div className="flex items-center gap-3">
        <div className={`w-10 h-10 ${iconCls} rounded-xl flex items-center justify-center`}>
          <Icon className="w-5 h-5" />
        </div>
        <div>
          <h2 className="font-black text-slate-900">{title}</h2>
          <p className="text-xs text-slate-400">{subtitle}</p>
        </div>
      </div>
      <button onClick={onClose} className="p-2 rounded-xl hover:bg-slate-100 text-slate-500">
        <X className="w-5 h-5" />
      </button>
    </div>
  );
}

const fieldCls = (err?: string) =>
  `w-full px-3.5 py-2.5 rounded-xl border text-sm text-slate-900 placeholder:text-slate-400 bg-white outline-none transition-all ${
    err ? "border-red-300 ring-2 ring-red-100" : "border-slate-200 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-50"
  }`;

// ─── Record Payment Modal ─────────────────────────────────────────────────────

function RecordPaymentModal({
  records,
  preselected,
  period,
  onClose,
  onSubmit,
}: {
  records: FeeRecord[];
  preselected: FeeRecord | null;
  period: Period;
  onClose: () => void;
  onSubmit: (
    record: FeeRecord,
    data: { amount: number; method: PaymentMethod; reference: string; paidOn: string }
  ) => Promise<string>;
}) {
  const today = todayISO();
  const maxDate = period.end < today ? period.end : today;
  const defaultDate = today < period.start ? period.start : maxDate;

  const [selected, setSelected] = useState<FeeRecord | null>(preselected);
  const [q, setQ] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("Bank Transfer");
  const [reference, setReference] = useState("");
  const [paidOn, setPaidOn] = useState(defaultDate);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [receiptNo, setReceiptNo] = useState<string | null>(null);

  // Use the live record so the balance updates if another payment lands
  const live = selected ? records.find((r) => r.id === selected.id) ?? selected : null;

  const matches = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    return records
      .filter((r) => r.balance > 0 && (r.studentName.toLowerCase().includes(s) || r.admissionNo.toLowerCase().includes(s)))
      .slice(0, 6);
  }, [q, records]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || !live) return;
    const errs: Record<string, string> = {};
    const amt = parseFloat(amount);
    if (!amount || isNaN(amt) || amt <= 0) errs.amount = "Enter a valid amount";
    else if (round2(amt) > live.balance) errs.amount = `Can't exceed the balance of ${naira(live.balance)}`;
    if (!paidOn || paidOn > maxDate || paidOn < period.start) errs.paidOn = "Date must be within this term and not in the future";
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setLoading(true);
    setSubmitError(null);
    try {
      const no = await onSubmit(live, { amount: round2(amt), method, reference, paidOn });
      setReceiptNo(no);
      setTimeout(onClose, 1800);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Could not record the payment.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalShell onClose={onClose} busy={loading}>
      <ModalHeader icon={Receipt} iconCls="bg-emerald-100 text-emerald-600" title="Record Payment" subtitle={period.label} onClose={onClose} />

      {receiptNo ? (
        <div className="flex flex-col items-center justify-center py-14 px-6 text-center">
          <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 220 }} className="w-16 h-16 bg-emerald-100 rounded-full flex items-center justify-center mb-4">
            <CheckCircle className="w-8 h-8 text-emerald-600" />
          </motion.div>
          <h3 className="font-black text-slate-900 text-lg mb-1">Payment Recorded!</h3>
          <p className="text-sm text-slate-500">
            {naira(parseFloat(amount || "0"))} via {method}
          </p>
          <p className="text-xs font-bold text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full mt-3">Receipt {receiptNo}</p>
        </div>
      ) : (
        <form onSubmit={submit} className="p-6 space-y-5" noValidate>
          {!live ? (
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">Student name or admission no.</label>
              <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Start typing…" className={fieldCls()} />
              {q.trim() && matches.length === 0 && (
                <p className="text-xs text-slate-400 mt-2">No student with an outstanding balance matches.</p>
              )}
              {matches.length > 0 && (
                <div className="mt-2 border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100">
                  {matches.map((r) => (
                    <button key={r.id} type="button" onClick={() => setSelected(r)} className="w-full flex items-center gap-3 px-3 py-2.5 hover:bg-slate-50 text-left">
                      <div className={`w-8 h-8 ${avatarColorFor(r.studentName)} rounded-lg flex items-center justify-center text-white text-xs font-black`}>{getInitials(r.studentName)}</div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">{r.studentName}</p>
                        <p className="text-xs text-slate-400">{r.class} · {r.admissionNo}</p>
                      </div>
                      <span className="text-xs font-black text-red-600">{naira(r.balance)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4">
              <div className="flex items-center gap-3 mb-3">
                <div className={`w-10 h-10 ${avatarColorFor(live.studentName)} rounded-xl flex items-center justify-center text-white text-sm font-black`}>{getInitials(live.studentName)}</div>
                <div className="flex-1 min-w-0">
                  <p className="font-black text-slate-900 truncate">{live.studentName}</p>
                  <p className="text-xs text-slate-500">{live.class} · {live.admissionNo}</p>
                </div>
                {!preselected && (
                  <button type="button" onClick={() => setSelected(null)} className="text-xs font-bold text-slate-500 hover:text-slate-800">Change</button>
                )}
              </div>
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="bg-white rounded-xl p-2.5 border border-slate-100">
                  <p className="font-black text-slate-900">{naira(live.termFee)}</p>
                  <p className="text-slate-500 mt-0.5">Term Fee</p>
                </div>
                <div className="bg-emerald-50 rounded-xl p-2.5 border border-emerald-100">
                  <p className="font-black text-emerald-700">{naira(live.amountPaid)}</p>
                  <p className="text-emerald-600 mt-0.5">Paid</p>
                </div>
                <div className="bg-red-50 rounded-xl p-2.5 border border-red-100">
                  <p className="font-black text-red-700">{naira(live.balance)}</p>
                  <p className="text-red-600 mt-0.5">Balance</p>
                </div>
              </div>
            </div>
          )}

          {live && (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">Amount Paid (₦)</label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-black text-sm">₦</span>
                  <input type="number" min="0" step="0.01" placeholder="0.00" value={amount} onChange={(e) => { setAmount(e.target.value); setErrors((p) => ({ ...p, amount: "" })); }} className={`${fieldCls(errors.amount)} pl-8`} />
                </div>
                {errors.amount && <p className="text-xs text-red-500 mt-1">{errors.amount}</p>}
                <div className="flex gap-2 mt-2">
                  {[
                    { label: "Pay full", v: live.balance },
                    { label: "Pay half", v: round2(live.balance / 2) },
                  ].map((b) => (
                    <button key={b.label} type="button" onClick={() => setAmount(String(b.v))} className="text-xs font-bold text-emerald-600 bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 rounded-lg transition-all border border-emerald-200">
                      {b.label} ({naira(b.v)})
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">Payment Method</label>
                <div className="grid grid-cols-3 gap-2">
                  {PAYMENT_METHODS.map((m) => (
                    <button key={m} type="button" onClick={() => setMethod(m)} className={`py-2 px-3 rounded-xl text-xs font-bold border-2 transition-all ${method === m ? "border-emerald-500 bg-emerald-50 text-emerald-700" : "border-slate-200 text-slate-600 hover:border-slate-300"}`}>
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">Date paid</label>
                  <input type="date" value={paidOn} min={period.start} max={maxDate} onChange={(e) => { setPaidOn(e.target.value); setErrors((p) => ({ ...p, paidOn: "" })); }} className={fieldCls(errors.paidOn)} />
                  {errors.paidOn && <p className="text-xs text-red-500 mt-1">{errors.paidOn}</p>}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">Reference (optional)</label>
                  <input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="e.g. transfer ID" className={fieldCls()} />
                </div>
              </div>

              {submitError && (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
                  <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  {submitError}
                </div>
              )}
            </>
          )}

          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onClose} disabled={loading} className="flex-1 py-3 border-2 border-slate-200 hover:border-slate-300 disabled:opacity-60 text-slate-700 font-bold rounded-xl text-sm transition-all">
              Cancel
            </button>
            <motion.button type="submit" disabled={loading || !live} whileHover={{ scale: loading || !live ? 1 : 1.02 }} whileTap={{ scale: loading || !live ? 1 : 0.98 }} className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-black rounded-xl text-sm flex items-center justify-center gap-2 shadow-md transition-colors">
              {loading ? <><Loader2 className="w-4 h-4 animate-spin" /> Saving…</> : <><Receipt className="w-4 h-4" /> Record Payment</>}
            </motion.button>
          </div>
        </form>
      )}
    </ModalShell>
  );
}

// ─── Set Fees Modal ───────────────────────────────────────────────────────────

function SetFeesModal({
  period,
  existing,
  studentCounts,
  onClose,
  onSave,
  onCopyPrevious,
}: {
  period: Period;
  existing: Record<string, number> | null;
  studentCounts: Record<string, number>;
  onClose: () => void;
  onSave: (fees: Record<string, number>) => Promise<void>;
  onCopyPrevious: () => Promise<Record<string, number> | null>;
}) {
  const [values, setValues] = useState<Record<string, string>>(() => {
    const v: Record<string, string> = {};
    for (const c of CLASSES) if (existing?.[c] !== undefined) v[c] = String(existing[c]);
    return v;
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [copying, setCopying] = useState(false);
  const [saved, setSaved] = useState(false);

  const inUse = CLASSES.filter((c) => (studentCounts[c] ?? 0) > 0);
  const others = CLASSES.filter((c) => !(studentCounts[c] > 0));

  const copy = async () => {
    setCopying(true);
    setError(null);
    try {
      const prev = await onCopyPrevious();
      if (!prev) setError(`No fees were set for ${previousPeriod(period).label}.`);
      else {
        const v: Record<string, string> = {};
        for (const [k, n] of Object.entries(prev)) v[k] = String(n);
        setValues(v);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not copy.");
    } finally {
      setCopying(false);
    }
  };

  const save = async () => {
    setError(null);
    const fees: Record<string, number> = {};
    for (const c of CLASSES) {
      const raw = (values[c] ?? "").trim();
      if (!raw) continue;
      const n = Number(raw);
      if (!Number.isFinite(n) || n < 0 || n > 10_000_000) return setError(`Enter a valid amount for ${c}.`);
      fees[c] = round2(n);
    }
    if (Object.keys(fees).length === 0) return setError("Set a fee for at least one class.");
    setSaving(true);
    try {
      await onSave(fees);
      setSaved(true);
      setTimeout(onClose, 800);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save fees.");
    } finally {
      setSaving(false);
    }
  };

  const row = (c: string) => (
    <div key={c} className="flex items-center gap-3">
      <div className="w-20">
        <p className="text-sm font-black text-slate-800">{c}</p>
        <p className="text-xs text-slate-400">{studentCounts[c] ?? 0} students</p>
      </div>
      <div className="relative flex-1">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-black text-sm">₦</span>
        <input type="number" min="0" placeholder="Not set" value={values[c] ?? ""} onChange={(e) => { setValues((p) => ({ ...p, [c]: e.target.value })); setError(null); }} className={`${fieldCls()} pl-7`} />
      </div>
    </div>
  );

  return (
    <ModalShell onClose={onClose} busy={saving} maxWidth="max-w-lg">
      <ModalHeader icon={Settings2} iconCls="bg-blue-100 text-blue-600" title="Set Term Fees" subtitle={period.label} onClose={onClose} />
      {saved ? (
        <div className="flex flex-col items-center py-14 text-center">
          <CheckCircle className="w-12 h-12 text-emerald-600 mb-3" />
          <p className="font-black text-slate-900">Fees saved</p>
        </div>
      ) : (
        <div className="p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-slate-500">One fee per class. Leave blank if a class isn&apos;t charged.</p>
            <button type="button" onClick={copy} disabled={copying} className="text-xs font-bold text-blue-600 hover:underline whitespace-nowrap disabled:opacity-60">
              {copying ? "Copying…" : "Copy from last term"}
            </button>
          </div>

          {inUse.length > 0 && (
            <div className="space-y-3">
              <p className="text-xs font-black text-slate-500 uppercase tracking-widest">Classes with students</p>
              {inUse.map(row)}
            </div>
          )}
          <div className="space-y-3">
            <p className="text-xs font-black text-slate-500 uppercase tracking-widest">{inUse.length ? "Other classes" : "Classes"}</p>
            {others.map(row)}
          </div>

          <p className="text-xs text-slate-400 bg-slate-50 rounded-xl p-3">
            Changing a fee recalculates every balance for this term. Payments already recorded are not affected.
          </p>

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
              <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
              {error}
            </div>
          )}

          <div className="flex gap-3">
            <button onClick={onClose} disabled={saving} className="flex-1 py-3 border-2 border-slate-200 hover:border-slate-300 disabled:opacity-60 text-slate-700 font-bold rounded-xl text-sm">Cancel</button>
            <button onClick={save} disabled={saving} className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-black rounded-xl text-sm flex items-center justify-center gap-2">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : "Save Fees"}
            </button>
          </div>
        </div>
      )}
    </ModalShell>
  );
}

// ─── Reminders Modal ──────────────────────────────────────────────────────────

function RemindersModal({
  defaulters,
  period,
  schoolName,
  onClose,
}: {
  defaulters: FeeRecord[];
  period: Period;
  schoolName: string;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState<string | null>(null);

  const msgFor = (d: FeeRecord) =>
    reminderMessage({
      parentName: d.parentName,
      studentName: d.studentName,
      cls: d.class,
      balance: d.balance,
      periodLabel: period.label,
      schoolName,
    });

  const copy = async (d: FeeRecord) => {
    try {
      await navigator.clipboard.writeText(msgFor(d));
      setCopied(d.id);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      /* clipboard unavailable */
    }
  };

  const sorted = [...defaulters].sort((a, b) => b.balance - a.balance);

  return (
    <ModalShell onClose={onClose} maxWidth="max-w-lg">
      <ModalHeader icon={MessageSquare} iconCls="bg-blue-100 text-blue-600" title="Fee Reminders" subtitle={`${sorted.length} parent${sorted.length === 1 ? "" : "s"} with a balance`} onClose={onClose} />
      <div className="p-6 space-y-3">
        <p className="text-xs text-slate-500 bg-slate-50 rounded-xl p-3">
          Tap WhatsApp or SMS to open a ready-written message to that parent. Nothing is sent until you press send in your own app.
        </p>
        {sorted.length === 0 ? (
          <p className="text-sm text-slate-500 text-center py-8">Nobody owes anything. 🎉</p>
        ) : (
          sorted.map((d) => (
            <div key={d.id} className="border border-slate-100 rounded-xl p-3">
              <div className="flex items-center gap-3">
                <div className={`w-9 h-9 ${avatarColorFor(d.studentName)} rounded-lg flex items-center justify-center text-white text-xs font-black flex-shrink-0`}>{getInitials(d.studentName)}</div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-slate-900 truncate">{d.studentName}</p>
                  <p className="text-xs text-slate-500 truncate">{d.parentName} · {d.parentPhone}</p>
                </div>
                <p className="text-sm font-black text-red-600">{naira(d.balance)}</p>
              </div>
              <div className="flex gap-2 mt-3">
                <a href={`https://wa.me/${whatsappNumber(d.parentPhone)}?text=${encodeURIComponent(msgFor(d))}`} target="_blank" rel="noopener noreferrer" className="flex-1 text-center text-xs font-bold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 py-2 rounded-lg">
                  WhatsApp
                </a>
                <a href={`sms:${d.parentPhone.replace(/\s/g, "")}?body=${encodeURIComponent(msgFor(d))}`} className="flex-1 text-center text-xs font-bold bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 py-2 rounded-lg">
                  SMS
                </a>
                <button onClick={() => copy(d)} className="flex items-center justify-center gap-1 px-3 text-xs font-bold bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200 py-2 rounded-lg">
                  <Copy className="w-3 h-3" /> {copied === d.id ? "Copied" : "Copy"}
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </ModalShell>
  );
}

// ─── Receipt + Void Modals ────────────────────────────────────────────────────

function ReceiptModal({
  payment,
  schoolName,
  period,
  onClose,
}: {
  payment: Payment;
  schoolName: string;
  period: Period;
  onClose: () => void;
}) {
  const [blocked, setBlocked] = useState(false);
  const rows: [string, string][] = [
    ["Receipt No.", payment.receiptNo],
    ["Student", payment.studentName],
    ["Admission No.", payment.admissionNo],
    ["Class", payment.class],
    ["Term", period.label],
    ["Method", payment.method],
    ["Date paid", new Date(`${payment.paidOn}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })],
    ...(payment.reference ? ([["Reference", payment.reference]] as [string, string][]) : []),
    ["Received by", payment.recordedByName],
  ];

  return (
    <ModalShell onClose={onClose}>
      <ModalHeader icon={Receipt} iconCls="bg-emerald-100 text-emerald-600" title="Fee Receipt" subtitle={schoolName} onClose={onClose} />
      <div className="p-6">
        {payment.status === "voided" && (
          <div className="mb-4 rounded-xl border-2 border-red-300 bg-red-50 text-red-700 text-center font-black py-2 text-sm">
            VOIDED{payment.voidReason ? ` — ${payment.voidReason}` : ""}
          </div>
        )}
        <p className={`text-3xl font-black text-center mb-4 ${payment.status === "voided" ? "text-slate-400 line-through" : "text-slate-900"}`}>{naira(payment.amount)}</p>
        <div className="divide-y divide-dashed divide-slate-200">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between py-2 text-sm">
              <span className="text-slate-500">{k}</span>
              <span className="font-semibold text-slate-800 text-right">{v}</span>
            </div>
          ))}
        </div>
        {blocked && <p className="text-xs text-red-500 mt-3">Your browser blocked the print window. Allow pop-ups for this site and try again.</p>}
        <button
          onClick={() => setBlocked(!printReceipt(payment, schoolName, period.label))}
          className="mt-5 w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl text-sm flex items-center justify-center gap-2"
        >
          <Printer className="w-4 h-4" /> Print Receipt
        </button>
      </div>
    </ModalShell>
  );
}

function VoidModal({
  payment,
  onClose,
  onConfirm,
}: {
  payment: Payment;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    if (reason.trim().length < 3) return setError("Please give a reason.");
    setLoading(true);
    setError(null);
    try {
      await onConfirm(reason);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not void the payment.");
      setLoading(false);
    }
  };

  return (
    <ModalShell onClose={onClose} busy={loading}>
      <ModalHeader icon={Ban} iconCls="bg-red-100 text-red-600" title="Void Payment" subtitle={payment.receiptNo} onClose={onClose} />
      <div className="p-6 space-y-4">
        <p className="text-sm text-slate-600">
          Void <span className="font-black">{naira(payment.amount)}</span> paid by <span className="font-black">{payment.studentName}</span>? The balance goes back up. The payment stays in the history marked as voided — it is never deleted.
        </p>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1.5">Reason *</label>
          <input value={reason} onChange={(e) => { setReason(e.target.value); setError(null); }} placeholder="e.g. Wrong student selected" className={fieldCls(error ?? undefined)} />
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex gap-3">
          <button onClick={onClose} disabled={loading} className="flex-1 py-2.5 border-2 border-slate-200 hover:border-slate-300 disabled:opacity-60 text-slate-700 font-bold rounded-xl text-sm">Cancel</button>
          <button onClick={run} disabled={loading} className="flex-1 py-2.5 bg-red-600 hover:bg-red-700 disabled:opacity-70 text-white font-black rounded-xl text-sm flex items-center justify-center gap-2">
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Void payment"}
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

// ─── Tooltip ─────────────────────────────────────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function ChartTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2.5 text-xs shadow-xl">
      <p className="text-slate-400 font-semibold mb-1">{label}</p>
      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
      {payload.map((p: any) => (
        <p key={p.name} style={{ color: p.color }} className="font-bold capitalize">
          {p.name}: {naira(p.value)}
        </p>
      ))}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

const ITEMS_PER_PAGE = 8;

export default function FeesPage() {
  const router = useRouter();
  const { loading: authLoading, admin, school } = useSchoolAdmin();
  const schoolId = school?.id;

  const periods = useMemo(() => listPeriods(6), []);
  const currentPeriod = periods[0];

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"overview" | "records" | "transactions">("overview");
  const [period, setPeriod] = useState<Period>(currentPeriod);

  const [students, setStudents] = useState<Student[]>([]);
  const [classFees, setClassFees] = useState<Record<string, number> | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [studentsLoading, setStudentsLoading] = useState(true);
  const [structureLoading, setStructureLoading] = useState(true);
  const [paymentsLoading, setPaymentsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState<"All" | FeeStatus>("All");
  const [filterClass, setFilterClass] = useState("All");
  const [showFilters, setShowFilters] = useState(false);
  const [sortField, setSortField] = useState<SortField>("studentName");
  const [sortAsc, setSortAsc] = useState(true);
  const [page, setPage] = useState(1);

  const [recordingFor, setRecordingFor] = useState<FeeRecord | "new" | null>(null);
  const [showSetFees, setShowSetFees] = useState(false);
  const [showReminders, setShowReminders] = useState(false);
  const [receiptFor, setReceiptFor] = useState<Payment | null>(null);
  const [voiding, setVoiding] = useState<Payment | null>(null);

  // Students (live)
  useEffect(() => {
    if (!schoolId) return;
    return subscribeStudents(
      schoolId,
      (list) => {
        setStudents(list);
        setStudentsLoading(false);
      },
      (m) => {
        setLoadError(m);
        setStudentsLoading(false);
      }
    );
  }, [schoolId]);

  // Fee structure + payments for the selected term (live)
  useEffect(() => {
    if (!schoolId) return;
    setStructureLoading(true);
    setPaymentsLoading(true);
    const u1 = subscribeFeeStructure(
      schoolId,
      period.id,
      (fees) => {
        setClassFees(fees);
        setStructureLoading(false);
      },
      (m) => {
        setLoadError(m);
        setStructureLoading(false);
      }
    );
    const u2 = subscribePayments(
      schoolId,
      period.id,
      (list) => {
        setPayments(list);
        setPaymentsLoading(false);
      },
      (m) => {
        setLoadError(m);
        setPaymentsLoading(false);
      }
    );
    return () => {
      u1();
      u2();
    };
  }, [schoolId, period.id]);

  // ── Derived data ────────────────────────────────────────────────────────────

  const confirmed = useMemo(() => payments.filter((p) => p.status === "confirmed"), [payments]);

  const records: FeeRecord[] = useMemo(() => {
    if (!classFees) return [];
    const byStudent = new Map<string, { paid: number; last: Payment | null }>();
    for (const p of confirmed) {
      const e = byStudent.get(p.studentId) ?? { paid: 0, last: null };
      e.paid = round2(e.paid + p.amount);
      if (!e.last || p.paidOn > e.last.paidOn || (p.paidOn === e.last.paidOn && (p.createdAt?.getTime() ?? 0) > (e.last.createdAt?.getTime() ?? 0))) e.last = p;
      byStudent.set(p.studentId, e);
    }
    return students
      .filter((s) => s.status !== "Graduated" && classFees[s.class] !== undefined)
      .map((s) => {
        const fee = classFees[s.class];
        const e = byStudent.get(s.id);
        const paid = e?.paid ?? 0;
        return {
          id: s.id,
          student: s,
          studentName: s.name,
          admissionNo: s.admissionNo,
          class: s.class,
          parentName: s.parentName,
          parentPhone: s.parentPhone,
          termFee: fee,
          amountPaid: paid,
          balance: Math.max(0, round2(fee - paid)),
          status: feeStatusFor(fee, paid),
          lastPayment: e?.last ?? null,
        };
      });
  }, [students, classFees, confirmed]);

  const unassigned = useMemo(
    () => (classFees ? students.filter((s) => s.status !== "Graduated" && classFees[s.class] === undefined).length : 0),
    [students, classFees]
  );

  const studentCounts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const s of students) if (s.status !== "Graduated") c[s.class] = (c[s.class] ?? 0) + 1;
    return c;
  }, [students]);

  const totals = useMemo(() => {
    const totalFees = round2(records.reduce((a, r) => a + r.termFee, 0));
    const collected = round2(records.reduce((a, r) => a + Math.min(r.amountPaid, r.termFee), 0));
    const outstanding = round2(records.reduce((a, r) => a + r.balance, 0));
    return {
      totalFees,
      collected,
      outstanding,
      paid: records.filter((r) => r.status === "Paid").length,
      partial: records.filter((r) => r.status === "Partial").length,
      unpaid: records.filter((r) => r.status === "Unpaid").length,
      rate: totalFees > 0 ? Math.round((collected / totalFees) * 100) : 0,
    };
  }, [records]);

  const defaulters = useMemo(() => records.filter((r) => r.status !== "Paid"), [records]);

  const monthly = useMemo(() => {
    const sums: Record<string, number> = {};
    for (const p of confirmed) sums[p.paidOn.slice(0, 7)] = round2((sums[p.paidOn.slice(0, 7)] ?? 0) + p.amount);
    return periodMonths(period).map((m) => ({ month: m.label, collected: sums[m.key] ?? 0 }));
  }, [confirmed, period]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = records.filter((r) => {
      if (q && !r.studentName.toLowerCase().includes(q) && !r.admissionNo.toLowerCase().includes(q) && !r.class.toLowerCase().includes(q)) return false;
      if (filterStatus !== "All" && r.status !== filterStatus) return false;
      if (filterClass !== "All" && r.class !== filterClass) return false;
      return true;
    });
    return [...list].sort((a, b) => {
      let cmp: number;
      switch (sortField) {
        case "termFee": case "amountPaid": case "balance":
          cmp = a[sortField] - b[sortField]; break;
        case "status":
          cmp = STATUS_ORDER[a.status] - STATUS_ORDER[b.status]; break;
        case "lastPayment":
          cmp = (a.lastPayment?.paidOn ?? "").localeCompare(b.lastPayment?.paidOn ?? ""); break;
        default:
          cmp = String(a[sortField]).localeCompare(String(b[sortField]), undefined, { sensitivity: "base", numeric: true });
      }
      return sortAsc ? cmp : -cmp;
    });
  }, [records, search, filterStatus, filterClass, sortField, sortAsc]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);
  const paginated = filtered.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);
  const pageStart = Math.max(1, Math.min(page - 2, totalPages - 4));
  const pageNumbers = Array.from({ length: Math.min(5, totalPages) }, (_, i) => pageStart + i);

  const classOptions = useMemo(() => [...new Set(records.map((r) => r.class))].sort(), [records]);

  const sortedPayments = useMemo(
    () => [...payments].sort((a, b) => b.paidOn.localeCompare(a.paidOn) || (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0)),
    [payments]
  );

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

  const handleRecord = async (
    r: FeeRecord,
    d: { amount: number; method: PaymentMethod; reference: string; paidOn: string }
  ) => {
    if (!schoolId || !admin) throw new FeeError("Not signed in.");
    // Only the current term updates the student's feeStatus badge on the Students page
    const status = period.id === currentPeriod.id ? feeStatusFor(r.termFee, round2(r.amountPaid + d.amount)) : null;
    return recordPayment(
      schoolId,
      {
        studentId: r.id,
        studentName: r.studentName,
        admissionNo: r.admissionNo,
        class: r.class,
        parentName: r.parentName,
        amount: d.amount,
        method: d.method,
        reference: d.reference,
        paidOn: d.paidOn,
        periodId: period.id,
      },
      { uid: admin.uid, name: admin.name },
      status
    );
  };

  const handleVoid = async (reason: string) => {
    if (!schoolId || !admin || !voiding) throw new FeeError("Not signed in.");
    const rec = records.find((r) => r.id === voiding.studentId);
    const status = rec && period.id === currentPeriod.id ? feeStatusFor(rec.termFee, round2(rec.amountPaid - voiding.amount)) : null;
    await voidPayment(schoolId, voiding, reason, admin.uid, status);
  };

  const handleSaveFees = async (fees: Record<string, number>) => {
    if (!schoolId || !admin) throw new FeeError("Not signed in.");
    await saveFeeStructure(schoolId, period.id, fees, admin.uid);
  };

  const handleCopyPrevious = async () => {
    if (!schoolId) return null;
    return getFeeStructure(schoolId, previousPeriod(period).id);
  };

  const exportRecords = () => {
    if (records.length === 0) return;
    const header = ["Student", "Admission No", "Class", "Parent", "Parent Phone", "Term Fee", "Paid", "Balance", "Status", "Last Payment"];
    const lines = filtered.map((r) =>
      [r.studentName, r.admissionNo, r.class, r.parentName, r.parentPhone, String(r.termFee), String(r.amountPaid), String(r.balance), r.status, r.lastPayment?.paidOn ?? ""].map(csvCell).join(",")
    );
    downloadCsv(`fees-${period.id}.csv`, [header.map(csvCell).join(","), ...lines].join("\r\n"));
  };

  const exportTransactions = () => {
    if (payments.length === 0) return;
    const header = ["Receipt", "Date Paid", "Student", "Admission No", "Class", "Amount", "Method", "Reference", "Status", "Recorded By", "Void Reason"];
    const lines = sortedPayments.map((p) =>
      [p.receiptNo, p.paidOn, p.studentName, p.admissionNo, p.class, String(p.amount), p.method, p.reference, p.status, p.recordedByName, p.voidReason].map(csvCell).join(",")
    );
    downloadCsv(`transactions-${period.id}.csv`, [header.map(csvCell).join(","), ...lines].join("\r\n"));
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
  const loading = studentsLoading || structureLoading || paymentsLoading;
  const noStudents = !studentsLoading && students.filter((s) => s.status !== "Graduated").length === 0;
  const structureMissing = !structureLoading && classFees === null;

  const statCards = [
    { label: "Total Expected", value: naira(totals.totalFees), sub: period.short, icon: Banknote, color: "bg-slate-900", iconCls: "bg-white/10 text-white", dark: true },
    { label: "Collected", value: naira(totals.collected), sub: `${totals.rate}% of total`, icon: Wallet, color: "bg-white border border-slate-100", iconCls: "bg-emerald-100 text-emerald-600", valCls: "text-emerald-700" },
    { label: "Outstanding", value: naira(totals.outstanding), sub: `${defaulters.length} student${defaulters.length === 1 ? "" : "s"}`, icon: AlertTriangle, color: "bg-white border border-slate-100", iconCls: "bg-red-100 text-red-600", valCls: "text-red-700" },
    { label: "Collection Rate", value: `${totals.rate}%`, sub: "Of fees due", icon: TrendingUp, color: "bg-white border border-slate-100", iconCls: "bg-blue-100 text-blue-600", valCls: "text-blue-700" },
  ];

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
        {/* Header */}
        <header className="flex items-center justify-between px-6 py-4 bg-white border-b border-slate-100 gap-4 flex-shrink-0 flex-wrap">
          <div className="flex items-center gap-4">
            <button onClick={() => setSidebarOpen(true)} className="lg:hidden p-2 text-slate-500 rounded-lg hover:bg-slate-100">
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <h1 className="text-lg font-black text-slate-900">Fee Management</h1>
              <p className="text-xs text-slate-400 mt-0.5">{period.label}{classFees ? ` · ${totals.rate}% collected` : ""}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
            <select
              value={period.id}
              onChange={(e) => {
                setPeriod(periods.find((p) => p.id === e.target.value) ?? currentPeriod);
                setPage(1);
                setFilterStatus("All");
                setFilterClass("All");
              }}
              className="px-3 py-2.5 text-sm font-bold border-2 border-slate-200 rounded-xl bg-white text-slate-700 outline-none focus:border-emerald-400"
            >
              {periods.map((p) => (
                <option key={p.id} value={p.id}>{p.label}</option>
              ))}
            </select>
            <button onClick={() => setShowSetFees(true)} className="flex items-center gap-2 px-3 sm:px-4 py-2.5 border-2 border-slate-200 hover:border-slate-300 text-slate-700 font-bold rounded-xl text-sm transition-all">
              <Settings2 className="w-4 h-4" /> <span className="hidden sm:inline">Set Fees</span>
            </button>
            <button onClick={() => setShowReminders(true)} disabled={defaulters.length === 0} className="flex items-center gap-2 px-3 sm:px-4 py-2.5 border-2 border-slate-200 hover:border-blue-300 hover:text-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-slate-700 font-bold rounded-xl text-sm transition-all">
              <Send className="w-4 h-4" /> <span className="hidden sm:inline">Reminders</span>
              {defaulters.length > 0 && <span className="min-w-5 h-5 px-1 bg-red-500 text-white rounded-full text-xs font-black flex items-center justify-center">{defaulters.length}</span>}
            </button>
            <button onClick={exportRecords} disabled={records.length === 0} className="flex items-center gap-2 px-3 sm:px-4 py-2.5 border-2 border-slate-200 hover:border-slate-300 disabled:opacity-50 disabled:cursor-not-allowed text-slate-700 font-bold rounded-xl text-sm transition-all">
              <Download className="w-4 h-4" /> <span className="hidden sm:inline">Export</span>
            </button>
            <motion.button whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }} onClick={() => setRecordingFor("new")} disabled={records.length === 0} className="flex items-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold rounded-xl text-sm shadow-md shadow-emerald-100 transition-colors">
              <Plus className="w-4 h-4" /> <span className="hidden sm:inline">Record Payment</span>
            </motion.button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto px-4 md:px-6 py-6 space-y-6">
          {loadError && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
              <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
              {loadError}
            </div>
          )}

          {loading ? (
            <div className="bg-white border border-slate-100 rounded-2xl py-24 flex flex-col items-center gap-3 shadow-sm">
              <Loader2 className="w-6 h-6 text-emerald-600 animate-spin" />
              <p className="text-sm text-slate-500">Loading fees…</p>
            </div>
          ) : noStudents ? (
            <div className="bg-white border border-slate-100 rounded-2xl py-16 px-6 text-center shadow-sm">
              <div className="w-16 h-16 bg-emerald-50 rounded-2xl flex items-center justify-center mx-auto mb-4"><Users className="w-8 h-8 text-emerald-500" /></div>
              <h3 className="font-black text-slate-900 text-lg">No students yet</h3>
              <p className="text-sm text-slate-500 mt-1 max-w-sm mx-auto">Fees are charged per student, so add your students first.</p>
              <Link href="/dashboard/students" className="inline-flex mt-6 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl text-sm">Go to Students</Link>
            </div>
          ) : structureMissing ? (
            <div className="bg-white border border-slate-100 rounded-2xl py-16 px-6 text-center shadow-sm">
              <div className="w-16 h-16 bg-blue-50 rounded-2xl flex items-center justify-center mx-auto mb-4"><Settings2 className="w-8 h-8 text-blue-500" /></div>
              <h3 className="font-black text-slate-900 text-lg">Set the fees for {period.label}</h3>
              <p className="text-sm text-slate-500 mt-1 max-w-sm mx-auto">Enter the fee for each class once, and EduFlow works out every student&apos;s balance automatically.</p>
              <button onClick={() => setShowSetFees(true)} className="mt-6 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl text-sm">Set Fees</button>
            </div>
          ) : (
            <>
              {unassigned > 0 && (
                <div className="flex items-start gap-3 p-4 bg-amber-50 border border-amber-200 rounded-2xl">
                  <AlertTriangle className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
                  <p className="text-sm text-amber-800 flex-1">
                    <span className="font-bold">{unassigned} student{unassigned === 1 ? " is" : "s are"} in a class with no fee set</span> and {unassigned === 1 ? "isn't" : "aren't"} counted below.
                  </p>
                  <button onClick={() => setShowSetFees(true)} className="text-xs font-black text-amber-700 bg-amber-100 hover:bg-amber-200 px-3 py-1.5 rounded-lg whitespace-nowrap">Set fees</button>
                </div>
              )}

              {/* Stat cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {statCards.map((s, i) => (
                  <motion.div key={s.label} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.07, duration: 0.4, ease: [0.22, 1, 0.36, 1] }} className={`${s.color} rounded-2xl p-5 shadow-sm`}>
                    <div className="flex items-center justify-between mb-3">
                      <div className={`w-11 h-11 ${s.iconCls} rounded-xl flex items-center justify-center`}><s.icon className="w-5 h-5" /></div>
                      {i === 3 && (
                        <div className="h-2 w-24 bg-slate-100 rounded-full overflow-hidden">
                          <motion.div initial={{ width: 0 }} animate={{ width: `${totals.rate}%` }} transition={{ duration: 1, delay: 0.5 }} className="h-full bg-blue-500 rounded-full" />
                        </div>
                      )}
                    </div>
                    <p className={`text-2xl font-black mb-0.5 ${s.dark ? "text-white" : s.valCls}`}>{s.value}</p>
                    <p className={`text-sm font-bold ${s.dark ? "text-white/90" : "text-slate-700"}`}>{s.label}</p>
                    <p className={`text-xs mt-0.5 ${s.dark ? "text-white/60" : "text-slate-400"}`}>{s.sub}</p>
                  </motion.div>
                ))}
              </div>

              {/* Status pills */}
              <div className="flex flex-wrap gap-3">
                {[
                  { label: "Fully Paid", count: totals.paid, color: "bg-emerald-50 text-emerald-700 border-emerald-200" },
                  { label: "Partial Payment", count: totals.partial, color: "bg-amber-50 text-amber-700 border-amber-200" },
                  { label: "Unpaid", count: totals.unpaid, color: "bg-red-50 text-red-700 border-red-200" },
                ].map((s) => (
                  <div key={s.label} className={`flex items-center gap-2 px-4 py-2 rounded-xl border text-sm font-bold ${s.color}`}>
                    <span className="text-xl font-black">{s.count}</span>
                    <span>{s.label}</span>
                  </div>
                ))}
              </div>

              {/* Tabs */}
              <div className="flex gap-1 bg-slate-100 p-1 rounded-xl w-fit max-w-full overflow-x-auto">
                {(["overview", "records", "transactions"] as const).map((tab) => (
                  <button key={tab} onClick={() => setActiveTab(tab)} className={`px-4 py-2 rounded-lg text-sm font-bold transition-all whitespace-nowrap ${activeTab === tab ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>
                    {tab === "records" ? "Fee Records" : tab === "transactions" ? "Transactions" : "Overview"}
                  </button>
                ))}
              </div>

              <AnimatePresence mode="wait">
                {/* ── OVERVIEW ── */}
                {activeTab === "overview" && (
                  <motion.div key="overview" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-5">
                    <div className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm">
                      <h3 className="font-black text-slate-900 text-sm">Collected Per Month</h3>
                      <p className="text-xs text-slate-400 mt-0.5 mb-5">By date paid · {period.label}</p>
                      {confirmed.length === 0 ? (
                        <div className="h-[200px] flex items-center justify-center"><p className="text-sm text-slate-400">No payments recorded for this term yet.</p></div>
                      ) : (
                        <ResponsiveContainer width="100%" height={220}>
                          <BarChart data={monthly}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                            <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
                            <YAxis tick={{ fontSize: 11, fill: "#94a3b8" }} axisLine={false} tickLine={false} tickFormatter={(v) => (v >= 1000000 ? `₦${v / 1000000}M` : `₦${v / 1000}k`)} />
                            <Tooltip content={<ChartTooltip />} />
                            <Bar dataKey="collected" fill="#10b981" radius={[6, 6, 0, 0]} name="collected" maxBarSize={48} />
                          </BarChart>
                        </ResponsiveContainer>
                      )}
                    </div>

                    <div className="bg-white border border-slate-100 rounded-2xl shadow-sm overflow-hidden">
                      <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                        <div>
                          <h3 className="font-black text-slate-900 text-sm">Outstanding Balances</h3>
                          <p className="text-xs text-slate-400 mt-0.5">Largest balances first</p>
                        </div>
                        <button onClick={() => setShowReminders(true)} disabled={defaulters.length === 0} className="flex items-center gap-1.5 text-xs font-bold text-blue-600 bg-blue-50 hover:bg-blue-100 disabled:opacity-50 px-3 py-1.5 rounded-lg transition-all border border-blue-200">
                          <Send className="w-3 h-3" /> Reminders
                        </button>
                      </div>
                      {defaulters.length === 0 ? (
                        <p className="text-sm text-slate-500 text-center py-12">Everyone has paid in full. 🎉</p>
                      ) : (
                        <div className="divide-y divide-slate-50">
                          {[...defaulters].sort((a, b) => b.balance - a.balance).slice(0, 6).map((r, i) => (
                            <motion.div key={r.id} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }} className="flex items-center gap-4 px-5 py-3.5 hover:bg-slate-50 transition-colors">
                              <div className={`w-10 h-10 ${avatarColorFor(r.studentName)} rounded-xl flex items-center justify-center text-white text-sm font-black flex-shrink-0`}>{getInitials(r.studentName)}</div>
                              <div className="flex-1 min-w-0">
                                <p className="font-bold text-slate-900 text-sm truncate">{r.studentName}</p>
                                <p className="text-xs text-slate-400 truncate">{r.class} · {r.parentName}</p>
                              </div>
                              <div className="text-right mr-3">
                                <p className="font-black text-red-600 text-sm">{naira(r.balance)}</p>
                                <StatusBadge status={r.status} />
                              </div>
                              <button onClick={() => setRecordingFor(r)} className="text-xs font-bold bg-emerald-600 text-white px-3 py-1.5 rounded-lg hover:bg-emerald-700 transition-colors shadow-sm flex-shrink-0">Pay</button>
                            </motion.div>
                          ))}
                        </div>
                      )}
                      {defaulters.length > 6 && (
                        <div className="px-5 py-3 border-t border-slate-100 text-center">
                          <button onClick={() => { setActiveTab("records"); setFilterStatus("Unpaid"); setShowFilters(true); }} className="text-xs text-slate-500 font-bold hover:text-slate-800">
                            View all {defaulters.length} →
                          </button>
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}

                {/* ── RECORDS ── */}
                {activeTab === "records" && (
                  <motion.div key="records" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-4">
                    <div className="bg-white border border-slate-100 rounded-2xl p-4 shadow-sm space-y-3">
                      <div className="flex items-center gap-3">
                        <div className="flex-1 flex items-center gap-2.5 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
                          <Search className="w-4 h-4 text-slate-400 flex-shrink-0" />
                          <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search student, admission no or class…" className="text-sm text-slate-700 placeholder:text-slate-400 bg-transparent outline-none w-full" />
                          {search && <button onClick={() => setSearch("")}><X className="w-4 h-4 text-slate-400" /></button>}
                        </div>
                        <button onClick={() => setShowFilters(!showFilters)} className={`flex items-center gap-2 px-4 py-2.5 border-2 rounded-xl text-sm font-bold transition-all ${showFilters ? "border-emerald-400 bg-emerald-50 text-emerald-700" : "border-slate-200 text-slate-600"}`}>
                          <Filter className="w-4 h-4" /> Filter
                          {(filterStatus !== "All" || filterClass !== "All") && <span className="w-2 h-2 rounded-full bg-emerald-500" />}
                        </button>
                      </div>
                      <AnimatePresence>
                        {showFilters && (
                          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                            <div className="grid grid-cols-2 gap-3 pt-1">
                              <div>
                                <label className="block text-xs font-semibold text-slate-500 mb-1">Fee Status</label>
                                <select value={filterStatus} onChange={(e) => { setFilterStatus(e.target.value as "All" | FeeStatus); setPage(1); }} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white text-slate-700 outline-none focus:border-emerald-400">
                                  {["All", "Paid", "Partial", "Unpaid"].map((o) => <option key={o} value={o}>{o}</option>)}
                                </select>
                              </div>
                              <div>
                                <label className="block text-xs font-semibold text-slate-500 mb-1">Class</label>
                                <select value={filterClass} onChange={(e) => { setFilterClass(e.target.value); setPage(1); }} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white text-slate-700 outline-none focus:border-emerald-400">
                                  <option value="All">All Classes</option>
                                  {classOptions.map((c) => <option key={c} value={c}>{c}</option>)}
                                </select>
                              </div>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                      <p className="text-xs text-slate-400">
                        Showing <span className="font-bold text-slate-700">{filtered.length}</span> of <span className="font-bold text-slate-700">{records.length}</span> records
                      </p>
                    </div>

                    <div className="bg-white border border-slate-100 rounded-2xl shadow-sm overflow-hidden">
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b border-slate-100 bg-slate-50">
                              {([
                                ["Student", "studentName"], ["Class", "class"], ["Term Fee", "termFee"], ["Paid", "amountPaid"],
                                ["Balance", "balance"], ["Last Payment", "lastPayment"], ["Status", "status"],
                              ] as [string, SortField][]).map(([label, field]) => (
                                <th key={label} onClick={() => toggleSort(field)} className="text-left px-4 py-3.5 text-xs font-black text-slate-500 uppercase tracking-wide cursor-pointer hover:text-slate-800 select-none whitespace-nowrap">
                                  <div className="flex items-center gap-1.5">{label}<ArrowUpDown className={`w-3 h-3 ${sortField === field ? "text-emerald-500" : "text-slate-300"}`} /></div>
                                </th>
                              ))}
                              <th className="px-4 py-3.5 text-right text-xs font-black text-slate-500 uppercase tracking-wide">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-50">
                            {paginated.map((r, i) => (
                              <motion.tr key={r.id} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04 }} className="hover:bg-slate-50/80 transition-colors">
                                <td className="px-4 py-3.5">
                                  <div className="flex items-center gap-3">
                                    <div className={`w-9 h-9 ${avatarColorFor(r.studentName)} rounded-xl flex items-center justify-center text-white text-xs font-black flex-shrink-0`}>{getInitials(r.studentName)}</div>
                                    <div>
                                      <p className="font-bold text-slate-900 whitespace-nowrap">{r.studentName}</p>
                                      <p className="text-xs text-slate-400">{r.admissionNo}</p>
                                    </div>
                                  </div>
                                </td>
                                <td className="px-4 py-3.5"><span className="text-xs font-bold bg-slate-100 text-slate-700 px-2.5 py-1 rounded-lg">{r.class}</span></td>
                                <td className="px-4 py-3.5 font-semibold text-slate-700 whitespace-nowrap">{naira(r.termFee)}</td>
                                <td className="px-4 py-3.5 font-black text-emerald-700 whitespace-nowrap">{naira(r.amountPaid)}</td>
                                <td className="px-4 py-3.5">
                                  <span className={`font-black text-sm whitespace-nowrap ${r.balance > 0 ? "text-red-600" : "text-slate-400"}`}>{r.balance > 0 ? naira(r.balance) : "—"}</span>
                                </td>
                                <td className="px-4 py-3.5 text-xs text-slate-500 whitespace-nowrap">
                                  {r.lastPayment ? new Date(`${r.lastPayment.paidOn}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—"}
                                </td>
                                <td className="px-4 py-3.5"><StatusBadge status={r.status} /></td>
                                <td className="px-4 py-3.5">
                                  <div className="flex items-center justify-end gap-1">
                                    {r.balance > 0 && (
                                      <button onClick={() => setRecordingFor(r)} className="p-1.5 rounded-lg hover:bg-emerald-50 text-slate-400 hover:text-emerald-600 transition-colors" title="Record payment"><CreditCard className="w-4 h-4" /></button>
                                    )}
                                    <button onClick={() => r.lastPayment && setReceiptFor(r.lastPayment)} disabled={!r.lastPayment} className="p-1.5 rounded-lg hover:bg-blue-50 text-slate-400 hover:text-blue-600 disabled:opacity-30 disabled:hover:bg-transparent transition-colors" title="Latest receipt"><Eye className="w-4 h-4" /></button>
                                  </div>
                                </td>
                              </motion.tr>
                            ))}
                          </tbody>
                        </table>
                        {filtered.length === 0 && (
                          <div className="py-16 text-center">
                            <CreditCard className="w-12 h-12 text-slate-200 mx-auto mb-3" />
                            <p className="font-bold text-slate-500">No fee records found</p>
                          </div>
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

                {/* ── TRANSACTIONS ── */}
                {activeTab === "transactions" && (
                  <motion.div key="transactions" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                    <div className="bg-white border border-slate-100 rounded-2xl shadow-sm overflow-hidden">
                      <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                        <div>
                          <h3 className="font-black text-slate-900 text-sm">Transactions</h3>
                          <p className="text-xs text-slate-400 mt-0.5">{payments.length} payment{payments.length === 1 ? "" : "s"} · {period.label}</p>
                        </div>
                        <button onClick={exportTransactions} disabled={payments.length === 0} className="flex items-center gap-1.5 text-xs font-bold text-slate-600 border border-slate-200 px-3 py-1.5 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-all">
                          <Download className="w-3.5 h-3.5" /> Download
                        </button>
                      </div>
                      {sortedPayments.length === 0 ? (
                        <p className="text-sm text-slate-500 text-center py-16">No payments recorded for this term yet.</p>
                      ) : (
                        <div className="divide-y divide-slate-50">
                          {sortedPayments.map((p, i) => (
                            <motion.div key={p.id} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: Math.min(i, 10) * 0.04 }} className={`flex items-center gap-4 px-5 py-4 hover:bg-slate-50 transition-colors ${p.status === "voided" ? "opacity-60" : ""}`}>
                              <div className={`w-10 h-10 ${avatarColorFor(p.studentName)} rounded-xl flex items-center justify-center text-white text-sm font-black flex-shrink-0`}>{getInitials(p.studentName)}</div>
                              <div className="flex-1 min-w-0">
                                <p className="font-bold text-slate-900 truncate">{p.studentName}</p>
                                <p className="text-xs text-slate-400 truncate">{p.class} · {p.receiptNo}{p.reference ? ` · ${p.reference}` : ""}</p>
                              </div>
                              <div className="hidden sm:block text-center">
                                <span className="text-xs font-bold bg-slate-100 text-slate-600 px-2.5 py-1 rounded-lg">{p.method}</span>
                              </div>
                              <div className="text-right">
                                <p className={`font-black text-base ${p.status === "voided" ? "text-slate-400 line-through" : "text-slate-900"}`}>{naira(p.amount)}</p>
                                <p className="text-xs text-slate-400 mt-0.5">{new Date(`${p.paidOn}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</p>
                              </div>
                              <div className="flex-shrink-0 hidden md:block">
                                {p.status === "confirmed" ? (
                                  <span className="inline-flex items-center gap-1 text-xs font-bold bg-emerald-50 text-emerald-700 px-2.5 py-1 rounded-full border border-emerald-200"><CheckCircle className="w-3 h-3" /> Confirmed</span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-xs font-bold bg-red-50 text-red-600 px-2.5 py-1 rounded-full border border-red-200"><Ban className="w-3 h-3" /> Voided</span>
                                )}
                              </div>
                              <div className="flex items-center gap-1 flex-shrink-0">
                                <button onClick={() => setReceiptFor(p)} className="p-1.5 rounded-lg hover:bg-blue-50 text-slate-400 hover:text-blue-600 transition-colors" title="Receipt"><Receipt className="w-4 h-4" /></button>
                                {p.status === "confirmed" && (
                                  <button onClick={() => setVoiding(p)} className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-600 transition-colors" title="Void"><Ban className="w-4 h-4" /></button>
                                )}
                              </div>
                            </motion.div>
                          ))}
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </>
          )}
        </main>
      </div>

      {/* Modals */}
      <AnimatePresence>
        {recordingFor !== null && (
          <RecordPaymentModal
            records={records}
            preselected={recordingFor === "new" ? null : recordingFor}
            period={period}
            onClose={() => setRecordingFor(null)}
            onSubmit={handleRecord}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {showSetFees && (
          <SetFeesModal
            key={period.id}
            period={period}
            existing={classFees}
            studentCounts={studentCounts}
            onClose={() => setShowSetFees(false)}
            onSave={handleSaveFees}
            onCopyPrevious={handleCopyPrevious}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {showReminders && <RemindersModal defaulters={defaulters} period={period} schoolName={school.name} onClose={() => setShowReminders(false)} />}
      </AnimatePresence>
      <AnimatePresence>
        {receiptFor && <ReceiptModal payment={receiptFor} schoolName={school.name} period={period} onClose={() => setReceiptFor(null)} />}
      </AnimatePresence>
      <AnimatePresence>
        {voiding && <VoidModal payment={voiding} onClose={() => setVoiding(null)} onConfirm={handleVoid} />}
      </AnimatePresence>
    </div>
  );
}