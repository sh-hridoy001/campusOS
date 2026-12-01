import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Building2,
  CalendarDays,
  Clock,
  ExternalLink,
  GraduationCap,
  Library,
  Mail,
  MapPin,
  Megaphone,
  Phone,
  Search,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import {
  BSPI_DIRECTORY,
  BSPI_INSTITUTE,
  BTEB_ACADEMIC_RESOURCES,
  BTEB_GRADING_SCALE,
  BTEB_PROBIDHAN_RULES,
  SHIFT_SCHEDULES,
} from '../data/bspi';
import {
  BSPI_TECHNOLOGY_BOOKLISTS,
  BTEB_BOOKLISTS_URL,
} from '../data/booklists';
import {
  BSPI_DEPARTMENTS,
  SEMESTERS,
  SHIFTS,
  type ActiveTab,
  type BspiDepartmentName,
  type BtebSubjectCategory,
  type SemesterType,
  type ShiftType,
  type UserProfile,
} from '../types';
import {
  localizeDepartment,
  localizeSemester,
  localizeShift,
  useLanguage,
} from '../lib/i18n';

interface DirectoryPanelProps {
  profile: UserProfile;
  onNavigateWithDepartment: (tab: ActiveTab, department?: string) => void;
}

type BtebGuideTab = 'rules' | 'grading' | 'semesters';
type DeptShiftFilter = 'All' | ShiftType;
type SubjectCategoryFilter = 'All' | BtebSubjectCategory;

function resolveInitialBooklistDept(userDepartment: string): BspiDepartmentName {
  const match = BSPI_DEPARTMENTS.find(
    (d) => d.toLowerCase() === userDepartment.toLowerCase(),
  );
  return match ?? BSPI_DEPARTMENTS[0];
}

export function DirectoryPanel({
  profile,
  onNavigateWithDepartment,
}: DirectoryPanelProps) {
  const { lang, t } = useLanguage();
  const [searchQuery, setSearchQuery] = useState('');
  const [deptShiftFilter, setDeptShiftFilter] = useState<DeptShiftFilter>('All');
  const [selectedShift, setSelectedShift] = useState<ShiftType>(
    profile.shift ?? '1st Shift',
  );
  const [btebTab, setBtebTab] = useState<BtebGuideTab>('rules');

  // Probidhan-2022 Booklist & Subject Explorer state
  const [booklistDept, setBooklistDept] = useState<BspiDepartmentName>(() =>
    resolveInitialBooklistDept(profile.department),
  );
  const [booklistSemester, setBooklistSemester] = useState<SemesterType>(
    profile.semester ?? '1st Semester',
  );
  const [subjectSearch, setSubjectSearch] = useState('');
  const [subjectCategoryFilter, setSubjectCategoryFilter] =
    useState<SubjectCategoryFilter>('All');

  const activeTechBooklist = useMemo(
    () =>
      BSPI_TECHNOLOGY_BOOKLISTS.find((t) => t.department === booklistDept) ??
      BSPI_TECHNOLOGY_BOOKLISTS[0],
    [booklistDept],
  );

  const explorerSubjects = useMemo(() => {
    const q = subjectSearch.trim().toLowerCase();

    if (q) {
      // Search across all 8 semesters of the selected technology
      return SEMESTERS.flatMap((sem) =>
        (activeTechBooklist.semesters[sem] ?? [])
          .filter((subj) => {
            if (
              subjectCategoryFilter !== 'All' &&
              subj.category !== subjectCategoryFilter
            ) {
              return false;
            }
            return (
              subj.code.toLowerCase().includes(q) ||
              subj.nameEn.toLowerCase().includes(q) ||
              subj.nameBn.toLowerCase().includes(q)
            );
          })
          .map((subj) => ({ ...subj, semester: sem })),
      );
    }

    return (activeTechBooklist.semesters[booklistSemester] ?? [])
      .filter(
        (subj) =>
          subjectCategoryFilter === 'All' ||
          subj.category === subjectCategoryFilter,
      )
      .map((subj) => ({ ...subj, semester: booklistSemester }));
  }, [
    activeTechBooklist,
    booklistSemester,
    subjectSearch,
    subjectCategoryFilter,
  ]);

  const totalCreditsInView = useMemo(
    () => explorerSubjects.reduce((sum, s) => sum + s.credits, 0),
    [explorerSubjects],
  );

  const semesterSpecificNote =
    !subjectSearch.trim() && activeTechBooklist.semesterNotes?.[booklistSemester];

  const filteredDepartments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return BSPI_DIRECTORY.filter((dept) => {
      if (
        deptShiftFilter !== 'All' &&
        !dept.shifts.toLowerCase().includes(deptShiftFilter.toLowerCase())
      ) {
        return false;
      }
      if (!q) return true;
      return (
        dept.name.toLowerCase().includes(q) ||
        dept.shortCode.toLowerCase().includes(q) ||
        dept.code.toLowerCase().includes(q) ||
        dept.wing.toLowerCase().includes(q) ||
        dept.highlights.some((h) => h.toLowerCase().includes(q))
      );
    });
  }, [searchQuery, deptShiftFilter]);

  const shiftInfo = SHIFT_SCHEDULES[selectedShift];

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-slate-200/80">
        <div>
          <p className="text-xs font-medium text-slate-500">
            {t(
              `${BSPI_INSTITUTE.fullNameBn} · ইনস্টিটিউট কোড ${BSPI_INSTITUTE.instituteCode} · স্থাপিত ${BSPI_INSTITUTE.established}`,
              `${BSPI_INSTITUTE.fullName} · Institute Code ${BSPI_INSTITUTE.instituteCode} · Est. ${BSPI_INSTITUTE.established}`,
            )}
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            {t('BSPI ও BTEB একাডেমিক হাব', 'BSPI & BTEB Academic Hub')}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 max-w-2xl">
            {t(
              'বিএসপিআই-এর নির্ধারিত ৬টি টেকনোলজির প্রবিধান ২০২২ বুকলিস্ট, বিষয় কোড, অফিশিয়াল বিটিইবি লিংক এবং শিফট সময়সূচি।',
              'Probidhan-2022 booklists, subject codes, official BTEB links, and shift schedules for BSPI’s 6 technologies.',
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={BTEB_BOOKLISTS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white/95 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0"
          >
            <span>{t('BTEB বুকলিস্ট', 'BTEB Booklists')}</span>
            <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
          </a>

          <a
            href={BSPI_INSTITUTE.btebUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white/95 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0"
          >
            <span>{t('BTEB পোর্টাল', 'BTEB Portal')}</span>
            <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
          </a>

          <a
            href={BSPI_INSTITUTE.websiteUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-medium hover:bg-blue-800 transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0"
          >
            <span>{t('BSPI ওয়েবসাইট', 'BSPI Website')}</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {/* Probidhan-2022 Booklist & Subject Explorer (Strictly BSPI's 6 Technologies) */}
      <section className="bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-xl shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200/80 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
              <Library className="w-4 h-4 text-blue-700 shrink-0" />
              <span>
                {t(
                  'বুকলিস্ট ও সাবজেক্ট এক্সপ্লোরার (প্রবিধান ২০২২)',
                  'Booklist & Subject Explorer (Probidhan 2022)',
                )}
              </span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {t(
                'BSPI কাপ্তাই-এর নির্ধারিত ৬টি টেকনোলজির ১ম থেকে ৮ম সেমিস্টারের বিষয় ও কোড দেখুন',
                'Browse subjects and codes across 1st to 8th semester for BSPI Kaptai’s 6 technologies',
              )}
            </p>
          </div>

          <a
            href={BTEB_BOOKLISTS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-blue-200 bg-blue-50/70 text-xs font-semibold text-blue-800 hover:bg-blue-100/70 transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 w-fit"
          >
            <span>
              {t(
                'অফিশিয়াল বুকলিস্ট (btebresultszone.com)',
                'Official Booklists (btebresultszone.com)',
              )}
            </span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        <div className="p-5 space-y-5">
          {/* 1. Technology Selector (Strictly 6 BSPI Departments) */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-700">
              {t(
                '১. আপনার টেকনোলজি বাছাই করুন (BSPI-এর ৬টি ডিপার্টমেন্ট):',
                '1. Select your technology (6 BSPI Departments):',
              )}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {BSPI_TECHNOLOGY_BOOKLISTS.map((tech) => {
                const isSelected = tech.department === booklistDept;
                const isMyDept =
                  tech.department.toLowerCase() ===
                  profile.department.toLowerCase();
                return (
                  <button
                    key={tech.department}
                    type="button"
                    onClick={() => setBooklistDept(tech.department)}
                    className={`text-left p-3 rounded-xl border transition-all duration-150 active:scale-[0.98] cursor-pointer ${
                      isSelected
                        ? 'border-blue-600 bg-blue-50/80 shadow-xs'
                        : 'border-slate-200/90 bg-slate-50/50 hover:bg-white hover:border-blue-300/80'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span
                        className={`font-mono font-bold tabular-nums ${
                          isSelected ? 'text-blue-800' : 'text-slate-600'
                        }`}
                      >
                        {tech.shortCode} · {t('কোড', 'Code')} {tech.techCode}
                      </span>
                      {isMyDept && (
                        <span className="text-[11px] font-medium text-blue-700">
                          {t('আপনার ডিপার্টমেন্ট', 'Your Department')}
                        </span>
                      )}
                    </div>
                    <p
                      className={`mt-1 text-sm font-semibold truncate ${
                        isSelected ? 'text-slate-900' : 'text-slate-800'
                      }`}
                    >
                      {tech.department}
                    </p>
                    <p className="text-xs text-slate-500 truncate mt-0.5">
                      {tech.nameBn}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Semester Selector + Search + Category Filter */}
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {SEMESTERS.map((sem) => {
                const active = !subjectSearch.trim() && booklistSemester === sem;
                return (
                  <button
                    key={sem}
                    type="button"
                    onClick={() => {
                      setBooklistSemester(sem);
                      if (subjectSearch.trim()) setSubjectSearch('');
                    }}
                    className={`relative px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                      active
                        ? 'text-slate-900'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="booklist-semester-tab"
                        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                        className="absolute inset-0 rounded-md bg-white shadow-xs"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10">
                      {localizeSemester(sem, lang)}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
              <select
                value={subjectCategoryFilter}
                onChange={(e) =>
                  setSubjectCategoryFilter(e.target.value as SubjectCategoryFilter)
                }
                aria-label={t('বিষয়ের ধরন অনুযায়ী ফিল্টার', 'Filter by subject category')}
                className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
              >
                <option value="All">
                  {t('সব ধরন (টেকনিক্যাল ও সাধারণ)', 'All Categories (Core & Related)')}
                </option>
                <option value="Core">{t('টেকনিক্যাল বিষয়', 'Core Technical')}</option>
                <option value="Related">{t('সাধারণ ও বিজ্ঞান', 'Related & Science')}</option>
                <option value="Attachment">
                  {t('ইন্ডাস্ট্রিয়াল এটাচমেন্ট', 'Industrial Attachment')}
                </option>
              </select>

              <div className="relative sm:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={subjectSearch}
                  onChange={(e) => setSubjectSearch(e.target.value)}
                  placeholder={t('বিষয়ের নাম বা কোড খুঁজুন...', 'Search subject or code...')}
                  className="w-full pl-9 pr-8 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                />
                {subjectSearch && (
                  <button
                    type="button"
                    onClick={() => setSubjectSearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label={t('সার্চ মুছুন', 'Clear search')}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* 3. Active Summary Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-lg bg-slate-50 border border-slate-200/80 text-xs">
            <div className="font-medium text-slate-700">
              <span className="font-semibold text-slate-900">
                {t(activeTechBooklist.nameBn, activeTechBooklist.department)} (
                {activeTechBooklist.techCode})
              </span>{' '}
              ·{' '}
              {subjectSearch.trim()
                ? t('সকল সেমিস্টারে সার্চ ফলাফল', 'Search results across all semesters')
                : localizeSemester(booklistSemester, lang)}
            </div>
            <div className="font-mono text-slate-600 tabular-nums">
              {t(
                `মোট ${explorerSubjects.length}টি বিষয় · ${totalCreditsInView} ক্রেডিট`,
                `${explorerSubjects.length} subjects · ${totalCreditsInView} credits`,
              )}
            </div>
          </div>

          {semesterSpecificNote && (
            <div className="px-4 py-2.5 rounded-lg bg-amber-50/80 border border-amber-200/80 text-xs text-amber-900 leading-relaxed">
              {semesterSpecificNote}
            </div>
          )}

          {/* 4. Subjects Grid */}
          {explorerSubjects.length === 0 ? (
            <div className="p-8 text-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50">
              <p className="text-sm font-semibold text-slate-700">
                {t('কোনো বিষয় পাওয়া যায়নি', 'No subjects found')}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {t(
                  'অনুগ্রহ করে অন্য বিষয় কোড বা নাম লিখে খুঁজুন অথবা ফিল্টার পরিবর্তন করুন।',
                  'Please try another subject code, title, or filter.',
                )}
              </p>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {explorerSubjects.map((subj) => (
                <div
                  key={`${subj.semester}-${subj.code}`}
                  className="p-4 rounded-xl border border-slate-200/90 bg-white hover:border-blue-300/80 hover:shadow-sm transition-all duration-150 flex flex-col justify-between gap-2.5"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-bold text-blue-800 tabular-nums">
                        {t('কোড', 'Code')}: {subj.code}
                      </span>
                      <span className="text-slate-500 tabular-nums">
                        {subj.credits} {t('ক্রেডিট', 'Credits')}
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-sm font-semibold text-slate-900 leading-snug">
                      {lang === 'bn' ? subj.nameBn : subj.nameEn}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {lang === 'bn' ? subj.nameEn : subj.nameBn}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span>
                      {subj.category === 'Core'
                        ? t('টেকনিক্যাল বিষয়', 'Core Technical')
                        : subj.category === 'Related'
                          ? t('সাধারণ ও বিজ্ঞান', 'Related & Science')
                          : t('ইন্ডাস্ট্রিয়াল এটাচমেন্ট', 'Industrial Attachment')}
                    </span>
                    {subjectSearch.trim() && (
                      <span className="font-medium text-slate-700">
                        {localizeSemester(subj.semester, lang)}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* BTEB & BSPI Official Resource Hub */}
      <section className="bg-white/90 backdrop-blur-md border border-slate-200/90 rounded-xl shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {t(
                'BTEB একাডেমিক কর্নার ও অফিশিয়াল পোর্টাল',
                'BTEB Academic Corner & Official Portals',
              )}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {t(
                'ডিপ্লোমা-ইন-ইঞ্জিনিয়ারিং শিক্ষার্থীদের জন্য bteb.gov.bd, btebresultszone.com ও bspi.polytech.gov.bd লিংক',
                'Official links to bteb.gov.bd, btebresultszone.com & bspi.polytech.gov.bd for Diploma-in-Engineering students',
              )}
            </p>
          </div>
          <span className="text-xs font-medium text-blue-800 whitespace-nowrap shrink-0">
            {t('প্রবিধান ২০২২ কারিকুলাম', 'Probidhan 2022 Curriculum')}
          </span>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80">
          {BTEB_ACADEMIC_RESOURCES.map((item) => (
            <a
              key={item.id}
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="p-5 flex flex-col justify-between gap-3 hover:bg-blue-50/35 hover:shadow-xs transition-all duration-150 active:scale-[0.98] group"
            >
              <div>
                <p className="text-xs font-medium text-slate-500 flex items-center justify-between gap-2">
                  <span>
                    {item.source} · {item.category}
                  </span>
                  <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-700 transition-colors shrink-0" />
                </p>
                <h3 className="mt-1.5 text-sm font-semibold text-slate-900 group-hover:text-blue-700 transition-colors">
                  {lang === 'bn' ? item.titleBn : item.title}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {lang === 'bn' ? item.title : item.titleBn}
                </p>
                <p className="mt-2 text-xs text-slate-600 leading-relaxed">
                  {item.description}
                </p>
              </div>
              <p className="text-xs font-mono text-slate-400 truncate">
                {item.hostLabel}
              </p>
            </a>
          ))}
        </div>

        {/* Quick Internal BSPI Tools Strip */}
        <div className="border-t border-slate-200/80 bg-slate-50/60 grid sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80">
          <a
            href={BSPI_INSTITUTE.noticesUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-white/80 transition-colors group"
          >
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 group-hover:text-blue-700 truncate">
                {t('BSPI অফিশিয়াল নোটিশ', 'BSPI Official Notices')}
              </p>
              <p className="text-xs text-slate-500 truncate">
                bspi.polytech.gov.bd
              </p>
            </div>
            <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-700 shrink-0" />
          </a>

          <button
            type="button"
            onClick={() => onNavigateWithDepartment('notices')}
            className="px-5 py-3.5 text-left flex items-center justify-between gap-3 hover:bg-white/80 transition-colors group cursor-pointer"
          >
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 group-hover:text-blue-700 truncate">
                {t('ক্যাম্পাস নোটিশ বোর্ড', 'Campus Notice Board')}
              </p>
              <p className="text-xs text-slate-500 truncate">
                {t('পরীক্ষা, উপবৃত্তি ও AI সারাংশ', 'Exam, stipend & AI summary')}
              </p>
            </div>
            <Megaphone className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-700 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => onNavigateWithDepartment('routines')}
            className="px-5 py-3.5 text-left flex items-center justify-between gap-3 hover:bg-white/80 transition-colors group cursor-pointer"
          >
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 group-hover:text-blue-700 truncate">
                {t('শিফট ও ক্লাস রুটিন', 'Shift & Class Routine')}
              </p>
              <p className="text-xs text-slate-500 truncate">
                {t('১ম ও ২য় শিফট সময়সূচি', '1st & 2nd shift schedules')}
              </p>
            </div>
            <CalendarDays className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-700 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => onNavigateWithDepartment('notes')}
            className="px-5 py-3.5 text-left flex items-center justify-between gap-3 hover:bg-white/80 transition-colors group cursor-pointer"
          >
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 group-hover:text-blue-700 truncate">
                {t('PDF নোটস ও AI প্রশ্নোত্তর', 'PDF Notes & AI Q&A')}
              </p>
              <p className="text-xs text-slate-500 truncate">
                {t('হ্যান্ডআউট ও স্টাডি গাইড', 'Handouts & study guides')}
              </p>
            </div>
            <BookOpen className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-700 shrink-0" />
          </button>
        </div>
      </section>

      {/* Two-Column Operational & Academic Reference */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 cols: Shift Timings + BTEB Probidhan Interactive Guide */}
        <div className="lg:col-span-7 space-y-6">
          {/* Shift Period Schedule Card */}
          <section className="bg-white/90 backdrop-blur-md border border-slate-200/90 rounded-xl shadow-xs p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {t(
                    'BSPI দৈনিক শিফট ও ক্লাস পিরিয়ড',
                    'BSPI Daily Shift & Class Periods',
                  )}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {t(
                    'রবিবার – বৃহস্পতিবার · প্রতি শিফটে ৭টি পিরিয়ড',
                    'Sunday – Thursday · 7 periods per shift',
                  )}
                </p>
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
                {SHIFTS.map((shift) => {
                  const active = selectedShift === shift;
                  return (
                    <button
                      key={shift}
                      type="button"
                      onClick={() => setSelectedShift(shift)}
                      className={`relative px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="directory-shift-tab"
                          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                          className="absolute inset-0 rounded-md bg-white shadow-xs"
                          aria-hidden="true"
                        />
                      )}
                      <span className="relative z-10">{localizeShift(shift, lang)}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 pb-3 border-b border-slate-200/80">
              <span className="font-semibold text-slate-800">
                {localizeShift(selectedShift, lang)}
              </span>
              <span className="font-mono tabular-nums text-blue-800 font-medium">
                {shiftInfo.window}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {shiftInfo.periods.map((period, idx) => (
                <div
                  key={period}
                  className="px-3.5 py-2.5 rounded-lg border border-slate-200/80 bg-slate-50/70 flex items-center justify-between text-xs"
                >
                  <span className="font-medium text-slate-700 tabular-nums">
                    {t(`পিরিয়ড ${idx + 1}`, `Period ${idx + 1}`)}
                  </span>
                  <span className="font-mono text-slate-900 tabular-nums">
                    {period}
                  </span>
                </div>
              ))}
            </div>

            <p className="text-xs text-slate-500">{shiftInfo.notes}</p>
          </section>

          {/* Interactive BTEB Probidhan-2022 Guide */}
          <section className="bg-white/90 backdrop-blur-md border border-slate-200/90 rounded-xl shadow-xs p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                  <GraduationCap className="w-4 h-4 text-blue-700 shrink-0" />
                  <span>
                    {t('BTEB প্রবিধান-২০২২ নির্দেশিকা', 'BTEB Probidhan-2022 Guide')}
                  </span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {t(
                    'একাডেমিক নিয়ম, ৪.০০ স্কেলে জিপিএ গ্রেডিং ও ৮ সেমিস্টার কাঠামো',
                    'Academic rules, 4.00 GPA grading scale & 8-semester structure',
                  )}
                </p>
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit overflow-x-auto">
                {(
                  [
                    { id: 'rules', label: t('নিয়মাবলি', 'Rules') },
                    { id: 'grading', label: t('জিপিএ স্কেল', 'GPA Scale') },
                    { id: 'semesters', label: t('৮ সেমিস্টার', '8 Semesters') },
                  ] as const
                ).map((tab) => {
                  const active = btebTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setBtebTab(tab.id)}
                      className={`relative px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="bteb-guide-tab"
                          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                          className="absolute inset-0 rounded-md bg-white shadow-xs"
                          aria-hidden="true"
                        />
                      )}
                      <span className="relative z-10">{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {btebTab === 'rules' && (
              <div className="divide-y divide-slate-200/80">
                {BTEB_PROBIDHAN_RULES.map((rule, idx) => (
                  <div key={rule.title} className="py-3 first:pt-0 last:pb-0">
                    <p className="text-sm font-semibold text-slate-900 tabular-nums">
                      0{idx + 1}. {rule.title}
                    </p>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                      {rule.detail}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {btebTab === 'grading' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {BTEB_GRADING_SCALE.map((row) => (
                  <div
                    key={row.grade}
                    className="px-3.5 py-2 rounded-lg border border-slate-200/80 bg-slate-50/70 flex items-center justify-between text-xs tabular-nums"
                  >
                    <span className="font-mono text-slate-600">{row.marks}</span>
                    <span className="font-semibold text-slate-900">
                      {row.grade} · {row.gpa}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {btebTab === 'semesters' && (
              <div className="space-y-3">
                <p className="text-xs text-slate-600 leading-relaxed">
                  {t(
                    'ডিপ্লোমা-ইন-ইঞ্জিনিয়ারিং কোর্স মোট ৮ সেমিস্টারে (প্রতিটি ৬ মাস) সম্পন্ন হয় এবং ৮ম সেমিস্টারে বাধ্যতামূলক ইন্ডাস্ট্রিয়াল এটাচমেন্ট থাকে।',
                    'The Diploma-in-Engineering program spans 8 semesters (6 months each), ending with mandatory Industrial Attachment in the 8th semester.',
                  )}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {SEMESTERS.map((sem, idx) => (
                    <div
                      key={sem}
                      className={`px-3 py-2 rounded-lg border text-xs flex items-center justify-between tabular-nums ${
                        profile.semester === sem
                          ? 'border-blue-300 bg-blue-50/75 text-blue-900 font-semibold'
                          : 'border-slate-200/80 bg-slate-50/60 text-slate-700'
                      }`}
                    >
                      <span>{localizeSemester(sem, lang)}</span>
                      <span className="text-slate-400 font-normal">
                        {idx === 7
                          ? t('এটাচমেন্ট', 'Attachment')
                          : t(`${Math.floor(idx / 2) + 1}ম বর্ষ`, `Year ${Math.floor(idx / 2) + 1}`)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Right 5 cols: Campus Contact & Institute Profile */}
        <div className="lg:col-span-5 space-y-6">
          <section className="bg-white/90 backdrop-blur-md border border-slate-200/90 rounded-xl shadow-xs p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {t('BSPI ক্যাম্পাস প্রশাসন ও যোগাযোগ', 'BSPI Administration & Contact')}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {t(BSPI_INSTITUTE.fullNameBn, BSPI_INSTITUTE.fullName)}
              </p>
            </div>

            <div className="space-y-3 text-sm text-slate-700 pt-1">
              <div className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-slate-900">{t('ঠিকানা', 'Address')}</p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {BSPI_INSTITUTE.location}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <Clock className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-slate-900">{t('অফিস সময়', 'Office Hours')}</p>
                  <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
                    {BSPI_INSTITUTE.officeHours}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <Phone className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-slate-900">
                    {t('অধ্যক্ষ ও রেজিস্ট্রার অফিস', 'Principal & Registrar Office')}
                  </p>
                  <p className="text-xs font-mono text-slate-600 mt-0.5 tabular-nums">
                    {BSPI_INSTITUTE.phone}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <Mail className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-slate-900">
                    {t('অফিশিয়াল ইমেইল', 'Official Email')}
                  </p>
                  <p className="text-xs font-mono text-slate-600 mt-0.5">
                    {BSPI_INSTITUTE.email}
                  </p>
                </div>
              </div>
            </div>
          </section>

          <section className="bg-white/90 backdrop-blur-md border border-slate-200/90 rounded-xl shadow-xs p-5 space-y-3">
            <h2 className="text-base font-semibold text-slate-900">
              {t('আপনার একাডেমিক প্রোফাইল', 'Your Academic Profile')}
            </h2>
            <div className="divide-y divide-slate-200/80 text-xs">
              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="text-slate-500">{t('টেকনোলজি', 'Technology')}</span>
                <span className="font-semibold text-slate-900 text-right">
                  {localizeDepartment(profile.department, lang)}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="text-slate-500">{t('শিফট', 'Shift')}</span>
                <span className="font-semibold text-slate-900">
                  {profile.shift ? localizeShift(profile.shift, lang) : t('সকল শিফট', 'All Shifts')}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="text-slate-500">
                  {t('বর্তমান সেমিস্টার', 'Current Semester')}
                </span>
                <span className="font-semibold text-slate-900">
                  {profile.semester
                    ? localizeSemester(profile.semester, lang)
                    : t('উল্লেখ নেই', 'Not specified')}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="text-slate-500">
                  {t('ইনস্টিটিউট কোড', 'Institute Code')}
                </span>
                <span className="font-mono font-semibold text-blue-800 tabular-nums">
                  {BSPI_INSTITUTE.instituteCode}
                </span>
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* Technologies & Department Directory (Strictly 6 BSPI Technologies) */}
      <section className="space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {t(
                'BSPI-এর ৬টি টেকনোলজি ও ডিপার্টমেন্ট ডেস্ক',
                'BSPI 6 Technologies & Department Desks',
              )}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {t(
                'শিফট বা সার্চের মাধ্যমে আপনার ডিপার্টমেন্টের রুটিন, PDF নোটস বা বুকলিস্ট দেখুন',
                'Filter by shift or search to open routines, PDF notes, or booklists for your department',
              )}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
              {(['All', ...SHIFTS] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setDeptShiftFilter(s)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    deptShiftFilter === s
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {s === 'All' ? t('সকল শিফট', 'All Shifts') : localizeShift(s, lang)}
                </button>
              ))}
            </div>

            <div className="relative sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('টেকনোলজি বা কোড খুঁজুন...', 'Search technology or code...')}
                className="w-full pl-9 pr-8 py-2 text-xs bg-white/95 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-slate-400 hover:text-slate-700 cursor-pointer"
                  aria-label={t('সার্চ মুছুন', 'Clear search')}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="grid md:grid-cols-2 gap-4">
          {filteredDepartments.map((dept) => {
            const isUserDept =
              dept.name.toLowerCase() === profile.department.toLowerCase();
            return (
              <article
                key={dept.name}
                className={`bg-white/90 backdrop-blur-md border rounded-xl p-5 flex flex-col justify-between gap-4 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md hover:shadow-blue-950/[0.045] hover:border-blue-300/80 ${
                  isUserDept ? 'border-blue-300' : 'border-slate-200/90'
                }`}
              >
                <div className="space-y-3">
                  <div>
                    <p className="text-xs font-medium text-slate-500 tabular-nums">
                      {dept.shortCode} · {t('কোড', 'Code')} {dept.code} · {dept.shifts}
                      {isUserDept ? ` · ${t('আপনার টেকনোলজি', 'Your Technology')}` : ''}
                    </p>
                    <h3 className="mt-1 text-base font-bold text-slate-900 flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-blue-700 shrink-0" />
                      <span>{localizeDepartment(dept.name, lang)}</span>
                    </h3>
                  </div>

                  <div className="text-xs text-slate-600 space-y-1">
                    <p>
                      <span className="font-semibold text-slate-800">
                        {t('অবস্থান:', 'Location:')}
                      </span>{' '}
                      {dept.wing}
                    </p>
                    <p>
                      <span className="font-semibold text-slate-800">
                        {t('দায়িত্বপ্রাপ্ত:', 'Head:')}
                      </span>{' '}
                      {dept.headTitle} ({dept.contactDesk})
                    </p>
                  </div>

                  <ul className="space-y-1 text-xs text-slate-600 pt-1">
                    {dept.highlights.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <span className="text-blue-700 font-bold" aria-hidden="true">
                          ·
                        </span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-3 border-t border-slate-200/80 flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => onNavigateWithDepartment('routines', dept.name)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>{t('ক্লাস রুটিন', 'Class Routine')}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigateWithDepartment('notes', dept.name)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>{t('স্টাডি PDF', 'Study PDFs')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const match = BSPI_DEPARTMENTS.find(
                        (d) => d === dept.name,
                      );
                      if (match) {
                        setBooklistDept(match);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50/70 text-xs font-medium text-blue-800 hover:bg-blue-100/70 transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>{t('বুকলিস্ট দেখুন', 'View Booklist')}</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
