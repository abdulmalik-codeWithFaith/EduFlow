import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp,
  Timestamp,
  updateDoc,
  type DocumentData,
  type Unsubscribe,
} from "firebase/firestore";
import { FirebaseError } from "firebase/app";
import { db } from "./firebase";
import type { Student } from "./students";
import type { Teacher } from "./teachers";

/**
 * Data model: schools/{id}/announcements/{auto}
 *   { title, body, audience, type, pinned, status: "draft" | "published", publishAt, authorName, ... }
 * "Scheduled" is DERIVED: a published announcement whose publishAt is still in the future.
 * Anything reading announcements (now or in a future parent portal) simply shows those with
 * publishAt <= now — no background job is needed to "release" a scheduled post.
 */

export type Audience = "All" | "Students" | "Teachers" | "Parents" | "Students & Parents" | "Teachers & Students";
export type AnnouncementType = "General" | "Exam" | "Event" | "Alert" | "Holiday" | "Academic";
export type AnnouncementStatus = "Published" | "Draft" | "Scheduled";

export const AUDIENCES: Audience[] = ["All", "Students", "Teachers", "Parents", "Students & Parents", "Teachers & Students"];
export const TYPES: AnnouncementType[] = ["General", "Exam", "Event", "Alert", "Holiday", "Academic"];

export const TITLE_MAX = 120;
export const BODY_MAX = 5000;

export interface Announcement {
  id: string;
  title: string;
  body: string;
  audience: Audience;
  type: AnnouncementType;
  pinned: boolean;
  stored: "draft" | "published";
  publishAt: Date | null;
  authorName: string;
  createdAt: Date | null;
}

export class AnnouncementError extends Error {}

export function statusOf(a: Announcement, now: Date): AnnouncementStatus {
  if (a.stored === "draft") return "Draft";
  return a.publishAt && a.publishAt.getTime() > now.getTime() ? "Scheduled" : "Published";
}

// ─── Time formatting ──────────────────────────────────────────────────────────

const timeOf = (d: Date) => d.toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true });

export function formatWhen(d: Date | null, now: Date): string {
  if (!d) return "—";
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOf(now) - startOf(d)) / 86_400_000);
  if (days === 0) return `Today, ${timeOf(d)}`;
  if (days === 1) return `Yesterday, ${timeOf(d)}`;
  if (days > 1 && days < 7) return `${days} days ago`;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function formatScheduled(d: Date | null) {
  return d
    ? `${d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}, ${timeOf(d)}`
    : "—";
}

/** Date -> value for <input type="datetime-local"> in local time */
export function toLocalInput(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

// ─── Firestore ────────────────────────────────────────────────────────────────

const col = (schoolId: string) => collection(db, "schools", schoolId, "announcements");

function mapFirebaseError(err: unknown): AnnouncementError {
  if (err instanceof AnnouncementError) return err;
  if (err instanceof FirebaseError) {
    if (err.code === "permission-denied")
      return new AnnouncementError("You don't have permission to do that. Check that your school is approved.");
    if (err.code === "unavailable" || err.code === "network-request-failed")
      return new AnnouncementError("Network error. Check your connection and try again.");
    if (err.code === "not-found") return new AnnouncementError("That announcement no longer exists.");
  }
  return new AnnouncementError("Something went wrong. Please try again.");
}

export function toAnnouncement(id: string, data: DocumentData): Announcement {
  return {
    id,
    title: data.title ?? "",
    body: data.body ?? "",
    audience: AUDIENCES.includes(data.audience) ? data.audience : "All",
    type: TYPES.includes(data.type) ? data.type : "General",
    pinned: !!data.pinned,
    stored: data.status === "published" ? "published" : "draft",
    publishAt: data.publishAt?.toDate ? data.publishAt.toDate() : null,
    authorName: data.authorName ?? "",
    createdAt: data.createdAt?.toDate ? data.createdAt.toDate() : null,
  };
}

export function subscribeAnnouncements(
  schoolId: string,
  onData: (list: Announcement[]) => void,
  onError: (message: string) => void
): Unsubscribe {
  return onSnapshot(
    col(schoolId),
    (snap) => onData(snap.docs.map((d) => toAnnouncement(d.id, d.data({ serverTimestamps: "estimate" })))),
    (err) => onError(mapFirebaseError(err).message)
  );
}

export interface AnnouncementInput {
  title: string;
  body: string;
  audience: Audience;
  type: AnnouncementType;
  pinned: boolean;
  mode: "draft" | "publish" | "schedule";
  scheduledFor?: Date; // required for "schedule"
  keepPublishAt?: Date | null; // when re-saving an already-live announcement
}

export function validateAnnouncement(i: AnnouncementInput): { title?: string; body?: string; scheduledFor?: string } {
  const e: { title?: string; body?: string; scheduledFor?: string } = {};
  if (!i.title.trim()) e.title = "Title is required";
  else if (i.title.length > TITLE_MAX) e.title = `Keep the title under ${TITLE_MAX} characters`;
  if (!i.body.trim()) e.body = "Announcement body is required";
  else if (i.body.length > BODY_MAX) e.body = `Keep the body under ${BODY_MAX.toLocaleString()} characters`;
  if (i.mode === "schedule") {
    if (!i.scheduledFor || isNaN(i.scheduledFor.getTime())) e.scheduledFor = "Choose a date and time";
    else if (i.scheduledFor.getTime() <= Date.now()) e.scheduledFor = "Pick a time in the future";
  }
  return e;
}

export async function saveAnnouncement(
  schoolId: string,
  input: AnnouncementInput,
  existingId: string | null,
  by: { uid: string; name: string }
) {
  const errs = validateAnnouncement(input);
  if (Object.keys(errs).length) throw new AnnouncementError(Object.values(errs)[0] as string);

  const publishAt =
    input.mode === "draft"
      ? null
      : input.mode === "schedule"
      ? Timestamp.fromDate(input.scheduledFor as Date)
      : input.keepPublishAt
      ? Timestamp.fromDate(input.keepPublishAt)
      : serverTimestamp();

  const fields = {
    title: input.title.trim(),
    body: input.body.trim(),
    audience: input.audience,
    type: input.type,
    pinned: input.pinned,
    status: input.mode === "draft" ? "draft" : "published",
    publishAt,
    updatedAt: serverTimestamp(),
  };

  try {
    if (existingId) await updateDoc(doc(col(schoolId), existingId), fields);
    else await addDoc(col(schoolId), { ...fields, authorUid: by.uid, authorName: by.name, createdAt: serverTimestamp() });
  } catch (err) {
    throw mapFirebaseError(err);
  }
}

export async function setPinned(schoolId: string, id: string, pinned: boolean) {
  try {
    await updateDoc(doc(col(schoolId), id), { pinned, updatedAt: serverTimestamp() });
  } catch (err) {
    throw mapFirebaseError(err);
  }
}

export async function publishNow(schoolId: string, id: string) {
  try {
    await updateDoc(doc(col(schoolId), id), { status: "published", publishAt: serverTimestamp(), updatedAt: serverTimestamp() });
  } catch (err) {
    throw mapFirebaseError(err);
  }
}

export async function deleteAnnouncement(schoolId: string, id: string) {
  try {
    await deleteDoc(doc(col(schoolId), id));
  } catch (err) {
    throw mapFirebaseError(err);
  }
}

// ─── Recipients ───────────────────────────────────────────────────────────────

export interface Recipients {
  teacherCount: number;
  parentCount: number;
  studentCount: number;
  emails: string[];
  phones: string[];
  includesStudents: boolean;
}

/** Who an announcement is for, using real contacts. Students have no contact details of their own. */
export function recipientsFor(audience: Audience, students: Student[], teachers: Teacher[]): Recipients {
  const wantTeachers = audience === "All" || audience === "Teachers" || audience === "Teachers & Students";
  const wantParents = audience === "All" || audience === "Parents" || audience === "Students & Parents";
  const wantStudents = audience === "All" || audience === "Students" || audience === "Students & Parents" || audience === "Teachers & Students";

  const emails = new Set<string>();
  const phones = new Set<string>();

  const activeTeachers = teachers.filter((t) => t.status !== "Suspended");
  if (wantTeachers) {
    for (const t of activeTeachers) {
      if (t.email) emails.add(t.email.toLowerCase());
      if (t.phone) phones.add(t.phone.trim());
    }
  }

  const current = students.filter((s) => s.status !== "Graduated");
  const parentKeys = new Set<string>();
  if (wantParents) {
    for (const s of current) {
      const key = (s.parentPhone || s.parentEmail || s.parentName).trim().toLowerCase();
      if (key) parentKeys.add(key);
      if (s.parentEmail) emails.add(s.parentEmail.toLowerCase());
      if (s.parentPhone) phones.add(s.parentPhone.trim());
    }
  }

  return {
    teacherCount: wantTeachers ? activeTeachers.length : 0,
    parentCount: parentKeys.size,
    studentCount: wantStudents ? current.length : 0,
    emails: [...emails],
    phones: [...phones],
    includesStudents: wantStudents,
  };
}

export function shareText(a: Pick<Announcement, "title" | "body">, schoolName: string) {
  return `📢 *${a.title}*\n\n${a.body}\n\n— ${schoolName}`;
}

/** Notices a teacher should notice first: pinned by the admin, or an Alert / Exam notice. */
export const isUrgentNotice = (a: Pick<Announcement, "pinned" | "type">) =>
  a.pinned || a.type === "Alert" || a.type === "Exam";