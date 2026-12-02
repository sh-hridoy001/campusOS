import type {
  ClassRoutine,
  LostFoundReport,
  Notice,
  NoticeSummary,
  StudyNoteMeta,
  UserProfile,
  UserRole,
} from '../types';

async function apiRequest<T>(
  url: string,
  token: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (typeof data?.error === 'string' && data.error.trim()) {
      throw new Error(data.error);
    }
    if (res.status === 404) {
      throw new Error(
        'ব্যাকএন্ড API সার্ভার (/api) পাওয়া যায়নি (404)। অনুগ্রহ করে সার্ভার বা Netlify Functions কনফিগারেশনসহ নতুন করে ডিপ্লয় করুন।',
      );
    }
    if (res.status === 502 || res.status === 503 || res.status === 504) {
      throw new Error(
        'সার্ভার এখন একটু ব্যস্ত আছে, অনুগ্রহ করে কয়েক সেকেন্ড পর আবার চেষ্টা করুন।',
      );
    }
    throw new Error(`Request failed with status ${res.status}`);
  }
  return data as T;
}

export async function summarizeNoticeWithAI(
  token: string,
  title: string,
  content: string,
  preferredLanguage?: 'bn' | 'en',
): Promise<NoticeSummary> {
  return apiRequest<NoticeSummary>('/api/ai/summarize', token, {
    method: 'POST',
    body: JSON.stringify({ title, content, preferredLanguage }),
  });
}

export async function sendCampusChatMessage(
  token: string,
  messages: Array<{ role: 'user' | 'assistant'; text: string }>,
  context: {
    profile: UserProfile;
    notices: Notice[];
    routines: ClassRoutine[];
    preferredLanguage?: 'bn' | 'en';
  },
): Promise<{ reply: string }> {
  return apiRequest<{ reply: string }>('/api/ai/chat', token, {
    method: 'POST',
    body: JSON.stringify({ messages, context }),
  });
}

export async function fetchStudyNotes(token: string): Promise<StudyNoteMeta[]> {
  const data = await apiRequest<{ notes: StudyNoteMeta[] }>('/api/notes', token);
  return data.notes;
}

export async function uploadStudyNote(
  token: string,
  payload: {
    title: string;
    subject: string;
    department: string;
    fileName: string;
    mimeType: string;
    base64Data: string;
    uploaderName: string;
  },
): Promise<StudyNoteMeta> {
  const data = await apiRequest<{ note: StudyNoteMeta }>('/api/notes', token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return data.note;
}

export async function deleteStudyNote(token: string, id: string): Promise<void> {
  await apiRequest<{ deleted: boolean }>(`/api/notes/${encodeURIComponent(id)}`, token, {
    method: 'DELETE',
  });
}

export async function fetchStudyNoteBlobUrl(
  token: string,
  id: string,
): Promise<string> {
  const res = await fetch(`/api/notes/${encodeURIComponent(id)}/file`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error('Unable to load document file.');
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export async function askPdfQuestion(
  token: string,
  noteId: string,
  question: string,
): Promise<string> {
  const data = await apiRequest<{ answer: string }>('/api/ai/pdf-qa', token, {
    method: 'POST',
    body: JSON.stringify({ noteId, question }),
  });
  return data.answer;
}

export async function fetchLostFoundItems(
  token: string,
): Promise<LostFoundReport[]> {
  const data = await apiRequest<{ items: LostFoundReport[] }>(
    '/api/lost-found',
    token,
  );
  return data.items;
}

export async function createLostFoundItem(
  token: string,
  payload: {
    type: 'lost' | 'found';
    title: string;
    category: string;
    description: string;
    location: string;
    contactInfo: string;
    reporterName: string;
  },
): Promise<LostFoundReport> {
  const data = await apiRequest<{ item: LostFoundReport }>('/api/lost-found', token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return data.item;
}

export async function updateLostFoundStatus(
  token: string,
  id: string,
  status: 'open' | 'resolved',
): Promise<LostFoundReport> {
  const data = await apiRequest<{ item: LostFoundReport }>(
    `/api/lost-found/${encodeURIComponent(id)}`,
    token,
    {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    },
  );
  return data.item;
}

export async function deleteLostFoundItem(
  token: string,
  id: string,
): Promise<void> {
  await apiRequest<{ deleted: boolean }>(
    `/api/lost-found/${encodeURIComponent(id)}`,
    token,
    {
      method: 'DELETE',
    },
  );
}

export async function assignUserRole(
  token: string,
  payload: { uid?: string; email?: string; role: UserRole; department?: string },
): Promise<{
  uid: string | null;
  email: string | null;
  role: UserRole;
  department?: string | null;
  pending?: boolean;
  profileSynced: boolean;
}> {
  return apiRequest('/api/set-role', token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function manageUserAccount(
  token: string,
  payload: {
    uid: string;
    email?: string;
    action: 'disable' | 'enable' | 'delete';
    deleteDirectoryRecords?: boolean;
  },
): Promise<{
  uid: string;
  action: 'disable' | 'enable' | 'delete';
  status?: 'active' | 'disabled';
  deleted?: boolean;
  authUpdated?: boolean;
  authDeleted?: boolean;
  profileSynced?: boolean;
  profileDeleted?: boolean;
}> {
  return apiRequest('/api/admin/manage-user', token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function claimPendingRole(
  token: string,
): Promise<{ claimed: boolean; role?: UserRole; department?: string }> {
  return apiRequest('/api/auth/claim-pending-role', token, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export interface ExtractedPortraitBox {
  ymin: number;
  xmin: number;
  ymax: number;
  xmax: number;
}

export interface ExtractedFacultyItem extends Record<string, unknown> {
  full_name?: string;
  designation?: string;
  department?: string;
  shift?: string;
  is_guest_teacher?: boolean;
  contact_phone?: string;
  contact_email?: string;
  qualification?: string;
  subjects?: string;
  photo_box?: ExtractedPortraitBox;
  photo_url?: string;
}

export interface ExtractedSheetResponse {
  detectedKind: 'students' | 'faculty';
  headerDepartment: string;
  headerShift: string;
  headerSemester: string;
  headerSession: string;
  students: Array<Record<string, unknown>>;
  faculty: ExtractedFacultyItem[];
}

export async function extractSheetFromImage(
  token: string,
  payload: {
    kindHint: 'students' | 'faculty' | 'auto';
    mimeType: string;
    base64Data: string;
  },
): Promise<ExtractedSheetResponse> {
  return apiRequest<ExtractedSheetResponse>('/api/ai/extract-sheet', token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function lookupStudentDirectoryMatch(
  token: string,
  payload: {
    registrationNumber: string;
    department: string;
    shift?: string;
  },
): Promise<string | null> {
  const data = await apiRequest<{ matchedStudentId: string | null }>(
    '/api/students/lookup-match',
    token,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
  return data.matchedStudentId ?? null;
}
