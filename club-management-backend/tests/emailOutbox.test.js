'use strict';

// Real outbox logic (no mock on email/service itself).
jest.mock('../src/config/mail', () => ({
  sendMail: jest.fn(),
}));

const { sendMail } = require('../src/config/mail');
const outbox = require('../src/modules/email/service');

function fakeDb(impl) {
  return { query: jest.fn(impl) };
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('email outbox reliability (DB is source of truth)', () => {
  test('successful send flips QUEUED -> SENT', async () => {
    sendMail.mockResolvedValueOnce({ sent: true });
    const db = fakeDb(async () => ({ rows: [{ id: 'm1', status: 'SENT' }] }));
    const out = await outbox.attemptSend(db, { id: 'm1', to_email: 'a@b.com' }, { subject: 's', text: 't' });
    expect(out.sent).toBe(true);
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining("'SENT'"), ['m1']);
  });

  test('failed send flips to FAILED with error but never throws', async () => {
    sendMail.mockResolvedValueOnce({ sent: false, error: 'SMTP down' });
    const db = fakeDb(async () => ({ rows: [{ id: 'm1', status: 'FAILED' }] }));
    const out = await outbox.attemptSend(db, { id: 'm1', to_email: 'a@b.com' }, { subject: 's', text: 't' });
    expect(out.sent).toBe(false);
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining("'FAILED'"), ['m1', 'SMTP down']);
  });

  test('retry skips non-FAILED rows and misses cleanly', async () => {
    const dbHit = fakeDb(async () => ({ rowCount: 1, rows: [{ id: 'm1', status: 'SENT' }] }));
    const skipped = await outbox.retryFailed(dbHit, 'm1', () => ({ subject: 'x' }));
    expect(skipped.skipped).toBe(true);
    expect(sendMail).not.toHaveBeenCalled();

    const dbMiss = fakeDb(async () => ({ rowCount: 0, rows: [] }));
    expect(await outbox.retryFailed(dbMiss, 'nope', () => ({}))).toBeNull();
  });

  test('retry re-attempts FAILED rows', async () => {
    sendMail.mockResolvedValueOnce({ sent: true });
    const db = fakeDb(async (sql) => {
      if (sql.startsWith('SELECT')) return { rowCount: 1, rows: [{ id: 'm1', status: 'FAILED', to_email: 'a@b.com' }] };
      return { rows: [{ id: 'm1', status: 'SENT' }] };
    });
    const out = await outbox.retryFailed(db, 'm1', () => ({ subject: 'retry', text: 't' }));
    expect(out.sent).toBe(true);
    expect(sendMail).toHaveBeenCalledTimes(1);
  });
});
