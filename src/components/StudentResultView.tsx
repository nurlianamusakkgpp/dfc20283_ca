import React from 'react';
import { ArrowLeft, Printer } from 'lucide-react';
import { COURSE_INFO, type StudentResultSummary } from '../types/assessment';
import { AssessmentCard } from './AssessmentCard';

interface StudentResultViewProps {
  student: StudentResultSummary;
  mode: 'student' | 'sample' | 'lecturer-preview';
  onExitPreview?: () => void;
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

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      {/* Contextual Preview Notice when in Sample or Lecturer Preview mode */}
      {mode !== 'student' && (
        <div className="no-print mb-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-blue-200 bg-blue-50/70 px-5 py-3.5">
          <p className="text-sm font-medium text-blue-950">
            {mode === 'sample'
              ? 'Sample Preview Mode — Fictional marks are shown to demonstrate the student assessment card layout.'
              : `Lecturer Preview — Viewing individual result cards for ${student.name} (${student.studentId}).`}
          </p>
          {onExitPreview && (
            <button
              type="button"
              onClick={onExitPreview}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-blue-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-blue-900 whitespace-nowrap shrink-0 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
              <span>{mode === 'sample' ? 'Back to Sign In' : 'Back to Gradebook'}</span>
            </button>
          )}
        </div>
      )}

      {/* Hero Summary Band: Student Details + Total Continuous Assessment Focal Anchor */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
        <div className="flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
          {/* Student Metadata */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-slate-500">
              <span className="font-mono text-blue-700">{COURSE_INFO.code}</span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>{COURSE_INFO.title}</span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>Session {COURSE_INFO.session}</span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>Section {COURSE_INFO.section}</span>
            </div>

            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl [text-wrap:balance]">
              {student.name}
            </h1>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
              <span className="font-mono font-medium text-slate-900">
                {student.studentId}
              </span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>Class {student.classGroup}</span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>{student.email}</span>
            </div>

            <p className="text-xs text-slate-500">
              Course Lecturer: {COURSE_INFO.lecturer}
            </p>
          </div>

          {/* Focal Anchor: Total Continuous Assessment Mark out of 70 */}
          <div className="shrink-0 border-t border-slate-100 pt-6 lg:border-t-0 lg:border-l lg:pl-8 lg:pt-0 lg:min-w-[290px]">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Total Continuous Assessment
            </p>

            <div className="mt-2 flex items-baseline gap-2 font-mono tabular-nums">
              <span className="text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
                {student.totalWeighted.toFixed(2)}
              </span>
              <span className="text-xl font-medium text-slate-400">
                / {student.totalMaxWeight}
              </span>
            </div>

            <div
              className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-100"
              role="progressbar"
              aria-valuenow={Number(totalPercentage.toFixed(1))}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Total Continuous Assessment progress out of 70"
            >
              <div
                className="h-full rounded-full bg-blue-700 transition-all duration-300"
                style={{ width: `${totalPercentage}%` }}
              />
            </div>

            <div className="mt-2.5 flex items-center justify-between text-xs text-slate-500 font-mono tabular-nums">
              <span>{totalPercentage.toFixed(1)}% of CA</span>
              <span>
                {student.gradedCount} of {student.totalAssessments} recorded
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Assessment Cards Grid */}
      <section id="assessment-cards" className="mt-10">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900">
              Individual Assessment Results
            </h2>
            <p className="mt-0.5 text-sm text-slate-600">
              Each card shows your assessment mark out of 100 and its weighted contribution to Continuous Assessment.
            </p>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="no-print inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 whitespace-nowrap shrink-0 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 transition-colors"
          >
            <Printer className="h-4 w-4 shrink-0" />
            <span>Print Slip</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {student.assessments.map((assessment) => (
            <AssessmentCard key={assessment.key} assessment={assessment} />
          ))}
        </div>
      </section>

      {/* Tabular Summary Breakdown */}
      <section id="score-breakdown" className="mt-10">
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-6 py-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Continuous Assessment Summary Table
            </h2>
            <span className="font-mono text-xs text-slate-500">
              Completed Weightage: {student.completedWeight} / {student.totalMaxWeight}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="px-6 py-3">Assessment</th>
                  <th className="px-4 py-3 text-right">Score (per 100)</th>
                  <th className="px-4 py-3 text-right">Weightage</th>
                  <th className="px-6 py-3 text-right">Weighted Mark</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {student.assessments.map((item) => (
                  <tr key={item.key} className="hover:bg-slate-50/50 transition-colors">
                    <td className="px-6 py-3.5 font-medium text-slate-900">
                      {item.label}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-700">
                      {item.rawScore !== null ? `${item.rawScore.toFixed(1)} / 100` : 'Pending'}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-500">
                      {item.weight}
                    </td>
                    <td className="px-6 py-3.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {item.weightedScore !== null
                        ? `${item.weightedScore.toFixed(2)} / ${item.weight}`
                        : `— / ${item.weight}`}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-slate-200 bg-slate-50/80 font-semibold text-slate-900">
                  <td className="px-6 py-4">Total Continuous Assessment</td>
                  <td className="px-4 py-4 text-right font-mono tabular-nums text-slate-500">
                    —
                  </td>
                  <td className="px-4 py-4 text-right font-mono tabular-nums text-slate-700">
                    {student.totalMaxWeight}
                  </td>
                  <td className="px-6 py-4 text-right font-mono tabular-nums text-base text-blue-700">
                    {student.totalWeighted.toFixed(2)} / {student.totalMaxWeight}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </section>
    </main>
  );
};
