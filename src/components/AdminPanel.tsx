import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Building2,
  CalendarDays,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileSpreadsheet,
  GraduationCap,
  Image as ImageIcon,
  Lock,
  Megaphone,
  PackageSearch,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  db,
  formatFirebaseError,
  handleFirestoreError,
  OperationType,
  timestampToIso,
} from '../lib/firebase';
import {
  assignUserRole,
  extractSheetFromImage,
  type ExtractedSheetResponse,
} from '../lib/api';
import {
  buildSampleCsv,
  extractBulkImportRows,
  validateBulkItemsWithDefaults,
  validateFacultyImportRecords,
  validateStudentImportRecords,
  type BulkImportDefaults,
  type ExtractedRawBulkRows,
  type ImportEntityKind,
  type ParsedImportResult,
  type ValidatedFacultyImportRow,
  type ValidatedStudentImportRow,
} from '../lib/bspiImport';
import { prepareSheetScanImage } from '../lib/imageUtils';
import {
  deleteStudentDirectoryRecord,
  fetchStudentPrivateInfo,
  upsertStudentDirectoryRecord,
} from '../lib/studentDirectory';
import { BSPI_INSTITUTE } from '../data/bspi';
import {
  BSPI_DEPARTMENTS,
  FACULTY_SHIFTS,
  SEMESTERS,
  SHIFTS,
  type ActiveTab,
  type BspiDepartmentName,
  type CampusFacultyRecord,
  type CampusStudentRecord,
  type ClassRoutine,
  type FacultyShiftType,
  type Notice,
  type PendingRoleInvite,
  type SemesterType,
  type ShiftType,
  type UserProfile,
  type UserRole,
} from '../types';
import { AvatarBadge, type SelectedBioTarget } from './BioDataModal';
import {
  FacultyEditorModal,
  type FacultyEditorDefaults,
} from './FacultyEditorModal';
import {
  StudentEditorModal,
  type StudentEditorDefaults,
} from './StudentEditorModal';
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

type AdminSubTab = 'overview' | 'students' | 'faculty' | 'roles' | 'import';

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
  admin: 'সুপার অ্যাডমিন (Admin)',
  manager: 'ক্যাম্পাস ম্যানেজার (Manager)',
  teacher: 'শিক্ষক (Teacher)',
  student: 'শিক্ষার্থী (Student)',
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
  const isSuperAdmin = profile.role === 'admin';
  const [subTab, setSubTab] = useState<AdminSubTab>('overview');
  const [panelError, setPanelError] = useState<string | null>(null);

  // Student Directory Control & Filters
  const [studentSearch, setStudentSearch] = useState('');
  const [studentDeptFilter, setStudentDeptFilter] = useState<string>('All');
  const [studentShiftFilter, setStudentShiftFilter] = useState<string>('All');
  const [studentSemesterFilter, setStudentSemesterFilter] =
    useState<string>('All');
  const [studentSectionFilter, setStudentSectionFilter] = useState<string>('All');
  const [studentEditorOpen, setStudentEditorOpen] = useState(false);
  const [editingStudent, setEditingStudent] =
    useState<CampusStudentRecord | null>(null);

  // Faculty Directory Control & Filters
  const [facultySearch, setFacultySearch] = useState('');
  const [facultyDeptFilter, setFacultyDeptFilter] = useState<string>('All');
  const [facultyShiftFilter, setFacultyShiftFilter] = useState<string>('All');
  const [facultyEditorOpen, setFacultyEditorOpen] = useState(false);
  const [editingFaculty, setEditingFaculty] =
    useState<CampusFacultyRecord | null>(null);

  // Delete confirmation & mutation state
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [deletingRecordId, setDeletingRecordId] = useState<string | null>(null);

  // Role Management state (Super Admin only)
  const [roleTargetInput, setRoleTargetInput] = useState('');
  const [roleTargetValue, setRoleTargetValue] = useState<UserRole>('manager');
  const [roleDeptValue, setRoleDeptValue] = useState<BspiDepartmentName>(
    BSPI_DEPARTMENTS[0],
  );
  const [roleFilterTab, setRoleFilterTab] = useState<'all' | UserRole>('all');
  const [roleSearch, setRoleSearch] = useState('');
  const [updatingRoleFor, setUpdatingRoleFor] = useState<string | null>(null);
  const [rowSelectedRoles, setRowSelectedRoles] = useState<
    Record<string, UserRole>
  >({});
  const [pendingInvites, setPendingInvites] = useState<PendingRoleInvite[]>([]);
  const [revokingInviteId, setRevokingInviteId] = useState<string | null>(null);

  useEffect(() => {
    if (!isSuperAdmin && subTab === 'roles') {
      setSubTab('overview');
    }
  }, [isSuperAdmin, subTab]);

  useEffect(() => {
    if (!isSuperAdmin) {
      setPendingInvites([]);
      return;
    }
    const q = query(
      collection(db, 'pending_roles'),
      orderBy('created_at', 'desc'),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: PendingRoleInvite[] = snap.docs.map((d) => {
          const data = d.data();
          const rawRole = String(data.role ?? 'manager');
          const role: UserRole =
            rawRole === 'admin' ||
            rawRole === 'manager' ||
            rawRole === 'teacher' ||
            rawRole === 'student'
              ? rawRole
              : 'manager';
          const rawDept = String(data.department ?? BSPI_DEPARTMENTS[0]);
          const department = (
            (BSPI_DEPARTMENTS as readonly string[]).includes(rawDept)
              ? rawDept
              : BSPI_DEPARTMENTS[0]
          ) as BspiDepartmentName;
          return {
            id: d.id,
            email: String(data.email ?? ''),
            role,
            department,
            assigned_by: String(data.assigned_by ?? ''),
            assigned_by_email:
              typeof data.assigned_by_email === 'string'
                ? data.assigned_by_email
                : undefined,
            created_at: timestampToIso(data.created_at),
          };
        });
        setPendingInvites(list);
      },
      () => undefined,
    );
    return () => unsub();
  }, [isSuperAdmin]);

  // Bulk & Image Import Center state
  const [importKind, setImportKind] = useState<ImportEntityKind>('students');
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [parsingFile, setParsingFile] = useState(false);
  const [scanningImage, setScanningImage] = useState(false);
  const [importingBatch, setImportingBatch] = useState(false);
  const [autoSaveScannedImage, setAutoSaveScannedImage] = useState(true);
  const [scannedImagePreviewUrl, setScannedImagePreviewUrl] = useState<string | null>(
    null,
  );
  const [scannedSheetSummary, setScannedSheetSummary] = useState<string | null>(null);
  const [rawScannedSheet, setRawScannedSheet] =
    useState<ExtractedSheetResponse | null>(null);
  const [rawBulkRows, setRawBulkRows] = useState<ExtractedRawBulkRows | null>(null);

  // Separate pre- & post-upload metadata defaults/overrides
  const [importDeptOverride, setImportDeptOverride] = useState<string>('');
  const [importShiftOverride, setImportShiftOverride] = useState<string>('');
  const [importSemesterOverride, setImportSemesterOverride] = useState<string>('');
  const [importSectionOverride, setImportSectionOverride] = useState<string>('');
  const [importBatchOverride, setImportBatchOverride] = useState<string>('');
  const [importSessionOverride, setImportSessionOverride] = useState<string>('');

  const [autoSavedSummary, setAutoSavedSummary] = useState<{
    kind: ImportEntityKind;
    created: number;
    updated: number;
  } | null>(null);
  const [studentPreview, setStudentPreview] =
    useState<ParsedImportResult<ValidatedStudentImportRow> | null>(null);
  const [facultyPreview, setFacultyPreview] =
    useState<ParsedImportResult<ValidatedFacultyImportRow> | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  // Command Overview aggregates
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

    let guestFaculty = 0;
    for (const f of campusFaculty) {
      const entry = deptCounts.get(f.department);
      if (entry) entry.faculty += 1;
      if (f.is_guest_teacher || f.shift === 'Both Shifts') guestFaculty += 1;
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
      manager: directoryProfiles.filter((p) => p.role === 'manager').length,
      teacher: directoryProfiles.filter((p) => p.role === 'teacher').length,
      student: directoryProfiles.filter((p) => p.role === 'student').length,
    };

    return {
      deptCounts,
      firstShift,
      secondShift,
      guestFaculty,
      semesterCounts,
      urgentNotices,
      roleCounts,
    };
  }, [campusStudents, campusFaculty, routines, notices, directoryProfiles]);

  const studentSectionOptions = useMemo(() => {
    const set = new Set<string>();
    for (const s of campusStudents) {
      const val = (s.section || '').trim();
      if (val) set.add(val);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [campusStudents]);

  // Filtered Students
  const filteredStudentRecords = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return campusStudents
      .filter((s) => {
        if (studentDeptFilter !== 'All' && s.department !== studentDeptFilter) {
          return false;
        }
        if (studentShiftFilter !== 'All' && s.shift !== studentShiftFilter) {
          return false;
        }
        if (
          studentSemesterFilter !== 'All' &&
          s.semester !== studentSemesterFilter
        ) {
          return false;
        }
        if (
          studentSectionFilter !== 'All' &&
          (s.section || '').trim() !== studentSectionFilter
        ) {
          return false;
        }
        if (!q) return true;
        return (
          s.full_name.toLowerCase().includes(q) ||
          s.roll_number.toLowerCase().includes(q) ||
          (s.batch || '').toLowerCase().includes(q) ||
          (s.section || '').toLowerCase().includes(q) ||
          (s.session || '').toLowerCase().includes(q) ||
          (s.registration_number || '').toLowerCase().includes(q) ||
          (s.phone || '').toLowerCase().includes(q) ||
          (s.contact_email || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) =>
        a.roll_number.localeCompare(b.roll_number, undefined, { numeric: true }),
      );
  }, [
    campusStudents,
    studentSearch,
    studentDeptFilter,
    studentShiftFilter,
    studentSemesterFilter,
    studentSectionFilter,
  ]);

  // Filtered Faculty
  const filteredFacultyRecords = useMemo(() => {
    const q = facultySearch.trim().toLowerCase();
    return campusFaculty
      .filter((f) => {
        if (facultyDeptFilter !== 'All' && f.department !== facultyDeptFilter) {
          return false;
        }
        if (facultyShiftFilter !== 'All' && f.shift !== facultyShiftFilter) {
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
  }, [campusFaculty, facultySearch, facultyDeptFilter, facultyShiftFilter]);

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
        if (roleFilterTab !== 'all' && member.role !== roleFilterTab) {
          return false;
        }
        if (!q) return true;
        return (
          member.full_name.toLowerCase().includes(q) ||
          member.email.toLowerCase().includes(q) ||
          member.department.toLowerCase().includes(q) ||
          member.role.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const order: Record<UserRole, number> = {
          admin: 0,
          manager: 1,
          teacher: 2,
          student: 3,
        };
        if (order[a.role] !== order[b.role]) return order[a.role] - order[b.role];
        return a.full_name.localeCompare(b.full_name);
      });
  }, [directoryProfiles, roleFilterTab, roleSearch]);

  const studentEditorDefaults = useMemo<StudentEditorDefaults>(() => {
    return {
      department:
        studentDeptFilter !== 'All'
          ? (studentDeptFilter as BspiDepartmentName)
          : undefined,
      shift:
        studentShiftFilter !== 'All'
          ? (studentShiftFilter as ShiftType)
          : undefined,
      semester:
        studentSemesterFilter !== 'All'
          ? (studentSemesterFilter as SemesterType)
          : undefined,
      section:
        studentSectionFilter !== 'All' ? studentSectionFilter : undefined,
    };
  }, [
    studentDeptFilter,
    studentShiftFilter,
    studentSemesterFilter,
    studentSectionFilter,
  ]);

  const facultyEditorDefaults = useMemo<FacultyEditorDefaults>(() => {
    return {
      department:
        facultyDeptFilter !== 'All'
          ? (facultyDeptFilter as BspiDepartmentName)
          : undefined,
      shift:
        facultyShiftFilter !== 'All'
          ? (facultyShiftFilter as FacultyShiftType)
          : undefined,
    };
  }, [facultyDeptFilter, facultyShiftFilter]);

  function openNewStudentModal() {
    setEditingStudent(null);
    setStudentEditorOpen(true);
    setPanelError(null);
  }

  function openNewFacultyModal() {
    setEditingFaculty(null);
    setFacultyEditorOpen(true);
    setPanelError(null);
  }

  async function handleDeleteRecord(
    kind: ImportEntityKind,
    id: string,
    label: string,
  ) {
    const colName = kind === 'students' ? 'campus_students' : 'campus_faculty';
    setDeletingRecordId(id);
    setPanelError(null);
    try {
      if (kind === 'students') {
        await deleteStudentDirectoryRecord(id);
      } else {
        try {
          await deleteDoc(doc(db, colName, id));
        } catch (firestoreErr) {
          handleFirestoreError(
            firestoreErr,
            OperationType.DELETE,
            `${colName}/${id}`,
          );
        }
      }
      setConfirmDeleteKey(null);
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
    target: { uid?: string; email?: string; label?: string; department?: string },
    role: UserRole,
  ) {
    if (!isSuperAdmin) return;
    if (
      target.uid === profile.uid ||
      target.email?.toLowerCase() === profile.email.toLowerCase() ||
      target.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL
    ) {
      const msg =
        'সুরক্ষার কারণে নিজের অথবা মূল সুপার অ্যাডমিনের রোল পরিবর্তন করা যাবে না।';
      setPanelError(msg);
      showToast({ type: 'error', title: 'রোল পরিবর্তন সুরক্ষিত', description: msg });
      return;
    }

    const actionKey = target.uid || target.email || 'manual';
    setUpdatingRoleFor(actionKey);
    setPanelError(null);
    try {
      const res = await assignUserRole(accessToken, {
        uid: target.uid,
        email: target.email,
        role,
        department: target.department,
      });
      if (res.pending) {
        showToast({
          type: 'info',
          title: 'প্রি-সাইনআপ রোল আমন্ত্রণ সেভ হয়েছে',
          description: `${res.email} প্রথমবার ভেরিফায়েড সাইন-ইন করলে স্বয়ংক্রিয়ভাবে ${ROLE_BN[res.role]} অ্যাক্সেস পাবেন।`,
        });
      } else {
        showToast({
          type: 'success',
          title: 'ইউজারের রোল আপডেট হয়েছে',
          description: `${res.email || res.uid} → ${ROLE_BN[res.role]}। নতুন রোল কার্যকর হতে ওই ইউজারকে রিলোড বা পুনরায় সাইন-ইন করতে হবে।`,
        });
      }
      if (res.uid) {
        setRowSelectedRoles((prev) => {
          const next = { ...prev };
          delete next[res.uid!];
          return next;
        });
      }
      if (!target.uid || roleTargetInput.trim() === target.uid) {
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
      await handleAssignRole(
        { email: cleaned, department: roleDeptValue },
        roleTargetValue,
      );
    } else {
      await handleAssignRole(
        { uid: cleaned, department: roleDeptValue },
        roleTargetValue,
      );
    }
  }

  async function handleRevokePendingInvite(invite: PendingRoleInvite) {
    if (!isSuperAdmin) return;
    setRevokingInviteId(invite.id);
    setPanelError(null);
    try {
      try {
        await deleteDoc(doc(db, 'pending_roles', invite.id));
      } catch (firestoreErr) {
        handleFirestoreError(
          firestoreErr,
          OperationType.DELETE,
          `pending_roles/${invite.id}`,
        );
      }
      showToast({
        type: 'info',
        title: 'পেন্ডিং রোল আমন্ত্রণ বাতিল হয়েছে',
        description: invite.email,
      });
    } catch (err) {
      const msg = formatFirebaseError(err);
      setPanelError(msg);
      showToast({
        type: 'error',
        title: 'বাতিল করতে ব্যর্থ',
        description: msg,
      });
    } finally {
      setRevokingInviteId(null);
    }
  }

  async function handleApprovePendingTeacher(faculty: CampusFacultyRecord) {
    setUpdatingRoleFor(faculty.id);
    setPanelError(null);
    try {
      await assignUserRole(accessToken, {
        uid: faculty.id,
        email: faculty.contact_email || undefined,
        role: 'teacher',
      });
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

  function clearImportDefaults() {
    setImportDeptOverride('');
    setImportShiftOverride('');
    setImportSemesterOverride('');
    setImportSectionOverride('');
    setImportBatchOverride('');
    setImportSessionOverride('');
    if (rawScannedSheet || rawBulkRows) {
      recomputeActivePreview({
        department: '',
        shift: '',
        semester: '',
        section: '',
        batch: '',
        session: '',
      });
    }
  }

  function clearImportState(resetDefaults = false) {
    setSelectedFileName(null);
    setStudentPreview(null);
    setFacultyPreview(null);
    setScannedImagePreviewUrl(null);
    setScannedSheetSummary(null);
    setRawScannedSheet(null);
    setRawBulkRows(null);
    setAutoSavedSummary(null);
    setPanelError(null);
    if (resetDefaults) {
      setImportDeptOverride('');
      setImportShiftOverride('');
      setImportSemesterOverride('');
      setImportSectionOverride('');
      setImportBatchOverride('');
      setImportSessionOverride('');
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    if (imageInputRef.current) {
      imageInputRef.current.value = '';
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

  async function commitValidatedImportRows({
    targetKind,
    studentRows = [],
    facultyRows = [],
    keepPreviewOnSuccess = false,
  }: {
    targetKind: ImportEntityKind;
    studentRows?: ValidatedStudentImportRow[];
    facultyRows?: ValidatedFacultyImportRow[];
    keepPreviewOnSuccess?: boolean;
  }) {
    const totalCount =
      targetKind === 'students' ? studentRows.length : facultyRows.length;
    if (totalCount === 0) return;

    setImportingBatch(true);
    setPanelError(null);

    try {
      let createdCount = 0;
      let updatedCount = 0;

      if (targetKind === 'students') {
        const existingByRollDept = new Map<string, CampusStudentRecord>();
        for (const s of campusStudents) {
          const cleanRoll = s.roll_number.trim().toLowerCase();
          if (cleanRoll && cleanRoll !== 'নিবন্ধিত') {
            existingByRollDept.set(`${cleanRoll}::${s.department}`, s);
          }
        }

        const dedupedRowsMap = new Map<string, ValidatedStudentImportRow>();
        const passthroughRows: ValidatedStudentImportRow[] = [];
        for (const row of studentRows) {
          const cleanRoll = row.roll_number.trim().toLowerCase();
          if (!cleanRoll || cleanRoll === 'নিবন্ধিত') {
            passthroughRows.push(row);
            continue;
          }
          dedupedRowsMap.set(`${cleanRoll}::${row.department}`, row);
        }
        const uniqueRows = [...dedupedRowsMap.values(), ...passthroughRows];

        const toCreate: ValidatedStudentImportRow[] = [];
        const toUpdate: Array<{
          existing: CampusStudentRecord;
          row: ValidatedStudentImportRow;
        }> = [];

        for (const row of uniqueRows) {
          const cleanRoll = row.roll_number.trim().toLowerCase();
          const match =
            cleanRoll && cleanRoll !== 'নিবন্ধিত'
              ? existingByRollDept.get(`${cleanRoll}::${row.department}`)
              : undefined;
          if (match) {
            toUpdate.push({ existing: match, row });
          } else {
            toCreate.push(row);
          }
        }

        const CHUNK_SIZE = 200;
        for (let i = 0; i < toCreate.length; i += CHUNK_SIZE) {
          const chunk = toCreate.slice(i, i + CHUNK_SIZE);
          const batch = writeBatch(db);
          for (const studentRow of chunk) {
            const ref = doc(collection(db, 'campus_students'));
            batch.set(ref, {
              full_name: studentRow.full_name,
              roll_number: studentRow.roll_number,
              department: studentRow.department,
              shift: studentRow.shift,
              semester: studentRow.semester,
              session: studentRow.session,
              batch: studentRow.batch,
              section: studentRow.section,
              created_by: profile.uid,
              created_at: serverTimestamp(),
            });
            if (studentRow.registration_number) {
              const privateRef = doc(db, 'campus_students', ref.id, 'private', 'info');
              batch.set(privateRef, {
                registration_number: studentRow.registration_number,
                created_by: profile.uid,
                created_at: serverTimestamp(),
              });
            }
          }
          try {
            await batch.commit();
            createdCount += chunk.length;
          } catch (firestoreErr) {
            handleFirestoreError(
              firestoreErr,
              OperationType.CREATE,
              'campus_students',
            );
          }
        }

        const UPDATE_CHUNK = 8;
        for (let i = 0; i < toUpdate.length; i += UPDATE_CHUNK) {
          const slice = toUpdate.slice(i, i + UPDATE_CHUNK);
          await Promise.all(
            slice.map(async ({ existing, row }) => {
              let existingPriv = null;
              try {
                existingPriv = await fetchStudentPrivateInfo(existing.id);
              } catch {
                existingPriv = null;
              }
              await upsertStudentDirectoryRecord({
                studentId: existing.id,
                actorUid: profile.uid,
                publicData: {
                  full_name: row.full_name,
                  roll_number: row.roll_number,
                  department: row.department,
                  shift: row.shift,
                  semester: row.semester,
                  batch: row.batch || existing.batch || '',
                  section: row.section || existing.section || '',
                  session: row.session || existing.session || '',
                  photo_url: existing.photo_url ?? '',
                },
                privateData: {
                  registration_number:
                    row.registration_number ||
                    existingPriv?.registration_number ||
                    existing.registration_number ||
                    '',
                  contact_email:
                    existingPriv?.contact_email ?? existing.contact_email ?? '',
                  phone: existingPriv?.phone ?? existing.phone ?? '',
                  blood_group:
                    existingPriv?.blood_group ?? existing.blood_group ?? '',
                  bio: existingPriv?.bio ?? existing.bio ?? '',
                },
              });
              updatedCount += 1;
            }),
          );
        }
      } else {
        const existingByNameDept = new Map<string, CampusFacultyRecord>();
        for (const f of campusFaculty) {
          existingByNameDept.set(
            `${f.full_name.trim().toLowerCase()}::${f.department}`,
            f,
          );
        }

        const dedupedFaculty = new Map<string, ValidatedFacultyImportRow>();
        for (const row of facultyRows) {
          dedupedFaculty.set(
            `${row.full_name.trim().toLowerCase()}::${row.department}`,
            row,
          );
        }

        const toCreate: ValidatedFacultyImportRow[] = [];
        const toUpdate: Array<{
          existing: CampusFacultyRecord;
          row: ValidatedFacultyImportRow;
        }> = [];

        for (const [key, row] of dedupedFaculty.entries()) {
          const match = existingByNameDept.get(key);
          if (match) {
            toUpdate.push({ existing: match, row });
          } else {
            toCreate.push(row);
          }
        }

        const CHUNK_SIZE = 200;
        for (let i = 0; i < toCreate.length; i += CHUNK_SIZE) {
          const chunk = toCreate.slice(i, i + CHUNK_SIZE);
          const batch = writeBatch(db);
          for (const facultyRow of chunk) {
            const ref = doc(collection(db, 'campus_faculty'));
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
          try {
            await batch.commit();
            createdCount += chunk.length;
          } catch (firestoreErr) {
            handleFirestoreError(
              firestoreErr,
              OperationType.CREATE,
              'campus_faculty',
            );
          }
        }

        const UPDATE_CHUNK = 8;
        for (let i = 0; i < toUpdate.length; i += UPDATE_CHUNK) {
          const slice = toUpdate.slice(i, i + UPDATE_CHUNK);
          await Promise.all(
            slice.map(async ({ existing, row }) => {
              try {
                await updateDoc(doc(db, 'campus_faculty', existing.id), {
                  full_name: row.full_name,
                  designation: row.designation,
                  department: row.department,
                  shift: row.shift,
                  is_guest_teacher: row.is_guest_teacher,
                  contact_phone: row.contact_phone || existing.contact_phone || '',
                  contact_email: row.contact_email || existing.contact_email || '',
                  qualification: row.qualification || existing.qualification || '',
                  subjects: row.subjects || existing.subjects || '',
                  verification_status: existing.verification_status ?? 'verified',
                });
                updatedCount += 1;
              } catch (firestoreErr) {
                handleFirestoreError(
                  firestoreErr,
                  OperationType.UPDATE,
                  `campus_faculty/${existing.id}`,
                );
              }
            }),
          );
        }
      }

      const entityLabel = targetKind === 'students' ? 'শিক্ষার্থীর' : 'শিক্ষকের';
      const detailParts: string[] = [];
      if (createdCount > 0) detailParts.push(`${createdCount}টি নতুন যুক্ত`);
      if (updatedCount > 0) detailParts.push(`${updatedCount}টি আপডেট`);

      showToast({
        type: 'success',
        title: keepPreviewOnSuccess
          ? 'ছবি স্ক্যান ও ডাটাবেস সেভ সম্পন্ন'
          : 'বাল্ক ইম্পোর্ট সফল হয়েছে',
        description: `${detailParts.join(' ও ') || `${totalCount}টি`} ${entityLabel} তথ্য ক্যাম্পাস ডাটাবেসে সেভ হয়েছে।`,
      });

      if (keepPreviewOnSuccess) {
        setAutoSavedSummary({
          kind: targetKind,
          created: createdCount,
          updated: updatedCount,
        });
      } else {
        clearImportState(false);
      }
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

  function buildPreviewFromExtractedSheet(
    extracted: ExtractedSheetResponse,
    overrides: BulkImportDefaults,
  ) {
    const targetKind: ImportEntityKind =
      extracted.detectedKind === 'faculty' ||
      (extracted.faculty.length > 0 && extracted.students.length === 0)
        ? 'faculty'
        : 'students';

    const resolvedDept = overrides.department || extracted.headerDepartment || '';
    const resolvedShift = overrides.shift || extracted.headerShift || '';
    const resolvedSemester = overrides.semester || extracted.headerSemester || '';
    const resolvedSession = overrides.session || extracted.headerSession || '';
    const resolvedSection = overrides.section || '';
    const resolvedBatch = overrides.batch || '';

    const headerParts = [
      resolvedDept,
      resolvedShift,
      targetKind === 'students' ? resolvedSemester : '',
      targetKind === 'students' && resolvedSection
        ? `সেকশন: ${resolvedSection}`
        : '',
      targetKind === 'students' && resolvedBatch
        ? `ব্যাচ: ${resolvedBatch}`
        : '',
      resolvedSession ? `সেশন: ${resolvedSession}` : '',
    ].filter(Boolean);
    setScannedSheetSummary(
      headerParts.length > 0
        ? headerParts.join(' · ')
        : 'ছবি থেকে তথ্য শনাক্ত করা হয়েছে',
    );

    if (targetKind === 'students') {
      const items = extracted.students.map((record, idx) => ({
        rowNumber: idx + 1,
        record: {
          ...record,
          department:
            overrides.department ||
            (typeof record.department === 'string' && record.department.trim()
              ? record.department
              : resolvedDept),
          shift:
            overrides.shift ||
            (typeof record.shift === 'string' && record.shift.trim()
              ? record.shift
              : resolvedShift),
          semester:
            overrides.semester ||
            (typeof record.semester === 'string' && record.semester.trim()
              ? record.semester
              : resolvedSemester),
          section:
            resolvedSection ||
            (typeof record.section === 'string' ? record.section : ''),
          batch:
            resolvedBatch ||
            (typeof record.batch === 'string' ? record.batch : ''),
          session:
            overrides.session ||
            (typeof record.session === 'string' && record.session.trim()
              ? record.session
              : resolvedSession),
        },
      }));
      const studentResult = validateStudentImportRecords(items, [
        'full_name',
        'roll_number',
        'registration_number',
        'department',
        'shift',
        'semester',
        'section',
        'batch',
        'session',
      ]);
      return { targetKind, studentResult, facultyResult: null };
    }

    const items = extracted.faculty.map((record, idx) => ({
      rowNumber: idx + 1,
      record: {
        ...record,
        department:
          overrides.department ||
          (typeof record.department === 'string' && record.department.trim()
            ? record.department
            : resolvedDept),
        shift:
          overrides.shift ||
          (typeof record.shift === 'string' && record.shift.trim()
            ? record.shift
            : resolvedShift),
      },
    }));
    const facultyResult = validateFacultyImportRecords(items, [
      'full_name',
      'designation',
      'department',
      'shift',
      'contact_phone',
      'contact_email',
    ]);
    return { targetKind, studentResult: null, facultyResult };
  }

  function recomputeActivePreview(nextOverrides: BulkImportDefaults) {
    if (rawScannedSheet) {
      setAutoSavedSummary(null);
      const built = buildPreviewFromExtractedSheet(rawScannedSheet, nextOverrides);
      if (built.targetKind === 'students' && built.studentResult) {
        setStudentPreview(built.studentResult);
        setFacultyPreview(null);
      } else if (built.facultyResult) {
        setFacultyPreview(built.facultyResult);
        setStudentPreview(null);
      }
      return;
    }

    if (rawBulkRows) {
      setAutoSavedSummary(null);
      const validated = validateBulkItemsWithDefaults(
        rawBulkRows.items,
        rawBulkRows.detectedColumns,
        importKind,
        nextOverrides,
      );
      if (validated.kind === 'students') {
        setStudentPreview(validated.result);
        setFacultyPreview(null);
      } else {
        setFacultyPreview(validated.result);
        setStudentPreview(null);
      }
    }
  }

  function handleImportOverrideChange(patch: Partial<BulkImportDefaults>) {
    const nextOverrides: BulkImportDefaults = {
      department: patch.department ?? importDeptOverride,
      shift: patch.shift ?? importShiftOverride,
      semester: patch.semester ?? importSemesterOverride,
      section: patch.section ?? importSectionOverride,
      batch: patch.batch ?? importBatchOverride,
      session: patch.session ?? importSessionOverride,
    };
    if (patch.department !== undefined) setImportDeptOverride(patch.department);
    if (patch.shift !== undefined) setImportShiftOverride(patch.shift);
    if (patch.semester !== undefined) setImportSemesterOverride(patch.semester);
    if (patch.section !== undefined) setImportSectionOverride(patch.section);
    if (patch.batch !== undefined) setImportBatchOverride(patch.batch);
    if (patch.session !== undefined) setImportSessionOverride(patch.session);

    recomputeActivePreview(nextOverrides);
  }

  async function handleSheetImageFile(file: File) {
    setScanningImage(true);
    setPanelError(null);
    setSelectedFileName(file.name);
    setStudentPreview(null);
    setFacultyPreview(null);
    setScannedImagePreviewUrl(null);
    setScannedSheetSummary(null);
    setRawScannedSheet(null);
    setRawBulkRows(null);
    setAutoSavedSummary(null);

    // Capture any values the admin explicitly chose BEFORE picking the image
    const preSelected: BulkImportDefaults = {
      department: importDeptOverride.trim(),
      shift: importShiftOverride.trim(),
      semester: importSemesterOverride.trim(),
      section: importSectionOverride.trim(),
      batch: importBatchOverride.trim(),
      session: importSessionOverride.trim(),
    };

    try {
      const prepared = await prepareSheetScanImage(file);
      setScannedImagePreviewUrl(prepared.previewUrl);

      const extracted = await extractSheetFromImage(accessToken, {
        kindHint: 'auto',
        mimeType: prepared.mimeType,
        base64Data: prepared.base64Data,
      });

      setRawScannedSheet(extracted);

      const mergedOverrides: BulkImportDefaults = {
        department: preSelected.department || extracted.headerDepartment || '',
        shift: preSelected.shift || extracted.headerShift || '',
        semester: preSelected.semester || extracted.headerSemester || '',
        section: preSelected.section || '',
        batch: preSelected.batch || '',
        session: preSelected.session || extracted.headerSession || '',
      };

      setImportDeptOverride(mergedOverrides.department || '');
      setImportShiftOverride(mergedOverrides.shift || '');
      setImportSemesterOverride(mergedOverrides.semester || '');
      setImportSectionOverride(mergedOverrides.section || '');
      setImportBatchOverride(mergedOverrides.batch || '');
      setImportSessionOverride(mergedOverrides.session || '');

      const built = buildPreviewFromExtractedSheet(extracted, mergedOverrides);
      setImportKind(built.targetKind);

      if (built.targetKind === 'students' && built.studentResult) {
        const result = built.studentResult;
        setStudentPreview(result);

        if (result.validRows.length === 0) {
          showToast({
            type: 'error',
            title: 'অতিরিক্ত তথ্য নির্বাচন প্রয়োজন',
            description:
              result.invalidRows.length > 0
                ? `${result.invalidRows.length}টি সারি পড়া হয়েছে—পাশের বা ওপরের অপশন থেকে বাদ পড়া তথ্য (যেমন সেমিস্টার/শিফট) সিলেক্ট করলেই সেভ করতে পারবেন।`
                : 'ছবিতে কোনো শিক্ষার্থীর সারি শনাক্ত করা যায়নি। আরও পরিষ্কার ছবি দিন।',
          });
          return;
        }

        if (autoSaveScannedImage) {
          await commitValidatedImportRows({
            targetKind: 'students',
            studentRows: result.validRows,
            keepPreviewOnSuccess: true,
          });
        } else {
          showToast({
            type: 'info',
            title: 'ছবি স্ক্যান সম্পন্ন',
            description: `${result.validRows.length}টি সঠিক ও ${result.invalidRows.length}টি ত্রুটিপূর্ণ সারি পাওয়া গেছে।`,
          });
        }
      } else if (built.facultyResult) {
        const result = built.facultyResult;
        setFacultyPreview(result);

        if (result.validRows.length === 0) {
          showToast({
            type: 'error',
            title: 'ছবি থেকে সঠিক ডাটা পাওয়া যায়নি',
            description:
              result.invalidRows.length > 0
                ? `${result.invalidRows.length}টি সারিতে ত্রুটি পাওয়া গেছে। নিচের তালিকা দেখুন।`
                : 'ছবিতে কোনো শিক্ষকের সারি শনাক্ত করা যায়নি। আরও পরিষ্কার ছবি দিন।',
          });
          return;
        }

        if (autoSaveScannedImage) {
          await commitValidatedImportRows({
            targetKind: 'faculty',
            facultyRows: result.validRows,
            keepPreviewOnSuccess: true,
          });
        } else {
          showToast({
            type: 'info',
            title: 'ছবি স্ক্যান সম্পন্ন',
            description: `${result.validRows.length}টি সঠিক ও ${result.invalidRows.length}টি ত্রুটিপূর্ণ সারি পাওয়া গেছে।`,
          });
        }
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'ছবিটি স্ক্যান করা যায়নি। অনুগ্রহ করে পরিষ্কার JPG/PNG ছবি আপলোড করুন।';
      setPanelError(msg);
      showToast({
        type: 'error',
        title: 'ছবি স্ক্যান ব্যর্থ',
        description: msg,
      });
    } finally {
      setScanningImage(false);
    }
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    const lowerName = file.name.toLowerCase();
    if (
      file.type.startsWith('image/') ||
      /\.(jpg|jpeg|png|webp)$/.test(lowerName)
    ) {
      await handleSheetImageFile(file);
      return;
    }

    setParsingFile(true);
    setPanelError(null);
    setSelectedFileName(file.name);
    setStudentPreview(null);
    setFacultyPreview(null);
    setScannedImagePreviewUrl(null);
    setScannedSheetSummary(null);
    setRawScannedSheet(null);
    setRawBulkRows(null);
    setAutoSavedSummary(null);

    try {
      const raw = await extractBulkImportRows(file);
      setRawBulkRows(raw);
      const parsed = validateBulkItemsWithDefaults(
        raw.items,
        raw.detectedColumns,
        importKind,
        {
          department: importDeptOverride.trim(),
          shift: importShiftOverride.trim(),
          semester: importSemesterOverride.trim(),
          section: importSectionOverride.trim(),
          batch: importBatchOverride.trim(),
          session: importSessionOverride.trim(),
        },
      );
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
          : 'ফাইলটি পড়া যায়নি। অনুগ্রহ করে CSV, Excel (.xlsx), JSON বা ছবি যাচাই করুন।';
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
    if (importKind === 'students') {
      await commitValidatedImportRows({
        targetKind: 'students',
        studentRows: studentPreview?.validRows ?? [],
        keepPreviewOnSuccess: false,
      });
      return;
    }
    await commitValidatedImportRows({
      targetKind: 'faculty',
      facultyRows: facultyPreview?.validRows ?? [],
      keepPreviewOnSuccess: false,
    });
  }

  const activePreview =
    importKind === 'students' ? studentPreview : facultyPreview;

  const hasStudentFilters =
    studentSearch.trim() !== '' ||
    studentDeptFilter !== 'All' ||
    studentShiftFilter !== 'All' ||
    studentSemesterFilter !== 'All' ||
    studentSectionFilter !== 'All';

  const hasFacultyFilters =
    facultySearch.trim() !== '' ||
    facultyDeptFilter !== 'All' ||
    facultyShiftFilter !== 'All';

  const hasImportDefaults = Boolean(
    importDeptOverride ||
      importShiftOverride ||
      importSemesterOverride ||
      importSectionOverride ||
      importBatchOverride ||
      importSessionOverride,
  );

  return (
    <div className="space-y-6">
      {/* Top Executive Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-slate-500">
            {isSuperAdmin
              ? `সুপার অ্যাডমিন · ${BSPI_INSTITUTE.fullNameBn}`
              : `ক্যাম্পাস ম্যানেজার · ${BSPI_INSTITUTE.fullNameBn}`}
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            {isSuperAdmin
              ? 'ক্যাম্পাস কন্ট্রোল সেন্টার'
              : 'ক্যাম্পাস অপারেশন প্যানেল'}
          </h1>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            শিক্ষার্থী, শিক্ষক, ছবি থেকে অটো-ইম্পোর্ট এবং অ্যাক্সেস রোল এক জায়গা থেকে সহজভাবে পরিচালনা করুন।
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openNewStudentModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>নতুন শিক্ষার্থী</span>
          </button>
          <button
            type="button"
            onClick={openNewFacultyModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-blue-700" />
            <span>নতুন শিক্ষক</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('import')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-blue-700" />
            <span>ছবি / বাল্ক ইম্পোর্ট</span>
          </button>
        </div>
      </div>

      {/* Unified Single-Elevation 4-Column Stat Strip */}
      <section
        aria-label="ক্যাম্পাস সারসংক্ষেপ"
        className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 overflow-hidden"
      >
        <button
          type="button"
          onClick={() => setSubTab('students')}
          className="text-left p-4 sm:p-5 hover:bg-slate-50/80 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">মোট শিক্ষার্থী</span>
            <Users className="w-4 h-4 text-blue-700 shrink-0" />
          </div>
          <p className="mt-1.5 text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
            {campusStudents.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            ১ম শিফট {observationStats.firstShift} · ২য় শিফট{' '}
            {observationStats.secondShift}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('faculty')}
          className="text-left p-4 sm:p-5 hover:bg-slate-50/80 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">মোট শিক্ষক</span>
            <GraduationCap className="w-4 h-4 text-blue-700 shrink-0" />
          </div>
          <p className="mt-1.5 text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
            {campusFaculty.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            অতিথি / উভয় শিফট {observationStats.guestFaculty} জন
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('routines')}
          className="text-left p-4 sm:p-5 hover:bg-slate-50/80 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">টেকনোলজি ও রুটিন</span>
            <CalendarDays className="w-4 h-4 text-blue-700 shrink-0" />
          </div>
          <p className="mt-1.5 text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
            {BSPI_DEPARTMENTS.length}টি
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            সক্রিয় ক্লাস রুটিন {routines.length}টি
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('notices')}
          className="text-left p-4 sm:p-5 hover:bg-slate-50/80 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">সক্রিয় নোটিশ</span>
            <Megaphone className="w-4 h-4 text-blue-700 shrink-0" />
          </div>
          <p className="mt-1.5 text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
            {notices.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {observationStats.urgentNotices}টি জরুরি নোটিশ
          </p>
        </button>
      </section>

      {/* Pending Teacher Approval Alert Strip (Super Admin Only) */}
      {isSuperAdmin && pendingFacultyApprovals.length > 0 && (
        <div className="p-4 rounded-xl border border-blue-200 bg-blue-50/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <UserCheck className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-xs sm:text-sm font-bold text-slate-900 tabular-nums">
                {pendingFacultyApprovals.length} জন নতুন শিক্ষক অনুমোদনের অপেক্ষায় আছেন
              </p>
              <p className="text-xs text-slate-600 mt-0.5">
                বায়োডাটা যাচাই করে শিক্ষক রোল অনুমোদন করলে তাদের প্যানেল সক্রিয় হবে।
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSubTab('roles')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>অনুমোদন প্যানেল খুলুন</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Clean Tab Navigation Bar */}
      <nav
        aria-label="অ্যাডমিন সেকশন"
        className="flex items-center gap-1 border-b border-slate-200 overflow-x-auto"
      >
        {(
          [
            { id: 'overview', label: 'ওভারভিউ', icon: Building2 },
            {
              id: 'students',
              label: `শিক্ষার্থী (${campusStudents.length})`,
              icon: Users,
            },
            {
              id: 'faculty',
              label: `শিক্ষক (${campusFaculty.length})`,
              icon: GraduationCap,
            },
            ...(isSuperAdmin
              ? [
                  {
                    id: 'roles' as const,
                    label:
                      pendingFacultyApprovals.length > 0 || pendingInvites.length > 0
                        ? `ইউজার ও রোল (${
                            pendingFacultyApprovals.length + pendingInvites.length
                          })`
                        : 'ইউজার ও রোল',
                    icon: UserCog,
                  },
                ]
              : []),
            { id: 'import', label: 'ছবি ও বাল্ক ইম্পোর্ট', icon: Upload },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 -mb-px transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'border-blue-700 text-blue-700'
                  : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="tabular-nums">{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {panelError && (
        <div className="p-3.5 rounded-xl border border-red-200 bg-red-50 text-red-800 text-xs sm:text-sm flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <span>{panelError}</span>
        </div>
      )}

      {/* TAB 1: CAMPUS OVERVIEW */}
      {subTab === 'overview' && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* 6-Technology Breakdown Table */}
          <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-slate-900">
                  ৬টি টেকনোলজি অনুযায়ী জনবল
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  সংখ্যায় ক্লিক করলে ওই টেকনোলজির তালিকা খুলবে
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubTab('import')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>ইম্পোর্ট সেন্টার</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 px-4">টেকনোলজি</th>
                    <th className="py-2.5 px-4 text-right">শিক্ষার্থী</th>
                    <th className="py-2.5 px-4 text-right">শিক্ষক</th>
                    <th className="py-2.5 px-4 text-right">রুটিন</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs sm:text-sm tabular-nums">
                  {BSPI_DEPARTMENTS.map((dept) => {
                    const row = observationStats.deptCounts.get(dept) ?? {
                      students: 0,
                      faculty: 0,
                      routines: 0,
                    };
                    return (
                      <tr key={dept} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-medium text-slate-900">
                          {dept}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setStudentDeptFilter(dept);
                              setStudentShiftFilter('All');
                              setStudentSemesterFilter('All');
                              setStudentSectionFilter('All');
                              setSubTab('students');
                            }}
                            className="font-semibold text-blue-700 hover:underline cursor-pointer"
                          >
                            {row.students} জন
                          </button>
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setFacultyDeptFilter(dept);
                              setFacultyShiftFilter('All');
                              setSubTab('faculty');
                            }}
                            className="font-semibold text-slate-700 hover:text-blue-700 hover:underline cursor-pointer"
                          >
                            {row.faculty} জন
                          </button>
                        </td>
                        <td className="py-2.5 px-4 text-right text-slate-600">
                          {row.routines}টি
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Right Column: Semester Breakdown + Quick Links */}
          <div className="lg:col-span-5 space-y-5">
            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900">
                  সেমিস্টারভিত্তিক শিক্ষার্থী
                </h2>
                <span className="text-xs text-slate-500 tabular-nums">
                  ১ম – ৮ম
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
                {SEMESTERS.map((sem) => (
                  <button
                    key={sem}
                    type="button"
                    onClick={() => {
                      setStudentDeptFilter('All');
                      setStudentShiftFilter('All');
                      setStudentSemesterFilter(sem);
                      setStudentSectionFilter('All');
                      setSubTab('students');
                    }}
                    className="px-3 py-2 rounded-lg border border-slate-200 hover:border-blue-300 hover:bg-blue-50/50 flex items-center justify-between transition-colors cursor-pointer"
                  >
                    <span className="text-slate-700 font-medium">
                      {SEMESTER_BN[sem]}
                    </span>
                    <span className="font-mono font-bold text-slate-900">
                      {observationStats.semesterCounts.get(sem) ?? 0}
                    </span>
                  </button>
                ))}
              </div>
            </section>

            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900">
                  দ্রুত মডিউল নেভিগেশন
                </h2>
                {isSuperAdmin && (
                  <button
                    type="button"
                    onClick={() => setSubTab('roles')}
                    className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                  >
                    রোল সেটিংস
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => onNavigate('notices')}
                  className="p-3 rounded-lg border border-slate-200 hover:border-blue-300 hover:bg-slate-50 flex items-center gap-2 text-slate-800 cursor-pointer"
                >
                  <Megaphone className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                  <span>নোটিশ বোর্ড</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('routines')}
                  className="p-3 rounded-lg border border-slate-200 hover:border-blue-300 hover:bg-slate-50 flex items-center gap-2 text-slate-800 cursor-pointer"
                >
                  <CalendarDays className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                  <span>ক্লাস রুটিন</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('student-directory')}
                  className="p-3 rounded-lg border border-slate-200 hover:border-blue-300 hover:bg-slate-50 flex items-center gap-2 text-slate-800 cursor-pointer"
                >
                  <Users className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                  <span>শিক্ষার্থী ডিরেক্টরি</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('lost-found')}
                  className="p-3 rounded-lg border border-slate-200 hover:border-blue-300 hover:bg-slate-50 flex items-center gap-2 text-slate-800 cursor-pointer"
                >
                  <PackageSearch className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                  <span>হারানো ও পাওয়া</span>
                </button>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* TAB 2: STUDENT MANAGEMENT */}
      {subTab === 'students' && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 tabular-nums">
                  শিক্ষার্থী তালিকা ({filteredStudentRecords.length} /{' '}
                  {campusStudents.length})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  রোল, টেকনোলজি, শিফট, সেমিস্টার বা সেকশন অনুযায়ী খুঁজুন এবং সরাসরি এডিট করুন।
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setSubTab('import')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-blue-700" />
                  <span>ছবি/বাল্ক ইম্পোর্ট</span>
                </button>
                <button
                  type="button"
                  onClick={openNewStudentModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>+ নতুন শিক্ষার্থী</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
              <div className="relative lg:col-span-4">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder="নাম, বোর্ড রোল, রেজি. বা সেশন..."
                  className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                />
              </div>

              <select
                aria-label="টেকনোলজি ফিল্টার"
                value={studentDeptFilter}
                onChange={(e) => setStudentDeptFilter(e.target.value)}
                className="lg:col-span-3 px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
              >
                <option value="All">সব টেকনোলজি (৬টি)</option>
                {BSPI_DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>

              <select
                aria-label="শিফট ফিল্টার"
                value={studentShiftFilter}
                onChange={(e) => setStudentShiftFilter(e.target.value)}
                className="lg:col-span-2 px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
              >
                <option value="All">সব শিফট</option>
                {SHIFTS.map((s) => (
                  <option key={s} value={s}>
                    {SHIFT_BN[s] ?? s}
                  </option>
                ))}
              </select>

              <select
                aria-label="সেমিস্টার ফিল্টার"
                value={studentSemesterFilter}
                onChange={(e) => setStudentSemesterFilter(e.target.value)}
                className="lg:col-span-2 px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
              >
                <option value="All">সব সেমিস্টার</option>
                {SEMESTERS.map((sem) => (
                  <option key={sem} value={sem}>
                    {SEMESTER_BN[sem]}
                  </option>
                ))}
              </select>

              <select
                aria-label="সেকশন ফিল্টার"
                value={studentSectionFilter}
                onChange={(e) => setStudentSectionFilter(e.target.value)}
                className="lg:col-span-1 px-2.5 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
              >
                <option value="All">সেকশন</option>
                {studentSectionOptions.map((sec) => (
                  <option key={sec} value={sec}>
                    {sec}
                  </option>
                ))}
              </select>
            </div>

            {hasStudentFilters && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setStudentSearch('');
                    setStudentDeptFilter('All');
                    setStudentShiftFilter('All');
                    setStudentSemesterFilter('All');
                    setStudentSectionFilter('All');
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>ফিল্টার রিসেট করুন</span>
                </button>
              </div>
            )}
          </div>

          {filteredStudentRecords.length === 0 ? (
            <div className="p-12 text-center space-y-2.5">
              <Users className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-semibold text-slate-800">
                কোনো শিক্ষার্থীর তথ্য পাওয়া যায়নি
              </p>
              <p className="text-xs text-slate-500">
                অন্য টেকনোলজি, শিফট বা সেমিস্টার বেছে দেখুন অথবা নতুন শিক্ষার্থী যুক্ত করুন।
              </p>
              <button
                type="button"
                onClick={openNewStudentModal}
                className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>নতুন শিক্ষার্থী যুক্ত করুন</span>
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto max-h-[580px]">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 px-4">রোল</th>
                    <th className="py-2.5 px-4">শিক্ষার্থীর নাম</th>
                    <th className="py-2.5 px-4">টেকনোলজি</th>
                    <th className="py-2.5 px-4">শিফট ও সেমিস্টার</th>
                    <th className="py-2.5 px-4">সেকশন · সেশন</th>
                    <th className="py-2.5 px-4 text-right">অ্যাকশন</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {filteredStudentRecords.slice(0, 240).map((s) => {
                    const delKey = `student:${s.id}`;
                    const confirming = confirmDeleteKey === delKey;
                    const batchSession = [
                      s.section ? `সেকশন ${s.section}` : '',
                      s.session || s.batch || '',
                    ]
                      .filter(Boolean)
                      .join(' · ');
                    return (
                      <tr key={s.id} className="hover:bg-slate-50/80">
                        <td className="py-2.5 px-4 font-mono font-bold text-blue-800 tabular-nums whitespace-nowrap">
                          {s.roll_number}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-slate-900">
                          <div className="flex items-center gap-2.5">
                            <AvatarBadge
                              name={s.full_name}
                              photoUrl={s.photo_url}
                              size="sm"
                            />
                            <span className="font-semibold text-slate-900 truncate max-w-[200px]">
                              {s.full_name}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-4 text-slate-700">
                          {s.department}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap tabular-nums">
                          {SHIFT_BN[s.shift] ?? s.shift} ·{' '}
                          {SEMESTER_BN[s.semester] ?? s.semester}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap tabular-nums">
                          {batchSession || '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {onSelectBioTarget && (
                              <button
                                type="button"
                                onClick={() =>
                                  onSelectBioTarget({
                                    kind: 'student',
                                    record: s,
                                  })
                                }
                                className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:text-blue-700 hover:border-blue-200 cursor-pointer"
                                aria-label="বায়োডাটা দেখুন"
                                title="বায়োডাটা দেখুন"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setEditingStudent(s);
                                setStudentEditorOpen(true);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 text-slate-700 font-semibold hover:text-blue-700 hover:border-blue-200 hover:bg-blue-50/60 cursor-pointer"
                              aria-label="সম্পাদনা"
                              title="তথ্য এডিট করুন"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>এডিট</span>
                            </button>
                            {confirming ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={deletingRecordId === s.id}
                                  onClick={() =>
                                    void handleDeleteRecord(
                                      'students',
                                      s.id,
                                      s.full_name,
                                    )
                                  }
                                  className="px-2 py-1 rounded-md bg-red-600 text-white text-[11px] font-semibold hover:bg-red-700 cursor-pointer disabled:opacity-50"
                                >
                                  নিশ্চিত?
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteKey(null)}
                                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                                  aria-label="বাতিল"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteKey(delKey)}
                                disabled={deletingRecordId === s.id}
                                className="p-1.5 rounded-md border border-slate-200 text-slate-500 hover:text-red-700 hover:border-red-200 cursor-pointer disabled:opacity-50"
                                aria-label="মুছুন"
                                title="ডিলিট করুন"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* TAB 3: FACULTY MANAGEMENT */}
      {subTab === 'faculty' && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 tabular-nums">
                  শিক্ষক ও অতিথি শিক্ষক ({filteredFacultyRecords.length} /{' '}
                  {campusFaculty.length})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  নতুন শিক্ষক যোগ করুন, ডিপার্টমেন্ট বা শিফট পরিবর্তন করুন এবং বায়োডাটা আপডেট রাখুন।
                </p>
              </div>
              <button
                type="button"
                onClick={openNewFacultyModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>+ নতুন শিক্ষক যোগ করুন</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
              <div className="relative lg:col-span-5">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={facultySearch}
                  onChange={(e) => setFacultySearch(e.target.value)}
                  placeholder="শিক্ষকের নাম, পদবি, বিষয় বা ফোন..."
                  className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>

              <select
                aria-label="শিক্ষকের টেকনোলজি ফিল্টার"
                value={facultyDeptFilter}
                onChange={(e) => setFacultyDeptFilter(e.target.value)}
                className="lg:col-span-4 px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
              >
                <option value="All">সব টেকনোলজি (৬টি)</option>
                {BSPI_DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>

              <select
                aria-label="শিক্ষকের শিফট ফিল্টার"
                value={facultyShiftFilter}
                onChange={(e) => setFacultyShiftFilter(e.target.value)}
                className="lg:col-span-3 px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
              >
                <option value="All">সব শিফট</option>
                {FACULTY_SHIFTS.map((s) => (
                  <option key={s} value={s}>
                    {SHIFT_BN[s] ?? s}
                  </option>
                ))}
              </select>
            </div>

            {hasFacultyFilters && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setFacultySearch('');
                    setFacultyDeptFilter('All');
                    setFacultyShiftFilter('All');
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>ফিল্টার রিসেট করুন</span>
                </button>
              </div>
            )}
          </div>

          {filteredFacultyRecords.length === 0 ? (
            <div className="p-12 text-center space-y-2.5">
              <GraduationCap className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-semibold text-slate-800">
                কোনো শিক্ষকের তথ্য পাওয়া যায়নি
              </p>
              <p className="text-xs text-slate-500">
                ফিল্টার পরিবর্তন করে দেখুন অথবা নতুন শিক্ষক যুক্ত করুন।
              </p>
              <button
                type="button"
                onClick={openNewFacultyModal}
                className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>নতুন শিক্ষক যোগ করুন</span>
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto max-h-[580px]">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 px-4">শিক্ষক ও পদবি</th>
                    <th className="py-2.5 px-4">টেকনোলজি</th>
                    <th className="py-2.5 px-4">শিফট</th>
                    <th className="py-2.5 px-4">যোগাযোগ</th>
                    <th className="py-2.5 px-4 text-right">অ্যাকশন</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {filteredFacultyRecords.map((f) => {
                    const delKey = `faculty:${f.id}`;
                    const confirming = confirmDeleteKey === delKey;
                    return (
                      <tr key={f.id} className="hover:bg-slate-50/80">
                        <td className="py-2.5 px-4">
                          <div className="flex items-center gap-2.5">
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
                                {f.verification_status === 'pending'
                                  ? ' · অনুমোদন অপেক্ষমাণ'
                                  : ''}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-4 text-slate-700">
                          {f.department}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                          {SHIFT_BN[f.shift] ?? f.shift}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-slate-600 tabular-nums">
                          {f.contact_phone || f.contact_email || '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {isSuperAdmin && f.verification_status === 'pending' && (
                              <button
                                type="button"
                                disabled={updatingRoleFor === f.id}
                                onClick={() => void handleApprovePendingTeacher(f)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-700 text-white text-[11px] font-semibold hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                                title="শিক্ষক হিসেবে অনুমোদন করুন"
                              >
                                <UserCheck className="w-3 h-3" />
                                <span>অনুমোদন</span>
                              </button>
                            )}
                            {onSelectBioTarget && (
                              <button
                                type="button"
                                onClick={() =>
                                  onSelectBioTarget({
                                    kind: 'faculty',
                                    record: f,
                                  })
                                }
                                className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:text-blue-700 hover:border-blue-200 cursor-pointer"
                                aria-label="বায়োডাটা দেখুন"
                                title="বায়োডাটা দেখুন"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setEditingFaculty(f);
                                setFacultyEditorOpen(true);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 text-slate-700 font-semibold hover:text-blue-700 hover:border-blue-200 hover:bg-blue-50/60 cursor-pointer"
                              aria-label="সম্পাদনা"
                              title="তথ্য এডিট করুন"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>এডিট</span>
                            </button>
                            {confirming ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={deletingRecordId === f.id}
                                  onClick={() =>
                                    void handleDeleteRecord(
                                      'faculty',
                                      f.id,
                                      f.full_name,
                                    )
                                  }
                                  className="px-2 py-1 rounded-md bg-red-600 text-white text-[11px] font-semibold hover:bg-red-700 cursor-pointer disabled:opacity-50"
                                >
                                  নিশ্চিত?
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteKey(null)}
                                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                                  aria-label="বাতিল"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteKey(delKey)}
                                disabled={deletingRecordId === f.id}
                                className="p-1.5 rounded-md border border-slate-200 text-slate-500 hover:text-red-700 hover:border-red-200 cursor-pointer disabled:opacity-50"
                                aria-label="মুছুন"
                                title="ডিলিট করুন"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* TAB 4: USER & ROLE CONTROL (SUPER ADMIN ONLY) */}
      {isSuperAdmin && subTab === 'roles' && (
        <div className="space-y-6">
          {/* Pending Teacher Verification Approvals */}
          {pendingFacultyApprovals.length > 0 && (
            <section className="bg-white border border-blue-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-blue-200 bg-blue-50/70">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-blue-700 shrink-0" />
                  <span className="tabular-nums">
                    নতুন শিক্ষক নিবন্ধন অনুমোদন ({pendingFacultyApprovals.length})
                  </span>
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  অনুমোদন করলে তাদের শিক্ষক প্যানেল চালু হবে।
                </p>
              </div>
              <div className="divide-y divide-slate-200">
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

          {/* Assign Role by Email / Invite Form */}
          <form
            onSubmit={handleManualRoleSubmit}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0" />
                <span>ইমেইল দিয়ে নতুন রোল বা অ্যাক্সেস প্রদান</span>
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                নিবন্ধিত ইউজার অথবা ভবিষ্যতে সাইন-আপ করবেন এমন ব্যক্তির ইমেইলে রোল নির্ধারণ করুন।
              </p>
            </div>

            <div className="grid sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-5">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ইমেইল অথবা Firebase UID
                </label>
                <input
                  type="text"
                  required
                  value={roleTargetInput}
                  onChange={(e) => setRoleTargetInput(e.target.value)}
                  placeholder="example@gmail.com"
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  নির্ধারিত রোল
                </label>
                <select
                  aria-label="নির্ধারিত রোল"
                  value={roleTargetValue}
                  onChange={(e) => setRoleTargetValue(e.target.value as UserRole)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="manager">ক্যাম্পাস ম্যানেজার (Manager)</option>
                  <option value="teacher">শিক্ষক (Teacher)</option>
                  <option value="admin">সুপার অ্যাডমিন (Admin)</option>
                  <option value="student">শিক্ষার্থী (Student)</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  টেকনোলজি
                </label>
                <select
                  aria-label="ডিপার্টমেন্ট"
                  value={roleDeptValue}
                  onChange={(e) =>
                    setRoleDeptValue(e.target.value as BspiDepartmentName)
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {BSPI_DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={updatingRoleFor !== null}
                  className="w-full px-4 py-2 rounded-lg bg-blue-700 text-white text-xs sm:text-sm font-semibold hover:bg-blue-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  {updatingRoleFor ? 'প্রসেস হচ্ছে...' : 'অ্যাক্সেস দিন'}
                </button>
              </div>
            </div>
          </form>

          {/* Pending Pre-Signup Role Invites */}
          {pendingInvites.length > 0 && (
            <section className="bg-white border border-amber-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3.5 border-b border-amber-200 bg-amber-50/70 flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-700 shrink-0" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900 tabular-nums">
                    অপেক্ষমাণ রোল আমন্ত্রণ ({pendingInvites.length})
                  </h3>
                  <p className="text-xs text-slate-600">
                    প্রথম ভেরিফায়েড সাইন-ইনের সাথে সাথেই এই রোল স্বয়ংক্রিয়ভাবে সক্রিয় হবে।
                  </p>
                </div>
              </div>
              <div className="divide-y divide-slate-200">
                {pendingInvites.map((invite) => (
                  <div
                    key={invite.id}
                    className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-mono font-semibold text-slate-900 truncate">
                        {invite.email}
                      </p>
                      <p className="text-slate-600 mt-0.5">
                        নির্ধারিত রোল:{' '}
                        <span className="font-semibold text-blue-800">
                          {ROLE_BN[invite.role]}
                        </span>{' '}
                        · {invite.department}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={revokingInviteId === invite.id}
                      onClick={() => void handleRevokePendingInvite(invite)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 bg-white text-red-700 font-semibold hover:bg-red-50 disabled:opacity-50 cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>
                        {revokingInviteId === invite.id
                          ? 'বাতিল হচ্ছে...'
                          : 'বাতিল করুন'}
                      </span>
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Registered Users Role Control Table */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 tabular-nums">
                    নিবন্ধিত ব্যবহারকারী ও রোল ({filteredDirectoryProfiles.length})
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    নিজের এবং মূল বুটস্ট্র্যাপড অ্যাডমিনের ({BOOTSTRAPPED_ADMIN_EMAIL}) রোল পরিবর্তন সুরক্ষিত।
                  </p>
                </div>

                <div className="relative sm:w-64">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={roleSearch}
                    onChange={(e) => setRoleSearch(e.target.value)}
                    placeholder="নাম, ইমেইল বা ডিপার্টমেন্ট..."
                    className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: `সব (${directoryProfiles.length})` },
                    {
                      id: 'admin',
                      label: `অ্যাডমিন (${observationStats.roleCounts.admin})`,
                    },
                    {
                      id: 'manager',
                      label: `ম্যানেজার (${observationStats.roleCounts.manager})`,
                    },
                    {
                      id: 'teacher',
                      label: `শিক্ষক (${observationStats.roleCounts.teacher})`,
                    },
                    {
                      id: 'student',
                      label: `শিক্ষার্থী (${observationStats.roleCounts.student})`,
                    },
                  ] as const
                ).map((ft) => (
                  <button
                    key={ft.id}
                    type="button"
                    onClick={() => setRoleFilterTab(ft.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                      roleFilterTab === ft.id
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {ft.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredDirectoryProfiles.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                এই ফিল্টারে কোনো নিবন্ধিত ব্যবহারকারী পাওয়া যায়নি।
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[520px]">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-2.5 px-4">ব্যবহারকারী ও ইমেইল</th>
                      <th className="py-2.5 px-4">টেকনোলজি ও শিফট</th>
                      <th className="py-2.5 px-4">বর্তমান রোল</th>
                      <th className="py-2.5 px-4 text-right">রোল পরিবর্তন</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs">
                    {filteredDirectoryProfiles.map((member) => {
                      const isSelf = member.uid === profile.uid;
                      const isBootAdmin =
                        member.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;
                      const locked = isSelf || isBootAdmin;
                      const selectedRole =
                        rowSelectedRoles[member.uid] ?? member.role;
                      const isBusy = updatingRoleFor === member.uid;

                      return (
                        <tr key={member.uid} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4">
                            <p className="font-semibold text-slate-900">
                              {member.full_name}
                              {isSelf ? ' (আপনি)' : ''}
                            </p>
                            <p className="font-mono text-[11px] text-slate-500 mt-0.5">
                              {member.email}
                            </p>
                          </td>
                          <td className="py-3 px-4 text-slate-600">
                            <span>{member.department}</span>
                            {member.shift && (
                              <span className="text-slate-400">
                                {' '}
                                · {SHIFT_BN[member.shift] ?? member.shift}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 font-semibold text-slate-800 whitespace-nowrap">
                            {ROLE_BN[member.role]}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {locked ? (
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-800">
                                <Lock className="w-3.5 h-3.5 shrink-0" />
                                <span>সুরক্ষিত অ্যাকাউন্ট</span>
                              </span>
                            ) : (
                              <div className="inline-flex items-center gap-2">
                                <select
                                  aria-label={`${member.full_name} রোল`}
                                  value={selectedRole}
                                  disabled={locked || isBusy}
                                  onChange={(e) =>
                                    setRowSelectedRoles((prev) => ({
                                      ...prev,
                                      [member.uid]: e.target.value as UserRole,
                                    }))
                                  }
                                  className="px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white"
                                >
                                  <option value="student">
                                    শিক্ষার্থী (Student)
                                  </option>
                                  <option value="teacher">
                                    শিক্ষক (Teacher)
                                  </option>
                                  <option value="manager">
                                    ম্যানেজার (Manager)
                                  </option>
                                  <option value="admin">
                                    অ্যাডমিন (Admin)
                                  </option>
                                </select>
                                <button
                                  type="button"
                                  disabled={
                                    locked || isBusy || selectedRole === member.role
                                  }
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
                                  {isBusy ? 'আপডেট হচ্ছে...' : 'রোল সেভ'}
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 5: IMAGE & BULK IMPORT STUDIO */}
      {subTab === 'import' && (
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-6">
            {/* Step 1 Header & Type Toggle */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <FileSpreadsheet className="w-5 h-5 text-blue-700 shrink-0" />
                  <span>ছবি স্ক্যান ও বাল্ক ইম্পোর্ট স্টুডিও</span>
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 mt-1">
                  রোল শিটের ছবি বা CSV/Excel ফাইল দিন—পাশাপাশি নিচ থেকে শিফট, সেকশন, সেমিস্টার বা সেশন আগে থেকেই বা স্ক্যানের পর সহজেই সেট করুন।
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="inline-flex p-1 bg-slate-100 rounded-lg border border-slate-200">
                  <button
                    type="button"
                    onClick={() => {
                      setImportKind('students');
                      clearImportState(false);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                      importKind === 'students'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5 text-blue-700" />
                    <span>শিক্ষার্থী</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setImportKind('faculty');
                      clearImportState(false);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                      importKind === 'faculty'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <UserCheck className="w-3.5 h-3.5 text-blue-700" />
                    <span>শিক্ষক</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => handleDownloadSampleCsv(importKind)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-blue-700" />
                  <span>নমুনা CSV</span>
                </button>
              </div>
            </div>

            {/* Step 2: Dedicated Shift / Section / Semester / Session Controls (Pre & Post Upload) */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                    শিফট, সেকশন ও সেমিস্টার তথ্য (ছবি বা ফাইল দেওয়ার আগে/পরে সেট করুন)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    খালি রাখলে ছবি বা ফাইল থেকে স্বয়ংক্রিয়ভাবে নেওয়া হবে; এখানে কিছু নির্বাচন করলে সেটি সব সারিতে যুক্ত হবে।
                  </p>
                </div>
                {hasImportDefaults && (
                  <button
                    type="button"
                    onClick={clearImportDefaults}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>স্বয়ংক্রিয় মোডে ফেরান</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
                <div className="lg:col-span-2">
                  <label
                    htmlFor="imp-dept"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    টেকনোলজি / ডিপার্টমেন্ট
                  </label>
                  <select
                    id="imp-dept"
                    value={importDeptOverride}
                    onChange={(e) =>
                      handleImportOverrideChange({ department: e.target.value })
                    }
                    className="w-full px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                  >
                    <option value="">ছবি/ফাইল থেকে স্বয়ংক্রিয়</option>
                    {BSPI_DEPARTMENTS.map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="imp-shift"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    শিফট
                  </label>
                  <select
                    id="imp-shift"
                    value={importShiftOverride}
                    onChange={(e) =>
                      handleImportOverrideChange({ shift: e.target.value })
                    }
                    className="w-full px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                  >
                    <option value="">স্বয়ংক্রিয়</option>
                    {(importKind === 'faculty' ? FACULTY_SHIFTS : SHIFTS).map(
                      (sh) => (
                        <option key={sh} value={sh}>
                          {SHIFT_BN[sh] ?? sh}
                        </option>
                      ),
                    )}
                  </select>
                </div>

                {importKind === 'students' && (
                  <>
                    <div>
                      <label
                        htmlFor="imp-semester"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        সেমিস্টার
                      </label>
                      <select
                        id="imp-semester"
                        value={importSemesterOverride}
                        onChange={(e) =>
                          handleImportOverrideChange({ semester: e.target.value })
                        }
                        className={`w-full px-3 py-2 text-xs font-medium border rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700 ${
                          !importSemesterOverride &&
                          (studentPreview?.invalidRows.length ?? 0) > 0
                            ? 'border-amber-500 ring-1 ring-amber-400'
                            : 'border-slate-300'
                        }`}
                      >
                        <option value="">স্বয়ংক্রিয় / নির্বাচন</option>
                        {SEMESTERS.map((sem) => (
                          <option key={sem} value={sem}>
                            {SEMESTER_BN[sem] ?? sem}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="imp-section"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        সেকশন (ঐচ্ছিক)
                      </label>
                      <input
                        id="imp-section"
                        type="text"
                        list="import-section-list"
                        maxLength={20}
                        value={importSectionOverride}
                        onChange={(e) =>
                          handleImportOverrideChange({ section: e.target.value })
                        }
                        placeholder="যেমন: A / B"
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                      />
                      <datalist id="import-section-list">
                        <option value="A" />
                        <option value="B" />
                        <option value="C" />
                        <option value="D" />
                      </datalist>
                    </div>

                    <div>
                      <label
                        htmlFor="imp-session"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        সেশন / ব্যাচ
                      </label>
                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          id="imp-session"
                          type="text"
                          maxLength={30}
                          value={importSessionOverride}
                          onChange={(e) =>
                            handleImportOverrideChange({ session: e.target.value })
                          }
                          placeholder="2023-24"
                          aria-label="সেশন"
                          className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                        />
                        <input
                          type="text"
                          maxLength={30}
                          value={importBatchOverride}
                          onChange={(e) =>
                            handleImportOverrideChange({ batch: e.target.value })
                          }
                          placeholder="ব্যাচ"
                          aria-label="ব্যাচ"
                          className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                        />
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Step 3: File & Image Drop / Upload Box */}
            <div className="border-2 border-dashed border-slate-300 rounded-xl p-6 text-center bg-slate-50/70 space-y-3.5">
              <div className="flex items-center justify-center gap-2 text-blue-700">
                <ImageIcon className="w-6 h-6" />
                <Upload className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  {selectedFileName
                    ? `নির্বাচিত ফাইল: ${selectedFileName}`
                    : 'রোল শিট / শিক্ষক তালিকার ছবি অথবা .csv, .xlsx, .json ফাইল দিন'}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  শুধুমাত্র BSPI-এর ৬টি আসল টেকনোলজি গ্রহণ করা হবে। একই রোল আগে থাকলে নতুন তথ্যে আপডেট হবে।
                </p>
              </div>

              <label className="inline-flex items-center justify-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoSaveScannedImage}
                  onChange={(e) => setAutoSaveScannedImage(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                />
                <span>ছবি আপলোড করলেই সাথে সাথে ডাটাবেসে অটো-সেভ করুন</span>
              </label>

              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 cursor-pointer shadow-xs">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {scanningImage
                      ? 'ছবি পড়া ও সেভ হচ্ছে...'
                      : 'ছবি থেকে স্ক্যান ও সেভ (AI)'}
                  </span>
                  <input
                    ref={imageInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => {
                      const imgFile = e.target.files?.[0];
                      if (imgFile) {
                        void handleSheetImageFile(imgFile);
                      }
                    }}
                    className="sr-only"
                    disabled={scanningImage || parsingFile || importingBatch}
                  />
                </label>

                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-blue-700" />
                  <span>
                    {parsingFile ? 'ফাইল পড়া হচ্ছে...' : 'CSV / Excel / JSON আপলোড'}
                  </span>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,.xlsx,.json,image/jpeg,image/png,image/webp,text/csv,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                    onChange={(e) => void handleFileSelect(e)}
                    className="sr-only"
                    disabled={scanningImage || parsingFile || importingBatch}
                  />
                </label>

                {selectedFileName && (
                  <button
                    type="button"
                    onClick={() => clearImportState(false)}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>প্রিভিউ পরিষ্কার করুন</span>
                  </button>
                )}
              </div>
            </div>

            {scannedImagePreviewUrl && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 flex flex-col sm:flex-row sm:items-center gap-4">
                <img
                  src={scannedImagePreviewUrl}
                  alt="স্ক্যান করা শিটের প্রিভিউ"
                  className="w-20 h-24 object-cover rounded-lg border border-slate-200 bg-white shrink-0"
                />
                <div className="space-y-1 min-w-0">
                  <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                    <span>
                      {scanningImage
                        ? 'AI দিয়ে শিটের তথ্য বিশ্লেষণ করা হচ্ছে...'
                        : 'ছবি বিশ্লেষণ সম্পন্ন'}
                    </span>
                  </p>
                  {scannedSheetSummary && (
                    <p className="text-xs text-slate-600">{scannedSheetSummary}</p>
                  )}
                  {autoSavedSummary && (
                    <p className="text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        ডাটাবেসে অটো-সেভ সম্পন্ন:{' '}
                        {autoSavedSummary.created > 0
                          ? `${autoSavedSummary.created}টি নতুন`
                          : ''}
                        {autoSavedSummary.created > 0 && autoSavedSummary.updated > 0
                          ? ' ও '
                          : ''}
                        {autoSavedSummary.updated > 0
                          ? `${autoSavedSummary.updated}টি আপডেট`
                          : ''}
                      </span>
                    </p>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* Preview Section */}
          {activePreview && (
            <section className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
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

                {autoSavedSummary ? (
                  <div className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                    <span>ডাটাবেসে সংরক্ষিত হয়েছে</span>
                  </div>
                ) : (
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
                )}
              </div>

              {activePreview.invalidRows.length > 0 && (
                <div className="bg-amber-50/80 border border-amber-200 rounded-xl overflow-hidden">
                  <div className="px-5 py-3 border-b border-amber-200 flex items-center gap-2 text-xs font-bold text-amber-900">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>
                      নিচের সারিগুলোতে কিছু তথ্য অনুপস্থিত/ত্রুটিপূর্ণ (ওপরের শিফট/সেমিস্টার/ডিপার্টমেন্ট অপশন থেকে ঠিক করলে এগুলোও সেভ হবে):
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

              {activePreview.validRows.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900">
                      {autoSavedSummary
                        ? 'ডাটাবেসে সেভ হওয়া তথ্যের তালিকা'
                        : 'ইম্পোর্টের জন্য প্রস্তুত প্রিভিউ টেবিল'}
                    </h3>
                    <span className="text-xs text-slate-500 tabular-nums">
                      প্রথম {Math.min(100, activePreview.validRows.length)}টি দেখানো হচ্ছে
                    </span>
                  </div>

                  {importKind === 'students' && studentPreview ? (
                    <div className="overflow-x-auto max-h-96">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                            <th className="py-2.5 px-4">সারি</th>
                            <th className="py-2.5 px-4">নাম</th>
                            <th className="py-2.5 px-4">রোল</th>
                            <th className="py-2.5 px-4">রেজিস্ট্রেশন</th>
                            <th className="py-2.5 px-4">টেকনোলজি</th>
                            <th className="py-2.5 px-4">শিফট</th>
                            <th className="py-2.5 px-4">সেমিস্টার</th>
                            <th className="py-2.5 px-4">সেকশন · সেশন</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 text-xs">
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
                              <td className="py-2 px-4 font-mono text-slate-600 tabular-nums">
                                {[
                                  row.section ? `সেকশন ${row.section}` : '',
                                  row.session || row.batch || '',
                                ]
                                  .filter(Boolean)
                                  .join(' · ') || '—'}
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
                          <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                            <th className="py-2.5 px-4">সারি</th>
                            <th className="py-2.5 px-4">শিক্ষকের নাম</th>
                            <th className="py-2.5 px-4">পদবি</th>
                            <th className="py-2.5 px-4">টেকনোলজি</th>
                            <th className="py-2.5 px-4">শিফট</th>
                            <th className="py-2.5 px-4">ফোন</th>
                            <th className="py-2.5 px-4">ইমেইল</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 text-xs">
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

      {/* Clean Modal Editors for Student & Faculty */}
      <StudentEditorModal
        open={studentEditorOpen}
        actorUid={profile.uid}
        student={editingStudent}
        defaults={studentEditorDefaults}
        canDelete
        onClose={() => {
          setStudentEditorOpen(false);
          setEditingStudent(null);
        }}
      />

      <FacultyEditorModal
        open={facultyEditorOpen}
        actorUid={profile.uid}
        faculty={editingFaculty}
        defaults={facultyEditorDefaults}
        onClose={() => {
          setFacultyEditorOpen(false);
          setEditingFaculty(null);
        }}
      />
    </div>
  );
}
