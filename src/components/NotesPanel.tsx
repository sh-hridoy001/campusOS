import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Download,
  FileText,
  Layers,
  Send,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { BSPI_TECHNOLOGY_BOOKLISTS } from '../data/booklists';
import {
  BSPI_DEPARTMENTS,
  type StudyNoteMeta,
  type UserProfile,
} from '../types';
import {
  askPdfQuestion,
  deleteStudyNote,
  fetchStudyNoteBlobUrl,
  uploadStudyNote,
} from '../lib/api';
import { MarkdownContent } from './MarkdownContent';
import { NotesSkeleton } from './Skeletons';
import { useToast } from './ToastProvider';
import { localizeDepartment, useLanguage } from '../lib/i18n';

interface NotesPanelProps {
  profile: UserProfile;
  accessToken: string;
  notes: StudyNoteMeta[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  initialDepartmentFilter?: string | null;
  onClearInitialDepartment?: () => void;
}

interface QaEntry {
  id: string;
  question: string;
  answer: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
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

export function NotesPanel({
  profile,
  accessToken,
  notes,
  loading,
  onRefresh,
  initialDepartmentFilter,
  onClearInitialDepartment,
}: NotesPanelProps) {
  const { showToast } = useToast();
  const { lang, t } = useLanguage();
  const [deptFilter, setDeptFilter] = useState<string>(
    initialDepartmentFilter || 'All',
  );
  const [showUpload, setShowUpload] = useState(false);
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [department, setDepartment] = useState(profile.department);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeNote, setActiveNote] = useState<StudyNoteMeta | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [qaHistory, setQaHistory] = useState<Record<string, QaEntry[]>>({});

  useEffect(() => {
    if (initialDepartmentFilter) {
      setDeptFilter(initialDepartmentFilter);
      onClearInitialDepartment?.();
    }
  }, [initialDepartmentFilter, onClearInitialDepartment]);

  const deptCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const tech of BSPI_TECHNOLOGY_BOOKLISTS) {
      counts.set(tech.department.toLowerCase(), 0);
    }
    for (const n of notes) {
      const key = n.department.toLowerCase();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }, [notes]);

  const filteredNotes = useMemo(() => {
    if (deptFilter === 'All') return notes;
    return notes.filter(
      (n) => n.department.toLowerCase() === deptFilter.toLowerCase(),
    );
  }, [notes, deptFilter]);

  useEffect(() => {
    if (!activeNote && filteredNotes.length > 0) {
      setActiveNote(filteredNotes[0]);
    } else if (
      activeNote &&
      !filteredNotes.some((n) => n.id === activeNote.id)
    ) {
      setActiveNote(filteredNotes[0] ?? null);
    }
  }, [filteredNotes, activeNote]);

  useEffect(() => {
    let revoked = false;
    let currentUrl: string | null = null;

    async function loadPreview() {
      if (!activeNote) {
        setPreviewUrl(null);
        return;
      }
      setLoadingPreview(true);
      try {
        const url = await fetchStudyNoteBlobUrl(accessToken, activeNote.id);
        if (revoked) {
          URL.revokeObjectURL(url);
          return;
        }
        currentUrl = url;
        setPreviewUrl(url);
      } catch {
        setPreviewUrl(null);
      } finally {
        if (!revoked) setLoadingPreview(false);
      }
    }

    void loadPreview();
    return () => {
      revoked = true;
      if (currentUrl) URL.revokeObjectURL(currentUrl);
    };
  }, [activeNote?.id, accessToken]);

  function handleSelectDepartmentCard(dept: string) {
    setDeptFilter((prev) => (prev === dept ? 'All' : dept));
    setDepartment(dept);
  }

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFile || !title.trim() || !subject.trim()) return;

    setUploading(true);
    setError(null);
    try {
      const base64Data = await fileToBase64(
        selectedFile,
        t('নির্বাচিত ফাইলটি পড়া সম্ভব হয়নি।', 'Unable to read selected file.'),
      );
      const mimeType =
        selectedFile.type ||
        (selectedFile.name.endsWith('.md')
          ? 'text/markdown'
          : selectedFile.name.endsWith('.txt')
            ? 'text/plain'
            : 'application/pdf');

      const created = await uploadStudyNote(accessToken, {
        title: title.trim(),
        subject: subject.trim(),
        department,
        fileName: selectedFile.name,
        mimeType,
        base64Data,
        uploaderName: profile.full_name,
      });

      showToast({
        type: 'success',
        title: t('স্টাডি নোট আপলোড সম্পন্ন হয়েছে', 'Study note uploaded'),
        description: `${created.title} (${localizeDepartment(created.department, lang)})`,
      });
      setTitle('');
      setSubject('');
      setSelectedFile(null);
      setShowUpload(false);
      await onRefresh();
      setActiveNote(created);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : t('স্টাডি ডকুমেন্ট আপলোড করা যায়নি।', 'Failed to upload study document.');
      setError(msg);
      showToast({
        type: 'error',
        title: t('আপলোড ব্যর্থ হয়েছে', 'Upload failed'),
        description: msg,
      });
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(note: StudyNoteMeta) {
    setError(null);
    try {
      await deleteStudyNote(accessToken, note.id);
      await onRefresh();
      showToast({
        type: 'info',
        title: t('ডকুমেন্ট মুছে ফেলা হয়েছে', 'Document deleted'),
        description: note.title,
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : t('ডকুমেন্টটি মুছে ফেলা যায়নি।', 'Unable to delete document.');
      setError(msg);
      showToast({
        type: 'error',
        title: t('মুছতে ব্যর্থ হয়েছে', 'Delete failed'),
        description: msg,
      });
    }
  }

  async function handleAskQuestion(e: React.FormEvent) {
    e.preventDefault();
    if (!activeNote || !question.trim() || asking) return;
    const qText = question.trim();
    setAsking(true);
    setError(null);

    try {
      const answer = await askPdfQuestion(accessToken, activeNote.id, qText);
      setQaHistory((prev) => ({
        ...prev,
        [activeNote.id]: [
          ...(prev[activeNote.id] ?? []),
          { id: `${Date.now()}`, question: qText, answer },
        ],
      }));
      setQuestion('');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : t(
              'Gemini AI দিয়ে ডকুমেন্ট বিশ্লেষণ করা যায়নি।',
              'Could not analyze document with Gemini AI.',
            );
      setError(msg);
      showToast({
        type: 'error',
        title: t('AI বিশ্লেষণ ব্যর্থ হয়েছে', 'AI analysis failed'),
        description: msg,
      });
    } finally {
      setAsking(false);
    }
  }

  const activeQa = activeNote ? qaHistory[activeNote.id] ?? [] : [];
  const activeTechInfo = BSPI_TECHNOLOGY_BOOKLISTS.find(
    (t) => t.department.toLowerCase() === deptFilter.toLowerCase(),
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200/80">
        <div>
          <p className="text-xs font-medium text-slate-500">
            {t(
              'BSPI কাপ্তাই · BTEB প্রবিধান ২০২২ স্টাডি হ্যান্ডআউট ও লেকচার নোট',
              'BSPI Kaptai · BTEB Probidhan 2022 Study Handouts & Lecture Notes',
            )}
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            {t('PDF নোটস ও স্টাডি প্রশ্নোত্তর', 'PDF Notes & Study Q&A')}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 max-w-2xl">
            {t(
              '৬টি টেকনোলজির লেকচার PDF ও হ্যান্ডআউট আপলোড করুন, ব্রাউজারে পড়ুন এবং Gemini AI-কে সরাসরি প্রশ্ন করুন।',
              'Upload lecture PDFs and handouts across BSPI’s 6 technologies, read inline, and ask Gemini AI questions directly.',
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {deptFilter !== 'All' && (
            <button
              type="button"
              onClick={() => setDeptFilter('All')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5 text-blue-700" />
              <span>
                {t('সব টেকনোলজি', 'All Technologies')} ({notes.length})
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (deptFilter !== 'All') {
                setDepartment(deptFilter);
              }
              setShowUpload((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs sm:text-sm font-semibold hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>{t('নতুন PDF আপলোড', 'Upload PDF Note')}</span>
          </button>
        </div>
      </div>

      {/* 6-Technology Card Grid */}
      <section aria-labelledby="notes-dept-grid-heading" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2
            id="notes-dept-grid-heading"
            className="text-xs font-semibold uppercase tracking-wide text-slate-500"
          >
            {t(
              'টেকনোলজি অনুযায়ী নোট ফিল্টার করুন (BSPI-এর ৬টি টেকনোলজি)',
              'Filter Notes by Technology (6 BSPI Technologies)',
            )}
          </h2>
          <span className="text-xs text-slate-500 tabular-nums">
            {t(`মোট ফাইল: ${notes.length}টি`, `Total files: ${notes.length}`)}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {BSPI_TECHNOLOGY_BOOKLISTS.map((tech) => {
            const count = deptCounts.get(tech.department.toLowerCase()) ?? 0;
            const isSelected =
              deptFilter.toLowerCase() === tech.department.toLowerCase();
            return (
              <button
                key={tech.department}
                type="button"
                onClick={() => handleSelectDepartmentCard(tech.department)}
                className={`text-left p-4 rounded-xl border transition-all cursor-pointer flex items-start justify-between gap-3 ${
                  isSelected
                    ? 'bg-blue-50/85 border-blue-600 shadow-xs'
                    : 'bg-white/95 border-slate-200/90 hover:border-blue-300 hover:bg-slate-50/70'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs font-mono font-semibold text-blue-800 tabular-nums">
                    <span>{tech.shortCode}</span>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <span className="text-slate-500">
                      {t('কোড', 'Code')} {tech.techCode}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-bold text-slate-900 truncate">
                    {lang === 'bn' ? tech.nameBn : tech.department}
                  </p>
                  <p className="text-xs text-slate-500 truncate mt-0.5">
                    {lang === 'bn' ? tech.department : tech.nameBn}
                  </p>
                </div>

                <div className="text-right shrink-0">
                  <p className="text-lg font-bold text-slate-900 tabular-nums leading-none">
                    {count}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">PDF</p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {error && (
        <div className="p-4 rounded-xl border border-red-200 bg-red-50 text-red-800 text-sm flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Upload Form */}
      {showUpload && (
        <form
          onSubmit={handleUpload}
          className="bg-white/95 backdrop-blur-md border border-slate-200 rounded-xl shadow-xs p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {t('নতুন স্টাডি ডকুমেন্ট আপলোড করুন', 'Upload Study Document')}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {t(
                  'সর্বোচ্চ ১৫ মেগাবাইট পর্যন্ত PDF, TXT অথবা Markdown ফাইল যুক্ত করা যাবে।',
                  'Upload PDF, TXT, or Markdown files up to 15 MB.',
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowUpload(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              aria-label={t('আপলোড ফর্ম বন্ধ করুন', 'Close upload form')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="note-title"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                {t('ডকুমেন্টের শিরোনাম *', 'Document Title *')}
              </label>
              <input
                id="note-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t(
                  'যেমন: অধ্যায় ৩ — রিলেশনাল ডাটাবেজ স্কিমা',
                  'e.g., Chapter 3 — Relational Database Schema',
                )}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
              />
            </div>

            <div>
              <label
                htmlFor="note-subject"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                {t('বিষয়ের নাম ও BTEB কোড *', 'Subject Name & BTEB Code *')}
              </label>
              <input
                id="note-subject"
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder={t(
                  'যেমন: 28551 · ডাটাবেজ ম্যানেজমেন্ট সিস্টেম',
                  'e.g., 28551 · Database Management System',
                )}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
              />
            </div>

            <div>
              <label
                htmlFor="note-dept"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                {t('টেকনোলজি / ডিপার্টমেন্ট *', 'Technology / Department *')}
              </label>
              <select
                id="note-dept"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
              >
                {BSPI_DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {localizeDepartment(d, lang)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="note-file"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              {t(
                'PDF, TXT অথবা Markdown ফাইল নির্বাচন করুন (সর্বোচ্চ ১৫ MB) *',
                'Select PDF, TXT, or Markdown file (max 15 MB) *',
              )}
            </label>
            <input
              id="note-file"
              type="file"
              required
              accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
              onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
              className="block w-full text-sm text-slate-600 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border file:border-slate-300 file:text-xs file:font-semibold file:bg-slate-50 file:text-slate-700 hover:file:bg-slate-100"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setShowUpload(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {t('বাতিল করুন', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={uploading || !selectedFile}
              className="px-4 py-2 rounded-lg bg-blue-700 text-white text-xs sm:text-sm font-semibold hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
            >
              {uploading
                ? t('আপলোড হচ্ছে...', 'Uploading...')
                : t('ডকুমেন্ট আপলোড করুন', 'Upload Document')}
            </button>
          </div>
        </form>
      )}

      {/* Main Content */}
      {loading ? (
        <NotesSkeleton />
      ) : filteredNotes.length === 0 ? (
        <div className="bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-xl p-10 sm:p-12 text-center">
          <BookOpen className="w-9 h-9 text-slate-300 mx-auto mb-3" />
          <h2 className="text-base font-bold text-slate-900">
            {deptFilter === 'All'
              ? t('এখনো কোনো স্টাডি PDF আপলোড করা হয়নি', 'No study PDFs uploaded yet')
              : t(
                  `${activeTechInfo ? activeTechInfo.nameBn : deptFilter}-এর কোনো PDF এখনো পাওয়া যায়নি`,
                  `No PDFs found for ${activeTechInfo ? activeTechInfo.department : deptFilter}`,
                )}
          </h2>
          <p className="mt-1.5 text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
            {t(
              'BTEB সিলেবাস, ল্যাব ম্যানুয়াল বা ক্লাস লেকচার শিট PDF আকারে আপলোড করুন—যাতে শিক্ষার্থীরা এখানেই পড়ে Gemini AI-কে প্রশ্ন করতে পারে।',
              'Upload BTEB syllabi, lab manuals, or lecture handouts in PDF format so students can read inline and ask Gemini AI.',
            )}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            {deptFilter !== 'All' && (
              <button
                type="button"
                onClick={() => setDeptFilter('All')}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                {t('সব টেকনোলজি দেখুন', 'Show All Technologies')}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (deptFilter !== 'All') setDepartment(deptFilter);
                setShowUpload(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{t('প্রথম PDF আপলোড করুন', 'Upload First PDF')}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Left 4 cols: Study Library List */}
          <div className="lg:col-span-4 bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-xl shadow-xs overflow-hidden">
            <div className="px-4 py-3.5 border-b border-slate-200/80 flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 tabular-nums">
                {t(
                  `স্টাডি লাইব্রেরি (${filteredNotes.length}টি)`,
                  `Study Library (${filteredNotes.length})`,
                )}
              </h2>
              {deptFilter !== 'All' && (
                <button
                  type="button"
                  onClick={() => setDeptFilter('All')}
                  className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                >
                  {t('সব দেখুন', 'View All')}
                </button>
              )}
            </div>
            <div className="divide-y divide-slate-200/80 max-h-[620px] overflow-y-auto">
              {filteredNotes.map((note) => {
                const isSelected = activeNote?.id === note.id;
                const canDelete =
                  note.uploadedBy === profile.uid ||
                  profile.role === 'admin' ||
                  profile.role === 'manager' ||
                  profile.role === 'teacher';
                return (
                  <div
                    key={note.id}
                    className={`p-4 transition-colors ${
                      isSelected ? 'bg-blue-50/75' : 'hover:bg-slate-50/80'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveNote(note)}
                        className="text-left min-w-0 flex-1 cursor-pointer"
                      >
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {note.title}
                        </p>
                        <p className="mt-1 text-xs text-slate-600 truncate">
                          {note.subject} · {localizeDepartment(note.department, lang)}
                        </p>
                        <p className="mt-1 text-xs text-slate-400 tabular-nums">
                          {formatBytes(note.fileSize)} · {note.uploaderName}
                        </p>
                      </button>

                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => void handleDelete(note)}
                          className="p-1.5 rounded-md text-slate-400 hover:text-red-700 hover:bg-red-50 transition-colors shrink-0 cursor-pointer"
                          title={t('ডকুমেন্ট মুছুন', 'Delete document')}
                          aria-label={t('ডকুমেন্ট মুছুন', 'Delete document')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right 8 cols: Inline Viewer + AI Q&A */}
          {activeNote && (
            <div className="lg:col-span-8 space-y-6">
              {/* Document Preview */}
              <div className="bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-xl shadow-xs overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200/80 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold text-slate-900 truncate">
                      {activeNote.title}
                    </h2>
                    <p className="text-xs text-slate-500 truncate mt-0.5">
                      {activeNote.fileName} · {activeNote.subject}
                    </p>
                  </div>
                  {previewUrl && (
                    <a
                      href={previewUrl}
                      download={activeNote.fileName}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                    >
                      <Download className="w-3.5 h-3.5 text-blue-700" />
                      <span>{t('ডাউনলোড', 'Download')}</span>
                    </a>
                  )}
                </div>

                <div className="h-[360px] bg-slate-100 flex items-center justify-center">
                  {loadingPreview ? (
                    <p className="text-xs text-slate-500">
                      {t('ডকুমেন্ট প্রিভিউ লোড হচ্ছে...', 'Loading document preview...')}
                    </p>
                  ) : previewUrl ? (
                    <iframe
                      title={activeNote.title}
                      src={previewUrl}
                      className="w-full h-full border-0 bg-white"
                    />
                  ) : (
                    <div className="text-center p-6">
                      <FileText className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                      <p className="text-xs text-slate-600">
                        {t(
                          'প্রিভিউ লোড করা যায়নি, তবে নিচের Gemini AI অংশে প্রশ্ন করতে পারবেন।',
                          'Preview unavailable, but you can still ask Gemini AI questions below.',
                        )}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Document AI Q&A */}
              <div className="bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-xl shadow-xs overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200/80 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-blue-700 shrink-0" />
                  <h3 className="text-sm font-bold text-slate-900">
                    {t(
                      'এই ডকুমেন্ট সম্পর্কে Gemini AI-কে প্রশ্ন করুন',
                      'Ask Gemini AI about this Document',
                    )}
                  </h3>
                </div>

                <div className="p-5 space-y-4 max-h-80 overflow-y-auto bg-slate-50/40">
                  {activeQa.length === 0 ? (
                    <div className="space-y-2.5">
                      <p className="text-xs text-slate-600">
                        {t(
                          `“${activeNote.title}” থেকে মূল সংজ্ঞা, BTEB পরীক্ষার গুরুত্বপূর্ণ টপিক বা অনুশীলন প্রশ্ন জানতে নিচের যেকোনো একটি নমুনা প্রশ্নে ক্লিক করুন বা নিজে লিখুন:`,
                          `Click a sample prompt or write your own question to extract definitions, BTEB exam topics, or practice questions from “${activeNote.title}”:`,
                        )}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {(lang === 'bn'
                          ? [
                              'এই ডকুমেন্টের মূল বিষয়বস্তু সংক্ষেপে বাংলায় বুঝিয়ে দাও।',
                              'এই নোটের গুরুত্বপূর্ণ সংজ্ঞা ও সূত্রগুলো তালিকা আকারে দাও।',
                              'এই অধ্যায় থেকে BTEB পরীক্ষার জন্য ৩টি সংক্ষিপ্ত প্রশ্ন ও উত্তর তৈরি করো।',
                            ]
                          : [
                              'Summarize the key concepts of this document clearly in English.',
                              'List all important definitions and formulas from these notes.',
                              'Generate 3 short BTEB exam questions with answers from this chapter.',
                            ]
                        ).map((sample) => (
                          <button
                            key={sample}
                            type="button"
                            onClick={() => setQuestion(sample)}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-blue-50 hover:border-blue-300 text-xs font-medium text-slate-700 transition-colors cursor-pointer text-left"
                          >
                            {sample}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    activeQa.map((entry) => (
                      <div key={entry.id} className="space-y-2">
                        <p className="text-xs font-bold text-slate-900">
                          {t('প্রশ্ন:', 'Question:')} {entry.question}
                        </p>
                        <div className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-xs">
                          <MarkdownContent content={entry.answer} />
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <form
                  onSubmit={handleAskQuestion}
                  className="p-4 border-t border-slate-200/80 bg-white/95 flex items-center gap-2.5"
                >
                  <input
                    type="text"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder={t(
                      `“${activeNote.title}” সম্পর্কে বাংলায় বা ইংরেজিতে প্রশ্ন লিখুন...`,
                      `Ask a question about “${activeNote.title}”...`,
                    )}
                    disabled={asking}
                    className="flex-1 px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                  />
                  <button
                    type="submit"
                    disabled={asking || !question.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs sm:text-sm font-semibold hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    <span>
                      {asking
                        ? t('বিশ্লেষণ হচ্ছে...', 'Analyzing...')
                        : t('AI-কে জিজ্ঞাসা করুন', 'Ask AI')}
                    </span>
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
