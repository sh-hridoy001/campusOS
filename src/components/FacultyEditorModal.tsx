import React, { useEffect, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { Camera, CheckCircle2, GraduationCap, Pencil, X } from 'lucide-react';
import {
  BSPI_DEPARTMENTS,
  FACULTY_SHIFTS,
  TEACHER_DESIGNATIONS,
  type BspiDepartmentName,
  type CampusFacultyRecord,
  type FacultyShiftType,
} from '../types';
import {
  db,
  formatFirebaseError,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { compressProfileImage } from '../lib/imageUtils';
import { AvatarBadge } from './BioDataModal';
import { useToast } from './ToastProvider';
import { localizeDepartment, localizeShift, useLanguage } from '../lib/i18n';

export interface FacultyEditorDefaults {
  department?: BspiDepartmentName;
  shift?: FacultyShiftType;
}

interface FacultyEditorModalProps {
  open: boolean;
  actorUid: string;
  faculty: CampusFacultyRecord | null;
  defaults?: FacultyEditorDefaults;
  onClose: () => void;
  onSaved?: () => void;
}

export function FacultyEditorModal({
  open,
  actorUid,
  faculty,
  defaults,
  onClose,
  onSaved,
}: FacultyEditorModalProps) {
  const { showToast } = useToast();
  const { lang, t } = useLanguage();

  const [fullName, setFullName] = useState('');
  const [designation, setDesignation] = useState('Instructor');
  const [department, setDepartment] = useState<BspiDepartmentName>(BSPI_DEPARTMENTS[0]);
  const [shift, setShift] = useState<FacultyShiftType>('1st Shift');
  const [isGuest, setIsGuest] = useState(false);
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [qualification, setQualification] = useState('');
  const [subjects, setSubjects] = useState('');
  const [bio, setBio] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');

  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (faculty) {
      setFullName(faculty.full_name || '');
      setDesignation(faculty.designation || 'Instructor');
      setDepartment(faculty.department || BSPI_DEPARTMENTS[0]);
      setShift(faculty.shift || '1st Shift');
      setIsGuest(Boolean(faculty.is_guest_teacher));
      setPhone(faculty.contact_phone || '');
      setEmail(faculty.contact_email || '');
      setQualification(faculty.qualification || '');
      setSubjects(faculty.subjects || '');
      setBio(faculty.bio || '');
      setPhotoUrl(faculty.photo_url || '');
      return;
    }

    setFullName('');
    setDesignation('Instructor');
    setDepartment(defaults?.department ?? BSPI_DEPARTMENTS[0]);
    setShift(defaults?.shift ?? '1st Shift');
    setIsGuest(false);
    setPhone('');
    setEmail('');
    setQualification('');
    setSubjects('');
    setBio('');
    setPhotoUrl('');
  }, [open, faculty, defaults]);

  if (!open) return null;

  const customDesignationNeeded =
    designation.trim() !== '' &&
    !(TEACHER_DESIGNATIONS as readonly string[]).includes(designation);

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
    const cleanDesignation = designation.trim().slice(0, 80);
    if (!cleanName || !cleanDesignation) {
      setError(
        t(
          'শিক্ষকের নাম এবং পদবি আবশ্যক।',
          'Faculty name and designation are required.',
        ),
      );
      return;
    }

    const payload = {
      full_name: cleanName,
      designation: cleanDesignation,
      department,
      shift,
      is_guest_teacher: isGuest || shift === 'Both Shifts',
      contact_phone: phone.trim().slice(0, 40),
      contact_email: email.trim().slice(0, 160),
      qualification: qualification.trim().slice(0, 160),
      subjects: subjects.trim().slice(0, 240),
      bio: bio.trim().slice(0, 500),
      photo_url: photoUrl,
    };

    setSaving(true);
    setError(null);
    try {
      if (faculty) {
        const path = `campus_faculty/${faculty.id}`;
        try {
          await updateDoc(doc(db, 'campus_faculty', faculty.id), {
            ...payload,
            verification_status: 'verified',
          });
        } catch (firestoreErr) {
          handleFirestoreError(firestoreErr, OperationType.UPDATE, path);
        }
        showToast({
          type: 'success',
          title: t('শিক্ষকের তথ্য আপডেট হয়েছে', 'Faculty record updated'),
          description: `${cleanName} · ${cleanDesignation}`,
        });
      } else {
        try {
          await addDoc(collection(db, 'campus_faculty'), {
            ...payload,
            verification_status: 'verified',
            created_by: actorUid,
            created_at: serverTimestamp(),
          });
        } catch (firestoreErr) {
          handleFirestoreError(firestoreErr, OperationType.CREATE, 'campus_faculty');
        }
        showToast({
          type: 'success',
          title: t('নতুন শিক্ষক যুক্ত হয়েছে', 'New faculty member added'),
          description: `${cleanName} · ${cleanDesignation}`,
        });
      }
      onSaved?.();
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

  const busy = saving || uploadingPhoto;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="faculty-editor-title"
      onClick={() => !busy && onClose()}
    >
      <div
        className="w-full max-w-2xl bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            {faculty ? (
              <Pencil className="w-4 h-4 text-blue-700 shrink-0" />
            ) : (
              <GraduationCap className="w-4 h-4 text-blue-700 shrink-0" />
            )}
            <h2 id="faculty-editor-title">
              {faculty
                ? t('শিক্ষকের তথ্য ও বায়োডাটা সম্পাদনা', 'Edit Faculty Bio-Data')
                : t('নতুন শিক্ষক / অতিথি শিক্ষক যুক্ত করুন', 'Add New Faculty / Guest Teacher')}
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

            <div className="flex items-center gap-4 pb-4 border-b border-slate-200">
              <AvatarBadge
                name={fullName || 'TR'}
                photoUrl={photoUrl}
                size="lg"
              />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-slate-900">
                  {t('শিক্ষকের প্রোফাইল ছবি (ঐচ্ছিক)', 'Faculty Profile Photo (Optional)')}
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

            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-blue-200/80 bg-blue-50/55 cursor-pointer">
              <input
                type="checkbox"
                checked={isGuest}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setIsGuest(checked);
                  if (checked) {
                    setShift('Both Shifts');
                    if (designation === 'Instructor') {
                      setDesignation('Guest Teacher');
                    }
                  }
                }}
                className="mt-0.5 w-4 h-4 rounded border-slate-300 text-blue-700"
              />
              <span className="text-xs text-slate-700">
                <strong className="font-semibold text-slate-900">
                  {t('খণ্ডকালীন / অতিথি শিক্ষক', 'Guest / Part-Time Teacher')}
                </strong>{' '}
                — {t('১ম ও ২য় উভয় শিফটে ক্লাস নেওয়ার জন্য সক্রিয় করুন', 'Enable teaching across both 1st & 2nd shifts')}
              </span>
            </label>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="fac-editor-name"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  {t('শিক্ষকের পুরো নাম', 'Full Name')} <span className="text-red-600">*</span>
                </label>
                <input
                  id="fac-editor-name"
                  type="text"
                  required
                  maxLength={120}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder={t('যেমন: Engr. Kamrul Hasan', 'e.g. Engr. Kamrul Hasan')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                />
              </div>

              <div>
                <label
                  htmlFor="fac-editor-desig"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  {t('পদবি', 'Designation')} <span className="text-red-600">*</span>
                </label>
                <select
                  id="fac-editor-desig"
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                >
                  {customDesignationNeeded && (
                    <option value={designation}>{designation}</option>
                  )}
                  {TEACHER_DESIGNATIONS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="fac-editor-dept"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  {t('টেকনোলজি / ডিপার্টমেন্ট', 'Technology / Department')} <span className="text-red-600">*</span>
                </label>
                <select
                  id="fac-editor-dept"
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
                  htmlFor="fac-editor-shift"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  {t('শিফট', 'Shift')} <span className="text-red-600">*</span>
                </label>
                <select
                  id="fac-editor-shift"
                  value={shift}
                  onChange={(e) => setShift(e.target.value as FacultyShiftType)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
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
                  htmlFor="fac-editor-phone"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  {t('ফোন নম্বর', 'Phone Number')}
                </label>
                <input
                  id="fac-editor-phone"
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
                  htmlFor="fac-editor-email"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  {t('ইমেইল', 'Email')}
                </label>
                <input
                  id="fac-editor-email"
                  type="email"
                  maxLength={160}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="teacher@bspi.edu.bd"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                />
              </div>

              <div>
                <label
                  htmlFor="fac-editor-qual"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  {t('শিক্ষাগত যোগ্যতা', 'Qualification')}
                </label>
                <input
                  id="fac-editor-qual"
                  type="text"
                  maxLength={160}
                  value={qualification}
                  onChange={(e) => setQualification(e.target.value)}
                  placeholder={t('যেমন: B.Sc in CSE', 'e.g. B.Sc in CSE')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                />
              </div>

              <div>
                <label
                  htmlFor="fac-editor-subjects"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  {t('পাঠদানের বিষয়সমূহ', 'Subjects Taught')}
                </label>
                <input
                  id="fac-editor-subjects"
                  type="text"
                  maxLength={240}
                  value={subjects}
                  onChange={(e) => setSubjects(e.target.value)}
                  placeholder={t('যেমন: Database, Web Programming', 'e.g. Database, Web Programming')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="fac-editor-bio"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  {t('সংক্ষিপ্ত পরিচিতি (ঐচ্ছিক)', 'Short Bio (Optional)')}
                </label>
                <textarea
                  id="fac-editor-bio"
                  rows={2}
                  maxLength={500}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder={t(
                    'শিক্ষকের অভিজ্ঞতা বা দায়িত্ব সংক্রান্ত সংক্ষিপ্ত তথ্য...',
                    'Short summary of teaching experience or responsibilities...',
                  )}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                />
              </div>
            </div>
          </div>

          <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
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
                  : faculty
                    ? t('তথ্য আপডেট করুন', 'Update Faculty')
                    : t('শিক্ষক সেভ করুন', 'Save Faculty')}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
