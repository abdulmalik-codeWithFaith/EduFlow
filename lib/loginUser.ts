import {
  signInWithEmailAndPassword,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  sendEmailVerification,
  signOut,
} from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { FirebaseError } from "firebase/app";
import { auth, db } from "./firebase";

export type Role = "superAdmin" | "schoolAdmin" | "teacher" | "parent";

// Change these paths to match your real dashboard routes
export const ROLE_HOME: Record<Role, string> = {
  superAdmin: "/super-admin",
  schoolAdmin: "/dashboard",
  teacher: "/teacher",
  parent: "/parent",
};

export class LoginError extends Error {
  code: "unverified" | "general";
  constructor(message: string, code: "unverified" | "general" = "general") {
    super(message);
    this.code = code;
  }
}

function mapAuthError(err: unknown): LoginError {
  if (err instanceof LoginError) return err;
  if (err instanceof FirebaseError) {
    switch (err.code) {
      case "auth/invalid-credential":
      case "auth/user-not-found":
      case "auth/wrong-password":
      case "auth/invalid-email":
        return new LoginError("Incorrect email or password.");
      case "auth/user-disabled":
        return new LoginError("This account has been disabled. Contact support.");
      case "auth/too-many-requests":
        return new LoginError("Too many attempts. Please wait a few minutes and try again.");
      case "auth/network-request-failed":
        return new LoginError("Network error. Check your connection and try again.");
      case "permission-denied":
        return new LoginError("Could not load your profile (permission denied). Contact support.");
    }
  }
  return new LoginError("Something went wrong. Please try again.");
}

async function fail(message: string, code: "unverified" | "general" = "general"): Promise<never> {
  await signOut(auth).catch(() => {});
  throw new LoginError(message, code);
}

/**
 * Signs in, then checks:
 *  - profile exists in users/{uid}
 *  - email verified (skipped for superAdmin)
 *  - status === "approved"
 * Returns the role and the route to redirect to.
 */
export async function loginUser(
  emailInput: string,
  password: string,
  remember: boolean
): Promise<{ role: Role; path: string }> {
  try {
    await setPersistence(
      auth,
      remember ? browserLocalPersistence : browserSessionPersistence
    );

    const cred = await signInWithEmailAndPassword(
      auth,
      emailInput.trim().toLowerCase(),
      password
    );
    const user = cred.user;

    const snap = await getDoc(doc(db, "users", user.uid));
    if (!snap.exists()) {
      return await fail("No profile found for this account. Please contact support.");
    }

    const data = snap.data() as { role?: Role; status?: string };
    const role = data.role;

    if (!role || !(role in ROLE_HOME)) {
      return await fail("Your account has no valid role. Please contact support.");
    }

    if (role === "schoolAdmin" && !user.emailVerified) {
      return await fail(
        "Please verify your email address first. Check your inbox for the verification link.",
        "unverified"
      );
    }

    switch (data.status) {
      case "approved":
        break;
      case "pending":
        return await fail(
          "Your school is still pending approval. You'll be able to sign in once it's approved."
        );
      case "rejected":
        return await fail("Your registration was not approved. Please contact support.");
      case "suspended":
        return await fail("This account is suspended. Please contact support.");
      default:
        return await fail("Your account is not active. Please contact support.");
    }

    return { role, path: ROLE_HOME[role] };
  } catch (err) {
    throw mapAuthError(err);
  }
}

/** Re-sends the verification email, then signs out again. */
export async function resendVerificationEmail(emailInput: string, password: string) {
  try {
    const cred = await signInWithEmailAndPassword(
      auth,
      emailInput.trim().toLowerCase(),
      password
    );
    if (!cred.user.emailVerified) {
      await sendEmailVerification(cred.user);
    }
    await signOut(auth);
  } catch (err) {
    await signOut(auth).catch(() => {});
    throw mapAuthError(err);
  }
}

export async function logoutUser() {
  await signOut(auth);
}