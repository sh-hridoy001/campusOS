import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  Calendar,
  Clock,
  ExternalLink,
  FileText,
  GraduationCap,
  Library,
  MessageSquare,
  MessageSquareWarning,
  PackageSearch,
  Plus,
  Sparkles,
  UserCircle2,
  Users,
} from 'lucide-react';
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
  localizeRole,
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
  detail: string;
  isOpenDay: boolean;
} {
  if (todayEn === 'Friday' || todayEn === 'Saturday') {
    return {
      label: lang === 'bn' ? 'সাপ্তাহিক ছুটি' : 'Weekend Holiday',
      detail:
        lang === 'bn'
          ? 'শুক্র ও শনিবার ক্যাম্পাস অফিস ও নিয়মিত ক্লাস বন্ধ থাকে'
          : 'Campus office and regular classes are closed on Friday & Saturday',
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
    detail:
      lang === 'bn'
        ? 'অফিস সময়: সকাল ০৮:০০ – বিকাল ০৫:০০'
        : 'Office Hours: 08:00 AM – 05:00 PM',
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
      return mins ? `In Progress · ${mins}m left` : 'In Progress';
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
    return lang === 'en' ? 'Completed today' : 'আজকের ক্লাস শেষ';
  }
  return localizeWeekday(status.label, lang);
}

export function OverviewPanel({
  profile,
  accessToken,
  notices,
  routines,
  notes,
  lostFound,
  campusStudents,
  campusFaculty,
  onNavigate,
  onQuickPromptAssistant,
  onToggleBookmark,
  onOpenProfile,
}: OverviewPanelProps) {
  const { showToast } = useToast();
  const { lang, t } = useLanguage();
  const [summaries, setSummaries] = useState<Record<string, NoticeSummary>>({});
  const [summarizingId, setSummarizingId] = useState<string | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);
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

  const activeOrNextClass = useMemo(() => {
    const live = todaysClasses.find((entry) => entry.status.state === 'live');
    if (live) return live;
    return (
      todaysClasses.find((entry) => entry.status.state === 'upcoming') ?? null
    );
  }, [todaysClasses]);

  const prioritizedNotices = useMemo(() => {
    const urgent = notices.filter((n) => n.is_urgent);
    const regular = notices.filter((n) => !n.is_urgent);
    return [...urgent, ...regular].slice(0, 4);
  }, [notices]);

  const urgentCount = useMemo(
    () => notices.filter((n) => n.is_urgent).length,
    [notices],
  );

  const topUrgentNotice = useMemo(
    () => notices.find((n) => n.is_urgent) ?? null,
    [notices],
  );

  const openLostCount = useMemo(
    () => lostFound.filter((item) => item.status === 'open').length,
    [lostFound],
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

  const shiftDisplay = profile.shift
    ? localizeShift(profile.shift, lang)
    : t('সকল শিফট', 'All Shifts');
  const semesterDisplay = profile.semester
    ? localizeSemester(profile.semester, lang)
    : null;
  const roleLabel = localizeRole(profile.role, lang);
  const departmentDisplay = localizeDepartment(profile.department, lang);

  const quickActions: Array<{
    id: ActiveTab;
    title: string;
    subtitle: string;
    meta: string;
    icon: React.ComponentType<{ className?: string }>;
    highlight?: boolean;
  }> = [
    ...(profile.role === 'admin' || profile.role === 'manager'
      ? [
          {
            id: 'admin-panel' as ActiveTab,
            title:
              profile.role === 'admin'
                ? t('অ্যাডমিন ও ডাটা ইম্পোর্ট', 'Admin & Data Import')
                : t('ম্যানেজার কন্ট্রোল প্যানেল', 'Manager Control Panel'),
            subtitle:
              profile.role === 'admin'
                ? t(
                    'ক্যাম্পাস অবজারভেশন, ছবি স্ক্যান/CSV ইম্পোর্ট ও রোল কন্ট্রোল',
                    'Campus oversight, photo scan / CSV import & role control',
                  )
                : t(
                    'শিক্ষার্থী ও শিক্ষক ডেটা, নোটিশ-রুটিন এবং বাল্ক ইম্পোর্ট',
                    'Student & faculty records, notices, routines & bulk import',
                  ),
            meta: `${campusStudents.length} ${t('শিক্ষার্থী', 'Students')} · ${campusFaculty.length} ${t('শিক্ষক', 'Faculty')}`,
            icon: Users,
            highlight: true,
          },
        ]
      : profile.role === 'teacher'
        ? [
            {
              id: 'teacher-panel' as ActiveTab,
              title: t('শিক্ষক প্যানেল', 'Faculty Panel'),
              subtitle: t(
                'আমার ক্লাস শিডিউল, ডিপার্টমেন্টাল নোটিশ ও শিক্ষার্থী তালিকা',
                'My teaching schedule, department notices & student list',
              ),
              meta: departmentDisplay,
              icon: GraduationCap,
              highlight: true,
            },
          ]
        : [
            {
              id: 'routines' as ActiveTab,
              title: t('ক্লাস রুটিন', 'Class Routine'),
              subtitle: t(
                'আজকের ও পুরো সপ্তাহের ক্লাস ও রুম নম্বর দেখুন',
                "View today's and full-week class schedules & room numbers",
              ),
              meta: `${todaysClasses.length}${t('টি ক্লাস আজ', ' classes today')} · ${shiftDisplay}`,
              icon: Calendar,
            },
          ]),
    {
      id: 'student-directory',
      title: t('শিক্ষার্থী ডিরেক্টরি', 'Student Directory'),
      subtitle: t(
        '৬টি টেকনোলজি, সেমিস্টার, শিফট, ব্যাচ ও রোল ভিত্তিক তালিকা',
        'Browse by 6 technologies, semester, shift, batch & board roll',
      ),
      meta: `${campusStudents.length} ${t('শিক্ষার্থী', 'Students')} · ${campusFaculty.length} ${t('শিক্ষক', 'Faculty')}`,
      icon: Users,
    },
    {
      id: 'directory',
      title: t('বুকলিস্ট ও BTEB হাব', 'Booklist & BTEB Hub'),
      subtitle: t(
        'প্রবিধান ২০২২ বইয়ের তালিকা, বিষয় কোড ও ডিপার্টমেন্ট তথ্য',
        'Probidhan 2022 booklists, subject codes & department info',
      ),
      meta: t('BSPI-এর ৬টি টেকনোলজি', '6 Official BSPI Technologies'),
      icon: Library,
    },
    {
      id: 'assistant',
      title: t('AI অ্যাসিস্ট্যান্ট', 'AI Assistant'),
      subtitle: t(
        'রুটিন, নোটিশ ও পড়াশোনা নিয়ে বাংলায় বা ইংরেজিতে তাৎক্ষণিক প্রশ্ন করুন',
        'Ask instant questions about routines, notices, and coursework',
      ),
      meta: t('বাংলা ও English সাপোর্টেড', 'Bangla & English Supported'),
      icon: MessageSquare,
      highlight: profile.role === 'student',
    },
  ];

  return (
    <div className="space-y-8">
      {/* 1. Campus Context Header Card */}
      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="campus-spotlight-card overflow-hidden bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-2xl shadow-xs p-5 sm:p-7 campus-theme-transition"
      >
        <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-5">
          <div className="space-y-2.5 min-w-0 flex-1">
            <p className="text-xs font-medium text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-semibold text-blue-800">
                {t(BSPI_INSTITUTE.fullNameBn, BSPI_INSTITUTE.fullName)}
              </span>
              <span aria-hidden="true">·</span>
              <span>{roleLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {t('কোড', 'Code')} {BSPI_INSTITUTE.instituteCode}
              </span>
            </p>

            <div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance leading-tight">
                {t(`স্বাগতম, ${profile.full_name}`, `Welcome, ${profile.full_name}`)}
              </h1>
              <p className="mt-2 text-sm sm:text-[15px] text-slate-600 leading-relaxed max-w-2xl">
                {lang === 'bn' ? (
                  <>
                    আপনার{' '}
                    <span className="font-semibold text-slate-800">
                      {departmentDisplay}
                    </span>
                    {' · '}
                    <span>{shiftDisplay}</span>
                    {semesterDisplay ? ` · ${semesterDisplay}` : ''} — আজকের ক্লাস, জরুরি নোটিশ ও একাডেমিক সহায়তা এক জায়গায়।
                  </>
                ) : (
                  <>
                    <span className="font-semibold text-slate-800">
                      {departmentDisplay}
                    </span>
                    {' · '}
                    <span>{shiftDisplay}</span>
                    {semesterDisplay ? ` · ${semesterDisplay}` : ''} — today&apos;s classes, urgent notices, and academic resources in one workspace.
                  </>
                )}
              </p>
            </div>
          </div>

          {/* Date & Campus Status Box */}
          <div className="px-4 py-3 rounded-xl bg-slate-50/90 border border-slate-200/80 text-left xl:w-64 shrink-0">
            <p className="text-xs font-semibold text-slate-900 tabular-nums">
              {todayName}, {formattedDate}
            </p>
            <p
              className={`mt-1 text-xs font-medium ${
                campusStatus.isOpenDay ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {campusStatus.label}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
              {campusStatus.detail}
            </p>
          </div>
        </div>

        {/* Hero Action Bar */}
        <div className="mt-5 pt-4 border-t border-slate-200/80 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('assistant')}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-700 text-white text-xs sm:text-sm font-semibold hover:bg-blue-800 hover:shadow-sm transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <MessageSquare className="w-4 h-4" />
            <span>{t('AI অ্যাসিস্ট্যান্ট', 'AI Assistant')}</span>
          </button>

          {(profile.role === 'admin' || profile.role === 'manager') && (
            <button
              type="button"
              onClick={() => onNavigate('admin-panel')}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs sm:text-sm font-semibold hover:bg-slate-50 transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>
                {profile.role === 'admin'
                  ? t('অ্যাডমিন প্যানেল', 'Admin Panel')
                  : t('ম্যানেজার প্যানেল', 'Manager Panel')}
              </span>
            </button>
          )}

          {profile.role === 'teacher' && (
            <button
              type="button"
              onClick={() => onNavigate('teacher-panel')}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs sm:text-sm font-semibold hover:bg-slate-50 transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t('শিক্ষক প্যানেল', 'Faculty Panel')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigate('student-directory')}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs sm:text-sm font-semibold hover:bg-slate-50 transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Users className="w-4 h-4" />
            <span>{t('শিক্ষার্থী ডিরেক্টরি', 'Student Directory')}</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('teacher-directory')}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs sm:text-sm font-semibold hover:bg-slate-50 transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <GraduationCap className="w-4 h-4" />
            <span>{t('শিক্ষক ডিরেক্টরি', 'Faculty Directory')}</span>
          </button>

          {onOpenProfile && (
            <button
              type="button"
              onClick={onOpenProfile}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs sm:text-sm font-semibold hover:bg-slate-50 transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <UserCircle2 className="w-4 h-4 text-blue-700" />
              <span>{t('আমার বায়োডাটা', 'My Bio-Data')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigate('complaint-box')}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50/75 text-emerald-900 text-xs sm:text-sm font-semibold hover:bg-emerald-100/80 transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <MessageSquareWarning className="w-4 h-4 text-emerald-700" />
            <span>{t('অভিযোগ বক্স', 'Complaint Box')}</span>
          </button>
        </div>
      </motion.section>

      {/* Urgent Notice Banner when critical announcements exist */}
      {urgentCount > 0 && topUrgentNotice && (
        <section
          aria-label={t('জরুরি ক্যাম্পাস ঘোষণা', 'Urgent Campus Announcement')}
          className="campus-spotlight-card overflow-hidden rounded-2xl border border-red-200/90 bg-red-50/85 p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 campus-theme-transition"
        >
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-red-100 text-red-700 flex items-center justify-center shrink-0 mt-0.5 relative">
              <AlertTriangle className="w-4 h-4" />
              <span
                data-preserve-surface="true"
                className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-red-600 animate-pulse"
                aria-hidden="true"
              />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-red-800 tabular-nums flex items-center gap-1.5">
                <span
                  data-preserve-surface="true"
                  className="w-1.5 h-1.5 rounded-full bg-red-600 animate-pulse shrink-0"
                  aria-hidden="true"
                />
                <span>
                  {t(
                    `জরুরি ঘোষণা (${urgentCount}টি সক্রিয়)`,
                    `Urgent Campus Notice (${urgentCount} active)`,
                  )}{' '}
                  · {localizeNoticeCategory(topUrgentNotice.category, lang)}
                </span>
              </p>
              <p className="mt-0.5 text-sm font-bold text-slate-900 truncate">
                {topUrgentNotice.title}
              </p>
              {topUrgentNotice.content.trim() && (
                <p className="mt-0.5 text-xs text-slate-700 line-clamp-1">
                  {topUrgentNotice.content}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('notices')}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-700 text-white text-xs font-semibold hover:bg-red-800 transition-colors active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>{t('জরুরি নোটিশ দেখুন', 'Open Notices')}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </section>
      )}

      {/* 2. Quick Campus Actions (4 clear, large clickable cards) */}
      <section aria-labelledby="quick-actions-heading" className="space-y-3.5">
        <div className="flex items-center justify-between gap-4">
          <h2
            id="quick-actions-heading"
            className="text-sm font-semibold text-slate-800"
          >
            {t('দ্রুত ক্যাম্পাস অ্যাকশন', 'Quick Campus Actions')}
          </h2>
          <div className="flex items-center gap-3 text-xs">
            <a
              href={BSPI_INSTITUTE.websiteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-slate-500 hover:text-blue-700 transition-colors whitespace-nowrap"
            >
              <span>{t('BSPI ওয়েবসাইট', 'BSPI Website')}</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href={BSPI_INSTITUTE.btebUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-slate-500 hover:text-blue-700 transition-colors whitespace-nowrap"
            >
              <span>{t('BTEB পোর্টাল', 'BTEB Portal')}</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {quickActions.map((action) => {
            const Icon = action.icon;
            return (
              <button
                key={action.id}
                type="button"
                onClick={() => onNavigate(action.id)}
                className={`campus-spotlight-card overflow-hidden group text-left p-5 rounded-2xl border transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md hover:shadow-blue-950/[0.045] active:scale-[0.98] flex flex-col justify-between gap-4 cursor-pointer ${
                  action.highlight
                    ? 'bg-blue-50/70 border-blue-200/90 hover:border-blue-400/80'
                    : 'bg-white/95 border-slate-200/90 hover:border-blue-300/80'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                      action.highlight
                        ? 'bg-blue-700 text-white'
                        : 'bg-slate-100 text-blue-700 group-hover:bg-blue-50'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-blue-700 group-hover:translate-x-0.5 transition-all shrink-0 mt-1" />
                </div>

                <div>
                  <h3 className="text-base font-bold text-slate-900 group-hover:text-blue-800 transition-colors">
                    {action.title}
                  </h3>
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                    {action.subtitle}
                  </p>
                </div>

                <p className="pt-3 border-t border-slate-200/70 text-xs font-medium text-slate-500 tabular-nums">
                  {action.meta}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Priority Live Updates: Today's Class & Urgent Notices */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 cols: Priority & Recent Notices */}
        <section className="campus-spotlight-card lg:col-span-7 bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-2xl shadow-xs overflow-hidden campus-theme-transition">
          <div className="px-5 sm:px-6 py-4 border-b border-slate-200/80 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {t('সাম্প্রতিক ও জরুরি নোটিশ', 'Recent & Urgent Notices')}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {urgentCount > 0
                  ? t(
                      `${urgentCount}টি জরুরি ঘোষণা সবার আগে দেখানো হচ্ছে`,
                      `Showing ${urgentCount} urgent announcements first`,
                    )
                  : t(
                      'একাডেমিক, পরীক্ষা, ভর্তি ও উপবৃত্তি সংক্রান্ত ঘোষণা',
                      'Academic, exam, admission, and stipend circulars',
                    )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('notices')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{t('সব নোটিশ দেখুন', 'View All Notices')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {summaryError && (
            <div className="mx-5 sm:mx-6 mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              {summaryError}
            </div>
          )}

          {prioritizedNotices.length === 0 ? (
            <div className="p-8 sm:p-10 text-center">
              <p className="text-sm font-semibold text-slate-700">
                {t('এখনো কোনো নোটিশ প্রকাশ করা হয়নি', 'No notices published yet')}
              </p>
              <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
                {profile.role === 'student'
                  ? t(
                      'ক্যাম্পাস বা ডিপার্টমেন্ট থেকে নতুন কোনো ঘোষণা এলে এখানে সবার আগে দেখা যাবে।',
                      'New campus or department announcements will appear here first.',
                    )
                  : t(
                      'শিক্ষার্থীদের জন্য প্রথম বিএসপিআই নোটিশ প্রকাশ করুন।',
                      'Publish the first BSPI notice for students.',
                    )}
              </p>
              {(profile.role === 'teacher' ||
                profile.role === 'manager' ||
                profile.role === 'admin') && (
                <button
                  type="button"
                  onClick={() => onNavigate('notices')}
                  className="mt-4 px-4 py-2 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 transition-colors active:scale-[0.98] cursor-pointer"
                >
                  {t('প্রথম নোটিশ লিখুন', 'Write First Notice')}
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-200/80">
              {prioritizedNotices.map((notice) => {
                const summary = summaries[notice.id];
                const isSummarizing = summarizingId === notice.id;
                const isBookmarked = bookmarkedIds.has(notice.id);
                const categoryLabel = localizeNoticeCategory(notice.category, lang);

                return (
                  <article
                    key={notice.id}
                    className={`p-5 sm:px-6 transition-colors ${
                      notice.is_urgent ? 'bg-red-50/40' : 'hover:bg-slate-50/60'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs text-slate-500 mb-1.5 flex flex-wrap items-center gap-x-2 tabular-nums">
                          {notice.is_urgent && (
                            <>
                              <span className="inline-flex items-center gap-1.5 font-bold text-red-700">
                                <span
                                  data-preserve-surface="true"
                                  className="w-1.5 h-1.5 rounded-full bg-red-600 animate-pulse shrink-0"
                                  aria-hidden="true"
                                />
                                <AlertTriangle className="w-3.5 h-3.5" />
                                {t('জরুরি', 'Urgent')}
                              </span>
                              <span aria-hidden="true">·</span>
                            </>
                          )}
                          <span className="font-semibold text-blue-800">
                            {categoryLabel}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">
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
                              },
                            )}
                          </span>
                        </p>
                        <h3 className="text-sm sm:text-[15px] font-bold text-slate-900 leading-snug">
                          {notice.title}
                        </h3>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void onToggleBookmark(notice)}
                          className={`p-2 rounded-lg border transition-all duration-150 active:scale-95 cursor-pointer ${
                            isBookmarked
                              ? 'border-blue-300 bg-blue-50 text-blue-700'
                              : 'border-slate-200 bg-white text-slate-500 hover:text-blue-700'
                          }`}
                          title={
                            isBookmarked
                              ? t('সংরক্ষণ সরান', 'Remove bookmark')
                              : t('নোটিশ সংরক্ষণ করুন', 'Bookmark notice')
                          }
                          aria-label={
                            isBookmarked
                              ? t('সংরক্ষণ সরান', 'Remove bookmark')
                              : t('নোটিশ সংরক্ষণ করুন', 'Bookmark notice')
                          }
                        >
                          <Bookmark
                            className={`w-3.5 h-3.5 ${isBookmarked ? 'fill-current' : ''}`}
                          />
                        </button>
                        {notice.content.trim().length > 0 && (
                          <button
                            type="button"
                            onClick={() => void handleQuickSummarize(notice)}
                            disabled={isSummarizing}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-blue-50 hover:border-blue-200 hover:text-blue-800 text-xs font-medium text-slate-700 transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                          >
                            <Sparkles className="w-3.5 h-3.5 text-blue-700" />
                            <span>
                              {isSummarizing
                                ? t('তৈরি হচ্ছে...', 'Summarizing...')
                                : summary
                                  ? t('সারাংশ লুকান', 'Hide Summary')
                                  : t('AI সারাংশ', 'AI Summary')}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>

                    {notice.content.trim().length > 0 && (
                      <p className="mt-2 text-sm text-slate-600 line-clamp-2 leading-relaxed">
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
                          className="mt-2.5 block rounded-lg border border-slate-200 bg-slate-50 overflow-hidden hover:border-blue-300 transition-colors cursor-pointer"
                        >
                          <img
                            src={safeImg}
                            alt={notice.title}
                            className="max-h-36 w-auto max-w-full object-contain"
                          />
                        </button>
                      );
                    })()}

                    {summary && (
                      <div className="mt-3.5 pt-3.5 border-t border-slate-200/70 text-xs text-slate-700 space-y-2">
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

        {/* Right 5 cols: Live / Next Class Spotlight + Today's Schedule (first on mobile for students) */}
        <div
          className={`lg:col-span-5 space-y-6 ${
            profile.role === 'student' ? 'order-first lg:order-last' : ''
          }`}
        >
          <section className="campus-spotlight-card bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-2xl shadow-xs overflow-hidden campus-theme-transition">
            <div className="px-5 sm:px-6 py-4 border-b border-slate-200/80 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-slate-900">
                  {t(`আজকের ক্লাস (${todayName})`, `Today's Classes (${todayName})`)}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 truncate">
                  {profile.role === 'admin' || profile.role === 'manager'
                    ? t('সকল BSPI টেকনোলজি', 'All BSPI Technologies')
                    : `${departmentDisplay} · ${shiftDisplay}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('routines')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>{t('সাপ্তাহিক রুটিন', 'Weekly Routine')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {activeOrNextClass && (
              <div
                className={`px-5 sm:px-6 py-4 border-b border-slate-200/80 flex items-center justify-between gap-3 ${
                  activeOrNextClass.status.state === 'live'
                    ? 'bg-emerald-50/75'
                    : 'bg-blue-50/70'
                }`}
              >
                <div className="min-w-0">
                  <p
                    className={`text-xs font-semibold flex items-center gap-1.5 tabular-nums ${
                      activeOrNextClass.status.state === 'live'
                        ? 'text-emerald-800'
                        : 'text-blue-800'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span>{formatRoutineStatus(activeOrNextClass.status, lang)}</span>
                  </p>
                  <p className="text-sm sm:text-[15px] font-bold text-slate-900 truncate mt-1">
                    {activeOrNextClass.slot.subject}
                  </p>
                  <p className="text-xs text-slate-600 truncate mt-0.5 tabular-nums">
                    {activeOrNextClass.slot.teacher_name} ·{' '}
                    {activeOrNextClass.slot.time_slot}
                  </p>
                </div>
                <span className="font-mono text-xs font-semibold text-slate-800 shrink-0">
                  {t('রুম', 'Room')} {activeOrNextClass.slot.room}
                </span>
              </div>
            )}

            {todaysClasses.length === 0 ? (
              <div className="p-7 text-center">
                <p className="text-sm font-semibold text-slate-700">
                  {t(
                    `${todayName}-এ আপনার কোনো ক্লাস নেই`,
                    `No classes scheduled on ${todayName}`,
                  )}
                </p>
                <p className="mt-1.5 text-xs text-slate-500 leading-relaxed">
                  {!campusStatus.isOpenDay
                    ? t(
                        'আজ সাপ্তাহিক ছুটি। রবিবার থেকে বৃহস্পতিবারের ক্লাস রুটিন দেখতে পূর্ণ রুটিনে যান।',
                        'Today is a weekend holiday. Open the full routine to view Sunday–Thursday classes.',
                      )
                    : t(
                        'অন্য শিফট, সেমিস্টার বা সপ্তাহের অন্য দিনের ক্লাস দেখতে রুটিন সেকশন খুলুন।',
                        'Open the routine tab to browse other shifts, semesters, or weekdays.',
                      )}
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('routines')}
                  className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-white text-xs font-semibold text-slate-700 transition-all duration-150 active:scale-[0.98] cursor-pointer"
                >
                  <span>{t('পূর্ণ রুটিন দেখুন', 'View Full Routine')}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-200/80">
                {todaysClasses.slice(0, 5).map(({ slot, status }) => (
                  <div
                    key={slot.id}
                    className="px-5 sm:px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {slot.subject}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5 truncate tabular-nums">
                        {slot.teacher_name} ·{' '}
                        {localizeSemester(slot.semester, lang)}
                        {status.state === 'live' || status.state === 'upcoming'
                          ? ` · ${formatRoutineStatus(status, lang)}`
                          : ''}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-mono font-semibold text-slate-900 tabular-nums">
                        {slot.time_slot}
                      </p>
                      <p className="text-xs font-mono text-slate-500 mt-0.5">
                        {t('রুম', 'Room')} {slot.room}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Secondary Utility Strip: Study PDFs, BTEB Probidhan 2022 & Lost/Found */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => onNavigate('notes')}
              className="campus-spotlight-card overflow-hidden group text-left p-4 rounded-2xl bg-white/95 border border-slate-200/90 hover:border-blue-300/80 hover:shadow-sm transition-all duration-150 active:scale-[0.98] cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500">
                <span>{t('স্টাডি PDF নোটস', 'Study PDF Notes')}</span>
                <FileText className="w-4 h-4 text-blue-700" />
              </div>
              <p className="mt-2 text-xl font-bold text-slate-900 tabular-nums">
                {notes.length}{t('টি ফাইল', ' Files')}
              </p>
              <p className="mt-0.5 text-xs text-slate-500 group-hover:text-blue-700 transition-colors">
                {t('নোট পড়ুন ও AI প্রশ্ন করুন', 'Read notes & ask AI questions')}
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('lost-found')}
              className="campus-spotlight-card overflow-hidden group text-left p-4 rounded-2xl bg-white/95 border border-slate-200/90 hover:border-blue-300/80 hover:shadow-sm transition-all duration-150 active:scale-[0.98] cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500">
                <span>{t('হারানো ও পাওয়া', 'Lost & Found')}</span>
                <PackageSearch className="w-4 h-4 text-blue-700" />
              </div>
              <p className="mt-2 text-xl font-bold text-slate-900 tabular-nums">
                {openLostCount}{t('টি চলমান', ' Active')}
              </p>
              <p className="mt-0.5 text-xs text-slate-500 group-hover:text-blue-700 transition-colors">
                {t(`মোট ${lostFound.length}টি ক্যাম্পাস পোস্ট`, `${lostFound.length} total campus posts`)}
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('directory')}
              className="campus-spotlight-card overflow-hidden group sm:col-span-2 text-left p-4 rounded-2xl bg-blue-50/50 border border-blue-200/80 hover:border-blue-300 hover:bg-blue-50/80 transition-all duration-150 active:scale-[0.98] flex items-center justify-between gap-3 cursor-pointer"
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold text-blue-800 flex items-center gap-1.5">
                  <Library className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('BTEB প্রবিধান ২০২২ বুকলিস্ট ও সিলেবাস', 'BTEB Probidhan 2022 Booklist & Syllabus')}</span>
                </p>
                <p className="mt-1 text-xs text-slate-600 truncate">
                  {departmentDisplay}
                  {semesterDisplay ? ` · ${semesterDisplay}` : ''}
                </p>
              </div>
              <ArrowRight className="w-4 h-4 text-blue-700 group-hover:translate-x-0.5 transition-transform shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('complaint-box')}
              className="campus-spotlight-card overflow-hidden group sm:col-span-2 text-left p-4 rounded-2xl bg-emerald-50/55 border border-emerald-200/80 hover:border-emerald-300 hover:bg-emerald-50/85 transition-all duration-150 active:scale-[0.98] flex items-center justify-between gap-3 cursor-pointer"
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold text-emerald-800 flex items-center gap-1.5">
                  <MessageSquareWarning className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('ডিজিটাল অভিযোগ ও পরামর্শ বক্স', 'Digital Complaint & Suggestion Box')}</span>
                </p>
                <p className="mt-1 text-xs text-slate-600 truncate">
                  {t(
                    'পরিচয় গোপন রেখে সরাসরি অ্যাডমিনকে অভিযোগ বা পরামর্শ পাঠান ও ট্র্যাক করুন',
                    'Submit anonymously to Admins and track status by ID',
                  )}
                </p>
              </div>
              <ArrowRight className="w-4 h-4 text-emerald-700 group-hover:translate-x-0.5 transition-transform shrink-0" />
            </button>
          </div>

          {/* Quick AI Assistant Prompts */}
          <section className="campus-spotlight-card overflow-hidden bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-2xl shadow-xs p-5 space-y-3 campus-theme-transition">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-blue-700 shrink-0" />
                <span>
                  {t('AI সহকারীকে এক ক্লিকে জিজ্ঞাসা করুন', 'Ask AI Assistant in One Click')}
                </span>
              </h2>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              {t(
                'ক্লাস রুটিন, জরুরি নোটিশ বা প্রবিধান ২০২২ বইয়ের তালিকা নিয়ে সরাসরি প্রশ্ন পাঠান।',
                'Send quick questions about class routines, urgent notices, or Probidhan 2022 booklists.',
              )}
            </p>
            <div className="space-y-2 pt-0.5">
              {(lang === 'bn'
                ? [
                    `${profile.department}${profile.shift ? ` (${profile.shift})` : ''}-এ এই সপ্তাহে আমার কী কী ক্লাস আছে?`,
                    `${profile.department}-এর ${semesterDisplay ?? '১ম সেমিস্টার'}-এর প্রবিধান ২০২২ বই ও বিষয় কোড কী কী?`,
                    profile.role === 'teacher'
                      ? 'শিক্ষার্থীদের ল্যাব ও উপস্থিতির জন্য একটি সংক্ষিপ্ত বিএসপিআই নোটিশ লিখে দাও।'
                      : 'সাম্প্রতিক জরুরি, পরীক্ষা ও উপবৃত্তি নোটিশগুলোর মূল পয়েন্ট বলো।',
                  ]
                : [
                    `What classes do I have this week in ${profile.department}${profile.shift ? ` (${profile.shift})` : ''}?`,
                    `What are the Probidhan 2022 books and subject codes for ${semesterDisplay ?? '1st Semester'} in ${profile.department}?`,
                    profile.role === 'teacher'
                      ? 'Draft a concise BSPI circular for students about lab attendance and deadlines.'
                      : 'Summarize the key points from recent urgent, exam, and stipend notices.',
                  ]
              ).map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => onQuickPromptAssistant(prompt)}
                  className="w-full text-left px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/80 hover:bg-blue-50 hover:border-blue-300/80 hover:shadow-xs text-xs font-medium text-slate-700 hover:text-blue-900 transition-all duration-150 active:scale-[0.98] flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="truncate">{prompt}</span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
