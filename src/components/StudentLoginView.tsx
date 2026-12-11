import React, { useState } from 'react';
import { AlertCircle, ArrowRight, Eye, Lock } from 'lucide-react';
import {
  ASSESSMENT_DEFINITIONS,
  COURSE_INFO,
  TOTAL_CA_WEIGHT,
  type StudentResultSummary,
} from '../types/assessment';

interface StudentLoginViewProps {
  onLoginSuccess: (token: string, student: StudentResultSummary) => void;
  onOpenSamplePreview: () => void;
  onOpenLecturerPortal: () => void;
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
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8 lg:py-16">
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-start lg:gap-12">
        {/* Left Column: Course Context & Continuous Assessment Structure */}
        <section className="lg:col-span-7 space-y-8">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm font-medium text-slate-600">
              <span className="font-mono text-blue-700">{COURSE_INFO.code}</span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>Session {COURSE_INFO.session}</span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>Section {COURSE_INFO.section}</span>
            </div>

            <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl [text-wrap:balance]">
              {COURSE_INFO.title} Continuous Assessment Results
            </h1>

            <p className="max-w-2xl text-base leading-relaxed text-slate-600">
              Sign in using your matriculation Student ID and registered email address to view
              your individual assessment scores and total continuous assessment mark out of 70.
            </p>

            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-slate-500">
              <span>Lecturer: {COURSE_INFO.lecturer}</span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>Classes: DIT2D &amp; DIT2F</span>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Continuous Assessment Weightage Breakdown
              </h2>
              <span className="font-mono text-xs font-medium text-slate-500">
                Total {TOTAL_CA_WEIGHT} marks
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="px-6 py-3">Assessment Method</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3 text-right">Full Marks</th>
                    <th className="px-6 py-3 text-right">CA Weightage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ASSESSMENT_DEFINITIONS.map((item) => (
                    <tr key={item.key} className="hover:bg-slate-50/60 transition-colors">
                      <td className="px-6 py-3 font-medium text-slate-900">
                        {item.label}
                      </td>
                      <td className="px-4 py-3 text-slate-500">{item.category}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600">
                        {item.maxRaw}
                      </td>
                      <td className="px-6 py-3 text-right font-mono tabular-nums font-medium text-slate-900">
                        {item.weight}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-slate-200 bg-slate-50/80 font-semibold text-slate-900">
                    <td className="px-6 py-3.5" colSpan={2}>
                      Total Continuous Assessment
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-500">
                      —
                    </td>
                    <td className="px-6 py-3.5 text-right font-mono tabular-nums text-blue-700">
                      {TOTAL_CA_WEIGHT}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </section>

        {/* Right Column: Student Sign-In Form */}
        <section className="lg:col-span-5">
          <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
            <div className="space-y-1.5 pb-6 border-b border-slate-100">
              <h2 className="font-display text-xl font-bold text-slate-900">
                Student Sign In
              </h2>
              <p className="text-sm text-slate-600">
                Enter your Student ID and registered email to access your grades.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
              <div>
                <label
                  htmlFor="student-id"
                  className="block text-sm font-medium text-slate-800 mb-1.5"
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
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="student-email"
                  className="block text-sm font-medium text-slate-800 mb-1.5"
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
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                  required
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 disabled:opacity-60 transition-colors"
              >
                <span>{submitting ? 'Verifying Credentials...' : 'View My Results'}</span>
                <ArrowRight className="h-4 w-4 shrink-0" />
              </button>
            </form>

            <div className="mt-6 border-t border-slate-100 pt-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
                <button
                  type="button"
                  onClick={onOpenSamplePreview}
                  className="inline-flex min-h-[40px] items-center gap-1.5 font-medium text-slate-700 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 rounded-md px-1 transition-colors"
                >
                  <Eye className="h-4 w-4 shrink-0" />
                  <span>Preview Sample Result</span>
                </button>

                <button
                  type="button"
                  onClick={onOpenLecturerPortal}
                  className="inline-flex min-h-[40px] items-center gap-1.5 font-medium text-slate-700 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 rounded-md px-1 transition-colors"
                >
                  <Lock className="h-4 w-4 shrink-0" />
                  <span>Lecturer Gradebook</span>
                </button>
              </div>

              <p className="text-xs leading-relaxed text-slate-500">
                Access is restricted to students enrolled in DIT2D and DIT2F for Session
                2:2026/2027. Contact {COURSE_INFO.lecturer} if your email needs updating.
              </p>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
};
