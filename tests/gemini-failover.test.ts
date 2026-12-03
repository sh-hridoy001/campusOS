import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { DecodedIdToken } from 'firebase-admin/auth';
import {
  executeCampusChat,
  executeNoticeSummarize,
  getConfiguredGeminiApiKeys,
  MissingGeminiApiKeyError,
  runGeminiWithKeyFailover,
  type GeminiClientLike,
} from '../serverApp.ts';

function makeStudentToken(): DecodedIdToken {
  return {
    uid: 'student-test-1',
    email: 'student@bspi.edu.bd',
    email_verified: true,
    aud: 'campusos',
    auth_time: 0,
    exp: 9999999999,
    firebase: { identities: {}, sign_in_provider: 'password' },
    iat: 0,
    iss: 'https://securetoken.google.com/campusos',
    sub: 'student-test-1',
  };
}

test('getConfiguredGeminiApiKeys resolves AI_API_KEY_1..3 in order with single-key fallback & deduplication', () => {
  const ordered = getConfiguredGeminiApiKeys({
    AI_API_KEY_1: ' key-one ',
    AI_API_KEY_2: '"key-two"',
    AI_API_KEY_3: 'key-three',
    GEMINI_API_KEY: 'fallback-key',
  });
  assert.deepEqual(ordered, ['key-one', 'key-two', 'key-three', 'fallback-key']);

  // Deduplicates identical keys and ignores placeholders
  const deduped = getConfiguredGeminiApiKeys({
    AI_API_KEY_1: 'key-one',
    AI_API_KEY_2: 'MY_GEMINI_API_KEY',
    AI_API_KEY_3: 'key-one',
    GEMINI_API_KEY: 'key-fallback',
  });
  assert.deepEqual(deduped, ['key-one', 'key-fallback']);

  // Supports single-key fallback cleanly
  const singleOnly = getConfiguredGeminiApiKeys({
    GEMINI_API_KEY: 'single-key',
  });
  assert.deepEqual(singleOnly, ['single-key']);

  // Returns empty when only placeholders or empty strings exist
  const none = getConfiguredGeminiApiKeys({
    AI_API_KEY_1: '   ',
    GEMINI_API_KEY: 'MY_GEMINI_API_KEY',
  });
  assert.deepEqual(none, []);
});

test('runGeminiWithKeyFailover rotates Key 1 -> Key 2 -> Key 3 on 429, RESOURCE_EXHAUSTED, 401, and 403', async () => {
  const triedKeys: string[] = [];

  const result = await runGeminiWithKeyFailover(
    async (_ai, model) => {
      assert.equal(model, 'gemini-4-hydrogen');
      const currentKey = triedKeys[triedKeys.length - 1];
      if (currentKey === 'k1') {
        const err = new Error('Too many requests') as Error & { status?: number };
        err.status = 429;
        throw err;
      }
      if (currentKey === 'k2') {
        const err = new Error('PERMISSION_DENIED: invalid key') as Error & {
          status?: number;
        };
        err.status = 403;
        throw err;
      }
      return `ok-from-${currentKey}`;
    },
    {
      apiKeys: ['k1', 'k2', 'k3'],
      retryDelayMs: 5000, // Key failover must NOT wait on transient backoff
      createClient: (apiKey) => {
        triedKeys.push(apiKey);
        return {} as GeminiClientLike;
      },
    },
  );

  assert.equal(result, 'ok-from-k3');
  assert.deepEqual(triedKeys, ['k1', 'k2', 'k3']);
});

test('runGeminiWithKeyFailover throws MissingGeminiApiKeyError when no keys configured', async () => {
  await assert.rejects(
    () =>
      runGeminiWithKeyFailover(async () => 'never', {
        apiKeys: [],
      }),
    MissingGeminiApiKeyError,
  );
});

test('executeCampusChat fails over across 3 keys cleanly and masks key details if all fail', async () => {
  const attemptedChatKeys: string[] = [];

  const successRes = await executeCampusChat(
    makeStudentToken(),
    {
      messages: [{ role: 'user', text: 'BSPI কাপ্তাই-এ কোন কোন টেকনোলজি আছে?' }],
      context: { preferredLanguage: 'bn' },
    },
    {
      apiKeys: ['secret-key-alpha', 'secret-key-beta', 'secret-key-gamma'],
      retryDelayMs: 0,
      createClient: (apiKey) => {
        attemptedChatKeys.push(apiKey);
        return {
          models: {
            generateContent: async () => ({ text: '' }) as never,
          },
          chats: {
            create: () =>
              ({
                sendMessage: async () => {
                  if (apiKey === 'secret-key-alpha') {
                    const err = new Error('Quota exceeded for quota metric') as Error & {
                      status?: number;
                    };
                    err.status = 429;
                    throw err;
                  }
                  if (apiKey === 'secret-key-beta') {
                    const err = new Error('Unauthorized API key') as Error & {
                      status?: number;
                    };
                    err.status = 401;
                    throw err;
                  }
                  return { text: 'BSPI কাপ্তাই-এ ৬টি টেকনোলজি চালু রয়েছে।' };
                },
              }) as never,
          },
        };
      },
    },
  );

  assert.equal(successRes.status, 200);
  assert.equal(successRes.body.reply, 'BSPI কাপ্তাই-এ ৬টি টেকনোলজি চালু রয়েছে।');
  assert.deepEqual(attemptedChatKeys, [
    'secret-key-alpha',
    'secret-key-beta',
    'secret-key-gamma',
  ]);

  // All 3 keys exhausted -> clean client error without exposing keys
  const exhaustedRes = await executeCampusChat(
    makeStudentToken(),
    {
      messages: [{ role: 'user', text: 'রুটিন বলো' }],
      context: { preferredLanguage: 'bn' },
    },
    {
      apiKeys: ['AIzaSecretAlpha123', 'AIzaSecretBeta456', 'AIzaSecretGamma789'],
      retryDelayMs: 0,
      createClient: () => ({
        models: {
          generateContent: async () => ({ text: '' }) as never,
        },
        chats: {
          create: () =>
            ({
              sendMessage: async () => {
                const err = new Error('RESOURCE_EXHAUSTED on key=AIzaSecretGamma789') as Error & {
                  status?: number;
                };
                err.status = 429;
                throw err;
              },
            }) as never,
        },
      }),
    },
  );

  assert.equal(exhaustedRes.status, 429);
  const errorText = String(exhaustedRes.body.error ?? '');
  assert.equal(errorText.includes('AIza'), false);
  assert.equal(errorText.includes('Secret'), false);
  assert.equal(errorText.includes('AI_API_KEY'), false);
});

test('executeNoticeSummarize fails over from Key 1 to Key 2 and never exposes API keys in client code', async () => {
  const summarizeKeys: string[] = [];
  const res = await executeNoticeSummarize(
    {
      title: 'মিড-টার্ম পরীক্ষা',
      content: 'আগামী ১৫ ডিসেম্বর ২০২৬ তারিখ থেকে পরীক্ষা শুরু হবে।',
      preferredLanguage: 'bn',
    },
    {
      apiKeys: ['sum-key-1', 'sum-key-2'],
      retryDelayMs: 0,
      createClient: (apiKey) => {
        summarizeKeys.push(apiKey);
        return {
          models: {
            generateContent: (async () => {
              if (apiKey === 'sum-key-1') {
                const err = new Error('RESOURCE_EXHAUSTED') as Error & {
                  status?: number;
                };
                err.status = 429;
                throw err;
              }
              return {
                text: JSON.stringify({
                  summary: 'আগামী ১৫ ডিসেম্বর পরীক্ষা শুরু হবে।',
                  keyPoints: ['১৫ ডিসেম্বর থেকে পরীক্ষা'],
                  actionItems: ['সময়মতো উপস্থিত থাকুন'],
                }),
              };
            }) as never,
          },
          chats: {
            create: () => ({}) as never,
          },
        };
      },
    },
  );

  assert.equal(res.status, 200);
  assert.deepEqual(summarizeKeys, ['sum-key-1', 'sum-key-2']);
  assert.equal(res.body.summary, 'আগামী ১৫ ডিসেম্বর পরীক্ষা শুরু হবে।');

  // Verify no client-side file under src/ references API keys directly
  const apiClientSource = fs.readFileSync(
    path.join(process.cwd(), 'src/lib/api.ts'),
    'utf8',
  );
  assert.doesNotMatch(apiClientSource, /AI_API_KEY|GEMINI_API_KEY/);
});
