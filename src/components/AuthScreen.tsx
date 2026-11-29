import React, { useState } from 'react';
import {
  AlertCircle,
  Building2,
  Camera,
  Clock,
  ExternalLink,
  GraduationCap,
  IdCard,
  Lock,
  Mail,
  Phone,
  Trash2,
  User,
  UserCheck,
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
import { AvatarBadge } from './BioDataModal';
import { useToast } from './ToastProvider';

type SignupAccountCategory = 'student' | 'teacher';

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
  'Both Shifts': 'উভয় শিফট (১ম ও ২য় শিফট)',
};

interface AuthScreenProps {
  onProfileCreated?: () => void;
}

export function AuthScreen({ onProfileCreated }: AuthScreenProps) {
  const { showToast } = useToast();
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
      setError(err instanceof Error ? err.message : 'ছবি প্রসেস করা যায়নি।');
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
        title: 'Google দিয়ে সাইন ইন সফল হয়েছে',
        description: 'আপনার BSPI কাপ্তাই পোর্টাল লোড হচ্ছে।',
      });
    } catch (err) {
      const msg = formatFirebaseError(err);
      setError(msg);
      showToast({
        type: 'error',
        title: 'Google সাইন ইন ব্যর্থ হয়েছে',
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
      setError('অনুগ্রহ করে ইমেইল এবং পাসওয়ার্ড দিন।');
      return;
    }

    if (mode === 'signup') {
      if (!fullName.trim()) {
        setError('অনুগ্রহ করে আপনার পুরো নাম লিখুন।');
        return;
      }
      if (password.length < 6) {
        setError('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।');
        return;
      }
      if (accountCategory === 'student' && !rollNumber.trim()) {
        setError('শিক্ষার্থী প্রোফাইলের জন্য বোর্ড রোল নম্বর অবশ্যই দিতে হবে।');
        return;
      }
      if (accountCategory === 'teacher' && !designation.trim()) {
        setError('শিক্ষকের পদবি নির্বাচন বা উল্লেখ করুন।');
        return;
      }
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        await signInWithEmailAndPassword(auth, email.trim(), password);
        showToast({
          type: 'success',
          title: 'CampusOS-এ স্বাগতম',
          description: 'BSPI কাপ্তাই পোর্টালে সাইন ইন সম্পন্ন হয়েছে।',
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

        // Save full bio-data profile document in database (public + private/info for students)
        if (accountCategory === 'student') {
          await upsertStudentDirectoryRecord({
            studentId: credential.user.uid,
            actorUid: credential.user.uid,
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
              ? 'শিক্ষার্থী অ্যাকাউন্ট ও বায়োডাটা তৈরি হয়েছে'
              : 'শিক্ষক প্রোফাইল সংরক্ষিত হয়েছে',
          description:
            accountCategory === 'student'
              ? `${department} · ${SHIFT_BN[studentShift] ?? studentShift}`
              : 'আপনার শিক্ষক বায়োডাটা ডাটাবেসে সংরক্ষিত হয়েছে।',
        });
        onProfileCreated?.();
      }
    } catch (err) {
      const msg = formatFirebaseError(err);
      setError(msg);
      showToast({
        type: 'error',
        title: mode === 'login' ? 'সাইন ইন ব্যর্থ হয়েছে' : 'নিবন্ধন ব্যর্থ হয়েছে',
        description: msg,
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen grid lg:grid-cols-2 items-stretch bg-slate-50 relative overflow-hidden">
        {/* Left Form Panel */}
        <div className="relative flex flex-col justify-between px-6 py-8 sm:px-12 lg:px-14 xl:px-16 bg-white/95 backdrop-blur-md border-r border-slate-200/80 overflow-y-auto">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-28 -left-28 w-96 h-96 rounded-full bg-blue-600/[0.06] blur-3xl animate-mesh-drift"
          />

          <div className="relative z-10 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-blue-700 text-white flex items-center justify-center font-display font-bold text-sm shadow-xs">
                C
              </div>
              <span className="font-display font-bold text-lg tracking-tight text-slate-900 whitespace-nowrap">
                CampusOS
              </span>
            </div>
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

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-lg mx-auto my-6"
          >
            <div className="mb-5">
              <p className="text-xs font-medium text-blue-700 mb-1">
                {BSPI_INSTITUTE.fullNameBn} · কোড {BSPI_INSTITUTE.instituteCode}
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
                      ? 'ক্যাম্পাস পোর্টালে সাইন ইন করুন'
                      : accountCategory === 'student'
                        ? 'শিক্ষার্থী অ্যাকাউন্ট ও প্রোফাইল তৈরি'
                        : 'শিক্ষক / অতিথি শিক্ষক নিবন্ধন'}
                  </h1>
                  <p className="mt-1.5 text-xs sm:text-sm text-slate-600 leading-relaxed">
                    {mode === 'login'
                      ? 'আপনি শিক্ষার্থী না শিক্ষক তা নির্বাচন করে আপনার ডিপার্টমেন্ট, শিফট ও প্রোফাইলে প্রবেশ করুন।'
                      : accountCategory === 'student'
                        ? 'বোর্ড রোল, টেকনোলজি, শিফট, সেমিস্টার ও ছবি দিয়ে পূর্ণ শিক্ষার্থী বায়োডাটা তৈরি করুন।'
                        : 'নিয়মিত বা অতিথি শিক্ষকের পদবি, টেকনোলজি, শিফট (একক বা উভয় শিফট) ও ছবি যুক্ত করুন।'}
                  </p>
                </motion.div>
              </AnimatePresence>
            </div>

            {/* 1. Student vs 2. Teacher Selector right at the start of login/signup */}
            <div className="mb-4">
              <p className="text-xs font-semibold text-slate-700 mb-2">
                প্রথমে আপনার পরিচয় নির্বাচন করুন:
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
                      ১. শিক্ষার্থী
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
                    রোল, সেমিস্টার ও শিফট ভিত্তিক প্রোফাইল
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
                      ২. শিক্ষক / অতিথি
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
                    নিয়মিত ও উভয় শিফটের অতিথি শিক্ষক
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
                <span className="relative z-10">সাইন ইন</span>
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
                <span className="relative z-10">নতুন অ্যাকাউন্ট</span>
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
                  ? 'Google-এর সাথে যুক্ত হচ্ছে...'
                  : 'Google দিয়ে চালিয়ে যান'}
              </span>
            </button>

            {googleLoading && (
              <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                <span>Google পপ-আপ উইন্ডোতে সাইন ইন সম্পন্ন করুন।</span>
                <button
                  type="button"
                  onClick={() => setGoogleLoading(false)}
                  className="font-semibold text-blue-700 hover:text-blue-800 cursor-pointer"
                >
                  বাতিল
                </button>
              </div>
            )}

            <div className="my-4 flex items-center gap-3 text-xs text-slate-400">
              <div className="flex-1 h-px bg-slate-200" />
              <span>অথবা ইমেইল দিয়ে</span>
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
                        প্রোফাইল ছবি (বায়োডাটার জন্য)
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer">
                          <Camera className="w-3.5 h-3.5 text-blue-700" />
                          <span>
                            {uploadingPhoto ? 'প্রসেস হচ্ছে...' : 'ছবি আপলোড করুন'}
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
                            <span>সরান</span>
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
                        ? 'শিক্ষার্থীর পুরো নাম *'
                        : 'শিক্ষকের পুরো নাম *'}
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
                            ? 'যেমন: তানভীর আহমেদ'
                            : 'যেমন: ইঞ্জি. মো. কামরুল হাসান'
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
                    ইমেইল ঠিকানা *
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
                    পাসওয়ার্ড *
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
                      placeholder="কমপক্ষে ৬ অক্ষর"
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
                      টেকনোলজি / ডিপার্টমেন্ট *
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
                            {dept}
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
                            বোর্ড রোল নম্বর *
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
                              placeholder="যেমন: 654321"
                              className="w-full pl-8 pr-2.5 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono"
                            />
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor="auth-reg"
                            className="block text-xs font-medium text-slate-700 mb-1"
                          >
                            রেজিস্ট্রেশন নম্বর
                          </label>
                          <input
                            id="auth-reg"
                            type="text"
                            maxLength={40}
                            value={regNumber}
                            onChange={(e) => setRegNumber(e.target.value)}
                            placeholder="যেমন: 1502234567"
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
                            শিফট *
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
                                  {SHIFT_BN[s] ?? s}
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
                            সেমিস্টার *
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
                                {SEMESTER_BN[sem]}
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
                            ব্যাচ (Batch)
                          </label>
                          <input
                            id="auth-batch"
                            type="text"
                            maxLength={30}
                            value={batch}
                            onChange={(e) => setBatch(e.target.value)}
                            placeholder="যেমন: ২০২৩"
                            className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="auth-section"
                            className="block text-xs font-medium text-slate-700 mb-1"
                          >
                            সেকশন (Section)
                          </label>
                          <input
                            id="auth-section"
                            type="text"
                            maxLength={20}
                            value={section}
                            onChange={(e) => setSection(e.target.value)}
                            placeholder="যেমন: A / B"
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
                            মোবাইল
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
                            সেশন
                          </label>
                          <input
                            id="auth-session"
                            type="text"
                            maxLength={30}
                            value={sessionYear}
                            onChange={(e) => setSessionYear(e.target.value)}
                            placeholder="২০২৩-২৪"
                            className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="auth-blood"
                            className="block text-xs font-medium text-slate-700 mb-1"
                          >
                            রক্তের গ্রুপ
                          </label>
                          <select
                            id="auth-blood"
                            value={bloodGroup}
                            onChange={(e) => setBloodGroup(e.target.value)}
                            className="w-full px-2 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                          >
                            <option value="">ঐচ্ছিক</option>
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
                            অতিথি শিক্ষক (Guest Teacher)
                          </strong>{' '}
                          — উভয় শিফটে (১ম ও ২য় শিফট) ক্লাস নিলে এটি চালু করুন
                        </span>
                      </label>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label
                            htmlFor="auth-designation"
                            className="block text-xs font-medium text-slate-700 mb-1"
                          >
                            পদবি *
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
                            ক্লাস শিফট *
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
                                {SHIFT_BN[s] ?? s}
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
                            মোবাইল নম্বর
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
                            শিক্ষাগত যোগ্যতা
                          </label>
                          <input
                            id="auth-qual"
                            type="text"
                            maxLength={160}
                            value={qualification}
                            onChange={(e) => setQualification(e.target.value)}
                            placeholder="যেমন: B.Sc in CSE"
                            className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="auth-subjects"
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          পাঠদানের বিষয়সমূহ (ঐচ্ছিক)
                        </label>
                        <input
                          id="auth-subjects"
                          type="text"
                          maxLength={240}
                          value={subjects}
                          onChange={(e) => setSubjects(e.target.value)}
                          placeholder="যেমন: Python Programming, Data Structure"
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
                    ? 'সাইন ইন হচ্ছে...'
                    : 'অ্যাকাউন্ট ও প্রোফাইল তৈরি হচ্ছে...'
                  : mode === 'login'
                    ? 'সাইন ইন করুন'
                    : accountCategory === 'student'
                      ? 'শিক্ষার্থী প্রোফাইল তৈরি করুন'
                      : 'শিক্ষক প্রোফাইল তৈরি করুন'}
              </button>
            </form>
          </motion.div>

          <p className="relative z-10 text-xs text-slate-500 pt-2">
            CampusOS · {BSPI_INSTITUTE.shortName} ({BSPI_INSTITUTE.board})
          </p>
        </div>

        {/* Right Architectural Showcase with Academic Hero Card */}
        <div className="hidden lg:flex relative overflow-hidden bg-slate-900 items-end">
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
            className="relative z-10 w-full p-10 xl:p-12"
          >
            <div className="max-w-xl rounded-2xl bg-slate-950/65 backdrop-blur-md border border-white/15 p-8 text-white shadow-2xl">
              <p className="text-xs font-medium text-blue-200 tracking-wide mb-2.5 tabular-nums">
                স্থাপিত {BSPI_INSTITUTE.established} · কাপ্তাই, রাঙ্গামাটি · কোড{' '}
                {BSPI_INSTITUTE.instituteCode}
              </p>
              <h2 className="text-2xl xl:text-3xl font-bold tracking-tight leading-snug text-balance">
                বাংলাদেশ সুইডেন পলিটেকনিক ইনস্টিটিউট — শিক্ষার্থী ও শিক্ষকদের সম্মিলিত পোর্টাল।
              </h2>
              <p className="mt-2.5 text-sm text-slate-300 leading-relaxed">
                প্রতিটি শিক্ষার্থী ও শিক্ষকের পূর্ণ বায়োডাটা প্রোফাইল, ১ম ও ২য় শিফট এবং উভয় শিফটের অতিথি শিক্ষকদের রুটিন, নোটিশ ও AI সহায়তা এক জায়গায়।
              </p>

              <div className="mt-6 pt-5 border-t border-white/15 grid grid-cols-3 gap-5 text-sm">
                <div>
                  <p className="font-semibold text-white">৬টি টেকনোলজি</p>
                  <p className="text-xs text-slate-300 mt-1">
                    CST, Electrical, Mechanical, Automobile, Construction ও Civil (Wood)
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-white">শিক্ষার্থী ও শিক্ষক প্রোফাইল</p>
                  <p className="text-xs text-slate-300 mt-1">
                    রোল, ছবি, যোগ্যতা ও উভয় শিফটের তথ্য
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-white">প্রবিধান ২০২২ ও AI</p>
                  <p className="text-xs text-slate-300 mt-1">
                    বুকলিস্ট, নোটিশ সারাংশ ও PDF সহায়তা
                  </p>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </div>
    </MotionConfig>
  );
}
