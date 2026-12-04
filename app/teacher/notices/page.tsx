"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { Menu, X, Bell, Search, Pin, PinOff, Clock, AlertTriangle, AlertCircle, Users, Loader2 } from "lucide-react";
import TeacherSidebar from "@/components/TeacherSidebar";
import { useTeacher } from "@/lib/useTeacher";
import { logoutUser } from "@/lib/loginUser";
import { TYPES, type AnnouncementType, type Audience, type Announcement } from "@/lib/announcements";
import {
  NoticeError,
  buildNoticeList,
  markNoticesRead,
  subscribeNoticeState,
  subscribeTeacherNotices,
  updateNoticeState,
  type NoticeState,
  type NoticeView,
} from "@/lib/teacherNotices";

const TYPE_CONFIG: Record<AnnouncementType, { color: string; bg: string }> = {
  General: { color: "text-slate-600", bg: "bg-slate-100" },
  Exam: { color: "text-red-700", bg: "bg-red-50" },
  Event: { color: "text-blue-700", bg: "bg-blue-50" },
  Alert: { color: "text-orange-700", bg: "bg-orange-50" },
  Holiday: { color: "text-emerald-700", bg: "bg-emerald-50" },
  Academic: { color: "text-violet-700", bg: "bg-violet-50" },
};

const AUDIENCE_CONFIG: Partial<Record<Audience, { color: string; bg: string; border: string }>> = {
  All: { color: "text-slate-600", bg: "bg-slate-100", border: "border-slate-200" },
  Teachers: { color: "text-indigo-700", bg: "bg-indigo-50", border: "border-indigo-200" },
  "Teachers & Students": { color: "text-teal-700", bg: "bg-teal-50", border: "border-teal-200" },
};
const audCfg = (a: Audience) => AUDIENCE_CONFIG[a] ?? AUDIENCE_CONFIG.All!;

// ─── Detail drawer ────────────────────────────────────────────────────────────

function NoticeDrawer({ notice, onClose, onTogglePin }: { notice: NoticeView; onClose: () => void; onTogglePin: () => Promise<void> }) {
  const typeCfg = TYPE_CONFIG[notice.type];
  const a = audCfg(notice.audience);
  const [busy, setBusy] = useState(false);

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/60 z-50 flex justify-end" onClick={onClose}>
      <motion.div initial={{ x: 480 }} animate={{ x: 0 }} exit={{ x: 480 }} transition={{ type: "spring", damping: 28, stiffness: 260 }} className="w-full max-w-md bg-white h-full overflow-y-auto shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 bg-white border-b border-slate-100 px-6 py-4 flex items-center justify-between z-10">
          <h2 className="font-black text-slate-900">Notice</h2>
          <button onClick={onClose} className="p-2 rounded-xl hover:bg-slate-100 text-slate-500"><X className="w-5 h-5" /></button>
        </div>

        <div className="px-6 py-5 border-b border-slate-100 bg-gradient-to-br from-slate-50 to-white">
          {notice.urgent && (
            <div className="flex items-center gap-2 px-3 py-2 bg-red-50 border border-red-200 rounded-xl mb-4">
              <AlertTriangle className="w-4 h-4 text-red-500 flex-shrink-0" />
              <p className="text-xs font-bold text-red-700">Important notice</p>
            </div>
          )}
          <div className="flex flex-wrap gap-2 mb-3">
            <span className={`text-xs font-bold px-2.5 py-1 rounded-md ${typeCfg.color} ${typeCfg.bg}`}>{notice.type}</span>
            <span className={`text-xs font-bold px-2.5 py-1 rounded-full border ${a.color} ${a.bg} ${a.border}`}><span className="flex items-center gap-1"><Users className="w-3 h-3" />{notice.audience}</span></span>
            {notice.pinned && <span className="text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-full">📌 {notice.adminPinned ? "Pinned by admin" : "Pinned"}</span>}
          </div>
          <h3 className="font-black text-slate-900 text-lg leading-snug">{notice.title}</h3>
          <p className="text-xs text-slate-400 mt-2">From: <span className="font-semibold text-slate-600">{notice.from}</span> · {notice.when}</p>
        </div>

        <div className="px-6 py-5 border-b border-slate-100">
          <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">{notice.body}</p>
        </div>

        <div className="px-6 py-5">
          {notice.adminPinned ? (
            <p className="text-xs text-slate-400 text-center">This notice is pinned by your school admin.</p>
          ) : (
            <button
              onClick={async () => { setBusy(true); try { await onTogglePin(); } finally { setBusy(false); } }}
              disabled={busy}
              className="w-full flex items-center justify-center gap-2 py-2.5 border-2 border-slate-200 hover:border-amber-300 hover:bg-amber-50 hover:text-amber-700 disabled:opacity-60 text-slate-700 font-bold rounded-xl text-sm transition-all"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : notice.pinned ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
              {notice.pinned ? "Unpin Notice" : "Pin Notice"}
            </button>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}

// ─── Card ─────────────────────────────────────────────────────────────────────

function NoticeCard({ notice, onClick, onTogglePin, delay }: { notice: NoticeView; onClick: () => void; onTogglePin: () => void; delay: number }) {
  const typeCfg = TYPE_CONFIG[notice.type];
  const a = audCfg(notice.audience);

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
      onClick={onClick}
      className={`bg-white rounded-2xl border-2 p-5 shadow-sm hover:shadow-md transition-all cursor-pointer group ${
        notice.pinned ? "border-amber-200 hover:border-amber-300" : notice.urgent && !notice.read ? "border-red-200 hover:border-red-300" : "border-slate-100 hover:border-slate-200"
      } ${!notice.read ? "ring-2 ring-indigo-100" : ""}`}
    >
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="flex flex-wrap gap-2 items-center">
          <span className={`text-xs font-bold px-2 py-0.5 rounded-md ${typeCfg.color} ${typeCfg.bg}`}>{notice.type}</span>
          <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${a.color} ${a.bg} ${a.border} flex items-center gap-1`}><Users className="w-3 h-3" />{notice.audience}</span>
          {notice.pinned && <span className="text-xs font-bold text-amber-600 bg-amber-50 px-2 py-0.5 rounded-md">📌</span>}
          {notice.urgent && <span className="text-xs font-bold text-red-600 bg-red-50 px-2 py-0.5 rounded-md">⚠ Important</span>}
          {!notice.read && <span className="w-2 h-2 rounded-full bg-indigo-500 flex-shrink-0" aria-label="Unread" />}
        </div>
        {!notice.adminPinned && (
          <button onClick={(e) => { e.stopPropagation(); onTogglePin(); }} title={notice.pinned ? "Unpin" : "Pin"} className="p-1.5 rounded-lg hover:bg-amber-50 text-slate-300 hover:text-amber-500 transition-colors md:opacity-0 md:group-hover:opacity-100 flex-shrink-0">
            {notice.pinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
          </button>
        )}
      </div>

      <h3 className={`font-black text-base leading-snug mb-2 ${!notice.read ? "text-slate-900" : "text-slate-700"}`}>{notice.title}</h3>
      <p className="text-sm text-slate-500 leading-relaxed line-clamp-2 mb-3">{notice.body}</p>

      <div className="flex items-center justify-between text-xs text-slate-400 gap-2">
        <span className="font-medium truncate">{notice.from}</span>
        <span className="flex items-center gap-1 flex-shrink-0"><Clock className="w-3 h-3" />{notice.when}</span>
      </div>
    </motion.div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function TeacherNoticesPage() {
  const router = useRouter();
  const { loading: authLoading, teacher, school } = useTeacher();
  const schoolId = school?.id;
  const uid = teacher?.uid;

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [list, setList] = useState<Announcement[] | null>(null);
  const [state, setState] = useState<NoticeState>({});
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState<AnnouncementType | "All">("All");
  const [filterRead, setFilterRead] = useState<"all" | "unread" | "read">("all");

  // So a scheduled notice appears the moment its time comes
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!schoolId || !uid) return;
    const u1 = subscribeTeacherNotices(schoolId, (l) => { setList(l); setError(null); }, setError);
    const u2 = subscribeNoticeState(uid, setState, setError);
    return () => { u1(); u2(); };
  }, [schoolId, uid]);

  const notices = useMemo(() => (list ? buildNoticeList(list, state, now) : []), [list, state, now]);
  const unreadCount = notices.filter((n) => !n.read).length;
  const viewing = notices.find((n) => n.id === viewingId) ?? null;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notices.filter((n) => {
      if (q && !n.title.toLowerCase().includes(q) && !n.body.toLowerCase().includes(q)) return false;
      if (filterType !== "All" && n.type !== filterType) return false;
      if (filterRead === "unread" && n.read) return false;
      if (filterRead === "read" && !n.read) return false;
      return true;
    });
  }, [notices, search, filterType, filterRead]);

  const guard = async (fn: () => Promise<void>) => {
    try { await fn(); } catch (err) { setError(err instanceof NoticeError ? err.message : "Something went wrong."); }
  };

  const open = (n: NoticeView) => {
    setViewingId(n.id);
    if (!n.read && uid) void guard(() => updateNoticeState(uid, n.id, { read: true }));
  };
  const togglePin = (n: NoticeView) => (uid ? guard(() => updateNoticeState(uid, n.id, { pinned: !n.pinned })) : Promise.resolve());
  const readAll = () => uid && guard(() => markNoticesRead(uid, notices.filter((n) => !n.read).map((n) => n.id)));

  const handleLogout = async () => {
    await logoutUser().catch(() => {});
    router.replace("/login");
  };

  if (authLoading || !teacher || !school) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 gap-3">
        <Loader2 className="w-7 h-7 text-indigo-600 animate-spin" />
        <p className="text-sm text-slate-500 font-medium">Loading…</p>
      </div>
    );
  }

  const subjectsLabel = teacher.subjects.length ? teacher.subjects.slice(0, 2).join(", ") + (teacher.subjects.length > 2 ? ` +${teacher.subjects.length - 2}` : "") : "No subjects yet";
  const sidebarProps = { teacherName: teacher.name, subjectsLabel, schoolName: school.name, onLogout: handleLogout };
  const loading = list === null && !error;

  return (
    <div className="flex h-screen bg-slate-50 overflow-hidden">
      <div className="hidden lg:flex flex-shrink-0"><TeacherSidebar {...sidebarProps} /></div>
      <AnimatePresence>
        {sidebarOpen && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSidebarOpen(false)} className="fixed inset-0 bg-black/60 z-40 lg:hidden" />
            <motion.div initial={{ x: -260 }} animate={{ x: 0 }} exit={{ x: -260 }} transition={{ type: "spring", damping: 28, stiffness: 260 }} className="fixed left-0 top-0 bottom-0 w-64 z-50 lg:hidden">
              <TeacherSidebar mobile onClose={() => setSidebarOpen(false)} {...sidebarProps} />
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <div className="flex-1 flex flex-col overflow-hidden">
        <header className="flex items-center justify-between px-6 py-4 bg-white border-b border-slate-100 gap-4 flex-shrink-0">
          <div className="flex items-center gap-4">
            <button onClick={() => setSidebarOpen(true)} className="lg:hidden p-2 text-slate-500 rounded-lg hover:bg-slate-100"><Menu className="w-5 h-5" /></button>
            <div>
              <h1 className="text-lg font-black text-slate-900">Notices &amp; Announcements</h1>
              <p className="text-xs text-slate-400 mt-0.5">
                {loading ? "Loading…" : unreadCount > 0 ? <span className="text-indigo-600 font-bold">{unreadCount} unread</span> : "All caught up"} · From school administration
              </p>
            </div>
          </div>
          {unreadCount > 0 && (
            <button onClick={readAll} className="text-xs font-bold text-slate-500 hover:text-slate-800 border border-slate-200 px-3 py-1.5 rounded-lg hover:bg-slate-50 transition-all">Mark all read</button>
          )}
        </header>

        <main className="flex-1 overflow-y-auto px-4 md:px-6 py-6 space-y-5">
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
              <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" /><span className="flex-1">{error}</span><button onClick={() => setError(null)}><X className="w-4 h-4" /></button>
            </div>
          )}

          <div className="grid grid-cols-3 gap-3">
            {[
              { label: "Total Notices", value: notices.length, color: "text-slate-700 bg-white border-slate-100" },
              { label: "Unread", value: unreadCount, color: "text-indigo-700 bg-indigo-50 border-indigo-100" },
              { label: "Pinned", value: notices.filter((n) => n.pinned).length, color: "text-amber-700 bg-amber-50 border-amber-100" },
            ].map((s, i) => (
              <motion.div key={s.label} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.07 }} className={`border rounded-2xl p-4 text-center shadow-sm ${s.color}`}>
                <p className="text-2xl font-black">{loading ? "…" : s.value}</p>
                <p className="text-xs font-bold mt-0.5 opacity-70">{s.label}</p>
              </motion.div>
            ))}
          </div>

          <div className="bg-white border border-slate-100 rounded-2xl p-4 shadow-sm space-y-3">
            <div className="flex items-center gap-2.5 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
              <Search className="w-4 h-4 text-slate-400 flex-shrink-0" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search notices…" className="text-sm bg-transparent outline-none text-slate-700 placeholder:text-slate-400 w-full" />
              {search && <button onClick={() => setSearch("")}><X className="w-4 h-4 text-slate-400" /></button>}
            </div>
            <div className="flex flex-wrap gap-2">
              <div className="flex gap-1 bg-slate-100 p-1 rounded-xl">
                {(["all", "unread", "read"] as const).map((f) => (
                  <button key={f} onClick={() => setFilterRead(f)} className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize transition-all ${filterRead === f ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}>{f}</button>
                ))}
              </div>
              <button onClick={() => setFilterType("All")} className={`px-3 py-1.5 rounded-xl text-xs font-bold border-2 transition-all ${filterType === "All" ? "border-slate-800 bg-slate-800 text-white" : "border-slate-200 text-slate-500"}`}>All Types</button>
              {TYPES.map((t) => {
                const cfg = TYPE_CONFIG[t];
                return (
                  <button key={t} onClick={() => setFilterType(t)} className={`px-3 py-1.5 rounded-xl text-xs font-bold border-2 transition-all ${filterType === t ? `border-current ${cfg.bg} ${cfg.color}` : "border-slate-200 text-slate-500 hover:border-slate-300"}`}>{t}</button>
                );
              })}
            </div>
          </div>

          {loading ? (
            <div className="bg-white border border-slate-100 rounded-2xl py-20 flex flex-col items-center gap-3 shadow-sm"><Loader2 className="w-6 h-6 text-indigo-600 animate-spin" /><p className="text-sm text-slate-500">Loading notices…</p></div>
          ) : notices.length === 0 ? (
            <div className="py-20 text-center bg-white border border-slate-100 rounded-2xl">
              <Bell className="w-12 h-12 text-slate-200 mx-auto mb-3" />
              <p className="font-bold text-slate-500">No notices yet</p>
              <p className="text-sm text-slate-400 mt-1">Announcements from your school admin will appear here.</p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-20 text-center bg-white border border-slate-100 rounded-2xl">
              <Bell className="w-12 h-12 text-slate-200 mx-auto mb-3" />
              <p className="font-bold text-slate-500">No notices match</p>
              <p className="text-sm text-slate-400 mt-1">Try a different search or filter</p>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 gap-4">
              {filtered.map((n, i) => (
                <NoticeCard key={n.id} notice={n} delay={Math.min(i, 10) * 0.04} onClick={() => open(n)} onTogglePin={() => togglePin(n)} />
              ))}
            </div>
          )}
        </main>
      </div>

      <AnimatePresence>
        {viewing && <NoticeDrawer notice={viewing} onClose={() => setViewingId(null)} onTogglePin={() => togglePin(viewing)} />}
      </AnimatePresence>
    </div>
  );
}