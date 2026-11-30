import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { handler as apiHandler, normalizeNetlifyApiPath } from '../netlify/functions/api.ts';
import { handler as aiChatHandler } from '../netlify/functions/ai-chat.ts';
import { handler as aiSummarizeHandler } from '../netlify/functions/ai-summarize.ts';
import { handler as aiExtractSheetHandler } from '../netlify/functions/ai-extract-sheet.ts';
import { handler as adminSetRoleHandler } from '../netlify/functions/admin-set-role.ts';
import { handler as setRoleHandler } from '../netlify/functions/set-role.ts';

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
  const healthRes = (await apiHandler(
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

  const chatRes = (await apiHandler(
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

test('Dedicated Netlify functions (ai-chat, ai-summarize, ai-extract-sheet, admin-set-role, set-role) enforce auth, methods, and CORS', async () => {
  for (const fn of [
    aiChatHandler,
    aiSummarizeHandler,
    aiExtractSheetHandler,
    adminSetRoleHandler,
    setRoleHandler,
  ]) {
    const optionsRes = await fn({ httpMethod: 'OPTIONS', headers: {} }, {});
    assert.equal(optionsRes.statusCode, 204);

    const getRes = await fn({ httpMethod: 'GET', headers: {} }, {});
    assert.equal(getRes.statusCode, 405);

    const unauthPost = await fn(
      {
        httpMethod: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messages: [{ role: 'user', text: 'BSPI?' }] }),
      },
      {},
    );
    assert.equal(unauthPost.statusCode, 401);
  }

  const netlifyToml = fs.readFileSync(
    path.resolve(process.cwd(), 'netlify.toml'),
    'utf-8',
  );
  assert.match(netlifyToml, /from\s*=\s*"\/api\/ai\/chat"/);
  assert.match(netlifyToml, /to\s*=\s*"\/\.netlify\/functions\/ai-chat"/);
  assert.match(netlifyToml, /from\s*=\s*"\/api\/ai\/extract-sheet"/);
  assert.match(netlifyToml, /to\s*=\s*"\/\.netlify\/functions\/ai-extract-sheet"/);
  assert.match(netlifyToml, /from\s*=\s*"\/api\/set-role"/);
  assert.match(netlifyToml, /to\s*=\s*"\/\.netlify\/functions\/set-role"/);
  assert.match(netlifyToml, /from\s*=\s*"\/api\/\*"/);
  assert.match(netlifyToml, /to\s*=\s*"\/\.netlify\/functions\/api\/:splat"/);
});
