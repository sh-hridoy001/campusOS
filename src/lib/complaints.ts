import {
  doc,
  getDoc,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
  timestampToIso,
} from './firebase';
import {
  COMPLAINT_CATEGORIES,
  COMPLAINT_STATUSES,
  type ComplaintCategory,
  type ComplaintStatus,
  type ComplaintStatusRecord,
  type UserProfile,
} from '../types';
import type { AppLanguage } from './i18n';

const TRACKING_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const TRACKING_ID_REGEX = /^OBH-[A-Z0-9]{4,8}$/;

export function generateComplaintTrackingId(length = 4): string {
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let suffix = '';
  for (let i = 0; i < length; i += 1) {
    suffix += TRACKING_ALPHABET[bytes[i] % TRACKING_ALPHABET.length];
  }
  return `OBH-${suffix}`;
}

export function normalizeTrackingId(input: string): string {
  return input.trim().toUpperCase().replace(/\s+/g, '');
}

export function isValidTrackingId(id: string): boolean {
  return TRACKING_ID_REGEX.test(id);
}

export function isValidComplaintCategory(val: unknown): val is ComplaintCategory {
  return (
    typeof val === 'string' &&
    (COMPLAINT_CATEGORIES as readonly string[]).includes(val)
  );
}

export function normalizeComplaintStatus(val: unknown): ComplaintStatus {
  return typeof val === 'string' &&
    (COMPLAINT_STATUSES as readonly string[]).includes(val)
    ? (val as ComplaintStatus)
    : 'pending';
}

export function formatComplaintCategoryLabel(
  category: ComplaintCategory,
  lang: AppLanguage,
): string {
  if (lang === 'bn') return category;
  switch (category) {
    case 'ক্লাস ও রুটিন':
      return 'Class & Routine';
    case 'ল্যাব ও ইকুইপমেন্ট':
      return 'Lab & Equipment';
    case 'হোস্টেল ও ক্যাম্পাস সুবিধা':
      return 'Hostel & Campus Facilities';
    case 'প্রশাসনিক সেবা':
      return 'Administrative Services';
    case 'নিরাপত্তা ও শৃঙ্খলা':
      return 'Safety & Discipline';
    case 'পরামর্শ / অন্যান্য':
      return 'Suggestions / Other';
    default:
      return category;
  }
}

export function formatComplaintStatusLabel(
  status: ComplaintStatus,
  lang: AppLanguage,
): string {
  switch (status) {
    case 'pending':
      return lang === 'bn' ? 'অপেক্ষমাণ' : 'Pending';
    case 'in_review':
      return lang === 'bn' ? 'পর্যালোচনাধীন' : 'In Review';
    case 'resolved':
      return lang === 'bn' ? 'সমাধান হয়েছে' : 'Resolved';
    default:
      return lang === 'bn' ? 'অপেক্ষমাণ' : 'Pending';
  }
}

export interface ComplaintSubmissionInput {
  category: ComplaintCategory;
  subject: string;
  description: string;
  isAnonymous: boolean;
  submitter?: {
    uid: string;
    fullName: string;
    rollNumber?: string;
    email?: string;
    department?: string;
  };
}

export function validateComplaintSubmission(input: {
  category: string;
  subject: string;
  description: string;
}): string | null {
  if (!isValidComplaintCategory(input.category)) {
    return 'সঠিক অভিযোগের ধরন নির্বাচন করুন।';
  }
  const cleanSubject = input.subject.trim();
  if (cleanSubject.length < 3) {
    return 'অনুগ্রহ করে কমপক্ষে ৩ অক্ষরের একটি শিরোনাম লিখুন।';
  }
  if (cleanSubject.length > 200) {
    return 'শিরোনাম ২০০ অক্ষরের মধ্যে রাখুন।';
  }
  const cleanDesc = input.description.trim();
  if (cleanDesc.length < 10) {
    return 'অনুগ্রহ করে কমপক্ষে ১০ অক্ষরের বিস্তারিত বিবরণ লিখুন।';
  }
  if (cleanDesc.length > 3000) {
    return 'বিস্তারিত বিবরণ ৩০০০ অক্ষরের মধ্যে রাখুন।';
  }
  return null;
}

export interface BuiltComplaintDocument {
  tracking_id: string;
  category: ComplaintCategory;
  subject: string;
  description: string;
  is_anonymous: boolean;
  status: 'pending';
  admin_remark: string;
  submitted_by_uid?: string;
  submitted_by_name?: string;
  submitted_by_roll?: string;
  submitted_by_email?: string;
  submitted_by_department?: string;
}

/**
 * Pure builder guaranteeing that when `isAnonymous === true`, NO user identity
 * fields (uid, name, roll, email, department) are ever included in the stored document.
 */
export function buildComplaintPayload(
  trackingId: string,
  input: ComplaintSubmissionInput,
): BuiltComplaintDocument {
  const base: BuiltComplaintDocument = {
    tracking_id: normalizeTrackingId(trackingId),
    category: input.category,
    subject: input.subject.trim().slice(0, 200),
    description: input.description.trim().slice(0, 3000),
    is_anonymous: Boolean(input.isAnonymous),
    status: 'pending',
    admin_remark: '',
  };

  if (base.is_anonymous || !input.submitter) {
    return base;
  }

  const cleanUid = input.submitter.uid.trim().slice(0, 128);
  const cleanName = input.submitter.fullName.trim().slice(0, 120);
  if (!cleanUid || !cleanName) {
    return { ...base, is_anonymous: true };
  }

  const cleanRoll = (input.submitter.rollNumber ?? '').trim().slice(0, 40);
  const cleanEmail = (input.submitter.email ?? '').trim().slice(0, 200);
  const cleanDept = (input.submitter.department ?? '').trim().slice(0, 100);

  return {
    ...base,
    submitted_by_uid: cleanUid,
    submitted_by_name: cleanName,
    ...(cleanRoll ? { submitted_by_roll: cleanRoll } : {}),
    ...(cleanEmail ? { submitted_by_email: cleanEmail } : {}),
    ...(cleanDept ? { submitted_by_department: cleanDept } : {}),
  };
}

export async function submitCampusComplaint(
  input: ComplaintSubmissionInput,
): Promise<{ trackingId: string }> {
  const maxAttempts = 5;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const trackingId = generateComplaintTrackingId(4);
    const statusRef = doc(db, 'complaint_status', trackingId);

    // Check status collection to avoid collisions without exposing full complaint docs
    let existsAlready = false;
    try {
      const existingSnap = await getDoc(statusRef);
      existsAlready = existingSnap.exists();
    } catch {
      // Proceed to atomic batch create; Firestore rules prevent overwriting existing docs
    }
    if (existsAlready) continue;

    const payload = buildComplaintPayload(trackingId, input);
    const complaintRef = doc(db, 'complaints', trackingId);
    const batch = writeBatch(db);
    const now = serverTimestamp();

    batch.set(complaintRef, {
      ...payload,
      created_at: now,
    });
    batch.set(statusRef, {
      tracking_id: trackingId,
      status: 'pending',
      admin_remark: '',
      updated_at: now,
    });

    try {
      await batch.commit();
      return { trackingId };
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'already-exists' && attempt < maxAttempts - 1) {
        continue;
      }
      handleFirestoreError(err, OperationType.CREATE, `complaints/${trackingId}`);
    }
  }

  throw new Error('Could not generate a unique tracking ID. Please try again.');
}

export async function lookupComplaintStatusByTrackingId(
  rawTrackingId: string,
): Promise<ComplaintStatusRecord | null> {
  const trackingId = normalizeTrackingId(rawTrackingId);
  if (!isValidTrackingId(trackingId)) {
    return null;
  }

  const path = `complaint_status/${trackingId}`;
  try {
    const snap = await getDoc(doc(db, 'complaint_status', trackingId));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      tracking_id: String(data.tracking_id ?? trackingId),
      status: normalizeComplaintStatus(data.status),
      admin_remark:
        typeof data.admin_remark === 'string' && data.admin_remark.trim()
          ? data.admin_remark.trim()
          : undefined,
      updated_at: data.updated_at ? timestampToIso(data.updated_at) : undefined,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function updateComplaintStatusAndRemark({
  actor,
  trackingId,
  status,
  adminRemark,
}: {
  actor: Pick<UserProfile, 'uid' | 'role'>;
  trackingId: string;
  status: ComplaintStatus;
  adminRemark: string;
}): Promise<void> {
  if (actor.role !== 'admin') {
    throw new Error('Only verified Campus Admins can update complaint status.');
  }
  const cleanId = normalizeTrackingId(trackingId);
  if (!isValidTrackingId(cleanId)) {
    throw new Error('Invalid tracking ID.');
  }

  const cleanRemark = adminRemark.trim().slice(0, 1000);
  const now = serverTimestamp();
  const batch = writeBatch(db);

  batch.update(doc(db, 'complaints', cleanId), {
    status,
    admin_remark: cleanRemark,
    updated_at: now,
  });
  batch.update(doc(db, 'complaint_status', cleanId), {
    status,
    admin_remark: cleanRemark,
    updated_at: now,
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `complaints/${cleanId}`);
  }
}
