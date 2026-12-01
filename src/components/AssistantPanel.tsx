import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Bot,
  Check,
  Copy,
  RotateCcw,
  Send,
  User,
} from 'lucide-react';
import { motion } from 'motion/react';
import { BSPI_INSTITUTE } from '../data/bspi';
import type { ClassRoutine, Notice, UserProfile } from '../types';
import { sendCampusChatMessage } from '../lib/api';
import { MarkdownContent } from './MarkdownContent';
import { useToast } from './ToastProvider';
import {
  localizeDepartment,
  localizeSemester,
  localizeShift,
  useLanguage,
} from '../lib/i18n';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

interface AssistantPanelProps {
  profile: UserProfile;
  accessToken: string;
  notices: Notice[];
  routines: ClassRoutine[];
  initialPrompt?: string | null;
  onClearInitialPrompt?: () => void;
}

export function AssistantPanel({
  profile,
  accessToken,
  notices,
  routines,
  initialPrompt,
  onClearInitialPrompt,
}: AssistantPanelProps) {
  const { showToast } = useToast();
  const { lang, t } = useLanguage();
  const deptLabel = localizeDepartment(profile.department, lang);
  const shiftLabel = profile.shift ? localizeShift(profile.shift, lang) : '';
  const semLabel = profile.semester ? localizeSemester(profile.semester, lang) : '';

  const buildWelcomeMessage = () =>
    lang === 'bn'
      ? `হ্যালো **${profile.full_name}**! আমি **${BSPI_INSTITUTE.shortName}**-এর AI Assistant (${notices.length}টি নোটিশ ও ${routines.length}টি রুটিন স্লট যুক্ত আছে)।

**${deptLabel}**${shiftLabel ? ` (${shiftLabel}` : ''}${semLabel ? ` · ${semLabel})` : shiftLabel ? ')' : ''} নিয়ে বাংলা বা Banglish-এ সরাসরি প্রশ্ন করুন—যেমন আজকের ক্লাস, প্রবিধান ২০২২ বুকলিস্ট বা সাম্প্রতিক নোটিশ।`
      : `Hello **${profile.full_name}**! I am the **${BSPI_INSTITUTE.shortName}** AI Assistant (${notices.length} notices and ${routines.length} routine slots loaded).

Ask me anything about **${deptLabel}**${shiftLabel ? ` (${shiftLabel}` : ''}${semLabel ? ` · ${semLabel})` : shiftLabel ? ')' : ''} — today's classes, Probidhan 2022 booklists, or recent circulars.`;

  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'welcome',
      role: 'assistant',
      text: buildWelcomeMessage(),
    },
  ]);

  useEffect(() => {
    setMessages((prev) =>
      prev.length === 1 && prev[0].id === 'welcome'
        ? [{ id: 'welcome', role: 'assistant', text: buildWelcomeMessage() }]
        : prev,
    );
  }, [lang, profile.full_name, deptLabel, shiftLabel, semLabel, notices.length, routines.length]);

  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const consumedPromptRef = useRef<string | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  async function handleCopyReply(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((curr) => (curr === id ? null : curr));
      }, 1800);
    } catch {
      showToast({
        type: 'error',
        title: t('কপি করা যায়নি', 'Copy failed'),
        description: t('টেক্সট ম্যানুয়ালি সিলেক্ট করে কপি করুন।', 'Please select and copy the text manually.'),
      });
    }
  }

  async function submitMessage(textToSend: string) {
    const trimmed = textToSend.trim();
    if (!trimmed || sending) return;

    const userMsg: ChatMessage = {
      id: `${Date.now()}-user`,
      role: 'user',
      text: trimmed,
    };

    const nextHistory = [...messages.filter((m) => m.id !== 'welcome'), userMsg];
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setSending(true);
    setError(null);

    try {
      const { reply } = await sendCampusChatMessage(
        accessToken,
        nextHistory.map(({ role, text }) => ({ role, text })),
        {
          profile,
          notices,
          routines,
          preferredLanguage: lang,
        },
      );

      setMessages((prev) => [
        ...prev,
        {
          id: `${Date.now()}-assistant`,
          role: 'assistant',
          text: reply,
        },
      ]);
    } catch (err) {
      const msg =
        err instanceof Error && err.message.trim()
          ? err.message
          : t(
              'সার্ভার এখন একটু ব্যস্ত আছে, অনুগ্রহ করে কয়েক সেকেন্ড পর আবার চেষ্টা করুন।',
              'The server is busy right now. Please try again in a few seconds.',
            );
      setError(msg);
      showToast({
        type: 'error',
        title: t('AI সহকারী সাময়িকভাবে ব্যস্ত', 'AI Assistant temporarily busy'),
        description: msg,
      });
    } finally {
      setSending(false);
    }
  }

  useEffect(() => {
    if (
      initialPrompt &&
      initialPrompt !== consumedPromptRef.current &&
      !sending
    ) {
      consumedPromptRef.current = initialPrompt;
      void submitMessage(initialPrompt);
      onClearInitialPrompt?.();
    }
  }, [initialPrompt]);

  function handleReset() {
    setError(null);
    setMessages([
      {
        id: 'welcome',
        role: 'assistant',
        text:
          lang === 'bn'
            ? `আগের কথোপকথন মুছে ফেলা হয়েছে। এখন আপনার **${deptLabel}**${shiftLabel ? ` (${shiftLabel})` : ''} ডিপার্টমেন্টের রুটিন, বিএসপিআই নোটিশ বা বিটিইবি পরীক্ষা প্রস্তুতি নিয়ে বাংলায় বা Banglish-এ প্রশ্ন করুন।`
            : `Conversation cleared. Ask me anything about **${deptLabel}**${shiftLabel ? ` (${shiftLabel})` : ''} routines, BSPI notices, or BTEB exam preparation.`,
      },
    ]);
    showToast({
      type: 'info',
      title: t('নতুন চ্যাট শুরু হয়েছে', 'New chat started'),
      description: t('আগের কথোপকথন পরিষ্কার করা হয়েছে।', 'Previous conversation cleared.'),
    });
  }

  const suggestedQuestions =
    lang === 'bn'
      ? [
          `${deptLabel}${shiftLabel ? ` (${shiftLabel})` : ''}-এ এই সপ্তাহে আমার কী কী ক্লাস আছে?`,
          `${deptLabel}-এর ${semLabel || '১ম সেমিস্টার'}-এর প্রবিধান ২০২২ বুকলিস্ট ও বিষয় কোড বলো।`,
          'BSPI কাপ্তাই-তে কোন ৬টি টেকনোলজি রয়েছে এবং সাম্প্রতিক নোটিশগুলো কী কী?',
        ]
      : [
          `What classes do I have this week in ${deptLabel}${shiftLabel ? ` (${shiftLabel})` : ''}?`,
          `List the Probidhan 2022 books and subject codes for ${semLabel || '1st Semester'} in ${deptLabel}.`,
          'Which 6 technologies are offered at BSPI Kaptai and what are the latest notices?',
        ];

  return (
    <div className="flex flex-col h-[calc(100vh-13rem)] lg:h-[calc(100vh-10.5rem)] min-h-[480px] bg-white/90 backdrop-blur-md border border-slate-200/90 rounded-2xl shadow-xs overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-200/80 bg-white/95 flex items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-slate-900">
            {t('BSPI AI ক্যাম্পাস অ্যাসিস্ট্যান্ট', 'BSPI AI Campus Assistant')}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {t(
              `${notices.length}টি নোটিশ ও ${routines.length}টি রুটিন স্লটের তথ্যে সমৃদ্ধ · বাংলা ও Banglish সাপোর্টেড`,
              `Grounded in ${notices.length} notices & ${routines.length} routine slots · Bangla & English supported`,
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          {t('নতুন চ্যাট', 'New Chat')}
        </button>
      </div>

      {/* Chat Transcript */}
      <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6 sm:py-6 space-y-6 bg-slate-50/70">
        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          const isCopied = copiedId === msg.id;

          if (isUser) {
            return (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="flex items-start justify-end gap-3"
              >
                <div className="max-w-xl rounded-2xl rounded-tr-sm px-4 py-3 text-[15px] leading-[1.7] bg-slate-900 text-white shadow-xs whitespace-pre-wrap break-words">
                  {msg.text}
                </div>
                <div className="w-8 h-8 rounded-lg bg-slate-200 text-slate-700 flex items-center justify-center shrink-0 mt-0.5">
                  <User className="w-4 h-4" />
                </div>
              </motion.div>
            );
          }

          return (
            <motion.div
              key={msg.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="flex items-start justify-start gap-3"
            >
              <div className="w-8 h-8 rounded-lg bg-blue-700 text-white flex items-center justify-center shrink-0 mt-0.5 shadow-xs">
                <Bot className="w-4 h-4" />
              </div>

              <div className="group max-w-3xl flex-1 sm:flex-initial bg-white border border-slate-200/90 hover:border-blue-200/80 rounded-2xl rounded-tl-sm shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition-colors duration-150 overflow-hidden">
                <div className="px-4 py-2 border-b border-slate-100 bg-slate-50/60 flex items-center justify-between gap-3">
                  <span className="text-[11px] font-semibold text-slate-500 tracking-wide">
                    BSPI AI Assistant
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyReply(msg.id, msg.text)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 hover:text-slate-700 transition-colors active:scale-95 cursor-pointer"
                    title={t('উত্তর কপি করুন', 'Copy reply')}
                    aria-label={t('উত্তর কপি করুন', 'Copy reply')}
                  >
                    {isCopied ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600" />
                        <span className="text-emerald-700">{t('কপি হয়েছে', 'Copied')}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>{t('কপি', 'Copy')}</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="px-5 py-4">
                  <MarkdownContent content={msg.text} />
                </div>
              </div>
            </motion.div>
          );
        })}

        {sending && (
          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded-lg bg-blue-700 text-white flex items-center justify-center shrink-0 mt-0.5 shadow-xs">
              <Bot className="w-4 h-4" />
            </div>
            <div className="bg-white border border-slate-200/90 rounded-2xl rounded-tl-sm px-5 py-3.5 text-sm text-slate-600 shadow-xs flex items-center gap-2.5">
              <span className="inline-flex items-center gap-1" aria-hidden="true">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-600 animate-bounce [animation-delay:-0.2s]" />
                <span className="w-1.5 h-1.5 rounded-full bg-blue-600 animate-bounce [animation-delay:-0.1s]" />
                <span className="w-1.5 h-1.5 rounded-full bg-blue-600 animate-bounce" />
              </span>
              <span>{t('উত্তর তৈরি হচ্ছে...', 'Thinking...')}</span>
            </div>
          </div>
        )}

        {error && (
          <div className="p-4 rounded-xl border border-red-200 bg-red-50 text-red-800 text-sm flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{error}</span>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Starter Prompts + Composer */}
      <div className="border-t border-slate-200/80 bg-white/95 p-4 sm:px-5 space-y-3">
        {messages.length <= 1 && (
          <div className="flex flex-wrap gap-2">
            {suggestedQuestions.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => void submitMessage(q)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-200 hover:shadow-xs text-xs font-medium text-slate-700 hover:text-blue-900 transition-all duration-150 active:scale-[0.98] cursor-pointer text-left leading-relaxed"
              >
                {q}
              </button>
            ))}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitMessage(input);
          }}
          className="flex items-center gap-2.5"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={t(
              'আপনার ক্লাস রুটিন, শিফট, নোটিশ বা পড়াশোনা নিয়ে বাংলায় বা Banglish-এ লিখুন...',
              'Ask about your class routine, shift, notices, or BTEB subjects...',
            )}
            disabled={sending}
            className="flex-1 px-4 py-2.5 text-[15px] bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700 disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-700 text-white text-sm font-medium hover:bg-blue-800 hover:shadow-sm disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            {t('পাঠান', 'Send')}
          </button>
        </form>
      </div>
    </div>
  );
}
