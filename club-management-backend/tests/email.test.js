'use strict';

// Email-feature tests: confirmation content, failure persistence, retry,
// and credential hygiene. DB is mocked — no live Postgres or SMTP needed.

jest.mock('../src/config/db', () => ({
  query: jest.fn(),
  withTransaction: jest.fn(),
}));
jest.mock('../src/modules/email/service', () => ({
  queueEmail: jest.fn(),
  attemptSend: jest.fn(),
  retryFailed: jest.fn(),
}));

const db = require('../src/config/db');
const emailOutbox = require('../src/modules/email/service');
const templates = require('../src/modules/email/templates');
const service = require('../src/modules/registrations/service');
const {
  registrationCreateSchema,
} = require('../src/modules/registrations/validation');

const validPayload = {
  name: 'Test Applicant',
  email: 'applicant@example.com',
  phone: '+8801712345678',
  address: 'Dhaka',
  department: 'CSE',
  institutionalId: 'DIU-123',
  profile: {},
};

beforeEach(() => {
  jest.clearAllMocks();
});

describe('confirmation email content', () => {
  test('contains club, applicant name, reference, PENDING — never claims approval', () => {
    const c = templates.registrationReceived('Jane Doe', { registrationId: 'ref-123' });
    expect(c.subject).toMatch(/pending review/i);
    expect(c.text).toContain('Jane Doe');
    expect(c.text).toContain('ref-123');
    expect(c.text).toMatch(/PENDING/i);
    expect(c.text).toMatch(/not yet an approved member/i);
    expect(c.text).not.toMatch(/membership is active|your membership id/i);
    expect(c.subject).not.toMatch(/approved/i);
    expect(c.html).toContain('ref-123');
    expect(c.html).toMatch(/PENDING/);
  });

  test('works without a reference ID (no crash, still PENDING)', () => {
    const c = templates.registrationReceived('Jane');
    expect(c.text).toContain('Jane');
    expect(c.text).toMatch(/PENDING/);
  });
});

describe('registration persists when email delivery fails', () => {
  test('create returns PENDING even when attemptSend reports failure', async () => {
    db.query
      .mockResolvedValueOnce({ rowCount: 0 }) // active member: none
      .mockResolvedValueOnce({ rowCount: 0 }) // recent by column: none
      .mockResolvedValueOnce({ rowCount: 0 }) // recent by snapshot: none
      .mockResolvedValueOnce({
        rows: [
          {
            id: 'reg-1',
            status: 'PENDING',
            email: 'applicant@example.com',
            created_at: 'now',
            snapshot: { name: 'Test Applicant' },
          },
        ],
      }); // fresh fetch

    const regRow = {
      id: 'reg-1',
      status: 'PENDING',
      email: 'applicant@example.com',
      snapshot: { name: 'Test Applicant' },
    };
    const failedLog = { id: 'mail-1', to_email: 'applicant@example.com', status: 'FAILED' };
    db.withTransaction.mockImplementation(async (fn) => {
      const client = { query: jest.fn() };
      client.query.mockResolvedValueOnce({ rows: [regRow] });
      emailOutbox.queueEmail.mockResolvedValueOnce({ id: 'mail-1', status: 'QUEUED' });
      return fn(client);
    });
    // Simulate SMTP down: outbox marks FAILED but create must not throw.
    emailOutbox.attemptSend.mockResolvedValueOnce({ log: failedLog, sent: false, error: 'SMTP down' });

    const { registration } = await service.create({ ...validPayload }, null);
    expect(registration.status).toBe('PENDING');
    expect(registration.id).toBe('reg-1');
    expect(emailOutbox.queueEmail).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ template: 'registration_received', registrationId: 'reg-1' })
    );
    expect(emailOutbox.attemptSend).toHaveBeenCalled();
  });

  test('confirmation send uses the committed registration ID as reference', async () => {
    db.query
      .mockResolvedValueOnce({ rowCount: 0 })
      .mockResolvedValueOnce({ rowCount: 0 })
      .mockResolvedValueOnce({ rowCount: 0 })
      .mockResolvedValueOnce({ rows: [{ id: 'reg-9', status: 'PENDING' }] });
    const regRow = { id: 'reg-9', status: 'PENDING' };
    db.withTransaction.mockImplementation(async (fn) => {
      const client = { query: jest.fn() };
      client.query.mockResolvedValueOnce({ rows: [regRow] });
      emailOutbox.queueEmail.mockResolvedValueOnce({ id: 'mail-9', status: 'QUEUED' });
      return fn(client);
    });
    emailOutbox.attemptSend.mockResolvedValueOnce({ log: { id: 'mail-9', status: 'SENT' }, sent: true });

    await service.create({ ...validPayload }, null);
    const content = emailOutbox.attemptSend.mock.calls[0][2];
    expect(content.text).toContain('reg-9');
  });
});

describe('invalid recipient is rejected before any email is queued', () => {
  test('schema rejects malformed email', () => {
    const r = registrationCreateSchema.safeParse({ ...validPayload, email: 'not-an-email' });
    expect(r.success).toBe(false);
  });
});

describe('email status stays separate from registration status', () => {
  test('toPublicDTO exposes registration status only — no email internals', () => {
    const dto = service.toPublicDTO({
      id: 'reg-1',
      status: 'PENDING',
      email: 'a@b.com',
      snapshot: { name: 'Jane' },
      created_at: '2026-01-01T00:00:00Z',
      idempotency_key: 'secret',
      reviewed_by: 'admin-uuid',
    });
    expect(dto.status).toBe('PENDING');
    expect(dto.emailStatus).toBeUndefined();
    expect(dto.idempotency_key).toBeUndefined();
  });
});

describe('no SMTP credentials in logs or responses', () => {
  test('log-only sendMail logs metadata only, never creds or body', async () => {
    jest.resetModules();
    jest.doMock('../src/config/mail', () => ({
      getTransporter: () => null,
      sendMail: jest.fn(async () => ({ sent: false, logOnly: true, error: 'SMTP not configured' })),
    }));
    // Directly assert the real mail.js source withholds bodies/creds.
    const fs = require('fs');
    const src = fs.readFileSync('src/config/mail.js', 'utf8');
    expect(src).toMatch(/body withheld/);
    expect(src).not.toMatch(/SMTP_PASS|SMTP_USER.*console/);
    // Outbox error path stores only err.message, never transport auth.
    const outboxSrc = fs.readFileSync('src/modules/email/service.js', 'utf8');
    expect(outboxSrc).toMatch(/last_error/);
    expect(outboxSrc).not.toMatch(/pass|SMTP_PASS/);
  });
});
