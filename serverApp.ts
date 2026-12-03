import dotenv from 'dotenv';
dotenv.config();

import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import {
  CAMPUS_LINKS,
  formatCampusKnowledgeForAI,
} from './src/data/campusKnowledge.ts';

const resolvedDirname =
  typeof __dirname === 'string' && __dirname
    ? __dirname
    : typeof import.meta?.url === 'string' && import.meta.url
      ? path.dirname(fileURLToPath(import.meta.url))
      : process.cwd();

function loadFirebaseAppletConfig(): {
  projectId: string;
  firestoreDatabaseId?: string;
} {
  const candidates = [
    path.resolve(resolvedDirname, 'firebase-applet-config.json'),
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
  ];
  for (const configPath of candidates) {
    if (fs.existsSync(configPath)) {
      return JSON.parse(fs.readFileSync(configPath, 'utf-8')) as {
        projectId: string;
        firestoreDatabaseId?: string;
      };
    }
  }
  return {
    projectId: process.env.FIREBASE_PROJECT_ID || 'campusos-839f7',
    firestoreDatabaseId:
      process.env.FIREBASE_DATABASE_ID ||
      'ai-studio-campusosintellig-ceddd321-39aa-41dc-9b5c-5ea03c9d1ba3',
  };
}

const firebaseAppletConfig = loadFirebaseAppletConfig();

if (!process.env.GOOGLE_CLOUD_QUOTA_PROJECT && firebaseAppletConfig.projectId) {
  process.env.GOOGLE_CLOUD_QUOTA_PROJECT = firebaseAppletConfig.projectId;
}

const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseAppletConfig.projectId });
const adminAuth = getAuth(adminApp);
const adminDb =
  firebaseAppletConfig.firestoreDatabaseId &&
  firebaseAppletConfig.firestoreDatabaseId !== '(default)'
    ? getFirestore(adminApp, firebaseAppletConfig.firestoreDatabaseId)
    : getFirestore(adminApp);

const PLACEHOLDER_API_KEYS = new Set([
  'MY_GEMINI_API_KEY',
  'MY_AI_API_KEY',
  'YOUR_GEMINI_API_KEY',
  'YOUR_API_KEY',
  'REPLACE_ME',
]);

const API_KEY_ENV_ORDER = [
  'AI_API_KEY_1',
  'AI_API_KEY_2',
  'AI_API_KEY_3',
  'GEMINI_API_KEY_1',
  'GEMINI_API_KEY_2',
  'GEMINI_API_KEY_3',
  'AI_API_KEY',
  'GEMINI_API_KEY',
] as const;

export interface GeminiClientLike {
  models: {
    generateContent: GoogleGenAI['models']['generateContent'];
  };
  chats: {
    create: GoogleGenAI['chats']['create'];
  };
}

export interface GeminiExecutionDeps {
  apiKeys?: string[];
  createClient?: (apiKey: string) => GeminiClientLike;
  retryDelayMs?: number;
}

export class MissingGeminiApiKeyError extends Error {
  constructor() {
    super('AI API key is not configured on the server.');
    this.name = 'MissingGeminiApiKeyError';
  }
}

export function getConfiguredGeminiApiKeys(
  env: Record<string, string | undefined> = process.env,
): string[] {
  const seen = new Set<string>();
  const resolved: string[] = [];

  for (const envName of API_KEY_ENV_ORDER) {
    const raw = env[envName];
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim().replace(/^["']|["']$/g, '').trim();
    if (!trimmed || PLACEHOLDER_API_KEYS.has(trimmed.toUpperCase())) {
      continue;
    }
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      resolved.push(trimmed);
    }
  }

  return resolved;
}

function createGeminiClient(apiKey: string): GeminiClientLike {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface StoredNote {
  id: string;
  title: string;
  subject: string;
  department: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  base64Data: string;
  uploadedBy: string;
  uploaderName: string;
  createdAt: string;
}

interface LostFoundItem {
  id: string;
  type: 'lost' | 'found';
  status: 'open' | 'resolved';
  title: string;
  category: string;
  description: string;
  location: string;
  contactInfo: string;
  createdBy: string;
  reporterName: string;
  createdAt: string;
}

const storedNotes: StoredNote[] = [];
const lostFoundItems: LostFoundItem[] = [];

export const BOOTSTRAPPED_ADMIN_EMAIL = 'sazzadhossainhridoy961@gmail.com';
export type TrustedRole = 'student' | 'teacher' | 'manager' | 'admin';

const ALLOWED_TRUSTED_ROLES: readonly TrustedRole[] = [
  'student',
  'teacher',
  'manager',
  'admin',
];

export const BSPI_DEPARTMENTS_LIST = [
  'Computer Science & Technology',
  'Electrical Technology',
  'Mechanical Technology',
  'Automobile Technology',
  'Construction Technology',
  'Civil (Wood) Technology',
] as const;

export interface AdminUserRecord {
  uid: string;
  email?: string;
  emailVerified?: boolean;
  customClaims?: Record<string, unknown>;
}

export interface PendingRoleRecord {
  email: string;
  role: TrustedRole;
  department: string;
  assigned_by: string;
  assigned_by_email?: string;
}

export type ManageUserAction = 'disable' | 'enable' | 'delete';

export interface ServerDeps {
  verifyIdToken?: (token: string) => Promise<DecodedIdToken>;
  getUser?: (uid: string) => Promise<AdminUserRecord>;
  getUserByEmail?: (email: string) => Promise<AdminUserRecord>;
  setCustomUserClaims?: (
    uid: string,
    claims: Record<string, unknown> | null,
  ) => Promise<void>;
  updateUserStatus?: (uid: string, disabled: boolean) => Promise<void>;
  deleteAuthUser?: (uid: string) => Promise<void>;
  syncProfileRole?: (
    uid: string,
    role: TrustedRole,
    department?: string,
  ) => Promise<boolean>;
  syncProfileStatus?: (
    uid: string,
    status: 'active' | 'disabled',
  ) => Promise<boolean>;
  deleteUserRecords?: (
    uid: string,
    deleteDirectoryRecords: boolean,
  ) => Promise<boolean>;
  savePendingRole?: (record: PendingRoleRecord) => Promise<void>;
  consumePendingRole?: (email: string) => Promise<PendingRoleRecord | null>;
  ensureUserProfile?: (
    user: DecodedIdToken,
    role: TrustedRole,
    department?: string,
  ) => Promise<boolean>;
}

interface AuthenticatedRequest extends Request {
  authUser?: DecodedIdToken;
}

export function getPendingRoleDocId(email: string): string {
  return crypto
    .createHash('sha256')
    .update(email.trim().toLowerCase())
    .digest('hex');
}

export function isBootstrappedAdmin(user: DecodedIdToken): boolean {
  return (
    (user.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL &&
    user.email_verified === true
  );
}

export function getTrustedRole(user: DecodedIdToken): TrustedRole {
  if (isBootstrappedAdmin(user) || user.role === 'admin') {
    return 'admin';
  }
  if (user.role === 'manager') {
    return 'manager';
  }
  if (user.role === 'teacher') {
    return 'teacher';
  }
  return 'student';
}

export function isAdminUser(user: DecodedIdToken): boolean {
  return getTrustedRole(user) === 'admin';
}

export function isModeratorOrAdmin(user: DecodedIdToken): boolean {
  const role = getTrustedRole(user);
  return role === 'admin' || role === 'manager';
}

const BUSY_ERROR_BANGLA =
  'সার্ভার এখন একটু ব্যস্ত আছে, অনুগ্রহ করে কয়েক সেকেন্ড পর আবার চেষ্টা করুন।';

const GEMINI_MODEL_CASCADE = [
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
] as const;

function sleep(ms: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

function getErrorDetails(err: unknown): { status: number | null; text: string } {
  const obj =
    err && typeof err === 'object' ? (err as Record<string, unknown>) : null;
  const rawStatus = obj?.status ?? obj?.code ?? obj?.httpStatus;
  const status = typeof rawStatus === 'number' ? rawStatus : null;
  const msg = err instanceof Error ? err.message : String(err ?? '');
  let serialized = msg;
  if (obj) {
    try {
      serialized = `${msg} ${JSON.stringify(obj)}`;
    } catch {
      serialized = msg;
    }
  }
  return { status, text: serialized };
}

function sanitizeErrorMessageForLog(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  return raw
    .replace(/([?&]key=)[^&\s"']+/gi, '$1[REDACTED]')
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED_KEY]');
}

function isKeyAuthOrPermissionError(err: unknown): boolean {
  const { status, text } = getErrorDetails(err);
  const upper = text.toUpperCase();
  return (
    status === 401 ||
    status === 403 ||
    upper.includes('PERMISSION_DENIED') ||
    upper.includes('API_KEY_INVALID') ||
    upper.includes('API KEY NOT VALID') ||
    upper.includes('UNAUTHENTICATED') ||
    (status === 400 && upper.includes('API KEY'))
  );
}

function isQuotaOrRateLimitError(err: unknown): boolean {
  const { status, text } = getErrorDetails(err);
  const upper = text.toUpperCase();
  const lower = text.toLowerCase();
  return (
    status === 429 ||
    upper.includes('RESOURCE_EXHAUSTED') ||
    lower.includes('rate limit') ||
    lower.includes('too many requests') ||
    lower.includes('quota')
  );
}

function isKeyFailoverError(err: unknown): boolean {
  return isKeyAuthOrPermissionError(err) || isQuotaOrRateLimitError(err);
}

function isModelNotFoundError(err: unknown): boolean {
  const { status, text } = getErrorDetails(err);
  const upper = text.toUpperCase();
  return (
    status === 404 ||
    upper.includes('NOT_FOUND') ||
    upper.includes('IS NOT FOUND FOR API VERSION') ||
    upper.includes('NO LONGER AVAILABLE')
  );
}

function isServiceUnavailableError(err: unknown): boolean {
  const { status, text } = getErrorDetails(err);
  const lower = text.toLowerCase();
  return (
    status === 503 ||
    status === 502 ||
    status === 504 ||
    lower.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('temporarily unavailable') ||
    lower.includes('try again later') ||
    lower.includes('econnreset') ||
    lower.includes('etimedout') ||
    lower.includes('fetch failed')
  );
}

export async function runGeminiWithKeyFailover<T>(
  task: (ai: GeminiClientLike, model: string) => Promise<T>,
  deps: GeminiExecutionDeps = {},
): Promise<T> {
  const apiKeys =
    deps.apiKeys !== undefined ? deps.apiKeys : getConfiguredGeminiApiKeys();
  if (apiKeys.length === 0) {
    throw new MissingGeminiApiKeyError();
  }

  const createClient = deps.createClient ?? createGeminiClient;
  const retryDelayMs = deps.retryDelayMs;

  let lastError: unknown;

  for (let keyIndex = 0; keyIndex < apiKeys.length; keyIndex += 1) {
    const apiKey = apiKeys[keyIndex];
    const ai = createClient(apiKey);
    const hasNextKey = keyIndex < apiKeys.length - 1;

    const attemptPlan: Array<{ model: string; waitAfterFailureMs: number }> = [
      { model: GEMINI_MODEL_CASCADE[0], waitAfterFailureMs: retryDelayMs ?? 1200 },
      { model: GEMINI_MODEL_CASCADE[0], waitAfterFailureMs: retryDelayMs ?? 900 },
      { model: GEMINI_MODEL_CASCADE[1], waitAfterFailureMs: retryDelayMs ?? 900 },
      { model: GEMINI_MODEL_CASCADE[1], waitAfterFailureMs: 0 },
    ];

    let shouldFailoverToNextKey = false;

    for (let i = 0; i < attemptPlan.length; i += 1) {
      const { model, waitAfterFailureMs } = attemptPlan[i];
      try {
        return await task(ai, model);
      } catch (err) {
        lastError = err;
        const { status } = getErrorDetails(err);

        if (isKeyFailoverError(err)) {
          if (hasNextKey) {
            console.warn(
              `Gemini API key slot ${keyIndex + 1}/${apiKeys.length} failed (status=${status ?? 'unknown'}); failing over to key slot ${keyIndex + 2}.`,
            );
            shouldFailoverToNextKey = true;
            break;
          }
          throw err;
        }

        const canRetrySameKey =
          isServiceUnavailableError(err) || isModelNotFoundError(err);
        if (!canRetrySameKey) {
          throw err;
        }

        const isLastModelAttempt = i === attemptPlan.length - 1;
        if (isLastModelAttempt) {
          if (hasNextKey) {
            console.warn(
              `Gemini API key slot ${keyIndex + 1}/${apiKeys.length} exhausted transient retries (status=${status ?? 'unknown'}); trying key slot ${keyIndex + 2}.`,
            );
            shouldFailoverToNextKey = true;
            break;
          }
          throw err;
        }

        console.log(
          `Gemini transient retry on ${model} via key slot ${keyIndex + 1}/${apiKeys.length} (attempt ${i + 1}/${attemptPlan.length}, status=${status ?? 'unknown'})`,
        );

        if (!isModelNotFoundError(err) && waitAfterFailureMs > 0) {
          await sleep(waitAfterFailureMs);
        }
      }
    }

    if (!shouldFailoverToNextKey) {
      break;
    }
  }

  throw lastError;
}

export interface HandlerResult {
  status: number;
  body: Record<string, unknown>;
}

function buildGeminiErrorResult(err: unknown): HandlerResult {
  console.warn('Gemini API error:', sanitizeErrorMessageForLog(err));

  if (err instanceof MissingGeminiApiKeyError) {
    return {
      status: 503,
      body: {
        error: 'AI service API key is not configured on the server.',
      },
    };
  }

  if (isKeyAuthOrPermissionError(err)) {
    return {
      status: 403,
      body: {
        error:
          'AI service authentication failed across the configured API keys. Please verify your server API keys in Settings > Secrets.',
      },
    };
  }

  if (isQuotaOrRateLimitError(err)) {
    return {
      status: 429,
      body: {
        error:
          'AI অনুরোধের সাময়িক কোটা পূর্ণ হয়েছে। অনুগ্রহ করে ৩০–৬০ সেকেন্ড পর আবার চেষ্টা করুন।',
      },
    };
  }

  if (isServiceUnavailableError(err) || isModelNotFoundError(err)) {
    return {
      status: 503,
      body: { error: BUSY_ERROR_BANGLA },
    };
  }

  if (err instanceof SyntaxError) {
    return {
      status: 422,
      body: {
        error:
          'ছবির লেখা বা টেবিল সঠিকভাবে বিশ্লেষণ করা যায়নি। অনুগ্রহ করে আরও পরিষ্কার ও সোজা ছবি আপলোড করুন।',
      },
    };
  }

  return {
    status: 500,
    body: { error: BUSY_ERROR_BANGLA },
  };
}

function handleGeminiError(err: unknown, res: Response) {
  const result = buildGeminiErrorResult(err);
  res.status(result.status).json(result.body);
}

export async function verifyBearerTokenFromHeader(
  authHeader: string | undefined,
  verifyToken: (token: string) => Promise<DecodedIdToken> = (token) =>
    adminAuth.verifyIdToken(token),
): Promise<
  | { ok: true; user: DecodedIdToken }
  | { ok: false; status: number; error: string }
> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return {
      ok: false,
      status: 401,
      error: 'Authentication required. Please sign in.',
    };
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return {
      ok: false,
      status: 401,
      error: 'Invalid authentication token.',
    };
  }

  try {
    const decoded = await verifyToken(token);
    return { ok: true, user: decoded };
  } catch (err) {
    console.warn(
      'Firebase token verification rejected:',
      err instanceof Error ? err.message : String(err),
    );
    return {
      ok: false,
      status: 401,
      error: 'Session expired or invalid. Please sign in again.',
    };
  }
}

export async function executeNoticeSummarize(
  rawBody: unknown,
  deps: GeminiExecutionDeps = {},
): Promise<HandlerResult> {
  const apiKeys = deps.apiKeys ?? getConfiguredGeminiApiKeys();
  if (apiKeys.length === 0) {
    return buildGeminiErrorResult(new MissingGeminiApiKeyError());
  }

  const { title, content, preferredLanguage } = (rawBody ?? {}) as {
    title?: unknown;
    content?: unknown;
    preferredLanguage?: unknown;
  };
  if (
    typeof title !== 'string' ||
    typeof content !== 'string' ||
    !title.trim() ||
    !content.trim()
  ) {
    return {
      status: 400,
      body: { error: 'Notice title and content are required.' },
    };
  }

  if (title.length > 500 || content.length > 20000) {
    return {
      status: 400,
      body: { error: 'Notice content exceeds maximum allowed length.' },
    };
  }

  const languageDirective =
    preferredLanguage === 'en'
      ? 'Write the summary, keyPoints, and actionItems in clear, concise English while keeping exact original names and official codes.'
      : 'Write in clear, natural Bengali if the notice is in Bengali or if helpful for BSPI students, and ALWAYS keep person names (e.g., teachers, principals, students) and official English terms/codes in their exact original English spelling—never transliterate English person names into Bengali script.';

  try {
    const response = await runGeminiWithKeyFailover(
      (ai, model) =>
        ai.models.generateContent({
          model,
          contents: `Summarize this official campus notice clearly for students and faculty.\n\nTitle: ${title.trim()}\n\nContent:\n${content.trim()}`,
          config: {
            systemInstruction: `You are a concise academic assistant for Bangladesh Sweden Polytechnic Institute (BSPI), Kaptai. Extract an accurate, short summary, key bullet points, and concrete deadlines/action items from the notice without inventing facts. ${languageDirective}`,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                summary: {
                  type: Type.STRING,
                  description:
                    'A crisp 1-2 sentence executive summary of the notice.',
                },
                keyPoints: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: '3 to 5 concise key points from the notice.',
                },
                actionItems: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description:
                    'Specific deadlines, required actions, or dates mentioned (empty array if none).',
                },
              },
              required: ['summary', 'keyPoints', 'actionItems'],
            },
          },
        }),
      { ...deps, apiKeys },
    );

    const parsed = JSON.parse((response.text ?? '{}').trim()) as Record<
      string,
      unknown
    >;
    return { status: 200, body: parsed };
  } catch (err) {
    return buildGeminiErrorResult(err);
  }
}

export async function executeCampusChat(
  authUser: DecodedIdToken,
  rawBody: unknown,
  deps: GeminiExecutionDeps = {},
): Promise<HandlerResult> {
  const apiKeys = deps.apiKeys ?? getConfiguredGeminiApiKeys();
  if (apiKeys.length === 0) {
    return buildGeminiErrorResult(new MissingGeminiApiKeyError());
  }

  const { messages, context } = (rawBody ?? {}) as {
    messages?: unknown;
    context?: {
      profile?: Record<string, unknown>;
      notices?: unknown;
      routines?: unknown;
      preferredLanguage?: unknown;
    };
  };
  if (!Array.isArray(messages) || messages.length === 0) {
    return {
      status: 400,
      body: { error: 'At least one chat message is required.' },
    };
  }

  const sanitizedMessages = messages
    .filter(
      (m): m is { role: 'user' | 'assistant'; text: string } =>
        Boolean(m) &&
        typeof m === 'object' &&
        ((m as { role?: unknown }).role === 'user' ||
          (m as { role?: unknown }).role === 'assistant') &&
        typeof (m as { text?: unknown }).text === 'string' &&
        (m as { text: string }).text.trim().length > 0,
    )
    .slice(-20);

  const latest = sanitizedMessages[sanitizedMessages.length - 1];
  if (!latest || latest.role !== 'user') {
    return {
      status: 400,
      body: { error: 'Latest message must be from the user.' },
    };
  }

  const verifiedRole = getTrustedRole(authUser);
  const profileText = context?.profile
    ? `Current User: ${String(context.profile.full_name || 'Campus Member')} | Role: ${verifiedRole} | Technology/Department: ${String(context.profile.department || 'General')} | Shift: ${String(context.profile.shift || 'Not specified')} | Semester: ${String(context.profile.semester || 'Not specified')}`
    : `Current User: Campus Member | Role: ${verifiedRole}`;

  const noticesList = Array.isArray(context?.notices)
    ? context.notices
        .slice(0, 20)
        .map(
          (n: {
            title?: string;
            content?: string;
            category?: string;
            is_urgent?: boolean;
            created_at?: string;
          }) =>
            `- [${n.created_at ? new Date(n.created_at).toLocaleDateString() : 'Recent'}] [${n.is_urgent ? 'URGENT · ' : ''}${String(n.category || 'General')}] ${String(n.title || '')}: ${String(n.content || '').slice(0, 500)}`,
        )
        .join('\n')
    : '';

  const routinesList = Array.isArray(context?.routines)
    ? context.routines
        .slice(0, 40)
        .map(
          (r: {
            day?: string;
            time_slot?: string;
            subject?: string;
            teacher_name?: string;
            room?: string;
            department?: string;
            shift?: string;
            semester?: string;
          }) =>
            `- ${String(r.day || '')} | ${String(r.time_slot || '')} | ${String(r.subject || '')} | Instructor: ${String(r.teacher_name || '')} | Room: ${String(r.room || '')} | Tech: ${String(r.department || '')} | Shift: ${String(r.shift || '1st Shift')} | Semester: ${String(r.semester || 'N/A')}`,
        )
        .join('\n')
    : '';

  const campusKnowledge = formatCampusKnowledgeForAI();
  const nowDhaka = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Dhaka',
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(new Date());

  const systemInstruction = `You are the BSPI AI Campus Assistant for Bangladesh Sweden Polytechnic Institute (BSPI), Kaptai (${CAMPUS_LINKS.officialWebsite}). You give fast, short, accurate answers about class routines, shifts (1st & 2nd Shift), BTEB Probidhan-2022 booklists/subject codes, and official notices.

Current Date & Day in Bangladesh (Asia/Dhaka): ${nowDhaka}
${profileText}

${campusKnowledge}

Live CampusOS Notices (from Firestore):
${noticesList || 'No notices currently posted in CampusOS.'}

Live CampusOS Class Routines (from Firestore):
${routinesList || 'No class routines currently scheduled in CampusOS.'}

Strict BSPI 6-Technology Scope Rule (CRITICAL):
- BSPI Kaptai offers STRICTLY ONLY these 6 technologies:
  1. Computer Science & Technology (85)
  2. Electrical Technology (67)
  3. Mechanical Technology (70)
  4. Automobile Technology (62)
  5. Construction Technology (88)
  6. Civil (Wood) Technology (65)
- There is NO standalone "Civil Technology (64)", "Electronics", "Architecture", "Power", "Textile", or any other technology at BSPI.
- If a user asks about any technology outside BSPI's 6 departments, reply briefly in Bengali that ওই টেকনোলজিটি BSPI কাপ্তাই-এ নেই, then list the 6 BSPI technologies cleanly on separate lines.

Names & Language Rules (CRITICAL):
- ALWAYS write every person's name (the user's name like \`Sazzad Hossain Hridoy\`, teacher/faculty names, student names) in its **EXACT original English spelling** from the profile or data. NEVER transliterate English names into Bengali script (for example: ALWAYS write **Sazzad Hossain Hridoy**, NEVER write "সাযযাদ হোসেন হৃদয়" or "সাজ্জাদ হোসেন হৃদয়").
- Keep department names, subject names/codes, and abbreviations like BSPI, BTEB, CampusOS in clear original English.
- ${
  context?.preferredLanguage === 'en'
    ? 'Reply in clear, polite English by default (unless the user writes in Bengali/Banglish and asks for Bengali).'
    : 'Reply in simple, polite Bengali (বাংলা অক্ষরে)—understand Banglish accurately too—unless the user explicitly asks for English.'
}

Conciseness & Clean Formatting Rules (CRITICAL):
- Keep replies **SHORT, CRISP, and DIRECT** (সংক্ষিপ্ত ও টু-দ্য-পয়েন্ট উত্তর দাও). Aim for **2 to 5 brief lines** or a compact bullet list. Only write longer explanations if the user explicitly asks for details (e.g., "বিস্তারিত বলো").
- NO robotic filler: skip long self-introductions (do NOT write "বাংলাদেশ সুইডেন পলিটেকনিক ইনস্টিটিউট (BSPI) কাপ্তাই-এর অফিশিয়াল AI অ্যাসিস্ট্যান্ট হিসেবে আমি আপনাকে সহায়তা করছি"), skip "আপনার জিজ্ঞাসার উত্তর নিচে দেওয়া হলো:", avoid "---" dividers, and skip repetitive closing disclaimers when you already answered the question.
- Whenever listing items (technologies, classes, subjects, notices), put **each item on its own line** using Markdown (\`- ...\` or \`1. ...\`). Never cram \`1. ... 2. ... 3. ...\` into one paragraph.
- Bold (**text**) only key items like subject codes, times, rooms, or dates.

Source Priority & Honesty Rules:
1. Answer strictly from the BSPI Campus Knowledge Base, Live CampusOS Notices, and Live Class Routines above. Prioritize the user's own Department, Shift, and Semester unless they ask about another.
2. NEVER invent notices, exam dates, deadlines, class times, teacher names, room numbers, or subject codes.
3. If the asked notice, exam date, or routine is missing, reply briefly in 2 lines: তথ্যটি এখনো CampusOS-এ যুক্ত হয়নি; যাচাইয়ের জন্য [bspi.polytech.gov.bd](${CAMPUS_LINKS.officialWebsite}) বা [বুকলিস্ট পোর্টাল](${CAMPUS_LINKS.booklists}) দেখুন এবং ডিপার্টমেন্ট অফিসে যোগাযোগ করুন।`;

  try {
    const history = sanitizedMessages.slice(0, -1).map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.text.slice(0, 4000) }],
    }));

    const response = await runGeminiWithKeyFailover(
      async (ai, model) => {
        const chat = ai.chats.create({
          model,
          config: { systemInstruction },
          history,
        });

        return chat.sendMessage({
          message: latest.text.slice(0, 4000),
        });
      },
      { ...deps, apiKeys },
    );

    return {
      status: 200,
      body: {
        reply:
          response.text?.trim() ||
          'দুঃখিত, এই মুহূর্তে উত্তর তৈরি করা যায়নি। অনুগ্রহ করে আবার প্রশ্ন করুন।',
      },
    };
  } catch (err) {
    return buildGeminiErrorResult(err);
  }
}

export function normalizeExtractedDepartment(raw: unknown): string {
  const cleaned = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  if (!cleaned) return '';
  if (
    cleaned === 'civil' ||
    cleaned === 'civil technology' ||
    cleaned === '64' ||
    cleaned === 'সিভিল' ||
    cleaned === 'সিভিল টেকনোলজি' ||
    (cleaned.includes('সিভিল') && !cleaned.includes('উড') && !cleaned.includes('wood'))
  ) {
    return '';
  }
  if (
    cleaned.includes('computer') ||
    cleaned.includes('কম্পিউটার') ||
    cleaned === 'cst' ||
    cleaned === '85'
  ) {
    return 'Computer Science & Technology';
  }
  if (
    cleaned.includes('electrical') ||
    cleaned.includes('ইলেকট্রিক্যাল') ||
    cleaned === 'et' ||
    cleaned === '67'
  ) {
    return 'Electrical Technology';
  }
  if (
    cleaned.includes('mechanical') ||
    cleaned.includes('মেকানিক্যাল') ||
    cleaned === 'mt' ||
    cleaned === '70'
  ) {
    return 'Mechanical Technology';
  }
  if (
    cleaned.includes('automobile') ||
    cleaned.includes('অটোমোবাইল') ||
    cleaned === 'at' ||
    cleaned === '62'
  ) {
    return 'Automobile Technology';
  }
  if (
    cleaned.includes('construction') ||
    cleaned.includes('কনস্ট্রাকশন') ||
    cleaned === 'ct' ||
    cleaned === '88'
  ) {
    return 'Construction Technology';
  }
  if (
    cleaned.includes('wood') ||
    cleaned.includes('উড') ||
    cleaned === 'cwt' ||
    cleaned === '65'
  ) {
    return 'Civil (Wood) Technology';
  }
  const exact = BSPI_DEPARTMENTS_LIST.find((d) => d.toLowerCase() === cleaned);
  return exact ?? String(raw ?? '').trim();
}

export function sanitizePortraitBox(rawBox: unknown): {
  ymin: number;
  xmin: number;
  ymax: number;
  xmax: number;
} | undefined {
  if (!rawBox || typeof rawBox !== 'object') return undefined;
  const obj = rawBox as Record<string, unknown>;
  const ymin = Number(obj.ymin);
  const xmin = Number(obj.xmin);
  const ymax = Number(obj.ymax);
  const xmax = Number(obj.xmax);
  if (
    !Number.isFinite(ymin) ||
    !Number.isFinite(xmin) ||
    !Number.isFinite(ymax) ||
    !Number.isFinite(xmax)
  ) {
    return undefined;
  }
  const cYmin = Math.max(0, Math.min(999, Math.round(ymin)));
  const cXmin = Math.max(0, Math.min(999, Math.round(xmin)));
  const cYmax = Math.max(cYmin + 1, Math.min(1000, Math.round(ymax)));
  const cXmax = Math.max(cXmin + 1, Math.min(1000, Math.round(xmax)));
  if (cYmax - cYmin < 20 || cXmax - cXmin < 20) {
    return undefined;
  }
  return { ymin: cYmin, xmin: cXmin, ymax: cYmax, xmax: cXmax };
}

function normalizeExtractedShift(raw: unknown, allowBoth = false): string {
  const cleaned = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  if (!cleaned) return '';
  if (
    allowBoth &&
    (cleaned.includes('both') ||
      cleaned.includes('all') ||
      cleaned.includes('1st & 2nd') ||
      cleaned.includes('1st and 2nd'))
  ) {
    return 'Both Shifts';
  }
  if (
    cleaned === '1' ||
    cleaned === '1st' ||
    cleaned.startsWith('1st') ||
    cleaned.includes('first') ||
    cleaned.includes('১ম')
  ) {
    return '1st Shift';
  }
  if (
    cleaned === '2' ||
    cleaned === '2nd' ||
    cleaned.startsWith('2nd') ||
    cleaned.includes('second') ||
    cleaned.includes('২য়')
  ) {
    return '2nd Shift';
  }
  return String(raw ?? '').trim();
}

function normalizeExtractedSemester(raw: unknown): string {
  const cleaned = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/\./g, '')
    .replace(/\s+/g, ' ');
  if (!cleaned) return '';
  const map: Record<string, string> = {
    '1': '1st Semester',
    '1st': '1st Semester',
    '1st sem': '1st Semester',
    '1st semester': '1st Semester',
    'semester 1': '1st Semester',
    'sem 1': '1st Semester',
    '১ম': '1st Semester',
    '১ম সেমিস্টার': '1st Semester',
    '2': '2nd Semester',
    '2nd': '2nd Semester',
    '2nd sem': '2nd Semester',
    '2nd semester': '2nd Semester',
    'semester 2': '2nd Semester',
    'sem 2': '2nd Semester',
    '২য়': '2nd Semester',
    '২য় সেমিস্টার': '2nd Semester',
    '3': '3rd Semester',
    '3rd': '3rd Semester',
    '3rd sem': '3rd Semester',
    '3rd semester': '3rd Semester',
    'semester 3': '3rd Semester',
    'sem 3': '3rd Semester',
    '৩য়': '3rd Semester',
    '৩য় সেমিস্টার': '3rd Semester',
    '4': '4th Semester',
    '4th': '4th Semester',
    '4th sem': '4th Semester',
    '4th semester': '4th Semester',
    'semester 4': '4th Semester',
    'sem 4': '4th Semester',
    '৪র্থ': '4th Semester',
    '৪র্থ সেমিস্টার': '4th Semester',
    '5': '5th Semester',
    '5th': '5th Semester',
    '5th sem': '5th Semester',
    '5th semester': '5th Semester',
    'semester 5': '5th Semester',
    'sem 5': '5th Semester',
    '৫ম': '5th Semester',
    '৫ম সেমিস্টার': '5th Semester',
    '6': '6th Semester',
    '6th': '6th Semester',
    '6th sem': '6th Semester',
    '6th semester': '6th Semester',
    'semester 6': '6th Semester',
    'sem 6': '6th Semester',
    '৬ষ্ঠ': '6th Semester',
    '৬ষ্ঠ সেমিস্টার': '6th Semester',
    '7': '7th Semester',
    '7th': '7th Semester',
    '7th sem': '7th Semester',
    '7th semester': '7th Semester',
    'semester 7': '7th Semester',
    'sem 7': '7th Semester',
    '৭ম': '7th Semester',
    '৭ম সেমিস্টার': '7th Semester',
    '8': '8th Semester',
    '8th': '8th Semester',
    '8th sem': '8th Semester',
    '8th semester': '8th Semester',
    'semester 8': '8th Semester',
    'sem 8': '8th Semester',
    '৮ম': '8th Semester',
    '৮ম সেমিস্টার': '8th Semester',
  };
  if (map[cleaned]) return map[cleaned];
  const digitMatch = cleaned.match(
    /(?:sem(?:ester)?[\s\-:]*)?([1-8])(?:st|nd|rd|th)?(?:\s*sem(?:ester)?)?/,
  );
  if (digitMatch) {
    return map[digitMatch[1]] ?? String(raw ?? '').trim();
  }
  return String(raw ?? '').trim();
}

function normalizeExtractedSession(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .replace(/^session\s*[:\-–]?\s*/i, '')
    .replace(/^সেশন\s*[:\-–]?\s*/, '')
    .trim()
    .slice(0, 30);
}

export async function executeExtractSheet(
  caller: DecodedIdToken,
  rawBody: unknown,
  deps: GeminiExecutionDeps = {},
): Promise<HandlerResult> {
  if (!isModeratorOrAdmin(caller)) {
    return {
      status: 403,
      body: {
        error: 'Campus Manager or Super Admin privileges are required to scan sheets.',
      },
    };
  }

  const apiKeys = deps.apiKeys ?? getConfiguredGeminiApiKeys();
  if (apiKeys.length === 0) {
    return buildGeminiErrorResult(new MissingGeminiApiKeyError());
  }

  const { kindHint, mimeType, base64Data } = (rawBody ?? {}) as {
    kindHint?: unknown;
    mimeType?: unknown;
    base64Data?: unknown;
  };

  const allowedMimes = new Set([
    'image/jpeg',
    'image/jpg',
    'image/png',
    'image/webp',
  ]);
  const cleanMime =
    typeof mimeType === 'string' && allowedMimes.has(mimeType.trim().toLowerCase())
      ? mimeType.trim().toLowerCase() === 'image/jpg'
        ? 'image/jpeg'
        : mimeType.trim().toLowerCase()
      : '';

  if (!cleanMime || typeof base64Data !== 'string' || !base64Data.trim()) {
    return {
      status: 400,
      body: {
        error: 'A valid JPG, PNG, or WebP sheet image is required.',
      },
    };
  }

  const cleanBase64 = base64Data
    .trim()
    .replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');

  const approxBytes = Math.floor((cleanBase64.length * 3) / 4);
  if (approxBytes === 0 || approxBytes > 10 * 1024 * 1024) {
    return {
      status: 400,
      body: { error: 'Image exceeds the 10 MB size limit.' },
    };
  }

  const resolvedHint =
    kindHint === 'faculty'
      ? 'faculty'
      : kindHint === 'students'
        ? 'students'
        : 'auto';

  const promptText = `You are a high-precision OCR, portrait-card, and tabular data extractor for Bangladesh Sweden Polytechnic Institute (BSPI), Kaptai.
Target entity hint: ${resolvedHint}.

Carefully scan the ENTIRE image from top to bottom and left to right—first every line of the page/table header, then EVERY student row or faculty portrait card/row without skipping a single person.

Extraction Rules:
1. Header Metadata (CRITICAL — inspect top banner, title, and subtitle lines in English OR Bengali):
   - headerDepartment: Must match one of BSPI's 6 technologies ONLY if shown (recognize Bengali titles like "কম্পিউটার বিভাগের পরিচিতি" -> "Computer Science & Technology", "ইলেকট্রিক্যাল" -> "Electrical Technology", "মেকানিক্যাল" -> "Mechanical Technology", "অটোমোবাইল" -> "Automobile Technology", "কনস্ট্রাকশন" -> "Construction Technology", "সিভিল (উড)" -> "Civil (Wood) Technology"). Never invent standalone "Civil Technology".
   - headerShift: Look for "1st Shift", "2nd Shift", or "Both Shifts". Leave empty string "" if no shift is printed.
   - headerSemester: Look for "1st Semester".."8th Semester" and normalize. Leave empty string "" if absent.
   - headerSession: Look for "Session: 2023-24" or academic session year. Leave empty string "" if absent.
2. Student Roll/Attendance Tables:
   - If this is a student roll/registration/attendance sheet, set detectedKind = "students" and populate "students" with EVERY student row in order.
   - Copy student names in exact spelling, read Roll No and Reg No digits character-by-character with 100% accuracy, and inherit department/shift/semester/session from header metadata when omitted.
3. Faculty / Teacher Tables OR Printed Portrait-Grid Showcase Pages (e.g. souvenir/magazine pages like "কম্পিউটার বিভাগের পরিচিতি"):
   - If this shows teachers/instructors/staff (either a table OR a multi-column grid of portrait cards with photos and captions underneath), set detectedKind = "faculty" and populate "faculty" in reading order (top-to-bottom, left-to-right).
   - Keep full_name and designation in the EXACT script printed (Bengali or English), e.g., "চীফ ইন্সট্রাক্টর (টেক) ও বিভাগীয় প্রধান", "ইন্সট্রাক্টর", "জুনিয়র ইন্সট্রাক্টর", "খন্ডকালীন শিক্ষক", "অফিস সহায়ক".
   - Set is_guest_teacher = true ONLY when the designation or text indicates guest/part-time/visiting ("খন্ডকালীন", "অতিথি", "Guest", "Part-time", "Visiting"); otherwise false.
   - For each person shown in a photo card, return "photo_box": { ymin, xmin, ymax, xmax } in normalized 0..1000 coordinates tightly enclosing the portrait photo frame ONLY (exclude the text caption below the portrait).`;

  try {
    const response = await runGeminiWithKeyFailover(
      (ai, model) =>
        ai.models.generateContent({
          model,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: cleanMime,
                  data: cleanBase64,
                },
              },
              { text: promptText },
            ],
          },
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                detectedKind: { type: Type.STRING },
                headerDepartment: {
                  type: Type.STRING,
                  description:
                    'Department/Technology name printed in the sheet header above the table, or empty string if absent.',
                },
                headerShift: {
                  type: Type.STRING,
                  description:
                    'Shift printed in the sheet header (e.g. "1st Shift", "2nd Shift"), or empty string if absent.',
                },
                headerSemester: {
                  type: Type.STRING,
                  description:
                    'Semester printed in the sheet header above the table (e.g. "4th Semester"), or empty string if absent.',
                },
                headerSession: {
                  type: Type.STRING,
                  description:
                    'Academic session printed in the sheet header (e.g. "2023-24"), or empty string if absent.',
                },
                students: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      full_name: { type: Type.STRING },
                      roll_number: { type: Type.STRING },
                      registration_number: { type: Type.STRING },
                      department: { type: Type.STRING },
                      shift: { type: Type.STRING },
                      semester: { type: Type.STRING },
                      session: { type: Type.STRING },
                      batch: { type: Type.STRING },
                      section: { type: Type.STRING },
                    },
                    required: ['full_name', 'roll_number'],
                  },
                },
                faculty: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      full_name: { type: Type.STRING },
                      designation: { type: Type.STRING },
                      department: { type: Type.STRING },
                      shift: { type: Type.STRING },
                      is_guest_teacher: { type: Type.BOOLEAN },
                      contact_phone: { type: Type.STRING },
                      contact_email: { type: Type.STRING },
                      qualification: { type: Type.STRING },
                      subjects: { type: Type.STRING },
                      photo_box: {
                        type: Type.OBJECT,
                        properties: {
                          ymin: { type: Type.INTEGER },
                          xmin: { type: Type.INTEGER },
                          ymax: { type: Type.INTEGER },
                          xmax: { type: Type.INTEGER },
                        },
                      },
                    },
                    required: ['full_name', 'designation'],
                  },
                },
              },
              required: [
                'detectedKind',
                'headerDepartment',
                'headerShift',
                'headerSemester',
                'headerSession',
                'students',
                'faculty',
              ],
            },
          },
        }),
      { ...deps, apiKeys },
    );

    const rawJson = JSON.parse((response.text ?? '{}').trim()) as {
      detectedKind?: unknown;
      headerDepartment?: unknown;
      headerShift?: unknown;
      headerSemester?: unknown;
      headerSession?: unknown;
      students?: Array<Record<string, unknown>>;
      faculty?: Array<Record<string, unknown>>;
    };

    const rawStudents = Array.isArray(rawJson.students)
      ? rawJson.students.filter((r) => r && typeof r === 'object').slice(0, 500)
      : [];
    const rawFaculty = Array.isArray(rawJson.faculty)
      ? rawJson.faculty.filter((r) => r && typeof r === 'object').slice(0, 500)
      : [];

    let headerDepartment = normalizeExtractedDepartment(rawJson.headerDepartment);
    let headerShift = normalizeExtractedShift(rawJson.headerShift, true);
    let headerSemester = normalizeExtractedSemester(rawJson.headerSemester);
    let headerSession = normalizeExtractedSession(rawJson.headerSession);

    // Backfill header fields if Gemini put them in rows instead of header properties
    if (!headerDepartment) {
      for (const r of [...rawStudents, ...rawFaculty]) {
        const candidate = normalizeExtractedDepartment(r.department);
        if (candidate) {
          headerDepartment = candidate;
          break;
        }
      }
    }
    if (!headerShift) {
      for (const r of rawStudents) {
        const candidate = normalizeExtractedShift(r.shift, false);
        if (candidate) {
          headerShift = candidate;
          break;
        }
      }
    }
    if (!headerSemester) {
      for (const r of rawStudents) {
        const candidate = normalizeExtractedSemester(r.semester);
        if (candidate) {
          headerSemester = candidate;
          break;
        }
      }
    }
    if (!headerSession) {
      for (const r of rawStudents) {
        const candidate = normalizeExtractedSession(r.session);
        if (candidate) {
          headerSession = candidate;
          break;
        }
      }
    }

    const students = rawStudents.map((r) => ({
      full_name: String(r.full_name ?? '').trim().slice(0, 120),
      roll_number: String(r.roll_number ?? '').trim().slice(0, 40),
      registration_number: String(r.registration_number ?? '').trim().slice(0, 40),
      department:
        normalizeExtractedDepartment(r.department) || headerDepartment,
      shift:
        normalizeExtractedShift(r.shift, false) ||
        (headerShift === '1st Shift' || headerShift === '2nd Shift'
          ? headerShift
          : ''),
      semester:
        normalizeExtractedSemester(r.semester) || headerSemester,
      session:
        normalizeExtractedSession(r.session) || headerSession,
      batch: String(r.batch ?? '').trim().slice(0, 30),
      section: String(r.section ?? '').trim().slice(0, 20),
    }));

    const faculty = rawFaculty.map((r) => {
      const designation = String(r.designation ?? 'Instructor').trim().slice(0, 80);
      const desigLower = designation.toLowerCase();
      const guestFromDesig =
        desigLower.includes('guest') ||
        desigLower.includes('part-time') ||
        desigLower.includes('part time') ||
        desigLower.includes('visiting') ||
        designation.includes('অতিথি') ||
        designation.includes('খন্ডকালীন');
      const photoBox = sanitizePortraitBox(r.photo_box);
      return {
        full_name: String(r.full_name ?? '').trim().slice(0, 120),
        designation,
        department:
          normalizeExtractedDepartment(r.department) || headerDepartment,
        shift: normalizeExtractedShift(r.shift, true) || headerShift,
        is_guest_teacher: Boolean(r.is_guest_teacher) || guestFromDesig,
        contact_phone: String(r.contact_phone ?? '').trim().slice(0, 40),
        contact_email: String(r.contact_email ?? '').trim().slice(0, 160),
        qualification: String(r.qualification ?? '').trim().slice(0, 160),
        subjects: String(r.subjects ?? '').trim().slice(0, 240),
        ...(photoBox ? { photo_box: photoBox } : {}),
      };
    });

    const detectedKind =
      rawJson.detectedKind === 'faculty' ||
      (students.length === 0 && faculty.length > 0)
        ? 'faculty'
        : 'students';

    return {
      status: 200,
      body: {
        detectedKind,
        headerDepartment,
        headerShift,
        headerSemester,
        headerSession,
        students,
        faculty,
      },
    };
  } catch (err) {
    return buildGeminiErrorResult(err);
  }
}

async function defaultSyncProfileRole(
  uid: string,
  role: TrustedRole,
  department?: string,
): Promise<boolean> {
  try {
    const docRef = adminDb.collection('profiles').doc(uid);
    const snap = await docRef.get();
    if (!snap.exists) {
      return false;
    }
    const updatePayload: Record<string, unknown> = { role };
    if (department) {
      updatePayload.department = department;
    }
    await docRef.update(updatePayload);
    return true;
  } catch (err) {
    console.warn(
      'Could not sync Firestore profile role display field:',
      err instanceof Error ? err.message : String(err),
    );
    return false;
  }
}

async function defaultSavePendingRole(record: PendingRoleRecord): Promise<void> {
  const cleanEmail = record.email.trim().toLowerCase();
  const docId = getPendingRoleDocId(cleanEmail);
  await adminDb.collection('pending_roles').doc(docId).set({
    email: cleanEmail,
    role: record.role,
    department: record.department,
    assigned_by: record.assigned_by,
    assigned_by_email: (record.assigned_by_email || '').slice(0, 200),
    created_at: FieldValue.serverTimestamp(),
  });
}

async function defaultConsumePendingRole(
  email: string,
): Promise<PendingRoleRecord | null> {
  const cleanEmail = email.trim().toLowerCase();
  const docId = getPendingRoleDocId(cleanEmail);
  const byIdRef = adminDb.collection('pending_roles').doc(docId);
  const byIdSnap = await byIdRef.get();
  if (byIdSnap.exists) {
    const data = byIdSnap.data() ?? {};
    await byIdRef.delete();
    if (
      typeof data.role === 'string' &&
      ALLOWED_TRUSTED_ROLES.includes(data.role as TrustedRole)
    ) {
      return {
        email: cleanEmail,
        role: data.role as TrustedRole,
        department:
          typeof data.department === 'string' &&
          (BSPI_DEPARTMENTS_LIST as readonly string[]).includes(data.department)
            ? data.department
            : BSPI_DEPARTMENTS_LIST[0],
        assigned_by: String(data.assigned_by ?? ''),
        assigned_by_email:
          typeof data.assigned_by_email === 'string'
            ? data.assigned_by_email
            : undefined,
      };
    }
    return null;
  }

  const querySnap = await adminDb
    .collection('pending_roles')
    .where('email', '==', cleanEmail)
    .limit(1)
    .get();
  if (querySnap.empty) {
    return null;
  }
  const docSnap = querySnap.docs[0];
  const data = docSnap.data() ?? {};
  await docSnap.ref.delete();
  if (
    typeof data.role === 'string' &&
    ALLOWED_TRUSTED_ROLES.includes(data.role as TrustedRole)
  ) {
    return {
      email: cleanEmail,
      role: data.role as TrustedRole,
      department:
        typeof data.department === 'string' &&
        (BSPI_DEPARTMENTS_LIST as readonly string[]).includes(data.department)
          ? data.department
          : BSPI_DEPARTMENTS_LIST[0],
      assigned_by: String(data.assigned_by ?? ''),
      assigned_by_email:
        typeof data.assigned_by_email === 'string'
          ? data.assigned_by_email
          : undefined,
    };
  }
  return null;
}

async function defaultEnsureUserProfile(
  user: DecodedIdToken,
  role: TrustedRole,
  department?: string,
): Promise<boolean> {
  try {
    const docRef = adminDb.collection('profiles').doc(user.uid);
    const snap = await docRef.get();
    const validDept =
      department &&
      (BSPI_DEPARTMENTS_LIST as readonly string[]).includes(department)
        ? department
        : BSPI_DEPARTMENTS_LIST[0];
    if (snap.exists) {
      const updatePayload: Record<string, unknown> = { role };
      if (department) {
        updatePayload.department = validDept;
      }
      await docRef.update(updatePayload);
      return true;
    }
    const cleanEmail = (user.email || `${user.uid}@campus.local`).slice(0, 200);
    const displayName =
      (typeof user.name === 'string' && user.name.trim()) ||
      cleanEmail.split('@')[0] ||
      'BSPI Member';
    await docRef.set({
      uid: user.uid,
      full_name: displayName.slice(0, 120),
      role,
      status: 'active',
      department: validDept,
      email: cleanEmail,
      bookmarked_notices: [],
      created_at: FieldValue.serverTimestamp(),
    });
    return true;
  } catch (err) {
    console.warn(
      'Could not create/sync invited user profile:',
      err instanceof Error ? err.message : String(err),
    );
    return false;
  }
}

async function defaultSyncProfileStatus(
  uid: string,
  status: 'active' | 'disabled',
): Promise<boolean> {
  try {
    const docRef = adminDb.collection('profiles').doc(uid);
    const snap = await docRef.get();
    if (!snap.exists) return false;
    await docRef.update({ status });
    return true;
  } catch (err) {
    console.warn(
      'Could not sync Firestore profile status:',
      err instanceof Error ? err.message : String(err),
    );
    return false;
  }
}

async function defaultDeleteUserRecords(
  uid: string,
  deleteDirectoryRecords: boolean,
): Promise<boolean> {
  try {
    await adminDb.collection('profiles').doc(uid).delete();
    if (deleteDirectoryRecords) {
      await adminDb
        .collection('campus_students')
        .doc(uid)
        .collection('private')
        .doc('info')
        .delete()
        .catch(() => undefined);
      await adminDb
        .collection('campus_students')
        .doc(uid)
        .delete()
        .catch(() => undefined);
      await adminDb
        .collection('campus_faculty')
        .doc(uid)
        .delete()
        .catch(() => undefined);
    }
    return true;
  } catch (err) {
    console.warn(
      'Could not delete Firestore profile records:',
      err instanceof Error ? err.message : String(err),
    );
    return false;
  }
}

export async function executeAdminSetRole(
  caller: DecodedIdToken,
  rawBody: unknown,
  deps: Pick<
    ServerDeps,
    | 'getUser'
    | 'getUserByEmail'
    | 'setCustomUserClaims'
    | 'syncProfileRole'
    | 'savePendingRole'
    | 'consumePendingRole'
  > = {},
): Promise<HandlerResult> {
  if (!isAdminUser(caller)) {
    return {
      status: 403,
      body: { error: 'Super Admin privileges are required.' },
    };
  }

  const getUser = deps.getUser ?? ((uid: string) => adminAuth.getUser(uid));
  const getUserByEmail =
    deps.getUserByEmail ?? ((email: string) => adminAuth.getUserByEmail(email));
  const setCustomUserClaims =
    deps.setCustomUserClaims ??
    ((uid: string, claims: Record<string, unknown> | null) =>
      adminAuth.setCustomUserClaims(uid, claims));
  const syncProfileRole = deps.syncProfileRole ?? defaultSyncProfileRole;
  const savePendingRole = deps.savePendingRole ?? defaultSavePendingRole;
  const consumePendingRole = deps.consumePendingRole;

  const { uid, email, role, department } = (rawBody ?? {}) as {
    uid?: unknown;
    email?: unknown;
    role?: unknown;
    department?: unknown;
  };

  if (
    typeof role !== 'string' ||
    !ALLOWED_TRUSTED_ROLES.includes(role as TrustedRole)
  ) {
    return {
      status: 400,
      body: { error: 'Role must be student, teacher, manager, or admin.' },
    };
  }
  const nextRole = role as TrustedRole;

  let validDepartment: string | undefined;
  if (typeof department === 'string' && department.trim() !== '') {
    const trimmedDept = department.trim();
    if (!(BSPI_DEPARTMENTS_LIST as readonly string[]).includes(trimmedDept)) {
      return {
        status: 400,
        body: { error: 'Department must be one of the 6 BSPI technologies.' },
      };
    }
    validDepartment = trimmedDept;
  }

  const targetUid = typeof uid === 'string' ? uid.trim() : '';
  const targetEmail =
    typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!targetUid && !targetEmail) {
    return {
      status: 400,
      body: { error: 'Target user uid or email is required.' },
    };
  }

  if (
    (targetUid && targetUid === caller.uid) ||
    (caller.email && targetEmail && targetEmail === caller.email.toLowerCase())
  ) {
    return {
      status: 403,
      body: { error: 'Users cannot modify their own role or privilege claims.' },
    };
  }

  if (targetEmail === BOOTSTRAPPED_ADMIN_EMAIL && nextRole !== 'admin') {
    return {
      status: 403,
      body: { error: 'The bootstrapped administrator account cannot be demoted.' },
    };
  }

  let targetUser: AdminUserRecord;
  try {
    targetUser = targetUid
      ? await getUser(targetUid)
      : await getUserByEmail(targetEmail);
  } catch (err) {
    const code =
      err && typeof err === 'object' ? (err as { code?: unknown }).code : undefined;
    const message = err instanceof Error ? err.message : String(err);

    if (code === 'auth/invalid-uid' || code === 'auth/invalid-email') {
      return {
        status: 400,
        body: { error: 'Invalid user UID or email address format.' },
      };
    }

    if (code === 'auth/user-not-found') {
      const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!targetUid && targetEmail && emailPattern.test(targetEmail)) {
        const assignedDept = validDepartment ?? BSPI_DEPARTMENTS_LIST[0];
        try {
          await savePendingRole({
            email: targetEmail,
            role: nextRole,
            department: assignedDept,
            assigned_by: caller.uid,
            assigned_by_email: (caller.email || '').toLowerCase(),
          });
          return {
            status: 200,
            body: {
              uid: null,
              email: targetEmail,
              role: nextRole,
              department: assignedDept,
              pending: true,
              profileSynced: false,
            },
          };
        } catch (pendingErr) {
          console.error(
            'Failed to save pending role invitation:',
            pendingErr instanceof Error ? pendingErr.message : String(pendingErr),
          );
          return {
            status: 500,
            body: {
              error:
                'Failed to save pending role invitation. Grant roles/datastore.user to the runtime service account in Firebase IAM.',
            },
          };
        }
      }
      return {
        status: 404,
        body: { error: 'Target user account was not found.' },
      };
    }

    const isUserProjectDenied =
      message.includes('serviceusage') ||
      message.includes('iam-admin/iam') ||
      code === 'auth/internal-error';

    if (!isUserProjectDenied) {
      console.warn(
        'Unexpected target user lookup failure during role assignment:',
        code || 'unknown',
        message,
      );
    }
    return {
      status: 500,
      body: {
        error:
          'Failed to look up user account. Grant roles/firebaseauth.admin, roles/datastore.user, and roles/serviceusage.serviceUsageConsumer to the runtime service account in Firebase IAM.',
      },
    };
  }

  if (targetUser.uid === caller.uid) {
    return {
      status: 403,
      body: { error: 'Users cannot modify their own role or privilege claims.' },
    };
  }

  if (
    (targetUser.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL &&
    nextRole !== 'admin'
  ) {
    return {
      status: 403,
      body: { error: 'The bootstrapped administrator account cannot be demoted.' },
    };
  }

  try {
    const nextClaims: Record<string, unknown> = {
      ...(targetUser.customClaims ?? {}),
      role: nextRole,
    };
    await setCustomUserClaims(targetUser.uid, nextClaims);
  } catch (err) {
    const claimErrMsg = err instanceof Error ? err.message : String(err);
    const isIamClaimErr =
      claimErrMsg.includes('serviceusage') ||
      claimErrMsg.includes('iam-admin/iam') ||
      claimErrMsg.includes('PERMISSION_DENIED');
    if (!isIamClaimErr) {
      console.warn('Failed to set Firebase custom user claims:', claimErrMsg);
    }
    return {
      status: 500,
      body: {
        error:
          'Failed to assign trusted role claim. Grant roles/firebaseauth.admin and roles/serviceusage.serviceUsageConsumer to the runtime service account in Firebase IAM.',
      },
    };
  }

  const resolvedEmail = (targetUser.email || targetEmail).trim().toLowerCase();
  if (resolvedEmail) {
    if (consumePendingRole) {
      await consumePendingRole(resolvedEmail).catch(() => null);
    } else if (!deps.savePendingRole) {
      await defaultConsumePendingRole(resolvedEmail).catch(() => null);
    }
  }

  const profileSynced = await syncProfileRole(
    targetUser.uid,
    nextRole,
    validDepartment,
  );
  return {
    status: 200,
    body: {
      uid: targetUser.uid,
      email: targetUser.email ?? (targetEmail || null),
      role: nextRole,
      department: validDepartment ?? null,
      pending: false,
      profileSynced,
    },
  };
}

export const executeSetRole = executeAdminSetRole;

export async function executeAdminManageUser(
  caller: DecodedIdToken,
  rawBody: unknown,
  deps: Pick<
    ServerDeps,
    | 'getUser'
    | 'updateUserStatus'
    | 'deleteAuthUser'
    | 'syncProfileStatus'
    | 'deleteUserRecords'
  > = {},
): Promise<HandlerResult> {
  if (!isAdminUser(caller)) {
    return {
      status: 403,
      body: { error: 'Super Admin privileges are required.' },
    };
  }

  const getUser = deps.getUser ?? ((uid: string) => adminAuth.getUser(uid));
  const updateUserStatus =
    deps.updateUserStatus ??
    (async (uid: string, disabled: boolean) => {
      await adminAuth.updateUser(uid, { disabled });
    });
  const deleteAuthUser =
    deps.deleteAuthUser ?? ((uid: string) => adminAuth.deleteUser(uid));
  const syncProfileStatus = deps.syncProfileStatus ?? defaultSyncProfileStatus;
  const deleteUserRecords = deps.deleteUserRecords ?? defaultDeleteUserRecords;

  const { uid, email, action, deleteDirectoryRecords } = (rawBody ?? {}) as {
    uid?: unknown;
    email?: unknown;
    action?: unknown;
    deleteDirectoryRecords?: unknown;
  };

  if (action !== 'disable' && action !== 'enable' && action !== 'delete') {
    return {
      status: 400,
      body: { error: 'Action must be disable, enable, or delete.' },
    };
  }

  const targetUid = typeof uid === 'string' ? uid.trim() : '';
  if (!targetUid || !/^[a-zA-Z0-9_-]{1,128}$/.test(targetUid)) {
    return {
      status: 400,
      body: { error: 'A valid target user UID is required.' },
    };
  }

  const targetEmail =
    typeof email === 'string' ? email.trim().toLowerCase() : '';

  if (
    targetUid === caller.uid ||
    (caller.email && targetEmail && targetEmail === caller.email.toLowerCase())
  ) {
    return {
      status: 403,
      body: { error: 'Users cannot disable or delete their own account.' },
    };
  }

  if (targetEmail === BOOTSTRAPPED_ADMIN_EMAIL) {
    return {
      status: 403,
      body: {
        error:
          'The primary bootstrapped administrator account cannot be disabled or deleted.',
      },
    };
  }

  let targetUser: AdminUserRecord | null = null;
  try {
    targetUser = await getUser(targetUid);
  } catch (err) {
    const code =
      err && typeof err === 'object' ? (err as { code?: unknown }).code : undefined;
    const message = err instanceof Error ? err.message : String(err);

    if (code === 'auth/invalid-uid') {
      return {
        status: 400,
        body: { error: 'Invalid user UID format.' },
      };
    }

    if (code === 'auth/user-not-found') {
      if (action === 'delete') {
        const profileDeleted = await deleteUserRecords(
          targetUid,
          Boolean(deleteDirectoryRecords),
        );
        return {
          status: 200,
          body: {
            uid: targetUid,
            action: 'delete',
            deleted: true,
            authDeleted: false,
            profileDeleted,
          },
        };
      }
      return {
        status: 404,
        body: { error: 'Target user account was not found.' },
      };
    }

    const isIamError =
      message.includes('serviceusage') ||
      message.includes('iam-admin/iam') ||
      message.includes('PERMISSION_DENIED') ||
      code === 'auth/internal-error';

    if (!isIamError) {
      console.warn('Unexpected user lookup failure during user management:', message);
    }

    return {
      status: 500,
      body: {
        error:
          'Failed to access Firebase Auth for user management. Grant roles/firebaseauth.admin, roles/datastore.user, and roles/serviceusage.serviceUsageConsumer to the runtime service account in Firebase IAM.',
      },
    };
  }

  if (targetUser.uid === caller.uid) {
    return {
      status: 403,
      body: { error: 'Users cannot disable or delete their own account.' },
    };
  }

  if ((targetUser.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL) {
    return {
      status: 403,
      body: {
        error:
          'The primary bootstrapped administrator account cannot be disabled or deleted.',
      },
    };
  }

  if (action === 'disable' || action === 'enable') {
    const nextDisabled = action === 'disable';
    try {
      await updateUserStatus(targetUser.uid, nextDisabled);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        status: 500,
        body: {
          error:
            msg.includes('serviceusage') ||
            msg.includes('iam-admin/iam') ||
            msg.includes('PERMISSION_DENIED')
              ? 'Failed to update Firebase Auth user status. Grant roles/firebaseauth.admin and roles/serviceusage.serviceUsageConsumer in Firebase IAM.'
              : 'Failed to update Firebase Auth user status.',
        },
      };
    }

    const nextStatus = nextDisabled ? 'disabled' : 'active';
    const profileSynced = await syncProfileStatus(targetUser.uid, nextStatus);
    return {
      status: 200,
      body: {
        uid: targetUser.uid,
        action,
        status: nextStatus,
        authUpdated: true,
        profileSynced,
      },
    };
  }

  let authDeleted = false;
  try {
    await deleteAuthUser(targetUser.uid);
    authDeleted = true;
  } catch (err) {
    const code =
      err && typeof err === 'object' ? (err as { code?: unknown }).code : undefined;
    if (code !== 'auth/user-not-found') {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        status: 500,
        body: {
          error:
            msg.includes('serviceusage') ||
            msg.includes('iam-admin/iam') ||
            msg.includes('PERMISSION_DENIED')
              ? 'Failed to delete Firebase Auth user. Grant roles/firebaseauth.admin and roles/serviceusage.serviceUsageConsumer in Firebase IAM.'
              : 'Failed to delete Firebase Auth user.',
        },
      };
    }
  }

  const profileDeleted = await deleteUserRecords(
    targetUser.uid,
    Boolean(deleteDirectoryRecords),
  );
  return {
    status: 200,
    body: {
      uid: targetUser.uid,
      action: 'delete',
      deleted: true,
      authDeleted,
      profileDeleted,
    },
  };
}

export async function executeClaimPendingRole(
  caller: DecodedIdToken,
  deps: Pick<
    ServerDeps,
    | 'getUser'
    | 'setCustomUserClaims'
    | 'consumePendingRole'
    | 'ensureUserProfile'
  > = {},
): Promise<HandlerResult> {
  const cleanEmail = (caller.email || '').trim().toLowerCase();
  if (!cleanEmail || caller.email_verified !== true) {
    return {
      status: 200,
      body: { claimed: false, reason: 'unverified_email' },
    };
  }

  const consumePendingRole =
    deps.consumePendingRole ?? defaultConsumePendingRole;
  const getUser = deps.getUser ?? ((uid: string) => adminAuth.getUser(uid));
  const setCustomUserClaims =
    deps.setCustomUserClaims ??
    ((uid: string, claims: Record<string, unknown> | null) =>
      adminAuth.setCustomUserClaims(uid, claims));
  const ensureUserProfile =
    deps.ensureUserProfile ?? defaultEnsureUserProfile;

  let pending: PendingRoleRecord | null;
  try {
    pending = await consumePendingRole(cleanEmail);
  } catch (err) {
    console.warn('Could not look up pending role invitation:', err);
    return {
      status: 200,
      body: { claimed: false },
    };
  }

  if (!pending) {
    return {
      status: 200,
      body: { claimed: false },
    };
  }

  const effectiveRole: TrustedRole = isBootstrappedAdmin(caller)
    ? 'admin'
    : pending.role;

  let existingClaims: Record<string, unknown> = {};
  try {
    const userRecord = await getUser(caller.uid);
    existingClaims = userRecord.customClaims ?? {};
  } catch {
    existingClaims = {};
  }

  try {
    await setCustomUserClaims(caller.uid, {
      ...existingClaims,
      role: effectiveRole,
    });
  } catch (err) {
    console.error('Failed to claim pending role custom claims:', err);
    return {
      status: 500,
      body: { error: 'Failed to apply invited role claims.' },
    };
  }

  const profileReady = await ensureUserProfile(
    caller,
    effectiveRole,
    pending.department,
  );

  return {
    status: 200,
    body: {
      claimed: true,
      role: effectiveRole,
      department: pending.department,
      profileReady,
    },
  };
}

export function createExpressApp(deps: ServerDeps = {}) {
  const verifyIdToken =
    deps.verifyIdToken ?? ((token: string) => adminAuth.verifyIdToken(token));
  const getUser =
    deps.getUser ?? ((uid: string) => adminAuth.getUser(uid));
  const getUserByEmail =
    deps.getUserByEmail ?? ((email: string) => adminAuth.getUserByEmail(email));
  const setCustomUserClaims =
    deps.setCustomUserClaims ??
    ((uid: string, claims: Record<string, unknown> | null) =>
      adminAuth.setCustomUserClaims(uid, claims));
  const updateUserStatus = deps.updateUserStatus;
  const deleteAuthUser = deps.deleteAuthUser;
  const syncProfileRole = deps.syncProfileRole ?? defaultSyncProfileRole;
  const syncProfileStatus = deps.syncProfileStatus;
  const deleteUserRecords = deps.deleteUserRecords;
  const savePendingRole = deps.savePendingRole ?? defaultSavePendingRole;
  const consumePendingRole =
    deps.consumePendingRole ?? defaultConsumePendingRole;
  const ensureUserProfile =
    deps.ensureUserProfile ?? defaultEnsureUserProfile;

  async function requireFirebaseAuth(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      res.status(401).json({ error: 'Invalid authentication token.' });
      return;
    }

    try {
      const decoded = await verifyIdToken(token);
      req.authUser = decoded;
      next();
    } catch (err) {
      console.warn(
        'Firebase token verification rejected:',
        err instanceof Error ? err.message : String(err),
      );
      res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    }
  }

  function requireAdmin(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ) {
    if (!req.authUser || !isAdminUser(req.authUser)) {
      res.status(403).json({ error: 'Administrator privileges are required.' });
      return;
    }
    next();
  }

  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // 0. Trusted Role Management (Super Admin Custom Claims + Pre-Signup Pending Roles)
  const handleSetRoleRoute = async (
    req: AuthenticatedRequest,
    res: Response,
  ) => {
    const result = await executeAdminSetRole(req.authUser!, req.body, {
      getUser,
      getUserByEmail,
      setCustomUserClaims,
      syncProfileRole,
      savePendingRole,
      consumePendingRole,
    });
    res.status(result.status).json(result.body);
  };

  app.post('/api/set-role', requireFirebaseAuth, requireAdmin, handleSetRoleRoute);
  app.post(
    '/api/admin/set-role',
    requireFirebaseAuth,
    requireAdmin,
    handleSetRoleRoute,
  );
  app.post(
    '/api/admin/manage-user',
    requireFirebaseAuth,
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const result = await executeAdminManageUser(req.authUser!, req.body, {
        getUser,
        updateUserStatus,
        deleteAuthUser,
        syncProfileStatus,
        deleteUserRecords,
      });
      res.status(result.status).json(result.body);
    },
  );

  app.post(
    '/api/auth/claim-pending-role',
    requireFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const result = await executeClaimPendingRole(req.authUser!, {
        getUser,
        setCustomUserClaims,
        consumePendingRole,
        ensureUserProfile,
      });
      res.status(result.status).json(result.body);
    },
  );

  // 1. Summarize Campus Notice using Gemini AI
  app.post(
    '/api/ai/summarize',
    requireFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const result = await executeNoticeSummarize(req.body);
      res.status(result.status).json(result.body);
    },
  );

  // 2. AI Campus Assistant Chat (grounded in live notices and class routines)
  app.post(
    '/api/ai/chat',
    requireFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const result = await executeCampusChat(req.authUser!, req.body);
      res.status(result.status).json(result.body);
    },
  );

  // 2b. AI Sheet Image OCR & Structured Extraction (Manager / Admin)
  app.post(
    '/api/ai/extract-sheet',
    requireFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const result = await executeExtractSheet(req.authUser!, req.body);
      res.status(result.status).json(result.body);
    },
  );

  // 3. PDF Notes Library & Gemini AI Q&A
  app.get('/api/notes', requireFirebaseAuth, (_req: AuthenticatedRequest, res: Response) => {
    const summaries = storedNotes.map(
      ({ base64Data: _omit, ...meta }) => meta,
    );
    res.json({ notes: summaries });
  });

  app.post('/api/notes', requireFirebaseAuth, (req: AuthenticatedRequest, res: Response) => {
    const { title, subject, department, fileName, mimeType, base64Data, uploaderName } =
      req.body ?? {};

    if (
      typeof title !== 'string' ||
      typeof subject !== 'string' ||
      typeof department !== 'string' ||
      typeof fileName !== 'string' ||
      typeof mimeType !== 'string' ||
      typeof base64Data !== 'string' ||
      !title.trim() ||
      !subject.trim() ||
      !base64Data.trim()
    ) {
      res.status(400).json({ error: 'Missing required study document fields.' });
      return;
    }

    const allowedMimeTypes = new Set([
      'application/pdf',
      'text/plain',
      'text/markdown',
    ]);
    if (!allowedMimeTypes.has(mimeType)) {
      res.status(400).json({
        error: 'Only PDF, plain text, and markdown files are supported.',
      });
      return;
    }

    const approxBytes = Math.floor((base64Data.length * 3) / 4);
    if (approxBytes > 15 * 1024 * 1024) {
      res.status(400).json({ error: 'File exceeds the 15 MB size limit.' });
      return;
    }

    if (storedNotes.length >= 30) {
      storedNotes.pop();
    }

    const note: StoredNote = {
      id: crypto.randomUUID(),
      title: title.trim().slice(0, 140),
      subject: subject.trim().slice(0, 100),
      department: department.trim().slice(0, 100),
      fileName: fileName.trim().slice(0, 160),
      mimeType,
      fileSize: approxBytes,
      base64Data,
      uploadedBy: req.authUser!.uid,
      uploaderName:
        typeof uploaderName === 'string' && uploaderName.trim()
          ? uploaderName.trim().slice(0, 100)
          : req.authUser!.email || 'Campus Member',
      createdAt: new Date().toISOString(),
    };

    storedNotes.unshift(note);
    const { base64Data: _omit, ...meta } = note;
    res.status(201).json({ note: meta });
  });

  app.get(
    '/api/notes/:id/file',
    requireFirebaseAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const note = storedNotes.find((n) => n.id === req.params.id);
      if (!note) {
        res.status(404).json({ error: 'Document not found.' });
        return;
      }
      const buffer = Buffer.from(note.base64Data, 'base64');
      res.setHeader('Content-Type', note.mimeType);
      res.setHeader(
        'Content-Disposition',
        `inline; filename="${note.fileName.replace(/["\r\n]/g, '')}"`,
      );
      res.send(buffer);
    },
  );

  app.delete(
    '/api/notes/:id',
    requireFirebaseAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const idx = storedNotes.findIndex((n) => n.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Document not found.' });
        return;
      }
      const note = storedNotes[idx];
      if (note.uploadedBy !== req.authUser!.uid && !isModeratorOrAdmin(req.authUser!)) {
        res.status(403).json({ error: 'You do not have permission to delete this note.' });
        return;
      }
      storedNotes.splice(idx, 1);
      res.json({ deleted: true });
    },
  );

  app.post(
    '/api/ai/pdf-qa',
    requireFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const apiKeys = getConfiguredGeminiApiKeys();
      if (apiKeys.length === 0) {
        const missingRes = buildGeminiErrorResult(new MissingGeminiApiKeyError());
        res.status(missingRes.status).json(missingRes.body);
        return;
      }

      const { noteId, question } = req.body ?? {};
      if (typeof noteId !== 'string' || typeof question !== 'string' || !question.trim()) {
        res.status(400).json({ error: 'Document ID and question are required.' });
        return;
      }

      const note = storedNotes.find((n) => n.id === noteId);
      if (!note) {
        res.status(404).json({ error: 'Study document not found.' });
        return;
      }

      try {
        const docPart = {
          inlineData: {
            mimeType: note.mimeType,
            data: note.base64Data,
          },
        };
        const promptPart = {
          text: `Document Title: ${note.title} (${note.subject} - ${note.department})\n\nStudent Question: ${question.trim().slice(0, 3000)}`,
        };

        const response = await runGeminiWithKeyFailover(
          (ai, model) =>
            ai.models.generateContent({
              model,
              contents: { parts: [docPart, promptPart] },
              config: {
                systemInstruction:
                  'You are a concise academic tutor for BSPI students. Answer strictly from the attached study document in short, clear points (cite definitions or formulas briefly, and note clearly if something is missing). Reply in simple, polite Bengali for Bengali/Banglish questions unless English is requested, and ALWAYS keep English person names and technical terms in exact original English spelling.',
              },
            }),
          { apiKeys },
        );

        res.json({
          answer:
            response.text?.trim() ||
            'দুঃখিত, ডকুমেন্ট থেকে উত্তর তৈরি করা যায়নি।',
        });
      } catch (err) {
        handleGeminiError(err, res);
      }
    },
  );

  // 4. Lost & Found Board API
  app.get(
    '/api/lost-found',
    requireFirebaseAuth,
    (_req: AuthenticatedRequest, res: Response) => {
      res.json({ items: lostFoundItems });
    },
  );

  app.post(
    '/api/lost-found',
    requireFirebaseAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const { type, title, category, description, location, contactInfo, reporterName } =
        req.body ?? {};

      if (
        (type !== 'lost' && type !== 'found') ||
        typeof title !== 'string' ||
        typeof description !== 'string' ||
        typeof location !== 'string' ||
        !title.trim() ||
        !description.trim() ||
        !location.trim()
      ) {
        res.status(400).json({ error: 'Type, title, description, and location are required.' });
        return;
      }

      const item: LostFoundItem = {
        id: crypto.randomUUID(),
        type,
        status: 'open',
        title: title.trim().slice(0, 120),
        category:
          typeof category === 'string' && category.trim()
            ? category.trim().slice(0, 60)
            : 'General',
        description: description.trim().slice(0, 1000),
        location: location.trim().slice(0, 120),
        contactInfo:
          typeof contactInfo === 'string' && contactInfo.trim()
            ? contactInfo.trim().slice(0, 140)
            : req.authUser!.email || 'Campus Helpdesk',
        createdBy: req.authUser!.uid,
        reporterName:
          typeof reporterName === 'string' && reporterName.trim()
            ? reporterName.trim().slice(0, 100)
            : req.authUser!.email || 'Campus Member',
        createdAt: new Date().toISOString(),
      };

      lostFoundItems.unshift(item);
      res.status(201).json({ item });
    },
  );

  app.patch(
    '/api/lost-found/:id',
    requireFirebaseAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const item = lostFoundItems.find((i) => i.id === req.params.id);
      if (!item) {
        res.status(404).json({ error: 'Item not found.' });
        return;
      }
      if (item.createdBy !== req.authUser!.uid && !isModeratorOrAdmin(req.authUser!)) {
        res.status(403).json({ error: 'Only the reporter, campus manager, or admin can update this item.' });
        return;
      }
      const { status } = req.body ?? {};
      if (status !== 'open' && status !== 'resolved') {
        res.status(400).json({ error: 'Status must be open or resolved.' });
        return;
      }
      item.status = status;
      res.json({ item });
    },
  );

  app.delete(
    '/api/lost-found/:id',
    requireFirebaseAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const idx = lostFoundItems.findIndex((i) => i.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Item not found.' });
        return;
      }
      const item = lostFoundItems[idx];
      if (item.createdBy !== req.authUser!.uid && !isModeratorOrAdmin(req.authUser!)) {
        res.status(403).json({ error: 'Only the reporter, campus manager, or admin can delete this item.' });
        return;
      }
      lostFoundItems.splice(idx, 1);
      res.json({ deleted: true });
    },
  );

  // 5. Authenticated unlinked student lookup by registration number + department (+ shift)
  app.post(
    '/api/students/lookup-match',
    requireFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const { registrationNumber, department, shift } = (req.body ?? {}) as {
        registrationNumber?: unknown;
        department?: unknown;
        shift?: unknown;
      };
      if (
        typeof registrationNumber !== 'string' ||
        !registrationNumber.trim() ||
        typeof department !== 'string' ||
        !(BSPI_DEPARTMENTS_LIST as readonly string[]).includes(department)
      ) {
        res.json({ matchedStudentId: null });
        return;
      }

      const normReg = registrationNumber.trim().replace(/\s+/g, '').toLowerCase();
      const targetShift = typeof shift === 'string' ? shift.trim() : '';

      try {
        const snap = await adminDb
          .collection('campus_students')
          .where('department', '==', department)
          .get();

        let fallbackMatchId: string | null = null;
        for (const studentDoc of snap.docs) {
          const data = studentDoc.data() ?? {};
          const existingLink =
            typeof data.linked_uid === 'string' ? data.linked_uid.trim() : '';
          if (existingLink && existingLink !== req.authUser!.uid) {
            continue;
          }

          let candidateReg =
            typeof data.registration_number === 'string'
              ? data.registration_number.trim().replace(/\s+/g, '').toLowerCase()
              : '';
          if (!candidateReg) {
            const privSnap = await studentDoc.ref
              .collection('private')
              .doc('info')
              .get();
            if (privSnap.exists) {
              const privReg = privSnap.data()?.registration_number;
              if (typeof privReg === 'string') {
                candidateReg = privReg.trim().replace(/\s+/g, '').toLowerCase();
              }
            }
          }

          if (candidateReg && candidateReg === normReg) {
            const docShift = typeof data.shift === 'string' ? data.shift.trim() : '';
            if (!targetShift || docShift === targetShift) {
              res.json({ matchedStudentId: studentDoc.id });
              return;
            }
            if (!fallbackMatchId) {
              fallbackMatchId = studentDoc.id;
            }
          }
        }

        res.json({ matchedStudentId: fallbackMatchId });
      } catch {
        res.json({ matchedStudentId: null });
      }
    },
  );

  return app;
}
