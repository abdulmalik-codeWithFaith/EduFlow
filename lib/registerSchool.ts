import {
  createUserWithEmailAndPassword,
  updateProfile,
  sendEmailVerification,
  signOut,
} from "firebase/auth";
import { collection, doc, serverTimestamp, writeBatch } from "firebase/firestore";
import { FirebaseError } from "firebase/app";
import { auth, db } from "./firebase";

export interface RegisterSchoolInput {
  schoolName: string;
  schoolEmail: string;
  schoolPhone: string;
  address: string;
  schoolType: string;
  adminName: string;
  adminEmail: string;
  password: string;
}

export class RegisterError extends Error {
  field?: "adminEmail" | "password";
  constructor(message: string, field?: "adminEmail" | "password") {
    super(message);
    this.field = field;
  }
}

function mapAuthError(err: unknown): RegisterError {
  if (err instanceof FirebaseError) {
    switch (err.code) {
      case "auth/email-already-in-use":
        return new RegisterError("This email is already registered. Try signing in.", "adminEmail");
      case "auth/invalid-email":
        return new RegisterError("Enter a valid email address.", "adminEmail");
      case "auth/weak-password":
        return new RegisterError("Password is too weak. Use at least 8 characters.", "password");
      case "auth/network-request-failed":
        return new RegisterError("Network error. Check your connection and try again.");
      case "auth/too-many-requests":
        return new RegisterError("Too many attempts. Please wait a moment and try again.");
      case "permission-denied":
        return new RegisterError("Registration was blocked by security rules. Contact support.");
    }
  }
  return new RegisterError("Something went wrong. Please try again.");
}

/**
 * 1. Create the Auth user
 * 2. Write school + admin profile in ONE atomic batch (status: "pending")
 * 3. Send verification email
 * 4. Sign out (account stays unusable until you approve the school)
 *
 * If step 2 fails, the Auth user is deleted so no orphan account is left behind.
 */
export async function registerSchool(input: RegisterSchoolInput): Promise<{ schoolId: string }> {
  const email = input.adminEmail.trim().toLowerCase();

  let cred;
  try {
    cred = await createUserWithEmailAndPassword(auth, email, input.password);
  } catch (err) {
    throw mapAuthError(err);
  }

  const user = cred.user;

  try {
    await updateProfile(user, { displayName: input.adminName.trim() });

    const schoolRef = doc(collection(db, "schools"));
    const userRef = doc(db, "users", user.uid);
    const batch = writeBatch(db);

    batch.set(schoolRef, {
      name: input.schoolName.trim(),
      email: input.schoolEmail.trim().toLowerCase(),
      phone: input.schoolPhone.trim(),
      address: input.address.trim(),
      type: input.schoolType,
      ownerUid: user.uid,
      status: "pending", // pending | approved | rejected | suspended
      createdAt: serverTimestamp(),
    });

    batch.set(userRef, {
      uid: user.uid,
      name: input.adminName.trim(),
      email,
      role: "schoolAdmin",
      schoolId: schoolRef.id,
      status: "pending",
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    // Non-critical: don't fail registration if the email is delayed
    await sendEmailVerification(user).catch(() => {});
    await signOut(auth);

    return { schoolId: schoolRef.id };
  } catch (err) {
    // Roll back the Auth user so the person can retry with the same email
    await user.delete().catch(() => {});
    throw mapAuthError(err);
  }
}