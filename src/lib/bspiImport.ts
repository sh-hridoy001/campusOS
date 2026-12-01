import { readSheet } from 'read-excel-file/browser';
import { isSafeImageSrc } from './imageUtils';
import {
  BSPI_DEPARTMENTS,
  SEMESTERS,
  type BspiDepartmentName,
  type FacultyShiftType,
  type SemesterType,
  type ShiftType,
} from '../types';

export type ImportEntityKind = 'students' | 'faculty';

export type DuplicateStatus = 'new' | 'existing_db' | 'batch_duplicate';

export interface DuplicateDetectionResult {
  status: DuplicateStatus;
  reason?: string;
  matchedId?: string;
}

export interface ValidatedStudentImportRow {
  rowNumber: number;
  full_name: string;
  roll_number: string;
  registration_number: string;
  department: BspiDepartmentName;
  shift: ShiftType;
  semester: SemesterType;
  session: string;
  batch: string;
  section: string;
  contact_email?: string;
  phone?: string;
}

export interface ValidatedFacultyImportRow {
  rowNumber: number;
  full_name: string;
  designation: string;
  department: BspiDepartmentName;
  shift: FacultyShiftType;
  is_guest_teacher: boolean;
  contact_phone: string;
  contact_email: string;
  qualification: string;
  subjects: string;
  photo_url?: string;
}

export interface ImportRowError {
  rowNumber: number;
  rawSummary: string;
  errors: string[];
}

export interface ParsedImportResult<T> {
  validRows: T[];
  invalidRows: ImportRowError[];
  totalRows: number;
  detectedColumns: string[];
}

const DEPARTMENT_ALIASES: Record<string, BspiDepartmentName> = {
  'computer science & technology': 'Computer Science & Technology',
  'computer science and technology': 'Computer Science & Technology',
  'computer science': 'Computer Science & Technology',
  'computer technology': 'Computer Science & Technology',
  'computer': 'Computer Science & Technology',
  'cst': 'Computer Science & Technology',
  '85': 'Computer Science & Technology',
  'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি': 'Computer Science & Technology',
  'কম্পিউটার': 'Computer Science & Technology',

  'electrical technology': 'Electrical Technology',
  'electrical': 'Electrical Technology',
  'et': 'Electrical Technology',
  '67': 'Electrical Technology',
  'ইলেকট্রিক্যাল টেকনোলজি': 'Electrical Technology',
  'ইলেকট্রিক্যাল': 'Electrical Technology',

  'mechanical technology': 'Mechanical Technology',
  'mechanical': 'Mechanical Technology',
  'mt': 'Mechanical Technology',
  '70': 'Mechanical Technology',
  'মেকানিক্যাল টেকনোলজি': 'Mechanical Technology',
  'মেকানিক্যাল': 'Mechanical Technology',

  'automobile technology': 'Automobile Technology',
  'automobile': 'Automobile Technology',
  'at': 'Automobile Technology',
  '62': 'Automobile Technology',
  'অটোমোবাইল টেকনোলজি': 'Automobile Technology',
  'অটোমোবাইল': 'Automobile Technology',

  'construction technology': 'Construction Technology',
  'construction': 'Construction Technology',
  'ct': 'Construction Technology',
  '88': 'Construction Technology',
  'কনস্ট্রাকশন টেকনোলজি': 'Construction Technology',
  'কনস্ট্রাকশন': 'Construction Technology',

  'civil (wood) technology': 'Civil (Wood) Technology',
  'civil(wood) technology': 'Civil (Wood) Technology',
  'civil (wood)': 'Civil (Wood) Technology',
  'civil wood technology': 'Civil (Wood) Technology',
  'civil wood': 'Civil (Wood) Technology',
  'cwt': 'Civil (Wood) Technology',
  '65': 'Civil (Wood) Technology',
  'সিভিল (উড) টেকনোলজি': 'Civil (Wood) Technology',
  'সিভিল (উড)': 'Civil (Wood) Technology',
  'সিভিল উড': 'Civil (Wood) Technology',
};

const DISALLOWED_CIVIL_ALIASES = new Set([
  'civil',
  'civil technology',
  'ce',
  '64',
  'সিভিল',
  'সিভিল টেকনোলজি',
]);

export function parseBspiDepartmentStrict(
  raw: unknown,
): { value: BspiDepartmentName | null; error?: string } {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/\s+/g, ' ');
  if (!cleaned) {
    return { value: null, error: 'ডিপার্টমেন্ট / টেকনোলজি দেওয়া হয়নি' };
  }

  const key = cleaned.toLowerCase();
  if (DISALLOWED_CIVIL_ALIASES.has(key)) {
    return {
      value: null,
      error:
        "BSPI-তে আলাদা 'Civil Technology' নেই; 'Civil (Wood) Technology' বা 'Construction Technology' দিন",
    };
  }

  const exact = BSPI_DEPARTMENTS.find((d) => d.toLowerCase() === key);
  if (exact) {
    return { value: exact };
  }

  const aliasMatch = DEPARTMENT_ALIASES[key];
  if (aliasMatch) {
    return { value: aliasMatch };
  }

  return {
    value: null,
    error: `অজানা টেকনোলজি "${cleaned}" — শুধুমাত্র BSPI-এর ৬টি ডিপার্টমেন্ট অনুমোদিত`,
  };
}

export function normalizeBspiDepartmentDisplay(
  raw: string,
): BspiDepartmentName | string {
  const parsed = parseBspiDepartmentStrict(raw);
  return parsed.value ?? raw;
}

export function parseShiftStrict(
  raw: unknown,
): { value: ShiftType | null; error?: string } {
  const cleaned = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  if (!cleaned) {
    return { value: null, error: 'শিফট দেওয়া হয়নি (1st Shift বা 2nd Shift দিন)' };
  }

  if (
    cleaned === '1' ||
    cleaned === '1st' ||
    cleaned === '1st shift' ||
    cleaned === 'first' ||
    cleaned === 'first shift' ||
    cleaned === 'morning' ||
    cleaned === '১ম' ||
    cleaned === '১ম শিফট' ||
    cleaned === 'প্রথম শিফট'
  ) {
    return { value: '1st Shift' };
  }

  if (
    cleaned === '2' ||
    cleaned === '2nd' ||
    cleaned === '2nd shift' ||
    cleaned === 'second' ||
    cleaned === 'second shift' ||
    cleaned === 'afternoon' ||
    cleaned === 'day' ||
    cleaned === '২য়' ||
    cleaned === '২য় শিফট' ||
    cleaned === 'দ্বিতীয় শিফট'
  ) {
    return { value: '2nd Shift' };
  }

  return {
    value: null,
    error: `ভুল শিফট "${String(raw ?? '').trim()}" — '1st Shift' বা '2nd Shift' ব্যবহার করুন`,
  };
}

export function parseFacultyShiftStrict(
  raw: unknown,
  isGuest = false,
): { value: FacultyShiftType | null; error?: string } {
  const cleaned = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  if (!cleaned) {
    return isGuest
      ? { value: 'Both Shifts' }
      : { value: null, error: 'শিফট দেওয়া হয়নি (1st Shift, 2nd Shift বা Both Shifts দিন)' };
  }

  if (
    cleaned === 'both' ||
    cleaned === 'both shift' ||
    cleaned === 'both shifts' ||
    cleaned === '1st & 2nd' ||
    cleaned === '1st and 2nd' ||
    cleaned === '1 & 2' ||
    cleaned === 'all' ||
    cleaned === 'all shifts' ||
    cleaned === 'guest' ||
    cleaned === 'উভয়' ||
    cleaned === 'উভয় শিফট' ||
    cleaned === 'দুই শিফট'
  ) {
    return { value: 'Both Shifts' };
  }

  const single = parseShiftStrict(cleaned);
  if (single.value) {
    return { value: single.value };
  }

  return {
    value: null,
    error: `ভুল শিফট "${String(raw ?? '').trim()}" — '1st Shift', '2nd Shift' বা 'Both Shifts' দিন`,
  };
}

const SEMESTER_ALIASES: Record<string, SemesterType> = {
  '1': '1st Semester',
  '1st': '1st Semester',
  '1st semester': '1st Semester',
  '১ম': '1st Semester',
  '১ম সেমিস্টার': '1st Semester',
  '2': '2nd Semester',
  '2nd': '2nd Semester',
  '2nd semester': '2nd Semester',
  '২য়': '2nd Semester',
  '২য় সেমিস্টার': '2nd Semester',
  '3': '3rd Semester',
  '3rd': '3rd Semester',
  '3rd semester': '3rd Semester',
  '৩য়': '3rd Semester',
  '৩য় সেমিস্টার': '3rd Semester',
  '4': '4th Semester',
  '4th': '4th Semester',
  '4th semester': '4th Semester',
  '৪র্থ': '4th Semester',
  '৪র্থ সেমিস্টার': '4th Semester',
  '5': '5th Semester',
  '5th': '5th Semester',
  '5th semester': '5th Semester',
  '৫ম': '5th Semester',
  '৫ম সেমিস্টার': '5th Semester',
  '6': '6th Semester',
  '6th': '6th Semester',
  '6th semester': '6th Semester',
  '৬ষ্ঠ': '6th Semester',
  '৬ষ্ঠ সেমিস্টার': '6th Semester',
  '7': '7th Semester',
  '7th': '7th Semester',
  '7th semester': '7th Semester',
  '৭ম': '7th Semester',
  '৭ম সেমিস্টার': '7th Semester',
  '8': '8th Semester',
  '8th': '8th Semester',
  '8th semester': '8th Semester',
  '৮ম': '8th Semester',
  '৮ম সেমিস্টার': '8th Semester',
};

export function parseSemesterStrict(
  raw: unknown,
): { value: SemesterType | null; error?: string } {
  const cleaned = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/\./g, '')
    .replace(/\s+/g, ' ');
  if (!cleaned) {
    return { value: null, error: 'সেমিস্টার দেওয়া হয়নি (1st–8th Semester)' };
  }

  const exact = SEMESTERS.find((s) => s.toLowerCase() === cleaned);
  if (exact) {
    return { value: exact };
  }

  const alias = SEMESTER_ALIASES[cleaned];
  if (alias) {
    return { value: alias };
  }

  const digitMatch = cleaned.match(
    /^(?:sem(?:ester)?[\s\-:]*)?([1-8])(?:st|nd|rd|th)?(?:\s*sem(?:ester)?)?$/,
  );
  if (digitMatch) {
    const byDigit = SEMESTER_ALIASES[digitMatch[1]];
    if (byDigit) {
      return { value: byDigit };
    }
  }

  return {
    value: null,
    error: `ভুল সেমিস্টার "${String(raw ?? '').trim()}" — 1st থেকে 8th Semester দিন`,
  };
}

function normalizeHeaderKey(header: string): string {
  return header
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[\s\-./]+/g, '_');
}

function pickField(
  row: Record<string, unknown>,
  candidates: readonly string[],
): string {
  const normalizedEntries = new Map<string, unknown>();
  for (const [key, val] of Object.entries(row)) {
    normalizedEntries.set(normalizeHeaderKey(key), val);
  }
  for (const cand of candidates) {
    const val = normalizedEntries.get(normalizeHeaderKey(cand));
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  return '';
}

export function parseCsvMatrix(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField.trim());
      currentField = '';
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell !== '')) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell !== '')) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  currentRow.push(currentField.trim());
  if (currentRow.some((cell) => cell !== '')) {
    rows.push(currentRow);
  }

  return rows;
}

function matrixToRecords(matrix: unknown[][]): {
  records: Array<{ rowNumber: number; record: Record<string, unknown> }>;
  headers: string[];
} {
  if (matrix.length === 0) {
    return { records: [], headers: [] };
  }

  const headerRow = matrix[0].map((cell, idx) => {
    const label = String(cell ?? '').replace(/^\uFEFF/, '').trim();
    return label || `col_${idx + 1}`;
  });

  const records: Array<{ rowNumber: number; record: Record<string, unknown> }> = [];
  for (let r = 1; r < matrix.length; r += 1) {
    const cells = matrix[r];
    if (!cells || !cells.some((c) => c !== null && c !== undefined && String(c).trim() !== '')) {
      continue;
    }
    const obj: Record<string, unknown> = {};
    for (let c = 0; c < headerRow.length; c += 1) {
      obj[headerRow[c]] = cells[c] ?? '';
    }
    records.push({ rowNumber: r + 1, record: obj });
  }

  return { records, headers: headerRow };
}

export function validateStudentImportRecords(
  items: Array<{ rowNumber: number; record: Record<string, unknown> }>,
  detectedColumns: string[] = [],
): ParsedImportResult<ValidatedStudentImportRow> {
  const validRows: ValidatedStudentImportRow[] = [];
  const invalidRows: ImportRowError[] = [];

  for (const { rowNumber, record } of items) {
    const errors: string[] = [];

    const fullName = pickField(record, [
      'full_name',
      'name',
      'student_name',
      'নাম',
      'শিক্ষার্থীর নাম',
    ]).slice(0, 120);

    const rollNumber = pickField(record, [
      'roll_number',
      'roll',
      'board_roll',
      'roll_no',
      'রোল',
      'রোল নম্বর',
    ]).slice(0, 40);

    const regNumber = pickField(record, [
      'registration_number',
      'registration',
      'reg_no',
      'reg',
      'রেজিস্ট্রেশন',
      'রেজিস্ট্রেশন নম্বর',
    ]).slice(0, 40);

    const rawDept = pickField(record, [
      'department',
      'technology',
      'dept',
      'ডিপার্টমেন্ট',
      'টেকনোলজি',
    ]);
    const rawShift = pickField(record, ['shift', 'শিফট']);
    const rawSemester = pickField(record, ['semester', 'sem', 'সেমিস্টার']);
    const session = pickField(record, [
      'session',
      'academic_session',
      'সেশন',
    ]).slice(0, 30);
    const batch = pickField(record, ['batch', 'batch_no', 'ব্যাচ']).slice(0, 30);
    const section = pickField(record, [
      'section',
      'sec',
      'group',
      'সেকশন',
      'শাখা',
    ]).slice(0, 20);
    const contactEmail = pickField(record, [
      'contact_email',
      'email',
      'mail',
      'ইমেইল',
    ]).slice(0, 160);
    const phone = pickField(record, [
      'phone',
      'mobile',
      'contact_phone',
      'contact',
      'ফোন',
      'মোবাইল',
    ]).slice(0, 40);

    if (!fullName) errors.push('নাম খালি রাখা যাবে না');
    if (!rollNumber) errors.push('রোল নম্বর খালি রাখা যাবে না');

    const deptResult = parseBspiDepartmentStrict(rawDept);
    if (!deptResult.value && deptResult.error) errors.push(deptResult.error);

    const shiftResult = parseShiftStrict(rawShift);
    if (!shiftResult.value && shiftResult.error) errors.push(shiftResult.error);

    const semResult = parseSemesterStrict(rawSemester);
    if (!semResult.value && semResult.error) errors.push(semResult.error);

    if (
      errors.length > 0 ||
      !deptResult.value ||
      !shiftResult.value ||
      !semResult.value
    ) {
      invalidRows.push({
        rowNumber,
        rawSummary: `${fullName || '(নাম নেই)'} · রোল: ${rollNumber || '—'} · ${rawDept || '—'}`,
        errors,
      });
    } else {
      validRows.push({
        rowNumber,
        full_name: fullName,
        roll_number: rollNumber,
        registration_number: regNumber,
        department: deptResult.value,
        shift: shiftResult.value,
        semester: semResult.value,
        session,
        batch,
        section,
        ...(contactEmail ? { contact_email: contactEmail } : {}),
        ...(phone ? { phone } : {}),
      });
    }
  }

  return {
    validRows,
    invalidRows,
    totalRows: items.length,
    detectedColumns,
  };
}

export function validateFacultyImportRecords(
  items: Array<{ rowNumber: number; record: Record<string, unknown> }>,
  detectedColumns: string[] = [],
): ParsedImportResult<ValidatedFacultyImportRow> {
  const validRows: ValidatedFacultyImportRow[] = [];
  const invalidRows: ImportRowError[] = [];

  for (const { rowNumber, record } of items) {
    const errors: string[] = [];

    const fullName = pickField(record, [
      'full_name',
      'name',
      'teacher_name',
      'faculty_name',
      'নাম',
      'শিক্ষকের নাম',
    ]).slice(0, 120);

    const designation = pickField(record, [
      'designation',
      'position',
      'title',
      'rank',
      'পদবি',
    ]).slice(0, 80);

    const rawDept = pickField(record, [
      'department',
      'technology',
      'dept',
      'ডিপার্টমেন্ট',
      'টেকনোলজি',
    ]);
    const rawShift = pickField(record, ['shift', 'শিফট']);

    const contactPhone = pickField(record, [
      'contact_phone',
      'phone',
      'mobile',
      'contact',
      'ফোন',
      'মোবাইল',
    ]).slice(0, 40);

    const contactEmail = pickField(record, [
      'contact_email',
      'email',
      'mail',
      'ইমেইল',
    ]).slice(0, 160);

    const rawGuest = pickField(record, [
      'is_guest_teacher',
      'guest_teacher',
      'guest',
      'অতিথি শিক্ষক',
    ]).toLowerCase();

    const qualification = pickField(record, [
      'qualification',
      'degree',
      'education',
      'যোগ্যতা',
    ]).slice(0, 160);

    const subjects = pickField(record, [
      'subjects',
      'subject',
      'specialization',
      'বিষয়',
    ]).slice(0, 240);

    const safePhotoUrl =
      isSafeImageSrc(pickField(record, ['photo_url', 'photo', 'avatar'])) ?? '';

    if (!fullName) errors.push('শিক্ষকের নাম খালি রাখা যাবে না');
    if (!designation) errors.push('পদবি খালি রাখা যাবে না');

    const deptResult = parseBspiDepartmentStrict(rawDept);
    if (!deptResult.value && deptResult.error) errors.push(deptResult.error);

    const desigLower = designation.toLowerCase();
    const guestFromText =
      rawGuest === 'true' ||
      rawGuest === 'yes' ||
      rawGuest === '1' ||
      rawGuest === 'হ্যাঁ' ||
      desigLower.includes('guest') ||
      desigLower.includes('part-time') ||
      desigLower.includes('part time') ||
      desigLower.includes('visiting') ||
      designation.includes('অতিথি') ||
      designation.includes('খন্ডকালীন');

    const explicitNonGuest =
      rawGuest === 'false' ||
      rawGuest === 'no' ||
      rawGuest === '0' ||
      rawGuest === 'না';

    const shiftResult = parseFacultyShiftStrict(rawShift, guestFromText);
    if (!shiftResult.value && shiftResult.error) errors.push(shiftResult.error);

    const isGuestTeacher =
      guestFromText || (!explicitNonGuest && shiftResult.value === 'Both Shifts');

    if (errors.length > 0 || !deptResult.value || !shiftResult.value) {
      invalidRows.push({
        rowNumber,
        rawSummary: `${fullName || '(নাম নেই)'} · ${designation || 'পদবি নেই'} · ${rawDept || '—'}`,
        errors,
      });
    } else {
      validRows.push({
        rowNumber,
        full_name: fullName,
        designation,
        department: deptResult.value,
        shift: shiftResult.value,
        is_guest_teacher: isGuestTeacher,
        contact_phone: contactPhone,
        contact_email: contactEmail,
        qualification,
        subjects,
        ...(safePhotoUrl ? { photo_url: safePhotoUrl } : {}),
      });
    }
  }

  return {
    validRows,
    invalidRows,
    totalRows: items.length,
    detectedColumns,
  };
}

export interface BulkImportDefaults {
  department?: string;
  shift?: string;
  semester?: string;
  section?: string;
  batch?: string;
  session?: string;
}

export interface ExtractedRawBulkRows {
  items: Array<{ rowNumber: number; record: Record<string, unknown> }>;
  detectedColumns: string[];
}

export async function extractBulkImportRows(
  file: File,
): Promise<ExtractedRawBulkRows> {
  const lowerName = file.name.toLowerCase();
  let items: Array<{ rowNumber: number; record: Record<string, unknown> }> = [];
  let detectedColumns: string[] = [];

  if (lowerName.endsWith('.xlsx')) {
    const sheetData = await readSheet(file);
    const parsed = matrixToRecords(sheetData as unknown[][]);
    items = parsed.records;
    detectedColumns = parsed.headers;
  } else if (lowerName.endsWith('.json')) {
    const text = await file.text();
    const rawJson = JSON.parse(text) as unknown;
    let arrayData: unknown[] = [];
    if (Array.isArray(rawJson)) {
      arrayData = rawJson;
    } else if (rawJson && typeof rawJson === 'object') {
      const obj = rawJson as Record<string, unknown>;
      const nested =
        obj.students ?? obj.faculty ?? obj.teachers ?? obj.data ?? obj.records;
      if (Array.isArray(nested)) {
        arrayData = nested;
      }
    }
    if (!Array.isArray(arrayData)) {
      throw new Error(
        'JSON ফাইলে একটি অ্যারে ([...]) থাকতে হবে। অনুগ্রহ করে ফরম্যাট যাচাই করুন।',
      );
    }
    items = arrayData
      .filter(
        (entry): entry is Record<string, unknown> =>
          Boolean(entry) && typeof entry === 'object' && !Array.isArray(entry),
      )
      .map((record, idx) => ({ rowNumber: idx + 1, record }));
    if (items[0]) {
      detectedColumns = Object.keys(items[0].record);
    }
  } else if (lowerName.endsWith('.csv') || file.type.includes('csv')) {
    const text = await file.text();
    const matrix = parseCsvMatrix(text);
    const parsed = matrixToRecords(matrix);
    items = parsed.records;
    detectedColumns = parsed.headers;
  } else {
    throw new Error(
      'শুধুমাত্র .csv, .xlsx অথবা .json ফাইল আপলোড করা যাবে।',
    );
  }

  if (items.length === 0) {
    throw new Error('আপলোড করা ফাইলে কোনো ডাটা রো পাওয়া যায়নি।');
  }

  if (items.length > 1000) {
    throw new Error('একবারে সর্বোচ্চ ১,০০০টি রেকর্ড ইম্পোর্ট করা যাবে।');
  }

  return { items, detectedColumns };
}

export function validateBulkItemsWithDefaults(
  items: Array<{ rowNumber: number; record: Record<string, unknown> }>,
  detectedColumns: string[],
  kind: ImportEntityKind,
  defaults?: BulkImportDefaults,
):
  | { kind: 'students'; result: ParsedImportResult<ValidatedStudentImportRow> }
  | { kind: 'faculty'; result: ParsedImportResult<ValidatedFacultyImportRow> } {
  const mergedItems = defaults
    ? items.map(({ rowNumber, record }) => {
        const manual =
          record.__manual && typeof record.__manual === 'object'
            ? (record.__manual as Record<string, boolean>)
            : {};
        if (kind === 'students') {
          const existingDept = pickField(record, [
            'department',
            'technology',
            'dept',
            'ডিপার্টমেন্ট',
            'টেকনোলজি',
          ]);
          const existingShift = pickField(record, ['shift', 'শিফট']);
          const existingSem = pickField(record, ['semester', 'sem', 'সেমিস্টার']);
          const existingSection = pickField(record, [
            'section',
            'sec',
            'group',
            'সেকশন',
            'শাখা',
          ]);
          const existingBatch = pickField(record, ['batch', 'batch_no', 'ব্যাচ']);
          const existingSession = pickField(record, [
            'session',
            'academic_session',
            'সেশন',
          ]);
          return {
            rowNumber,
            record: {
              ...record,
              department: manual.department
                ? existingDept
                : defaults.department || existingDept,
              shift: manual.shift ? existingShift : defaults.shift || existingShift,
              semester: manual.semester
                ? existingSem
                : defaults.semester || existingSem,
              section: manual.section
                ? existingSection
                : defaults.section || existingSection,
              batch: manual.batch ? existingBatch : defaults.batch || existingBatch,
              session: manual.session
                ? existingSession
                : defaults.session || existingSession,
            },
          };
        }

        const existingDept = pickField(record, [
          'department',
          'technology',
          'dept',
          'ডিপার্টমেন্ট',
          'টেকনোলজি',
        ]);
        const existingShift = pickField(record, ['shift', 'শিফট']);
        return {
          rowNumber,
          record: {
            ...record,
            department: manual.department
              ? existingDept
              : defaults.department || existingDept,
            shift: manual.shift ? existingShift : defaults.shift || existingShift,
          },
        };
      })
    : items;

  if (kind === 'students') {
    return {
      kind: 'students',
      result: validateStudentImportRecords(mergedItems, detectedColumns),
    };
  }
  return {
    kind: 'faculty',
    result: validateFacultyImportRecords(mergedItems, detectedColumns),
  };
}

export async function parseBulkImportFile(
  file: File,
  kind: ImportEntityKind,
  defaults?: BulkImportDefaults,
): Promise<
  | { kind: 'students'; result: ParsedImportResult<ValidatedStudentImportRow> }
  | { kind: 'faculty'; result: ParsedImportResult<ValidatedFacultyImportRow> }
> {
  const { items, detectedColumns } = await extractBulkImportRows(file);
  return validateBulkItemsWithDefaults(items, detectedColumns, kind, defaults);
}

export function detectStudentImportDuplicates(
  rows: ValidatedStudentImportRow[],
  existingStudents: ReadonlyArray<{
    id?: string;
    roll_number: string;
    department: string;
    contact_email?: string;
  }>,
): Map<number, DuplicateDetectionResult> {
  const existingByRollDept = new Map<string, string>();
  const existingByRoll = new Map<string, string>();
  const existingByEmail = new Map<string, string>();

  for (const s of existingStudents) {
    const id = s.id ?? '';
    const cleanRoll = s.roll_number.trim().toLowerCase();
    if (cleanRoll && cleanRoll !== 'নিবন্ধিত') {
      existingByRollDept.set(`${cleanRoll}::${s.department}`, id);
      if (!existingByRoll.has(cleanRoll)) {
        existingByRoll.set(cleanRoll, id);
      }
    }
    const cleanEmail = (s.contact_email || '').trim().toLowerCase();
    if (cleanEmail && !existingByEmail.has(cleanEmail)) {
      existingByEmail.set(cleanEmail, id);
    }
  }

  const seenRolls = new Map<string, number>();
  const seenEmails = new Map<string, number>();
  const result = new Map<number, DuplicateDetectionResult>();

  for (const row of rows) {
    const cleanRoll = row.roll_number.trim().toLowerCase();
    const cleanEmail = (row.contact_email || '').trim().toLowerCase();

    const batchRollRow =
      cleanRoll && cleanRoll !== 'নিবন্ধিত' ? seenRolls.get(cleanRoll) : undefined;
    const batchEmailRow = cleanEmail ? seenEmails.get(cleanEmail) : undefined;

    if (batchRollRow !== undefined) {
      result.set(row.rowNumber, {
        status: 'batch_duplicate',
        reason: `সারি #${batchRollRow}-এর সাথে রোল মিলছে`,
      });
    } else if (batchEmailRow !== undefined) {
      result.set(row.rowNumber, {
        status: 'batch_duplicate',
        reason: `সারি #${batchEmailRow}-এর সাথে ইমেইল মিলছে`,
      });
    } else {
      const dbRollMatch =
        cleanRoll && cleanRoll !== 'নিবন্ধিত'
          ? existingByRollDept.get(`${cleanRoll}::${row.department}`) ??
            existingByRoll.get(cleanRoll)
          : undefined;
      const dbEmailMatch = cleanEmail ? existingByEmail.get(cleanEmail) : undefined;

      if (dbRollMatch !== undefined) {
        result.set(row.rowNumber, {
          status: 'existing_db',
          matchedId: dbRollMatch,
          reason: 'ডাটাবেসে একই রোল রয়েছে',
        });
      } else if (dbEmailMatch !== undefined) {
        result.set(row.rowNumber, {
          status: 'existing_db',
          matchedId: dbEmailMatch,
          reason: 'ডাটাবেসে একই ইমেইল রয়েছে',
        });
      } else {
        result.set(row.rowNumber, { status: 'new' });
      }
    }

    if (cleanRoll && cleanRoll !== 'নিবন্ধিত' && !seenRolls.has(cleanRoll)) {
      seenRolls.set(cleanRoll, row.rowNumber);
    }
    if (cleanEmail && !seenEmails.has(cleanEmail)) {
      seenEmails.set(cleanEmail, row.rowNumber);
    }
  }

  return result;
}

function normalizePhoneDigits(phone: string): string {
  const digits = phone.replace(/\D+/g, '');
  return digits.length >= 7 ? digits : '';
}

export function detectFacultyImportDuplicates(
  rows: ValidatedFacultyImportRow[],
  existingFaculty: ReadonlyArray<{
    id?: string;
    full_name: string;
    department: string;
    contact_email?: string;
    contact_phone?: string;
  }>,
): Map<number, DuplicateDetectionResult> {
  const existingByNameDept = new Map<string, string>();
  const existingByEmail = new Map<string, string>();
  const existingByPhone = new Map<string, string>();

  for (const f of existingFaculty) {
    const id = f.id ?? '';
    const nameKey = `${f.full_name.trim().toLowerCase()}::${f.department}`;
    if (!existingByNameDept.has(nameKey)) {
      existingByNameDept.set(nameKey, id);
    }
    const emailKey = (f.contact_email || '').trim().toLowerCase();
    if (emailKey && !existingByEmail.has(emailKey)) {
      existingByEmail.set(emailKey, id);
    }
    const phoneKey = normalizePhoneDigits(f.contact_phone || '');
    if (phoneKey && !existingByPhone.has(phoneKey)) {
      existingByPhone.set(phoneKey, id);
    }
  }

  const seenNameDept = new Map<string, number>();
  const seenEmails = new Map<string, number>();
  const seenPhones = new Map<string, number>();
  const result = new Map<number, DuplicateDetectionResult>();

  for (const row of rows) {
    const nameKey = `${row.full_name.trim().toLowerCase()}::${row.department}`;
    const emailKey = (row.contact_email || '').trim().toLowerCase();
    const phoneKey = normalizePhoneDigits(row.contact_phone || '');

    const batchEmailRow = emailKey ? seenEmails.get(emailKey) : undefined;
    const batchPhoneRow = phoneKey ? seenPhones.get(phoneKey) : undefined;
    const batchNameRow = seenNameDept.get(nameKey);

    if (batchEmailRow !== undefined) {
      result.set(row.rowNumber, {
        status: 'batch_duplicate',
        reason: `সারি #${batchEmailRow}-এর সাথে ইমেইল মিলছে`,
      });
    } else if (batchPhoneRow !== undefined) {
      result.set(row.rowNumber, {
        status: 'batch_duplicate',
        reason: `সারি #${batchPhoneRow}-এর সাথে মোবাইল নম্বর মিলছে`,
      });
    } else if (batchNameRow !== undefined) {
      result.set(row.rowNumber, {
        status: 'batch_duplicate',
        reason: `সারি #${batchNameRow}-এর সাথে নাম ও বিভাগ মিলছে`,
      });
    } else {
      const dbEmail = emailKey ? existingByEmail.get(emailKey) : undefined;
      const dbPhone = phoneKey ? existingByPhone.get(phoneKey) : undefined;
      const dbName = existingByNameDept.get(nameKey);

      if (dbEmail !== undefined) {
        result.set(row.rowNumber, {
          status: 'existing_db',
          matchedId: dbEmail,
          reason: 'ডাটাবেসে একই ইমেইল রয়েছে',
        });
      } else if (dbPhone !== undefined) {
        result.set(row.rowNumber, {
          status: 'existing_db',
          matchedId: dbPhone,
          reason: 'ডাটাবেসে একই মোবাইল রয়েছে',
        });
      } else if (dbName !== undefined) {
        result.set(row.rowNumber, {
          status: 'existing_db',
          matchedId: dbName,
          reason: 'ডাটাবেসে একই নাম ও বিভাগ রয়েছে',
        });
      } else {
        result.set(row.rowNumber, { status: 'new' });
      }
    }

    if (emailKey && !seenEmails.has(emailKey)) {
      seenEmails.set(emailKey, row.rowNumber);
    }
    if (phoneKey && !seenPhones.has(phoneKey)) {
      seenPhones.set(phoneKey, row.rowNumber);
    }
    if (!seenNameDept.has(nameKey)) {
      seenNameDept.set(nameKey, row.rowNumber);
    }
  }

  return result;
}

export function buildSampleCsv(kind: ImportEntityKind): string {
  if (kind === 'students') {
    const rows = [
      ['full_name', 'roll_number', 'registration_number', 'department', 'shift', 'semester', 'batch', 'section', 'contact_email', 'phone'],
      ['তানভীর আহমেদ', '654321', '1502234567', 'Computer Science & Technology', '1st Shift', '4th Semester', '2022-23', 'A', 'tanvir.654321@bspi.edu.bd', '01711-110001'],
      ['সাবিনা ইয়াসমিন', '654322', '1502234568', 'Electrical Technology', '2nd Shift', '6th Semester', '2021-22', 'B', 'sabina.654322@bspi.edu.bd', '01711-110002'],
      ['মো. রাকিবুল ইসলাম', '654323', '1502234569', 'Mechanical Technology', '1st Shift', '2nd Semester', '2023-24', 'A', 'rakib.654323@bspi.edu.bd', '01711-110003'],
      ['আরিফুল হক', '654324', '1502234570', 'Civil (Wood) Technology', '1st Shift', '5th Semester', '2022-23', 'A', 'ariful.654324@bspi.edu.bd', '01711-110004'],
    ];
    return `\uFEFF${rows.map((r) => r.map((v) => `"${v}"`).join(',')).join('\n')}`;
  }

  const rows = [
    ['full_name', 'designation', 'department', 'shift', 'is_guest_teacher', 'contact_phone', 'contact_email', 'qualification', 'subjects'],
    ['ইঞ্জি. মো. কামরুল হাসান', 'Chief Instructor', 'Computer Science & Technology', '1st Shift', 'false', '01711-000101', 'kamrul.cst@bspi.edu.bd', 'B.Sc in CSE', 'Database, Web Programming'],
    ['ইঞ্জি. ফারহানা আক্তার', 'Instructor', 'Electrical Technology', '2nd Shift', 'false', '01711-000102', 'farhana.et@bspi.edu.bd', 'B.Sc in EEE', 'Circuit Analysis, Power Systems'],
    ['ইঞ্জি. মাহমুদুল করিম', 'Guest Teacher', 'Civil (Wood) Technology', 'Both Shifts', 'true', '01711-000103', 'mahmud.cwt@bspi.edu.bd', 'B.Sc in Civil Engineering', 'Wood Craft, Structural Mechanics'],
  ];
  return `\uFEFF${rows.map((r) => r.map((v) => `"${v}"`).join(',')).join('\n')}`;
}
