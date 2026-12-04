import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore";
import { FirebaseError } from "firebase/app";
import { db } from "./firebase";
import {
  formatWhen,
  isUrgentNotice,
  toAnnouncement,
  type Announcement,
  type AnnouncementType,
  type Audience,
} from "./announcements";

/**
 * Notices a teacher can see = published announcements aimed at teachers.
 * Read/unread and personal pins are stored per teacher at users/{uid}/noticeState/{announcementId},
 * so they follow the teacher across devices and never change the shared announcement.
 */

export class NoticeError extends Error {}

const TEACHER_AUDIENCES: Audience[] = ["All", "Teachers", "Teachers & Students"];

function mapError(err: unknown): NoticeError {
  if (err instanceof FirebaseError && err.code === "permission-denied")
    return new NoticeError("Your school's access rules blocked this. Ask your admin to publish the latest Firestore rules.");
  if (err instanceof FirebaseError && (err.code === "unavailable" || err.code === "network-request-failed"))
    return new NoticeError("Network error. Check your connection and try again.");
  return new NoticeError("Something went wrong. Please try again.");
}

/** One live query per audience (the rules check each audience separately), merged into one list. */
export function subscribeTeacherNotices(
  schoolId: string,
  onData: (list: Announcement[]) => void,
  onError: (message: string) => void
): Unsubscribe {
  const buckets: Record<string, Announcement[]> = {};
  const unsubs = TEACHER_AUDIENCES.map((aud) =>
    onSnapshot(
      query(collection(db, "schools", schoolId, "announcements"), where("status", "==", "published"), where("audience", "==", aud)),
      (snap) => {
        buckets[aud] = snap.docs.map((d) => toAnnouncement(d.id, d.data({ serverTimestamps: "estimate" })));
        if (Object.keys(buckets).length === TEACHER_AUDIENCES.length) onData(Object.values(buckets).flat());
      },
      (err) => onError(mapError(err).message)
    )
  );
  return () => unsubs.forEach((u) => u());
}

export type NoticeState = Record<string, { read: boolean; pinned: boolean }>;

export function subscribeNoticeState(uid: string, onData: (s: NoticeState) => void, onError: (m: string) => void): Unsubscribe {
  return onSnapshot(
    collection(db, "users", uid, "noticeState"),
    (snap) => {
      const state: NoticeState = {};
      snap.docs.forEach((d) => (state[d.id] = { read: d.data().read === true, pinned: d.data().pinned === true }));
      onData(state);
    },
    (err) => onError(mapError(err).message)
  );
}

export async function updateNoticeState(uid: string, announcementId: string, patch: { read?: boolean; pinned?: boolean }) {
  try {
    await setDoc(doc(db, "users", uid, "noticeState", announcementId), { ...patch, updatedAt: serverTimestamp() }, { merge: true });
  } catch (err) {
    throw mapError(err);
  }
}

export async function markNoticesRead(uid: string, ids: string[]) {
  try {
    for (let i = 0; i < ids.length; i += 400) {
      const batch = writeBatch(db);
      for (const id of ids.slice(i, i + 400)) {
        batch.set(doc(db, "users", uid, "noticeState", id), { read: true, updatedAt: serverTimestamp() }, { merge: true });
      }
      await batch.commit();
    }
  } catch (err) {
    throw mapError(err);
  }
}

// ─── Pure: what the page shows ────────────────────────────────────────────────

export interface NoticeView {
  id: string;
  title: string;
  body: string;
  type: AnnouncementType;
  audience: Audience;
  from: string;
  when: string;
  publishAt: Date;
  adminPinned: boolean;
  pinned: boolean; // pinned by the admin OR by this teacher
  read: boolean;
  urgent: boolean;
}

export function buildNoticeList(list: Announcement[], state: NoticeState, now: Date): NoticeView[] {
  return list
    // A scheduled announcement stays hidden until its time comes
    .filter((a) => a.stored === "published" && a.publishAt && a.publishAt.getTime() <= now.getTime())
    .map((a) => {
      const st = state[a.id];
      return {
        id: a.id,
        title: a.title,
        body: a.body,
        type: a.type,
        audience: a.audience,
        from: a.authorName || "Admin",
        when: formatWhen(a.publishAt, now),
        publishAt: a.publishAt as Date,
        adminPinned: a.pinned,
        pinned: a.pinned || st?.pinned === true,
        read: st?.read === true,
        urgent: isUrgentNotice(a),
      };
    })
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.publishAt.getTime() - a.publishAt.getTime());
}