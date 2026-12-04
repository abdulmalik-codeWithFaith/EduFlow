import { createUserWithEmailAndPassword, updateProfile } from "firebase/auth";
import { deleteField, doc, serverTimestamp, writeBatch } from "firebase/firestore";
import { FirebaseError } from "firebase/app";
import { auth, db } from "./firebase";

export class JoinError extends Error {
  field?: "email" | "password";
  constructor(message: string, field?: "email" | "password") {
    super(message);
    this.field = field;
  }
}

export interface JoinInput {
  schoolId: string;
  teacherId: string;
  code: string;
  name: string;
  email: string;
  password: string;
}

function mapError(err: unknown): JoinError {
  if (err instanceof FirebaseError) {
    switch (err.code) {
      case "auth/email-already-in-use":
        return new JoinError("This email already has an account. Try signing in instead.", "email");
      case "auth/invalid-email":
        return new JoinError("Enter a valid email address.", "email");
      case "auth/weak-password":
        return new JoinError("Choose a stronger password (at least 8 characters).", "password");
      case "auth/network-request-failed":
      case "unavailable":
        return new JoinError("Network error. Check your connection and try again.");
      case "permission-denied":
        return new JoinError(
          "This invite can't be used. Check that you typed the email your school has on record, and that the link hasn't already been used or replaced."
        );
    }
  }
  return new JoinError("Something went wrong. Please try again.");
}

/**
 * Accepts a teacher invite:
 *   1. creates the login
 *   2. in ONE atomic batch: writes the teacher's profile AND marks the invite as used
 * The security rules check the invite code, that the email matches the teacher's record,
 * and that the invite hasn't been used — so a wrong code or reused link fails and nothing is saved.
 */
export async function joinAsTeacher(input: JoinInput) {
  const email = input.email.trim().toLowerCase();
  const name = input.name.trim();
  if (!input.schoolId || !input.teacherId || !input.code) throw new JoinError("This invite link is incomplete.");
  if (name.length < 2) throw new JoinError("Enter your full name.");

  let cred;
  try {
    cred = await createUserWithEmailAndPassword(auth, email, input.password);
  } catch (err) {
    throw mapError(err);
  }

  const user = cred.user;
  try {
    await updateProfile(user, { displayName: name }).catch(() => {});

    const batch = writeBatch(db);
    batch.set(doc(db, "users", user.uid), {
      uid: user.uid,
      role: "teacher",
      status: "approved",
      schoolId: input.schoolId,
      teacherId: input.teacherId,
      joinCode: input.code,
      name,
      email,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, "schools", input.schoolId, "teachers", input.teacherId), {
      authUid: user.uid,
      claimedAt: serverTimestamp(),
      inviteCode: deleteField(),
    });
    await batch.commit();
  } catch (err) {
    // Roll back the login so the person can try again
    await user.delete().catch(() => {});
    throw mapError(err);
  }
}