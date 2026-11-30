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
  NoticeCategory,
  NoticeSummary,
  SemesterType,
  StudyNoteMeta,
  UserProfile,
} from '../types';
import { summarizeNoticeWithAI } from '../lib/api';
import { isSafeNoticeImageSrc } from '../lib/imageUtils';
import { useToast } from './ToastProvider';

interface OverviewPanelProps {
  profile: UserProfile;
  accessToken: string;
  notices: Notice[];
  routines: ClassRoutine[];
  notes: StudyNoteMeta[];
  lostFound: LostFoundReport[];
  campusStudents: CampusStudentRecord[];
  campusFaculty: CampusFacultyRecord[];
  directoryProfiles: UserProfile[];
  onNavigate: (tab: ActiveTab) => void;
  onQuickPromptAssistant: (prompt: string) => void;
  onToggleBookmark: (notice: Notice) => Promise<void>;
  onOpenProfile?: () => void;
}

const WEEKDAY_BN: Record<string, string> = {
  Sunday: 'রবিবার',
  Monday: 'সোমবার',
  Tuesday: 'মঙ্গলবার',
  Wednesday: 'বুধবার',
  Thursday: 'বৃহস্পতিবার',
  Friday: 'শুক্রবার',
  Saturday: 'শনিবার',
};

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

const CATEGORY_BN: Record<NoticeCategory, string> = {
  Academic: 'একাডেমিক',
  Exam: 'পরীক্ষা',
  Admission: 'ভর্তি',
  'Stipend/Upobritti': 'উপবৃত্তি',
  General: 'সাধারণ',
};

const SHIFT_BN: Record<string, string> = {
  '1st Shift': '১ম শিফট',
  '2nd Shift': '২য় শিফট',
  'Both Shifts': 'উভয় শিফট (১ম ও ২য়)',
};

function formatBanglaDate(date: Date): string {
  try {
    return new Intl.DateTimeFormat('bn-BD', {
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

function getCampusStatusBn(date: Date, todayEn: string): {
  label: string;
  detail: string;
  isOpenDay: boolean;
} {
  if (todayEn === 'Friday' || todayEn === 'Saturday') {
    return {
      label: 'সাপ্তাহিক ছুটি',
      detail: 'শুক্র ও শনিবার ক্যাম্পাস অফিস ও নিয়মিত ক্লাস বন্ধ থাকে',
      isOpenDay: false,
    };
  }

  const dhakaNow = new Date(
    date.toLocaleString('en-US', { timeZone: 'Asia/Dhaka' }),
  );
  const mins = dhakaNow.getHours() * 60 + dhakaNow.getMinutes();
  const isOfficeHours = mins >= 8 * 60 && mins <= 17 * 60;

  return {
    label: isOfficeHours ? 'ক্যাম্পাস ও ক্লাস চলমান' : 'ক্যাম্পাস খোলা দিন',
    detail: 'অফিস সময়: সকাল ০৮:০০ – বিকাল ০৫:০০',
    isOpenDay: true,
  };
}

function formatRoutineStatusBn(
  status: ReturnType<typeof getRoutineLiveStatus>,
): string {
  if (status.state === 'live') {
    const mins = status.label.match(/(\d+)m/)?.[1];
    return mins ? `এখন চলছে · ${mins} মি. বাকি` : 'এখন চলছে';
  }
  if (status.state === 'upcoming' && status.minutesUntil !== undefined) {
    const hrs = Math.floor(status.minutesUntil / 60);
    const mins = status.minutesUntil % 60;
    return hrs > 0
      ? `${hrs} ঘণ্টা ${mins} মি. পর শুরু`
      : `${mins} মিনিট পর শুরু`;
  }
  if (status.state === 'completed') {
    return 'আজকের ক্লাস শেষ';
  }
  return WEEKDAY_BN[status.label] ?? status.label;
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
  directoryProfiles,
  onNavigate,
  onQuickPromptAssistant,
  onToggleBookmark,
  onOpenProfile,
}: OverviewPanelProps) {
  const { showToast } = useToast();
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
  const todayNameBn = WEEKDAY_BN[todayNameEn] ?? todayNameEn;
  const formattedDateBn = useMemo(() => formatBanglaDate(now), [now]);
  const campusStatus = useMemo(
    () => getCampusStatusBn(now, todayNameEn),
    [now, todayNameEn],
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
      );
      setSummaries((prev) => ({ ...prev, [notice.id]: result }));
      showToast({
        type: 'success',
        title: 'AI সারাংশ তৈরি হয়েছে',
        description: notice.title,
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'নোটিশের সারাংশ তৈরি করা যায়নি।';
      setSummaryError(msg);
      showToast({
        type: 'error',
        title: 'সারাংশ তৈরি ব্যর্থ হয়েছে',
        description: msg,
      });
    } finally {
      setSummarizingId(null);
    }
  }

  const shiftDisplayBn = profile.shift
    ? (SHIFT_BN[profile.shift] ?? profile.shift)
    : 'সকল শিফট';
  const semesterDisplayBn = profile.semester
    ? (SEMESTER_BN[profile.semester] ?? profile.semester)
    : null;
  const roleLabelBn =
    profile.role === 'admin'
      ? 'অ্যাডমিন'
      : profile.role === 'manager'
        ? 'ম্যানেজার'
        : profile.role === 'teacher'
          ? 'শিক্ষক'
          : 'শিক্ষার্থী';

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
                ? 'অ্যাডমিন ও ডাটা ইম্পোর্ট'
                : 'ম্যানেজার কন্ট্রোল প্যানেল',
            subtitle:
              profile.role === 'admin'
                ? 'ক্যাম্পাস অবজারভেশন, CSV/Excel/JSON ইম্পোর্ট ও রোল কন্ট্রোল'
                : 'শিক্ষার্থী ও শিক্ষক ডেটা, নোটিশ-রুটিন এবং বাল্ক ইম্পোর্ট',
            meta: `${campusStudents.length} শিক্ষার্থী · ${campusFaculty.length} শিক্ষক`,
            icon: Users,
            highlight: true,
          },
        ]
      : profile.role === 'teacher'
        ? [
            {
              id: 'teacher-panel' as ActiveTab,
              title: 'শিক্ষক প্যানেল',
              subtitle: 'আমার ক্লাস শিডিউল, ডিপার্টমেন্টাল নোটিশ ও শিক্ষার্থী তালিকা',
              meta: `${profile.department}`,
              icon: GraduationCap,
              highlight: true,
            },
          ]
        : [
            {
              id: 'routines' as ActiveTab,
              title: 'ক্লাস রুটিন',
              subtitle: 'আজকের ও পুরো সপ্তাহের ক্লাস ও রুম নম্বর দেখুন',
              meta: `${todaysClasses.length}টি ক্লাস আজ · ${shiftDisplayBn}`,
              icon: Calendar,
            },
          ]),
    {
      id: 'student-directory',
      title: 'শিক্ষার্থী ডিরেক্টরি',
      subtitle: '৬টি টেকনোলজি, সেমিস্টার, শিফট, ব্যাচ ও রোল ভিত্তিক তালিকা',
      meta: `${campusStudents.length} শিক্ষার্থী · ${campusFaculty.length} শিক্ষক`,
      icon: Users,
    },
    {
      id: 'directory',
      title: 'বুকলিস্ট ও BTEB হাব',
      subtitle: 'প্রবিধান ২০২২ বইয়ের তালিকা, বিষয় কোড ও ডিপার্টমেন্ট তথ্য',
      meta: 'BSPI-এর ৬টি টেকনোলজি',
      icon: Library,
    },
    {
      id: 'assistant',
      title: 'AI অ্যাসিস্ট্যান্ট',
      subtitle: 'রুটিন, নোটিশ ও পড়াশোনা নিয়ে বাংলায় তাৎক্ষণিক প্রশ্ন করুন',
      meta: 'বাংলা ও Banglish সাপোর্টেড',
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
        className="bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-2xl shadow-xs p-5 sm:p-7"
      >
        <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-5">
          <div className="space-y-2.5 min-w-0 flex-1">
            <p className="text-xs font-medium text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-semibold text-blue-800">
                {BSPI_INSTITUTE.fullNameBn}
              </span>
              <span aria-hidden="true">·</span>
              <span>{roleLabelBn}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">কোড {BSPI_INSTITUTE.instituteCode}</span>
            </p>

            <div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance leading-tight">
                স্বাগতম, {profile.full_name}
              </h1>
              <p className="mt-2 text-sm sm:text-[15px] text-slate-600 leading-relaxed max-w-2xl">
                আপনার{' '}
                <span className="font-semibold text-slate-800">
                  {profile.department}
                </span>
                {' · '}
                <span>{shiftDisplayBn}</span>
                {semesterDisplayBn ? ` · ${semesterDisplayBn}` : ''} — আজকের ক্লাস, জরুরি নোটিশ ও একাডেমিক সহায়তা এক জায়গায়।
              </p>
            </div>
          </div>

          {/* Date & Campus Status Box */}
          <div className="px-4 py-3 rounded-xl bg-slate-50/90 border border-slate-200/80 text-left xl:w-64 shrink-0">
            <p className="text-xs font-semibold text-slate-900 tabular-nums">
              {todayNameBn}, {formattedDateBn}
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
            <span>AI অ্যাসিস্ট্যান্ট</span>
          </button>

          {(profile.role === 'admin' || profile.role === 'manager') && (
            <button
              type="button"
              onClick={() => onNavigate('admin-panel')}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs sm:text-sm font-semibold hover:bg-slate-50 transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>
                {profile.role === 'admin' ? 'অ্যাডমিন প্যানেল' : 'ম্যানেজার প্যানেল'}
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
              <span>শিক্ষক প্যানেল</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigate('student-directory')}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs sm:text-sm font-semibold hover:bg-slate-50 transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Users className="w-4 h-4" />
            <span>শিক্ষার্থী ডিরেক্টরি</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('teacher-directory')}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs sm:text-sm font-semibold hover:bg-slate-50 transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <GraduationCap className="w-4 h-4" />
            <span>শিক্ষক ডিরেক্টরি</span>
          </button>

          {onOpenProfile && (
            <button
              type="button"
              onClick={onOpenProfile}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs sm:text-sm font-semibold hover:bg-slate-50 transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <UserCircle2 className="w-4 h-4 text-blue-700" />
              <span>আমার বায়োডাটা</span>
            </button>
          )}
        </div>
      </motion.section>

      {/* 2. Quick Campus Actions (4 clear, large clickable cards) */}
      <section aria-labelledby="quick-actions-heading" className="space-y-3.5">
        <div className="flex items-center justify-between gap-4">
          <h2
            id="quick-actions-heading"
            className="text-sm font-semibold text-slate-800"
          >
            দ্রুত ক্যাম্পাস অ্যাকশন
          </h2>
          <div className="flex items-center gap-3 text-xs">
            <a
              href={BSPI_INSTITUTE.websiteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-slate-500 hover:text-blue-700 transition-colors whitespace-nowrap"
            >
              <span>BSPI ওয়েবসাইট</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href={BSPI_INSTITUTE.btebUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-slate-500 hover:text-blue-700 transition-colors whitespace-nowrap"
            >
              <span>BTEB পোর্টাল</span>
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
                className={`group text-left p-5 rounded-2xl border transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md hover:shadow-blue-950/[0.045] active:scale-[0.98] flex flex-col justify-between gap-4 cursor-pointer ${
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
        <section className="lg:col-span-7 bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-2xl shadow-xs overflow-hidden">
          <div className="px-5 sm:px-6 py-4 border-b border-slate-200/80 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                সাম্প্রতিক ও জরুরি নোটিশ
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {urgentCount > 0
                  ? `${urgentCount}টি জরুরি ঘোষণা সবার আগে দেখানো হচ্ছে`
                  : 'একাডেমিক, পরীক্ষা, ভর্তি ও উপবৃত্তি সংক্রান্ত ঘোষণা'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('notices')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>সব নোটিশ দেখুন</span>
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
                এখনো কোনো নোটিশ প্রকাশ করা হয়নি
              </p>
              <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
                {profile.role === 'student'
                  ? 'ক্যাম্পাস বা ডিপার্টমেন্ট থেকে নতুন কোনো ঘোষণা এলে এখানে সবার আগে দেখা যাবে।'
                  : 'শিক্ষার্থীদের জন্য প্রথম বিএসপিআই নোটিশ প্রকাশ করুন।'}
              </p>
              {(profile.role === 'teacher' ||
                profile.role === 'manager' ||
                profile.role === 'admin') && (
                <button
                  type="button"
                  onClick={() => onNavigate('notices')}
                  className="mt-4 px-4 py-2 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 transition-colors active:scale-[0.98] cursor-pointer"
                >
                  প্রথম নোটিশ লিখুন
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-200/80">
              {prioritizedNotices.map((notice) => {
                const summary = summaries[notice.id];
                const isSummarizing = summarizingId === notice.id;
                const isBookmarked = bookmarkedIds.has(notice.id);
                const categoryBn =
                  CATEGORY_BN[notice.category] ?? notice.category;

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
                              <span className="inline-flex items-center gap-1 font-bold text-red-700">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                জরুরি
                              </span>
                              <span aria-hidden="true">·</span>
                            </>
                          )}
                          <span className="font-semibold text-blue-800">
                            {categoryBn}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">
                            {notice.author_department || 'ক্যাম্পাস প্রশাসন'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {new Date(notice.created_at).toLocaleDateString(
                              'bn-BD',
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
                              ? 'সংরক্ষণ সরান'
                              : 'নোটিশ সংরক্ষণ করুন'
                          }
                          aria-label={
                            isBookmarked
                              ? 'সংরক্ষণ সরান'
                              : 'নোটিশ সংরক্ষণ করুন'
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
                                ? 'তৈরি হচ্ছে...'
                                : summary
                                  ? 'সারাংশ লুকান'
                                  : 'AI সারাংশ'}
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

        {/* Right 5 cols: Live / Next Class Spotlight + Today's Schedule */}
        <div className="lg:col-span-5 space-y-6">
          <section className="bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-2xl shadow-xs overflow-hidden">
            <div className="px-5 sm:px-6 py-4 border-b border-slate-200/80 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-slate-900">
                  আজকের ক্লাস ({todayNameBn})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 truncate">
                  {profile.role === 'admin' || profile.role === 'manager'
                    ? 'সকল BSPI টেকনোলজি'
                    : `${profile.department} · ${shiftDisplayBn}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('routines')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>সাপ্তাহিক রুটিন</span>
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
                    <span>{formatRoutineStatusBn(activeOrNextClass.status)}</span>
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
                  রুম {activeOrNextClass.slot.room}
                </span>
              </div>
            )}

            {todaysClasses.length === 0 ? (
              <div className="p-7 text-center">
                <p className="text-sm font-semibold text-slate-700">
                  {todayNameBn}-এ আপনার কোনো ক্লাস নেই
                </p>
                <p className="mt-1.5 text-xs text-slate-500 leading-relaxed">
                  {!campusStatus.isOpenDay
                    ? 'আজ সাপ্তাহিক ছুটি। রবিবার থেকে বৃহস্পতিবারের ক্লাস রুটিন দেখতে পূর্ণ রুটিনে যান।'
                    : 'অন্য শিফট, সেমিস্টার বা সপ্তাহের অন্য দিনের ক্লাস দেখতে রুটিন সেকশন খুলুন।'}
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('routines')}
                  className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-white text-xs font-semibold text-slate-700 transition-all duration-150 active:scale-[0.98] cursor-pointer"
                >
                  <span>পূর্ণ রুটিন দেখুন</span>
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
                        {SEMESTER_BN[slot.semester] ?? slot.semester}
                        {status.state === 'live' || status.state === 'upcoming'
                          ? ` · ${formatRoutineStatusBn(status)}`
                          : ''}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-mono font-semibold text-slate-900 tabular-nums">
                        {slot.time_slot}
                      </p>
                      <p className="text-xs font-mono text-slate-500 mt-0.5">
                        রুম {slot.room}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Secondary Utility Strip: Study PDFs & Lost/Found */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => onNavigate('notes')}
              className="group text-left p-4 rounded-2xl bg-white/95 border border-slate-200/90 hover:border-blue-300/80 hover:shadow-sm transition-all duration-150 active:scale-[0.98] cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500">
                <span>স্টাডি PDF নোটস</span>
                <FileText className="w-4 h-4 text-blue-700" />
              </div>
              <p className="mt-2 text-xl font-bold text-slate-900 tabular-nums">
                {notes.length}টি ফাইল
              </p>
              <p className="mt-0.5 text-xs text-slate-500 group-hover:text-blue-700 transition-colors">
                নোট পড়ুন ও AI প্রশ্ন করুন
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('lost-found')}
              className="group text-left p-4 rounded-2xl bg-white/95 border border-slate-200/90 hover:border-blue-300/80 hover:shadow-sm transition-all duration-150 active:scale-[0.98] cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500">
                <span>হারানো ও পাওয়া</span>
                <PackageSearch className="w-4 h-4 text-blue-700" />
              </div>
              <p className="mt-2 text-xl font-bold text-slate-900 tabular-nums">
                {openLostCount}টি চলমান
              </p>
              <p className="mt-0.5 text-xs text-slate-500 group-hover:text-blue-700 transition-colors">
                মোট {lostFound.length}টি ক্যাম্পাস পোস্ট
              </p>
            </button>
          </div>

          {/* Quick AI Assistant Prompts */}
          <section className="bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-2xl shadow-xs p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-blue-700 shrink-0" />
                <span>AI সহকারীকে এক ক্লিকে জিজ্ঞাসা করুন</span>
              </h2>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              ক্লাস রুটিন, জরুরি নোটিশ বা প্রবিধান ২০২২ বইয়ের তালিকা নিয়ে সরাসরি প্রশ্ন পাঠান।
            </p>
            <div className="space-y-2 pt-0.5">
              {[
                `${profile.department}${profile.shift ? ` (${profile.shift})` : ''}-এ এই সপ্তাহে আমার কী কী ক্লাস আছে?`,
                `${profile.department}-এর ${semesterDisplayBn ?? '১ম সেমিস্টার'}-এর প্রবিধান ২০২২ বই ও বিষয় কোড কী কী?`,
                profile.role === 'teacher'
                  ? 'শিক্ষার্থীদের ল্যাব ও উপস্থিতির জন্য একটি সংক্ষিপ্ত বিএসপিআই নোটিশ লিখে দাও।'
                  : 'সাম্প্রতিক জরুরি, পরীক্ষা ও উপবৃত্তি নোটিশগুলোর মূল পয়েন্ট বলো।',
              ].map((prompt) => (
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

          {/* Admin-only Directory Snapshot */}
          {profile.role === 'admin' && directoryProfiles.length > 0 && (
            <section className="bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-2xl shadow-xs overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200/80 flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Users className="w-4 h-4 text-blue-700 shrink-0" />
                  <span>নিবন্ধিত BSPI সদস্যবৃন্দ</span>
                </h2>
                <span className="text-xs font-mono text-slate-500 tabular-nums">
                  {directoryProfiles.length} জন
                </span>
              </div>
              <div className="divide-y divide-slate-200/80 max-h-56 overflow-y-auto">
                {directoryProfiles.slice(0, 8).map((member) => (
                  <div
                    key={member.uid}
                    className="px-5 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <span className="font-medium text-slate-800 truncate">
                      {member.full_name}
                    </span>
                    <span className="text-slate-500 shrink-0 truncate max-w-[55%]">
                      {member.role} · {member.department}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
