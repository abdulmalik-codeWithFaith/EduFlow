"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  Menu,
  X,
  Plus,
  Upload,
  Download,
  Filter,
  Pencil,
  Trash2,
  Eye,
  Phone,
  Mail,
  MapPin,
  ChevronLeft,
  ChevronRight,
  CheckCircle,
  XCircle,
  AlertCircle,
  Loader2,
  UserPlus,
  ArrowUpDown,
  Search,
  Users,
  FileSpreadsheet,
} from "lucide-react";
import AdminSidebar from "@/components/AdminSidebar";
import { useSchoolAdmin } from "@/lib/useSchoolAdmin";
import { logoutUser } from "@/lib/loginUser";
import { getInitials, getSessionLabel } from "@/lib/utils";
import {
  CLASSES,
  IMPORT_TEMPLATE,
  MAX_IMPORT_ROWS,
  StudentError,
  addStudent,
  deleteStudent,
  downloadCsv,
  importStudents,
  parseStudentsCsv,
  studentIdFromAdmissionNo,
  studentsToCsv,
  subscribeStudents,
  updateStudent,
  validateStudentInput,
  type ParsedImport,
  type Student,
  type StudentErrors,
  type StudentInput,
  type StudentStatus,
} from "@/lib/students";

// ─── Small helpers ────────────────────────────────────────────────────────────

const AVATAR_PALETTE = [
  "bg-emerald-500", "bg-blue-500", "bg-violet-500", "bg-orange-500", "bg-pink-500",
  "bg-red-500", "bg-teal-500", "bg-indigo-500", "bg-amber-500", "bg-purple-500", "bg-cyan-500",
];

function avatarColor(name: string) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return AVATAR_PALETTE[h % AVATAR_PALETTE.length];
}

function formatEnrolled(d: Date | null) {
  return d ? d.toLocaleDateString("en-GB", { month: "short", year: "numeric" }) : "—";
}

const attendanceColor = (rate: number) =>
  rate >= 90 ? "text-emerald-600" : rate >= 75 ? "text-amber-600" : "text-red-600";
const attendanceBar = (rate: number) =>
  rate >= 90 ? "bg-emerald-500" : rate >= 75 ? "bg-amber-400" : "bg-red-400";

// ─── Badges ───────────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: Student["status"] }) {
  const map = {
    Active: "bg-emerald-50 text-emerald-700 border-emerald-200",
    Suspended: "bg-red-50 text-red-700 border-red-200",
    Graduated: "bg-blue-50 text-blue-700 border-blue-200",
  };
  return (
    <span className={`inline-flex items-center text-xs font-bold px-2.5 py-1 rounded-full border ${map[status]}`}>
      {status}
    </span>
  );
}

function FeeBadge({ status }: { status: Student["feeStatus"] }) {
  const map = {
    Paid: "bg-emerald-50 text-emerald-700",
    Partial: "bg-amber-50 text-amber-700",
    Unpaid: "bg-red-50 text-red-600",
  };
  const icons = { Paid: CheckCircle, Partial: AlertCircle, Unpaid: XCircle };
  const Icon = icons[status];
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full ${map[status]}`}>
      <Icon className="w-3 h-3" />
      {status}
    </span>
  );
}

// ─── Add / Edit Student Modal ─────────────────────────────────────────────────

const emptyForm: StudentInput = {
  name: "",
  admissionNo: "",
  class: "",
  gender: "",
  parentName: "",
  parentPhone: "",
  parentEmail: "",
  address: "",
};

function StudentFormModal({
  initial,
  onClose,
  onSubmit,
}: {
  initial?: Student;
  onClose: () => void;
  onSubmit: (input: StudentInput, status: StudentStatus) => Promise<void>;
}) {
  const editing = !!initial;
  const [form, setForm] = useState<StudentInput>(
    initial
      ? {
          name: initial.name,
          admissionNo: initial.admissionNo,
          class: initial.class,
          gender: initial.gender,
          parentName: initial.parentName,
          parentPhone: initial.parentPhone,
          parentEmail: initial.parentEmail,
          address: initial.address,
        }
      : emptyForm
  );
  const [status, setStatus] = useState<StudentStatus>(initial?.status ?? "Active");
  const [errors, setErrors] = useState<StudentErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  const set = (k: keyof StudentInput, v: string) => {
    setForm((p) => ({ ...p, [k]: v }));
    setErrors((p) => ({ ...p, [k]: undefined }));
    setSubmitError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    const errs = validateStudentInput(form);
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setLoading(true);
    setSubmitError(null);
    try {
      await onSubmit(form, status);
      setDone(true);
      setTimeout(onClose, 900);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  };

  const fieldClass = (err?: string) =>
    `w-full px-3.5 py-2.5 rounded-xl border text-sm text-slate-900 placeholder:text-slate-400 bg-white outline-none transition-all disabled:bg-slate-50 disabled:text-slate-500 ${
      err
        ? "border-red-300 ring-2 ring-red-100"
        : "border-slate-200 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-50"
    }`;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4"
      onClick={loading ? undefined : onClose}
    >
      <motion.div
        initial={{ scale: 0.94, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.94, y: 20 }}
        transition={{ type: "spring", damping: 28, stiffness: 280 }}
        className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-5 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-emerald-100 rounded-xl flex items-center justify-center">
              {editing ? <Pencil className="w-5 h-5 text-emerald-600" /> : <UserPlus className="w-5 h-5 text-emerald-600" />}
            </div>
            <div>
              <h2 className="font-black text-slate-900">{editing ? "Edit Student" : "Add New Student"}</h2>
              <p className="text-xs text-slate-400">
                {editing ? "Update the student's details" : "Fill in the student's details below"}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-xl hover:bg-slate-100 text-slate-500">
            <X className="w-5 h-5" />
          </button>
        </div>

        {done ? (
          <div className="flex flex-col items-center justify-center py-14 px-6 text-center">
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ type: "spring", stiffness: 220 }}
              className="w-16 h-16 bg-emerald-100 rounded-full flex items-center justify-center mb-4"
            >
              <CheckCircle className="w-8 h-8 text-emerald-600" />
            </motion.div>
            <h3 className="font-black text-slate-900 text-lg mb-1">{editing ? "Changes Saved!" : "Student Added!"}</h3>
            <p className="text-sm text-slate-500">
              {editing ? `${form.name} has been updated.` : `${form.name} has been enrolled successfully.`}
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-5" noValidate>
            <div>
              <p className="text-xs font-black text-slate-500 uppercase tracking-widest mb-3">Student Information</p>
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Full Name *</label>
                    <input placeholder="e.g. Amara Okafor" value={form.name} onChange={(e) => set("name", e.target.value)} className={fieldClass(errors.name)} />
                    {errors.name && <p className="text-xs text-red-500 mt-1">{errors.name}</p>}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Admission No. *</label>
                    <input
                      placeholder="e.g. GFC/2026/013"
                      value={form.admissionNo}
                      disabled={editing}
                      onChange={(e) => set("admissionNo", e.target.value)}
                      className={fieldClass(errors.admissionNo)}
                    />
                    {errors.admissionNo && <p className="text-xs text-red-500 mt-1">{errors.admissionNo}</p>}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Class *</label>
                    <select value={form.class} onChange={(e) => set("class", e.target.value)} className={fieldClass(errors.class)}>
                      <option value="">Select class</option>
                      {CLASSES.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                    {errors.class && <p className="text-xs text-red-500 mt-1">{errors.class}</p>}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Gender *</label>
                    <select value={form.gender} onChange={(e) => set("gender", e.target.value)} className={fieldClass(errors.gender)}>
                      <option value="">Select gender</option>
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                    </select>
                    {errors.gender && <p className="text-xs text-red-500 mt-1">{errors.gender}</p>}
                  </div>
                </div>
                {editing && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Status</label>
                    <select value={status} onChange={(e) => setStatus(e.target.value as StudentStatus)} className={fieldClass()}>
                      <option value="Active">Active</option>
                      <option value="Suspended">Suspended</option>
                      <option value="Graduated">Graduated</option>
                    </select>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Address</label>
                  <input placeholder="e.g. 14 Broad Street, Lagos" value={form.address} onChange={(e) => set("address", e.target.value)} className={fieldClass()} />
                </div>
              </div>
            </div>

            <div>
              <p className="text-xs font-black text-slate-500 uppercase tracking-widest mb-3">Parent / Guardian Information</p>
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Parent/Guardian Name *</label>
                  <input placeholder="e.g. Mrs. Ngozi Okafor" value={form.parentName} onChange={(e) => set("parentName", e.target.value)} className={fieldClass(errors.parentName)} />
                  {errors.parentName && <p className="text-xs text-red-500 mt-1">{errors.parentName}</p>}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Phone Number *</label>
                    <input type="tel" placeholder="+234 803 000 0000" value={form.parentPhone} onChange={(e) => set("parentPhone", e.target.value)} className={fieldClass(errors.parentPhone)} />
                    {errors.parentPhone && <p className="text-xs text-red-500 mt-1">{errors.parentPhone}</p>}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Email Address</label>
                    <input type="email" placeholder="parent@email.com" value={form.parentEmail} onChange={(e) => set("parentEmail", e.target.value)} className={fieldClass(errors.parentEmail)} />
                    {errors.parentEmail && <p className="text-xs text-red-500 mt-1">{errors.parentEmail}</p>}
                  </div>
                </div>
              </div>
            </div>

            {submitError && (
              <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
                <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                {submitError}
              </div>
            )}

            <div className="flex gap-3 pt-2">
              <button type="button" onClick={onClose} disabled={loading} className="flex-1 py-3 border-2 border-slate-200 hover:border-slate-300 disabled:opacity-60 text-slate-700 font-bold rounded-xl text-sm transition-all">
                Cancel
              </button>
              <motion.button
                type="submit"
                disabled={loading}
                whileHover={{ scale: loading ? 1 : 1.02 }}
                whileTap={{ scale: loading ? 1 : 0.98 }}
                className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-70 text-white font-black rounded-xl text-sm flex items-center justify-center gap-2 shadow-md shadow-emerald-100 transition-colors"
              >
                {loading ? (
                  <><Loader2 className="w-4 h-4 animate-spin" /> Saving…</>
                ) : editing ? (
                  <>Save Changes</>
                ) : (
                  <><Plus className="w-4 h-4" /> Add Student</>
                )}
              </motion.button>
            </div>
          </form>
        )}
      </motion.div>
    </motion.div>
  );
}

// ─── Import CSV Modal ─────────────────────────────────────────────────────────

function ImportModal({
  existingIds,
  onClose,
  onImport,
}: {
  existingIds: Set<string>;
  onClose: () => void;
  onImport: (rows: StudentInput[], onProgress: (d: number, t: number) => void) => Promise<number>;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [parsed, setParsed] = useState<ParsedImport | null>(null);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [imported, setImported] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleFile = async (file: File) => {
    setError(null);
    setImported(null);
    setFileName(file.name);
    if (file.size > 2 * 1024 * 1024) {
      setParsed({ valid: [], duplicates: 0, errors: [], fatal: "File is too large (max 2 MB)." });
      return;
    }
    const text = await file.text();
    setParsed(parseStudentsCsv(text, existingIds));
  };

  const runImport = async () => {
    if (!parsed || importing || parsed.valid.length === 0) return;
    setImporting(true);
    setError(null);
    try {
      const count = await onImport(parsed.valid, (done, total) => setProgress({ done, total }));
      setImported(count);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed.");
    } finally {
      setImporting(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4"
      onClick={importing ? undefined : onClose}
    >
      <motion.div
        initial={{ scale: 0.94, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.94, y: 20 }}
        transition={{ type: "spring", damping: 28, stiffness: 280 }}
        className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-5 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-blue-100 rounded-xl flex items-center justify-center">
              <FileSpreadsheet className="w-5 h-5 text-blue-600" />
            </div>
            <div>
              <h2 className="font-black text-slate-900">Import Students</h2>
              <p className="text-xs text-slate-400">Upload a CSV file (up to {MAX_IMPORT_ROWS.toLocaleString()} students)</p>
            </div>
          </div>
          <button onClick={onClose} disabled={importing} className="p-2 rounded-xl hover:bg-slate-100 text-slate-500 disabled:opacity-50">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {imported !== null ? (
            <div className="text-center py-8">
              <div className="w-16 h-16 bg-emerald-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <CheckCircle className="w-8 h-8 text-emerald-600" />
              </div>
              <h3 className="font-black text-slate-900 text-lg mb-1">Import complete</h3>
              <p className="text-sm text-slate-500">{imported} student{imported === 1 ? "" : "s"} added.</p>
              <button onClick={onClose} className="mt-5 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl text-sm">
                Done
              </button>
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={() => downloadCsv("eduflow-students-template.csv", IMPORT_TEMPLATE)}
                className="text-sm font-bold text-emerald-600 hover:underline flex items-center gap-1.5"
              >
                <Download className="w-4 h-4" /> Download CSV template
              </button>

              <div
                onClick={() => fileRef.current?.click()}
                className="border-2 border-dashed border-slate-200 hover:border-emerald-400 rounded-2xl p-8 text-center cursor-pointer transition-colors"
              >
                <Upload className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <p className="text-sm font-bold text-slate-700">{fileName || "Click to choose a .csv file"}</p>
                <p className="text-xs text-slate-400 mt-1">
                  Columns: name, admissionNo, class, gender, parentName, parentPhone (parentEmail, address optional)
                </p>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFile(f);
                    e.target.value = "";
                  }}
                />
              </div>

              {parsed?.fatal && (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
                  <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  {parsed.fatal}
                </div>
              )}

              {parsed && !parsed.fatal && (
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="bg-emerald-50 rounded-xl p-3">
                      <div className="text-xl font-black text-emerald-700">{parsed.valid.length}</div>
                      <div className="text-xs text-emerald-700 font-semibold">Ready</div>
                    </div>
                    <div className="bg-amber-50 rounded-xl p-3">
                      <div className="text-xl font-black text-amber-700">{parsed.duplicates}</div>
                      <div className="text-xs text-amber-700 font-semibold">Already exist</div>
                    </div>
                    <div className="bg-red-50 rounded-xl p-3">
                      <div className="text-xl font-black text-red-600">{parsed.errors.length}</div>
                      <div className="text-xs text-red-600 font-semibold">Invalid rows</div>
                    </div>
                  </div>

                  {parsed.errors.length > 0 && (
                    <div className="bg-slate-50 rounded-xl p-3 max-h-32 overflow-y-auto space-y-1">
                      {parsed.errors.slice(0, 20).map((er) => (
                        <p key={er.line} className="text-xs text-slate-600">
                          <span className="font-bold">Row {er.line}:</span> {er.message}
                        </p>
                      ))}
                      {parsed.errors.length > 20 && (
                        <p className="text-xs text-slate-400">…and {parsed.errors.length - 20} more</p>
                      )}
                    </div>
                  )}
                  <p className="text-xs text-slate-400">
                    Invalid rows and students that already exist are skipped. Nothing existing is overwritten.
                  </p>
                </div>
              )}

              {error && (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
                  <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  {error}
                </div>
              )}

              <div className="flex gap-3 pt-1">
                <button onClick={onClose} disabled={importing} className="flex-1 py-3 border-2 border-slate-200 hover:border-slate-300 disabled:opacity-60 text-slate-700 font-bold rounded-xl text-sm">
                  Cancel
                </button>
                <button
                  onClick={runImport}
                  disabled={importing || !parsed || !!parsed.fatal || parsed.valid.length === 0}
                  className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-black rounded-xl text-sm flex items-center justify-center gap-2"
                >
                  {importing ? (
                    <><Loader2 className="w-4 h-4 animate-spin" /> {progress.done}/{progress.total}</>
                  ) : (
                    <>Import {parsed && !parsed.fatal ? parsed.valid.length : ""} students</>
                  )}
                </button>
              </div>
            </>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}

// ─── Confirm Dialog ───────────────────────────────────────────────────────────

function ConfirmDelete({
  student,
  onCancel,
  onConfirm,
}: {
  student: Student;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setLoading(true);
    setError(null);
    try {
      await onConfirm();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove student.");
      setLoading(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 bg-black/60 z-[60] flex items-center justify-center p-4"
      onClick={loading ? undefined : onCancel}
    >
      <motion.div
        initial={{ scale: 0.94 }}
        animate={{ scale: 1 }}
        exit={{ scale: 0.94 }}
        className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-12 h-12 bg-red-100 rounded-xl flex items-center justify-center mb-4">
          <Trash2 className="w-6 h-6 text-red-600" />
        </div>
        <h3 className="font-black text-slate-900 text-lg">Remove {student.name}?</h3>
        <p className="text-sm text-slate-500 mt-1.5">
          This permanently deletes the student record ({student.admissionNo}). This can&apos;t be undone.
        </p>
        {error && <p className="text-sm text-red-600 mt-3">{error}</p>}
        <div className="flex gap-3 mt-5">
          <button onClick={onCancel} disabled={loading} className="flex-1 py-2.5 border-2 border-slate-200 hover:border-slate-300 disabled:opacity-60 text-slate-700 font-bold rounded-xl text-sm">
            Cancel
          </button>
          <button onClick={run} disabled={loading} className="flex-1 py-2.5 bg-red-600 hover:bg-red-700 disabled:opacity-70 text-white font-black rounded-xl text-sm flex items-center justify-center gap-2">
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Remove"}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

// ─── Student Detail Drawer ────────────────────────────────────────────────────

function StudentDrawer({
  student,
  onClose,
  onEdit,
  onDelete,
}: {
  student: Student;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const rate = student.attendanceRate;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 bg-black/60 z-50 flex justify-end"
      onClick={onClose}
    >
      <motion.div
        initial={{ x: 420 }}
        animate={{ x: 0 }}
        exit={{ x: 420 }}
        transition={{ type: "spring", damping: 28, stiffness: 260 }}
        className="w-full max-w-md bg-white h-full overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 bg-white border-b border-slate-100 px-6 py-4 flex items-center justify-between z-10">
          <h2 className="font-black text-slate-900">Student Profile</h2>
          <button onClick={onClose} className="p-2 rounded-xl hover:bg-slate-100 text-slate-500">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 py-6 border-b border-slate-100">
          <div className="flex items-start gap-4">
            <div className={`w-16 h-16 ${avatarColor(student.name)} rounded-2xl flex items-center justify-center text-white text-xl font-black flex-shrink-0`}>
              {getInitials(student.name)}
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="font-black text-slate-900 text-lg">{student.name}</h3>
              <p className="text-sm text-slate-500">{student.admissionNo}</p>
              <div className="flex flex-wrap gap-2 mt-2">
                <StatusBadge status={student.status} />
                <FeeBadge status={student.feeStatus} />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 mt-5">
            <div className="bg-slate-50 rounded-xl p-3 text-center">
              <div className="text-lg font-black text-slate-900">{student.class}</div>
              <div className="text-xs text-slate-500 mt-0.5">Class</div>
            </div>
            <div className="bg-slate-50 rounded-xl p-3 text-center">
              <div className={`text-lg font-black ${rate === null ? "text-slate-400" : attendanceColor(rate)}`}>
                {rate === null ? "—" : `${rate}%`}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">Attendance</div>
            </div>
            <div className="bg-slate-50 rounded-xl p-3 text-center">
              <div className="text-lg font-black text-slate-900">{formatEnrolled(student.enrolledAt)}</div>
              <div className="text-xs text-slate-500 mt-0.5">Enrolled</div>
            </div>
          </div>
        </div>

        <div className="px-6 py-5 space-y-5">
          <div>
            <p className="text-xs font-black text-slate-400 uppercase tracking-widest mb-3">Student Details</p>
            <div className="space-y-3">
              {[
                { icon: Users, label: "Gender", value: student.gender },
                { icon: MapPin, label: "Address", value: student.address || "Not provided" },
              ].map((item) => (
                <div key={item.label} className="flex items-start gap-3">
                  <div className="w-8 h-8 bg-slate-100 rounded-lg flex items-center justify-center flex-shrink-0">
                    <item.icon className="w-4 h-4 text-slate-500" />
                  </div>
                  <div>
                    <p className="text-xs text-slate-400 font-medium">{item.label}</p>
                    <p className="text-sm font-semibold text-slate-800">{item.value}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <p className="text-xs font-black text-slate-400 uppercase tracking-widest mb-3">Parent / Guardian</p>
            <div className="bg-slate-50 rounded-2xl p-4 space-y-3">
              <p className="font-bold text-slate-900 text-sm">{student.parentName}</p>
              <div className="flex items-center gap-2 text-sm text-slate-600">
                <Phone className="w-3.5 h-3.5 text-emerald-500" />
                {student.parentPhone}
              </div>
              {student.parentEmail && (
                <div className="flex items-center gap-2 text-sm text-slate-600">
                  <Mail className="w-3.5 h-3.5 text-blue-500" />
                  {student.parentEmail}
                </div>
              )}
            </div>
          </div>

          <div>
            <p className="text-xs font-black text-slate-400 uppercase tracking-widest mb-3">Attendance This Term</p>
            <div className="bg-slate-50 rounded-2xl p-4">
              {rate === null ? (
                <p className="text-sm text-slate-500">No attendance recorded yet.</p>
              ) : (
                <>
                  <div className="flex justify-between text-sm mb-2">
                    <span className="font-semibold text-slate-700">Overall Rate</span>
                    <span className={`font-black ${attendanceColor(rate)}`}>{rate}%</span>
                  </div>
                  <div className="h-3 bg-slate-200 rounded-full overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${rate}%` }}
                      transition={{ duration: 0.8, ease: "easeOut" }}
                      className={`h-full rounded-full ${attendanceBar(rate)}`}
                    />
                  </div>
                  <p className="text-xs text-slate-400 mt-2">
                    {rate >= 90 ? "Excellent attendance record" : rate >= 75 ? "Attendance needs improvement" : "Critical — follow up with the parent"}
                  </p>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="px-6 pb-6 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <button onClick={onEdit} className="flex items-center justify-center gap-2 py-2.5 border-2 border-slate-200 hover:border-slate-300 text-slate-700 font-bold rounded-xl text-sm transition-all">
              <Pencil className="w-4 h-4" /> Edit Profile
            </button>
            <a
              href={student.parentEmail ? `mailto:${student.parentEmail}` : `tel:${student.parentPhone.replace(/\s/g, "")}`}
              className="flex items-center justify-center gap-2 py-2.5 bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold rounded-xl text-sm transition-all"
            >
              {student.parentEmail ? <Mail className="w-4 h-4" /> : <Phone className="w-4 h-4" />} Contact Parent
            </a>
          </div>
          <button onClick={onDelete} className="w-full flex items-center justify-center gap-2 py-2.5 bg-red-50 hover:bg-red-100 text-red-600 font-bold rounded-xl text-sm transition-all">
            <Trash2 className="w-4 h-4" /> Remove Student
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

const ITEMS_PER_PAGE = 8;

export default function StudentsPage() {
  const router = useRouter();
  const { loading: authLoading, admin, school } = useSchoolAdmin();
  const schoolId = school?.id;

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [students, setStudents] = useState<Student[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [filterClass, setFilterClass] = useState("All");
  const [filterStatus, setFilterStatus] = useState("All");
  const [filterFee, setFilterFee] = useState("All");
  const [showFilters, setShowFilters] = useState(false);
  const [sortField, setSortField] = useState<keyof Student>("name");
  const [sortAsc, setSortAsc] = useState(true);
  const [page, setPage] = useState(1);

  const [showAddModal, setShowAddModal] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [editing, setEditing] = useState<Student | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Student | null>(null);

  // Live student list
  useEffect(() => {
    if (!schoolId) return;
    setDataLoading(true);
    const unsubscribe = subscribeStudents(
      schoolId,
      (list) => {
        setStudents(list);
        setLoadError(null);
        setDataLoading(false);
      },
      (message) => {
        setLoadError(message);
        setDataLoading(false);
      }
    );
    return unsubscribe;
  }, [schoolId]);

  const selectedStudent = useMemo(
    () => students.find((s) => s.id === selectedId) ?? null,
    [students, selectedId]
  );

  const existingIds = useMemo(() => new Set(students.map((s) => s.id)), [students]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = students.filter((s) => {
      if (q && !s.name.toLowerCase().includes(q) && !s.admissionNo.toLowerCase().includes(q) && !s.class.toLowerCase().includes(q)) return false;
      if (filterClass !== "All" && s.class !== filterClass) return false;
      if (filterStatus !== "All" && s.status !== filterStatus) return false;
      if (filterFee !== "All" && s.feeStatus !== filterFee) return false;
      return true;
    });

    return [...list].sort((a, b) => {
      const av = a[sortField];
      const bv = b[sortField];
      let cmp: number;
      if (sortField === "attendanceRate") {
        cmp = ((av as number | null) ?? -1) - ((bv as number | null) ?? -1);
      } else if (sortField === "enrolledAt") {
        cmp = ((av as Date | null)?.getTime() ?? 0) - ((bv as Date | null)?.getTime() ?? 0);
      } else {
        cmp = String(av ?? "").localeCompare(String(bv ?? ""), undefined, { sensitivity: "base" });
      }
      return sortAsc ? cmp : -cmp;
    });
  }, [students, search, filterClass, filterStatus, filterFee, sortField, sortAsc]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));

  // Keep the page valid when the list shrinks (deletes, filters)
  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const paginated = filtered.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);

  const pageStart = Math.max(1, Math.min(page - 2, totalPages - 4));
  const pageEnd = Math.min(totalPages, pageStart + 4);
  const pageNumbers = Array.from({ length: pageEnd - pageStart + 1 }, (_, i) => pageStart + i);

  const toggleSort = (field: keyof Student) => {
    if (sortField === field) setSortAsc(!sortAsc);
    else {
      setSortField(field);
      setSortAsc(true);
    }
  };

  const stats = {
    total: students.length,
    active: students.filter((s) => s.status === "Active").length,
    unpaid: students.filter((s) => s.feeStatus === "Unpaid").length,
    lowAttendance: students.filter((s) => s.attendanceRate !== null && s.attendanceRate < 75).length,
  };

  const handleLogout = async () => {
    await logoutUser().catch(() => {});
    router.replace("/login");
  };

  // ── Actions ─────────────────────────────────────────────────────────────────

  const handleAdd = async (input: StudentInput) => {
    if (!schoolId || !admin) throw new StudentError("Not signed in.");
    await addStudent(schoolId, input, admin.uid);
  };

  const handleEdit = async (input: StudentInput, status: StudentStatus) => {
    if (!schoolId || !editing) throw new StudentError("Not signed in.");
    await updateStudent(schoolId, editing.id, input, status);
  };

  const handleDelete = async () => {
    if (!schoolId || !deleting) return;
    await deleteStudent(schoolId, deleting.id);
    if (selectedId === deleting.id) setSelectedId(null);
    setDeleting(null);
  };

  const handleImport = async (rows: StudentInput[], onProgress: (d: number, t: number) => void) => {
    if (!schoolId || !admin) throw new StudentError("Not signed in.");
    return importStudents(schoolId, rows, admin.uid, onProgress);
  };

  const handleExport = () => {
    if (filtered.length === 0) return;
    downloadCsv(`students-${new Date().toISOString().slice(0, 10)}.csv`, studentsToCsv(filtered));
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

  const sidebarProps = {
    schoolName: school.name,
    adminName: admin.name,
    adminEmail: admin.email,
    onLogout: handleLogout,
  };

  const hasActiveFilters = filterClass !== "All" || filterStatus !== "All" || filterFee !== "All";

  return (
    <div className="flex h-screen bg-slate-50 overflow-hidden">
      <div className="hidden lg:flex flex-shrink-0">
        <AdminSidebar {...sidebarProps} />
      </div>

      <AnimatePresence>
        {sidebarOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSidebarOpen(false)}
              className="fixed inset-0 bg-black/60 z-40 lg:hidden"
            />
            <motion.div
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ type: "spring", damping: 28, stiffness: 260 }}
              className="fixed left-0 top-0 bottom-0 w-72 z-50 lg:hidden"
            >
              <AdminSidebar mobile onClose={() => setSidebarOpen(false)} {...sidebarProps} />
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Header */}
        <header className="flex items-center justify-between px-6 py-4 bg-white border-b border-slate-100 gap-4">
          <div className="flex items-center gap-4">
            <button onClick={() => setSidebarOpen(true)} className="lg:hidden p-2 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-slate-100">
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <h1 className="text-lg font-black text-slate-900">Student Management</h1>
              <p className="text-xs text-slate-400 mt-0.5">
                {stats.total} student{stats.total === 1 ? "" : "s"} enrolled · {getSessionLabel()} Session
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => setShowImport(true)}
              className="flex items-center gap-2 px-3 sm:px-4 py-2.5 border-2 border-slate-200 hover:border-slate-300 text-slate-700 font-bold rounded-xl text-sm transition-all"
            >
              <Upload className="w-4 h-4" /> <span className="hidden sm:inline">Import CSV</span>
            </button>
            <button
              onClick={handleExport}
              disabled={filtered.length === 0}
              className="flex items-center gap-2 px-3 sm:px-4 py-2.5 border-2 border-slate-200 hover:border-slate-300 disabled:opacity-50 disabled:cursor-not-allowed text-slate-700 font-bold rounded-xl text-sm transition-all"
            >
              <Download className="w-4 h-4" /> <span className="hidden sm:inline">Export</span>
            </button>
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => setShowAddModal(true)}
              className="flex items-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-sm shadow-md shadow-emerald-100 transition-colors"
            >
              <Plus className="w-4 h-4" /> <span className="hidden sm:inline">Add Student</span>
            </motion.button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto px-4 md:px-6 py-6 space-y-5">
          {loadError && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
              <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
              {loadError}
            </div>
          )}

          {/* Summary cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: "Total Students", value: stats.total, color: "text-blue-700", sub: "Enrolled this session" },
              { label: "Active Students", value: stats.active, color: "text-emerald-700", sub: stats.total ? `${Math.round((stats.active / stats.total) * 100)}% of total` : "—" },
              { label: "Fee Defaulters", value: stats.unpaid, color: "text-red-700", sub: "Outstanding balance" },
              { label: "Low Attendance", value: stats.lowAttendance, color: "text-amber-700", sub: "Below 75% rate" },
            ].map((s, i) => (
              <motion.div
                key={s.label}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: i * 0.06 }}
                className="bg-white border border-slate-100 rounded-2xl p-4 shadow-sm"
              >
                <div className={`text-2xl font-black ${s.color} mb-0.5`}>{dataLoading ? "…" : s.value}</div>
                <div className="text-sm font-bold text-slate-700">{s.label}</div>
                <div className="text-xs text-slate-400 mt-0.5">{s.sub}</div>
              </motion.div>
            ))}
          </div>

          {dataLoading ? (
            <div className="bg-white border border-slate-100 rounded-2xl py-20 flex flex-col items-center gap-3 shadow-sm">
              <Loader2 className="w-6 h-6 text-emerald-600 animate-spin" />
              <p className="text-sm text-slate-500">Loading students…</p>
            </div>
          ) : students.length === 0 ? (
            /* Empty state for a brand-new school */
            <div className="bg-white border border-slate-100 rounded-2xl py-16 px-6 text-center shadow-sm">
              <div className="w-16 h-16 bg-emerald-50 rounded-2xl flex items-center justify-center mx-auto mb-4">
                <Users className="w-8 h-8 text-emerald-500" />
              </div>
              <h3 className="font-black text-slate-900 text-lg">No students yet</h3>
              <p className="text-sm text-slate-500 mt-1 max-w-sm mx-auto">
                Add your first student, or import your whole school at once from a CSV file.
              </p>
              <div className="flex flex-col sm:flex-row gap-3 justify-center mt-6">
                <button onClick={() => setShowAddModal(true)} className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl text-sm flex items-center justify-center gap-2">
                  <Plus className="w-4 h-4" /> Add Student
                </button>
                <button onClick={() => setShowImport(true)} className="px-5 py-2.5 border-2 border-slate-200 hover:border-slate-300 text-slate-700 font-bold rounded-xl text-sm flex items-center justify-center gap-2">
                  <Upload className="w-4 h-4" /> Import CSV
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Search + filters */}
              <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} className="bg-white border border-slate-100 rounded-2xl p-4 shadow-sm space-y-3">
                <div className="flex items-center gap-3">
                  <div className="flex-1 flex items-center gap-2.5 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
                    <Search className="w-4 h-4 text-slate-400 flex-shrink-0" />
                    <input
                      value={search}
                      onChange={(e) => {
                        setSearch(e.target.value);
                        setPage(1);
                      }}
                      placeholder="Search by name, admission number or class…"
                      className="text-sm text-slate-700 placeholder:text-slate-400 bg-transparent outline-none w-full"
                    />
                    {search && (
                      <button onClick={() => setSearch("")} className="text-slate-400 hover:text-slate-700">
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  <button
                    onClick={() => setShowFilters(!showFilters)}
                    className={`flex items-center gap-2 px-4 py-2.5 border-2 rounded-xl text-sm font-bold transition-all ${
                      showFilters ? "border-emerald-400 bg-emerald-50 text-emerald-700" : "border-slate-200 text-slate-600 hover:border-slate-300"
                    }`}
                  >
                    <Filter className="w-4 h-4" /> Filter
                    {hasActiveFilters && <span className="w-2 h-2 rounded-full bg-emerald-500" />}
                  </button>
                </div>

                <AnimatePresence>
                  {showFilters && (
                    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1">
                        {[
                          { label: "Class", value: filterClass, onChange: (v: string) => { setFilterClass(v); setPage(1); }, options: ["All", ...CLASSES] },
                          { label: "Status", value: filterStatus, onChange: (v: string) => { setFilterStatus(v); setPage(1); }, options: ["All", "Active", "Suspended", "Graduated"] },
                          { label: "Fee Status", value: filterFee, onChange: (v: string) => { setFilterFee(v); setPage(1); }, options: ["All", "Paid", "Partial", "Unpaid"] },
                        ].map((f) => (
                          <div key={f.label}>
                            <label className="block text-xs font-semibold text-slate-500 mb-1">{f.label}</label>
                            <select value={f.value} onChange={(e) => f.onChange(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white text-slate-700 outline-none focus:border-emerald-400">
                              {f.options.map((o) => (
                                <option key={o} value={o}>{o}</option>
                              ))}
                            </select>
                          </div>
                        ))}
                      </div>
                      <div className="flex justify-end mt-2">
                        <button
                          onClick={() => {
                            setFilterClass("All");
                            setFilterStatus("All");
                            setFilterFee("All");
                            setPage(1);
                          }}
                          className="text-xs text-red-500 font-bold hover:underline"
                        >
                          Clear filters
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                <p className="text-xs text-slate-400">
                  Showing <span className="font-bold text-slate-700">{filtered.length}</span> of{" "}
                  <span className="font-bold text-slate-700">{students.length}</span> students
                </p>
              </motion.div>

              {/* Table */}
              <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 }} className="bg-white border border-slate-100 rounded-2xl shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-100 bg-slate-50">
                        {[
                          { label: "Student", field: "name" as keyof Student },
                          { label: "Class", field: "class" as keyof Student },
                          { label: "Gender", field: "gender" as keyof Student },
                          { label: "Parent", field: "parentName" as keyof Student },
                          { label: "Attendance", field: "attendanceRate" as keyof Student },
                          { label: "Fee Status", field: "feeStatus" as keyof Student },
                          { label: "Status", field: "status" as keyof Student },
                        ].map((col) => (
                          <th
                            key={col.label}
                            onClick={() => toggleSort(col.field)}
                            className="text-left px-4 py-3.5 text-xs font-black text-slate-500 uppercase tracking-wide cursor-pointer hover:text-slate-800 select-none whitespace-nowrap"
                          >
                            <div className="flex items-center gap-1.5">
                              {col.label}
                              <ArrowUpDown className={`w-3 h-3 transition-colors ${sortField === col.field ? "text-emerald-500" : "text-slate-300"}`} />
                            </div>
                          </th>
                        ))}
                        <th className="px-4 py-3.5 text-xs font-black text-slate-500 uppercase tracking-wide text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {paginated.map((student, i) => (
                        <motion.tr
                          key={student.id}
                          initial={{ opacity: 0, x: -10 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: i * 0.04 }}
                          className="hover:bg-slate-50/80 transition-colors group"
                        >
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-3">
                              <div className={`w-9 h-9 ${avatarColor(student.name)} rounded-xl flex items-center justify-center text-white text-xs font-black flex-shrink-0`}>
                                {getInitials(student.name)}
                              </div>
                              <div>
                                <p className="font-bold text-slate-900 whitespace-nowrap">{student.name}</p>
                                <p className="text-xs text-slate-400">{student.admissionNo}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3.5">
                            <span className="font-semibold text-slate-700 bg-slate-100 px-2.5 py-1 rounded-lg text-xs">{student.class}</span>
                          </td>
                          <td className="px-4 py-3.5 text-slate-600 text-xs font-medium">{student.gender}</td>
                          <td className="px-4 py-3.5">
                            <p className="text-sm font-medium text-slate-700 whitespace-nowrap">{student.parentName}</p>
                            <p className="text-xs text-slate-400">{student.parentPhone}</p>
                          </td>
                          <td className="px-4 py-3.5">
                            {student.attendanceRate === null ? (
                              <span className="text-xs text-slate-400">—</span>
                            ) : (
                              <div className="flex items-center gap-2">
                                <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                  <div className={`h-full rounded-full ${attendanceBar(student.attendanceRate)}`} style={{ width: `${student.attendanceRate}%` }} />
                                </div>
                                <span className={`text-xs font-black ${attendanceColor(student.attendanceRate)}`}>{student.attendanceRate}%</span>
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3.5"><FeeBadge status={student.feeStatus} /></td>
                          <td className="px-4 py-3.5"><StatusBadge status={student.status} /></td>
                          <td className="px-4 py-3.5">
                            <div className="flex items-center justify-end gap-1">
                              <button onClick={() => setSelectedId(student.id)} className="p-1.5 rounded-lg hover:bg-emerald-50 text-slate-400 hover:text-emerald-600 transition-colors" title="View">
                                <Eye className="w-4 h-4" />
                              </button>
                              <button onClick={() => setEditing(student)} className="p-1.5 rounded-lg hover:bg-blue-50 text-slate-400 hover:text-blue-600 transition-colors" title="Edit">
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button onClick={() => setDeleting(student)} className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-600 transition-colors" title="Delete">
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </motion.tr>
                      ))}
                    </tbody>
                  </table>

                  {filtered.length === 0 && (
                    <div className="py-20 text-center">
                      <Users className="w-12 h-12 text-slate-200 mx-auto mb-3" />
                      <p className="font-bold text-slate-500">No students found</p>
                      <p className="text-sm text-slate-400 mt-1">Try adjusting your search or filters</p>
                    </div>
                  )}
                </div>

                {totalPages > 1 && (
                  <div className="flex items-center justify-between px-4 py-3.5 border-t border-slate-100">
                    <p className="text-xs text-slate-500">
                      Page <span className="font-bold">{page}</span> of <span className="font-bold">{totalPages}</span> · {filtered.length} results
                    </p>
                    <div className="flex items-center gap-1.5">
                      <button disabled={page === 1} onClick={() => setPage((p) => p - 1)} className="p-2 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50 text-slate-600 transition-all">
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      {pageNumbers.map((p) => (
                        <button
                          key={p}
                          onClick={() => setPage(p)}
                          className={`w-8 h-8 rounded-lg text-xs font-bold transition-all ${page === p ? "bg-emerald-600 text-white" : "border border-slate-200 text-slate-600 hover:bg-slate-50"}`}
                        >
                          {p}
                        </button>
                      ))}
                      <button disabled={page === totalPages} onClick={() => setPage((p) => p + 1)} className="p-2 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50 text-slate-600 transition-all">
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </motion.div>
            </>
          )}
        </main>
      </div>

      {/* Drawer + modals */}
      <AnimatePresence>
        {selectedStudent && !editing && !deleting && (
          <StudentDrawer
            student={selectedStudent}
            onClose={() => setSelectedId(null)}
            onEdit={() => setEditing(selectedStudent)}
            onDelete={() => setDeleting(selectedStudent)}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {showAddModal && <StudentFormModal onClose={() => setShowAddModal(false)} onSubmit={handleAdd} />}
      </AnimatePresence>
      <AnimatePresence>
        {editing && <StudentFormModal key={editing.id} initial={editing} onClose={() => setEditing(null)} onSubmit={handleEdit} />}
      </AnimatePresence>
      <AnimatePresence>
        {showImport && <ImportModal existingIds={existingIds} onClose={() => setShowImport(false)} onImport={handleImport} />}
      </AnimatePresence>
      <AnimatePresence>
        {deleting && <ConfirmDelete student={deleting} onCancel={() => setDeleting(null)} onConfirm={handleDelete} />}
      </AnimatePresence>
    </div>
  );
}