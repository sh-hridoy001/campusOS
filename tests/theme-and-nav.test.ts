import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  CAMPUS_THEMES,
  DEFAULT_CAMPUS_THEME,
  THEME_STORAGE_KEY,
  getCampusThemeMeta,
  isCampusThemeId,
} from '../src/lib/theme.tsx';

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), 'utf8');
}

test('6 curated themes match exact BSPI CampusOS specs and persistence key', () => {
  assert.equal(THEME_STORAGE_KEY, 'campusos_theme_v1');
  assert.equal(DEFAULT_CAMPUS_THEME, 'kaptai-emerald');
  assert.equal(CAMPUS_THEMES.length, 6);

  const emerald = getCampusThemeMeta('kaptai-emerald');
  assert.equal(emerald.nameEn, 'Kaptai Emerald');
  assert.equal(emerald.isDark, false);
  assert.equal(emerald.swatchBg, '#F8FAFC');
  assert.equal(emerald.swatchPill, '#0F172A');
  assert.equal(emerald.swatchAccent, '#059669');

  const obsidian = getCampusThemeMeta('midnight-obsidian');
  assert.equal(obsidian.nameEn, 'Midnight Obsidian');
  assert.equal(obsidian.isDark, true);
  assert.equal(obsidian.swatchBg, '#0B0F19');
  assert.equal(obsidian.swatchPill, '#FFFFFF');
  assert.equal(obsidian.swatchAccent, '#6366F1');

  const sand = getCampusThemeMeta('warm-sand');
  assert.equal(sand.nameEn, 'Warm Sand');
  assert.equal(sand.isDark, false);
  assert.equal(sand.swatchBg, '#F5F2EB');
  assert.equal(sand.swatchPill, '#18181B');
  assert.equal(sand.swatchAccent, '#18181B');

  const teal = getCampusThemeMeta('kaptai-lake-teal');
  assert.equal(teal.nameEn, 'Kaptai Lake Teal');
  assert.equal(teal.isDark, false);
  assert.equal(teal.swatchBg, '#F0FDFA');
  assert.equal(teal.swatchPill, '#134E4A');
  assert.equal(teal.swatchAccent, '#0D9488');

  const carbon = getCampusThemeMeta('cyber-carbon');
  assert.equal(carbon.nameEn, 'Cyber Carbon');
  assert.equal(carbon.isDark, true);
  assert.equal(carbon.swatchBg, '#09090B');
  assert.equal(carbon.swatchPill, '#FFFFFF');
  assert.equal(carbon.swatchAccent, '#10B981');

  const royal = getCampusThemeMeta('royal-academic');
  assert.equal(royal.nameEn, 'Royal Academic');
  assert.equal(royal.isDark, false);
  assert.equal(royal.swatchBg, '#F8FAFC');
  assert.equal(royal.swatchPill, '#1E3A8A');
  assert.equal(royal.swatchAccent, '#1D4ED8');

  assert.equal(isCampusThemeId('kaptai-lake-teal'), true);
  assert.equal(isCampusThemeId('cyber-carbon'), true);
  assert.equal(isCampusThemeId('royal-academic'), true);
  assert.equal(isCampusThemeId('unknown-theme'), false);
});

test('src/index.css defines @custom-variant dark, 6 theme scopes, 20px saturated frosted glass & fine-pointer spotlight', () => {
  const css = readProjectFile('src/index.css');
  assert.match(css, /@custom-variant\s+dark/);
  assert.match(css, /:root\[data-theme="kaptai-emerald"\]/);
  assert.match(css, /:root\[data-theme="midnight-obsidian"\]/);
  assert.match(css, /:root\[data-theme="warm-sand"\]/);
  assert.match(css, /:root\[data-theme="kaptai-lake-teal"\]/);
  assert.match(css, /:root\[data-theme="cyber-carbon"\]/);
  assert.match(css, /:root\[data-theme="royal-academic"\]/);
  assert.match(css, /rgba\(255,\s*255,\s*255,\s*0\.58\)/);
  assert.match(css, /rgba\(15,\s*23,\s*42,\s*0\.58\)/);
  assert.match(css, /rgba\(255,\s*255,\s*255,\s*0\.40\)/);
  assert.match(css, /rgba\(255,\s*255,\s*255,\s*0\.05\)/);
  assert.match(css, /backdrop-filter:\s*blur\(20px\)\s+saturate\(180%\)/);
  assert.match(css, /0\s+10px\s+30px\s+-10px\s+rgba\(0,\s*0,\s*0,\s*0\.12\)/);
  assert.match(css, /200ms\s+ease-out/);
  assert.match(css, /@media\s*\(pointer:\s*fine\)/);
  assert.match(css, /--mouse-x/);
  assert.match(css, /--mouse-y/);
  assert.match(css, /--campus-spotlight-opacity:\s*0\.04;/);
  assert.match(css, /--campus-spotlight-opacity:\s*0\.12;/);
});

test('App.tsx replaces desktop left sidebar with floating TopNavBar and MobileFloatingDock', () => {
  const appSource = readProjectFile('src/App.tsx');
  assert.doesNotMatch(appSource, /hidden lg:flex lg:flex-col w-64/);
  assert.match(appSource, /<TopNavBar/);
  assert.match(appSource, /<MobileFloatingDock/);
  assert.match(appSource, /duration:\s*0\.2,\s*ease:\s*'easeOut'/);
});

test('TopNavShell.tsx implements BSPI crest logo, 36px aligned controls, pill nav, 200ms indicator & urgent pulse', () => {
  const navSource = readProjectFile('src/components/TopNavShell.tsx');
  assert.equal(
    fs.existsSync(path.join(process.cwd(), 'public/assets/aistudio/image_2addb179.png')),
    true,
  );
  assert.match(navSource, /\/assets\/aistudio\/image_2addb179\.png/);
  assert.match(navSource, /w-9 h-9 rounded-xl/);
  assert.match(navSource, /rgba\(255, 255, 255, 0\.35\)/);
  assert.match(navSource, /BSPI Kaptai/);
  assert.match(navSource, /layoutId="desktop-top-pill"/);
  assert.match(navSource, /duration:\s*0\.2,\s*ease:\s*'easeOut'/);
  assert.match(navSource, /'Overview'/);
  assert.match(navSource, /'Routine'/);
  assert.match(navSource, /'Notice'/);
  assert.match(navSource, /'Directory'/);
  assert.match(navSource, /'Resources'/);
  assert.match(navSource, /'AI Assistant'/);
  assert.match(navSource, /<ThemeSwitcher/);
  assert.match(navSource, /urgentCount\s*>\s*0/);
  assert.match(navSource, /animate-pulse/);
});

test('Routines, Notices, and Overview apply campus-spotlight-card tracking & Overview displays clean hero banner without link repetition', () => {
  const overviewSource = readProjectFile('src/components/OverviewPanel.tsx');
  const routinesSource = readProjectFile('src/components/RoutinesPanel.tsx');
  const noticesSource = readProjectFile('src/components/NoticesPanel.tsx');
  assert.match(routinesSource, /campus-spotlight-card/);
  assert.match(noticesSource, /campus-spotlight-card/);

  assert.match(overviewSource, /rounded-2xl/);
  assert.match(overviewSource, /object-cover object-center/);
  assert.match(overviewSource, /linear-gradient/);
  assert.match(overviewSource, /campus_architecture_hero_1795622865695\.jpg/);
  assert.match(overviewSource, /'Ask AI Assistant'/);
  assert.doesNotMatch(overviewSource, /Quick Campus Actions/);
  assert.doesNotMatch(overviewSource, /Campus Links/);
});
