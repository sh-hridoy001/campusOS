import test from 'node:test';
import assert from 'node:assert/strict';
import { handler, normalizeNetlifyApiPath } from '../netlify/functions/api.ts';

test('normalizeNetlifyApiPath maps Netlify function paths to Express /api routes', () => {
  assert.equal(
    normalizeNetlifyApiPath('/.netlify/functions/api/ai/chat'),
    '/api/ai/chat',
  );
  assert.equal(normalizeNetlifyApiPath('/api/ai/chat'), '/api/ai/chat');
  assert.equal(normalizeNetlifyApiPath('/ai/chat'), '/api/ai/chat');
  assert.equal(
    normalizeNetlifyApiPath('/.netlify/functions/api/health'),
    '/api/health',
  );
});

test('Netlify function handler serves /api/health and routes /api/ai/chat without 404', async () => {
  const healthRes = (await handler(
    {
      httpMethod: 'GET',
      path: '/.netlify/functions/api/health',
      headers: {},
      body: null,
      isBase64Encoded: false,
    },
    {},
  )) as { statusCode: number; body: string };

  assert.equal(healthRes.statusCode, 200);
  assert.deepEqual(JSON.parse(healthRes.body), { ok: true });

  const chatRes = (await handler(
    {
      httpMethod: 'POST',
      path: '/.netlify/functions/api/ai/chat',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', text: 'hi' }] }),
      isBase64Encoded: false,
    },
    {},
  )) as { statusCode: number; body: string };

  // Must hit requireFirebaseAuth (401), never 404
  assert.equal(chatRes.statusCode, 401);
});
