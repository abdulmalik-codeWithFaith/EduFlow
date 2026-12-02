import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  updatePassword,
  updateProfile,
} from "firebase/auth";
import { collection, doc, getCountFromServer, serverTimestamp, updateDoc } from "firebase/firestore";
import { FirebaseError } from "firebase/app";
import { auth, db } from "./firebase";

export class SettingsError extends Error {}

/** Same list the registration form uses */
export const SCHOOL_TYPES = [
  "Nursery & Primary School",
  "Secondary School",
  "Nursery, Primary & Secondary",
  "Tertiary Institution",
  "Vocational School",
  "Islamic School",
  "International School",
];

const PHONE = /^[0-9+\-\s()]{7,20}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function mapError(err: unknown): SettingsError {
  if (err instanceof SettingsError) return err;
  if (err instanceof FirebaseError) {
    switch (err.code) {
      case "auth/wrong-password":
      case "auth/invalid-credential":
        return new SettingsError("Your current password is incorrect.");
      case "auth/weak-password":
        return new SettingsError("That password is too weak. Use at least 8 characters.");
      case "auth/too-many-requests":
        return new SettingsError("Too many attempts. Please wait a few minutes and try again.");
      case "auth/network-request-failed":
      case "unavailable":
        return new SettingsError("Network error. Check your connection and try again.");
      case "auth/requires-recent-login":
        return new SettingsError("For your security, please sign out, sign back in, and try again.");
      case "permission-denied":
        return new SettingsError("You don't have permission to change this.");
    }
  }
  return new SettingsError("Something went wrong. Please try again.");
}

// ─── Admin profile ────────────────────────────────────────────────────────────

export interface ProfileInput {
  name: string;
  title: string;
  phone: string;
  bio: string;
}
export type ProfileErrors = Partial<Record<keyof ProfileInput, string>>;

export function validateProfile(i: ProfileInput): ProfileErrors {
  const e: ProfileErrors = {};
  if (i.name.trim().length < 2) e.name = "Enter your full name";
  else if (i.name.trim().length > 80) e.name = "Keep your name under 80 characters";
  if (i.title.length > 60) e.title = "Keep this under 60 characters";
  if (i.phone.trim() && !PHONE.test(i.phone.trim())) e.phone = "Enter a valid phone number";
  if (i.bio.length > 300) e.bio = "Keep your bio under 300 characters";
  return e;
}

export async function saveProfile(uid: string, input: ProfileInput) {
  const errs = validateProfile(input);
  if (Object.keys(errs).length) throw new SettingsError(Object.values(errs)[0] as string);
  const user = auth.currentUser;
  if (!user || user.uid !== uid) throw new SettingsError("You're not signed in.");
  try {
    await updateProfile(user, { displayName: input.name.trim() });
    await updateDoc(doc(db, "users", uid), {
      name: input.name.trim(),
      title: input.title.trim(),
      phone: input.phone.trim(),
      bio: input.bio.trim(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    throw mapError(err);
  }
}

// ─── School profile ───────────────────────────────────────────────────────────

export interface SchoolInput {
  name: string;
  type: string;
  email: string;
  phone: string;
  address: string;
  motto: string;
  foundedYear: string;
  accreditationNo: string;
}
export type SchoolErrors = Partial<Record<keyof SchoolInput, string>>;

export function validateSchool(i: SchoolInput): SchoolErrors {
  const e: SchoolErrors = {};
  if (!i.name.trim()) e.name = "School name is required";
  else if (i.name.trim().length > 100) e.name = "Keep the name under 100 characters";
  if (!SCHOOL_TYPES.includes(i.type)) e.type = "Choose a school type";
  if (!i.email.trim()) e.email = "School email is required";
  else if (!EMAIL.test(i.email.trim())) e.email = "Enter a valid email";
  if (!i.phone.trim()) e.phone = "Phone number is required";
  else if (!PHONE.test(i.phone.trim())) e.phone = "Enter a valid phone number";
  if (!i.address.trim()) e.address = "Address is required";
  if (i.motto.length > 100) e.motto = "Keep the motto under 100 characters";
  if (i.foundedYear.trim()) {
    const y = Number(i.foundedYear);
    if (!/^\d{4}$/.test(i.foundedYear.trim()) || y < 1800 || y > new Date().getFullYear())
      e.foundedYear = "Enter a 4-digit year";
  }
  if (i.accreditationNo.length > 60) e.accreditationNo = "Keep this under 60 characters";
  return e;
}

export async function saveSchool(schoolId: string, input: SchoolInput) {
  const errs = validateSchool(input);
  if (Object.keys(errs).length) throw new SettingsError(Object.values(errs)[0] as string);
  try {
    await updateDoc(doc(db, "schools", schoolId), {
      name: input.name.trim(),
      type: input.type,
      email: input.email.trim().toLowerCase(),
      phone: input.phone.trim(),
      address: input.address.trim(),
      motto: input.motto.trim(),
      foundedYear: input.foundedYear.trim(),
      accreditationNo: input.accreditationNo.trim(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    throw mapError(err);
  }
}

// ─── Security ─────────────────────────────────────────────────────────────────

export function passwordStrength(pwd: string) {
  const score = [pwd.length >= 8, /[A-Z]/.test(pwd), /[0-9]/.test(pwd), /[^A-Za-z0-9]/.test(pwd)].filter(Boolean).length;
  const map = [
    { label: "Too weak", color: "bg-red-400", text: "text-red-600" },
    { label: "Weak", color: "bg-red-400", text: "text-red-600" },
    { label: "Fair", color: "bg-amber-400", text: "text-amber-600" },
    { label: "Good", color: "bg-blue-400", text: "text-blue-600" },
    { label: "Strong", color: "bg-emerald-500", text: "text-emerald-600" },
  ];
  return { score, ...map[score] };
}

export function validatePasswordChange(current: string, next: string, confirm: string) {
  const e: { current?: string; next?: string; confirm?: string } = {};
  if (!current) e.current = "Enter your current password";
  if (next.length < 8) e.next = "Use at least 8 characters";
  else if (next === current) e.next = "Choose a different password from your current one";
  if (confirm !== next) e.confirm = "Passwords do not match";
  return e;
}

/** Re-checks the current password first, which Firebase requires before a password change. */
export async function changePassword(current: string, next: string) {
  const user = auth.currentUser;
  if (!user || !user.email) throw new SettingsError("You're not signed in.");
  const errs = validatePasswordChange(current, next, next);
  if (errs.current || errs.next) throw new SettingsError((errs.current ?? errs.next) as string);
  try {
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, current));
    await updatePassword(user, next);
  } catch (err) {
    throw mapError(err);
  }
}

export async function sendMyResetEmail() {
  const email = auth.currentUser?.email;
  if (!email) throw new SettingsError("You're not signed in.");
  try {
    await sendPasswordResetEmail(auth, email);
    return email;
  } catch (err) {
    throw mapError(err);
  }
}

// ─── Usage ────────────────────────────────────────────────────────────────────

export async function getUsage(schoolId: string) {
  const count = async (name: string) =>
    (await getCountFromServer(collection(db, "schools", schoolId, name))).data().count;
  try {
    const [students, teachers] = await Promise.all([count("students"), count("teachers")]);
    return { students, teachers };
  } catch (err) {
    throw mapError(err);
  }
}