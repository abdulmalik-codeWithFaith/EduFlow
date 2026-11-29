import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "./firebase";
import { ROLE_HOME, type Role } from "./loginUser";

export interface AdminProfile {
  uid: string;
  name: string;
  email: string;
}

export interface SchoolProfile {
  id: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  type: string;
  status: string;
}

interface State {
  loading: boolean;
  admin: AdminProfile | null;
  school: SchoolProfile | null;
}

/**
 * Protects a page for approved, email-verified school admins.
 *  - Not signed in            -> /login
 *  - Signed in, other role    -> that role's home page
 *  - Pending / unverified etc -> signed out and sent to /login
 */
export function useSchoolAdmin(): State {
  const router = useRouter();
  const [state, setState] = useState<State>({ loading: true, admin: null, school: null });

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        router.replace("/login");
        return;
      }

      try {
        const userSnap = await getDoc(doc(db, "users", user.uid));
        const u = userSnap.data() as
          | { name?: string; email?: string; role?: Role; status?: string; schoolId?: string }
          | undefined;

        if (!u || !u.role) {
          await signOut(auth);
          router.replace("/login");
          return;
        }

        // Valid user, but belongs on a different dashboard
        if (u.role !== "schoolAdmin") {
          router.replace(ROLE_HOME[u.role] ?? "/login");
          return;
        }

        if (u.status !== "approved" || !user.emailVerified || !u.schoolId) {
          await signOut(auth);
          router.replace("/login");
          return;
        }

        const schoolSnap = await getDoc(doc(db, "schools", u.schoolId));
        const s = schoolSnap.data();

        if (!schoolSnap.exists() || !s || s.status !== "approved") {
          await signOut(auth);
          router.replace("/login");
          return;
        }

        setState({
          loading: false,
          admin: {
            uid: user.uid,
            name: u.name || user.displayName || "School Admin",
            email: u.email || user.email || "",
          },
          school: {
            id: schoolSnap.id,
            name: s.name,
            email: s.email,
            phone: s.phone,
            address: s.address,
            type: s.type,
            status: s.status,
          },
        });
      } catch {
        await signOut(auth).catch(() => {});
        router.replace("/login");
      }
    });

    return unsubscribe;
  }, [router]);

  return state;
}