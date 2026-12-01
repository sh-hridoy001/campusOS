import React, { useEffect, useState } from 'react';
import { Camera, CheckCircle2, Trash2, UserPlus, Pencil, X } from 'lucide-react';
import {
  BLOOD_GROUPS,
  BSPI_DEPARTMENTS,
  SEMESTERS,
  SHIFTS,
  type BspiDepartmentName,
  type CampusStudentRecord,
  type SemesterType,
  type ShiftType,
} from '../types';
import { compressProfileImage } from '../lib/imageUtils';
import { formatFirebaseError } from '../lib/firebase';
import {
  deleteStudentDirectoryRecord,
  fetchStudentPrivateInfo,
  upsertStudentDirectoryRecord,
} from '../lib/studentDirectory';
import { AvatarBadge } from './BioDataModal';
import { useToast } from './ToastProvider';
import {
  localizeDepartment,
  localizeSemester,
  localizeShift,
  useLanguage,
} from '../lib/i18n';

export interface StudentEditorDefaults {
  department?: BspiDepartmentName;
  shift?: ShiftType;
  semester?: SemesterType;
  section?: string;
  batch?: string;
  session?: string;
}

interface StudentEditorModalProps {
  open: boolean;
  actorUid: string;
  student: CampusStudentRecord | null;
  defaults?: StudentEditorDefaults;
  canDelete?: boolean;
  onClose: () => void;
  onSaved?: (studentId: string) => void;
  onDeleted?: (studentId: string) => void;
}

export function StudentEditorModal({
  open,
  actorUid,
  student,
  defaults,
  canDelete = false,
  onClose,
  onSaved,
  onDeleted,
}: StudentEditorModalProps) {
  const { showToast } = useToast();
  const { lang, t } = useLanguage();

  const [fullName, setFullName] = useState('');
  const [rollNumber, setRollNumber] = useState('');
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [department, setDepartment] = useState<BspiDepartmentName>(BSPI_DEPARTMENTS[0]);
  const [shift, setShift] = useState<ShiftType>('1st Shift');
  const [semester, setSemester] = useState<SemesterType>('1st Semester');
  const [section, setSection] = useState('');
  const [batch, setBatch] = useState('');
  const [session, setSession] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [bloodGroup, setBloodGroup] = useState('');
  const [bio, setBio] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');

  const [loadingPrivate, setLoadingPrivate] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setConfirmingDelete(false);

    if (student) {
      setFullName(student.full_name || '');
      setRollNumber(student.roll_number || '');
      setRegistrationNumber(student.registration_number || '');
      setDepartment(student.department || BSPI_DEPARTMENTS[0]);
      setShift(student.shift || '1st Shift');
      setSemester(student.semester || '1st Semester');
      setSection(student.section || '');
      setBatch(student.batch || '');
      setSession(student.session || '');
      setContactEmail(student.contact_email || '');
      setPhone(student.phone || '');
      setBloodGroup(student.blood_group || '');
      setBio(student.bio || '');
      setPhotoUrl(student.photo_url || '');

      let cancelled = false;
      setLoadingPrivate(true);
      void fetchStudentPrivateInfo(student.id)
        .then((priv) => {
          if (cancelled || !priv) return;
          if (priv.registration_number !== undefined) {
            setRegistrationNumber(priv.registration_number);
          }
          if (priv.contact_email !== undefined) {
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
        .catch(() => undefined)
        .finally(() => {
          if (!cancelled) setLoadingPrivate(false);
        });

      return () => {
        cancelled = true;
      };
    }

    setLoadingPrivate(false);
    setFullName('');
    setRollNumber('');
    setRegistrationNumber('');
    setDepartment(defaults?.department ?? BSPI_DEPARTMENTS[0]);
    setShift(defaults?.shift ?? '1st Shift');
    setSemester(defaults?.semester ?? '1st Semester');
    setSection(defaults?.section ?? '');
    setBatch(defaults?.batch ?? '');
    setSession(defaults?.session ?? '');
    setContactEmail('');
    setPhone('');
    setBloodGroup('');
    setBio('');
    setPhotoUrl('');
    return undefined;
  }, [open, student, defaults]);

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

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = fullName.trim().slice(0, 120);
    const cleanRoll = rollNumber.trim().slice(0, 40);
    if (!cleanName || !cleanRoll) {
      setError(
        t(
          'শিক্ষার্থীর নাম এবং বোর্ড রোল নম্বর আবশ্যক।',
          'Student name and board roll number are required.',
        ),
      );
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const savedId = await upsertStudentDirectoryRecord({
        studentId: student?.id,
        actorUid,
        publicData: {
          full_name: cleanName,
          roll_number: cleanRoll,
          department,
          shift,
          semester,
          batch: batch.trim().slice(0, 30),
          section: section.trim().slice(0, 20),
          session: session.trim().slice(0, 30),
          photo_url: photoUrl,
        },
        privateData: {
          registration_number: registrationNumber.trim().slice(0, 40),
          contact_email: contactEmail.trim().slice(0, 160),
          phone: phone.trim().slice(0, 40),
          blood_group: bloodGroup.trim().slice(0, 10),
          bio: bio.trim().slice(0, 500),
        },
      });
      showToast({
        type: 'success',
        title: student
          ? t('শিক্ষার্থীর তথ্য আপডেট হয়েছে', 'Student details updated')
          : t('নতুন শিক্ষার্থী যুক্ত হয়েছে', 'New student added'),
        description: `${cleanName} · ${t('রোল', 'Roll')} ${cleanRoll}`,
      });
      onSaved?.(savedId);
      onClose();
    } catch (err) {
      const msg = formatFirebaseError(err);
      setError(msg);
      showToast({
        type: 'error',
        title: t('সংরক্ষণ ব্যর্থ হয়েছে', 'Failed to save'),
        description: msg,
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!student) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteStudentDirectoryRecord(student.id);
      showToast({
        type: 'info',
        title: t('শিক্ষার্থীর তথ্য মুছে ফেলা হয়েছে', 'Student record deleted'),
        description: `${student.full_name} · ${t('রোল', 'Roll')} ${student.roll_number}`,
      });
      onDeleted?.(student.id);
      onClose();
    } catch (err) {
      const msg = formatFirebaseError(err);
      setError(msg);
      showToast({
        type: 'error',
        title: t('মুছতে ব্যর্থ হয়েছে', 'Failed to delete'),
        description: msg,
      });
    } finally {
      setDeleting(false);
    }
  }

  const busy = saving || uploadingPhoto || deleting;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="student-editor-title"
      onClick={() => !busy && onClose()}
    >
      <div
        className="w-full max-w-2xl bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            {student ? (
              <Pencil className="w-4 h-4 text-blue-700 shrink-0" />
            ) : (
              <UserPlus className="w-4 h-4 text-blue-700 shrink-0" />
            )}
            <h2 id="student-editor-title">
              {student
                ? t('শিক্ষার্থীর তথ্য ও বায়োডাটা সম্পাদনা', 'Edit Student Bio-Data')
                : t('নতুন শিক্ষার্থী যুক্ত করুন', 'Add New Student')}
            </h2>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
            aria-label={t('বন্ধ করুন', 'Close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="p-6 overflow-y-auto space-y-5">
            {error && (
              <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-red-800">
                {error}
              </div>
            )}

            {/* Photo Header */}
            <div className="flex items-center gap-4 pb-4 border-b border-slate-200">
              <AvatarBadge
                name={fullName || 'ST'}
                photoUrl={photoUrl}
                size="lg"
              />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-slate-900">
                  {t('শিক্ষার্থীর প্রোফাইল ছবি (ঐচ্ছিক)', 'Student Profile Photo (Optional)')}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {t(
                    'স্পষ্ট পাসপোর্ট/প্রোফাইল ছবি দিলে ডিরেক্টরি কার্ডে প্রদর্শিত হবে।',
                    'A clear passport/profile photo will appear on directory cards.',
                  )}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer">
                    <Camera className="w-3.5 h-3.5 text-blue-700" />
                    <span>
                      {uploadingPhoto
                        ? t('প্রসেস হচ্ছে...', 'Processing...')
                        : t('ছবি নির্বাচন', 'Choose Photo')}
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => void handlePhotoPick(e)}
                      className="sr-only"
                      disabled={busy}
                    />
                  </label>
                  {photoUrl && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setPhotoUrl('')}
                      className="text-xs font-medium text-red-700 hover:underline cursor-pointer"
                    >
                      {t('ছবি মুছুন', 'Remove Photo')}
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Identity Fields */}
            <div className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                {t('প্রাথমিক পরিচয়', 'Basic Identity')}
              </h3>
              <div className="grid sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="st-editor-name"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {t('পুরো নাম', 'Full Name')} <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="st-editor-name"
                    type="text"
                    required
                    maxLength={120}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder={t('যেমন: Md. Tariqul Islam', 'e.g. Md. Tariqul Islam')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                  />
                </div>

                <div>
                  <label
                    htmlFor="st-editor-roll"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {t('বোর্ড রোল নম্বর', 'Board Roll Number')} <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="st-editor-roll"
                    type="text"
                    required
                    maxLength={40}
                    value={rollNumber}
                    onChange={(e) => setRollNumber(e.target.value)}
                    placeholder={t('যেমন: 884885', 'e.g. 884885')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                  />
                </div>
              </div>
            </div>

            {/* Academic Fields */}
            <div className="space-y-3 pt-2 border-t border-slate-200/80">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                {t('একাডেমিক ও শিফট তথ্য', 'Academic & Shift Info')}
              </h3>
              <div className="grid sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="st-editor-dept"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {t('টেকনোলজি / ডিপার্টমেন্ট', 'Technology / Department')} <span className="text-red-600">*</span>
                  </label>
                  <select
                    id="st-editor-dept"
                    value={department}
                    onChange={(e) =>
                      setDepartment(e.target.value as BspiDepartmentName)
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                  >
                    {BSPI_DEPARTMENTS.map((d) => (
                      <option key={d} value={d}>
                        {localizeDepartment(d, lang)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="st-editor-shift"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {t('শিফট', 'Shift')} <span className="text-red-600">*</span>
                  </label>
                  <select
                    id="st-editor-shift"
                    value={shift}
                    onChange={(e) => setShift(e.target.value as ShiftType)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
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
                    htmlFor="st-editor-sem"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {t('সেমিস্টার', 'Semester')} <span className="text-red-600">*</span>
                  </label>
                  <select
                    id="st-editor-sem"
                    value={semester}
                    onChange={(e) =>
                      setSemester(e.target.value as SemesterType)
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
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
                    htmlFor="st-editor-section"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {t('সেকশন', 'Section')}
                  </label>
                  <input
                    id="st-editor-section"
                    type="text"
                    list="bspi-section-suggestions"
                    maxLength={20}
                    value={section}
                    onChange={(e) => setSection(e.target.value)}
                    placeholder={t('যেমন: A / B', 'e.g. A / B')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                  />
                  <datalist id="bspi-section-suggestions">
                    <option value="A" />
                    <option value="B" />
                    <option value="C" />
                    <option value="D" />
                  </datalist>
                </div>

                <div>
                  <label
                    htmlFor="st-editor-session"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {t('সেশন', 'Session')}
                  </label>
                  <input
                    id="st-editor-session"
                    type="text"
                    maxLength={30}
                    value={session}
                    onChange={(e) => setSession(e.target.value)}
                    placeholder={t('যেমন: 2023-24', 'e.g. 2023-24')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                  />
                </div>

                <div>
                  <label
                    htmlFor="st-editor-batch"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {t('ব্যাচ (ঐচ্ছিক)', 'Batch (Optional)')}
                  </label>
                  <input
                    id="st-editor-batch"
                    type="text"
                    maxLength={30}
                    value={batch}
                    onChange={(e) => setBatch(e.target.value)}
                    placeholder={t('যেমন: ২০২৩', 'e.g. 2023')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                  />
                </div>

                <div>
                  <label
                    htmlFor="st-editor-reg"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {t('রেজিস্ট্রেশন নম্বর', 'Registration Number')}{' '}
                    {loadingPrivate ? t('(লোড হচ্ছে...)', '(Loading...)') : ''}
                  </label>
                  <input
                    id="st-editor-reg"
                    type="text"
                    maxLength={40}
                    value={registrationNumber}
                    onChange={(e) => setRegistrationNumber(e.target.value)}
                    placeholder={t('যেমন: 1502376575', 'e.g. 1502376575')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                  />
                </div>

                <div>
                  <label
                    htmlFor="st-editor-blood"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {t('রক্তের গ্রুপ', 'Blood Group')}
                  </label>
                  <select
                    id="st-editor-blood"
                    value={bloodGroup}
                    onChange={(e) => setBloodGroup(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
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
            </div>

            {/* Private Contact Details */}
            <div className="space-y-3 pt-2 border-t border-slate-200/80">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                {t('যোগাযোগ ও পরিচিতি (প্রাইভেসি সুরক্ষিত)', 'Contact & Bio (Privacy Protected)')}
              </h3>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="st-editor-phone"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {t('মোবাইল নম্বর', 'Mobile Number')}
                  </label>
                  <input
                    id="st-editor-phone"
                    type="text"
                    maxLength={40}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="01XXXXXXXXX"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                  />
                </div>

                <div>
                  <label
                    htmlFor="st-editor-email"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {t('ইমেইল ঠিকানা', 'Email Address')}
                  </label>
                  <input
                    id="st-editor-email"
                    type="email"
                    maxLength={160}
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="student@example.com"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="st-editor-bio"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {t('ঠিকানা বা সংক্ষিপ্ত পরিচিতি (ঐচ্ছিক)', 'Address or Short Bio (Optional)')}
                  </label>
                  <textarea
                    id="st-editor-bio"
                    rows={2}
                    maxLength={500}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder={t(
                      'ক্যাম্পাস পরিচিতি, জেলা বা আগ্রহের বিষয়...',
                      'Campus introduction, home district, or interests...',
                    )}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Modal Footer */}
          <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
            <div>
              {student && canDelete && (
                confirmingDelete ? (
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDelete()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>
                        {deleting ? t('মুছছে...', 'Deleting...') : t('নিশ্চিত ডিলিট', 'Confirm Delete')}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmingDelete(false)}
                      className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      {t('বাতিল', 'Cancel')}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmingDelete(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 bg-white text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t('ডিলিট', 'Delete')}</span>
                  </button>
                )
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={onClose}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
              >
                {t('বাতিল', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  {saving
                    ? t('সেভ হচ্ছে...', 'Saving...')
                    : student
                      ? t('পরিবর্তন সেভ করুন', 'Save Changes')
                      : t('শিক্ষার্থী যুক্ত করুন', 'Add Student')}
                </span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
