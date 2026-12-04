import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore";
import { FirebaseError } from "firebase/app";
import { db } from "./firebase";
import { csvCell, parseCsv } from "./csv";
import { CLASSES } from "./students";

// ─── Types ────────────────────────────────────────────────────────────────────

export type TeacherStatus = "Active" | "On Leave" | "Suspended";

export interface Teacher {
  id: string;
  name: string;
  staffId: string;
  email: string;
  phone: string;
  gender: string;
  qualification: string;
  subjects: string[];
  classes: string[];
  status: TeacherStatus;
  attendanceRate: number | null; // null until the attendance module records data
  joinedAt: Date | null;
  // Teacher-portal access
  hasAccount: boolean; // the teacher has accepted the invite and created a login
  inviteCode: string | null; // set while an invite is waiting to be accepted
  portalAccess: boolean; // admin can switch an existing login off
}

export interface TeacherInput {
  name: string;
  staffId: string;
  email: string;
  phone: string;
  gender: string;
  qualification: string;
  subjects: string[];
  classes: string[];
}

export type TeacherErrors = Partial<Record<keyof TeacherInput, string>>;

export const SUBJECTS = [
  "Mathematics", "English Language", "Physics", "Chemistry", "Biology", "Economics",
  "Geography", "History", "Civic Education", "Agricultural Science", "Computer Science",
  "Further Mathematics", "Literature in English", "Government", "Islamic Studies",
  "Basic Science", "Basic Technology", "Social Studies", "Computer Studies", "Home Economics",
  "Business Studies", "Christian Religious Studies", "Physical & Health Education",
  "Accounting", "Commerce", "French", "Yoruba", "Igbo", "Hausa", "Fine Art", "Music",
];

export const QUALIFICATIONS = ["B.Ed.", "B.Sc. (Ed)", "M.Ed.", "M.Sc.", "PGDE", "NCE", "Ph.D."];

export class TeacherError extends Error {}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const teachersCol = (schoolId: string) => collection(db, "schools", schoolId, "teachers");

/** "GFC/TCH/001" -> "GFC-TCH-001". Used as the document ID so staff IDs are unique. */
export function teacherIdFromStaffId(staffId: string) {
  return staffId.trim().toUpperCase().replace(/[\/\s]+/g, "-");
}

function clean(input: TeacherInput): TeacherInput {
  return {
    name: input.name.trim(),
    staffId: input.staffId.trim(),
    email: input.email.trim().toLowerCase(),
    phone: input.phone.trim(),
    gender: input.gender,
    qualification: input.qualification,
    subjects: [...new Set(input.subjects)],
    classes: [...new Set(input.classes)],
  };
}

export function validateTeacherInput(input: TeacherInput): TeacherErrors {
  const e: TeacherErrors = {};
  if (!input.name.trim()) e.name = "Required";
  if (!input.staffId.trim()) e.staffId = "Required";
  else if (!/[A-Za-z0-9]/.test(input.staffId)) e.staffId = "Enter a valid staff ID";
  if (!input.email.trim()) e.email = "Required";
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) e.email = "Valid email required";
  if (!input.phone.trim()) e.phone = "Required";
  else if (!/^[0-9+\-\s()]{7,20}$/.test(input.phone.trim())) e.phone = "Invalid phone";
  if (!input.gender) e.gender = "Required";
  else if (input.gender !== "Male" && input.gender !== "Female") e.gender = "Must be Male or Female";
  if (!input.qualification) e.qualification = "Required";
  else if (!QUALIFICATIONS.includes(input.qualification)) e.qualification = "Unknown qualification";
  if (input.subjects.length === 0) e.subjects = "Select at least one subject";
  else if (input.subjects.some((s) => !SUBJECTS.includes(s))) e.subjects = "Unknown subject";
  if (input.classes.length === 0) e.classes = "Assign at least one class";
  else if (input.classes.some((c) => !CLASSES.includes(c))) e.classes = "Unknown class";
  return e;
}

function mapFirebaseError(err: unknown): TeacherError {
  if (err instanceof TeacherError) return err;
  if (err instanceof FirebaseError) {
    if (err.code === "permission-denied")
      return new TeacherError("You don't have permission to do that. Check that your school is approved.");
    if (err.code === "unavailable" || err.code === "network-request-failed")
      return new TeacherError("Network error. Check your connection and try again.");
  }
  return new TeacherError("Something went wrong. Please try again.");
}

// ─── Realtime list ────────────────────────────────────────────────────────────

export function subscribeTeachers(
  schoolId: string,
  onData: (teachers: Teacher[]) => void,
  onError: (message: string) => void
): Unsubscribe {
  return onSnapshot(
    teachersCol(schoolId),
    (snap) => {
      const list: Teacher[] = snap.docs.map((d) => {
        const data = d.data({ serverTimestamps: "estimate" });
        return {
          id: d.id,
          name: data.name ?? "",
          staffId: data.staffId ?? "",
          email: data.email ?? "",
          phone: data.phone ?? "",
          gender: data.gender ?? "",
          qualification: data.qualification ?? "",
          subjects: Array.isArray(data.subjects) ? data.subjects : [],
          classes: Array.isArray(data.classes) ? data.classes : [],
          status: (data.status as TeacherStatus) ?? "Active",
          attendanceRate: typeof data.attendanceRate === "number" ? data.attendanceRate : null,
          joinedAt: data.createdAt?.toDate ? data.createdAt.toDate() : null,
          hasAccount: typeof data.authUid === "string" && data.authUid.length > 0,
          inviteCode: typeof data.inviteCode === "string" ? data.inviteCode : null,
          portalAccess: data.portalAccess !== false,
        };
      });
      onData(list);
    },
    (err) => onError(mapFirebaseError(err).message)
  );
}

// ─── Create / update / delete ─────────────────────────────────────────────────

export async function addTeacher(schoolId: string, input: TeacherInput, uid: string) {
  const data = clean(input);
  const ref = doc(teachersCol(schoolId), teacherIdFromStaffId(data.staffId));
  try {
    await runTransaction(db, async (tx) => {
      const existing = await tx.get(ref);
      if (existing.exists()) {
        throw new TeacherError("A teacher with this staff ID already exists.");
      }
      tx.set(ref, {
        ...data,
        status: "Active",
        attendanceRate: null,
        createdAt: serverTimestamp(),
        createdBy: uid,
      });
    });
  } catch (err) {
    throw mapFirebaseError(err);
  }
}

export async function updateTeacher(
  schoolId: string,
  teacherId: string,
  input: Omit<TeacherInput, "staffId">,
  status: TeacherStatus
) {
  const c = clean({ ...input, staffId: "x" });
  try {
    await updateDoc(doc(teachersCol(schoolId), teacherId), {
      name: c.name,
      email: c.email,
      phone: c.phone,
      gender: c.gender,
      qualification: c.qualification,
      subjects: c.subjects,
      classes: c.classes,
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    throw mapFirebaseError(err);
  }
}

export async function deleteTeacher(schoolId: string, teacherId: string) {
  try {
    await deleteDoc(doc(teachersCol(schoolId), teacherId));
  } catch (err) {
    throw mapFirebaseError(err);
  }
}

// ─── CSV import ───────────────────────────────────────────────────────────────

const HEADER_ALIASES: Record<string, keyof TeacherInput> = {
  name: "name", fullname: "name", teachername: "name", teacher: "name",
  staffid: "staffId", staffno: "staffId", staffnumber: "staffId", id: "staffId",
  email: "email", emailaddress: "email",
  phone: "phone", phonenumber: "phone", mobile: "phone",
  gender: "gender", sex: "gender",
  qualification: "qualification",
  subjects: "subjects", subject: "subjects",
  classes: "classes", class: "classes",
};

const REQUIRED_COLUMNS: (keyof TeacherInput)[] = [
  "name", "staffId", "email", "phone", "gender", "qualification", "subjects", "classes",
];

const squash = (v: string) => v.replace(/[\s.()]/g, "").toLowerCase();

const normalizeGender = (v: string) => {
  const k = v.trim().toLowerCase();
  if (k === "m" || k === "male") return "Male";
  if (k === "f" || k === "female") return "Female";
  return v.trim();
};

const normalizeQualification = (v: string) =>
  QUALIFICATIONS.find((q) => squash(q) === squash(v)) ?? v.trim();

/** Multiple values go in one cell separated by ";" or "|" */
function splitList(v: string, allowed: string[]) {
  return v
    .split(/[;|]/)
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => allowed.find((a) => squash(a) === squash(x)) ?? x);
}

export interface ParsedTeacherImport {
  valid: TeacherInput[];
  duplicates: number;
  errors: { line: number; message: string }[];
  fatal?: string;
}

export const MAX_TEACHER_IMPORT_ROWS = 500;

export function parseTeachersCsv(text: string, existingIds: Set<string>): ParsedTeacherImport {
  const result: ParsedTeacherImport = { valid: [], duplicates: 0, errors: [] };
  const rows = parseCsv(text);

  if (rows.length < 2) {
    result.fatal = "The file has no teacher rows. Use the template and add one teacher per row.";
    return result;
  }
  if (rows.length - 1 > MAX_TEACHER_IMPORT_ROWS) {
    result.fatal = `Import up to ${MAX_TEACHER_IMPORT_ROWS.toLocaleString()} teachers at a time.`;
    return result;
  }

  const colIndex: Partial<Record<keyof TeacherInput, number>> = {};
  rows[0].forEach((h, i) => {
    const key = HEADER_ALIASES[h.toLowerCase().replace(/[^a-z0-9]/g, "")];
    if (key && colIndex[key] === undefined) colIndex[key] = i;
  });

  const missing = REQUIRED_COLUMNS.filter((c) => colIndex[c] === undefined);
  if (missing.length) {
    result.fatal = `Missing column(s): ${missing.join(", ")}. Download the template for the correct headers.`;
    return result;
  }

  const get = (row: string[], key: keyof TeacherInput) => {
    const idx = colIndex[key];
    return idx === undefined ? "" : (row[idx] ?? "").trim();
  };

  const seen = new Set<string>();

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    const input: TeacherInput = {
      name: get(row, "name"),
      staffId: get(row, "staffId"),
      email: get(row, "email"),
      phone: get(row, "phone"),
      gender: normalizeGender(get(row, "gender")),
      qualification: normalizeQualification(get(row, "qualification")),
      subjects: splitList(get(row, "subjects"), SUBJECTS),
      classes: splitList(get(row, "classes"), CLASSES),
    };

    const errs = validateTeacherInput(input);
    const errKeys = Object.keys(errs) as (keyof TeacherInput)[];
    if (errKeys.length) {
      result.errors.push({
        line: r + 1,
        message: errKeys.map((k) => `${k}: ${errs[k]}`).join(", "),
      });
      continue;
    }

    const id = teacherIdFromStaffId(input.staffId);
    if (existingIds.has(id) || seen.has(id)) {
      result.duplicates++;
      continue;
    }
    seen.add(id);
    result.valid.push(clean(input));
  }

  return result;
}

/** Small batches: each write makes the security rules look up the admin's profile (20 per batch max). */
export async function importTeachers(
  schoolId: string,
  rows: TeacherInput[],
  uid: string,
  onProgress?: (done: number, total: number) => void
) {
  const CHUNK = 10;
  let done = 0;
  try {
    for (let i = 0; i < rows.length; i += CHUNK) {
      const batch = writeBatch(db);
      for (const input of rows.slice(i, i + CHUNK)) {
        batch.set(doc(teachersCol(schoolId), teacherIdFromStaffId(input.staffId)), {
          ...input,
          status: "Active",
          attendanceRate: null,
          createdAt: serverTimestamp(),
          createdBy: uid,
        });
      }
      await batch.commit();
      done += Math.min(CHUNK, rows.length - i);
      onProgress?.(done, rows.length);
    }
  } catch (err) {
    const e = mapFirebaseError(err);
    throw new TeacherError(
      done > 0 ? `${e.message} (${done} of ${rows.length} were imported before the error.)` : e.message
    );
  }
  return done;
}

// ─── CSV export / template ────────────────────────────────────────────────────

export function teachersToCsv(list: Teacher[]) {
  const header = [
    "Name", "Staff ID", "Email", "Phone", "Gender", "Qualification",
    "Subjects", "Classes", "Status", "Attendance %",
  ];
  const lines = list.map((t) =>
    [
      t.name, t.staffId, t.email, t.phone, t.gender, t.qualification,
      t.subjects.join("; "), t.classes.join("; "), t.status,
      t.attendanceRate === null ? "" : String(t.attendanceRate),
    ]
      .map(csvCell)
      .join(",")
  );
  return [header.map(csvCell).join(","), ...lines].join("\r\n");
}

export const TEACHER_IMPORT_TEMPLATE =
  "name,staffId,email,phone,gender,qualification,subjects,classes\r\n" +
  '"Mr. Emeka Abubakar","GFC/TCH/001","emeka@school.edu.ng","+234 803 111 0001","Male","M.Sc.","Mathematics; Further Mathematics","SS 1A; SS 2A; SS 3A"\r\n';

// ─── Teacher-portal invites ───────────────────────────────────────────────────

function randomCode(length = 10) {
  // No 0/O/1/I so a code read over the phone can't be mistyped
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 32 characters, so the modulo below is unbiased
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

/** Creates (or replaces) the one-time invite code for a teacher who has no login yet. */
export async function createTeacherInvite(schoolId: string, teacherId: string) {
  const code = randomCode();
  try {
    await updateDoc(doc(teachersCol(schoolId), teacherId), { inviteCode: code, invitedAt: serverTimestamp() });
    return code;
  } catch (err) {
    throw mapFirebaseError(err);
  }
}

export async function cancelTeacherInvite(schoolId: string, teacherId: string) {
  try {
    await updateDoc(doc(teachersCol(schoolId), teacherId), { inviteCode: deleteField() });
  } catch (err) {
    throw mapFirebaseError(err);
  }
}

/** Switches an existing teacher login off (or back on) without deleting anything. */
export async function setTeacherPortalAccess(schoolId: string, teacherId: string, allowed: boolean) {
  try {
    await updateDoc(doc(teachersCol(schoolId), teacherId), { portalAccess: allowed });
  } catch (err) {
    throw mapFirebaseError(err);
  }
}

export function teacherInviteLink(origin: string, schoolId: string, teacherId: string, code: string) {
  return `${origin}/teacher/join?s=${encodeURIComponent(schoolId)}&t=${encodeURIComponent(teacherId)}&c=${encodeURIComponent(code)}`;
}