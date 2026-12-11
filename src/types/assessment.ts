export type AssessmentKey =
  | 'quiz1'
  | 'quiz2'
  | 'test'
  | 'pw1'
  | 'pw2'
  | 'miniProject';

export interface AssessmentDefinition {
  key: AssessmentKey;
  label: string;
  shortLabel: string;
  category: string;
  maxRaw: number;
  weight: number;
}

export const ASSESSMENT_DEFINITIONS: readonly AssessmentDefinition[] = [
  {
    key: 'quiz1',
    label: 'Quiz 1',
    shortLabel: 'Q1',
    category: 'Written Quiz',
    maxRaw: 100,
    weight: 5,
  },
  {
    key: 'quiz2',
    label: 'Quiz 2',
    shortLabel: 'Q2',
    category: 'Written Quiz',
    maxRaw: 100,
    weight: 5,
  },
  {
    key: 'test',
    label: 'Test',
    shortLabel: 'Test',
    category: 'Theory Assessment',
    maxRaw: 100,
    weight: 15,
  },
  {
    key: 'pw1',
    label: 'Practical Work 1',
    shortLabel: 'PW 1',
    category: 'Lab Assessment',
    maxRaw: 100,
    weight: 10,
  },
  {
    key: 'pw2',
    label: 'Practical Work 2',
    shortLabel: 'PW 2',
    category: 'Lab Assessment',
    maxRaw: 100,
    weight: 10,
  },
  {
    key: 'miniProject',
    label: 'Mini Project',
    shortLabel: 'Project',
    category: 'Applied Project',
    maxRaw: 100,
    weight: 25,
  },
] as const;

export const TOTAL_CA_WEIGHT = 70;

export const COURSE_INFO = {
  code: 'DFC20283',
  title: 'Database Fundamentals',
  session: '2:2026/2027',
  section: 'S4',
  lecturer: 'Nurliana Binti Musa',
} as const;

export interface StudentMarks {
  quiz1: number | null;
  quiz2: number | null;
  test: number | null;
  pw1: number | null;
  pw2: number | null;
  miniProject: number | null;
}

export interface StudentRecord {
  studentId: string;
  name: string;
  classGroup: 'DIT2D' | 'DIT2F' | 'SAMPLE';
  email: string;
  marks: StudentMarks;
  updatedAt: string | null;
}

export interface AssessmentItemResult {
  key: AssessmentKey;
  label: string;
  shortLabel: string;
  category: string;
  maxRaw: number;
  weight: number;
  rawScore: number | null;
  weightedScore: number | null;
}

export interface StudentResultSummary {
  studentId: string;
  name: string;
  classGroup: 'DIT2D' | 'DIT2F' | 'SAMPLE';
  email: string;
  updatedAt: string | null;
  assessments: AssessmentItemResult[];
  totalWeighted: number;
  totalMaxWeight: number;
  completedWeight: number;
  gradedCount: number;
  totalAssessments: number;
}

export function createEmptyMarks(): StudentMarks {
  return {
    quiz1: null,
    quiz2: null,
    test: null,
    pw1: null,
    pw2: null,
    miniProject: null,
  };
}

export function computeStudentSummary(student: StudentRecord): StudentResultSummary {
  let rawWeightedSum = 0;
  let completedWeight = 0;
  let gradedCount = 0;

  const assessments: AssessmentItemResult[] = ASSESSMENT_DEFINITIONS.map((def) => {
    const raw = student.marks[def.key];
    const hasScore = typeof raw === 'number' && Number.isFinite(raw);
    const exactWeighted = hasScore ? (raw / def.maxRaw) * def.weight : null;
    if (exactWeighted !== null) {
      rawWeightedSum += exactWeighted;
      completedWeight += def.weight;
      gradedCount += 1;
    }

    return {
      key: def.key,
      label: def.label,
      shortLabel: def.shortLabel,
      category: def.category,
      maxRaw: def.maxRaw,
      weight: def.weight,
      rawScore: hasScore ? Number(raw.toFixed(2)) : null,
      weightedScore: exactWeighted !== null ? Number(exactWeighted.toFixed(2)) : null,
    };
  });

  return {
    studentId: student.studentId,
    name: student.name,
    classGroup: student.classGroup,
    email: student.email,
    updatedAt: student.updatedAt,
    assessments,
    totalWeighted: Number(rawWeightedSum.toFixed(2)),
    totalMaxWeight: TOTAL_CA_WEIGHT,
    completedWeight,
    gradedCount,
    totalAssessments: ASSESSMENT_DEFINITIONS.length,
  };
}

export const SAMPLE_PREVIEW_STUDENT: StudentRecord = {
  studentId: '01DIT26F0000',
  name: 'SAMPLE STUDENT PREVIEW',
  classGroup: 'SAMPLE',
  email: 'sample.preview@student.example',
  marks: {
    quiz1: 86,
    quiz2: 90,
    test: 78,
    pw1: 88,
    pw2: 92,
    miniProject: 85,
  },
  updatedAt: '2026-12-10T10:00:00.000Z',
};
