// /api/internal/backup: backup failures must surface as 500, not be masked as auth failures.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { initializeApp, getApps } from 'firebase-admin/app';
import { OAuth2Client } from 'google-auth-library';
import request from 'supertest';

process.env.CENTER_ID = 'backupapitest';
process.env.CRON_SECRET = 'dev-secret';
process.env.GCS_BACKUP_BUCKET = ''; // empty (dotenv won't override it): runBackup throws before touching GCS
if (!getApps().length) initializeApp({ projectId: 'demo-tsuber' });
const { app } = await import('../app.js');

describe('POST /api/internal/backup', () => {
  it('dev secret + failing backup -> 500 with details (not 401)', async () => {
    const res = await request(app).post('/api/internal/backup').set('Authorization', 'Bearer dev-secret');
    expect(res.status).toBe(500);
    expect(res.body.error).toBe('Backup failed');
    expect(res.body.details).toBe('Backup upload is disabled while running against the Firebase emulators');
  });

  it('wrong bearer token -> 401', async () => {
    const res = await request(app).post('/api/internal/backup').set('Authorization', 'Bearer nope');
    expect(res.status).toBe(401);
  });
});

describe('POST /api/internal/backup — OIDC caller identity', () => {
  const SCHEDULER = 'scheduler@test.iam.gserviceaccount.com';

  function mockOidcPayload(payload) {
    vi.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockResolvedValue({ getPayload: () => payload });
  }

  function post() {
    return request(app).post('/api/internal/backup').set('Authorization', 'Bearer some-oidc-token');
  }

  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.SCHEDULER_SA_EMAIL;
  });

  it('token from the scheduler service account reaches the backup', async () => {
    process.env.SCHEDULER_SA_EMAIL = SCHEDULER;
    mockOidcPayload({ email: SCHEDULER, email_verified: true });
    const res = await post();
    expect(res.status).toBe(500);
    expect(res.body.error).toBe('Backup failed');
  });

  it('token from any other service account -> 401', async () => {
    process.env.SCHEDULER_SA_EMAIL = SCHEDULER;
    mockOidcPayload({ email: 'attacker@other-project.iam.gserviceaccount.com', email_verified: true });
    const res = await post();
    expect(res.status).toBe(401);
  });

  it('unverified email -> 401', async () => {
    process.env.SCHEDULER_SA_EMAIL = SCHEDULER;
    mockOidcPayload({ email: SCHEDULER, email_verified: false });
    const res = await post();
    expect(res.status).toBe(401);
  });

  it('SCHEDULER_SA_EMAIL unset -> 401 (fails closed)', async () => {
    mockOidcPayload({ email: SCHEDULER, email_verified: true });
    const res = await post();
    expect(res.status).toBe(401);
  });
});
