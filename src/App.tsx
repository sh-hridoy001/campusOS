import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Building2,
  CalendarDays,
  Camera,
  ChevronDown,
  GraduationCap,
  IdCard,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  PackageSearch,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserCircle2,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { onIdTokenChanged, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  formatFirebaseError,
  handleFirestoreError,
  OperationType,
  timestampToIso,
} from './lib/firebase';
import {
  claimPendingRole,
  fetchLostFoundItems,
  fetchStudyNotes,
} from './lib/api';
import { parseBspiDepartmentStrict } from './lib/bspiImport';
import { compressProfileImage } from './lib/imageUtils';
import { upsertStudentDirectoryRecord } from './lib/studentDirectory';
import { BSPI_INSTITUTE } from './data/bspi';
import {
  BLOOD_GROUPS,
  BSPI_DEPARTMENTS,
  FACULTY_SHIFTS,
  NOTICE_CATEGORIES,
  SEMESTERS,
  SHIFTS,
  TEACHER_DESIGNATIONS,
  type ActiveTab,
  type BspiDepartmentName,
  type CampusFacultyRecord,
  type CampusStudentRecord,
  type ClassRoutine,
  type FacultyShiftType,
  type LostFoundReport,
  type Notice,
  type NoticeCategory,
  type SemesterType,
  type ShiftType,
  type StudyNoteMeta,
  type UserProfile,
  type UserRole,
} from './types';
import { AuthScreen } from './components/AuthScreen';
import {
  AvatarBadge,
  BioDataModal,
  type SelectedBioTarget,
} from './components/BioDataModal';
import { ProfileBioModal } from './components/ProfileBioModal';
import { StudentEditorModal } from './components/StudentEditorModal';
import { OverviewPanel } from './components/OverviewPanel';
import { NoticesPanel } from './components/NoticesPanel';
import { RoutinesPanel } from './components/RoutinesPanel';
import { DirectoryPanel } from './components/DirectoryPanel';
import { StudentDirectoryPanel } from './components/StudentDirectoryPanel';
import { TeacherDirectoryPanel } from './components/TeacherDirectoryPanel';
import { TeacherPanel } from './components/TeacherPanel';
import { AdminPanel } from './components/AdminPanel';
import { AssistantPanel } from './components/AssistantPanel';
import { NotesPanel } from './components/NotesPanel';
import { LostFoundPanel } from './components/LostFoundPanel';
import { OfflineIndicator, PWAInstallButton } from './components/PWAComponents';
import {
  LanguageToggle,
  localizeDepartment,
  localizeRole,
  localizeSemester,
  localizeShift,
  useLanguage,
} from './lib/i18n';
import { useToast } from './components/ToastProvider';

const BOOTSTRAPPED_ADMIN_EMAIL = 'sazzadhossainhridoy961@gmail.com';

export function resolveTrustedRoleFromToken(
  user: Pick<User, 'email' | 'emailVerified'>,
  claims: Record<string, unknown>,
): UserRole {
  const isVerifiedBootstrappedAdmin =
    user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL &&
    user.emailVerified === true;
  if (isVerifiedBootstrappedAdmin || claims.role === 'admin') {
    return 'admin';
  }
  if (claims.role === 'manager') {
    return 'manager';
  }
  if (claims.role === 'teacher') {
    return 'teacher';
  }
  return 'student';
}

interface NavItemConfig {
  id: ActiveTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  section: 'management' | 'campus' | 'directory-sub' | 'resources';
}

function getRoleNavItems(
  role: UserRole,
  t: (bn: string, en: string) => string,
): NavItemConfig[] {
  const managementItems: NavItemConfig[] =
    role === 'admin'
      ? [
          {
            id: 'admin-panel',
            label: t('অ্যাডমিন প্যানেল', 'Admin Panel'),
            shortLabel: t('অ্যাডমিন', 'Admin'),
            icon: ShieldCheck,
            section: 'management',
          },
        ]
      : role === 'manager'
        ? [
            {
              id: 'admin-panel',
              label: t('ম্যানেজার প্যানেল', 'Manager Panel'),
              shortLabel: t('ম্যানেজার', 'Manager'),
              icon: ShieldCheck,
              section: 'management',
            },
          ]
        : role === 'teacher'
          ? [
              {
                id: 'teacher-panel',
                label: t('শিক্ষক প্যানেল', 'Teacher Panel'),
                shortLabel: t('শিক্ষক', 'Faculty'),
                icon: GraduationCap,
                section: 'management',
              },
            ]
          : [];

  return [
    ...managementItems,
    {
      id: 'overview',
      label: t('ক্যাম্পাস ওভারভিউ', 'Campus Overview'),
      shortLabel: t('হোম', 'Home'),
      icon: LayoutDashboard,
      section: 'campus',
    },
    {
      id: 'notices',
      label: t('নোটিশ', 'Notices'),
      shortLabel: t('নোটিশ', 'Notices'),
      icon: Megaphone,
      section: 'campus',
    },
    {
      id: 'routines',
      label: t('রুটিন', 'Routines'),
      shortLabel: t('রুটিন', 'Routines'),
      icon: CalendarDays,
      section: 'campus',
    },
    {
      id: 'student-directory',
      label: t('শিক্ষার্থী ডিরেক্টরি', 'Student Directory'),
      shortLabel: t('শিক্ষার্থী', 'Students'),
      icon: Users,
      section: 'directory-sub',
    },
    {
      id: 'teacher-directory',
      label: t('শিক্ষক ডিরেক্টরি', 'Faculty Directory'),
      shortLabel: t('শিক্ষক', 'Faculty'),
      icon: GraduationCap,
      section: 'directory-sub',
    },
    {
      id: 'directory',
      label: t('বুকলিস্ট ও BTEB ২০২২', 'Booklist & BTEB 2022'),
      shortLabel: t('বুকলিস্ট', 'Booklist'),
      icon: Building2,
      section: 'resources',
    },
    {
      id: 'notes',
      label: t('PDF নোটস', 'PDF Notes'),
      shortLabel: t('PDF', 'Notes'),
      icon: BookOpen,
      section: 'resources',
    },
    {
      id: 'assistant',
      label: t('AI অ্যাসিস্ট্যান্ট', 'AI Assistant'),
      shortLabel: t('AI চ্যাট', 'AI Chat'),
      icon: MessageSquare,
      section: 'resources',
    },
    {
      id: 'lost-found',
      label: t('হারানো ও পাওয়া', 'Lost & Found'),
      shortLabel: t('হারানো', 'Lost'),
      icon: PackageSearch,
      section: 'resources',
    },
  ];
}

function getMobileBottomTabs(role: UserRole): ActiveTab[] {
  if (role === 'admin' || role === 'manager') {
    return ['admin-panel', 'overview', 'student-directory', 'teacher-directory', 'notices'];
  }
  if (role === 'teacher') {
    return ['teacher-panel', 'overview', 'student-directory', 'teacher-directory', 'routines'];
  }
  return ['overview', 'routines', 'student-directory', 'teacher-directory', 'assistant'];
}

function safeHandleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): string {
  try {
    handleFirestoreError(error, operationType, path);
  } catch (err) {
    return formatFirebaseError(err);
  }
  return formatFirebaseError(error);
}

function normalizeShift(val: unknown): ShiftType | undefined {
  return val === '1st Shift' || val === '2nd Shift' ? val : undefined;
}

function normalizeFacultyShift(val: unknown): FacultyShiftType | undefined {
  return val === '1st Shift' || val === '2nd Shift' || val === 'Both Shifts'
    ? val
    : undefined;
}

function normalizeSemester(val: unknown): SemesterType | undefined {
  return typeof val === 'string' &&
    (SEMESTERS as readonly string[]).includes(val)
    ? (val as SemesterType)
    : undefined;
}

function normalizeNoticeCategory(val: unknown): NoticeCategory {
  return typeof val === 'string' &&
    (NOTICE_CATEGORIES as readonly string[]).includes(val)
    ? (val as NoticeCategory)
    : 'General';
}

export default function App() {
  const { showToast } = useToast();
  const { lang, t } = useLanguage();
  const [booting, setBooting] = useState(true);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState('');
  const [trustedRole, setTrustedRole] = useState<UserRole>('student');

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [directoryMenuOpen, setDirectoryMenuOpen] = useState(true);
  const [assistantInitialPrompt, setAssistantInitialPrompt] = useState<string | null>(
    null,
  );
  const [routineDeptPrefill, setRoutineDeptPrefill] = useState<string | null>(null);
  const [notesDeptPrefill, setNotesDeptPrefill] = useState<string | null>(null);

  const [notices, setNotices] = useState<Notice[]>([]);
  const [routines, setRoutines] = useState<ClassRoutine[]>([]);
  const [notes, setNotes] = useState<StudyNoteMeta[]>([]);
  const [lostFound, setLostFound] = useState<LostFoundReport[]>([]);
  const [campusStudents, setCampusStudents] = useState<CampusStudentRecord[]>([]);
  const [campusFaculty, setCampusFaculty] = useState<CampusFacultyRecord[]>([]);
  const [campusDirectoryLoading, setCampusDirectoryLoading] = useState(false);
  const [directoryProfiles, setDirectoryProfiles] = useState<UserProfile[]>([]);
  const [directoryProfilesLoaded, setDirectoryProfilesLoaded] = useState(false);

  const [firestoreLoading, setFirestoreLoading] = useState(false);
  const [serverLoading, setServerLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [selectedBioTarget, setSelectedBioTarget] =
    useState<SelectedBioTarget | null>(null);
  const [editingBioStudent, setEditingBioStudent] =
    useState<CampusStudentRecord | null>(null);
  const [profileModalOpen, setProfileModalOpen] = useState(false);

  // Onboarding fallback state for first-time Google Sign-In
  const [onboardCategory, setOnboardCategory] = useState<'student' | 'teacher'>(
    'student',
  );
  const [onboardName, setOnboardName] = useState('');
  const [onboardDept, setOnboardDept] = useState<BspiDepartmentName>(
    BSPI_DEPARTMENTS[0],
  );
  const [onboardShift, setOnboardShift] = useState<ShiftType>('1st Shift');
  const [onboardSemester, setOnboardSemester] =
    useState<SemesterType>('1st Semester');
  const [onboardRoll, setOnboardRoll] = useState('');
  const [onboardReg, setOnboardReg] = useState('');
  const [onboardPhone, setOnboardPhone] = useState('');
  const [onboardSession, setOnboardSession] = useState('');
  const [onboardBatch, setOnboardBatch] = useState('');
  const [onboardSection, setOnboardSection] = useState('');
  const [onboardBloodGroup, setOnboardBloodGroup] = useState('');
  const [onboardIsGuest, setOnboardIsGuest] = useState(false);
  const [onboardDesignation, setOnboardDesignation] = useState('Instructor');
  const [onboardTeacherShift, setOnboardTeacherShift] =
    useState<FacultyShiftType>('1st Shift');
  const [onboardQualification, setOnboardQualification] = useState('');
  const [onboardSubjects, setOnboardSubjects] = useState('');
  const [onboardBio, setOnboardBio] = useState('');
  const [onboardPhotoUrl, setOnboardPhotoUrl] = useState('');
  const [onboardUploadingPhoto, setOnboardUploadingPhoto] = useState(false);
  const [onboardSaving, setOnboardSaving] = useState(false);

  const onboardingTimerRef = useRef<number | null>(null);
  const claimedPendingUidRef = useRef<string | null>(null);

  useEffect(() => {
    const unsubscribe = onIdTokenChanged(auth, async (user) => {
      if (!user) {
        if (onboardingTimerRef.current) {
          window.clearTimeout(onboardingTimerRef.current);
          onboardingTimerRef.current = null;
        }
        claimedPendingUidRef.current = null;
        setFirebaseUser(null);
        setAccessToken('');
        setTrustedRole('student');
        setProfile(null);
        setProfileLoading(false);
        setNeedsOnboarding(false);
        setNotices([]);
        setRoutines([]);
        setNotes([]);
        setLostFound([]);
        setCampusStudents([]);
        setCampusFaculty([]);
        setDirectoryProfiles([]);
        setDirectoryProfilesLoaded(false);
        setDataError(null);
        setBooting(false);
        return;
      }

      try {
        let tokenResult = await user.getIdTokenResult();
        if (
          user.emailVerified &&
          claimedPendingUidRef.current !== user.uid &&
          resolveTrustedRoleFromToken(
            user,
            tokenResult.claims as Record<string, unknown>,
          ) !== 'admin'
        ) {
          claimedPendingUidRef.current = user.uid;
          try {
            const claimRes = await claimPendingRole(tokenResult.token);
            if (claimRes.claimed) {
              tokenResult = await user.getIdTokenResult(true);
            }
          } catch {
            // Gracefully ignore claim errors so sign-in continues
          }
        }
        setAccessToken(tokenResult.token);
        setTrustedRole(
          resolveTrustedRoleFromToken(
            user,
            tokenResult.claims as Record<string, unknown>,
          ),
        );
      } catch (err) {
        setTrustedRole(resolveTrustedRoleFromToken(user, {}));
        setDataError(formatFirebaseError(err));
      }
      setFirebaseUser(user);
      setBooting(false);
    });

    return () => unsubscribe();
  }, []);

  // Listen to authenticated user's profile document in Firestore
  useEffect(() => {
    if (!firebaseUser) return;

    setProfileLoading(true);
    const profilePath = `profiles/${firebaseUser.uid}`;
    const unsubscribe = onSnapshot(
      doc(db, 'profiles', firebaseUser.uid),
      (snap) => {
        if (onboardingTimerRef.current) {
          window.clearTimeout(onboardingTimerRef.current);
          onboardingTimerRef.current = null;
        }

        if (snap.exists()) {
          try {
            window.sessionStorage.removeItem('campusos_pending_signup');
          } catch {
            // Ignore
          }
          const raw = snap.data();
          const rawDeptStr =
            typeof raw.department === 'string'
              ? raw.department
              : BSPI_DEPARTMENTS[0];
          const loadedProfile: UserProfile = {
            uid: typeof raw.uid === 'string' ? raw.uid : firebaseUser.uid,
            full_name:
              typeof raw.full_name === 'string'
                ? raw.full_name
                : firebaseUser.displayName || 'BSPI Member',
            role: trustedRole,
            status: raw.status === 'disabled' ? 'disabled' : 'active',
            department:
              parseBspiDepartmentStrict(rawDeptStr).value ?? rawDeptStr,
            shift: normalizeShift(raw.shift),
            semester: normalizeSemester(raw.semester),
            bookmarked_notices: Array.isArray(raw.bookmarked_notices)
              ? raw.bookmarked_notices.filter(
                  (id): id is string => typeof id === 'string',
                )
              : [],
            email:
              typeof raw.email === 'string'
                ? raw.email
                : firebaseUser.email || '',
            created_at: timestampToIso(raw.created_at),
          };
          setProfile(loadedProfile);
          setNeedsOnboarding(false);
          setProfileLoading(false);
          setDataError(null);
        } else {
          setProfile(null);
          let hasRecentPendingSignup = false;
          let defaultName =
            firebaseUser.displayName ||
            firebaseUser.email?.split('@')[0] ||
            'BSPI Member';
          try {
            const rawPending = window.sessionStorage.getItem(
              'campusos_pending_signup',
            );
            if (rawPending) {
              const parsed = JSON.parse(rawPending) as {
                account_type?: string;
                full_name?: string;
                department?: string;
                shift?: string;
                semester?: string;
                roll_number?: string;
                registration_number?: string;
                designation?: string;
                is_guest_teacher?: boolean;
                phone?: string;
                qualification?: string;
                subjects?: string;
                session?: string;
                batch?: string;
                section?: string;
                blood_group?: string;
                bio?: string;
                photo_url?: string;
                email?: string;
                ts?: number;
              };
              const isFresh =
                typeof parsed.ts === 'number' &&
                Date.now() - parsed.ts < 120000;
              const matchesEmail =
                !parsed.email ||
                parsed.email === (firebaseUser.email || '').toLowerCase();
              if (isFresh && matchesEmail) {
                hasRecentPendingSignup = true;
                if (parsed.account_type === 'teacher') {
                  setOnboardCategory('teacher');
                } else {
                  setOnboardCategory('student');
                }
                if (parsed.full_name) defaultName = parsed.full_name;
                if (
                  parsed.department &&
                  (BSPI_DEPARTMENTS as readonly string[]).includes(
                    parsed.department,
                  )
                ) {
                  setOnboardDept(parsed.department as BspiDepartmentName);
                }
                const nextShift = normalizeShift(parsed.shift);
                if (nextShift) setOnboardShift(nextShift);
                const nextFacShift = normalizeFacultyShift(parsed.shift);
                if (nextFacShift) setOnboardTeacherShift(nextFacShift);
                const nextSem = normalizeSemester(parsed.semester);
                if (nextSem) setOnboardSemester(nextSem);
                if (parsed.roll_number) setOnboardRoll(parsed.roll_number);
                if (parsed.registration_number) {
                  setOnboardReg(parsed.registration_number);
                }
                if (parsed.designation) setOnboardDesignation(parsed.designation);
                if (typeof parsed.is_guest_teacher === 'boolean') {
                  setOnboardIsGuest(parsed.is_guest_teacher);
                }
                if (parsed.phone) setOnboardPhone(parsed.phone);
                if (parsed.qualification) {
                  setOnboardQualification(parsed.qualification);
                }
                if (parsed.subjects) setOnboardSubjects(parsed.subjects);
                if (parsed.session) setOnboardSession(parsed.session);
                if (parsed.batch) setOnboardBatch(parsed.batch);
                if (parsed.section) setOnboardSection(parsed.section);
                if (parsed.blood_group) setOnboardBloodGroup(parsed.blood_group);
                if (parsed.bio) setOnboardBio(parsed.bio);
                if (parsed.photo_url) setOnboardPhotoUrl(parsed.photo_url);
              }
            }
          } catch {
            // Ignore malformed storage
          }
          setOnboardName(defaultName);
          onboardingTimerRef.current = window.setTimeout(
            () => {
              setNeedsOnboarding(true);
              setProfileLoading(false);
            },
            hasRecentPendingSignup ? 2200 : 750,
          );
        }
      },
      (err) => {
        setProfileLoading(false);
        setDataError(
          safeHandleFirestoreError(err, OperationType.GET, profilePath),
        );
      },
    );

    return () => {
      if (onboardingTimerRef.current) {
        window.clearTimeout(onboardingTimerRef.current);
        onboardingTimerRef.current = null;
      }
      unsubscribe();
    };
  }, [firebaseUser, trustedRole]);

  // Listen to notices & routines only after authentication + profile are ready
  const activeProfileUid = profile?.uid ?? null;
  useEffect(() => {
    if (!firebaseUser || !activeProfileUid) return;

    setFirestoreLoading(true);
    let noticesLoaded = false;
    let routinesLoaded = false;
    const markReady = () => {
      if (noticesLoaded && routinesLoaded) {
        setFirestoreLoading(false);
      }
    };

    const noticesQuery = query(
      collection(db, 'notices'),
      orderBy('created_at', 'desc'),
    );
    const unsubNotices = onSnapshot(
      noticesQuery,
      (snapshot) => {
        const items: Notice[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            title: String(data.title ?? ''),
            content: String(data.content ?? ''),
            image_url:
              typeof data.image_url === 'string' && data.image_url
                ? data.image_url
                : undefined,
            category: normalizeNoticeCategory(data.category),
            is_urgent: Boolean(data.is_urgent),
            created_by: String(data.created_by ?? ''),
            author_name: String(data.author_name ?? 'BSPI Administration'),
            author_role:
              data.author_role === 'teacher' ||
              data.author_role === 'manager' ||
              data.author_role === 'admin'
                ? data.author_role
                : 'teacher',
            author_department: String(
              data.author_department ?? 'Administration',
            ),
            created_at: timestampToIso(data.created_at),
          };
        });
        setNotices(items);
        noticesLoaded = true;
        markReady();
      },
      (err) => {
        noticesLoaded = true;
        markReady();
        setDataError(
          safeHandleFirestoreError(err, OperationType.LIST, 'notices'),
        );
      },
    );

    const routinesQuery = query(
      collection(db, 'routines'),
      orderBy('created_at', 'desc'),
    );
    const unsubRoutines = onSnapshot(
      routinesQuery,
      (snapshot) => {
        const items: ClassRoutine[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            day: String(data.day ?? 'Sunday'),
            time_slot: String(data.time_slot ?? ''),
            subject: String(data.subject ?? ''),
            teacher_name: String(data.teacher_name ?? ''),
            room: String(data.room ?? ''),
            department: String(data.department ?? BSPI_DEPARTMENTS[0]),
            shift: normalizeShift(data.shift) ?? '1st Shift',
            semester: normalizeSemester(data.semester) ?? '1st Semester',
            created_by: String(data.created_by ?? ''),
            created_at: timestampToIso(data.created_at),
          };
        });
        setRoutines(items);
        routinesLoaded = true;
        markReady();
      },
      (err) => {
        routinesLoaded = true;
        markReady();
        setDataError(
          safeHandleFirestoreError(err, OperationType.LIST, 'routines'),
        );
      },
    );

    const isTrustedAdmin = trustedRole === 'admin';

    setCampusDirectoryLoading(true);
    let studentsLoaded = false;
    let facultyLoaded = false;
    const markCampusDirectoryReady = () => {
      if (studentsLoaded && facultyLoaded) {
        setCampusDirectoryLoading(false);
      }
    };

    const unsubCampusStudents = onSnapshot(
      query(collection(db, 'campus_students'), orderBy('created_at', 'desc')),
      (snapshot) => {
        const items: CampusStudentRecord[] = [];
        for (const d of snapshot.docs) {
          const data = d.data();
          const parsedDept = parseBspiDepartmentStrict(data.department);
          if (!parsedDept.value) continue;
          items.push({
            id: d.id,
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
              typeof data.contact_email === 'string'
                ? data.contact_email
                : undefined,
            phone: typeof data.phone === 'string' ? data.phone : undefined,
            session: typeof data.session === 'string' ? data.session : undefined,
            blood_group:
              typeof data.blood_group === 'string'
                ? data.blood_group
                : undefined,
            bio: typeof data.bio === 'string' ? data.bio : undefined,
            photo_url:
              typeof data.photo_url === 'string' ? data.photo_url : undefined,
            created_by: String(data.created_by ?? ''),
            created_at: timestampToIso(data.created_at),
          });
        }
        setCampusStudents(items);
        studentsLoaded = true;
        markCampusDirectoryReady();
      },
      (err) => {
        studentsLoaded = true;
        markCampusDirectoryReady();
        setDataError(
          safeHandleFirestoreError(err, OperationType.LIST, 'campus_students'),
        );
      },
    );

    const unsubCampusFaculty = onSnapshot(
      query(collection(db, 'campus_faculty'), orderBy('created_at', 'desc')),
      (snapshot) => {
        const items: CampusFacultyRecord[] = [];
        for (const d of snapshot.docs) {
          const data = d.data();
          const parsedDept = parseBspiDepartmentStrict(data.department);
          if (!parsedDept.value) continue;
          items.push({
            id: d.id,
            full_name: String(data.full_name ?? ''),
            designation: String(data.designation ?? 'Instructor'),
            department: parsedDept.value,
            shift: normalizeFacultyShift(data.shift) ?? '1st Shift',
            is_guest_teacher: Boolean(data.is_guest_teacher),
            contact_phone:
              typeof data.contact_phone === 'string'
                ? data.contact_phone
                : undefined,
            contact_email:
              typeof data.contact_email === 'string'
                ? data.contact_email
                : undefined,
            qualification:
              typeof data.qualification === 'string'
                ? data.qualification
                : undefined,
            subjects:
              typeof data.subjects === 'string' ? data.subjects : undefined,
            bio: typeof data.bio === 'string' ? data.bio : undefined,
            photo_url:
              typeof data.photo_url === 'string' ? data.photo_url : undefined,
            verification_status:
              data.verification_status === 'pending' ||
              data.verification_status === 'verified'
                ? data.verification_status
                : undefined,
            created_by: String(data.created_by ?? ''),
            created_at: timestampToIso(data.created_at),
          });
        }
        setCampusFaculty(items);
        facultyLoaded = true;
        markCampusDirectoryReady();
      },
      (err) => {
        facultyLoaded = true;
        markCampusDirectoryReady();
        setDataError(
          safeHandleFirestoreError(err, OperationType.LIST, 'campus_faculty'),
        );
      },
    );

    let unsubProfiles: (() => void) | null = null;
    if (isTrustedAdmin) {
      setDirectoryProfilesLoaded(false);
      unsubProfiles = onSnapshot(
        collection(db, 'profiles'),
        (snapshot) => {
          const members: UserProfile[] = snapshot.docs.map((d) => {
            const data = d.data();
            const rawDept = String(data.department ?? BSPI_DEPARTMENTS[0]);
            return {
              uid: String(data.uid ?? d.id),
              full_name: String(data.full_name ?? 'BSPI Member'),
              role:
                data.role === 'teacher' ||
                data.role === 'manager' ||
                data.role === 'admin'
                  ? data.role
                  : 'student',
              status: data.status === 'disabled' ? 'disabled' : 'active',
              department: parseBspiDepartmentStrict(rawDept).value ?? rawDept,
              shift: normalizeShift(data.shift),
              semester: normalizeSemester(data.semester),
              email: String(data.email ?? ''),
              created_at: timestampToIso(data.created_at),
            };
          });
          setDirectoryProfiles(members);
          setDirectoryProfilesLoaded(true);
        },
        (err) => {
          setDirectoryProfilesLoaded(true);
          setDataError(
            safeHandleFirestoreError(err, OperationType.LIST, 'profiles'),
          );
        },
      );
    }

    return () => {
      unsubNotices();
      unsubRoutines();
      unsubCampusStudents();
      unsubCampusFaculty();
      unsubProfiles?.();
    };
  }, [firebaseUser, activeProfileUid, trustedRole]);

  useEffect(() => {
    if (!firebaseUser || !profile || trustedRole === 'admin') return;
    setDirectoryProfiles([profile]);
    setDirectoryProfilesLoaded(true);
  }, [firebaseUser, profile, trustedRole]);

  // Automatically sync signed-up portal student/teacher accounts into PII-free directory collections
  useEffect(() => {
    if (!firebaseUser || !profile || campusDirectoryLoading) return;

    if (trustedRole === 'admin') {
      if (!directoryProfilesLoaded) return;

      const storageKey = `campusos_autosynced_v1_${profile.uid}`;
      let syncedSet = new Set<string>();
      try {
        const raw = window.localStorage.getItem(storageKey);
        if (raw) {
          const arr = JSON.parse(raw);
          if (Array.isArray(arr)) {
            syncedSet = new Set(arr.filter((x): x is string => typeof x === 'string'));
          }
        }
      } catch {
        // Ignore storage restrictions
      }

      const existingStudentIds = new Set(campusStudents.map((s) => s.id));
      const existingFacultyIds = new Set(campusFaculty.map((f) => f.id));

      const missingStudents = directoryProfiles.filter((m) => {
        if (m.role !== 'student' || m.status === 'disabled') return false;
        if (
          m.uid === profile.uid ||
          m.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL
        ) {
          return false;
        }
        if (
          existingStudentIds.has(m.uid) ||
          existingFacultyIds.has(m.uid) ||
          syncedSet.has(m.uid)
        ) {
          return false;
        }
        return parseBspiDepartmentStrict(m.department).value !== null;
      });

      const missingFaculty = directoryProfiles.filter((m) => {
        if (m.role !== 'teacher' || m.status === 'disabled') return false;
        if (existingFacultyIds.has(m.uid) || syncedSet.has(m.uid)) return false;
        return parseBspiDepartmentStrict(m.department).value !== null;
      });

      if (missingStudents.length === 0 && missingFaculty.length === 0) return;

      let cancelled = false;
      void (async () => {
        try {
          const batch = writeBatch(db);
          const newlyHandled: string[] = [];

          for (const member of missingStudents.slice(0, 100)) {
            const dept = parseBspiDepartmentStrict(member.department).value;
            if (!dept) continue;
            batch.set(doc(db, 'campus_students', member.uid), {
              full_name: member.full_name.trim().slice(0, 120) || 'BSPI শিক্ষার্থী',
              roll_number: 'নিবন্ধিত',
              department: dept,
              shift: member.shift ?? '1st Shift',
              semester: member.semester ?? '1st Semester',
              batch: '',
              section: '',
              created_by: profile.uid,
              created_at: serverTimestamp(),
            });
            if (member.email) {
              batch.set(doc(db, 'campus_students', member.uid, 'private', 'info'), {
                contact_email: member.email.slice(0, 160),
                created_by: profile.uid,
                created_at: serverTimestamp(),
              });
            }
            newlyHandled.push(member.uid);
          }

          for (const member of missingFaculty.slice(0, 200)) {
            const dept = parseBspiDepartmentStrict(member.department).value;
            if (!dept) continue;
            batch.set(doc(db, 'campus_faculty', member.uid), {
              full_name: member.full_name.trim().slice(0, 120) || 'BSPI শিক্ষক',
              designation: 'Instructor',
              department: dept,
              shift: member.shift ?? '1st Shift',
              contact_phone: '',
              contact_email: member.email.slice(0, 160),
              verification_status: 'verified',
              created_by: profile.uid,
              created_at: serverTimestamp(),
            });
            newlyHandled.push(member.uid);
          }

          if (newlyHandled.length > 0 && !cancelled) {
            await batch.commit();
            try {
              const merged = new Set([...syncedSet, ...newlyHandled]);
              window.localStorage.setItem(
                storageKey,
                JSON.stringify(Array.from(merged)),
              );
            } catch {
              // Ignore storage restrictions
            }
          }
        } catch (err) {
          console.warn('Could not auto-sync portal accounts into campus directory:', err);
        }
      })();

      return () => {
        cancelled = true;
      };
    }

    if (trustedRole === 'student') {
      const sessionKey = `campusos_self_dir_synced_${profile.uid}`;
      try {
        if (window.sessionStorage.getItem(sessionKey)) return;
      } catch {
        // Ignore
      }
      const parsedDept = parseBspiDepartmentStrict(profile.department).value;
      if (!parsedDept) return;

      void (async () => {
        try {
          const [selfStudentSnap, selfFacultySnap] = await Promise.all([
            getDoc(doc(db, 'campus_students', profile.uid)),
            getDoc(doc(db, 'campus_faculty', profile.uid)),
          ]);
          if (!selfStudentSnap.exists() && !selfFacultySnap.exists()) {
            await upsertStudentDirectoryRecord({
              studentId: profile.uid,
              actorUid: profile.uid,
              publicData: {
                full_name: profile.full_name.trim().slice(0, 120) || 'BSPI শিক্ষার্থী',
                roll_number: 'নিবন্ধিত',
                department: parsedDept,
                shift: profile.shift ?? '1st Shift',
                semester: profile.semester ?? '1st Semester',
                batch: '',
                section: '',
                session: '',
                photo_url: '',
              },
              privateData: {
                registration_number: '',
                contact_email: profile.email,
                phone: '',
                blood_group: '',
                bio: '',
              },
            });
          }
          try {
            window.sessionStorage.setItem(sessionKey, '1');
          } catch {
            // Ignore
          }
        } catch (err) {
          console.warn('Could not register student entry in campus_students:', err);
        }
      })();
    }
  }, [
    firebaseUser,
    profile,
    trustedRole,
    campusDirectoryLoading,
    directoryProfilesLoaded,
    directoryProfiles,
    campusStudents,
    campusFaculty,
  ]);

  const loadServerWorkspaceData = useCallback(async (token: string) => {
    if (!token) return;
    setServerLoading(true);
    try {
      const [fetchedNotes, fetchedLostFound] = await Promise.all([
        fetchStudyNotes(token).catch(() => []),
        fetchLostFoundItems(token).catch(() => []),
      ]);
      setNotes(fetchedNotes);
      setLostFound(fetchedLostFound);
    } finally {
      setServerLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!accessToken || !activeProfileUid) return;
    void loadServerWorkspaceData(accessToken);
  }, [accessToken, activeProfileUid, loadServerWorkspaceData]);

  async function handleOnboardPhotoPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setOnboardUploadingPhoto(true);
    setDataError(null);
    try {
      const compressed = await compressProfileImage(file);
      setOnboardPhotoUrl(compressed);
    } catch (err) {
      setDataError(
        err instanceof Error
          ? err.message
          : t('ছবি প্রসেস করা যায়নি।', 'Failed to process photo.'),
      );
    } finally {
      setOnboardUploadingPhoto(false);
      e.target.value = '';
    }
  }

  async function handleCompleteOnboarding(e: React.FormEvent) {
    e.preventDefault();
    if (!firebaseUser || !onboardName.trim()) return;
    if (onboardCategory === 'student' && !onboardRoll.trim()) {
      setDataError(
        t(
          'শিক্ষার্থী প্রোফাইলের জন্য বোর্ড রোল নম্বর অবশ্যই দিন।',
          'Board roll number is required for a student profile.',
        ),
      );
      return;
    }
    if (onboardCategory === 'teacher' && !onboardDesignation.trim()) {
      setDataError(
        t(
          'শিক্ষকের পদবি নির্বাচন বা লিখুন।',
          'Please select or enter a faculty designation.',
        ),
      );
      return;
    }

    setOnboardSaving(true);
    setDataError(null);
    const cleanName = onboardName.trim().slice(0, 120);
    const cleanEmail = (
      firebaseUser.email || `${firebaseUser.uid}@campus.local`
    ).slice(0, 200);
    const profilePath = `profiles/${firebaseUser.uid}`;

    try {
      const profilePayload: Record<string, unknown> = {
        uid: firebaseUser.uid,
        full_name: cleanName,
        role: 'student',
        status: 'active',
        department: onboardDept,
        bookmarked_notices: [],
        email: cleanEmail,
        created_at: serverTimestamp(),
      };
      if (onboardCategory === 'student') {
        profilePayload.shift = onboardShift;
        profilePayload.semester = onboardSemester;
      } else if (onboardTeacherShift !== 'Both Shifts') {
        profilePayload.shift = onboardTeacherShift;
      }

      try {
        await setDoc(doc(db, 'profiles', firebaseUser.uid), profilePayload);
      } catch (firestoreErr) {
        handleFirestoreError(firestoreErr, OperationType.CREATE, profilePath);
      }

      if (onboardCategory === 'student') {
        await upsertStudentDirectoryRecord({
          studentId: firebaseUser.uid,
          actorUid: firebaseUser.uid,
          publicData: {
            full_name: cleanName,
            roll_number: onboardRoll,
            department: onboardDept,
            shift: onboardShift,
            semester: onboardSemester,
            batch: onboardBatch,
            section: onboardSection,
            session: onboardSession,
            photo_url: onboardPhotoUrl,
          },
          privateData: {
            registration_number: onboardReg,
            contact_email: cleanEmail,
            phone: onboardPhone,
            blood_group: onboardBloodGroup,
            bio: onboardBio,
          },
        });
      } else {
        try {
          await setDoc(doc(db, 'campus_faculty', firebaseUser.uid), {
            full_name: cleanName,
            designation: onboardDesignation.trim().slice(0, 80),
            department: onboardDept,
            shift: onboardTeacherShift,
            is_guest_teacher:
              onboardIsGuest || onboardTeacherShift === 'Both Shifts',
            contact_phone: onboardPhone.trim().slice(0, 40),
            contact_email: cleanEmail.slice(0, 160),
            qualification: onboardQualification.trim().slice(0, 160),
            subjects: onboardSubjects.trim().slice(0, 240),
            bio: onboardBio.trim().slice(0, 500),
            photo_url: onboardPhotoUrl,
            verification_status: 'pending',
            created_by: firebaseUser.uid,
            created_at: serverTimestamp(),
          });
        } catch (firestoreErr) {
          handleFirestoreError(
            firestoreErr,
            OperationType.CREATE,
            `campus_faculty/${firebaseUser.uid}`,
          );
        }
      }

      try {
        window.sessionStorage.removeItem('campusos_pending_signup');
      } catch {
        // Ignore
      }

      setNeedsOnboarding(false);
      showToast({
        type: 'success',
        title:
          onboardCategory === 'student'
            ? t(
                'শিক্ষার্থী প্রোফাইল ও বায়োডাটা সেভ হয়েছে',
                'Student profile & bio-data saved',
              )
            : t(
                'শিক্ষক প্রোফাইল ও বায়োডাটা সেভ হয়েছে',
                'Faculty profile & bio-data saved',
              ),
        description: `${localizeDepartment(onboardDept, lang)} · ${localizeShift(
          onboardCategory === 'student' ? onboardShift : onboardTeacherShift,
          lang,
        )}`,
      });
    } catch (err) {
      const msg = formatFirebaseError(err);
      setDataError(msg);
      showToast({
        type: 'error',
        title: t('প্রোফাইল সেভ ব্যর্থ হয়েছে', 'Failed to save profile'),
        description: msg,
      });
    } finally {
      setOnboardSaving(false);
    }
  }

  async function handleToggleBookmark(notice: Notice) {
    if (!profile) return;
    const existing = profile.bookmarked_notices ?? [];
    const alreadySaved = existing.includes(notice.id);
    const updated = alreadySaved
      ? existing.filter((id) => id !== notice.id)
      : [notice.id, ...existing.filter((id) => id !== notice.id)].slice(0, 100);

    const profilePath = `profiles/${profile.uid}`;
    try {
      try {
        await updateDoc(doc(db, 'profiles', profile.uid), {
          bookmarked_notices: updated,
        });
      } catch (firestoreErr) {
        handleFirestoreError(firestoreErr, OperationType.UPDATE, profilePath);
      }
      showToast({
        type: 'success',
        title: alreadySaved
          ? t('সংরক্ষণ সরানো হয়েছে', 'Bookmark removed')
          : t('নোটিশ সংরক্ষণ করা হয়েছে', 'Notice bookmarked'),
        description: notice.title,
      });
    } catch (err) {
      const msg = formatFirebaseError(err);
      setDataError(msg);
      showToast({
        type: 'error',
        title: t('সংরক্ষণ ব্যর্থ হয়েছে', 'Bookmark update failed'),
        description: msg,
      });
    }
  }

  async function handleSignOut() {
    await signOut(auth);
    showToast({
      type: 'info',
      title: t('লগ আউট সম্পন্ন', 'Signed out'),
      description: t(
        'আপনার CampusOS সেশন থেকে নিরাপদে লগ আউট হয়েছেন।',
        'You have safely signed out of CampusOS.',
      ),
    });
  }

  async function handleSyncWorkspace() {
    if (!firebaseUser) return;
    setDataError(null);
    try {
      const tokenResult = await firebaseUser.getIdTokenResult(true);
      setAccessToken(tokenResult.token);
      setTrustedRole(
        resolveTrustedRoleFromToken(
          firebaseUser,
          tokenResult.claims as Record<string, unknown>,
        ),
      );
      await loadServerWorkspaceData(tokenResult.token);
      showToast({
        type: 'success',
        title: t('ওয়ার্কস্পেস রিফ্রেশ সম্পন্ন', 'Workspace refreshed'),
        description: t(
          'সর্বশেষ BSPI নোটিশ, রুটিন এবং ফাইল লোড হয়েছে।',
          'Latest BSPI notices, routines, and files loaded.',
        ),
      });
    } catch (err) {
      const msg = formatFirebaseError(err);
      setDataError(msg);
      showToast({
        type: 'error',
        title: t('রিফ্রেশ ব্যর্থ হয়েছে', 'Refresh failed'),
        description: msg,
      });
    }
  }

  async function refreshNotesOnly() {
    if (!accessToken) return;
    const updated = await fetchStudyNotes(accessToken);
    setNotes(updated);
  }

  async function refreshLostFoundOnly() {
    if (!accessToken) return;
    const updated = await fetchLostFoundItems(accessToken);
    setLostFound(updated);
  }

  const roleNavItems = useMemo(
    () => getRoleNavItems(trustedRole, t),
    [trustedRole, t],
  );
  const mobileBottomTabs = useMemo(
    () => getMobileBottomTabs(trustedRole),
    [trustedRole],
  );

  useEffect(() => {
    if (
      activeTab === 'admin-panel' &&
      trustedRole !== 'admin' &&
      trustedRole !== 'manager'
    ) {
      setActiveTab('overview');
    } else if (activeTab === 'teacher-panel' && trustedRole !== 'teacher') {
      setActiveTab('overview');
    }
    if (activeTab === 'student-directory' || activeTab === 'teacher-directory') {
      setDirectoryMenuOpen(true);
    }
  }, [activeTab, trustedRole]);

  function handleQuickPromptAssistant(prompt: string) {
    setAssistantInitialPrompt(prompt);
    setActiveTab('assistant');
  }

  function handleNavigateWithDepartment(tab: ActiveTab, department?: string) {
    if (tab === 'routines' && department) {
      setRoutineDeptPrefill(department);
    } else if (tab === 'notes' && department) {
      setNotesDeptPrefill(department);
    }
    setActiveTab(tab);
  }

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="w-full max-w-sm bg-white/85 backdrop-blur-md border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-blue-700 text-white flex items-center justify-center font-display font-bold shrink-0">
              C
            </div>
            <div className="space-y-1.5 flex-1">
              <div className="h-4 bg-slate-200 rounded w-32 animate-pulse" />
              <div className="h-3 bg-slate-100 rounded w-44 animate-pulse" />
            </div>
          </div>
          <div className="space-y-2 pt-2">
            <div className="h-3 bg-slate-100 rounded w-full animate-pulse" />
            <div className="h-3 bg-slate-100 rounded w-4/5 animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  if (!firebaseUser) {
    return <AuthScreen />;
  }

  if (profileLoading && !needsOnboarding && !profile) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="w-full max-w-sm bg-white/85 backdrop-blur-md border border-slate-200 rounded-xl p-6 space-y-3 text-center">
          <div className="w-9 h-9 rounded-lg bg-blue-700 text-white flex items-center justify-center font-display font-bold mx-auto">
            C
          </div>
          <p className="text-sm font-semibold text-slate-800">
            {t(
              'আপনার BSPI কাপ্তাই ওয়ার্কস্পেস লোড হচ্ছে...',
              'Loading your BSPI Kaptai workspace...',
            )}
          </p>
          <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
            <div className="h-full w-1/2 bg-blue-600/70 rounded-full animate-pulse mx-auto" />
          </div>
        </div>
      </div>
    );
  }

  if (needsOnboarding || !profile) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 sm:p-6">
        <form
          onSubmit={handleCompleteOnboarding}
          className="w-full max-w-xl bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl shadow-xs p-5 sm:p-7 space-y-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-blue-700">
                {lang === 'en'
                  ? `${BSPI_INSTITUTE.fullName} · Code ${BSPI_INSTITUTE.instituteCode}`
                  : `${BSPI_INSTITUTE.fullNameBn} · কোড ${BSPI_INSTITUTE.instituteCode}`}
              </p>
              <h1 className="mt-1 text-xl sm:text-2xl font-bold text-slate-900">
                {t(
                  'আপনার ক্যাম্পাস প্রোফাইল ও বায়োডাটা সম্পূর্ণ করুন',
                  'Complete Your Campus Profile & Bio-Data',
                )}
              </h1>
              <p className="mt-1 text-xs sm:text-sm text-slate-600">
                {t(
                  'আপনি শিক্ষার্থী নাকি শিক্ষক তা নির্বাচন করে আপনার পূর্ণ তথ্য সংরক্ষণ করুন।',
                  'Choose student or teacher to save your complete profile.',
                )}
              </p>
            </div>
            <LanguageToggle compact />
          </div>

          {dataError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {dataError}
            </div>
          )}

          {/* 2-Option Category Selector */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                setOnboardCategory('student');
                setDataError(null);
              }}
              className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                onboardCategory === 'student'
                  ? 'border-blue-600 bg-blue-50/80'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs sm:text-sm font-bold text-slate-900">
                  {t('১. শিক্ষার্থী', '1. Student')}
                </span>
                <GraduationCap
                  className={`w-4 h-4 ${
                    onboardCategory === 'student' ? 'text-blue-700' : 'text-slate-400'
                  }`}
                />
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {t('রোল, সেমিস্টার ও শিফট', 'Roll, semester & shift')}
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setOnboardCategory('teacher');
                setDataError(null);
              }}
              className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                onboardCategory === 'teacher'
                  ? 'border-blue-600 bg-blue-50/80'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs sm:text-sm font-bold text-slate-900">
                  {t('২. শিক্ষক / অতিথি', '2. Faculty / Guest')}
                </span>
                <UserCheck
                  className={`w-4 h-4 ${
                    onboardCategory === 'teacher' ? 'text-blue-700' : 'text-slate-400'
                  }`}
                />
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {t(
                  'নিয়মিত ও উভয় শিফটের অতিথি শিক্ষক',
                  'Regular & both-shift guest faculty',
                )}
              </p>
            </button>
          </div>

          {/* Photo Picker */}
          <div className="flex items-center gap-3.5 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
            <AvatarBadge
              name={onboardName || (onboardCategory === 'student' ? 'ST' : 'TR')}
              photoUrl={onboardPhotoUrl}
              size="lg"
            />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-slate-800">
                {t('প্রোফাইল ছবি', 'Profile Photo')}
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer">
                  <Camera className="w-3.5 h-3.5 text-blue-700" />
                  <span>
                    {onboardUploadingPhoto
                      ? t('প্রসেস হচ্ছে...', 'Processing...')
                      : t('ছবি আপলোড করুন', 'Upload Photo')}
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => void handleOnboardPhotoPick(e)}
                    className="sr-only"
                    disabled={onboardUploadingPhoto || onboardSaving}
                  />
                </label>
                {onboardPhotoUrl && (
                  <button
                    type="button"
                    onClick={() => setOnboardPhotoUrl('')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-xs text-red-700 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>{t('সরান', 'Remove')}</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="onboard-name"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                {t('পুরো নাম *', 'Full Name *')}
              </label>
              <input
                id="onboard-name"
                type="text"
                required
                maxLength={120}
                value={onboardName}
                onChange={(e) => setOnboardName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label
                htmlFor="onboard-dept"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                {t('টেকনোলজি / ডিপার্টমেন্ট *', 'Technology / Department *')}
              </label>
              <select
                id="onboard-dept"
                value={onboardDept}
                onChange={(e) =>
                  setOnboardDept(e.target.value as BspiDepartmentName)
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              >
                {BSPI_DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {localizeDepartment(d, lang)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {onboardCategory === 'student' ? (
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="onboard-roll"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  {t('বোর্ড রোল নম্বর *', 'Board Roll Number *')}
                </label>
                <div className="relative">
                  <IdCard className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="onboard-roll"
                    type="text"
                    required
                    maxLength={40}
                    value={onboardRoll}
                    onChange={(e) => setOnboardRoll(e.target.value)}
                    placeholder={t('যেমন: 654321', 'e.g. 654321')}
                    className="w-full pl-8 pr-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>
              <div>
                <label
                  htmlFor="onboard-reg"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  {t('রেজিস্ট্রেশন নম্বর', 'Registration Number')}
                </label>
                <input
                  id="onboard-reg"
                  type="text"
                  maxLength={40}
                  value={onboardReg}
                  onChange={(e) => setOnboardReg(e.target.value)}
                  placeholder={t('যেমন: 1502234567', 'e.g. 1502234567')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label
                  htmlFor="onboard-shift"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  {t('শিফট *', 'Shift *')}
                </label>
                <select
                  id="onboard-shift"
                  value={onboardShift}
                  onChange={(e) => setOnboardShift(e.target.value as ShiftType)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                >
                  {SHIFTS.map((s) => (
                    <option key={s} value={s}>
                      {localizeShift(s, lang)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="onboard-semester"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  {t('সেমিস্টার *', 'Semester *')}
                </label>
                <select
                  id="onboard-semester"
                  value={onboardSemester}
                  onChange={(e) =>
                    setOnboardSemester(e.target.value as SemesterType)
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                >
                  {SEMESTERS.map((sem) => (
                    <option key={sem} value={sem}>
                      {localizeSemester(sem, lang)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="onboard-phone-st"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  {t('মোবাইল নম্বর', 'Mobile Number')}
                </label>
                <input
                  id="onboard-phone-st"
                  type="text"
                  maxLength={40}
                  value={onboardPhone}
                  onChange={(e) => setOnboardPhone(e.target.value)}
                  placeholder="017..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="onboard-batch"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    {t('ব্যাচ (Batch)', 'Batch')}
                  </label>
                  <input
                    id="onboard-batch"
                    type="text"
                    maxLength={30}
                    value={onboardBatch}
                    onChange={(e) => setOnboardBatch(e.target.value)}
                    placeholder={t('যেমন: ২০২৩', 'e.g. 2023')}
                    className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label
                    htmlFor="onboard-section"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    {t('সেকশন (Section)', 'Section')}
                  </label>
                  <input
                    id="onboard-section"
                    type="text"
                    maxLength={20}
                    value={onboardSection}
                    onChange={(e) => setOnboardSection(e.target.value)}
                    placeholder={t('যেমন: A / B', 'e.g. A / B')}
                    className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="onboard-session"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    {t('সেশন', 'Session')}
                  </label>
                  <input
                    id="onboard-session"
                    type="text"
                    maxLength={30}
                    value={onboardSession}
                    onChange={(e) => setOnboardSession(e.target.value)}
                    placeholder="2023-24"
                    className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label
                    htmlFor="onboard-blood"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    {t('রক্তের গ্রুপ', 'Blood Group')}
                  </label>
                  <select
                    id="onboard-blood"
                    value={onboardBloodGroup}
                    onChange={(e) => setOnboardBloodGroup(e.target.value)}
                    className="w-full px-2 py-2 text-sm border border-slate-300 rounded-lg"
                  >
                    <option value="">{t('ঐচ্ছিক', 'Optional')}</option>
                    {BLOOD_GROUPS.map((bg) => (
                      <option key={bg} value={bg}>
                        {bg}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-blue-200/80 bg-blue-50/55 cursor-pointer">
                <input
                  type="checkbox"
                  checked={onboardIsGuest}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setOnboardIsGuest(checked);
                    if (checked) {
                      setOnboardTeacherShift('Both Shifts');
                      if (onboardDesignation === 'Instructor') {
                        setOnboardDesignation('Guest Teacher');
                      }
                    }
                  }}
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 text-blue-700"
                />
                <span className="text-xs text-slate-700 leading-relaxed">
                  <strong className="font-semibold text-slate-900">
                    {t(
                      'অতিথি শিক্ষক (Guest Teacher)',
                      'Guest / Part-Time Teacher',
                    )}
                  </strong>{' '}
                  {t(
                    '— ১ম ও ২য় উভয় শিফটে ক্লাস নিলে এটি চালু করুন',
                    '— Enable if teaching classes in both shifts',
                  )}
                </span>
              </label>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="onboard-designation"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    {t('পদবি *', 'Designation *')}
                  </label>
                  <select
                    id="onboard-designation"
                    value={onboardDesignation}
                    onChange={(e) => setOnboardDesignation(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  >
                    {TEACHER_DESIGNATIONS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="onboard-teacher-shift"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    {t('ক্লাস শিফট *', 'Class Shift *')}
                  </label>
                  <select
                    id="onboard-teacher-shift"
                    value={onboardTeacherShift}
                    onChange={(e) =>
                      setOnboardTeacherShift(e.target.value as FacultyShiftType)
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  >
                    {FACULTY_SHIFTS.map((s) => (
                      <option key={s} value={s}>
                        {localizeShift(s, lang)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="onboard-phone-tr"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    {t('মোবাইল নম্বর', 'Mobile Number')}
                  </label>
                  <input
                    id="onboard-phone-tr"
                    type="text"
                    maxLength={40}
                    value={onboardPhone}
                    onChange={(e) => setOnboardPhone(e.target.value)}
                    placeholder="01711-XXXXXX"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label
                    htmlFor="onboard-qual"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    {t('শিক্ষাগত যোগ্যতা', 'Qualification')}
                  </label>
                  <input
                    id="onboard-qual"
                    type="text"
                    maxLength={160}
                    value={onboardQualification}
                    onChange={(e) => setOnboardQualification(e.target.value)}
                    placeholder={t('যেমন: B.Sc in CSE', 'e.g. B.Sc in CSE')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label
                    htmlFor="onboard-subjects"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    {t('পাঠদানের বিষয়সমূহ', 'Subjects Taught')}
                  </label>
                  <input
                    id="onboard-subjects"
                    type="text"
                    maxLength={240}
                    value={onboardSubjects}
                    onChange={(e) => setOnboardSubjects(e.target.value)}
                    placeholder={t(
                      'যেমন: Python, Database Management',
                      'e.g. Python, Database Management',
                    )}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor="onboard-bio"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              {t('সংক্ষিপ্ত পরিচিতি (ঐচ্ছিক)', 'Short Bio (Optional)')}
            </label>
            <input
              id="onboard-bio"
              type="text"
              maxLength={500}
              value={onboardBio}
              onChange={(e) => setOnboardBio(e.target.value)}
              placeholder={t('ঠিকানা বা পরিচিতি...', 'Address or bio...')}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              {t('লগ আউট', 'Sign Out')}
            </button>
            <button
              type="submit"
              disabled={onboardSaving || onboardUploadingPhoto}
              className="px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-medium hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
            >
              {onboardSaving
                ? t('সংরক্ষণ হচ্ছে...', 'Saving...')
                : t(
                    'প্রোফাইল সেভ করে প্রবেশ করুন',
                    'Save Profile & Continue',
                  )}
            </button>
          </div>
        </form>
      </div>
    );
  }

  if (
    profile.status === 'disabled' &&
    profile.email.toLowerCase() !== BOOTSTRAPPED_ADMIN_EMAIL
  ) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-xs p-6 space-y-4 text-center">
          <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto">
            <AlertCircle className="w-5 h-5" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-bold text-slate-900">
              {t('অ্যাকাউন্টটি সাময়িকভাবে নিষ্ক্রিয় করা হয়েছে', 'Account Temporarily Disabled')}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              {t(
                'ক্যাম্পাস অ্যাডমিন এই অ্যাকাউন্টের অ্যাক্সেস সাময়িকভাবে বন্ধ রেখেছেন। পুনরায় চালুর জন্য BSPI কাপ্তাই অ্যাডমিন প্যানেলের সাথে যোগাযোগ করুন।',
                'A campus administrator has temporarily disabled access for this account. Please contact the BSPI Kaptai administration to restore access.',
              )}
            </p>
            <p className="text-xs font-mono text-slate-500 pt-1">
              {profile.email}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs sm:text-sm font-semibold hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>{t('লগ আউট করুন', 'Sign Out')}</span>
          </button>
        </div>
      </div>
    );
  }

  const myStudentRecord = campusStudents.find((s) => s.id === profile.uid);
  const myFacultyRecord = campusFaculty.find((f) => f.id === profile.uid);
  const currentUserPhoto =
    myFacultyRecord?.photo_url || myStudentRecord?.photo_url;

  const currentNavLabel =
    roleNavItems.find((item) => item.id === activeTab)?.label ??
    t('ওভারভিউ', 'Overview');
  const managementNavItems = roleNavItems.filter(
    (item) => item.section === 'management',
  );
  const campusNavItems = roleNavItems.filter((item) => item.section === 'campus');
  const directorySubItems = roleNavItems.filter(
    (item) => item.section === 'directory-sub',
  );
  const resourceNavItems = roleNavItems.filter(
    (item) => item.section === 'resources',
  );
  const isDirectorySubActive =
    activeTab === 'student-directory' || activeTab === 'teacher-directory';
  const workspaceLoading =
    firestoreLoading || serverLoading || campusDirectoryLoading;

  const openMyBioCard = () => {
    if (myStudentRecord) {
      setSelectedBioTarget({ kind: 'student', record: myStudentRecord });
    } else if (myFacultyRecord) {
      setSelectedBioTarget({ kind: 'faculty', record: myFacultyRecord });
    } else {
      setProfileModalOpen(true);
    }
  };

  const renderSidebarNavigation = (isMobile: boolean) => {
    const selectTab = (tab: ActiveTab) => {
      setActiveTab(tab);
      if (isMobile) setMobileMenuOpen(false);
    };

    const renderNavButton = (item: NavItemConfig) => {
      const Icon = item.icon;
      const active = activeTab === item.id;
      return (
        <button
          key={item.id}
          type="button"
          onClick={() => selectTab(item.id)}
          className={`relative w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors duration-150 whitespace-nowrap cursor-pointer active:scale-[0.98] ${
            active
              ? 'text-blue-800'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
          }`}
        >
          {active && !isMobile && (
            <motion.span
              layoutId="desktop-nav-active"
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="absolute inset-0 rounded-lg bg-blue-50/95 border border-blue-200/70 shadow-2xs"
              aria-hidden="true"
            />
          )}
          {active && isMobile && (
            <span
              className="absolute inset-0 rounded-lg bg-blue-50/95 border border-blue-200/70"
              aria-hidden="true"
            />
          )}
          <Icon
            className={`relative z-10 w-4 h-4 shrink-0 transition-colors duration-150 ${
              active ? 'text-blue-700' : 'text-slate-400'
            }`}
          />
          <span className="relative z-10 truncate">{item.label}</span>
        </button>
      );
    };

    return (
      <nav className="flex-1 p-3 space-y-5 overflow-y-auto">
        {/* 1. Administration / Management (Admin & Teacher only; hidden for Students) */}
        {managementNavItems.length > 0 && (
          <div className="space-y-1">
            <p className="px-3 text-[11px] font-semibold text-slate-400 tracking-wide">
              {t('ম্যানেজমেন্ট ও প্রশাসন', 'Management & Admin')}
            </p>
            {managementNavItems.map(renderNavButton)}
          </div>
        )}

        {/* 2. Campus */}
        <div className="space-y-1">
          <p className="px-3 text-[11px] font-semibold text-slate-400 tracking-wide">
            {t('ক্যাম্পাস', 'Campus')}
          </p>
          {campusNavItems.map(renderNavButton)}
        </div>

        {/* 3. Campus Directory (Expandable Menu with Students & Teachers) */}
        <div className="space-y-1">
          <p className="px-3 text-[11px] font-semibold text-slate-400 tracking-wide">
            {t('ক্যাম্পাস ডিরেক্টরি', 'Campus Directory')}
          </p>
          <button
            type="button"
            aria-expanded={directoryMenuOpen}
            onClick={() => setDirectoryMenuOpen((prev) => !prev)}
            className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              isDirectorySubActive
                ? 'bg-slate-100/90 text-slate-900'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
            }`}
          >
            <span className="flex items-center gap-3 min-w-0">
              <Users
                className={`w-4 h-4 shrink-0 ${
                  isDirectorySubActive ? 'text-blue-700' : 'text-slate-400'
                }`}
              />
              <span className="truncate">
                {t('ডিরেক্টরি তালিকা', 'Directories')}
              </span>
            </span>
            <ChevronDown
              className={`w-4 h-4 shrink-0 text-slate-400 transition-transform duration-150 ${
                directoryMenuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {directoryMenuOpen && (
            <div className="pl-3 ml-3 border-l border-slate-200/90 space-y-1 pt-0.5">
              {directorySubItems.map(renderNavButton)}
            </div>
          )}
        </div>

        {/* 4. Resources */}
        <div className="space-y-1">
          <p className="px-3 text-[11px] font-semibold text-slate-400 tracking-wide">
            {t('রিসোর্স ও সহায়তা', 'Resources & Tools')}
          </p>
          {resourceNavItems.map(renderNavButton)}
        </div>
      </nav>
    );
  };

  const renderSidebarAccount = (isMobile: boolean) => (
    <div className="p-3.5 border-t border-slate-200/80 space-y-2">
      <p className="px-1 text-[11px] font-semibold text-slate-400 tracking-wide">
        {t('অ্যাকাউন্ট', 'Account')}
      </p>
      <button
        type="button"
        onClick={() => {
          if (isMobile) setMobileMenuOpen(false);
          setProfileModalOpen(true);
        }}
        className="w-full flex items-center gap-2.5 text-left p-2 rounded-xl hover:bg-slate-100/80 transition-colors cursor-pointer"
      >
        <AvatarBadge
          name={profile.full_name}
          photoUrl={currentUserPhoto}
          size="md"
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900 truncate">
            {profile.full_name}
          </p>
          <p className="text-xs text-slate-500 truncate">
            {localizeRole(trustedRole, lang)} ·{' '}
            {localizeDepartment(profile.department, lang)}
          </p>
        </div>
      </button>

      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => {
            if (isMobile) setMobileMenuOpen(false);
            setProfileModalOpen(true);
          }}
          className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          <UserCircle2 className="w-3.5 h-3.5 text-blue-700 shrink-0" />
          <span className="truncate">{t('আমার প্রোফাইল', 'My Profile')}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            if (isMobile) setMobileMenuOpen(false);
            openMyBioCard();
          }}
          className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          <IdCard className="w-3.5 h-3.5 text-blue-700 shrink-0" />
          <span className="truncate">{t('আমার বায়োডাটা', 'My Bio-Data')}</span>
        </button>
      </div>

      <button
        type="button"
        onClick={() => void handleSignOut()}
        className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-all duration-150 active:scale-[0.98] cursor-pointer"
      >
        <LogOut className="w-3.5 h-3.5" />
        <span>{t('লগ আউট', 'Sign Out')}</span>
      </button>
    </div>
  );

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen flex">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-white/95 backdrop-blur-md border-r border-slate-200/80 sticky top-0 h-screen">
          <div className="px-5 h-16 border-b border-slate-200/80 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-lg bg-blue-700 text-white flex items-center justify-center font-display font-bold text-sm">
                C
              </div>
              <span className="font-display font-bold text-base tracking-tight text-slate-900 whitespace-nowrap">
                CampusOS
              </span>
            </div>
            <span className="text-[11px] font-semibold text-blue-800 whitespace-nowrap">
              {localizeRole(trustedRole, lang)}
            </span>
          </div>

          {renderSidebarNavigation(false)}
          {renderSidebarAccount(false)}
        </aside>

        {/* Mobile Drawer Sidebar */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <div className="fixed inset-0 z-50 lg:hidden flex">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
                onClick={() => setMobileMenuOpen(false)}
              />
              <motion.aside
                initial={{ x: '-100%' }}
                animate={{ x: 0 }}
                exit={{ x: '-100%' }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="relative w-72 max-w-[82vw] bg-white h-full flex flex-col border-r border-slate-200 z-10 shadow-xl"
              >
                <div className="px-5 h-14 border-b border-slate-200 flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-lg bg-blue-700 text-white flex items-center justify-center font-display font-bold text-sm">
                      C
                    </div>
                    <span className="font-display font-bold text-base text-slate-900">
                      CampusOS
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
                    aria-label="Close navigation menu"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {renderSidebarNavigation(true)}
                {renderSidebarAccount(true)}
              </motion.aside>
            </div>
          )}
        </AnimatePresence>

        {/* Main Content Viewport */}
        <div className="flex-1 min-w-0 flex flex-col">
          <OfflineIndicator />
          {/* Top Bar */}
          <header className="h-14 lg:h-16 bg-white/85 backdrop-blur-md border-b border-slate-200/80 px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
                aria-label="Open navigation menu"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="flex items-center gap-2 text-sm text-slate-500 truncate">
                <span className="font-medium text-slate-400">BSPI Kaptai</span>
                <span aria-hidden="true">/</span>
                <span className="font-semibold text-slate-900 truncate">
                  {currentNavLabel}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <PWAInstallButton compact />
              <LanguageToggle compact />
              <button
                type="button"
                onClick={() => setProfileModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <UserCircle2 className="w-3.5 h-3.5 text-blue-700" />
                <span className="hidden sm:inline">
                  {t('আমার প্রোফাইল', 'My Profile')}
                </span>
                <span className="sm:hidden">{t('প্রোফাইল', 'Profile')}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSyncWorkspace()}
                disabled={workspaceLoading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${workspaceLoading ? 'animate-spin' : ''}`}
                />
                <span className="hidden sm:inline">
                  {t('রিফ্রেশ', 'Refresh')}
                </span>
              </button>
            </div>
          </header>

          {/* Main Workspace */}
          <main className="flex-1 p-4 sm:p-8 pb-20 lg:pb-8 max-w-7xl w-full mx-auto">
            {dataError && (
              <div className="mb-6 p-4 rounded-xl border border-red-200 bg-red-50 text-red-800 text-sm flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>{dataError}</span>
              </div>
            )}

            {myFacultyRecord?.verification_status === 'pending' &&
              trustedRole === 'student' && (
                <div className="mb-6 p-4 rounded-xl border border-blue-200 bg-blue-50/80 text-blue-950 text-xs sm:text-sm flex items-start gap-2.5">
                  <UserCheck className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">
                      {t(
                        'আপনার শিক্ষক প্রোফাইল ও বায়োডাটা ডাটাবেসে সংরক্ষিত হয়েছে',
                        'Your faculty profile & bio-data have been saved',
                      )}
                    </p>
                    <p className="text-xs text-blue-800 mt-0.5">
                      {t(
                        'ক্যাম্পাস অ্যাডমিন অনুমোদন করলে আপনার জন্য পূর্ণ শিক্ষক প্যানেল (নোটিশ পোস্ট ও ক্লাস রুটিন) সক্রিয় হবে। ততক্ষণ পর্যন্ত ক্যাম্পাস ডিরেক্টরিতে আপনার প্রোফাইল দৃশ্যমান থাকবে।',
                        'Your full Faculty Panel (posting notices & class routines) will unlock once approved by a Campus Admin. Meanwhile, your profile is listed in the Campus Directory.',
                      )}
                    </p>
                  </div>
                </div>
              )}

            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              >
                {activeTab === 'overview' && (
                  <OverviewPanel
                    profile={profile}
                    accessToken={accessToken}
                    notices={notices}
                    routines={routines}
                    notes={notes}
                    lostFound={lostFound}
                    campusStudents={campusStudents}
                    campusFaculty={campusFaculty}
                    onNavigate={setActiveTab}
                    onQuickPromptAssistant={handleQuickPromptAssistant}
                    onToggleBookmark={handleToggleBookmark}
                    onOpenProfile={() => setProfileModalOpen(true)}
                  />
                )}

                {activeTab === 'student-directory' && (
                  <StudentDirectoryPanel
                    profile={profile}
                    campusStudents={campusStudents}
                    loading={campusDirectoryLoading}
                    onNavigate={setActiveTab}
                    onSelectBioTarget={setSelectedBioTarget}
                  />
                )}

                {activeTab === 'teacher-directory' && (
                  <TeacherDirectoryPanel
                    profile={profile}
                    campusFaculty={campusFaculty}
                    loading={campusDirectoryLoading}
                    onNavigate={setActiveTab}
                    onSelectBioTarget={setSelectedBioTarget}
                  />
                )}

                {activeTab === 'teacher-panel' && trustedRole === 'teacher' && (
                  <TeacherPanel
                    profile={profile}
                    accessToken={accessToken}
                    facultyRecord={myFacultyRecord}
                    notices={notices}
                    routines={routines}
                    campusStudents={campusStudents}
                    campusFacultyCount={campusFaculty.length}
                    onNavigate={setActiveTab}
                    onSelectBioTarget={setSelectedBioTarget}
                    onRefreshNotes={refreshNotesOnly}
                  />
                )}

                {activeTab === 'admin-panel' &&
                  (trustedRole === 'admin' || trustedRole === 'manager') && (
                  <AdminPanel
                    profile={profile}
                    accessToken={accessToken}
                    notices={notices}
                    routines={routines}
                    campusStudents={campusStudents}
                    campusFaculty={campusFaculty}
                    directoryProfiles={directoryProfiles}
                    onNavigate={setActiveTab}
                    onSelectBioTarget={setSelectedBioTarget}
                  />
                )}

                {activeTab === 'notices' && (
                  <NoticesPanel
                    profile={profile}
                    accessToken={accessToken}
                    notices={notices}
                    loading={firestoreLoading}
                  />
                )}

                {activeTab === 'routines' && (
                  <RoutinesPanel
                    profile={profile}
                    routines={routines}
                    loading={firestoreLoading}
                    initialDepartmentFilter={routineDeptPrefill}
                    onClearInitialDepartment={() => setRoutineDeptPrefill(null)}
                  />
                )}

                {activeTab === 'directory' && (
                  <DirectoryPanel
                    profile={profile}
                    onNavigateWithDepartment={handleNavigateWithDepartment}
                  />
                )}

                {activeTab === 'assistant' && (
                  <AssistantPanel
                    profile={profile}
                    accessToken={accessToken}
                    notices={notices}
                    routines={routines}
                    initialPrompt={assistantInitialPrompt}
                    onClearInitialPrompt={() => setAssistantInitialPrompt(null)}
                  />
                )}

                {activeTab === 'notes' && (
                  <NotesPanel
                    profile={profile}
                    accessToken={accessToken}
                    notes={notes}
                    loading={serverLoading}
                    onRefresh={refreshNotesOnly}
                    initialDepartmentFilter={notesDeptPrefill}
                    onClearInitialDepartment={() => setNotesDeptPrefill(null)}
                  />
                )}

                {activeTab === 'lost-found' && (
                  <LostFoundPanel
                    profile={profile}
                    accessToken={accessToken}
                    items={lostFound}
                    loading={serverLoading}
                    onRefresh={refreshLostFoundOnly}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </main>
        </div>

        {/* Mobile Bottom Navigation Bar */}
        <nav
          aria-label="Mobile quick navigation"
          className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-white/95 backdrop-blur-md border-t border-slate-200/80 grid grid-cols-5"
        >
          {mobileBottomTabs.map((tabId) => {
            const item = roleNavItems.find((n) => n.id === tabId) ?? roleNavItems[0];
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors duration-150 whitespace-nowrap cursor-pointer active:scale-95 ${
                  active ? 'text-blue-700' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="mobile-tab-indicator"
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute top-0 inset-x-4 h-0.5 rounded-full bg-blue-700"
                    aria-hidden="true"
                  />
                )}
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-blue-700' : 'text-slate-400'
                  }`}
                />
                <span>{item.shortLabel}</span>
              </button>
            );
          })}
        </nav>

        <BioDataModal
          target={selectedBioTarget}
          viewerRole={trustedRole}
          viewerUid={profile.uid}
          onClose={() => setSelectedBioTarget(null)}
          onEditStudent={
            trustedRole === 'admin' || trustedRole === 'manager'
              ? (student) => setEditingBioStudent(student)
              : undefined
          }
        />
        {(trustedRole === 'admin' || trustedRole === 'manager') && (
          <StudentEditorModal
            open={editingBioStudent !== null}
            actorUid={profile.uid}
            student={editingBioStudent}
            canDelete
            onClose={() => setEditingBioStudent(null)}
          />
        )}
        <ProfileBioModal
          open={profileModalOpen}
          profile={profile}
          existingStudent={myStudentRecord}
          existingFaculty={myFacultyRecord}
          onClose={() => setProfileModalOpen(false)}
        />
      </div>
    </MotionConfig>
  );
}
