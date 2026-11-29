import {
  collection,
  deleteDoc,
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

// ─── Types ────────────────────────────────────────────────────────────────────

export type StudentStatus = "Active" | "Suspended" | "Graduated";
export type FeeStatus = "Paid" | "Partial" | "Unpaid";

export interface Student {
  id: string;
  name: string;
  admissionNo: string;
  class: string;
  gender: string;
  parentName: string;
  parentPhone: string;
  parentEmail: string;
  address: string;
  status: StudentStatus;
  feeStatus: FeeStatus;
  attendanceRate: number | null; // null until the attendance module records data
  enrolledAt: Date | null;
}

export interface StudentInput {
  name: string;
  admissionNo: string;
  class: string;
  gender: string;
  parentName: string;
  parentPhone: string;
  parentEmail: string;
  address: string;
}

export type StudentErrors = Partial<Record<keyof StudentInput, string>>;

export const CLASSES = [
  "JSS 1A", "JSS 1B", "JSS 1C", "JSS 2A", "JSS 2B", "JSS 2C", "JSS 3A", "JSS 3B",
  "SS 1A", "SS 1B", "SS 2A", "SS 2B", "SS 3A", "SS 3B",
];

export class StudentError extends Error {}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const studentsCol = (schoolId: string) => collection(db, "schools", schoolId, "students");

/** "GFC/2024/001" -> "GFC-2024-001". Used as the document ID so admission numbers are unique. */
export function studentIdFromAdmissionNo(admissionNo: string) {
  return admissionNo.trim().toUpperCase().replace(/[\/\s]+/g, "-");
}

function clean(input: StudentInput): StudentInput {
  return {
    name: input.name.trim(),
    admissionNo: input.admissionNo.trim(),
    class: input.class,
    gender: input.gender,
    parentName: input.parentName.trim(),
    parentPhone: input.parentPhone.trim(),
    parentEmail: input.parentEmail.trim().toLowerCase(),
    address: input.address.trim(),
  };
}

export function validateStudentInput(input: StudentInput): StudentErrors {
  const e: StudentErrors = {};
  if (!input.name.trim()) e.name = "Required";
  if (!input.admissionNo.trim()) e.admissionNo = "Required";
  else if (!/[A-Za-z0-9]/.test(input.admissionNo)) e.admissionNo = "Enter a valid admission number";
  if (!input.class) e.class = "Required";
  else if (!CLASSES.includes(input.class)) e.class = "Unknown class";
  if (!input.gender) e.gender = "Required";
  else if (input.gender !== "Male" && input.gender !== "Female") e.gender = "Must be Male or Female";
  if (!input.parentName.trim()) e.parentName = "Required";
  if (!input.parentPhone.trim()) e.parentPhone = "Required";
  else if (!/^[0-9+\-\s()]{7,20}$/.test(input.parentPhone.trim())) e.parentPhone = "Invalid phone";
  if (input.parentEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.parentEmail.trim()))
    e.parentEmail = "Invalid email";
  return e;
}

function mapFirebaseError(err: unknown): StudentError {
  if (err instanceof StudentError) return err;
  if (err instanceof FirebaseError) {
    if (err.code === "permission-denied")
      return new StudentError("You don't have permission to do that. Check that your school is approved.");
    if (err.code === "unavailable" || err.code === "network-request-failed")
      return new StudentError("Network error. Check your connection and try again.");
  }
  return new StudentError("Something went wrong. Please try again.");
}

// ─── Realtime list ────────────────────────────────────────────────────────────

export function subscribeStudents(
  schoolId: string,
  onData: (students: Student[]) => void,
  onError: (message: string) => void
): Unsubscribe {
  return onSnapshot(
    studentsCol(schoolId),
    (snap) => {
      const list: Student[] = snap.docs.map((d) => {
        const data = d.data({ serverTimestamps: "estimate" });
        return {
          id: d.id,
          name: data.name ?? "",
          admissionNo: data.admissionNo ?? "",
          class: data.class ?? "",
          gender: data.gender ?? "",
          parentName: data.parentName ?? "",
          parentPhone: data.parentPhone ?? "",
          parentEmail: data.parentEmail ?? "",
          address: data.address ?? "",
          status: (data.status as StudentStatus) ?? "Active",
          feeStatus: (data.feeStatus as FeeStatus) ?? "Unpaid",
          attendanceRate: typeof data.attendanceRate === "number" ? data.attendanceRate : null,
          enrolledAt: data.createdAt?.toDate ? data.createdAt.toDate() : null,
        };
      });
      onData(list);
    },
    (err) => onError(mapFirebaseError(err).message)
  );
}

// ─── Create / update / delete ─────────────────────────────────────────────────

export async function addStudent(schoolId: string, input: StudentInput, uid: string) {
  const data = clean(input);
  const ref = doc(studentsCol(schoolId), studentIdFromAdmissionNo(data.admissionNo));
  try {
    await runTransaction(db, async (tx) => {
      const existing = await tx.get(ref);
      if (existing.exists()) {
        throw new StudentError("A student with this admission number already exists.");
      }
      tx.set(ref, {
        ...data,
        status: "Active",
        feeStatus: "Unpaid",
        attendanceRate: null,
        createdAt: serverTimestamp(),
        createdBy: uid,
      });
    });
  } catch (err) {
    throw mapFirebaseError(err);
  }
}

export async function updateStudent(
  schoolId: string,
  studentId: string,
  input: Omit<StudentInput, "admissionNo">,
  status: StudentStatus
) {
  const c = clean({ ...input, admissionNo: "x" });
  try {
    await updateDoc(doc(studentsCol(schoolId), studentId), {
      name: c.name,
      class: c.class,
      gender: c.gender,
      parentName: c.parentName,
      parentPhone: c.parentPhone,
      parentEmail: c.parentEmail,
      address: c.address,
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    throw mapFirebaseError(err);
  }
}

export async function deleteStudent(schoolId: string, studentId: string) {
  try {
    await deleteDoc(doc(studentsCol(schoolId), studentId));
  } catch (err) {
    throw mapFirebaseError(err);
  }
}

// ─── CSV ──────────────────────────────────────────────────────────────────────

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const s = text.replace(/^\uFEFF/, "");

  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inQuotes) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.some((v) => v.trim() !== "")) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((v) => v.trim() !== "")) rows.push(row);
  return rows;
}

const HEADER_ALIASES: Record<string, keyof StudentInput> = {
  name: "name", fullname: "name", studentname: "name", student: "name",
  admissionno: "admissionNo", admissionnumber: "admissionNo", admno: "admissionNo", admission: "admissionNo",
  class: "class", classname: "class",
  gender: "gender", sex: "gender",
  parentname: "parentName", guardianname: "parentName", parent: "parentName", guardian: "parentName",
  parentphone: "parentPhone", guardianphone: "parentPhone", phone: "parentPhone",
  parentemail: "parentEmail", guardianemail: "parentEmail", email: "parentEmail",
  address: "address",
};

const REQUIRED_COLUMNS: (keyof StudentInput)[] = [
  "name", "admissionNo", "class", "gender", "parentName", "parentPhone",
];

const normalizeClass = (v: string) => {
  const key = v.replace(/\s/g, "").toUpperCase();
  return CLASSES.find((c) => c.replace(/\s/g, "").toUpperCase() === key) ?? v.trim();
};

const normalizeGender = (v: string) => {
  const k = v.trim().toLowerCase();
  if (k === "m" || k === "male") return "Male";
  if (k === "f" || k === "female") return "Female";
  return v.trim();
};

export interface ParsedImport {
  valid: StudentInput[];
  duplicates: number;
  errors: { line: number; message: string }[];
  fatal?: string;
}

export const MAX_IMPORT_ROWS = 1000;

export function parseStudentsCsv(text: string, existingIds: Set<string>): ParsedImport {
  const result: ParsedImport = { valid: [], duplicates: 0, errors: [] };
  const rows = parseCsv(text);

  if (rows.length < 2) {
    result.fatal = "The file has no student rows. Use the template and add one student per row.";
    return result;
  }
  if (rows.length - 1 > MAX_IMPORT_ROWS) {
    result.fatal = `Import up to ${MAX_IMPORT_ROWS.toLocaleString()} students at a time.`;
    return result;
  }

  const colIndex: Partial<Record<keyof StudentInput, number>> = {};
  rows[0].forEach((h, i) => {
    const key = HEADER_ALIASES[h.toLowerCase().replace(/[^a-z0-9]/g, "")];
    if (key && colIndex[key] === undefined) colIndex[key] = i;
  });

  const missing = REQUIRED_COLUMNS.filter((c) => colIndex[c] === undefined);
  if (missing.length) {
    result.fatal = `Missing column(s): ${missing.join(", ")}. Download the template for the correct headers.`;
    return result;
  }

  const get = (row: string[], key: keyof StudentInput) => {
    const idx = colIndex[key];
    return idx === undefined ? "" : (row[idx] ?? "").trim();
  };

  const seen = new Set<string>();

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    const input: StudentInput = {
      name: get(row, "name"),
      admissionNo: get(row, "admissionNo"),
      class: normalizeClass(get(row, "class")),
      gender: normalizeGender(get(row, "gender")),
      parentName: get(row, "parentName"),
      parentPhone: get(row, "parentPhone"),
      parentEmail: get(row, "parentEmail"),
      address: get(row, "address"),
    };

    const errs = validateStudentInput(input);
    const errKeys = Object.keys(errs) as (keyof StudentInput)[];
    if (errKeys.length) {
      result.errors.push({
        line: r + 1,
        message: errKeys.map((k) => `${k}: ${errs[k]}`).join(", "),
      });
      continue;
    }

    const id = studentIdFromAdmissionNo(input.admissionNo);
    if (existingIds.has(id) || seen.has(id)) {
      result.duplicates++;
      continue;
    }
    seen.add(id);
    result.valid.push(clean(input));
  }

  return result;
}

/**
 * Writes in small batches. Each write makes your security rules read the admin's
 * profile, and Firestore limits that to 20 lookups per batch, so we stay well under.
 */
export async function importStudents(
  schoolId: string,
  rows: StudentInput[],
  uid: string,
  onProgress?: (done: number, total: number) => void
) {
  const CHUNK = 10;
  let done = 0;
  try {
    for (let i = 0; i < rows.length; i += CHUNK) {
      const batch = writeBatch(db);
      for (const input of rows.slice(i, i + CHUNK)) {
        batch.set(doc(studentsCol(schoolId), studentIdFromAdmissionNo(input.admissionNo)), {
          ...input,
          status: "Active",
          feeStatus: "Unpaid",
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
    throw new StudentError(
      done > 0 ? `${e.message} (${done} of ${rows.length} were imported before the error.)` : e.message
    );
  }
  return done;
}

const csvCell = (v: string) => {
  // Neutralise spreadsheet formulas, then quote
  const safe = /^[=@]/.test(v) ? `'${v}` : v;
  return `"${safe.replace(/"/g, '""')}"`;
};

export function studentsToCsv(list: Student[]) {
  const header = [
    "Name", "Admission No", "Class", "Gender", "Parent Name", "Parent Phone",
    "Parent Email", "Address", "Status", "Fee Status", "Attendance %",
  ];
  const lines = list.map((s) =>
    [
      s.name, s.admissionNo, s.class, s.gender, s.parentName, s.parentPhone,
      s.parentEmail, s.address, s.status, s.feeStatus,
      s.attendanceRate === null ? "" : String(s.attendanceRate),
    ]
      .map(csvCell)
      .join(",")
  );
  return [header.map(csvCell).join(","), ...lines].join("\r\n");
}

export const IMPORT_TEMPLATE =
  "name,admissionNo,class,gender,parentName,parentPhone,parentEmail,address\r\n" +
  '"Amara Okafor","GFC/2026/001","SS 2A","Female","Mrs. Ngozi Okafor","+234 803 111 2222","ngozi@example.com","14 Broad Street, Lagos"\r\n';

export function downloadCsv(filename: string, content: string) {
  const blob = new Blob(["\uFEFF" + content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}