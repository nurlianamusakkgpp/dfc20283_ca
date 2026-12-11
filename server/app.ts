import 'dotenv/config';
import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  ASSESSMENT_DEFINITIONS,
  computeStudentSummary,
  createEmptyMarks,
} from '../src/types/assessment.ts';
import type {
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

const AUTHORIZED_LECTURER_EMAIL = 'nurlianamusa@puo.mypolycc.edu.my';

// Session signing key from env with runtime-random fallback for student sessions
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

interface FirebaseAppletConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId: string;
}

interface SessionPayload {
  role: 'student';
  studentId: string;
  exp: number;
}

interface FirestoreFieldValue {
  doubleValue?: number;
  integerValue?: string | number;
  nullValue?: null;
  timestampValue?: string;
  stringValue?: string;
}

interface FirestoreDocumentResponse {
  fields?: Record<string, FirestoreFieldValue>;
  updateTime?: string;
}

function loadFirebaseConfig(): FirebaseAppletConfig | null {
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(process.cwd(), '..', 'firebase-applet-config.json'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8'));
        if (
          parsed &&
          typeof parsed.projectId === 'string' &&
          typeof parsed.apiKey === 'string' &&
          typeof parsed.firestoreDatabaseId === 'string'
        ) {
          return {
            projectId: parsed.projectId,
            apiKey: parsed.apiKey,
            firestoreDatabaseId: parsed.firestoreDatabaseId,
          };
        }
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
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

function loadRosterStudents(): Map<string, StudentRecord> {
  const recordMap = new Map<string, StudentRecord>();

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
      if (recordMap.has(studentId)) continue;

      const classGroup: 'DIT2D' | 'DIT2F' =
        rawClass === 'DIT2F' ? 'DIT2F' : 'DIT2D';

      recordMap.set(studentId, {
        studentId,
        name,
        classGroup,
        email,
        marks: createEmptyMarks(),
        updatedAt: null,
      });
    }
  }

  return recordMap;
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

function computeSlipId(studentId: string, email: string): string {
  const canonical = `dfc20283-slip-v1:${studentId.trim().toUpperCase()}:${email.trim().toLowerCase()}`;
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

function parseFirestoreScore(field: FirestoreFieldValue | undefined): number | null {
  if (!field || 'nullValue' in field) {
    return null;
  }
  if (typeof field.doubleValue === 'number') {
    const s = sanitizeScore(field.doubleValue);
    return s === 'invalid' ? null : s;
  }
  if (field.integerValue !== undefined) {
    const s = sanitizeScore(Number(field.integerValue));
    return s === 'invalid' ? null : s;
  }
  return null;
}

function signStudentToken(studentId: string, ttlSeconds: number): string {
  const fullPayload: SessionPayload = {
    role: 'student',
    studentId,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyStudentToken(token: string): SessionPayload | null {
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
    if (parsed.role !== 'student' || typeof parsed.studentId !== 'string') return null;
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

export function createApp(): express.Express {
  const rosterMap = loadRosterStudents();
  const fbConfig = loadFirebaseConfig();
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

  async function fetchGradeSlipFromFirestore(
    slipId: string
  ): Promise<{ marks: StudentMarks; updatedAt: string | null }> {
    if (!fbConfig) {
      return { marks: createEmptyMarks(), updatedAt: null };
    }

    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      fbConfig.projectId
    )}/databases/${encodeURIComponent(
      fbConfig.firestoreDatabaseId
    )}/documents/gradeSlips/${encodeURIComponent(slipId)}?key=${encodeURIComponent(
      fbConfig.apiKey
    )}`;

    const response = await fetch(url, { method: 'GET' });
    if (response.status === 404) {
      return { marks: createEmptyMarks(), updatedAt: null };
    }
    if (!response.ok) {
      throw new Error(`Firestore read failed with status ${response.status}`);
    }

    const doc = (await response.json()) as FirestoreDocumentResponse;
    const fields = doc.fields ?? {};
    const marks = createEmptyMarks();
    for (const def of ASSESSMENT_DEFINITIONS) {
      marks[def.key] = parseFirestoreScore(fields[def.key]);
    }
    const updatedAt = fields.updatedAt?.timestampValue ?? doc.updateTime ?? null;
    return { marks, updatedAt };
  }

  async function verifyFirebaseLecturerToken(
    idToken: string
  ): Promise<{ uid: string; email: string } | null> {
    if (!fbConfig) return null;

    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
        fbConfig.apiKey
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );

    if (!lookupRes.ok) {
      return null;
    }

    const data = (await lookupRes.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        emailVerified?: boolean;
      }>;
    };

    const user = data.users?.[0];
    if (!user?.localId || !user?.email || user.emailVerified !== true) {
      return null;
    }

    const normalizedEmail = user.email.trim().toLowerCase();
    if (normalizedEmail === AUTHORIZED_LECTURER_EMAIL) {
      return { uid: user.localId, email: normalizedEmail };
    }

    // Check admins/{uid} collection using the caller's Firebase ID token
    const adminUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      fbConfig.projectId
    )}/databases/${encodeURIComponent(
      fbConfig.firestoreDatabaseId
    )}/documents/admins/${encodeURIComponent(user.localId)}`;
    const adminRes = await fetch(adminUrl, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (adminRes.ok) {
      return { uid: user.localId, email: normalizedEmail };
    }

    return null;
  }

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      studentsLoaded: rosterMap.size,
      firestoreConfigured: Boolean(fbConfig),
    });
  });

  app.post('/api/student/login', async (req, res) => {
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

    const baseRecord = rosterMap.get(studentId);
    const emailMatches =
      baseRecord !== undefined &&
      baseRecord.email.length === email.length &&
      crypto.timingSafeEqual(Buffer.from(baseRecord.email, 'utf8'), Buffer.from(email, 'utf8'));

    if (!baseRecord || !emailMatches) {
      res.status(401).json({
        error: 'No matching student record found. Please verify your Student ID and registered email address.',
      });
      return;
    }

    try {
      const slipId = computeSlipId(baseRecord.studentId, baseRecord.email);
      const { marks, updatedAt } = await fetchGradeSlipFromFirestore(slipId);
      const mergedRecord: StudentRecord = {
        ...baseRecord,
        marks,
        updatedAt,
      };
      const token = signStudentToken(baseRecord.studentId, 60 * 60 * 12);
      res.json({
        token,
        student: computeStudentSummary(mergedRecord),
      });
    } catch (error) {
      console.error('Failed to fetch student grades from Firestore:', error);
      res.status(503).json({
        error: 'Unable to load assessment marks from the database right now. Please try again.',
      });
    }
  });

  app.get('/api/student/me', async (req, res) => {
    const token = getBearerToken(req);
    const payload = token ? verifyStudentToken(token) : null;

    if (!payload) {
      res.status(401).json({ error: 'Unauthorized. Please sign in again.' });
      return;
    }

    const baseRecord = rosterMap.get(payload.studentId);
    if (!baseRecord) {
      res.status(404).json({ error: 'Student record not found.' });
      return;
    }

    try {
      const slipId = computeSlipId(baseRecord.studentId, baseRecord.email);
      const { marks, updatedAt } = await fetchGradeSlipFromFirestore(slipId);
      const mergedRecord: StudentRecord = {
        ...baseRecord,
        marks,
        updatedAt,
      };
      res.json({ student: computeStudentSummary(mergedRecord) });
    } catch (error) {
      console.error('Failed to refresh student grades from Firestore:', error);
      res.status(503).json({
        error: 'Unable to refresh assessment marks right now. Please try again.',
      });
    }
  });

  app.get('/api/lecturer/roster', async (req, res) => {
    const idToken = getBearerToken(req);
    if (!idToken) {
      res.status(401).json({ error: 'Lecturer authentication required.' });
      return;
    }

    try {
      const lecturer = await verifyFirebaseLecturerToken(idToken);
      if (!lecturer) {
        res.status(403).json({
          error: `Access restricted to authorized lecturer account (${AUTHORIZED_LECTURER_EMAIL}).`,
        });
        return;
      }

      const roster = Array.from(rosterMap.values()).map((s) => ({
        studentId: s.studentId,
        name: s.name,
        classGroup: s.classGroup,
        email: s.email,
      }));
      res.json({ roster });
    } catch (error) {
      console.error('Lecturer verification error:', error);
      res.status(500).json({ error: 'Unable to verify lecturer session.' });
    }
  });

  return app;
}
