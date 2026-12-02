import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Building2,
  Clock,
  Droplets,
  GraduationCap,
  IdCard,
  Layers,
  Lock,
  Mail,
  Pencil,
  Phone,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import {
  type CampusFacultyRecord,
  type CampusStudentRecord,
  type StudentPrivateInfo,
  type UserRole,
} from '../types';
import { isSafeImageSrc } from '../lib/imageUtils';
import { fetchStudentPrivateInfo } from '../lib/studentDirectory';
import {
  localizeDepartment,
  localizeSemester,
  localizeShift,
  useLanguage,
} from '../lib/i18n';

export type SelectedBioTarget =
  | { kind: 'student'; record: CampusStudentRecord }
  | { kind: 'faculty'; record: CampusFacultyRecord };

function sanitizePhoneHref(phone: string): string | null {
  const cleaned = phone.replace(/[^+\d]/g, '');
  return cleaned.length >= 4 ? `tel:${cleaned}` : null;
}

function sanitizeMailHref(email: string): string | null {
  const trimmed = email.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) ? `mailto:${trimmed}` : null;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'BP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

export function AvatarBadge({
  name,
  photoUrl,
  size = 'md',
}: {
  name: string;
  photoUrl?: string | null;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}) {
  const safeSrc = isSafeImageSrc(photoUrl);
  const sizeClass =
    size === 'sm'
      ? 'w-8 h-8 text-xs'
      : size === 'lg'
        ? 'w-14 h-14 text-base'
        : size === 'xl'
          ? 'w-20 h-20 text-xl'
          : 'w-10 h-10 text-xs';

  if (safeSrc) {
    return (
      <img
        src={safeSrc}
        alt={name}
        referrerPolicy="no-referrer"
        className={`${sizeClass} rounded-xl object-cover border border-slate-200 bg-slate-100 shrink-0`}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`${sizeClass} rounded-xl bg-blue-50 border border-blue-200/80 text-blue-800 font-bold flex items-center justify-center shrink-0 select-none`}
    >
      {getInitials(name)}
    </div>
  );
}

interface BioDataModalProps {
  target: SelectedBioTarget | null;
  viewerRole: UserRole;
  viewerUid: string;
  onClose: () => void;
  onEditStudent?: (student: CampusStudentRecord) => void;
}

export function BioDataModal({
  target,
  viewerRole,
  viewerUid,
  onClose,
  onEditStudent,
}: BioDataModalProps) {
  const { lang, t } = useLanguage();
  const [privateInfo, setPrivateInfo] = useState<StudentPrivateInfo | null>(null);
  const [loadingPrivate, setLoadingPrivate] = useState(false);

  const isStudent = target?.kind === 'student';
  const studentId = isStudent ? target.record.id : null;
  const canViewStudentPII =
    isStudent &&
    (viewerRole === 'admin' ||
      viewerRole === 'manager' ||
      viewerRole === 'teacher' ||
      studentId === viewerUid ||
      target.record.linked_uid === viewerUid);

  useEffect(() => {
    if (!isStudent || !studentId || !canViewStudentPII) {
      setPrivateInfo(null);
      setLoadingPrivate(false);
      return;
    }

    let cancelled = false;
    setLoadingPrivate(true);
    void fetchStudentPrivateInfo(studentId)
      .then((info) => {
        if (!cancelled) {
          setPrivateInfo(info);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPrivateInfo(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingPrivate(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isStudent, studentId, canViewStudentPII]);

  if (!target) return null;

  const s = isStudent ? target.record : null;
  const f = !isStudent ? target.record : null;

  const fullName = target.record.full_name;
  const photoUrl = target.record.photo_url;

  const resolvedReg = canViewStudentPII
    ? privateInfo?.registration_number || s?.registration_number || ''
    : '';
  const resolvedBlood = canViewStudentPII
    ? privateInfo?.blood_group || s?.blood_group || ''
    : '';
  const resolvedBio = isStudent
    ? canViewStudentPII
      ? privateInfo?.bio || s?.bio || ''
      : ''
    : f?.bio || '';

  const email = isStudent
    ? canViewStudentPII
      ? privateInfo?.contact_email || s?.contact_email
      : undefined
    : f?.contact_email;
  const phone = isStudent
    ? canViewStudentPII
      ? privateInfo?.phone || s?.phone
      : undefined
    : f?.contact_phone;

  const mailHref = email ? sanitizeMailHref(email) : null;
  const phoneHref = phone ? sanitizePhoneHref(phone) : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="biodata-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-200/80 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-800">
            {isStudent ? (
              <GraduationCap className="w-4 h-4 shrink-0" />
            ) : (
              <UserCheck className="w-4 h-4 shrink-0" />
            )}
            <span>
              {isStudent
                ? canViewStudentPII
                  ? t('শিক্ষার্থী প্রোফাইল ও বায়োডাটা', 'Student Profile & Bio-Data')
                  : t('শিক্ষার্থী পরিচিতি (পাবলিক প্রোফাইল)', 'Student Profile (Public View)')
                : t('শিক্ষক প্রোফাইল ও বায়োডাটা', 'Faculty Profile & Bio-Data')}
            </span>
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

        <div className="p-6 overflow-y-auto space-y-6">
          {/* Top Identity Summary */}
          <div className="flex items-start gap-4">
            <AvatarBadge name={fullName} photoUrl={photoUrl} size="xl" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-slate-500">
                {isStudent ? (
                  <span className="font-mono font-semibold text-blue-800 tabular-nums">
                    {t('বোর্ড রোল:', 'Board Roll:')} {s?.roll_number}
                  </span>
                ) : (
                  <span>
                    {f?.designation}
                    {f?.is_guest_teacher
                      ? ` · ${t('খণ্ডকালীন / অতিথি শিক্ষক', 'Guest Teacher')}`
                      : ''}
                  </span>
                )}
              </p>
              <h2
                id="biodata-modal-title"
                className="mt-1 text-xl font-bold text-slate-900 leading-snug"
              >
                {fullName}
              </h2>
              <p className="mt-1 text-xs font-medium text-blue-800 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 shrink-0" />
                <span>{localizeDepartment(target.record.department, lang)}</span>
              </p>

              {!isStudent && f?.verification_status === 'pending' && (
                <p className="mt-2 text-xs font-medium text-amber-700 flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('অ্যাডমিন অনুমোদনের অপেক্ষায়', 'Pending Admin Verification')}</span>
                </p>
              )}
            </div>
          </div>

          {/* Academic & Shift Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
              <p className="text-slate-500 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                <span>{t('শিফট', 'Shift')}</span>
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-900">
                {localizeShift(target.record.shift, lang)}
              </p>
            </div>

            {isStudent && s ? (
              <>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
                  <p className="text-slate-500 flex items-center gap-1.5">
                    <GraduationCap className="w-3.5 h-3.5 text-slate-400" />
                    <span>{t('সেমিস্টার', 'Semester')}</span>
                  </p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">
                    {localizeSemester(s.semester, lang)}
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 sm:col-span-2">
                  <p className="text-slate-500 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-slate-400" />
                    <span>{t('সেকশন ও ব্যাচ', 'Section & Batch')}</span>
                  </p>
                  <p className="mt-1 text-sm font-semibold text-slate-900 tabular-nums">
                    {s.section
                      ? `${t('সেকশন:', 'Section:')} ${s.section}`
                      : t('সেকশন: নির্ধারিত নয়', 'Section: Not assigned')}
                    {' · '}
                    {s.batch
                      ? `${t('ব্যাচ:', 'Batch:')} ${s.batch}`
                      : !canViewStudentPII && s.session
                        ? `${t('সেশন:', 'Session:')} ${s.session}`
                        : t('ব্যাচ: উল্লেখ নেই', 'Batch: Not specified')}
                  </p>
                </div>

                {canViewStudentPII && (
                  <>
                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
                      <p className="text-slate-500 flex items-center gap-1.5">
                        <IdCard className="w-3.5 h-3.5 text-slate-400" />
                        <span>{t('রেজিস্ট্রেশন নম্বর', 'Registration Number')}</span>
                      </p>
                      <p className="mt-1 text-sm font-mono font-semibold text-slate-900 tabular-nums">
                        {loadingPrivate
                          ? t('লোড হচ্ছে...', 'Loading...')
                          : resolvedReg || t('উল্লেখ নেই', 'Not specified')}
                      </p>
                    </div>

                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
                      <p className="text-slate-500 flex items-center gap-1.5">
                        <Droplets className="w-3.5 h-3.5 text-slate-400" />
                        <span>{t('সেশন ও রক্তের গ্রুপ', 'Session & Blood Group')}</span>
                      </p>
                      <p className="mt-1 text-sm font-semibold text-slate-900 tabular-nums">
                        {t('সেশন:', 'Session:')} {s.session || t('উল্লেখ নেই', 'N/A')} ·{' '}
                        {t('রক্ত:', 'Blood:')}{' '}
                        {loadingPrivate ? '...' : resolvedBlood || t('উল্লেখ নেই', 'N/A')}
                      </p>
                    </div>
                  </>
                )}
              </>
            ) : f ? (
              <>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
                  <p className="text-slate-500 flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-slate-400" />
                    <span>{t('শিক্ষক ধরন', 'Faculty Type')}</span>
                  </p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">
                    {f.is_guest_teacher
                      ? t('খণ্ডকালীন / অতিথি শিক্ষক', 'Guest / Part-Time Teacher')
                      : t('নিয়মিত শিক্ষক', 'Regular Faculty')}
                  </p>
                </div>

                {f.qualification && (
                  <div className="sm:col-span-2 p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
                    <p className="text-slate-500 flex items-center gap-1.5">
                      <GraduationCap className="w-3.5 h-3.5 text-slate-400" />
                      <span>{t('শিক্ষাগত যোগ্যতা', 'Qualification')}</span>
                    </p>
                    <p className="mt-1 text-sm font-semibold text-slate-900">
                      {f.qualification}
                    </p>
                  </div>
                )}

                {f.subjects && (
                  <div className="sm:col-span-2 p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
                    <p className="text-slate-500 flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5 text-slate-400" />
                      <span>{t('পাঠদানের বিষয়সমূহ', 'Subjects Taught')}</span>
                    </p>
                    <p className="mt-1 text-sm font-medium text-slate-900">
                      {f.subjects}
                    </p>
                  </div>
                )}
              </>
            ) : null}
          </div>

          {/* Role-Protected Privacy Notice for General Students */}
          {isStudent && !canViewStudentPII && (
            <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-600 flex items-start gap-2.5">
              <Lock className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
              <span>
                {t(
                  'শিক্ষার্থীর ব্যক্তিগত ফোন নম্বর, ইমেইল, রেজিস্ট্রেশন নম্বর ও ঠিকানা প্রাইভেসি নীতিমালা অনুযায়ী শুধুমাত্র শিক্ষক, অ্যাডমিন ও সংশ্লিষ্ট শিক্ষার্থীর জন্য সংরক্ষিত।',
                  'Personal phone number, email, registration number, and address are restricted to faculty, admins, and the student themselves under privacy policy.',
                )}
              </span>
            </div>
          )}

          {/* Contact Information (Teachers + Authorized Student Viewers) */}
          {(!isStudent || canViewStudentPII) && (phone || email) && (
            <div className="pt-4 border-t border-slate-200/80 space-y-2.5">
              <p className="text-xs font-semibold text-slate-500">
                {t('যোগাযোগের তথ্য', 'Contact Information')}
              </p>
              <div className="grid sm:grid-cols-2 gap-2.5 text-xs">
                {phone && (
                  <div className="flex items-center gap-2 p-3 rounded-xl border border-slate-200/90 bg-white font-mono tabular-nums">
                    <Phone className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                    {phoneHref ? (
                      <a
                        href={phoneHref}
                        className="text-slate-900 hover:text-blue-700 truncate"
                      >
                        {phone}
                      </a>
                    ) : (
                      <span className="truncate">{phone}</span>
                    )}
                  </div>
                )}
                {email && (
                  <div className="flex items-center gap-2 p-3 rounded-xl border border-slate-200/90 bg-white font-mono">
                    <Mail className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                    {mailHref ? (
                      <a
                        href={mailHref}
                        className="text-slate-900 hover:text-blue-700 truncate"
                      >
                        {email}
                      </a>
                    ) : (
                      <span className="truncate">{email}</span>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Bio Note */}
          {resolvedBio && (
            <div className="pt-4 border-t border-slate-200/80 space-y-1.5">
              <p className="text-xs font-semibold text-slate-500">
                {t('সংক্ষিপ্ত পরিচিতি', 'Short Bio')}
              </p>
              <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                {resolvedBio}
              </p>
            </div>
          )}
        </div>

        <div className="px-6 py-3.5 border-t border-slate-200/80 bg-slate-50 flex items-center justify-end gap-2">
          {isStudent &&
            s &&
            onEditStudent &&
            (viewerRole === 'admin' || viewerRole === 'manager') && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEditStudent(s);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-blue-200 bg-blue-50 text-blue-800 text-xs font-semibold hover:bg-blue-100 cursor-pointer whitespace-nowrap"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>{t('তথ্য এডিট করুন', 'Edit Details')}</span>
              </button>
            )}
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
          >
            {t('বন্ধ করুন', 'Close')}
          </button>
        </div>
      </div>
    </div>
  );
}
