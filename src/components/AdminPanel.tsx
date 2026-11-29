import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Building2,
  CalendarDays,
  Camera,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileSpreadsheet,
  GraduationCap,
  Lock,
  Megaphone,
  PackageSearch,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import {
  addDoc,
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
import {
  deleteStudentDirectoryRecord,
  fetchStudentPrivateInfo,
  upsertStudentDirectoryRecord,
} from '../lib/studentDirectory';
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
  type PendingRoleInvite,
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
  const [showStudentForm, setShowStudentForm] = useState(false);

  // Faculty Directory Control & Filters
  const [facultySearch, setFacultySearch] = useState('');
  const [facultyDeptFilter, setFacultyDeptFilter] = useState<string>('All');
  const [facultyShiftFilter, setFacultyShiftFilter] = useState<string>('All');
  const [showFacultyForm, setShowFacultyForm] = useState(false);

  // Shared Record Mutation state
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
  const [stBatch, setStBatch] = useState('');
  const [stSection, setStSection] = useState('');
  const [stBloodGroup, setStBloodGroup] = useState('');
  const [stBio, setStBio] = useState('');
  const [stPhotoUrl, setStPhotoUrl] = useState('');
  const activeEditStudentRef = useRef<string | null>(null);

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
      () => {
        // Ignore transient permission errors
      },
    );
    return () => unsub();
  }, [isSuperAdmin]);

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
        if (!q) return true;
        return (
          s.full_name.toLowerCase().includes(q) ||
          s.roll_number.toLowerCase().includes(q) ||
          (s.batch || '').toLowerCase().includes(q) ||
          (s.section || '').toLowerCase().includes(q) ||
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

  function resetStudentForm() {
    activeEditStudentRef.current = null;
    setEditingStudentId(null);
    setStName('');
    setStRoll('');
    setStReg('');
    setStDept(
      studentDeptFilter !== 'All'
        ? (studentDeptFilter as BspiDepartmentName)
        : BSPI_DEPARTMENTS[0],
    );
    setStShift(
      studentShiftFilter !== 'All'
        ? (studentShiftFilter as ShiftType)
        : '1st Shift',
    );
    setStSemester(
      studentSemesterFilter !== 'All'
        ? (studentSemesterFilter as SemesterType)
        : '1st Semester',
    );
    setStEmail('');
    setStPhone('');
    setStSession('');
    setStBatch('');
    setStSection('');
    setStBloodGroup('');
    setStBio('');
    setStPhotoUrl('');
  }

  function resetFacultyForm() {
    setEditingFacultyId(null);
    setFacName('');
    setFacDesignation('Instructor');
    setFacDept(
      facultyDeptFilter !== 'All'
        ? (facultyDeptFilter as BspiDepartmentName)
        : BSPI_DEPARTMENTS[0],
    );
    setFacShift(
      facultyShiftFilter !== 'All'
        ? (facultyShiftFilter as FacultyShiftType)
        : '1st Shift',
    );
    setFacIsGuest(false);
    setFacPhone('');
    setFacEmail('');
    setFacQualification('');
    setFacSubjects('');
    setFacBio('');
    setFacPhotoUrl('');
  }

  function openNewStudentFlow() {
    setSubTab('students');
    resetStudentForm();
    setShowStudentForm(true);
    setPanelError(null);
  }

  function openNewFacultyFlow() {
    setSubTab('faculty');
    resetFacultyForm();
    setShowFacultyForm(true);
    setPanelError(null);
  }

  function startEditStudent(s: CampusStudentRecord) {
    activeEditStudentRef.current = s.id;
    setSubTab('students');
    setShowStudentForm(true);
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
    setStBatch(s.batch || '');
    setStSection(s.section || '');
    setStBloodGroup(s.blood_group || '');
    setStBio(s.bio || '');
    setStPhotoUrl(s.photo_url || '');

    void fetchStudentPrivateInfo(s.id)
      .then((priv) => {
        if (!priv || activeEditStudentRef.current !== s.id) return;
        if (priv.registration_number !== undefined) {
          setStReg(priv.registration_number);
        }
        if (priv.contact_email !== undefined) {
          setStEmail(priv.contact_email);
        }
        if (priv.phone !== undefined) {
          setStPhone(priv.phone);
        }
        if (priv.blood_group !== undefined) {
          setStBloodGroup(priv.blood_group);
        }
        if (priv.bio !== undefined) {
          setStBio(priv.bio);
        }
      })
      .catch(() => undefined);
  }

  function startEditFaculty(f: CampusFacultyRecord) {
    setSubTab('faculty');
    setShowFacultyForm(true);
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

    setSavingRecord(true);
    setPanelError(null);
    try {
      await upsertStudentDirectoryRecord({
        studentId: editingStudentId ?? undefined,
        actorUid: profile.uid,
        publicData: {
          full_name: cleanName,
          roll_number: cleanRoll,
          department: stDept,
          shift: stShift,
          semester: stSemester,
          batch: stBatch,
          section: stSection,
          session: stSession,
          photo_url: stPhotoUrl,
        },
        privateData: {
          registration_number: cleanReg,
          contact_email: stEmail,
          phone: stPhone,
          blood_group: stBloodGroup,
          bio: stBio,
        },
      });
      showToast({
        type: 'success',
        title: editingStudentId
          ? 'শিক্ষার্থীর তথ্য আপডেট হয়েছে'
          : 'নতুন শিক্ষার্থী যুক্ত হয়েছে',
        description: `${cleanName} · রোল ${cleanRoll}`,
      });
      resetStudentForm();
      setShowStudentForm(false);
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
      setShowFacultyForm(false);
    } catch (err) {
      const msg = formatFirebaseError(err);
      setPanelError(msg);
      showToast({ type: 'error', title: 'সংরক্ষণ ব্যর্থ হয়েছে', description: msg });
    } finally {
      setSavingRecord(false);
    }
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
      if (kind === 'students' && editingStudentId === id) {
        resetStudentForm();
        setShowStudentForm(false);
      }
      if (kind === 'faculty' && editingFacultyId === id) {
        resetFacultyForm();
        setShowFacultyForm(false);
      }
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
      const CHUNK_SIZE = 200;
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
              department: studentRow.department,
              shift: studentRow.shift,
              semester: studentRow.semester,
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

  const activePreview =
    importKind === 'students' ? studentPreview : facultyPreview;

  const hasStudentFilters =
    studentSearch.trim() !== '' ||
    studentDeptFilter !== 'All' ||
    studentShiftFilter !== 'All' ||
    studentSemesterFilter !== 'All';

  const hasFacultyFilters =
    facultySearch.trim() !== '' ||
    facultyDeptFilter !== 'All' ||
    facultyShiftFilter !== 'All';

  const customDesignationNeeded =
    facDesignation.trim() !== '' &&
    !(TEACHER_DESIGNATIONS as readonly string[]).includes(facDesignation);

  return (
    <div className="space-y-6">
      {/* Top Command Overview Header */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4 pb-5 border-b border-slate-200/80">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-slate-500">
            {isSuperAdmin
              ? `সুপার অ্যাডমিন কন্ট্রোল সেন্টার · ${BSPI_INSTITUTE.fullNameBn}`
              : `ক্যাম্পাস ম্যানেজার প্যানেল · ${BSPI_INSTITUTE.fullNameBn}`}
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            {isSuperAdmin
              ? 'ক্যাম্পাস কন্ট্রোল ড্যাশবোর্ড'
              : 'ক্যাম্পাস অপারেশন ড্যাশবোর্ড'}
          </h1>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            {isSuperAdmin
              ? 'শিক্ষার্থী ও শিক্ষকদের পূর্ণ ডাটাবেজ, ৪-স্তরের নিরাপদ রোল ও অ্যাক্সেস কন্ট্রোল, নোটিশ-রুটিন এবং বাল্ক ইম্পোর্ট পরিচালনা করুন।'
              : 'শিক্ষার্থী ও শিক্ষকদের ডাটাবেজ, নোটিশ-রুটিন, হারানো-পাওয়া মডারেশন এবং বাল্ক ইম্পোর্ট পরিচালনা করুন।'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openNewStudentFlow}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>+ নতুন শিক্ষার্থী</span>
          </button>
          <button
            type="button"
            onClick={openNewFacultyFlow}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-blue-700" />
            <span>+ নতুন শিক্ষক</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('notices')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Megaphone className="w-3.5 h-3.5 text-blue-700" />
            <span>+ নতুন নোটিশ</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('routines')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <CalendarDays className="w-3.5 h-3.5 text-blue-700" />
            <span>রুটিন</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('lost-found')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <PackageSearch className="w-3.5 h-3.5 text-blue-700" />
            <span>হারানো ও পাওয়া</span>
          </button>
        </div>
      </div>

      {/* 4 Clean Command KPI Cards */}
      <section
        aria-label="ক্যাম্পাস সারসংক্ষেপ"
        className="grid grid-cols-2 lg:grid-cols-4 gap-4"
      >
        <button
          type="button"
          onClick={() => setSubTab('students')}
          className="text-left bg-white/95 border border-slate-200/90 hover:border-blue-300 rounded-xl p-4 sm:p-5 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500">মোট শিক্ষার্থী</p>
            <Users className="w-4 h-4 text-blue-700 shrink-0" />
          </div>
          <p className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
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
          className="text-left bg-white/95 border border-slate-200/90 hover:border-blue-300 rounded-xl p-4 sm:p-5 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500">মোট শিক্ষক</p>
            <GraduationCap className="w-4 h-4 text-blue-700 shrink-0" />
          </div>
          <p className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
            {campusFaculty.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            অতিথি/উভয় শিফট {observationStats.guestFaculty} জন
          </p>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('overview')}
          className="text-left bg-white/95 border border-slate-200/90 hover:border-blue-300 rounded-xl p-4 sm:p-5 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500">৬টি টেকনোলজি</p>
            <Building2 className="w-4 h-4 text-blue-700 shrink-0" />
          </div>
          <p className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
            {BSPI_DEPARTMENTS.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            সক্রিয় ক্লাস রুটিন {routines.length}টি
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('notices')}
          className="text-left bg-white/95 border border-slate-200/90 hover:border-blue-300 rounded-xl p-4 sm:p-5 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500">সক্রিয় নোটিশ</p>
            <Megaphone className="w-4 h-4 text-blue-700 shrink-0" />
          </div>
          <p className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
            {notices.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {observationStats.urgentNotices}টি জরুরি ঘোষণা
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

      {/* Clean Control Sub-Navigation */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-slate-100 rounded-xl w-fit max-w-full overflow-x-auto">
        {(
          [
            { id: 'overview', label: 'ক্যাম্পাস ওভারভিউ', icon: Building2 },
            {
              id: 'students',
              label: `শিক্ষার্থী ব্যবস্থাপনা (${campusStudents.length})`,
              icon: Users,
            },
            {
              id: 'faculty',
              label: `শিক্ষক ব্যবস্থাপনা (${campusFaculty.length})`,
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
            { id: 'import', label: 'বাল্ক ইম্পোর্ট', icon: Upload },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-white text-slate-900 shadow-xs border border-slate-200/80'
                  : 'text-slate-600 hover:text-slate-900 border border-transparent'
              }`}
            >
              <Icon
                className={`w-3.5 h-3.5 ${
                  active ? 'text-blue-700' : 'text-slate-400'
                }`}
              />
              <span className="tabular-nums">{tab.label}</span>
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

      {/* TAB 1: CAMPUS OVERVIEW */}
      {subTab === 'overview' && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* 6-Technology Breakdown Table */}
          <section className="lg:col-span-7 bg-white/95 border border-slate-200/90 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200/80 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  BSPI-এর ৬টি টেকনোলজি অনুযায়ী জনবল ও ক্লাস
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  যেকোনো সংখ্যায় ক্লিক করে ওই টেকনোলজির শিক্ষার্থী বা শিক্ষক তালিকা দেখুন
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubTab('import')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>বাল্ক ইম্পোর্ট</span>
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
                    <th className="py-3 px-4 text-right">ক্লাস রুটিন</th>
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
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setStudentDeptFilter(dept);
                              setStudentShiftFilter('All');
                              setStudentSemesterFilter('All');
                              setSubTab('students');
                            }}
                            className="font-semibold text-blue-700 hover:underline cursor-pointer"
                          >
                            {row.students} জন
                          </button>
                        </td>
                        <td className="py-3 px-4 text-right">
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
                        <td className="py-3 px-4 text-right text-slate-600">
                          {row.routines}টি
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Right Column: Semester Breakdown & Portal Roles Snapshot */}
          <div className="lg:col-span-5 space-y-5">
            <section className="bg-white/95 border border-slate-200/90 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900">
                  সেমিস্টারভিত্তিক শিক্ষার্থী বণ্টন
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
                      setSubTab('students');
                    }}
                    className="px-3 py-2.5 rounded-lg bg-slate-50 border border-slate-200/80 hover:border-blue-300 hover:bg-blue-50/60 flex items-center justify-between transition-colors cursor-pointer"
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

            {isSuperAdmin ? (
              <section className="bg-white/95 border border-slate-200/90 rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-slate-900">
                    পোর্টাল অ্যাকাউন্ট ও ৪-স্তরের রোল সারসংক্ষেপ
                  </h2>
                  <button
                    type="button"
                    onClick={() => setSubTab('roles')}
                    className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                  >
                    রোল পরিচালনা
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center tabular-nums">
                  <button
                    type="button"
                    onClick={() => {
                      setRoleFilterTab('admin');
                      setSubTab('roles');
                    }}
                    className="p-3 rounded-lg bg-slate-50 border border-slate-200/80 hover:border-blue-300 cursor-pointer"
                  >
                    <p className="text-lg font-bold text-slate-900">
                      {observationStats.roleCounts.admin}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">অ্যাডমিন</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRoleFilterTab('manager');
                      setSubTab('roles');
                    }}
                    className="p-3 rounded-lg bg-slate-50 border border-slate-200/80 hover:border-blue-300 cursor-pointer"
                  >
                    <p className="text-lg font-bold text-slate-900">
                      {observationStats.roleCounts.manager}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">ম্যানেজার</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRoleFilterTab('teacher');
                      setSubTab('roles');
                    }}
                    className="p-3 rounded-lg bg-slate-50 border border-slate-200/80 hover:border-blue-300 cursor-pointer"
                  >
                    <p className="text-lg font-bold text-slate-900">
                      {observationStats.roleCounts.teacher}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">শিক্ষক</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRoleFilterTab('student');
                      setSubTab('roles');
                    }}
                    className="p-3 rounded-lg bg-slate-50 border border-slate-200/80 hover:border-blue-300 cursor-pointer"
                  >
                    <p className="text-lg font-bold text-slate-900">
                      {observationStats.roleCounts.student}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">শিক্ষার্থী</p>
                  </button>
                </div>
              </section>
            ) : (
              <section className="bg-white/95 border border-slate-200/90 rounded-xl p-5 space-y-3">
                <h2 className="text-sm font-bold text-slate-900">
                  ম্যানেজার মডারেশন ও দ্রুত অ্যাকশন
                </h2>
                <div className="grid grid-cols-2 gap-2 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => onNavigate('notices')}
                    className="p-3 rounded-lg bg-slate-50 border border-slate-200/80 hover:border-blue-300 text-left text-slate-800 cursor-pointer"
                  >
                    নোটিশ পরিচালনা →
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('routines')}
                    className="p-3 rounded-lg bg-slate-50 border border-slate-200/80 hover:border-blue-300 text-left text-slate-800 cursor-pointer"
                  >
                    রুটিন আপডেট →
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('lost-found')}
                    className="p-3 rounded-lg bg-slate-50 border border-slate-200/80 hover:border-blue-300 text-left text-slate-800 cursor-pointer"
                  >
                    হারানো ও পাওয়া →
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubTab('import')}
                    className="p-3 rounded-lg bg-slate-50 border border-slate-200/80 hover:border-blue-300 text-left text-slate-800 cursor-pointer"
                  >
                    বাল্ক ডাটা ইম্পোর্ট →
                  </button>
                </div>
              </section>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: STUDENT MANAGEMENT */}
      {subTab === 'students' && (
        <div className="space-y-5">
          {/* Student Action & Multi-Filter Bar */}
          <div className="bg-white/95 border border-slate-200/90 rounded-xl p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 tabular-nums">
                  শিক্ষার্থী তালিকা ও পূর্ণ নিয়ন্ত্রণ ({filteredStudentRecords.length}{' '}
                  / {campusStudents.length})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  রোল, টেকনোলজি, শিফট বা সেমিস্টার অনুযায়ী খুঁজুন এবং তথ্য যোগ, এডিট বা ডিলিট করুন।
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (showStudentForm) {
                    resetStudentForm();
                    setShowStudentForm(false);
                  } else {
                    resetStudentForm();
                    setShowStudentForm(true);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {showStudentForm ? (
                  <>
                    <X className="w-3.5 h-3.5" />
                    <span>ফর্ম বন্ধ করুন</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-3.5 h-3.5" />
                    <span>+ নতুন শিক্ষার্থী যোগ করুন</span>
                  </>
                )}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
              <div className="relative lg:col-span-4">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder="নাম, বোর্ড রোল, রেজি. বা ফোন..."
                  className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>

              <select
                aria-label="টেকনোলজি ফিল্টার"
                value={studentDeptFilter}
                onChange={(e) => setStudentDeptFilter(e.target.value)}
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
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>ফিল্টার রিসেট করুন</span>
                </button>
              </div>
            )}
          </div>

          {/* Collapsible Add / Edit Student Form */}
          {(showStudentForm || editingStudentId !== null) && (
            <form
              onSubmit={handleSaveStudent}
              className="bg-white/95 border border-blue-200/90 rounded-xl p-5 space-y-4 shadow-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">
                  {editingStudentId
                    ? 'শিক্ষার্থীর তথ্য ও বায়োডাটা সম্পাদনা'
                    : 'নতুন শিক্ষার্থী ও বায়োডাটা যুক্ত করুন'}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    resetStudentForm();
                    setShowStudentForm(false);
                  }}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  বাতিল করুন
                </button>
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
                    value={stBatch}
                    onChange={(e) => setStBatch(e.target.value)}
                    placeholder="ব্যাচ (২০২৩)"
                    className="px-2.5 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                  <input
                    type="text"
                    maxLength={20}
                    value={stSection}
                    onChange={(e) => setStSection(e.target.value)}
                    placeholder="সেকশন (A/B)"
                    className="px-2.5 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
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
                  className="sm:col-span-2 lg:col-span-2 px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="submit"
                  disabled={savingRecord || uploadingRecordPhoto}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    {savingRecord
                      ? 'সেভ হচ্ছে...'
                      : editingStudentId
                        ? 'তথ্য আপডেট করুন'
                        : 'শিক্ষার্থী সেভ করুন'}
                  </span>
                </button>
              </div>
            </form>
          )}

          {/* Student Table */}
          <div className="bg-white/95 border border-slate-200/90 rounded-xl overflow-hidden">
            {filteredStudentRecords.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-800">
                  কোনো শিক্ষার্থীর তথ্য পাওয়া যায়নি
                </p>
                <p className="text-xs text-slate-500">
                  অন্য টেকনোলজি, শিফট বা সেমিস্টার বেছে দেখুন অথবা নতুন শিক্ষার্থী যুক্ত করুন।
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[540px]">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200/80 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4">রোল</th>
                      <th className="py-3 px-4">শিক্ষার্থী ও যোগাযোগ</th>
                      <th className="py-3 px-4">টেকনোলজি</th>
                      <th className="py-3 px-4">শিফট ও সেমিস্টার</th>
                      <th className="py-3 px-4 text-right">অ্যাকশন</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 text-xs">
                    {filteredStudentRecords.slice(0, 200).map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-mono font-semibold text-blue-800 tabular-nums whitespace-nowrap">
                          {s.roll_number}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-slate-900">
                          <div className="flex items-center gap-2.5">
                            <AvatarBadge
                              name={s.full_name}
                              photoUrl={s.photo_url}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900 truncate">
                                {s.full_name}
                              </p>
                              {(s.phone || s.contact_email) && (
                                <p className="text-[11px] font-mono text-slate-500 truncate">
                                  {s.phone || s.contact_email}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-4 text-slate-700">
                          {s.department}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                          {SHIFT_BN[s.shift] ?? s.shift} ·{' '}
                          {SEMESTER_BN[s.semester] ?? s.semester}
                          {s.batch ? ` · ব্যাচ ${s.batch}` : ''}
                          {s.section ? ` (${s.section})` : ''}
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
                              className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:text-blue-700 hover:border-blue-200 cursor-pointer"
                              aria-label="বায়োডাটা দেখুন"
                              title="বায়োডাটা দেখুন"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => startEditStudent(s)}
                            className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:text-blue-700 hover:border-blue-200 cursor-pointer"
                            aria-label="সম্পাদনা"
                            title="তথ্য এডিট করুন"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handleDeleteRecord('students', s.id, s.full_name)
                            }
                            disabled={deletingRecordId === s.id}
                            className="p-1.5 rounded-md border border-slate-200 text-slate-500 hover:text-red-700 hover:border-red-200 cursor-pointer disabled:opacity-50"
                            aria-label="মুছুন"
                            title="ডিলিট করুন"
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

      {/* TAB 3: FACULTY MANAGEMENT */}
      {subTab === 'faculty' && (
        <div className="space-y-5">
          {/* Faculty Action & Filter Bar */}
          <div className="bg-white/95 border border-slate-200/90 rounded-xl p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 tabular-nums">
                  শিক্ষক ও অতিথি শিক্ষক ব্যবস্থাপনা ({filteredFacultyRecords.length}{' '}
                  / {campusFaculty.length})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  নতুন শিক্ষক যোগ করুন, ডিপার্টমেন্ট বা শিফট পরিবর্তন করুন এবং বায়োডাটা আপডেট রাখুন।
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (showFacultyForm) {
                    resetFacultyForm();
                    setShowFacultyForm(false);
                  } else {
                    resetFacultyForm();
                    setShowFacultyForm(true);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {showFacultyForm ? (
                  <>
                    <X className="w-3.5 h-3.5" />
                    <span>ফর্ম বন্ধ করুন</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-3.5 h-3.5" />
                    <span>+ নতুন শিক্ষক যোগ করুন</span>
                  </>
                )}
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

          {/* Collapsible Add / Edit Faculty Form */}
          {(showFacultyForm || editingFacultyId !== null) && (
            <form
              onSubmit={handleSaveFaculty}
              className="bg-white/95 border border-blue-200/90 rounded-xl p-5 space-y-4 shadow-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">
                  {editingFacultyId
                    ? 'শিক্ষকের তথ্য ও বায়োডাটা সম্পাদনা'
                    : 'নতুন শিক্ষক / অতিথি শিক্ষক যুক্ত করুন'}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    resetFacultyForm();
                    setShowFacultyForm(false);
                  }}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  বাতিল করুন
                </button>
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
                  value={facDesignation}
                  onChange={(e) => setFacDesignation(e.target.value)}
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                >
                  {customDesignationNeeded && (
                    <option value={facDesignation}>{facDesignation}</option>
                  )}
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

              <div className="flex justify-end gap-2">
                <button
                  type="submit"
                  disabled={savingRecord || uploadingRecordPhoto}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    {savingRecord
                      ? 'সেভ হচ্ছে...'
                      : editingFacultyId
                        ? 'তথ্য আপডেট করুন'
                        : 'শিক্ষক সেভ করুন'}
                  </span>
                </button>
              </div>
            </form>
          )}

          {/* Faculty Table */}
          <div className="bg-white/95 border border-slate-200/90 rounded-xl overflow-hidden">
            {filteredFacultyRecords.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-800">
                  কোনো শিক্ষকের তথ্য পাওয়া যায়নি
                </p>
                <p className="text-xs text-slate-500">
                  ফিল্টার পরিবর্তন করে দেখুন অথবা নতুন শিক্ষক যুক্ত করুন।
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[540px]">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200/80 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4">শিক্ষক ও পদবি</th>
                      <th className="py-3 px-4">টেকনোলজি</th>
                      <th className="py-3 px-4">শিফট</th>
                      <th className="py-3 px-4">যোগাযোগ</th>
                      <th className="py-3 px-4 text-right">অ্যাকশন</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 text-xs">
                    {filteredFacultyRecords.map((f) => (
                      <tr key={f.id} className="hover:bg-slate-50/70">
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
                        <td className="py-2.5 px-4 font-mono text-slate-600">
                          {f.contact_phone || f.contact_email || '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-1">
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
                            onClick={() => startEditFaculty(f)}
                            className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:text-blue-700 hover:border-blue-200 cursor-pointer"
                            aria-label="সম্পাদনা"
                            title="তথ্য এডিট করুন"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handleDeleteRecord('faculty', f.id, f.full_name)
                            }
                            disabled={deletingRecordId === f.id}
                            className="p-1.5 rounded-md border border-slate-200 text-slate-500 hover:text-red-700 hover:border-red-200 cursor-pointer disabled:opacity-50"
                            aria-label="মুছুন"
                            title="ডিলিট করুন"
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

      {/* TAB 4: USER & ROLE CONTROL (SUPER ADMIN ONLY) */}
      {isSuperAdmin && subTab === 'roles' && (
        <div className="space-y-6">
          {/* Pending Teacher Verification Approvals */}
          {pendingFacultyApprovals.length > 0 && (
            <section className="bg-blue-50/75 border border-blue-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-blue-200 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-blue-700 shrink-0" />
                    <span className="tabular-nums">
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

          {/* Assign Role by Email / Invite Form */}
          <form
            onSubmit={handleManualRoleSubmit}
            className="bg-white/95 border border-slate-200/90 rounded-xl p-5 space-y-4"
          >
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0" />
                <span>ইমেইল দিয়ে নতুন রোল বা অ্যাক্সেস প্রদান করুন</span>
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                নিবন্ধিত যেকোনো ইউজারকে রোল দিন অথবা ভবিষ্যতে সাইন-আপ করবেন এমন ব্যক্তির ইমেইলে আগে থেকেই রোল অ্যাসাইন করে রাখুন (প্রথম ভেরিফায়েড সাইন-ইনের সাথে সাথে অ্যাক্সেস চালু হবে)।
              </p>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-[11px] bg-slate-50 border border-slate-200/80 rounded-xl p-3">
              <div>
                <p className="font-bold text-slate-900">সুপার অ্যাডমিন (admin)</p>
                <p className="text-slate-600 mt-0.5">
                  রোল নিয়ন্ত্রণ, পেন্ডিং আমন্ত্রণ ও পুরো সিস্টেমের পূর্ণ অধিকার।
                </p>
              </div>
              <div>
                <p className="font-bold text-slate-900">ম্যানেজার (manager)</p>
                <p className="text-slate-600 mt-0.5">
                  শিক্ষার্থী/শিক্ষক ডেটা, বাল্ক ইম্পোর্ট, নোটিশ, রুটিন ও মডারেশন।
                </p>
              </div>
              <div>
                <p className="font-bold text-slate-900">শিক্ষক (teacher)</p>
                <p className="text-slate-600 mt-0.5">
                  শিক্ষক প্যানেল, ক্লাস রুটিন, নোটিশ প্রকাশ ও ডিরেক্টরি।
                </p>
              </div>
              <div>
                <p className="font-bold text-slate-900">শিক্ষার্থী (student)</p>
                <p className="text-slate-600 mt-0.5">
                  সকল পাবলিক সাইন-আপের ডিফল্ট রোল; নিজ প্রোফাইল ও পোর্টাল।
                </p>
              </div>
            </div>

            <div className="grid sm:grid-cols-12 gap-3">
              <input
                type="text"
                required
                value={roleTargetInput}
                onChange={(e) => setRoleTargetInput(e.target.value)}
                placeholder="ইউজারের ইমেইল অথবা Firebase UID লিখুন..."
                className="sm:col-span-5 px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <select
                aria-label="নির্ধারিত রোল"
                value={roleTargetValue}
                onChange={(e) => setRoleTargetValue(e.target.value as UserRole)}
                className="sm:col-span-3 px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="manager">ক্যাম্পাস ম্যানেজার (Manager)</option>
                <option value="teacher">শিক্ষক (Teacher)</option>
                <option value="admin">সুপার অ্যাডমিন (Admin)</option>
                <option value="student">শিক্ষার্থী (Student)</option>
              </select>
              <select
                aria-label="ডিপার্টমেন্ট"
                value={roleDeptValue}
                onChange={(e) =>
                  setRoleDeptValue(e.target.value as BspiDepartmentName)
                }
                className="sm:col-span-2 px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {BSPI_DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={updatingRoleFor !== null}
                className="sm:col-span-2 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs sm:text-sm font-semibold hover:bg-blue-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {updatingRoleFor ? 'প্রসেস হচ্ছে...' : 'অ্যাক্সেস প্রদান করুন'}
              </button>
            </div>
          </form>

          {/* Pending Pre-Signup Role Invites */}
          {pendingInvites.length > 0 && (
            <section className="bg-white/95 border border-amber-200/90 rounded-xl overflow-hidden">
              <div className="px-4 py-3.5 border-b border-amber-200/80 bg-amber-50/70 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-amber-700 shrink-0" />
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 tabular-nums">
                      অপেক্ষমাণ রোল আমন্ত্রণ ({pendingInvites.length})
                    </h3>
                    <p className="text-xs text-slate-600">
                      এই ইমেইলগুলো দিয়ে এখনো সাইন-আপ করা হয়নি। সাইন-ইন সম্পন্ন হলেই নির্ধারিত রোল স্বয়ংক্রিয়ভাবে সক্রিয় হবে।
                    </p>
                  </div>
                </div>
              </div>
              <div className="divide-y divide-slate-200/80">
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
          <section className="bg-white/95 border border-slate-200/90 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200/80 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 tabular-nums">
                    নিবন্ধিত ব্যবহারকারী ও রোল টেবিল ({filteredDirectoryProfiles.length})
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    নিজের রোল বা মূল বুটস্ট্র্যাপড অ্যাডমিনের ({BOOTSTRAPPED_ADMIN_EMAIL}) রোল পরিবর্তন সুরক্ষিত।
                  </p>
                </div>

                <div className="relative sm:w-64">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={roleSearch}
                    onChange={(e) => setRoleSearch(e.target.value)}
                    placeholder="নাম, ইমেইল বা ডিপার্টমেন্ট খুঁজুন..."
                    className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                </div>
              </div>

              {/* Role Filter Tabs */}
              <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-lg w-fit max-w-full">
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
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                      roleFilterTab === ft.id
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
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
                    <tr className="border-b border-slate-200/80 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4">ব্যবহারকারী ও ইমেইল</th>
                      <th className="py-3 px-4">টেকনোলজি ও শিফট</th>
                      <th className="py-3 px-4">বর্তমান রোল</th>
                      <th className="py-3 px-4 text-right">রোল পরিবর্তন ও অ্যাকশন</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 text-xs">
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
                                <span>সুরক্ষিত অ্যাকাউন্ট (পরিবর্তন নিষ্ক্রিয়)</span>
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
                                {member.role !== 'student' && (
                                  <button
                                    type="button"
                                    disabled={locked || isBusy}
                                    onClick={() =>
                                      void handleAssignRole(
                                        {
                                          uid: member.uid,
                                          email: member.email,
                                          label: member.full_name,
                                        },
                                        'student',
                                      )
                                    }
                                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-red-50 hover:text-red-700 hover:border-red-200 disabled:opacity-45 cursor-pointer whitespace-nowrap"
                                  >
                                    Student-এ ডিমোট
                                  </button>
                                )}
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

      {/* TAB 5: BULK IMPORT CENTER */}
      {subTab === 'import' && (
        <div className="space-y-6">
          <section className="bg-white/95 border border-slate-200/90 rounded-xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <FileSpreadsheet className="w-5 h-5 text-blue-700 shrink-0" />
                  <span>বাল্ক ডাটা ইম্পোর্ট (CSV, Excel, JSON)</span>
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
                    ? 'নমুনা শিক্ষার্থী CSV ডাউনলোড'
                    : 'নমুনা শিক্ষক CSV ডাউনলোড'}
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
    </div>
  );
}
