import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
  timestampToIso,
} from './firebase';
import type {
  BspiDepartmentName,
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
  actorUid,
  publicData,
  privateData,
}: {
  studentId?: string;
  actorUid: string;
  publicData: StudentPublicPayload;
  privateData: StudentPrivatePayload;
}): Promise<string> {
  const sanitizedPublic = {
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

  const sanitizedPrivate = {
    registration_number: privateData.registration_number.trim().slice(0, 40),
    contact_email: privateData.contact_email.trim().slice(0, 160),
    phone: privateData.phone.trim().slice(0, 40),
    blood_group: privateData.blood_group.trim().slice(0, 10),
    bio: privateData.bio.trim().slice(0, 500),
  };

  const hasPrivateValues = Object.values(sanitizedPrivate).some((v) => v !== '');

  if (!studentId) {
    const publicRef = doc(collection(db, 'campus_students'));
    const privateRef = doc(db, 'campus_students', publicRef.id, 'private', 'info');
    const batch = writeBatch(db);
    batch.set(publicRef, {
      ...sanitizedPublic,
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

  const publicRef = doc(db, 'campus_students', studentId);
  const privateRef = doc(db, 'campus_students', studentId, 'private', 'info');

  let publicExists = false;
  try {
    const snap = await getDoc(publicRef);
    publicExists = snap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `campus_students/${studentId}`);
  }

  if (!publicExists) {
    const batch = writeBatch(db);
    batch.set(publicRef, {
      ...sanitizedPublic,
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
      handleFirestoreError(err, OperationType.CREATE, `campus_students/${studentId}`);
    }
    return studentId;
  }

  try {
    await updateDoc(publicRef, {
      ...sanitizedPublic,
      registration_number: deleteField(),
      contact_email: deleteField(),
      phone: deleteField(),
      blood_group: deleteField(),
      bio: deleteField(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `campus_students/${studentId}`);
  }

  let privateExists = false;
  try {
    const privSnap = await getDoc(privateRef);
    privateExists = privSnap.exists();
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.GET,
      `campus_students/${studentId}/private/info`,
    );
  }

  try {
    if (privateExists) {
      await updateDoc(privateRef, {
        ...sanitizedPrivate,
        updated_at: serverTimestamp(),
      });
    } else if (hasPrivateValues) {
      await setDoc(privateRef, {
        ...sanitizedPrivate,
        created_by: actorUid,
        created_at: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(
      err,
      privateExists ? OperationType.UPDATE : OperationType.CREATE,
      `campus_students/${studentId}/private/info`,
    );
  }

  return studentId;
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
