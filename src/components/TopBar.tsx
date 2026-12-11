import React from 'react';

export type ActiveRoute =
  | 'student-login'
  | 'student-results'
  | 'sample-preview'
  | 'lecturer-portal'
  | 'lecturer-preview';

interface TopBarProps {
  activeRoute: ActiveRoute;
  isStudentAuthenticated: boolean;
  isLecturerAuthenticated: boolean;
  onNavigate: (route: ActiveRoute) => void;
  onSignOut: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeRoute,
  isStudentAuthenticated,
  isLecturerAuthenticated,
  onNavigate,
  onSignOut,
}) => {
  const showSignOut =
    isStudentAuthenticated ||
    isLecturerAuthenticated ||
    activeRoute === 'sample-preview';

  return (
    <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-4 py-3.5 sm:px-6 lg:px-8">
        {/* Zone 1: Single-line Brand Title */}
        <button
          type="button"
          onClick={() =>
            onNavigate(
              isStudentAuthenticated
                ? 'student-results'
                : isLecturerAuthenticated
                  ? 'lecturer-portal'
                  : 'student-login'
            )
          }
          className="font-display text-left text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 rounded-sm transition-colors sm:text-lg"
        >
          DFC20283 Assessment Portal
        </button>

        {/* Zone 2: Concise single-line nav links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
        >
          {isStudentAuthenticated ? (
            <>
              <a
                href="#assessment-cards"
                className="whitespace-nowrap shrink-0 hover:text-slate-900 hover:underline underline-offset-4 transition-colors"
              >
                Assessment Cards
              </a>
              <a
                href="#score-breakdown"
                className="whitespace-nowrap shrink-0 hover:text-slate-900 hover:underline underline-offset-4 transition-colors"
              >
                Score Breakdown
              </a>
            </>
          ) : isLecturerAuthenticated ? (
            <>
              <button
                type="button"
                onClick={() => onNavigate('lecturer-portal')}
                className={`whitespace-nowrap shrink-0 hover:text-slate-900 hover:underline underline-offset-4 transition-colors ${
                  activeRoute === 'lecturer-portal' ? 'text-slate-900 font-semibold' : ''
                }`}
              >
                Gradebook
              </button>
              <button
                type="button"
                onClick={() => onNavigate('sample-preview')}
                className={`whitespace-nowrap shrink-0 hover:text-slate-900 hover:underline underline-offset-4 transition-colors ${
                  activeRoute === 'sample-preview' ? 'text-slate-900 font-semibold' : ''
                }`}
              >
                Sample Card View
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onNavigate('student-login')}
                className={`whitespace-nowrap shrink-0 hover:text-slate-900 hover:underline underline-offset-4 transition-colors ${
                  activeRoute === 'student-login' ? 'text-slate-900 font-semibold' : ''
                }`}
              >
                Student Login
              </button>
              <button
                type="button"
                onClick={() => onNavigate('sample-preview')}
                className={`whitespace-nowrap shrink-0 hover:text-slate-900 hover:underline underline-offset-4 transition-colors ${
                  activeRoute === 'sample-preview' ? 'text-slate-900 font-semibold' : ''
                }`}
              >
                Sample Preview
              </button>
              <button
                type="button"
                onClick={() => onNavigate('lecturer-portal')}
                className={`whitespace-nowrap shrink-0 hover:text-slate-900 hover:underline underline-offset-4 transition-colors ${
                  activeRoute === 'lecturer-portal' ? 'text-slate-900 font-semibold' : ''
                }`}
              >
                Lecturer Portal
              </button>
            </>
          )}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center shrink-0">
          {showSignOut ? (
            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 whitespace-nowrap shrink-0 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 transition-colors"
            >
              {activeRoute === 'sample-preview' &&
              !isStudentAuthenticated &&
              !isLecturerAuthenticated
                ? 'Exit Preview'
                : 'Sign Out'}
            </button>
          ) : activeRoute === 'lecturer-portal' ? (
            <button
              type="button"
              onClick={() => onNavigate('student-login')}
              className="min-h-[40px] rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white whitespace-nowrap shrink-0 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 transition-colors"
            >
              Student Login
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('lecturer-portal')}
              className="min-h-[40px] rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white whitespace-nowrap shrink-0 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 transition-colors"
            >
              Lecturer Portal
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
