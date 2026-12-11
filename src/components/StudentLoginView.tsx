import React, { useState } from 'react';
import { AlertCircle, ArrowRight, BookOpen, Eye, Lock } from 'lucide-react';
import {
  ASSESSMENT_DEFINITIONS,
  COURSE_INFO,
  TOTAL_CA_WEIGHT,
  type AssessmentKey,
  type StudentResultSummary,
} from '../types/assessment';

interface StudentLoginViewProps {
  onLoginSuccess: (token: string, student: StudentResultSummary) => void;
  onOpenSamplePreview: () => void;
  onOpenLecturerPortal: () => void;
}

function getWeightColorClass(key: AssessmentKey): string {
  switch (key) {
    case 'quiz1':
    case 'quiz2':
      return 'text-blue-600';
    case 'test':
      return 'text-amber-600';
    case 'pw1':
    case 'pw2':
      return 'text-emerald-600';
    case 'miniProject':
      return 'text-gray-900';
  }
}

export const StudentLoginView: React.FC<StudentLoginViewProps> = ({
  onLoginSuccess,
  onOpenSamplePreview,
  onOpenLecturerPortal,
}) => {
  const [studentId, setStudentId] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const trimmedId = studentId.trim();
    const trimmedEmail = email.trim();
    if (!trimmedId || !trimmedEmail) {
      setError('Please enter both your Student ID and registered email address.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch('/api/student/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentId: trimmedId,
          email: trimmedEmail,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data?.error || 'Unable to verify your credentials. Please try again.');
        return;
      }
      onLoginSuccess(data.token, data.student);
    } catch {
      setError('Network error while connecting to the assessment portal.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main>
      {/* Flat Poster Hero Color Block */}
      <section className="relative overflow-hidden bg-blue-600 text-white">
        {/* Decorative geometric poster shapes */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 -top-24 h-80 w-80 rounded-full bg-white/10"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-28 -bottom-16 h-48 w-48 rotate-12 rounded-lg bg-white/10"
        />

        <div className="relative mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
          <div className="max-w-3xl space-y-4">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-semibold tracking-wider uppercase text-blue-100">
              <BookOpen className="h-4 w-4 shrink-0" strokeWidth={2.5} />
              <span className="font-mono">{COURSE_INFO.code}</span>
              <span aria-hidden="true">·</span>
              <span>Session {COURSE_INFO.session}</span>
            </div>

            <h1 className="text-4xl font-extrabold tracking-tight text-white sm:text-5xl [text-wrap:balance]">
              {COURSE_INFO.title} Assessment Results
            </h1>

            <p className="max-w-2xl text-base leading-relaxed text-blue-50 sm:text-lg">
              Sign in with your matriculation Student ID and registered email address to view
              your individual assessment marks and total Continuous Assessment score out of 70.
            </p>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-sm font-medium text-blue-100">
              <span>Lecturer: {COURSE_INFO.lecturer}</span>
              <span aria-hidden="true">·</span>
              <span>Classes: DIT2D &amp; DIT2F</span>
            </div>
          </div>
        </div>
      </section>

      {/* Main Gray-100 Content Band with Solid White Cards */}
      <section className="bg-gray-100 py-12 lg:py-16">
        <div className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 sm:px-6 lg:grid-cols-12 lg:items-start lg:px-8">
          {/* Left Column: Weightage Breakdown Color Block */}
          <div className="lg:col-span-7 rounded-lg bg-white p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-6">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-gray-900">
                  Continuous Assessment Structure
                </h2>
                <p className="mt-1 text-sm text-gray-600">
                  Each assessment is graded out of 100 and weighted toward the 70-mark Continuous Assessment total.
                </p>
              </div>
              <div className="rounded-md bg-blue-50 px-4 py-2 font-mono text-sm font-bold text-blue-600">
                Total {TOTAL_CA_WEIGHT} Marks
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="bg-gray-100 text-xs font-semibold uppercase tracking-wider text-gray-600">
                    <th className="rounded-l-md px-4 py-3.5">Assessment</th>
                    <th className="px-4 py-3.5">Category</th>
                    <th className="px-4 py-3.5 text-right">Full Marks</th>
                    <th className="rounded-r-md px-4 py-3.5 text-right">Weightage</th>
                  </tr>
                </thead>
                <tbody className="divide-y-2 divide-gray-100">
                  {ASSESSMENT_DEFINITIONS.map((item) => (
                    <tr key={item.key} className="hover:bg-gray-50 transition-colors duration-150">
                      <td className="px-4 py-4 font-bold text-gray-900">
                        {item.label}
                      </td>
                      <td className="px-4 py-4 text-gray-600">{item.category}</td>
                      <td className="px-4 py-4 text-right font-mono tabular-nums text-gray-600">
                        {item.maxRaw}
                      </td>
                      <td
                        className={`px-4 py-4 text-right font-mono tabular-nums text-base font-extrabold ${getWeightColorClass(item.key)}`}
                      >
                        {item.weight}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-gray-900 text-white font-bold">
                    <td className="rounded-l-md px-4 py-4" colSpan={2}>
                      Total Continuous Assessment
                    </td>
                    <td className="px-4 py-4 text-right font-mono tabular-nums text-gray-400">
                      —
                    </td>
                    <td className="rounded-r-md px-4 py-4 text-right font-mono tabular-nums text-base text-emerald-400">
                      {TOTAL_CA_WEIGHT}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Right Column: Student Sign-In Color Block */}
          <div className="lg:col-span-5 rounded-lg bg-white p-6 sm:p-8">
            <div className="space-y-1.5 pb-6">
              <h2 className="text-2xl font-bold tracking-tight text-gray-900">
                Student Sign In
              </h2>
              <p className="text-sm text-gray-600">
                Enter your Student ID and registered email to access your grades.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5" noValidate>
              <div>
                <label
                  htmlFor="student-id"
                  className="block text-xs font-semibold uppercase tracking-wider text-gray-700 mb-2"
                >
                  Student ID (No. Pend)
                </label>
                <input
                  id="student-id"
                  name="studentId"
                  type="text"
                  autoComplete="username"
                  placeholder="e.g. 01DIT26F1006"
                  value={studentId}
                  onChange={(e) => setStudentId(e.target.value)}
                  className="w-full h-12 rounded-md border-2 border-transparent bg-gray-100 px-4 font-mono text-sm text-gray-900 placeholder:font-sans placeholder:text-gray-400 focus:bg-white focus:border-blue-500 focus:outline-none transition-colors duration-150"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="student-email"
                  className="block text-xs font-semibold uppercase tracking-wider text-gray-700 mb-2"
                >
                  Registered Email Address
                </label>
                <input
                  id="student-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="e.g. student@gmail.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full h-12 rounded-md border-2 border-transparent bg-gray-100 px-4 text-sm text-gray-900 placeholder:text-gray-400 focus:bg-white focus:border-blue-500 focus:outline-none transition-colors duration-150"
                  required
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-md bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" strokeWidth={2.5} />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex h-14 w-full items-center justify-center gap-2 rounded-md bg-blue-600 px-6 text-base font-bold text-white hover:bg-blue-700 hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-500 disabled:opacity-60 transition-all duration-200"
              >
                <span>{submitting ? 'Verifying Credentials...' : 'View My Results'}</span>
                <ArrowRight className="h-5 w-5 shrink-0" strokeWidth={2.5} />
              </button>
            </form>

            <div className="mt-6 space-y-3">
              <button
                type="button"
                onClick={onOpenSamplePreview}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-md border-4 border-blue-500 bg-transparent px-4 text-sm font-bold text-blue-600 hover:bg-blue-500 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-500 transition-all duration-200"
              >
                <Eye className="h-4 w-4 shrink-0" strokeWidth={2.5} />
                <span>Preview Sample Result</span>
              </button>

              <button
                type="button"
                onClick={onOpenLecturerPortal}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-md bg-gray-100 px-4 text-sm font-semibold text-gray-900 hover:bg-gray-200 hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-500 transition-all duration-200"
              >
                <Lock className="h-4 w-4 shrink-0 text-gray-700" strokeWidth={2.25} />
                <span>Lecturer Gradebook Access</span>
              </button>

              <p className="pt-2 text-xs leading-relaxed text-gray-500">
                Access is restricted to students enrolled in DIT2D and DIT2F for Session
                2:2026/2027. Contact {COURSE_INFO.lecturer} if your email needs updating.
              </p>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
};
