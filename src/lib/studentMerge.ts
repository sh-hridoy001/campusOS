import type {
  BspiDepartmentName,
  CampusStudentRecord,
  SemesterType,
  ShiftType,
  StudentPrivateInfo,
} from '../types';

export interface StudentPublicPayload {
  full_name: string;
  roll_number: string;
  department: BspiDepartmentName;
  shift: ShiftType;
  semester: SemesterType;
  batch: string;
  section: string;
  session: string;
  photo_url: string;
}

export interface StudentPrivatePayload {
  registration_number: string;
  contact_email: string;
  phone: string;
  blood_group: string;
  bio: string;
}

export type StudentMergeMode = 'preserve_existing' | 'overwrite';

export interface StudentMatchResult {
  record: CampusStudentRecord;
  matchType: 'roll_dept_shift' | 'roll_dept' | 'reg_dept_shift' | 'reg_dept';
}

const BENGALI_DIGITS: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

const PLACEHOLDER_NAMES = new Set([
  'bspi শিক্ষার্থী',
  'bspi member',
  'student',
  'নিবন্ধিত',
]);

export function normalizeStudentLookupToken(value?: string | null): string {
  if (!value) return '';
  return value
    .trim()
    .replace(/[০-৯]/g, (ch) => BENGALI_DIGITS[ch] ?? ch)
    .replace(/\s+/g, '')
    .toLowerCase();
}

export function isPlaceholderRollNumber(roll?: string | null): boolean {
  const cleaned = (roll ?? '').trim();
  return !cleaned || cleaned === 'নিবন্ধিত';
}

function scoreRecordRichness(record: CampusStudentRecord): number {
  let score = 0;
  if (record.linked_uid) score += 20;
  if (!isPlaceholderRollNumber(record.roll_number)) score += 10;
  if (record.full_name && !PLACEHOLDER_NAMES.has(record.full_name.trim().toLowerCase())) {
    score += 4;
  }
  if (record.registration_number) score += 2;
  if (record.batch) score += 1;
  if (record.section) score += 1;
  if (record.session) score += 1;
  if (record.photo_url) score += 2;
  return score;
}

function pickCandidateByPriority(
  candidates: CampusStudentRecord[],
  actorUid?: string,
): CampusStudentRecord | null {
  if (candidates.length === 0) return null;
  return [...candidates].sort((a, b) => {
    const aOwn = actorUid && (a.linked_uid === actorUid || a.id === actorUid) ? 1 : 0;
    const bOwn = actorUid && (b.linked_uid === actorUid || b.id === actorUid) ? 1 : 0;
    if (aOwn !== bOwn) return bOwn - aOwn;

    const aUnlinked = !a.linked_uid ? 1 : 0;
    const bUnlinked = !b.linked_uid ? 1 : 0;
    if (aUnlinked !== bUnlinked) return bUnlinked - aUnlinked;

    return scoreRecordRichness(b) - scoreRecordRichness(a);
  })[0];
}

export function findMatchingStudentRecord(
  submitted: {
    roll_number: string;
    registration_number?: string;
    department: BspiDepartmentName;
    shift?: ShiftType;
    actorUid?: string;
  },
  candidates: ReadonlyArray<CampusStudentRecord>,
): StudentMatchResult | null {
  const targetRoll = isPlaceholderRollNumber(submitted.roll_number)
    ? ''
    : normalizeStudentLookupToken(submitted.roll_number);
  const targetReg = normalizeStudentLookupToken(submitted.registration_number);

  const validCandidates = candidates.filter(
    (c) => !isPlaceholderRollNumber(c.roll_number),
  );

  if (targetRoll) {
    const sameRollDeptShift = validCandidates.filter(
      (c) =>
        normalizeStudentLookupToken(c.roll_number) === targetRoll &&
        c.department === submitted.department &&
        (!submitted.shift || c.shift === submitted.shift),
    );
    const hitShift = pickCandidateByPriority(sameRollDeptShift, submitted.actorUid);
    if (hitShift) {
      return { record: hitShift, matchType: 'roll_dept_shift' };
    }

    const sameRollDept = validCandidates.filter(
      (c) =>
        normalizeStudentLookupToken(c.roll_number) === targetRoll &&
        c.department === submitted.department,
    );
    const hitDept = pickCandidateByPriority(sameRollDept, submitted.actorUid);
    if (hitDept) {
      return { record: hitDept, matchType: 'roll_dept' };
    }
  }

  if (targetReg) {
    const sameRegDeptShift = validCandidates.filter(
      (c) =>
        normalizeStudentLookupToken(c.registration_number) === targetReg &&
        c.department === submitted.department &&
        (!submitted.shift || c.shift === submitted.shift),
    );
    const hitRegShift = pickCandidateByPriority(sameRegDeptShift, submitted.actorUid);
    if (hitRegShift) {
      return { record: hitRegShift, matchType: 'reg_dept_shift' };
    }

    const sameRegDept = validCandidates.filter(
      (c) =>
        normalizeStudentLookupToken(c.registration_number) === targetReg &&
        c.department === submitted.department,
    );
    const hitRegDept = pickCandidateByPriority(sameRegDept, submitted.actorUid);
    if (hitRegDept) {
      return { record: hitRegDept, matchType: 'reg_dept' };
    }
  }

  return null;
}

function pickNonDestructiveValue(
  existingValue: string | undefined,
  incomingValue: string,
  ignorePlaceholders = false,
): string {
  const existingClean = (existingValue ?? '').trim();
  const incomingClean = incomingValue.trim();
  if (
    existingClean &&
    (!ignorePlaceholders || !PLACEHOLDER_NAMES.has(existingClean.toLowerCase()))
  ) {
    return existingClean;
  }
  return incomingClean;
}

export function mergeStudentPublicFields(
  existing: Partial<CampusStudentRecord>,
  incoming: StudentPublicPayload,
  mode: StudentMergeMode,
  linkUid?: string,
): StudentPublicPayload & { linked_uid?: string } {
  const sanitizedIncoming: StudentPublicPayload = {
    full_name: incoming.full_name.trim().slice(0, 120),
    roll_number: incoming.roll_number.trim().slice(0, 40),
    department: incoming.department,
    shift: incoming.shift,
    semester: incoming.semester,
    batch: incoming.batch.trim().slice(0, 30),
    section: incoming.section.trim().slice(0, 20),
    session: incoming.session.trim().slice(0, 30),
    photo_url: incoming.photo_url,
  };

  const resolvedLinkUid = (existing.linked_uid || linkUid || '').trim();

  if (mode === 'overwrite') {
    return {
      ...sanitizedIncoming,
      ...(resolvedLinkUid ? { linked_uid: resolvedLinkUid } : {}),
    };
  }

  const existingRoll = (existing.roll_number ?? '').trim();
  const keepRoll = !isPlaceholderRollNumber(existingRoll)
    ? existingRoll.slice(0, 40)
    : sanitizedIncoming.roll_number;

  return {
    full_name: pickNonDestructiveValue(
      existing.full_name,
      sanitizedIncoming.full_name,
      true,
    ).slice(0, 120),
    roll_number: keepRoll,
    department: existing.department ?? sanitizedIncoming.department,
    shift: existing.shift ?? sanitizedIncoming.shift,
    semester: existing.semester ?? sanitizedIncoming.semester,
    batch: pickNonDestructiveValue(existing.batch, sanitizedIncoming.batch).slice(
      0,
      30,
    ),
    section: pickNonDestructiveValue(
      existing.section,
      sanitizedIncoming.section,
    ).slice(0, 20),
    session: pickNonDestructiveValue(
      existing.session,
      sanitizedIncoming.session,
    ).slice(0, 30),
    photo_url: (existing.photo_url ?? '').trim()
      ? (existing.photo_url as string)
      : sanitizedIncoming.photo_url,
    ...(resolvedLinkUid ? { linked_uid: resolvedLinkUid } : {}),
  };
}

export function mergeStudentPrivateFields(
  existing: StudentPrivateInfo | Partial<CampusStudentRecord> | null | undefined,
  incoming: StudentPrivatePayload,
  mode: StudentMergeMode,
): StudentPrivatePayload {
  const sanitizedIncoming: StudentPrivatePayload = {
    registration_number: incoming.registration_number.trim().slice(0, 40),
    contact_email: incoming.contact_email.trim().slice(0, 160),
    phone: incoming.phone.trim().slice(0, 40),
    blood_group: incoming.blood_group.trim().slice(0, 10),
    bio: incoming.bio.trim().slice(0, 500),
  };

  if (mode === 'overwrite' || !existing) {
    return sanitizedIncoming;
  }

  return {
    registration_number: pickNonDestructiveValue(
      existing.registration_number,
      sanitizedIncoming.registration_number,
    ).slice(0, 40),
    contact_email: pickNonDestructiveValue(
      existing.contact_email,
      sanitizedIncoming.contact_email,
    ).slice(0, 160),
    phone: pickNonDestructiveValue(existing.phone, sanitizedIncoming.phone).slice(
      0,
      40,
    ),
    blood_group: pickNonDestructiveValue(
      existing.blood_group,
      sanitizedIncoming.blood_group,
    ).slice(0, 10),
    bio: pickNonDestructiveValue(existing.bio, sanitizedIncoming.bio).slice(0, 500),
  };
}

export function deduplicateStudentDirectoryRecords(
  students: ReadonlyArray<CampusStudentRecord>,
): CampusStudentRecord[] {
  const uniqueMap = new Map<string, CampusStudentRecord>();

  for (const s of students) {
    if (isPlaceholderRollNumber(s.roll_number)) {
      continue;
    }
    const key = `${normalizeStudentLookupToken(s.roll_number)}::${s.department}`;
    const existing = uniqueMap.get(key);
    if (!existing) {
      uniqueMap.set(key, s);
      continue;
    }
    if (scoreRecordRichness(s) > scoreRecordRichness(existing)) {
      uniqueMap.set(key, s);
    }
  }

  return Array.from(uniqueMap.values());
}
