import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { doc, onSnapshot, type Unsubscribe } from "firebase/firestore";
import { auth, db } from "./firebase";
import { ROLE_HOME, type Role } from "./loginUser";

export interface TeacherSession {
  uid: string;
  teacherId: string;
  name: string;
  email: string;
  staffId: string;
  subjects: string[];
  classes: string[];
  status: string;
}

export interface TeacherSchool {
  id: string;
  name: string;
}

interface State {
  loading: boolean;
  teacher: TeacherSession | null;
  school: TeacherSchool | null;
}

/**
 * Protects a page for teachers with portal access, and keeps their record LIVE so a change
 * the school makes (new class, access switched off) shows up immediately.
 *  - Not signed in         -> /login
 *  - Signed in, other role -> that role's home page
 *  - Access off / suspended / no record -> signed out and sent to /login
 */
export function useTeacher(): State {
  const router = useRouter();
  const [state, setState] = useState<State>({ loading: true, teacher: null, school: null });

  useEffect(() => {
    let cancelled = false;
    let unsubUser: Unsubscribe | null = null;
    let unsubTeacher: Unsubscribe | null = null;
    let unsubSchool: Unsubscribe | null = null;
    let linkedKey: string | null = null;
    let teacher: TeacherSession | null = null;
    let school: TeacherSchool | null = null;
    let userName = "";

    const emit = () => {
      if (teacher && school && !cancelled) setState({ loading: false, teacher, school });
    };
    const bounce = async () => {
      await signOut(auth).catch(() => {});
      if (!cancelled) router.replace("/login");
    };
    const stop = () => {
      unsubUser?.();
      unsubTeacher?.();
      unsubSchool?.();
      unsubUser = unsubTeacher = unsubSchool = null;
      linkedKey = null;
      teacher = null;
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
          if (u.role !== "teacher") {
            router.replace(ROLE_HOME[u.role as Role] ?? "/login");
            return;
          }
          if (u.status !== "approved" || !u.schoolId || !u.teacherId) return void bounce();

          userName = u.name ?? "";
          const key = `${u.schoolId}/${u.teacherId}`;
          if (linkedKey === key) return;
          linkedKey = key;
          unsubTeacher?.();
          unsubSchool?.();

          unsubTeacher = onSnapshot(
            doc(db, "schools", u.schoolId, "teachers", u.teacherId),
            (tSnap) => {
              const t = tSnap.data();
              if (!tSnap.exists() || !t || t.authUid !== user.uid || t.portalAccess === false || t.status === "Suspended") {
                return void bounce();
              }
              teacher = {
                uid: user.uid,
                teacherId: tSnap.id,
                name: t.name || userName || "Teacher",
                email: t.email ?? user.email ?? "",
                staffId: t.staffId ?? "",
                subjects: Array.isArray(t.subjects) ? t.subjects : [],
                classes: Array.isArray(t.classes) ? t.classes : [],
                status: t.status ?? "Active",
              };
              emit();
            },
            () => void bounce()
          );

          unsubSchool = onSnapshot(
            doc(db, "schools", u.schoolId),
            (sSnap) => {
              const s = sSnap.data();
              if (!sSnap.exists() || !s || s.status !== "approved") return void bounce();
              school = { id: sSnap.id, name: s.name ?? "" };
              emit();
            },
            () => void bounce()
          );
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