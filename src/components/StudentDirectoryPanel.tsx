import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  LayoutGrid,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Table2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { BSPI_INSTITUTE } from '../data/bspi';
import {
  BSPI_DEPARTMENTS,
  SEMESTERS,
  SHIFTS,
  type ActiveTab,
  type BspiDepartmentName,
  type CampusStudentRecord,
  type SemesterType,
  type ShiftType,
  type UserProfile,
} from '../types';
import { AvatarBadge, type SelectedBioTarget } from './BioDataModal';
import {
  StudentEditorModal,
  type StudentEditorDefaults,
} from './StudentEditorModal';
import {
  localizeDepartment,
  localizeSemester,
  localizeShift,
  useLanguage,
} from '../lib/i18n';

interface StudentDirectoryPanelProps {
  profile: UserProfile;
  campusStudents: CampusStudentRecord[];
  loading: boolean;
  onNavigate: (tab: ActiveTab) => void;
  onSelectBioTarget: (target: SelectedBioTarget) => void;
}

type ViewMode = 'card' | 'table';

const DEPT_TECH_CODE: Record<BspiDepartmentName, string> = {
  'Computer Science & Technology': '85',
  'Electrical Technology': '67',
  'Mechanical Technology': '70',
  'Automobile Technology': '62',
  'Construction Technology': '88',
  'Civil (Wood) Technology': '65',
};

export function StudentDirectoryPanel({
  profile,
  campusStudents,
  loading,
  onNavigate,
  onSelectBioTarget,
}: StudentDirectoryPanelProps) {
  const { lang, t } = useLanguage();
  const [deptFilter, setDeptFilter] = useState<string>('All');
  const [semesterFilter, setSemesterFilter] = useState<string>('All');
  const [shiftFilter, setShiftFilter] = useState<string>('All');
  const [batchFilter, setBatchFilter] = useState<string>('All');
  const [sectionFilter, setSectionFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('card');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingStudent, setEditingStudent] =
    useState<CampusStudentRecord | null>(null);

  const canManageStudents =
    profile.role === 'admin' || profile.role === 'manager';

  const editorDefaults = useMemo<StudentEditorDefaults>(() => {
    return {
      department:
        deptFilter !== 'All' ? (deptFilter as BspiDepartmentName) : undefined,
      shift: shiftFilter !== 'All' ? (shiftFilter as ShiftType) : undefined,
      semester:
        semesterFilter !== 'All' ? (semesterFilter as SemesterType) : undefined,
      section: sectionFilter !== 'All' ? sectionFilter : undefined,
      batch: batchFilter !== 'All' ? batchFilter : undefined,
    };
  }, [deptFilter, shiftFilter, semesterFilter, sectionFilter, batchFilter]);

  const deptCounts = useMemo(() => {
    const map = new Map<BspiDepartmentName, number>();
    for (const d of BSPI_DEPARTMENTS) map.set(d, 0);
    for (const s of campusStudents) {
      if (map.has(s.department)) {
        map.set(s.department, (map.get(s.department) ?? 0) + 1);
      }
    }
    return map;
  }, [campusStudents]);

  const batchOptions = useMemo(() => {
    const set = new Set<string>();
    for (const s of campusStudents) {
      const val = (s.batch || s.session || '').trim();
      if (val) set.add(val);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [campusStudents]);

  const sectionOptions = useMemo(() => {
    const set = new Set<string>();
    for (const s of campusStudents) {
      const val = (s.section || '').trim();
      if (val) set.add(val);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [campusStudents]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return campusStudents
      .filter((s) => {
        if (deptFilter !== 'All' && s.department !== deptFilter) return false;
        if (semesterFilter !== 'All' && s.semester !== semesterFilter) return false;
        if (shiftFilter !== 'All' && s.shift !== shiftFilter) return false;
        if (batchFilter !== 'All') {
          const studentBatch = (s.batch || s.session || '').trim();
          if (studentBatch !== batchFilter) return false;
        }
        if (sectionFilter !== 'All') {
          const studentSection = (s.section || '').trim();
          if (studentSection !== sectionFilter) return false;
        }
        if (!q) return true;
        return (
          s.full_name.toLowerCase().includes(q) ||
          s.roll_number.toLowerCase().includes(q)
        );
      })
      .sort((a, b) =>
        a.roll_number.localeCompare(b.roll_number, undefined, { numeric: true }),
      );
  }, [
    campusStudents,
    deptFilter,
    semesterFilter,
    shiftFilter,
    batchFilter,
    sectionFilter,
    searchQuery,
  ]);

  const hasFilters =
    deptFilter !== 'All' ||
    semesterFilter !== 'All' ||
    shiftFilter !== 'All' ||
    batchFilter !== 'All' ||
    sectionFilter !== 'All' ||
    Boolean(searchQuery.trim());

  function resetFilters() {
    setDeptFilter('All');
    setSemesterFilter('All');
    setShiftFilter('All');
    setBatchFilter('All');
    setSectionFilter('All');
    setSearchQuery('');
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200/80">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-slate-500">
            {t(
              `${BSPI_INSTITUTE.fullNameBn} · ক্যাম্পাস ডিরেক্টরি`,
              `${BSPI_INSTITUTE.fullName} · Campus Directory`,
            )}
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            {t('শিক্ষার্থী ডিরেক্টরি', 'Student Directory')}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 max-w-2xl">
            {t(
              'BSPI-এর ৬টি নির্ধারিত টেকনোলজি, সেমিস্টার, শিফট, ব্যাচ ও সেকশন অনুযায়ী রোল সিরিয়াল অনুসারে শিক্ষার্থীদের তালিকা দেখুন।',
              'Browse BSPI students sorted by roll serial across the 6 technologies, semesters, shifts, batches, and sections.',
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canManageStudents && (
            <>
              <button
                type="button"
                onClick={() => {
                  setEditingStudent(null);
                  setEditorOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('নতুন শিক্ষার্থী', 'Add Student')}</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('admin-panel')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-blue-700" />
                <span>
                  {profile.role === 'admin'
                    ? t('অ্যাডমিন প্যানেল', 'Admin Panel')
                    : t('ম্যানেজার কন্ট্রোল', 'Manager Controls')}
                </span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => onNavigate('teacher-directory')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>{t('শিক্ষক ডিরেক্টরি', 'Teacher Directory')}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 6 BSPI Technologies Quick Tabs */}
      <section
        aria-label={t('টেকনোলজি নির্বাচন', 'Technology selector')}
        className="bg-white/95 border border-slate-200/90 rounded-2xl p-4 space-y-4"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
            <Building2 className="w-4 h-4 text-blue-700 shrink-0" />
            <span>
              {t(
                'টেকনোলজি ভিত্তিক ফিল্টার (৬টি টেকনোলজি)',
                'Filter by Technology (6 Technologies)',
              )}
            </span>
          </div>
          <span className="text-xs font-mono font-semibold text-slate-600 tabular-nums">
            {t(`মোট ${campusStudents.length} জন`, `${campusStudents.length} Total`)}
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setDeptFilter('All')}
            className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
              deptFilter === 'All'
                ? 'bg-blue-700 text-white border-blue-700'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            {t('সকল টেকনোলজি', 'All Technologies')} ({campusStudents.length})
          </button>
          {BSPI_DEPARTMENTS.map((dept) => {
            const count = deptCounts.get(dept) ?? 0;
            const active = deptFilter === dept;
            return (
              <button
                key={dept}
                type="button"
                onClick={() => setDeptFilter(dept)}
                className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                  active
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 hover:border-slate-300'
                }`}
              >
                {localizeDepartment(dept, lang)} ({DEPT_TECH_CODE[dept]}) · {count}
              </button>
            );
          })}
        </div>

        {/* Multi-Filter Controls & Search */}
        <div className="pt-3 border-t border-slate-200/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-center">
          <div className="relative lg:col-span-4">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t(
                'নাম বা রোল নম্বর দিয়ে খুঁজুন...',
                'Search by name or roll number...',
              )}
              className="w-full pl-8 pr-8 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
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
            className="lg:col-span-2 px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
          >
            <option value="All">{t('সব সেমিস্টার', 'All Semesters')}</option>
            {SEMESTERS.map((sem) => (
              <option key={sem} value={sem}>
                {localizeSemester(sem, lang)}
              </option>
            ))}
          </select>

          <select
            aria-label={t('শিফট ফিল্টার', 'Filter by shift')}
            value={shiftFilter}
            onChange={(e) => setShiftFilter(e.target.value)}
            className="lg:col-span-2 px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
          >
            <option value="All">{t('সব শিফট', 'All Shifts')}</option>
            {SHIFTS.map((s) => (
              <option key={s} value={s}>
                {localizeShift(s, lang)}
              </option>
            ))}
          </select>

          <select
            aria-label={t('ব্যাচ বা সেশন ফিল্টার', 'Filter by batch or session')}
            value={batchFilter}
            onChange={(e) => setBatchFilter(e.target.value)}
            className="lg:col-span-2 px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
          >
            <option value="All">{t('সব ব্যাচ / সেশন', 'All Batches / Sessions')}</option>
            {batchOptions.map((batchVal) => (
              <option key={batchVal} value={batchVal}>
                {batchVal}
              </option>
            ))}
          </select>

          <select
            aria-label={t('সেকশন ফিল্টার', 'Filter by section')}
            value={sectionFilter}
            onChange={(e) => setSectionFilter(e.target.value)}
            className="lg:col-span-2 px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
          >
            <option value="All">{t('সব সেকশন', 'All Sections')}</option>
            {sectionOptions.map((sec) => (
              <option key={sec} value={sec}>
                {t(`সেকশন: ${sec}`, `Section: ${sec}`)}
              </option>
            ))}
          </select>
        </div>

        {/* Status & View Switch Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
            <span className="font-semibold text-slate-900 tabular-nums">
              {t(
                `${filteredStudents.length} জন শিক্ষার্থী (রোল সিরিয়াল অনুযায়ী)`,
                `${filteredStudents.length} students (sorted by roll serial)`,
              )}
            </span>
            {profile.role === 'student' && (
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span>
                  {t(
                    'ব্যক্তিগত যোগাযোগ ও রেজিস্ট্রেশন তথ্য সুরক্ষিত',
                    'Personal contact & registration data protected',
                  )}
                </span>
              </span>
            )}
            {hasFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{t('ফিল্টার রিসেট', 'Reset filters')}</span>
              </button>
            )}
          </div>

          <div
            role="group"
            aria-label={t('ভিউ মোড পরিবর্তন', 'Switch view mode')}
            className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200/80"
          >
            <button
              type="button"
              onClick={() => setViewMode('card')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'card'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5 text-blue-700" />
              <span>{t('কার্ড ভিউ', 'Card View')}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Table2 className="w-3.5 h-3.5 text-blue-700" />
              <span>{t('টেবিল ভিউ', 'Table View')}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Results View */}
      {loading && campusStudents.length === 0 ? (
        <div className="bg-white/95 border border-slate-200/90 rounded-2xl p-12 text-center space-y-3">
          <div className="w-8 h-8 border-2 border-blue-700 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-medium text-slate-600">
            {t('শিক্ষার্থী ডিরেক্টরি লোড হচ্ছে...', 'Loading student directory...')}
          </p>
        </div>
      ) : filteredStudents.length === 0 ? (
        <div className="bg-white/95 border border-slate-200/90 rounded-2xl p-12 text-center space-y-2.5">
          <Users className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-base font-bold text-slate-800">
            {t('কোনো শিক্ষার্থী খুঁজে পাওয়া যায়নি', 'No students found')}
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {t(
              'নির্বাচিত টেকনোলজি, সেমিস্টার, শিফট, ব্যাচ বা সার্চ কিওয়ার্ড পরিবর্তন করে আবার চেষ্টা করুন।',
              'Try changing the selected technology, semester, shift, batch, or search keyword.',
            )}
          </p>
          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t('সব ফিল্টার রিসেট করুন', 'Reset All Filters')}</span>
            </button>
          )}
        </div>
      ) : viewMode === 'card' ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredStudents.slice(0, 240).map((student) => {
            return (
              <div
                key={student.id}
                role="button"
                tabIndex={0}
                onClick={() => onSelectBioTarget({ kind: 'student', record: student })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectBioTarget({ kind: 'student', record: student });
                  }
                }}
                className="group text-left bg-white/95 border border-slate-200/90 hover:border-blue-300 hover:shadow-sm rounded-xl p-4 transition-all flex items-start gap-3.5 cursor-pointer"
              >
                <AvatarBadge
                  name={student.full_name}
                  photoUrl={student.photo_url}
                  size="lg"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono font-bold text-blue-800 tabular-nums">
                      {t('রোল', 'Roll')}: {student.roll_number}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap">
                        {localizeShift(student.shift, lang)}
                      </span>
                      {canManageStudents && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingStudent(student);
                            setEditorOpen(true);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200 cursor-pointer"
                          aria-label={t(`${student.full_name} এডিট`, `Edit ${student.full_name}`)}
                          title={t('তথ্য এডিট করুন', 'Edit record')}
                        >
                          <Pencil className="w-3 h-3" />
                          <span>{t('এডিট', 'Edit')}</span>
                        </button>
                      )}
                    </div>
                  </div>
                  <h2 className="mt-0.5 text-sm sm:text-base font-bold text-slate-900 group-hover:text-blue-800 truncate transition-colors">
                    {student.full_name}
                  </h2>
                  <p className="text-xs text-slate-600 truncate mt-0.5">
                    {localizeDepartment(student.department, lang)}
                  </p>
                  <div className="mt-2 pt-2 border-t border-slate-200/70 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-500 tabular-nums">
                    <span className="font-medium text-slate-700">
                      {localizeSemester(student.semester, lang)}
                    </span>
                    {student.batch && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          {t('ব্যাচ', 'Batch')}: {student.batch}
                        </span>
                      </>
                    )}
                    {student.session && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          {t('সেশন', 'Session')}: {student.session}
                        </span>
                      </>
                    )}
                    {student.section && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          {t('সেকশন', 'Section')}: {student.section}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-white/95 border border-slate-200/90 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto max-h-[600px]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">{t('রোল নম্বর', 'Roll Number')}</th>
                  <th className="py-3 px-4">{t('শিক্ষার্থীর নাম', 'Student Name')}</th>
                  <th className="py-3 px-4">{t('টেকনোলজি', 'Technology')}</th>
                  <th className="py-3 px-4">
                    {t('সেমিস্টার ও শিফট', 'Semester & Shift')}
                  </th>
                  <th className="py-3 px-4">
                    {t('সেশন / ব্যাচ ও সেকশন', 'Session / Batch & Section')}
                  </th>
                  <th className="py-3 px-4 text-right">{t('প্রোফাইল', 'Profile')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 text-sm">
                {filteredStudents.slice(0, 240).map((student) => {
                  const metaLine = [
                    student.batch ? `${t('ব্যাচ', 'Batch')}: ${student.batch}` : '',
                    student.session
                      ? `${t('সেশন', 'Session')}: ${student.session}`
                      : '',
                    student.section
                      ? `${t('সেকশন', 'Section')}: ${student.section}`
                      : '',
                  ]
                    .filter(Boolean)
                    .join(' · ');
                  return (
                    <tr
                      key={student.id}
                      onClick={() =>
                        onSelectBioTarget({ kind: 'student', record: student })
                      }
                      className="hover:bg-slate-50/75 cursor-pointer"
                    >
                      <td className="py-2.5 px-4 font-mono text-xs font-bold text-blue-800 tabular-nums whitespace-nowrap">
                        {student.roll_number}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-900">
                        <div className="flex items-center gap-2.5">
                          <AvatarBadge
                            name={student.full_name}
                            photoUrl={student.photo_url}
                            size="sm"
                          />
                          <span className="truncate font-semibold">
                            {student.full_name}
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-700">
                        {localizeDepartment(student.department, lang)}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap tabular-nums">
                        {localizeSemester(student.semester, lang)} ·{' '}
                        {localizeShift(student.shift, lang)}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap tabular-nums">
                        {metaLine || t('নির্ধারিত নয়', 'Not specified')}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectBioTarget({ kind: 'student', record: student });
                          }}
                          className="text-xs font-semibold text-blue-700 hover:text-blue-800 cursor-pointer"
                        >
                          {t('দেখুন', 'View')}
                        </button>
                        {canManageStudents && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingStudent(student);
                              setEditorOpen(true);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>{t('এডিট', 'Edit')}</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {canManageStudents && (
        <StudentEditorModal
          open={editorOpen}
          actorUid={profile.uid}
          student={editingStudent}
          defaults={editorDefaults}
          canDelete={canManageStudents}
          onClose={() => {
            setEditorOpen(false);
            setEditingStudent(null);
          }}
        />
      )}
    </div>
  );
}
