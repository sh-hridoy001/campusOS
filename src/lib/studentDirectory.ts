import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type FieldValue,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
  timestampToIso,
} from './firebase';
import { parseBspiDepartmentStrict } from './bspiImport';
import { lookupStudentDirectoryMatch } from './api';
import {
  findMatchingStudentRecord,
  isPlaceholderRollNumber,
  mergeStudentPrivateFields,
  mergeStudentPublicFields,
  type StudentMergeMode,
  type StudentPrivatePayload,
  type StudentPublicPayload,
} from './studentMerge';
import {
  SEMESTERS,
  SHIFTS,
  type CampusStudentRecord,
  type SemesterType,
  type ShiftType,
  type StudentPrivateInfo,
} from '../types';

export type {
  StudentMergeMode,
  StudentPrivatePayload,
  StudentPublicPayload,
} from './studentMerge';

function normalizeShift(val: unknown): ShiftType | undefined {
  return (SHIFTS as readonly string[]).includes(String(val))
    ? (String(val) as ShiftType)
    : undefined;
}

function normalizeSemester(val: unknown): SemesterType | undefined {
  return (SEMESTERS as readonly string[]).includes(String(val))
    ? (String(val) as SemesterType)
    : undefined;
}

function docDataToStudentRecord(
  id: string,
  data: Record<string, unknown>,
): CampusStudentRecord | null {
  const parsedDept = parseBspiDepartmentStrict(data.department);
  if (!parsedDept.value) return null;
  return {
    id,
    full_name: String(data.full_name ?? ''),
    roll_number: String(data.roll_number ?? ''),
    registration_number:
      typeof data.registration_number === 'string'
        ? data.registration_number
        : undefined,
    department: parsedDept.value,
    shift: normalizeShift(data.shift) ?? '1st Shift',
    semester: normalizeSemester(data.semester) ?? '1st Semester',
    batch: typeof data.batch === 'string' ? data.batch : undefined,
    section: typeof data.section === 'string' ? data.section : undefined,
    contact_email:
      typeof data.contact_email === 'string' ? data.contact_email : undefined,
    phone: typeof data.phone === 'string' ? data.phone : undefined,
    session: typeof data.session === 'string' ? data.session : undefined,
    blood_group:
      typeof data.blood_group === 'string' ? data.blood_group : undefined,
    bio: typeof data.bio === 'string' ? data.bio : undefined,
    photo_url: typeof data.photo_url === 'string' ? data.photo_url : undefined,
    linked_uid:
      typeof data.linked_uid === 'string' && data.linked_uid
        ? data.linked_uid
        : undefined,
    created_by: String(data.created_by ?? ''),
    created_at: timestampToIso(data.created_at),
  };
}

export async function fetchStudentPrivateInfo(
  studentId: string,
): Promise<StudentPrivateInfo | null> {
  const path = `campus_students/${studentId}/private/info`;
  try {
    const snap = await getDoc(doc(db, 'campus_students', studentId, 'private', 'info'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      registration_number:
        typeof data.registration_number === 'string'
          ? data.registration_number
          : undefined,
      contact_email:
        typeof data.contact_email === 'string' ? data.contact_email : undefined,
      phone: typeof data.phone === 'string' ? data.phone : undefined,
      blood_group:
        typeof data.blood_group === 'string' ? data.blood_group : undefined,
      bio: typeof data.bio === 'string' ? data.bio : undefined,
      created_by: typeof data.created_by === 'string' ? data.created_by : undefined,
      created_at: data.created_at ? timestampToIso(data.created_at) : undefined,
      updated_at: data.updated_at ? timestampToIso(data.updated_at) : undefined,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function upsertStudentDirectoryRecord({
  studentId,
  fallbackStudentId,
  actorUid,
  linkUid,
  matchExisting = false,
  mergeMode,
  accessToken,
  publicData,
  privateData,
}: {
  studentId?: string;
  fallbackStudentId?: string;
  actorUid: string;
  linkUid?: string;
  matchExisting?: boolean;
  mergeMode?: StudentMergeMode;
  accessToken?: string;
  publicData: StudentPublicPayload;
  privateData: StudentPrivatePayload;
}): Promise<string> {
  const sanitizedPublic: StudentPublicPayload = {
    full_name: publicData.full_name.trim().slice(0, 120),
    roll_number: publicData.roll_number.trim().slice(0, 40),
    department: publicData.department,
    shift: publicData.shift,
    semester: publicData.semester,
    batch: publicData.batch.trim().slice(0, 30),
    section: publicData.section.trim().slice(0, 20),
    session: publicData.session.trim().slice(0, 30),
    photo_url: publicData.photo_url,
  };

  const sanitizedPrivate: StudentPrivatePayload = {
    registration_number: privateData.registration_number.trim().slice(0, 40),
    contact_email: privateData.contact_email.trim().slice(0, 160),
    phone: privateData.phone.trim().slice(0, 40),
    blood_group: privateData.blood_group.trim().slice(0, 10),
    bio: privateData.bio.trim().slice(0, 500),
  };

  const resolvedLinkUid = (linkUid ?? '').trim();
  let resolvedStudentId = studentId;
  let matchedRecord: CampusStudentRecord | null = null;

  // Smart Match against existing admin-imported or peer records when requested
  if (!resolvedStudentId && matchExisting) {
    try {
      const deptQuery = query(
        collection(db, 'campus_students'),
        where('department', '==', sanitizedPublic.department),
      );
      const deptSnap = await getDocs(deptQuery);
      const candidates: CampusStudentRecord[] = [];
      for (const d of deptSnap.docs) {
        const mapped = docDataToStudentRecord(
          d.id,
          d.data() as Record<string, unknown>,
        );
        if (mapped) candidates.push(mapped);
      }

      const rollOrPublicMatch = findMatchingStudentRecord(
        {
          roll_number: sanitizedPublic.roll_number,
          registration_number: sanitizedPrivate.registration_number,
          department: sanitizedPublic.department,
          shift: sanitizedPublic.shift,
          actorUid,
        },
        candidates,
      );

      if (rollOrPublicMatch) {
        matchedRecord = rollOrPublicMatch.record;
      } else if (sanitizedPrivate.registration_number && accessToken) {
        const regMatchId = await lookupStudentDirectoryMatch(accessToken, {
          registrationNumber: sanitizedPrivate.registration_number,
          department: sanitizedPublic.department,
          shift: sanitizedPublic.shift,
        }).catch(() => null);
        if (regMatchId) {
          matchedRecord =
            candidates.find((c) => c.id === regMatchId) ?? null;
          if (!matchedRecord) {
            const matchedSnap = await getDoc(
              doc(db, 'campus_students', regMatchId),
            ).catch(() => null);
            if (matchedSnap?.exists()) {
              matchedRecord = docDataToStudentRecord(
                matchedSnap.id,
                matchedSnap.data() as Record<string, unknown>,
              );
            }
          }
        }
      }

      if (matchedRecord) {
        resolvedStudentId = matchedRecord.id;
      } else if (fallbackStudentId) {
        resolvedStudentId = fallbackStudentId;
      }
    } catch {
      if (fallbackStudentId) {
        resolvedStudentId = fallbackStudentId;
      }
    }
  } else if (!resolvedStudentId && fallbackStudentId) {
    resolvedStudentId = fallbackStudentId;
  }

  const hasPrivateValues = Object.values(sanitizedPrivate).some((v) => v !== '');

  // Create brand-new document if still no ID
  if (!resolvedStudentId) {
    const publicRef = doc(collection(db, 'campus_students'));
    const privateRef = doc(db, 'campus_students', publicRef.id, 'private', 'info');
    const batch = writeBatch(db);
    batch.set(publicRef, {
      ...sanitizedPublic,
      ...(resolvedLinkUid ? { linked_uid: resolvedLinkUid } : {}),
      created_by: actorUid,
      created_at: serverTimestamp(),
    });
    if (hasPrivateValues) {
      batch.set(privateRef, {
        ...sanitizedPrivate,
        created_by: actorUid,
        created_at: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `campus_students/${publicRef.id}`);
    }
    return publicRef.id;
  }

  const publicRef = doc(db, 'campus_students', resolvedStudentId);
  const privateRef = doc(db, 'campus_students', resolvedStudentId, 'private', 'info');

  let existingRaw: Record<string, unknown> | null = null;
  let existingRecord: CampusStudentRecord | null = matchedRecord;
  let publicExists = false;

  try {
    const snap = await getDoc(publicRef);
    publicExists = snap.exists();
    if (publicExists) {
      existingRaw = snap.data() as Record<string, unknown>;
      existingRecord = docDataToStudentRecord(snap.id, existingRaw);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `campus_students/${resolvedStudentId}`);
  }

  if (!publicExists) {
    const batch = writeBatch(db);
    batch.set(publicRef, {
      ...sanitizedPublic,
      ...(resolvedLinkUid ? { linked_uid: resolvedLinkUid } : {}),
      created_by: actorUid,
      created_at: serverTimestamp(),
    });
    if (hasPrivateValues) {
      batch.set(privateRef, {
        ...sanitizedPrivate,
        created_by: actorUid,
        created_at: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.CREATE,
        `campus_students/${resolvedStudentId}`,
      );
    }
    return resolvedStudentId;
  }

  const targetOwnerUid = resolvedLinkUid || actorUid;
  if (
    existingRecord?.linked_uid &&
    existingRecord.linked_uid !== targetOwnerUid &&
    matchExisting
  ) {
    throw new Error(
      'এই রোল বা রেজিস্ট্রেশন নম্বরটি ইতোমধ্যে অন্য একটি অ্যাকাউন্টের সাথে যুক্ত রয়েছে। সঠিক রোল দিন অথবা অ্যাডমিনের সাথে যোগাযোগ করুন।',
    );
  }

  const effectiveMergeMode: StudentMergeMode =
    mergeMode ??
    (existingRecord &&
    existingRecord.id !== actorUid &&
    existingRecord.linked_uid !== actorUid &&
    !isPlaceholderRollNumber(existingRecord.roll_number)
      ? 'preserve_existing'
      : 'overwrite');

  const mergedPublic = mergeStudentPublicFields(
    existingRecord ?? {},
    sanitizedPublic,
    effectiveMergeMode,
    resolvedLinkUid || undefined,
  );

  // Build update payload, only deleting legacy inline PII fields if actually present on doc
  const legacyCleanup: Record<string, FieldValue> = {};
  if (existingRaw) {
    for (const legacyKey of [
      'registration_number',
      'contact_email',
      'phone',
      'blood_group',
      'bio',
    ] as const) {
      if (legacyKey in existingRaw) {
        legacyCleanup[legacyKey] = deleteField();
      }
    }
  }

  try {
    await updateDoc(publicRef, {
      ...mergedPublic,
      ...legacyCleanup,
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `campus_students/${resolvedStudentId}`,
    );
  }

  // Read private/info after linked_uid is saved on parent document so rules authorize the linked student
  let privateExists = false;
  let existingPrivateDoc: StudentPrivateInfo | null = null;
  try {
    const privSnap = await getDoc(privateRef);
    privateExists = privSnap.exists();
    if (privateExists) {
      const data = privSnap.data() ?? {};
      existingPrivateDoc = {
        registration_number:
          typeof data.registration_number === 'string'
            ? data.registration_number
            : undefined,
        contact_email:
          typeof data.contact_email === 'string' ? data.contact_email : undefined,
        phone: typeof data.phone === 'string' ? data.phone : undefined,
        blood_group:
          typeof data.blood_group === 'string' ? data.blood_group : undefined,
        bio: typeof data.bio === 'string' ? data.bio : undefined,
      };
    }
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.GET,
      `campus_students/${resolvedStudentId}/private/info`,
    );
  }

  const combinedExistingPrivate: StudentPrivateInfo = {
    registration_number:
      existingPrivateDoc?.registration_number ||
      existingRecord?.registration_number ||
      '',
    contact_email:
      existingPrivateDoc?.contact_email || existingRecord?.contact_email || '',
    phone: existingPrivateDoc?.phone || existingRecord?.phone || '',
    blood_group:
      existingPrivateDoc?.blood_group || existingRecord?.blood_group || '',
    bio: existingPrivateDoc?.bio || existingRecord?.bio || '',
  };

  const mergedPrivate = mergeStudentPrivateFields(
    combinedExistingPrivate,
    sanitizedPrivate,
    effectiveMergeMode,
  );
  const hasMergedPrivateValues = Object.values(mergedPrivate).some((v) => v !== '');

  try {
    if (privateExists) {
      await updateDoc(privateRef, {
        ...mergedPrivate,
        updated_at: serverTimestamp(),
      });
    } else if (hasMergedPrivateValues) {
      await setDoc(privateRef, {
        ...mergedPrivate,
        created_by: actorUid,
        created_at: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(
      err,
      privateExists ? OperationType.UPDATE : OperationType.CREATE,
      `campus_students/${resolvedStudentId}/private/info`,
    );
  }

  return resolvedStudentId;
}

export async function deleteStudentDirectoryRecord(
  studentId: string,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'campus_students', studentId, 'private', 'info')).catch(
      () => undefined,
    );
    await deleteDoc(doc(db, 'campus_students', studentId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `campus_students/${studentId}`);
  }
}
