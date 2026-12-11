import React from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileCheck2,
  FolderKanban,
  Terminal,
} from 'lucide-react';
import type { AssessmentItemResult, AssessmentKey } from '../types/assessment';

interface AssessmentCardProps {
  assessment: AssessmentItemResult;
}

interface CardTheme {
  surface: string;
  iconColor: string;
  barFill: string;
  weightedText: string;
  Icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

function getCardTheme(key: AssessmentKey): CardTheme {
  switch (key) {
    case 'quiz1':
    case 'quiz2':
      return {
        surface: 'bg-blue-50 hover:bg-blue-100',
        iconColor: 'text-blue-600',
        barFill: 'bg-blue-500',
        weightedText: 'text-blue-600',
        Icon: FileCheck2,
      };
    case 'test':
      return {
        surface: 'bg-amber-50 hover:bg-amber-100',
        iconColor: 'text-amber-600',
        barFill: 'bg-amber-500',
        weightedText: 'text-amber-700',
        Icon: ClipboardCheck,
      };
    case 'pw1':
    case 'pw2':
      return {
        surface: 'bg-emerald-50 hover:bg-emerald-100',
        iconColor: 'text-emerald-600',
        barFill: 'bg-emerald-500',
        weightedText: 'text-emerald-700',
        Icon: Terminal,
      };
    case 'miniProject':
      return {
        surface: 'bg-gray-100 hover:bg-gray-200',
        iconColor: 'text-gray-900',
        barFill: 'bg-blue-600',
        weightedText: 'text-gray-900',
        Icon: FolderKanban,
      };
  }
}

export const AssessmentCard: React.FC<AssessmentCardProps> = ({ assessment }) => {
  const hasScore = assessment.rawScore !== null && assessment.weightedScore !== null;
  const rawPct = hasScore ? Math.min(100, Math.max(0, assessment.rawScore!)) : 0;
  const { surface, iconColor, barFill, weightedText, Icon } = getCardTheme(assessment.key);

  return (
    <article
      className={`group flex flex-col justify-between rounded-lg p-6 sm:p-7 transition-all duration-200 hover:scale-[1.02] ${surface}`}
    >
      <div>
        {/* Header: White Circle Icon + Title + Unboxed Status */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white transition-transform duration-200 group-hover:scale-110 ${iconColor}`}
            >
              <Icon className="h-5 w-5" strokeWidth={2.25} />
            </div>

            <div>
              <h3 className="text-xl font-extrabold tracking-tight text-gray-900">
                {assessment.label}
              </h3>
              <p className="text-xs font-medium uppercase tracking-wider text-gray-600">
                {assessment.category}
              </p>
            </div>
          </div>

          {hasScore ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-700 whitespace-nowrap shrink-0">
              <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={2.5} />
              <span>Recorded</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-gray-500 whitespace-nowrap shrink-0">
              <Clock className="h-4 w-4 shrink-0" strokeWidth={2.25} />
              <span>Pending</span>
            </span>
          )}
        </div>

        {/* Raw Score per 100 */}
        <div className="mt-7">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-600">
              Score (per 100)
            </span>
            <div className="font-mono tabular-nums">
              <span className="text-3xl font-extrabold text-gray-900">
                {hasScore ? assessment.rawScore!.toFixed(1) : '—'}
              </span>
              <span className="ml-1 text-sm font-bold text-gray-500">
                / {assessment.maxRaw}
              </span>
            </div>
          </div>

          <div
            className="mt-3 h-3 w-full overflow-hidden rounded-md bg-white"
            role="progressbar"
            aria-valuenow={hasScore ? rawPct : 0}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`${assessment.label} score out of 100`}
          >
            <div
              className={`h-full rounded-md transition-all duration-300 ${
                hasScore ? barFill : 'bg-gray-200'
              }`}
              style={{ width: `${rawPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Weighted Continuous Assessment Mark */}
      <div className="mt-7 pt-2 flex items-baseline justify-between gap-2">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-gray-700">
            CA Weightage Mark
          </p>
          <p className="text-xs font-medium text-gray-500">
            Weight: {assessment.weight} of 70
          </p>
        </div>

        <div className="text-right font-mono tabular-nums">
          <span
            className={`text-2xl font-extrabold ${
              hasScore ? weightedText : 'text-gray-400'
            }`}
          >
            {hasScore ? assessment.weightedScore!.toFixed(2) : '—'}
          </span>
          <span className="ml-1 text-sm font-bold text-gray-500">
            / {assessment.weight}
          </span>
        </div>
      </div>
    </article>
  );
};
