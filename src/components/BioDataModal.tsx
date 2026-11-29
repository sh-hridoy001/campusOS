import React from 'react';
import {
  BookOpen,
  Building2,
  Clock,
  Droplets,
  GraduationCap,
  IdCard,
  Mail,
  Phone,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import {
  type CampusFacultyRecord,
  type CampusStudentRecord,
  type SemesterType,
} from '../types';
import { isSafeImageSrc } from '../lib/imageUtils';

export type SelectedBioTarget =
  | { kind: 'student'; record: CampusStudentRecord }
  | { kind: 'faculty'; record: CampusFacultyRecord };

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
  onClose: () => void;
}

export function BioDataModal({ target, onClose }: BioDataModalProps) {
  if (!target) return null;

  const isStudent = target.kind === 'student';
  const s = isStudent ? target.record : null;
  const f = !isStudent ? target.record : null;

  const fullName = target.record.full_name;
  const photoUrl = target.record.photo_url;
  const email = isStudent ? s?.contact_email : f?.contact_email;
  const phone = isStudent ? s?.phone : f?.contact_phone;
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
              {isStudent ? 'শিক্ষার্থী প্রোফাইল ও বায়োডাটা' : 'শিক্ষক প্রোফাইল ও বায়োডাটা'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            aria-label="বন্ধ করুন"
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
                    বোর্ড রোল: {s?.roll_number}
                  </span>
                ) : (
                  <span>
                    {f?.designation}
                    {f?.is_guest_teacher ? ' · অতিথি শিক্ষক (Guest Teacher)' : ''}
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
                <span>{target.record.department}</span>
              </p>

              {!isStudent && f?.verification_status === 'pending' && (
                <p className="mt-2 text-xs font-medium text-amber-700 flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>অ্যাডমিন অনুমোদনের অপেক্ষায়</span>
                </p>
              )}
            </div>
          </div>

          {/* Academic & Shift Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
              <p className="text-slate-500 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                <span>শিফট</span>
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-900">
                {SHIFT_BN[target.record.shift] ?? target.record.shift}
              </p>
            </div>

            {isStudent && s ? (
              <>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
                  <p className="text-slate-500 flex items-center gap-1.5">
                    <GraduationCap className="w-3.5 h-3.5 text-slate-400" />
                    <span>সেমিস্টার</span>
                  </p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">
                    {SEMESTER_BN[s.semester] ?? s.semester}
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
                  <p className="text-slate-500 flex items-center gap-1.5">
                    <IdCard className="w-3.5 h-3.5 text-slate-400" />
                    <span>রেজিস্ট্রেশন নম্বর</span>
                  </p>
                  <p className="mt-1 text-sm font-mono font-semibold text-slate-900 tabular-nums">
                    {s.registration_number || 'উল্লেখ নেই'}
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
                  <p className="text-slate-500 flex items-center gap-1.5">
                    <Droplets className="w-3.5 h-3.5 text-slate-400" />
                    <span>সেশন ও রক্তের গ্রুপ</span>
                  </p>
                  <p className="mt-1 text-sm font-semibold text-slate-900 tabular-nums">
                    {s.session || '—'} · {s.blood_group || '—'}
                  </p>
                </div>
              </>
            ) : f ? (
              <>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
                  <p className="text-slate-500 flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-slate-400" />
                    <span>শিক্ষক ধরন</span>
                  </p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">
                    {f.is_guest_teacher ? 'অতিথি শিক্ষক (Guest)' : 'নিয়মিত শিক্ষক'}
                  </p>
                </div>

                {f.qualification && (
                  <div className="sm:col-span-2 p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
                    <p className="text-slate-500 flex items-center gap-1.5">
                      <GraduationCap className="w-3.5 h-3.5 text-slate-400" />
                      <span>শিক্ষাগত যোগ্যতা</span>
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
                      <span>পাঠদানের বিষয়সমূহ</span>
                    </p>
                    <p className="mt-1 text-sm font-medium text-slate-900">
                      {f.subjects}
                    </p>
                  </div>
                )}
              </>
            ) : null}
          </div>

          {/* Contact Information */}
          {(phone || email) && (
            <div className="pt-4 border-t border-slate-200/80 space-y-2.5">
              <p className="text-xs font-semibold text-slate-500">যোগাযোগের তথ্য</p>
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
          {target.record.bio && (
            <div className="pt-4 border-t border-slate-200/80 space-y-1.5">
              <p className="text-xs font-semibold text-slate-500">সংক্ষিপ্ত পরিচিতি</p>
              <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                {target.record.bio}
              </p>
            </div>
          )}
        </div>

        <div className="px-6 py-3.5 border-t border-slate-200/80 bg-slate-50 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
          >
            বন্ধ করুন
          </button>
        </div>
      </div>
    </div>
  );
}
