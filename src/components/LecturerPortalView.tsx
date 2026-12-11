import React, { useEffect, useMemo, useRef, useState } from 'react';
import { signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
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
import { auth, db, googleProvider } from '../firebase';
import {
  ASSESSMENT_DEFINITIONS,
  COURSE_INFO,
  TOTAL_CA_WEIGHT,
  computeStudentSummary,
  createEmptyMarks,
  type AssessmentKey,
  type StudentMarks,
  type StudentResultSummary,
} from '../types/assessment';
import { OperationType, handleFirestoreError } from '../utils/firestoreErrors';
import { computeSlipId } from '../utils/slipHash';
import {
  parseExcelWorkbook,
  type ParsedWorkbookSheet,
} from '../utils/workbookParser';

const AUTHORIZED_LECTURER_EMAIL = 'nurlianamusa@puo.mypolycc.edu.my';

interface LecturerPortalViewProps {
  authReady: boolean;
  lecturerUser: User | null;
  onPreviewStudent: (student: StudentResultSummary) => void;
}

interface RosterEntry {
  studentId: string;
  name: string;
  classGroup: 'DIT2D' | 'DIT2F';
  email: string;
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

function sanitizeScore(value: unknown): number | null | 'invalid' {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 'invalid';
  }
  if (value < 0 || value > 100) {
    return 'invalid';
  }
  return Number(value.toFixed(2));
}

function normalizeWhitespace(value: string): string {
  return value.replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim();
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}

function mapCsvHeaderToKey(header: string): AssessmentKey | 'studentId' | null {
  const norm = normalizeWhitespace(header)
    .toUpperCase()
    .replace(/[._]/g, ' ')
    .replace(/\s+/g, ' ');
  if (
    norm === 'NO PEND' ||
    norm === 'NO. PEND' ||
    norm === 'STUDENT ID' ||
    norm === 'MATRIC NO' ||
    norm === 'ID'
  ) {
    return 'studentId';
  }
  if (norm === 'QUIZ 1' || norm === 'QUIZ1' || norm === 'Q1') return 'quiz1';
  if (norm === 'QUIZ 2' || norm === 'QUIZ2' || norm === 'Q2') return 'quiz2';
  if (norm === 'TEST' || norm === 'TEST 1') return 'test';
  if (
    norm === 'PRACTICAL WORK 1' ||
    norm === 'PRACTICAL 1' ||
    norm === 'PW 1' ||
    norm === 'PW1'
  ) {
    return 'pw1';
  }
  if (
    norm === 'PRACTICAL WORK 2' ||
    norm === 'PRACTICAL 2' ||
    norm === 'PW 2' ||
    norm === 'PW2'
  ) {
    return 'pw2';
  }
  if (norm === 'MINI PROJECT' || norm === 'MINIPROJECT' || norm === 'PROJECT') {
    return 'miniProject';
  }
  return null;
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export const LecturerPortalView: React.FC<LecturerPortalViewProps> = ({
  authReady,
  lecturerUser,
  onPreviewStudent,
}) => {
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [students, setStudents] = useState<StudentResultSummary[]>([]);
  const [slipIdMap, setSlipIdMap] = useState<Record<string, string>>({});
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

  const isAuthorized = Boolean(
    lecturerUser &&
      lecturerUser.emailVerified &&
      lecturerUser.email?.trim().toLowerCase() === AUTHORIZED_LECTURER_EMAIL
  );

  // Enforce authorized lecturer account if another Google account signed in
  useEffect(() => {
    if (!authReady || !lecturerUser) return;
    if (!isAuthorized) {
      const signedInEmail = lecturerUser.email || 'unknown account';
      void signOut(auth).catch(() => undefined);
      setAuthError(
        `Access is restricted to ${AUTHORIZED_LECTURER_EMAIL}. You signed in as ${signedInEmail}.`
      );
    }
  }, [authReady, lecturerUser, isAuthorized]);

  // Load roster from backend + marks from Firestore once authorized
  useEffect(() => {
    if (!authReady || !isAuthorized || !lecturerUser) return;
    let cancelled = false;

    async function loadGradebookFromFirestore() {
      setLoadingStudents(true);
      setBannerMessage(null);
      try {
        // Ensure lecturer admin record exists in /admins/{uid}
        const adminPath = `admins/${lecturerUser!.uid}`;
        try {
          const adminRef = doc(db, 'admins', lecturerUser!.uid);
          const adminSnap = await getDoc(adminRef);
          if (!adminSnap.exists()) {
            await setDoc(adminRef, {
              email: lecturerUser!.email,
              role: 'lecturer',
              createdAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, adminPath);
        }

        const idToken = await lecturerUser!.getIdToken();
        const rosterRes = await fetch('/api/lecturer/roster', {
          headers: { Authorization: `Bearer ${idToken}` },
        });
        if (!rosterRes.ok) {
          const errBody = await rosterRes.json().catch(() => ({}));
          throw new Error(errBody.error || 'Failed to load student roster.');
        }

        const rosterData = (await rosterRes.json()) as { roster?: RosterEntry[] };
        const roster = rosterData.roster || [];

        const slipEntries = await Promise.all(
          roster.map(async (entry) => ({
            studentId: entry.studentId,
            slipId: await computeSlipId(entry.studentId, entry.email),
          }))
        );
        const nextSlipMap: Record<string, string> = {};
        for (const item of slipEntries) {
          nextSlipMap[item.studentId] = item.slipId;
        }

        const slipDocsById = new Map<
          string,
          { marks: StudentMarks; updatedAt: string | null }
        >();
        try {
          const slipsQuery = query(collection(db, 'gradeSlips'), limit(200));
          const snapshot = await getDocs(slipsQuery);
          snapshot.forEach((docSnap) => {
            const data = docSnap.data();
            const cleanMarks = createEmptyMarks();
            for (const def of ASSESSMENT_DEFINITIONS) {
              const s = sanitizeScore(data[def.key]);
              cleanMarks[def.key] = s === 'invalid' ? null : s;
            }
            const rawUpdatedAt = data.updatedAt;
            const updatedAt =
              rawUpdatedAt && typeof rawUpdatedAt.toDate === 'function'
                ? rawUpdatedAt.toDate().toISOString()
                : typeof rawUpdatedAt === 'string'
                  ? rawUpdatedAt
                  : null;
            slipDocsById.set(docSnap.id, { marks: cleanMarks, updatedAt });
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.LIST, 'gradeSlips');
        }

        if (cancelled) return;

        const summaries: StudentResultSummary[] = roster.map((entry) => {
          const slipId = nextSlipMap[entry.studentId];
          const saved = slipDocsById.get(slipId);
          return computeStudentSummary({
            studentId: entry.studentId,
            name: entry.name,
            classGroup: entry.classGroup,
            email: entry.email,
            marks: saved ? saved.marks : createEmptyMarks(),
            updatedAt: saved ? saved.updatedAt : null,
          });
        });

        const initialDrafts: DraftMap = {};
        for (const s of summaries) {
          initialDrafts[s.studentId] = studentToDraft(s);
        }

        setSlipIdMap(nextSlipMap);
        setStudents(summaries);
        setDrafts(initialDrafts);
      } catch (err) {
        if (!cancelled) {
          setBannerMessage({
            type: 'error',
            text:
              err instanceof Error
                ? err.message
                : 'Unable to load gradebook from Firestore.',
          });
        }
      } finally {
        if (!cancelled) {
          setLoadingStudents(false);
        }
      }
    }

    void loadGradebookFromFirestore();

    return () => {
      cancelled = true;
    };
  }, [authReady, isAuthorized, lecturerUser]);

  async function handleGoogleSignIn() {
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      const credential = await signInWithPopup(auth, googleProvider);
      const email = credential.user.email?.trim().toLowerCase();
      if (!credential.user.emailVerified || email !== AUTHORIZED_LECTURER_EMAIL) {
        await signOut(auth).catch(() => undefined);
        setAuthError(
          `Access is restricted to ${AUTHORIZED_LECTURER_EMAIL}. You signed in as ${
            credential.user.email || 'another account'
          }.`
        );
      }
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user') {
        setAuthError('Sign-in popup was closed before completing.');
      } else if (code === 'auth/unauthorized-domain') {
        setAuthError(
          `Domain "${window.location.hostname}" is not yet authorized in Firebase Authentication. Add "${window.location.hostname}" in Firebase Console → Authentication → Settings → Authorized domains.`
        );
      } else {
        setAuthError(
          err instanceof Error ? err.message : 'Unable to sign in with Google.'
        );
      }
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

  async function saveUpdatesToFirestore(
    updates: Array<{ studentId: string; marks: StudentMarks }>
  ): Promise<StudentResultSummary[]> {
    if (!lecturerUser || updates.length === 0) return students;

    const batch = writeBatch(db);
    const updatesById = new Map<string, StudentMarks>();

    for (const item of updates) {
      const slipId = slipIdMap[item.studentId];
      if (!slipId) continue;
      updatesById.set(item.studentId, item.marks);
      batch.set(doc(db, 'gradeSlips', slipId), {
        quiz1: item.marks.quiz1,
        quiz2: item.marks.quiz2,
        test: item.marks.test,
        pw1: item.marks.pw1,
        pw2: item.marks.pw2,
        miniProject: item.marks.miniProject,
        updatedAt: serverTimestamp(),
        updatedBy: lecturerUser.uid,
      });
    }

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'gradeSlips');
    }

    const nowIso = new Date().toISOString();
    const nextStudents = students.map((student) => {
      const nextMarks = updatesById.get(student.studentId);
      if (!nextMarks) return student;
      return computeStudentSummary({
        studentId: student.studentId,
        name: student.name,
        classGroup: student.classGroup,
        email: student.email,
        marks: nextMarks,
        updatedAt: nowIso,
      });
    });

    const nextDrafts: DraftMap = {};
    for (const s of nextStudents) {
      nextDrafts[s.studentId] = studentToDraft(s);
    }

    setStudents(nextStudents);
    setDrafts(nextDrafts);
    return nextStudents;
  }

  async function handleSaveAll() {
    if (!isAuthorized || dirtyStudentIds.size === 0) return;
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
      await saveUpdatesToFirestore(updates);
      setBannerMessage({
        type: 'success',
        text: `Saved marks for ${updates.length} student${updates.length === 1 ? '' : 's'} to Firestore.`,
      });
    } catch (err) {
      setBannerMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save marks to Firestore.',
      });
    } finally {
      setSaving(false);
    }
  }

  function handleDownloadCsv(templateOnly: boolean) {
    setBannerMessage(null);
    let csv = '';
    if (templateOnly) {
      const header = [
        'NO. PEND',
        'NAMA PELAJAR',
        'KELAS',
        'QUIZ 1',
        'QUIZ 2',
        'TEST',
        'PRACTICAL WORK 1',
        'PRACTICAL WORK 2',
        'MINI PROJECT',
      ];
      const rows = students.map((s) => {
        const byKey = new Map(s.assessments.map((a) => [a.key, a.rawScore]));
        return [
          s.studentId,
          s.name,
          s.classGroup,
          byKey.get('quiz1') ?? '',
          byKey.get('quiz2') ?? '',
          byKey.get('test') ?? '',
          byKey.get('pw1') ?? '',
          byKey.get('pw2') ?? '',
          byKey.get('miniProject') ?? '',
        ]
          .map(escapeCsvCell)
          .join(',');
      });
      csv = [header.join(','), ...rows].join('\r\n');
    } else {
      const header = [
        'NO. PEND',
        'NAMA PELAJAR',
        'KELAS',
        'EMAIL',
        'QUIZ 1 (/100)',
        'QUIZ 1 (/5)',
        'QUIZ 2 (/100)',
        'QUIZ 2 (/5)',
        'TEST (/100)',
        'TEST (/15)',
        'PRACTICAL WORK 1 (/100)',
        'PRACTICAL WORK 1 (/10)',
        'PRACTICAL WORK 2 (/100)',
        'PRACTICAL WORK 2 (/10)',
        'MINI PROJECT (/100)',
        'MINI PROJECT (/25)',
        'TOTAL CA (/70)',
      ];
      const rows = students.map((s) => {
        const byKey = new Map(s.assessments.map((a) => [a.key, a]));
        const q1 = byKey.get('quiz1');
        const q2 = byKey.get('quiz2');
        const t = byKey.get('test');
        const p1 = byKey.get('pw1');
        const p2 = byKey.get('pw2');
        const mp = byKey.get('miniProject');

        return [
          s.studentId,
          s.name,
          s.classGroup,
          s.email,
          q1?.rawScore ?? '',
          q1?.weightedScore ?? '',
          q2?.rawScore ?? '',
          q2?.weightedScore ?? '',
          t?.rawScore ?? '',
          t?.weightedScore ?? '',
          p1?.rawScore ?? '',
          p1?.weightedScore ?? '',
          p2?.rawScore ?? '',
          p2?.weightedScore ?? '',
          mp?.rawScore ?? '',
          mp?.weightedScore ?? '',
          s.totalWeighted,
        ]
          .map(escapeCsvCell)
          .join(',');
      });
      csv = [header.join(','), ...rows].join('\r\n');
    }

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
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
  }

  async function runCsvImport(csvText: string) {
    if (!isAuthorized || !csvText.trim()) return;
    setBannerMessage(null);

    const lines = csvText.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) {
      setBannerMessage({
        type: 'error',
        text: 'CSV must include a header row and at least one student row.',
      });
      return;
    }

    let headerIndex = -1;
    let colMapping: Array<AssessmentKey | 'studentId' | null> = [];

    for (let i = 0; i < Math.min(lines.length, 15); i += 1) {
      const cols = parseCsvLine(lines[i]);
      const mapped = cols.map((c) => mapCsvHeaderToKey(c));
      if (mapped.includes('studentId')) {
        headerIndex = i;
        colMapping = mapped;
        break;
      }
    }

    if (headerIndex === -1) {
      setBannerMessage({
        type: 'error',
        text: 'Could not find a Student ID ("NO. PEND" or "Student ID") column in the CSV header.',
      });
      return;
    }

    const hasAnyAssessmentCol = colMapping.some(
      (m) => m !== null && m !== 'studentId'
    );
    if (!hasAnyAssessmentCol) {
      setBannerMessage({
        type: 'error',
        text: 'Could not find any assessment columns (Quiz 1, Quiz 2, Test, Practical Work 1, Practical Work 2, Mini Project).',
      });
      return;
    }

    const idColIndex = colMapping.indexOf('studentId');
    const studentById = new Map(students.map((s) => [s.studentId, s]));
    const updates: Array<{ studentId: string; marks: StudentMarks }> = [];
    const errors: string[] = [];

    for (let r = headerIndex + 1; r < lines.length; r += 1) {
      const cols = parseCsvLine(lines[r]);
      const studentId = normalizeWhitespace(cols[idColIndex] ?? '').toUpperCase();
      if (!studentId) continue;

      const existingStudent = studentById.get(studentId);
      if (!existingStudent) continue;

      let rowChanged = false;
      const nextMarks = createEmptyMarks();
      for (const item of existingStudent.assessments) {
        nextMarks[item.key] = item.rawScore;
      }

      for (let c = 0; c < colMapping.length; c += 1) {
        const key = colMapping[c];
        if (!key || key === 'studentId') continue;

        const cellRaw = normalizeWhitespace(cols[c] ?? '');
        if (cellRaw === '') continue;
        if (
          cellRaw === '-' ||
          cellRaw.toUpperCase() === 'CLEAR' ||
          cellRaw.toUpperCase() === 'NULL'
        ) {
          nextMarks[key] = null;
          rowChanged = true;
          continue;
        }

        const num = Number(cellRaw);
        const sanitized = sanitizeScore(num);
        if (sanitized === 'invalid') {
          errors.push(
            `Row ${r + 1} (${studentId}): "${cellRaw}" is not a valid mark (0–100).`
          );
        } else {
          nextMarks[key] = sanitized;
          rowChanged = true;
        }
      }

      if (rowChanged) {
        updates.push({ studentId, marks: nextMarks });
      }
    }

    if (updates.length === 0) {
      setBannerMessage({
        type: 'error',
        text:
          errors.length > 0
            ? errors[0]
            : 'No matching student marks were found to import.',
      });
      return;
    }

    setImporting(true);
    try {
      await saveUpdatesToFirestore(updates);
      setCsvPasteText('');
      setShowImportPanel(false);
      const extraNote =
        errors.length > 0
          ? ` (${errors.length} row issue${errors.length === 1 ? '' : 's'} skipped: ${errors[0]})`
          : '';
      setBannerMessage({
        type: errors.length > 0 ? 'error' : 'success',
        text: `Imported and saved marks for ${updates.length} student${updates.length === 1 ? '' : 's'} in Firestore.${extraNote}`,
      });
    } catch (err) {
      setBannerMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save imported CSV marks.',
      });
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
    if (!isAuthorized || matchedWorkbookUpdates.length === 0) return;
    setBannerMessage(null);

    const studentById = new Map(students.map((s) => [s.studentId, s]));
    const updates: Array<{ studentId: string; marks: StudentMarks }> = [];

    for (const item of matchedWorkbookUpdates) {
      const existingStudent = studentById.get(item.studentId);
      if (!existingStudent) continue;
      const sanitized = sanitizeScore(item.mark);
      if (sanitized === 'invalid') {
        setBannerMessage({
          type: 'error',
          text: `Invalid score (${item.mark}) for ${item.studentId}. Scores must be between 0 and 100.`,
        });
        return;
      }
      const nextMarks = createEmptyMarks();
      for (const a of existingStudent.assessments) {
        nextMarks[a.key] = a.rawScore;
      }
      nextMarks[selectedAssessmentKey] = sanitized;
      updates.push({ studentId: item.studentId, marks: nextMarks });
    }

    if (updates.length === 0) return;

    setImporting(true);
    try {
      await saveUpdatesToFirestore(updates);
      setWorkbookSheets([]);
      setShowImportPanel(false);
      const assessmentLabel =
        ASSESSMENT_DEFINITIONS.find((d) => d.key === selectedAssessmentKey)?.label ??
        selectedAssessmentKey;
      setBannerMessage({
        type: 'success',
        text: `Imported and saved ${assessmentLabel} marks for ${updates.length} student${updates.length === 1 ? '' : 's'} from sheet "${selectedSheetName}" to Firestore.`,
      });
    } catch (err) {
      setBannerMessage({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Failed to save workbook marks to Firestore.',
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

  if (!authReady || !isAuthorized) {
    return (
      <main className="bg-gray-100 py-12 lg:py-20">
        <div className="mx-auto max-w-xl px-4 sm:px-6">
          <div className="rounded-lg bg-white p-6 sm:p-8">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-blue-600">
              <Lock className="h-4 w-4 shrink-0" strokeWidth={2.5} />
              <span>{COURSE_INFO.code}</span>
              <span aria-hidden="true" className="text-gray-300">·</span>
              <span className="text-gray-600">{COURSE_INFO.lecturer}</span>
            </div>

            <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-gray-900 sm:text-3xl">
              Lecturer Gradebook Sign In
            </h1>

            <p className="mt-2 text-sm leading-relaxed text-gray-600">
              Sign in with your authorized Google lecturer account (
              <span className="font-mono font-semibold text-gray-900">
                {AUTHORIZED_LECTURER_EMAIL}
              </span>
              ) to import, edit, and permanently save assessment marks in Firestore.
            </p>

            {!authReady ? (
              <div className="mt-6 py-8 text-center text-sm font-medium text-gray-500">
                Initializing authentication...
              </div>
            ) : (
              <div className="mt-6 space-y-5">
                {authError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-md bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" strokeWidth={2.5} />
                    <span>{authError}</span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => void handleGoogleSignIn()}
                  disabled={authSubmitting}
                  className="flex w-full h-14 items-center justify-center gap-3 rounded-md bg-blue-600 px-6 text-base font-bold text-white hover:bg-blue-700 hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-500 disabled:opacity-60 transition-all duration-200"
                >
                  <span>
                    {authSubmitting ? 'Signing in...' : 'Sign in with Google'}
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      </main>
    );
  }

  return (
    <main>
      {/* Flat Blue Header Block */}
      <section className="relative overflow-hidden bg-blue-600 text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-white/10"
        />
        <div className="relative mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div>
              <div className="flex flex-wrap items-center gap-x-2.5 text-xs font-semibold uppercase tracking-wider text-blue-100">
                <span className="font-mono">{COURSE_INFO.code}</span>
                <span aria-hidden="true">·</span>
                <span>{COURSE_INFO.title}</span>
                <span aria-hidden="true">·</span>
                <span>Session {COURSE_INFO.session}</span>
              </div>
              <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                Continuous Assessment Gradebook
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => handleDownloadCsv(true)}
                className="inline-flex h-11 items-center gap-2 rounded-md bg-white/15 px-4 text-xs font-bold text-white whitespace-nowrap shrink-0 hover:bg-white/25 hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-white transition-all duration-200"
              >
                <Download className="h-4 w-4 shrink-0" strokeWidth={2.25} />
                <span>Marks Template CSV</span>
              </button>

              <button
                type="button"
                onClick={() => setShowImportPanel((v) => !v)}
                className="inline-flex h-11 items-center gap-2 rounded-md bg-white/15 px-4 text-xs font-bold text-white whitespace-nowrap shrink-0 hover:bg-white/25 hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-white transition-all duration-200"
              >
                <Upload className="h-4 w-4 shrink-0" strokeWidth={2.25} />
                <span>Import Workbook / CSV</span>
              </button>

              <button
                type="button"
                onClick={() => handleDownloadCsv(false)}
                className="inline-flex h-11 items-center gap-2 rounded-md bg-white/15 px-4 text-xs font-bold text-white whitespace-nowrap shrink-0 hover:bg-white/25 hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-white transition-all duration-200"
              >
                <Download className="h-4 w-4 shrink-0" strokeWidth={2.25} />
                <span>Export Results</span>
              </button>

              <button
                type="button"
                onClick={() => void handleSaveAll()}
                disabled={saving || dirtyStudentIds.size === 0}
                className="inline-flex h-11 items-center gap-2 rounded-md bg-emerald-500 px-5 text-xs font-bold text-white whitespace-nowrap shrink-0 hover:bg-emerald-600 hover:scale-105 disabled:bg-white/20 disabled:text-blue-100 disabled:hover:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-white transition-all duration-200"
              >
                <Save className="h-4 w-4 shrink-0" strokeWidth={2.5} />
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
        </div>
      </section>

      {/* Main Gray-100 Workspace */}
      <section className="bg-gray-100 py-8">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-6">
          {/* Multi-color Flat Stat Blocks */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div className="rounded-lg bg-white p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                Enrolled Students
              </p>
              <p className="mt-1.5 font-mono tabular-nums text-3xl font-extrabold text-blue-600">
                {stats.total}
              </p>
              <p className="mt-1 text-xs font-medium text-gray-500 font-mono tabular-nums">
                {stats.dit2d} DIT2D · {stats.dit2f} DIT2F
              </p>
            </div>

            <div className="rounded-lg bg-white p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                Assessments Recorded
              </p>
              <p className="mt-1.5 font-mono tabular-nums text-3xl font-extrabold text-emerald-600">
                {stats.recordedScores}
                <span className="ml-1 text-base font-bold text-gray-400">
                  / {stats.possibleScores}
                </span>
              </p>
              <p className="mt-1 text-xs font-medium text-gray-500">
                Across 6 components
              </p>
            </div>

            <div className="rounded-lg bg-white p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                Graded Class Average
              </p>
              <p className="mt-1.5 font-mono tabular-nums text-3xl font-extrabold text-amber-600">
                {stats.studentsWithAnyGrade > 0 ? stats.avgCa.toFixed(2) : '—'}
                <span className="ml-1 text-base font-bold text-gray-400">
                  / {TOTAL_CA_WEIGHT}
                </span>
              </p>
              <p className="mt-1 text-xs font-medium text-gray-500">
                {stats.studentsWithAnyGrade} student{stats.studentsWithAnyGrade === 1 ? '' : 's'} with marks
              </p>
            </div>

            <div className="rounded-lg bg-white p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                Pending Edits
              </p>
              <p className="mt-1.5 font-mono tabular-nums text-3xl font-extrabold text-gray-900">
                {dirtyStudentIds.size}
              </p>
              <p className="mt-1 text-xs font-medium text-gray-500">
                {dirtyStudentIds.size > 0 ? 'Unsaved student rows' : 'Synced with Firestore'}
              </p>
            </div>
          </div>

          {/* Feedback Banner */}
          {bannerMessage && (
            <div
              role={bannerMessage.type === 'error' ? 'alert' : 'status'}
              className={`flex items-start gap-2.5 rounded-lg px-4 py-3.5 text-sm font-semibold ${
                bannerMessage.type === 'error'
                  ? 'bg-amber-100 text-amber-950'
                  : 'bg-emerald-100 text-emerald-950'
              }`}
            >
              {bannerMessage.type === 'error' ? (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" strokeWidth={2.5} />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" strokeWidth={2.5} />
              )}
              <span>{bannerMessage.text}</span>
            </div>
          )}

          {/* Workbook / CSV Import Panel */}
          {showImportPanel && (
            <section className="rounded-lg bg-white p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-extrabold tracking-tight text-gray-900">
                    Import Marks from Excel Workbook or CSV
                  </h2>
                  <p className="mt-0.5 text-xs text-gray-600">
                    Choose your <span className="font-mono font-bold">.xlsx</span> workbook (e.g. containing the QUIZ 1 sheet)
                    or upload/paste a <span className="font-mono font-bold">.csv</span> file. Imported marks are saved permanently in Firestore.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                    onChange={(e) => void handleFileSelected(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex h-10 items-center gap-1.5 rounded-md bg-blue-50 px-4 text-xs font-bold text-blue-700 hover:bg-blue-100 hover:scale-105 transition-all duration-200"
                  >
                    <Upload className="h-4 w-4" strokeWidth={2.5} />
                    <span>Choose .xlsx or .csv File</span>
                  </button>
                </div>
              </div>

              {workbookSheets.length > 0 && activeWorkbookSheet ? (
                <div className="space-y-4 pt-2">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                      <label
                        htmlFor="workbook-sheet-select"
                        className="block text-xs font-semibold uppercase tracking-wider text-gray-700 mb-1.5"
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
                        className="w-full h-11 rounded-md border-2 border-transparent bg-gray-100 px-3 text-xs font-medium text-gray-900 focus:bg-white focus:border-blue-500 focus:outline-none"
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
                        className="block text-xs font-semibold uppercase tracking-wider text-gray-700 mb-1.5"
                      >
                        Target Assessment
                      </label>
                      <select
                        id="workbook-assessment-select"
                        value={selectedAssessmentKey}
                        onChange={(e) =>
                          setSelectedAssessmentKey(e.target.value as AssessmentKey)
                        }
                        className="w-full h-11 rounded-md border-2 border-transparent bg-gray-100 px-3 text-xs font-medium text-gray-900 focus:bg-white focus:border-blue-500 focus:outline-none"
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
                        className="block text-xs font-semibold uppercase tracking-wider text-gray-700 mb-1.5"
                      >
                        Score Column (/100)
                      </label>
                      <select
                        id="workbook-column-select"
                        value={selectedScoreColIndex}
                        onChange={(e) => setSelectedScoreColIndex(Number(e.target.value))}
                        className="w-full h-11 rounded-md border-2 border-transparent bg-gray-100 px-3 text-xs font-medium text-gray-900 focus:bg-white focus:border-blue-500 focus:outline-none"
                      >
                        {activeWorkbookSheet.candidateColumns.map((col) => (
                          <option key={col.colIndex} value={col.colIndex}>
                            {col.label} (e.g. {col.sampleValues.join(', ')})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="rounded-md bg-blue-50 px-4 py-3 text-xs font-medium text-gray-800">
                    Matched <span className="font-mono font-bold text-blue-700">{matchedWorkbookUpdates.length}</span>{' '}
                    enrolled students with numeric scores from sheet{' '}
                    <span className="font-mono font-bold">{activeWorkbookSheet.name}</span>.
                    {matchedWorkbookUpdates.length > 0 && (
                      <span className="ml-2 text-gray-600">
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
                      className="h-10 rounded-md bg-gray-100 px-4 text-xs font-bold text-gray-800 hover:bg-gray-200 transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={importing || matchedWorkbookUpdates.length === 0}
                      onClick={() => void applyWorkbookImport()}
                      className="h-10 rounded-md bg-blue-600 px-5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
                    >
                      {importing
                        ? 'Importing...'
                        : `Import & Save ${matchedWorkbookUpdates.length} Marks`}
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
                    className="w-full rounded-md border-2 border-transparent bg-gray-100 p-3.5 font-mono text-xs text-gray-900 placeholder:text-gray-400 focus:bg-white focus:border-blue-500 focus:outline-none"
                  />

                  <div className="flex items-center justify-end gap-3">
                    <button
                      type="button"
                      onClick={() => setShowImportPanel(false)}
                      className="h-10 rounded-md bg-gray-100 px-4 text-xs font-bold text-gray-800 hover:bg-gray-200 transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={importing || !csvPasteText.trim()}
                      onClick={() => void runCsvImport(csvPasteText)}
                      className="h-10 rounded-md bg-blue-600 px-5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
                    >
                      {importing ? 'Importing...' : 'Apply & Save Imported Marks'}
                    </button>
                  </div>
                </>
              )}
            </section>
          )}

          {/* Filter & Search Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div
              role="tablist"
              aria-label="Filter by class"
              className="inline-flex items-center gap-1 rounded-md bg-white p-1.5"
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
                  className={`h-9 rounded-md px-4 text-xs font-bold whitespace-nowrap shrink-0 transition-colors duration-150 ${
                    classFilter === tab.id
                      ? 'bg-blue-600 text-white'
                      : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-80">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Student ID, name, or email..."
                aria-label="Search students"
                className="w-full h-11 rounded-md border-2 border-transparent bg-white pl-10 pr-4 text-sm text-gray-900 placeholder:text-gray-400 focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Gradebook Table */}
          <div className="rounded-lg bg-white p-2 sm:p-4 overflow-hidden">
            {loadingStudents ? (
              <div className="p-10 text-center text-sm font-medium text-gray-500">
                Loading student roster and Firestore gradebook...
              </div>
            ) : filteredStudents.length === 0 ? (
              <div className="p-10 text-center text-sm font-medium text-gray-500">
                No students match your current filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-gray-100 text-xs font-bold uppercase tracking-wider text-gray-600">
                      <th className="rounded-l-md px-4 py-3.5 whitespace-nowrap">Student ID</th>
                      <th className="px-4 py-3.5 min-w-[220px]">Student Name</th>
                      <th className="px-3 py-3.5 whitespace-nowrap">Class</th>
                      {ASSESSMENT_DEFINITIONS.map((def) => (
                        <th key={def.key} className="px-2.5 py-3.5 text-right whitespace-nowrap">
                          <div>{def.shortLabel}</div>
                          <div className="font-mono text-[11px] font-medium text-gray-400">
                            /100 → /{def.weight}
                          </div>
                        </th>
                      ))}
                      <th className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div>Total CA</div>
                        <div className="font-mono text-[11px] font-medium text-gray-400">
                          / {TOTAL_CA_WEIGHT}
                        </div>
                      </th>
                      <th className="rounded-r-md px-4 py-3.5 text-right whitespace-nowrap">View</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y-2 divide-gray-100">
                    {filteredStudents.map((student) => {
                      const isDirty = dirtyStudentIds.has(student.studentId);
                      const draft = drafts[student.studentId] || studentToDraft(student);
                      const liveSummary = buildLivePreviewSummary(student);

                      return (
                        <tr
                          key={student.studentId}
                          className={`transition-colors duration-150 ${
                            isDirty ? 'bg-blue-50' : 'hover:bg-gray-50'
                          }`}
                        >
                          <td className="px-4 py-3 font-mono text-xs font-bold text-gray-900 whitespace-nowrap">
                            {student.studentId}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-bold text-gray-900 truncate max-w-[260px]">
                              {student.name}
                            </div>
                            <div className="text-xs text-gray-500 truncate max-w-[260px]">
                              {student.email}
                            </div>
                          </td>
                          <td className="px-3 py-3 font-mono text-xs font-semibold text-gray-600 whitespace-nowrap">
                            {student.classGroup}
                          </td>
                          {ASSESSMENT_DEFINITIONS.map((def) => {
                            const rawVal = draft[def.key] ?? '';
                            const invalid = parseDraftNumber(rawVal) === 'invalid';
                            return (
                              <td key={def.key} className="px-2 py-2.5 text-right">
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
                                  className={`w-20 h-9 rounded-md border-2 px-2 py-1 text-right font-mono tabular-nums text-xs font-semibold text-gray-900 focus:outline-none transition-colors duration-150 ${
                                    invalid
                                      ? 'border-amber-500 bg-amber-50'
                                      : 'border-transparent bg-gray-100 focus:bg-white focus:border-blue-500'
                                  }`}
                                />
                              </td>
                            );
                          })}
                          <td className="px-4 py-3 text-right font-mono tabular-nums font-extrabold text-blue-600 whitespace-nowrap">
                            {liveSummary.totalWeighted.toFixed(2)}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onPreviewStudent(liveSummary)}
                              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-gray-100 px-3 text-xs font-bold text-gray-900 hover:bg-blue-500 hover:text-white transition-colors duration-150"
                            >
                              <Eye className="h-3.5 w-3.5 shrink-0" strokeWidth={2.25} />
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
        </div>
      </section>
    </main>
  );
};
