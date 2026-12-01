"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  Megaphone,
  Search,
  Menu,
  X,
  Plus,
  GraduationCap,
  UserCheck,
  Users,
  Eye,
  Pencil,
  Trash2,
  Send,
  CheckCircle,
  Pin,
  PinOff,
  Globe,
  Filter,
  CalendarDays,
  Loader2,
  AlertCircle,
  Copy,
  Mail,
  Phone,
  MessageCircle,
} from "lucide-react";
import AdminSidebar from "@/components/AdminSidebar";
import ConfirmDialog from "@/components/ConfirmDialog";
import { useSchoolAdmin } from "@/lib/useSchoolAdmin";
import { logoutUser } from "@/lib/loginUser";
import { subscribeStudents, type Student } from "@/lib/students";
import { subscribeTeachers, type Teacher } from "@/lib/teachers";
import {
  AUDIENCES,
  AnnouncementError,
  BODY_MAX,
  TITLE_MAX,
  TYPES,
  deleteAnnouncement,
  formatScheduled,
  formatWhen,
  publishNow,
  recipientsFor,
  saveAnnouncement,
  setPinned,
  shareText,
  statusOf,
  subscribeAnnouncements,
  toLocalInput,
  validateAnnouncement,
  type Announcement,
  type AnnouncementInput,
  type AnnouncementStatus,
  type AnnouncementType,
  type Audience,
} from "@/lib/announcements";

// ─── Config ───────────────────────────────────────────────────────────────────

const AUDIENCE_CONFIG: Record<Audience, { color: string; bg: string; border: string; icon: React.ElementType; desc: string }> = {
  All: { color: "text-slate-700", bg: "bg-slate-100", border: "border-slate-200", icon: Globe, desc: "Everyone in the school" },
  Students: { color: "text-blue-700", bg: "bg-blue-50", border: "border-blue-200", icon: GraduationCap, desc: "Students only" },
  Teachers: { color: "text-violet-700", bg: "bg-violet-50", border: "border-violet-200", icon: UserCheck, desc: "Teaching staff only" },
  Parents: { color: "text-emerald-700", bg: "bg-emerald-50", border: "border-emerald-200", icon: Users, desc: "Parents & guardians" },
  "Students & Parents": { color: "text-teal-700", bg: "bg-teal-50", border: "border-teal-200", icon: Users, desc: "Students and their parents" },
  "Teachers & Students": { color: "text-indigo-700", bg: "bg-indigo-50", border: "border-indigo-200", icon: Users, desc: "All teachers and students" },
};

const TYPE_CONFIG: Record<AnnouncementType, { color: string; bg: string }> = {
  General: { color: "text-slate-600", bg: "bg-slate-100" },
  Exam: { color: "text-red-700", bg: "bg-red-50" },
  Event: { color: "text-blue-700", bg: "bg-blue-50" },
  Alert: { color: "text-orange-700", bg: "bg-orange-50" },
  Holiday: { color: "text-emerald-700", bg: "bg-emerald-50" },
  Academic: { color: "text-violet-700", bg: "bg-violet-50" },
};

// ─── Small components ─────────────────────────────────────────────────────────

function AudiencePill({ audience, size = "md" }: { audience: Audience; size?: "sm" | "md" }) {
  const cfg = AUDIENCE_CONFIG[audience];
  const Icon = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1.5 font-bold border rounded-full ${cfg.color} ${cfg.bg} ${cfg.border} ${size === "sm" ? "text-xs px-2 py-0.5" : "text-xs px-2.5 py-1"}`}>
      <Icon className={size === "sm" ? "w-3 h-3" : "w-3.5 h-3.5"} />
      {audience}
    </span>
  );
}

function TypeTag({ type }: { type: AnnouncementType }) {
  const cfg = TYPE_CONFIG[type];
  return <span className={`text-xs font-bold px-2 py-0.5 rounded-md ${cfg.color} ${cfg.bg}`}>{type}</span>;
}

function StatusPill({ status }: { status: AnnouncementStatus }) {
  const map = {
    Published: "bg-emerald-50 text-emerald-700 border-emerald-200",
    Draft: "bg-amber-50 text-amber-700 border-amber-200",
    Scheduled: "bg-blue-50 text-blue-700 border-blue-200",
  };
  const dots = { Published: "bg-emerald-500", Draft: "bg-amber-500", Scheduled: "bg-blue-500" };
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-full border ${map[status]}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${dots[status]}`} />
      {status}
    </span>
  );
}

// ─── Compose Modal ────────────────────────────────────────────────────────────

function ComposeModal({
  existing,
  now,
  onClose,
  onSave,
}: {
  existing: Announcement | null;
  now: Date;
  onClose: () => void;
  onSave: (input: AnnouncementInput) => Promise<void>;
}) {
  const existingStatus = existing ? statusOf(existing, now) : null;
  const [title, setTitle] = useState(existing?.title ?? "");
  const [body, setBody] = useState(existing?.body ?? "");
  const [audience, setAudience] = useState<Audience>(existing?.audience ?? "All");
  const [type, setType] = useState<AnnouncementType>(existing?.type ?? "General");
  const [pinned, setPinnedState] = useState(existing?.pinned ?? false);
  const [schedule, setSchedule] = useState(existingStatus === "Scheduled");
  const [scheduledFor, setScheduledFor] = useState(existingStatus === "Scheduled" && existing?.publishAt ? toLocalInput(existing.publishAt) : "");
  const [errors, setErrors] = useState<{ title?: string; body?: string; scheduledFor?: string }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [loading, setLoading] = useState<"draft" | "publish" | null>(null);
  const [done, setDone] = useState<null | "draft" | "publish" | "schedule">(null);

  const aud = AUDIENCE_CONFIG[audience];
  const AudIcon = aud.icon;
  const isLive = existingStatus === "Published";

  const submit = async (kind: "draft" | "publish") => {
    if (loading) return;
    const mode: AnnouncementInput["mode"] = kind === "draft" ? "draft" : schedule ? "schedule" : "publish";
    const input: AnnouncementInput = {
      title,
      body,
      audience,
      type,
      pinned,
      mode,
      scheduledFor: schedule && scheduledFor ? new Date(scheduledFor) : undefined,
      keepPublishAt: isLive ? existing?.publishAt ?? null : null,
    };
    const errs = validateAnnouncement(input);
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setLoading(kind);
    setSubmitError(null);
    try {
      await onSave(input);
      setDone(mode);
      setTimeout(onClose, 1100);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Could not save the announcement.");
    } finally {
      setLoading(null);
    }
  };

  const toggles = [
    { key: "pin", label: "📌 Pin to top", sub: "Always show first", on: pinned, flip: () => setPinnedState(!pinned) },
    { key: "schedule", label: "📅 Schedule for later", sub: "Goes live at a set time", on: schedule, flip: () => { setSchedule(!schedule); setErrors((p) => ({ ...p, scheduledFor: undefined })); } },
  ];

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4" onClick={loading ? undefined : onClose}>
      <motion.div
        initial={{ scale: 0.94, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.94, y: 20 }}
        transition={{ type: "spring", damping: 28, stiffness: 280 }}
        className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-5 border-b border-slate-100 flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-emerald-100 rounded-xl flex items-center justify-center"><Megaphone className="w-5 h-5 text-emerald-600" /></div>
            <div>
              <h2 className="font-black text-slate-900">{existing ? "Edit Announcement" : "New Announcement"}</h2>
              <p className="text-xs text-slate-400">Compose, then share it with your audience</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-xl hover:bg-slate-100 text-slate-500"><X className="w-5 h-5" /></button>
        </div>

        {done ? (
          <div className="flex flex-col items-center justify-center py-14 text-center px-6">
            <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 220 }} className="w-16 h-16 bg-emerald-100 rounded-full flex items-center justify-center mb-4">
              <CheckCircle className="w-8 h-8 text-emerald-600" />
            </motion.div>
            <h3 className="font-black text-slate-900 text-lg mb-1">{done === "draft" ? "Saved as Draft" : done === "schedule" ? "Announcement Scheduled!" : isLive ? "Changes Saved!" : "Announcement Published!"}</h3>
            <p className="text-sm text-slate-500">
              {done === "draft" ? "You can publish it later." : done === "schedule" ? `It goes live ${formatScheduled(new Date(scheduledFor))}.` : "Open it to copy, WhatsApp or email it to your audience."}
            </p>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5">Announcement Title *</label>
              <input value={title} maxLength={TITLE_MAX} onChange={(e) => { setTitle(e.target.value); setErrors((p) => ({ ...p, title: undefined })); }} placeholder="e.g. Second Term Examination Timetable" className={`w-full px-4 py-3 rounded-xl border text-sm font-semibold text-slate-900 placeholder:text-slate-400 outline-none transition-all ${errors.title ? "border-red-300 ring-2 ring-red-100" : "border-slate-200 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-50"}`} />
              {errors.title && <p className="text-xs text-red-500 mt-1 flex items-center gap-1"><AlertCircle className="w-3.5 h-3.5" />{errors.title}</p>}
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1.5">Target Audience *</label>
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    {AUDIENCES.map((opt) => {
                      const cfg = AUDIENCE_CONFIG[opt];
                      const Icon = cfg.icon;
                      const selected = audience === opt;
                      return (
                        <button key={opt} type="button" onClick={() => setAudience(opt)} className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border-2 text-xs font-bold transition-all text-left ${selected ? `${cfg.border} ${cfg.bg} ${cfg.color}` : "border-slate-200 text-slate-600 hover:border-slate-300 hover:bg-slate-50"}`}>
                          <Icon className="w-3.5 h-3.5 flex-shrink-0" />
                          <span className="truncate">{opt}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className={`flex items-center gap-2 px-3 py-2 rounded-xl ${aud.bg} ${aud.border} border`}>
                    <AudIcon className={`w-4 h-4 ${aud.color} flex-shrink-0`} />
                    <p className={`text-xs font-semibold ${aud.color}`}>{aud.desc}</p>
                  </div>
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1.5">Announcement Type</label>
                  <div className="grid grid-cols-2 gap-2">
                    {TYPES.map((opt) => {
                      const cfg = TYPE_CONFIG[opt];
                      return (
                        <button key={opt} type="button" onClick={() => setType(opt)} className={`px-3 py-2 rounded-xl border-2 text-xs font-bold transition-all ${type === opt ? `border-current ${cfg.bg} ${cfg.color}` : "border-slate-200 text-slate-500 hover:border-slate-300"}`}>
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  {toggles.map((t) => (
                    <div key={t.key} onClick={t.flip} className={`flex items-center justify-between px-3 py-2.5 rounded-xl border-2 cursor-pointer transition-all ${t.on ? "border-emerald-400 bg-emerald-50" : "border-slate-200 hover:border-slate-300"}`}>
                      <div>
                        <p className="text-xs font-bold text-slate-800">{t.label}</p>
                        <p className="text-xs text-slate-400">{t.sub}</p>
                      </div>
                      <div className={`w-9 h-5 rounded-full transition-all flex-shrink-0 ${t.on ? "bg-emerald-500" : "bg-slate-200"}`}>
                        <motion.div animate={{ x: t.on ? 16 : 2 }} transition={{ type: "spring", stiffness: 400, damping: 25 }} className="w-4 h-4 mt-0.5 bg-white rounded-full shadow-sm" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <AnimatePresence>
              {schedule && (
                <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}>
                  <label className="block text-xs font-bold text-slate-600 mb-1.5">Go live on</label>
                  <input type="datetime-local" value={scheduledFor} min={toLocalInput(new Date())} onChange={(e) => { setScheduledFor(e.target.value); setErrors((p) => ({ ...p, scheduledFor: undefined })); }} className={`w-full px-4 py-2.5 rounded-xl border text-sm text-slate-700 outline-none transition-all ${errors.scheduledFor ? "border-red-300 ring-2 ring-red-100" : "border-slate-200 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-50"}`} />
                  {errors.scheduledFor && <p className="text-xs text-red-500 mt-1 flex items-center gap-1"><AlertCircle className="w-3.5 h-3.5" />{errors.scheduledFor}</p>}
                </motion.div>
              )}
            </AnimatePresence>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5">Announcement Body *</label>
              <textarea value={body} maxLength={BODY_MAX} onChange={(e) => { setBody(e.target.value); setErrors((p) => ({ ...p, body: undefined })); }} rows={6} placeholder="Write the full announcement here…" className={`w-full px-4 py-3 rounded-xl border text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all resize-none leading-relaxed ${errors.body ? "border-red-300 ring-2 ring-red-100" : "border-slate-200 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-50"}`} />
              <div className="flex items-center justify-between mt-1">
                {errors.body ? <p className="text-xs text-red-500 flex items-center gap-1"><AlertCircle className="w-3.5 h-3.5" />{errors.body}</p> : <span />}
                <p className="text-xs text-slate-400">{body.length.toLocaleString()} / {BODY_MAX.toLocaleString()}</p>
              </div>
            </div>

            {(title || body) && (
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4">
                <p className="text-xs font-black text-slate-400 uppercase tracking-widest mb-3">Preview</p>
                <div className="bg-white border border-slate-100 rounded-xl p-4 shadow-sm">
                  <div className="flex items-center gap-2 mb-2 flex-wrap">
                    <AudiencePill audience={audience} size="sm" />
                    <TypeTag type={type} />
                    {pinned && <span className="text-xs font-bold text-amber-600 bg-amber-50 px-2 py-0.5 rounded-md">📌 Pinned</span>}
                  </div>
                  <h4 className="font-black text-slate-900 text-sm mb-1.5">{title || "Untitled announcement"}</h4>
                  <p className="text-xs text-slate-600 leading-relaxed line-clamp-3 whitespace-pre-line">{body || "No body yet…"}</p>
                </div>
              </div>
            )}

            {submitError && (
              <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600"><AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />{submitError}</div>
            )}
          </div>
        )}

        {!done && (
          <div className="px-6 py-4 border-t border-slate-100 flex gap-3 flex-shrink-0">
            <button onClick={() => submit("draft")} disabled={!!loading} className="flex-1 py-3 border-2 border-slate-200 hover:border-slate-300 text-slate-700 font-bold rounded-xl text-sm transition-all disabled:opacity-60 flex items-center justify-center gap-2">
              {loading === "draft" ? <Loader2 className="w-4 h-4 animate-spin" /> : "Save as Draft"}
            </button>
            <motion.button onClick={() => submit("publish")} disabled={!!loading} whileHover={{ scale: loading ? 1 : 1.02 }} whileTap={{ scale: loading ? 1 : 0.98 }} className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-70 text-white font-black rounded-xl text-sm flex items-center justify-center gap-2 shadow-md transition-colors">
              {loading === "publish" ? <><Loader2 className="w-4 h-4 animate-spin" />Saving…</> : schedule ? <><CalendarDays className="w-4 h-4" />Schedule</> : isLive ? <><CheckCircle className="w-4 h-4" />Save Changes</> : <><Send className="w-4 h-4" />Publish Now</>}
            </motion.button>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}

// ─── Recipients & sharing (real contacts) ─────────────────────────────────────

function SharePanel({ announcement, schoolId, schoolName }: { announcement: Announcement; schoolId: string; schoolName: string }) {
  const [students, setStudents] = useState<Student[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    const u1 = subscribeStudents(schoolId, setStudents, () => {});
    const u2 = subscribeTeachers(schoolId, setTeachers, () => {});
    return () => {
      u1();
      u2();
    };
  }, [schoolId]);

  const r = useMemo(() => recipientsFor(announcement.audience, students, teachers), [announcement.audience, students, teachers]);
  const text = shareText(announcement, schoolName);

  const copy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      setTimeout(() => setCopied(null), 1600);
    } catch {
      /* clipboard unavailable */
    }
  };

  const btn = "flex items-center justify-center gap-2 py-2.5 border-2 border-slate-200 hover:border-slate-300 text-slate-700 font-bold rounded-xl text-xs transition-all disabled:opacity-40 disabled:cursor-not-allowed";

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2 text-center">
        {[
          { label: "Teachers", n: r.teacherCount },
          { label: "Parents", n: r.parentCount },
          { label: "Students", n: r.studentCount },
        ].map((s) => (
          <div key={s.label} className="bg-slate-50 rounded-xl py-2.5">
            <p className="text-lg font-black text-slate-900">{s.n}</p>
            <p className="text-xs text-slate-500">{s.label}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => copy("text", text)} className={btn}><Copy className="w-3.5 h-3.5" />{copied === "text" ? "Copied!" : "Copy text"}</button>
        <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer" className={`${btn} !border-emerald-200 !bg-emerald-50 !text-emerald-700 hover:!bg-emerald-100`}><MessageCircle className="w-3.5 h-3.5" />WhatsApp</a>
        <button onClick={() => copy("emails", r.emails.join(", "))} disabled={r.emails.length === 0} className={btn}><Mail className="w-3.5 h-3.5" />{copied === "emails" ? "Copied!" : `Copy ${r.emails.length} emails`}</button>
        <button onClick={() => copy("phones", r.phones.join("\n"))} disabled={r.phones.length === 0} className={btn}><Phone className="w-3.5 h-3.5" />{copied === "phones" ? "Copied!" : `Copy ${r.phones.length} numbers`}</button>
      </div>

      <p className="text-xs text-slate-400 leading-relaxed">
        EduFlow doesn&apos;t send messages itself yet. WhatsApp opens a ready message you can post to any group or contact.
        {r.includesStudents && " Students have no contact details of their own, so they are reached through their parents and class teachers."}
      </p>
    </div>
  );
}

// ─── Drawer ───────────────────────────────────────────────────────────────────

function AnnouncementDrawer({
  a,
  now,
  schoolId,
  schoolName,
  onClose,
  onEdit,
  onDelete,
  onPublish,
  onTogglePin,
}: {
  a: Announcement;
  now: Date;
  schoolId: string;
  schoolName: string;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onPublish: () => Promise<void>;
  onTogglePin: () => Promise<void>;
}) {
  const cfg = AUDIENCE_CONFIG[a.audience];
  const AudIcon = cfg.icon;
  const status = statusOf(a, now);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (key: string, fn: () => Promise<void>) => {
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

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/60 z-50 flex justify-end" onClick={onClose}>
      <motion.div initial={{ x: 480 }} animate={{ x: 0 }} exit={{ x: 480 }} transition={{ type: "spring", damping: 28, stiffness: 260 }} className="w-full max-w-md bg-white h-full overflow-y-auto shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 bg-white border-b border-slate-100 px-6 py-4 flex items-center justify-between z-10">
          <h2 className="font-black text-slate-900">Announcement</h2>
          <button onClick={onClose} className="p-2 rounded-xl hover:bg-slate-100 text-slate-500"><X className="w-5 h-5" /></button>
        </div>

        <div className={`px-6 py-5 border-b border-slate-100 ${cfg.bg}`}>
          <div className="flex items-start justify-between gap-3 mb-3">
            <div className="flex flex-wrap gap-2">
              <AudiencePill audience={a.audience} />
              <TypeTag type={a.type} />
              {a.pinned && <span className="text-xs font-bold text-amber-600 bg-amber-100 border border-amber-200 px-2.5 py-1 rounded-full">📌 Pinned</span>}
            </div>
            <StatusPill status={status} />
          </div>
          <h3 className="font-black text-slate-900 text-lg leading-tight mb-2">{a.title}</h3>
          <div className="flex items-center gap-2 text-xs text-slate-500 flex-wrap">
            <span className="font-semibold">{a.authorName || "Admin"}</span>
            <span>·</span>
            <span>{status === "Scheduled" ? `Goes live ${formatScheduled(a.publishAt)}` : status === "Draft" ? "Not published" : formatWhen(a.publishAt, now)}</span>
          </div>
        </div>

        <div className="px-6 py-5 border-b border-slate-100">
          <p className="text-xs font-black text-slate-400 uppercase tracking-widest mb-3">Audience</p>
          <div className={`flex items-center gap-3 px-4 py-3 rounded-xl border ${cfg.border} ${cfg.bg}`}>
            <div className="w-10 h-10 bg-white/70 rounded-xl flex items-center justify-center flex-shrink-0"><AudIcon className={`w-5 h-5 ${cfg.color}`} /></div>
            <div>
              <p className={`font-black text-sm ${cfg.color}`}>{a.audience}</p>
              <p className="text-xs text-slate-500">{cfg.desc}</p>
            </div>
          </div>
        </div>

        <div className="px-6 py-5 border-b border-slate-100">
          <p className="text-xs font-black text-slate-400 uppercase tracking-widest mb-3">Content</p>
          <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">{a.body}</p>
        </div>

        <div className="px-6 py-5 border-b border-slate-100">
          <p className="text-xs font-black text-slate-400 uppercase tracking-widest mb-3">Send it out</p>
          {status === "Published" ? (
            <SharePanel announcement={a} schoolId={schoolId} schoolName={schoolName} />
          ) : (
            <p className="text-sm text-slate-500 bg-slate-50 rounded-xl p-4">
              {status === "Draft" ? "Publish this announcement first, then you can share it with your audience." : "Sharing is available once the announcement goes live."}
            </p>
          )}
        </div>

        <div className="px-6 py-5 space-y-3">
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="grid grid-cols-2 gap-3">
            <button onClick={() => run("pin", onTogglePin)} disabled={busy !== null} className="flex items-center justify-center gap-2 py-2.5 border-2 border-slate-200 hover:border-amber-300 hover:bg-amber-50 hover:text-amber-700 disabled:opacity-60 text-slate-700 font-bold rounded-xl text-sm transition-all">
              {busy === "pin" ? <Loader2 className="w-4 h-4 animate-spin" /> : a.pinned ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
              {a.pinned ? "Unpin" : "Pin"}
            </button>
            <button onClick={onEdit} className="flex items-center justify-center gap-2 py-2.5 border-2 border-slate-200 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 text-slate-700 font-bold rounded-xl text-sm transition-all">
              <Pencil className="w-4 h-4" /> Edit
            </button>
          </div>
          {status !== "Published" && (
            <button onClick={() => run("publish", onPublish)} disabled={busy !== null} className="w-full flex items-center justify-center gap-2 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-black rounded-xl text-sm shadow-md transition-colors">
              {busy === "publish" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Publish Now
            </button>
          )}
          <button onClick={onDelete} className="w-full flex items-center justify-center gap-2 py-2.5 bg-red-50 hover:bg-red-100 text-red-600 font-bold rounded-xl text-sm transition-all">
            <Trash2 className="w-4 h-4" /> Delete Announcement
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

// ─── Card ─────────────────────────────────────────────────────────────────────

function AnnouncementCard({
  a,
  now,
  delay,
  onClick,
  onEdit,
  onDelete,
  onTogglePin,
  onPublish,
}: {
  a: Announcement;
  now: Date;
  delay: number;
  onClick: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onTogglePin: () => void;
  onPublish: () => void;
}) {
  const status = statusOf(a, now);
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      className={`bg-white border-2 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all group cursor-pointer ${a.pinned ? "border-amber-200 hover:border-amber-300" : "border-slate-100 hover:border-slate-200"}`}
      onClick={onClick}
    >
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="flex flex-wrap gap-2 flex-1 min-w-0">
          <AudiencePill audience={a.audience} size="sm" />
          <TypeTag type={a.type} />
          {a.pinned && <span className="text-xs font-bold text-amber-600 bg-amber-50 px-2 py-0.5 rounded-md">📌 Pinned</span>}
        </div>
        <StatusPill status={status} />
      </div>

      <h3 className="font-black text-slate-900 text-base leading-tight mb-2 line-clamp-2">{a.title}</h3>
      <p className="text-sm text-slate-500 leading-relaxed line-clamp-2 mb-4">{a.body}</p>

      <div className="flex items-center justify-between text-xs text-slate-400 gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-semibold text-slate-500 truncate">{a.authorName || "Admin"}</span>
          <span>·</span>
          <span className="truncate">{status === "Scheduled" ? `Live ${formatScheduled(a.publishAt)}` : status === "Draft" ? "Draft" : formatWhen(a.publishAt, now)}</span>
        </div>
        <div className="flex items-center gap-0.5 flex-shrink-0" onClick={(e) => e.stopPropagation()}>
          {status !== "Published" && <button onClick={onPublish} className="text-xs font-black text-emerald-600 hover:underline mr-2">Publish →</button>}
          <div className="flex items-center gap-0.5 md:opacity-0 md:group-hover:opacity-100 transition-opacity">
            <button onClick={onTogglePin} className="p-1.5 rounded-lg hover:bg-amber-50 text-slate-400 hover:text-amber-600 transition-colors" title={a.pinned ? "Unpin" : "Pin"}>{a.pinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}</button>
            <button onClick={onEdit} className="p-1.5 rounded-lg hover:bg-blue-50 text-slate-400 hover:text-blue-600 transition-colors" title="Edit"><Pencil className="w-3.5 h-3.5" /></button>
            <button onClick={onDelete} className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-600 transition-colors" title="Delete"><Trash2 className="w-3.5 h-3.5" /></button>
          </div>
          <Eye className="w-3.5 h-3.5 text-slate-300 ml-1 md:hidden" />
        </div>
      </div>
    </motion.div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AnnouncementsPage() {
  const router = useRouter();
  const { loading: authLoading, admin, school } = useSchoolAdmin();
  const schoolId = school?.id;

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [items, setItems] = useState<Announcement[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());

  const [search, setSearch] = useState("");
  const [filterAudience, setFilterAudience] = useState<Audience | "All">("All");
  const [filterStatus, setFilterStatus] = useState<AnnouncementStatus | "All">("All");
  const [filterType, setFilterType] = useState<AnnouncementType | "All">("All");
  const [showFilters, setShowFilters] = useState(false);

  const [composing, setComposing] = useState(false);
  const [editing, setEditing] = useState<Announcement | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Announcement | null>(null);

  // Keeps "Scheduled" -> "Published" accurate without any server job
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!schoolId) return;
    return subscribeAnnouncements(
      schoolId,
      (list) => {
        setItems(list);
        setLoadError(null);
        setDataLoading(false);
      },
      (m) => {
        setLoadError(m);
        setDataLoading(false);
      }
    );
  }, [schoolId]);

  const stats = useMemo(() => {
    const s = items.map((a) => statusOf(a, now));
    return {
      total: items.length,
      published: s.filter((x) => x === "Published").length,
      drafts: s.filter((x) => x === "Draft").length,
      scheduled: s.filter((x) => x === "Scheduled").length,
      pinned: items.filter((a) => a.pinned).length,
    };
  }, [items, now]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const when = (a: Announcement) => (a.publishAt ?? a.createdAt)?.getTime() ?? 0;
    return items
      .filter((a) => {
        if (q && !a.title.toLowerCase().includes(q) && !a.body.toLowerCase().includes(q)) return false;
        if (filterAudience !== "All" && a.audience !== filterAudience) return false;
        if (filterStatus !== "All" && statusOf(a, now) !== filterStatus) return false;
        if (filterType !== "All" && a.type !== filterType) return false;
        return true;
      })
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || when(b) - when(a));
  }, [items, search, filterAudience, filterStatus, filterType, now]);

  const hasFilters = filterAudience !== "All" || filterStatus !== "All" || filterType !== "All";
  const viewing = items.find((a) => a.id === viewingId) ?? null;

  // ── Actions ─────────────────────────────────────────────────────────────────

  const handleLogout = async () => {
    await logoutUser().catch(() => {});
    router.replace("/login");
  };

  const handleSave = async (input: AnnouncementInput) => {
    if (!schoolId || !admin) throw new AnnouncementError("Not signed in.");
    await saveAnnouncement(schoolId, input, editing?.id ?? null, { uid: admin.uid, name: admin.name });
  };

  const quick = async (fn: () => Promise<void>) => {
    setActionError(null);
    try {
      await fn();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Something went wrong.");
    }
  };

  const doPin = (a: Announcement) => schoolId ? setPinned(schoolId, a.id, !a.pinned) : Promise.resolve();
  const doPublish = (a: Announcement) => schoolId ? publishNow(schoolId, a.id) : Promise.resolve();

  const handleDelete = async () => {
    if (!schoolId || !deleting) return;
    await deleteAnnouncement(schoolId, deleting.id);
    if (viewingId === deleting.id) setViewingId(null);
    setDeleting(null);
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
        <header className="flex items-center justify-between px-6 py-4 bg-white border-b border-slate-100 gap-4 flex-shrink-0">
          <div className="flex items-center gap-4">
            <button onClick={() => setSidebarOpen(true)} className="lg:hidden p-2 text-slate-500 rounded-lg hover:bg-slate-100"><Menu className="w-5 h-5" /></button>
            <div>
              <h1 className="text-lg font-black text-slate-900">Announcements</h1>
              <p className="text-xs text-slate-400 mt-0.5">{stats.published} published · {stats.drafts} draft{stats.drafts === 1 ? "" : "s"} · {stats.scheduled} scheduled</p>
            </div>
          </div>
          <motion.button whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }} onClick={() => { setEditing(null); setComposing(true); }} className="flex items-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-sm shadow-md transition-colors">
            <Plus className="w-4 h-4" /> <span className="hidden sm:inline">New Announcement</span>
          </motion.button>
        </header>

        <main className="flex-1 overflow-y-auto px-4 md:px-6 py-6 space-y-5">
          {(loadError || actionError) && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
              <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
              <span className="flex-1">{loadError ?? actionError}</span>
              {actionError && <button onClick={() => setActionError(null)}><X className="w-4 h-4" /></button>}
            </div>
          )}

          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {[
              { label: "Total", value: stats.total, color: "text-slate-700", bg: "bg-white border border-slate-100" },
              { label: "Published", value: stats.published, color: "text-emerald-700", bg: "bg-emerald-50 border border-emerald-100" },
              { label: "Drafts", value: stats.drafts, color: "text-amber-700", bg: "bg-amber-50 border border-amber-100" },
              { label: "Scheduled", value: stats.scheduled, color: "text-blue-700", bg: "bg-blue-50 border border-blue-100" },
              { label: "Pinned", value: stats.pinned, color: "text-orange-700", bg: "bg-orange-50 border border-orange-100" },
            ].map((s, i) => (
              <motion.div key={s.label} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06 }} className={`${s.bg} rounded-2xl p-4 shadow-sm text-center`}>
                <p className={`text-2xl font-black ${s.color}`}>{dataLoading ? "…" : s.value}</p>
                <p className="text-xs font-bold text-slate-500 mt-0.5">{s.label}</p>
              </motion.div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2 items-center">
            <p className="text-xs font-bold text-slate-500 mr-1">Audience:</p>
            {(["All", ...AUDIENCES.filter((a) => a !== "All")] as (Audience | "All")[]).map((opt) => {
              const selected = filterAudience === opt;
              const cfg = opt !== "All" ? AUDIENCE_CONFIG[opt] : null;
              const Icon = cfg?.icon;
              return (
                <button key={opt} onClick={() => setFilterAudience(opt)} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border-2 transition-all ${selected ? (cfg ? `${cfg.border} ${cfg.bg} ${cfg.color}` : "border-slate-800 bg-slate-800 text-white") : "border-slate-200 text-slate-500 hover:border-slate-300"}`}>
                  {Icon && <Icon className="w-3.5 h-3.5" />}
                  {opt === "All" ? "Everything" : opt}
                </button>
              );
            })}
          </div>

          <div className="bg-white border border-slate-100 rounded-2xl p-4 shadow-sm space-y-3">
            <div className="flex items-center gap-3">
              <div className="flex-1 flex items-center gap-2.5 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
                <Search className="w-4 h-4 text-slate-400 flex-shrink-0" />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search announcements…" className="text-sm text-slate-700 placeholder:text-slate-400 bg-transparent outline-none w-full" />
                {search && <button onClick={() => setSearch("")}><X className="w-4 h-4 text-slate-400" /></button>}
              </div>
              <button onClick={() => setShowFilters(!showFilters)} className={`flex items-center gap-2 px-4 py-2.5 border-2 rounded-xl text-sm font-bold transition-all ${showFilters || hasFilters ? "border-emerald-400 bg-emerald-50 text-emerald-700" : "border-slate-200 text-slate-600"}`}>
                <Filter className="w-4 h-4" /> Filters {hasFilters && <span className="w-2 h-2 rounded-full bg-emerald-500" />}
              </button>
            </div>
            <AnimatePresence>
              {showFilters && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1">
                    <div>
                      <label className="block text-xs font-semibold text-slate-500 mb-1">Status</label>
                      <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value as AnnouncementStatus | "All")} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white text-slate-700 outline-none focus:border-emerald-400">
                        {["All", "Published", "Draft", "Scheduled"].map((o) => <option key={o} value={o}>{o}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-500 mb-1">Type</label>
                      <select value={filterType} onChange={(e) => setFilterType(e.target.value as AnnouncementType | "All")} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white text-slate-700 outline-none focus:border-emerald-400">
                        {["All", ...TYPES].map((o) => <option key={o} value={o}>{o}</option>)}
                      </select>
                    </div>
                    <div className="flex items-end">
                      <button onClick={() => { setFilterStatus("All"); setFilterType("All"); setFilterAudience("All"); }} className="w-full py-2 text-xs font-bold text-red-500 hover:text-red-700 border border-red-200 hover:bg-red-50 rounded-xl transition-all">Clear All Filters</button>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
            <p className="text-xs text-slate-400"><span className="font-bold text-slate-700">{filtered.length}</span> of {items.length} announcements</p>
          </div>

          {dataLoading ? (
            <div className="bg-white border border-slate-100 rounded-2xl py-20 flex flex-col items-center gap-3 shadow-sm">
              <Loader2 className="w-6 h-6 text-emerald-600 animate-spin" />
              <p className="text-sm text-slate-500">Loading announcements…</p>
            </div>
          ) : items.length === 0 ? (
            <div className="py-16 px-6 text-center bg-white border border-slate-100 rounded-2xl shadow-sm">
              <div className="w-16 h-16 bg-emerald-50 rounded-2xl flex items-center justify-center mx-auto mb-4"><Megaphone className="w-8 h-8 text-emerald-500" /></div>
              <h3 className="font-black text-slate-900 text-lg">No announcements yet</h3>
              <p className="text-sm text-slate-500 mt-1 max-w-sm mx-auto">Post your first notice — exam timetables, PTA meetings, holidays — and share it by WhatsApp or email.</p>
              <button onClick={() => { setEditing(null); setComposing(true); }} className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl text-sm"><Plus className="w-4 h-4" /> Create Announcement</button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-20 text-center bg-white border border-slate-100 rounded-2xl">
              <Megaphone className="w-12 h-12 text-slate-200 mx-auto mb-3" />
              <p className="font-bold text-slate-500">No announcements match</p>
              <p className="text-sm text-slate-400 mt-1">Try adjusting your search or filters</p>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {filtered.map((a, i) => (
                <AnnouncementCard
                  key={a.id}
                  a={a}
                  now={now}
                  delay={Math.min(i, 12) * 0.04}
                  onClick={() => setViewingId(a.id)}
                  onEdit={() => { setEditing(a); setComposing(true); }}
                  onDelete={() => setDeleting(a)}
                  onTogglePin={() => quick(() => doPin(a))}
                  onPublish={() => quick(() => doPublish(a))}
                />
              ))}
            </div>
          )}
        </main>
      </div>

      <AnimatePresence>
        {composing && (
          <ComposeModal key={editing?.id ?? "new"} existing={editing} now={now} onClose={() => { setComposing(false); setEditing(null); }} onSave={handleSave} />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {viewing && !composing && !deleting && (
          <AnnouncementDrawer
            a={viewing}
            now={now}
            schoolId={school.id}
            schoolName={school.name}
            onClose={() => setViewingId(null)}
            onEdit={() => { setEditing(viewing); setComposing(true); }}
            onDelete={() => setDeleting(viewing)}
            onPublish={() => doPublish(viewing)}
            onTogglePin={() => doPin(viewing)}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {deleting && (
          <ConfirmDialog
            title="Delete this announcement?"
            message={`"${deleting.title}" will be permanently deleted. This can't be undone.`}
            confirmLabel="Delete"
            onCancel={() => setDeleting(null)}
            onConfirm={handleDelete}
          />
        )}
      </AnimatePresence>
    </div>
  );
}