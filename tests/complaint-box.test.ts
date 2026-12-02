import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildComplaintPayload,
  generateComplaintTrackingId,
  isValidTrackingId,
  normalizeTrackingId,
  validateComplaintSubmission,
} from '../src/lib/complaints.ts';
import { COMPLAINT_CATEGORIES } from '../src/types.ts';

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), 'utf8');
}

test('Tracking ID generator & normalizer produce valid OBH-XXXX format', () => {
  for (let i = 0; i < 20; i += 1) {
    const id = generateComplaintTrackingId();
    assert.match(id, /^OBH-[A-Z0-9]{4}$/);
    assert.equal(isValidTrackingId(id), true);
  }
  assert.equal(normalizeTrackingId('  obh-4k9p  '), 'OBH-4K9P');
  assert.equal(isValidTrackingId('OBH-4K9P'), true);
  assert.equal(isValidTrackingId('INVALID-1'), false);
});

test('buildComplaintPayload strictly omits all identity fields when isAnonymous is true', () => {
  const payload = buildComplaintPayload('obh-7k9m', {
    category: 'ল্যাব ও ইকুইপমেন্ট',
    subject: 'ল্যাব-২ এ প্রজেক্টর সমস্যা',
    description: 'কম্পিউটার ল্যাব ২-এ প্রজেক্টর কেবল সংযোগ পাচ্ছে না, ক্লাসে অসুবিধা হচ্ছে।',
    isAnonymous: true,
    submitter: {
      uid: 'student-uid-123',
      fullName: 'Test Student',
      rollNumber: '654321',
      email: 'student@bspi.edu.bd',
      department: 'Computer Science & Technology',
    },
  });

  assert.equal(payload.tracking_id, 'OBH-7K9M');
  assert.equal(payload.is_anonymous, true);
  assert.equal(payload.status, 'pending');
  assert.equal('submitted_by_uid' in payload, false);
  assert.equal('submitted_by_name' in payload, false);
  assert.equal('submitted_by_roll' in payload, false);
  assert.equal('submitted_by_email' in payload, false);
  assert.equal('submitted_by_department' in payload, false);
});

test('buildComplaintPayload attaches submitter identity when isAnonymous is false', () => {
  const payload = buildComplaintPayload('OBH-9P2Q', {
    category: 'ক্লাস ও রুটিন',
    subject: 'রুটিন সমন্বয় অনুরোধ',
    description: 'রবিবারের ৩য় পিরিয়ডের রুম নম্বর রুটিনে আপডেট করা প্রয়োজন।',
    isAnonymous: false,
    submitter: {
      uid: 'student-uid-123',
      fullName: 'Test Student',
      rollNumber: '654321',
      email: 'student@bspi.edu.bd',
      department: 'Computer Science & Technology',
    },
  });

  assert.equal(payload.is_anonymous, false);
  assert.equal(payload.submitted_by_uid, 'student-uid-123');
  assert.equal(payload.submitted_by_name, 'Test Student');
  assert.equal(payload.submitted_by_roll, '654321');
  assert.equal(payload.submitted_by_email, 'student@bspi.edu.bd');
  assert.equal(payload.submitted_by_department, 'Computer Science & Technology');
});

test('validateComplaintSubmission validates exact categories, subject length, and description length', () => {
  assert.equal(COMPLAINT_CATEGORIES.length, 6);
  assert.deepEqual([...COMPLAINT_CATEGORIES], [
    'ক্লাস ও রুটিন',
    'ল্যাব ও ইকুইপমেন্ট',
    'হোস্টেল ও ক্যাম্পাস সুবিধা',
    'প্রশাসনিক সেবা',
    'নিরাপত্তা ও শৃঙ্খলা',
    'পরামর্শ / অন্যান্য',
  ]);

  assert.notEqual(
    validateComplaintSubmission({
      category: 'Invalid Category',
      subject: 'Valid subject',
      description: 'Valid complaint description text.',
    }),
    null,
  );
  assert.notEqual(
    validateComplaintSubmission({
      category: COMPLAINT_CATEGORIES[0],
      subject: 'Hi',
      description: 'Valid complaint description text.',
    }),
    null,
  );
  assert.notEqual(
    validateComplaintSubmission({
      category: COMPLAINT_CATEGORIES[0],
      subject: 'Valid subject',
      description: 'Too short',
    }),
    null,
  );
  assert.equal(
    validateComplaintSubmission({
      category: COMPLAINT_CATEGORIES[0],
      subject: 'ল্যাব রুটিন আপডেট',
      description: 'অনুগ্রহ করে ৬ষ্ঠ সেমিস্টারের ল্যাব রুটিনটি হালনাগাদ করুন।',
    }),
    null,
  );
});

test('firestore.rules restricts complaints list/read/update strictly to Admin and isolates zero-PII status lookup', () => {
  const rules = readProjectFile('firestore.rules');

  // Strict Admin-only reads & updates on /complaints/{trackingId} (NOT manager/teacher)
  assert.match(
    rules,
    /match \/complaints\/\{trackingId\}[\s\S]*allow get:\s*if isSignedIn\(\) && isValidComplaintId\(trackingId\) && isAdmin\(\);[\s\S]*allow list:\s*if isSignedIn\(\) && isAdmin\(\);/,
  );
  assert.match(
    rules,
    /match \/complaints\/\{trackingId\}[\s\S]*allow update:\s*if isSignedIn\(\)\s*&& isValidComplaintId\(trackingId\)\s*&& isAdmin\(\)/,
  );
  assert.match(
    rules,
    /data\.is_anonymous == true\s*&& !\('submitted_by_uid' in data\)\s*&& !\('submitted_by_name' in data\)\s*&& !\('submitted_by_roll' in data\)\s*&& !\('submitted_by_email' in data\)/,
  );

  // Zero-PII exact-ID lookup on /complaint_status/{trackingId}
  assert.match(
    rules,
    /function isValidComplaintStatusDoc\(data\)[\s\S]*data\.keys\(\)\.hasOnly\(\['tracking_id', 'status', 'admin_remark', 'updated_at'\]\)/,
  );
  assert.match(
    rules,
    /match \/complaint_status\/\{trackingId\}[\s\S]*allow get:\s*if isSignedIn\(\) && isValidComplaintId\(trackingId\);[\s\S]*allow list:\s*if isSignedIn\(\) && isAdmin\(\);/,
  );
});

test('ComplaintBoxPanel, AdminPanel, TopNavShell, OverviewPanel, and App wire complaint-box with Admin-only gating', () => {
  const complaintPanel = readProjectFile('src/components/ComplaintBoxPanel.tsx');
  assert.match(complaintPanel, /useState\(true\)/); // Anonymous ON by default
  assert.match(complaintPanel, /COMPLAINT_CATEGORIES/);
  assert.match(complaintPanel, /Copy ID/);
  assert.match(complaintPanel, /lookupComplaintStatusByTrackingId/);

  const adminPanel = readProjectFile('src/components/AdminPanel.tsx');
  assert.match(adminPanel, /if \(!isSuperAdmin\)\s*\{\s*setComplaints\(\[\]\)/);
  assert.match(adminPanel, /subTab === 'complaints' && isSuperAdmin/);
  assert.match(adminPanel, /অভিযোগ বক্স/);

  const adminComplaints = readProjectFile('src/components/AdminComplaintsTab.tsx');
  assert.match(adminComplaints, /if \(profile\.role !== 'admin'\)\s*\{\s*return null;/);
  assert.match(adminComplaints, /পরিচয় গোপন/);

  const navSource = readProjectFile('src/components/TopNavShell.tsx');
  assert.match(navSource, /'complaint-box'/);
  assert.match(navSource, /অভিযোগ বক্স/);

  const overviewSource = readProjectFile('src/components/OverviewPanel.tsx');
  assert.match(overviewSource, /onNavigate\('complaint-box'\)/);

  const appSource = readProjectFile('src/App.tsx');
  assert.match(appSource, /isStrictAdmin=\{trustedRole === 'admin'\}/);
  assert.match(appSource, /activeTab === 'complaint-box'/);
});
