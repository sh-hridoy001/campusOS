import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  deduplicateStudentDirectoryRecords,
  findMatchingStudentRecord,
  isPlaceholderRollNumber,
  mergeStudentPrivateFields,
  mergeStudentPublicFields,
  normalizeStudentLookupToken,
} from '../src/lib/studentMerge.ts';
import type { CampusStudentRecord } from '../src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function makeStudent(
  overrides: Partial<CampusStudentRecord> = {},
): CampusStudentRecord {
  return {
    id: 'admin-doc-1',
    full_name: 'Md. Rahim Uddin',
    roll_number: '654321',
    department: 'Computer Science & Technology',
    shift: '1st Shift',
    semester: '5th Semester',
    batch: '2022-23',
    section: 'A',
    session: '2022-23',
    created_by: 'admin-uid-1',
    ...overrides,
  };
}

test('normalizeStudentLookupToken converts Bengali digits and strips whitespace', () => {
  assert.equal(normalizeStudentLookupToken(' ৬৫৪৩২১ '), '654321');
  assert.equal(normalizeStudentLookupToken('1502-1987 65'), '1502-198765');
  assert.equal(isPlaceholderRollNumber('নিবন্ধিত'), true);
  assert.equal(isPlaceholderRollNumber('   '), true);
  assert.equal(isPlaceholderRollNumber('654321'), false);
});

test('findMatchingStudentRecord matches existing admin-imported student by roll + department + shift and registration fallback', () => {
  const candidates: CampusStudentRecord[] = [
    makeStudent({
      id: 'cst-1st',
      roll_number: '654321',
      department: 'Computer Science & Technology',
      shift: '1st Shift',
      registration_number: '1502198765',
    }),
    makeStudent({
      id: 'cst-2nd',
      roll_number: '654322',
      department: 'Computer Science & Technology',
      shift: '2nd Shift',
      registration_number: '1502198766',
    }),
    makeStudent({
      id: 'placeholder-uid',
      full_name: 'Gmail User',
      roll_number: 'নিবন্ধিত',
      department: 'Computer Science & Technology',
      shift: '1st Shift',
    }),
    makeStudent({
      id: 'et-same-roll',
      roll_number: '654321',
      department: 'Electrical Technology',
      shift: '1st Shift',
    }),
  ];

  // Exact Roll + Department + Shift (supporting Bengali numeral input)
  const hit1 = findMatchingStudentRecord(
    {
      roll_number: '৬৫৪৩২১',
      department: 'Computer Science & Technology',
      shift: '1st Shift',
    },
    candidates,
  );
  assert.equal(hit1?.record.id, 'cst-1st');
  assert.equal(hit1?.matchType, 'roll_dept_shift');

  // Same Roll + Department even if user selected different shift in onboarding
  const hit2 = findMatchingStudentRecord(
    {
      roll_number: '654322',
      department: 'Computer Science & Technology',
      shift: '1st Shift',
    },
    candidates,
  );
  assert.equal(hit2?.record.id, 'cst-2nd');
  assert.equal(hit2?.matchType, 'roll_dept');

  // Registration number + Department fallback
  const hit3 = findMatchingStudentRecord(
    {
      roll_number: '999999',
      registration_number: '1502198766',
      department: 'Computer Science & Technology',
      shift: '2nd Shift',
    },
    candidates,
  );
  assert.equal(hit3?.record.id, 'cst-2nd');
  assert.equal(hit3?.matchType, 'reg_dept_shift');

  // Different department does NOT wrongly match another department's student
  const miss = findMatchingStudentRecord(
    {
      roll_number: '654321',
      department: 'Mechanical Technology',
      shift: '1st Shift',
    },
    candidates,
  );
  assert.equal(miss, null);
});

test('mergeStudentPublicFields and mergeStudentPrivateFields preserve admin-imported fields and add newly submitted info', () => {
  const adminExisting = makeStudent({
    id: 'admin-doc-1',
    full_name: 'Official Admin Name',
    roll_number: '654321',
    department: 'Computer Science & Technology',
    shift: '1st Shift',
    semester: '5th Semester',
    batch: 'Batch-22',
    section: 'A',
    session: '2022-23',
    photo_url: '',
  });

  const mergedPublic = mergeStudentPublicFields(
    adminExisting,
    {
      full_name: 'Google Nickname',
      roll_number: '654321',
      department: 'Computer Science & Technology',
      shift: '2nd Shift',
      semester: '4th Semester',
      batch: 'Batch-99',
      section: 'B',
      session: '2023-24',
      photo_url: 'data:image/jpeg;base64,ABC123',
    },
    'preserve_existing',
    'google-uid-99',
  );

  // Admin-imported official fields remain intact; missing photo & linked_uid are added
  assert.equal(mergedPublic.full_name, 'Official Admin Name');
  assert.equal(mergedPublic.roll_number, '654321');
  assert.equal(mergedPublic.shift, '1st Shift');
  assert.equal(mergedPublic.semester, '5th Semester');
  assert.equal(mergedPublic.batch, 'Batch-22');
  assert.equal(mergedPublic.section, 'A');
  assert.equal(mergedPublic.session, '2022-23');
  assert.equal(mergedPublic.photo_url, 'data:image/jpeg;base64,ABC123');
  assert.equal(mergedPublic.linked_uid, 'google-uid-99');

  const mergedPrivate = mergeStudentPrivateFields(
    {
      registration_number: '1502198765',
      contact_email: '',
      phone: '',
      blood_group: '',
      bio: '',
    },
    {
      registration_number: '0000000000',
      contact_email: 'rahim@gmail.com',
      phone: '01712345678',
      blood_group: 'O+',
      bio: 'Kaptai Hostel',
    },
    'preserve_existing',
  );

  // Existing registration_number preserved while empty personal fields are added
  assert.equal(mergedPrivate.registration_number, '1502198765');
  assert.equal(mergedPrivate.contact_email, 'rahim@gmail.com');
  assert.equal(mergedPrivate.phone, '01712345678');
  assert.equal(mergedPrivate.blood_group, 'O+');
  assert.equal(mergedPrivate.bio, 'Kaptai Hostel');
});

test('deduplicateStudentDirectoryRecords strips নিবন্ধিত cards and keeps single rich/linked entry per roll + department', () => {
  const input: CampusStudentRecord[] = [
    makeStudent({
      id: 'legacy-placeholder',
      full_name: 'Google User',
      roll_number: 'নিবন্ধিত',
      department: 'Computer Science & Technology',
    }),
    makeStudent({
      id: 'dup-unlinked',
      roll_number: '654321',
      department: 'Computer Science & Technology',
      linked_uid: undefined,
      photo_url: '',
    }),
    makeStudent({
      id: 'dup-linked',
      roll_number: '৬৫৪৩২১',
      department: 'Computer Science & Technology',
      linked_uid: 'google-uid-99',
      photo_url: 'data:image/jpeg;base64,XYZ',
    }),
    makeStudent({
      id: 'et-student',
      roll_number: '654321',
      department: 'Electrical Technology',
    }),
  ];

  const deduped = deduplicateStudentDirectoryRecords(input);
  assert.equal(deduped.length, 2);
  assert.equal(
    deduped.some((s) => s.roll_number === 'নিবন্ধিত'),
    false,
  );
  assert.equal(
    deduped.find((s) => s.department === 'Computer Science & Technology')?.id,
    'dup-linked',
  );
  assert.equal(
    deduped.find((s) => s.department === 'Electrical Technology')?.id,
    'et-student',
  );
});

test('StudentDirectoryPanel shows clean student counts without tech code clutter and App.tsx never auto-writes নিবন্ধিত student cards', () => {
  const dirSource = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/StudentDirectoryPanel.tsx'),
    'utf-8',
  );
  const appSource = fs.readFileSync(path.join(ROOT_DIR, 'src/App.tsx'), 'utf-8');
  const rulesSource = fs.readFileSync(
    path.join(ROOT_DIR, 'firestore.rules'),
    'utf-8',
  );

  // StudentDirectoryPanel must not mix BTEB DEPT_TECH_CODE numbers into technology filter counts
  assert.equal(/DEPT_TECH_CODE/.test(dirSource), false);
  assert.match(dirSource, /deduplicateStudentDirectoryRecords/);
  assert.match(dirSource, /\{localizeDepartment\(dept,\s*lang\)\}\s*\(\{count\}\)/);

  // App.tsx must not write roll_number: 'নিবন্ধিত' anywhere
  assert.equal(/roll_number:\s*'নিবন্ধিত'/.test(appSource), false);
  assert.match(appSource, /matchExisting:\s*true/);
  assert.match(appSource, /mergeMode:\s*'preserve_existing'/);

  // firestore.rules validates linked_uid and prevents claiming an already-linked student record
  assert.match(rulesSource, /function isLinkedStudent\(studentId\)/);
  assert.match(rulesSource, /\!\('linked_uid' in existing\(\)\) \|\| existing\(\)\.linked_uid == ''/);
});

test('StudentDirectoryPanel implements hover-to-expand cards, kinetic typography, smooth motion & View/Edit/Delete controls', () => {
  const dirSource = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/StudentDirectoryPanel.tsx'),
    'utf-8',
  );
  const cssSource = fs.readFileSync(path.join(ROOT_DIR, 'src/index.css'), 'utf-8');

  assert.match(dirSource, /campus-student-card/);
  assert.match(dirSource, /campus-student-expand/);
  assert.match(dirSource, /campus-kinetic-heading/);
  assert.match(dirSource, /campus-kinetic-name/);
  assert.match(dirSource, /'View Details'/);
  assert.match(dirSource, /'Edit'/);
  assert.match(dirSource, /'Delete'/);
  assert.match(dirSource, /deleteStudentDirectoryRecord/);
  assert.match(dirSource, /viewport=\{\{\s*once:\s*true/);

  assert.match(cssSource, /300ms\s+cubic-bezier\(0\.22,\s*1,\s*0\.36,\s*1\)/);
  assert.match(cssSource, /prefers-reduced-motion:\s*reduce/);
});
