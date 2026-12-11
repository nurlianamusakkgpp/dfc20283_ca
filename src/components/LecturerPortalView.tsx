import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eye,
  Lock,
  Save,
  Search,
  Upload,
} from 'lucide-react';
import {
  ASSESSMENT_DEFINITIONS,
  COURSE_INFO,
  TOTAL_CA_WEIGHT,
  computeStudentSummary,
  type AssessmentKey,
  type StudentMarks,
  type StudentResultSummary,
} from '../types/assessment';
import {
  parseExcelWorkbook,
  type ParsedWorkbookSheet,
} from '../utils/workbookParser';

interface LecturerPortalViewProps {
  lecturerToken: string | null;
  onLecturerAuthenticated: (token: string) => void;
  onPreviewStudent: (student: StudentResultSummary) => void;
}

type DraftMap = Record<string, Record<AssessmentKey, string>>;

function studentToDraft(s: StudentResultSummary): Record<AssessmentKey, string> {
  const row = {} as Record<AssessmentKey, string>;
  for (const item of s.assessments) {
    row[item.key] = item.rawScore !== null ? String(item.rawScore) : '';
  }
  return row;
}

function parseDraftNumber(val: string): number | null | 'invalid' {
  const trimmed = val.trim();
  if (trimmed === '') return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0 || num > 100) return 'invalid';
  return Number(num.toFixed(2));
}

export const LecturerPortalView: React.FC<LecturerPortalViewProps> = ({
  lecturerToken,
  onLecturerAuthenticated,
  onPreviewStudent,
}) => {
  const [authStatusLoading, setAuthStatusLoading] = useState(!lecturerToken);
  const [authMode, setAuthMode] = useState<'env' | 'claimed' | 'unclaimed'>('claimed');
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [students, setStudents] = useState<StudentResultSummary[]>([]);
  const [drafts, setDrafts] = useState<DraftMap>({});
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [classFilter, setClassFilter] = useState<'ALL' | 'DIT2D' | 'DIT2F'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [bannerMessage, setBannerMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [showImportPanel, setShowImportPanel] = useState(false);
  const [csvPasteText, setCsvPasteText] = useState('');
  const [importing, setImporting] = useState(false);
  const [workbookSheets, setWorkbookSheets] = useState<ParsedWorkbookSheet[]>([]);
  const [selectedSheetName, setSelectedSheetName] = useState('');
  const [selectedAssessmentKey, setSelectedAssessmentKey] =
    useState<AssessmentKey>('quiz1');
  const [selectedScoreColIndex, setSelectedScoreColIndex] = useState<number>(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (lecturerToken) {
      setAuthStatusLoading(false);
      return;
    }
    let cancelled = false;
    setAuthStatusLoading(true);
    fetch('/api/lecturer/auth-status')
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled && data?.mode) {
          setAuthMode(data.mode);
        }
      })
      .catch(() => {
        // Keep default claimed mode on transient fetch failure
      })
      .finally(() => {
        if (!cancelled) setAuthStatusLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [lecturerToken]);

  useEffect(() => {
    if (!lecturerToken) return;
    let cancelled = false;
    setLoadingStudents(true);
    fetch('/api/lecturer/students', {
      headers: { Authorization: `Bearer ${lecturerToken}` },
    })
      .then(async (res) => {
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || 'Failed to load student gradebook.');
        }
        return res.json();
      })
      .then((data) => {
        if (cancelled) return;
        const list: StudentResultSummary[] = data.students || [];
        setStudents(list);
        const initialDrafts: DraftMap = {};
        for (const s of list) {
          initialDrafts[s.studentId] = studentToDraft(s);
        }
        setDrafts(initialDrafts);
      })
      .catch((err: Error) => {
        if (!cancelled) {
          setBannerMessage({ type: 'error', text: err.message });
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingStudents(false);
      });
    return () => {
      cancelled = true;
    };
  }, [lecturerToken]);

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);

    if (authMode === 'unclaimed') {
      if (passcode.trim().length < 6) {
        setAuthError('Passcode must be at least 6 characters long.');
        return;
      }
      if (passcode !== confirmPasscode) {
        setAuthError('Passcodes do not match.');
        return;
      }
      setAuthSubmitting(true);
      try {
        const res = await fetch('/api/lecturer/setup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passcode: passcode.trim() }),
        });
        const data = await res.json();
        if (!res.ok) {
          setAuthError(data.error || 'Unable to save passcode.');
          return;
        }
        setPasscode('');
        setConfirmPasscode('');
        onLecturerAuthenticated(data.token);
      } catch {
        setAuthError('Network error during setup.');
      } finally {
        setAuthSubmitting(false);
      }
      return;
    }

    if (!passcode.trim()) {
      setAuthError('Please enter your lecturer passcode.');
      return;
    }

    setAuthSubmitting(true);
    try {
      const res = await fetch('/api/lecturer/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcode.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Incorrect lecturer passcode.');
        return;
      }
      setPasscode('');
      onLecturerAuthenticated(data.token);
    } catch {
      setAuthError('Network error while signing in.');
    } finally {
      setAuthSubmitting(false);
    }
  }

  function handleMarkChange(studentId: string, key: AssessmentKey, value: string) {
    setBannerMessage(null);
    setDrafts((prev) => ({
      ...prev,
      [studentId]: {
        ...(prev[studentId] || {}),
        [key]: value,
      },
    }));
  }

  const dirtyStudentIds = useMemo(() => {
    const dirty = new Set<string>();
    for (const student of students) {
      const draft = drafts[student.studentId];
      if (!draft) continue;
      for (const item of student.assessments) {
        const currentStr = item.rawScore !== null ? String(item.rawScore) : '';
        if ((draft[item.key] ?? '').trim() !== currentStr) {
          dirty.add(student.studentId);
          break;
        }
      }
    }
    return dirty;
  }, [students, drafts]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((s) => {
      if (classFilter !== 'ALL' && s.classGroup !== classFilter) return false;
      if (!q) return true;
      return (
        s.studentId.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q)
      );
    });
  }, [students, classFilter, searchQuery]);

  const stats = useMemo(() => {
    let dit2d = 0;
    let dit2f = 0;
    let recordedScores = 0;
    let totalCaSum = 0;
    let studentsWithAnyGrade = 0;

    for (const s of students) {
      if (s.classGroup === 'DIT2D') dit2d += 1;
      if (s.classGroup === 'DIT2F') dit2f += 1;
      recordedScores += s.gradedCount;
      if (s.gradedCount > 0) {
        totalCaSum += s.totalWeighted;
        studentsWithAnyGrade += 1;
      }
    }

    const avgCa =
      studentsWithAnyGrade > 0 ? totalCaSum / studentsWithAnyGrade : 0;

    return {
      total: students.length,
      dit2d,
      dit2f,
      recordedScores,
      possibleScores: students.length * ASSESSMENT_DEFINITIONS.length,
      avgCa,
      studentsWithAnyGrade,
    };
  }, [students]);

  async function handleSaveAll() {
    if (!lecturerToken || dirtyStudentIds.size === 0) return;
    setBannerMessage(null);

    const updates: Array<{ studentId: string; marks: StudentMarks }> = [];
    for (const studentId of dirtyStudentIds) {
      const draft = drafts[studentId];
      if (!draft) continue;
      const marks = {} as StudentMarks;
      for (const def of ASSESSMENT_DEFINITIONS) {
        const parsed = parseDraftNumber(draft[def.key] ?? '');
        if (parsed === 'invalid') {
          setBannerMessage({
            type: 'error',
            text: `Invalid mark for ${studentId} (${def.label}). Marks must be between 0 and 100.`,
          });
          return;
        }
        marks[def.key] = parsed;
      }
      updates.push({ studentId, marks });
    }

    setSaving(true);
    try {
      const res = await fetch('/api/lecturer/marks', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${lecturerToken}`,
        },
        body: JSON.stringify({ updates }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBannerMessage({
          type: 'error',
          text: data.error || 'Failed to save marks.',
        });
        return;
      }

      const updatedList: StudentResultSummary[] = data.students || [];
      setStudents(updatedList);
      const nextDrafts: DraftMap = {};
      for (const s of updatedList) {
        nextDrafts[s.studentId] = studentToDraft(s);
      }
      setDrafts(nextDrafts);
      setBannerMessage({
        type: 'success',
        text: `Saved marks for ${data.updatedCount} student${data.updatedCount === 1 ? '' : 's'}.`,
      });
    } catch {
      setBannerMessage({
        type: 'error',
        text: 'Network error while saving marks.',
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleDownloadCsv(templateOnly: boolean) {
    if (!lecturerToken) return;
    setBannerMessage(null);
    try {
      const url = templateOnly
        ? '/api/lecturer/export-csv?template=1'
        : '/api/lecturer/export-csv';
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${lecturerToken}` },
      });
      if (!res.ok) {
        setBannerMessage({ type: 'error', text: 'Failed to export CSV file.' });
        return;
      }
      const blob = await res.blob();
      const downloadUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = downloadUrl;
      anchor.download = templateOnly
        ? 'DFC20283_Marks_Template.csv'
        : 'DFC20283_Continuous_Assessment_Results.csv';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(downloadUrl);
    } catch {
      setBannerMessage({ type: 'error', text: 'Unable to download CSV file.' });
    }
  }

  async function runCsvImport(csvText: string) {
    if (!lecturerToken || !csvText.trim()) return;
    setBannerMessage(null);
    setImporting(true);
    try {
      const res = await fetch('/api/lecturer/import-csv', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${lecturerToken}`,
        },
        body: JSON.stringify({ csvText }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBannerMessage({
          type: 'error',
          text: data.error || 'CSV import failed.',
        });
        return;
      }

      const updatedList: StudentResultSummary[] = data.students || [];
      setStudents(updatedList);
      const nextDrafts: DraftMap = {};
      for (const s of updatedList) {
        nextDrafts[s.studentId] = studentToDraft(s);
      }
      setDrafts(nextDrafts);
      setCsvPasteText('');
      setShowImportPanel(false);

      const extraNote =
        data.errors?.length > 0
          ? ` (${data.errors.length} row issue${data.errors.length === 1 ? '' : 's'} skipped: ${data.errors[0]})`
          : '';
      setBannerMessage({
        type: data.errors?.length > 0 ? 'error' : 'success',
        text: `Imported marks for ${data.updatedCount} student${data.updatedCount === 1 ? '' : 's'}.${extraNote}`,
      });
    } catch {
      setBannerMessage({ type: 'error', text: 'Network error during CSV import.' });
    } finally {
      setImporting(false);
    }
  }

  async function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBannerMessage(null);

    const lower = file.name.toLowerCase();
    if (lower.endsWith('.xlsx')) {
      try {
        const buffer = await file.arrayBuffer();
        const sheets = await parseExcelWorkbook(buffer);
        if (sheets.length === 0) {
          setBannerMessage({
            type: 'error',
            text: 'No sheets with Student IDs (NO. PEND) and numeric marks were found in this workbook.',
          });
          return;
        }
        const preferred =
          sheets.find((s) => s.inferredAssessment !== null) ?? sheets[0];
        setWorkbookSheets(sheets);
        setSelectedSheetName(preferred.name);
        setSelectedAssessmentKey(preferred.inferredAssessment ?? 'quiz1');
        setSelectedScoreColIndex(preferred.candidateColumns[0]?.colIndex ?? 0);
        setCsvPasteText('');
        setShowImportPanel(true);
      } catch {
        setBannerMessage({
          type: 'error',
          text: 'Could not read Excel workbook. Please verify the file is a valid .xlsx workbook.',
        });
      }
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      setWorkbookSheets([]);
      setCsvPasteText(text);
      setShowImportPanel(true);
    };
    reader.readAsText(file);
  }

  const activeWorkbookSheet = useMemo(
    () => workbookSheets.find((s) => s.name === selectedSheetName) ?? null,
    [workbookSheets, selectedSheetName]
  );

  const matchedWorkbookUpdates = useMemo(() => {
    if (!activeWorkbookSheet || !selectedScoreColIndex) return [];
    const enrolledIds = new Set(students.map((s) => s.studentId));
    const list: Array<{ studentId: string; studentName: string; mark: number }> = [];
    for (const row of activeWorkbookSheet.rows) {
      if (!enrolledIds.has(row.studentId)) continue;
      const mark = row.cells[selectedScoreColIndex];
      if (typeof mark === 'number' && Number.isFinite(mark)) {
        list.push({
          studentId: row.studentId,
          studentName: row.studentName,
          mark,
        });
      }
    }
    return list;
  }, [activeWorkbookSheet, selectedScoreColIndex, students]);

  async function applyWorkbookImport() {
    if (!lecturerToken || matchedWorkbookUpdates.length === 0) return;
    setBannerMessage(null);
    setImporting(true);
    try {
      const updates = matchedWorkbookUpdates.map((item) => ({
        studentId: item.studentId,
        marks: { [selectedAssessmentKey]: item.mark },
      }));

      const res = await fetch('/api/lecturer/marks', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${lecturerToken}`,
        },
        body: JSON.stringify({ updates }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBannerMessage({
          type: 'error',
          text: data.error || 'Failed to import workbook marks.',
        });
        return;
      }

      const updatedList: StudentResultSummary[] = data.students || [];
      setStudents(updatedList);
      const nextDrafts: DraftMap = {};
      for (const s of updatedList) {
        nextDrafts[s.studentId] = studentToDraft(s);
      }
      setDrafts(nextDrafts);
      setWorkbookSheets([]);
      setShowImportPanel(false);
      const assessmentLabel =
        ASSESSMENT_DEFINITIONS.find((d) => d.key === selectedAssessmentKey)?.label ??
        selectedAssessmentKey;
      setBannerMessage({
        type: 'success',
        text: `Imported ${assessmentLabel} marks for ${data.updatedCount} student${data.updatedCount === 1 ? '' : 's'} from sheet "${selectedSheetName}".`,
      });
    } catch {
      setBannerMessage({
        type: 'error',
        text: 'Network error while importing workbook marks.',
      });
    } finally {
      setImporting(false);
    }
  }

  function buildLivePreviewSummary(student: StudentResultSummary): StudentResultSummary {
    const draft = drafts[student.studentId];
    if (!draft) return student;
    const marks = {} as StudentMarks;
    for (const def of ASSESSMENT_DEFINITIONS) {
      const parsed = parseDraftNumber(draft[def.key] ?? '');
      marks[def.key] = parsed === 'invalid' ? null : parsed;
    }
    return computeStudentSummary({
      studentId: student.studentId,
      name: student.name,
      classGroup: student.classGroup,
      email: student.email,
      marks,
      updatedAt: student.updatedAt,
    });
  }

  if (!lecturerToken) {
    return (
      <main className="mx-auto max-w-xl px-4 py-12 sm:px-6 lg:py-20">
        <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <Lock className="h-3.5 w-3.5 text-blue-700" />
            <span>{COURSE_INFO.code}</span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span>{COURSE_INFO.lecturer}</span>
          </div>

          <h1 className="mt-3 font-display text-2xl font-bold text-slate-900">
            {authMode === 'unclaimed'
              ? 'Set Up Lecturer Gradebook Passcode'
              : 'Lecturer Gradebook Sign In'}
          </h1>

          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            {authMode === 'unclaimed'
              ? 'Create a passcode to protect the class gradebook for DIT2D and DIT2F. You will use this passcode to enter, import, and publish assessment marks.'
              : 'Enter your lecturer passcode to manage continuous assessment marks for DIT2D and DIT2F.'}
          </p>

          {authStatusLoading ? (
            <div className="mt-6 py-8 text-center text-sm text-slate-500">
              Checking gradebook configuration...
            </div>
          ) : (
            <form onSubmit={handleAuthSubmit} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="lecturer-passcode"
                  className="block text-sm font-medium text-slate-800 mb-1.5"
                >
                  {authMode === 'unclaimed' ? 'New Lecturer Passcode' : 'Passcode'}
                </label>
                <input
                  id="lecturer-passcode"
                  type="password"
                  autoComplete={authMode === 'unclaimed' ? 'new-password' : 'current-password'}
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                  required
                />
              </div>

              {authMode === 'unclaimed' && (
                <div>
                  <label
                    htmlFor="lecturer-passcode-confirm"
                    className="block text-sm font-medium text-slate-800 mb-1.5"
                  >
                    Confirm Passcode
                  </label>
                  <input
                    id="lecturer-passcode-confirm"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPasscode}
                    onChange={(e) => setConfirmPasscode(e.target.value)}
                    placeholder="Re-enter passcode"
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                    required
                  />
                </div>
              )}

              {authError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                  <span>{authError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full min-h-[44px] rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 disabled:opacity-60 transition-colors"
              >
                {authSubmitting
                  ? 'Verifying...'
                  : authMode === 'unclaimed'
                    ? 'Save Passcode & Open Gradebook'
                    : 'Open Gradebook'}
              </button>
            </form>
          )}
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Header & Summary Strip */}
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-x-2.5 text-xs font-medium text-slate-500">
              <span className="font-mono text-blue-700">{COURSE_INFO.code}</span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>{COURSE_INFO.title}</span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>Session {COURSE_INFO.session}</span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>Section {COURSE_INFO.section}</span>
            </div>
            <h1 className="mt-1.5 font-display text-2xl font-bold text-slate-900 sm:text-3xl">
              Continuous Assessment Gradebook
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => handleDownloadCsv(true)}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 transition-colors"
            >
              <Download className="h-3.5 w-3.5 shrink-0" />
              <span>Marks Template CSV</span>
            </button>

            <button
              type="button"
              onClick={() => setShowImportPanel((v) => !v)}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 transition-colors"
            >
              <Upload className="h-3.5 w-3.5 shrink-0" />
              <span>Import Workbook / CSV</span>
            </button>

            <button
              type="button"
              onClick={() => handleDownloadCsv(false)}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 transition-colors"
            >
              <Download className="h-3.5 w-3.5 shrink-0" />
              <span>Export Results</span>
            </button>

            <button
              type="button"
              onClick={handleSaveAll}
              disabled={saving || dirtyStudentIds.size === 0}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 hover:bg-blue-800 disabled:bg-slate-300 disabled:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 transition-colors"
            >
              <Save className="h-3.5 w-3.5 shrink-0" />
              <span>
                {saving
                  ? 'Saving...'
                  : dirtyStudentIds.size > 0
                    ? `Save Changes (${dirtyStudentIds.size})`
                    : 'All Saved'}
              </span>
            </button>
          </div>
        </div>

        {/* 4-column flat summary strip */}
        <div className="grid grid-cols-2 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500">Enrolled Students</p>
            <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-slate-900">
              {stats.total}
            </p>
            <p className="mt-0.5 text-xs text-slate-500 font-mono tabular-nums">
              {stats.dit2d} DIT2D · {stats.dit2f} DIT2F
            </p>
          </div>

          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500">Assessments Recorded</p>
            <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-slate-900">
              {stats.recordedScores}
              <span className="ml-1 text-sm font-normal text-slate-400">
                / {stats.possibleScores}
              </span>
            </p>
            <p className="mt-0.5 text-xs text-slate-500">Across 6 components</p>
          </div>

          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500">Graded Class Average</p>
            <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-slate-900">
              {stats.studentsWithAnyGrade > 0 ? stats.avgCa.toFixed(2) : '—'}
              <span className="ml-1 text-sm font-normal text-slate-400">
                / {TOTAL_CA_WEIGHT}
              </span>
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              {stats.studentsWithAnyGrade} student{stats.studentsWithAnyGrade === 1 ? '' : 's'} with marks
            </p>
          </div>

          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500">Pending Edits</p>
            <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-slate-900">
              {dirtyStudentIds.size}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              {dirtyStudentIds.size > 0 ? 'Unsaved student rows' : 'Gradebook up to date'}
            </p>
          </div>
        </div>
      </div>

      {/* Feedback Banner */}
      {bannerMessage && (
        <div
          role={bannerMessage.type === 'error' ? 'alert' : 'status'}
          className={`mt-6 flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm ${
            bannerMessage.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          {bannerMessage.type === 'error' ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          )}
          <span>{bannerMessage.text}</span>
        </div>
      )}

      {/* Workbook / CSV Import Panel */}
      {showImportPanel && (
        <section className="mt-6 rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Import Marks from Excel Workbook or CSV
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Choose your <span className="font-mono">.xlsx</span> workbook (e.g. containing the QUIZ 1 sheet)
                or upload/paste a <span className="font-mono">.csv</span> file.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={handleFileSelected}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Choose .xlsx or .csv File</span>
              </button>
            </div>
          </div>

          {workbookSheets.length > 0 && activeWorkbookSheet ? (
            <div className="space-y-4 border-t border-slate-100 pt-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="workbook-sheet-select"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Workbook Sheet
                  </label>
                  <select
                    id="workbook-sheet-select"
                    value={selectedSheetName}
                    onChange={(e) => {
                      const next = workbookSheets.find((s) => s.name === e.target.value);
                      setSelectedSheetName(e.target.value);
                      if (next) {
                        if (next.inferredAssessment) {
                          setSelectedAssessmentKey(next.inferredAssessment);
                        }
                        setSelectedScoreColIndex(next.candidateColumns[0]?.colIndex ?? 0);
                      }
                    }}
                    className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                  >
                    {workbookSheets.map((sheet) => (
                      <option key={sheet.name} value={sheet.name}>
                        {sheet.name} ({sheet.rows.length} rows)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="workbook-assessment-select"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Target Assessment
                  </label>
                  <select
                    id="workbook-assessment-select"
                    value={selectedAssessmentKey}
                    onChange={(e) =>
                      setSelectedAssessmentKey(e.target.value as AssessmentKey)
                    }
                    className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                  >
                    {ASSESSMENT_DEFINITIONS.map((def) => (
                      <option key={def.key} value={def.key}>
                        {def.label} (/{def.maxRaw} → {def.weight} marks)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="workbook-column-select"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Score Column (/100)
                  </label>
                  <select
                    id="workbook-column-select"
                    value={selectedScoreColIndex}
                    onChange={(e) => setSelectedScoreColIndex(Number(e.target.value))}
                    className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                  >
                    {activeWorkbookSheet.candidateColumns.map((col) => (
                      <option key={col.colIndex} value={col.colIndex}>
                        {col.label} (e.g. {col.sampleValues.join(', ')})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700">
                Matched <span className="font-mono font-semibold">{matchedWorkbookUpdates.length}</span>{' '}
                enrolled students with numeric scores from sheet{' '}
                <span className="font-mono font-semibold">{activeWorkbookSheet.name}</span>.
                {matchedWorkbookUpdates.length > 0 && (
                  <span className="ml-2 text-slate-500">
                    Sample: {matchedWorkbookUpdates.slice(0, 3).map((m) => `${m.studentId}: ${m.mark}`).join(' · ')}
                  </span>
                )}
              </div>

              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setWorkbookSheets([]);
                    setShowImportPanel(false);
                  }}
                  className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={importing || matchedWorkbookUpdates.length === 0}
                  onClick={applyWorkbookImport}
                  className="min-h-[38px] rounded-lg bg-blue-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 transition-colors"
                >
                  {importing
                    ? 'Importing...'
                    : `Import ${matchedWorkbookUpdates.length} Marks`}
                </button>
              </div>
            </div>
          ) : (
            <>
              <textarea
                rows={5}
                value={csvPasteText}
                onChange={(e) => setCsvPasteText(e.target.value)}
                placeholder="NO. PEND,QUIZ 1,QUIZ 2,TEST,PRACTICAL WORK 1,PRACTICAL WORK 2,MINI PROJECT&#10;01DIT26F1006,85,88,76,90,92,84"
                className="w-full rounded-lg border border-slate-300 bg-slate-50 p-3 font-mono text-xs text-slate-900 focus:border-blue-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-700/20"
              />

              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowImportPanel(false)}
                  className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={importing || !csvPasteText.trim()}
                  onClick={() => runCsvImport(csvPasteText)}
                  className="min-h-[38px] rounded-lg bg-blue-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 transition-colors"
                >
                  {importing ? 'Importing...' : 'Apply Imported Marks'}
                </button>
              </div>
            </>
          )}
        </section>
      )}

      {/* Filter & Search Toolbar */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
        <div
          role="tablist"
          aria-label="Filter by class"
          className="inline-flex items-center gap-1 rounded-lg bg-slate-200/70 p-1"
        >
          {(
            [
              { id: 'ALL', label: `All (${stats.total})` },
              { id: 'DIT2D', label: `DIT2D (${stats.dit2d})` },
              { id: 'DIT2F', label: `DIT2F (${stats.dit2f})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={classFilter === tab.id}
              onClick={() => setClassFilter(tab.id)}
              className={`min-h-[34px] rounded-md px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                classFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search Student ID, name, or email..."
            aria-label="Search students"
            className="w-full min-h-[40px] rounded-lg border border-slate-300 bg-white pl-9 pr-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
          />
        </div>
      </div>

      {/* Gradebook Table */}
      <div className="mt-4 rounded-xl border border-slate-200 bg-white overflow-hidden">
        {loadingStudents ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Loading student roster and marks...
          </div>
        ) : filteredStudents.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No students match your current filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3.5 whitespace-nowrap">Student ID</th>
                  <th className="px-4 py-3.5 min-w-[220px]">Student Name</th>
                  <th className="px-3 py-3.5 whitespace-nowrap">Class</th>
                  {ASSESSMENT_DEFINITIONS.map((def) => (
                    <th key={def.key} className="px-2.5 py-3.5 text-right whitespace-nowrap">
                      <div>{def.shortLabel}</div>
                      <div className="font-mono text-[11px] font-normal text-slate-400">
                        /100 → /{def.weight}
                      </div>
                    </th>
                  ))}
                  <th className="px-4 py-3.5 text-right whitespace-nowrap">
                    <div>Total CA</div>
                    <div className="font-mono text-[11px] font-normal text-slate-400">
                      / {TOTAL_CA_WEIGHT}
                    </div>
                  </th>
                  <th className="px-4 py-3.5 text-right whitespace-nowrap">View</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudents.map((student) => {
                  const isDirty = dirtyStudentIds.has(student.studentId);
                  const draft = drafts[student.studentId] || studentToDraft(student);
                  const liveSummary = buildLivePreviewSummary(student);

                  return (
                    <tr
                      key={student.studentId}
                      className={`transition-colors ${
                        isDirty ? 'bg-blue-50/40' : 'hover:bg-slate-50/70'
                      }`}
                    >
                      <td className="px-4 py-2.5 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                        {student.studentId}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-900 truncate max-w-[260px]">
                          {student.name}
                        </div>
                        <div className="text-xs text-slate-400 truncate max-w-[260px]">
                          {student.email}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {student.classGroup}
                      </td>
                      {ASSESSMENT_DEFINITIONS.map((def) => {
                        const rawVal = draft[def.key] ?? '';
                        const invalid = parseDraftNumber(rawVal) === 'invalid';
                        return (
                          <td key={def.key} className="px-2 py-2 text-right">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step="0.5"
                              value={rawVal}
                              placeholder="—"
                              aria-label={`${student.name} ${def.label} mark out of 100`}
                              onChange={(e) =>
                                handleMarkChange(student.studentId, def.key, e.target.value)
                              }
                              className={`w-20 min-h-[36px] rounded-md border px-2 py-1 text-right font-mono tabular-nums text-xs text-slate-900 focus:outline-none focus:ring-2 ${
                                invalid
                                  ? 'border-red-400 bg-red-50 focus:ring-red-500/20'
                                  : 'border-slate-300 bg-white focus:border-blue-700 focus:ring-blue-700/20'
                              }`}
                            />
                          </td>
                        );
                      })}
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                        {liveSummary.totalWeighted.toFixed(2)}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onPreviewStudent(liveSummary)}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 transition-colors"
                        >
                          <Eye className="h-3.5 w-3.5 shrink-0" />
                          <span>Cards</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </main>
  );
};
