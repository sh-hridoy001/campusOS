import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BellRing,
  Building2,
  Camera,
  CheckCircle2,
  Clock,
  ExternalLink,
  GraduationCap,
  IdCard,
  Lock,
  Mail,
  Phone,
  Search,
  ShieldCheck,
  Trash2,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  auth,
  db,
  formatFirebaseError,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { compressProfileImage } from '../lib/imageUtils';
import { upsertStudentDirectoryRecord } from '../lib/studentDirectory';
import { BSPI_INSTITUTE } from '../data/bspi';
import {
  BLOOD_GROUPS,
  BSPI_DEPARTMENTS,
  FACULTY_SHIFTS,
  SEMESTERS,
  SHIFTS,
  TEACHER_DESIGNATIONS,
  type BspiDepartmentName,
  type FacultyShiftType,
  type SemesterType,
  type ShiftType,
} from '../types';
import {
  LanguageToggle,
  localizeDepartment,
  localizeSemester,
  localizeShift,
  useLanguage,
} from '../lib/i18n';
import { AvatarBadge } from './BioDataModal';
import { PWAInstallButton } from './PWAComponents';
import { ThemeSwitcher } from './TopNavShell';
import { useToast } from './ToastProvider';

type SignupAccountCategory = 'student' | 'teacher';
type ShowcaseRoleKey = 'student' | 'teacher' | 'admin';

const ROLE_SHOWCASE_PREVIEWS: Record<
  ShowcaseRoleKey,
  {
    labelBn: string;
    labelEn: string;
    summaryBn: string;
    summaryEn: string;
    pointsBn: string[];
    pointsEn: string[];
  }
> = {
  student: {
    labelBn: 'শিক্ষার্থীদের জন্য',
    labelEn: 'For Students',
    summaryBn: 'বোর্ড রোল, শিফট ও সেমিস্টার অনুযায়ী আজকের ক্লাস এবং একাডেমিক রিসোর্স।',
    summaryEn: "Today's classes, urgent notices, and study PDFs tailored to your roll, shift & semester.",
    pointsBn: [
      'আজকের লাইভ ও পরবর্তী ক্লাস রুটিন এবং রুম নম্বর',
      'BTEB প্রবিধান ২০২২ বইয়ের তালিকা ও PDF স্টাডি নোট',
      '৬টি টেকনোলজির শিক্ষার্থী-শিক্ষক ডিরেক্টরি ও জরুরি নোটিশ',
    ],
    pointsEn: [
      'Live & upcoming class spotlight with room numbers',
      'BTEB Probidhan 2022 booklists & downloadable PDF notes',
      '6-technology campus directory & urgent notice alerts',
    ],
  },
  teacher: {
    labelBn: 'শিক্ষকদের জন্য',
    labelEn: 'For Teachers',
    summaryBn: '১ম ও ২য় শিফট অথবা উভয় শিফটের অতিথি শিক্ষকদের ক্লাস ও নোটিশ ওয়ার্কস্পেস।',
    summaryEn: 'Unified teaching workspace for regular and both-shift guest faculty.',
    pointsBn: [
      'নিজস্ব ও পুরো ডিপার্টমেন্টের সাপ্তাহিক ক্লাস শিডিউল',
      'নির্দিষ্ট শিফট ও সেমিস্টার লক্ষ্য করে ডিপার্টমেন্টাল নোটিশ',
      'দ্রুত লেকচার শীট / PDF নোট আপলোড ও শিক্ষার্থী তালিকা',
    ],
    pointsEn: [
      'Personal & department weekly timetables in one view',
      'Targeted department notices by shift and semester',
      'Quick PDF study resource sharing & student rosters',
    ],
  },
  admin: {
    labelBn: 'অ্যাডমিনদের জন্য',
    labelEn: 'For Admins',
    summaryBn: 'নিরাপদ রোল ম্যানেজমেন্ট, ডুপ্লিকেট চেকসহ বাল্ক ইম্পোর্ট এবং অডিট লগ।',
    summaryEn: 'Secure role governance, duplicate-checked bulk imports & immutable audit logs.',
    pointsBn: [
      'ছবি বা CSV/Excel ইম্পোর্টের আগে ইনলাইন এডিট ও ডুপ্লিকেট যাচাই',
      'তাৎক্ষণিক রোল পরিবর্তন, সক্রিয়/নিষ্ক্রিয় ও নিরাপদ অপসারণ',
      'সুপার অ্যাডমিন অ্যাক্টিভিটি অডিট লগ এবং টেকনোলজি পরিসংখ্যান',
    ],
    pointsEn: [
      'Inline-editable import preview with duplicate detection',
      'Instant role dropdown assignment, status toggle & safe removal',
      'Immutable Super Admin audit logs & technology analytics',
    ],
  },
};

interface AuthScreenProps {
  onProfileCreated?: () => void;
}

export function AuthScreen({ onProfileCreated }: AuthScreenProps) {
  const { showToast } = useToast();
  const { lang, t } = useLanguage();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [accountCategory, setAccountCategory] =
    useState<SignupAccountCategory>('student');

  // Shared credentials & base info
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [department, setDepartment] = useState<BspiDepartmentName>(
    BSPI_DEPARTMENTS[0],
  );
  const [phone, setPhone] = useState('');
  const [bio, setBio] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  // Student bio-data state
  const [rollNumber, setRollNumber] = useState('');
  const [regNumber, setRegNumber] = useState('');
  const [studentShift, setStudentShift] = useState<ShiftType>('1st Shift');
  const [semester, setSemester] = useState<SemesterType>('1st Semester');
  const [sessionYear, setSessionYear] = useState('');
  const [batch, setBatch] = useState('');
  const [section, setSection] = useState('');
  const [bloodGroup, setBloodGroup] = useState('');

  // Teacher / Guest Teacher bio-data state
  const [isGuestTeacher, setIsGuestTeacher] = useState(false);
  const [designation, setDesignation] = useState<string>('Instructor');
  const [teacherShift, setTeacherShift] = useState<FacultyShiftType>('1st Shift');
  const [qualification, setQualification] = useState('');
  const [subjects, setSubjects] = useState('');

  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const [previewRole, setPreviewRole] = useState<ShowcaseRoleKey>('student');
  const [techQuery, setTechQuery] = useState('');

  const filteredTechnologies = useMemo(() => {
    const q = techQuery.trim().toLowerCase();
    if (!q) return BSPI_DEPARTMENTS;
    return BSPI_DEPARTMENTS.filter((dept) => {
      const en = dept.toLowerCase();
      const bn = localizeDepartment(dept, 'bn').toLowerCase();
      return en.includes(q) || bn.includes(q);
    });
  }, [techQuery]);

  const activeShowcase = ROLE_SHOWCASE_PREVIEWS[previewRole];

  function savePendingContext(cleanEmail?: string) {
    try {
      window.sessionStorage.setItem(
        'campusos_pending_signup',
        JSON.stringify({
          account_type: accountCategory,
          full_name: fullName.trim().slice(0, 120),
          department,
          shift: accountCategory === 'student' ? studentShift : teacherShift,
          semester,
          roll_number: rollNumber.trim().slice(0, 40),
          registration_number: regNumber.trim().slice(0, 40),
          designation: designation.trim().slice(0, 80),
          is_guest_teacher: isGuestTeacher,
          phone: phone.trim().slice(0, 40),
          qualification: qualification.trim().slice(0, 160),
          subjects: subjects.trim().slice(0, 240),
          session: sessionYear.trim().slice(0, 30),
          batch: batch.trim().slice(0, 30),
          section: section.trim().slice(0, 20),
          blood_group: bloodGroup.trim().slice(0, 10),
          bio: bio.trim().slice(0, 500),
          photo_url: photoUrl,
          email: cleanEmail ? cleanEmail.toLowerCase() : '',
          ts: Date.now(),
        }),
      );
    } catch {
      // Ignore storage restrictions
    }
  }

  async function handlePhotoPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    setError(null);
    try {
      const compressed = await compressProfileImage(file);
      setPhotoUrl(compressed);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t('ছবি প্রসেস করা যায়নি।', 'Failed to process image.'),
      );
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  }

  async function handleGoogleSignIn() {
    setError(null);
    setGoogleLoading(true);
    savePendingContext();
    try {
      await signInWithPopup(auth, googleProvider);
      showToast({
        type: 'success',
        title: t(
          'Google দিয়ে সাইন ইন সফল হয়েছে',
          'Signed in with Google',
        ),
        description: t(
          'আপনার BSPI কাপ্তাই পোর্টাল লোড হচ্ছে।',
          'Loading your BSPI Kaptai portal.',
        ),
      });
    } catch (err) {
      const msg = formatFirebaseError(err);
      setError(msg);
      showToast({
        type: 'error',
        title: t('Google সাইন ইন ব্যর্থ হয়েছে', 'Google sign-in failed'),
        description: msg,
      });
    } finally {
      setGoogleLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setGoogleLoading(false);

    if (!email.trim() || !password) {
      setError(
        t(
          'অনুগ্রহ করে ইমেইল এবং পাসওয়ার্ড দিন।',
          'Please enter both email and password.',
        ),
      );
      return;
    }

    if (mode === 'signup') {
      if (!fullName.trim()) {
        setError(
          t(
            'অনুগ্রহ করে আপনার পুরো নাম লিখুন।',
            'Please enter your full name.',
          ),
        );
        return;
      }
      if (password.length < 6) {
        setError(
          t(
            'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।',
            'Password must be at least 6 characters.',
          ),
        );
        return;
      }
      if (accountCategory === 'student' && !rollNumber.trim()) {
        setError(
          t(
            'শিক্ষার্থী প্রোফাইলের জন্য বোর্ড রোল নম্বর অবশ্যই দিতে হবে।',
            'Board roll number is required for a student profile.',
          ),
        );
        return;
      }
      if (accountCategory === 'teacher' && !designation.trim()) {
        setError(
          t(
            'শিক্ষকের পদবি নির্বাচন বা উল্লেখ করুন।',
            'Please select or enter a teacher designation.',
          ),
        );
        return;
      }
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        await signInWithEmailAndPassword(auth, email.trim(), password);
        showToast({
          type: 'success',
          title: t('CampusOS-এ স্বাগতম', 'Welcome to CampusOS'),
          description: t(
            'BSPI কাপ্তাই পোর্টালে সাইন ইন সম্পন্ন হয়েছে।',
            'Signed in to the BSPI Kaptai portal.',
          ),
        });
      } else {
        const cleanName = fullName.trim().slice(0, 120);
        const cleanEmail = email.trim().slice(0, 200);
        savePendingContext(cleanEmail);

        const credential = await createUserWithEmailAndPassword(
          auth,
          cleanEmail,
          password,
        );

        await updateProfile(credential.user, {
          displayName: cleanName,
        });

        const profilePath = `profiles/${credential.user.uid}`;
        const profilePayload: Record<string, unknown> = {
          uid: credential.user.uid,
          full_name: cleanName,
          role: 'student',
          department,
          bookmarked_notices: [],
          email: cleanEmail,
          created_at: serverTimestamp(),
        };

        if (accountCategory === 'student') {
          profilePayload.shift = studentShift;
          profilePayload.semester = semester;
        } else if (teacherShift !== 'Both Shifts') {
          profilePayload.shift = teacherShift;
        }

        try {
          await setDoc(doc(db, 'profiles', credential.user.uid), profilePayload);
        } catch (firestoreErr) {
          handleFirestoreError(
            firestoreErr,
            OperationType.CREATE,
            profilePath,
          );
        }

        // Save full bio-data profile document in database (smart match & merge with existing directory entry)
        if (accountCategory === 'student') {
          const signupToken = await credential.user.getIdToken().catch(() => undefined);
          await upsertStudentDirectoryRecord({
            fallbackStudentId: credential.user.uid,
            actorUid: credential.user.uid,
            linkUid: credential.user.uid,
            matchExisting: true,
            mergeMode: 'preserve_existing',
            accessToken: signupToken,
            publicData: {
              full_name: cleanName,
              roll_number: rollNumber,
              department,
              shift: studentShift,
              semester,
              batch,
              section,
              session: sessionYear,
              photo_url: photoUrl,
            },
            privateData: {
              registration_number: regNumber,
              contact_email: cleanEmail,
              phone,
              blood_group: bloodGroup,
              bio,
            },
          });
        } else {
          const facultyPath = `campus_faculty/${credential.user.uid}`;
          try {
            await setDoc(doc(db, 'campus_faculty', credential.user.uid), {
              full_name: cleanName,
              designation: designation.trim().slice(0, 80),
              department,
              shift: teacherShift,
              is_guest_teacher:
                isGuestTeacher || teacherShift === 'Both Shifts',
              contact_phone: phone.trim().slice(0, 40),
              contact_email: cleanEmail.slice(0, 160),
              qualification: qualification.trim().slice(0, 160),
              subjects: subjects.trim().slice(0, 240),
              bio: bio.trim().slice(0, 500),
              photo_url: photoUrl,
              verification_status: 'pending',
              created_by: credential.user.uid,
              created_at: serverTimestamp(),
            });
          } catch (firestoreErr) {
            handleFirestoreError(
              firestoreErr,
              OperationType.CREATE,
              facultyPath,
            );
          }
        }

        try {
          window.sessionStorage.removeItem('campusos_pending_signup');
        } catch {
          // Ignore
        }

        showToast({
          type: 'success',
          title:
            accountCategory === 'student'
              ? t(
                  'শিক্ষার্থী অ্যাকাউন্ট ও বায়োডাটা তৈরি হয়েছে',
                  'Student account & bio-data created',
                )
              : t(
                  'শিক্ষক প্রোফাইল সংরক্ষিত হয়েছে',
                  'Faculty profile saved',
                ),
          description:
            accountCategory === 'student'
              ? `${localizeDepartment(department, lang)} · ${localizeShift(studentShift, lang)}`
              : t(
                  'আপনার শিক্ষক বায়োডাটা ডাটাবেসে সংরক্ষিত হয়েছে।',
                  'Your faculty bio-data has been saved to the database.',
                ),
        });
        onProfileCreated?.();
      }
    } catch (err) {
      const msg = formatFirebaseError(err);
      setError(msg);
      showToast({
        type: 'error',
        title:
          mode === 'login'
            ? t('সাইন ইন ব্যর্থ হয়েছে', 'Sign in failed')
            : t('নিবন্ধন ব্যর্থ হয়েছে', 'Registration failed'),
        description: msg,
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen grid lg:grid-cols-2 items-stretch relative overflow-hidden">
        {/* Left Form Panel */}
        <div className="relative flex flex-col justify-between px-6 py-8 sm:px-12 lg:px-14 xl:px-16 bg-white/95 backdrop-blur-md border-r border-slate-200/80 overflow-y-auto campus-theme-transition">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-28 -left-28 w-96 h-96 rounded-full blur-3xl animate-mesh-drift"
            style={{ backgroundColor: 'var(--campus-accent-soft)' }}
          />

          <div className="relative z-10 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-blue-700 text-white flex items-center justify-center font-display font-bold text-sm shadow-xs">
                C
              </div>
              <span className="font-display font-bold text-lg tracking-tight text-slate-900 whitespace-nowrap">
                CampusOS
              </span>
            </div>
            <div className="flex items-center gap-2">
              <ThemeSwitcher compact align="right" />
              <PWAInstallButton compact />
              <LanguageToggle compact />
              <a
                href={BSPI_INSTITUTE.websiteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-blue-700 font-medium whitespace-nowrap transition-colors"
              >
                <span>BSPI Kaptai</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-lg mx-auto my-6"
          >
            <div className="mb-5">
              <p className="text-xs font-medium text-blue-700 mb-1">
                {lang === 'en'
                  ? `${BSPI_INSTITUTE.fullName} · Code ${BSPI_INSTITUTE.instituteCode}`
                  : `${BSPI_INSTITUTE.fullNameBn} · কোড ${BSPI_INSTITUTE.instituteCode}`}
              </p>
              <AnimatePresence mode="wait">
                <motion.div
                  key={mode}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                >
                  <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance">
                    {mode === 'login'
                      ? t(
                          'ক্যাম্পাস পোর্টালে সাইন ইন করুন',
                          'Sign in to Campus Portal',
                        )
                      : accountCategory === 'student'
                        ? t(
                            'শিক্ষার্থী অ্যাকাউন্ট ও প্রোফাইল তৈরি',
                            'Create Student Account & Profile',
                          )
                        : t(
                            'শিক্ষক / অতিথি শিক্ষক নিবন্ধন',
                            'Faculty / Guest Teacher Registration',
                          )}
                  </h1>
                  <p className="mt-1.5 text-xs sm:text-sm text-slate-600 leading-relaxed">
                    {mode === 'login'
                      ? t(
                          'আপনি শিক্ষার্থী না শিক্ষক তা নির্বাচন করে আপনার ডিপার্টমেন্ট, শিফট ও প্রোফাইলে প্রবেশ করুন।',
                          'Choose student or teacher to access your department, shift, routines, and academic profile.',
                        )
                      : accountCategory === 'student'
                        ? t(
                            'বোর্ড রোল, টেকনোলজি, শিফট, সেমিস্টার ও ছবি দিয়ে পূর্ণ শিক্ষার্থী বায়োডাটা তৈরি করুন।',
                            'Set up your complete student bio-data with board roll, technology, shift, semester, and photo.',
                          )
                        : t(
                            'নিয়মিত বা অতিথি শিক্ষকের পদবি, টেকনোলজি, শিফট (একক বা উভয় শিফট) ও ছবি যুক্ত করুন।',
                            'Add your designation, technology, shift (single or both shifts), qualification, and profile photo.',
                          )}
                  </p>
                </motion.div>
              </AnimatePresence>
            </div>

            {/* 1. Student vs 2. Teacher Selector right at the start of login/signup */}
            <div className="mb-4">
              <p className="text-xs font-semibold text-slate-700 mb-2">
                {t(
                  'প্রথমে আপনার পরিচয় নির্বাচন করুন:',
                  'First select your role:',
                )}
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setAccountCategory('student');
                    setError(null);
                  }}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    accountCategory === 'student'
                      ? 'border-blue-600 bg-blue-50/80 shadow-2xs'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs sm:text-sm font-bold text-slate-900">
                      {t('১. শিক্ষার্থী', '1. Student')}
                    </span>
                    <GraduationCap
                      className={`w-4 h-4 shrink-0 ${
                        accountCategory === 'student'
                          ? 'text-blue-700'
                          : 'text-slate-400'
                      }`}
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {t(
                      'রোল, সেমিস্টার ও শিফট ভিত্তিক প্রোফাইল',
                      'Roll, semester & shift profile',
                    )}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setAccountCategory('teacher');
                    setError(null);
                  }}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    accountCategory === 'teacher'
                      ? 'border-blue-600 bg-blue-50/80 shadow-2xs'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs sm:text-sm font-bold text-slate-900">
                      {t('২. শিক্ষক / অতিথি', '2. Faculty / Guest')}
                    </span>
                    <UserCheck
                      className={`w-4 h-4 shrink-0 ${
                        accountCategory === 'teacher'
                          ? 'text-blue-700'
                          : 'text-slate-400'
                      }`}
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {t(
                      'নিয়মিত ও উভয় শিফটের অতিথি শিক্ষক',
                      'Regular & both-shift guest faculty',
                    )}
                  </p>
                </button>
              </div>
            </div>

            {/* Segmented Mode Switch (Sign In vs Create Account) */}
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg mb-4">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`relative py-2 px-4 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'login'
                    ? 'text-slate-900'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {mode === 'login' && (
                  <motion.span
                    layoutId="auth-mode-tab"
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute inset-0 rounded-md bg-white shadow-xs"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">
                  {t('সাইন ইন', 'Sign In')}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError(null);
                }}
                className={`relative py-2 px-4 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'signup'
                    ? 'text-slate-900'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {mode === 'signup' && (
                  <motion.span
                    layoutId="auth-mode-tab"
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute inset-0 rounded-md bg-white shadow-xs"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">
                  {t('নতুন অ্যাকাউন্ট', 'Create Account')}
                </span>
              </button>
            </div>

            {/* Google Sign-In */}
            <button
              type="button"
              onClick={() => void handleGoogleSignIn()}
              disabled={googleLoading || loading}
              className="w-full py-2.5 px-4 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs sm:text-sm font-semibold hover:bg-slate-50 hover:border-slate-400 disabled:opacity-50 transition-all duration-150 flex items-center justify-center gap-2.5 cursor-pointer"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              <span>
                {googleLoading
                  ? t('Google-এর সাথে যুক্ত হচ্ছে...', 'Connecting with Google...')
                  : t('Google দিয়ে চালিয়ে যান', 'Continue with Google')}
              </span>
            </button>

            {googleLoading && (
              <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                <span>
                  {t(
                    'Google পপ-আপ উইন্ডোতে সাইন ইন সম্পন্ন করুন।',
                    'Complete sign-in in the Google pop-up window.',
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => setGoogleLoading(false)}
                  className="font-semibold text-blue-700 hover:text-blue-800 cursor-pointer"
                >
                  {t('বাতিল', 'Cancel')}
                </button>
              </div>
            )}

            <div className="my-4 flex items-center gap-3 text-xs text-slate-400">
              <div className="flex-1 h-px bg-slate-200" />
              <span>{t('অথবা ইমেইল দিয়ে', 'or with email')}</span>
              <div className="flex-1 h-px bg-slate-200" />
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {mode === 'signup' && (
                <>
                  {/* Photo Upload Preview */}
                  <div className="flex items-center gap-3.5 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                    <AvatarBadge
                      name={fullName || (accountCategory === 'student' ? 'ST' : 'TR')}
                      photoUrl={photoUrl}
                      size="lg"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-slate-800">
                        {t(
                          'প্রোফাইল ছবি (বায়োডাটার জন্য)',
                          'Profile Photo (for Bio-Data)',
                        )}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer">
                          <Camera className="w-3.5 h-3.5 text-blue-700" />
                          <span>
                            {uploadingPhoto
                              ? t('প্রসেস হচ্ছে...', 'Processing...')
                              : t('ছবি আপলোড করুন', 'Upload Photo')}
                          </span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            onChange={(e) => void handlePhotoPick(e)}
                            className="sr-only"
                            disabled={uploadingPhoto || loading}
                          />
                        </label>
                        {photoUrl && (
                          <button
                            type="button"
                            onClick={() => setPhotoUrl('')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-xs text-red-700 hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>{t('সরান', 'Remove')}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="auth-full-name"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      {accountCategory === 'student'
                        ? t('শিক্ষার্থীর পুরো নাম *', 'Student Full Name *')
                        : t('শিক্ষকের পুরো নাম *', 'Teacher Full Name *')}
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        id="auth-full-name"
                        type="text"
                        required
                        maxLength={120}
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder={
                          accountCategory === 'student'
                            ? t('যেমন: তানভীর আহমেদ', 'e.g. Tanvir Ahmed')
                            : t(
                                'যেমন: ইঞ্জি. মো. কামরুল হাসান',
                                'e.g. Engr. Md. Kamrul Hasan',
                              )
                        }
                        className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                      />
                    </div>
                  </div>
                </>
              )}

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="auth-email"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    {t('ইমেইল ঠিকানা *', 'Email Address *')}
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="auth-email"
                      type="email"
                      required
                      maxLength={200}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@bspi.edu.bd"
                      className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    {t('পাসওয়ার্ড *', 'Password *')}
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="auth-password"
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={t('কমপক্ষে ৬ অক্ষর', 'Minimum 6 characters')}
                      className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                    />
                  </div>
                </div>
              </div>

              {mode === 'signup' && (
                <div className="space-y-3.5 pt-1">
                  <div>
                    <label
                      htmlFor="auth-department"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      {t('টেকনোলজি / ডিপার্টমেন্ট *', 'Technology / Department *')}
                    </label>
                    <div className="relative">
                      <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <select
                        id="auth-department"
                        value={department}
                        onChange={(e) =>
                          setDepartment(e.target.value as BspiDepartmentName)
                        }
                        className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                      >
                        {BSPI_DEPARTMENTS.map((dept) => (
                          <option key={dept} value={dept}>
                            {localizeDepartment(dept, lang)}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {accountCategory === 'student' ? (
                    <>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label
                            htmlFor="auth-roll"
                            className="block text-xs font-medium text-slate-700 mb-1"
                          >
                            {t('বোর্ড রোল নম্বর *', 'Board Roll Number *')}
                          </label>
                          <div className="relative">
                            <IdCard className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                            <input
                              id="auth-roll"
                              type="text"
                              required
                              maxLength={40}
                              value={rollNumber}
                              onChange={(e) => setRollNumber(e.target.value)}
                              placeholder={t('যেমন: 654321', 'e.g. 654321')}
                              className="w-full pl-8 pr-2.5 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono"
                            />
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor="auth-reg"
                            className="block text-xs font-medium text-slate-700 mb-1"
                          >
                            {t('রেজিস্ট্রেশন নম্বর', 'Registration Number')}
                          </label>
                          <input
                            id="auth-reg"
                            type="text"
                            maxLength={40}
                            value={regNumber}
                            onChange={(e) => setRegNumber(e.target.value)}
                            placeholder={t('যেমন: 1502234567', 'e.g. 1502234567')}
                            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label
                            htmlFor="auth-shift"
                            className="block text-xs font-medium text-slate-700 mb-1"
                          >
                            {t('শিফট *', 'Shift *')}
                          </label>
                          <div className="relative">
                            <Clock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                            <select
                              id="auth-shift"
                              value={studentShift}
                              onChange={(e) =>
                                setStudentShift(e.target.value as ShiftType)
                              }
                              className="w-full pl-8 pr-2.5 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                            >
                              {SHIFTS.map((s) => (
                                <option key={s} value={s}>
                                  {localizeShift(s, lang)}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor="auth-semester"
                            className="block text-xs font-medium text-slate-700 mb-1"
                          >
                            {t('সেমিস্টার *', 'Semester *')}
                          </label>
                          <select
                            id="auth-semester"
                            value={semester}
                            onChange={(e) =>
                              setSemester(e.target.value as SemesterType)
                            }
                            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                          >
                            {SEMESTERS.map((sem) => (
                              <option key={sem} value={sem}>
                                {localizeSemester(sem, lang)}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label
                            htmlFor="auth-batch"
                            className="block text-xs font-medium text-slate-700 mb-1"
                          >
                            {t('ব্যাচ (Batch)', 'Batch')}
                          </label>
                          <input
                            id="auth-batch"
                            type="text"
                            maxLength={30}
                            value={batch}
                            onChange={(e) => setBatch(e.target.value)}
                            placeholder={t('যেমন: ২০২৩', 'e.g. 2023')}
                            className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="auth-section"
                            className="block text-xs font-medium text-slate-700 mb-1"
                          >
                            {t('সেকশন (Section)', 'Section')}
                          </label>
                          <input
                            id="auth-section"
                            type="text"
                            maxLength={20}
                            value={section}
                            onChange={(e) => setSection(e.target.value)}
                            placeholder={t('যেমন: A / B', 'e.g. A / B')}
                            className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2.5">
                        <div>
                          <label
                            htmlFor="auth-phone-st"
                            className="block text-xs font-medium text-slate-700 mb-1"
                          >
                            {t('মোবাইল', 'Mobile')}
                          </label>
                          <input
                            id="auth-phone-st"
                            type="text"
                            maxLength={40}
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            placeholder="017..."
                            className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg font-mono"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="auth-session"
                            className="block text-xs font-medium text-slate-700 mb-1"
                          >
                            {t('সেশন', 'Session')}
                          </label>
                          <input
                            id="auth-session"
                            type="text"
                            maxLength={30}
                            value={sessionYear}
                            onChange={(e) => setSessionYear(e.target.value)}
                            placeholder="2023-24"
                            className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="auth-blood"
                            className="block text-xs font-medium text-slate-700 mb-1"
                          >
                            {t('রক্তের গ্রুপ', 'Blood Group')}
                          </label>
                          <select
                            id="auth-blood"
                            value={bloodGroup}
                            onChange={(e) => setBloodGroup(e.target.value)}
                            className="w-full px-2 py-2 text-xs bg-white border border-slate-300 rounded-lg"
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
                    </>
                  ) : (
                    <>
                      <label className="flex items-start gap-2.5 p-3 rounded-xl border border-blue-200/80 bg-blue-50/55 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isGuestTeacher}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setIsGuestTeacher(checked);
                            if (checked) {
                              setTeacherShift('Both Shifts');
                              if (designation === 'Instructor') {
                                setDesignation('Guest Teacher');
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
                            '— উভয় শিফটে (১ম ও ২য় শিফট) ক্লাস নিলে এটি চালু করুন',
                            '— Enable if teaching classes across both shifts',
                          )}
                        </span>
                      </label>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label
                            htmlFor="auth-designation"
                            className="block text-xs font-medium text-slate-700 mb-1"
                          >
                            {t('পদবি *', 'Designation *')}
                          </label>
                          <select
                            id="auth-designation"
                            value={designation}
                            onChange={(e) => setDesignation(e.target.value)}
                            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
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
                            htmlFor="auth-teacher-shift"
                            className="block text-xs font-medium text-slate-700 mb-1"
                          >
                            {t('ক্লাস শিফট *', 'Class Shift *')}
                          </label>
                          <select
                            id="auth-teacher-shift"
                            value={teacherShift}
                            onChange={(e) =>
                              setTeacherShift(e.target.value as FacultyShiftType)
                            }
                            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                          >
                            {FACULTY_SHIFTS.map((s) => (
                              <option key={s} value={s}>
                                {localizeShift(s, lang)}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label
                            htmlFor="auth-phone-tr"
                            className="block text-xs font-medium text-slate-700 mb-1"
                          >
                            {t('মোবাইল নম্বর', 'Mobile Number')}
                          </label>
                          <div className="relative">
                            <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                            <input
                              id="auth-phone-tr"
                              type="text"
                              maxLength={40}
                              value={phone}
                              onChange={(e) => setPhone(e.target.value)}
                              placeholder="01711-XXXXXX"
                              className="w-full pl-8 pr-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg font-mono"
                            />
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor="auth-qual"
                            className="block text-xs font-medium text-slate-700 mb-1"
                          >
                            {t('শিক্ষাগত যোগ্যতা', 'Qualification')}
                          </label>
                          <input
                            id="auth-qual"
                            type="text"
                            maxLength={160}
                            value={qualification}
                            onChange={(e) => setQualification(e.target.value)}
                            placeholder={t(
                              'যেমন: B.Sc in CSE',
                              'e.g. B.Sc in CSE',
                            )}
                            className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="auth-subjects"
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          {t(
                            'পাঠদানের বিষয়সমূহ (ঐচ্ছিক)',
                            'Subjects Taught (Optional)',
                          )}
                        </label>
                        <input
                          id="auth-subjects"
                          type="text"
                          maxLength={240}
                          value={subjects}
                          onChange={(e) => setSubjects(e.target.value)}
                          placeholder={t(
                            'যেমন: Python Programming, Data Structure',
                            'e.g. Python Programming, Data Structure',
                          )}
                          className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                    </>
                  )}
                </div>
              )}

              <AnimatePresence>
                {error && (
                  <motion.div
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.16 }}
                    role="alert"
                    className="p-3 rounded-lg border border-red-200 bg-red-50 text-red-800 text-xs flex items-start gap-2"
                  >
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </motion.div>
                )}
              </AnimatePresence>

              <button
                type="submit"
                disabled={loading || uploadingPhoto}
                className="w-full py-2.5 px-4 rounded-lg bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 hover:shadow-sm disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-150 active:scale-[0.98] cursor-pointer"
              >
                {loading
                  ? mode === 'login'
                    ? t('সাইন ইন হচ্ছে...', 'Signing in...')
                    : t(
                        'অ্যাকাউন্ট ও প্রোফাইল তৈরি হচ্ছে...',
                        'Creating account & profile...',
                      )
                  : mode === 'login'
                    ? t('সাইন ইন করুন', 'Sign In')
                    : accountCategory === 'student'
                      ? t(
                          'শিক্ষার্থী প্রোফাইল তৈরি করুন',
                          'Create Student Profile',
                        )
                      : t('শিক্ষক প্রোফাইল তৈরি করুন', 'Create Faculty Profile')}
              </button>
            </form>
          </motion.div>

          <p className="relative z-10 text-xs text-slate-500 pt-2">
            CampusOS · {BSPI_INSTITUTE.shortName} ({BSPI_INSTITUTE.board})
          </p>
        </div>

        {/* Right Architectural Showcase with Academic Hero Card */}
        <div
          data-dark-showcase="true"
          className="hidden lg:flex relative overflow-hidden bg-slate-900 items-end"
        >
          {!imgFailed ? (
            <img
              src="/src/assets/images/campus_architecture_hero_1795622865695.jpg"
              alt="Modern polytechnic campus library and courtyard"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="absolute inset-0 w-full h-full object-cover"
            />
          ) : (
            <div className="absolute inset-0 w-full h-full bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900" />
          )}

          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/92 via-slate-950/55 to-slate-950/25" />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-24 w-[28rem] h-[28rem] rounded-full bg-blue-500/20 blur-3xl animate-mesh-drift"
          />

          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full p-8 xl:p-11"
          >
            <div className="max-w-xl rounded-2xl bg-slate-950/75 backdrop-blur-md border border-white/15 p-7 text-white shadow-2xl space-y-5">
              {/* Urgent BSPI Campus Bulletin */}
              <div className="rounded-xl border border-amber-400/35 bg-amber-500/15 px-3.5 py-2.5 flex items-start gap-2.5">
                <BellRing className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                <div className="text-xs leading-relaxed">
                  <p className="font-semibold text-amber-100">
                    {t(
                      'জরুরি ক্যাম্পাস পোর্টাল আপডেট · বিএসপিআই কাপ্তাই',
                      'BSPI Kaptai Academic Portal Notice',
                    )}
                  </p>
                  <p className="text-amber-100/85 mt-0.5">
                    {t(
                      '১ম ও ২য় শিফটের ক্লাস রুটিন, প্রবিধান ২০২২ বই ও জরুরি নোটিশ দেখতে সাইন ইন করুন।',
                      'Sign in to view 1st & 2nd shift routines, Probidhan 2022 booklists, and urgent circulars.',
                    )}
                  </p>
                </div>
              </div>

              <div>
                <p className="text-xs font-medium text-blue-200 tracking-wide mb-2 tabular-nums">
                  {t(
                    `স্থাপিত ${BSPI_INSTITUTE.established} · কাপ্তাই, রাঙ্গামাটি · কোড ${BSPI_INSTITUTE.instituteCode}`,
                    `Est. ${BSPI_INSTITUTE.established} · Kaptai, Rangamati · Code ${BSPI_INSTITUTE.instituteCode}`,
                  )}
                </p>
                <h2 className="text-2xl font-bold tracking-tight leading-snug text-balance">
                  {t(
                    'বাংলাদেশ সুইডেন পলিটেকনিক ইনস্টিটিউট — ডিজিটাল ক্যাম্পাস হাব।',
                    'Bangladesh Sweden Polytechnic Institute — Unified Digital Campus Hub.',
                  )}
                </h2>
              </div>

              {/* Interactive Role Preview Tabs */}
              <div className="rounded-xl border border-white/15 bg-white/[0.05] p-4 space-y-3">
                <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-900/75 border border-white/10">
                  {(['student', 'teacher', 'admin'] as ShowcaseRoleKey[]).map((key) => {
                    const active = previewRole === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setPreviewRole(key)}
                        className={`py-1.5 px-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          active
                            ? 'bg-blue-600 text-white shadow-xs'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {lang === 'bn'
                          ? ROLE_SHOWCASE_PREVIEWS[key].labelBn
                          : ROLE_SHOWCASE_PREVIEWS[key].labelEn}
                      </button>
                    );
                  })}
                </div>

                <p className="text-xs text-slate-200 leading-relaxed">
                  {lang === 'bn' ? activeShowcase.summaryBn : activeShowcase.summaryEn}
                </p>
                <ul className="space-y-1.5">
                  {(lang === 'bn'
                    ? activeShowcase.pointsBn
                    : activeShowcase.pointsEn
                  ).map((point) => (
                    <li
                      key={point}
                      className="flex items-start gap-2 text-xs text-slate-300 leading-relaxed"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Instant 6-Technology Explorer */}
              <div className="pt-4 border-t border-white/15 space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs font-semibold text-white flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-blue-300" />
                    <span>
                      {t('বিএসপিআই কাপ্তাই-এর ৬টি টেকনোলজি', '6 Official BSPI Kaptai Technologies')}
                    </span>
                  </p>
                  <span className="text-[11px] font-mono text-blue-200 tabular-nums">
                    {filteredTechnologies.length}/{BSPI_DEPARTMENTS.length}
                  </span>
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={techQuery}
                    onChange={(e) => setTechQuery(e.target.value)}
                    placeholder={t(
                      'টেকনোলজি খুঁজুন (যেমন: CST, Electrical, Wood)...',
                      'Filter technology (e.g. CST, Electrical, Wood)...',
                    )}
                    className="w-full pl-8 pr-8 py-1.5 text-xs rounded-lg bg-slate-900/70 border border-white/15 text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-400"
                  />
                  {techQuery && (
                    <button
                      type="button"
                      onClick={() => setTechQuery('')}
                      aria-label={t('সার্চ মুছুন', 'Clear technology filter')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  {filteredTechnologies.map((dept) => (
                    <div
                      key={dept}
                      className="px-2.5 py-1.5 rounded-lg bg-white/[0.06] border border-white/10 text-[11px] text-slate-200 truncate"
                      title={localizeDepartment(dept, lang)}
                    >
                      {localizeDepartment(dept, lang)}
                    </div>
                  ))}
                  {filteredTechnologies.length === 0 && (
                    <p className="col-span-2 text-xs text-slate-400 py-1">
                      {t(
                        'এই নামে কোনো BSPI টেকনোলজি নেই। শুধুমাত্র ৬টি অফিশিয়াল টেকনোলজি অন্তর্ভুক্ত।',
                        'No matching BSPI technology. Only the 6 official technologies are offered.',
                      )}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </div>
    </MotionConfig>
  );
}
