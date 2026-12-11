import 'dotenv/config';
import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  ASSESSMENT_DEFINITIONS,
  computeStudentSummary,
  createEmptyMarks,
} from '../src/types/assessment.ts';
import type {
  AssessmentKey,
  StudentMarks,
  StudentRecord,
} from '../src/types/assessment.ts';

const ROSTER_FILENAMES = [
  {
    fileName: 'DIT2D_S22627_REKOD_PB_DFC20283_895e6a99',
    defaultClass: 'DIT2D' as const,
  },
  {
    fileName: 'DIT2F_S22627_REKOD_PB_DFC20283_830ba682',
    defaultClass: 'DIT2F' as const,
  },
];

// Session signing key from env with runtime-random fallback
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

interface SessionPayload {
  role: 'student' | 'lecturer';
  studentId?: string;
  exp: number;
}

interface LecturerAuthFile {
  salt: string;
  hash: string;
  createdAt: string;
}

function resolveDataDir(): string {
  if (process.env.VERCEL === '1') {
    return path.join(os.tmpdir(), 'dfc20283-data');
  }
  const localDir = path.resolve(process.cwd(), 'data');
  try {
    if (!fs.existsSync(localDir)) {
      fs.mkdirSync(localDir, { recursive: true });
    }
    fs.accessSync(localDir, fs.constants.W_OK);
    return localDir;
  } catch {
    return path.join(os.tmpdir(), 'dfc20283-data');
  }
}

function resolveRosterPath(fileName: string): string | null {
  const candidates = [
    path.resolve(process.cwd(), 'public', 'assets', 'aistudio', fileName),
    path.resolve(process.cwd(), 'assets', 'aistudio', fileName),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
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

function loadRosterStudents(): StudentRecord[] {
  const students: StudentRecord[] = [];
  const seenIds = new Set<string>();

  for (const source of ROSTER_FILENAMES) {
    const resolved = resolveRosterPath(source.fileName);
    if (!resolved) continue;

    const raw = fs.readFileSync(resolved, 'utf8');
    const lines = raw.split(/\r?\n/);
    let headerFound = false;

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;

      const cols = parseCsvLine(trimmed).map((c) => normalizeWhitespace(c));
      if (!headerFound) {
        if (
          cols[0]?.toUpperCase() === 'BIL' &&
          cols[1]?.toUpperCase() === 'NO. PEND'
        ) {
          headerFound = true;
        }
        continue;
      }

      const studentId = (cols[1] ?? '').toUpperCase();
      const name = cols[2] ?? '';
      const rawClass = (cols[3] ?? source.defaultClass).toUpperCase();
      const email = (cols[4] ?? '').toLowerCase();

      if (!studentId || !name || !email) continue;
      if (seenIds.has(studentId)) continue;
      seenIds.add(studentId);

      const classGroup: 'DIT2D' | 'DIT2F' =
        rawClass === 'DIT2F' ? 'DIT2F' : 'DIT2D';

      students.push({
        studentId,
        name,
        classGroup,
        email,
        marks: createEmptyMarks(),
        updatedAt: null,
      });
    }
  }

  return students;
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

function signToken(payload: Omit<SessionPayload, 'exp'>, ttlSeconds: number): string {
  const fullPayload: SessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as SessionPayload;
    if (!parsed || typeof parsed.exp !== 'number') return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    if (parsed.role !== 'student' && parsed.role !== 'lecturer') return null;
    return parsed;
  } catch {
    return null;
  }
}

function getBearerToken(req: express.Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token.length > 0 ? token : null;
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function mapCsvHeaderToKey(header: string): AssessmentKey | 'studentId' | null {
  const norm = normalizeWhitespace(header).toUpperCase().replace(/[._]/g, ' ').replace(/\s+/g, ' ');
  if (norm === 'NO PEND' || norm === 'NO. PEND' || norm === 'STUDENT ID' || norm === 'MATRIC NO' || norm === 'ID') {
    return 'studentId';
  }
  if (norm === 'QUIZ 1' || norm === 'QUIZ1' || norm === 'Q1') return 'quiz1';
  if (norm === 'QUIZ 2' || norm === 'QUIZ2' || norm === 'Q2') return 'quiz2';
  if (norm === 'TEST' || norm === 'TEST 1') return 'test';
  if (norm === 'PRACTICAL WORK 1' || norm === 'PRACTICAL 1' || norm === 'PW 1' || norm === 'PW1') return 'pw1';
  if (norm === 'PRACTICAL WORK 2' || norm === 'PRACTICAL 2' || norm === 'PW 2' || norm === 'PW2') return 'pw2';
  if (norm === 'MINI PROJECT' || norm === 'MINIPROJECT' || norm === 'PROJECT') return 'miniProject';
  return null;
}

export function createApp(): express.Express {
  const dataDir = resolveDataDir();
  const gradebookPath = path.join(dataDir, 'gradebook.json');
  const lecturerAuthPath = path.join(dataDir, 'lecturer-auth.json');

  function ensureDataDir(): void {
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
  }

  function persistGradebook(recordMap: Map<string, StudentRecord>): void {
    ensureDataDir();
    const records = Array.from(recordMap.values());
    const tmpPath = `${gradebookPath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(records, null, 2), 'utf8');
    fs.renameSync(tmpPath, gradebookPath);
  }

  function loadGradebook(): Map<string, StudentRecord> {
    ensureDataDir();
    const roster = loadRosterStudents();
    const savedMap = new Map<string, { marks: StudentMarks; updatedAt: string | null }>();

    if (fs.existsSync(gradebookPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(gradebookPath, 'utf8'));
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (item && typeof item.studentId === 'string' && item.marks) {
              const cleanMarks = createEmptyMarks();
              for (const def of ASSESSMENT_DEFINITIONS) {
                const s = sanitizeScore(item.marks[def.key]);
                cleanMarks[def.key] = s === 'invalid' ? null : s;
              }
              savedMap.set(item.studentId.toUpperCase(), {
                marks: cleanMarks,
                updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : null,
              });
            }
          }
        }
      } catch {
        // Fall back cleanly to roster defaults if unreadable
      }
    }

    const recordMap = new Map<string, StudentRecord>();
    for (const student of roster) {
      const saved = savedMap.get(student.studentId);
      if (saved) {
        student.marks = saved.marks;
        student.updatedAt = saved.updatedAt;
      }
      recordMap.set(student.studentId, student);
    }

    if (!fs.existsSync(gradebookPath)) {
      try {
        persistGradebook(recordMap);
      } catch {
        // Non-fatal in constrained serverless environments
      }
    }

    return recordMap;
  }

  function getLecturerAuthMode(): 'env' | 'claimed' | 'unclaimed' {
    const envPass = process.env.LECTURER_PASSCODE?.trim();
    if (envPass && envPass.length > 0) {
      return 'env';
    }
    if (fs.existsSync(lecturerAuthPath)) {
      try {
        const data = JSON.parse(fs.readFileSync(lecturerAuthPath, 'utf8')) as LecturerAuthFile;
        if (data && typeof data.salt === 'string' && typeof data.hash === 'string') {
          return 'claimed';
        }
      } catch {
        // Treat unreadable auth file as unclaimed
      }
    }
    return 'unclaimed';
  }

  function verifyLecturerPasscode(passcode: string): boolean {
    const envPass = process.env.LECTURER_PASSCODE?.trim();
    if (envPass && envPass.length > 0) {
      const a = crypto.createHash('sha256').update(passcode).digest();
      const b = crypto.createHash('sha256').update(envPass).digest();
      return crypto.timingSafeEqual(a, b);
    }
    if (!fs.existsSync(lecturerAuthPath)) return false;
    try {
      const data = JSON.parse(fs.readFileSync(lecturerAuthPath, 'utf8')) as LecturerAuthFile;
      if (!data?.salt || !data?.hash) return false;
      const derived = crypto.scryptSync(passcode, data.salt, 64);
      const stored = Buffer.from(data.hash, 'hex');
      if (derived.length !== stored.length) return false;
      return crypto.timingSafeEqual(derived, stored);
    } catch {
      return false;
    }
  }

  const gradebook = loadGradebook();
  const app = express();

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Block direct static downloads of raw student roster CSVs containing PII
  app.use('/assets/aistudio', (_req, res) => {
    res.status(403).json({ error: 'Direct access to roster files is disabled.' });
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, studentsLoaded: gradebook.size });
  });

  app.post('/api/student/login', (req, res) => {
    const rawId = req.body?.studentId;
    const rawEmail = req.body?.email;

    if (typeof rawId !== 'string' || typeof rawEmail !== 'string') {
      res.status(400).json({ error: 'Please provide both your Student ID and email address.' });
      return;
    }

    const studentId = normalizeWhitespace(rawId).toUpperCase();
    const email = normalizeWhitespace(rawEmail).toLowerCase();

    if (!studentId || !email || studentId.length > 32 || email.length > 120) {
      res.status(400).json({ error: 'Please enter a valid Student ID and email address.' });
      return;
    }

    const record = gradebook.get(studentId);
    const emailMatches =
      record !== undefined &&
      record.email.length === email.length &&
      crypto.timingSafeEqual(Buffer.from(record.email, 'utf8'), Buffer.from(email, 'utf8'));

    if (!record || !emailMatches) {
      res.status(401).json({
        error: 'No matching student record found. Please verify your Student ID and registered email address.',
      });
      return;
    }

    const token = signToken({ role: 'student', studentId: record.studentId }, 60 * 60 * 12);
    res.json({
      token,
      student: computeStudentSummary(record),
    });
  });

  app.get('/api/student/me', (req, res) => {
    const token = getBearerToken(req);
    const payload = token ? verifyToken(token) : null;

    if (!payload || payload.role !== 'student' || !payload.studentId) {
      res.status(401).json({ error: 'Unauthorized. Please sign in again.' });
      return;
    }

    const record = gradebook.get(payload.studentId);
    if (!record) {
      res.status(404).json({ error: 'Student record not found.' });
      return;
    }

    res.json({ student: computeStudentSummary(record) });
  });

  app.get('/api/lecturer/auth-status', (_req, res) => {
    const mode = getLecturerAuthMode();
    res.json({
      configured: mode !== 'unclaimed',
      mode,
    });
  });

  app.post('/api/lecturer/setup', (req, res) => {
    const mode = getLecturerAuthMode();
    if (mode !== 'unclaimed') {
      res.status(409).json({
        error: 'Lecturer passcode has already been configured. Please sign in.',
      });
      return;
    }

    const passcode = req.body?.passcode;
    if (typeof passcode !== 'string' || passcode.trim().length < 6 || passcode.length > 128) {
      res.status(400).json({
        error: 'Passcode must be at least 6 characters long.',
      });
      return;
    }

    ensureDataDir();
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(passcode.trim(), salt, 64).toString('hex');
    const authData: LecturerAuthFile = {
      salt,
      hash,
      createdAt: new Date().toISOString(),
    };

    try {
      fs.writeFileSync(lecturerAuthPath, JSON.stringify(authData, null, 2), {
        encoding: 'utf8',
        flag: 'wx',
      });
    } catch {
      res.status(409).json({
        error: 'Lecturer passcode was just configured. Please sign in.',
      });
      return;
    }

    const token = signToken({ role: 'lecturer' }, 60 * 60 * 12);
    res.json({ token });
  });

  app.post('/api/lecturer/login', (req, res) => {
    const mode = getLecturerAuthMode();
    if (mode === 'unclaimed') {
      res.status(400).json({
        error: 'Lecturer passcode is not configured yet. Please complete first-time setup.',
      });
      return;
    }

    const passcode = req.body?.passcode;
    if (typeof passcode !== 'string' || passcode.trim().length === 0 || passcode.length > 128) {
      res.status(400).json({ error: 'Please enter the lecturer passcode.' });
      return;
    }

    if (!verifyLecturerPasscode(passcode.trim())) {
      res.status(401).json({ error: 'Incorrect lecturer passcode.' });
      return;
    }

    const token = signToken({ role: 'lecturer' }, 60 * 60 * 12);
    res.json({ token });
  });

  const requireLecturer: express.RequestHandler = (req, res, next) => {
    const token = getBearerToken(req);
    const payload = token ? verifyToken(token) : null;
    if (!payload || payload.role !== 'lecturer') {
      res.status(401).json({ error: 'Lecturer authentication required.' });
      return;
    }
    next();
  };

  app.get('/api/lecturer/students', requireLecturer, (_req, res) => {
    const summaries = Array.from(gradebook.values()).map((s) =>
      computeStudentSummary(s)
    );
    res.json({ students: summaries });
  });

  app.put('/api/lecturer/marks', requireLecturer, (req, res) => {
    const updates = req.body?.updates;
    if (!Array.isArray(updates) || updates.length === 0 || updates.length > 200) {
      res.status(400).json({ error: 'Invalid marks update payload.' });
      return;
    }

    const now = new Date().toISOString();
    const validationErrors: string[] = [];
    const pendingUpdates: Array<{ student: StudentRecord; nextMarks: StudentMarks }> = [];

    for (const item of updates) {
      if (!item || typeof item.studentId !== 'string' || typeof item.marks !== 'object' || item.marks === null) {
        validationErrors.push('Malformed update entry.');
        continue;
      }
      const studentId = item.studentId.trim().toUpperCase();
      const record = gradebook.get(studentId);
      if (!record) {
        validationErrors.push(`Unknown Student ID: ${studentId}`);
        continue;
      }

      const nextMarks: StudentMarks = { ...record.marks };
      for (const def of ASSESSMENT_DEFINITIONS) {
        if (Object.prototype.hasOwnProperty.call(item.marks, def.key)) {
          const sanitized = sanitizeScore(item.marks[def.key]);
          if (sanitized === 'invalid') {
            validationErrors.push(
              `${studentId} (${def.label}): Mark must be between 0 and 100.`
            );
          } else {
            nextMarks[def.key] = sanitized;
          }
        }
      }
      pendingUpdates.push({ student: record, nextMarks });
    }

    if (validationErrors.length > 0) {
      res.status(400).json({ error: validationErrors[0], errors: validationErrors });
      return;
    }

    for (const entry of pendingUpdates) {
      entry.student.marks = entry.nextMarks;
      entry.student.updatedAt = now;
    }

    persistGradebook(gradebook);

    const summaries = Array.from(gradebook.values()).map((s) =>
      computeStudentSummary(s)
    );
    res.json({
      updatedCount: pendingUpdates.length,
      students: summaries,
    });
  });

  app.post('/api/lecturer/import-csv', requireLecturer, (req, res) => {
    const csvText = req.body?.csvText;
    if (typeof csvText !== 'string' || csvText.trim().length === 0 || csvText.length > 500_000) {
      res.status(400).json({ error: 'Please provide valid CSV content to import.' });
      return;
    }

    const lines = csvText.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) {
      res.status(400).json({ error: 'CSV must include a header row and at least one student row.' });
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
      res.status(400).json({
        error:
          'Could not find a Student ID ("NO. PEND" or "Student ID") column in the CSV header.',
      });
      return;
    }

    const hasAnyAssessmentCol = colMapping.some(
      (m) => m !== null && m !== 'studentId'
    );
    if (!hasAnyAssessmentCol) {
      res.status(400).json({
        error:
          'Could not find any assessment columns (Quiz 1, Quiz 2, Test, Practical Work 1, Practical Work 2, Mini Project).',
      });
      return;
    }

    const idColIndex = colMapping.indexOf('studentId');
    const now = new Date().toISOString();
    let updatedCount = 0;
    const skippedIds: string[] = [];
    const errors: string[] = [];

    for (let r = headerIndex + 1; r < lines.length; r += 1) {
      const cols = parseCsvLine(lines[r]);
      const studentId = normalizeWhitespace(cols[idColIndex] ?? '').toUpperCase();
      if (!studentId) continue;

      const record = gradebook.get(studentId);
      if (!record) {
        skippedIds.push(studentId);
        continue;
      }

      let rowChanged = false;
      const nextMarks: StudentMarks = { ...record.marks };

      for (let c = 0; c < colMapping.length; c += 1) {
        const key = colMapping[c];
        if (!key || key === 'studentId') continue;

        const cellRaw = normalizeWhitespace(cols[c] ?? '');
        if (cellRaw === '') continue;
        if (cellRaw === '-' || cellRaw.toUpperCase() === 'CLEAR' || cellRaw.toUpperCase() === 'NULL') {
          nextMarks[key] = null;
          rowChanged = true;
          continue;
        }

        const num = Number(cellRaw);
        const sanitized = sanitizeScore(num);
        if (sanitized === 'invalid') {
          errors.push(`Row ${r + 1} (${studentId}): "${cellRaw}" is not a valid mark (0–100).`);
        } else {
          nextMarks[key] = sanitized;
          rowChanged = true;
        }
      }

      if (rowChanged) {
        record.marks = nextMarks;
        record.updatedAt = now;
        updatedCount += 1;
      }
    }

    persistGradebook(gradebook);

    const summaries = Array.from(gradebook.values()).map((s) =>
      computeStudentSummary(s)
    );
    res.json({
      updatedCount,
      skippedIds,
      errors,
      students: summaries,
    });
  });

  app.get('/api/lecturer/export-csv', requireLecturer, (req, res) => {
    const templateOnly = req.query.template === '1';
    const students = Array.from(gradebook.values());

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
      const rows = students.map((s) =>
        [
          s.studentId,
          s.name,
          s.classGroup,
          s.marks.quiz1 ?? '',
          s.marks.quiz2 ?? '',
          s.marks.test ?? '',
          s.marks.pw1 ?? '',
          s.marks.pw2 ?? '',
          s.marks.miniProject ?? '',
        ]
          .map(escapeCsvCell)
          .join(',')
      );
      const csv = [header.join(','), ...rows].join('\r\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="DFC20283_Marks_Template.csv"'
      );
      res.send(csv);
      return;
    }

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
      const summary = computeStudentSummary(s);
      const byKey = new Map(summary.assessments.map((a) => [a.key, a]));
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
        summary.totalWeighted,
      ]
        .map(escapeCsvCell)
        .join(',');
    });

    const csv = [header.join(','), ...rows].join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="DFC20283_Continuous_Assessment_Results.csv"'
    );
    res.send(csv);
  });

  return app;
}
