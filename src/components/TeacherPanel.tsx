import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CalendarDays,
  Clock,
  FileText,
  GraduationCap,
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
import { uploadStudyNote } from '../lib/api';
import { getRoutineLiveStatus } from '../data/bspi';
import { normalizeBspiDepartmentDisplay } from '../lib/bspiImport';
import { compressNoticeImage } from '../lib/imageUtils';
import {
  FACULTY_SHIFTS,
  NOTICE_CATEGORIES,
  SEMESTERS,
  WEEKDAYS,
  type ActiveTab,
  type CampusFacultyRecord,
  type CampusStudentRecord,
  type ClassRoutine,
  type FacultyShiftType,
  type Notice,
  type NoticeCategory,
  type SemesterType,
  type UserProfile,
} from '../types';
import { AvatarBadge, type SelectedBioTarget } from './BioDataModal';
import { useToast } from './ToastProvider';
import {
  localizeDepartment,
  localizeNoticeCategory,
  localizeSemester,
  localizeShift,
  localizeWeekday,
  useLanguage,
} from '../lib/i18n';

interface TeacherPanelProps {
  profile: UserProfile;
  accessToken?: string;
  facultyRecord?: CampusFacultyRecord;
  notices: Notice[];
  routines: ClassRoutine[];
  campusStudents: CampusStudentRecord[];
  campusFacultyCount?: number;
  onNavigate: (tab: ActiveTab) => void;
  onSelectBioTarget?: (target: SelectedBioTarget) => void;
  onRefreshNotes?: () => Promise<void>;
}

function fileToBase64(file: File, errorMsg: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error(errorMsg));
    reader.readAsDataURL(file);
  });
}

export function TeacherPanel({
  profile,
  accessToken,
  facultyRecord,
  notices,
  routines,
  campusStudents,
  campusFacultyCount,
  onNavigate,
  onSelectBioTarget,
  onRefreshNotes,
}: TeacherPanelProps) {
  const { showToast } = useToast();
  const { lang, t } = useLanguage();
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
  const [noticeTargetShift, setNoticeTargetShift] = useState<'All' | FacultyShiftType>('All');
  const [noticeTargetSemester, setNoticeTargetSemester] = useState<'All' | SemesterType>('All');
  const [noticeUrgent, setNoticeUrgent] = useState(false);
  const [postingNotice, setPostingNotice] = useState(false);
  const [deletingNoticeId, setDeletingNoticeId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Quick academic resource (Study PDF/Note) uploader state
  const [resourceTitle, setResourceTitle] = useState('');
  const [resourceSubject, setResourceSubject] = useState('');
  const [resourceFile, setResourceFile] = useState<File | null>(null);
  const [uploadingResource, setUploadingResource] = useState(false);

  const normalizedTeacherDept = normalizeBspiDepartmentDisplay(
    facultyRecord?.department || profile.department,
  );
  const teacherShiftLabel = effectiveShift
    ? localizeShift(effectiveShift, lang)
    : t('সকল শিফট', 'All Shifts');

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
        title: t('নোটিশের ছবি সংযুক্ত হয়েছে', 'Notice image attached'),
        description: file.name,
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : t(
              'ছবিটি প্রসেস করা যায়নি। পরিষ্কার JPG বা PNG ছবি দিন।',
              'Could not process image. Upload a clear JPG or PNG.',
            );
      setError(msg);
      showToast({
        type: 'error',
        title: t('ছবি আপলোড ব্যর্থ', 'Image upload failed'),
        description: msg,
      });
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
      const msg = t(
        'বিস্তারিত বিবরণ লিখুন অথবা একটি নোটিশের ছবি সংযুক্ত করুন।',
        'Write notice details or attach a notice image.',
      );
      setError(msg);
      showToast({
        type: 'error',
        title: t('তথ্য অসম্পূর্ণ', 'Incomplete notice'),
        description: msg,
      });
      return;
    }

    const targetTags: string[] = [];
    if (noticeTargetShift !== 'All') {
      targetTags.push(localizeShift(noticeTargetShift, lang));
    }
    if (noticeTargetSemester !== 'All') {
      targetTags.push(localizeSemester(noticeTargetSemester, lang));
    }
    const targetPrefix =
      targetTags.length > 0
        ? `[${t('প্রাপক', 'Target')}: ${localizeDepartment(normalizedTeacherDept, lang)} · ${targetTags.join(' · ')}]\n\n`
        : '';
    const finalNoticeContent = `${targetPrefix}${cleanContent}`.trim().slice(0, 10000);

    setPostingNotice(true);
    setError(null);
    try {
      try {
        await addDoc(collection(db, 'notices'), {
          title: cleanTitle,
          content: finalNoticeContent,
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
        title: t('ডিপার্টমেন্টাল নোটিশ প্রকাশিত হয়েছে', 'Department notice published'),
        description: cleanTitle,
      });
      setNoticeTitle('');
      setNoticeContent('');
      setNoticeImageUrl('');
      setNoticeCategory('Academic');
      setNoticeTargetShift('All');
      setNoticeTargetSemester('All');
      setNoticeUrgent(false);
    } catch (err) {
      const msg = formatFirebaseError(err);
      setError(msg);
      showToast({
        type: 'error',
        title: t('নোটিশ প্রকাশ ব্যর্থ হয়েছে', 'Publish notice failed'),
        description: msg,
      });
    } finally {
      setPostingNotice(false);
    }
  }

  async function handleQuickUploadResource(e: React.FormEvent) {
    e.preventDefault();
    if (!accessToken || !resourceFile || !resourceTitle.trim()) return;
    if (resourceFile.size > 15 * 1024 * 1024) {
      const msg = t(
        'ফাইলের সাইজ ১৫ MB বা তার কম হতে হবে।',
        'File must be 15 MB or smaller.',
      );
      setError(msg);
      showToast({
        type: 'error',
        title: t('ফাইলটি অনেক বড়', 'File too large'),
        description: msg,
      });
      return;
    }

    setUploadingResource(true);
    setError(null);
    try {
      const fileBase64 = await fileToBase64(
        resourceFile,
        t('নির্বাচিত ফাইলটি পড়া যায়নি।', 'Unable to read the selected file.'),
      );
      await uploadStudyNote(accessToken, {
        title: resourceTitle.trim(),
        department: normalizedTeacherDept,
        subject: resourceSubject.trim(),
        fileName: resourceFile.name,
        mimeType: resourceFile.type || 'application/pdf',
        base64Data: fileBase64,
        uploaderName: profile.full_name,
      });
      setResourceTitle('');
      setResourceSubject('');
      setResourceFile(null);
      await onRefreshNotes?.();
      showToast({
        type: 'success',
        title: t('একাডেমিক রিসোর্স আপলোড হয়েছে', 'Academic resource uploaded'),
        description: t(
          'শিক্ষার্থীরা এখন PDF নোটস সেকশন থেকে এটি পড়তে পারবে।',
          'Students can now access it in Study PDF Notes.',
        ),
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : t('রিসোর্স আপলোড করা যায়নি।', 'Failed to upload resource.');
      setError(msg);
      showToast({
        type: 'error',
        title: t('আপলোড ব্যর্থ হয়েছে', 'Upload failed'),
        description: msg,
      });
    } finally {
      setUploadingResource(false);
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
        title: t('নোটিশ মুছে ফেলা হয়েছে', 'Notice deleted'),
        description: notice.title,
      });
    } catch (err) {
      const msg = formatFirebaseError(err);
      setError(msg);
      showToast({
        type: 'error',
        title: t('মুছতে ব্যর্থ হয়েছে', 'Delete failed'),
        description: msg,
      });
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
            {t('শিক্ষক প্যানেল', 'Teacher Panel')}
            {facultyRecord?.is_guest_teacher
              ? ` (${t('অতিথি শিক্ষক', 'Guest Faculty')})`
              : ''}{' '}
            · {localizeDepartment(normalizedTeacherDept, lang)} · {teacherShiftLabel}
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            {t(
              `শিক্ষক ওয়ার্কস্পেস — ${profile.full_name}`,
              `Faculty Workspace — ${profile.full_name}`,
            )}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 max-w-2xl">
            {t(
              'আপনার নির্ধারিত ক্লাস শিডিউল, ডিপার্টমেন্টাল নোটিশ প্রকাশ এবং আপনার ডিপার্টমেন্ট ও শিফটের শিক্ষার্থীদের পরিসংখ্যান পরিচালনা করুন।',
              'Manage your assigned class schedule, publish department notices, and view student rosters for your department and shift.',
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('routines')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <CalendarDays className="w-3.5 h-3.5 text-blue-700" />
            <span>{t('পূর্ণ ক্লাস রুটিন', 'Full Class Routine')}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('student-directory')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Users className="w-3.5 h-3.5 text-blue-700" />
            <span>{t('শিক্ষার্থী ডিরেক্টরি', 'Student Directory')}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('teacher-directory')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <GraduationCap className="w-3.5 h-3.5 text-blue-700" />
            <span>
              {t('শিক্ষক ডিরেক্টরি', 'Faculty Directory')}
              {typeof campusFacultyCount === 'number'
                ? ` (${campusFacultyCount})`
                : ''}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('notes')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5 text-blue-700" />
            <span>{t('PDF নোটস', 'Study PDF Notes')}</span>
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
          <p className="text-xs font-medium text-slate-500">
            {t('ডিপার্টমেন্ট শিক্ষার্থী', 'Department Students')}
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {departmentStudents.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 truncate">
            {localizeDepartment(normalizedTeacherDept, lang)}
          </p>
        </div>

        <div className="bg-white/95 border border-slate-200/90 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">
            {t('আমার শিফটের শিক্ষার্থী', 'My Shift Students')}
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {myShiftStudentsCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">{teacherShiftLabel}</p>
        </div>

        <div className="bg-white/95 border border-slate-200/90 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">
            {t('আজকের নির্ধারিত ক্লাস', "Today's Scheduled Classes")}
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {todaysTeacherClassCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {localizeWeekday(todayEn, lang)}
          </p>
        </div>

        <div className="bg-white/95 border border-slate-200/90 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">
            {t('আমার প্রকাশিত নোটিশ', 'My Published Notices')}
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {myPostedNotices.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {t('ডিপার্টমেন্টাল ঘোষণা', 'Department announcements')}
          </p>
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
                <span>{t('আমার ক্লাস শিডিউল', 'My Class Schedule')}</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {t(
                  'আপনার নাম ও ডিপার্টমেন্ট অনুযায়ী সাপ্তাহিক ক্লাস তালিকা',
                  'Weekly timetable by your name and department',
                )}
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
                {t('শুধু আমার ক্লাস', 'My Classes Only')}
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
                {t('পুরো ডিপার্টমেন্ট', 'Whole Department')}
              </button>
            </div>
          </div>

          {teacherRoutines.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-semibold text-slate-800">
                {routineScope === 'mine'
                  ? t(
                      'আপনার নামে এখনো কোনো ক্লাস রুটিন যুক্ত নেই',
                      'No class routines assigned under your name yet',
                    )
                  : t(
                      'এই ডিপার্টমেন্টে এখনো কোনো ক্লাস রুটিন যুক্ত নেই',
                      'No class routines posted for this department yet',
                    )}
              </p>
              <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                {t(
                  'ক্লাস রুটিন সেকশন থেকে নতুন ক্লাস স্লট যোগ করতে পারেন অথবা "পুরো ডিপার্টমেন্ট" ট্যাব দেখুন।',
                  'Add new class slots from Class Routines or switch to the Whole Department tab.',
                )}
              </p>
              <button
                type="button"
                onClick={() => onNavigate('routines')}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('ক্লাস রুটিন ম্যানেজারে যান', 'Open Routine Manager')}</span>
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
                        {localizeWeekday(slot.day, lang)}
                      </span>{' '}
                      · {localizeShift(slot.shift, lang)} ·{' '}
                      {localizeSemester(slot.semester, lang)}
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900 truncate">
                      {slot.subject}
                    </p>
                    <p className="text-xs text-slate-500 truncate mt-0.5">
                      {t('শিক্ষক:', 'Instructor:')} {slot.teacher_name}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                      {slot.time_slot}
                    </p>
                    <p className="font-mono text-xs text-slate-500 mt-0.5">
                      {t('রুম', 'Room')} {slot.room}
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
                  <span>
                    {t('ডিপার্টমেন্টাল নোটিশ পোস্ট করুন', 'Post Department Notice')}
                  </span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {t('বিভাগ:', 'Department:')}{' '}
                  {localizeDepartment(normalizedTeacherDept, lang)}
                </p>
              </div>
            </div>

            <div className="grid sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="teacher-notice-title"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  {t('নোটিশের শিরোনাম', 'Notice Title')}
                </label>
                <input
                  id="teacher-notice-title"
                  type="text"
                  required
                  maxLength={240}
                  value={noticeTitle}
                  onChange={(e) => setNoticeTitle(e.target.value)}
                  placeholder={t(
                    'যেমন: ৪র্থ সেমিস্টার ল্যাব রিপোর্ট জমা সংক্রান্ত বিজ্ঞপ্তি',
                    'e.g., 4th Semester Lab Report Submission Notice',
                  )}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                />
              </div>

              <div>
                <label
                  htmlFor="teacher-notice-cat"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  {t('ধরন', 'Category')}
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
                      {localizeNoticeCategory(c, lang)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="teacher-notice-shift"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  {t('লক্ষ্য শিফট (ঐচ্ছিক)', 'Target Shift (Optional)')}
                </label>
                <select
                  id="teacher-notice-shift"
                  value={noticeTargetShift}
                  onChange={(e) =>
                    setNoticeTargetShift(e.target.value as 'All' | FacultyShiftType)
                  }
                  className="w-full px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                >
                  <option value="All">{t('সকল শিফট', 'All Shifts')}</option>
                  {FACULTY_SHIFTS.map((s) => (
                    <option key={s} value={s}>
                      {localizeShift(s, lang)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="teacher-notice-semester"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  {t('লক্ষ্য সেমিস্টার (ঐচ্ছিক)', 'Target Semester (Optional)')}
                </label>
                <select
                  id="teacher-notice-semester"
                  value={noticeTargetSemester}
                  onChange={(e) =>
                    setNoticeTargetSemester(e.target.value as 'All' | SemesterType)
                  }
                  className="w-full px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                >
                  <option value="All">{t('সকল সেমিস্টার', 'All Semesters')}</option>
                  {SEMESTERS.map((sem) => (
                    <option key={sem} value={sem}>
                      {localizeSemester(sem, lang)}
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
                {t('বিস্তারিত বিবরণ', 'Details')}{' '}
                <span className="font-normal text-slate-500">
                  {t(
                    '(লিখে দিতে পারেন অথবা নিচে ছবি যুক্ত করতে পারেন)',
                    '(write text or attach a notice image below)',
                  )}
                </span>
              </label>
              <textarea
                id="teacher-notice-body"
                rows={4}
                maxLength={10000}
                value={noticeContent}
                onChange={(e) => setNoticeContent(e.target.value)}
                placeholder={t(
                  'নির্দিষ্ট সেমিস্টার, শিফট, তারিখ ও প্রয়োজনীয় নির্দেশনা লিখুন...',
                  'Specify semester, shift, dates, and instructions...',
                )}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
              />
            </div>

            <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/70 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-blue-700 shrink-0" />
                <span className="text-xs font-medium text-slate-700">
                  {noticeImageUrl
                    ? t('নোটিশের ছবি সংযুক্ত রয়েছে', 'Notice image attached')
                    : t(
                        'নোটিশের ছবি শেয়ার করতে চাইলে যুক্ত করুন (ঐচ্ছিক)',
                        'Attach an optional notice image',
                      )}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-blue-700" />
                  <span>
                    {compressingNoticeImage
                      ? t('প্রসেস হচ্ছে...', 'Processing...')
                      : noticeImageUrl
                        ? t('ছবি বদলান', 'Replace Image')
                        : t('ছবি দিন', 'Add Image')}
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
                    aria-label={t('ছবি সরান', 'Remove image')}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {noticeImageUrl && (
              <img
                src={noticeImageUrl}
                alt={t('নোটিশ ছবির প্রিভিউ', 'Notice image preview')}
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
                <span>
                  {t('জরুরি নোটিশ হিসেবে হাইলাইট করুন', 'Mark as urgent notice')}
                </span>
              </label>

              <button
                type="submit"
                disabled={postingNotice || compressingNoticeImage}
                className="px-4 py-2 rounded-lg bg-blue-700 text-white text-xs sm:text-sm font-semibold hover:bg-blue-800 disabled:opacity-50 active:scale-[0.98] transition-all cursor-pointer"
              >
                {postingNotice
                  ? t('প্রকাশ হচ্ছে...', 'Publishing...')
                  : t('নোটিশ প্রকাশ করুন', 'Publish Notice')}
              </button>
            </div>
          </form>

          {myPostedNotices.length > 0 && (
            <div className="bg-white/95 border border-slate-200/90 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200/80 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">
                  {t(
                    `আমার প্রকাশিত সাম্প্রতিক নোটিশ (${myPostedNotices.length})`,
                    `My Recent Notices (${myPostedNotices.length})`,
                  )}
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('notices')}
                  className="text-xs font-semibold text-blue-700 hover:text-blue-800 cursor-pointer"
                >
                  {t('সব দেখুন', 'View All')}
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
                        {localizeNoticeCategory(n.category, lang)}
                        {n.is_urgent ? ` · ${t('জরুরি', 'Urgent')}` : ''}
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
                      aria-label={t('নোটিশ মুছুন', 'Delete notice')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Quick Academic Resource / Study PDF Uploader */}
          {accessToken && (
            <form
              onSubmit={handleQuickUploadResource}
              className="bg-white/95 border border-slate-200/90 rounded-xl p-5 space-y-3.5"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-blue-700 shrink-0" />
                    <span>
                      {t('দ্রুত স্টাডি PDF / নোট আপলোড করুন', 'Quick Academic Resource Upload')}
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {localizeDepartment(normalizedTeacherDept, lang)} ·{' '}
                    {t('শিক্ষার্থীদের জন্য শীট, হ্যান্ডআউট বা PDF', 'Lecture notes, sheets, or PDFs for students')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('notes')}
                  className="text-xs font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {t('নোট হাব', 'Notes Hub')}
                </button>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="teacher-res-title"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    {t('রিসোর্স শিরোনাম *', 'Resource Title *')}
                  </label>
                  <input
                    id="teacher-res-title"
                    type="text"
                    required
                    maxLength={140}
                    value={resourceTitle}
                    onChange={(e) => setResourceTitle(e.target.value)}
                    placeholder={t('যেমন: অধ্যায় ৩ ল্যাব শীট', 'e.g., Chapter 3 Lab Sheet')}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                  />
                </div>
                <div>
                  <label
                    htmlFor="teacher-res-subject"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    {t('বিষয় / কোড', 'Subject / Code')}
                  </label>
                  <input
                    id="teacher-res-subject"
                    type="text"
                    maxLength={100}
                    value={resourceSubject}
                    onChange={(e) => setResourceSubject(e.target.value)}
                    placeholder={t('যেমন: ডাটাবেস (২৮৫৪১)', 'e.g., Database (28541)')}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
                <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed border-slate-300 bg-slate-50/70 text-xs font-medium text-slate-700 hover:bg-slate-100/80 cursor-pointer min-w-0">
                  <Upload className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                  <span className="truncate">
                    {resourceFile
                      ? resourceFile.name
                      : t('PDF, TXT বা MD ফাইল বাছুন (সর্বোচ্চ ১৫ MB)', 'Choose PDF, TXT, or MD (max 15 MB)')}
                  </span>
                  <input
                    type="file"
                    accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
                    onChange={(e) => setResourceFile(e.target.files?.[0] ?? null)}
                    className="sr-only"
                    disabled={uploadingResource}
                  />
                </label>

                <button
                  type="submit"
                  disabled={uploadingResource || !resourceFile || !resourceTitle.trim()}
                  className="px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] transition-all"
                >
                  {uploadingResource
                    ? t('আপলোড হচ্ছে...', 'Uploading...')
                    : t('রিসোর্স শেয়ার করুন', 'Share Resource')}
                </button>
              </div>
            </form>
          )}
        </section>
      </div>

      {/* Section 3: My Department & Shift Students Stats + Roster */}
      <section className="bg-white/95 border border-slate-200/90 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200/80 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {localizeDepartment(normalizedTeacherDept, lang)} —{' '}
                {t('শিক্ষার্থী পরিসংখ্যান ও তালিকা', 'Student Stats & Roster')}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {t(
                  'আপনার ডিপার্টমেন্ট ও শিফটের সেমিস্টারভিত্তিক শিক্ষার্থী সংখ্যা ও রোল তালিকা',
                  'Semester-wise student counts and roll list for your department and shift',
                )}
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
                  {t(`শুধু ${teacherShiftLabel}`, `${teacherShiftLabel} Only`)}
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
                  {t('উভয় শিফট', 'Both Shifts')}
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
                    {localizeSemester(sem, lang)}
                  </p>
                  <p className="text-sm font-bold text-slate-900 mt-0.5">
                    {t(`${count} জন`, `${count}`)}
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
                placeholder={t(
                  'রোল, নাম বা ব্যাচ খুঁজুন...',
                  'Search roll, name, or batch...',
                )}
                className="w-full pl-8 pr-8 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
              />
              {studentSearch && (
                <button
                  type="button"
                  onClick={() => setStudentSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                  aria-label={t('সার্চ মুছুন', 'Clear search')}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <select
              aria-label={t('সেমিস্টার ফিল্টার', 'Filter by semester')}
              value={semesterFilter}
              onChange={(e) => setSemesterFilter(e.target.value)}
              className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700 sm:w-52"
            >
              <option value="All">{t('সকল সেমিস্টার', 'All Semesters')}</option>
              {SEMESTERS.map((sem) => (
                <option key={sem} value={sem}>
                  {localizeSemester(sem, lang)}
                </option>
              ))}
            </select>
          </div>
        </div>

        {scopedStudents.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-semibold text-slate-800">
              {t(
                'এই বিভাগ ও শিফটে এখনো কোনো শিক্ষার্থীর ডাটা পাওয়া যায়নি',
                'No student records found for this department and shift yet',
              )}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {t(
                'অ্যাডমিন প্যানেল থেকে শিক্ষার্থীদের CSV/Excel/JSON তালিকা ইম্পোর্ট করলে এখানে স্বয়ংক্রিয়ভাবে দেখাবে।',
                'Students imported via Admin Panel CSV/Excel/JSON will appear here automatically.',
              )}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/90 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">{t('রোল নম্বর', 'Roll Number')}</th>
                  <th className="py-3 px-4">{t('শিক্ষার্থীর নাম', 'Student Name')}</th>
                  <th className="py-3 px-4">{t('ব্যাচ ও সেকশন', 'Batch & Section')}</th>
                  <th className="py-3 px-4">
                    {t('শিফট ও সেমিস্টার', 'Shift & Semester')}
                  </th>
                  <th className="py-3 px-4 text-right">{t('বায়োডাটা', 'Bio-Data')}</th>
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
                      {student.section
                        ? ` · ${t('সেকশন', 'Sec')} ${student.section}`
                        : ''}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap tabular-nums">
                      {localizeShift(student.shift, lang)} ·{' '}
                      {localizeSemester(student.semester, lang)}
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
                        {t('দেখুন', 'View')}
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
