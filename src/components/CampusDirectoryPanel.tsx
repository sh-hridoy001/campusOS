import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  GraduationCap,
  Mail,
  Phone,
  RotateCcw,
  Search,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { BSPI_INSTITUTE } from '../data/bspi';
import {
  BSPI_DEPARTMENTS,
  FACULTY_SHIFTS,
  SEMESTERS,
  SHIFTS,
  type ActiveTab,
  type BspiDepartmentName,
  type CampusFacultyRecord,
  type CampusStudentRecord,
  type SemesterType,
  type UserProfile,
} from '../types';
import { AvatarBadge, type SelectedBioTarget } from './BioDataModal';

interface CampusDirectoryPanelProps {
  profile: UserProfile;
  campusStudents: CampusStudentRecord[];
  campusFaculty: CampusFacultyRecord[];
  loading: boolean;
  onNavigate: (tab: ActiveTab) => void;
  onSelectBioTarget?: (target: SelectedBioTarget) => void;
}

type DirectorySubTab = 'faculty' | 'students';

const DEPT_SHORT_BN: Record<BspiDepartmentName, string> = {
  'Computer Science & Technology': 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি (৮৫)',
  'Electrical Technology': 'ইলেকট্রিক্যাল টেকনোলজি (৬৭)',
  'Mechanical Technology': 'মেকানিক্যাল টেকনোলজি (৭০)',
  'Automobile Technology': 'অটোমোবাইল টেকনোলজি (৬২)',
  'Construction Technology': 'কনস্ট্রাকশন টেকনোলজি (৮৮)',
  'Civil (Wood) Technology': 'সিভিল (উড) টেকনোলজি (৬৫)',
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

function sanitizePhoneHref(phone: string): string | null {
  const cleaned = phone.replace(/[^+\d]/g, '');
  return cleaned.length >= 4 ? `tel:${cleaned}` : null;
}

function sanitizeMailHref(email: string): string | null {
  const trimmed = email.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) ? `mailto:${trimmed}` : null;
}

export function CampusDirectoryPanel({
  profile,
  campusStudents,
  campusFaculty,
  loading,
  onNavigate,
  onSelectBioTarget,
}: CampusDirectoryPanelProps) {
  const [directoryTab, setDirectoryTab] = useState<DirectorySubTab>('faculty');
  const [deptFilter, setDeptFilter] = useState<string>('All');
  const [shiftFilter, setShiftFilter] = useState<string>('All');
  const [semesterFilter, setSemesterFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');

  const stats = useMemo(() => {
    const byDept = new Map<BspiDepartmentName, number>();
    const facultyByDept = new Map<BspiDepartmentName, number>();
    for (const d of BSPI_DEPARTMENTS) {
      byDept.set(d, 0);
      facultyByDept.set(d, 0);
    }

    let firstShiftStudents = 0;
    let secondShiftStudents = 0;
    const bySemester = new Map<SemesterType, number>();
    for (const sem of SEMESTERS) {
      bySemester.set(sem, 0);
    }

    for (const s of campusStudents) {
      if (byDept.has(s.department)) {
        byDept.set(s.department, (byDept.get(s.department) ?? 0) + 1);
      }
      if (s.shift === '1st Shift') firstShiftStudents += 1;
      else if (s.shift === '2nd Shift') secondShiftStudents += 1;
      if (bySemester.has(s.semester)) {
        bySemester.set(s.semester, (bySemester.get(s.semester) ?? 0) + 1);
      }
    }

    for (const f of campusFaculty) {
      if (facultyByDept.has(f.department)) {
        facultyByDept.set(f.department, (facultyByDept.get(f.department) ?? 0) + 1);
      }
    }

    return {
      totalStudents: campusStudents.length,
      totalFaculty: campusFaculty.length,
      firstShiftStudents,
      secondShiftStudents,
      byDept,
      facultyByDept,
      bySemester,
    };
  }, [campusStudents, campusFaculty]);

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
          (f.subjects || '').toLowerCase().includes(q) ||
          (f.contact_phone || '').toLowerCase().includes(q) ||
          (f.contact_email || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.full_name.localeCompare(b.full_name));
  }, [campusFaculty, deptFilter, shiftFilter, searchQuery]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return campusStudents
      .filter((s) => {
        if (deptFilter !== 'All' && s.department !== deptFilter) return false;
        if (shiftFilter !== 'All' && s.shift !== shiftFilter) return false;
        if (semesterFilter !== 'All' && s.semester !== semesterFilter) return false;
        if (!q) return true;
        return (
          s.full_name.toLowerCase().includes(q) ||
          s.roll_number.toLowerCase().includes(q) ||
          (s.registration_number || '').toLowerCase().includes(q) ||
          s.department.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.roll_number.localeCompare(b.roll_number, undefined, { numeric: true }));
  }, [campusStudents, deptFilter, shiftFilter, semesterFilter, searchQuery]);

  const hasFilters =
    deptFilter !== 'All' ||
    shiftFilter !== 'All' ||
    semesterFilter !== 'All' ||
    Boolean(searchQuery);

  function resetFilters() {
    setDeptFilter('All');
    setShiftFilter('All');
    setSemesterFilter('All');
    setSearchQuery('');
  }

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-slate-200/80">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-slate-500">
            {BSPI_INSTITUTE.fullNameBn} · কোড {BSPI_INSTITUTE.instituteCode} · সবার জন্য উন্মুক্ত
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            ক্যাম্পাস পরিসংখ্যান ও ডিরেক্টরি
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 max-w-2xl">
            BSPI-এর ৬টি টেকনোলজির লাইভ শিক্ষার্থী পরিসংখ্যান, শিফট ও সেমিস্টার হিসাব এবং শিক্ষক ও শিক্ষার্থীদের অনুসন্ধানযোগ্য তালিকা।
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {profile.role === 'admin' && (
            <button
              type="button"
              onClick={() => onNavigate('admin-panel')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs sm:text-sm font-medium hover:bg-blue-800 transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>বাল্ক ডাটা ইম্পোর্ট</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('directory')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>প্রবিধান ২০২২ বুকলিস্ট</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 1. Top Live Campus Summary Strip */}
      <section aria-label="লাইভ ক্যাম্পাস পরিসংখ্যান" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white/95 border border-slate-200/90 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500">
            <span>মোট শিক্ষার্থী</span>
            <Users className="w-4 h-4 text-blue-700 shrink-0" />
          </div>
          <p className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
            {stats.totalStudents}
          </p>
          <p className="mt-1 text-xs text-slate-500">সক্রিয় ক্যাম্পাস তালিকা</p>
        </div>

        <div className="bg-white/95 border border-slate-200/90 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500">
            <span>মোট শিক্ষকমণ্ডলী</span>
            <UserCheck className="w-4 h-4 text-blue-700 shrink-0" />
          </div>
          <p className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
            {stats.totalFaculty}
          </p>
          <p className="mt-1 text-xs text-slate-500">১ম ও ২য় শিফট</p>
        </div>

        <div className="bg-white/95 border border-slate-200/90 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500">
            <span>আসল টেকনোলজি</span>
            <Building2 className="w-4 h-4 text-blue-700 shrink-0" />
          </div>
          <p className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
            ৬টি
          </p>
          <p className="mt-1 text-xs text-slate-500">BSPI অনুমোদিত বিভাগ</p>
        </div>

        <div className="bg-white/95 border border-slate-200/90 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500">
            <span>শিফট বিভাজন</span>
            <GraduationCap className="w-4 h-4 text-blue-700 shrink-0" />
          </div>
          <p className="mt-2 text-xl sm:text-2xl font-bold text-slate-900 tabular-nums">
            {stats.firstShiftStudents} / {stats.secondShiftStudents}
          </p>
          <p className="mt-1 text-xs text-slate-500">১ম শিফট · ২য় শিফট</p>
        </div>
      </section>

      {/* 2. Department, Shift & Semester Breakdown */}
      <section className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Department-wise Breakdown (6 BSPI Technologies) */}
        <div className="lg:col-span-7 bg-white/95 border border-slate-200/90 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200/80 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                ডিপার্টমেন্টভিত্তিক পরিসংখ্যান (৬টি টেকনোলজি)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                যেকোনো ডিপার্টমেন্টে ক্লিক করলে নিচের ডিরেক্টরি ফিল্টার হবে
              </p>
            </div>
            {deptFilter !== 'All' && (
              <button
                type="button"
                onClick={() => setDeptFilter('All')}
                className="text-xs font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap cursor-pointer"
              >
                সব দেখান
              </button>
            )}
          </div>

          <div className="divide-y divide-slate-200/80">
            {BSPI_DEPARTMENTS.map((dept) => {
              const studentCount = stats.byDept.get(dept) ?? 0;
              const facultyCount = stats.facultyByDept.get(dept) ?? 0;
              const pct =
                stats.totalStudents > 0
                  ? Math.round((studentCount / stats.totalStudents) * 100)
                  : 0;
              const active = deptFilter === dept;

              return (
                <button
                  key={dept}
                  type="button"
                  onClick={() =>
                    setDeptFilter((curr) => (curr === dept ? 'All' : dept))
                  }
                  className={`w-full text-left px-5 py-3.5 transition-colors cursor-pointer ${
                    active ? 'bg-blue-50/75' : 'hover:bg-slate-50/80'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {dept}
                      </p>
                      <p className="text-xs text-slate-500 truncate mt-0.5">
                        {DEPT_SHORT_BN[dept]}
                      </p>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <p className="text-sm font-bold text-slate-900">
                        {studentCount} জন শিক্ষার্থী
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {facultyCount} জন শিক্ষক
                      </p>
                    </div>
                  </div>
                  <div className="mt-2.5 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-blue-700 transition-all duration-300"
                      style={{ width: `${Math.max(pct, studentCount > 0 ? 4 : 0)}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Shift & Semester Breakdown */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white/95 border border-slate-200/90 rounded-xl p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                শিফটভিত্তিক শিক্ষার্থী সংখ্যা
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                সকাল (১ম শিফট) ও দুপুর (২য় শিফট)
              </p>
            </div>

            <div className="space-y-3">
              {SHIFTS.map((shift) => {
                const count =
                  shift === '1st Shift'
                    ? stats.firstShiftStudents
                    : stats.secondShiftStudents;
                const pct =
                  stats.totalStudents > 0
                    ? Math.round((count / stats.totalStudents) * 100)
                    : 0;
                return (
                  <button
                    key={shift}
                    type="button"
                    onClick={() =>
                      setShiftFilter((curr) => (curr === shift ? 'All' : shift))
                    }
                    className={`w-full text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                      shiftFilter === shift
                        ? 'border-blue-400 bg-blue-50/70'
                        : 'border-slate-200/80 bg-slate-50/60 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-800 tabular-nums">
                      <span>{SHIFT_BN[shift] ?? shift}</span>
                      <span>
                        {count} জন ({pct}%)
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 rounded-full bg-slate-200/80 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-blue-700"
                        style={{ width: `${Math.max(pct, count > 0 ? 4 : 0)}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="bg-white/95 border border-slate-200/90 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">
                সেমিস্টারভিত্তিক পরিসংখ্যান
              </h2>
              {semesterFilter !== 'All' && (
                <button
                  type="button"
                  onClick={() => setSemesterFilter('All')}
                  className="text-xs font-semibold text-blue-700 hover:text-blue-800 cursor-pointer"
                >
                  রিসেট
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              {SEMESTERS.map((sem) => {
                const count = stats.bySemester.get(sem) ?? 0;
                const active = semesterFilter === sem;
                return (
                  <button
                    key={sem}
                    type="button"
                    onClick={() => {
                      setDirectoryTab('students');
                      setSemesterFilter((curr) => (curr === sem ? 'All' : sem));
                    }}
                    className={`px-3 py-2 rounded-lg border text-left flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer tabular-nums ${
                      active
                        ? 'border-blue-500 bg-blue-50/80 text-blue-900 font-semibold'
                        : 'border-slate-200/80 bg-slate-50/60 text-slate-700 hover:bg-white'
                    }`}
                  >
                    <span>{SEMESTER_BN[sem]}</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* 3. Interactive Faculty & Student Directory */}
      <section className="bg-white/95 border border-slate-200/90 rounded-xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200/80 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
              <button
                type="button"
                onClick={() => setDirectoryTab('faculty')}
                className={`relative px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                  directoryTab === 'faculty'
                    ? 'text-slate-900'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {directoryTab === 'faculty' && (
                  <motion.span
                    layoutId="campus-dir-subtab"
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute inset-0 rounded-md bg-white shadow-xs"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">
                  শিক্ষক ডিরেক্টরি ({filteredFaculty.length})
                </span>
              </button>

              <button
                type="button"
                onClick={() => setDirectoryTab('students')}
                className={`relative px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                  directoryTab === 'students'
                    ? 'text-slate-900'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {directoryTab === 'students' && (
                  <motion.span
                    layoutId="campus-dir-subtab"
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute inset-0 rounded-md bg-white shadow-xs"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">
                  শিক্ষার্থী ডিরেক্টরি ({filteredStudents.length})
                </span>
              </button>
            </div>

            {hasFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer w-fit"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>ফিল্টার রিসেট</span>
              </button>
            )}
          </div>

          {/* Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  directoryTab === 'faculty'
                    ? 'শিক্ষকের নাম, পদবি বা ফোন খুঁজুন...'
                    : 'রোল, রেজিস্ট্রেশন বা নাম খুঁজুন...'
                }
                className="w-full pl-8 pr-8 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-slate-400 hover:text-slate-700 cursor-pointer"
                  aria-label="সার্চ মুছুন"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <select
              aria-label="টেকনোলজি অনুযায়ী ফিল্টার"
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
            >
              <option value="All">সব টেকনোলজি (৬টি)</option>
              {BSPI_DEPARTMENTS.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>

            <select
              aria-label="শিফট অনুযায়ী ফিল্টার"
              value={shiftFilter}
              onChange={(e) => setShiftFilter(e.target.value)}
              className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
            >
              <option value="All">সকল শিফট (১ম ও ২য়)</option>
              {(directoryTab === 'faculty' ? FACULTY_SHIFTS : SHIFTS).map((s) => (
                <option key={s} value={s}>
                  {SHIFT_BN[s] ?? s}
                </option>
              ))}
            </select>

            {directoryTab === 'students' ? (
              <select
                aria-label="সেমিস্টার অনুযায়ী ফিল্টার"
                value={semesterFilter}
                onChange={(e) => setSemesterFilter(e.target.value)}
                className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
              >
                <option value="All">সকল সেমিস্টার (১ম–৮ম)</option>
                {SEMESTERS.map((sem) => (
                  <option key={sem} value={sem}>
                    {SEMESTER_BN[sem]}
                  </option>
                ))}
              </select>
            ) : (
              <div className="px-3 py-2 text-xs text-slate-500 bg-slate-50 border border-slate-200/80 rounded-lg flex items-center justify-between tabular-nums">
                <span>মোট প্রদর্শিত শিক্ষক</span>
                <span className="font-semibold text-slate-900">
                  {filteredFaculty.length} জন
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Directory Body */}
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-12 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : directoryTab === 'faculty' ? (
          filteredFaculty.length === 0 ? (
            <div className="p-10 text-center">
              <UserCheck className="w-8 h-8 text-slate-300 mx-auto mb-3" />
              <p className="text-sm font-semibold text-slate-900">
                {campusFaculty.length === 0
                  ? 'এখনো কোনো শিক্ষকের তথ্য যুক্ত করা হয়নি'
                  : 'এই ফিল্টারে কোনো শিক্ষক পাওয়া যায়নি'}
              </p>
              <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                {campusFaculty.length === 0
                  ? profile.role === 'admin'
                    ? 'অ্যাডমিন প্যানেলের Data Import Center থেকে CSV, Excel বা JSON ফাইলের মাধ্যমে শিক্ষকদের তালিকা একসাথে যুক্ত করুন।'
                    : 'ক্যাম্পাস অ্যাডমিন শিক্ষকদের তালিকা যুক্ত করলে এখানে ডিপার্টমেন্ট ও শিফট অনুযায়ী দেখা যাবে।'
                  : 'সার্চ বা ডিপার্টমেন্ট ফিল্টার পরিবর্তন করে আবার দেখুন।'}
              </p>
              {profile.role === 'admin' && campusFaculty.length === 0 && (
                <button
                  type="button"
                  onClick={() => onNavigate('admin-panel')}
                  className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>ডাটা ইম্পোর্ট সেন্টারে যান</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 divide-y sm:divide-y-0 gap-4 p-5">
              {filteredFaculty.map((member) => {
                const phoneHref = member.contact_phone
                  ? sanitizePhoneHref(member.contact_phone)
                  : null;
                const mailHref = member.contact_email
                  ? sanitizeMailHref(member.contact_email)
                  : null;

                return (
                  <article
                    key={member.id}
                    onClick={() =>
                      onSelectBioTarget?.({ kind: 'faculty', record: member })
                    }
                    className="p-4 rounded-xl border border-slate-200/90 bg-white hover:border-blue-300/80 hover:shadow-sm transition-all duration-150 flex flex-col justify-between gap-3 cursor-pointer"
                  >
                    <div className="flex items-start gap-3">
                      <AvatarBadge
                        name={member.full_name}
                        photoUrl={member.photo_url}
                        size="md"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-slate-500 truncate">
                          {member.designation}
                          {member.is_guest_teacher ? ' · অতিথি' : ''} ·{' '}
                          {SHIFT_BN[member.shift] ?? member.shift}
                        </p>
                        <h3 className="mt-0.5 text-base font-bold text-slate-900 truncate">
                          {member.full_name}
                        </h3>
                        <p className="mt-0.5 text-xs font-medium text-blue-800 truncate">
                          {member.department}
                        </p>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-100 space-y-1.5 text-xs text-slate-600">
                      {member.contact_phone && (
                        <div className="flex items-center gap-2 font-mono tabular-nums">
                          <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          {phoneHref ? (
                            <a
                              href={phoneHref}
                              onClick={(e) => e.stopPropagation()}
                              className="hover:text-blue-700 transition-colors"
                            >
                              {member.contact_phone}
                            </a>
                          ) : (
                            <span>{member.contact_phone}</span>
                          )}
                        </div>
                      )}
                      {member.contact_email && (
                        <div className="flex items-center gap-2 font-mono">
                          <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          {mailHref ? (
                            <a
                              href={mailHref}
                              onClick={(e) => e.stopPropagation()}
                              className="hover:text-blue-700 truncate transition-colors"
                            >
                              {member.contact_email}
                            </a>
                          ) : (
                            <span className="truncate">{member.contact_email}</span>
                          )}
                        </div>
                      )}
                      <p className="text-[11px] font-semibold text-blue-700 pt-0.5">
                        পূর্ণ বায়োডাটা ও প্রোফাইল দেখুন →
                      </p>
                    </div>
                  </article>
                );
              })}
            </div>
          )
        ) : filteredStudents.length === 0 ? (
          <div className="p-10 text-center">
            <Users className="w-8 h-8 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-semibold text-slate-900">
              {campusStudents.length === 0
                ? 'এখনো কোনো শিক্ষার্থীর তথ্য যুক্ত করা হয়নি'
                : 'এই ফিল্টারে কোনো শিক্ষার্থী পাওয়া যায়নি'}
            </p>
            <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
              {campusStudents.length === 0
                ? profile.role === 'admin'
                  ? 'অ্যাডমিন প্যানেলের Data Import Center থেকে CSV, Excel বা JSON ফাইল আপলোড করে একসাথে শিক্ষার্থীদের তালিকা যুক্ত করুন।'
                  : 'ক্যাম্পাস অ্যাডমিন শিক্ষার্থীদের তালিকা যুক্ত করলে এখানে রোল ও সেমিস্টার অনুযায়ী দেখা যাবে।'
                : 'রোল নম্বর, টেকনোলজি, শিফট বা সেমিস্টার ফিল্টার পরিবর্তন করে দেখুন।'}
            </p>
            {profile.role === 'admin' && campusStudents.length === 0 && (
              <button
                type="button"
                onClick={() => onNavigate('admin-panel')}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>ডাটা ইম্পোর্ট সেন্টারে যান</span>
              </button>
            )}
          </div>
        ) : (
          <div>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200/80 bg-slate-50/90 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">রোল নম্বর</th>
                    <th className="py-3 px-4">শিক্ষার্থীর নাম</th>
                    <th className="py-3 px-4">রেজিস্ট্রেশন</th>
                    <th className="py-3 px-4">টেকনোলজি</th>
                    <th className="py-3 px-4">শিফট ও সেমিস্টার</th>
                    <th className="py-3 px-4 text-right">বায়োডাটা</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 text-sm">
                  {filteredStudents.slice(0, 200).map((student) => (
                    <tr
                      key={student.id}
                      onClick={() =>
                        onSelectBioTarget?.({ kind: 'student', record: student })
                      }
                      className="hover:bg-slate-50/80 transition-colors cursor-pointer"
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
                          <div className="min-w-0">
                            <p className="truncate">{student.full_name}</p>
                            {student.contact_email && (
                              <p className="text-[11px] font-mono text-slate-400 truncate">
                                {student.contact_email}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {student.registration_number || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-700">
                        {student.department}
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

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-200/80">
              {filteredStudents.slice(0, 200).map((student) => (
                <button
                  key={student.id}
                  type="button"
                  onClick={() =>
                    onSelectBioTarget?.({ kind: 'student', record: student })
                  }
                  className="w-full text-left p-4 flex items-center gap-3 hover:bg-slate-50/70 cursor-pointer"
                >
                  <AvatarBadge
                    name={student.full_name}
                    photoUrl={student.photo_url}
                    size="md"
                  />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
                      <span className="font-mono font-bold text-blue-800">
                        রোল: {student.roll_number}
                      </span>
                      <span className="text-slate-600">
                        {SHIFT_BN[student.shift] ?? student.shift} ·{' '}
                        {SEMESTER_BN[student.semester] ?? student.semester}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {student.full_name}
                    </p>
                    <p className="text-xs text-slate-500 tabular-nums truncate">
                      {student.department}
                      {student.registration_number
                        ? ` · রেজি: ${student.registration_number}`
                        : ''}
                    </p>
                  </div>
                </button>
              ))}
            </div>

            {filteredStudents.length > 200 && (
              <div className="px-5 py-3 border-t border-slate-200/80 bg-slate-50 text-xs text-slate-500 tabular-nums">
                প্রথম ২০০ জন শিক্ষার্থী দেখানো হচ্ছে (মোট {filteredStudents.length} জন মিলেছে) — নির্দিষ্ট রোল বা সেমিস্টার দিয়ে ফিল্টার করুন।
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
