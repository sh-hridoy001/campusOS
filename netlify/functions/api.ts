import serverless from 'serverless-http';
import { createExpressApp } from '../../serverApp.ts';

const app = createExpressApp();
const expressHandler = serverless(app, {
  binary: ['application/pdf', 'application/octet-stream'],
});

interface NetlifyEvent {
  path?: string;
  rawPath?: string;
  rawUrl?: string;
  requestContext?: {
    http?: {
      path?: string;
      [key: string]: unknown;
    };
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export function normalizeNetlifyApiPath(rawPath: string): string {
  const pathOnly = rawPath.split('?')[0] || '/';
  if (pathOnly.startsWith('/.netlify/functions/api')) {
    const rest = pathOnly.slice('/.netlify/functions/api'.length);
    if (!rest || rest === '/') {
      return '/api';
    }
    return rest.startsWith('/api')
      ? rest
      : `/api${rest.startsWith('/') ? rest : `/${rest}`}`;
  }
  if (pathOnly.startsWith('/api')) {
    return pathOnly;
  }
  return `/api${pathOnly.startsWith('/') ? pathOnly : `/${pathOnly}`}`;
}

export async function handler(event: NetlifyEvent, context: unknown) {
  const normalizedEvent: NetlifyEvent = { ...event };

  if (typeof normalizedEvent.path === 'string') {
    normalizedEvent.path = normalizeNetlifyApiPath(normalizedEvent.path);
  }
  if (typeof normalizedEvent.rawPath === 'string') {
    normalizedEvent.rawPath = normalizeNetlifyApiPath(normalizedEvent.rawPath);
  }
  if (
    normalizedEvent.requestContext?.http &&
    typeof normalizedEvent.requestContext.http.path === 'string'
  ) {
    normalizedEvent.requestContext = {
      ...normalizedEvent.requestContext,
      http: {
        ...normalizedEvent.requestContext.http,
        path: normalizeNetlifyApiPath(
          normalizedEvent.requestContext.http.path,
        ),
      },
    };
  }

  return expressHandler(normalizedEvent as never, context as never);
}
