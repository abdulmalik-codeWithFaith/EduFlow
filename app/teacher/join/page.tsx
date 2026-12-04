"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import { School, Mail, Lock, User, Eye, EyeOff, Loader2, AlertCircle, CheckCircle } from "lucide-react";
import { joinAsTeacher, JoinError } from "@/lib/teacherAuth";
import { passwordStrength } from "@/lib/settings";

function JoinForm() {
  const router = useRouter();
  const params = useSearchParams();
  const schoolId = params.get("s") ?? "";
  const teacherId = params.get("t") ?? "";
  const code = params.get("c") ?? "";
  const linkOk = !!schoolId && !!teacherId && !!code;

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; email?: string; password?: string; confirm?: string }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const strength = passwordStrength(password);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    const errs: typeof errors = {};
    if (name.trim().length < 2) errs.name = "Enter your full name";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) errs.email = "Enter the email your school has on record";
    if (password.length < 8) errs.password = "Use at least 8 characters";
    if (confirm !== password) errs.confirm = "Passwords do not match";
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setLoading(true);
    setSubmitError(null);
    try {
      await joinAsTeacher({ schoolId, teacherId, code, name, email, password });
      setDone(true);
      setTimeout(() => router.replace("/teacher"), 1200);
    } catch (err) {
      if (err instanceof JoinError && err.field) setErrors((p) => ({ ...p, [err.field as string]: err.message }));
      else setSubmitError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  };

  const cls = (err?: string) =>
    `w-full pl-10 pr-4 py-3 rounded-xl border text-sm text-slate-900 placeholder:text-slate-400 bg-white outline-none transition-all ${err ? "border-red-300 ring-2 ring-red-100" : "border-slate-200 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-50"}`;

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center px-6 py-10">
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-md">
        <div className="flex items-center gap-2.5 mb-8">
          <div className="w-9 h-9 bg-gradient-to-br from-indigo-500 to-violet-600 rounded-xl flex items-center justify-center"><School className="w-5 h-5 text-white" /></div>
          <span className="font-black text-xl text-slate-900">Edu<span className="text-indigo-500">Flow</span></span>
        </div>

        {done ? (
          <div className="bg-white border border-slate-100 rounded-2xl p-8 text-center shadow-sm">
            <CheckCircle className="w-12 h-12 text-emerald-600 mx-auto mb-3" />
            <h1 className="font-black text-slate-900 text-xl">You&apos;re in!</h1>
            <p className="text-sm text-slate-500 mt-1">Taking you to your dashboard…</p>
          </div>
        ) : !linkOk ? (
          <div className="bg-white border border-slate-100 rounded-2xl p-8 text-center shadow-sm">
            <AlertCircle className="w-10 h-10 text-amber-500 mx-auto mb-3" />
            <h1 className="font-black text-slate-900 text-lg">This invite link is incomplete</h1>
            <p className="text-sm text-slate-500 mt-1">Ask your school admin to send you a fresh invite from the Teachers page.</p>
            <Link href="/login" className="inline-flex mt-5 text-sm font-bold text-indigo-600 hover:underline">Go to sign in</Link>
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="bg-white border border-slate-100 rounded-2xl p-7 shadow-sm space-y-4">
            <div>
              <h1 className="text-2xl font-black text-slate-900">Join your school&apos;s portal</h1>
              <p className="text-sm text-slate-500 mt-1">Create your password to see your classes, mark attendance and enter results.</p>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Full name</label>
              <div className="relative"><User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input value={name} onChange={(e) => { setName(e.target.value); setErrors((p) => ({ ...p, name: undefined })); }} placeholder="e.g. Mr. Emeka Abubakar" className={cls(errors.name)} autoComplete="name" /></div>
              {errors.name && <p className="text-xs text-red-500 mt-1">{errors.name}</p>}
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Your school email</label>
              <div className="relative"><Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input type="email" value={email} onChange={(e) => { setEmail(e.target.value); setErrors((p) => ({ ...p, email: undefined })); }} placeholder="The email your school has for you" className={cls(errors.email)} autoComplete="email" /></div>
              {errors.email && <p className="text-xs text-red-500 mt-1">{errors.email}</p>}
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Create a password</label>
              <div className="relative"><Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input type={show ? "text" : "password"} value={password} onChange={(e) => { setPassword(e.target.value); setErrors((p) => ({ ...p, password: undefined })); }} placeholder="At least 8 characters" className={`${cls(errors.password)} pr-11`} autoComplete="new-password" />
                <button type="button" onClick={() => setShow(!show)} aria-label="Toggle password visibility" className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700">{show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</button></div>
              {password && (
                <div className="mt-2">
                  <div className="flex gap-1">{[0, 1, 2, 3].map((i) => <div key={i} className={`flex-1 h-1.5 rounded-full ${i < strength.score ? strength.color : "bg-slate-100"}`} />)}</div>
                  <p className={`text-xs font-bold mt-1 ${strength.text}`}>{strength.label}</p>
                </div>
              )}
              {errors.password && <p className="text-xs text-red-500 mt-1">{errors.password}</p>}
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Confirm password</label>
              <div className="relative"><Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input type={show ? "text" : "password"} value={confirm} onChange={(e) => { setConfirm(e.target.value); setErrors((p) => ({ ...p, confirm: undefined })); }} placeholder="Re-enter your password" className={cls(errors.confirm)} autoComplete="new-password" /></div>
              {errors.confirm && <p className="text-xs text-red-500 mt-1">{errors.confirm}</p>}
            </div>

            {submitError && (
              <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600"><AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />{submitError}</div>
            )}

            <button type="submit" disabled={loading} className="w-full py-3.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-70 text-white font-black rounded-xl text-sm flex items-center justify-center gap-2 transition-colors">
              {loading ? <><Loader2 className="w-4 h-4 animate-spin" />Creating your account…</> : "Create my account"}
            </button>
            <p className="text-xs text-slate-400 text-center">Already have an account? <Link href="/login" className="font-bold text-indigo-600 hover:underline">Sign in</Link></p>
          </form>
        )}
      </motion.div>
    </div>
  );
}

export default function TeacherJoinPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-slate-50"><Loader2 className="w-6 h-6 text-indigo-600 animate-spin" /></div>}>
      <JoinForm />
    </Suspense>
  );
}