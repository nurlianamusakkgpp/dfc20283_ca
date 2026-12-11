import { useMemo, useState } from 'react';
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

export default function App() {
  const [activeRoute, setActiveRoute] = useState<ActiveRoute>('student-login');
  // Tokens stay strictly in React memory (never persisted in localStorage/sessionStorage)
  const [studentToken, setStudentToken] = useState<string | null>(null);
  const [studentResult, setStudentResult] = useState<StudentResultSummary | null>(null);

  const [lecturerToken, setLecturerToken] = useState<string | null>(null);
  const [lecturerPreviewStudent, setLecturerPreviewStudent] =
    useState<StudentResultSummary | null>(null);

  const sampleSummary = useMemo(
    () => computeStudentSummary(SAMPLE_PREVIEW_STUDENT),
    []
  );

  function handleStudentLoginSuccess(token: string, student: StudentResultSummary) {
    setStudentToken(token);
    setStudentResult(student);
    setActiveRoute('student-results');
  }

  function handleSignOut() {
    if (activeRoute === 'sample-preview' && !studentToken && !lecturerToken) {
      setActiveRoute('student-login');
      return;
    }
    setStudentToken(null);
    setStudentResult(null);
    setLecturerToken(null);
    setLecturerPreviewStudent(null);
    setActiveRoute('student-login');
  }

  function handleNavigate(route: ActiveRoute) {
    if (route !== 'lecturer-preview') {
      setLecturerPreviewStudent(null);
    }
    setActiveRoute(route);
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <TopBar
        activeRoute={activeRoute}
        isStudentAuthenticated={Boolean(studentToken && studentResult)}
        isLecturerAuthenticated={Boolean(lecturerToken)}
        onNavigate={handleNavigate}
        onSignOut={handleSignOut}
      />

      <div className="flex-1">
        {activeRoute === 'student-results' && studentResult ? (
          <StudentResultView student={studentResult} mode="student" />
        ) : activeRoute === 'sample-preview' ? (
          <StudentResultView
            student={sampleSummary}
            mode="sample"
            onExitPreview={() =>
              setActiveRoute(lecturerToken ? 'lecturer-portal' : 'student-login')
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
            lecturerToken={lecturerToken}
            onLecturerAuthenticated={(token) => setLecturerToken(token)}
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

      <footer className="no-print border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-5 text-xs text-slate-500 sm:px-6 lg:px-8">
          <span>
            {COURSE_INFO.code} {COURSE_INFO.title} · Session {COURSE_INFO.session} · Section{' '}
            {COURSE_INFO.section}
          </span>
          <span>Course Lecturer: {COURSE_INFO.lecturer}</span>
        </div>
      </footer>
    </div>
  );
}
