import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { doc, onSnapshot, type Unsubscribe } from "firebase/firestore";
import { auth, db } from "./firebase";
import { ROLE_HOME, type Role } from "./loginUser";

export interface AdminProfile {
  uid: string;
  name: string;
  email: string;
  phone: string;
  title: string;
  bio: string;
  emailVerified: boolean;
}

export interface SchoolProfile {
  id: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  type: string;
  status: string;
  motto: string;
  foundedYear: string;
  accreditationNo: string;
  createdAt: Date | null;
}

interface State {
  loading: boolean;
  admin: AdminProfile | null;
  school: SchoolProfile | null;
}

/**
 * Protects a page for approved, email-verified school admins, and keeps the admin and
 * school profiles LIVE — so a name changed in Settings updates the sidebar everywhere at once.
 *  - Not signed in            -> /login
 *  - Signed in, other role    -> that role's home page
 *  - Pending / unverified etc -> signed out and sent to /login
 */
export function useSchoolAdmin(): State {
  const router = useRouter();
  const [state, setState] = useState<State>({ loading: true, admin: null, school: null });

  useEffect(() => {
    let cancelled = false;
    let unsubUser: Unsubscribe | null = null;
    let unsubSchool: Unsubscribe | null = null;
    let schoolSubFor: string | null = null;
    let admin: AdminProfile | null = null;
    let school: SchoolProfile | null = null;

    const emit = () => {
      if (admin && school && !cancelled) setState({ loading: false, admin, school });
    };

    const bounce = async () => {
      await signOut(auth).catch(() => {});
      if (!cancelled) router.replace("/login");
    };

    const stop = () => {
      unsubUser?.();
      unsubSchool?.();
      unsubUser = null;
      unsubSchool = null;
      schoolSubFor = null;
      admin = null;
      school = null;
    };

    const unsubAuth = onAuthStateChanged(auth, (user) => {
      stop();
      if (!user) {
        router.replace("/login");
        return;
      }

      unsubUser = onSnapshot(
        doc(db, "users", user.uid),
        (snap) => {
          const u = snap.data();
          if (!u || !u.role) return void bounce();

          // Valid user, but belongs on a different dashboard
          if (u.role !== "schoolAdmin") {
            router.replace(ROLE_HOME[u.role as Role] ?? "/login");
            return;
          }
          if (u.status !== "approved" || !user.emailVerified || !u.schoolId) return void bounce();

          admin = {
            uid: user.uid,
            name: u.name || user.displayName || "School Admin",
            email: u.email || user.email || "",
            phone: u.phone ?? "",
            title: u.title ?? "",
            bio: u.bio ?? "",
            emailVerified: user.emailVerified,
          };

          if (schoolSubFor !== u.schoolId) {
            unsubSchool?.();
            schoolSubFor = u.schoolId as string;
            unsubSchool = onSnapshot(
              doc(db, "schools", u.schoolId),
              (sSnap) => {
                const s = sSnap.data();
                if (!sSnap.exists() || !s || s.status !== "approved") return void bounce();
                school = {
                  id: sSnap.id,
                  name: s.name ?? "",
                  email: s.email ?? "",
                  phone: s.phone ?? "",
                  address: s.address ?? "",
                  type: s.type ?? "",
                  status: s.status,
                  motto: s.motto ?? "",
                  foundedYear: s.foundedYear ?? "",
                  accreditationNo: s.accreditationNo ?? "",
                  createdAt: s.createdAt?.toDate ? s.createdAt.toDate() : null,
                };
                emit();
              },
              () => void bounce()
            );
          }
          emit();
        },
        () => void bounce()
      );
    });

    return () => {
      cancelled = true;
      stop();
      unsubAuth();
    };
  }, [router]);

  return state;
}