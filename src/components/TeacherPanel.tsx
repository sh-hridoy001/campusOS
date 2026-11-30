import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarDays,
  Clock,
  Image as ImageIcon,
  Megaphone,
  Plus,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
} from 'firebase/firestore';
import {
  db,
  formatFirebaseError,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { getRoutineLiveStatus } from '../data/bspi';
import { normalizeBspiDepartmentDisplay } from '../lib/bspiImport';
import { compressNoticeImage } from '../lib/imageUtils';
import {
  NOTICE_CATEGORIES,
  SEMESTERS,
  WEEKDAYS,
  type ActiveTab,
  type CampusFacultyRecord,
  type CampusStudentRecord,
  type ClassRoutine,
  type Notice,
  type NoticeCategory,
  type SemesterType,
  type UserProfile,
} from '../types';
import { AvatarBadge, type SelectedBioTarget } from './BioDataModal';
import { useToast } from './ToastProvider';

interface TeacherPanelProps {
  profile: UserProfile;
  facultyRecord?: CampusFacultyRecord;
  notices: Notice[];
  routines: ClassRoutine[];
  campusStudents: CampusStudentRecord[];
  onNavigate: (tab: ActiveTab) => void;
  onSelectBioTarget?: (target: SelectedBioTarget) => void;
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

const SHIFT_BN: Record<string, string> = {
  '1st Shift': '১ম শিফট',
  '2nd Shift': '২য় শিফট',
  'Both Shifts': 'উভয় শিফট (১ম ও ২য়)',
};

const CATEGORY_BN: Record<NoticeCategory, string> = {
  Academic: 'একাডেমিক',
  Exam: 'পরীক্ষা',
  Admission: 'ভর্তি',
  'Stipend/Upobritti': 'উপবৃত্তি',
  General: 'সাধারণ',
};

export function TeacherPanel({
  profile,
  facultyRecord,
  notices,
  routines,
  campusStudents,
  onNavigate,
  onSelectBioTarget,
}: TeacherPanelProps) {
  const { showToast } = useToast();
  const effectiveShift = facultyRecord?.shift ?? profile.shift;
  const isSingleShiftTeacher =
    effectiveShift === '1st Shift' || effectiveShift === '2nd Shift';
  const [routineScope, setRoutineScope] = useState<'mine' | 'department'>('mine');
  const [studentSearch, setStudentSearch] = useState('');
  const [semesterFilter, setSemesterFilter] = useState<string>('All');
  const [shiftScope, setShiftScope] = useState<'my-shift' | 'all-shifts'>(
    isSingleShiftTeacher ? 'my-shift' : 'all-shifts',
  );

  // Departmental notice composer state
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeContent, setNoticeContent] = useState('');
  const [noticeImageUrl, setNoticeImageUrl] = useState('');
  const [compressingNoticeImage, setCompressingNoticeImage] = useState(false);
  const [noticeCategory, setNoticeCategory] =
    useState<NoticeCategory>('Academic');
  const [noticeUrgent, setNoticeUrgent] = useState(false);
  const [postingNotice, setPostingNotice] = useState(false);
  const [deletingNoticeId, setDeletingNoticeId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const normalizedTeacherDept = normalizeBspiDepartmentDisplay(
    facultyRecord?.department || profile.department,
  );
  const teacherShiftLabel = effectiveShift
    ? (SHIFT_BN[effectiveShift] ?? effectiveShift)
    : 'সকল শিফট';

  const now = useMemo(() => new Date(), []);
  const todayEn = useMemo(
    () =>
      now.toLocaleDateString('en-US', {
        weekday: 'long',
        timeZone: 'Asia/Dhaka',
      }),
    [now],
  );

  // 1. Teacher's schedule & department schedule
  const teacherRoutines = useMemo(() => {
    const teacherNameLower = profile.full_name.trim().toLowerCase();
    const deptLower = normalizedTeacherDept.toLowerCase();

    return routines
      .filter((r) => {
        if (routineScope === 'mine') {
          const nameMatches =
            r.teacher_name.toLowerCase().includes(teacherNameLower) ||
            teacherNameLower.includes(r.teacher_name.trim().toLowerCase());
          if (nameMatches) return true;
          return r.created_by === profile.uid;
        }
        return r.department.toLowerCase() === deptLower;
      })
      .map((slot) => ({
        slot,
        status: getRoutineLiveStatus(slot, now),
      }))
      .sort((a, b) => {
        const orderA = WEEKDAYS.findIndex(
          (w) => w.toLowerCase() === a.slot.day.toLowerCase(),
        );
        const orderB = WEEKDAYS.findIndex(
          (w) => w.toLowerCase() === b.slot.day.toLowerCase(),
        );
        if (orderA !== orderB) return orderA - orderB;
        if (
          a.status.startMinutes !== null &&
          b.status.startMinutes !== null &&
          a.status.startMinutes !== b.status.startMinutes
        ) {
          return a.status.startMinutes - b.status.startMinutes;
        }
        return a.slot.time_slot.localeCompare(b.slot.time_slot);
      });
  }, [routines, routineScope, profile, normalizedTeacherDept, now]);

  const todaysTeacherClassCount = useMemo(
    () =>
      teacherRoutines.filter(
        (entry) => entry.slot.day.toLowerCase() === todayEn.toLowerCase(),
      ).length,
    [teacherRoutines, todayEn],
  );

  // 2. Teacher's Department & Shift Students
  const departmentStudents = useMemo(
    () =>
      campusStudents.filter(
        (s) => s.department.toLowerCase() === normalizedTeacherDept.toLowerCase(),
      ),
    [campusStudents, normalizedTeacherDept],
  );

  const myShiftStudentsCount = useMemo(() => {
    if (!isSingleShiftTeacher) return departmentStudents.length;
    return departmentStudents.filter((s) => s.shift === effectiveShift).length;
  }, [departmentStudents, isSingleShiftTeacher, effectiveShift]);

  const scopedStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return departmentStudents
      .filter((s) => {
        if (
          shiftScope === 'my-shift' &&
          isSingleShiftTeacher &&
          s.shift !== effectiveShift
        ) {
          return false;
        }
        if (semesterFilter !== 'All' && s.semester !== semesterFilter) {
          return false;
        }
        if (!q) return true;
        return (
          s.full_name.toLowerCase().includes(q) ||
          s.roll_number.toLowerCase().includes(q) ||
          (s.batch || s.session || '').toLowerCase().includes(q) ||
          (s.section || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) =>
        a.roll_number.localeCompare(b.roll_number, undefined, { numeric: true }),
      );
  }, [
    departmentStudents,
    shiftScope,
    isSingleShiftTeacher,
    effectiveShift,
    semesterFilter,
    studentSearch,
  ]);

  const semesterBreakdown = useMemo(() => {
    const map = new Map<SemesterType, number>();
    for (const sem of SEMESTERS) map.set(sem, 0);
    for (const s of departmentStudents) {
      if (
        shiftScope === 'my-shift' &&
        isSingleShiftTeacher &&
        s.shift !== effectiveShift
      ) {
        continue;
      }
      map.set(s.semester, (map.get(s.semester) ?? 0) + 1);
    }
    return map;
  }, [departmentStudents, shiftScope, isSingleShiftTeacher, effectiveShift]);

  // 3. Notices authored by this teacher
  const myPostedNotices = useMemo(
    () => notices.filter((n) => n.created_by === profile.uid),
    [notices, profile.uid],
  );

  async function handleTeacherNoticeImage(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setCompressingNoticeImage(true);
    setError(null);
    try {
      const compressed = await compressNoticeImage(file);
      setNoticeImageUrl(compressed);
      showToast({
        type: 'info',
        title: 'নোটিশের ছবি সংযুক্ত হয়েছে',
        description: file.name,
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'ছবিটি প্রসেস করা যায়নি। পরিষ্কার JPG বা PNG ছবি দিন।';
      setError(msg);
      showToast({ type: 'error', title: 'ছবি আপলোড ব্যর্থ', description: msg });
    } finally {
      setCompressingNoticeImage(false);
      e.target.value = '';
    }
  }

  async function handlePublishDepartmentNotice(e: React.FormEvent) {
    e.preventDefault();
    const cleanTitle = noticeTitle.trim().slice(0, 240);
    const cleanContent = noticeContent.trim().slice(0, 10000);
    if (!cleanTitle) return;
    if (!cleanContent && !noticeImageUrl) {
      const msg = 'বিস্তারিত বিবরণ লিখুন অথবা একটি নোটিশের ছবি সংযুক্ত করুন।';
      setError(msg);
      showToast({ type: 'error', title: 'তথ্য অসম্পূর্ণ', description: msg });
      return;
    }

    setPostingNotice(true);
    setError(null);
    try {
      try {
        await addDoc(collection(db, 'notices'), {
          title: cleanTitle,
          content: cleanContent,
          ...(noticeImageUrl ? { image_url: noticeImageUrl } : {}),
          category: noticeCategory,
          is_urgent: noticeUrgent,
          created_by: profile.uid,
          author_name: profile.full_name.slice(0, 120),
          author_role: profile.role,
          author_department: normalizedTeacherDept.slice(0, 100),
          created_at: serverTimestamp(),
        });
      } catch (firestoreErr) {
        handleFirestoreError(firestoreErr, OperationType.CREATE, 'notices');
      }

      showToast({
        type: 'success',
        title: 'ডিপার্টমেন্টাল নোটিশ প্রকাশিত হয়েছে',
        description: cleanTitle,
      });
      setNoticeTitle('');
      setNoticeContent('');
      setNoticeImageUrl('');
      setNoticeCategory('Academic');
      setNoticeUrgent(false);
    } catch (err) {
      const msg = formatFirebaseError(err);
      setError(msg);
      showToast({
        type: 'error',
        title: 'নোটিশ প্রকাশ ব্যর্থ হয়েছে',
        description: msg,
      });
    } finally {
      setPostingNotice(false);
    }
  }

  async function handleDeleteOwnNotice(notice: Notice) {
    setDeletingNoticeId(notice.id);
    setError(null);
    try {
      try {
        await deleteDoc(doc(db, 'notices', notice.id));
      } catch (firestoreErr) {
        handleFirestoreError(
          firestoreErr,
          OperationType.DELETE,
          `notices/${notice.id}`,
        );
      }
      showToast({
        type: 'info',
        title: 'নোটিশ মুছে ফেলা হয়েছে',
        description: notice.title,
      });
    } catch (err) {
      const msg = formatFirebaseError(err);
      setError(msg);
      showToast({ type: 'error', title: 'মুছতে ব্যর্থ হয়েছে', description: msg });
    } finally {
      setDeletingNoticeId(null);
    }
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-slate-200/80">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-slate-500">
            শিক্ষক প্যানেল
            {facultyRecord?.is_guest_teacher ? ' (অতিথি শিক্ষক)' : ''} ·{' '}
            {normalizedTeacherDept} · {teacherShiftLabel}
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            শিক্ষক ওয়ার্কস্পেস — {profile.full_name}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 max-w-2xl">
            আপনার নির্ধারিত ক্লাস শিডিউল, ডিপার্টমেন্টাল নোটিশ প্রকাশ এবং আপনার ডিপার্টমেন্ট ও শিফটের শিক্ষার্থীদের পরিসংখ্যান পরিচালনা করুন।
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('routines')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <CalendarDays className="w-3.5 h-3.5 text-blue-700" />
            <span>পূর্ণ ক্লাস রুটিন</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('student-directory')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Users className="w-3.5 h-3.5 text-blue-700" />
            <span>শিক্ষার্থী ডিরেক্টরি</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl border border-red-200 bg-red-50 text-red-800 text-sm flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Teacher Metrics Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white/95 border border-slate-200/90 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">ডিপার্টমেন্ট শিক্ষার্থী</p>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {departmentStudents.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 truncate">
            {normalizedTeacherDept}
          </p>
        </div>

        <div className="bg-white/95 border border-slate-200/90 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">আমার শিফটের শিক্ষার্থী</p>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {myShiftStudentsCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">{teacherShiftLabel}</p>
        </div>

        <div className="bg-white/95 border border-slate-200/90 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">আজকের নির্ধারিত ক্লাস</p>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {todaysTeacherClassCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {WEEKDAY_BN[todayEn] ?? todayEn}
          </p>
        </div>

        <div className="bg-white/95 border border-slate-200/90 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">আমার প্রকাশিত নোটিশ</p>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {myPostedNotices.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">ডিপার্টমেন্টাল ঘোষণা</p>
        </div>
      </section>

      {/* Main 2-Column Workspace: Schedule + Departmental Notice Composer */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left 6 cols: My Class Schedule */}
        <section className="lg:col-span-6 bg-white/95 border border-slate-200/90 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Clock className="w-4 h-4 text-blue-700 shrink-0" />
                <span>আমার ক্লাস শিডিউল</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                আপনার নাম ও ডিপার্টমেন্ট অনুযায়ী সাপ্তাহিক ক্লাস তালিকা
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
              <button
                type="button"
                onClick={() => setRoutineScope('mine')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  routineScope === 'mine'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                শুধু আমার ক্লাস
              </button>
              <button
                type="button"
                onClick={() => setRoutineScope('department')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  routineScope === 'department'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                পুরো ডিপার্টমেন্ট
              </button>
            </div>
          </div>

          {teacherRoutines.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-semibold text-slate-800">
                {routineScope === 'mine'
                  ? 'আপনার নামে এখনো কোনো ক্লাস রুটিন যুক্ত নেই'
                  : 'এই ডিপার্টমেন্টে এখনো কোনো ক্লাস রুটিন যুক্ত নেই'}
              </p>
              <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                ক্লাস রুটিন সেকশন থেকে নতুন ক্লাস স্লট যোগ করতে পারেন অথবা "পুরো ডিপার্টমেন্ট" ট্যাব দেখুন।
              </p>
              <button
                type="button"
                onClick={() => onNavigate('routines')}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>ক্লাস রুটিন ম্যানেজারে যান</span>
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-200/80 max-h-[460px] overflow-y-auto">
              {teacherRoutines.map(({ slot, status }) => (
                <div
                  key={slot.id}
                  className={`px-5 py-3.5 flex items-center justify-between gap-4 ${
                    status.state === 'live'
                      ? 'bg-emerald-50/70'
                      : status.state === 'upcoming'
                        ? 'bg-blue-50/45'
                        : 'hover:bg-slate-50/70'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-500 tabular-nums">
                      <span className="font-semibold text-slate-800">
                        {WEEKDAY_BN[slot.day] ?? slot.day}
                      </span>{' '}
                      · {SHIFT_BN[slot.shift] ?? slot.shift} ·{' '}
                      {SEMESTER_BN[slot.semester] ?? slot.semester}
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900 truncate">
                      {slot.subject}
                    </p>
                    <p className="text-xs text-slate-500 truncate mt-0.5">
                      শিক্ষক: {slot.teacher_name}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                      {slot.time_slot}
                    </p>
                    <p className="font-mono text-xs text-slate-500 mt-0.5">
                      রুম {slot.room}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Right 6 cols: Departmental Notice Composer & My Notices */}
        <section className="lg:col-span-6 space-y-6">
          <form
            onSubmit={handlePublishDepartmentNotice}
            className="bg-white/95 border border-slate-200/90 rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Megaphone className="w-4 h-4 text-blue-700 shrink-0" />
                  <span>ডিপার্টমেন্টাল নোটিশ পোস্ট করুন</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  বিভাগ: {normalizedTeacherDept}
                </p>
              </div>
            </div>

            <div className="grid sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="teacher-notice-title"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  নোটিশের শিরোনাম
                </label>
                <input
                  id="teacher-notice-title"
                  type="text"
                  required
                  maxLength={240}
                  value={noticeTitle}
                  onChange={(e) => setNoticeTitle(e.target.value)}
                  placeholder="যেমন: ৪র্থ সেমিস্টার ল্যাব রিপোর্ট জমা সংক্রান্ত বিজ্ঞপ্তি"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                />
              </div>

              <div>
                <label
                  htmlFor="teacher-notice-cat"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  ধরন
                </label>
                <select
                  id="teacher-notice-cat"
                  value={noticeCategory}
                  onChange={(e) =>
                    setNoticeCategory(e.target.value as NoticeCategory)
                  }
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                >
                  {NOTICE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {CATEGORY_BN[c] ?? c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="teacher-notice-body"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                বিস্তারিত বিবরণ{' '}
                <span className="font-normal text-slate-500">
                  (লিখে দিতে পারেন অথবা নিচে ছবি যুক্ত করতে পারেন)
                </span>
              </label>
              <textarea
                id="teacher-notice-body"
                rows={4}
                maxLength={10000}
                value={noticeContent}
                onChange={(e) => setNoticeContent(e.target.value)}
                placeholder="নির্দিষ্ট সেমিস্টার, শিফট, তারিখ ও প্রয়োজনীয় নির্দেশনা লিখুন..."
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
              />
            </div>

            <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/70 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-blue-700 shrink-0" />
                <span className="text-xs font-medium text-slate-700">
                  {noticeImageUrl
                    ? 'নোটিশের ছবি সংযুক্ত রয়েছে'
                    : 'নোটিশের ছবি শেয়ার করতে চাইলে যুক্ত করুন (ঐচ্ছিক)'}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-blue-700" />
                  <span>
                    {compressingNoticeImage
                      ? 'প্রসেস হচ্ছে...'
                      : noticeImageUrl
                        ? 'ছবি বদলান'
                        : 'ছবি দিন'}
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => void handleTeacherNoticeImage(e)}
                    disabled={compressingNoticeImage || postingNotice}
                    className="sr-only"
                  />
                </label>
                {noticeImageUrl && (
                  <button
                    type="button"
                    onClick={() => setNoticeImageUrl('')}
                    className="p-1.5 rounded-lg border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 cursor-pointer"
                    aria-label="ছবি সরান"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {noticeImageUrl && (
              <img
                src={noticeImageUrl}
                alt="নোটিশ ছবির প্রিভিউ"
                className="max-h-48 w-auto rounded-lg border border-slate-200 bg-slate-50 object-contain"
              />
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={noticeUrgent}
                  onChange={(e) => setNoticeUrgent(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-red-600"
                />
                <span>জরুরি নোটিশ হিসেবে হাইলাইট করুন</span>
              </label>

              <button
                type="submit"
                disabled={postingNotice || compressingNoticeImage}
                className="px-4 py-2 rounded-lg bg-blue-700 text-white text-xs sm:text-sm font-semibold hover:bg-blue-800 disabled:opacity-50 active:scale-[0.98] transition-all cursor-pointer"
              >
                {postingNotice ? 'প্রকাশ হচ্ছে...' : 'নোটিশ প্রকাশ করুন'}
              </button>
            </div>
          </form>

          {myPostedNotices.length > 0 && (
            <div className="bg-white/95 border border-slate-200/90 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200/80 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">
                  আমার প্রকাশিত সাম্প্রতিক নোটিশ ({myPostedNotices.length})
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('notices')}
                  className="text-xs font-semibold text-blue-700 hover:text-blue-800 cursor-pointer"
                >
                  সব দেখুন
                </button>
              </div>
              <div className="divide-y divide-slate-200/80 max-h-60 overflow-y-auto">
                {myPostedNotices.slice(0, 5).map((n) => (
                  <div
                    key={n.id}
                    className="px-5 py-3 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs text-slate-500">
                        {CATEGORY_BN[n.category] ?? n.category}
                        {n.is_urgent ? ' · জরুরি' : ''}
                      </p>
                      <p className="text-sm font-semibold text-slate-900 truncate mt-0.5">
                        {n.title}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteOwnNotice(n)}
                      disabled={deletingNoticeId === n.id}
                      className="p-1.5 rounded-lg border border-slate-200 text-slate-400 hover:text-red-700 hover:border-red-200 hover:bg-red-50 shrink-0 cursor-pointer disabled:opacity-50"
                      aria-label="নোটিশ মুছুন"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Section 3: My Department & Shift Students Stats + Roster */}
      <section className="bg-white/95 border border-slate-200/90 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200/80 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {normalizedTeacherDept} — শিক্ষার্থী পরিসংখ্যান ও তালিকা
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                আপনার ডিপার্টমেন্ট ও শিফটের সেমিস্টারভিত্তিক শিক্ষার্থী সংখ্যা ও রোল তালিকা
              </p>
            </div>

            {isSingleShiftTeacher && (
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
                <button
                  type="button"
                  onClick={() => setShiftScope('my-shift')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    shiftScope === 'my-shift'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  শুধু {teacherShiftLabel}
                </button>
                <button
                  type="button"
                  onClick={() => setShiftScope('all-shifts')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    shiftScope === 'all-shifts'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  উভয় শিফট
                </button>
              </div>
            )}
          </div>

          {/* Semester Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
            {SEMESTERS.map((sem) => {
              const count = semesterBreakdown.get(sem) ?? 0;
              const active = semesterFilter === sem;
              return (
                <button
                  key={sem}
                  type="button"
                  onClick={() =>
                    setSemesterFilter((curr) => (curr === sem ? 'All' : sem))
                  }
                  className={`px-2.5 py-2 rounded-lg border text-left transition-colors cursor-pointer tabular-nums ${
                    active
                      ? 'border-blue-500 bg-blue-50/80 text-blue-900'
                      : 'border-slate-200/80 bg-slate-50/70 text-slate-700 hover:bg-white'
                  }`}
                >
                  <p className="text-[11px] font-medium truncate">
                    {SEMESTER_BN[sem]}
                  </p>
                  <p className="text-sm font-bold text-slate-900 mt-0.5">
                    {count} জন
                  </p>
                </button>
              );
            })}
          </div>

          {/* Search & Semester Select */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="relative flex-1 sm:max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder="রোল, নাম বা ব্যাচ খুঁজুন..."
                className="w-full pl-8 pr-8 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
              />
              {studentSearch && (
                <button
                  type="button"
                  onClick={() => setStudentSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                  aria-label="সার্চ মুছুন"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <select
              aria-label="সেমিস্টার ফিল্টার"
              value={semesterFilter}
              onChange={(e) => setSemesterFilter(e.target.value)}
              className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700 sm:w-52"
            >
              <option value="All">সকল সেমিস্টার</option>
              {SEMESTERS.map((sem) => (
                <option key={sem} value={sem}>
                  {SEMESTER_BN[sem]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {scopedStudents.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-semibold text-slate-800">
              এই বিভাগ ও শিফটে এখনো কোনো শিক্ষার্থীর ডাটা পাওয়া যায়নি
            </p>
            <p className="mt-1 text-xs text-slate-500">
              অ্যাডমিন প্যানেল থেকে শিক্ষার্থীদের CSV/Excel/JSON তালিকা ইম্পোর্ট করলে এখানে স্বয়ংক্রিয়ভাবে দেখাবে।
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/90 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">রোল নম্বর</th>
                  <th className="py-3 px-4">শিক্ষার্থীর নাম</th>
                  <th className="py-3 px-4">ব্যাচ ও সেকশন</th>
                  <th className="py-3 px-4">শিফট ও সেমিস্টার</th>
                  <th className="py-3 px-4 text-right">বায়োডাটা</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 text-sm">
                {scopedStudents.slice(0, 150).map((student) => (
                  <tr
                    key={student.id}
                    onClick={() =>
                      onSelectBioTarget?.({ kind: 'student', record: student })
                    }
                    className="hover:bg-slate-50/70 cursor-pointer"
                  >
                    <td className="py-2.5 px-4 font-mono text-xs font-semibold text-blue-800 tabular-nums whitespace-nowrap">
                      {student.roll_number}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">
                      <div className="flex items-center gap-2.5">
                        <AvatarBadge
                          name={student.full_name}
                          photoUrl={student.photo_url}
                          size="sm"
                        />
                        <span className="truncate">{student.full_name}</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {student.batch || student.session || '—'}
                      {student.section ? ` · সেকশন ${student.section}` : ''}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap tabular-nums">
                      {SHIFT_BN[student.shift] ?? student.shift} ·{' '}
                      {SEMESTER_BN[student.semester] ?? student.semester}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectBioTarget?.({
                            kind: 'student',
                            record: student,
                          });
                        }}
                        className="text-xs font-semibold text-blue-700 hover:text-blue-800 cursor-pointer"
                      >
                        দেখুন
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
