"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  Menu,
  User,
  Building,
  Lock,
  Save,
  Eye,
  EyeOff,
  CheckCircle,
  AlertCircle,
  Loader2,
  BadgeCheck,
  Mail,
  Users,
  GraduationCap,
  CalendarDays,
  LogOut,
  KeyRound,
} from "lucide-react";
import AdminSidebar from "@/components/AdminSidebar";
import { useSchoolAdmin, type AdminProfile, type SchoolProfile } from "@/lib/useSchoolAdmin";
import { logoutUser } from "@/lib/loginUser";
import { avatarColorFor, getAcademicSession, getInitials } from "@/lib/utils";
import {
  SCHOOL_TYPES,
  changePassword,
  getUsage,
  passwordStrength,
  saveProfile,
  saveSchool,
  sendMyResetEmail,
  validatePasswordChange,
  validateProfile,
  validateSchool,
  type ProfileErrors,
  type ProfileInput,
  type SchoolErrors,
  type SchoolInput,
} from "@/lib/settings";

// ─── Shared pieces ────────────────────────────────────────────────────────────

function SectionCard({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return (
    <div className="bg-white border border-slate-100 rounded-2xl shadow-sm overflow-hidden">
      <div className="px-6 py-5 border-b border-slate-100">
        <h3 className="font-black text-slate-900 text-sm">{title}</h3>
        {desc && <p className="text-xs text-slate-400 mt-0.5">{desc}</p>}
      </div>
      <div className="px-6 py-5">{children}</div>
    </div>
  );
}

const inputCls = (err?: string) =>
  `w-full px-4 py-2.5 rounded-xl border text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all disabled:bg-slate-50 disabled:text-slate-500 ${
    err ? "border-red-300 ring-2 ring-red-100" : "border-slate-200 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-50"
  }`;

function Field({
  label,
  value,
  onChange,
  type = "text",
  placeholder,
  error,
  hint,
  disabled,
}: {
  label: string;
  value: string;
  onChange?: (v: string) => void;
  type?: string;
  placeholder?: string;
  error?: string;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <div>
      <label className="block text-xs font-bold text-slate-600 mb-1.5">{label}</label>
      <input type={type} value={value} disabled={disabled} onChange={(e) => onChange?.(e.target.value)} placeholder={placeholder} className={inputCls(error)} />
      {error && <p className="text-xs text-red-500 mt-1 flex items-center gap-1"><AlertCircle className="w-3.5 h-3.5" />{error}</p>}
      {hint && !error && <p className="text-xs text-slate-400 mt-1">{hint}</p>}
    </div>
  );
}

function useSaver() {
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<void>) => {
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      await fn();
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSaving(false);
    }
  };
  return { saving, saved, error, run, setError };
}

function SaveBar({
  saving,
  saved,
  error,
  disabled,
  onClick,
  label = "Save Changes",
}: {
  saving: boolean;
  saved: boolean;
  error: string | null;
  disabled?: boolean;
  onClick: () => void;
  label?: string;
}) {
  return (
    <div className="mt-5 space-y-3">
      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
          <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
          {error}
        </div>
      )}
      <div className="flex justify-end">
        <motion.button
          onClick={onClick}
          disabled={saving || disabled}
          whileHover={{ scale: saving || disabled ? 1 : 1.02 }}
          whileTap={{ scale: saving || disabled ? 1 : 0.97 }}
          className="flex items-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-black rounded-xl text-sm shadow-md transition-colors"
        >
          {saving ? <><Loader2 className="w-4 h-4 animate-spin" />Saving…</> : saved ? <><CheckCircle className="w-4 h-4" />Saved!</> : <><Save className="w-4 h-4" />{label}</>}
        </motion.button>
      </div>
    </div>
  );
}

// ─── Profile ──────────────────────────────────────────────────────────────────

function ProfileSection({ admin }: { admin: AdminProfile }) {
  const saver = useSaver();
  const initial: ProfileInput = { name: admin.name, title: admin.title, phone: admin.phone, bio: admin.bio };
  const [form, setForm] = useState<ProfileInput>(initial);
  const [errors, setErrors] = useState<ProfileErrors>({});

  const set = (k: keyof ProfileInput, v: string) => {
    setForm((p) => ({ ...p, [k]: v }));
    setErrors((p) => ({ ...p, [k]: undefined }));
  };
  const dirty = (Object.keys(initial) as (keyof ProfileInput)[]).some((k) => form[k].trim() !== initial[k].trim());

  const submit = () => {
    const errs = validateProfile(form);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    saver.run(() => saveProfile(admin.uid, form));
  };

  return (
    <div className="space-y-5">
      <SectionCard title="Your Account" desc="How you appear across EduFlow">
        <div className="flex items-center gap-5">
          <div className={`w-20 h-20 ${avatarColorFor(admin.name)} rounded-2xl flex items-center justify-center text-white text-2xl font-black shadow-lg flex-shrink-0`}>
            {getInitials(admin.name, admin.email)}
          </div>
          <div className="min-w-0">
            <p className="font-black text-slate-900 truncate">{admin.name}</p>
            <p className="text-sm text-slate-500 flex items-center gap-1.5 truncate"><Mail className="w-3.5 h-3.5 flex-shrink-0" />{admin.email}</p>
            <span className="mt-1.5 inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
              <BadgeCheck className="w-3.5 h-3.5" /> {admin.emailVerified ? "Email verified" : "Email not verified"}
            </span>
          </div>
        </div>
        <p className="text-xs text-slate-400 mt-4">Your picture is made from your initials. Your email is your login, so it can&apos;t be changed here.</p>
      </SectionCard>

      <SectionCard title="Personal Information" desc="Update your personal details">
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Full Name" value={form.name} onChange={(v) => set("name", v)} placeholder="Your full name" error={errors.name} />
          <Field label="Role / Title" value={form.title} onChange={(v) => set("title", v)} placeholder="e.g. Principal" error={errors.title} />
          <Field label="Phone Number" type="tel" value={form.phone} onChange={(v) => set("phone", v)} placeholder="+234 800 000 0000" error={errors.phone} />
          <Field label="Email Address" value={admin.email} disabled hint="Used to sign in" />
          <div className="sm:col-span-2">
            <label className="block text-xs font-bold text-slate-600 mb-1.5">Bio</label>
            <textarea value={form.bio} maxLength={300} onChange={(e) => set("bio", e.target.value)} rows={3} placeholder="A line or two about you" className={`${inputCls(errors.bio)} resize-none`} />
            <p className="text-xs text-slate-400 mt-1 text-right">{form.bio.length}/300</p>
          </div>
        </div>
        <SaveBar saving={saver.saving} saved={saver.saved} error={saver.error} disabled={!dirty} onClick={submit} />
      </SectionCard>
    </div>
  );
}

// ─── School ───────────────────────────────────────────────────────────────────

function SchoolSection({ school }: { school: SchoolProfile }) {
  const saver = useSaver();
  const initial: SchoolInput = {
    name: school.name,
    type: school.type,
    email: school.email,
    phone: school.phone,
    address: school.address,
    motto: school.motto,
    foundedYear: school.foundedYear,
    accreditationNo: school.accreditationNo,
  };
  const [form, setForm] = useState<SchoolInput>(initial);
  const [errors, setErrors] = useState<SchoolErrors>({});
  const [usage, setUsage] = useState<{ students: number; teachers: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    getUsage(school.id)
      .then((u) => !cancelled && setUsage(u))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [school.id]);

  const set = (k: keyof SchoolInput, v: string) => {
    setForm((p) => ({ ...p, [k]: v }));
    setErrors((p) => ({ ...p, [k]: undefined }));
  };
  const dirty = (Object.keys(initial) as (keyof SchoolInput)[]).some((k) => form[k].trim() !== initial[k].trim());

  const submit = () => {
    const errs = validateSchool(form);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    saver.run(() => saveSchool(school.id, form));
  };

  return (
    <div className="space-y-5">
      <SectionCard title="School Information" desc="Shown on report cards, receipts and announcements">
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="School Name" value={form.name} onChange={(v) => set("name", v)} error={errors.name} />
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1.5">School Type</label>
            <select value={form.type} onChange={(e) => set("type", e.target.value)} className={`${inputCls(errors.type)} bg-white`}>
              {!SCHOOL_TYPES.includes(form.type) && <option value={form.type}>{form.type || "Select type"}</option>}
              {SCHOOL_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            {errors.type && <p className="text-xs text-red-500 mt-1">{errors.type}</p>}
          </div>
          <div className="sm:col-span-2">
            <Field label="School Address" value={form.address} onChange={(v) => set("address", v)} error={errors.address} />
          </div>
          <Field label="School Email" type="email" value={form.email} onChange={(v) => set("email", v)} error={errors.email} />
          <Field label="Phone Number" type="tel" value={form.phone} onChange={(v) => set("phone", v)} error={errors.phone} />
          <Field label="School Motto" value={form.motto} onChange={(v) => set("motto", v)} placeholder="Optional" error={errors.motto} />
          <Field label="Year Founded" value={form.foundedYear} onChange={(v) => set("foundedYear", v)} placeholder="e.g. 1998" error={errors.foundedYear} />
          <div className="sm:col-span-2">
            <Field label="Accreditation Number" value={form.accreditationNo} onChange={(v) => set("accreditationNo", v)} placeholder="Optional" error={errors.accreditationNo} />
          </div>
        </div>
        <SaveBar saving={saver.saving} saved={saver.saved} error={saver.error} disabled={!dirty} onClick={submit} />
      </SectionCard>

      <SectionCard title="Academic Calendar" desc="Worked out automatically from today's date">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 bg-blue-100 rounded-xl flex items-center justify-center flex-shrink-0"><CalendarDays className="w-5 h-5 text-blue-600" /></div>
          <div>
            <p className="font-black text-slate-900 text-sm">{getAcademicSession()}</p>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              First Term runs September–December, Second Term January–April, and Third Term May–August. Attendance, fees and results all follow this calendar, so there is nothing to switch each term.
            </p>
          </div>
        </div>
      </SectionCard>

      <SectionCard title="Account &amp; Usage" desc="What's on your EduFlow account right now">
        <div className="grid grid-cols-3 gap-3 text-center">
          <div className="bg-slate-50 rounded-xl py-3">
            <Users className="w-4 h-4 text-blue-500 mx-auto mb-1" />
            <p className="text-xl font-black text-slate-900">{usage ? usage.students.toLocaleString() : "…"}</p>
            <p className="text-xs text-slate-500">Students</p>
          </div>
          <div className="bg-slate-50 rounded-xl py-3">
            <GraduationCap className="w-4 h-4 text-violet-500 mx-auto mb-1" />
            <p className="text-xl font-black text-slate-900">{usage ? usage.teachers.toLocaleString() : "…"}</p>
            <p className="text-xs text-slate-500">Teachers</p>
          </div>
          <div className="bg-slate-50 rounded-xl py-3">
            <BadgeCheck className="w-4 h-4 text-emerald-500 mx-auto mb-1" />
            <p className="text-sm font-black text-emerald-700 mt-1.5">Approved</p>
            <p className="text-xs text-slate-500">Status</p>
          </div>
        </div>
        {school.createdAt && (
          <p className="text-xs text-slate-400 mt-4">
            Registered {school.createdAt.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}. Online billing isn&apos;t set up yet.
          </p>
        )}
      </SectionCard>
    </div>
  );
}

// ─── Security ─────────────────────────────────────────────────────────────────

function PasswordField({
  label,
  value,
  onChange,
  show,
  onToggle,
  error,
  autoComplete,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  show: boolean;
  onToggle: () => void;
  error?: string;
  autoComplete: string;
}) {
  return (
    <div>
      <label className="block text-xs font-bold text-slate-600 mb-1.5">{label}</label>
      <div className="relative">
        <input type={show ? "text" : "password"} value={value} autoComplete={autoComplete} onChange={(e) => onChange(e.target.value)} placeholder="••••••••" className={`${inputCls(error)} pr-11`} />
        <button type="button" onClick={onToggle} aria-label="Toggle password visibility" className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 transition-colors">
          {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>
      {error && <p className="text-xs text-red-500 mt-1 flex items-center gap-1"><AlertCircle className="w-3.5 h-3.5" />{error}</p>}
    </div>
  );
}

function SecuritySection({ admin, onSignOut }: { admin: AdminProfile; onSignOut: () => void }) {
  const saver = useSaver();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState({ cur: false, next: false, con: false });
  const [errors, setErrors] = useState<{ current?: string; next?: string; confirm?: string }>({});
  const [resetMsg, setResetMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [resetting, setResetting] = useState(false);
  const strength = passwordStrength(next);

  const submit = () => {
    const errs = validatePasswordChange(current, next, confirm);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    saver.run(async () => {
      await changePassword(current, next);
      setCurrent("");
      setNext("");
      setConfirm("");
    });
  };

  const sendReset = async () => {
    setResetting(true);
    setResetMsg(null);
    try {
      const email = await sendMyResetEmail();
      setResetMsg({ ok: true, text: `A reset link was sent to ${email}.` });
    } catch (err) {
      setResetMsg({ ok: false, text: err instanceof Error ? err.message : "Could not send the email." });
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-5">
      <SectionCard title="Change Password" desc="Use a strong password you don't use anywhere else">
        <div className="space-y-4">
          <PasswordField label="Current Password" value={current} onChange={(v) => { setCurrent(v); setErrors((p) => ({ ...p, current: undefined })); saver.setError(null); }} show={show.cur} onToggle={() => setShow((s) => ({ ...s, cur: !s.cur }))} error={errors.current} autoComplete="current-password" />
          <PasswordField label="New Password" value={next} onChange={(v) => { setNext(v); setErrors((p) => ({ ...p, next: undefined })); }} show={show.next} onToggle={() => setShow((s) => ({ ...s, next: !s.next }))} error={errors.next} autoComplete="new-password" />
          {next.length > 0 && (
            <div>
              <div className="flex gap-1 mb-1.5">
                {[0, 1, 2, 3].map((i) => <div key={i} className={`flex-1 h-1.5 rounded-full transition-all ${i < strength.score ? strength.color : "bg-slate-100"}`} />)}
              </div>
              <p className={`text-xs font-bold ${strength.text}`}>{strength.label}</p>
            </div>
          )}
          <PasswordField label="Confirm New Password" value={confirm} onChange={(v) => { setConfirm(v); setErrors((p) => ({ ...p, confirm: undefined })); }} show={show.con} onToggle={() => setShow((s) => ({ ...s, con: !s.con }))} error={errors.confirm} autoComplete="new-password" />
        </div>
        <SaveBar saving={saver.saving} saved={saver.saved} error={saver.error} onClick={submit} label="Update Password" />
        <p className="text-xs text-slate-400 mt-3">Changing your password also signs you out on your other devices, usually within about an hour.</p>
      </SectionCard>

      <SectionCard title="Forgot your current password?" desc="We can email you a link to set a new one">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <p className="text-sm text-slate-600">Send a reset link to <span className="font-bold">{admin.email}</span></p>
          <button onClick={sendReset} disabled={resetting} className="flex items-center gap-2 px-4 py-2.5 border-2 border-slate-200 hover:border-emerald-400 disabled:opacity-60 text-slate-700 font-bold rounded-xl text-sm transition-all">
            {resetting ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />} Email me a reset link
          </button>
        </div>
        {resetMsg && <p className={`text-sm mt-3 ${resetMsg.ok ? "text-emerald-700" : "text-red-600"}`}>{resetMsg.text}</p>}
      </SectionCard>

      <SectionCard title="This Device" desc="Sign out when you're using a shared computer">
        <button onClick={onSignOut} className="flex items-center gap-2 px-4 py-2.5 bg-red-50 hover:bg-red-100 text-red-600 font-bold rounded-xl text-sm transition-colors">
          <LogOut className="w-4 h-4" /> Sign out
        </button>
      </SectionCard>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

const TABS = [
  { id: "profile", label: "Profile", icon: User },
  { id: "school", label: "School", icon: Building },
  { id: "security", label: "Security", icon: Lock },
] as const;
type TabId = (typeof TABS)[number]["id"];

export default function SettingsPage() {
  const router = useRouter();
  const { loading, admin, school } = useSchoolAdmin();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>("profile");

  const handleLogout = async () => {
    await logoutUser().catch(() => {});
    router.replace("/login");
  };

  if (loading || !admin || !school) {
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
        <header className="flex items-center gap-4 px-6 py-4 bg-white border-b border-slate-100 flex-shrink-0">
          <button onClick={() => setSidebarOpen(true)} className="lg:hidden p-2 text-slate-500 rounded-lg hover:bg-slate-100"><Menu className="w-5 h-5" /></button>
          <div>
            <h1 className="text-lg font-black text-slate-900">Settings</h1>
            <p className="text-xs text-slate-400 mt-0.5">Manage your account and school details</p>
          </div>
        </header>

        <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
          {/* Tabs: sidebar on desktop, scrolling bar on mobile */}
          <nav className="md:w-56 md:flex-shrink-0 flex md:flex-col gap-1 px-4 md:px-3 py-3 md:py-4 bg-white border-b md:border-b-0 md:border-r border-slate-100 overflow-x-auto md:overflow-y-auto">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-all text-left whitespace-nowrap ${activeTab === tab.id ? "bg-emerald-600 text-white shadow-md shadow-emerald-100" : "text-slate-500 hover:text-slate-800 hover:bg-slate-50"}`}
              >
                <tab.icon className="w-4 h-4 flex-shrink-0" />
                {tab.label}
              </button>
            ))}
          </nav>

          <main className="flex-1 overflow-y-auto px-4 md:px-8 py-6">
            <AnimatePresence mode="wait">
              <motion.div key={activeTab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="max-w-2xl">
                {activeTab === "profile" && <ProfileSection admin={admin} />}
                {activeTab === "school" && <SchoolSection school={school} />}
                {activeTab === "security" && <SecuritySection admin={admin} onSignOut={handleLogout} />}
              </motion.div>
            </AnimatePresence>
          </main>
        </div>
      </div>
    </div>
  );
}