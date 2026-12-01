import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { BSPI_DEPARTMENTS, type NoticeCategory, type UserRole } from '../types';

export type AppLanguage = 'bn' | 'en';

const STORAGE_KEY = 'campusos_lang';

interface LanguageContextValue {
  lang: AppLanguage;
  setLang: (next: AppLanguage) => void;
  toggleLang: () => void;
  t: (bn: string, en: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

function readInitialLanguage(): AppLanguage {
  if (typeof window === 'undefined') return 'bn';
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'bn') {
      return saved;
    }
  } catch {
    // Ignore storage restriction
  }
  return 'bn';
}

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<AppLanguage>(readInitialLanguage);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang === 'bn' ? 'bn' : 'en';
    }
    try {
      window.localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // Ignore storage restriction
    }
  }, [lang]);

  const setLang = useCallback((next: AppLanguage) => {
    setLangState(next);
  }, []);

  const toggleLang = useCallback(() => {
    setLangState((curr) => (curr === 'bn' ? 'en' : 'bn'));
  }, []);

  const t = useCallback(
    (bn: string, en: string) => (lang === 'bn' ? bn : en),
    [lang],
  );

  const value = useMemo(
    () => ({ lang, setLang, toggleLang, t }),
    [lang, setLang, toggleLang, t],
  );

  return (
    <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within LanguageProvider');
  }
  return ctx;
}

export function LanguageToggle({
  className = '',
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  const { lang, setLang } = useLanguage();

  return (
    <div
      role="group"
      aria-label="Language switch"
      className={`inline-flex items-center p-0.5 rounded-lg bg-slate-100 border border-slate-200/90 shrink-0 ${className}`}
    >
      <button
        type="button"
        onClick={() => setLang('bn')}
        aria-pressed={lang === 'bn'}
        className={`px-2.5 ${compact ? 'py-1' : 'py-1.5'} rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
          lang === 'bn'
            ? 'bg-white text-slate-900 shadow-2xs'
            : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        বাংলা
      </button>
      <button
        type="button"
        onClick={() => setLang('en')}
        aria-pressed={lang === 'en'}
        className={`px-2.5 ${compact ? 'py-1' : 'py-1.5'} rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
          lang === 'en'
            ? 'bg-white text-slate-900 shadow-2xs'
            : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        EN
      </button>
    </div>
  );
}

const SHIFT_BN_MAP: Record<string, string> = {
  '1st Shift': '১ম শিফট',
  '2nd Shift': '২য় শিফট',
  'Both Shifts': 'উভয় শিফট (১ম ও ২য়)',
};

export function localizeShift(
  shift: string | undefined | null,
  lang: AppLanguage,
): string {
  if (!shift) return '';
  if (lang === 'en') return shift;
  return SHIFT_BN_MAP[shift] ?? shift;
}

const SEMESTER_BN_MAP: Record<string, string> = {
  '1st Semester': '১ম সেমিস্টার',
  '2nd Semester': '২য় সেমিস্টার',
  '3rd Semester': '৩য় সেমিস্টার',
  '4th Semester': '৪র্থ সেমিস্টার',
  '5th Semester': '৫ম সেমিস্টার',
  '6th Semester': '৬ষ্ঠ সেমিস্টার',
  '7th Semester': '৭ম সেমিস্টার',
  '8th Semester': '৮ম সেমিস্টার',
};

export function localizeSemester(
  semester: string | undefined | null,
  lang: AppLanguage,
): string {
  if (!semester) return '';
  if (lang === 'en') return semester;
  return SEMESTER_BN_MAP[semester] ?? semester;
}

export function localizeRole(role: UserRole, lang: AppLanguage): string {
  if (lang === 'en') {
    switch (role) {
      case 'admin':
        return 'Super Admin';
      case 'manager':
        return 'Campus Manager';
      case 'teacher':
        return 'Teacher';
      default:
        return 'Student';
    }
  }
  switch (role) {
    case 'admin':
      return 'সুপার অ্যাডমিন';
    case 'manager':
      return 'ক্যাম্পাস ম্যানেজার';
    case 'teacher':
      return 'শিক্ষক';
    default:
      return 'শিক্ষার্থী';
  }
}

const WEEKDAY_BN_MAP: Record<string, string> = {
  Sunday: 'রবিবার',
  Monday: 'সোমবার',
  Tuesday: 'মঙ্গলবার',
  Wednesday: 'বুধবার',
  Thursday: 'বৃহস্পতিবার',
  Friday: 'শুক্রবার',
  Saturday: 'শনিবার',
};

const WEEKDAY_BN_SHORT_MAP: Record<string, string> = {
  Sunday: 'রবি',
  Monday: 'সোম',
  Tuesday: 'মঙ্গল',
  Wednesday: 'বুধ',
  Thursday: 'বৃহঃ',
  Friday: 'শুক্র',
  Saturday: 'শনি',
};

export function localizeWeekday(
  day: string,
  lang: AppLanguage,
  short = false,
): string {
  if (lang === 'en') return short ? day.slice(0, 3) : day;
  if (short) return WEEKDAY_BN_SHORT_MAP[day] ?? day.slice(0, 3);
  return WEEKDAY_BN_MAP[day] ?? day;
}

const NOTICE_CATEGORY_BN_MAP: Record<NoticeCategory, string> = {
  Academic: 'একাডেমিক',
  Exam: 'পরীক্ষা',
  Admission: 'ভর্তি',
  'Stipend/Upobritti': 'উপবৃত্তি',
  General: 'সাধারণ',
};

export function localizeNoticeCategory(
  category: NoticeCategory,
  lang: AppLanguage,
): string {
  if (lang === 'en') return category;
  return NOTICE_CATEGORY_BN_MAP[category] ?? category;
}

const DEPARTMENT_BN_MAP: Record<string, string> = {
  [BSPI_DEPARTMENTS[0]]: 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি',
  [BSPI_DEPARTMENTS[1]]: 'ইলেকট্রিক্যাল টেকনোলজি',
  [BSPI_DEPARTMENTS[2]]: 'মেকানিক্যাল টেকনোলজি',
  [BSPI_DEPARTMENTS[3]]: 'অটোমোবাইল টেকনোলজি',
  [BSPI_DEPARTMENTS[4]]: 'কনস্ট্রাকশন টেকনোলজি',
  [BSPI_DEPARTMENTS[5]]: 'সিভিল (উড) টেকনোলজি',
};

export function localizeDepartment(dept: string, lang: AppLanguage): string {
  if (lang === 'en') return dept;
  return DEPARTMENT_BN_MAP[dept] ?? dept;
}

export function formatAppDate(
  iso: string | undefined,
  lang: AppLanguage,
  options: Intl.DateTimeFormatOptions = {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  },
): string {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-US', options).format(
      new Date(iso),
    );
  } catch {
    return iso;
  }
}
