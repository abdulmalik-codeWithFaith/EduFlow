"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  Search,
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
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  CheckCircle,
  AlertCircle,
  Loader2,
  GraduationCap,
  UserPlus,
  ArrowUpDown,
  BookMarked,
  Clock,
  Check,
  KeyRound,
  Copy,
  MessageCircle,
  ShieldCheck,
} from "lucide-react";
import AdminSidebar from "@/components/AdminSidebar";
import ImportModal from "@/components/ImportModal";
import ConfirmDialog from "@/components/ConfirmDialog";
import { useSchoolAdmin } from "@/lib/useSchoolAdmin";
import { logoutUser } from "@/lib/loginUser";
import { downloadCsv } from "@/lib/csv";
import { getInitials, getSessionLabel } from "@/lib/utils";
import { CLASSES } from "@/lib/students";
import {
  MAX_TEACHER_IMPORT_ROWS,
  QUALIFICATIONS,
  SUBJECTS,
  TEACHER_IMPORT_TEMPLATE,
  TeacherError,
  addTeacher,
  cancelTeacherInvite,
  createTeacherInvite,
  deleteTeacher,
  importTeachers,
  parseTeachersCsv,
  setTeacherPortalAccess,
  subscribeTeachers,
  teacherInviteLink,
  teachersToCsv,
  updateTeacher,
  validateTeacherInput,
  type Teacher,
  type TeacherErrors,
  type TeacherInput,
  type TeacherStatus,
} from "@/lib/teachers";

// ─── Small helpers ────────────────────────────────────────────────────────────

const AVATAR_PALETTE = [
  "bg-blue-600", "bg-violet-600", "bg-teal-600", "bg-rose-600", "bg-amber-600",
  "bg-emerald-600", "bg-indigo-600", "bg-pink-600", "bg-red-600", "bg-cyan-600",
];

function avatarColor(name: string) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return AVATAR_PALETTE[h % AVATAR_PALETTE.length];
}

function formatJoined(d: Date | null) {
  return d ? d.toLocaleDateString("en-GB", { month: "short", year: "numeric" }) : "—";
}

const attendanceColor = (rate: number) =>
  rate >= 90 ? "text-emerald-600" : rate >= 75 ? "text-amber-600" : "text-red-600";
const attendanceBar = (rate: number) =>
  rate >= 90 ? "bg-emerald-500" : rate >= 75 ? "bg-amber-400" : "bg-red-400";

// ─── Status Badge ─────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: Teacher["status"] }) {
  const map = {
    Active: "bg-emerald-50 text-emerald-700 border-emerald-200",
    "On Leave": "bg-amber-50 text-amber-700 border-amber-200",
    Suspended: "bg-red-50 text-red-700 border-red-200",
  };
  const dots = { Active: "bg-emerald-500", "On Leave": "bg-amber-500", Suspended: "bg-red-500" };
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-full border ${map[status]}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${dots[status]}`} />
      {status}
    </span>
  );
}

// ─── Multi-select ─────────────────────────────────────────────────────────────

function MultiSelect({
  label,
  options,
  selected,
  onChange,
  error,
}: {
  label: string;
  options: string[];
  selected: string[];
  onChange: (v: string[]) => void;
  error?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Close when clicking outside
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const toggle = (opt: string) =>
    onChange(selected.includes(opt) ? selected.filter((s) => s !== opt) : [...selected, opt]);

  return (
    <div className="relative" ref={ref}>
      <label className="block text-xs font-semibold text-slate-600 mb-1">{label}</label>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className={`w-full px-3.5 py-2.5 rounded-xl border bg-white text-sm text-left flex items-center justify-between transition-all outline-none ${
          error ? "border-red-300 ring-2 ring-red-100" : "border-slate-200 hover:border-emerald-400"
        }`}
      >
        <span className={`truncate ${selected.length ? "text-slate-900" : "text-slate-400"}`}>
          {selected.length
            ? selected.slice(0, 2).join(", ") + (selected.length > 2 ? ` +${selected.length - 2} more` : "")
            : `Select ${label.replace(" *", "").toLowerCase()}…`}
        </span>
        <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform flex-shrink-0 ${open ? "rotate-180" : ""}`} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="absolute z-20 top-full mt-1 left-0 right-0 bg-white border border-slate-200 rounded-xl shadow-xl max-h-44 overflow-y-auto"
          >
            {options.map((opt) => {
              const on = selected.includes(opt);
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => toggle(opt)}
                  className="w-full flex items-center justify-between px-3.5 py-2 hover:bg-slate-50 text-sm text-slate-700 transition-colors"
                >
                  <span className={on ? "font-bold text-slate-900" : ""}>{opt}</span>
                  {on && <Check className="w-4 h-4 text-emerald-600" />}
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
      {error && <p className="text-xs text-red-500 mt-1">{error}</p>}
    </div>
  );
}

// ─── Add / Edit Teacher Modal ─────────────────────────────────────────────────

const emptyForm: TeacherInput = {
  name: "",
  staffId: "",
  email: "",
  phone: "",
  gender: "",
  qualification: "",
  subjects: [],
  classes: [],
};

function TeacherFormModal({
  initial,
  onClose,
  onSubmit,
}: {
  initial?: Teacher;
  onClose: () => void;
  onSubmit: (input: TeacherInput, status: TeacherStatus) => Promise<void>;
}) {
  const editing = !!initial;
  const [form, setForm] = useState<TeacherInput>(
    initial
      ? {
          name: initial.name,
          staffId: initial.staffId,
          email: initial.email,
          phone: initial.phone,
          gender: initial.gender,
          qualification: initial.qualification,
          subjects: initial.subjects,
          classes: initial.classes,
        }
      : emptyForm
  );
  const [status, setStatus] = useState<TeacherStatus>(initial?.status ?? "Active");
  const [errors, setErrors] = useState<TeacherErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  const set = <K extends keyof TeacherInput>(k: K, v: TeacherInput[K]) => {
    setForm((p) => ({ ...p, [k]: v }));
    setErrors((p) => ({ ...p, [k]: undefined }));
    setSubmitError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    const errs = validateTeacherInput(form);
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

  const fc = (err?: string) =>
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
            <div className="w-10 h-10 bg-blue-100 rounded-xl flex items-center justify-center">
              {editing ? <Pencil className="w-5 h-5 text-blue-600" /> : <UserPlus className="w-5 h-5 text-blue-600" />}
            </div>
            <div>
              <h2 className="font-black text-slate-900">{editing ? "Edit Teacher" : "Add New Teacher"}</h2>
              <p className="text-xs text-slate-400">
                {editing ? "Update the teacher's details" : "Fill in the teacher's details below"}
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
            <h3 className="font-black text-slate-900 text-lg mb-1">{editing ? "Changes Saved!" : "Teacher Added!"}</h3>
            <p className="text-sm text-slate-500">
              {editing ? `${form.name} has been updated.` : `${form.name} has been added to the staff.`}
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-5" noValidate>
            <div>
              <p className="text-xs font-black text-slate-500 uppercase tracking-widest mb-3">Personal Information</p>
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Full Name *</label>
                    <input placeholder="e.g. Mr. Emeka Abubakar" value={form.name} onChange={(e) => set("name", e.target.value)} className={fc(errors.name)} />
                    {errors.name && <p className="text-xs text-red-500 mt-1">{errors.name}</p>}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Staff ID *</label>
                    <input
                      placeholder="e.g. GFC/TCH/011"
                      value={form.staffId}
                      disabled={editing}
                      onChange={(e) => set("staffId", e.target.value)}
                      className={fc(errors.staffId)}
                    />
                    {errors.staffId && <p className="text-xs text-red-500 mt-1">{errors.staffId}</p>}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Email Address *</label>
                    <input type="email" placeholder="name@school.edu.ng" value={form.email} onChange={(e) => set("email", e.target.value)} className={fc(errors.email)} />
                    {errors.email && <p className="text-xs text-red-500 mt-1">{errors.email}</p>}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Phone Number *</label>
                    <input type="tel" placeholder="+234 803 000 0000" value={form.phone} onChange={(e) => set("phone", e.target.value)} className={fc(errors.phone)} />
                    {errors.phone && <p className="text-xs text-red-500 mt-1">{errors.phone}</p>}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Gender *</label>
                    <select value={form.gender} onChange={(e) => set("gender", e.target.value)} className={fc(errors.gender)}>
                      <option value="">Select gender</option>
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                    </select>
                    {errors.gender && <p className="text-xs text-red-500 mt-1">{errors.gender}</p>}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Qualification *</label>
                    <select value={form.qualification} onChange={(e) => set("qualification", e.target.value)} className={fc(errors.qualification)}>
                      <option value="">Select qualification</option>
                      {QUALIFICATIONS.map((q) => (
                        <option key={q} value={q}>{q}</option>
                      ))}
                    </select>
                    {errors.qualification && <p className="text-xs text-red-500 mt-1">{errors.qualification}</p>}
                  </div>
                </div>
                {editing && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Status</label>
                    <select value={status} onChange={(e) => setStatus(e.target.value as TeacherStatus)} className={fc()}>
                      <option value="Active">Active</option>
                      <option value="On Leave">On Leave</option>
                      <option value="Suspended">Suspended</option>
                    </select>
                  </div>
                )}
              </div>
            </div>

            <div>
              <p className="text-xs font-black text-slate-500 uppercase tracking-widest mb-3">Class &amp; Subject Assignment</p>
              <div className="space-y-3">
                <MultiSelect label="Subjects *" options={SUBJECTS} selected={form.subjects} onChange={(v) => set("subjects", v)} error={errors.subjects} />
                <MultiSelect label="Classes *" options={CLASSES} selected={form.classes} onChange={(v) => set("classes", v)} error={errors.classes} />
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
                className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-70 text-white font-black rounded-xl text-sm flex items-center justify-center gap-2 shadow-md transition-colors"
              >
                {loading ? (
                  <><Loader2 className="w-4 h-4 animate-spin" /> Saving…</>
                ) : editing ? (
                  <>Save Changes</>
                ) : (
                  <><Plus className="w-4 h-4" /> Add Teacher</>
                )}
              </motion.button>
            </div>
          </form>
        )}
      </motion.div>
    </motion.div>
  );
}

// ─── Teacher-portal access ────────────────────────────────────────────────────

function PortalAccess({ teacher, schoolId, schoolName }: { teacher: Teacher; schoolId: string; schoolName: string }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const link = teacher.inviteCode ? teacherInviteLink(window.location.origin, schoolId, teacher.id, teacher.inviteCode) : null;
  const message = link
    ? `Hello ${teacher.name}, you've been invited to the ${schoolName} teacher portal on EduFlow. Open this link to create your password (use the email ${teacher.email}): ${link}`
    : "";

  const run = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(null);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link ?? "");
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard unavailable */
    }
  };

  const btn = "flex items-center justify-center gap-2 py-2.5 border-2 border-slate-200 hover:border-slate-300 text-slate-700 font-bold rounded-xl text-xs transition-all disabled:opacity-50";

  return (
    <div>
      <p className="text-xs font-black text-slate-400 uppercase tracking-widest mb-3">Teacher Portal Access</p>
      <div className="bg-slate-50 rounded-2xl p-4 space-y-3">
        {teacher.hasAccount ? (
          <>
            <div className="flex items-center gap-2">
              <ShieldCheck className={`w-4 h-4 ${teacher.portalAccess ? "text-emerald-600" : "text-slate-400"}`} />
              <p className="text-sm font-bold text-slate-800">{teacher.portalAccess ? "Has a login — access is on" : "Has a login — access is switched off"}</p>
            </div>
            <button
              onClick={() => run("access", () => setTeacherPortalAccess(schoolId, teacher.id, !teacher.portalAccess))}
              disabled={busy !== null}
              className={btn}
            >
              {busy === "access" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
              {teacher.portalAccess ? "Switch access off" : "Switch access back on"}
            </button>
            <p className="text-xs text-slate-400">Switching access off stops this teacher signing in to their portal. Nothing is deleted.</p>
          </>
        ) : teacher.inviteCode && link ? (
          <>
            <p className="text-sm font-bold text-slate-800">Invite ready — send it to {teacher.email}</p>
            <div className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-500 break-all select-all">{link}</div>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={copy} className={btn}><Copy className="w-3.5 h-3.5" />{copied ? "Copied!" : "Copy link"}</button>
              <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer" className={`${btn} !border-emerald-200 !bg-emerald-50 !text-emerald-700 hover:!bg-emerald-100`}>
                <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
              </a>
              <button onClick={() => run("new", () => createTeacherInvite(schoolId, teacher.id))} disabled={busy !== null} className={btn}>
                {busy === "new" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />} New link
              </button>
              <button onClick={() => run("cancel", () => cancelTeacherInvite(schoolId, teacher.id))} disabled={busy !== null} className={btn}>
                {busy === "cancel" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <X className="w-3.5 h-3.5" />} Cancel invite
              </button>
            </div>
            <p className="text-xs text-slate-400">The link works once. The teacher must sign up with the email on their record ({teacher.email}).</p>
          </>
        ) : (
          <>
            <p className="text-sm text-slate-600">This teacher doesn&apos;t have a login yet. Invite them to see their classes, mark attendance and enter results.</p>
            <button onClick={() => run("invite", () => createTeacherInvite(schoolId, teacher.id))} disabled={busy !== null} className="w-full flex items-center justify-center gap-2 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-black rounded-xl text-sm transition-colors">
              {busy === "invite" ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />} Invite to Teacher Portal
            </button>
          </>
        )}
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    </div>
  );
}

// ─── Teacher Detail Drawer ────────────────────────────────────────────────────

function TeacherDrawer({
  teacher,
  schoolId,
  schoolName,
  onClose,
  onEdit,
  onDelete,
}: {
  teacher: Teacher;
  schoolId: string;
  schoolName: string;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const rate = teacher.attendanceRate;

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
          <h2 className="font-black text-slate-900">Teacher Profile</h2>
          <button onClick={onClose} className="p-2 rounded-xl hover:bg-slate-100 text-slate-500">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 py-6 border-b border-slate-100">
          <div className="flex items-start gap-4">
            <div className={`w-16 h-16 ${avatarColor(teacher.name)} rounded-2xl flex items-center justify-center text-white text-xl font-black flex-shrink-0`}>
              {getInitials(teacher.name)}
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="font-black text-slate-900 text-lg leading-tight">{teacher.name}</h3>
              <p className="text-sm text-slate-500">{teacher.staffId}</p>
              <div className="flex flex-wrap gap-2 mt-2">
                <StatusBadge status={teacher.status} />
                <span className="text-xs bg-blue-50 text-blue-700 font-bold px-2.5 py-1 rounded-full border border-blue-200">
                  {teacher.qualification}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 mt-5">
            <div className="bg-slate-50 rounded-xl p-3 text-center">
              <div className="text-lg font-black text-slate-900">{teacher.classes.length}</div>
              <div className="text-xs text-slate-500 mt-0.5">Classes</div>
            </div>
            <div className="bg-slate-50 rounded-xl p-3 text-center">
              <div className="text-lg font-black text-slate-900">{teacher.subjects.length}</div>
              <div className="text-xs text-slate-500 mt-0.5">Subjects</div>
            </div>
            <div className="bg-slate-50 rounded-xl p-3 text-center">
              <div className={`text-lg font-black ${rate === null ? "text-slate-400" : attendanceColor(rate)}`}>
                {rate === null ? "—" : `${rate}%`}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">Attendance</div>
            </div>
          </div>
        </div>

        <div className="px-6 py-5 space-y-5">
          <div>
            <p className="text-xs font-black text-slate-400 uppercase tracking-widest mb-3">Contact</p>
            <div className="space-y-3">
              {[
                { icon: Mail, text: teacher.email },
                { icon: Phone, text: teacher.phone },
                { icon: Clock, text: `Joined ${formatJoined(teacher.joinedAt)}` },
              ].map((row) => (
                <div key={row.text} className="flex items-center gap-3">
                  <div className="w-8 h-8 bg-slate-100 rounded-lg flex items-center justify-center">
                    <row.icon className="w-4 h-4 text-slate-500" />
                  </div>
                  <span className="text-sm text-slate-700 break-all">{row.text}</span>
                </div>
              ))}
            </div>
          </div>

          <div>
            <p className="text-xs font-black text-slate-400 uppercase tracking-widest mb-3">Subjects Teaching</p>
            <div className="flex flex-wrap gap-2">
              {teacher.subjects.map((s) => (
                <span key={s} className="text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-100 px-2.5 py-1 rounded-lg">{s}</span>
              ))}
            </div>
          </div>

          <div>
            <p className="text-xs font-black text-slate-400 uppercase tracking-widest mb-3">Assigned Classes</p>
            <div className="flex flex-wrap gap-2">
              {teacher.classes.map((c) => (
                <span key={c} className="text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-100 px-2.5 py-1 rounded-lg">{c}</span>
              ))}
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
                    <span className="font-semibold text-slate-700">Punctuality Rate</span>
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
                </>
              )}
            </div>
          </div>
        </div>

        <div className="px-6 pb-5">
          <PortalAccess teacher={teacher} schoolId={schoolId} schoolName={schoolName} />
        </div>

        <div className="px-6 pb-6 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <button onClick={onEdit} className="flex items-center justify-center gap-2 py-2.5 border-2 border-slate-200 hover:border-slate-300 text-slate-700 font-bold rounded-xl text-sm transition-all">
              <Pencil className="w-4 h-4" /> Edit Profile
            </button>
            <a href={`mailto:${teacher.email}`} className="flex items-center justify-center gap-2 py-2.5 bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold rounded-xl text-sm transition-all">
              <Mail className="w-4 h-4" /> Send Email
            </a>
          </div>
          <button onClick={onDelete} className="w-full flex items-center justify-center gap-2 py-2.5 bg-red-50 hover:bg-red-100 text-red-600 font-bold rounded-xl text-sm transition-all">
            <Trash2 className="w-4 h-4" /> Remove Teacher
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

const ITEMS_PER_PAGE = 8;

export default function TeachersPage() {
  const router = useRouter();
  const { loading: authLoading, admin, school } = useSchoolAdmin();
  const schoolId = school?.id;

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState("All");
  const [filterSubject, setFilterSubject] = useState("All");
  const [showFilters, setShowFilters] = useState(false);
  const [sortField, setSortField] = useState<keyof Teacher>("name");
  const [sortAsc, setSortAsc] = useState(true);
  const [page, setPage] = useState(1);

  const [showAddModal, setShowAddModal] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [editing, setEditing] = useState<Teacher | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Teacher | null>(null);

  // Live teacher list
  useEffect(() => {
    if (!schoolId) return;
    setDataLoading(true);
    const unsubscribe = subscribeTeachers(
      schoolId,
      (list) => {
        setTeachers(list);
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

  const selectedTeacher = useMemo(
    () => teachers.find((t) => t.id === selectedId) ?? null,
    [teachers, selectedId]
  );

  const existingIds = useMemo(() => new Set(teachers.map((t) => t.id)), [teachers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = teachers.filter((t) => {
      if (q && !t.name.toLowerCase().includes(q) && !t.staffId.toLowerCase().includes(q) && !t.email.toLowerCase().includes(q)) return false;
      if (filterStatus !== "All" && t.status !== filterStatus) return false;
      if (filterSubject !== "All" && !t.subjects.includes(filterSubject)) return false;
      return true;
    });

    return [...list].sort((a, b) => {
      const av = a[sortField];
      const bv = b[sortField];
      let cmp: number;
      if (sortField === "attendanceRate") {
        cmp = ((av as number | null) ?? -1) - ((bv as number | null) ?? -1);
      } else if (sortField === "joinedAt") {
        cmp = ((av as Date | null)?.getTime() ?? 0) - ((bv as Date | null)?.getTime() ?? 0);
      } else if (Array.isArray(av) && Array.isArray(bv)) {
        cmp = av.join(", ").localeCompare(bv.join(", "), undefined, { sensitivity: "base" });
      } else {
        cmp = String(av ?? "").localeCompare(String(bv ?? ""), undefined, { sensitivity: "base" });
      }
      return sortAsc ? cmp : -cmp;
    });
  }, [teachers, search, filterStatus, filterSubject, sortField, sortAsc]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const paginated = filtered.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);

  const pageStart = Math.max(1, Math.min(page - 2, totalPages - 4));
  const pageEnd = Math.min(totalPages, pageStart + 4);
  const pageNumbers = Array.from({ length: pageEnd - pageStart + 1 }, (_, i) => pageStart + i);

  const toggleSort = (field: keyof Teacher) => {
    if (sortField === field) setSortAsc(!sortAsc);
    else {
      setSortField(field);
      setSortAsc(true);
    }
  };

  const stats = {
    total: teachers.length,
    active: teachers.filter((t) => t.status === "Active").length,
    onLeave: teachers.filter((t) => t.status === "On Leave").length,
    totalSubjects: new Set(teachers.flatMap((t) => t.subjects)).size,
  };

  const handleLogout = async () => {
    await logoutUser().catch(() => {});
    router.replace("/login");
  };

  // ── Actions ─────────────────────────────────────────────────────────────────

  const handleAdd = async (input: TeacherInput) => {
    if (!schoolId || !admin) throw new TeacherError("Not signed in.");
    await addTeacher(schoolId, input, admin.uid);
  };

  const handleEdit = async (input: TeacherInput, status: TeacherStatus) => {
    if (!schoolId || !editing) throw new TeacherError("Not signed in.");
    await updateTeacher(schoolId, editing.id, input, status);
  };

  const handleDelete = async () => {
    if (!schoolId || !deleting) return;
    await deleteTeacher(schoolId, deleting.id);
    if (selectedId === deleting.id) setSelectedId(null);
    setDeleting(null);
  };

  const handleImport = async (rows: TeacherInput[], onProgress: (d: number, t: number) => void) => {
    if (!schoolId || !admin) throw new TeacherError("Not signed in.");
    return importTeachers(schoolId, rows, admin.uid, onProgress);
  };

  const handleExport = () => {
    if (filtered.length === 0) return;
    downloadCsv(`teachers-${new Date().toISOString().slice(0, 10)}.csv`, teachersToCsv(filtered));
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

  const hasActiveFilters = filterStatus !== "All" || filterSubject !== "All";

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
              <h1 className="text-lg font-black text-slate-900">Teacher Management</h1>
              <p className="text-xs text-slate-400 mt-0.5">
                {stats.total} staff member{stats.total === 1 ? "" : "s"} · {getSessionLabel()} Session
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
              <Plus className="w-4 h-4" /> <span className="hidden sm:inline">Add Teacher</span>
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

          {/* Stats */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: "Total Teachers", value: stats.total, icon: GraduationCap, color: "bg-blue-100 text-blue-600", sub: "On staff" },
              { label: "Active", value: stats.active, icon: CheckCircle, color: "bg-emerald-100 text-emerald-600", sub: "Currently teaching" },
              { label: "On Leave", value: stats.onLeave, icon: Clock, color: "bg-amber-100 text-amber-600", sub: "Temporarily away" },
              { label: "Subjects Covered", value: stats.totalSubjects, icon: BookMarked, color: "bg-violet-100 text-violet-600", sub: "Across all classes" },
            ].map((s, i) => (
              <motion.div
                key={s.label}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: i * 0.06 }}
                className="bg-white border border-slate-100 rounded-2xl p-4 shadow-sm flex items-center gap-4"
              >
                <div className={`w-12 h-12 ${s.color} rounded-xl flex items-center justify-center flex-shrink-0`}>
                  <s.icon className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-2xl font-black text-slate-900">{dataLoading ? "…" : s.value}</div>
                  <div className="text-xs font-bold text-slate-600">{s.label}</div>
                  <div className="text-xs text-slate-400">{s.sub}</div>
                </div>
              </motion.div>
            ))}
          </div>

          {dataLoading ? (
            <div className="bg-white border border-slate-100 rounded-2xl py-20 flex flex-col items-center gap-3 shadow-sm">
              <Loader2 className="w-6 h-6 text-emerald-600 animate-spin" />
              <p className="text-sm text-slate-500">Loading teachers…</p>
            </div>
          ) : teachers.length === 0 ? (
            <div className="bg-white border border-slate-100 rounded-2xl py-16 px-6 text-center shadow-sm">
              <div className="w-16 h-16 bg-blue-50 rounded-2xl flex items-center justify-center mx-auto mb-4">
                <GraduationCap className="w-8 h-8 text-blue-500" />
              </div>
              <h3 className="font-black text-slate-900 text-lg">No teachers yet</h3>
              <p className="text-sm text-slate-500 mt-1 max-w-sm mx-auto">
                Add your first teacher, or import your whole staff list at once from a CSV file.
              </p>
              <div className="flex flex-col sm:flex-row gap-3 justify-center mt-6">
                <button onClick={() => setShowAddModal(true)} className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl text-sm flex items-center justify-center gap-2">
                  <Plus className="w-4 h-4" /> Add Teacher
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
                      placeholder="Search by name, staff ID or email…"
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
                      <div className="grid grid-cols-2 gap-3 pt-1">
                        {[
                          { label: "Status", value: filterStatus, onChange: (v: string) => { setFilterStatus(v); setPage(1); }, options: ["All", "Active", "On Leave", "Suspended"] },
                          { label: "Subject", value: filterSubject, onChange: (v: string) => { setFilterSubject(v); setPage(1); }, options: ["All", ...SUBJECTS] },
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
                            setFilterStatus("All");
                            setFilterSubject("All");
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
                  <span className="font-bold text-slate-700">{teachers.length}</span> teachers
                </p>
              </motion.div>

              {/* Table */}
              <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 }} className="bg-white border border-slate-100 rounded-2xl shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-100 bg-slate-50">
                        {[
                          { label: "Teacher", field: "name" as keyof Teacher },
                          { label: "Subjects", field: "subjects" as keyof Teacher },
                          { label: "Classes", field: "classes" as keyof Teacher },
                          { label: "Qualification", field: "qualification" as keyof Teacher },
                          { label: "Attendance", field: "attendanceRate" as keyof Teacher },
                          { label: "Status", field: "status" as keyof Teacher },
                        ].map((col) => (
                          <th
                            key={col.label}
                            onClick={() => toggleSort(col.field)}
                            className="text-left px-4 py-3.5 text-xs font-black text-slate-500 uppercase tracking-wide cursor-pointer hover:text-slate-800 select-none whitespace-nowrap"
                          >
                            <div className="flex items-center gap-1.5">
                              {col.label}
                              <ArrowUpDown className={`w-3 h-3 ${sortField === col.field ? "text-emerald-500" : "text-slate-300"}`} />
                            </div>
                          </th>
                        ))}
                        <th className="px-4 py-3.5 text-xs font-black text-slate-500 uppercase tracking-wide text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {paginated.map((teacher, i) => (
                        <motion.tr
                          key={teacher.id}
                          initial={{ opacity: 0, x: -10 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: i * 0.04 }}
                          className="hover:bg-slate-50/80 transition-colors"
                        >
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-3">
                              <div className={`w-9 h-9 ${avatarColor(teacher.name)} rounded-xl flex items-center justify-center text-white text-xs font-black flex-shrink-0`}>
                                {getInitials(teacher.name)}
                              </div>
                              <div>
                                <p className="font-bold text-slate-900 whitespace-nowrap">{teacher.name}</p>
                                <p className="text-xs text-slate-400">{teacher.staffId} · {teacher.email}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="flex flex-wrap gap-1">
                              {teacher.subjects.slice(0, 2).map((s) => (
                                <span key={s} className="text-xs bg-blue-50 text-blue-700 px-2 py-0.5 rounded-md font-semibold">{s}</span>
                              ))}
                              {teacher.subjects.length > 2 && (
                                <span className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-md font-semibold">+{teacher.subjects.length - 2}</span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="flex flex-wrap gap-1">
                              {teacher.classes.slice(0, 2).map((c) => (
                                <span key={c} className="text-xs bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-md font-semibold">{c}</span>
                              ))}
                              {teacher.classes.length > 2 && (
                                <span className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-md font-semibold">+{teacher.classes.length - 2}</span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3.5">
                            <span className="text-xs font-bold bg-slate-100 text-slate-700 px-2.5 py-1 rounded-lg">{teacher.qualification}</span>
                          </td>
                          <td className="px-4 py-3.5">
                            {teacher.attendanceRate === null ? (
                              <span className="text-xs text-slate-400">—</span>
                            ) : (
                              <div className="flex items-center gap-2">
                                <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                  <div className={`h-full rounded-full ${attendanceBar(teacher.attendanceRate)}`} style={{ width: `${teacher.attendanceRate}%` }} />
                                </div>
                                <span className={`text-xs font-black ${attendanceColor(teacher.attendanceRate)}`}>{teacher.attendanceRate}%</span>
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3.5"><StatusBadge status={teacher.status} /></td>
                          <td className="px-4 py-3.5">
                            <div className="flex items-center justify-end gap-1">
                              <button onClick={() => setSelectedId(teacher.id)} className="p-1.5 rounded-lg hover:bg-emerald-50 text-slate-400 hover:text-emerald-600 transition-colors" title="View">
                                <Eye className="w-4 h-4" />
                              </button>
                              <button onClick={() => setEditing(teacher)} className="p-1.5 rounded-lg hover:bg-blue-50 text-slate-400 hover:text-blue-600 transition-colors" title="Edit">
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button onClick={() => setDeleting(teacher)} className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-600 transition-colors" title="Delete">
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
                      <GraduationCap className="w-12 h-12 text-slate-200 mx-auto mb-3" />
                      <p className="font-bold text-slate-500">No teachers found</p>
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
        {selectedTeacher && !editing && !deleting && (
          <TeacherDrawer
            teacher={selectedTeacher}
            schoolId={school.id}
            schoolName={school.name}
            onClose={() => setSelectedId(null)}
            onEdit={() => setEditing(selectedTeacher)}
            onDelete={() => setDeleting(selectedTeacher)}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {showAddModal && <TeacherFormModal onClose={() => setShowAddModal(false)} onSubmit={handleAdd} />}
      </AnimatePresence>
      <AnimatePresence>
        {editing && <TeacherFormModal key={editing.id} initial={editing} onClose={() => setEditing(null)} onSubmit={handleEdit} />}
      </AnimatePresence>
      <AnimatePresence>
        {showImport && (
          <ImportModal<TeacherInput>
            title="Import Teachers"
            noun="teachers"
            columnsHint="Columns: name, staffId, email, phone, gender, qualification, subjects, classes. Separate several subjects or classes with ;"
            templateFilename="eduflow-teachers-template.csv"
            template={TEACHER_IMPORT_TEMPLATE}
            maxRows={MAX_TEACHER_IMPORT_ROWS}
            existingIds={existingIds}
            parse={parseTeachersCsv}
            onClose={() => setShowImport(false)}
            onImport={handleImport}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {deleting && (
          <ConfirmDialog
            title={`Remove ${deleting.name}?`}
            message={`This permanently deletes the teacher record (${deleting.staffId}). This can't be undone.`}
            onCancel={() => setDeleting(null)}
            onConfirm={handleDelete}
          />
        )}
      </AnimatePresence>
    </div>
  );
}