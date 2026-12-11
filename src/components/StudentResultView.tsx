import React from 'react';
import { ArrowLeft, Award, Printer } from 'lucide-react';
import { COURSE_INFO, type StudentResultSummary } from '../types/assessment';
import { AssessmentCard } from './AssessmentCard';

interface StudentResultViewProps {
  student: StudentResultSummary;
  mode: 'student' | 'sample' | 'lecturer-preview';
  onExitPreview?: () => void;
}

function getStandingLabel(gradedCount: number, percentage: number): string | null {
  if (gradedCount === 0) return null;
  if (percentage >= 80) return 'Strong Progress';
  if (percentage >= 65) return 'Good Standing';
  if (percentage >= 50) return 'On Track';
  return 'Keep Improving';
}

export const StudentResultView: React.FC<StudentResultViewProps> = ({
  student,
  mode,
  onExitPreview,
}) => {
  const totalPercentage =
    student.totalMaxWeight > 0
      ? Math.min(100, (student.totalWeighted / student.totalMaxWeight) * 100)
      : 0;

  const completedPct =
    student.completedWeight > 0
      ? (student.totalWeighted / student.completedWeight) * 100
      : 0;
  const standingLabel = getStandingLabel(student.gradedCount, completedPct);

  return (
    <main>
      {/* Contextual Preview Notice */}
      {mode !== 'student' && (
        <div className="no-print bg-amber-500 text-gray-900">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
            <p className="text-sm font-bold">
              {mode === 'sample'
                ? 'Sample Preview Mode — Fictional marks shown to demonstrate the assessment card layout.'
                : `Lecturer Preview — Viewing individual result cards for ${student.name} (${student.studentId}).`}
            </p>
            {onExitPreview && (
              <button
                type="button"
                onClick={onExitPreview}
                className="inline-flex h-9 items-center gap-1.5 rounded-md bg-gray-900 px-3.5 text-xs font-bold text-white whitespace-nowrap shrink-0 hover:bg-gray-800 hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-gray-900 transition-all duration-200"
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0" strokeWidth={2.5} />
                <span>{mode === 'sample' ? 'Back to Sign In' : 'Back to Gradebook'}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Flat Poster Hero Color Block: Student Details + Total CA Focal Anchor */}
      <section className="relative overflow-hidden bg-blue-600 text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-20 -bottom-24 h-72 w-72 rounded-full bg-white/10"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-12 -top-16 h-56 w-56 rotate-12 rounded-lg bg-white/10"
        />

        <div className="relative mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-12">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
            {/* Student Identity */}
            <div className="lg:col-span-7 space-y-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold uppercase tracking-wider text-blue-100">
                <span className="font-mono">{COURSE_INFO.code}</span>
                <span aria-hidden="true">·</span>
                <span>{COURSE_INFO.title}</span>
                <span aria-hidden="true">·</span>
                <span>Session {COURSE_INFO.session}</span>
              </div>

              <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl [text-wrap:balance]">
                {student.name}
              </h1>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-base font-medium text-blue-50">
                <span className="font-mono font-bold text-white">
                  {student.studentId}
                </span>
                <span aria-hidden="true">·</span>
                <span>Class {student.classGroup}</span>
                <span aria-hidden="true">·</span>
                <span>{student.email}</span>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-sm font-medium text-blue-100">
                <span>Lecturer: {COURSE_INFO.lecturer}</span>
                {standingLabel && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1.5 font-bold text-emerald-300">
                      <Award className="h-4 w-4 shrink-0" strokeWidth={2.5} />
                      <span>{standingLabel}</span>
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Solid White Focal Anchor: Total Continuous Assessment / 70 */}
            <div className="lg:col-span-5 rounded-lg bg-white p-6 sm:p-8 text-gray-900">
              <p className="text-xs font-bold uppercase tracking-wider text-gray-500">
                Total Continuous Assessment
              </p>

              <div className="mt-2 flex items-baseline gap-2 font-mono tabular-nums">
                <span className="text-4xl font-extrabold tracking-tight text-blue-600 sm:text-5xl">
                  {student.totalWeighted.toFixed(2)}
                </span>
                <span className="text-xl font-bold text-gray-400">
                  / {student.totalMaxWeight}
                </span>
              </div>

              <div
                className="mt-4 h-3.5 w-full overflow-hidden rounded-md bg-gray-100"
                role="progressbar"
                aria-valuenow={Number(totalPercentage.toFixed(1))}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Total Continuous Assessment progress out of 70"
              >
                <div
                  className="h-full rounded-md bg-emerald-500 transition-all duration-300"
                  style={{ width: `${totalPercentage}%` }}
                />
              </div>

              <div className="mt-3 flex items-center justify-between text-xs font-bold uppercase tracking-wider text-gray-600 font-mono tabular-nums">
                <span>{totalPercentage.toFixed(1)}% of CA</span>
                <span>
                  {student.gradedCount} of {student.totalAssessments} recorded
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Pure White Section: 6 Individual Assessment Color-Block Cards */}
      <section id="assessment-cards" className="bg-white py-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-2xl font-extrabold tracking-tight text-gray-900 sm:text-3xl">
                Individual Assessment Results
              </h2>
              <p className="mt-1 text-sm text-gray-600">
                Each card displays your total assessment mark per 100 and its weighted contribution to Continuous Assessment.
              </p>
            </div>

            <button
              type="button"
              onClick={() => window.print()}
              className="no-print inline-flex h-11 items-center gap-2 rounded-md bg-gray-100 px-5 text-sm font-bold text-gray-900 whitespace-nowrap shrink-0 hover:bg-gray-200 hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-500 transition-all duration-200"
            >
              <Printer className="h-4 w-4 shrink-0" strokeWidth={2.25} />
              <span>Print Slip</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {student.assessments.map((assessment) => (
              <AssessmentCard key={assessment.key} assessment={assessment} />
            ))}
          </div>
        </div>
      </section>

      {/* Gray-100 Section: Tabular Summary Breakdown */}
      <section id="score-breakdown" className="bg-gray-100 py-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="rounded-lg bg-white p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-6">
              <h2 className="text-xl font-extrabold tracking-tight text-gray-900">
                Continuous Assessment Summary Table
              </h2>
              <span className="rounded-md bg-gray-100 px-3 py-1.5 font-mono text-xs font-bold text-gray-700">
                Completed Weightage: {student.completedWeight} / {student.totalMaxWeight}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="bg-gray-100 text-xs font-semibold uppercase tracking-wider text-gray-600">
                    <th className="rounded-l-md px-4 py-3.5">Assessment</th>
                    <th className="px-4 py-3.5 text-right">Score (per 100)</th>
                    <th className="px-4 py-3.5 text-right">Weightage</th>
                    <th className="rounded-r-md px-4 py-3.5 text-right">Weighted Mark</th>
                  </tr>
                </thead>
                <tbody className="divide-y-2 divide-gray-100">
                  {student.assessments.map((item) => (
                    <tr key={item.key} className="hover:bg-gray-50 transition-colors duration-150">
                      <td className="px-4 py-4 font-bold text-gray-900">
                        {item.label}
                      </td>
                      <td className="px-4 py-4 text-right font-mono tabular-nums text-gray-700">
                        {item.rawScore !== null ? `${item.rawScore.toFixed(1)} / 100` : 'Pending'}
                      </td>
                      <td className="px-4 py-4 text-right font-mono tabular-nums text-gray-500">
                        {item.weight}
                      </td>
                      <td className="px-4 py-4 text-right font-mono tabular-nums font-bold text-gray-900">
                        {item.weightedScore !== null
                          ? `${item.weightedScore.toFixed(2)} / ${item.weight}`
                          : `— / ${item.weight}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-gray-900 text-white font-bold">
                    <td className="rounded-l-md px-4 py-4">Total Continuous Assessment</td>
                    <td className="px-4 py-4 text-right font-mono tabular-nums text-gray-400">
                      —
                    </td>
                    <td className="px-4 py-4 text-right font-mono tabular-nums text-gray-300">
                      {student.totalMaxWeight}
                    </td>
                    <td className="rounded-r-md px-4 py-4 text-right font-mono tabular-nums text-base text-emerald-400">
                      {student.totalWeighted.toFixed(2)} / {student.totalMaxWeight}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
};
