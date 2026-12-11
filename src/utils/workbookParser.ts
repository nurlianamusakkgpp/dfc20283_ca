import ExcelJS from 'exceljs';
import type { AssessmentKey } from '../types/assessment';

export interface ParsedSheetColumn {
  colIndex: number; // 1-based ExcelJS column index
  label: string;
  sampleValues: string[];
  scoreHintPriority: number;
}

export interface ParsedWorkbookSheet {
  name: string;
  inferredAssessment: AssessmentKey | null;
  headerRowNumber: number;
  idColIndex: number;
  nameColIndex: number | null;
  candidateColumns: ParsedSheetColumn[];
  rows: Array<{
    studentId: string;
    studentName: string;
    cells: Record<number, number | null>;
  }>;
}

function unwrapCellValue(raw: ExcelJS.CellValue): string | number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  if (typeof raw === 'string') {
    const cleaned = raw.replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim();
    return cleaned.length > 0 ? cleaned : null;
  }
  if (typeof raw === 'boolean') return null;
  if (raw instanceof Date) return null;

  if (typeof raw === 'object') {
    if ('result' in raw) {
      return unwrapCellValue((raw as { result: ExcelJS.CellValue }).result);
    }
    if ('richText' in raw && Array.isArray((raw as { richText: Array<{ text?: string }> }).richText)) {
      const text = (raw as { richText: Array<{ text?: string }> }).richText
        .map((part) => part.text ?? '')
        .join('')
        .replace(/\u00A0/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      return text.length > 0 ? text : null;
    }
    if ('text' in raw && typeof (raw as { text: unknown }).text === 'string') {
      const text = (raw as { text: string }).text
        .replace(/\u00A0/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      return text.length > 0 ? text : null;
    }
  }
  return null;
}

function toNumericMark(val: string | number | null): number | null {
  if (val === null) return null;
  if (typeof val === 'number') {
    if (Number.isFinite(val) && val >= 0 && val <= 100) {
      return Number(val.toFixed(2));
    }
    return null;
  }
  const cleaned = val.replace(/%$/, '').trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (Number.isFinite(num) && num >= 0 && num <= 100) {
    return Number(num.toFixed(2));
  }
  return null;
}

export function inferAssessmentFromSheetName(sheetName: string): AssessmentKey | null {
  const norm = sheetName
    .toUpperCase()
    .replace(/[._\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (norm.includes('QUIZ 1') || norm === 'Q1' || norm === 'QUIZ1') return 'quiz1';
  if (norm.includes('QUIZ 2') || norm === 'Q2' || norm === 'QUIZ2') return 'quiz2';
  if (norm.includes('TEST')) return 'test';
  if (
    norm.includes('PRACTICAL WORK 1') ||
    norm.includes('PRACTICAL 1') ||
    norm.includes('PW 1') ||
    norm === 'PW1'
  ) {
    return 'pw1';
  }
  if (
    norm.includes('PRACTICAL WORK 2') ||
    norm.includes('PRACTICAL 2') ||
    norm.includes('PW 2') ||
    norm === 'PW2'
  ) {
    return 'pw2';
  }
  if (norm.includes('MINI PROJECT') || norm.includes('PROJECT')) return 'miniProject';
  return null;
}

function isStudentIdHeader(text: string): boolean {
  const norm = text.toUpperCase().replace(/[._]/g, ' ').replace(/\s+/g, ' ').trim();
  return (
    norm === 'NO PEND' ||
    norm === 'NO. PEND' ||
    norm === 'NO PENDAFTARAN' ||
    norm === 'STUDENT ID' ||
    norm === 'MATRIC NO' ||
    norm === 'ID'
  );
}

function isStudentIdValue(text: string): boolean {
  return /^\d{2}[A-Z]{2,5}\d{2}[A-Z]\d{3,5}$/i.test(text.trim());
}

function scoreHeaderPriority(label: string): number {
  const norm = label.toUpperCase();
  let score = 0;
  if (norm.includes('100')) score += 50;
  if (norm.includes('JUMLAH') || norm.includes('TOTAL')) score += 40;
  if (norm.includes('MARKAH') || norm.includes('SCORE') || norm.includes('MARK')) score += 30;
  if (
    norm.includes('QUIZ') ||
    norm.includes('TEST') ||
    norm.includes('PW') ||
    norm.includes('PRACTICAL') ||
    norm.includes('PROJECT')
  ) {
    score += 20;
  }
  if (norm.includes('BIL') || norm.includes('NO.') || norm.includes('KELAS') || norm.includes('EMAIL') || norm.includes('NAMA')) {
    score -= 100;
  }
  return score;
}

export async function parseExcelWorkbook(buffer: ArrayBuffer): Promise<ParsedWorkbookSheet[]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);

  const parsedSheets: ParsedWorkbookSheet[] = [];

  workbook.eachSheet((worksheet) => {
    const maxRow = Math.min(worksheet.rowCount || 0, 200);
    const maxCol = Math.min(worksheet.columnCount || 0, 40);
    if (maxRow === 0 || maxCol === 0) return;

    let headerRowNumber = -1;
    let idColIndex = -1;
    let nameColIndex: number | null = null;

    // 1. Scan first 25 rows for Student ID header ("NO. PEND")
    for (let r = 1; r <= Math.min(maxRow, 25); r += 1) {
      const row = worksheet.getRow(r);
      for (let c = 1; c <= maxCol; c += 1) {
        const val = unwrapCellValue(row.getCell(c).value);
        if (typeof val === 'string' && isStudentIdHeader(val)) {
          headerRowNumber = r;
          idColIndex = c;
          break;
        }
      }
      if (headerRowNumber !== -1) break;
    }

    // Fallback: detect column where matric IDs (e.g., 01DIT26F1006) begin
    if (idColIndex === -1) {
      for (let r = 1; r <= Math.min(maxRow, 30); r += 1) {
        const row = worksheet.getRow(r);
        for (let c = 1; c <= maxCol; c += 1) {
          const val = unwrapCellValue(row.getCell(c).value);
          if (typeof val === 'string' && isStudentIdValue(val)) {
            headerRowNumber = Math.max(1, r - 1);
            idColIndex = c;
            break;
          }
        }
        if (idColIndex !== -1) break;
      }
    }

    if (idColIndex === -1) return;

    const headerRow = worksheet.getRow(headerRowNumber);
    const nextRow = headerRowNumber + 1 <= maxRow ? worksheet.getRow(headerRowNumber + 1) : null;

    // Identify Name column and candidate score columns
    const candidateColIndices: number[] = [];
    const columnLabels = new Map<number, string>();

    for (let c = 1; c <= maxCol; c += 1) {
      if (c === idColIndex) continue;
      const topVal = unwrapCellValue(headerRow.getCell(c).value);
      const subVal = nextRow ? unwrapCellValue(nextRow.getCell(c).value) : null;
      const labelParts = [topVal, subVal]
        .filter((v): v is string | number => v !== null)
        .map((v) => String(v));
      const combinedLabel = labelParts.join(' / ').trim();

      if (combinedLabel.toUpperCase().includes('NAMA') && nameColIndex === null) {
        nameColIndex = c;
        continue;
      }
      if (
        combinedLabel.toUpperCase() === 'BIL' ||
        combinedLabel.toUpperCase() === 'KELAS' ||
        combinedLabel.toUpperCase() === 'EMAIL'
      ) {
        continue;
      }

      columnLabels.set(c, combinedLabel || `Column ${c}`);
      candidateColIndices.push(c);
    }

    const rows: ParsedWorkbookSheet['rows'] = [];
    const colNumericCounts = new Map<number, number>();
    const colSamples = new Map<number, string[]>();

    for (let r = headerRowNumber + 1; r <= maxRow; r += 1) {
      const row = worksheet.getRow(r);
      const rawId = unwrapCellValue(row.getCell(idColIndex).value);
      if (typeof rawId !== 'string') continue;
      const studentId = rawId.trim().toUpperCase();
      if (!studentId || isStudentIdHeader(studentId)) continue;

      // Skip subheader rows if studentId doesn't look like an ID and has no numeric marks
      const rawName = nameColIndex ? unwrapCellValue(row.getCell(nameColIndex).value) : null;
      const studentName = rawName ? String(rawName) : '';

      const cells: Record<number, number | null> = {};
      for (const c of candidateColIndices) {
        const mark = toNumericMark(unwrapCellValue(row.getCell(c).value));
        cells[c] = mark;
        if (mark !== null) {
          colNumericCounts.set(c, (colNumericCounts.get(c) ?? 0) + 1);
          const samples = colSamples.get(c) ?? [];
          if (samples.length < 3) {
            samples.push(String(mark));
            colSamples.set(c, samples);
          }
        }
      }

      rows.push({ studentId, studentName, cells });
    }

    if (rows.length === 0) return;

    const candidateColumns: ParsedSheetColumn[] = candidateColIndices
      .filter((c) => (colNumericCounts.get(c) ?? 0) > 0)
      .map((c) => {
        const label = columnLabels.get(c) ?? `Column ${c}`;
        return {
          colIndex: c,
          label,
          sampleValues: colSamples.get(c) ?? [],
          scoreHintPriority: scoreHeaderPriority(label) + (colNumericCounts.get(c) ?? 0) * 0.1,
        };
      })
      .sort((a, b) => b.scoreHintPriority - a.scoreHintPriority);

    if (candidateColumns.length === 0) return;

    parsedSheets.push({
      name: worksheet.name,
      inferredAssessment: inferAssessmentFromSheetName(worksheet.name),
      headerRowNumber,
      idColIndex,
      nameColIndex,
      candidateColumns,
      rows,
    });
  });

  return parsedSheets;
}
