import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  EyeOff,
  FileSearch,
  Lock,
  MessageSquareWarning,
  Send,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { motion } from 'motion/react';
import { formatFirebaseError } from '../lib/firebase';
import {
  formatComplaintCategoryLabel,
  formatComplaintStatusLabel,
  isValidTrackingId,
  lookupComplaintStatusByTrackingId,
  normalizeTrackingId,
  submitCampusComplaint,
  validateComplaintSubmission,
} from '../lib/complaints';
import { localizeDepartment, type AppLanguage, useLanguage } from '../lib/i18n';
import {
  COMPLAINT_CATEGORIES,
  type CampusStudentRecord,
  type ComplaintCategory,
  type ComplaintStatus,
  type ComplaintStatusRecord,
  type UserProfile,
} from '../types';
import { useToast } from './ToastProvider';

interface ComplaintBoxPanelProps {
  profile: UserProfile;
  studentRecord?: CampusStudentRecord;
}

function formatDhakaTimestamp(iso: string | undefined, lang: AppLanguage): string {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-US', {
      timeZone: 'Asia/Dhaka',
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 16);
  }
}

function StatusBadge({
  status,
  lang,
}: {
  status: ComplaintStatus;
  lang: AppLanguage;
}) {
  const styles: Record<
    ComplaintStatus,
    { bg: string; border: string; text: string; Icon: React.ComponentType<{ className?: string }> }
  > = {
    pending: {
      bg: 'bg-amber-50',
      border: 'border-amber-200',
      text: 'text-amber-800',
      Icon: Clock,
    },
    in_review: {
      bg: 'bg-blue-50',
      border: 'border-blue-200',
      text: 'text-blue-800',
      Icon: FileSearch,
    },
    resolved: {
      bg: 'bg-emerald-50',
      border: 'border-emerald-200',
      text: 'text-emerald-800',
      Icon: CheckCircle2,
    },
  };
  const cfg = styles[status];
  const Icon = cfg.Icon;
  return (
    <span
      data-preserve-surface="true"
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-semibold ${cfg.bg} ${cfg.border} ${cfg.text}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{formatComplaintStatusLabel(status, lang)}</span>
    </span>
  );
}

export function ComplaintBoxPanel({
  profile,
  studentRecord,
}: ComplaintBoxPanelProps) {
  const { showToast } = useToast();
  const { lang, t } = useLanguage();

  // Submission state
  const [category, setCategory] = useState<ComplaintCategory>(
    COMPLAINT_CATEGORIES[0],
  );
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedTrackingId, setSubmittedTrackingId] = useState<string | null>(
    null,
  );
  const [copiedId, setCopiedId] = useState(false);

  // Tracking lookup state
  const [lookupInput, setLookupInput] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupResult, setLookupResult] =
    useState<ComplaintStatusRecord | null>(null);
  const [lookupSearchedId, setLookupSearchedId] = useState<string | null>(null);

  async function handleCopyTrackingId(id: string) {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 2000);
      showToast({
        type: 'success',
        title: t('ট্র্যাকিং আইডি কপি হয়েছে', 'Tracking ID copied'),
        description: id,
      });
    } catch {
      showToast({
        type: 'info',
        title: t('ট্র্যাকিং আইডি', 'Tracking ID'),
        description: id,
      });
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError(null);

    const validationErr = validateComplaintSubmission({
      category,
      subject,
      description,
    });
    if (validationErr) {
      setSubmitError(validationErr);
      return;
    }

    setSubmitting(true);
    try {
      const { trackingId } = await submitCampusComplaint({
        category,
        subject,
        description,
        isAnonymous,
        submitter: isAnonymous
          ? undefined
          : {
              uid: profile.uid,
              fullName: profile.full_name,
              rollNumber: studentRecord?.roll_number,
              email: profile.email,
              department: profile.department,
            },
      });

      setSubmittedTrackingId(trackingId);
      setLookupInput(trackingId);
      setSubject('');
      setDescription('');
      setIsAnonymous(true);
      showToast({
        type: 'success',
        title: t(
          'অভিযোগ / পরামর্শ সফলভাবে জমা হয়েছে',
          'Complaint / Suggestion submitted',
        ),
        description: `${t('ট্র্যাকিং আইডি', 'Tracking ID')}: ${trackingId}`,
      });
    } catch (err) {
      const msg = formatFirebaseError(err);
      setSubmitError(msg);
      showToast({
        type: 'error',
        title: t('জমা দিতে ব্যর্থ হয়েছে', 'Submission failed'),
        description: msg,
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleTrackLookup(e?: React.FormEvent, explicitId?: string) {
    if (e) e.preventDefault();
    const cleaned = normalizeTrackingId(explicitId ?? lookupInput);
    setLookupError(null);
    setLookupResult(null);
    setLookupSearchedId(null);

    if (!cleaned) {
      setLookupError(
        t(
          'আপনার ট্র্যাকিং আইডি লিখুন (যেমন: OBH-4K9P)।',
          'Enter your Tracking ID (e.g., OBH-4K9P).',
        ),
      );
      return;
    }

    if (!isValidTrackingId(cleaned)) {
      setLookupError(
        t(
          'সঠিক ফরম্যাটের ট্র্যাকিং আইডি দিন (যেমন: OBH-XXXX)।',
          'Please enter a valid Tracking ID format (e.g., OBH-XXXX).',
        ),
      );
      return;
    }

    setLookupLoading(true);
    try {
      const record = await lookupComplaintStatusByTrackingId(cleaned);
      setLookupSearchedId(cleaned);
      setLookupResult(record);
    } catch (err) {
      setLookupError(formatFirebaseError(err));
    } finally {
      setLookupLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, ease: 'easeOut' }}
        className="campus-spotlight-card overflow-hidden bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-2xl shadow-xs p-5 sm:p-6 campus-theme-transition"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold">
              <Lock className="w-3 h-3 shrink-0" />
              <span>
                {t(
                  'শুধুমাত্র অ্যাডমিন দৃশ্যমান · সম্পূর্ণ গোপনীয়',
                  'Strictly Admin-Only · Privacy Protected',
                )}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
              <MessageSquareWarning className="w-6 h-6 text-emerald-700 shrink-0" />
              <span>
                {t(
                  'ডিজিটাল অভিযোগ ও পরামর্শ বক্স',
                  'Digital Complaint & Suggestion Box',
                )}
              </span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 max-w-2xl leading-relaxed">
              {t(
                'ক্লাস, ল্যাব, ক্যাম্পাস সুবিধা বা যেকোনো বিষয়ে আপনার মতামত ও অভিযোগ সরাসরি BSPI কাপ্তাই অ্যাডমিনের কাছে পাঠান। পরিচয় গোপন মোড চালু থাকলে আপনার নাম, রোল বা ইমেইল সংরক্ষণ করা হয় না।',
                'Send feedback or complaints directly to BSPI Kaptai Admins. When Anonymous Mode is ON, your name, roll, and email are never stored.',
              )}
            </p>
          </div>
        </div>
      </motion.section>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 Cols: Submission Form & Confirmation */}
        <section className="campus-spotlight-card lg:col-span-7 bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-2xl shadow-xs p-5 sm:p-6 space-y-5 campus-theme-transition">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200/80">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {t('নতুন অভিযোগ বা পরামর্শ জমা দিন', 'Submit Complaint or Suggestion')}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {t(
                  'জমা দেওয়ার পর অবস্থা যাচাইয়ের জন্য একটি সংক্ষিপ্ত ট্র্যাকিং আইডি পাবেন',
                  'You will receive a short Tracking ID to check progress later',
                )}
              </p>
            </div>
          </div>

          {submittedTrackingId && (
            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className="rounded-xl border border-emerald-200 bg-emerald-50/85 p-4 sm:p-5 space-y-3"
            >
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-sm font-bold text-emerald-950">
                    {t(
                      'আপনার অভিযোগ/পরামর্শ নিরাপদে জমা হয়েছে!',
                      'Your submission has been securely recorded!',
                    )}
                  </p>
                  <p className="text-xs text-emerald-900 leading-relaxed">
                    {t(
                      'নিচের ট্র্যাকিং আইডিটি সংরক্ষণ করুন। পরবর্তীতে পাশের "অভিযোগের অবস্থা দেখুন" বক্সে এটি দিয়ে বর্তমান অবস্থা জানতে পারবেন।',
                      'Save the Tracking ID below. Enter it in the Track Status box to check updates anytime.',
                    )}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-white border border-emerald-200">
                <div>
                  <p className="text-[11px] font-medium text-slate-500">
                    {t('ট্র্যাকিং আইডি', 'Tracking ID')}
                  </p>
                  <p className="text-lg font-mono font-bold tracking-wider text-slate-900 select-all">
                    {submittedTrackingId}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyTrackingId(submittedTrackingId)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 transition-colors duration-200 active:scale-[0.98] cursor-pointer"
                  >
                    {copiedId ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {copiedId
                        ? t('কপি হয়েছে', 'Copied')
                        : t('Copy ID', 'Copy ID')}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLookupInput(submittedTrackingId);
                      void handleTrackLookup(undefined, submittedTrackingId);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-900 text-xs font-semibold hover:bg-emerald-100 transition-colors duration-200 cursor-pointer"
                  >
                    <FileSearch className="w-3.5 h-3.5" />
                    <span>{t('অবস্থা দেখুন', 'Check Status')}</span>
                  </button>
                </div>
              </div>
            </motion.div>
          )}

          {submitError && (
            <div className="p-3.5 rounded-xl border border-red-200 bg-red-50 text-xs text-red-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{submitError}</span>
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            {/* Anonymous Toggle Switch (ON by default) */}
            <div
              className={`rounded-xl border p-3.5 transition-colors duration-200 ${
                isAnonymous
                  ? 'border-emerald-200 bg-emerald-50/60'
                  : 'border-slate-200 bg-slate-50/70'
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  {isAnonymous ? (
                    <EyeOff className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  ) : (
                    <UserCheck className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-bold text-slate-900">
                      {t(
                        'পরিচয় গোপন রাখুন (Submit Anonymously)',
                        'Submit Anonymously (Hide My Identity)',
                      )}
                    </p>
                    <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                      {isAnonymous
                        ? t(
                            'চালু আছে: আপনার নাম, রোল নম্বর, ইমেইল ও অ্যাকাউন্ট আইডি ডাটাবেসে সংরক্ষণ করা হবে না।',
                            'ON: Your name, roll number, email, and user ID will NOT be saved with this submission.',
                          )
                        : t(
                            'বন্ধ আছে: শুধুমাত্র অ্যাডমিন আপনার পরিচয় দেখতে পারবেন।',
                            'OFF: Only verified Admins will see your attached identity.',
                          )}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={isAnonymous}
                  aria-label={t(
                    'পরিচয় গোপন রাখুন',
                    'Submit Anonymously toggle',
                  )}
                  onClick={() => setIsAnonymous((prev) => !prev)}
                  data-preserve-surface="true"
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 ease-out cursor-pointer ${
                    isAnonymous ? 'bg-emerald-600' : 'bg-slate-300'
                  }`}
                >
                  <span
                    data-preserve-surface="true"
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform duration-200 ease-out ${
                      isAnonymous ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {!isAnonymous && (
                <div className="mt-3 pt-2.5 border-t border-slate-200/80 text-[11px] text-slate-700 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-semibold text-slate-900">
                    {profile.full_name}
                  </span>
                  {studentRecord?.roll_number && (
                    <span className="font-mono">
                      {t('রোল', 'Roll')}: {studentRecord.roll_number}
                    </span>
                  )}
                  <span>{localizeDepartment(profile.department, lang)}</span>
                  <span className="font-mono text-slate-500">
                    {profile.email}
                  </span>
                </div>
              )}
            </div>

            {/* Category Dropdown */}
            <div>
              <label
                htmlFor="complaint-category"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                {t('অভিযোগ / পরামর্শের ধরন *', 'Category *')}
              </label>
              <select
                id="complaint-category"
                value={category}
                onChange={(e) =>
                  setCategory(e.target.value as ComplaintCategory)
                }
                className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              >
                {COMPLAINT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {formatComplaintCategoryLabel(cat, lang)}
                  </option>
                ))}
              </select>
            </div>

            {/* Subject */}
            <div>
              <label
                htmlFor="complaint-subject"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                {t('শিরোনাম (Subject) *', 'Subject *')}
              </label>
              <input
                id="complaint-subject"
                type="text"
                required
                minLength={3}
                maxLength={200}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder={t(
                  'যেমন: কম্পিউটার ল্যাব-২ এর প্রজেক্টর ও পিসি সমস্যা',
                  'e.g., Projector and workstation issue in Computer Lab 2',
                )}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
            </div>

            {/* Detailed Description */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="complaint-description"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {t(
                    'বিস্তারিত অভিযোগ বা পরামর্শ *',
                    'Detailed Description *',
                  )}
                </label>
                <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                  {description.length}/3000
                </span>
              </div>
              <textarea
                id="complaint-description"
                required
                rows={5}
                minLength={10}
                maxLength={3000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t(
                  'সমস্যা বা পরামর্শের বিস্তারিত বিবরণ, স্থান/ল্যাব/রুম বা সময় উল্লেখ করুন...',
                  'Describe the issue or suggestion clearly with room/lab/location details...',
                )}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700 leading-relaxed"
              />
            </div>

            <div className="pt-1 flex flex-wrap items-center justify-between gap-3">
              <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span>
                  {t(
                    'অন্য কোনো শিক্ষার্থী বা শিক্ষক এটি দেখতে পারবেন না',
                    'Invisible to other students, teachers, and managers',
                  )}
                </span>
              </p>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-700 text-white text-xs sm:text-sm font-semibold hover:bg-emerald-800 transition-all duration-200 ease-out active:scale-[0.98] disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>
                  {submitting
                    ? t('জমা হচ্ছে...', 'Submitting...')
                    : t('অভিযোগ / পরামর্শ পাঠান', 'Submit Securely')}
                </span>
              </button>
            </div>
          </form>
        </section>

        {/* Right 5 Cols: Compact Track Status Lookup */}
        <div className="lg:col-span-5 space-y-5">
          <section className="campus-spotlight-card bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-2xl shadow-xs p-5 sm:p-6 space-y-4 campus-theme-transition">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <FileSearch className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  {t(
                    'অভিযোগের অবস্থা দেখুন (Track Status)',
                    'Track Status by ID',
                  )}
                </span>
              </h2>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                {t(
                  'আপনার ট্র্যাকিং আইডি দিয়ে শুধুমাত্র বর্তমান অবস্থা ও অ্যাডমিন মন্তব্য দেখুন।',
                  'Enter your Tracking ID to view only its current status and any admin remark.',
                )}
              </p>
            </div>

            <form
              onSubmit={(e) => void handleTrackLookup(e)}
              className="flex items-stretch gap-2"
            >
              <input
                type="text"
                value={lookupInput}
                onChange={(e) =>
                  setLookupInput(e.target.value.toUpperCase())
                }
                placeholder="OBH-XXXX"
                maxLength={14}
                aria-label={t('ট্র্যাকিং আইডি', 'Tracking ID')}
                className="flex-1 min-w-0 px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-xl bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
              <button
                type="submit"
                disabled={lookupLoading}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors duration-200 active:scale-[0.98] disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                {lookupLoading
                  ? t('খোঁজা হচ্ছে...', 'Checking...')
                  : t('যাচাই করুন', 'Check')}
              </button>
            </form>

            {lookupError && (
              <div className="p-3 rounded-xl border border-red-200 bg-red-50 text-xs text-red-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>{lookupError}</span>
              </div>
            )}

            {lookupSearchedId && !lookupResult && !lookupError && (
              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-600">
                {t(
                  `"${lookupSearchedId}" আইডির কোনো অভিযোগ পাওয়া যায়নি। আইডিটি সঠিকভাবে যাচাই করুন।`,
                  `No complaint record found for "${lookupSearchedId}". Please check the ID carefully.`,
                )}
              </div>
            )}

            {lookupResult && (
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/75 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-slate-800">
                    {lookupResult.tracking_id}
                  </span>
                  <StatusBadge status={lookupResult.status} lang={lang} />
                </div>

                {lookupResult.updated_at && (
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    {t('সর্বশেষ আপডেট:', 'Last updated:')}{' '}
                    {formatDhakaTimestamp(lookupResult.updated_at, lang)}
                  </p>
                )}

                <div className="pt-2.5 border-t border-slate-200/80">
                  <p className="text-[11px] font-semibold text-slate-600 mb-1">
                    {t('অ্যাডমিনের মন্তব্য', 'Admin Remark')}
                  </p>
                  {lookupResult.admin_remark ? (
                    <p className="text-xs text-slate-800 leading-relaxed whitespace-pre-wrap">
                      {lookupResult.admin_remark}
                    </p>
                  ) : (
                    <p className="text-xs text-slate-500 italic">
                      {t(
                        'এখনো কোনো মন্তব্য যোগ করা হয়নি।',
                        'No public remark added yet.',
                      )}
                    </p>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* Privacy Guarantee Summary Card */}
          <section className="campus-spotlight-card bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-2xl shadow-xs p-5 space-y-2.5 campus-theme-transition">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>{t('গোপনীয়তা ও সুরক্ষা নীতি', 'Privacy Safeguards')}</span>
            </h3>
            <ul className="space-y-1.5 text-xs text-slate-600 leading-relaxed list-disc pl-4">
              <li>
                {t(
                  'পরিচয় গোপন মোড (ডিফল্ট চালু) সক্রিয় থাকলে আপনার নাম, রোল, ইমেইল ও ইউজার আইডি সংরক্ষিত হয় না।',
                  'With Anonymous Mode (ON by default), your name, roll, email, and UID are completely omitted.',
                )}
              </li>
              <li>
                {t(
                  'অভিযোগের পূর্ণ তালিকা শুধুমাত্র যাচাইকৃত ক্যাম্পাস অ্যাডমিন দেখতে পারবেন।',
                  'Only verified Campus Admins can view or respond to full submissions.',
                )}
              </li>
              <li>
                {t(
                  'ট্র্যাকিং আইডি দিয়ে শুধুমাত্র বর্তমান অবস্থা (অপেক্ষমাণ / পর্যালোচনাধীন / সমাধান হয়েছে) দেখা যায়।',
                  'Tracking ID lookup only reveals resolution status and public admin remarks.',
                )}
              </li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
