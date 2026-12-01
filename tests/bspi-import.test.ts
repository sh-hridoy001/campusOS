import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSampleCsv,
  parseBspiDepartmentStrict,
  parseCsvMatrix,
  parseFacultyShiftStrict,
  parseSemesterStrict,
  parseShiftStrict,
  validateFacultyImportRecords,
  validateStudentImportRecords,
} from '../src/lib/bspiImport.ts';
import { normalizePortraitBox } from '../src/lib/imageUtils.ts';
import {
  normalizeExtractedDepartment,
  sanitizePortraitBox,
} from '../serverApp.ts';
import { BSPI_DEPARTMENTS } from '../src/types.ts';

test('parseBspiDepartmentStrict accepts all 6 BSPI technologies and rejects standalone Civil', () => {
  assert.equal(BSPI_DEPARTMENTS.length, 6);

  for (const dept of BSPI_DEPARTMENTS) {
    const res = parseBspiDepartmentStrict(dept);
    assert.equal(res.value, dept);
  }

  assert.equal(parseBspiDepartmentStrict('CST').value, 'Computer Science & Technology');
  assert.equal(parseBspiDepartmentStrict('85').value, 'Computer Science & Technology');
  assert.equal(parseBspiDepartmentStrict('Civil Wood').value, 'Civil (Wood) Technology');
  assert.equal(parseBspiDepartmentStrict('সিভিল (উড)').value, 'Civil (Wood) Technology');
  assert.equal(parseBspiDepartmentStrict('65').value, 'Civil (Wood) Technology');

  // Standalone Civil / Civil Technology / Code 64 must be strictly rejected
  for (const invalidCivil of ['Civil', 'Civil Technology', 'CE', '64', 'সিভিল']) {
    const res = parseBspiDepartmentStrict(invalidCivil);
    assert.equal(res.value, null);
    assert.ok(res.error && res.error.includes('Civil (Wood) Technology'));
  }

  assert.equal(parseBspiDepartmentStrict('Architecture').value, null);
});

test('parseShiftStrict, parseFacultyShiftStrict, and parseSemesterStrict handle English and Bengali inputs', () => {
  assert.equal(parseShiftStrict('1st Shift').value, '1st Shift');
  assert.equal(parseShiftStrict('১ম শিফট').value, '1st Shift');
  assert.equal(parseShiftStrict('2').value, '2nd Shift');
  assert.equal(parseShiftStrict('২য় শিফট').value, '2nd Shift');
  assert.equal(parseShiftStrict('3rd Shift').value, null);

  assert.equal(parseFacultyShiftStrict('Both Shifts').value, 'Both Shifts');
  assert.equal(parseFacultyShiftStrict('উভয় শিফট').value, 'Both Shifts');
  assert.equal(parseFacultyShiftStrict('', true).value, 'Both Shifts');
  assert.equal(parseFacultyShiftStrict('3rd Shift').value, null);

  assert.equal(parseSemesterStrict('4th Semester').value, '4th Semester');
  assert.equal(parseSemesterStrict('4').value, '4th Semester');
  assert.equal(parseSemesterStrict('৬ষ্ঠ').value, '6th Semester');
  assert.equal(parseSemesterStrict('9th Semester').value, null);
});

test('parseCsvMatrix handles UTF-8 BOM, quoted fields, and CRLF', () => {
  const csv = '\uFEFFfull_name,roll_number,department\r\n"আরিফ, মো.",654321,"Civil (Wood) Technology"\r\n';
  const rows = parseCsvMatrix(csv);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], ['full_name', 'roll_number', 'department']);
  assert.deepEqual(rows[1], ['আরিফ, মো.', '654321', 'Civil (Wood) Technology']);
});

test('sample student and faculty CSV templates validate cleanly with zero errors', () => {
  const studentCsv = buildSampleCsv('students');
  const studentMatrix = parseCsvMatrix(studentCsv);
  const studentHeaders = studentMatrix[0];
  const studentItems = studentMatrix.slice(1).map((cells, idx) => {
    const record: Record<string, unknown> = {};
    studentHeaders.forEach((h, i) => {
      record[h] = cells[i] ?? '';
    });
    return { rowNumber: idx + 2, record };
  });
  const studentResult = validateStudentImportRecords(studentItems, studentHeaders);
  assert.equal(studentResult.invalidRows.length, 0);
  assert.equal(studentResult.validRows.length, 4);
  assert.equal(studentResult.validRows[0].batch, '2022-23');
  assert.equal(studentResult.validRows[0].section, 'A');

  const facultyCsv = buildSampleCsv('faculty');
  const facultyMatrix = parseCsvMatrix(facultyCsv);
  const facultyHeaders = facultyMatrix[0];
  const facultyItems = facultyMatrix.slice(1).map((cells, idx) => {
    const record: Record<string, unknown> = {};
    facultyHeaders.forEach((h, i) => {
      record[h] = cells[i] ?? '';
    });
    return { rowNumber: idx + 2, record };
  });
  const facultyResult = validateFacultyImportRecords(facultyItems, facultyHeaders);
  assert.equal(facultyResult.invalidRows.length, 0);
  assert.equal(facultyResult.validRows.length, 3);
  assert.equal(facultyResult.validRows[2].is_guest_teacher, true);
  assert.equal(facultyResult.validRows[2].shift, 'Both Shifts');
});

test('validateStudentImportRecords separates valid rows from invalid Civil/missing roll rows', () => {
  const result = validateStudentImportRecords([
    {
      rowNumber: 2,
      record: {
        নাম: 'নাদিম মাহমুদ',
        রোল: '701122',
        ডিপার্টমেন্ট: 'Mechanical Technology',
        শিফট: '1st Shift',
        সেমিস্টার: '4th Semester',
      },
    },
    {
      rowNumber: 3,
      record: {
        নাম: 'রহিম',
        রোল: '',
        ডিপার্টমেন্ট: 'Civil Technology',
        শিফট: '2nd Shift',
        সেমিস্টার: '2nd Semester',
      },
    },
  ]);

  assert.equal(result.validRows.length, 1);
  assert.equal(result.validRows[0].department, 'Mechanical Technology');
  assert.equal(result.invalidRows.length, 1);
  assert.equal(result.invalidRows[0].rowNumber, 3);
  assert.equal(result.invalidRows[0].errors.length, 2);
});

test('validateFacultyImportRecords handles খন্ডকালীন শিক্ষক, explicit non-guest flag, and photo_url sanitization', () => {
  const safeDataUri = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/';
  const result = validateFacultyImportRecords([
    {
      rowNumber: 2,
      record: {
        full_name: 'আবু হাসনাত মোঃ রিয়াজ',
        designation: 'খন্ডকালীন শিক্ষক',
        department: 'Computer Science & Technology',
        shift: 'Both Shifts',
        photo_url: safeDataUri,
      },
    },
    {
      rowNumber: 3,
      record: {
        full_name: 'জসিম উদ্দিন',
        designation: 'চীফ ইনস্ট্রাক্টর',
        department: 'Computer Science & Technology',
        shift: 'Both Shifts',
        is_guest_teacher: 'false',
        photo_url: 'javascript:alert(1)',
      },
    },
  ]);

  assert.equal(result.invalidRows.length, 0);
  assert.equal(result.validRows.length, 2);

  assert.equal(result.validRows[0].is_guest_teacher, true);
  assert.equal(result.validRows[0].photo_url, safeDataUri);

  assert.equal(result.validRows[1].is_guest_teacher, false);
  assert.equal(result.validRows[1].shift, 'Both Shifts');
  assert.equal(result.validRows[1].photo_url, undefined);
});

test('normalizePortraitBox and sanitizePortraitBox clamp coordinates and reject degenerate boxes', () => {
  assert.deepEqual(
    normalizePortraitBox({ ymin: -20, xmin: 10.4, ymax: 1050, xmax: 350.6 }),
    { ymin: 0, xmin: 10, ymax: 1000, xmax: 351 },
  );
  assert.equal(normalizePortraitBox({ ymin: 100, xmin: 100, ymax: 110, xmax: 110 }), null);
  assert.equal(normalizePortraitBox({ ymin: 'bad', xmin: 10, ymax: 200, xmax: 200 }), null);

  assert.deepEqual(
    sanitizePortraitBox({ ymin: 120, xmin: 240, ymax: 480, xmax: 560 }),
    { ymin: 120, xmin: 240, ymax: 480, xmax: 560 },
  );
  assert.equal(sanitizePortraitBox({ ymin: 10, xmin: 10, ymax: 15, xmax: 15 }), undefined);
  assert.equal(sanitizePortraitBox(null), undefined);
});

test('normalizeExtractedDepartment maps Bengali department headers and rejects standalone সিভিল', () => {
  assert.equal(
    normalizeExtractedDepartment('কম্পিউটার বিভাগের পরিচিতি'),
    'Computer Science & Technology',
  );
  assert.equal(
    normalizeExtractedDepartment('ইলেকট্রিক্যাল টেকনোলজি'),
    'Electrical Technology',
  );
  assert.equal(
    normalizeExtractedDepartment('সিভিল (উড) টেকনোলজি'),
    'Civil (Wood) Technology',
  );
  assert.equal(normalizeExtractedDepartment('সিভিল'), '');
  assert.equal(normalizeExtractedDepartment('Civil Technology'), '');
});

