'use strict';

// bKash payment tests: bKash HTTP is mocked (global fetch), DB is mocked.
// Proves: server-side amounts, idempotent initiate, verified execute,
// callback failure paths, replay safety, and trxID verification.

process.env.BKASH_MOCK = 'false';
process.env.BKASH_APP_KEY = process.env.BKASH_APP_KEY || 'test-key';
process.env.BKASH_APP_SECRET = process.env.BKASH_APP_SECRET || 'test-secret';
process.env.BKASH_USERNAME = process.env.BKASH_USERNAME || 'test-user';
process.env.BKASH_PASSWORD = process.env.BKASH_PASSWORD || 'test-pass';
process.env.MEMBERSHIP_FEE_BDT = process.env.MEMBERSHIP_FEE_BDT || '200.00';

jest.mock('../src/config/db', () => ({
  query: jest.fn(),
  withTransaction: jest.fn(),
}));
jest.mock('../src/modules/audit/service', () => ({ record: jest.fn() }));
jest.mock('../src/modules/registrations/service', () => ({ approve: jest.fn() }));

global.fetch = jest.fn();

const db = require('../src/config/db');
const audit = require('../src/modules/audit/service');
const registrations = require('../src/modules/registrations/service');
const bkash = require('../src/modules/payments/bkash');
const service = require('../src/modules/payments/service');

const REG = { id: 'reg-1', email: 'pay@example.com', status: 'PENDING', payment_status: 'UNPAID' };

beforeEach(() => {
  jest.resetAllMocks();
  audit.record.mockResolvedValue();
  bkash._resetCache();
  registrations.approve.mockResolvedValue({
    registration: { id: 'reg-1', status: 'APPROVED' },
    member: { id: 'mem-1', membership_id: 'CLUB-2026-0042' },
  });
});

function mockGrantThen(payload, ok = true) {
  // Execute verification requires the response to identify the payment.
  const body =
    payload && payload.transactionStatus === 'Completed' && !payload.paymentID
      ? { ...payload, paymentID: 'bk-1' }
      : payload;
  global.fetch.mockResolvedValueOnce({
    ok: true,
    status: 200,
    json: async () => ({ id_token: 'tok-1', expires_in: 3600 }),
  });
  global.fetch.mockResolvedValueOnce({
    ok,
    status: ok ? 200 : 400,
    json: async () => body,
  });
}

describe('initiate (amounts are server-side only)', () => {
  test('creates a payment row and returns the bKash redirect URL', async () => {
    db.query
      .mockResolvedValueOnce({ rowCount: 1, rows: [REG] }) // registration lookup
      .mockResolvedValueOnce({ rowCount: 0, rows: [] }) // no fresh INITIATED
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{
          id: 'pay-1', status: 'INITIATED', amount: '200.00', currency: 'BDT',
          merchant_invoice_no: 'REG-REG1-123', trx_id: null,
          bkash_url: 'https://bka.sh/pay/1', created_at: 'now',
        }],
      });
    mockGrantThen({ paymentID: 'bk-1', bkashURL: 'https://bka.sh/pay/1' });

    const out = await service.initiate('reg-1');
    expect(out.status).toBe('INITIATED');
    expect(out.bkashUrl).toBe('https://bka.sh/pay/1');
    expect(out.amount).toBe('200.00');
    // Client input can only pick the registration — amount/invoice built server-side.
    const createCall = global.fetch.mock.calls[1];
    expect(JSON.parse(createCall[1].body).amount).toBe('200.00');
    expect(audit.record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: 'payment.initiated' })
    );
  });

  test('reuses a fresh INITIATED payment instead of double-charging', async () => {
    const existing = { id: 'pay-0', status: 'INITIATED', amount: '200.00', currency: 'BDT', merchant_invoice_no: 'X', trx_id: null, bkash_url: 'https://bka.sh/pay/0', created_at: 'now' };
    db.query
      .mockResolvedValueOnce({ rowCount: 1, rows: [REG] })
      .mockResolvedValueOnce({ rowCount: 1, rows: [existing] });
    const out = await service.initiate('reg-1');
    expect(out.id).toBe('pay-0');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test('404 unknown registration, 409 already paid, 400 on bKash failure', async () => {
    db.query.mockResolvedValueOnce({ rowCount: 0, rows: [] });
    await expect(service.initiate('nope')).rejects.toMatchObject({ statusCode: 404 });

    jest.resetAllMocks();
    audit.record.mockResolvedValue();
    db.query.mockResolvedValueOnce({ rowCount: 1, rows: [{ ...REG, payment_status: 'PAID' }] });
    await expect(service.initiate('reg-1')).rejects.toMatchObject({ statusCode: 409 });

    jest.resetAllMocks();
    audit.record.mockResolvedValue();
    db.query
      .mockResolvedValueOnce({ rowCount: 1, rows: [REG] })
      .mockResolvedValueOnce({ rowCount: 0, rows: [] });
    global.fetch.mockResolvedValueOnce({
      ok: true, status: 200, json: async () => ({ id_token: 't', expires_in: 3600 }),
    });
    global.fetch.mockResolvedValueOnce({
      ok: false, status: 400, json: async () => ({ errorMessage: 'bad amount' }),
    });
    await expect(service.initiate('reg-1')).rejects.toMatchObject({ statusCode: 400 });
  });

  test('REJECTED registrations cannot start a new payment', async () => {
    db.query.mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ ...REG, status: 'REJECTED', payment_status: 'UNPAID' }],
    });
    await expect(service.initiate('reg-1')).rejects.toMatchObject({ statusCode: 409 });
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

describe('handleCallback (verify on execute, never on callback params)', () => {
  const initiated = {
    id: 'pay-1', registration_id: 'reg-1', status: 'INITIATED',
    amount: '200.00', merchant_invoice_no: 'REG-REG1-1', bkash_url: 'u',
  };

  function mockCompletedRow() {
    return {
      id: 'pay-1', status: 'COMPLETED', amount: '200.00', currency: 'BDT',
      merchant_invoice_no: 'REG-REG1-1', trx_id: 'TRX999', bkash_url: 'u', created_at: 'now',
    };
  }

  test('success + verified execute → COMPLETED, registration PAID, audit', async () => {
    db.query.mockResolvedValueOnce({ rowCount: 1, rows: [initiated] }); // lookup
    db.withTransaction.mockImplementation(async (fn) => {
      const client = { query: jest.fn().mockResolvedValue({ rows: [{}] }) };
      return fn(client);
    });
    db.query.mockResolvedValueOnce({ rowCount: 1, rows: [{ status: 'PENDING', member_id: null }] }); // auto-approve check
    db.query.mockResolvedValueOnce({ rows: [mockCompletedRow()] }); // fresh()
    mockGrantThen({
      transactionStatus: 'Completed',
      trxID: 'TRX999',
      amount: '200.00',
      currency: 'BDT',
      merchantInvoiceNumber: 'REG-REG1-1',
    });

    const out = await service.handleCallback({ paymentID: 'bk-1', status: 'success' });
    expect(out.payment.status).toBe('COMPLETED');
    expect(out.payment.trxId).toBe('TRX999');
    expect(audit.record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: 'payment.completed' })
    );
  });

  test('verified payment auto-approves PENDING registrations (member + ID)', async () => {
    db.query.mockResolvedValueOnce({ rowCount: 1, rows: [initiated] });
    db.withTransaction.mockImplementation(async (fn) => {
      const client = { query: jest.fn().mockResolvedValue({ rows: [{}] }) };
      return fn(client);
    });
    db.query.mockResolvedValueOnce({ rowCount: 1, rows: [{ status: 'PENDING', member_id: null }] });
    db.query.mockResolvedValueOnce({ rows: [mockCompletedRow()] });
    mockGrantThen({
      transactionStatus: 'Completed',
      trxID: 'TRX1',
      amount: '200.00',
      currency: 'BDT',
      merchantInvoiceNumber: 'REG-REG1-1',
    });

    const out = await service.handleCallback({ paymentID: 'bk-1', status: 'success' });
    expect(out.approved).toBe(true);
    expect(out.member.membership_id).toBe('CLUB-2026-0042');
    expect(registrations.approve).toHaveBeenCalledWith(
      'reg-1',
      null,
      expect.stringMatching(/auto-approved/i)
    );
  });

  test('no auto-approve when already APPROVED (attaches ID) or REJECTED (stays)', async () => {
    for (const st of ['APPROVED', 'REJECTED']) {
      jest.resetAllMocks();
      audit.record.mockResolvedValue();
      bkash._resetCache();
      registrations.approve.mockResolvedValue({
        registration: { id: 'reg-1', status: 'APPROVED' },
        member: { id: 'mem-1', membership_id: 'CLUB-2026-0042' },
      });
      db.query.mockResolvedValueOnce({ rowCount: 1, rows: [initiated] });
      db.withTransaction.mockImplementation(async (fn) => {
        const client = { query: jest.fn().mockResolvedValue({ rows: [{}] }) };
        return fn(client);
      });
      db.query.mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ status: st, member_id: st === 'APPROVED' ? 'mem-1' : null }],
      });
      if (st === 'APPROVED') {
        db.query.mockResolvedValueOnce({ rowCount: 1, rows: [{ membership_id: 'CLUB-2026-0007' }] });
      }
      db.query.mockResolvedValueOnce({ rows: [mockCompletedRow()] });
      mockGrantThen({
        transactionStatus: 'Completed',
        trxID: 'TRX1',
        amount: '200.00',
        currency: 'BDT',
        merchantInvoiceNumber: 'REG-REG1-1',
      });

      const out = await service.handleCallback({ paymentID: 'bk-1', status: 'success' });
      expect(out.payment.status).toBe('COMPLETED');
      if (st === 'APPROVED') {
        expect(out.approved).toBe(true);
        expect(out.member.membership_id).toBe('CLUB-2026-0007');
      } else {
        expect(out.approved).toBe(false);
        expect(out.member).toBeNull();
      }
      expect(registrations.approve).not.toHaveBeenCalled();
    }
  });

  test('approval failure keeps the verified payment COMPLETED (admin retries approval)', async () => {
    db.query.mockResolvedValueOnce({ rowCount: 1, rows: [initiated] });
    db.withTransaction.mockImplementation(async (fn) => {
      const client = { query: jest.fn().mockResolvedValue({ rows: [{}] }) };
      return fn(client);
    });
    db.query.mockResolvedValueOnce({ rowCount: 1, rows: [{ status: 'PENDING', member_id: null }] });
    db.query.mockResolvedValueOnce({ rows: [mockCompletedRow()] });
    mockGrantThen({
      transactionStatus: 'Completed',
      trxID: 'TRX1',
      amount: '200.00',
      currency: 'BDT',
      merchantInvoiceNumber: 'REG-REG1-1',
    });
    registrations.approve.mockRejectedValueOnce(new Error('db down'));

    const out = await service.handleCallback({ paymentID: 'bk-1', status: 'success' });
    expect(out.payment.status).toBe('COMPLETED');
    expect(out.approved).toBe(false);
  });

  test('amount mismatch on execute → FAILED (callback success is not trusted)', async () => {
    db.query
      .mockResolvedValueOnce({ rowCount: 1, rows: [initiated] })
      .mockResolvedValueOnce({ rowCount: 1, rows: [{}] }) // fail-path UPDATE
      .mockResolvedValueOnce({ rows: [{ ...mockCompletedRow(), status: 'FAILED' }] }); // fresh()
    mockGrantThen({
      transactionStatus: 'Completed',
      trxID: 'TRXEVIL',
      amount: '1.00', // tampered
      currency: 'BDT',
      merchantInvoiceNumber: 'REG-REG1-1',
    });

    const out = await service.handleCallback({ paymentID: 'bk-1', status: 'success' });
    expect(out.payment.status).toBe('FAILED');
    expect(out.error).toMatch(/mismatch/);
  });

  test('cancel/failure callback → settled without execute call', async () => {
    db.query
      .mockResolvedValueOnce({ rowCount: 1, rows: [initiated] })
      .mockResolvedValueOnce({ rowCount: 1, rows: [{}] }) // fail-path UPDATE
      .mockResolvedValueOnce({ rows: [{ ...mockCompletedRow(), status: 'CANCELLED' }] });
    const out = await service.handleCallback({ paymentID: 'bk-1', status: 'cancel' });
    expect(out.payment.status).toBe('CANCELLED');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test('unknown paymentID → 404; replay on settled payment is idempotent', async () => {
    db.query.mockResolvedValueOnce({ rowCount: 0, rows: [] });
    await expect(service.handleCallback({ paymentID: 'nope', status: 'success' })).rejects.toMatchObject({
      statusCode: 404,
    });

    jest.resetAllMocks();
    db.query.mockResolvedValueOnce({ rowCount: 1, rows: [{ ...initiated, status: 'COMPLETED' }] });
    const out = await service.handleCallback({ paymentID: 'bk-1', status: 'success' });
    expect(out.payment.status).toBe('COMPLETED');
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

describe('verifyTrxId + status', () => {
  test('empty trxID → 400; bKash failure → 400; success passes through', async () => {
    await expect(service.verifyTrxId(' ')).rejects.toMatchObject({ statusCode: 400 });

    global.fetch.mockResolvedValueOnce({
      ok: true, status: 200, json: async () => ({ id_token: 't', expires_in: 3600 }),
    });
    global.fetch.mockResolvedValueOnce({
      ok: false, status: 404, json: async () => ({ errorMessage: 'not found' }),
    });
    await expect(service.verifyTrxId('ABC123')).rejects.toMatchObject({ statusCode: 400 });

    bkash._resetCache();
    global.fetch.mockResolvedValueOnce({
      ok: true, status: 200, json: async () => ({ id_token: 't', expires_in: 3600 }),
    });
    global.fetch.mockResolvedValueOnce({
      ok: true, status: 200, json: async () => ({ trxID: 'ABC123', transactionStatus: 'Completed', amount: '200.00' }),
    });
    const r = await service.verifyTrxId('ABC123');
    expect(r.trxID).toBe('ABC123');
  });

  test('getStatus 404s on unknown payment; fee is a 2-decimal server string', async () => {
    db.query.mockResolvedValueOnce({ rowCount: 0, rows: [] });
    await expect(service.getStatus('nope')).rejects.toMatchObject({ statusCode: 404 });
    expect(service.fee()).toMatch(/^\d+\.\d{2}$/);
  });
});
