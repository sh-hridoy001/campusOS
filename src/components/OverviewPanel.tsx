import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Bookmark, Sparkles } from 'lucide-react';
import { motion } from 'motion/react';
import { BSPI_INSTITUTE, getRoutineLiveStatus } from '../data/bspi';
import type {
  ActiveTab,
  CampusFacultyRecord,
  CampusStudentRecord,
  ClassRoutine,
  LostFoundReport,
  Notice,
  NoticeSummary,
  StudyNoteMeta,
  UserProfile,
} from '../types';
import { summarizeNoticeWithAI } from '../lib/api';
import { isSafeNoticeImageSrc } from '../lib/imageUtils';
import { useToast } from './ToastProvider';
import {
  type AppLanguage,
  localizeDepartment,
  localizeNoticeCategory,
  localizeSemester,
  localizeShift,
  localizeWeekday,
  useLanguage,
} from '../lib/i18n';

interface OverviewPanelProps {
  profile: UserProfile;
  accessToken: string;
  notices: Notice[];
  routines: ClassRoutine[];
  notes: StudyNoteMeta[];
  lostFound: LostFoundReport[];
  campusStudents: CampusStudentRecord[];
  campusFaculty: CampusFacultyRecord[];
  onNavigate: (tab: ActiveTab) => void;
  onQuickPromptAssistant: (prompt: string) => void;
  onToggleBookmark: (notice: Notice) => Promise<void>;
  onOpenProfile?: () => void;
}

const CAMPUS_HERO_IMAGE_SRC =
  '/src/assets/images/campus_architecture_hero_1795622865695.jpg';

const DEPARTMENT_SHORT_MAP: Record<string, string> = {
  'Computer Science & Technology': 'CST',
  'Electrical Technology': 'ET',
  'Mechanical Technology': 'MT',
  'Automobile Technology': 'AT',
  'Construction Technology': 'CT',
  'Civil (Wood) Technology': 'CWT',
};

function formatCampusDate(date: Date, lang: AppLanguage): string {
  try {
    return new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-US', {
      timeZone: 'Asia/Dhaka',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(date);
  } catch {
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }
}

function getCampusStatus(
  date: Date,
  todayEn: string,
  lang: AppLanguage,
): {
  label: string;
  hours: string;
  isOpenDay: boolean;
} {
  if (todayEn === 'Friday' || todayEn === 'Saturday') {
    return {
      label: lang === 'bn' ? 'সাপ্তাহিক ছুটি' : 'Weekend Holiday',
      hours: lang === 'bn' ? 'শুক্র ও শনি বন্ধ' : 'Closed Fri & Sat',
      isOpenDay: false,
    };
  }

  const dhakaNow = new Date(
    date.toLocaleString('en-US', { timeZone: 'Asia/Dhaka' }),
  );
  const mins = dhakaNow.getHours() * 60 + dhakaNow.getMinutes();
  const isOfficeHours = mins >= 8 * 60 && mins <= 17 * 60;

  return {
    label: isOfficeHours
      ? lang === 'bn'
        ? 'ক্যাম্পাস ও ক্লাস চলমান'
        : 'Campus & Classes Active'
      : lang === 'bn'
        ? 'ক্যাম্পাস খোলা দিন'
        : 'Campus Open Day',
    hours: lang === 'bn' ? '০৮:০০ AM – ০৫:০০ PM' : '08:00 AM – 05:00 PM',
    isOpenDay: true,
  };
}

function formatRoutineStatus(
  status: ReturnType<typeof getRoutineLiveStatus>,
  lang: AppLanguage,
): string {
  if (status.state === 'live') {
    const mins = status.label.match(/(\d+)m/)?.[1];
    if (lang === 'en') {
      return mins ? `In progress · ${mins}m left` : 'In progress';
    }
    return mins ? `এখন চলছে · ${mins} মি. বাকি` : 'এখন চলছে';
  }
  if (status.state === 'upcoming' && status.minutesUntil !== undefined) {
    const hrs = Math.floor(status.minutesUntil / 60);
    const mins = status.minutesUntil % 60;
    if (lang === 'en') {
      return hrs > 0 ? `Starts in ${hrs}h ${mins}m` : `Starts in ${mins}m`;
    }
    return hrs > 0
      ? `${hrs} ঘণ্টা ${mins} মি. পর শুরু`
      : `${mins} মিনিট পর শুরু`;
  }
  if (status.state === 'completed') {
    return lang === 'en' ? 'Completed' : 'শেষ হয়েছে';
  }
  return localizeWeekday(status.label, lang);
}

export function OverviewPanel({
  profile,
  accessToken,
  notices,
  routines,
  onNavigate,
  onToggleBookmark,
}: OverviewPanelProps) {
  const { showToast } = useToast();
  const { lang, t } = useLanguage();
  const [summaries, setSummaries] = useState<Record<string, NoticeSummary>>({});
  const [summarizingId, setSummarizingId] = useState<string | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  const todayNameEn = useMemo(
    () =>
      now.toLocaleDateString('en-US', {
        weekday: 'long',
        timeZone: 'Asia/Dhaka',
      }),
    [now],
  );
  const todayName = localizeWeekday(todayNameEn, lang);
  const formattedDate = useMemo(() => formatCampusDate(now, lang), [now, lang]);
  const campusStatus = useMemo(
    () => getCampusStatus(now, todayNameEn, lang),
    [now, todayNameEn, lang],
  );

  const bookmarkedIds = useMemo(
    () => new Set(profile.bookmarked_notices ?? []),
    [profile.bookmarked_notices],
  );

  const todaysClasses = useMemo(() => {
    return routines
      .filter((r) => {
        if (r.day.toLowerCase() !== todayNameEn.toLowerCase()) return false;
        if (profile.role === 'admin' || profile.role === 'manager') return true;
        if (r.department.toLowerCase() !== profile.department.toLowerCase()) {
          return false;
        }
        if (profile.role === 'student') {
          if (profile.shift && r.shift !== profile.shift) return false;
          if (profile.semester && r.semester !== profile.semester) return false;
        }
        return true;
      })
      .map((slot) => ({
        slot,
        status: getRoutineLiveStatus(slot, now),
      }))
      .sort((a, b) => {
        if (
          a.status.startMinutes !== null &&
          b.status.startMinutes !== null &&
          a.status.startMinutes !== b.status.startMinutes
        ) {
          return a.status.startMinutes - b.status.startMinutes;
        }
        return a.slot.time_slot.localeCompare(b.slot.time_slot);
      });
  }, [routines, todayNameEn, profile, now]);

  const prioritizedNotices = useMemo(() => {
    const urgent = notices.filter((n) => n.is_urgent);
    const regular = notices.filter((n) => !n.is_urgent);
    return [...urgent, ...regular].slice(0, 5);
  }, [notices]);

  const urgentCount = useMemo(
    () => notices.filter((n) => n.is_urgent).length,
    [notices],
  );

  async function handleQuickSummarize(notice: Notice) {
    if (summaries[notice.id]) {
      setSummaries((prev) => {
        const next = { ...prev };
        delete next[notice.id];
        return next;
      });
      return;
    }

    setSummarizingId(notice.id);
    setSummaryError(null);
    try {
      const result = await summarizeNoticeWithAI(
        accessToken,
        notice.title,
        notice.content,
        lang,
      );
      setSummaries((prev) => ({ ...prev, [notice.id]: result }));
      showToast({
        type: 'success',
        title: t('AI সারাংশ তৈরি হয়েছে', 'AI summary ready'),
        description: notice.title,
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : t('নোটিশের সারাংশ তৈরি করা যায়নি।', 'Unable to summarize this notice.');
      setSummaryError(msg);
      showToast({
        type: 'error',
        title: t('সারাংশ তৈরি ব্যর্থ হয়েছে', 'Summarization failed'),
        description: msg,
      });
    } finally {
      setSummarizingId(null);
    }
  }

  const deptShort =
    lang === 'en'
      ? (DEPARTMENT_SHORT_MAP[profile.department] ?? profile.department)
      : localizeDepartment(profile.department, lang);
  const shiftDisplay = profile.shift
    ? localizeShift(profile.shift, lang)
    : t('সকল শিফট', 'All Shifts');
  const semesterDisplay = profile.semester
    ? localizeSemester(profile.semester, lang)
    : null;
  const canPublish =
    profile.role === 'teacher' ||
    profile.role === 'manager' ||
    profile.role === 'admin';

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="max-w-6xl mx-auto pt-3 sm:pt-5 pb-10 space-y-6"
    >
      {/* 1. Sleek Campus Photo Hero Banner */}
      <section
        aria-label={t('ক্যাম্পাস স্বাগতম ব্যানার', 'Campus welcome hero banner')}
        data-preserve-surface="true"
        className="relative overflow-hidden rounded-2xl border border-slate-200/80 dark:border-white/10 bg-slate-900 min-h-[250px] sm:min-h-[290px] lg:min-h-[320px] flex items-end"
      >
        {!heroImgFailed ? (
          <img
            src={CAMPUS_HERO_IMAGE_SRC}
            alt="Bangladesh Sweden Polytechnic Institute (BSPI), Kaptai campus"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-0 w-full h-full bg-gradient-to-br from-slate-900 via-slate-800 to-slate-950"
          />
        )}

        {/* Dual Dark & Theme-Aware Linear-Gradient Scrim (Bottom + Left) */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'linear-gradient(to top, rgba(9, 13, 24, 0.90) 0%, rgba(9, 13, 24, 0.52) 52%, rgba(9, 13, 24, 0.16) 100%), linear-gradient(100deg, rgba(9, 13, 24, 0.88) 0%, rgba(9, 13, 24, 0.54) 48%, rgba(9, 13, 24, 0.10) 100%)',
          }}
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none opacity-25"
          style={{
            background:
              'linear-gradient(115deg, var(--campus-accent) 0%, transparent 55%)',
          }}
        />

        <div className="relative z-10 w-full p-6 sm:p-8 lg:p-10">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs font-medium text-white/80 tabular-nums">
              {todayName}, {formattedDate} · {campusStatus.label}
            </p>

            <h1
              data-preserve-surface="true"
              className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-white text-balance leading-[1.15]"
            >
              {t(`স্বাগতম, ${profile.full_name}`, `Welcome, ${profile.full_name}`)}
            </h1>

            <p className="text-xs sm:text-sm text-white/85 flex flex-wrap items-center gap-x-2 gap-y-1 leading-relaxed">
              <span>{t(BSPI_INSTITUTE.fullNameBn, BSPI_INSTITUTE.fullName)}</span>
              <span aria-hidden="true">•</span>
              <span>{deptShort}</span>
              <span aria-hidden="true">•</span>
              <span>{shiftDisplay}</span>
              {semesterDisplay && (
                <>
                  <span aria-hidden="true">•</span>
                  <span>{semesterDisplay}</span>
                </>
              )}
            </p>

            <div className="pt-2">
              <button
                type="button"
                onClick={() => onNavigate('assistant')}
                data-preserve-surface="true"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white shadow-sm transition-all duration-150 hover:brightness-110 active:scale-[0.98] cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--campus-accent)',
                  border: '1px solid rgba(255, 255, 255, 0.28)',
                }}
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>
                  {t('AI অ্যাসিস্ট্যান্টকে জিজ্ঞাসা করুন', 'Ask AI Assistant')}
                </span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Clean Lower Section: Essential Live Items Only */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Today's Classes */}
        <section
          aria-labelledby="overview-routine-heading"
          className="campus-spotlight-card lg:col-span-5 rounded-2xl bg-white border border-slate-200/90 p-5 sm:p-6 space-y-4 min-w-0 campus-theme-transition"
        >
          <div className="flex items-baseline justify-between gap-3 pb-3 border-b border-slate-200/80">
            <div className="min-w-0">
              <h2
                id="overview-routine-heading"
                className="font-display text-base sm:text-lg font-semibold text-slate-900"
              >
                {t(`আজকের ক্লাস (${todayName})`, `Today's Classes (${todayName})`)}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {campusStatus.hours}
              </p>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('routines')}
              className="inline-flex items-center gap-1 text-xs font-medium hover:underline underline-offset-4 whitespace-nowrap cursor-pointer shrink-0"
              style={{ color: 'var(--campus-accent-text)' }}
            >
              <span>{t('পূর্ণ রুটিন', 'Full Routine')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {todaysClasses.length === 0 ? (
            <p className="text-xs sm:text-sm text-slate-500 py-3 leading-relaxed">
              {!campusStatus.isOpenDay
                ? t(
                    `${todayName} সাপ্তাহিক ছুটি — রবি থেকে বৃহস্পতি ক্লাস চলে।`,
                    `No classes on ${todayName} (weekend holiday).`,
                  )
                : t(
                    `${todayName}-এ আপনার কোনো নির্ধারিত ক্লাস নেই।`,
                    `No classes scheduled for ${todayName}.`,
                  )}
            </p>
          ) : (
            <div className="divide-y divide-slate-200/75">
              {todaysClasses.slice(0, 5).map(({ slot, status }) => (
                <div key={slot.id} className="py-3 first:pt-1 last:pb-1 space-y-1">
                  <div className="flex items-baseline justify-between gap-2 text-xs tabular-nums">
                    <span className="font-mono font-medium text-slate-600">
                      {slot.time_slot}
                    </span>
                    <span className="font-mono text-slate-500">
                      {t('রুম', 'Room')} {slot.room}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {slot.subject}
                  </p>
                  <p className="text-xs text-slate-500 truncate">
                    {slot.teacher_name}
                    {(status.state === 'live' || status.state === 'upcoming') && (
                      <span
                        className="font-medium"
                        style={{ color: 'var(--campus-accent-text)' }}
                      >
                        {` · ${formatRoutineStatus(status, lang)}`}
                      </span>
                    )}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Recent & Urgent Notices */}
        <section
          aria-labelledby="overview-notices-heading"
          className="campus-spotlight-card lg:col-span-7 rounded-2xl bg-white border border-slate-200/90 p-5 sm:p-6 space-y-4 min-w-0 campus-theme-transition"
        >
          <div className="flex items-baseline justify-between gap-4 pb-3 border-b border-slate-200/80">
            <div className="min-w-0">
              <h2
                id="overview-notices-heading"
                className="font-display text-base sm:text-lg font-semibold text-slate-900"
              >
                {t('সাম্প্রতিক ও জরুরি নোটিশ', 'Recent & Urgent Notices')}
              </h2>
              {urgentCount > 0 && (
                <p className="text-xs text-red-700 mt-0.5 tabular-nums">
                  {t(
                    `${urgentCount}টি জরুরি ঘোষণা সক্রিয়`,
                    `${urgentCount} urgent notice active`,
                  )}
                </p>
              )}
            </div>

            <div className="flex items-center gap-4 text-xs shrink-0">
              {canPublish && (
                <button
                  type="button"
                  onClick={() => onNavigate('notices')}
                  className="font-medium text-slate-600 hover:text-slate-900 hover:underline underline-offset-4 whitespace-nowrap cursor-pointer"
                >
                  {t('+ নতুন নোটিশ', '+ Publish Notice')}
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate('notices')}
                className="inline-flex items-center gap-1 font-medium hover:underline underline-offset-4 whitespace-nowrap cursor-pointer"
                style={{ color: 'var(--campus-accent-text)' }}
              >
                <span>{t('সব নোটিশ', 'All Notices')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {summaryError && (
            <p className="text-xs text-red-700 py-1">{summaryError}</p>
          )}

          {prioritizedNotices.length === 0 ? (
            <div className="py-4 flex flex-wrap items-baseline justify-between gap-3 text-xs sm:text-sm text-slate-500">
              <p>
                {t(
                  'এখনো কোনো সক্রিয় নোটিশ প্রকাশ করা হয়নি।',
                  'No active notices have been published yet.',
                )}
              </p>
              <button
                type="button"
                onClick={() => onNavigate('notices')}
                className="inline-flex items-center gap-1 text-xs font-medium hover:underline underline-offset-4 whitespace-nowrap cursor-pointer"
                style={{ color: 'var(--campus-accent-text)' }}
              >
                <span>{t('নোটিশ বোর্ড খুলুন', 'Open Notices')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-200/75">
              {prioritizedNotices.map((notice) => {
                const summary = summaries[notice.id];
                const isSummarizing = summarizingId === notice.id;
                const isBookmarked = bookmarkedIds.has(notice.id);
                const categoryLabel = localizeNoticeCategory(notice.category, lang);

                return (
                  <article key={notice.id} className="py-4 first:pt-1 last:pb-1 space-y-2">
                    <p className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 tabular-nums">
                      {notice.is_urgent && (
                        <>
                          <span className="font-semibold text-red-700">
                            {t('জরুরি', 'Urgent')}
                          </span>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                      <span
                        className="font-medium"
                        style={{ color: 'var(--campus-accent-text)' }}
                      >
                        {categoryLabel}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {notice.author_department
                          ? localizeDepartment(notice.author_department, lang)
                          : t('ক্যাম্পাস প্রশাসন', 'Campus Administration')}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {new Date(notice.created_at).toLocaleDateString(
                          lang === 'bn' ? 'bn-BD' : 'en-US',
                          {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          },
                        )}
                      </span>
                    </p>

                    <h3 className="text-sm sm:text-base font-semibold text-slate-900 leading-snug">
                      <button
                        type="button"
                        onClick={() => onNavigate('notices')}
                        className="text-left hover:underline underline-offset-4 cursor-pointer"
                      >
                        {notice.title}
                      </button>
                    </h3>

                    {notice.content.trim().length > 0 && (
                      <p className="text-xs sm:text-sm text-slate-600 line-clamp-2 leading-relaxed">
                        {notice.content}
                      </p>
                    )}

                    {(() => {
                      const safeImg = isSafeNoticeImageSrc(notice.image_url);
                      if (!safeImg) return null;
                      return (
                        <button
                          type="button"
                          onClick={() => onNavigate('notices')}
                          className="block pt-1 cursor-pointer hover:opacity-90 transition-opacity"
                        >
                          <img
                            src={safeImg}
                            alt={notice.title}
                            className="max-h-36 w-auto max-w-full rounded-lg object-contain border border-slate-200/80"
                          />
                        </button>
                      );
                    })()}

                    <div className="pt-1 flex flex-wrap items-center gap-4 text-xs text-slate-500">
                      <button
                        type="button"
                        onClick={() => void onToggleBookmark(notice)}
                        className="inline-flex items-center gap-1 hover:text-slate-900 hover:underline underline-offset-4 cursor-pointer"
                        style={
                          isBookmarked
                            ? { color: 'var(--campus-accent-text)', fontWeight: 600 }
                            : undefined
                        }
                      >
                        <Bookmark className="w-3.5 h-3.5" />
                        <span>
                          {isBookmarked
                            ? t('সংরক্ষিত', 'Bookmarked')
                            : t('সংরক্ষণ করুন', 'Bookmark')}
                        </span>
                      </button>

                      {notice.content.trim().length > 0 && (
                        <button
                          type="button"
                          onClick={() => void handleQuickSummarize(notice)}
                          disabled={isSummarizing}
                          className="inline-flex items-center gap-1 hover:text-slate-900 hover:underline underline-offset-4 cursor-pointer disabled:opacity-60"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>
                            {isSummarizing
                              ? t('সারাংশ তৈরি হচ্ছে...', 'Summarizing...')
                              : summary
                                ? t('সারাংশ লুকান', 'Hide summary')
                                : t('AI সারাংশ', 'AI Summary')}
                          </span>
                        </button>
                      )}
                    </div>

                    {summary && (
                      <div className="pt-3 mt-2 border-t border-slate-200/80 text-xs text-slate-700 space-y-1.5">
                        <p className="font-semibold text-slate-900 leading-relaxed">
                          {summary.summary}
                        </p>
                        {summary.keyPoints.length > 0 && (
                          <ul className="list-disc pl-4 space-y-1 text-slate-600 leading-relaxed">
                            {summary.keyPoints.map((pt, i) => (
                              <li key={i}>{pt}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </motion.div>
  );
}
