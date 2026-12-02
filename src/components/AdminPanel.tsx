import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Building2,
  CalendarDays,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eye,
  FileSpreadsheet,
  GraduationCap,
  History,
  Image as ImageIcon,
  Lock,
  Megaphone,
  MessageSquareWarning,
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
  UserX,
  Users,
  X,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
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
  manageUserAccount,
  type ExtractedFacultyItem,
  type ExtractedSheetResponse,
} from '../lib/api';
import {
  buildSampleCsv,
  detectFacultyImportDuplicates,
  detectStudentImportDuplicates,
  extractBulkImportRows,
  validateBulkItemsWithDefaults,
  validateFacultyImportRecords,
  validateStudentImportRecords,
  type BulkImportDefaults,
  type DuplicateDetectionResult,
  type ExtractedRawBulkRows,
  type ImportEntityKind,
  type ParsedImportResult,
  type ValidatedFacultyImportRow,
  type ValidatedStudentImportRow,
} from '../lib/bspiImport';
import { logAdminAuditEvent } from '../lib/auditLog';
import {
  cropPortraitBoxToProfilePhoto,
  prepareSheetScanImage,
} from '../lib/imageUtils';
import {
  type AppLanguage,
  localizeDepartment,
  localizeRole,
  localizeSemester,
  localizeShift,
  useLanguage,
} from '../lib/i18n';
import {
  deleteStudentDirectoryRecord,
  fetchStudentPrivateInfo,
  upsertStudentDirectoryRecord,
} from '../lib/studentDirectory';
import { BSPI_INSTITUTE } from '../data/bspi';
import {
  isValidComplaintCategory,
  normalizeComplaintStatus,
} from '../lib/complaints';
import {
  BSPI_DEPARTMENTS,
  COMPLAINT_CATEGORIES,
  FACULTY_SHIFTS,
  SEMESTERS,
  SHIFTS,
  type ActiveTab,
  type AuditLogAction,
  type AuditLogEntry,
  type BspiDepartmentName,
  type CampusFacultyRecord,
  type CampusStudentRecord,
  type ClassRoutine,
  type ComplaintRecord,
  type FacultyShiftType,
  type Notice,
  type PendingRoleInvite,
  type SemesterType,
  type ShiftType,
  type UserProfile,
  type UserRole,
} from '../types';
import { AdminComplaintsTab } from './AdminComplaintsTab';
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

const VALID_AUDIT_ACTIONS: readonly AuditLogAction[] = [
  'role_change',
  'user_disable',
  'user_enable',
  'user_delete',
  'bulk_import_students',
  'bulk_import_faculty',
  'record_delete',
  'pending_invite_create',
  'invite_revoke',
  'teacher_approve',
  'complaint_status_update',
];

function formatAuditActionLabel(action: AuditLogAction, lang: AppLanguage): string {
  switch (action) {
    case 'role_change':
      return lang === 'bn' ? 'রোল পরিবর্তন' : 'Role Changed';
    case 'user_disable':
      return lang === 'bn' ? 'ইউজার নিষ্ক্রিয়' : 'User Disabled';
    case 'user_enable':
      return lang === 'bn' ? 'ইউজার পুনরায় চালু' : 'User Restored';
    case 'user_delete':
      return lang === 'bn' ? 'ইউজার ডিলিট' : 'User Deleted';
    case 'bulk_import_students':
      return lang === 'bn' ? 'শিক্ষার্থী বাল্ক/ছবি ইম্পোর্ট' : 'Students Bulk Import';
    case 'bulk_import_faculty':
      return lang === 'bn' ? 'শিক্ষক বাল্ক/ছবি ইম্পোর্ট' : 'Faculty Bulk Import';
    case 'record_delete':
      return lang === 'bn' ? 'ডিরেক্টরি রেকর্ড ডিলিট' : 'Directory Record Deleted';
    case 'pending_invite_create':
      return lang === 'bn' ? 'রোল আমন্ত্রণ তৈরি' : 'Role Invite Created';
    case 'invite_revoke':
      return lang === 'bn' ? 'রোল আমন্ত্রণ বাতিল' : 'Role Invite Revoked';
    case 'teacher_approve':
      return lang === 'bn' ? 'শিক্ষক অনুমোদন' : 'Teacher Approved';
    case 'complaint_status_update':
      return lang === 'bn' ? 'অভিযোগ অবস্থা আপডেট' : 'Complaint Status Updated';
    default:
      return action;
  }
}

function formatAuditTimestamp(iso: string, lang: AppLanguage): string {
  try {
    return new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-US', {
      timeZone: 'Asia/Dhaka',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 16);
  }
}

function pickEditableText(
  record: Record<string, unknown>,
  keys: readonly string[],
): string {
  for (const k of keys) {
    const val = record[k];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return String(val);
    }
  }
  const normalized = new Map<string, unknown>();
  for (const [k, v] of Object.entries(record)) {
    normalized.set(k.replace(/^\uFEFF/, '').trim().toLowerCase().replace(/[\s\-./]+/g, '_'), v);
  }
  for (const k of keys) {
    const val = normalized.get(k.toLowerCase());
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return String(val);
    }
  }
  return '';
}

interface AdminPanelProps {
  profile: UserProfile;
  isStrictAdmin?: boolean;
  accessToken: string;
  notices: Notice[];
  routines: ClassRoutine[];
  campusStudents: CampusStudentRecord[];
  campusFaculty: CampusFacultyRecord[];
  directoryProfiles: UserProfile[];
  onNavigate: (tab: ActiveTab) => void;
  onSelectBioTarget?: (target: SelectedBioTarget) => void;
}

type AdminSubTab =
  | 'overview'
  | 'students'
  | 'faculty'
  | 'roles'
  | 'complaints'
  | 'import';

interface ScannedSheetPageItem {
  id: string;
  fileName: string;
  previewUrl: string;
  count: number;
  detectedKind: ImportEntityKind;
  department?: string;
  error?: string;
}

export function AdminPanel({
  profile,
  isStrictAdmin,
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
  const { lang, t } = useLanguage();
  const isSuperAdmin =
    (isStrictAdmin ?? profile.role === 'admin') && profile.role === 'admin';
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
  const [managingUserFor, setManagingUserFor] = useState<string | null>(null);
  const [userActionConfirm, setUserActionConfirm] = useState<{
    member: UserProfile;
    mode: 'disable' | 'delete';
    deleteDirectoryRecords: boolean;
  } | null>(null);
  const [pendingInvites, setPendingInvites] = useState<PendingRoleInvite[]>([]);
  const [revokingInviteId, setRevokingInviteId] = useState<string | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loadingAuditLogs, setLoadingAuditLogs] = useState(false);
  const [complaints, setComplaints] = useState<ComplaintRecord[]>([]);
  const [loadingComplaints, setLoadingComplaints] = useState(false);

  useEffect(() => {
    if (!isSuperAdmin && (subTab === 'roles' || subTab === 'complaints')) {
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

  useEffect(() => {
    if (!isSuperAdmin) {
      setAuditLogs([]);
      setLoadingAuditLogs(false);
      return;
    }
    setLoadingAuditLogs(true);
    const q = query(
      collection(db, 'audit_logs'),
      orderBy('created_at', 'desc'),
      limit(40),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const items: AuditLogEntry[] = snap.docs.map((d) => {
          const data = d.data();
          const rawAction = String(data.action ?? 'role_change');
          const action: AuditLogAction = (
            VALID_AUDIT_ACTIONS as readonly string[]
          ).includes(rawAction)
            ? (rawAction as AuditLogAction)
            : 'role_change';
          return {
            id: d.id,
            action,
            actor_uid: String(data.actor_uid ?? ''),
            actor_name: String(data.actor_name ?? ''),
            actor_email: String(data.actor_email ?? ''),
            target_label: String(data.target_label ?? ''),
            details: String(data.details ?? ''),
            created_at: timestampToIso(data.created_at),
          };
        });
        setAuditLogs(items);
        setLoadingAuditLogs(false);
      },
      () => {
        setLoadingAuditLogs(false);
      },
    );
    return () => unsub();
  }, [isSuperAdmin]);

  useEffect(() => {
    if (!isSuperAdmin) {
      setComplaints([]);
      setLoadingComplaints(false);
      return;
    }
    setLoadingComplaints(true);
    const q = query(
      collection(db, 'complaints'),
      orderBy('created_at', 'desc'),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const items: ComplaintRecord[] = snap.docs.map((d) => {
          const data = d.data();
          const category = isValidComplaintCategory(data.category)
            ? data.category
            : COMPLAINT_CATEGORIES[5];
          const isAnonymous = Boolean(data.is_anonymous);
          return {
            id: d.id,
            tracking_id: String(data.tracking_id ?? d.id),
            category,
            subject: String(data.subject ?? ''),
            description: String(data.description ?? ''),
            is_anonymous: isAnonymous,
            status: normalizeComplaintStatus(data.status),
            admin_remark:
              typeof data.admin_remark === 'string' && data.admin_remark
                ? data.admin_remark
                : undefined,
            submitted_by_uid:
              !isAnonymous && typeof data.submitted_by_uid === 'string'
                ? data.submitted_by_uid
                : undefined,
            submitted_by_name:
              !isAnonymous && typeof data.submitted_by_name === 'string'
                ? data.submitted_by_name
                : undefined,
            submitted_by_roll:
              !isAnonymous && typeof data.submitted_by_roll === 'string'
                ? data.submitted_by_roll
                : undefined,
            submitted_by_email:
              !isAnonymous && typeof data.submitted_by_email === 'string'
                ? data.submitted_by_email
                : undefined,
            submitted_by_department:
              !isAnonymous && typeof data.submitted_by_department === 'string'
                ? data.submitted_by_department
                : undefined,
            created_at: timestampToIso(data.created_at),
            updated_at: data.updated_at
              ? timestampToIso(data.updated_at)
              : undefined,
          };
        });
        setComplaints(items);
        setLoadingComplaints(false);
      },
      (err) => {
        setLoadingComplaints(false);
        try {
          handleFirestoreError(err, OperationType.LIST, 'complaints');
        } catch (wrappedErr) {
          setPanelError(formatFirebaseError(wrappedErr));
        }
      },
    );
    return () => unsub();
  }, [isSuperAdmin]);

  // Bulk & Image Import Center state
  const [importKind, setImportKind] = useState<ImportEntityKind>('students');
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [parsingFile, setParsingFile] = useState(false);
  const [scanningImage, setScanningImage] = useState(false);
  const [importingBatch, setImportingBatch] = useState(false);
  const [autoSaveScannedImage, setAutoSaveScannedImage] = useState(false);
  const [skipExistingDuplicates, setSkipExistingDuplicates] = useState(false);
  const [scannedImagePreviewUrl, setScannedImagePreviewUrl] = useState<string | null>(
    null,
  );
  const [scannedSheetSummary, setScannedSheetSummary] = useState<string | null>(null);
  const [scanErrorMessage, setScanErrorMessage] = useState<string | null>(null);
  const [lastScannedFile, setLastScannedFile] = useState<File | null>(null);
  const [rawScannedSheet, setRawScannedSheet] =
    useState<ExtractedSheetResponse | null>(null);
  const [scannedPages, setScannedPages] = useState<ScannedSheetPageItem[]>([]);
  const [scanProgress, setScanProgress] = useState<{
    current: number;
    total: number;
    fileName: string;
  } | null>(null);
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

  const studentByUidAndEmail = useMemo(() => {
    const byUid = new Map<string, CampusStudentRecord>();
    const byEmail = new Map<string, CampusStudentRecord>();
    for (const s of campusStudents) {
      byUid.set(s.id, s);
      const email = (s.contact_email || '').trim().toLowerCase();
      if (email && !byEmail.has(email)) {
        byEmail.set(email, s);
      }
    }
    return { byUid, byEmail };
  }, [campusStudents]);

  const filteredDirectoryProfiles = useMemo(() => {
    const q = roleSearch.trim().toLowerCase();
    return directoryProfiles
      .filter((member) => {
        if (roleFilterTab !== 'all' && member.role !== roleFilterTab) {
          return false;
        }
        if (!q) return true;
        const matchedStudent =
          studentByUidAndEmail.byUid.get(member.uid) ??
          (member.email
            ? studentByUidAndEmail.byEmail.get(member.email.toLowerCase())
            : undefined);
        const rollMatch = (matchedStudent?.roll_number || '')
          .toLowerCase()
          .includes(q);
        const statusMatch =
          member.status === 'disabled' &&
          ('disabled'.includes(q) || 'নিষ্ক্রিয়'.includes(q));
        return (
          member.full_name.toLowerCase().includes(q) ||
          member.email.toLowerCase().includes(q) ||
          member.department.toLowerCase().includes(q) ||
          member.role.toLowerCase().includes(q) ||
          rollMatch ||
          statusMatch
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
  }, [directoryProfiles, roleFilterTab, roleSearch, studentByUidAndEmail]);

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
      void logAdminAuditEvent({
        actor: profile,
        action: 'record_delete',
        targetLabel: label,
        details:
          kind === 'students'
            ? `Removed student directory record (${id})`
            : `Removed faculty directory record (${id})`,
      });
      showToast({
        type: 'info',
        title: t('তথ্য মুছে ফেলা হয়েছে', 'Record deleted'),
        description: label,
      });
    } catch (err) {
      const msg = formatFirebaseError(err);
      setPanelError(msg);
      showToast({
        type: 'error',
        title: t('মুছতে ব্যর্থ হয়েছে', 'Delete failed'),
        description: msg,
      });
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
      const msg = t(
        'সুরক্ষার কারণে নিজের অথবা মূল সুপার অ্যাডমিনের রোল পরিবর্তন করা যাবে না।',
        'For security, your own role or the primary super admin role cannot be changed.',
      );
      setPanelError(msg);
      showToast({
        type: 'error',
        title: t('রোল পরিবর্তন সুরক্ষিত', 'Role change protected'),
        description: msg,
      });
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
      const roleName = localizeRole(res.role, lang);
      if (res.pending) {
        void logAdminAuditEvent({
          actor: profile,
          action: 'pending_invite_create',
          targetLabel: res.email || target.label || actionKey,
          details: `Role invite: ${res.role}${res.department ? ` (${res.department})` : ''}`,
        });
        showToast({
          type: 'info',
          title: t('প্রি-সাইনআপ রোল আমন্ত্রণ সেভ হয়েছে', 'Pre-signup role invite saved'),
          description: t(
            `${res.email} প্রথমবার ভেরিফায়েড সাইন-ইন করলে স্বয়ংক্রিয়ভাবে ${roleName} অ্যাক্সেস পাবেন।`,
            `${res.email} will automatically receive ${roleName} access upon first verified sign-in.`,
          ),
        });
      } else {
        void logAdminAuditEvent({
          actor: profile,
          action: 'role_change',
          targetLabel: target.label || res.email || res.uid || actionKey,
          details: `Assigned role -> ${res.role}${res.department ? ` (${res.department})` : ''}`,
        });
        showToast({
          type: 'success',
          title: t('ইউজারের রোল আপডেট হয়েছে', 'User role updated'),
          description: t(
            `${res.email || res.uid} → ${roleName}। নতুন রোল কার্যকর হতে ওই ইউজারকে রিলোড বা পুনরায় সাইন-ইন করতে হবে।`,
            `${res.email || res.uid} → ${roleName}. Ask them to reload or sign in again to apply the new role.`,
          ),
        });
      }
      if (!target.uid || roleTargetInput.trim() === target.uid) {
        setRoleTargetInput('');
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : t('রোল পরিবর্তন করা যায়নি।', 'Could not update role.');
      setPanelError(msg);
      showToast({
        type: 'error',
        title: t('রোল পরিবর্তন ব্যর্থ', 'Role update failed'),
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

  async function handleManageUserAction(
    member: UserProfile,
    action: 'disable' | 'enable' | 'delete',
    deleteDirectoryRecords = false,
  ) {
    if (!isSuperAdmin) return;
    if (
      member.uid === profile.uid ||
      member.email.toLowerCase() === profile.email.toLowerCase() ||
      member.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL
    ) {
      const msg = t(
        'সুরক্ষার কারণে নিজের অথবা মূল বুটস্ট্র্যাপড অ্যাডমিনের অ্যাকাউন্ট পরিবর্তন বা মুছে ফেলা যাবে না।',
        'For security, your own account or the primary bootstrapped admin account cannot be disabled or deleted.',
      );
      setPanelError(msg);
      showToast({
        type: 'error',
        title: t('অ্যাকাউন্ট সুরক্ষিত', 'Account protected'),
        description: msg,
      });
      return;
    }

    setManagingUserFor(member.uid);
    setPanelError(null);
    try {
      await manageUserAccount(accessToken, {
        uid: member.uid,
        email: member.email,
        action,
        deleteDirectoryRecords,
      });
      setUserActionConfirm(null);
      void logAdminAuditEvent({
        actor: profile,
        action:
          action === 'disable'
            ? 'user_disable'
            : action === 'enable'
              ? 'user_enable'
              : 'user_delete',
        targetLabel: member.email || member.full_name,
        details:
          action === 'delete'
            ? deleteDirectoryRecords
              ? 'Deleted user account + directory records'
              : 'Deleted user account'
            : action === 'disable'
              ? 'Disabled user account access'
              : 'Restored user account access',
      });
      if (action === 'disable') {
        showToast({
          type: 'info',
          title: t('ইউজার নিষ্ক্রিয় করা হয়েছে', 'User disabled'),
          description: t(
            `${member.full_name} (${member.email})-এর CampusOS অ্যাক্সেস সাময়িকভাবে বন্ধ করা হয়েছে।`,
            `${member.full_name} (${member.email}) has been temporarily disabled.`,
          ),
        });
      } else if (action === 'enable') {
        showToast({
          type: 'success',
          title: t('ইউজার পুনরায় চালু হয়েছে', 'User restored'),
          description: t(
            `${member.full_name} (${member.email}) এখন আবার CampusOS ব্যবহার করতে পারবেন।`,
            `${member.full_name} (${member.email}) can sign in to CampusOS again.`,
          ),
        });
      } else {
        showToast({
          type: 'info',
          title: t('ইউজার মুছে ফেলা হয়েছে', 'User deleted'),
          description: member.email || member.full_name,
        });
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : t('অপারেশন সম্পন্ন করা যায়নি।', 'Action failed.');
      const isIamOrApiUnavailable =
        msg.includes('Firebase IAM') ||
        msg.includes('roles/firebaseauth.admin') ||
        msg.includes('404') ||
        msg.includes('/api');

      if (isIamOrApiUnavailable) {
        try {
          if (action === 'disable' || action === 'enable') {
            try {
              await updateDoc(doc(db, 'profiles', member.uid), {
                status: action === 'disable' ? 'disabled' : 'active',
              });
            } catch (firestoreErr) {
              handleFirestoreError(
                firestoreErr,
                OperationType.UPDATE,
                `profiles/${member.uid}`,
              );
            }
            setUserActionConfirm(null);
            void logAdminAuditEvent({
              actor: profile,
              action: action === 'disable' ? 'user_disable' : 'user_enable',
              targetLabel: member.email || member.full_name,
              details:
                action === 'disable'
                  ? 'Disabled profile status in Firestore'
                  : 'Restored profile status in Firestore',
            });
            showToast({
              type: 'info',
              title:
                action === 'disable'
                  ? t('অ্যাপ অ্যাক্সেস নিষ্ক্রিয় হয়েছে (Firestore)', 'App access disabled (Firestore)')
                  : t('অ্যাপ অ্যাক্সেস চালু হয়েছে (Firestore)', 'App access restored (Firestore)'),
              description: t(
                'প্রোফাইল স্ট্যাটাস Firestore-এ আপডেট হয়েছে। Firebase Auth লক সক্রিয় করতে GCP IAM পারমিশন নিশ্চিত করুন।',
                'Updated profile status in Firestore. Grant GCP IAM permissions for Firebase Auth account locking.',
              ),
            });
            return;
          }

          try {
            await deleteDoc(doc(db, 'profiles', member.uid));
          } catch (firestoreErr) {
            handleFirestoreError(
              firestoreErr,
              OperationType.DELETE,
              `profiles/${member.uid}`,
            );
          }
          if (deleteDirectoryRecords) {
            await deleteStudentDirectoryRecord(member.uid).catch(() => undefined);
            await deleteDoc(doc(db, 'campus_faculty', member.uid)).catch(
              () => undefined,
            );
          }
          setUserActionConfirm(null);
          void logAdminAuditEvent({
            actor: profile,
            action: 'user_delete',
            targetLabel: member.email || member.full_name,
            details: 'Removed profile in Firestore',
          });
          showToast({
            type: 'info',
            title: t('প্রোফাইল ডিলিট হয়েছে (Firestore)', 'Profile deleted (Firestore)'),
            description: t(
              `${member.email}-এর প্রোফাইল ডিলিট হয়েছে। Firebase Auth ইউজার সরাতে GCP IAM পারমিশন অথবা Firebase Console ব্যবহার করুন।`,
              `${member.email} profile removed from Firestore. Grant GCP IAM permissions or use Firebase Console to remove the Auth record.`,
            ),
          });
          return;
        } catch (fallbackErr) {
          const fallbackMsg = formatFirebaseError(fallbackErr);
          setPanelError(fallbackMsg);
          showToast({
            type: 'error',
            title: t('অপারেশন ব্যর্থ হয়েছে', 'Action failed'),
            description: fallbackMsg,
          });
          return;
        }
      }

      setPanelError(msg);
      showToast({
        type: 'error',
        title: t('অপারেশন ব্যর্থ হয়েছে', 'Action failed'),
        description: msg,
      });
    } finally {
      setManagingUserFor(null);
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
      void logAdminAuditEvent({
        actor: profile,
        action: 'invite_revoke',
        targetLabel: invite.email,
        details: `Revoked ${invite.role} invite`,
      });
      showToast({
        type: 'info',
        title: t('পেন্ডিং রোল আমন্ত্রণ বাতিল হয়েছে', 'Pending invite revoked'),
        description: invite.email,
      });
    } catch (err) {
      const msg = formatFirebaseError(err);
      setPanelError(msg);
      showToast({
        type: 'error',
        title: t('বাতিল করতে ব্যর্থ', 'Revoke failed'),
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
      void logAdminAuditEvent({
        actor: profile,
        action: 'teacher_approve',
        targetLabel: faculty.full_name,
        details: `Approved teacher (${faculty.department})`,
      });
      showToast({
        type: 'success',
        title: t('শিক্ষক হিসেবে অনুমোদিত হয়েছে', 'Teacher approved'),
        description: t(
          `${faculty.full_name} এখন শিক্ষক প্যানেল ব্যবহার করতে পারবেন।`,
          `${faculty.full_name} can now access the Teacher Panel.`,
        ),
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : t('অনুমোদন সম্পন্ন করা যায়নি।', 'Approval could not be completed.');
      setPanelError(msg);
      showToast({
        type: 'error',
        title: t('অনুমোদন ব্যর্থ হয়েছে', 'Approval failed'),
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
    setScanErrorMessage(null);
    setLastScannedFile(null);
    setRawScannedSheet(null);
    setScannedPages([]);
    setScanProgress(null);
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
      title: t('নমুনা টেমপ্লেট ডাউনলোড হয়েছে', 'Sample template downloaded'),
      description:
        kind === 'students'
          ? t('শিক্ষার্থী CSV টেমপ্লেট ডাউনলোড হয়েছে।', 'Student CSV template downloaded.')
          : t('শিক্ষক CSV টেমপ্লেট ডাউনলোড হয়েছে।', 'Faculty CSV template downloaded.'),
    });
  }

  async function commitValidatedImportRows({
    targetKind,
    studentRows = [],
    facultyRows = [],
    keepPreviewOnSuccess = false,
    skipExisting = false,
  }: {
    targetKind: ImportEntityKind;
    studentRows?: ValidatedStudentImportRow[];
    facultyRows?: ValidatedFacultyImportRow[];
    keepPreviewOnSuccess?: boolean;
    skipExisting?: boolean;
  }) {
    const totalCount =
      targetKind === 'students' ? studentRows.length : facultyRows.length;
    if (totalCount === 0) return;

    setImportingBatch(true);
    setPanelError(null);

    try {
      let createdCount = 0;
      let updatedCount = 0;
      let skippedCount = 0;

      if (targetKind === 'students') {
        const existingByRollDept = new Map<string, CampusStudentRecord>();
        const existingByRoll = new Map<string, CampusStudentRecord>();
        const existingByEmail = new Map<string, CampusStudentRecord>();
        for (const s of campusStudents) {
          const cleanRoll = s.roll_number.trim().toLowerCase();
          if (cleanRoll && cleanRoll !== 'নিবন্ধিত') {
            existingByRollDept.set(`${cleanRoll}::${s.department}`, s);
            if (!existingByRoll.has(cleanRoll)) existingByRoll.set(cleanRoll, s);
          }
          const cleanEmail = (s.contact_email || '').trim().toLowerCase();
          if (cleanEmail && !existingByEmail.has(cleanEmail)) {
            existingByEmail.set(cleanEmail, s);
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
          const cleanEmail = (row.contact_email || '').trim().toLowerCase();
          const match =
            (cleanRoll && cleanRoll !== 'নিবন্ধিত'
              ? existingByRollDept.get(`${cleanRoll}::${row.department}`) ??
                existingByRoll.get(cleanRoll)
              : undefined) ??
            (cleanEmail ? existingByEmail.get(cleanEmail) : undefined);

          if (match) {
            if (skipExisting) {
              skippedCount += 1;
            } else {
              toUpdate.push({ existing: match, row });
            }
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
            if (
              studentRow.registration_number ||
              studentRow.contact_email ||
              studentRow.phone
            ) {
              const privateRef = doc(db, 'campus_students', ref.id, 'private', 'info');
              batch.set(privateRef, {
                ...(studentRow.registration_number
                  ? { registration_number: studentRow.registration_number }
                  : {}),
                ...(studentRow.contact_email
                  ? { contact_email: studentRow.contact_email }
                  : {}),
                ...(studentRow.phone ? { phone: studentRow.phone } : {}),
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
                    row.contact_email ||
                    existingPriv?.contact_email ||
                    existing.contact_email ||
                    '',
                  phone:
                    row.phone || existingPriv?.phone || existing.phone || '',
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
        const existingByEmail = new Map<string, CampusFacultyRecord>();
        const existingByPhone = new Map<string, CampusFacultyRecord>();
        for (const f of campusFaculty) {
          existingByNameDept.set(
            `${f.full_name.trim().toLowerCase()}::${f.department}`,
            f,
          );
          const email = (f.contact_email || '').trim().toLowerCase();
          if (email && !existingByEmail.has(email)) existingByEmail.set(email, f);
          const phoneDigits = (f.contact_phone || '').replace(/\D+/g, '');
          if (phoneDigits.length >= 7 && !existingByPhone.has(phoneDigits)) {
            existingByPhone.set(phoneDigits, f);
          }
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
          const cleanEmail = (row.contact_email || '').trim().toLowerCase();
          const phoneDigits = (row.contact_phone || '').replace(/\D+/g, '');
          const match =
            (cleanEmail ? existingByEmail.get(cleanEmail) : undefined) ??
            (phoneDigits.length >= 7
              ? existingByPhone.get(phoneDigits)
              : undefined) ??
            existingByNameDept.get(key);
          if (match) {
            if (skipExisting) {
              skippedCount += 1;
            } else {
              toUpdate.push({ existing: match, row });
            }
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
              photo_url: facultyRow.photo_url ?? '',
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
                  photo_url: row.photo_url || existing.photo_url || '',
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

      const entityLabelBn = targetKind === 'students' ? 'শিক্ষার্থীর' : 'শিক্ষকের';
      const entityLabelEn = targetKind === 'students' ? 'student' : 'faculty';
      const detailParts: string[] = [];
      if (createdCount > 0) {
        detailParts.push(
          t(`${createdCount}টি নতুন যুক্ত`, `${createdCount} created`),
        );
      }
      if (updatedCount > 0) {
        detailParts.push(
          t(`${updatedCount}টি আপডেট`, `${updatedCount} updated`),
        );
      }
      if (skippedCount > 0) {
        detailParts.push(
          t(`${skippedCount}টি স্কিপ`, `${skippedCount} skipped`),
        );
      }

      void logAdminAuditEvent({
        actor: profile,
        action:
          targetKind === 'students'
            ? 'bulk_import_students'
            : 'bulk_import_faculty',
        targetLabel:
          targetKind === 'students'
            ? `Students (${createdCount + updatedCount})`
            : `Faculty (${createdCount + updatedCount})`,
        details: `${createdCount} created, ${updatedCount} updated, ${skippedCount} skipped`,
      });

      showToast({
        type: 'success',
        title: keepPreviewOnSuccess
          ? t('ছবি স্ক্যান ও ডাটাবেস সেভ সম্পন্ন', 'Image scan & database save complete')
          : t('বাল্ক ইম্পোর্ট সফল হয়েছে', 'Bulk import complete'),
        description: t(
          `${detailParts.join(' ও ') || `${totalCount}টি`} ${entityLabelBn} তথ্য প্রক্রিয়াকরণ সম্পন্ন হয়েছে।`,
          `${detailParts.join(' & ') || totalCount} ${entityLabelEn} record(s) processed.`,
        ),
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
        title: t('ইম্পোর্ট সম্পন্ন করা যায়নি', 'Import failed'),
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
      resolvedDept ? localizeDepartment(resolvedDept, lang) : '',
      resolvedShift ? localizeShift(resolvedShift, lang) : '',
      targetKind === 'students' && resolvedSemester
        ? localizeSemester(resolvedSemester, lang)
        : '',
      targetKind === 'students' && resolvedSection
        ? t(`সেকশন: ${resolvedSection}`, `Section: ${resolvedSection}`)
        : '',
      targetKind === 'students' && resolvedBatch
        ? t(`ব্যাচ: ${resolvedBatch}`, `Batch: ${resolvedBatch}`)
        : '',
      resolvedSession ? t(`সেশন: ${resolvedSession}`, `Session: ${resolvedSession}`) : '',
    ].filter(Boolean);
    setScannedSheetSummary(
      headerParts.length > 0
        ? headerParts.join(' · ')
        : t('ছবি থেকে তথ্য শনাক্ত করা হয়েছে', 'Records extracted from uploaded photo(s)'),
    );

    if (targetKind === 'students') {
      const items = extracted.students.map((record, idx) => {
        const rec = record as Record<string, unknown>;
        const manual =
          rec.__manual && typeof rec.__manual === 'object'
            ? (rec.__manual as Record<string, boolean>)
            : {};
        return {
          rowNumber: idx + 1,
          record: {
            ...rec,
            department: manual.department
              ? String(rec.department ?? '')
              : overrides.department ||
                (typeof rec.department === 'string' && rec.department.trim()
                  ? rec.department
                  : resolvedDept),
            shift: manual.shift
              ? String(rec.shift ?? '')
              : overrides.shift ||
                (typeof rec.shift === 'string' && rec.shift.trim()
                  ? rec.shift
                  : resolvedShift),
            semester: manual.semester
              ? String(rec.semester ?? '')
              : overrides.semester ||
                (typeof rec.semester === 'string' && rec.semester.trim()
                  ? rec.semester
                  : resolvedSemester),
            section: manual.section
              ? String(rec.section ?? '')
              : resolvedSection ||
                (typeof rec.section === 'string' ? rec.section : ''),
            batch: manual.batch
              ? String(rec.batch ?? '')
              : resolvedBatch || (typeof rec.batch === 'string' ? rec.batch : ''),
            session: manual.session
              ? String(rec.session ?? '')
              : overrides.session ||
                (typeof rec.session === 'string' && rec.session.trim()
                  ? rec.session
                  : resolvedSession),
          },
        };
      });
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
        'contact_email',
        'phone',
      ]);
      return { targetKind, studentResult, facultyResult: null };
    }

    const items = extracted.faculty.map((record, idx) => {
      const rec = record as unknown as Record<string, unknown>;
      const manual =
        rec.__manual && typeof rec.__manual === 'object'
          ? (rec.__manual as Record<string, boolean>)
          : {};
      return {
        rowNumber: idx + 1,
        record: {
          ...rec,
          department: manual.department
            ? String(rec.department ?? '')
            : overrides.department ||
              (typeof rec.department === 'string' && rec.department.trim()
                ? rec.department
                : resolvedDept),
          shift: manual.shift
            ? String(rec.shift ?? '')
            : overrides.shift ||
              (typeof rec.shift === 'string' && rec.shift.trim()
                ? rec.shift
                : resolvedShift || 'Both Shifts'),
          is_guest_teacher:
            typeof rec.is_guest_teacher === 'boolean'
              ? rec.is_guest_teacher
                ? 'true'
                : 'false'
              : rec.is_guest_teacher,
        },
      };
    });
    const facultyResult = validateFacultyImportRecords(items, [
      'full_name',
      'designation',
      'department',
      'shift',
      'contact_phone',
      'contact_email',
      'photo_url',
    ]);
    return { targetKind, studentResult: null, facultyResult };
  }

  function recomputeActivePreview(
    nextOverrides: BulkImportDefaults,
    overrideSheet?: ExtractedSheetResponse | null,
    overrideBulk?: ExtractedRawBulkRows | null,
  ) {
    const activeSheet = overrideSheet === undefined ? rawScannedSheet : overrideSheet;
    const activeBulk = overrideBulk === undefined ? rawBulkRows : overrideBulk;

    if (activeSheet) {
      setAutoSavedSummary(null);
      const built = buildPreviewFromExtractedSheet(activeSheet, nextOverrides);
      if (built.targetKind === 'students' && built.studentResult) {
        setStudentPreview(built.studentResult);
        setFacultyPreview(null);
      } else if (built.facultyResult) {
        setFacultyPreview(built.facultyResult);
        setStudentPreview(null);
      }
      return;
    }

    if (activeBulk) {
      setAutoSavedSummary(null);
      const validated = validateBulkItemsWithDefaults(
        activeBulk.items,
        activeBulk.detectedColumns,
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

  function getCurrentOverrides(): BulkImportDefaults {
    return {
      department: importDeptOverride.trim(),
      shift: importShiftOverride.trim(),
      semester: importSemesterOverride.trim(),
      section: importSectionOverride.trim(),
      batch: importBatchOverride.trim(),
      session: importSessionOverride.trim(),
    };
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

  function handleUpdateImportCell(
    rowNumber: number,
    field: string,
    value: string | boolean,
  ) {
    const overrides = getCurrentOverrides();

    if (rawScannedSheet) {
      const idxToUpdate = rowNumber - 1;
      const nextSheet: ExtractedSheetResponse =
        importKind === 'students'
          ? {
              ...rawScannedSheet,
              students: rawScannedSheet.students.map((rec, idx) => {
                if (idx !== idxToUpdate) return rec;
                const prevManual =
                  rec.__manual && typeof rec.__manual === 'object'
                    ? (rec.__manual as Record<string, boolean>)
                    : {};
                return {
                  ...rec,
                  [field]: value,
                  __manual: { ...prevManual, [field]: true },
                };
              }),
            }
          : {
              ...rawScannedSheet,
              faculty: rawScannedSheet.faculty.map((rec, idx) => {
                if (idx !== idxToUpdate) return rec;
                const recObj = rec as unknown as Record<string, unknown>;
                const prevManual =
                  recObj.__manual && typeof recObj.__manual === 'object'
                    ? (recObj.__manual as Record<string, boolean>)
                    : {};
                return {
                  ...rec,
                  [field]: value,
                  __manual: { ...prevManual, [field]: true },
                } as ExtractedFacultyItem;
              }),
            };
      setRawScannedSheet(nextSheet);
      recomputeActivePreview(overrides, nextSheet, null);
      return;
    }

    if (rawBulkRows) {
      const fieldAliasKeys: Record<string, readonly string[]> = {
        full_name: ['name', 'student_name', 'teacher_name', 'faculty_name', 'নাম', 'শিক্ষার্থীর নাম', 'শিক্ষকের নাম'],
        roll_number: ['roll', 'board_roll', 'roll_no', 'রোল', 'রোল নম্বর'],
        registration_number: ['registration', 'reg_no', 'reg', 'রেজিস্ট্রেশন', 'রেজিস্ট্রেশন নম্বর'],
        department: ['technology', 'dept', 'ডিপার্টমেন্ট', 'টেকনোলজি'],
        shift: ['শিফট'],
        semester: ['sem', 'সেমিস্টার'],
        section: ['sec', 'group', 'সেকশন', 'শাখা'],
        batch: ['batch_no', 'ব্যাচ'],
        session: ['academic_session', 'সেশন'],
        contact_email: ['email', 'mail', 'ইমেইল'],
        phone: ['mobile', 'contact_phone', 'contact', 'ফোন', 'মোবাইল'],
        contact_phone: ['phone', 'mobile', 'contact', 'ফোন', 'মোবাইল'],
        designation: ['position', 'title', 'rank', 'পদবি'],
        is_guest_teacher: ['guest_teacher', 'guest', 'অতিথি শিক্ষক'],
      };
      const nextBulk: ExtractedRawBulkRows = {
        ...rawBulkRows,
        items: rawBulkRows.items.map((item) => {
          if (item.rowNumber !== rowNumber) return item;
          const nextRec: Record<string, unknown> = { ...item.record };
          for (const alias of fieldAliasKeys[field] ?? []) {
            for (const existingKey of Object.keys(nextRec)) {
              if (
                existingKey
                  .replace(/^\uFEFF/, '')
                  .trim()
                  .toLowerCase()
                  .replace(/[\s\-./]+/g, '_') === alias.toLowerCase()
              ) {
                delete nextRec[existingKey];
              }
            }
          }
          nextRec[field] = value;
          const prevManual =
            nextRec.__manual && typeof nextRec.__manual === 'object'
              ? (nextRec.__manual as Record<string, boolean>)
              : {};
          nextRec.__manual = { ...prevManual, [field]: true };
          return { ...item, record: nextRec };
        }),
      };
      setRawBulkRows(nextBulk);
      recomputeActivePreview(overrides, null, nextBulk);
    }
  }

  function handleRemovePreviewRow(rowNumber: number) {
    const indexToDrop = rowNumber - 1;
    if (indexToDrop < 0) return;
    const overrides = getCurrentOverrides();

    if (rawScannedSheet) {
      const nextSheet: ExtractedSheetResponse =
        importKind === 'students'
          ? {
              ...rawScannedSheet,
              students: rawScannedSheet.students.filter((_, idx) => idx !== indexToDrop),
            }
          : {
              ...rawScannedSheet,
              faculty: rawScannedSheet.faculty.filter((_, idx) => idx !== indexToDrop),
            };
      setRawScannedSheet(nextSheet);
      recomputeActivePreview(overrides, nextSheet, null);
      return;
    }

    if (rawBulkRows) {
      const nextBulk: ExtractedRawBulkRows = {
        ...rawBulkRows,
        items: rawBulkRows.items.filter((item) => item.rowNumber !== rowNumber),
      };
      setRawBulkRows(nextBulk);
      recomputeActivePreview(overrides, null, nextBulk);
    }
  }

  async function handleSheetImageFiles(
    inputFiles: File[] | File,
    append = false,
  ) {
    const files = (Array.isArray(inputFiles) ? inputFiles : [inputFiles]).filter(
      (f) => f && f.size > 0,
    );
    if (files.length === 0) return;

    setScanningImage(true);
    setPanelError(null);
    setScanErrorMessage(null);
    setLastScannedFile(files[0]);
    setSelectedFileName(
      files.length === 1
        ? files[0].name
        : t(`${files.length}টি ছবি`, `${files.length} photos`),
    );
    setRawBulkRows(null);
    setAutoSavedSummary(null);

    if (!append) {
      setStudentPreview(null);
      setFacultyPreview(null);
      setScannedImagePreviewUrl(null);
      setScannedSheetSummary(null);
      setRawScannedSheet(null);
      setScannedPages([]);
    }

    const manualOverrides: BulkImportDefaults = {
      department: importDeptOverride.trim(),
      shift: importShiftOverride.trim(),
      semester: importSemesterOverride.trim(),
      section: importSectionOverride.trim(),
      batch: importBatchOverride.trim(),
      session: importSessionOverride.trim(),
    };

    const existingStudents: Array<Record<string, unknown>> = append
      ? [...(rawScannedSheet?.students ?? [])]
      : [];
    const existingFaculty: ExtractedFacultyItem[] = append
      ? [...(rawScannedSheet?.faculty ?? [])]
      : [];
    const collectedPages: ScannedSheetPageItem[] = append ? [...scannedPages] : [];
    let resolvedKind: ImportEntityKind =
      append && rawScannedSheet ? rawScannedSheet.detectedKind : 'students';
    let lastHeaderDept =
      append && rawScannedSheet ? rawScannedSheet.headerDepartment : '';
    let lastHeaderShift = append && rawScannedSheet ? rawScannedSheet.headerShift : '';
    let lastHeaderSemester =
      append && rawScannedSheet ? rawScannedSheet.headerSemester : '';
    let lastHeaderSession =
      append && rawScannedSheet ? rawScannedSheet.headerSession : '';
    let successPages = 0;

    try {
      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        setScanProgress({
          current: i + 1,
          total: files.length,
          fileName: file.name,
        });
        try {
          const prepared = await prepareSheetScanImage(file);
          if (i === 0 && !append) {
            setScannedImagePreviewUrl(prepared.previewUrl);
          }

          const extracted = await extractSheetFromImage(accessToken, {
            kindHint: append ? resolvedKind : 'auto',
            mimeType: prepared.mimeType,
            base64Data: prepared.base64Data,
          });

          const pageKind: ImportEntityKind =
            extracted.detectedKind === 'faculty' ||
            (extracted.faculty.length > 0 && extracted.students.length === 0)
              ? 'faculty'
              : 'students';

          if (!append && i === 0) {
            resolvedKind = pageKind;
          }

          if (extracted.headerDepartment) {
            lastHeaderDept = extracted.headerDepartment;
          }
          if (extracted.headerShift) lastHeaderShift = extracted.headerShift;
          if (extracted.headerSemester) {
            lastHeaderSemester = extracted.headerSemester;
          }
          if (extracted.headerSession) lastHeaderSession = extracted.headerSession;

          if (pageKind === 'faculty' && extracted.faculty.length > 0) {
            resolvedKind = 'faculty';
            const withPortraits = await Promise.all(
              extracted.faculty.map(async (item) => {
                const cropped = item.photo_box
                  ? await cropPortraitBoxToProfilePhoto(
                      prepared.previewUrl,
                      item.photo_box,
                    )
                  : '';
                return {
                  ...item,
                  department:
                    item.department ||
                    extracted.headerDepartment ||
                    manualOverrides.department ||
                    '',
                  shift:
                    item.shift ||
                    extracted.headerShift ||
                    manualOverrides.shift ||
                    'Both Shifts',
                  photo_url: cropped || item.photo_url || '',
                };
              }),
            );
            existingFaculty.push(...withPortraits);
          } else {
            const normalizedStudents = extracted.students.map((item) => ({
              ...item,
              department:
                item.department ||
                extracted.headerDepartment ||
                manualOverrides.department ||
                '',
              shift:
                item.shift ||
                extracted.headerShift ||
                manualOverrides.shift ||
                '',
              semester:
                item.semester ||
                extracted.headerSemester ||
                manualOverrides.semester ||
                '',
              session:
                item.session ||
                extracted.headerSession ||
                manualOverrides.session ||
                '',
            }));
            existingStudents.push(...normalizedStudents);
          }

          collectedPages.push({
            id: `${Date.now()}-${i}-${file.name}`,
            fileName: file.name,
            previewUrl: prepared.previewUrl,
            count:
              pageKind === 'faculty'
                ? extracted.faculty.length
                : extracted.students.length,
            detectedKind: pageKind,
            department: extracted.headerDepartment || manualOverrides.department || undefined,
          });
          successPages += 1;
        } catch (pageErr) {
          const msg =
            pageErr instanceof Error
              ? pageErr.message
              : t('ছবিটি স্ক্যান করা যায়নি।', 'Failed to scan this image.');
          collectedPages.push({
            id: `${Date.now()}-${i}-${file.name}`,
            fileName: file.name,
            previewUrl: '',
            count: 0,
            detectedKind: resolvedKind,
            error: msg,
          });
        }
      }

      setScannedPages(collectedPages);

      if (successPages === 0) {
        const firstErr =
          collectedPages.find((p) => p.error)?.error ||
          t(
            'ছবিটি স্ক্যান করা যায়নি। অনুগ্রহ করে পরিষ্কার JPG/PNG ছবি আপলোড করুন।',
            'Could not scan image(s). Please upload clear JPG/PNG photos.',
          );
        setScanErrorMessage(firstErr);
        setPanelError(firstErr);
        showToast({
          type: 'error',
          title: t('ছবি স্ক্যান ব্যর্থ', 'Image scan failed'),
          description: firstErr,
        });
        return;
      }

      const combinedSheet: ExtractedSheetResponse = {
        detectedKind: resolvedKind,
        headerDepartment:
          files.length === 1 && !append ? lastHeaderDept : '',
        headerShift: files.length === 1 && !append ? lastHeaderShift : '',
        headerSemester:
          files.length === 1 && !append ? lastHeaderSemester : '',
        headerSession: files.length === 1 && !append ? lastHeaderSession : '',
        students: existingStudents,
        faculty: existingFaculty,
      };

      setRawScannedSheet(combinedSheet);

      // Preserve page-specific departments on multi-page scans; apply manual overrides only when chosen
      const previewOverrides: BulkImportDefaults =
        files.length === 1 && !append
          ? {
              department: manualOverrides.department || lastHeaderDept || '',
              shift: manualOverrides.shift || lastHeaderShift || '',
              semester: manualOverrides.semester || lastHeaderSemester || '',
              section: manualOverrides.section || '',
              batch: manualOverrides.batch || '',
              session: manualOverrides.session || lastHeaderSession || '',
            }
          : manualOverrides;

      const built = buildPreviewFromExtractedSheet(combinedSheet, previewOverrides);
      setImportKind(built.targetKind);

      if (built.targetKind === 'students' && built.studentResult) {
        const result = built.studentResult;
        setStudentPreview(result);

        if (result.validRows.length === 0) {
          showToast({
            type: 'error',
            title: t('অতিরিক্ত তথ্য নির্বাচন প্রয়োজন', 'More info needed'),
            description:
              result.invalidRows.length > 0
                ? t(
                    `${result.invalidRows.length}টি সারি পড়া হয়েছে—ওপরের অপশন থেকে বাদ পড়া তথ্য (যেমন সেমিস্টার/শিফট) সিলেক্ট করলেই সেভ করতে পারবেন।`,
                    `${result.invalidRows.length} row(s) detected—select missing fields (like semester/shift) above to save.`,
                  )
                : t(
                    'ছবিতে কোনো শিক্ষার্থীর সারি শনাক্ত করা যায়নি। আরও পরিষ্কার ছবি দিন।',
                    'No student rows detected. Try clearer photos.',
                  ),
          });
          return;
        }

        if (autoSaveScannedImage && files.length === 1 && !append) {
          await commitValidatedImportRows({
            targetKind: 'students',
            studentRows: result.validRows,
            keepPreviewOnSuccess: true,
          });
        } else {
          showToast({
            type: 'info',
            title: t('ছবি স্ক্যান সম্পন্ন', 'Image scan complete'),
            description: t(
              `${result.validRows.length}টি সঠিক ও ${result.invalidRows.length}টি ত্রুটিপূর্ণ সারি পাওয়া গেছে। প্রয়োজনে প্রিভিউ দেখে সেভ করুন।`,
              `Found ${result.validRows.length} valid and ${result.invalidRows.length} invalid row(s). Review and save below.`,
            ),
          });
        }
      } else if (built.facultyResult) {
        const result = built.facultyResult;
        setFacultyPreview(result);

        if (result.validRows.length === 0) {
          showToast({
            type: 'error',
            title: t('ছবি থেকে সঠিক ডাটা পাওয়া যায়নি', 'No valid faculty data found'),
            description:
              result.invalidRows.length > 0
                ? t(
                    `${result.invalidRows.length}টি সারিতে ত্রুটি পাওয়া গেছে। নিচের তালিকা দেখুন।`,
                    `${result.invalidRows.length} row(s) had errors. Check the list below.`,
                  )
                : t(
                    'ছবিতে কোনো শিক্ষকের তথ্য শনাক্ত করা যায়নি। আরও পরিষ্কার ছবি দিন।',
                    'No faculty records detected. Try clearer photos.',
                  ),
          });
          return;
        }

        if (autoSaveScannedImage && files.length === 1 && !append) {
          await commitValidatedImportRows({
            targetKind: 'faculty',
            facultyRows: result.validRows,
            keepPreviewOnSuccess: true,
          });
        } else {
          showToast({
            type: 'info',
            title: t('শিক্ষক পোর্ট্রেট ও তথ্য স্ক্যান সম্পন্ন', 'Faculty scan complete'),
            description: t(
              `${result.validRows.length} জন শিক্ষকের নাম, পদবি ও ছবি তৈরি হয়েছে। অপ্রয়োজনীয় সারি বাদ দিয়ে সেভ করুন।`,
              `Extracted ${result.validRows.length} faculty profile(s) with cropped photos. Remove unwanted rows if needed and save.`,
            ),
          });
        }
      }
    } finally {
      setScanningImage(false);
      setScanProgress(null);
    }
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const fileList = Array.from(e.target.files ?? []);
    if (fileList.length === 0) return;

    const imageFiles = fileList.filter((f) => {
      const lowerName = f.name.toLowerCase();
      return (
        f.type.startsWith('image/') ||
        /\.(jpg|jpeg|png|webp)$/.test(lowerName)
      );
    });
    if (imageFiles.length > 0) {
      await handleSheetImageFiles(imageFiles, false);
      return;
    }

    const file = fileList[0];
    setParsingFile(true);
    setPanelError(null);
    setSelectedFileName(file.name);
    setStudentPreview(null);
    setFacultyPreview(null);
    setScannedImagePreviewUrl(null);
    setScannedSheetSummary(null);
    setRawScannedSheet(null);
    setScannedPages([]);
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
        title: t('ফাইল বিশ্লেষণ সম্পন্ন', 'File analysis complete'),
        description: t(
          `${validCount}টি সঠিক ও ${invalidCount}টি ত্রুটিপূর্ণ সারি পাওয়া গেছে।`,
          `${validCount} valid and ${invalidCount} invalid row(s) found.`,
        ),
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : t(
              'ফাইলটি পড়া যায়নি। অনুগ্রহ করে CSV, Excel (.xlsx), JSON বা ছবি যাচাই করুন।',
              'Could not read file. Verify CSV, Excel (.xlsx), JSON, or image format.',
            );
      setPanelError(msg);
      showToast({
        type: 'error',
        title: t('ফাইল প্রিভিউ ব্যর্থ', 'File preview failed'),
        description: msg,
      });
    } finally {
      setParsingFile(false);
    }
  }

  const studentDuplicateMap = useMemo(() => {
    if (!studentPreview) return new Map<number, DuplicateDetectionResult>();
    return detectStudentImportDuplicates(studentPreview.validRows, campusStudents);
  }, [studentPreview, campusStudents]);

  const facultyDuplicateMap = useMemo(() => {
    if (!facultyPreview) return new Map<number, DuplicateDetectionResult>();
    return detectFacultyImportDuplicates(facultyPreview.validRows, campusFaculty);
  }, [facultyPreview, campusFaculty]);

  const activeDuplicateStats = useMemo(() => {
    const map = importKind === 'students' ? studentDuplicateMap : facultyDuplicateMap;
    let newCount = 0;
    let existingDbCount = 0;
    let batchDupCount = 0;
    for (const entry of map.values()) {
      if (entry.status === 'new') newCount += 1;
      else if (entry.status === 'existing_db') existingDbCount += 1;
      else batchDupCount += 1;
    }
    return { newCount, existingDbCount, batchDupCount, map };
  }, [importKind, studentDuplicateMap, facultyDuplicateMap]);

  const editableImportEntries = useMemo(() => {
    const validByRow = new Map<
      number,
      ValidatedStudentImportRow | ValidatedFacultyImportRow
    >();
    const invalidByRow = new Map<number, string[]>();

    if (importKind === 'students' && studentPreview) {
      for (const v of studentPreview.validRows) validByRow.set(v.rowNumber, v);
      for (const inv of studentPreview.invalidRows)
        invalidByRow.set(inv.rowNumber, inv.errors);
    } else if (importKind === 'faculty' && facultyPreview) {
      for (const v of facultyPreview.validRows) validByRow.set(v.rowNumber, v);
      for (const inv of facultyPreview.invalidRows)
        invalidByRow.set(inv.rowNumber, inv.errors);
    }

    const rawItems: Array<{ rowNumber: number; record: Record<string, unknown> }> =
      rawScannedSheet
        ? (importKind === 'students'
            ? rawScannedSheet.students
            : (rawScannedSheet.faculty as unknown as Array<Record<string, unknown>>)
          ).map((record, idx) => ({ rowNumber: idx + 1, record }))
        : rawBulkRows?.items ?? [];

    return rawItems.map(({ rowNumber, record }) => {
      const valid = validByRow.get(rowNumber);
      const errors = invalidByRow.get(rowNumber) ?? [];
      const dup = activeDuplicateStats.map.get(rowNumber);
      return { rowNumber, record, valid, errors, dup };
    });
  }, [
    importKind,
    studentPreview,
    facultyPreview,
    rawScannedSheet,
    rawBulkRows,
    activeDuplicateStats.map,
  ]);

  async function handleCommitBulkImport() {
    if (importKind === 'students') {
      await commitValidatedImportRows({
        targetKind: 'students',
        studentRows: studentPreview?.validRows ?? [],
        keepPreviewOnSuccess: false,
        skipExisting: skipExistingDuplicates,
      });
      return;
    }
    await commitValidatedImportRows({
      targetKind: 'faculty',
      facultyRows: facultyPreview?.validRows ?? [],
      keepPreviewOnSuccess: false,
      skipExisting: skipExistingDuplicates,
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
              ? `${t('সুপার অ্যাডমিন', 'Super Admin')} · ${t(BSPI_INSTITUTE.fullNameBn, BSPI_INSTITUTE.fullName)}`
              : `${t('ক্যাম্পাস ম্যানেজার', 'Campus Manager')} · ${t(BSPI_INSTITUTE.fullNameBn, BSPI_INSTITUTE.fullName)}`}
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            {isSuperAdmin
              ? t('ক্যাম্পাস কন্ট্রোল সেন্টার', 'Campus Control Center')
              : t('ক্যাম্পাস অপারেশন প্যানেল', 'Campus Operations Panel')}
          </h1>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            {t(
              'শিক্ষার্থী, শিক্ষক, ছবি থেকে অটো-ইম্পোর্ট এবং অ্যাক্সেস রোল এক জায়গা থেকে সহজভাবে পরিচালনা করুন।',
              'Manage students, faculty, multi-photo AI import, and access roles cleanly from one place.',
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openNewStudentModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t('নতুন শিক্ষার্থী', 'Add Student')}</span>
          </button>
          <button
            type="button"
            onClick={openNewFacultyModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-blue-700" />
            <span>{t('নতুন শিক্ষক', 'Add Faculty')}</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('import')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-blue-700" />
            <span>{t('ছবি / বাল্ক ইম্পোর্ট', 'Photo / Bulk Import')}</span>
          </button>
        </div>
      </div>

      {/* Unified Single-Elevation 4-Column Stat Strip */}
      <section
        aria-label={t('ক্যাম্পাস সারসংক্ষেপ', 'Campus summary')}
        className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 overflow-hidden"
      >
        <button
          type="button"
          onClick={() => setSubTab('students')}
          className="text-left p-4 sm:p-5 hover:bg-slate-50/80 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">
              {t('মোট শিক্ষার্থী', 'Total Students')}
            </span>
            <Users className="w-4 h-4 text-blue-700 shrink-0" />
          </div>
          <p className="mt-1.5 text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
            {campusStudents.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {t(
              `১ম শিফট ${observationStats.firstShift} · ২য় শিফট ${observationStats.secondShift}`,
              `1st Shift ${observationStats.firstShift} · 2nd Shift ${observationStats.secondShift}`,
            )}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('faculty')}
          className="text-left p-4 sm:p-5 hover:bg-slate-50/80 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">
              {t('মোট শিক্ষক', 'Total Faculty')}
            </span>
            <GraduationCap className="w-4 h-4 text-blue-700 shrink-0" />
          </div>
          <p className="mt-1.5 text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
            {campusFaculty.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {t(
              `অতিথি / উভয় শিফট ${observationStats.guestFaculty} জন`,
              `Guest / Both Shifts: ${observationStats.guestFaculty}`,
            )}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('routines')}
          className="text-left p-4 sm:p-5 hover:bg-slate-50/80 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">
              {t('টেকনোলজি ও রুটিন', 'Technologies & Routines')}
            </span>
            <CalendarDays className="w-4 h-4 text-blue-700 shrink-0" />
          </div>
          <p className="mt-1.5 text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
            {t(`${BSPI_DEPARTMENTS.length}টি`, `${BSPI_DEPARTMENTS.length}`)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {t(
              `সক্রিয় ক্লাস রুটিন ${routines.length}টি`,
              `${routines.length} active class routines`,
            )}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('notices')}
          className="text-left p-4 sm:p-5 hover:bg-slate-50/80 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">
              {t('সক্রিয় নোটিশ', 'Active Notices')}
            </span>
            <Megaphone className="w-4 h-4 text-blue-700 shrink-0" />
          </div>
          <p className="mt-1.5 text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
            {notices.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {t(
              `${observationStats.urgentNotices}টি জরুরি নোটিশ`,
              `${observationStats.urgentNotices} urgent notices`,
            )}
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
                {t(
                  `${pendingFacultyApprovals.length} জন নতুন শিক্ষক অনুমোদনের অপেক্ষায় আছেন`,
                  `${pendingFacultyApprovals.length} new teacher registration(s) awaiting approval`,
                )}
              </p>
              <p className="text-xs text-slate-600 mt-0.5">
                {t(
                  'বায়োডাটা যাচাই করে শিক্ষক রোল অনুমোদন করলে তাদের প্যানেল সক্রিয় হবে।',
                  'Verify their bio-data and approve the Teacher role to activate their Teacher Panel.',
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSubTab('roles')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>{t('অনুমোদন প্যানেল খুলুন', 'Open Approvals')}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Clean Tab Navigation Bar */}
      <nav
        aria-label={t('অ্যাডমিন সেকশন', 'Admin sections')}
        className="flex items-center gap-1 border-b border-slate-200 overflow-x-auto"
      >
        {(
          [
            { id: 'overview', label: t('ওভারভিউ', 'Overview'), icon: Building2 },
            {
              id: 'students',
              label: t(`শিক্ষার্থী (${campusStudents.length})`, `Students (${campusStudents.length})`),
              icon: Users,
            },
            {
              id: 'faculty',
              label: t(`শিক্ষক (${campusFaculty.length})`, `Faculty (${campusFaculty.length})`),
              icon: GraduationCap,
            },
            ...(isSuperAdmin
              ? [
                  {
                    id: 'roles' as const,
                    label:
                      pendingFacultyApprovals.length > 0 || pendingInvites.length > 0
                        ? t(
                            `ইউজার ও রোল (${pendingFacultyApprovals.length + pendingInvites.length})`,
                            `Users & Roles (${pendingFacultyApprovals.length + pendingInvites.length})`,
                          )
                        : t('ইউজার ও রোল', 'Users & Roles'),
                    icon: UserCog,
                  },
                  {
                    id: 'complaints' as const,
                    label: (() => {
                      const pendingCount = complaints.filter(
                        (c) => c.status === 'pending',
                      ).length;
                      return pendingCount > 0
                        ? t(
                            `অভিযোগ বক্স (${pendingCount})`,
                            `Complaint Box (${pendingCount})`,
                          )
                        : t('অভিযোগ বক্স', 'Complaint Box');
                    })(),
                    icon: MessageSquareWarning,
                  },
                ]
              : []),
            {
              id: 'import',
              label: t('ছবি ও বাল্ক ইম্পোর্ট', 'Photo & Bulk Import'),
              icon: Upload,
            },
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
        <div className="space-y-6">
          {/* Visual Analytics Charts Row (BSPI Technologies, Roles & Shifts) */}
          <div className="grid lg:grid-cols-12 gap-6 items-start">
            <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                    <BarChart3 className="w-4 h-4 text-blue-700 shrink-0" />
                    <span>
                      {t(
                        'টেকনোলজি অনুযায়ী শিক্ষার্থী ও শিক্ষক অনুপাত',
                        'Students & Faculty Distribution by Technology',
                      )}
                    </span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {t(
                      'BSPI কাপ্তাই-এর ৬টি অফিসিয়াল টেকনোলজির তুলনামূলক চিত্র',
                      'Proportional comparison across BSPI Kaptai’s 6 official technologies',
                    )}
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                {(() => {
                  const maxTotal = Math.max(
                    1,
                    ...BSPI_DEPARTMENTS.map((d) => {
                      const r = observationStats.deptCounts.get(d);
                      return Math.max(r?.students ?? 0, (r?.faculty ?? 0) * 5);
                    }),
                  );
                  return BSPI_DEPARTMENTS.map((dept) => {
                    const row = observationStats.deptCounts.get(dept) ?? {
                      students: 0,
                      faculty: 0,
                      routines: 0,
                    };
                    const studentPct =
                      row.students > 0
                        ? Math.max(4, Math.round((row.students / maxTotal) * 100))
                        : 0;
                    const facultyPct =
                      row.faculty > 0
                        ? Math.max(4, Math.round(((row.faculty * 5) / maxTotal) * 100))
                        : 0;
                    return (
                      <div key={dept} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => {
                              setStudentDeptFilter(dept);
                              setStudentShiftFilter('All');
                              setStudentSemesterFilter('All');
                              setStudentSectionFilter('All');
                              setSubTab('students');
                            }}
                            className="font-semibold text-slate-800 hover:text-blue-700 truncate text-left cursor-pointer"
                          >
                            {localizeDepartment(dept, lang)}
                          </button>
                          <span className="font-mono text-[11px] text-slate-600 tabular-nums shrink-0">
                            {t(
                              `${row.students} শিক্ষার্থী · ${row.faculty} শিক্ষক`,
                              `${row.students} students · ${row.faculty} faculty`,
                            )}
                          </span>
                        </div>
                        <div className="space-y-1">
                          <div className="h-2 w-full rounded bg-slate-100 overflow-hidden">
                            <div
                              className="h-full rounded bg-blue-700 transition-all duration-300"
                              style={{ width: `${studentPct}%` }}
                            />
                          </div>
                          {row.faculty > 0 && (
                            <div className="h-1.5 w-full rounded bg-slate-100 overflow-hidden">
                              <div
                                className="h-full rounded bg-emerald-600 transition-all duration-300"
                                style={{ width: `${facultyPct}%` }}
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>

              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-4 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-blue-700 inline-block" />
                  {t('শিক্ষার্থী সংখ্যা', 'Students')}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" />
                  {t('শিক্ষক সংখ্যা (আপেক্ষিক স্কেল)', 'Faculty (relative scale)')}
                </span>
              </div>
            </section>

            {/* Right 5 Cols: Role Distribution + Shift Split */}
            <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-slate-900">
                  {t('অ্যাকাউন্ট রোল ও শিফট বিভাজন', 'Role & Shift Breakdown')}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {t(
                    'সক্রিয় ব্যবহারকারী ও ১ম / ২য় শিফট অনুপাত',
                    'Registered accounts and 1st / 2nd Shift split',
                  )}
                </p>
              </div>

              {/* Role Bars */}
              <div className="space-y-2.5">
                {(
                  [
                    {
                      role: 'student' as const,
                      count: observationStats.roleCounts.student,
                      color: 'bg-blue-700',
                    },
                    {
                      role: 'teacher' as const,
                      count: observationStats.roleCounts.teacher,
                      color: 'bg-emerald-600',
                    },
                    {
                      role: 'manager' as const,
                      count: observationStats.roleCounts.manager,
                      color: 'bg-amber-600',
                    },
                    {
                      role: 'admin' as const,
                      count: observationStats.roleCounts.admin,
                      color: 'bg-slate-800',
                    },
                  ] as const
                ).map((item) => {
                  const totalRoles = Math.max(1, directoryProfiles.length);
                  const pct = Math.round((item.count / totalRoles) * 100);
                  return (
                    <div key={item.role} className="space-y-1">
                      <div className="flex items-center justify-between text-xs tabular-nums">
                        <span className="font-medium text-slate-700">
                          {localizeRole(item.role, lang)}
                        </span>
                        <span className="font-mono font-semibold text-slate-900">
                          {item.count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 w-full rounded bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded ${item.color} transition-all duration-300`}
                          style={{ width: `${item.count > 0 ? Math.max(4, pct) : 0}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Shift Split Bar */}
              <div className="pt-4 border-t border-slate-200 space-y-2">
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="font-semibold text-slate-800">
                    {t('শিক্ষার্থী শিফট অনুপাত', 'Student Shift Split')}
                  </span>
                  <span className="font-mono text-slate-600">
                    {t(
                      `১ম: ${observationStats.firstShift} · ২য়: ${observationStats.secondShift}`,
                      `1st: ${observationStats.firstShift} · 2nd: ${observationStats.secondShift}`,
                    )}
                  </span>
                </div>
                {(() => {
                  const totalShift =
                    observationStats.firstShift + observationStats.secondShift;
                  const firstPct =
                    totalShift > 0
                      ? Math.round((observationStats.firstShift / totalShift) * 100)
                      : 50;
                  const secondPct = totalShift > 0 ? 100 - firstPct : 50;
                  return (
                    <>
                      <div className="h-3 w-full rounded bg-slate-100 overflow-hidden flex">
                        <div
                          className="h-full bg-blue-700 transition-all duration-300"
                          style={{ width: `${firstPct}%` }}
                        />
                        <div
                          className="h-full bg-sky-500 transition-all duration-300"
                          style={{ width: `${secondPct}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-600 tabular-nums">
                        <span>
                          {t(`১ম শিফট (${firstPct}%)`, `1st Shift (${firstPct}%)`)}
                        </span>
                        <span>
                          {t(`২য় শিফট (${secondPct}%)`, `2nd Shift (${secondPct}%)`)}
                        </span>
                      </div>
                    </>
                  );
                })()}
              </div>
            </section>
          </div>

          <div className="grid lg:grid-cols-12 gap-6 items-start">
            {/* 6-Technology Breakdown Table */}
            <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-slate-900">
                    {t('৬টি টেকনোলজি অনুযায়ী জনবল', 'Headcount across 6 Technologies')}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {t(
                      'সংখ্যায় ক্লিক করলে ওই টেকনোলজির তালিকা খুলবে',
                      'Click any count to jump directly to that technology',
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSubTab('import')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>{t('ইম্পোর্ট সেন্টার', 'Import Studio')}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-2.5 px-4">{t('টেকনোলজি', 'Technology')}</th>
                      <th className="py-2.5 px-4 text-right">{t('শিক্ষার্থী', 'Students')}</th>
                      <th className="py-2.5 px-4 text-right">{t('শিক্ষক', 'Faculty')}</th>
                      <th className="py-2.5 px-4 text-right">{t('রুটিন', 'Routines')}</th>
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
                            {localizeDepartment(dept, lang)}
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
                              {t(`${row.students} জন`, `${row.students}`)}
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
                              {t(`${row.faculty} জন`, `${row.faculty}`)}
                            </button>
                          </td>
                          <td className="py-2.5 px-4 text-right text-slate-600">
                            {t(`${row.routines}টি`, `${row.routines}`)}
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
                    {t('সেমিস্টারভিত্তিক শিক্ষার্থী', 'Students by Semester')}
                  </h2>
                  <span className="text-xs text-slate-500 tabular-nums">
                    {t('১ম – ৮ম', '1st – 8th')}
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
                        {localizeSemester(sem, lang)}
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
                    {t('দ্রুত মডিউল নেভিগেশন', 'Quick Navigation')}
                  </h2>
                  {isSuperAdmin && (
                    <button
                      type="button"
                      onClick={() => setSubTab('roles')}
                      className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                    >
                      {t('রোল সেটিংস', 'Role Settings')}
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
                    <span>{t('নোটিশ বোর্ড', 'Notice Board')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('routines')}
                    className="p-3 rounded-lg border border-slate-200 hover:border-blue-300 hover:bg-slate-50 flex items-center gap-2 text-slate-800 cursor-pointer"
                  >
                    <CalendarDays className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                    <span>{t('ক্লাস রুটিন', 'Class Routines')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('student-directory')}
                    className="p-3 rounded-lg border border-slate-200 hover:border-blue-300 hover:bg-slate-50 flex items-center gap-2 text-slate-800 cursor-pointer"
                  >
                    <Users className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                    <span>{t('শিক্ষার্থী ডিরেক্টরি', 'Student Directory')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('lost-found')}
                    className="p-3 rounded-lg border border-slate-200 hover:border-blue-300 hover:bg-slate-50 flex items-center gap-2 text-slate-800 cursor-pointer"
                  >
                    <PackageSearch className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                    <span>{t('হারানো ও পাওয়া', 'Lost & Found')}</span>
                  </button>
                </div>
              </section>
            </div>
          </div>

          {/* Admin Activity / Audit Log (Super Admin Only) */}
          {isSuperAdmin && (
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                    <History className="w-4 h-4 text-blue-700 shrink-0" />
                    <span>
                      {t('অ্যাডমিন কার্যকলাপ ও অডিট লগ', 'Admin Activity & Audit Log')}
                    </span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {t(
                      'রোল পরিবর্তন, ইউজার নিয়ন্ত্রণ, বাল্ক ইম্পোর্ট ও ডিরেক্টরি ডিলিট কার্যক্রমের অপরিবর্তনীয় রেকর্ড',
                      'Immutable audit trail of role changes, user management, bulk imports, and deletions',
                    )}
                  </p>
                </div>
                <span className="text-xs font-mono text-slate-500 tabular-nums shrink-0">
                  {t(`${auditLogs.length}টি এন্ট্রি`, `${auditLogs.length} entries`)}
                </span>
              </div>

              {loadingAuditLogs ? (
                <div className="p-6 text-xs text-slate-500">
                  {t('অডিট লগ লোড হচ্ছে...', 'Loading audit log...')}
                </div>
              ) : auditLogs.length === 0 ? (
                <div className="p-6 text-xs text-slate-500">
                  {t(
                    'এখনো কোনো অ্যাডমিন অ্যাকশন রেকর্ড হয়নি। রোল পরিবর্তন, বাল্ক ইম্পোর্ট বা অ্যাকাউন্ট আপডেট করলে এখানে স্বয়ংক্রিয়ভাবে যুক্ত হবে।',
                    'No admin audit events recorded yet. Role updates, bulk imports, and account actions will appear here automatically.',
                  )}
                </div>
              ) : (
                <div className="divide-y divide-slate-200 max-h-80 overflow-y-auto">
                  {auditLogs.map((entry) => (
                    <div
                      key={entry.id}
                      className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs hover:bg-slate-50/70"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="font-semibold text-slate-900 flex flex-wrap items-center gap-x-2">
                          <span className="text-blue-800">
                            {formatAuditActionLabel(entry.action, lang)}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="truncate">{entry.target_label}</span>
                        </p>
                        <p className="text-slate-500 truncate">
                          {entry.actor_name || entry.actor_email}
                          {entry.details ? ` — ${entry.details}` : ''}
                        </p>
                      </div>
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                        {formatAuditTimestamp(entry.created_at ?? '', lang)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* TAB 2: STUDENT MANAGEMENT */}
      {subTab === 'students' && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 tabular-nums">
                  {t('শিক্ষার্থী তালিকা', 'Student Directory')} ({filteredStudentRecords.length} /{' '}
                  {campusStudents.length})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {t(
                    'রোল, টেকনোলজি, শিফট, সেমিস্টার বা সেকশন অনুযায়ী খুঁজুন এবং সরাসরি এডিট করুন।',
                    'Search by roll, technology, shift, semester, or section and edit records directly.',
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setSubTab('import')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-blue-700" />
                  <span>{t('ছবি/বাল্ক ইম্পোর্ট', 'Photo/Bulk Import')}</span>
                </button>
                <button
                  type="button"
                  onClick={openNewStudentModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('+ নতুন শিক্ষার্থী', '+ Add Student')}</span>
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
                  placeholder={t(
                    'নাম, বোর্ড রোল, রেজি. বা সেশন...',
                    'Name, board roll, reg., or session...',
                  )}
                  className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                />
              </div>

              <select
                aria-label={t('টেকনোলজি ফিল্টার', 'Filter by technology')}
                value={studentDeptFilter}
                onChange={(e) => setStudentDeptFilter(e.target.value)}
                className="lg:col-span-3 px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
              >
                <option value="All">{t('সব টেকনোলজি (৬টি)', 'All Technologies (6)')}</option>
                {BSPI_DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {localizeDepartment(d, lang)}
                  </option>
                ))}
              </select>

              <select
                aria-label={t('শিফট ফিল্টার', 'Filter by shift')}
                value={studentShiftFilter}
                onChange={(e) => setStudentShiftFilter(e.target.value)}
                className="lg:col-span-2 px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
              >
                <option value="All">{t('সব শিফট', 'All Shifts')}</option>
                {SHIFTS.map((s) => (
                  <option key={s} value={s}>
                    {localizeShift(s, lang)}
                  </option>
                ))}
              </select>

              <select
                aria-label={t('সেমিস্টার ফিল্টার', 'Filter by semester')}
                value={studentSemesterFilter}
                onChange={(e) => setStudentSemesterFilter(e.target.value)}
                className="lg:col-span-2 px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
              >
                <option value="All">{t('সব সেমিস্টার', 'All Semesters')}</option>
                {SEMESTERS.map((sem) => (
                  <option key={sem} value={sem}>
                    {localizeSemester(sem, lang)}
                  </option>
                ))}
              </select>

              <select
                aria-label={t('সেকশন ফিল্টার', 'Filter by section')}
                value={studentSectionFilter}
                onChange={(e) => setStudentSectionFilter(e.target.value)}
                className="lg:col-span-1 px-2.5 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
              >
                <option value="All">{t('সেকশন', 'Section')}</option>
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
                  <span>{t('ফিল্টার রিসেট করুন', 'Reset filters')}</span>
                </button>
              </div>
            )}
          </div>

          {filteredStudentRecords.length === 0 ? (
            <div className="p-12 text-center space-y-2.5">
              <Users className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-semibold text-slate-800">
                {t('কোনো শিক্ষার্থীর তথ্য পাওয়া যায়নি', 'No students found')}
              </p>
              <p className="text-xs text-slate-500">
                {t(
                  'অন্য টেকনোলজি, শিফট বা সেমিস্টার বেছে দেখুন অথবা নতুন শিক্ষার্থী যুক্ত করুন।',
                  'Try another technology, shift, or semester, or add a new student.',
                )}
              </p>
              <button
                type="button"
                onClick={openNewStudentModal}
                className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('নতুন শিক্ষার্থী যুক্ত করুন', 'Add New Student')}</span>
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto max-h-[580px]">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 px-4">{t('রোল', 'Roll')}</th>
                    <th className="py-2.5 px-4">{t('শিক্ষার্থীর নাম', 'Student Name')}</th>
                    <th className="py-2.5 px-4">{t('টেকনোলজি', 'Technology')}</th>
                    <th className="py-2.5 px-4">{t('শিফট ও সেমিস্টার', 'Shift & Semester')}</th>
                    <th className="py-2.5 px-4">{t('সেকশন · সেশন', 'Section · Session')}</th>
                    <th className="py-2.5 px-4 text-right">{t('অ্যাকশন', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {filteredStudentRecords.slice(0, 240).map((s) => {
                    const delKey = `student:${s.id}`;
                    const confirming = confirmDeleteKey === delKey;
                    const batchSession = [
                      s.section
                        ? t(`সেকশন: ${s.section}`, `Sec: ${s.section}`)
                        : t('সেকশন: নির্ধারিত নয়', 'Sec: N/A'),
                      s.batch ? t(`ব্যাচ: ${s.batch}`, `Batch: ${s.batch}`) : '',
                      s.session ? t(`সেশন: ${s.session}`, `Session: ${s.session}`) : '',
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
                          {localizeDepartment(s.department, lang)}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap tabular-nums">
                          {localizeShift(s.shift, lang)} ·{' '}
                          {localizeSemester(s.semester, lang)}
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
                                aria-label={t('বায়োডাটা দেখুন', 'View bio-data')}
                                title={t('বায়োডাটা দেখুন', 'View bio-data')}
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
                              aria-label={t('সম্পাদনা', 'Edit')}
                              title={t('তথ্য এডিট করুন', 'Edit record')}
                            >
                              <Pencil className="w-3 h-3" />
                              <span>{t('এডিট', 'Edit')}</span>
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
                                  {t('নিশ্চিত?', 'Confirm?')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteKey(null)}
                                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                                  aria-label={t('বাতিল', 'Cancel')}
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
                                aria-label={t('মুছুন', 'Delete')}
                                title={t('ডিলিট করুন', 'Delete record')}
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
                  {t('শিক্ষক ও অতিথি শিক্ষক', 'Faculty & Guest Teachers')} ({filteredFacultyRecords.length} /{' '}
                  {campusFaculty.length})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {t(
                    'নতুন শিক্ষক যোগ করুন, ডিপার্টমেন্ট বা শিফট পরিবর্তন করুন এবং বায়োডাটা আপডেট রাখুন।',
                    'Add faculty members, adjust technology or shift, and keep bio-data updated.',
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setImportKind('faculty');
                    setSubTab('import');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-blue-700" />
                  <span>{t('ছবি থেকে ইম্পোর্ট', 'Scan Faculty Photos')}</span>
                </button>
                <button
                  type="button"
                  onClick={openNewFacultyModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('+ নতুন শিক্ষক যোগ করুন', '+ Add Faculty')}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
              <div className="relative lg:col-span-5">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={facultySearch}
                  onChange={(e) => setFacultySearch(e.target.value)}
                  placeholder={t(
                    'শিক্ষকের নাম, পদবি, বিষয় বা ফোন...',
                    'Name, designation, subject, or phone...',
                  )}
                  className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>

              <select
                aria-label={t('শিক্ষকের টেকনোলজি ফিল্টার', 'Filter faculty by technology')}
                value={facultyDeptFilter}
                onChange={(e) => setFacultyDeptFilter(e.target.value)}
                className="lg:col-span-4 px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
              >
                <option value="All">{t('সব টেকনোলজি (৬টি)', 'All Technologies (6)')}</option>
                {BSPI_DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {localizeDepartment(d, lang)}
                  </option>
                ))}
              </select>

              <select
                aria-label={t('শিক্ষকের শিফট ফিল্টার', 'Filter faculty by shift')}
                value={facultyShiftFilter}
                onChange={(e) => setFacultyShiftFilter(e.target.value)}
                className="lg:col-span-3 px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
              >
                <option value="All">{t('সব শিফট', 'All Shifts')}</option>
                {FACULTY_SHIFTS.map((s) => (
                  <option key={s} value={s}>
                    {localizeShift(s, lang)}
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
                  <span>{t('ফিল্টার রিসেট করুন', 'Reset filters')}</span>
                </button>
              </div>
            )}
          </div>

          {filteredFacultyRecords.length === 0 ? (
            <div className="p-12 text-center space-y-2.5">
              <GraduationCap className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-semibold text-slate-800">
                {t('কোনো শিক্ষকের তথ্য পাওয়া যায়নি', 'No faculty records found')}
              </p>
              <p className="text-xs text-slate-500">
                {t(
                  'ফিল্টার পরিবর্তন করে দেখুন অথবা নতুন শিক্ষক যুক্ত করুন।',
                  'Try adjusting filters or add a new faculty member.',
                )}
              </p>
              <button
                type="button"
                onClick={openNewFacultyModal}
                className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('নতুন শিক্ষক যোগ করুন', 'Add Faculty')}</span>
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto max-h-[580px]">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 px-4">{t('শিক্ষক ও পদবি', 'Faculty & Designation')}</th>
                    <th className="py-2.5 px-4">{t('টেকনোলজি', 'Technology')}</th>
                    <th className="py-2.5 px-4">{t('শিফট', 'Shift')}</th>
                    <th className="py-2.5 px-4">{t('যোগাযোগ', 'Contact')}</th>
                    <th className="py-2.5 px-4 text-right">{t('অ্যাকশন', 'Actions')}</th>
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
                                {f.is_guest_teacher ? t(' · অতিথি', ' · Guest') : ''}
                                {f.verification_status === 'pending'
                                  ? t(' · অনুমোদন অপেক্ষমাণ', ' · Pending Approval')
                                  : ''}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-4 text-slate-700">
                          {localizeDepartment(f.department, lang)}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                          {localizeShift(f.shift, lang)}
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
                                title={t('শিক্ষক হিসেবে অনুমোদন করুন', 'Approve as teacher')}
                              >
                                <UserCheck className="w-3 h-3" />
                                <span>{t('অনুমোদন', 'Approve')}</span>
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
                                aria-label={t('বায়োডাটা দেখুন', 'View bio-data')}
                                title={t('বায়োডাটা দেখুন', 'View bio-data')}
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
                              aria-label={t('সম্পাদনা', 'Edit')}
                              title={t('তথ্য এডিট করুন', 'Edit record')}
                            >
                              <Pencil className="w-3 h-3" />
                              <span>{t('এডিট', 'Edit')}</span>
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
                                  {t('নিশ্চিত?', 'Confirm?')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteKey(null)}
                                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                                  aria-label={t('বাতিল', 'Cancel')}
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
                                aria-label={t('মুছুন', 'Delete')}
                                title={t('ডিলিট করুন', 'Delete record')}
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
                    {t(
                      `নতুন শিক্ষক নিবন্ধন অনুমোদন (${pendingFacultyApprovals.length})`,
                      `Pending Teacher Approvals (${pendingFacultyApprovals.length})`,
                    )}
                  </span>
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  {t(
                    'অনুমোদন করলে তাদের শিক্ষক প্যানেল চালু হবে।',
                    'Approving unlocks their Teacher Workspace access.',
                  )}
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
                          {f.is_guest_teacher
                            ? t(' (অতিথি শিক্ষক)', ' (Guest Teacher)')
                            : ''}{' '}
                          · {localizeDepartment(f.department, lang)} ·{' '}
                          {localizeShift(f.shift, lang)}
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
                          <span>{t('বায়োডাটা', 'Bio-Data')}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={updatingRoleFor === f.id}
                        onClick={() => void handleApprovePendingTeacher(f)}
                        className="px-3.5 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                      >
                        {updatingRoleFor === f.id
                          ? t('অনুমোদন হচ্ছে...', 'Approving...')
                          : t('শিক্ষক অনুমোদন করুন', 'Approve Teacher')}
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
                <span>
                  {t(
                    'ইমেইল দিয়ে নতুন রোল বা অ্যাক্সেস প্রদান',
                    'Assign Role or Access by Email',
                  )}
                </span>
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                {t(
                  'নিবন্ধিত ইউজার অথবা ভবিষ্যতে সাইন-আপ করবেন এমন ব্যক্তির ইমেইলে রোল নির্ধারণ করুন।',
                  'Assign a role to an existing user or pre-authorize an email before they sign up.',
                )}
              </p>
            </div>

            <div className="grid sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-5">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('ইমেইল অথবা Firebase UID', 'Email or Firebase UID')}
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
                  {t('নির্ধারিত রোল', 'Assigned Role')}
                </label>
                <select
                  aria-label={t('নির্ধারিত রোল', 'Assigned Role')}
                  value={roleTargetValue}
                  onChange={(e) => setRoleTargetValue(e.target.value as UserRole)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="manager">{localizeRole('manager', lang)}</option>
                  <option value="teacher">{localizeRole('teacher', lang)}</option>
                  <option value="admin">{localizeRole('admin', lang)}</option>
                  <option value="student">{localizeRole('student', lang)}</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('টেকনোলজি', 'Technology')}
                </label>
                <select
                  aria-label={t('ডিপার্টমেন্ট', 'Department')}
                  value={roleDeptValue}
                  onChange={(e) =>
                    setRoleDeptValue(e.target.value as BspiDepartmentName)
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {BSPI_DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>
                      {localizeDepartment(d, lang)}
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
                  {updatingRoleFor
                    ? t('প্রসেস হচ্ছে...', 'Processing...')
                    : t('অ্যাক্সেস দিন', 'Grant Access')}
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
                    {t(
                      `অপেক্ষমাণ রোল আমন্ত্রণ (${pendingInvites.length})`,
                      `Pending Role Invites (${pendingInvites.length})`,
                    )}
                  </h3>
                  <p className="text-xs text-slate-600">
                    {t(
                      'প্রথম ভেরিফায়েড সাইন-ইনের সাথে সাথেই এই রোল স্বয়ংক্রিয়ভাবে সক্রিয় হবে।',
                      'Automatically activated on their first verified sign-in.',
                    )}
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
                        {t('নির্ধারিত রোল:', 'Role:')}{' '}
                        <span className="font-semibold text-blue-800">
                          {localizeRole(invite.role, lang)}
                        </span>{' '}
                        · {localizeDepartment(invite.department, lang)}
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
                          ? t('বাতিল হচ্ছে...', 'Revoking...')
                          : t('বাতিল করুন', 'Revoke')}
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
                    {t(
                      `নিবন্ধিত ব্যবহারকারী ও রোল (${filteredDirectoryProfiles.length})`,
                      `Registered Users & Roles (${filteredDirectoryProfiles.length})`,
                    )}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {t(
                      `ড্রপডাউন থেকে রোল বেছে নিলেই সাথে সাথে সেভ হবে। নিজের ও মূল অ্যাডমিনের (${BOOTSTRAPPED_ADMIN_EMAIL}) অ্যাকাউন্ট সুরক্ষিত।`,
                      `Selecting a role from the dropdown saves immediately. Your account and the primary admin (${BOOTSTRAPPED_ADMIN_EMAIL}) are protected.`,
                    )}
                  </p>
                </div>

                <div className="relative sm:w-72">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={roleSearch}
                    onChange={(e) => setRoleSearch(e.target.value)}
                    placeholder={t(
                      'নাম, ইমেইল, রোল নম্বর বা টেকনোলজি...',
                      'Search name, email, roll, or tech...',
                    )}
                    className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    {
                      id: 'all',
                      label: t(
                        `সব (${directoryProfiles.length})`,
                        `All (${directoryProfiles.length})`,
                      ),
                    },
                    {
                      id: 'student',
                      label: t(
                        `শিক্ষার্থী (${observationStats.roleCounts.student})`,
                        `Student (${observationStats.roleCounts.student})`,
                      ),
                    },
                    {
                      id: 'teacher',
                      label: t(
                        `শিক্ষক (${observationStats.roleCounts.teacher})`,
                        `Teacher (${observationStats.roleCounts.teacher})`,
                      ),
                    },
                    {
                      id: 'manager',
                      label: t(
                        `ম্যানেজার (${observationStats.roleCounts.manager})`,
                        `Manager (${observationStats.roleCounts.manager})`,
                      ),
                    },
                    {
                      id: 'admin',
                      label: t(
                        `অ্যাডমিন (${observationStats.roleCounts.admin})`,
                        `Admin (${observationStats.roleCounts.admin})`,
                      ),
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
              <div className="p-8 text-center text-xs text-slate-500 space-y-2.5">
                <p>
                  {roleFilterTab !== 'all' && roleSearch.trim()
                    ? t(
                        'নির্বাচিত রোল ফিল্টারে এই নামে, ইমেইলে বা রোল নম্বরে কোনো ব্যবহারকারী পাওয়া যায়নি।',
                        'No registered user matched this search within the selected role filter.',
                      )
                    : t(
                        'এই ফিল্টারে কোনো নিবন্ধিত ব্যবহারকারী পাওয়া যায়নি।',
                        'No registered users found in this filter.',
                      )}
                </p>
                {(roleFilterTab !== 'all' || roleSearch.trim() !== '') && (
                  <button
                    type="button"
                    onClick={() => {
                      setRoleFilterTab('all');
                      if (roleFilterTab === 'all') {
                        setRoleSearch('');
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 font-semibold hover:bg-slate-100 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>
                      {roleFilterTab !== 'all'
                        ? t('সব রোলের মধ্যে দেখুন', 'Show all roles')
                        : t('সার্চ রিসেট করুন', 'Reset search')}
                    </span>
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[540px]">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-2.5 px-4">
                        {t('ব্যবহারকারী, ইমেইল ও রোল', 'User, Email & Roll')}
                      </th>
                      <th className="py-2.5 px-4">
                        {t('টেকনোলজি ও শিফট', 'Technology & Shift')}
                      </th>
                      <th className="py-2.5 px-4">
                        {t('বর্তমান রোল ও অবস্থা', 'Role & Status')}
                      </th>
                      <th className="py-2.5 px-4 text-right">
                        {t('দ্রুত রোল ও নিয়ন্ত্রণ', 'Quick Role & Actions')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs">
                    {filteredDirectoryProfiles.map((member) => {
                      const isSelf = member.uid === profile.uid;
                      const isBootAdmin =
                        member.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;
                      const locked = isSelf || isBootAdmin;
                      const isBusy =
                        updatingRoleFor === member.uid ||
                        managingUserFor === member.uid;
                      const isDisabled = member.status === 'disabled';
                      const matchedStudent =
                        studentByUidAndEmail.byUid.get(member.uid) ??
                        (member.email
                          ? studentByUidAndEmail.byEmail.get(
                              member.email.toLowerCase(),
                            )
                          : undefined);

                      return (
                        <tr
                          key={member.uid}
                          className={
                            isDisabled
                              ? 'bg-amber-50/35 hover:bg-amber-50/55'
                              : 'hover:bg-slate-50/70'
                          }
                        >
                          <td className="py-3 px-4">
                            <p className="font-semibold text-slate-900">
                              {member.full_name}
                              {isSelf ? t(' (আপনি)', ' (You)') : ''}
                            </p>
                            <p className="font-mono text-[11px] text-slate-500 mt-0.5">
                              {member.email}
                              {matchedStudent?.roll_number
                                ? ` · ${t('রোল', 'Roll')}: ${matchedStudent.roll_number}`
                                : ''}
                            </p>
                          </td>
                          <td className="py-3 px-4 text-slate-600">
                            <span>{localizeDepartment(member.department, lang)}</span>
                            {member.shift && (
                              <span className="text-slate-400">
                                {' '}
                                · {localizeShift(member.shift, lang)}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span className="font-semibold text-slate-800">
                              {localizeRole(member.role, lang)}
                            </span>
                            {isDisabled ? (
                              <span className="block text-[11px] font-semibold text-amber-700 mt-0.5">
                                {t('নিষ্ক্রিয় (Disabled)', 'Disabled')}
                              </span>
                            ) : (
                              <span className="block text-[11px] text-emerald-700 mt-0.5">
                                {t('সক্রিয়', 'Active')}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {locked ? (
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-800">
                                <Lock className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  {t('সুরক্ষিত অ্যাকাউন্ট', 'Protected Account')}
                                </span>
                              </span>
                            ) : (
                              <div className="inline-flex items-center justify-end gap-1.5">
                                {isBusy && (
                                  <span className="text-[11px] font-medium text-blue-700 mr-1">
                                    {t('সেভ হচ্ছে...', 'Saving...')}
                                  </span>
                                )}
                                <select
                                  aria-label={`${member.full_name} ${t('রোল', 'role')}`}
                                  value={member.role}
                                  disabled={locked || isBusy}
                                  onChange={(e) => {
                                    const nextRole = e.target.value as UserRole;
                                    if (nextRole !== member.role) {
                                      void handleAssignRole(
                                        {
                                          uid: member.uid,
                                          email: member.email,
                                          label: member.full_name,
                                        },
                                        nextRole,
                                      );
                                    }
                                  }}
                                  className="px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white disabled:opacity-50"
                                >
                                  <option value="student">
                                    {localizeRole('student', lang)}
                                  </option>
                                  <option value="teacher">
                                    {localizeRole('teacher', lang)}
                                  </option>
                                  <option value="manager">
                                    {localizeRole('manager', lang)}
                                  </option>
                                  <option value="admin">
                                    {localizeRole('admin', lang)}
                                  </option>
                                </select>

                                {isDisabled ? (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      void handleManageUserAction(member, 'enable')
                                    }
                                    title={t('অ্যাকাউন্ট পুনরায় চালু করুন', 'Restore user account')}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-semibold hover:bg-emerald-100 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                    <span>{t('চালু করুন', 'Restore')}</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      setUserActionConfirm({
                                        member,
                                        mode: 'disable',
                                        deleteDirectoryRecords: false,
                                      })
                                    }
                                    title={t('অ্যাকাউন্ট নিষ্ক্রিয় / আর্কাইভ করুন', 'Disable / archive user')}
                                    aria-label={t('অ্যাকাউন্ট নিষ্ক্রিয় করুন', 'Disable user')}
                                    className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-amber-700 hover:border-amber-200 hover:bg-amber-50 disabled:opacity-50 cursor-pointer"
                                  >
                                    <UserX className="w-3.5 h-3.5" />
                                  </button>
                                )}

                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    setUserActionConfirm({
                                      member,
                                      mode: 'delete',
                                      deleteDirectoryRecords: false,
                                    })
                                  }
                                  title={t('ইউজার ডিলিট করুন', 'Delete user')}
                                  aria-label={t('ইউজার ডিলিট করুন', 'Delete user')}
                                  className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-red-700 hover:border-red-200 hover:bg-red-50 disabled:opacity-50 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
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

          {/* Safe User Disable / Delete Confirmation Modal */}
          {userActionConfirm && (
            <div
              role="dialog"
              aria-modal="true"
              className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
            >
              <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-xl p-5 sm:p-6 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        userActionConfirm.mode === 'delete'
                          ? 'bg-red-50 text-red-700 border border-red-200'
                          : 'bg-amber-50 text-amber-700 border border-amber-200'
                      }`}
                    >
                      {userActionConfirm.mode === 'delete' ? (
                        <AlertTriangle className="w-4 h-4" />
                      ) : (
                        <UserX className="w-4 h-4" />
                      )}
                    </div>
                    <div>
                      <h4 className="text-sm sm:text-base font-bold text-slate-900">
                        {userActionConfirm.mode === 'delete'
                          ? t('ইউজার স্থায়ীভাবে ডিলিট করবেন?', 'Delete User Account?')
                          : t('ইউজার সাময়িকভাবে নিষ্ক্রিয় করবেন?', 'Disable User Account?')}
                      </h4>
                      <p className="text-xs text-slate-500">
                        {userActionConfirm.member.full_name} ·{' '}
                        <span className="font-mono">{userActionConfirm.member.email}</span>
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setUserActionConfirm(null)}
                    disabled={managingUserFor !== null}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                    aria-label={t('বন্ধ করুন', 'Close')}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  {userActionConfirm.mode === 'delete'
                    ? t(
                        'স্থায়ীভাবে ডিলিট করলে এই ইউজারের অ্যাকাউন্ট ও প্রোফাইল মুছে যাবে। আপনি চাইলে ডিলিট করার বদলে সাময়িকভাবে নিষ্ক্রিয় (Disable) করে রাখতে পারেন যাতে পরবর্তীতে আবার চালু করা যায়।',
                        'Permanent deletion removes this user’s login account and profile. If you only want to pause access reversibly, disable the account instead.',
                      )
                    : t(
                        'নিষ্ক্রিয় করলে ইউজার CampusOS-এ প্রবেশ করতে পারবেন না, তবে তার একাডেমিক রেকর্ড ও প্রোফাইল সংরক্ষিত থাকবে এবং যেকোনো সময় পুনরায় চালু করা যাবে।',
                        'Disabling blocks access to CampusOS while preserving their records so you can restore access anytime.',
                      )}
                </p>

                {userActionConfirm.mode === 'delete' && (
                  <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={userActionConfirm.deleteDirectoryRecords}
                      onChange={(e) =>
                        setUserActionConfirm((prev) =>
                          prev
                            ? {
                                ...prev,
                                deleteDirectoryRecords: e.target.checked,
                              }
                            : null,
                        )
                      }
                      className="mt-0.5 w-4 h-4 rounded border-slate-300 text-red-600"
                    />
                    <span>
                      {t(
                        'ডিরেক্টরি থেকে সংশ্লিষ্ট শিক্ষার্থী বা শিক্ষকের বায়োডাটা রেকর্ডও মুছে ফেলুন (ঐচ্ছিক)',
                        'Also delete linked Student/Faculty directory bio-data record (optional)',
                      )}
                    </span>
                  </label>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    disabled={managingUserFor !== null}
                    onClick={() => setUserActionConfirm(null)}
                    className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    {t('বাতিল', 'Cancel')}
                  </button>

                  {userActionConfirm.mode === 'delete' && (
                    <button
                      type="button"
                      disabled={managingUserFor !== null}
                      onClick={() =>
                        void handleManageUserAction(
                          userActionConfirm.member,
                          'disable',
                        )
                      }
                      className="px-3.5 py-2 rounded-lg border border-amber-300 bg-amber-50 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      {t('বদলে নিষ্ক্রিয় করুন', 'Disable Instead')}
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={managingUserFor !== null}
                    onClick={() =>
                      void handleManageUserAction(
                        userActionConfirm.member,
                        userActionConfirm.mode,
                        userActionConfirm.deleteDirectoryRecords,
                      )
                    }
                    className={`px-4 py-2 rounded-lg text-xs font-semibold text-white disabled:opacity-50 cursor-pointer whitespace-nowrap ${
                      userActionConfirm.mode === 'delete'
                        ? 'bg-red-700 hover:bg-red-800'
                        : 'bg-amber-700 hover:bg-amber-800'
                    }`}
                  >
                    {managingUserFor === userActionConfirm.member.uid
                      ? t('প্রসেস হচ্ছে...', 'Processing...')
                      : userActionConfirm.mode === 'delete'
                        ? t('নিশ্চিত ডিলিট করুন', 'Confirm Delete')
                        : t('নিশ্চিত নিষ্ক্রিয় করুন', 'Confirm Disable')}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4B: ADMIN-ONLY COMPLAINT BOX MODERATION */}
      {subTab === 'complaints' && isSuperAdmin && (
        <AdminComplaintsTab
          profile={profile}
          complaints={complaints}
          loading={loadingComplaints}
        />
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
                  <span>
                    {t(
                      'ছবি স্ক্যান ও বাল্ক ইম্পোর্ট স্টুডিও',
                      'Image Scan & Bulk Import Studio',
                    )}
                  </span>
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 mt-1">
                  {t(
                    'রোল শিট, শিক্ষক পরিচিতি ছবির গ্যালারি (একসাথে একাধিক ছবি) বা CSV/Excel ফাইল দিন—পাশাপাশি নিচ থেকে টেকনোলজি ও শিফট আগে বা পরে সেট করুন।',
                    'Upload roll sheets, multiple faculty portrait-grid photos at once, or CSV/Excel files—and optionally set technology or shift overrides before or after scanning.',
                  )}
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
                    <span>{t('শিক্ষার্থী', 'Students')}</span>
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
                    <span>{t('শিক্ষক', 'Faculty')}</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => handleDownloadSampleCsv(importKind)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-blue-700" />
                  <span>{t('নমুনা CSV', 'Sample CSV')}</span>
                </button>
              </div>
            </div>

            {importKind === 'faculty' && (
              <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 text-xs text-slate-700 space-y-1">
                <p className="font-bold text-slate-900 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                  <span>
                    {t(
                      'একাধিক বিভাগের পরিচিতি পাতা ও ছবির পোর্ট্রেট কার্ড স্ক্যান সাপোর্ট',
                      'Multi-Photo Faculty Showcase & Portrait Grid Extraction',
                    )}
                  </span>
                </p>
                <p>
                  {t(
                    'ম্যাগাজিন/স্যুভেনিরের "কম্পিউটার বিভাগের পরিচিতি" ধরনের একাধিক পাতা একসাথে সিলেক্ট করলে AI প্রতিটি কার্ডের নাম, পদবি, খন্ডকালীন/অতিথি স্ট্যাটাস এবং মুখের ছবি স্বয়ংক্রিয়ভাবে ক্রপ করে বসাবে। প্রিভিউ থেকে অবাঞ্ছিত সারি (যেমন অফিস সহায়ক) বাদ দিয়ে সেভ করুন।',
                    'Select one or multiple department faculty pages together. AI extracts names, designations, guest/part-time teacher flags, and automatically crops each portrait photo. Review and remove non-teaching staff before saving.',
                  )}
                </p>
              </div>
            )}

            {/* Step 2: Dedicated Shift / Section / Semester / Session Controls (Pre & Post Upload) */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                    {importKind === 'faculty'
                      ? t(
                          'টেকনোলজি ও শিফট তথ্য (ছবি বা ফাইল দেওয়ার আগে/পরে সেট করুন)',
                          'Technology & Shift Defaults (Before or After Upload)',
                        )
                      : t(
                          'শিফট, সেকশন ও সেমিস্টার তথ্য (ছবি বা ফাইল দেওয়ার আগে/পরে সেট করুন)',
                          'Shift, Section & Semester Defaults (Before or After Upload)',
                        )}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {t(
                      'খালি রাখলে ছবি বা ফাইল থেকে স্বয়ংক্রিয়ভাবে নেওয়া হবে; এখানে কিছু নির্বাচন করলে সেটি সব সারিতে যুক্ত হবে।',
                      'Leave blank to auto-detect from each photo or file; selecting a value overrides all rows in the preview.',
                    )}
                  </p>
                </div>
                {hasImportDefaults && (
                  <button
                    type="button"
                    onClick={clearImportDefaults}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{t('স্বয়ংক্রিয় মোডে ফেরান', 'Reset to Auto-Detect')}</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
                <div className="lg:col-span-2">
                  <label
                    htmlFor="imp-dept"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {t('টেকনোলজি / ডিপার্টমেন্ট', 'Technology / Department')}
                  </label>
                  <select
                    id="imp-dept"
                    value={importDeptOverride}
                    onChange={(e) =>
                      handleImportOverrideChange({ department: e.target.value })
                    }
                    className="w-full px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                  >
                    <option value="">
                      {t('ছবি/ফাইল থেকে স্বয়ংক্রিয়', 'Auto-detect from photo/file')}
                    </option>
                    {BSPI_DEPARTMENTS.map((dept) => (
                      <option key={dept} value={dept}>
                        {localizeDepartment(dept, lang)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="imp-shift"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {t('শিফট', 'Shift')}
                  </label>
                  <select
                    id="imp-shift"
                    value={importShiftOverride}
                    onChange={(e) =>
                      handleImportOverrideChange({ shift: e.target.value })
                    }
                    className="w-full px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                  >
                    <option value="">
                      {importKind === 'faculty'
                        ? t('স্বয়ংক্রিয় (উভয় শিফট)', 'Auto (Both Shifts)')
                        : t('স্বয়ংক্রিয়', 'Auto')}
                    </option>
                    {(importKind === 'faculty' ? FACULTY_SHIFTS : SHIFTS).map(
                      (sh) => (
                        <option key={sh} value={sh}>
                          {localizeShift(sh, lang)}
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
                        {t('সেমিস্টার', 'Semester')}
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
                        <option value="">
                          {t('স্বয়ংক্রিয় / নির্বাচন', 'Auto / Select')}
                        </option>
                        {SEMESTERS.map((sem) => (
                          <option key={sem} value={sem}>
                            {localizeSemester(sem, lang)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="imp-section"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        {t('সেকশন (ঐচ্ছিক)', 'Section (Optional)')}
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
                        placeholder={t('যেমন: A / B', 'e.g. A / B')}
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
                        {t('সেশন / ব্যাচ', 'Session / Batch')}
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
                          aria-label={t('সেশন', 'Session')}
                          className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                        />
                        <input
                          type="text"
                          maxLength={30}
                          value={importBatchOverride}
                          onChange={(e) =>
                            handleImportOverrideChange({ batch: e.target.value })
                          }
                          placeholder={t('ব্যাচ', 'Batch')}
                          aria-label={t('ব্যাচ', 'Batch')}
                          className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                        />
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Step 3: Multi-Image & Bulk File Upload Box */}
            <div className="border-2 border-dashed border-slate-300 rounded-xl p-6 text-center bg-slate-50/70 space-y-3.5">
              <div className="flex items-center justify-center gap-2 text-blue-700">
                <ImageIcon className="w-6 h-6" />
                <Upload className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  {selectedFileName
                    ? `${t('নির্বাচিত:', 'Selected:')} ${selectedFileName}`
                    : importKind === 'faculty'
                      ? t(
                          'শিক্ষক পরিচিতি ছবির এক বা একাধিক পাতা অথবা .csv, .xlsx, .json ফাইল দিন',
                          'Upload one or multiple faculty showcase photos or a .csv, .xlsx, .json file',
                        )
                      : t(
                          'রোল শিটের এক বা একাধিক ছবি অথবা .csv, .xlsx, .json ফাইল দিন',
                          'Upload one or multiple roll sheet photos or a .csv, .xlsx, .json file',
                        )}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {t(
                    'শুধুমাত্র BSPI-এর ৬টি আসল টেকনোলজি গ্রহণ করা হবে। আগে থাকা রেকর্ড নতুন তথ্য ও ছবিতে আপডেট হবে।',
                    'Only BSPI’s 6 official technologies are accepted. Existing matching records will update with newly extracted info and photos.',
                  )}
                </p>
              </div>

              <label className="inline-flex items-center justify-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoSaveScannedImage}
                  onChange={(e) => setAutoSaveScannedImage(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                />
                <span>
                  {t(
                    'একটি ছবি আপলোড করলেই সাথে সাথে ডাটাবেসে অটো-সেভ করুন (একাধিক ছবিতে প্রিভিউ দেখাবে)',
                    'Auto-save immediately when scanning a single photo (multi-photo scans open preview first)',
                  )}
                </span>
              </label>

              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 cursor-pointer shadow-xs">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {scanningImage
                      ? scanProgress
                        ? t(
                            `স্ক্যান হচ্ছে (${scanProgress.current}/${scanProgress.total})...`,
                            `Scanning (${scanProgress.current}/${scanProgress.total})...`,
                          )
                        : t('ছবি পড়া হচ্ছে...', 'Scanning photos...')
                      : importKind === 'faculty'
                        ? t(
                            'শিক্ষক পরিচিতি ছবি স্ক্যান (AI · একাধিক)',
                            'Scan Faculty Photos (AI · Multi)',
                          )
                        : t(
                            'ছবি থেকে স্ক্যান (AI · একাধিক)',
                            'Scan Sheet Photos (AI · Multi)',
                          )}
                  </span>
                  <input
                    ref={imageInputRef}
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => {
                      const imgFiles = Array.from(e.target.files ?? []);
                      if (imgFiles.length > 0) {
                        void handleSheetImageFiles(imgFiles, false);
                      }
                    }}
                    className="sr-only"
                    disabled={scanningImage || parsingFile || importingBatch}
                  />
                </label>

                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-blue-700" />
                  <span>
                    {parsingFile
                      ? t('ফাইল পড়া হচ্ছে...', 'Reading file...')
                      : t('CSV / Excel / JSON আপলোড', 'Upload CSV / Excel / JSON')}
                  </span>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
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
                    <span>{t('প্রিভিউ পরিষ্কার করুন', 'Clear Preview')}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Scanned Pages Summary & Multi-Photo Append Bar */}
            {(scannedImagePreviewUrl || scannedPages.length > 0) && (
              <div
                className={`rounded-xl border p-4 space-y-3 ${
                  scanErrorMessage && !scanningImage && !rawScannedSheet
                    ? 'border-red-200 bg-red-50/60'
                    : 'border-slate-200 bg-slate-50/70'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start sm:items-center gap-4 min-w-0">
                    {scannedImagePreviewUrl && (
                      <img
                        src={scannedImagePreviewUrl}
                        alt={t('স্ক্যান করা শিটের প্রিভিউ', 'Scanned sheet preview')}
                        className="w-20 h-24 object-cover rounded-lg border border-slate-200 bg-white shrink-0"
                      />
                    )}
                    <div className="space-y-1 min-w-0">
                      {scanningImage ? (
                        <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-blue-700 shrink-0 animate-pulse" />
                          <span>
                            {scanProgress
                              ? t(
                                  `AI দিয়ে ছবি বিশ্লেষণ ও পোর্ট্রেট ক্রপ হচ্ছে (${scanProgress.current}/${scanProgress.total}): ${scanProgress.fileName}`,
                                  `Analyzing photo & cropping portraits (${scanProgress.current}/${scanProgress.total}): ${scanProgress.fileName}`,
                                )
                              : t(
                                  'AI দিয়ে শিটের তথ্য বিশ্লেষণ করা হচ্ছে...',
                                  'Analyzing sheet data with AI...',
                                )}
                          </span>
                        </p>
                      ) : scanErrorMessage && !rawScannedSheet ? (
                        <>
                          <p className="text-xs font-bold text-red-800 flex items-center gap-1.5">
                            <AlertCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                            <span>
                              {t('ছবি স্ক্যান সম্পন্ন হয়নি', 'Image scan failed')}
                            </span>
                          </p>
                          <p className="text-xs text-red-700">{scanErrorMessage}</p>
                        </>
                      ) : rawScannedSheet ? (
                        <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                          <span>
                            {t(
                              `ছবি বিশ্লেষণ সম্পন্ন (${scannedPages.length || 1}টি পাতা)`,
                              `Scan complete (${scannedPages.length || 1} page${(scannedPages.length || 1) === 1 ? '' : 's'})`,
                            )}
                          </span>
                        </p>
                      ) : null}

                      {scannedSheetSummary && rawScannedSheet && (
                        <p className="text-xs text-slate-600">{scannedSheetSummary}</p>
                      )}
                      {autoSavedSummary && (
                        <p className="text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {t('ডাটাবেসে অটো-সেভ সম্পন্ন:', 'Auto-saved to database:')}{' '}
                            {autoSavedSummary.created > 0
                              ? t(
                                  `${autoSavedSummary.created}টি নতুন`,
                                  `${autoSavedSummary.created} created`,
                                )
                              : ''}
                            {autoSavedSummary.created > 0 &&
                            autoSavedSummary.updated > 0
                              ? t(' ও ', ' and ')
                              : ''}
                            {autoSavedSummary.updated > 0
                              ? t(
                                  `${autoSavedSummary.updated}টি আপডেট`,
                                  `${autoSavedSummary.updated} updated`,
                                )
                              : ''}
                          </span>
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {!scanningImage && !importingBatch && rawScannedSheet && (
                      <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-blue-200 bg-white text-blue-700 text-xs font-semibold hover:bg-blue-50 cursor-pointer whitespace-nowrap">
                        <Plus className="w-3.5 h-3.5" />
                        <span>
                          {t('+ আরও ছবি যোগ করুন', '+ Add More Photos')}
                        </span>
                        <input
                          type="file"
                          multiple
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(e) => {
                            const moreFiles = Array.from(e.target.files ?? []);
                            if (moreFiles.length > 0) {
                              void handleSheetImageFiles(moreFiles, true);
                            }
                            e.target.value = '';
                          }}
                          className="sr-only"
                        />
                      </label>
                    )}

                    {scanErrorMessage &&
                      !scanningImage &&
                      !rawScannedSheet &&
                      lastScannedFile && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleSheetImageFiles([lastScannedFile], false)
                          }
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 shrink-0 cursor-pointer whitespace-nowrap"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>{t('আবার স্ক্যান করুন', 'Retry Scan')}</span>
                        </button>
                      )}
                  </div>
                </div>

                {scannedPages.length > 1 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-2 border-t border-slate-200/80">
                    {scannedPages.map((pg, idx) => (
                      <div
                        key={pg.id}
                        className={`flex items-center gap-2.5 p-2 rounded-lg border bg-white text-xs ${
                          pg.error ? 'border-red-200' : 'border-slate-200'
                        }`}
                      >
                        <img
                          src={pg.previewUrl}
                          alt={pg.fileName}
                          className="w-10 h-12 object-cover rounded border border-slate-200 shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-slate-900 truncate">
                            {idx + 1}. {pg.fileName}
                          </p>
                          {pg.error ? (
                            <p className="text-[11px] text-red-600 truncate">
                              {pg.error}
                            </p>
                          ) : (
                            <p className="text-[11px] text-slate-600 truncate tabular-nums">
                              {pg.count} {t('টি রেকর্ড', 'records')}
                              {pg.department
                                ? ` · ${localizeDepartment(pg.department, lang)}`
                                : ''}
                            </p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Editable Preview, Validation & Duplicate Detection Section */}
          {activePreview && (
            <section className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1.5 tabular-nums">
                    <p className="text-sm font-bold text-slate-900">
                      {t(
                        `প্রিভিউ ও যাচাই ফলাফল — মোট ${activePreview.totalRows}টি সারি`,
                        `Preview & Validation — ${activePreview.totalRows} total rows`,
                      )}
                    </p>
                    <p className="text-xs text-slate-600 flex flex-wrap items-center gap-x-4 gap-y-1">
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {t(
                          `নতুন রেকর্ড: ${activeDuplicateStats.newCount}টি`,
                          `New: ${activeDuplicateStats.newCount}`,
                        )}
                      </span>
                      {activeDuplicateStats.existingDbCount > 0 && (
                        <span className="inline-flex items-center gap-1 text-blue-700 font-semibold">
                          <Copy className="w-3.5 h-3.5" />
                          {t(
                            `ডাটাবেসে আগেই আছে: ${activeDuplicateStats.existingDbCount}টি`,
                            `Existing in DB: ${activeDuplicateStats.existingDbCount}`,
                          )}
                        </span>
                      )}
                      {activeDuplicateStats.batchDupCount > 0 && (
                        <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          {t(
                            `ফাইলে ডুপ্লিকেট: ${activeDuplicateStats.batchDupCount}টি`,
                            `In-file duplicates: ${activeDuplicateStats.batchDupCount}`,
                          )}
                        </span>
                      )}
                      {activePreview.invalidRows.length > 0 && (
                        <span className="inline-flex items-center gap-1 text-red-700 font-semibold">
                          <AlertCircle className="w-3.5 h-3.5" />
                          {t(
                            `সংশোধন প্রয়োজন: ${activePreview.invalidRows.length}টি`,
                            `Needs fix: ${activePreview.invalidRows.length}`,
                          )}
                        </span>
                      )}
                    </p>
                  </div>

                  {autoSavedSummary ? (
                    <div className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0">
                      <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                      <span>
                        {t('ডাটাবেসে সংরক্ষিত হয়েছে', 'Saved to Database')}
                      </span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={
                        activePreview.validRows.length === 0 ||
                        importingBatch ||
                        (skipExistingDuplicates && activeDuplicateStats.newCount === 0)
                      }
                      onClick={() => void handleCommitBulkImport()}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-blue-700 text-white text-xs sm:text-sm font-semibold hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        {importingBatch
                          ? t('ডাটাবেসে সেভ হচ্ছে...', 'Saving to Database...')
                          : skipExistingDuplicates
                            ? t(
                                `${activeDuplicateStats.newCount}টি নতুন রেকর্ড ইম্পোর্ট করুন`,
                                `Import ${activeDuplicateStats.newCount} New Records`,
                              )
                            : t(
                                `${activePreview.validRows.length}টি সঠিক রেকর্ড ইম্পোর্ট করুন`,
                                `Import ${activePreview.validRows.length} Valid Records`,
                              )}
                      </span>
                    </button>
                  )}
                </div>

                {!autoSavedSummary && activeDuplicateStats.existingDbCount > 0 && (
                  <label className="flex items-center gap-2.5 pt-3 border-t border-slate-200 text-xs font-medium text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={skipExistingDuplicates}
                      onChange={(e) => setSkipExistingDuplicates(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-blue-700"
                    />
                    <span>
                      {t(
                        `ডাটাবেসে আগেই থাকা ${activeDuplicateStats.existingDbCount}টি রেকর্ড আপডেট না করে স্কিপ করুন (শুধু নতুন রেকর্ড যোগ হবে)`,
                        `Skip ${activeDuplicateStats.existingDbCount} record(s) already in database (insert new records only)`,
                      )}
                    </span>
                  </label>
                )}
              </div>

              {editableImportEntries.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        {autoSavedSummary
                          ? t(
                              'ডাটাবেসে সেভ হওয়া তথ্যের তালিকা',
                              'Records Saved to Database',
                            )
                          : t(
                              'সরাসরি এডিটযোগ্য প্রিভিউ টেবিল',
                              'Inline-Editable Preview Table',
                            )}
                      </h3>
                      {!autoSavedSummary && (
                        <p className="text-xs text-slate-500 mt-0.5">
                          {t(
                            'যেকোনো নাম, রোল, ডিপার্টমেন্ট, শিফট বা ইমেইল সেভ করার আগে এখানেই সরাসরি পরিবর্তন করুন।',
                            'Fix any misread name, roll, department, shift, semester, or email directly in the cells before importing.',
                          )}
                        </p>
                      )}
                    </div>
                    <span className="text-xs text-slate-500 tabular-nums shrink-0">
                      {t(
                        `প্রথম ${Math.min(100, editableImportEntries.length)}টি সারি`,
                        `First ${Math.min(100, editableImportEntries.length)} rows`,
                      )}
                    </span>
                  </div>

                  {importKind === 'students' ? (
                    <div className="overflow-x-auto max-h-[540px]">
                      <table className="w-full text-left border-collapse min-w-[1040px]">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                            <th className="py-2.5 px-3">{t('সারি ও অবস্থা', 'Row & Status')}</th>
                            <th className="py-2.5 px-3">{t('নাম *', 'Name *')}</th>
                            <th className="py-2.5 px-3">{t('বোর্ড রোল *', 'Board Roll *')}</th>
                            <th className="py-2.5 px-3">{t('টেকনোলজি *', 'Technology *')}</th>
                            <th className="py-2.5 px-3">{t('শিফট *', 'Shift *')}</th>
                            <th className="py-2.5 px-3">{t('সেমিস্টার *', 'Semester *')}</th>
                            <th className="py-2.5 px-3">{t('ব্যাচ / সেকশন', 'Batch / Sec')}</th>
                            <th className="py-2.5 px-3">{t('ইমেইল / মোবাইল', 'Email / Phone')}</th>
                            {!autoSavedSummary && (
                              <th className="py-2.5 px-3 text-right">{t('বাদ', 'Drop')}</th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 text-xs">
                          {editableImportEntries
                            .slice(0, 100)
                            .map(({ rowNumber, record, valid, errors, dup }) => {
                              const stValid = valid as
                                | ValidatedStudentImportRow
                                | undefined;
                              const nameVal =
                                stValid?.full_name ??
                                pickEditableText(record, [
                                  'full_name',
                                  'name',
                                  'student_name',
                                  'নাম',
                                  'শিক্ষার্থীর নাম',
                                ]);
                              const rollVal =
                                stValid?.roll_number ??
                                pickEditableText(record, [
                                  'roll_number',
                                  'roll',
                                  'board_roll',
                                  'roll_no',
                                  'রোল',
                                  'রোল নম্বর',
                                ]);
                              const deptVal =
                                stValid?.department ??
                                pickEditableText(record, [
                                  'department',
                                  'technology',
                                  'dept',
                                  'ডিপার্টমেন্ট',
                                  'টেকনোলজি',
                                ]);
                              const shiftVal =
                                stValid?.shift ??
                                pickEditableText(record, ['shift', 'শিফট']);
                              const semVal =
                                stValid?.semester ??
                                pickEditableText(record, [
                                  'semester',
                                  'sem',
                                  'সেমিস্টার',
                                ]);
                              const batchVal =
                                stValid?.batch ??
                                pickEditableText(record, ['batch', 'batch_no', 'ব্যাচ']);
                              const secVal =
                                stValid?.section ??
                                pickEditableText(record, [
                                  'section',
                                  'sec',
                                  'group',
                                  'সেকশন',
                                  'শাখা',
                                ]);
                              const emailVal =
                                stValid?.contact_email ??
                                pickEditableText(record, [
                                  'contact_email',
                                  'email',
                                  'mail',
                                  'ইমেইল',
                                ]);
                              const phoneVal =
                                stValid?.phone ??
                                pickEditableText(record, [
                                  'phone',
                                  'mobile',
                                  'contact_phone',
                                  'ফোন',
                                  'মোবাইল',
                                ]);
                              const hasError = errors.length > 0;
                              const isDup =
                                dup?.status === 'existing_db' ||
                                dup?.status === 'batch_duplicate';

                              return (
                                <tr
                                  key={`st-row-${rowNumber}`}
                                  className={
                                    hasError
                                      ? 'bg-red-50/45'
                                      : isDup
                                        ? 'bg-amber-50/40'
                                        : 'hover:bg-slate-50/60'
                                  }
                                >
                                  <td className="py-2 px-3 align-top whitespace-nowrap">
                                    <p className="font-mono font-semibold text-slate-700 tabular-nums">
                                      #{rowNumber}
                                    </p>
                                    {hasError ? (
                                      <p className="text-[11px] font-semibold text-red-700 mt-0.5 max-w-[150px] whitespace-normal">
                                        {errors[0]}
                                      </p>
                                    ) : dup?.status === 'batch_duplicate' ? (
                                      <p className="text-[11px] font-semibold text-amber-800 mt-0.5 max-w-[150px] whitespace-normal">
                                        {dup.reason || t('ডুপ্লিকেট সারি', 'Duplicate row')}
                                      </p>
                                    ) : dup?.status === 'existing_db' ? (
                                      <p className="text-[11px] font-semibold text-blue-700 mt-0.5">
                                        {skipExistingDuplicates
                                          ? t('স্কিপ হবে (DB)', 'Will skip (DB)')
                                          : t('DB আপডেট হবে', 'Updates existing')}
                                      </p>
                                    ) : (
                                      <p className="text-[11px] font-semibold text-emerald-700 mt-0.5">
                                        {t('সঠিক · নতুন', 'Valid · New')}
                                      </p>
                                    )}
                                  </td>
                                  <td className="py-2 px-2 align-top">
                                    <input
                                      type="text"
                                      disabled={Boolean(autoSavedSummary)}
                                      value={nameVal}
                                      onChange={(e) =>
                                        handleUpdateImportCell(
                                          rowNumber,
                                          'full_name',
                                          e.target.value,
                                        )
                                      }
                                      className="w-40 px-2 py-1.5 border border-slate-300 rounded bg-white text-slate-900 font-medium"
                                    />
                                  </td>
                                  <td className="py-2 px-2 align-top">
                                    <input
                                      type="text"
                                      disabled={Boolean(autoSavedSummary)}
                                      value={rollVal}
                                      onChange={(e) =>
                                        handleUpdateImportCell(
                                          rowNumber,
                                          'roll_number',
                                          e.target.value,
                                        )
                                      }
                                      className="w-24 px-2 py-1.5 border border-slate-300 rounded bg-white font-mono text-blue-800 font-semibold"
                                    />
                                  </td>
                                  <td className="py-2 px-2 align-top">
                                    <select
                                      disabled={Boolean(autoSavedSummary)}
                                      value={deptVal}
                                      onChange={(e) =>
                                        handleUpdateImportCell(
                                          rowNumber,
                                          'department',
                                          e.target.value,
                                        )
                                      }
                                      className="w-44 px-2 py-1.5 border border-slate-300 rounded bg-white text-slate-800"
                                    >
                                      {!BSPI_DEPARTMENTS.includes(
                                        deptVal as BspiDepartmentName,
                                      ) && (
                                        <option value={deptVal}>
                                          {deptVal || t('নির্বাচন করুন', 'Select...')}
                                        </option>
                                      )}
                                      {BSPI_DEPARTMENTS.map((d) => (
                                        <option key={d} value={d}>
                                          {localizeDepartment(d, lang)}
                                        </option>
                                      ))}
                                    </select>
                                  </td>
                                  <td className="py-2 px-2 align-top">
                                    <select
                                      disabled={Boolean(autoSavedSummary)}
                                      value={shiftVal}
                                      onChange={(e) =>
                                        handleUpdateImportCell(
                                          rowNumber,
                                          'shift',
                                          e.target.value,
                                        )
                                      }
                                      className="w-28 px-2 py-1.5 border border-slate-300 rounded bg-white text-slate-800"
                                    >
                                      {!SHIFTS.includes(shiftVal as ShiftType) && (
                                        <option value={shiftVal}>
                                          {shiftVal || t('শিফট...', 'Shift...')}
                                        </option>
                                      )}
                                      {SHIFTS.map((s) => (
                                        <option key={s} value={s}>
                                          {localizeShift(s, lang)}
                                        </option>
                                      ))}
                                    </select>
                                  </td>
                                  <td className="py-2 px-2 align-top">
                                    <select
                                      disabled={Boolean(autoSavedSummary)}
                                      value={semVal}
                                      onChange={(e) =>
                                        handleUpdateImportCell(
                                          rowNumber,
                                          'semester',
                                          e.target.value,
                                        )
                                      }
                                      className="w-32 px-2 py-1.5 border border-slate-300 rounded bg-white text-slate-800"
                                    >
                                      {!SEMESTERS.includes(semVal as SemesterType) && (
                                        <option value={semVal}>
                                          {semVal || t('সেমিস্টার...', 'Semester...')}
                                        </option>
                                      )}
                                      {SEMESTERS.map((sem) => (
                                        <option key={sem} value={sem}>
                                          {localizeSemester(sem, lang)}
                                        </option>
                                      ))}
                                    </select>
                                  </td>
                                  <td className="py-2 px-2 align-top">
                                    <div className="flex items-center gap-1">
                                      <input
                                        type="text"
                                        disabled={Boolean(autoSavedSummary)}
                                        value={batchVal}
                                        placeholder="2023"
                                        onChange={(e) =>
                                          handleUpdateImportCell(
                                            rowNumber,
                                            'batch',
                                            e.target.value,
                                          )
                                        }
                                        className="w-16 px-2 py-1.5 border border-slate-300 rounded bg-white font-mono"
                                      />
                                      <input
                                        type="text"
                                        disabled={Boolean(autoSavedSummary)}
                                        value={secVal}
                                        placeholder="A"
                                        onChange={(e) =>
                                          handleUpdateImportCell(
                                            rowNumber,
                                            'section',
                                            e.target.value,
                                          )
                                        }
                                        className="w-12 px-2 py-1.5 border border-slate-300 rounded bg-white text-center"
                                      />
                                    </div>
                                  </td>
                                  <td className="py-2 px-2 align-top">
                                    <div className="space-y-1">
                                      <input
                                        type="email"
                                        disabled={Boolean(autoSavedSummary)}
                                        value={emailVal}
                                        placeholder="email@bspi.edu.bd"
                                        onChange={(e) =>
                                          handleUpdateImportCell(
                                            rowNumber,
                                            'contact_email',
                                            e.target.value,
                                          )
                                        }
                                        className="w-36 px-2 py-1 border border-slate-300 rounded bg-white font-mono text-[11px]"
                                      />
                                      <input
                                        type="text"
                                        disabled={Boolean(autoSavedSummary)}
                                        value={phoneVal}
                                        placeholder="017..."
                                        onChange={(e) =>
                                          handleUpdateImportCell(
                                            rowNumber,
                                            'phone',
                                            e.target.value,
                                          )
                                        }
                                        className="w-36 px-2 py-1 border border-slate-300 rounded bg-white font-mono text-[11px]"
                                      />
                                    </div>
                                  </td>
                                  {!autoSavedSummary && (
                                    <td className="py-2 px-3 align-top text-right">
                                      <button
                                        type="button"
                                        onClick={() => handleRemovePreviewRow(rowNumber)}
                                        aria-label={t('সারি বাদ দিন', 'Remove row')}
                                        className="p-1.5 rounded border border-slate-200 text-slate-500 hover:text-red-700 hover:border-red-200 hover:bg-red-50 cursor-pointer"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </td>
                                  )}
                                </tr>
                              );
                            })}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="overflow-x-auto max-h-[540px]">
                      <table className="w-full text-left border-collapse min-w-[1000px]">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                            <th className="py-2.5 px-3">{t('সারি ও অবস্থা', 'Row & Status')}</th>
                            <th className="py-2.5 px-3">{t('ছবি ও নাম *', 'Photo & Name *')}</th>
                            <th className="py-2.5 px-3">{t('পদবি *', 'Designation *')}</th>
                            <th className="py-2.5 px-3">{t('টেকনোলজি *', 'Technology *')}</th>
                            <th className="py-2.5 px-3">{t('শিফট *', 'Shift *')}</th>
                            <th className="py-2.5 px-3">{t('ফোন', 'Phone')}</th>
                            <th className="py-2.5 px-3">{t('ইমেইল', 'Email')}</th>
                            {!autoSavedSummary && (
                              <th className="py-2.5 px-3 text-right">{t('বাদ', 'Drop')}</th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 text-xs">
                          {editableImportEntries
                            .slice(0, 100)
                            .map(({ rowNumber, record, valid, errors, dup }) => {
                              const facValid = valid as
                                | ValidatedFacultyImportRow
                                | undefined;
                              const nameVal =
                                facValid?.full_name ??
                                pickEditableText(record, [
                                  'full_name',
                                  'name',
                                  'teacher_name',
                                  'faculty_name',
                                  'নাম',
                                  'শিক্ষকের নাম',
                                ]);
                              const desigVal =
                                facValid?.designation ??
                                pickEditableText(record, [
                                  'designation',
                                  'position',
                                  'title',
                                  'rank',
                                  'পদবি',
                                ]);
                              const deptVal =
                                facValid?.department ??
                                pickEditableText(record, [
                                  'department',
                                  'technology',
                                  'dept',
                                  'ডিপার্টমেন্ট',
                                  'টেকনোলজি',
                                ]);
                              const shiftVal =
                                facValid?.shift ??
                                pickEditableText(record, ['shift', 'শিফট']);
                              const phoneVal =
                                facValid?.contact_phone ??
                                pickEditableText(record, [
                                  'contact_phone',
                                  'phone',
                                  'mobile',
                                  'contact',
                                  'ফোন',
                                  'মোবাইল',
                                ]);
                              const emailVal =
                                facValid?.contact_email ??
                                pickEditableText(record, [
                                  'contact_email',
                                  'email',
                                  'mail',
                                  'ইমেইল',
                                ]);
                              const photoVal =
                                facValid?.photo_url ??
                                pickEditableText(record, ['photo_url', 'photo', 'avatar']);
                              const hasError = errors.length > 0;
                              const isDup =
                                dup?.status === 'existing_db' ||
                                dup?.status === 'batch_duplicate';

                              return (
                                <tr
                                  key={`fac-row-${rowNumber}`}
                                  className={
                                    hasError
                                      ? 'bg-red-50/45'
                                      : isDup
                                        ? 'bg-amber-50/40'
                                        : 'hover:bg-slate-50/60'
                                  }
                                >
                                  <td className="py-2 px-3 align-top whitespace-nowrap">
                                    <p className="font-mono font-semibold text-slate-700 tabular-nums">
                                      #{rowNumber}
                                    </p>
                                    {hasError ? (
                                      <p className="text-[11px] font-semibold text-red-700 mt-0.5 max-w-[150px] whitespace-normal">
                                        {errors[0]}
                                      </p>
                                    ) : dup?.status === 'batch_duplicate' ? (
                                      <p className="text-[11px] font-semibold text-amber-800 mt-0.5 max-w-[150px] whitespace-normal">
                                        {dup.reason || t('ডুপ্লিকেট সারি', 'Duplicate row')}
                                      </p>
                                    ) : dup?.status === 'existing_db' ? (
                                      <p className="text-[11px] font-semibold text-blue-700 mt-0.5">
                                        {skipExistingDuplicates
                                          ? t('স্কিপ হবে (DB)', 'Will skip (DB)')
                                          : t('DB আপডেট হবে', 'Updates existing')}
                                      </p>
                                    ) : (
                                      <p className="text-[11px] font-semibold text-emerald-700 mt-0.5">
                                        {t('সঠিক · নতুন', 'Valid · New')}
                                      </p>
                                    )}
                                  </td>
                                  <td className="py-2 px-2 align-top">
                                    <div className="flex items-center gap-2">
                                      <AvatarBadge
                                        name={nameVal || 'TR'}
                                        photoUrl={photoVal}
                                        size="sm"
                                      />
                                      <input
                                        type="text"
                                        disabled={Boolean(autoSavedSummary)}
                                        value={nameVal}
                                        onChange={(e) =>
                                          handleUpdateImportCell(
                                            rowNumber,
                                            'full_name',
                                            e.target.value,
                                          )
                                        }
                                        className="w-40 px-2 py-1.5 border border-slate-300 rounded bg-white text-slate-900 font-medium"
                                      />
                                    </div>
                                  </td>
                                  <td className="py-2 px-2 align-top">
                                    <input
                                      type="text"
                                      disabled={Boolean(autoSavedSummary)}
                                      value={desigVal}
                                      onChange={(e) =>
                                        handleUpdateImportCell(
                                          rowNumber,
                                          'designation',
                                          e.target.value,
                                        )
                                      }
                                      className="w-36 px-2 py-1.5 border border-slate-300 rounded bg-white text-slate-800"
                                    />
                                  </td>
                                  <td className="py-2 px-2 align-top">
                                    <select
                                      disabled={Boolean(autoSavedSummary)}
                                      value={deptVal}
                                      onChange={(e) =>
                                        handleUpdateImportCell(
                                          rowNumber,
                                          'department',
                                          e.target.value,
                                        )
                                      }
                                      className="w-44 px-2 py-1.5 border border-slate-300 rounded bg-white text-slate-800"
                                    >
                                      {!BSPI_DEPARTMENTS.includes(
                                        deptVal as BspiDepartmentName,
                                      ) && (
                                        <option value={deptVal}>
                                          {deptVal || t('নির্বাচন করুন', 'Select...')}
                                        </option>
                                      )}
                                      {BSPI_DEPARTMENTS.map((d) => (
                                        <option key={d} value={d}>
                                          {localizeDepartment(d, lang)}
                                        </option>
                                      ))}
                                    </select>
                                  </td>
                                  <td className="py-2 px-2 align-top">
                                    <select
                                      disabled={Boolean(autoSavedSummary)}
                                      value={shiftVal}
                                      onChange={(e) =>
                                        handleUpdateImportCell(
                                          rowNumber,
                                          'shift',
                                          e.target.value,
                                        )
                                      }
                                      className="w-32 px-2 py-1.5 border border-slate-300 rounded bg-white text-slate-800"
                                    >
                                      {!FACULTY_SHIFTS.includes(
                                        shiftVal as FacultyShiftType,
                                      ) && (
                                        <option value={shiftVal}>
                                          {shiftVal || t('শিফট...', 'Shift...')}
                                        </option>
                                      )}
                                      {FACULTY_SHIFTS.map((s) => (
                                        <option key={s} value={s}>
                                          {localizeShift(s, lang)}
                                        </option>
                                      ))}
                                    </select>
                                  </td>
                                  <td className="py-2 px-2 align-top">
                                    <input
                                      type="text"
                                      disabled={Boolean(autoSavedSummary)}
                                      value={phoneVal}
                                      placeholder="017..."
                                      onChange={(e) =>
                                        handleUpdateImportCell(
                                          rowNumber,
                                          'contact_phone',
                                          e.target.value,
                                        )
                                      }
                                      className="w-28 px-2 py-1.5 border border-slate-300 rounded bg-white font-mono"
                                    />
                                  </td>
                                  <td className="py-2 px-2 align-top">
                                    <input
                                      type="email"
                                      disabled={Boolean(autoSavedSummary)}
                                      value={emailVal}
                                      placeholder="name@bspi.edu.bd"
                                      onChange={(e) =>
                                        handleUpdateImportCell(
                                          rowNumber,
                                          'contact_email',
                                          e.target.value,
                                        )
                                      }
                                      className="w-40 px-2 py-1.5 border border-slate-300 rounded bg-white font-mono"
                                    />
                                  </td>
                                  {!autoSavedSummary && (
                                    <td className="py-2 px-3 align-top text-right">
                                      <button
                                        type="button"
                                        onClick={() => handleRemovePreviewRow(rowNumber)}
                                        aria-label={t('সারি বাদ দিন', 'Remove row')}
                                        className="p-1.5 rounded border border-slate-200 text-slate-500 hover:text-red-700 hover:border-red-200 hover:bg-red-50 cursor-pointer"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </td>
                                  )}
                                </tr>
                              );
                            })}
                        </tbody>
                      </table>
                    </div>
                  )}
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
