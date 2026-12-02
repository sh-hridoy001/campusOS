import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

export type CampusThemeId =
  | 'kaptai-emerald'
  | 'midnight-obsidian'
  | 'warm-sand'
  | 'kaptai-lake-teal'
  | 'cyber-carbon'
  | 'royal-academic';

export const THEME_STORAGE_KEY = 'campusos_theme_v1';
export const DEFAULT_CAMPUS_THEME: CampusThemeId = 'kaptai-emerald';

export interface CampusThemeMeta {
  id: CampusThemeId;
  nameEn: string;
  nameBn: string;
  subtitleEn: string;
  subtitleBn: string;
  isDark: boolean;
  metaThemeColor: string;
  swatchBg: string;
  swatchNav: string;
  swatchPill: string;
  swatchAccent: string;
}

export const CAMPUS_THEMES: readonly CampusThemeMeta[] = [
  {
    id: 'kaptai-emerald',
    nameEn: 'Kaptai Emerald',
    nameBn: 'কাপ্তাই এমারেল্ড',
    subtitleEn: 'Crisp light & emerald',
    subtitleBn: 'স্বচ্ছ লাইট ও এমারেল্ড',
    isDark: false,
    metaThemeColor: '#F8FAFC',
    swatchBg: '#F8FAFC',
    swatchNav: '#FFFFFF',
    swatchPill: '#0F172A',
    swatchAccent: '#059669',
  },
  {
    id: 'midnight-obsidian',
    nameEn: 'Midnight Obsidian',
    nameBn: 'মিডনাইট অবসিডিয়ান',
    subtitleEn: 'Deep obsidian & indigo',
    subtitleBn: 'ডার্ক ও ইলেকট্রিক ইন্ডিগো',
    isDark: true,
    metaThemeColor: '#0B0F19',
    swatchBg: '#0B0F19',
    swatchNav: '#1E293B',
    swatchPill: '#FFFFFF',
    swatchAccent: '#6366F1',
  },
  {
    id: 'warm-sand',
    nameEn: 'Warm Sand',
    nameBn: 'ওয়ার্ম স্যান্ড',
    subtitleEn: 'Editorial paper & charcoal',
    subtitleBn: 'এডিটোরিয়াল পেপার ও চারকোল',
    isDark: false,
    metaThemeColor: '#F5F2EB',
    swatchBg: '#F5F2EB',
    swatchNav: '#FAF8F4',
    swatchPill: '#18181B',
    swatchAccent: '#18181B',
  },
  {
    id: 'kaptai-lake-teal',
    nameEn: 'Kaptai Lake Teal',
    nameBn: 'কাপ্তাই লেক টিল',
    subtitleEn: 'Calm mint & lake teal',
    subtitleBn: 'শান্ত মিন্ট ও লেক টিল',
    isDark: false,
    metaThemeColor: '#F0FDFA',
    swatchBg: '#F0FDFA',
    swatchNav: '#FFFFFF',
    swatchPill: '#134E4A',
    swatchAccent: '#0D9488',
  },
  {
    id: 'cyber-carbon',
    nameEn: 'Cyber Carbon',
    nameBn: 'সাইবার কার্বন',
    subtitleEn: 'True carbon & emerald',
    subtitleBn: 'ট্রু কার্বন ও এমারেল্ড',
    isDark: true,
    metaThemeColor: '#09090B',
    swatchBg: '#09090B',
    swatchNav: '#18181B',
    swatchPill: '#FFFFFF',
    swatchAccent: '#10B981',
  },
  {
    id: 'royal-academic',
    nameEn: 'Royal Academic',
    nameBn: 'রয়্যাল অ্যাকাডেমিক',
    subtitleEn: 'Classic slate & royal blue',
    subtitleBn: 'ক্লাসিক স্লেট ও রয়্যাল ব্লু',
    isDark: false,
    metaThemeColor: '#F8FAFC',
    swatchBg: '#F8FAFC',
    swatchNav: '#FFFFFF',
    swatchPill: '#1E3A8A',
    swatchAccent: '#1D4ED8',
  },
] as const;

export function isCampusThemeId(value: unknown): value is CampusThemeId {
  return (
    value === 'kaptai-emerald' ||
    value === 'midnight-obsidian' ||
    value === 'warm-sand' ||
    value === 'kaptai-lake-teal' ||
    value === 'cyber-carbon' ||
    value === 'royal-academic'
  );
}

export function getCampusThemeMeta(themeId: CampusThemeId): CampusThemeMeta {
  return (
    CAMPUS_THEMES.find((item) => item.id === themeId) ?? CAMPUS_THEMES[0]
  );
}

export function readStoredTheme(): CampusThemeId {
  if (typeof window === 'undefined') return DEFAULT_CAMPUS_THEME;
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isCampusThemeId(raw) ? raw : DEFAULT_CAMPUS_THEME;
  } catch {
    return DEFAULT_CAMPUS_THEME;
  }
}

export function applyThemeToDocument(themeId: CampusThemeId): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const meta = getCampusThemeMeta(themeId);

  root.setAttribute('data-theme', themeId);
  if (meta.isDark) {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }

  const themeColorMeta = document.querySelector('meta[name="theme-color"]');
  if (themeColorMeta) {
    themeColorMeta.setAttribute('content', meta.metaThemeColor);
  }
}

// Apply stored theme synchronously on module load to avoid initial flash
if (typeof document !== 'undefined') {
  applyThemeToDocument(readStoredTheme());
}

interface ThemeContextValue {
  theme: CampusThemeId;
  setTheme: (next: CampusThemeId) => void;
  activeThemeMeta: CampusThemeMeta;
  themes: readonly CampusThemeMeta[];
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<CampusThemeId>(() => readStoredTheme());

  useEffect(() => {
    applyThemeToDocument(theme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage quota / privacy mode failures
    }
  }, [theme]);

  // GPU-friendly cursor spotlight tracking strictly on fine-pointer desktop devices
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const finePointer = window.matchMedia?.('(pointer: fine)');
    if (!finePointer?.matches) return;

    let rafId = 0;
    let pendingEvent: MouseEvent | null = null;

    const updateCoordinates = () => {
      rafId = 0;
      const evt = pendingEvent;
      pendingEvent = null;
      if (!evt) return;

      const target = evt.target as Element | null;
      const card = target?.closest?.('.campus-spotlight-card') as HTMLElement | null;
      if (!card) return;

      const rect = card.getBoundingClientRect();
      card.style.setProperty('--mouse-x', `${evt.clientX - rect.left}px`);
      card.style.setProperty('--mouse-y', `${evt.clientY - rect.top}px`);
    };

    const handlePointerMove = (evt: MouseEvent) => {
      const target = evt.target as Element | null;
      if (!target?.closest?.('.campus-spotlight-card')) return;
      pendingEvent = evt;
      if (!rafId) {
        rafId = window.requestAnimationFrame(updateCoordinates);
      }
    };

    document.addEventListener('mousemove', handlePointerMove, { passive: true });
    return () => {
      document.removeEventListener('mousemove', handlePointerMove);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const setTheme = useCallback((next: CampusThemeId) => {
    setThemeState(next);
  }, []);

  const activeThemeMeta = useMemo(() => getCampusThemeMeta(theme), [theme]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      setTheme,
      activeThemeMeta,
      themes: CAMPUS_THEMES,
    }),
    [theme, setTheme, activeThemeMeta],
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return ctx;
}
