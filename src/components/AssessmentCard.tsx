import React from 'react';
import { CheckCircle2, Clock } from 'lucide-react';
import type { AssessmentItemResult } from '../types/assessment';

interface AssessmentCardProps {
  assessment: AssessmentItemResult;
}

export const AssessmentCard: React.FC<AssessmentCardProps> = ({ assessment }) => {
  const hasScore = assessment.rawScore !== null && assessment.weightedScore !== null;
  const rawPct = hasScore ? Math.min(100, Math.max(0, assessment.rawScore!)) : 0;

  return (
    <article className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 transition-colors hover:border-slate-300">
      {/* Header: Title + Dual-coded status text */}
      <div>
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="font-display text-lg font-bold text-slate-900">
              {assessment.label}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              {assessment.category}
              <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
              <span>Weightage {assessment.weight}%</span>
            </p>
          </div>

          {hasScore ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap shrink-0">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              <span>Recorded</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 whitespace-nowrap shrink-0">
              <Clock className="h-3.5 w-3.5 shrink-0" />
              <span>Pending</span>
            </span>
          )}
        </div>

        {/* Total marks per 100 */}
        <div className="mt-6">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">
              Assessment Mark (per 100)
            </span>
            <div className="font-mono tabular-nums">
              <span className="text-2xl font-bold text-slate-900">
                {hasScore ? assessment.rawScore!.toFixed(1) : '—'}
              </span>
              <span className="ml-1 text-sm font-medium text-slate-400">
                / {assessment.maxRaw}
              </span>
            </div>
          </div>

          <div
            className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-100"
            role="progressbar"
            aria-valuenow={hasScore ? rawPct : 0}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`${assessment.label} score out of 100`}
          >
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                hasScore ? 'bg-blue-700' : 'bg-slate-200'
              }`}
              style={{ width: `${rawPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Hairline divider + Weighted Mark */}
      <div className="mt-6 border-t border-slate-100 pt-4">
        <div className="flex items-baseline justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-slate-700">
              Continuous Assessment Mark
            </p>
            <p className="text-xs text-slate-400">
              Weighted out of {assessment.weight}
            </p>
          </div>

          <div className="text-right font-mono tabular-nums">
            <span
              className={`text-xl font-bold ${
                hasScore ? 'text-blue-700' : 'text-slate-400'
              }`}
            >
              {hasScore ? assessment.weightedScore!.toFixed(2) : '—'}
            </span>
            <span className="ml-1 text-sm font-medium text-slate-400">
              / {assessment.weight}
            </span>
          </div>
        </div>
      </div>
    </article>
  );
};
