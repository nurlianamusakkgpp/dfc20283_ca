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
    <header className="no-print sticky top-0 z-30 bg-white border-b-2 border-gray-100">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-4 py-4 sm:px-6 lg:px-8">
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
          className="text-left text-lg font-extrabold tracking-tight text-gray-900 whitespace-nowrap shrink-0 hover:text-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-500 rounded-md transition-colors duration-200 sm:text-xl"
        >
          DFC20283 Assessment Portal
        </button>

        {/* Zone 2: Concise single-line nav links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-6 text-sm font-semibold text-gray-600"
        >
          {isStudentAuthenticated ? (
            <>
              <a
                href="#assessment-cards"
                className="whitespace-nowrap shrink-0 hover:text-gray-900 hover:underline underline-offset-4 transition-colors duration-200"
              >
                Assessment Cards
              </a>
              <a
                href="#score-breakdown"
                className="whitespace-nowrap shrink-0 hover:text-gray-900 hover:underline underline-offset-4 transition-colors duration-200"
              >
                Score Breakdown
              </a>
            </>
          ) : isLecturerAuthenticated ? (
            <>
              <button
                type="button"
                onClick={() => onNavigate('lecturer-portal')}
                className={`whitespace-nowrap shrink-0 hover:text-gray-900 hover:underline underline-offset-4 transition-colors duration-200 ${
                  activeRoute === 'lecturer-portal' ? 'text-blue-600' : ''
                }`}
              >
                Gradebook
              </button>
              <button
                type="button"
                onClick={() => onNavigate('sample-preview')}
                className={`whitespace-nowrap shrink-0 hover:text-gray-900 hover:underline underline-offset-4 transition-colors duration-200 ${
                  activeRoute === 'sample-preview' ? 'text-blue-600' : ''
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
                className={`whitespace-nowrap shrink-0 hover:text-gray-900 hover:underline underline-offset-4 transition-colors duration-200 ${
                  activeRoute === 'student-login' ? 'text-blue-600' : ''
                }`}
              >
                Student Login
              </button>
              <button
                type="button"
                onClick={() => onNavigate('sample-preview')}
                className={`whitespace-nowrap shrink-0 hover:text-gray-900 hover:underline underline-offset-4 transition-colors duration-200 ${
                  activeRoute === 'sample-preview' ? 'text-blue-600' : ''
                }`}
              >
                Sample Preview
              </button>
              <button
                type="button"
                onClick={() => onNavigate('lecturer-portal')}
                className={`whitespace-nowrap shrink-0 hover:text-gray-900 hover:underline underline-offset-4 transition-colors duration-200 ${
                  activeRoute === 'lecturer-portal' ? 'text-blue-600' : ''
                }`}
              >
                Lecturer Portal
              </button>
            </>
          )}
        </nav>

        {/* Zone 3: Single flat primary action */}
        <div className="flex items-center shrink-0">
          {showSignOut ? (
            <button
              type="button"
              onClick={onSignOut}
              className="h-11 rounded-md bg-gray-100 px-5 text-sm font-semibold text-gray-900 whitespace-nowrap shrink-0 hover:bg-gray-200 hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-500 transition-all duration-200"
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
              className="h-11 rounded-md bg-blue-500 px-5 text-sm font-semibold text-white whitespace-nowrap shrink-0 hover:bg-blue-600 hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-500 transition-all duration-200"
            >
              Student Login
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('lecturer-portal')}
              className="h-11 rounded-md bg-blue-500 px-5 text-sm font-semibold text-white whitespace-nowrap shrink-0 hover:bg-blue-600 hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-500 transition-all duration-200"
            >
              Lecturer Portal
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
