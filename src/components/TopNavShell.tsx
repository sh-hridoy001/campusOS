import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Building2,
  CalendarDays,
  Check,
  ChevronDown,
  GraduationCap,
  IdCard,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  MessageSquareWarning,
  PackageSearch,
  Palette,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserCircle2,
  Users,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useLanguage, LanguageToggle, localizeDepartment, localizeRole } from '../lib/i18n';
import { useTheme, type CampusThemeId } from '../lib/theme';
import type { ActiveTab, UserProfile, UserRole } from '../types';
import { AvatarBadge } from './BioDataModal';
import { PWAInstallButton } from './PWAComponents';

interface BspiCrestBadgeProps {
  size?: 'sm' | 'md';
}

export function BspiCrestBadge({ size = 'md' }: BspiCrestBadgeProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const boxClass = size === 'sm' ? 'w-8 h-8 rounded-xl' : 'w-9 h-9 rounded-xl';
  const imgClass = size === 'sm' ? 'w-7 h-7' : 'w-8 h-8';

  return (
    <span
      data-preserve-surface="true"
      className={`${boxClass} p-0.5 shrink-0 flex items-center justify-center overflow-hidden shadow-xs campus-theme-transition`}
      style={{
        backgroundColor: 'rgba(255, 255, 255, 0.90)',
        border: '1px solid rgba(255, 255, 255, 0.35)',
      }}
    >
      {!imgFailed ? (
        <img
          src="/assets/aistudio/image_2addb179.png"
          alt="Bangladesh Sweden Polytechnic Institute (BSPI) crest"
          className={`${imgClass} object-contain select-none`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
        />
      ) : (
        <span
          className="text-[10px] font-bold tracking-tight"
          style={{ color: '#1E3A8A' }}
        >
          BSPI
        </span>
      )}
    </span>
  );
}

interface ThemeSwitcherProps {
  compact?: boolean;
  align?: 'left' | 'right';
}

export function ThemeSwitcher({
  compact = false,
  align = 'right',
}: ThemeSwitcherProps) {
  const { theme, setTheme, activeThemeMeta, themes } = useTheme();
  const { lang, t } = useLanguage();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    function onPointerDown(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [open]);

  const handleSelect = (next: CampusThemeId) => {
    setTheme(next);
    setOpen(false);
  };

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={t('থিম পরিবর্তন করুন', 'Switch Theme')}
        className={`campus-theme-transition campus-nav-control inline-flex items-center justify-center gap-1.5 rounded-full border text-xs font-medium cursor-pointer active:scale-[0.98] whitespace-nowrap shrink-0 ${
          compact ? 'h-8 px-2.5' : 'h-9 px-3'
        }`}
      >
        <span
          data-preserve-surface="true"
          className="w-2.5 h-2.5 rounded-full shrink-0 ring-1 ring-black/10 dark:ring-white/20"
          style={{ backgroundColor: activeThemeMeta.swatchAccent }}
          aria-hidden="true"
        />
        {!compact && (
          <span className="hidden xl:inline">
            {lang === 'bn' ? activeThemeMeta.nameBn : activeThemeMeta.nameEn}
          </span>
        )}
        {compact && <Palette className="w-3.5 h-3.5 opacity-75" />}
        <ChevronDown
          className={`w-3.5 h-3.5 opacity-60 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            aria-label={t('থিম তালিকা', 'Theme options')}
            initial={{ opacity: 0, y: 6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.97 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className={`absolute top-full mt-2 w-72 sm:w-[376px] max-h-[75vh] overflow-y-auto rounded-2xl border p-2 z-50 campus-glass-popover ${
              align === 'right' ? 'right-0' : 'left-0'
            }`}
          >
            <div className="px-2 py-1 mb-1 flex items-center justify-between gap-2">
              <p
                className="text-[11px] font-semibold tracking-wide"
                style={{ color: 'var(--campus-text-muted)' }}
              >
                {t('৬টি কিউরেটেড থিম', '6 Curated Themes')}
              </p>
              <span
                className="text-[10px] font-medium tabular-nums"
                style={{ color: 'var(--campus-text-muted)' }}
              >
                {lang === 'bn' ? activeThemeMeta.nameBn : activeThemeMeta.nameEn}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {themes.map((item) => {
                const selected = theme === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={selected}
                    onClick={() => handleSelect(item.id)}
                    className="campus-theme-transition w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border text-left cursor-pointer active:scale-[0.98]"
                    style={{
                      backgroundColor: selected
                        ? 'var(--campus-accent-soft)'
                        : 'transparent',
                      borderColor: selected
                        ? 'var(--campus-accent-border)'
                        : 'transparent',
                      color: 'var(--campus-text)',
                    }}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        data-preserve-surface="true"
                        className="w-7 h-7 rounded-lg border flex items-center justify-center gap-0.5 shrink-0 shadow-2xs"
                        style={{
                          backgroundColor: item.swatchBg,
                          borderColor: 'rgba(148, 163, 184, 0.35)',
                        }}
                        aria-hidden="true"
                      >
                        <span
                          data-preserve-surface="true"
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: item.swatchPill }}
                        />
                        <span
                          data-preserve-surface="true"
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: item.swatchAccent }}
                        />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">
                          {lang === 'bn' ? item.nameBn : item.nameEn}
                        </p>
                        <p
                          className="text-[10px] truncate"
                          style={{ color: 'var(--campus-text-muted)' }}
                        >
                          {lang === 'bn' ? item.subtitleBn : item.subtitleEn}
                        </p>
                      </div>
                    </div>
                    {selected && (
                      <Check
                        className="w-3.5 h-3.5 shrink-0"
                        style={{ color: 'var(--campus-accent-text)' }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

type DesktopDropdownId = 'directory' | 'resources' | 'profile' | null;

interface TopNavBarProps {
  profile: UserProfile;
  trustedRole: UserRole;
  activeTab: ActiveTab;
  currentUserPhoto?: string;
  urgentCount: number;
  workspaceLoading: boolean;
  onSelectTab: (tab: ActiveTab) => void;
  onOpenMobileDrawer: () => void;
  onOpenProfile: () => void;
  onOpenBioCard: () => void;
  onSyncWorkspace: () => void;
  onSignOut: () => void;
}

export function TopNavBar({
  profile,
  trustedRole,
  activeTab,
  currentUserPhoto,
  urgentCount,
  workspaceLoading,
  onSelectTab,
  onOpenMobileDrawer,
  onOpenProfile,
  onOpenBioCard,
  onSyncWorkspace,
  onSignOut,
}: TopNavBarProps) {
  const { lang, t } = useLanguage();
  const [openDropdown, setOpenDropdown] = useState<DesktopDropdownId>(null);
  const navBarRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!openDropdown) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpenDropdown(null);
    }
    function onPointerDown(e: MouseEvent) {
      if (
        navBarRef.current &&
        !navBarRef.current.contains(e.target as Node)
      ) {
        setOpenDropdown(null);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [openDropdown]);

  const isDirectoryActive =
    activeTab === 'student-directory' ||
    activeTab === 'teacher-directory' ||
    activeTab === 'directory';
  const isResourcesActive =
    activeTab === 'notes' ||
    activeTab === 'lost-found' ||
    activeTab === 'complaint-box';

  const activeCapsuleKey: string | null =
    activeTab === 'overview'
      ? 'overview'
      : activeTab === 'routines'
        ? 'routines'
        : activeTab === 'notices'
          ? 'notices'
          : isDirectoryActive
            ? 'directory-group'
            : isResourcesActive
              ? 'resources-group'
              : activeTab === 'teacher-panel' || activeTab === 'admin-panel'
                ? 'role-panel'
                : null;

  const firstName =
    profile.full_name.trim().split(/\s+/)[0] || profile.full_name;

  const navigateAndClose = (tab: ActiveTab) => {
    onSelectTab(tab);
    setOpenDropdown(null);
  };

  const renderCapsulePill = (
    pillKey: string,
    active: boolean,
    label: string,
    onClick: () => void,
    options?: {
      icon?: React.ReactNode;
      hasChevron?: boolean;
      expanded?: boolean;
      urgentDot?: boolean;
    },
  ) => (
    <button
      key={pillKey}
      type="button"
      onClick={onClick}
      data-active={active ? 'true' : 'false'}
      aria-expanded={options?.expanded}
      className="campus-theme-transition campus-capsule-tab relative inline-flex items-center justify-center gap-1.5 h-7 px-3 xl:px-3.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98]"
      style={{
        color: active
          ? 'var(--campus-active-pill-text)'
          : 'var(--campus-text-secondary)',
      }}
    >
      {active && (
        <motion.span
          layoutId="desktop-top-pill"
          data-preserve-surface="true"
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="absolute inset-0 rounded-full shadow-xs"
          style={{ backgroundColor: 'var(--campus-active-pill)' }}
          aria-hidden="true"
        />
      )}
      {options?.icon && (
        <span className="relative z-10 flex items-center">{options.icon}</span>
      )}
      <span className="relative z-10">{label}</span>
      {options?.urgentDot && (
        <span
          data-preserve-surface="true"
          className="relative z-10 w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse"
          aria-label={t('জরুরি নোটিশ সক্রিয়', 'Urgent notice active')}
        />
      )}
      {options?.hasChevron && (
        <ChevronDown
          className={`relative z-10 w-3.5 h-3.5 opacity-75 transition-transform duration-150 ${
            options.expanded ? 'rotate-180' : ''
          }`}
        />
      )}
    </button>
  );

  return (
    <header
      ref={navBarRef}
      className="sticky top-0 lg:top-3 z-40 w-full lg:px-6 xl:px-8"
    >
      {/* Desktop Floating Top Pill Navigation Bar */}
      <div className="hidden lg:flex max-w-7xl mx-auto h-14 px-3.5 xl:px-4 rounded-2xl border campus-glass-nav campus-theme-transition items-center justify-between gap-3">
        {/* Left: Official BSPI Crest Logo, CampusOS Title & BSPI Kaptai Badge (10px spacing) */}
        <button
          type="button"
          onClick={() => navigateAndClose('overview')}
          className="inline-flex items-center gap-2.5 shrink-0 cursor-pointer active:scale-[0.98] transition-transform"
        >
          <BspiCrestBadge size="md" />
          <span className="inline-flex items-center gap-2.5 whitespace-nowrap">
            <span
              className="font-display font-bold text-base tracking-tight leading-none"
              style={{ color: 'var(--campus-text)' }}
            >
              CampusOS
            </span>
            <span
              className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold tracking-tight border"
              style={{
                backgroundColor: 'var(--campus-accent-soft)',
                borderColor: 'var(--campus-accent-border)',
                color: 'var(--campus-accent-text)',
              }}
            >
              BSPI Kaptai
            </span>
          </span>
        </button>

        {/* Center: Frosted Capsule Pill Container */}
        <nav
          aria-label={t('প্রধান নেভিগেশন', 'Primary navigation')}
          className="relative flex items-center gap-0.5 h-9 p-1 rounded-full border campus-glass-capsule campus-theme-transition"
        >
          {renderCapsulePill(
            'overview',
            activeCapsuleKey === 'overview',
            t('ওভারভিউ', 'Overview'),
            () => navigateAndClose('overview'),
          )}

          {renderCapsulePill(
            'routines',
            activeCapsuleKey === 'routines',
            t('রুটিন', 'Routine'),
            () => navigateAndClose('routines'),
          )}

          {renderCapsulePill(
            'notices',
            activeCapsuleKey === 'notices',
            t('নোটিশ', 'Notice'),
            () => navigateAndClose('notices'),
            { urgentDot: urgentCount > 0 },
          )}

          {/* Directory Dropdown Group */}
          <div className="relative">
            {renderCapsulePill(
              'directory-group',
              activeCapsuleKey === 'directory-group',
              t('ডিরেক্টরি', 'Directory'),
              () =>
                setOpenDropdown((curr) =>
                  curr === 'directory' ? null : 'directory',
                ),
              { hasChevron: true, expanded: openDropdown === 'directory' },
            )}

            <AnimatePresence>
              {openDropdown === 'directory' && (
                <motion.div
                  role="menu"
                  initial={{ opacity: 0, y: 8, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.97 }}
                  transition={{ duration: 0.16, ease: 'easeOut' }}
                  className="absolute left-0 top-full mt-2.5 w-60 rounded-2xl border p-1.5 z-50 campus-glass-popover"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => navigateAndClose('student-directory')}
                    className="campus-theme-transition w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-left cursor-pointer active:scale-[0.99]"
                    style={{
                      backgroundColor:
                        activeTab === 'student-directory'
                          ? 'var(--campus-accent-soft)'
                          : 'transparent',
                      color:
                        activeTab === 'student-directory'
                          ? 'var(--campus-accent-text)'
                          : 'var(--campus-text)',
                    }}
                  >
                    <Users className="w-4 h-4 shrink-0 opacity-80" />
                    <span>{t('শিক্ষার্থী ডিরেক্টরি', 'Student Directory')}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => navigateAndClose('teacher-directory')}
                    className="campus-theme-transition w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-left cursor-pointer active:scale-[0.99]"
                    style={{
                      backgroundColor:
                        activeTab === 'teacher-directory'
                          ? 'var(--campus-accent-soft)'
                          : 'transparent',
                      color:
                        activeTab === 'teacher-directory'
                          ? 'var(--campus-accent-text)'
                          : 'var(--campus-text)',
                    }}
                  >
                    <GraduationCap className="w-4 h-4 shrink-0 opacity-80" />
                    <span>{t('শিক্ষক ডিরেক্টরি', 'Faculty Directory')}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => navigateAndClose('directory')}
                    className="campus-theme-transition w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-left cursor-pointer active:scale-[0.99]"
                    style={{
                      backgroundColor:
                        activeTab === 'directory'
                          ? 'var(--campus-accent-soft)'
                          : 'transparent',
                      color:
                        activeTab === 'directory'
                          ? 'var(--campus-accent-text)'
                          : 'var(--campus-text)',
                    }}
                  >
                    <Building2 className="w-4 h-4 shrink-0 opacity-80" />
                    <span>{t('বুকলিস্ট ও BTEB ২০২২', 'Booklist & BTEB 2022')}</span>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Resources Dropdown Group */}
          <div className="relative">
            {renderCapsulePill(
              'resources-group',
              activeCapsuleKey === 'resources-group',
              t('রিসোর্স', 'Resources'),
              () =>
                setOpenDropdown((curr) =>
                  curr === 'resources' ? null : 'resources',
                ),
              { hasChevron: true, expanded: openDropdown === 'resources' },
            )}

            <AnimatePresence>
              {openDropdown === 'resources' && (
                <motion.div
                  role="menu"
                  initial={{ opacity: 0, y: 8, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.97 }}
                  transition={{ duration: 0.16, ease: 'easeOut' }}
                  className="absolute left-0 top-full mt-2.5 w-52 rounded-2xl border p-1.5 z-50 campus-glass-popover"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => navigateAndClose('notes')}
                    className="campus-theme-transition w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-left cursor-pointer active:scale-[0.99]"
                    style={{
                      backgroundColor:
                        activeTab === 'notes'
                          ? 'var(--campus-accent-soft)'
                          : 'transparent',
                      color:
                        activeTab === 'notes'
                          ? 'var(--campus-accent-text)'
                          : 'var(--campus-text)',
                    }}
                  >
                    <BookOpen className="w-4 h-4 shrink-0 opacity-80" />
                    <span>{t('PDF নোটস', 'PDF Notes')}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => navigateAndClose('lost-found')}
                    className="campus-theme-transition w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-left cursor-pointer active:scale-[0.99]"
                    style={{
                      backgroundColor:
                        activeTab === 'lost-found'
                          ? 'var(--campus-accent-soft)'
                          : 'transparent',
                      color:
                        activeTab === 'lost-found'
                          ? 'var(--campus-accent-text)'
                          : 'var(--campus-text)',
                    }}
                  >
                    <PackageSearch className="w-4 h-4 shrink-0 opacity-80" />
                    <span>{t('হারানো ও পাওয়া', 'Lost & Found')}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => navigateAndClose('complaint-box')}
                    className="campus-theme-transition w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-left cursor-pointer active:scale-[0.99]"
                    style={{
                      backgroundColor:
                        activeTab === 'complaint-box'
                          ? 'var(--campus-accent-soft)'
                          : 'transparent',
                      color:
                        activeTab === 'complaint-box'
                          ? 'var(--campus-accent-text)'
                          : 'var(--campus-text)',
                    }}
                  >
                    <MessageSquareWarning className="w-4 h-4 shrink-0 opacity-80" />
                    <span>{t('অভিযোগ বক্স', 'Complaint Box')}</span>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Role-Specific Tab (Teacher / Admin / Manager) */}
          {trustedRole === 'teacher' &&
            renderCapsulePill(
              'role-panel',
              activeCapsuleKey === 'role-panel',
              t('শিক্ষক প্যানেল', 'Teacher'),
              () => navigateAndClose('teacher-panel'),
              { icon: <GraduationCap className="w-3.5 h-3.5" /> },
            )}

          {(trustedRole === 'admin' || trustedRole === 'manager') &&
            renderCapsulePill(
              'role-panel',
              activeCapsuleKey === 'role-panel',
              trustedRole === 'admin'
                ? t('অ্যাডমিন', 'Admin')
                : t('ম্যানেজার', 'Manager'),
              () => navigateAndClose('admin-panel'),
              { icon: <ShieldCheck className="w-3.5 h-3.5" /> },
            )}
        </nav>

        {/* Right: Theme Switcher, AI Assistant Quick-Trigger & Profile Menu */}
        <div className="flex items-center gap-2 shrink-0">
          <ThemeSwitcher />

          <button
            type="button"
            onClick={() => navigateAndClose('assistant')}
            data-preserve-surface={activeTab === 'assistant' ? 'true' : undefined}
            className="campus-theme-transition inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-full border text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] hover:brightness-95 dark:hover:brightness-110"
            style={
              activeTab === 'assistant'
                ? {
                    backgroundColor: 'var(--campus-accent)',
                    borderColor: 'var(--campus-accent)',
                    color: '#FFFFFF',
                  }
                : {
                    backgroundColor: 'var(--campus-accent-soft)',
                    borderColor: 'var(--campus-accent-border)',
                    color: 'var(--campus-accent-text)',
                  }
            }
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>{t('AI অ্যাসিস্ট্যান্ট', 'AI Assistant')}</span>
          </button>

          {/* Profile Avatar & Account Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() =>
                setOpenDropdown((curr) => (curr === 'profile' ? null : 'profile'))
              }
              aria-expanded={openDropdown === 'profile'}
              aria-haspopup="menu"
              aria-label={t('প্রোফাইল ও সেটিংস', 'Profile & Settings')}
              className="campus-theme-transition campus-nav-control inline-flex items-center justify-center gap-2 h-9 pl-1.5 pr-2.5 rounded-full border text-xs font-medium cursor-pointer active:scale-[0.98]"
            >
              <AvatarBadge
                name={profile.full_name}
                photoUrl={currentUserPhoto}
                size="sm"
              />
              <span className="hidden xl:inline max-w-[90px] truncate">
                {firstName}
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 opacity-60 transition-transform duration-150 ${
                  openDropdown === 'profile' ? 'rotate-180' : ''
                }`}
              />
            </button>

            <AnimatePresence>
              {openDropdown === 'profile' && (
                <motion.div
                  role="menu"
                  initial={{ opacity: 0, y: 8, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.97 }}
                  transition={{ duration: 0.16, ease: 'easeOut' }}
                  className="absolute right-0 top-full mt-2.5 w-72 rounded-2xl border p-2 z-50 campus-glass-popover space-y-2"
                >
                  <div
                    className="px-2.5 py-2 rounded-xl border"
                    style={{
                      backgroundColor: 'var(--campus-surface-subtle)',
                      borderColor: 'var(--campus-border)',
                    }}
                  >
                    <div className="flex items-center gap-2.5">
                      <AvatarBadge
                        name={profile.full_name}
                        photoUrl={currentUserPhoto}
                        size="md"
                      />
                      <div className="min-w-0 flex-1">
                        <p
                          className="text-xs font-bold truncate"
                          style={{ color: 'var(--campus-text)' }}
                        >
                          {profile.full_name}
                        </p>
                        <p
                          className="text-[11px] truncate"
                          style={{ color: 'var(--campus-text-muted)' }}
                        >
                          {localizeRole(trustedRole, lang)} ·{' '}
                          {localizeDepartment(profile.department, lang)}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpenDropdown(null);
                        onOpenProfile();
                      }}
                      className="campus-theme-transition w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-left hover:bg-slate-100/70 cursor-pointer"
                      style={{ color: 'var(--campus-text)' }}
                    >
                      <UserCircle2
                        className="w-4 h-4 shrink-0"
                        style={{ color: 'var(--campus-accent-text)' }}
                      />
                      <span>{t('আমার প্রোফাইল', 'My Profile')}</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpenDropdown(null);
                        onOpenBioCard();
                      }}
                      className="campus-theme-transition w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-left hover:bg-slate-100/70 cursor-pointer"
                      style={{ color: 'var(--campus-text)' }}
                    >
                      <IdCard
                        className="w-4 h-4 shrink-0"
                        style={{ color: 'var(--campus-accent-text)' }}
                      />
                      <span>{t('আমার বায়োডাটা', 'My Bio-Data')}</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onSyncWorkspace();
                        setOpenDropdown(null);
                      }}
                      disabled={workspaceLoading}
                      className="campus-theme-transition w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-left hover:bg-slate-100/70 cursor-pointer disabled:opacity-50"
                      style={{ color: 'var(--campus-text)' }}
                    >
                      <RefreshCw
                        className={`w-4 h-4 shrink-0 ${
                          workspaceLoading ? 'animate-spin' : ''
                        }`}
                        style={{ color: 'var(--campus-accent-text)' }}
                      />
                      <span>{t('ওয়ার্কস্পেস রিফ্রেশ', 'Refresh Workspace')}</span>
                    </button>
                  </div>

                  <div
                    className="pt-2 border-t flex items-center justify-between gap-2 px-1"
                    style={{ borderColor: 'var(--campus-border)' }}
                  >
                    <LanguageToggle compact />
                    <PWAInstallButton compact />
                  </div>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpenDropdown(null);
                      onSignOut();
                    }}
                    className="campus-theme-transition w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold hover:bg-red-50 hover:text-red-700 hover:border-red-200 cursor-pointer active:scale-[0.98]"
                    style={{
                      borderColor: 'var(--campus-border)',
                      color: 'var(--campus-text-secondary)',
                    }}
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{t('লগ আউট', 'Sign Out')}</span>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* Compact Mobile Top Bar */}
      <div className="flex lg:hidden h-13 px-3.5 border-b campus-glass-nav campus-theme-transition items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileDrawer}
            className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            style={{ color: 'var(--campus-text)' }}
            aria-label={t('মেনু খুলুন', 'Open navigation menu')}
          >
            <Menu className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => navigateAndClose('overview')}
            className="flex items-center gap-2 min-w-0 cursor-pointer"
          >
            <BspiCrestBadge size="sm" />
            <span
              className="font-display font-bold text-sm tracking-tight truncate"
              style={{ color: 'var(--campus-text)' }}
            >
              CampusOS
            </span>
            <span
              className="hidden sm:inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold border whitespace-nowrap"
              style={{
                backgroundColor: 'var(--campus-accent-soft)',
                borderColor: 'var(--campus-accent-border)',
                color: 'var(--campus-accent-text)',
              }}
            >
              BSPI Kaptai
            </span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <ThemeSwitcher compact align="right" />
          <LanguageToggle compact />
          <button
            type="button"
            onClick={() => navigateAndClose('assistant')}
            data-preserve-surface={activeTab === 'assistant' ? 'true' : undefined}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border text-[11px] font-semibold cursor-pointer active:scale-95"
            style={
              activeTab === 'assistant'
                ? {
                    backgroundColor: 'var(--campus-accent)',
                    borderColor: 'var(--campus-accent)',
                    color: '#FFFFFF',
                  }
                : {
                    backgroundColor: 'var(--campus-accent-soft)',
                    borderColor: 'var(--campus-accent-border)',
                    color: 'var(--campus-accent-text)',
                  }
            }
            aria-label={t('AI অ্যাসিস্ট্যান্ট', 'AI Assistant')}
          >
            <Sparkles className="w-3 h-3" />
            <span>AI</span>
          </button>
          <button
            type="button"
            onClick={onOpenProfile}
            className="rounded-full p-0.5 cursor-pointer active:scale-95"
            aria-label={t('আমার প্রোফাইল', 'My Profile')}
          >
            <AvatarBadge
              name={profile.full_name}
              photoUrl={currentUserPhoto}
              size="sm"
            />
          </button>
        </div>
      </div>
    </header>
  );
}

interface MobileFloatingDockProps {
  trustedRole: UserRole;
  activeTab: ActiveTab;
  urgentCount: number;
  onSelectTab: (tab: ActiveTab) => void;
  onOpenMobileDrawer: () => void;
}

export function MobileFloatingDock({
  trustedRole,
  activeTab,
  urgentCount,
  onSelectTab,
  onOpenMobileDrawer,
}: MobileFloatingDockProps) {
  const { t } = useLanguage();

  const fourthTab: {
    id: ActiveTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  } =
    trustedRole === 'admin' || trustedRole === 'manager'
      ? {
          id: 'admin-panel',
          label: trustedRole === 'admin' ? t('অ্যাডমিন', 'Admin') : t('ম্যানেজার', 'Manager'),
          icon: ShieldCheck,
        }
      : trustedRole === 'teacher'
        ? {
            id: 'teacher-panel',
            label: t('শিক্ষক', 'Faculty'),
            icon: GraduationCap,
          }
        : {
            id: 'student-directory',
            label: t('ডিরেক্টরি', 'Directory'),
            icon: Users,
          };

  const dockItems: Array<{
    key: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    active: boolean;
    urgentDot?: boolean;
    onClick: () => void;
  }> = [
    {
      key: 'overview',
      label: t('হোম', 'Home'),
      icon: LayoutDashboard,
      active: activeTab === 'overview',
      onClick: () => onSelectTab('overview'),
    },
    {
      key: 'routines',
      label: t('রুটিন', 'Routine'),
      icon: CalendarDays,
      active: activeTab === 'routines',
      onClick: () => onSelectTab('routines'),
    },
    {
      key: 'notices',
      label: t('নোটিশ', 'Notice'),
      icon: Megaphone,
      active: activeTab === 'notices',
      urgentDot: urgentCount > 0,
      onClick: () => onSelectTab('notices'),
    },
    {
      key: fourthTab.id,
      label: fourthTab.label,
      icon: fourthTab.icon,
      active:
        activeTab === fourthTab.id ||
        (fourthTab.id === 'student-directory' &&
          (activeTab === 'teacher-directory' || activeTab === 'directory')),
      onClick: () => onSelectTab(fourthTab.id),
    },
    {
      key: 'more',
      label: t('আরও', 'More'),
      icon: Menu,
      active:
        activeTab === 'notes' ||
        activeTab === 'lost-found' ||
        activeTab === 'complaint-box' ||
        (fourthTab.id !== 'student-directory' &&
          (activeTab === 'student-directory' ||
            activeTab === 'teacher-directory' ||
            activeTab === 'directory')),
      onClick: onOpenMobileDrawer,
    },
  ];

  return (
    <nav
      aria-label={t('মোবাইল দ্রুত নেভিগেশন', 'Mobile quick navigation')}
      className="lg:hidden fixed bottom-2.5 inset-x-3 z-30 h-13 rounded-2xl border shadow-lg campus-glass-nav campus-theme-transition grid grid-cols-5 px-1"
    >
      {dockItems.map((item) => {
        const Icon = item.icon;
        return (
          <button
            key={item.key}
            type="button"
            onClick={item.onClick}
            className="relative flex flex-col items-center justify-center gap-0.5 rounded-xl text-[10px] font-semibold transition-colors duration-150 whitespace-nowrap cursor-pointer active:scale-95"
            style={{
              color: item.active
                ? 'var(--campus-accent-text)'
                : 'var(--campus-text-muted)',
            }}
          >
            {item.active && (
              <motion.span
                layoutId="mobile-floating-dock-pill"
                transition={{ duration: 0.2, ease: 'easeOut' }}
                className="absolute inset-1 rounded-xl"
                style={{ backgroundColor: 'var(--campus-accent-soft)' }}
                aria-hidden="true"
              />
            )}
            <span className="relative z-10 flex items-center justify-center">
              <Icon className="w-4 h-4 shrink-0" />
              {item.urgentDot && (
                <span
                  data-preserve-surface="true"
                  className="absolute -top-0.5 -right-1.5 w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse"
                />
              )}
            </span>
            <span className="relative z-10">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
