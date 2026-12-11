import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { auth } from './firebase';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TopBar, type ActiveRoute } from './components/TopBar';
import { StudentLoginView } from './components/StudentLoginView';
import { StudentResultView } from './components/StudentResultView';
import { LecturerPortalView } from './components/LecturerPortalView';
import {
  COURSE_INFO,
  SAMPLE_PREVIEW_STUDENT,
  computeStudentSummary,
  type StudentResultSummary,
} from './types/assessment';

const AUTHORIZED_LECTURER_EMAIL = 'nurlianamusa@puo.mypolycc.edu.my';

export function isAuthorizedLecturer(user: User | null): user is User {
  return Boolean(
    user &&
      user.emailVerified &&
      user.email?.trim().toLowerCase() === AUTHORIZED_LECTURER_EMAIL
  );
}

export default function App() {
  const [activeRoute, setActiveRoute] = useState<ActiveRoute>('student-login');
  // Student session token stays strictly in React memory
  const [studentToken, setStudentToken] = useState<string | null>(null);
  const [studentResult, setStudentResult] = useState<StudentResultSummary | null>(null);

  // Firebase Auth state for Lecturer Gradebook
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [lecturerPreviewStudent, setLecturerPreviewStudent] =
    useState<StudentResultSummary | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const lecturerAuthenticated = isAuthorizedLecturer(firebaseUser);

  const sampleSummary = useMemo(
    () => computeStudentSummary(SAMPLE_PREVIEW_STUDENT),
    []
  );

  function handleStudentLoginSuccess(token: string, student: StudentResultSummary) {
    setStudentToken(token);
    setStudentResult(student);
    setActiveRoute('student-results');
  }

  async function handleSignOut() {
    if (activeRoute === 'sample-preview' && !studentToken && !lecturerAuthenticated) {
      setActiveRoute('student-login');
      return;
    }
    setStudentToken(null);
    setStudentResult(null);
    setLecturerPreviewStudent(null);
    if (firebaseUser) {
      await signOut(auth).catch(() => undefined);
    }
    setActiveRoute('student-login');
  }

  function handleNavigate(route: ActiveRoute) {
    if (route !== 'lecturer-preview') {
      setLecturerPreviewStudent(null);
    }
    setActiveRoute(route);
  }

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col bg-white text-gray-900">
        <TopBar
          activeRoute={activeRoute}
          isStudentAuthenticated={Boolean(studentToken && studentResult)}
          isLecturerAuthenticated={lecturerAuthenticated}
          onNavigate={handleNavigate}
          onSignOut={() => void handleSignOut()}
        />

        <div className="flex-1">
          {activeRoute === 'student-results' && studentResult ? (
            <StudentResultView student={studentResult} mode="student" />
          ) : activeRoute === 'sample-preview' ? (
            <StudentResultView
              student={sampleSummary}
              mode="sample"
              onExitPreview={() =>
                setActiveRoute(lecturerAuthenticated ? 'lecturer-portal' : 'student-login')
              }
            />
          ) : activeRoute === 'lecturer-preview' && lecturerPreviewStudent ? (
            <StudentResultView
              student={lecturerPreviewStudent}
              mode="lecturer-preview"
              onExitPreview={() => {
                setLecturerPreviewStudent(null);
                setActiveRoute('lecturer-portal');
              }}
            />
          ) : activeRoute === 'lecturer-portal' ? (
            <LecturerPortalView
              authReady={authReady}
              lecturerUser={firebaseUser}
              onPreviewStudent={(student) => {
                setLecturerPreviewStudent(student);
                setActiveRoute('lecturer-preview');
              }}
            />
          ) : (
            <StudentLoginView
              onLoginSuccess={handleStudentLoginSuccess}
              onOpenSamplePreview={() => setActiveRoute('sample-preview')}
              onOpenLecturerPortal={() => setActiveRoute('lecturer-portal')}
            />
          )}
        </div>

        <footer className="no-print bg-gray-900 text-gray-300">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-sm sm:px-6 lg:px-8">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-bold text-white">
                {COURSE_INFO.code} {COURSE_INFO.title}
              </span>
              <span aria-hidden="true" className="text-gray-600">·</span>
              <span>Session {COURSE_INFO.session}</span>
            </div>

            <span className="text-gray-400">
              Lecturer: {COURSE_INFO.lecturer}
            </span>
          </div>
        </footer>
      </div>
    </ErrorBoundary>
  );
}
