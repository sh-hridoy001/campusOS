import React, { useEffect, useState } from 'react';
import { Camera, GraduationCap, Trash2, UserCheck, X } from 'lucide-react';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  db,
  formatFirebaseError,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { compressProfileImage } from '../lib/imageUtils';
import {
  fetchStudentPrivateInfo,
  upsertStudentDirectoryRecord,
} from '../lib/studentDirectory';
import {
  BLOOD_GROUPS,
  BSPI_DEPARTMENTS,
  FACULTY_SHIFTS,
  SEMESTERS,
  SHIFTS,
  TEACHER_DESIGNATIONS,
  type BspiDepartmentName,
  type CampusFacultyRecord,
  type CampusStudentRecord,
  type FacultyShiftType,
  type SemesterType,
  type ShiftType,
  type UserProfile,
} from '../types';
import { AvatarBadge } from './BioDataModal';
import { useToast } from './ToastProvider';
import {
  localizeDepartment,
  localizeSemester,
  localizeShift,
  useLanguage,
} from '../lib/i18n';

interface ProfileBioModalProps {
  open: boolean;
  profile: UserProfile;
  existingStudent: CampusStudentRecord | undefined;
  existingFaculty: CampusFacultyRecord | undefined;
  onClose: () => void;
}

export function ProfileBioModal({
  open,
  profile,
  existingStudent,
  existingFaculty,
  onClose,
}: ProfileBioModalProps) {
  const { showToast } = useToast();
  const { lang, t } = useLanguage();

  const defaultMode: 'student' | 'teacher' =
    profile.role === 'teacher' || existingFaculty ? 'teacher' : 'student';

  const [bioType, setBioType] = useState<'student' | 'teacher'>(defaultMode);
  const [fullName, setFullName] = useState(profile.full_name);
  const [department, setDepartment] = useState<BspiDepartmentName>(
    (BSPI_DEPARTMENTS.find((d) => d === profile.department) ??
      BSPI_DEPARTMENTS[0]) as BspiDepartmentName,
  );
  const [contactEmail, setContactEmail] = useState(profile.email);
  const [phone, setPhone] = useState('');
  const [bio, setBio] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');

  // Student-only fields
  const [rollNumber, setRollNumber] = useState('');
  const [regNumber, setRegNumber] = useState('');
  const [studentShift, setStudentShift] = useState<ShiftType>(
    profile.shift ?? '1st Shift',
  );
  const [semester, setSemester] = useState<SemesterType>(
    profile.semester ?? '1st Semester',
  );
  const [sessionYear, setSessionYear] = useState('');
  const [batch, setBatch] = useState('');
  const [section, setSection] = useState('');
  const [bloodGroup, setBloodGroup] = useState('');

  // Teacher-only fields
  const [designation, setDesignation] = useState('Instructor');
  const [isGuestTeacher, setIsGuestTeacher] = useState(false);
  const [teacherShift, setTeacherShift] = useState<FacultyShiftType>('1st Shift');
  const [qualification, setQualification] = useState('');
  const [subjects, setSubjects] = useState('');

  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    const nextType: 'student' | 'teacher' =
      profile.role === 'teacher' || existingFaculty ? 'teacher' : 'student';
    setBioType(nextType);

    if (nextType === 'teacher' && existingFaculty) {
      setFullName(existingFaculty.full_name || profile.full_name);
      setDepartment(existingFaculty.department);
      setContactEmail(existingFaculty.contact_email || profile.email);
      setPhone(existingFaculty.contact_phone || '');
      setBio(existingFaculty.bio || '');
      setPhotoUrl(existingFaculty.photo_url || '');
      setDesignation(existingFaculty.designation || 'Instructor');
      setIsGuestTeacher(Boolean(existingFaculty.is_guest_teacher));
      setTeacherShift(existingFaculty.shift || '1st Shift');
      setQualification(existingFaculty.qualification || '');
      setSubjects(existingFaculty.subjects || '');
    } else if (existingStudent) {
      setFullName(existingStudent.full_name || profile.full_name);
      setDepartment(existingStudent.department);
      setContactEmail(existingStudent.contact_email || profile.email);
      setPhone(existingStudent.phone || '');
      setBio(existingStudent.bio || '');
      setPhotoUrl(existingStudent.photo_url || '');
      setRollNumber(
        existingStudent.roll_number === 'নিবন্ধিত' ? '' : existingStudent.roll_number,
      );
      setRegNumber(existingStudent.registration_number || '');
      setStudentShift(existingStudent.shift || '1st Shift');
      setSemester(existingStudent.semester || '1st Semester');
      setSessionYear(existingStudent.session || '');
      setBatch(existingStudent.batch || '');
      setSection(existingStudent.section || '');
      setBloodGroup(existingStudent.blood_group || '');
    } else {
      setFullName(profile.full_name);
      setDepartment(
        (BSPI_DEPARTMENTS.find((d) => d === profile.department) ??
          BSPI_DEPARTMENTS[0]) as BspiDepartmentName,
      );
      setContactEmail(profile.email);
      setPhone('');
      setBio('');
      setPhotoUrl('');
      setRollNumber('');
      setRegNumber('');
      setStudentShift(profile.shift ?? '1st Shift');
      setSemester(profile.semester ?? '1st Semester');
      setSessionYear('');
      setBatch('');
      setSection('');
      setBloodGroup('');
      setDesignation('Instructor');
      setIsGuestTeacher(false);
      setTeacherShift(profile.shift ?? '1st Shift');
      setQualification('');
      setSubjects('');
    }
  }, [open, profile, existingStudent, existingFaculty]);

  useEffect(() => {
    if (!open || bioType !== 'student') return;
    let cancelled = false;
    const targetStudentId = existingStudent?.id ?? profile.uid;
    void fetchStudentPrivateInfo(targetStudentId)
      .then((priv) => {
        if (cancelled || !priv) return;
        if (priv.registration_number !== undefined) {
          setRegNumber(priv.registration_number);
        }
        if (priv.contact_email) {
          setContactEmail(priv.contact_email);
        }
        if (priv.phone !== undefined) {
          setPhone(priv.phone);
        }
        if (priv.blood_group !== undefined) {
          setBloodGroup(priv.blood_group);
        }
        if (priv.bio !== undefined) {
          setBio(priv.bio);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [open, bioType, existingStudent?.id, profile.uid]);

  if (!open) return null;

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

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const cleanName = fullName.trim().slice(0, 120);
    if (!cleanName) {
      setError(t('পুরো নাম লিখুন।', 'Please enter your full name.'));
      return;
    }

    if (bioType === 'student' && !rollNumber.trim()) {
      setError(t('বোর্ড রোল নম্বর লিখুন।', 'Please enter your board roll number.'));
      return;
    }
    if (bioType === 'teacher' && !designation.trim()) {
      setError(t('শিক্ষকের পদবি লিখুন।', 'Please select or enter faculty designation.'));
      return;
    }

    setSaving(true);
    try {
      // 1. Update core user profile fields (preserves profiles security rules)
      try {
        await updateDoc(doc(db, 'profiles', profile.uid), {
          full_name: cleanName,
          department,
          ...(bioType === 'student'
            ? { shift: studentShift, semester }
            : teacherShift !== 'Both Shifts'
              ? { shift: teacherShift }
              : {}),
        });
      } catch (firestoreErr) {
        handleFirestoreError(
          firestoreErr,
          OperationType.UPDATE,
          `profiles/${profile.uid}`,
        );
      }

      // 2. Create or update bio-data profile in campus_students (+ private/info) / campus_faculty
      if (bioType === 'student') {
        const hasRealExisting =
          Boolean(existingStudent) &&
          existingStudent!.roll_number.trim() !== '' &&
          existingStudent!.roll_number.trim() !== 'নিবন্ধিত';
        await upsertStudentDirectoryRecord({
          studentId: hasRealExisting ? existingStudent!.id : undefined,
          fallbackStudentId: profile.uid,
          actorUid: profile.uid,
          linkUid: profile.uid,
          matchExisting: !hasRealExisting,
          mergeMode: hasRealExisting ? 'overwrite' : 'preserve_existing',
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
            contact_email: contactEmail,
            phone,
            blood_group: bloodGroup,
            bio,
          },
        });
      } else {
        const facultyRef = doc(db, 'campus_faculty', profile.uid);
        const snap = await getDoc(facultyRef);
        const payload = {
          full_name: cleanName,
          designation: designation.trim().slice(0, 80),
          department,
          shift: teacherShift,
          is_guest_teacher: isGuestTeacher || teacherShift === 'Both Shifts',
          contact_phone: phone.trim().slice(0, 40),
          contact_email: contactEmail.trim().slice(0, 160),
          qualification: qualification.trim().slice(0, 160),
          subjects: subjects.trim().slice(0, 240),
          bio: bio.trim().slice(0, 500),
          photo_url: photoUrl,
        };
        try {
          if (snap.exists()) {
            await updateDoc(facultyRef, payload);
          } else {
            await setDoc(facultyRef, {
              ...payload,
              verification_status:
                profile.role === 'teacher' ||
                profile.role === 'manager' ||
                profile.role === 'admin'
                  ? 'verified'
                  : 'pending',
              created_by: profile.uid,
              created_at: serverTimestamp(),
            });
          }
        } catch (firestoreErr) {
          handleFirestoreError(
            firestoreErr,
            snap.exists() ? OperationType.UPDATE : OperationType.CREATE,
            `campus_faculty/${profile.uid}`,
          );
        }
      }

      showToast({
        type: 'success',
        title: t('আপনার প্রোফাইল ও বায়োডাটা সেভ হয়েছে', 'Your profile & bio-data have been saved'),
        description: `${cleanName} · ${localizeDepartment(department, lang)}`,
      });
      onClose();
    } catch (err) {
      const msg = formatFirebaseError(err);
      setError(msg);
      showToast({
        type: 'error',
        title: t('প্রোফাইল আপডেট ব্যর্থ হয়েছে', 'Profile update failed'),
        description: msg,
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="my-profile-modal-title"
      onClick={onClose}
    >
      <form
        onSubmit={handleSave}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden max-h-[92vh] flex flex-col"
      >
        <div className="px-6 py-4 border-b border-slate-200/80 flex items-center justify-between gap-3">
          <div>
            <h2
              id="my-profile-modal-title"
              className="text-base font-bold text-slate-900"
            >
              {t('আমার প্রোফাইল ও বায়োডাটা', 'My Profile & Bio-Data')}
            </h2>
            <p className="text-xs text-slate-500">
              {t(
                'এই তথ্য ক্যাম্পাস ডিরেক্টরি ও অ্যাডমিন প্যানেলে সংরক্ষিত থাকবে',
                'This information will be saved in the campus directory and admin panel',
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            aria-label={t('বন্ধ করুন', 'Close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {error}
            </div>
          )}

          {/* Profile Photo Picker */}
          <div className="flex items-center gap-4 p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
            <AvatarBadge name={fullName || profile.full_name} photoUrl={photoUrl} size="lg" />
            <div className="flex-1 min-w-0 space-y-1.5">
              <p className="text-xs font-semibold text-slate-800">
                {t('প্রোফাইল ছবি', 'Profile Photo')}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer">
                  <Camera className="w-3.5 h-3.5 text-blue-700" />
                  <span>
                    {uploadingPhoto
                      ? t('প্রসেস হচ্ছে...', 'Processing...')
                      : t('ছবি নির্বাচন করুন', 'Choose Photo')}
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => void handlePhotoPick(e)}
                    className="sr-only"
                    disabled={uploadingPhoto || saving}
                  />
                </label>
                {photoUrl && (
                  <button
                    type="button"
                    onClick={() => setPhotoUrl('')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-xs text-red-700 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>{t('মুছুন', 'Remove')}</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Profile Record Type Toggle (for admin switching / non-locked preview) */}
          {profile.role !== 'teacher' && (
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setBioType('student')}
                className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-md cursor-pointer ${
                  bioType === 'student'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <GraduationCap className="w-3.5 h-3.5 text-blue-700" />
                <span>{t('শিক্ষার্থী প্রোফাইল', 'Student Profile')}</span>
              </button>
              <button
                type="button"
                onClick={() => setBioType('teacher')}
                className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-md cursor-pointer ${
                  bioType === 'teacher'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5 text-blue-700" />
                <span>{t('শিক্ষক প্রোফাইল', 'Faculty Profile')}</span>
              </button>
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t('পুরো নাম *', 'Full Name *')}
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t('ইমেইল *', 'Email *')}
              </label>
              <input
                type="email"
                maxLength={160}
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t('টেকনোলজি / ডিপার্টমেন্ট *', 'Technology / Department *')}
              </label>
              <select
                value={department}
                onChange={(e) =>
                  setDepartment(e.target.value as BspiDepartmentName)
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

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t('মোবাইল নম্বর', 'Mobile Number')}
              </label>
              <input
                type="text"
                maxLength={40}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="01XXX-XXXXXX"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>

          {bioType === 'student' ? (
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('বোর্ড রোল নম্বর *', 'Board Roll Number *')}
                </label>
                <input
                  type="text"
                  required
                  maxLength={40}
                  value={rollNumber}
                  onChange={(e) => setRollNumber(e.target.value)}
                  placeholder={t('যেমন: 654321', 'e.g. 654321')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('রেজিস্ট্রেশন নম্বর', 'Registration Number')}
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={regNumber}
                  onChange={(e) => setRegNumber(e.target.value)}
                  placeholder={t('যেমন: 1502234567', 'e.g. 1502234567')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('শিফট *', 'Shift *')}
                </label>
                <select
                  value={studentShift}
                  onChange={(e) => setStudentShift(e.target.value as ShiftType)}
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
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('সেমিস্টার *', 'Semester *')}
                </label>
                <select
                  value={semester}
                  onChange={(e) => setSemester(e.target.value as SemesterType)}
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
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('ব্যাচ', 'Batch')}
                </label>
                <input
                  type="text"
                  maxLength={30}
                  value={batch}
                  onChange={(e) => setBatch(e.target.value)}
                  placeholder={t('যেমন: ২০২৩ বা ৫৮তম', 'e.g. 2023 or 58th')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('সেকশন', 'Section')}
                </label>
                <input
                  type="text"
                  maxLength={20}
                  value={section}
                  onChange={(e) => setSection(e.target.value)}
                  placeholder={t('যেমন: A / B', 'e.g. A / B')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('সেশন', 'Session')}
                </label>
                <input
                  type="text"
                  maxLength={30}
                  value={sessionYear}
                  onChange={(e) => setSessionYear(e.target.value)}
                  placeholder={t('যেমন: 2023-24', 'e.g. 2023-24')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('রক্তের গ্রুপ', 'Blood Group')}
                </label>
                <select
                  value={bloodGroup}
                  onChange={(e) => setBloodGroup(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                >
                  <option value="">{t('নির্বাচন করুন', 'Select')}</option>
                  {BLOOD_GROUPS.map((bg) => (
                    <option key={bg} value={bg}>
                      {bg}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/80 cursor-pointer">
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
                    {t('খণ্ডকালীন / অতিথি শিক্ষক', 'Guest / Part-Time Teacher')}
                  </strong>{' '}
                  — {t('১ম ও ২য় উভয় শিফটে ক্লাস নেওয়ার অপশন সক্রিয় করুন।', 'Enable teaching across both 1st & 2nd shifts.')}
                </span>
              </label>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t('পদবি *', 'Designation *')}
                  </label>
                  <select
                    value={
                      (TEACHER_DESIGNATIONS as readonly string[]).includes(
                        designation,
                      )
                        ? designation
                        : 'Instructor'
                    }
                    onChange={(e) => setDesignation(e.target.value)}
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
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t('ক্লাস শিফট *', 'Class Shift *')}
                  </label>
                  <select
                    value={teacherShift}
                    onChange={(e) =>
                      setTeacherShift(e.target.value as FacultyShiftType)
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
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t('শিক্ষাগত যোগ্যতা', 'Qualification')}
                  </label>
                  <input
                    type="text"
                    maxLength={160}
                    value={qualification}
                    onChange={(e) => setQualification(e.target.value)}
                    placeholder={t('যেমন: B.Sc in CSE / M.Sc', 'e.g. B.Sc in CSE / M.Sc')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t('পাঠদানের বিষয়সমূহ', 'Subjects Taught')}
                  </label>
                  <input
                    type="text"
                    maxLength={240}
                    value={subjects}
                    onChange={(e) => setSubjects(e.target.value)}
                    placeholder={t('যেমন: Python, Database', 'e.g. Python, Database')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {t('সংক্ষিপ্ত পরিচিতি / ঠিকানা (ঐচ্ছিক)', 'Short Bio / Address (Optional)')}
            </label>
            <textarea
              rows={2}
              maxLength={500}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder={t(
                'অভিজ্ঞতা, আগ্রহ বা ঠিকানা সংক্ষেপে লিখুন...',
                'Briefly write your experience, interests, or address...',
              )}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="px-6 py-3.5 border-t border-slate-200/80 bg-slate-50 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            {t('বাতিল', 'Cancel')}
          </button>
          <button
            type="submit"
            disabled={saving || uploadingPhoto}
            className="px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
          >
            {saving
              ? t('সংরক্ষণ হচ্ছে...', 'Saving...')
              : t('প্রোফাইল সেভ করুন', 'Save Profile')}
          </button>
        </div>
      </form>
    </div>
  );
}
