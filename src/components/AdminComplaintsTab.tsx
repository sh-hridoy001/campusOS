import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  EyeOff,
  FileSearch,
  Lock,
  MessageSquareWarning,
  Save,
  Search,
  UserCheck,
} from 'lucide-react';
import { formatFirebaseError } from '../lib/firebase';
import { logAdminAuditEvent } from '../lib/auditLog';
import {
  formatComplaintCategoryLabel,
  formatComplaintStatusLabel,
  updateComplaintStatusAndRemark,
} from '../lib/complaints';
import { type AppLanguage, localizeDepartment, useLanguage } from '../lib/i18n';
import {
  COMPLAINT_CATEGORIES,
  COMPLAINT_STATUSES,
  type ComplaintRecord,
  type ComplaintStatus,
  type UserProfile,
} from '../types';
import { useToast } from './ToastProvider';

interface AdminComplaintsTabProps {
  profile: UserProfile;
  complaints: ComplaintRecord[];
  loading: boolean;
}

type StatusFilter = 'all' | ComplaintStatus;

function formatComplaintDate(iso: string, lang: AppLanguage): string {
  try {
    return new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-US', {
      timeZone: 'Asia/Dhaka',
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 16);
  }
}

function ComplaintStatusPill({
  status,
  lang,
}: {
  status: ComplaintStatus;
  lang: AppLanguage;
}) {
  const styles: Record<
    ComplaintStatus,
    { bg: string; border: string; text: string; Icon: React.ComponentType<{ className?: string }> }
  > = {
    pending: {
      bg: 'bg-amber-50',
      border: 'border-amber-200',
      text: 'text-amber-800',
      Icon: Clock,
    },
    in_review: {
      bg: 'bg-blue-50',
      border: 'border-blue-200',
      text: 'text-blue-800',
      Icon: FileSearch,
    },
    resolved: {
      bg: 'bg-emerald-50',
      border: 'border-emerald-200',
      text: 'text-emerald-800',
      Icon: CheckCircle2,
    },
  };
  const cfg = styles[status];
  const Icon = cfg.Icon;
  return (
    <span
      data-preserve-surface="true"
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${cfg.bg} ${cfg.border} ${cfg.text}`}
    >
      <Icon className="w-3 h-3 shrink-0" />
      <span>{formatComplaintStatusLabel(status, lang)}</span>
    </span>
  );
}

export function AdminComplaintsTab({
  profile,
  complaints,
  loading,
}: AdminComplaintsTabProps) {
  const { showToast } = useToast();
  const { lang, t } = useLanguage();

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [drafts, setDrafts] = useState<
    Record<string, { status: ComplaintStatus; remark: string }>
  >({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const counts = useMemo(() => {
    let pending = 0;
    let in_review = 0;
    let resolved = 0;
    for (const c of complaints) {
      if (c.status === 'pending') pending += 1;
      else if (c.status === 'in_review') in_review += 1;
      else if (c.status === 'resolved') resolved += 1;
    }
    return {
      all: complaints.length,
      pending,
      in_review,
      resolved,
    };
  }, [complaints]);

  const filteredComplaints = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return complaints.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (categoryFilter !== 'All' && item.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.tracking_id.toLowerCase().includes(q) ||
        item.subject.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        (item.submitted_by_name ?? '').toLowerCase().includes(q) ||
        (item.submitted_by_roll ?? '').toLowerCase().includes(q) ||
        (item.submitted_by_email ?? '').toLowerCase().includes(q)
      );
    });
  }, [complaints, statusFilter, categoryFilter, searchQuery]);

  function getDraft(item: ComplaintRecord): {
    status: ComplaintStatus;
    remark: string;
  } {
    return (
      drafts[item.id] ?? {
        status: item.status,
        remark: item.admin_remark ?? '',
      }
    );
  }

  function updateDraft(
    item: ComplaintRecord,
    patch: Partial<{ status: ComplaintStatus; remark: string }>,
  ) {
    const curr = getDraft(item);
    setDrafts((prev) => ({
      ...prev,
      [item.id]: {
        ...curr,
        ...patch,
      },
    }));
  }

  async function handleSaveComplaint(item: ComplaintRecord) {
    if (profile.role !== 'admin') return;
    const draft = getDraft(item);
    setSavingId(item.id);
    try {
      await updateComplaintStatusAndRemark({
        actor: profile,
        trackingId: item.tracking_id,
        status: draft.status,
        adminRemark: draft.remark,
      });

      setDrafts((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });

      void logAdminAuditEvent({
        actor: profile,
        action: 'complaint_status_update',
        targetLabel: item.tracking_id,
        details: `Updated status to ${draft.status}${
          draft.remark.trim() ? ' with public remark' : ''
        }`,
      });

      showToast({
        type: 'success',
        title: t('অভিযোগের অবস্থা আপডেট হয়েছে', 'Complaint status updated'),
        description: `${item.tracking_id} · ${formatComplaintStatusLabel(
          draft.status,
          lang,
        )}`,
      });
    } catch (err) {
      const msg = formatFirebaseError(err);
      showToast({
        type: 'error',
        title: t('আপডেট ব্যর্থ হয়েছে', 'Update failed'),
        description: msg,
      });
    } finally {
      setSavingId(null);
    }
  }

  if (profile.role !== 'admin') {
    return null;
  }

  return (
    <div className="space-y-5">
      {/* Admin Privacy Header & Controls */}
      <section className="campus-spotlight-card bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
              <MessageSquareWarning className="w-5 h-5 text-emerald-700 shrink-0" />
              <span>
                {t(
                  'অভিযোগ ও পরামর্শ বক্স ম্যানেজমেন্ট',
                  'Complaint & Suggestion Box Moderation',
                )}
              </span>
            </h2>
            <p className="text-xs text-slate-600 mt-1 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <span>
                {t(
                  'শুধুমাত্র যাচাইকৃত সুপার অ্যাডমিন এই তালিকা দেখতে ও সমাধানের মন্তব্য যুক্ত করতে পারেন।',
                  'Strictly visible to verified Admins only. Status and remarks sync immediately to the submitter tracking view.',
                )}
              </span>
            </p>
          </div>
        </div>

        {/* Status Filter Tabs */}
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              {
                id: 'all' as const,
                label: t(`সবগুলো (${counts.all})`, `All (${counts.all})`),
              },
              {
                id: 'pending' as const,
                label: t(
                  `অপেক্ষমাণ (${counts.pending})`,
                  `Pending (${counts.pending})`,
                ),
              },
              {
                id: 'in_review' as const,
                label: t(
                  `পর্যালোচনাধীন (${counts.in_review})`,
                  `In Review (${counts.in_review})`,
                ),
              },
              {
                id: 'resolved' as const,
                label: t(
                  `সমাধান হয়েছে (${counts.resolved})`,
                  `Resolved (${counts.resolved})`,
                ),
              },
            ] as const
          ).map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors duration-200 cursor-pointer tabular-nums ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Category Filter & Search */}
        <div className="grid sm:grid-cols-12 gap-3 pt-1">
          <div className="sm:col-span-7 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t(
                'ট্র্যাকিং আইডি (OBH-...), বিষয় বা বিবরণ দিয়ে খুঁজুন...',
                'Search by Tracking ID (OBH-...), subject, or description...',
              )}
              className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-xl bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
            />
          </div>
          <div className="sm:col-span-5">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label={t('ক্যাটাগরি ফিল্টার', 'Filter by category')}
              className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-xl bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
            >
              <option value="All">
                {t('সব ক্যাটাগরি', 'All Categories')}
              </option>
              {COMPLAINT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {formatComplaintCategoryLabel(cat, lang)}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Complaints List */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          {t('অভিযোগ তালিকা লোড হচ্ছে...', 'Loading complaints...')}
        </div>
      ) : filteredComplaints.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-1.5">
          <p className="text-sm font-semibold text-slate-800">
            {complaints.length === 0
              ? t('এখনো কোনো অভিযোগ বা পরামর্শ জমা হয়নি', 'No complaints or suggestions yet')
              : t(
                  'নির্বাচিত ফিল্টারে কোনো অভিযোগ পাওয়া যায়নি',
                  'No complaints match the current filters',
                )}
          </p>
          <p className="text-xs text-slate-500">
            {t(
              'শিক্ষার্থীরা অভিযোগ বক্স থেকে কিছু জমা দিলে এখানে সাথে সাথে দেখা যাবে।',
              'Submissions from the Complaint Box will appear here immediately.',
            )}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredComplaints.map((item) => {
            const draft = getDraft(item);
            const hasChanges =
              draft.status !== item.status ||
              draft.remark.trim() !== (item.admin_remark ?? '').trim();
            const isSaving = savingId === item.id;

            return (
              <article
                key={item.id}
                className="campus-spotlight-card bg-white border border-slate-200 rounded-xl p-5 space-y-4 campus-theme-transition"
              >
                {/* Top Metadata Row */}
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-md bg-slate-100 border border-slate-200 font-mono text-xs font-bold text-slate-800">
                      {item.tracking_id}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-[11px] font-semibold text-blue-800">
                      {formatComplaintCategoryLabel(item.category, lang)}
                    </span>
                    <ComplaintStatusPill status={item.status} lang={lang} />
                    {item.is_anonymous ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-800">
                        <EyeOff className="w-3 h-3 shrink-0" />
                        <span>{t('পরিচয় গোপন', 'Anonymous')}</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-800">
                        <UserCheck className="w-3 h-3 text-blue-700 shrink-0" />
                        <span>{item.submitted_by_name}</span>
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-500 tabular-nums">
                    {formatComplaintDate(item.created_at, lang)}
                  </span>
                </div>

                {/* Submitter Details (only when NOT anonymous) */}
                {!item.is_anonymous && (
                  <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200/80 text-xs text-slate-700 flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span>
                      <strong className="text-slate-900">
                        {t('প্রেরক:', 'Sender:')}
                      </strong>{' '}
                      {item.submitted_by_name}
                    </span>
                    {item.submitted_by_roll && (
                      <span className="font-mono">
                        {t('রোল:', 'Roll:')} {item.submitted_by_roll}
                      </span>
                    )}
                    {item.submitted_by_department && (
                      <span>
                        {localizeDepartment(item.submitted_by_department, lang)}
                      </span>
                    )}
                    {item.submitted_by_email && (
                      <span className="font-mono text-slate-500">
                        {item.submitted_by_email}
                      </span>
                    )}
                  </div>
                )}

                {/* Subject & Description */}
                <div className="space-y-1.5">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900">
                    {item.subject}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                    {item.description}
                  </p>
                </div>

                {/* Admin Response & Status Controls */}
                <div className="pt-3 border-t border-slate-200/80 grid sm:grid-cols-12 gap-3 items-end">
                  <div className="sm:col-span-3">
                    <label
                      htmlFor={`status-${item.id}`}
                      className="block text-[11px] font-semibold text-slate-600 mb-1"
                    >
                      {t('অবস্থা পরিবর্তন', 'Update Status')}
                    </label>
                    <select
                      id={`status-${item.id}`}
                      value={draft.status}
                      disabled={isSaving}
                      onChange={(e) =>
                        updateDraft(item, {
                          status: e.target.value as ComplaintStatus,
                        })
                      }
                      className="w-full px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                    >
                      {COMPLAINT_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {formatComplaintStatusLabel(st, lang)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-6">
                    <label
                      htmlFor={`remark-${item.id}`}
                      className="block text-[11px] font-semibold text-slate-600 mb-1"
                    >
                      {t(
                        'অ্যাডমিন মন্তব্য / উত্তর (ঐচ্ছিক, ট্র্যাকিংয়ে দৃশ্যমান)',
                        'Admin Remark / Response (Optional, visible on status lookup)',
                      )}
                    </label>
                    <input
                      id={`remark-${item.id}`}
                      type="text"
                      maxLength={1000}
                      disabled={isSaving}
                      value={draft.remark}
                      onChange={(e) =>
                        updateDraft(item, { remark: e.target.value })
                      }
                      placeholder={t(
                        'যেমন: ল্যাব-২ এর প্রজেক্টর মেরামতের নির্দেশ দেওয়া হয়েছে...',
                        'e.g., Maintenance team assigned to repair Lab 2 projector...',
                      )}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                    />
                  </div>

                  <div className="sm:col-span-3 flex justify-end">
                    <button
                      type="button"
                      disabled={isSaving || !hasChanges}
                      onClick={() => void handleSaveComplaint(item)}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 transition-colors duration-200 active:scale-[0.98] disabled:opacity-45 cursor-pointer whitespace-nowrap"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>
                        {isSaving
                          ? t('সেভ হচ্ছে...', 'Saving...')
                          : t('আপডেট সেভ করুন', 'Save Update')}
                      </span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
