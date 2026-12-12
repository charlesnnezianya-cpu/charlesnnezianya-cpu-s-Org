import assert from 'node:assert/strict';
import http from 'node:http';
import vercelHandler from '../api/index.ts';
import { createApiApp } from './createApiApp.ts';
import { getSupabaseServerConfig } from './documentEngine.ts';
import { getSupabaseAssessmentConfig } from './assessmentService.ts';
import {
  extractErrorFromHttpBody,
  isDirectTransportError,
  sanitizeUserErrorMessage,
} from '../src/lib/apiClient.ts';

async function startMockServer(
  handler: (req: http.IncomingMessage, res: http.ServerResponse) => void
): Promise<{ server: http.Server; url: string }> {
  const server = http.createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Failed to bind mock HTTP server');
  }
  return { server, url: `http://127.0.0.1:${addr.port}` };
}

async function runTests() {
  console.log('--- Running Auth Recovery & Error Classification Tests ---');

  // 1. Error classification tests (online vs offline, 502 vs transport vs credentials)
  const navDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const setNavigatorOnline = (online: boolean) => {
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { onLine: online },
    });
  };

  try {
    setNavigatorOnline(true);
    const msg502 = extractErrorFromHttpBody(502, 'Bad Gateway', 'text/plain', 'sign in');
    assert.ok(
      !msg502.toLowerCase().includes('internet connection'),
      `HTTP 502 must not falsely blame user internet connection: got "${msg502}"`
    );
    assert.ok(msg502.toLowerCase().includes('temporarily unavailable'));

    const msg503 = extractErrorFromHttpBody(503, '', 'text/plain', 'sign in');
    assert.ok(msg503.toLowerCase().includes('temporarily unavailable'));

    const msg429 = extractErrorFromHttpBody(429, '', 'text/plain', 'sign in');
    assert.ok(msg429.toLowerCase().includes('high demand'));

    const msgFetchOnline = sanitizeUserErrorMessage(new TypeError('Failed to fetch'), 'sign in');
    assert.ok(
      !msgFetchOnline.toLowerCase().includes('internet connection'),
      `Online Failed to fetch must not blame user internet connection: got "${msgFetchOnline}"`
    );

    const leakedJsonMsg = extractErrorFromHttpBody(
      500,
      JSON.stringify({ error: 'Supabase postgrest service_role key failure', referenceId: 'BRN-1234ABCD' }),
      'application/json',
      'sign in'
    );
    assert.ok(!leakedJsonMsg.toLowerCase().includes('supabase'));
    assert.ok(!leakedJsonMsg.toLowerCase().includes('service_role'));
    assert.ok(leakedJsonMsg.includes('BRN-1234ABCD'));

    assert.equal(isDirectTransportError({ name: 'AuthRetryableFetchError', message: 'Failed to fetch' }), true);
    assert.equal(isDirectTransportError({ status: 502, message: 'Bad Gateway' }), true);
    assert.equal(isDirectTransportError({ status: 400, message: 'Invalid login credentials' }), false);

    setNavigatorOnline(false);
    const msgFetchOffline = sanitizeUserErrorMessage(new TypeError('Failed to fetch'), 'sign in');
    assert.ok(
      msgFetchOffline.toLowerCase().includes('internet connection'),
      `Offline Failed to fetch should tell user to check internet connection: got "${msgFetchOffline}"`
    );
  } finally {
    if (navDescriptor) {
      Object.defineProperty(globalThis, 'navigator', navDescriptor);
    } else {
      delete (globalThis as Record<string, unknown>).navigator;
    }
  }
  console.log('PASS: Error classification distinguishes offline, 502/503 outage, and credential errors');

  // 2. Server Supabase config resolution (VITE_* and non-VITE_* fallbacks + placeholder rejection)
  const prevEnv = {
    VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL,
    VITE_SUPABASE_ANON_KEY: process.env.VITE_SUPABASE_ANON_KEY,
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
  };

  try {
    delete process.env.VITE_SUPABASE_URL;
    delete process.env.VITE_SUPABASE_ANON_KEY;
    process.env.SUPABASE_URL = 'https://example-sb.supabase.co/';
    process.env.SUPABASE_ANON_KEY = 'sb_anon_fallback_key';
    const cfg = getSupabaseServerConfig();
    assert.deepEqual(cfg, {
      url: 'https://example-sb.supabase.co',
      anonKey: 'sb_anon_fallback_key',
    });
    const assessCfg = getSupabaseAssessmentConfig();
    assert.deepEqual(assessCfg, {
      url: 'https://example-sb.supabase.co',
      anonKey: 'sb_anon_fallback_key',
    });

    process.env.SUPABASE_URL = 'https://your-project-id.supabase.co';
    process.env.SUPABASE_ANON_KEY = 'your-supabase-anon-key';
    assert.equal(getSupabaseServerConfig(), null);
    assert.equal(getSupabaseAssessmentConfig(), null);

    // Quoted or malformed URL must normalize or return null cleanly without throwing ERR_INVALID_URL
    process.env.SUPABASE_URL = '"https://example-sb.supabase.co/"';
    process.env.SUPABASE_ANON_KEY = '"sb_anon_quoted"';
    assert.deepEqual(getSupabaseServerConfig(), {
      url: 'https://example-sb.supabase.co',
      anonKey: 'sb_anon_quoted',
    });

    process.env.SUPABASE_URL = 'example-sb.supabase.co';
    process.env.SUPABASE_ANON_KEY = 'sb_anon_key';
    assert.equal(getSupabaseServerConfig(), null);
    console.log('PASS: Server Supabase config supports SUPABASE_ANON_KEY fallback and validates URLs safely');

    // 3. Same-origin Auth Proxy Fallback & OAuth Status Tests
    let mockMode:
      | 'healthy_login'
      | 'invalid_credentials'
      | 'email_not_confirmed'
      | 'rate_limited'
      | 'upstream_502'
      | 'html_settings'
      | 'signup_confirm'
      | 'signup_session'
      | 'user_exists'
      | 'google_disabled' = 'healthy_login';
    let authorizeCallsWhileDisabled = 0;

    const mockSupabase = await startMockServer((req, res) => {
      const reqUrl = req.url || '/';
      if (reqUrl.startsWith('/auth/v1/settings')) {
        if (mockMode === 'upstream_502') {
          res.writeHead(502, { 'Content-Type': 'text/plain' });
          res.end('Bad Gateway');
          return;
        }
        if (mockMode === 'html_settings') {
          res.writeHead(200, { 'Content-Type': 'text/html' });
          res.end('<html><body>Service Maintenance</body></html>');
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ external: { google: mockMode !== 'google_disabled' } }));
        return;
      }

      if (reqUrl.startsWith('/auth/v1/authorize')) {
        if (mockMode === 'google_disabled') {
          authorizeCallsWhileDisabled += 1;
        }
        res.writeHead(302, {
          Location: 'https://accounts.google.com/o/oauth2/v2/auth?client_id=test-client-id&redirect_uri=' +
            encodeURIComponent(`${mockSupabase.url}/auth/v1/callback`),
        });
        res.end();
        return;
      }

      const chunks: Buffer[] = [];
      req.on('data', (c) => chunks.push(Buffer.from(c)));
      req.on('end', () => {
        if (mockMode === 'upstream_502') {
          res.writeHead(502, { 'Content-Type': 'text/plain' });
          res.end('Bad Gateway');
          return;
        }

        if (reqUrl.startsWith('/auth/v1/token')) {
          if (mockMode === 'invalid_credentials') {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error_code: 'invalid_credentials', msg: 'Invalid login credentials' }));
            return;
          }
          if (mockMode === 'email_not_confirmed') {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error_code: 'email_not_confirmed', msg: 'Email not confirmed' }));
            return;
          }
          if (mockMode === 'rate_limited') {
            res.writeHead(429, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error_code: 'over_request_rate_limit', msg: 'Too many requests' }));
            return;
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              access_token: 'mock-access-token',
              refresh_token: 'mock-refresh-token',
              expires_in: 3600,
              token_type: 'bearer',
              user: { id: 'user-1', email: 'student@university.edu' },
            })
          );
          return;
        }

        if (reqUrl.startsWith('/auth/v1/signup')) {
          if (mockMode === 'user_exists') {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error_code: 'user_already_exists', msg: 'User already registered' }));
            return;
          }
          if (mockMode === 'signup_session') {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(
              JSON.stringify({
                access_token: 'mock-signup-access',
                refresh_token: 'mock-signup-refresh',
                expires_in: 3600,
                user: { id: 'user-2', email: 'newstudent@university.edu' },
              })
            );
            return;
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              id: 'user-2',
              email: 'newstudent@university.edu',
              identities: [{ id: 'ident-1' }],
            })
          );
          return;
        }

        if (reqUrl.startsWith('/auth/v1/otp') || reqUrl.startsWith('/auth/v1/recover')) {
          if (mockMode === 'rate_limited') {
            res.writeHead(429, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error_code: 'over_email_send_rate_limit', msg: 'Rate limit exceeded' }));
            return;
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({}));
          return;
        }

        res.writeHead(404).end();
      });
    });

    process.env.VITE_SUPABASE_URL = mockSupabase.url;
    process.env.VITE_SUPABASE_ANON_KEY = 'mock-anon-key-test';
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_ANON_KEY;

    const apiApp = createApiApp();
    const apiServer = http.createServer(apiApp);
    await new Promise<void>((resolve) => apiServer.listen(0, '127.0.0.1', () => resolve()));
    const apiAddr = apiServer.address();
    if (!apiAddr || typeof apiAddr === 'string') {
      throw new Error('Failed to bind API test server');
    }
    const apiBase = `http://127.0.0.1:${apiAddr.port}`;

    try {
      // C) /api/auth/signin validation
      const badEmailRes = await fetch(`${apiBase}/api/auth/signin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'not-an-email', password: 'password123' }),
      });
      assert.equal(badEmailRes.status, 400);

      // D) /api/auth/signin success
      mockMode = 'healthy_login';
      const signinOkRes = await fetch(`${apiBase}/api/auth/signin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'student@university.edu', password: 'CorrectPassword1!' }),
      });
      assert.equal(signinOkRes.status, 200);
      const signinOkJson = (await signinOkRes.json()) as {
        session?: { access_token?: string; refresh_token?: string };
      };
      assert.equal(signinOkJson.session?.access_token, 'mock-access-token');
      assert.equal(signinOkJson.session?.refresh_token, 'mock-refresh-token');

      // E) /api/auth/signin invalid credentials & email not confirmed & 429 & 502
      mockMode = 'invalid_credentials';
      const badCredRes = await fetch(`${apiBase}/api/auth/signin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'student@university.edu', password: 'WrongPassword!' }),
      });
      assert.equal(badCredRes.status, 400);
      const badCredJson = (await badCredRes.json()) as { error: string; code: string };
      assert.equal(badCredJson.code, 'invalid_credentials');
      assert.ok(badCredJson.error.includes('Incorrect email or password'));

      mockMode = 'email_not_confirmed';
      const unconfRes = await fetch(`${apiBase}/api/auth/signin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'student@university.edu', password: 'CorrectPassword1!' }),
      });
      assert.equal(unconfRes.status, 400);
      const unconfJson = (await unconfRes.json()) as { code: string; error: string };
      assert.equal(unconfJson.code, 'email_not_confirmed');
      assert.ok(unconfJson.error.toLowerCase().includes('verify your email'));

      mockMode = 'rate_limited';
      const rateRes = await fetch(`${apiBase}/api/auth/signin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'student@university.edu', password: 'CorrectPassword1!' }),
      });
      assert.equal(rateRes.status, 429);

      mockMode = 'upstream_502';
      const up502Res = await fetch(`${apiBase}/api/auth/signin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'student@university.edu', password: 'CorrectPassword1!' }),
      });
      assert.equal(up502Res.status, 503);
      const up502Json = (await up502Res.json()) as { error: string; code: string };
      assert.equal(up502Json.code, 'auth_upstream_unavailable');
      assert.ok(!up502Json.error.toLowerCase().includes('internet connection'));

      // F) /api/auth/signup flows
      mockMode = 'signup_confirm';
      const signupConfirmRes = await fetch(`${apiBase}/api/auth/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'newstudent@university.edu',
          password: 'StrongPassword123',
          displayName: 'Jordan',
        }),
      });
      assert.equal(signupConfirmRes.status, 200);
      const signupConfirmJson = (await signupConfirmRes.json()) as {
        user?: { id?: string };
        session?: unknown;
      };
      assert.equal(signupConfirmJson.user?.id, 'user-2');
      assert.equal(signupConfirmJson.session, null);

      mockMode = 'signup_session';
      const signupSessionRes = await fetch(`${apiBase}/api/auth/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'newstudent@university.edu',
          password: 'StrongPassword123',
          displayName: 'Jordan',
        }),
      });
      assert.equal(signupSessionRes.status, 200);
      const signupSessionJson = (await signupSessionRes.json()) as {
        session?: { access_token?: string };
      };
      assert.equal(signupSessionJson.session?.access_token, 'mock-signup-access');

      mockMode = 'user_exists';
      const signupExistsRes = await fetch(`${apiBase}/api/auth/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'newstudent@university.edu',
          password: 'StrongPassword123',
          displayName: 'Jordan',
        }),
      });
      assert.equal(signupExistsRes.status, 400);
      const signupExistsJson = (await signupExistsRes.json()) as { code: string };
      assert.equal(signupExistsJson.code, 'user_already_exists');

      // G) /api/auth/reset-password (and verify obsolete /api/auth/magic-link is removed)
      mockMode = 'healthy_login';
      const magicRes = await fetch(`${apiBase}/api/auth/magic-link`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'student@university.edu' }),
      });
      assert.equal(magicRes.status, 404);

      const resetRes = await fetch(`${apiBase}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'student@university.edu' }),
      });
      assert.equal(resetRes.status, 200);

      console.log('PASS: Same-origin Auth Proxy endpoints and recovery resilience verified');
    } finally {
      await new Promise<void>((resolve) => apiServer.close(() => resolve()));
      await new Promise<void>((resolve) => mockSupabase.server.close(() => resolve()));
    }
  } finally {
    if (prevEnv.VITE_SUPABASE_URL === undefined) delete process.env.VITE_SUPABASE_URL;
    else process.env.VITE_SUPABASE_URL = prevEnv.VITE_SUPABASE_URL;
    if (prevEnv.VITE_SUPABASE_ANON_KEY === undefined) delete process.env.VITE_SUPABASE_ANON_KEY;
    else process.env.VITE_SUPABASE_ANON_KEY = prevEnv.VITE_SUPABASE_ANON_KEY;
    if (prevEnv.SUPABASE_URL === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = prevEnv.SUPABASE_URL;
    if (prevEnv.SUPABASE_ANON_KEY === undefined) delete process.env.SUPABASE_ANON_KEY;
    else process.env.SUPABASE_ANON_KEY = prevEnv.SUPABASE_ANON_KEY;
  }

  console.log('ALL AUTH RECOVERY TESTS PASSED.');
}

runTests().catch((err) => {
  console.error('Auth recovery test failed:', err);
  process.exit(1);
});
