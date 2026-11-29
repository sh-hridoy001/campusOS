import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Building2,
  CalendarDays,
  Camera,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  Megaphone,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  db,
  formatFirebaseError,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { assignUserRole } from '../lib/api';
import {
  buildSampleCsv,
  parseBulkImportFile,
  type ImportEntityKind,
  type ParsedImportResult,
  type ValidatedFacultyImportRow,
  type ValidatedStudentImportRow,
} from '../lib/bspiImport';
import { compressProfileImage } from '../lib/imageUtils';
import { BSPI_INSTITUTE } from '../data/bspi';
import {
  BLOOD_GROUPS,
  BSPI_DEPARTMENTS,
  FACULTY_SHIFTS,
  SEMESTERS,
  SHIFTS,
  TEACHER_DESIGNATIONS,
  type ActiveTab,
  type BspiDepartmentName,
  type CampusFacultyRecord,
  type CampusStudentRecord,
  type ClassRoutine,
  type FacultyShiftType,
  type Notice,
  type SemesterType,
  type ShiftType,
  type UserProfile,
  type UserRole,
} from '../types';
import { AvatarBadge, type SelectedBioTarget } from './BioDataModal';
import { useToast } from './ToastProvider';

const BOOTSTRAPPED_ADMIN_EMAIL = 'sazzadhossainhridoy961@gmail.com';

interface AdminPanelProps {
  profile: UserProfile;
  accessToken: string;
  notices: Notice[];
  routines: ClassRoutine[];
  campusStudents: CampusStudentRecord[];
  campusFaculty: CampusFacultyRecord[];
  directoryProfiles: UserProfile[];
  onNavigate: (tab: ActiveTab) => void;
  onSelectBioTarget?: (target: SelectedBioTarget) => void;
}

type AdminSubTab = 'observation' | 'import' | 'records' | 'roles';

const SEMESTER_BN: Record<SemesterType, string> = {
  '1st Semester': '১ম সেমিস্টার',
  '2nd Semester': '২য় সেমিস্টার',
  '3rd Semester': '৩য় সেমিস্টার',
  '4th Semester': '৪র্থ সেমিস্টার',
  '5th Semester': '৫ম সেমিস্টার',
  '6th Semester': '৬ষ্ঠ সেমিস্টার',
  '7th Semester': '৭ম সেমিস্টার',
  '8th Semester': '৮ম সেমিস্টার',
};

const SHIFT_BN: Record<string, string> = {
  '1st Shift': '১ম শিফট',
  '2nd Shift': '২য় শিফট',
  'Both Shifts': 'উভয় শিফট (১ম ও ২য়)',
};

const ROLE_BN: Record<UserRole, string> = {
  student: 'শিক্ষার্থী (Student)',
  teacher: 'শিক্ষক (Teacher)',
  admin: 'অ্যাডমিন (Admin)',
};

export function AdminPanel({
  profile,
  accessToken,
  notices,
  routines,
  campusStudents,
  campusFaculty,
  directoryProfiles,
  onNavigate,
  onSelectBioTarget,
}: AdminPanelProps) {
  const { showToast } = useToast();
  const [subTab, setSubTab] = useState<AdminSubTab>('observation');
  const [panelError, setPanelError] = useState<string | null>(null);

  // Bulk Data Import Center state
  const [importKind, setImportKind] = useState<ImportEntityKind>('students');
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [parsingFile, setParsingFile] = useState(false);
  const [importingBatch, setImportingBatch] = useState(false);
  const [studentPreview, setStudentPreview] =
    useState<ParsedImportResult<ValidatedStudentImportRow> | null>(null);
  const [facultyPreview, setFacultyPreview] =
    useState<ParsedImportResult<ValidatedFacultyImportRow> | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Manual Records Management state
  const [recordScope, setRecordScope] = useState<ImportEntityKind>('students');
  const [recordSearch, setRecordSearch] = useState('');
  const [recordDeptFilter, setRecordDeptFilter] = useState<string>('All');
  const [savingRecord, setSavingRecord] = useState(false);
  const [uploadingRecordPhoto, setUploadingRecordPhoto] = useState(false);
  const [deletingRecordId, setDeletingRecordId] = useState<string | null>(null);

  // Student form state
  const [editingStudentId, setEditingStudentId] = useState<string | null>(null);
  const [stName, setStName] = useState('');
  const [stRoll, setStRoll] = useState('');
  const [stReg, setStReg] = useState('');
  const [stDept, setStDept] = useState<BspiDepartmentName>(BSPI_DEPARTMENTS[0]);
  const [stShift, setStShift] = useState<ShiftType>('1st Shift');
  const [stSemester, setStSemester] = useState<SemesterType>('1st Semester');
  const [stEmail, setStEmail] = useState('');
  const [stPhone, setStPhone] = useState('');
  const [stSession, setStSession] = useState('');
  const [stBloodGroup, setStBloodGroup] = useState('');
  const [stBio, setStBio] = useState('');
  const [stPhotoUrl, setStPhotoUrl] = useState('');

  // Faculty form state
  const [editingFacultyId, setEditingFacultyId] = useState<string | null>(null);
  const [facName, setFacName] = useState('');
  const [facDesignation, setFacDesignation] = useState('Instructor');
  const [facDept, setFacDept] = useState<BspiDepartmentName>(BSPI_DEPARTMENTS[0]);
  const [facShift, setFacShift] = useState<FacultyShiftType>('1st Shift');
  const [facIsGuest, setFacIsGuest] = useState(false);
  const [facPhone, setFacPhone] = useState('');
  const [facEmail, setFacEmail] = useState('');
  const [facQualification, setFacQualification] = useState('');
  const [facSubjects, setFacSubjects] = useState('');
  const [facBio, setFacBio] = useState('');
  const [facPhotoUrl, setFacPhotoUrl] = useState('');

  // Role Management state
  const [roleTargetInput, setRoleTargetInput] = useState('');
  const [roleTargetValue, setRoleTargetValue] = useState<UserRole>('teacher');
  const [roleSearch, setRoleSearch] = useState('');
  const [updatingRoleFor, setUpdatingRoleFor] = useState<string | null>(null);
  const [rowSelectedRoles, setRowSelectedRoles] = useState<
    Record<string, UserRole>
  >({});

  // Campus Observation aggregates
  const observationStats = useMemo(() => {
    const deptCounts = new Map<
      BspiDepartmentName,
      { students: number; faculty: number; routines: number }
    >();
    for (const d of BSPI_DEPARTMENTS) {
      deptCounts.set(d, { students: 0, faculty: 0, routines: 0 });
    }

    let firstShift = 0;
    let secondShift = 0;
    const semesterCounts = new Map<SemesterType, number>();
    for (const sem of SEMESTERS) semesterCounts.set(sem, 0);

    for (const s of campusStudents) {
      const entry = deptCounts.get(s.department);
      if (entry) entry.students += 1;
      if (s.shift === '1st Shift') firstShift += 1;
      else if (s.shift === '2nd Shift') secondShift += 1;
      if (semesterCounts.has(s.semester)) {
        semesterCounts.set(s.semester, (semesterCounts.get(s.semester) ?? 0) + 1);
      }
    }

    for (const f of campusFaculty) {
      const entry = deptCounts.get(f.department);
      if (entry) entry.faculty += 1;
    }

    for (const r of routines) {
      const match = BSPI_DEPARTMENTS.find(
        (d) => d.toLowerCase() === r.department.toLowerCase(),
      );
      if (match) {
        const entry = deptCounts.get(match);
        if (entry) entry.routines += 1;
      }
    }

    const urgentNotices = notices.filter((n) => n.is_urgent).length;
    const roleCounts = {
      admin: directoryProfiles.filter((p) => p.role === 'admin').length,
      teacher: directoryProfiles.filter((p) => p.role === 'teacher').length,
      student: directoryProfiles.filter((p) => p.role === 'student').length,
    };

    return {
      deptCounts,
      firstShift,
      secondShift,
      semesterCounts,
      urgentNotices,
      roleCounts,
    };
  }, [campusStudents, campusFaculty, routines, notices, directoryProfiles]);

  // Filtered records for manual management
  const filteredStudentRecords = useMemo(() => {
    const q = recordSearch.trim().toLowerCase();
    return campusStudents
      .filter((s) => {
        if (recordDeptFilter !== 'All' && s.department !== recordDeptFilter) {
          return false;
        }
        if (!q) return true;
        return (
          s.full_name.toLowerCase().includes(q) ||
          s.roll_number.toLowerCase().includes(q) ||
          (s.registration_number || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) =>
        a.roll_number.localeCompare(b.roll_number, undefined, { numeric: true }),
      );
  }, [campusStudents, recordSearch, recordDeptFilter]);

  const filteredFacultyRecords = useMemo(() => {
    const q = recordSearch.trim().toLowerCase();
    return campusFaculty
      .filter((f) => {
        if (recordDeptFilter !== 'All' && f.department !== recordDeptFilter) {
          return false;
        }
        if (!q) return true;
        return (
          f.full_name.toLowerCase().includes(q) ||
          f.designation.toLowerCase().includes(q) ||
          (f.subjects || '').toLowerCase().includes(q) ||
          (f.contact_phone || '').toLowerCase().includes(q) ||
          (f.contact_email || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.full_name.localeCompare(b.full_name));
  }, [campusFaculty, recordSearch, recordDeptFilter]);

  const pendingFacultyApprovals = useMemo(() => {
    const profileMap = new Map(directoryProfiles.map((p) => [p.uid, p]));
    return campusFaculty.filter((f) => {
      if (f.verification_status !== 'pending') return false;
      const matched = profileMap.get(f.id);
      return !matched || matched.role === 'student';
    });
  }, [campusFaculty, directoryProfiles]);

  const filteredDirectoryProfiles = useMemo(() => {
    const q = roleSearch.trim().toLowerCase();
    return directoryProfiles
      .filter((member) => {
        if (!q) return true;
        return (
          member.full_name.toLowerCase().includes(q) ||
          member.email.toLowerCase().includes(q) ||
          member.department.toLowerCase().includes(q) ||
          member.role.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const order: Record<UserRole, number> = { admin: 0, teacher: 1, student: 2 };
        if (order[a.role] !== order[b.role]) return order[a.role] - order[b.role];
        return a.full_name.localeCompare(b.full_name);
      });
  }, [directoryProfiles, roleSearch]);

  function clearImportState() {
    setSelectedFileName(null);
    setStudentPreview(null);
    setFacultyPreview(null);
    setPanelError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  function handleDownloadSampleCsv(kind: ImportEntityKind) {
    const csvContent = buildSampleCsv(kind);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download =
      kind === 'students'
        ? 'bspi-students-sample-template.csv'
        : 'bspi-faculty-sample-template.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast({
      type: 'info',
      title: 'নমুনা টেমপ্লেট ডাউনলোড হয়েছে',
      description:
        kind === 'students'
          ? 'শিক্ষার্থী CSV টেমপ্লেট ডাউনলোড হয়েছে।'
          : 'শিক্ষক CSV টেমপ্লেট ডাউনলোড হয়েছে।',
    });
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setParsingFile(true);
    setPanelError(null);
    setSelectedFileName(file.name);
    setStudentPreview(null);
    setFacultyPreview(null);

    try {
      const parsed = await parseBulkImportFile(file, importKind);
      if (parsed.kind === 'students') {
        setStudentPreview(parsed.result);
      } else {
        setFacultyPreview(parsed.result);
      }
      const validCount = parsed.result.validRows.length;
      const invalidCount = parsed.result.invalidRows.length;
      showToast({
        type: invalidCount > 0 && validCount === 0 ? 'error' : 'info',
        title: 'ফাইল বিশ্লেষণ সম্পন্ন',
        description: `${validCount}টি সঠিক ও ${invalidCount}টি ত্রুটিপূর্ণ সারি পাওয়া গেছে।`,
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'ফাইলটি পড়া যায়নি। অনুগ্রহ করে CSV, Excel (.xlsx) বা JSON ফরম্যাট যাচাই করুন।';
      setPanelError(msg);
      showToast({
        type: 'error',
        title: 'ফাইল প্রিভিউ ব্যর্থ',
        description: msg,
      });
    } finally {
      setParsingFile(false);
    }
  }

  async function handleCommitBulkImport() {
    const validRows =
      importKind === 'students'
        ? studentPreview?.validRows ?? []
        : facultyPreview?.validRows ?? [];

    if (validRows.length === 0) return;

    setImportingBatch(true);
    setPanelError(null);
    const collectionName =
      importKind === 'students' ? 'campus_students' : 'campus_faculty';

    try {
      const CHUNK_SIZE = 400;
      for (let i = 0; i < validRows.length; i += CHUNK_SIZE) {
        const chunk = validRows.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        for (const row of chunk) {
          const ref = doc(collection(db, collectionName));
          if (importKind === 'students') {
            const studentRow = row as ValidatedStudentImportRow;
            batch.set(ref, {
              full_name: studentRow.full_name,
              roll_number: studentRow.roll_number,
              registration_number: studentRow.registration_number,
              department: studentRow.department,
              shift: studentRow.shift,
              semester: studentRow.semester,
              created_by: profile.uid,
              created_at: serverTimestamp(),
            });
          } else {
            const facultyRow = row as ValidatedFacultyImportRow;
            batch.set(ref, {
              full_name: facultyRow.full_name,
              designation: facultyRow.designation,
              department: facultyRow.department,
              shift: facultyRow.shift,
              is_guest_teacher: facultyRow.is_guest_teacher,
              contact_phone: facultyRow.contact_phone,
              contact_email: facultyRow.contact_email,
              qualification: facultyRow.qualification,
              subjects: facultyRow.subjects,
              verification_status: 'verified',
              created_by: profile.uid,
              created_at: serverTimestamp(),
            });
          }
        }
        try {
          await batch.commit();
        } catch (firestoreErr) {
          handleFirestoreError(
            firestoreErr,
            OperationType.CREATE,
            collectionName,
          );
        }
      }

      showToast({
        type: 'success',
        title: 'বাল্ক ইম্পোর্ট সফল হয়েছে',
        description: `${validRows.length}টি ${
          importKind === 'students' ? 'শিক্ষার্থীর' : 'শিক্ষকের'
        } তথ্য ক্যাম্পাস ডাটাবেসে যুক্ত হয়েছে।`,
      });
      clearImportState();
    } catch (err) {
      const msg = formatFirebaseError(err);
      setPanelError(msg);
      showToast({
        type: 'error',
        title: 'ইম্পোর্ট সম্পন্ন করা যায়নি',
        description: msg,
      });
    } finally {
      setImportingBatch(false);
    }
  }

  function resetStudentForm() {
    setEditingStudentId(null);
    setStName('');
    setStRoll('');
    setStReg('');
    setStDept(BSPI_DEPARTMENTS[0]);
    setStShift('1st Shift');
    setStSemester('1st Semester');
    setStEmail('');
    setStPhone('');
    setStSession('');
    setStBloodGroup('');
    setStBio('');
    setStPhotoUrl('');
  }

  function resetFacultyForm() {
    setEditingFacultyId(null);
    setFacName('');
    setFacDesignation('Instructor');
    setFacDept(BSPI_DEPARTMENTS[0]);
    setFacShift('1st Shift');
    setFacIsGuest(false);
    setFacPhone('');
    setFacEmail('');
    setFacQualification('');
    setFacSubjects('');
    setFacBio('');
    setFacPhotoUrl('');
  }

  function startEditStudent(s: CampusStudentRecord) {
    setRecordScope('students');
    setEditingStudentId(s.id);
    setStName(s.full_name);
    setStRoll(s.roll_number);
    setStReg(s.registration_number || '');
    setStDept(s.department);
    setStShift(s.shift);
    setStSemester(s.semester);
    setStEmail(s.contact_email || '');
    setStPhone(s.phone || '');
    setStSession(s.session || '');
    setStBloodGroup(s.blood_group || '');
    setStBio(s.bio || '');
    setStPhotoUrl(s.photo_url || '');
  }

  function startEditFaculty(f: CampusFacultyRecord) {
    setRecordScope('faculty');
    setEditingFacultyId(f.id);
    setFacName(f.full_name);
    setFacDesignation(f.designation);
    setFacDept(f.department);
    setFacShift(f.shift);
    setFacIsGuest(Boolean(f.is_guest_teacher));
    setFacPhone(f.contact_phone || '');
    setFacEmail(f.contact_email || '');
    setFacQualification(f.qualification || '');
    setFacSubjects(f.subjects || '');
    setFacBio(f.bio || '');
    setFacPhotoUrl(f.photo_url || '');
  }

  async function handleRecordPhotoPick(
    e: React.ChangeEvent<HTMLInputElement>,
    kind: ImportEntityKind,
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingRecordPhoto(true);
    setPanelError(null);
    try {
      const compressed = await compressProfileImage(file);
      if (kind === 'students') {
        setStPhotoUrl(compressed);
      } else {
        setFacPhotoUrl(compressed);
      }
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : 'ছবি প্রসেস করা যায়নি।');
    } finally {
      setUploadingRecordPhoto(false);
      e.target.value = '';
    }
  }

  async function handleSaveStudent(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = stName.trim().slice(0, 120);
    const cleanRoll = stRoll.trim().slice(0, 40);
    const cleanReg = stReg.trim().slice(0, 40);
    if (!cleanName || !cleanRoll) return;

    const payload = {
      full_name: cleanName,
      roll_number: cleanRoll,
      registration_number: cleanReg,
      department: stDept,
      shift: stShift,
      semester: stSemester,
      contact_email: stEmail.trim().slice(0, 160),
      phone: stPhone.trim().slice(0, 40),
      session: stSession.trim().slice(0, 30),
      blood_group: stBloodGroup.trim().slice(0, 10),
      bio: stBio.trim().slice(0, 500),
      photo_url: stPhotoUrl,
    };

    setSavingRecord(true);
    setPanelError(null);
    try {
      if (editingStudentId) {
        const path = `campus_students/${editingStudentId}`;
        try {
          await updateDoc(doc(db, 'campus_students', editingStudentId), payload);
        } catch (firestoreErr) {
          handleFirestoreError(firestoreErr, OperationType.UPDATE, path);
        }
        showToast({
          type: 'success',
          title: 'শিক্ষার্থীর তথ্য আপডেট হয়েছে',
          description: `${cleanName} · রোল ${cleanRoll}`,
        });
      } else {
        try {
          await addDoc(collection(db, 'campus_students'), {
            ...payload,
            created_by: profile.uid,
            created_at: serverTimestamp(),
          });
        } catch (firestoreErr) {
          handleFirestoreError(
            firestoreErr,
            OperationType.CREATE,
            'campus_students',
          );
        }
        showToast({
          type: 'success',
          title: 'নতুন শিক্ষার্থী যুক্ত হয়েছে',
          description: `${cleanName} · রোল ${cleanRoll}`,
        });
      }
      resetStudentForm();
    } catch (err) {
      const msg = formatFirebaseError(err);
      setPanelError(msg);
      showToast({ type: 'error', title: 'সংরক্ষণ ব্যর্থ হয়েছে', description: msg });
    } finally {
      setSavingRecord(false);
    }
  }

  async function handleSaveFaculty(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = facName.trim().slice(0, 120);
    const cleanDesignation = facDesignation.trim().slice(0, 80);
    const cleanPhone = facPhone.trim().slice(0, 40);
    const cleanEmail = facEmail.trim().slice(0, 160);
    if (!cleanName || !cleanDesignation) return;

    const payload = {
      full_name: cleanName,
      designation: cleanDesignation,
      department: facDept,
      shift: facShift,
      is_guest_teacher: facIsGuest || facShift === 'Both Shifts',
      contact_phone: cleanPhone,
      contact_email: cleanEmail,
      qualification: facQualification.trim().slice(0, 160),
      subjects: facSubjects.trim().slice(0, 240),
      bio: facBio.trim().slice(0, 500),
      photo_url: facPhotoUrl,
    };

    setSavingRecord(true);
    setPanelError(null);
    try {
      if (editingFacultyId) {
        const path = `campus_faculty/${editingFacultyId}`;
        try {
          await updateDoc(doc(db, 'campus_faculty', editingFacultyId), {
            ...payload,
            verification_status: 'verified',
          });
        } catch (firestoreErr) {
          handleFirestoreError(firestoreErr, OperationType.UPDATE, path);
        }
        showToast({
          type: 'success',
          title: 'শিক্ষকের তথ্য আপডেট হয়েছে',
          description: `${cleanName} · ${cleanDesignation}`,
        });
      } else {
        try {
          await addDoc(collection(db, 'campus_faculty'), {
            ...payload,
            verification_status: 'verified',
            created_by: profile.uid,
            created_at: serverTimestamp(),
          });
        } catch (firestoreErr) {
          handleFirestoreError(
            firestoreErr,
            OperationType.CREATE,
            'campus_faculty',
          );
        }
        showToast({
          type: 'success',
          title: 'নতুন শিক্ষক যুক্ত হয়েছে',
          description: `${cleanName} · ${cleanDesignation}`,
        });
      }
      resetFacultyForm();
    } catch (err) {
      const msg = formatFirebaseError(err);
      setPanelError(msg);
      showToast({ type: 'error', title: 'সংরক্ষণ ব্যর্থ হয়েছে', description: msg });
    } finally {
      setSavingRecord(false);
    }
  }

  async function handleDeleteRecord(kind: ImportEntityKind, id: string, label: string) {
    const colName = kind === 'students' ? 'campus_students' : 'campus_faculty';
    setDeletingRecordId(id);
    setPanelError(null);
    try {
      try {
        await deleteDoc(doc(db, colName, id));
      } catch (firestoreErr) {
        handleFirestoreError(
          firestoreErr,
          OperationType.DELETE,
          `${colName}/${id}`,
        );
      }
      if (kind === 'students' && editingStudentId === id) resetStudentForm();
      if (kind === 'faculty' && editingFacultyId === id) resetFacultyForm();
      showToast({
        type: 'info',
        title: 'তথ্য মুছে ফেলা হয়েছে',
        description: label,
      });
    } catch (err) {
      const msg = formatFirebaseError(err);
      setPanelError(msg);
      showToast({ type: 'error', title: 'মুছতে ব্যর্থ হয়েছে', description: msg });
    } finally {
      setDeletingRecordId(null);
    }
  }

  async function handleAssignRole(
    target: { uid?: string; email?: string; label?: string },
    role: UserRole,
  ) {
    const actionKey = target.uid || target.email || 'manual';
    setUpdatingRoleFor(actionKey);
    setPanelError(null);
    try {
      const res = await assignUserRole(accessToken, {
        uid: target.uid,
        email: target.email,
        role,
      });
      showToast({
        type: 'success',
        title: 'ইউজারের রোল আপডেট হয়েছে',
        description: `${res.email || res.uid} → ${ROLE_BN[res.role]}। নতুন রোল কার্যকর হতে ওই ইউজারকে রিলোড বা পুনরায় সাইন-ইন করতে হবে।`,
      });
      if (!target.uid) {
        setRoleTargetInput('');
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'রোল পরিবর্তন করা যায়নি।';
      setPanelError(msg);
      showToast({
        type: 'error',
        title: 'রোল পরিবর্তন ব্যর্থ',
        description: msg,
      });
    } finally {
      setUpdatingRoleFor(null);
    }
  }

  async function handleManualRoleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = roleTargetInput.trim();
    if (!cleaned) return;
    if (cleaned.includes('@')) {
      await handleAssignRole({ email: cleaned }, roleTargetValue);
    } else {
      await handleAssignRole({ uid: cleaned }, roleTargetValue);
    }
  }

  async function handleApprovePendingTeacher(faculty: CampusFacultyRecord) {
    setUpdatingRoleFor(faculty.id);
    setPanelError(null);
    try {
      await assignUserRole(
        accessToken,
        {
          uid: faculty.id,
          email: faculty.contact_email || undefined,
          role: 'teacher',
        },
      );
      try {
        await updateDoc(doc(db, 'campus_faculty', faculty.id), {
          verification_status: 'verified',
        });
      } catch (firestoreErr) {
        handleFirestoreError(
          firestoreErr,
          OperationType.UPDATE,
          `campus_faculty/${faculty.id}`,
        );
      }
      showToast({
        type: 'success',
        title: 'শিক্ষক হিসেবে অনুমোদিত হয়েছে',
        description: `${faculty.full_name} এখন শিক্ষক প্যানেল ব্যবহার করতে পারবেন।`,
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'অনুমোদন সম্পন্ন করা যায়নি।';
      setPanelError(msg);
      showToast({
        type: 'error',
        title: 'অনুমোদন ব্যর্থ হয়েছে',
        description: msg,
      });
    } finally {
      setUpdatingRoleFor(null);
    }
  }

  const activePreview =
    importKind === 'students' ? studentPreview : facultyPreview;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-slate-200/80">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-slate-500">
            অ্যাডমিন ও ম্যানেজমেন্ট প্যানেল · {BSPI_INSTITUTE.fullNameBn}
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            ক্যাম্পাস কন্ট্রোল ও ডাটা ম্যানেজমেন্ট
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 max-w-2xl">
            পুরো ক্যাম্পাস অবজারভেশন, CSV/Excel/JSON বাল্ক ডাটা ইম্পোর্ট, নোটিশ ও রুটিন নিয়ন্ত্রণ এবং নিরাপদ Firebase রোল ম্যানেজমেন্ট।
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('notices')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Megaphone className="w-3.5 h-3.5 text-blue-700" />
            <span>নোটিশ ম্যানেজমেন্ট</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('routines')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <CalendarDays className="w-3.5 h-3.5 text-blue-700" />
            <span>রুটিন ম্যানেজমেন্ট</span>
          </button>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-slate-100 rounded-xl w-fit max-w-full overflow-x-auto">
        {(
          [
            { id: 'observation', label: 'ক্যাম্পাস অবজারভেশন', icon: Building2 },
            { id: 'import', label: 'ডাটা ইম্পোর্ট সেন্টার', icon: Upload },
            { id: 'records', label: 'শিক্ষার্থী ও শিক্ষক তথ্য', icon: Users },
            { id: 'roles', label: 'ইউজার রোল ম্যানেজমেন্ট', icon: UserCog },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`relative inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'text-slate-900'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="admin-panel-subtab"
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className="absolute inset-0 rounded-lg bg-white shadow-xs"
                  aria-hidden="true"
                />
              )}
              <Icon
                className={`relative z-10 w-3.5 h-3.5 ${
                  active ? 'text-blue-700' : 'text-slate-400'
                }`}
              />
              <span className="relative z-10">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {panelError && (
        <div className="p-4 rounded-xl border border-red-200 bg-red-50 text-red-800 text-sm flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <span>{panelError}</span>
        </div>
      )}

      {/* SUB-TAB 1: OBSERVATION */}
      {subTab === 'observation' && (
        <div className="space-y-6">
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white/95 border border-slate-200/90 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">ডাটাবেসে শিক্ষার্থী</p>
              <p className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                {campusStudents.length}
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                ১ম শিফট {observationStats.firstShift} · ২য় শিফট {observationStats.secondShift}
              </p>
            </div>

            <div className="bg-white/95 border border-slate-200/90 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">নিবন্ধিত শিক্ষক</p>
              <p className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                {campusFaculty.length}
              </p>
              <p className="mt-1 text-xs text-slate-500">৬টি টেকনোলজিতে কর্মরত</p>
            </div>

            <div className="bg-white/95 border border-slate-200/90 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">প্রকাশিত নোটিশ ও রুটিন</p>
              <p className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                {notices.length} / {routines.length}
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                {observationStats.urgentNotices}টি জরুরি নোটিশ
              </p>
            </div>

            <div className="bg-white/95 border border-slate-200/90 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">পোর্টাল অ্যাকাউন্ট</p>
              <p className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                {directoryProfiles.length}
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                অ্যাডমিন {observationStats.roleCounts.admin} · শিক্ষক {observationStats.roleCounts.teacher} · শিক্ষার্থী {observationStats.roleCounts.student}
              </p>
            </div>
          </section>

          <div className="grid lg:grid-cols-12 gap-6 items-start">
            {/* Department Table */}
            <section className="lg:col-span-7 bg-white/95 border border-slate-200/90 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200/80 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    BSPI-এর ৬টি টেকনোলজি সারসংক্ষেপ
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    শুধুমাত্র অনুমোদিত ৬টি ডিপার্টমেন্টের লাইভ পরিসংখ্যান
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSubTab('import')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800 cursor-pointer"
                >
                  <span>ডাটা ইম্পোর্ট</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200/80 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4">টেকনোলজি</th>
                      <th className="py-3 px-4 text-right">শিক্ষার্থী</th>
                      <th className="py-3 px-4 text-right">শিক্ষক</th>
                      <th className="py-3 px-4 text-right">ক্লাস স্লট</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 text-sm tabular-nums">
                    {BSPI_DEPARTMENTS.map((dept) => {
                      const row = observationStats.deptCounts.get(dept) ?? {
                        students: 0,
                        faculty: 0,
                        routines: 0,
                      };
                      return (
                        <tr key={dept} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 font-medium text-slate-900">
                            {dept}
                          </td>
                          <td className="py-3 px-4 text-right font-semibold text-slate-900">
                            {row.students}
                          </td>
                          <td className="py-3 px-4 text-right text-slate-700">
                            {row.faculty}
                          </td>
                          <td className="py-3 px-4 text-right text-slate-700">
                            {row.routines}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Quick Management Links & Semester Breakdown */}
            <section className="lg:col-span-5 space-y-4">
              <div className="bg-white/95 border border-slate-200/90 rounded-xl p-5 space-y-3">
                <h2 className="text-base font-bold text-slate-900">
                  দ্রুত অ্যাডমিন অ্যাকশন
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setSubTab('import')}
                    className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-blue-50 hover:border-blue-300 text-left transition-colors cursor-pointer"
                  >
                    <Upload className="w-4 h-4 text-blue-700 mb-2" />
                    <p className="text-xs font-bold text-slate-900">
                      Data Import Center
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      CSV / Excel / JSON আপলোড
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSubTab('roles')}
                    className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-blue-50 hover:border-blue-300 text-left transition-colors cursor-pointer"
                  >
                    <UserCog className="w-4 h-4 text-blue-700 mb-2" />
                    <p className="text-xs font-bold text-slate-900">
                      রোল ম্যানেজমেন্ট
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Teacher / Admin রোল দিন
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigate('notices')}
                    className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-blue-50 hover:border-blue-300 text-left transition-colors cursor-pointer"
                  >
                    <Megaphone className="w-4 h-4 text-blue-700 mb-2" />
                    <p className="text-xs font-bold text-slate-900">
                      নতুন নোটিশ পোস্ট
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      সকল শিক্ষার্থীর জন্য ঘোষণা
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigate('routines')}
                    className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-blue-50 hover:border-blue-300 text-left transition-colors cursor-pointer"
                  >
                    <CalendarDays className="w-4 h-4 text-blue-700 mb-2" />
                    <p className="text-xs font-bold text-slate-900">
                      ক্লাস রুটিন ম্যানেজার
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      সপ্তাহ ও শিফট অনুযায়ী স্লট
                    </p>
                  </button>
                </div>
              </div>

              <div className="bg-white/95 border border-slate-200/90 rounded-xl p-5 space-y-3">
                <h3 className="text-sm font-bold text-slate-900">
                  সেমিস্টারভিত্তিক শিক্ষার্থী সংখ্যা
                </h3>
                <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
                  {SEMESTERS.map((sem) => (
                    <div
                      key={sem}
                      className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200/80 flex items-center justify-between"
                    >
                      <span className="text-slate-600">{SEMESTER_BN[sem]}</span>
                      <span className="font-mono font-semibold text-slate-900">
                        {observationStats.semesterCounts.get(sem) ?? 0}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: DATA IMPORT CENTER */}
      {subTab === 'import' && (
        <div className="space-y-6">
          <section className="bg-white/95 border border-slate-200/90 rounded-xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <FileSpreadsheet className="w-5 h-5 text-blue-700 shrink-0" />
                  <span>Data Import Center (CSV, Excel, JSON)</span>
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 mt-1">
                  একসাথে অনেক শিক্ষার্থী বা শিক্ষকের তথ্য আপলোড করুন। ইম্পোর্ট করার আগে নিচে প্রিভিউ টেবিল ও ভুল ফরম্যাটের সতর্কবার্তা দেখতে পাবেন।
                </p>
              </div>

              <button
                type="button"
                onClick={() => handleDownloadSampleCsv(importKind)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-4 h-4 text-blue-700" />
                <span>
                  {importKind === 'students'
                    ? 'Sample Student CSV ডাউনলোড'
                    : 'Sample Faculty CSV ডাউনলোড'}
                </span>
              </button>
            </div>

            {/* Entity Selector */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setImportKind('students');
                  clearImportState();
                }}
                className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
                  importKind === 'students'
                    ? 'border-blue-600 bg-blue-50/70'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-slate-900">
                    শিক্ষার্থী বাল্ক ইম্পোর্ট
                  </span>
                  <Users className="w-4 h-4 text-blue-700" />
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  কলাম: নাম, রোল, রেজিস্ট্রেশন (ঐচ্ছিক), ডিপার্টমেন্ট, শিফট, সেমিস্টার
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setImportKind('faculty');
                  clearImportState();
                }}
                className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
                  importKind === 'faculty'
                    ? 'border-blue-600 bg-blue-50/70'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-slate-900">
                    শিক্ষক (Faculty) বাল্ক ইম্পোর্ট
                  </span>
                  <UserCheck className="w-4 h-4 text-blue-700" />
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  কলাম: নাম, পদবি, ডিপার্টমেন্ট, শিফট, ফোন, ইমেইল
                </p>
              </button>
            </div>

            {/* File Drop / Upload Box */}
            <div className="border-2 border-dashed border-slate-300 rounded-xl p-6 text-center bg-slate-50/70 space-y-3">
              <Upload className="w-7 h-7 text-blue-700 mx-auto" />
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  {selectedFileName
                    ? `নির্বাচিত ফাইল: ${selectedFileName}`
                    : 'আপনার .csv, .xlsx (Excel) অথবা .json ফাইল নির্বাচন করুন'}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  শুধুমাত্র BSPI-এর ৬টি আসল টেকনোলজি (Computer Science & Technology, Electrical, Mechanical, Automobile, Construction, Civil (Wood)) গ্রহণ করা হবে।
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{parsingFile ? 'ফাইল পড়া হচ্ছে...' : 'ফাইল আপলোড করুন'}</span>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,.xlsx,.json,text/csv,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                    onChange={(e) => void handleFileSelect(e)}
                    className="sr-only"
                    disabled={parsingFile || importingBatch}
                  />
                </label>

                {selectedFileName && (
                  <button
                    type="button"
                    onClick={clearImportState}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>বাতিল করুন</span>
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Preview Section */}
          {activePreview && (
            <section className="space-y-4">
              {/* Summary & Action Bar */}
              <div className="bg-white/95 border border-slate-200/90 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1 tabular-nums">
                  <p className="text-sm font-bold text-slate-900">
                    প্রিভিউ ফলাফল — মোট {activePreview.totalRows}টি সারি
                  </p>
                  <p className="text-xs text-slate-600 flex flex-wrap items-center gap-3">
                    <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      সঠিক সারি: {activePreview.validRows.length}টি
                    </span>
                    {activePreview.invalidRows.length > 0 && (
                      <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        সতর্কতা/ত্রুটি: {activePreview.invalidRows.length}টি
                      </span>
                    )}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={activePreview.validRows.length === 0 || importingBatch}
                  onClick={() => void handleCommitBulkImport()}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-blue-700 text-white text-xs sm:text-sm font-semibold hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {importingBatch
                      ? 'ডাটাবেসে সেভ হচ্ছে...'
                      : `${activePreview.validRows.length}টি সঠিক রেকর্ড ইম্পোর্ট করুন`}
                  </span>
                </button>
              </div>

              {/* Validation Warnings / Invalid Rows */}
              {activePreview.invalidRows.length > 0 && (
                <div className="bg-amber-50/80 border border-amber-200 rounded-xl overflow-hidden">
                  <div className="px-5 py-3 border-b border-amber-200 flex items-center gap-2 text-xs font-bold text-amber-900">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>
                      নিচের সারিগুলোতে ভুল ফরম্যাট রয়েছে (এগুলো ইম্পোর্ট হবে না):
                    </span>
                  </div>
                  <div className="divide-y divide-amber-200/70 max-h-60 overflow-y-auto">
                    {activePreview.invalidRows.map((errRow) => (
                      <div
                        key={`${errRow.rowNumber}-${errRow.rawSummary}`}
                        className="px-5 py-3 text-xs space-y-1"
                      >
                        <p className="font-semibold text-amber-950 tabular-nums">
                          সারি #{errRow.rowNumber}: {errRow.rawSummary}
                        </p>
                        <p className="text-amber-800">
                          কারণ: {errRow.errors.join(' · ')}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Valid Rows Preview Table */}
              {activePreview.validRows.length > 0 && (
                <div className="bg-white/95 border border-slate-200/90 rounded-xl overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200/80 flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900">
                      ইম্পোর্টের জন্য প্রস্তুত প্রিভিউ টেবিল
                    </h3>
                    <span className="text-xs text-slate-500 tabular-nums">
                      প্রথম {Math.min(100, activePreview.validRows.length)}টি দেখানো হচ্ছে
                    </span>
                  </div>

                  {importKind === 'students' && studentPreview ? (
                    <div className="overflow-x-auto max-h-96">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200/80 bg-slate-50 text-xs font-semibold text-slate-600">
                            <th className="py-2.5 px-4">সারি</th>
                            <th className="py-2.5 px-4">নাম</th>
                            <th className="py-2.5 px-4">রোল</th>
                            <th className="py-2.5 px-4">রেজিস্ট্রেশন</th>
                            <th className="py-2.5 px-4">টেকনোলজি</th>
                            <th className="py-2.5 px-4">শিফট</th>
                            <th className="py-2.5 px-4">সেমিস্টার</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/80 text-xs">
                          {studentPreview.validRows.slice(0, 100).map((row) => (
                            <tr key={`${row.rowNumber}-${row.roll_number}`}>
                              <td className="py-2 px-4 font-mono text-slate-500 tabular-nums">
                                #{row.rowNumber}
                              </td>
                              <td className="py-2 px-4 font-medium text-slate-900">
                                {row.full_name}
                              </td>
                              <td className="py-2 px-4 font-mono font-semibold text-blue-800 tabular-nums">
                                {row.roll_number}
                              </td>
                              <td className="py-2 px-4 font-mono text-slate-600 tabular-nums">
                                {row.registration_number || '—'}
                              </td>
                              <td className="py-2 px-4 text-slate-700">
                                {row.department}
                              </td>
                              <td className="py-2 px-4 text-slate-600">
                                {SHIFT_BN[row.shift] ?? row.shift}
                              </td>
                              <td className="py-2 px-4 text-slate-700">
                                {SEMESTER_BN[row.semester] ?? row.semester}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : facultyPreview ? (
                    <div className="overflow-x-auto max-h-96">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200/80 bg-slate-50 text-xs font-semibold text-slate-600">
                            <th className="py-2.5 px-4">সারি</th>
                            <th className="py-2.5 px-4">শিক্ষকের নাম</th>
                            <th className="py-2.5 px-4">পদবি</th>
                            <th className="py-2.5 px-4">টেকনোলজি</th>
                            <th className="py-2.5 px-4">শিফট</th>
                            <th className="py-2.5 px-4">ফোন</th>
                            <th className="py-2.5 px-4">ইমেইল</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/80 text-xs">
                          {facultyPreview.validRows.slice(0, 100).map((row) => (
                            <tr key={`${row.rowNumber}-${row.full_name}`}>
                              <td className="py-2 px-4 font-mono text-slate-500 tabular-nums">
                                #{row.rowNumber}
                              </td>
                              <td className="py-2 px-4 font-medium text-slate-900">
                                {row.full_name}
                                {row.is_guest_teacher ? ' (অতিথি)' : ''}
                              </td>
                              <td className="py-2 px-4 text-slate-700">
                                {row.designation}
                              </td>
                              <td className="py-2 px-4 text-slate-700">
                                {row.department}
                              </td>
                              <td className="py-2 px-4 text-slate-600">
                                {SHIFT_BN[row.shift] ?? row.shift}
                              </td>
                              <td className="py-2 px-4 font-mono text-slate-600">
                                {row.contact_phone || '—'}
                              </td>
                              <td className="py-2 px-4 font-mono text-slate-600">
                                {row.contact_email || '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : null}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* SUB-TAB 3: MANUAL STUDENT & FACULTY MANAGEMENT */}
      {subTab === 'records' && (
        <div className="space-y-6">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
            <button
              type="button"
              onClick={() => setRecordScope('students')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-md cursor-pointer ${
                recordScope === 'students'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              শিক্ষার্থী তালিকা ({campusStudents.length})
            </button>
            <button
              type="button"
              onClick={() => setRecordScope('faculty')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-md cursor-pointer ${
                recordScope === 'faculty'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              শিক্ষক তালিকা ({campusFaculty.length})
            </button>
          </div>

          {recordScope === 'students' ? (
            <form
              onSubmit={handleSaveStudent}
              className="bg-white/95 border border-slate-200/90 rounded-xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900">
                  {editingStudentId
                    ? 'শিক্ষার্থীর পূর্ণ তথ্য ও বায়োডাটা সম্পাদনা'
                    : 'একজন নতুন শিক্ষার্থী ও বায়োডাটা যুক্ত করুন'}
                </h2>
                {editingStudentId && (
                  <button
                    type="button"
                    onClick={resetStudentForm}
                    className="text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    বাতিল
                  </button>
                )}
              </div>

              <div className="flex items-center gap-3.5 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <AvatarBadge
                  name={stName || 'ST'}
                  photoUrl={stPhotoUrl}
                  size="lg"
                />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-slate-800">
                    শিক্ষার্থীর ছবি (ঐচ্ছিক)
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer">
                      <Camera className="w-3.5 h-3.5 text-blue-700" />
                      <span>
                        {uploadingRecordPhoto ? 'প্রসেস হচ্ছে...' : 'ছবি আপলোড'}
                      </span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => void handleRecordPhotoPick(e, 'students')}
                        className="sr-only"
                        disabled={uploadingRecordPhoto || savingRecord}
                      />
                    </label>
                    {stPhotoUrl && (
                      <button
                        type="button"
                        onClick={() => setStPhotoUrl('')}
                        className="text-xs text-red-700 hover:underline cursor-pointer"
                      >
                        ছবি মুছুন
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={stName}
                  onChange={(e) => setStName(e.target.value)}
                  placeholder="শিক্ষার্থীর পুরো নাম *"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  required
                  maxLength={40}
                  value={stRoll}
                  onChange={(e) => setStRoll(e.target.value)}
                  placeholder="বোর্ড রোল নম্বর *"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
                <input
                  type="text"
                  maxLength={40}
                  value={stReg}
                  onChange={(e) => setStReg(e.target.value)}
                  placeholder="রেজিস্ট্রেশন নম্বর"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
                <select
                  value={stDept}
                  onChange={(e) =>
                    setStDept(e.target.value as BspiDepartmentName)
                  }
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                >
                  {BSPI_DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <select
                  value={stShift}
                  onChange={(e) => setStShift(e.target.value as ShiftType)}
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                >
                  {SHIFTS.map((s) => (
                    <option key={s} value={s}>
                      {SHIFT_BN[s] ?? s}
                    </option>
                  ))}
                </select>
                <select
                  value={stSemester}
                  onChange={(e) => setStSemester(e.target.value as SemesterType)}
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                >
                  {SEMESTERS.map((sem) => (
                    <option key={sem} value={sem}>
                      {SEMESTER_BN[sem]}
                    </option>
                  ))}
                </select>
                <input
                  type="email"
                  maxLength={160}
                  value={stEmail}
                  onChange={(e) => setStEmail(e.target.value)}
                  placeholder="ইমেইল ঠিকানা"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
                <input
                  type="text"
                  maxLength={40}
                  value={stPhone}
                  onChange={(e) => setStPhone(e.target.value)}
                  placeholder="মোবাইল নম্বর"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    maxLength={30}
                    value={stSession}
                    onChange={(e) => setStSession(e.target.value)}
                    placeholder="সেশন (২০২৩-২৪)"
                    className="px-2.5 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                  <select
                    value={stBloodGroup}
                    onChange={(e) => setStBloodGroup(e.target.value)}
                    className="px-2.5 py-2 text-sm border border-slate-300 rounded-lg"
                  >
                    <option value="">রক্তের গ্রুপ</option>
                    {BLOOD_GROUPS.map((bg) => (
                      <option key={bg} value={bg}>
                        {bg}
                      </option>
                    ))}
                  </select>
                </div>
                <input
                  type="text"
                  maxLength={500}
                  value={stBio}
                  onChange={(e) => setStBio(e.target.value)}
                  placeholder="ঠিকানা বা সংক্ষিপ্ত পরিচিতি (ঐচ্ছিক)"
                  className="sm:col-span-2 lg:col-span-3 px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingRecord || uploadingRecordPhoto}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>
                    {savingRecord
                      ? 'সেভ হচ্ছে...'
                      : editingStudentId
                        ? 'আপডেট করুন'
                        : 'শিক্ষার্থী যুক্ত করুন'}
                  </span>
                </button>
              </div>
            </form>
          ) : (
            <form
              onSubmit={handleSaveFaculty}
              className="bg-white/95 border border-slate-200/90 rounded-xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900">
                  {editingFacultyId
                    ? 'শিক্ষকের তথ্য ও বায়োডাটা সম্পাদনা'
                    : 'একজন নতুন শিক্ষক / অতিথি শিক্ষক যুক্ত করুন'}
                </h2>
                {editingFacultyId && (
                  <button
                    type="button"
                    onClick={resetFacultyForm}
                    className="text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    বাতিল
                  </button>
                )}
              </div>

              <div className="flex items-center gap-3.5 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <AvatarBadge
                  name={facName || 'TR'}
                  photoUrl={facPhotoUrl}
                  size="lg"
                />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-slate-800">
                    শিক্ষকের ছবি (ঐচ্ছিক)
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer">
                      <Camera className="w-3.5 h-3.5 text-blue-700" />
                      <span>
                        {uploadingRecordPhoto ? 'প্রসেস হচ্ছে...' : 'ছবি আপলোড'}
                      </span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => void handleRecordPhotoPick(e, 'faculty')}
                        className="sr-only"
                        disabled={uploadingRecordPhoto || savingRecord}
                      />
                    </label>
                    {facPhotoUrl && (
                      <button
                        type="button"
                        onClick={() => setFacPhotoUrl('')}
                        className="text-xs text-red-700 hover:underline cursor-pointer"
                      >
                        ছবি মুছুন
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-blue-200/80 bg-blue-50/55 cursor-pointer">
                <input
                  type="checkbox"
                  checked={facIsGuest}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setFacIsGuest(checked);
                    if (checked) {
                      setFacShift('Both Shifts');
                      if (facDesignation === 'Instructor') {
                        setFacDesignation('Guest Teacher');
                      }
                    }
                  }}
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 text-blue-700"
                />
                <span className="text-xs text-slate-700">
                  <strong className="font-semibold text-slate-900">
                    অতিথি শিক্ষক (Guest Teacher)
                  </strong>{' '}
                  — ১ম ও ২য় উভয় শিফটে ক্লাস নেওয়ার জন্য সক্রিয় করুন
                </span>
              </label>

              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={facName}
                  onChange={(e) => setFacName(e.target.value)}
                  placeholder="শিক্ষকের পুরো নাম *"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <select
                  value={
                    (TEACHER_DESIGNATIONS as readonly string[]).includes(
                      facDesignation,
                    )
                      ? facDesignation
                      : 'Instructor'
                  }
                  onChange={(e) => setFacDesignation(e.target.value)}
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                >
                  {TEACHER_DESIGNATIONS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <select
                  value={facDept}
                  onChange={(e) =>
                    setFacDept(e.target.value as BspiDepartmentName)
                  }
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                >
                  {BSPI_DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <select
                  value={facShift}
                  onChange={(e) =>
                    setFacShift(e.target.value as FacultyShiftType)
                  }
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                >
                  {FACULTY_SHIFTS.map((s) => (
                    <option key={s} value={s}>
                      {SHIFT_BN[s] ?? s}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  maxLength={40}
                  value={facPhone}
                  onChange={(e) => setFacPhone(e.target.value)}
                  placeholder="ফোন নম্বর"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
                <input
                  type="email"
                  maxLength={160}
                  value={facEmail}
                  onChange={(e) => setFacEmail(e.target.value)}
                  placeholder="ইমেইল"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
                <input
                  type="text"
                  maxLength={160}
                  value={facQualification}
                  onChange={(e) => setFacQualification(e.target.value)}
                  placeholder="শিক্ষাগত যোগ্যতা (যেমন: B.Sc in CSE)"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  maxLength={240}
                  value={facSubjects}
                  onChange={(e) => setFacSubjects(e.target.value)}
                  placeholder="পাঠদানের বিষয়সমূহ"
                  className="sm:col-span-2 px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  maxLength={500}
                  value={facBio}
                  onChange={(e) => setFacBio(e.target.value)}
                  placeholder="সংক্ষিপ্ত পরিচিতি (ঐচ্ছিক)"
                  className="sm:col-span-2 lg:col-span-3 px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingRecord || uploadingRecordPhoto}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>
                    {savingRecord
                      ? 'সেভ হচ্ছে...'
                      : editingFacultyId
                        ? 'আপডেট করুন'
                        : 'শিক্ষক যুক্ত করুন'}
                  </span>
                </button>
              </div>
            </form>
          )}

          {/* Search & List */}
          <div className="bg-white/95 border border-slate-200/90 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="relative flex-1 sm:max-w-xs">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={recordSearch}
                  onChange={(e) => setRecordSearch(e.target.value)}
                  placeholder="নাম, রোল বা ফোন খুঁজুন..."
                  className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>

              <select
                value={recordDeptFilter}
                onChange={(e) => setRecordDeptFilter(e.target.value)}
                className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg sm:w-64"
              >
                <option value="All">সব টেকনোলজি (৬টি)</option>
                {BSPI_DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            {recordScope === 'students' ? (
              filteredStudentRecords.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  কোনো শিক্ষার্থীর তথ্য পাওয়া যায়নি।
                </div>
              ) : (
                <div className="overflow-x-auto max-h-[420px]">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200/80 bg-slate-50 text-xs font-semibold text-slate-600">
                        <th className="py-2.5 px-4">রোল</th>
                        <th className="py-2.5 px-4">নাম ও বায়োডাটা</th>
                        <th className="py-2.5 px-4">টেকনোলজি</th>
                        <th className="py-2.5 px-4">শিফট ও সেমিস্টার</th>
                        <th className="py-2.5 px-4 text-right">অ্যাকশন</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/80 text-xs">
                      {filteredStudentRecords.slice(0, 150).map((s) => (
                        <tr key={s.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-4 font-mono font-semibold text-blue-800 tabular-nums">
                            {s.roll_number}
                          </td>
                          <td className="py-2.5 px-4 font-medium text-slate-900">
                            <div className="flex items-center gap-2">
                              <AvatarBadge
                                name={s.full_name}
                                photoUrl={s.photo_url}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <p className="truncate">{s.full_name}</p>
                                {(s.phone || s.contact_email) && (
                                  <p className="text-[11px] font-mono text-slate-400 truncate">
                                    {s.phone || s.contact_email}
                                  </p>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 px-4 text-slate-700">
                            {s.department}
                          </td>
                          <td className="py-2.5 px-4 text-slate-600">
                            {SHIFT_BN[s.shift] ?? s.shift} ·{' '}
                            {SEMESTER_BN[s.semester] ?? s.semester}
                          </td>
                          <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-1">
                            {onSelectBioTarget && (
                              <button
                                type="button"
                                onClick={() =>
                                  onSelectBioTarget({
                                    kind: 'student',
                                    record: s,
                                  })
                                }
                                className="p-1.5 rounded border border-slate-200 text-slate-600 hover:text-blue-700 cursor-pointer"
                                aria-label="বায়োডাটা দেখুন"
                                title="বায়োডাটা দেখুন"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => startEditStudent(s)}
                              className="p-1.5 rounded border border-slate-200 text-slate-600 hover:text-blue-700 cursor-pointer"
                              aria-label="সম্পাদনা"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleDeleteRecord('students', s.id, s.full_name)
                              }
                              disabled={deletingRecordId === s.id}
                              className="p-1.5 rounded border border-slate-200 text-slate-500 hover:text-red-700 cursor-pointer disabled:opacity-50"
                              aria-label="মুছুন"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            ) : filteredFacultyRecords.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                কোনো শিক্ষকের তথ্য পাওয়া যায়নি।
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[420px]">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200/80 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-2.5 px-4">নাম ও পদবি</th>
                      <th className="py-2.5 px-4">টেকনোলজি</th>
                      <th className="py-2.5 px-4">শিফট</th>
                      <th className="py-2.5 px-4">যোগাযোগ</th>
                      <th className="py-2.5 px-4 text-right">অ্যাকশন</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 text-xs">
                    {filteredFacultyRecords.map((f) => (
                      <tr key={f.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4">
                          <div className="flex items-center gap-2">
                            <AvatarBadge
                              name={f.full_name}
                              photoUrl={f.photo_url}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900 truncate">
                                {f.full_name}
                              </p>
                              <p className="text-slate-500 truncate">
                                {f.designation}
                                {f.is_guest_teacher ? ' · অতিথি' : ''}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-4 text-slate-700">
                          {f.department}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600">
                          {SHIFT_BN[f.shift] ?? f.shift}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-slate-600">
                          {f.contact_phone || f.contact_email || '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-1">
                          {onSelectBioTarget && (
                            <button
                              type="button"
                              onClick={() =>
                                onSelectBioTarget({
                                  kind: 'faculty',
                                  record: f,
                                })
                              }
                              className="p-1.5 rounded border border-slate-200 text-slate-600 hover:text-blue-700 cursor-pointer"
                              aria-label="বায়োডাটা দেখুন"
                              title="বায়োডাটা দেখুন"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => startEditFaculty(f)}
                            className="p-1.5 rounded border border-slate-200 text-slate-600 hover:text-blue-700 cursor-pointer"
                            aria-label="সম্পাদনা"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handleDeleteRecord('faculty', f.id, f.full_name)
                            }
                            disabled={deletingRecordId === f.id}
                            className="p-1.5 rounded border border-slate-200 text-slate-500 hover:text-red-700 cursor-pointer disabled:opacity-50"
                            aria-label="মুছুন"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 4: USER ROLE MANAGEMENT */}
      {subTab === 'roles' && (
        <div className="space-y-6">
          {/* Pending Teacher Verification Approvals */}
          {pendingFacultyApprovals.length > 0 && (
            <section className="bg-blue-50/75 border border-blue-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-blue-200 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-blue-700 shrink-0" />
                    <span>
                      নতুন শিক্ষক নিবন্ধন অনুমোদন ({pendingFacultyApprovals.length})
                    </span>
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    যারা সাইন-আপের সময় শিক্ষক পরিচয় দিয়ে বায়োডাটা জমা দিয়েছেন, অনুমোদন করলে তাদের শিক্ষক প্যানেল চালু হবে।
                  </p>
                </div>
              </div>
              <div className="divide-y divide-blue-200/70 bg-white/90">
                {pendingFacultyApprovals.map((f) => (
                  <div
                    key={f.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <AvatarBadge
                        name={f.full_name}
                        photoUrl={f.photo_url}
                        size="md"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">
                          {f.full_name}
                        </p>
                        <p className="text-xs text-slate-600 truncate">
                          {f.designation}
                          {f.is_guest_teacher ? ' (অতিথি শিক্ষক)' : ''} ·{' '}
                          {f.department} · {SHIFT_BN[f.shift] ?? f.shift}
                        </p>
                        {(f.contact_email || f.contact_phone) && (
                          <p className="text-xs font-mono text-slate-500 truncate mt-0.5">
                            {f.contact_email || f.contact_phone}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {onSelectBioTarget && (
                        <button
                          type="button"
                          onClick={() =>
                            onSelectBioTarget({ kind: 'faculty', record: f })
                          }
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>বায়োডাটা</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={updatingRoleFor === f.id}
                        onClick={() => void handleApprovePendingTeacher(f)}
                        className="px-3.5 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                      >
                        {updatingRoleFor === f.id
                          ? 'অনুমোদন হচ্ছে...'
                          : 'শিক্ষক অনুমোদন করুন'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Manual Role Assign Form by Email/UID */}
          <form
            onSubmit={handleManualRoleSubmit}
            className="bg-white/95 border border-slate-200/90 rounded-xl p-5 space-y-4"
          >
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0" />
                <span>নিরাপদ রোল ম্যানেজমেন্ট (Firebase Custom Claims)</span>
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                নতুন সাইন-আপ করা প্রতিটি অ্যাকাউন্ট স্বয়ংক্রিয়ভাবে student থাকে। শুধুমাত্র অ্যাডমিন এখান থেকে কাউকে teacher বা admin রোল দিতে পারবেন।
              </p>
            </div>

            <div className="grid sm:grid-cols-12 gap-3">
              <input
                type="text"
                required
                value={roleTargetInput}
                onChange={(e) => setRoleTargetInput(e.target.value)}
                placeholder="ইউজারের ইমেইল অথবা Firebase UID লিখুন..."
                className="sm:col-span-6 px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <select
                value={roleTargetValue}
                onChange={(e) => setRoleTargetValue(e.target.value as UserRole)}
                className="sm:col-span-3 px-3 py-2 text-sm border border-slate-300 rounded-lg"
              >
                <option value="student">শিক্ষার্থী (Student)</option>
                <option value="teacher">শিক্ষক (Teacher)</option>
                <option value="admin">অ্যাডমিন (Admin)</option>
              </select>
              <button
                type="submit"
                disabled={updatingRoleFor !== null}
                className="sm:col-span-3 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs sm:text-sm font-semibold hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
              >
                {updatingRoleFor ? 'আপডেট হচ্ছে...' : 'রোল নির্ধারণ করুন'}
              </button>
            </div>
          </form>

          {/* Registered Users List */}
          <section className="bg-white/95 border border-slate-200/90 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  নিবন্ধিত ব্যবহারকারীগণ ({filteredDirectoryProfiles.length})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  নিজের রোল বা মূল বুটস্ট্র্যাপড অ্যাডমিনের ({BOOTSTRAPPED_ADMIN_EMAIL}) রোল এখান থেকে পরিবর্তন করা যাবে না।
                </p>
              </div>

              <div className="relative sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={roleSearch}
                  onChange={(e) => setRoleSearch(e.target.value)}
                  placeholder="নাম বা ইমেইল খুঁজুন..."
                  className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="divide-y divide-slate-200/80">
              {filteredDirectoryProfiles.map((member) => {
                const isSelf = member.uid === profile.uid;
                const isBootAdmin =
                  member.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;
                const locked = isSelf || isBootAdmin;
                const selectedRole =
                  rowSelectedRoles[member.uid] ?? member.role;
                const isBusy = updatingRoleFor === member.uid;

                return (
                  <div
                    key={member.uid}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {member.full_name}
                        {isSelf ? ' (আপনি)' : ''}
                      </p>
                      <p className="text-xs font-mono text-slate-500 truncate">
                        {member.email}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {member.department}
                        {member.shift
                          ? ` · ${SHIFT_BN[member.shift] ?? member.shift}`
                          : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {locked ? (
                        <span className="text-xs font-semibold text-blue-800 px-3 py-1.5 rounded-lg bg-blue-50 border border-blue-200">
                          {ROLE_BN[member.role]} · সুরক্ষিত
                        </span>
                      ) : (
                        <>
                          <select
                            aria-label={`${member.full_name} রোল`}
                            value={selectedRole}
                            onChange={(e) =>
                              setRowSelectedRoles((prev) => ({
                                ...prev,
                                [member.uid]: e.target.value as UserRole,
                              }))
                            }
                            className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white"
                          >
                            <option value="student">শিক্ষার্থী (Student)</option>
                            <option value="teacher">শিক্ষক (Teacher)</option>
                            <option value="admin">অ্যাডমিন (Admin)</option>
                          </select>
                          <button
                            type="button"
                            disabled={isBusy || selectedRole === member.role}
                            onClick={() =>
                              void handleAssignRole(
                                {
                                  uid: member.uid,
                                  email: member.email,
                                  label: member.full_name,
                                },
                                selectedRole,
                              )
                            }
                            className="px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-45 cursor-pointer whitespace-nowrap"
                          >
                            {isBusy ? 'আপডেট হচ্ছে...' : 'রোল সেভ করুন'}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
