import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DecodedIdToken } from 'firebase-admin/auth';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  createExpressApp,
  getTrustedRole,
  isBootstrappedAdmin,
  type AdminUserRecord,
} from '../server.ts';
import {
  isModeratorOrAdmin,
  type PendingRoleRecord,
} from '../serverApp.ts';
import { resolveTrustedRoleFromToken } from '../src/App.tsx';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function makeDecodedToken(overrides: Partial<DecodedIdToken> = {}): DecodedIdToken {
  return {
    aud: 'campusos-839f7',
    auth_time: 1_700_000_000,
    exp: 1_900_000_000,
    firebase: { identities: {}, sign_in_provider: 'google.com' },
    iat: 1_700_000_000,
    iss: 'https://securetoken.google.com/campusos-839f7',
    sub: 'uid-default',
    uid: 'uid-default',
    email: 'student@bspi.edu.bd',
    email_verified: true,
    ...overrides,
  } as DecodedIdToken;
}

async function withServer(
  app: ReturnType<typeof createExpressApp>,
  fn: (baseUrl: string) => Promise<void>,
) {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  assert(addr && typeof addr === 'object', 'Expected ephemeral TCP address');
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
}

test('firestore.rules rejects self-service role escalation and enforces custom claims', () => {
  const rules = fs.readFileSync(path.join(ROOT_DIR, 'firestore.rules'), 'utf-8');

  // Must NOT trust Firestore profile document role for authorization
  assert.equal(/\bcallerRole\s*\(/.test(rules), false);
  assert.equal(/\bhasProfile\s*\(/.test(rules), false);
  assert.equal(/profiles\/\$\(request\.auth\.uid\)/.test(rules), false);

  // Must verify trusted Firebase Auth custom claims + bootstrapped verified admin
  assert.match(rules, /function hasTrustedRoleClaim\(roleName\)/);
  assert.match(rules, /'role' in request\.auth\.token/);
  assert.match(rules, /request\.auth\.token\.role == roleName/);
  assert.match(rules, /function isAdmin\(\) \{\s*return isTokenAdmin\(\) \|\| hasTrustedRoleClaim\('admin'\);/);
  assert.match(rules, /function isManager\(\) \{\s*return hasTrustedRoleClaim\('manager'\);/);
  assert.match(rules, /function isManagerOrAdmin\(\) \{\s*return isAdmin\(\) \|\| isManager\(\);/);
  assert.match(rules, /function isTeacher\(\) \{\s*return hasTrustedRoleClaim\('teacher'\);/);
  assert.match(
    rules,
    /match \/pending_roles\/\{inviteId\}[\s\S]*allow get:[\s\S]*isAdmin\(\)[\s\S]*allow list:[\s\S]*isAdmin\(\)[\s\S]*allow create:[\s\S]*isAdmin\(\)/,
  );

  // Public profile creation must strictly enforce role == 'student'
  assert.match(
    rules,
    /match \/profiles\/\{profileId\}[\s\S]*allow create:[\s\S]*incoming\(\)\.uid == request\.auth\.uid[\s\S]*incoming\(\)\.role == 'student'/,
  );

  // Profile update must block self-role changes for both owners and admins
  assert.match(
    rules,
    /allow update:[\s\S]*!\(isOwner\(profileId\) && incoming\(\)\.role != existing\(\)\.role\)[\s\S]*isOwner\(profileId\)[\s\S]*incoming\(\)\.role == existing\(\)\.role/,
  );
  assert.match(
    rules,
    /affectedKeys\(\)\.hasOnly\(\[\s*'full_name',\s*'department',\s*'shift',\s*'semester',\s*'bookmarked_notices'\s*\]\)/,
  );
});

test('frontend signup and onboarding lock role to student and ignore tampered Firestore roles', () => {
  const authSource = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/AuthScreen.tsx'),
    'utf-8',
  );
  const appSource = fs.readFileSync(path.join(ROOT_DIR, 'src/App.tsx'), 'utf-8');

  // Signup form must not expose privileged role selection and must write role: 'student'
  assert.equal(/ROLE_OPTIONS/.test(authSource), false);
  assert.match(authSource, /role:\s*'student'/);

  // Google onboarding form must not expose role selection and must write role: 'student'
  assert.equal(/onboard-role/.test(appSource), false);
  assert.equal(/onboardRole/.test(appSource), false);
  assert.match(appSource, /role:\s*'student'/);
  assert.match(appSource, /role:\s*trustedRole/);

  // Token resolution unit checks
  assert.equal(
    resolveTrustedRoleFromToken(
      { email: 'student@bspi.edu.bd', emailVerified: true },
      {},
    ),
    'student',
  );
  assert.equal(
    resolveTrustedRoleFromToken(
      { email: 'teacher@bspi.edu.bd', emailVerified: true },
      { role: 'teacher' },
    ),
    'teacher',
  );
  assert.equal(
    resolveTrustedRoleFromToken(
      { email: 'manager@bspi.edu.bd', emailVerified: true },
      { role: 'manager' },
    ),
    'manager',
  );
  assert.equal(
    resolveTrustedRoleFromToken(
      { email: 'admin2@bspi.edu.bd', emailVerified: true },
      { role: 'admin' },
    ),
    'admin',
  );
  assert.equal(
    resolveTrustedRoleFromToken(
      { email: BOOTSTRAPPED_ADMIN_EMAIL, emailVerified: true },
      {},
    ),
    'admin',
  );
  assert.equal(
    resolveTrustedRoleFromToken(
      { email: BOOTSTRAPPED_ADMIN_EMAIL, emailVerified: false },
      {},
    ),
    'student',
  );
});

test('backend getTrustedRole trusts only verified token claims and verified bootstrapped admin', () => {
  assert.equal(getTrustedRole(makeDecodedToken({ uid: 's1' })), 'student');
  assert.equal(
    getTrustedRole(makeDecodedToken({ uid: 't1', role: 'teacher' })),
    'teacher',
  );
  assert.equal(
    getTrustedRole(makeDecodedToken({ uid: 'm1', role: 'manager' })),
    'manager',
  );
  assert.equal(
    getTrustedRole(makeDecodedToken({ uid: 'a1', role: 'admin' })),
    'admin',
  );
  assert.equal(isModeratorOrAdmin(makeDecodedToken({ uid: 's1' })), false);
  assert.equal(
    isModeratorOrAdmin(makeDecodedToken({ uid: 't1', role: 'teacher' })),
    false,
  );
  assert.equal(
    isModeratorOrAdmin(makeDecodedToken({ uid: 'm1', role: 'manager' })),
    true,
  );
  assert.equal(
    isModeratorOrAdmin(makeDecodedToken({ uid: 'a1', role: 'admin' })),
    true,
  );
  assert.equal(
    getTrustedRole(
      makeDecodedToken({
        uid: 'boot-admin',
        email: BOOTSTRAPPED_ADMIN_EMAIL,
        email_verified: true,
      }),
    ),
    'admin',
  );
  assert.equal(
    isBootstrappedAdmin(
      makeDecodedToken({
        uid: 'unverified-boot',
        email: BOOTSTRAPPED_ADMIN_EMAIL,
        email_verified: false,
      }),
    ),
    false,
  );
  assert.equal(
    getTrustedRole(
      makeDecodedToken({
        uid: 'unverified-boot',
        email: BOOTSTRAPPED_ADMIN_EMAIL,
        email_verified: false,
      }),
    ),
    'student',
  );
});

test('backend /api/admin/set-role blocks students, teachers, self-escalation, and bootstrapped admin demotion', async () => {
  const users = new Map<string, AdminUserRecord>([
    [
      'student-1',
      { uid: 'student-1', email: 'student1@bspi.edu.bd', emailVerified: true, customClaims: {} },
    ],
    [
      'teacher-1',
      {
        uid: 'teacher-1',
        email: 'teacher1@bspi.edu.bd',
        emailVerified: true,
        customClaims: { role: 'teacher', departmentCode: 'CST' },
      },
    ],
    [
      'manager-1',
      {
        uid: 'manager-1',
        email: 'manager1@bspi.edu.bd',
        emailVerified: true,
        customClaims: { role: 'manager' },
      },
    ],
    [
      'future-manager-1',
      {
        uid: 'future-manager-1',
        email: 'future.manager@bspi.edu.bd',
        emailVerified: true,
        customClaims: {},
      },
    ],
    [
      'admin-claim-1',
      {
        uid: 'admin-claim-1',
        email: 'admin2@bspi.edu.bd',
        emailVerified: true,
        customClaims: { role: 'admin' },
      },
    ],
    [
      'boot-admin-1',
      {
        uid: 'boot-admin-1',
        email: BOOTSTRAPPED_ADMIN_EMAIL,
        emailVerified: true,
        customClaims: {},
      },
    ],
  ]);

  const syncedProfiles = new Map<string, { role: string; department?: string }>();
  const ensuredProfiles = new Map<string, { role: string; department?: string }>();
  const pendingInvites = new Map<string, PendingRoleRecord>();
  const tokenMap = new Map<string, DecodedIdToken>([
    [
      'token-student',
      makeDecodedToken({ uid: 'student-1', email: 'student1@bspi.edu.bd' }),
    ],
    [
      'token-teacher',
      makeDecodedToken({
        uid: 'teacher-1',
        email: 'teacher1@bspi.edu.bd',
        role: 'teacher',
      }),
    ],
    [
      'token-manager',
      makeDecodedToken({
        uid: 'manager-1',
        email: 'manager1@bspi.edu.bd',
        role: 'manager',
      }),
    ],
    [
      'token-future-manager-unverified',
      makeDecodedToken({
        uid: 'future-manager-1',
        email: 'future.manager@bspi.edu.bd',
        email_verified: false,
      }),
    ],
    [
      'token-future-manager-verified',
      makeDecodedToken({
        uid: 'future-manager-1',
        email: 'future.manager@bspi.edu.bd',
        email_verified: true,
      }),
    ],
    [
      'token-admin-claim',
      makeDecodedToken({
        uid: 'admin-claim-1',
        email: 'admin2@bspi.edu.bd',
        role: 'admin',
      }),
    ],
    [
      'token-boot-admin',
      makeDecodedToken({
        uid: 'boot-admin-1',
        email: BOOTSTRAPPED_ADMIN_EMAIL,
        email_verified: true,
      }),
    ],
    [
      'token-unverified-boot',
      makeDecodedToken({
        uid: 'fake-boot',
        email: BOOTSTRAPPED_ADMIN_EMAIL,
        email_verified: false,
      }),
    ],
  ]);

  const app = createExpressApp({
    verifyIdToken: async (token) => {
      const decoded = tokenMap.get(token);
      if (!decoded) throw new Error('Invalid token');
      return decoded;
    },
    getUser: async (uid) => {
      if (uid === 'bad-uid-format') {
        const err = new Error('Invalid UID') as Error & { code?: string };
        err.code = 'auth/invalid-uid';
        throw err;
      }
      const found = users.get(uid);
      if (!found) {
        const err = new Error('User not found') as Error & { code?: string };
        err.code = 'auth/user-not-found';
        throw err;
      }
      return found;
    },
    getUserByEmail: async (email) => {
      const cleanEmail = email.toLowerCase();
      // Simulate pre-signup email (not yet registered when invite is created)
      if (cleanEmail === 'pending.invite@bspi.edu.bd') {
        const err = new Error('User not found') as Error & { code?: string };
        err.code = 'auth/user-not-found';
        throw err;
      }
      const found = Array.from(users.values()).find(
        (u) => (u.email || '').toLowerCase() === cleanEmail,
      );
      if (!found) {
        const err = new Error('User not found') as Error & { code?: string };
        err.code = 'auth/user-not-found';
        throw err;
      }
      return found;
    },
    setCustomUserClaims: async (uid, claims) => {
      const existing = users.get(uid);
      if (!existing) throw new Error('Missing user');
      existing.customClaims = claims ?? undefined;
    },
    syncProfileRole: async (uid, role, department) => {
      syncedProfiles.set(uid, { role, department });
      return true;
    },
    savePendingRole: async (record) => {
      pendingInvites.set(record.email.toLowerCase(), record);
    },
    consumePendingRole: async (email) => {
      const key = email.toLowerCase();
      const found = pendingInvites.get(key) ?? null;
      if (found) pendingInvites.delete(key);
      return found;
    },
    ensureUserProfile: async (user, role, department) => {
      ensuredProfiles.set(user.uid, { role, department });
      return true;
    },
  });

  await withServer(app, async (baseUrl) => {
    // 1. Unauthenticated caller is rejected with 401
    const unauthRes = await fetch(`${baseUrl}/api/admin/set-role`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uid: 'student-1', role: 'admin' }),
    });
    assert.equal(unauthRes.status, 401);

    // 2. Student cannot self-promote or promote others even with spoofed payload fields
    const studentRes = await fetch(`${baseUrl}/api/admin/set-role`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-student',
      },
      body: JSON.stringify({
        uid: 'student-1',
        role: 'admin',
        context: { profile: { role: 'admin' } },
      }),
    });
    assert.equal(studentRes.status, 403);
    assert.deepEqual(users.get('student-1')?.customClaims, {});

    // 3. Teacher cannot promote anyone or become admin
    const teacherRes = await fetch(`${baseUrl}/api/admin/set-role`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-teacher',
      },
      body: JSON.stringify({ uid: 'teacher-1', role: 'admin' }),
    });
    assert.equal(teacherRes.status, 403);
    assert.equal(users.get('teacher-1')?.customClaims?.role, 'teacher');

    // 3b. Manager cannot promote anyone or assign roles on /api/set-role or /api/admin/set-role
    const managerSetRoleRes = await fetch(`${baseUrl}/api/set-role`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-manager',
      },
      body: JSON.stringify({ uid: 'student-1', role: 'admin' }),
    });
    assert.equal(managerSetRoleRes.status, 403);

    const managerAdminSetRoleRes = await fetch(`${baseUrl}/api/admin/set-role`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-manager',
      },
      body: JSON.stringify({ uid: 'student-1', role: 'teacher' }),
    });
    assert.equal(managerAdminSetRoleRes.status, 403);

    // 4. Unverified email matching bootstrapped admin is rejected
    const unverifiedRes = await fetch(`${baseUrl}/api/admin/set-role`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-unverified-boot',
      },
      body: JSON.stringify({ uid: 'student-1', role: 'teacher' }),
    });
    assert.equal(unverifiedRes.status, 403);

    // 5. Admin cannot modify their own role
    const selfAdminRes = await fetch(`${baseUrl}/api/admin/set-role`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-admin-claim',
      },
      body: JSON.stringify({ uid: 'admin-claim-1', role: 'student' }),
    });
    assert.equal(selfAdminRes.status, 403);

    // 6. Admin cannot demote bootstrapped admin
    const demoteBootRes = await fetch(`${baseUrl}/api/admin/set-role`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-admin-claim',
      },
      body: JSON.stringify({ email: BOOTSTRAPPED_ADMIN_EMAIL, role: 'student' }),
    });
    assert.equal(demoteBootRes.status, 403);

    // 7. Invalid role value rejected with 400
    const badRoleRes = await fetch(`${baseUrl}/api/admin/set-role`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-boot-admin',
      },
      body: JSON.stringify({ uid: 'student-1', role: 'superadmin' }),
    });
    assert.equal(badRoleRes.status, 400);

    // 7b. Malformed UID rejected with 400 instead of 500 IAM error
    const badUidRes = await fetch(`${baseUrl}/api/set-role`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-boot-admin',
      },
      body: JSON.stringify({ uid: 'bad-uid-format', role: 'manager' }),
    });
    assert.equal(badUidRes.status, 400);

    // 8. Bootstrapped admin can promote teacher -> admin via /api/set-role and preserves existing claims
    const promoteRes = await fetch(`${baseUrl}/api/set-role`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-boot-admin',
      },
      body: JSON.stringify({
        email: 'teacher1@bspi.edu.bd',
        role: 'admin',
        department: 'Computer Science & Technology',
      }),
    });
    assert.equal(promoteRes.status, 200);
    const promoteBody = (await promoteRes.json()) as {
      uid: string;
      role: string;
      pending: boolean;
      profileSynced: boolean;
    };
    assert.equal(promoteBody.uid, 'teacher-1');
    assert.equal(promoteBody.role, 'admin');
    assert.equal(promoteBody.pending, false);
    assert.equal(promoteBody.profileSynced, true);
    assert.deepEqual(users.get('teacher-1')?.customClaims, {
      departmentCode: 'CST',
      role: 'admin',
    });
    assert.deepEqual(syncedProfiles.get('teacher-1'), {
      role: 'admin',
      department: 'Computer Science & Technology',
    });

    // 8b. Pre-signup invite saves pending role when email does not exist yet
    const pendingRes = await fetch(`${baseUrl}/api/set-role`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-boot-admin',
      },
      body: JSON.stringify({
        email: 'pending.invite@bspi.edu.bd',
        role: 'manager',
        department: 'Electrical Technology',
      }),
    });
    assert.equal(pendingRes.status, 200);
    const pendingBody = (await pendingRes.json()) as {
      uid: string | null;
      email: string;
      role: string;
      department: string;
      pending: boolean;
    };
    assert.equal(pendingBody.uid, null);
    assert.equal(pendingBody.email, 'pending.invite@bspi.edu.bd');
    assert.equal(pendingBody.role, 'manager');
    assert.equal(pendingBody.department, 'Electrical Technology');
    assert.equal(pendingBody.pending, true);
    assert.equal(pendingInvites.get('pending.invite@bspi.edu.bd')?.role, 'manager');

    // 8c. Claiming pending role refuses unverified email and grants role to verified invitee
    pendingInvites.set('future.manager@bspi.edu.bd', {
      email: 'future.manager@bspi.edu.bd',
      role: 'manager',
      department: 'Electrical Technology',
      assigned_by: 'boot-admin-1',
    });

    const unverifiedClaimRes = await fetch(`${baseUrl}/api/auth/claim-pending-role`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token-future-manager-unverified' },
    });
    assert.equal(unverifiedClaimRes.status, 200);
    const unverifiedClaimBody = (await unverifiedClaimRes.json()) as {
      claimed: boolean;
      reason?: string;
    };
    assert.equal(unverifiedClaimBody.claimed, false);
    assert.equal(unverifiedClaimBody.reason, 'unverified_email');
    assert.equal(pendingInvites.has('future.manager@bspi.edu.bd'), true);
    assert.deepEqual(users.get('future-manager-1')?.customClaims, {});

    const verifiedClaimRes = await fetch(`${baseUrl}/api/auth/claim-pending-role`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token-future-manager-verified' },
    });
    assert.equal(verifiedClaimRes.status, 200);
    const verifiedClaimBody = (await verifiedClaimRes.json()) as {
      claimed: boolean;
      role: string;
      department: string;
      profileReady: boolean;
    };
    assert.equal(verifiedClaimBody.claimed, true);
    assert.equal(verifiedClaimBody.role, 'manager');
    assert.equal(verifiedClaimBody.department, 'Electrical Technology');
    assert.equal(verifiedClaimBody.profileReady, true);
    assert.equal(users.get('future-manager-1')?.customClaims?.role, 'manager');
    assert.equal(pendingInvites.has('future.manager@bspi.edu.bd'), false);
    assert.deepEqual(ensuredProfiles.get('future-manager-1'), {
      role: 'manager',
      department: 'Electrical Technology',
    });

    // 9. Moderator (manager) and Admin custom claims authorize backend resource moderation (lost-found delete)
    const createLostRes = await fetch(`${baseUrl}/api/lost-found`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-student',
      },
      body: JSON.stringify({
        type: 'lost',
        title: 'ID Card',
        description: 'Dropped near Academic Building',
        location: 'Academic Building',
      }),
    });
    assert.equal(createLostRes.status, 201);
    const createdLost = (await createLostRes.json()) as { item: { id: string } };

    // Another non-owner (teacher) cannot delete student's lost-found report
    const teacherDeleteRes = await fetch(
      `${baseUrl}/api/lost-found/${createdLost.item.id}`,
      {
        method: 'DELETE',
        headers: { Authorization: 'Bearer token-teacher' },
      },
    );
    assert.equal(teacherDeleteRes.status, 403);

    // Manager CAN moderate & delete student's lost-found report
    const managerDeleteRes = await fetch(
      `${baseUrl}/api/lost-found/${createdLost.item.id}`,
      {
        method: 'DELETE',
        headers: { Authorization: 'Bearer token-manager' },
      },
    );
    assert.equal(managerDeleteRes.status, 200);

    // Create a second report to verify claim-based Admin moderation too
    const createLostRes2 = await fetch(`${baseUrl}/api/lost-found`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-student',
      },
      body: JSON.stringify({
        type: 'found',
        title: 'Calculator',
        description: 'Found in Lab 2',
        location: 'Academic Building',
      }),
    });
    assert.equal(createLostRes2.status, 201);
    const createdLost2 = (await createLostRes2.json()) as { item: { id: string } };

    const adminDeleteRes = await fetch(
      `${baseUrl}/api/lost-found/${createdLost2.item.id}`,
      {
        method: 'DELETE',
        headers: { Authorization: 'Bearer token-admin-claim' },
      },
    );
    assert.equal(adminDeleteRes.status, 200);

    // 10. /api/ai/extract-sheet enforces manager/admin RBAC and payload validation
    const unauthExtractRes = await fetch(`${baseUrl}/api/ai/extract-sheet`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(unauthExtractRes.status, 401);

    const studentExtractRes = await fetch(`${baseUrl}/api/ai/extract-sheet`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-student',
      },
      body: JSON.stringify({ mimeType: 'image/jpeg', base64Data: 'AAAA' }),
    });
    assert.equal(studentExtractRes.status, 403);

    const teacherExtractRes = await fetch(`${baseUrl}/api/ai/extract-sheet`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-teacher',
      },
      body: JSON.stringify({ mimeType: 'image/jpeg', base64Data: 'AAAA' }),
    });
    assert.equal(teacherExtractRes.status, 403);

    // Manager and Admin pass RBAC gate and reach image validation (or 503 if GEMINI_API_KEY is unset in CI)
    const managerBadImageRes = await fetch(`${baseUrl}/api/ai/extract-sheet`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-manager',
      },
      body: JSON.stringify({ mimeType: 'text/plain', base64Data: '' }),
    });
    assert.ok(
      managerBadImageRes.status === 400 || managerBadImageRes.status === 503,
      `Expected 400 or 503 for manager invalid image, got ${managerBadImageRes.status}`,
    );

    const adminBadImageRes = await fetch(`${baseUrl}/api/ai/extract-sheet`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-boot-admin',
      },
      body: JSON.stringify({ mimeType: 'text/plain', base64Data: '' }),
    });
    assert.ok(
      adminBadImageRes.status === 400 || adminBadImageRes.status === 503,
      `Expected 400 or 503 for admin invalid image, got ${adminBadImageRes.status}`,
    );
  });
});

test('OverviewPanel excludes registered users directory and firestore.rules protects profile status', () => {
  const overviewSource = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/OverviewPanel.tsx'),
    'utf-8',
  );
  assert.equal(/directoryProfiles/.test(overviewSource), false);
  assert.equal(/নিবন্ধিত BSPI সদস্যবৃন্দ/.test(overviewSource), false);
  assert.equal(/Registered BSPI Members/.test(overviewSource), false);

  const rules = fs.readFileSync(path.join(ROOT_DIR, 'firestore.rules'), 'utf-8');
  assert.match(rules, /function isValidAccountStatus\(val\)/);
  assert.match(rules, /incoming\(\)\.get\('status',\s*'active'\)\s*!=\s*existing\(\)\.get\('status',\s*'active'\)/);
});

test('backend /api/admin/manage-user enforces Super Admin RBAC and safe disable/enable/delete', async () => {
  const users = new Map<string, AdminUserRecord & { disabled?: boolean }>([
    ['student-1', { uid: 'student-1', email: 'student1@bspi.edu.bd', emailVerified: true, customClaims: {}, disabled: false }],
    ['teacher-1', { uid: 'teacher-1', email: 'teacher1@bspi.edu.bd', emailVerified: true, customClaims: { role: 'teacher' }, disabled: false }],
    ['manager-1', { uid: 'manager-1', email: 'manager1@bspi.edu.bd', emailVerified: true, customClaims: { role: 'manager' }, disabled: false }],
    ['admin-claim-1', { uid: 'admin-claim-1', email: 'admin2@bspi.edu.bd', emailVerified: true, customClaims: { role: 'admin' }, disabled: false }],
    ['boot-admin-1', { uid: 'boot-admin-1', email: BOOTSTRAPPED_ADMIN_EMAIL, emailVerified: true, customClaims: {}, disabled: false }],
  ]);
  const statuses = new Map<string, 'active' | 'disabled'>();
  const deletedRecords = new Map<string, boolean>();

  const tokenMap = new Map<string, DecodedIdToken>([
    ['token-student', makeDecodedToken({ uid: 'student-1', email: 'student1@bspi.edu.bd' })],
    ['token-manager', makeDecodedToken({ uid: 'manager-1', email: 'manager1@bspi.edu.bd', role: 'manager' })],
    ['token-admin-claim', makeDecodedToken({ uid: 'admin-claim-1', email: 'admin2@bspi.edu.bd', role: 'admin' })],
    ['token-boot-admin', makeDecodedToken({ uid: 'boot-admin-1', email: BOOTSTRAPPED_ADMIN_EMAIL, email_verified: true })],
  ]);

  const app = createExpressApp({
    verifyIdToken: async (token) => {
      const decoded = tokenMap.get(token);
      if (!decoded) throw new Error('Invalid token');
      return decoded;
    },
    getUser: async (uid) => {
      const found = users.get(uid);
      if (!found) {
        const err = new Error('User not found') as Error & { code?: string };
        err.code = 'auth/user-not-found';
        throw err;
      }
      return found;
    },
    updateUserStatus: async (uid, disabled) => {
      const existing = users.get(uid);
      if (!existing) throw new Error('Missing user');
      existing.disabled = disabled;
    },
    deleteAuthUser: async (uid) => {
      users.delete(uid);
    },
    syncProfileStatus: async (uid, status) => {
      statuses.set(uid, status);
      return true;
    },
    deleteUserRecords: async (uid, deleteDirectoryRecords) => {
      deletedRecords.set(uid, deleteDirectoryRecords);
      return true;
    },
  });

  await withServer(app, async (baseUrl) => {
    const unauth = await fetch(`${baseUrl}/api/admin/manage-user`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uid: 'student-1', action: 'disable' }),
    });
    assert.equal(unauth.status, 401);

    const studentRes = await fetch(`${baseUrl}/api/admin/manage-user`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-student' },
      body: JSON.stringify({ uid: 'teacher-1', action: 'delete' }),
    });
    assert.equal(studentRes.status, 403);

    const managerRes = await fetch(`${baseUrl}/api/admin/manage-user`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-manager' },
      body: JSON.stringify({ uid: 'student-1', action: 'disable' }),
    });
    assert.equal(managerRes.status, 403);

    const selfDisableRes = await fetch(`${baseUrl}/api/admin/manage-user`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-admin-claim' },
      body: JSON.stringify({ uid: 'admin-claim-1', action: 'disable' }),
    });
    assert.equal(selfDisableRes.status, 403);

    const bootAdminDeleteRes = await fetch(`${baseUrl}/api/admin/manage-user`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-admin-claim' },
      body: JSON.stringify({ uid: 'boot-admin-1', email: BOOTSTRAPPED_ADMIN_EMAIL, action: 'delete' }),
    });
    assert.equal(bootAdminDeleteRes.status, 403);

    const disableRes = await fetch(`${baseUrl}/api/admin/manage-user`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-boot-admin' },
      body: JSON.stringify({ uid: 'student-1', email: 'student1@bspi.edu.bd', action: 'disable' }),
    });
    assert.equal(disableRes.status, 200);
    assert.equal(users.get('student-1')?.disabled, true);
    assert.equal(statuses.get('student-1'), 'disabled');

    const enableRes = await fetch(`${baseUrl}/api/admin/manage-user`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-boot-admin' },
      body: JSON.stringify({ uid: 'student-1', email: 'student1@bspi.edu.bd', action: 'enable' }),
    });
    assert.equal(enableRes.status, 200);
    assert.equal(users.get('student-1')?.disabled, false);
    assert.equal(statuses.get('student-1'), 'active');

    const deleteRes = await fetch(`${baseUrl}/api/admin/manage-user`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-boot-admin' },
      body: JSON.stringify({
        uid: 'student-1',
        email: 'student1@bspi.edu.bd',
        action: 'delete',
        deleteDirectoryRecords: true,
      }),
    });
    assert.equal(deleteRes.status, 200);
    assert.equal(users.has('student-1'), false);
    assert.equal(deletedRecords.get('student-1'), true);
  });
});

test('firestore.rules enforces admin-only immutable audit_logs and AuthScreen keeps role showcase informational', () => {
  const rules = fs.readFileSync(path.join(ROOT_DIR, 'firestore.rules'), 'utf-8');
  assert.match(rules, /function isValidAuditLog\(data\)/);
  assert.match(
    rules,
    /match \/audit_logs\/\{logId\}[\s\S]*allow get:[\s\S]*isAdmin\(\)[\s\S]*allow list:[\s\S]*isAdmin\(\)[\s\S]*allow create:[\s\S]*isAdmin\(\)[\s\S]*isValidAuditLog\(incoming\(\)\)[\s\S]*allow update, delete:\s*if false;/,
  );

  const authSource = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/AuthScreen.tsx'),
    'utf-8',
  );
  assert.equal(/ROLE_OPTIONS/.test(authSource), false);
  assert.match(authSource, /ROLE_SHOWCASE_PREVIEWS/);
  assert.match(authSource, /role:\s*'student'/);
});


