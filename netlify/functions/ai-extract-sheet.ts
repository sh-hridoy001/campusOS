import {
  executeExtractSheet,
  verifyBearerTokenFromHeader,
} from '../../serverApp.ts';

interface NetlifyFunctionEvent {
  httpMethod?: string;
  headers?: Record<string, string | undefined>;
  body?: string | null;
  isBase64Encoded?: boolean;
}

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function getHeaderCaseInsensitive(
  headers: Record<string, string | undefined> | undefined,
  targetName: string,
): string | undefined {
  if (!headers) return undefined;
  const lowerTarget = targetName.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === lowerTarget) {
      return value;
    }
  }
  return undefined;
}

function parseJsonBody(event: NetlifyFunctionEvent): {
  ok: true;
  data: unknown;
} | { ok: false } {
  if (!event.body) {
    return { ok: true, data: {} };
  }
  try {
    const raw = event.isBase64Encoded
      ? Buffer.from(event.body, 'base64').toString('utf-8')
      : event.body;
    return { ok: true, data: JSON.parse(raw) };
  } catch {
    return { ok: false };
  }
}

export async function handler(event: NetlifyFunctionEvent, _context: unknown) {
  const method = (event.httpMethod || 'GET').toUpperCase();
  if (method === 'OPTIONS') {
    return { statusCode: 204, headers: JSON_HEADERS, body: '' };
  }
  if (method !== 'POST') {
    return {
      statusCode: 405,
      headers: JSON_HEADERS,
      body: JSON.stringify({ error: 'Method Not Allowed. Use POST.' }),
    };
  }

  const authHeader = getHeaderCaseInsensitive(event.headers, 'authorization');
  const authResult = await verifyBearerTokenFromHeader(authHeader);
  if (!authResult.ok) {
    return {
      statusCode: authResult.status,
      headers: JSON_HEADERS,
      body: JSON.stringify({ error: authResult.error }),
    };
  }

  const parsedBody = parseJsonBody(event);
  if (!parsedBody.ok) {
    return {
      statusCode: 400,
      headers: JSON_HEADERS,
      body: JSON.stringify({ error: 'Invalid JSON request payload.' }),
    };
  }

  const result = await executeExtractSheet(authResult.user, parsedBody.data);
  return {
    statusCode: result.status,
    headers: JSON_HEADERS,
    body: JSON.stringify(result.body),
  };
}
