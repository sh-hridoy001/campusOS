import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Clock,
  GraduationCap,
  RotateCcw,
  Search,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import { BSPI_INSTITUTE } from '../data/bspi';
import {
  BSPI_DEPARTMENTS,
  FACULTY_SHIFTS,
  type ActiveTab,
  type BspiDepartmentName,
  type CampusFacultyRecord,
  type UserProfile,
} from '../types';
import { AvatarBadge, type SelectedBioTarget } from './BioDataModal';
import {
  localizeDepartment,
  localizeShift,
  useLanguage,
} from '../lib/i18n';

interface TeacherDirectoryPanelProps {
  profile: UserProfile;
  campusFaculty: CampusFacultyRecord[];
  loading: boolean;
  onNavigate: (tab: ActiveTab) => void;
  onSelectBioTarget: (target: SelectedBioTarget) => void;
}

const DEPT_TECH_CODE: Record<BspiDepartmentName, string> = {
  'Computer Science & Technology': '85',
  'Electrical Technology': '67',
  'Mechanical Technology': '70',
  'Automobile Technology': '62',
  'Construction Technology': '88',
  'Civil (Wood) Technology': '65',
};

export function TeacherDirectoryPanel({
  profile,
  campusFaculty,
  loading,
  onNavigate,
  onSelectBioTarget,
}: TeacherDirectoryPanelProps) {
  const { lang, t } = useLanguage();
  const [deptFilter, setDeptFilter] = useState<string>('All');
  const [shiftFilter, setShiftFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');

  const deptCounts = useMemo(() => {
    const map = new Map<BspiDepartmentName, number>();
    for (const d of BSPI_DEPARTMENTS) map.set(d, 0);
    for (const f of campusFaculty) {
      if (map.has(f.department)) {
        map.set(f.department, (map.get(f.department) ?? 0) + 1);
      }
    }
    return map;
  }, [campusFaculty]);

  const filteredFaculty = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return campusFaculty
      .filter((f) => {
        if (deptFilter !== 'All' && f.department !== deptFilter) return false;
        if (shiftFilter !== 'All') {
          if (shiftFilter === 'Both Shifts') {
            if (f.shift !== 'Both Shifts' && !f.is_guest_teacher) return false;
          } else if (f.shift !== shiftFilter && f.shift !== 'Both Shifts') {
            return false;
          }
        }
        if (!q) return true;
        return (
          f.full_name.toLowerCase().includes(q) ||
          f.designation.toLowerCase().includes(q) ||
          f.department.toLowerCase().includes(q) ||
          (f.subjects || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.full_name.localeCompare(b.full_name));
  }, [campusFaculty, deptFilter, shiftFilter, searchQuery]);

  const hasFilters =
    deptFilter !== 'All' ||
    shiftFilter !== 'All' ||
    Boolean(searchQuery.trim());

  function resetFilters() {
    setDeptFilter('All');
    setShiftFilter('All');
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
            {t('শিক্ষক ডিরেক্টরি', 'Teacher Directory')}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 max-w-2xl">
            {t(
              'BSPI-এর ৬টি টেকনোলজির নিয়মিত ও অতিথি শিক্ষকদের পদবি, শিফট ও অফিশিয়াল প্রোফাইল দেখুন এবং নাম বা পদবি দিয়ে খুঁজুন।',
              'Browse regular and guest instructors across BSPI’s 6 technologies with designation, shift, and official profiles.',
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {(profile.role === 'admin' || profile.role === 'manager') && (
            <button
              type="button"
              onClick={() => onNavigate('admin-panel')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>
                {profile.role === 'admin'
                  ? t('অ্যাডমিন ম্যানেজমেন্ট', 'Admin Management')
                  : t('ম্যানেজার কন্ট্রোল', 'Manager Controls')}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('student-directory')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>{t('শিক্ষার্থী ডিরেক্টরি', 'Student Directory')}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Filter & 6 BSPI Technology Selector */}
      <section
        aria-label={t('শিক্ষক ডিরেক্টরি ফিল্টার', 'Teacher directory filters')}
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
            {t(
              `মোট ${campusFaculty.length} জন শিক্ষক`,
              `${campusFaculty.length} Total Faculty`,
            )}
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
            {t('সকল টেকনোলজি', 'All Technologies')} ({campusFaculty.length})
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

        <div className="pt-3 border-t border-slate-200/80 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
          <div className="relative sm:col-span-7">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t(
                'শিক্ষকের নাম, পদবি বা পাঠদানের বিষয় দিয়ে খুঁজুন...',
                'Search by name, designation, or subject...',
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
            aria-label={t('শিফট ফিল্টার', 'Filter by shift')}
            value={shiftFilter}
            onChange={(e) => setShiftFilter(e.target.value)}
            className="sm:col-span-5 px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
          >
            <option value="All">
              {t('সব শিফট (নিয়মিত ও অতিথি)', 'All Shifts (Regular & Guest)')}
            </option>
            {FACULTY_SHIFTS.map((s) => (
              <option key={s} value={s}>
                {localizeShift(s, lang)}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <span className="font-semibold text-slate-900 tabular-nums">
            {t(
              `${filteredFaculty.length} জন শিক্ষক পাওয়া গেছে`,
              `${filteredFaculty.length} faculty members found`,
            )}
          </span>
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
      </section>

      {/* Teacher Cards Grid */}
      {loading && campusFaculty.length === 0 ? (
        <div className="bg-white/95 border border-slate-200/90 rounded-2xl p-12 text-center space-y-3">
          <div className="w-8 h-8 border-2 border-blue-700 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-medium text-slate-600">
            {t('শিক্ষক ডিরেক্টরি লোড হচ্ছে...', 'Loading teacher directory...')}
          </p>
        </div>
      ) : filteredFaculty.length === 0 ? (
        <div className="bg-white/95 border border-slate-200/90 rounded-2xl p-12 text-center space-y-2.5">
          <UserCheck className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-base font-bold text-slate-800">
            {t('কোনো শিক্ষকের তথ্য পাওয়া যায়নি', 'No faculty members found')}
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {t(
              'অন্য টেকনোলজি, শিফট বা নাম দিয়ে অনুসন্ধান করুন।',
              'Try another technology, shift, or search query.',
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
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredFaculty.map((member) => (
            <button
              key={member.id}
              type="button"
              onClick={() => onSelectBioTarget({ kind: 'faculty', record: member })}
              className="group text-left bg-white/95 border border-slate-200/90 hover:border-blue-300 hover:shadow-sm rounded-xl p-5 transition-all flex flex-col justify-between gap-4 cursor-pointer"
            >
              <div className="flex items-start gap-3.5">
                <AvatarBadge
                  name={member.full_name}
                  photoUrl={member.photo_url}
                  size="lg"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-blue-800 truncate">
                    {member.designation}
                    {member.is_guest_teacher
                      ? ` · ${t('অতিথি শিক্ষক', 'Guest Faculty')}`
                      : ''}
                  </p>
                  <h2 className="mt-0.5 text-base font-bold text-slate-900 group-hover:text-blue-800 truncate transition-colors">
                    {member.full_name}
                  </h2>
                  <p className="mt-1 text-xs text-slate-600 flex items-center gap-1.5 truncate">
                    <GraduationCap className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="truncate">
                      {localizeDepartment(member.department, lang)}
                    </span>
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200/70 flex items-center justify-between gap-2 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1.5 truncate">
                  <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>{localizeShift(member.shift, lang)}</span>
                </span>
                <span className="font-semibold text-blue-700 group-hover:underline whitespace-nowrap shrink-0">
                  {t('প্রোফাইল দেখুন', 'View Profile')}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
