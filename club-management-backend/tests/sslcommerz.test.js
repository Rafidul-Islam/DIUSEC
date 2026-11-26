'use strict';

// SSLCommerz payment tests: SSLCommerz HTTP is mocked (global fetch), DB is mocked.
// Proves: server-side amounts, idempotent initiate, validation-API verification,
// fail/cancel paths, replay safety, and auto-approve parity with bKash.

process.env.SSLCZ_STORE_ID = process.env.SSLCZ_STORE_ID || 'test-store';
process.env.SSLCZ_STORE_PASSWD = process.env.SSLCZ_STORE_PASSWD || 'test-pass';
process.env.SSLCZ_SANDBOX = process.env.SSLCZ_SANDBOX || 'true';
process.env.MEMBERSHIP_FEE_BDT = process.env.MEMBERSHIP_FEE_BDT || '200.00';
process.env.PUBLIC_API_URL = process.env.PUBLIC_API_URL || 'http://localhost:3000';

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
const service = require('../src/modules/payments/service');

const REG = {
  id: 'reg-1',
  email: 'pay@example.com',
  status: 'PENDING',
  payment_status: 'UNPAID',
  snapshot: { name: 'Pay User', phone: '01700000000', address: 'Dhaka' },
};

beforeEach(() => {
  jest.resetAllMocks();
  audit.record.mockResolvedValue();
  registrations.approve.mockResolvedValue({
    registration: { id: 'reg-1', status: 'APPROVED' },
    member: { id: 'mem-1', membership_id: 'CLUB-2026-0042' },
  });
});

function mockInitOk(gatewayUrl = 'https://sandbox.sslcommerz.com/gw/1') {
  global.fetch.mockResolvedValueOnce({
    ok: true,
    status: 200,
    json: async () => ({ status: 'SUCCESS', GatewayPageURL: gatewayUrl, sessionkey: 's1' }),
  });
}

function mockValidateOk(overrides = {}) {
  global.fetch.mockResolvedValueOnce({
    ok: true,
    status: 200,
    json: async () => ({
      status: 'VALID',
      tran_id: 'REG-REG1-1',
      amount: '200.00',
      currency: 'BDT',
      bank_tran_id: 'BANK999',
      card_type: 'BKASH-BKASH',
      ...overrides,
    }),
  });
}

describe('sslcInitiate (amounts are server-side only)', () => {
  test('creates a payment row and returns the gateway URL', async () => {
    db.query
      .mockResolvedValueOnce({ rowCount: 1, rows: [REG] }) // registration lookup
      .mockResolvedValueOnce({ rowCount: 0, rows: [] }) // no fresh INITIATED
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{
          id: 'pay-1', provider: 'sslcommerz', status: 'INITIATED', amount: '200.00',
          currency: 'BDT', merchant_invoice_no: 'REG-REG1-1', trx_id: null,
          gateway_url: 'https://sandbox.sslcommerz.com/gw/1', created_at: 'now',
        }],
      });
    mockInitOk();

    const out = await service.sslcInitiate('reg-1');
    expect(out.status).toBe('INITIATED');
    expect(out.provider).toBe('sslcommerz');
    expect(out.gatewayUrl).toBe('https://sandbox.sslcommerz.com/gw/1');
    expect(out.amount).toBe('200.00');
    // Amount/tran_id built server-side — client only picks the registration.
    const initBody = global.fetch.mock.calls[0][1].body;
    const params = new URLSearchParams(initBody);
    expect(params.get('total_amount')).toBe('200.00');
    expect(params.get('currency')).toBe('BDT');
    expect(params.get('tran_id')).toBeTruthy();
    expect(audit.record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: 'payment.initiated' })
    );
  });

  test('reuses a fresh INITIATED sslcommerz payment instead of double-charging', async () => {
    const existing = {
      id: 'pay-0', provider: 'sslcommerz', status: 'INITIATED', amount: '200.00',
      currency: 'BDT', merchant_invoice_no: 'X', trx_id: null,
      gateway_url: 'https://sandbox.sslcommerz.com/gw/0', created_at: 'now',
    };
    db.query
      .mockResolvedValueOnce({ rowCount: 1, rows: [REG] })
      .mockResolvedValueOnce({ rowCount: 1, rows: [existing] });
    const out = await service.sslcInitiate('reg-1');
    expect(out.id).toBe('pay-0');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test('404 unknown registration, 409 already paid / rejected, 400 on init failure', async () => {
    db.query.mockResolvedValueOnce({ rowCount: 0, rows: [] });
    await expect(service.sslcInitiate('nope')).rejects.toMatchObject({ statusCode: 404 });

    jest.resetAllMocks();
    audit.record.mockResolvedValue();
    db.query.mockResolvedValueOnce({ rowCount: 1, rows: [{ ...REG, payment_status: 'PAID' }] });
    await expect(service.sslcInitiate('reg-1')).rejects.toMatchObject({ statusCode: 409 });

    jest.resetAllMocks();
    audit.record.mockResolvedValue();
    db.query.mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ ...REG, status: 'REJECTED', payment_status: 'UNPAID' }],
    });
    await expect(service.sslcInitiate('reg-1')).rejects.toMatchObject({ statusCode: 409 });
    expect(global.fetch).not.toHaveBeenCalled();

    jest.resetAllMocks();
    audit.record.mockResolvedValue();
    db.query
      .mockResolvedValueOnce({ rowCount: 1, rows: [REG] })
      .mockResolvedValueOnce({ rowCount: 0, rows: [] });
    global.fetch.mockResolvedValueOnce({
      ok: true, status: 200, json: async () => ({ status: 'FAILED', failedreason: 'bad tran_id' }),
    });
    await expect(service.sslcInitiate('reg-1')).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe('handleSslcCallback (verify via validation API, never the POST alone)', () => {
  const initiated = {
    id: 'pay-1', registration_id: 'reg-1', provider: 'sslcommerz', status: 'INITIATED',
    amount: '200.00', merchant_invoice_no: 'REG-REG1-1', gateway_url: 'u',
  };

  function mockCompletedRow() {
    return {
      id: 'pay-1', provider: 'sslcommerz', status: 'COMPLETED', amount: '200.00',
      currency: 'BDT', merchant_invoice_no: 'REG-REG1-1', trx_id: 'BANK999',
      bank_tran_id: 'BANK999', gateway_url: 'u', created_at: 'now',
    };
  }

  test('success + VALID validation → COMPLETED, PAID, auto-approve', async () => {
    db.query.mockResolvedValueOnce({ rowCount: 1, rows: [initiated] }); // lookup
    db.withTransaction.mockImplementation(async (fn) => {
      const client = { query: jest.fn().mockResolvedValue({ rows: [{}] }) };
      return fn(client);
    });
    db.query.mockResolvedValueOnce({ rowCount: 1, rows: [{ status: 'PENDING', member_id: null }] });
    db.query.mockResolvedValueOnce({ rows: [mockCompletedRow()] }); // fresh()
    mockValidateOk();

    const out = await service.handleSslcCallback('success', {
      tran_id: 'REG-REG1-1', val_id: 'VAL1', status: 'VALID', amount: '200.00', currency: 'BDT',
    });
    expect(out.payment.status).toBe('COMPLETED');
    expect(out.approved).toBe(true);
    expect(out.member.membership_id).toBe('CLUB-2026-0042');
    expect(registrations.approve).toHaveBeenCalledWith(
      'reg-1',
      null,
      expect.stringMatching(/auto-approved/i)
    );
  });

  test('amount mismatch on validation → FAILED (POST success is not trusted)', async () => {
    db.query
      .mockResolvedValueOnce({ rowCount: 1, rows: [initiated] })
      .mockResolvedValueOnce({ rowCount: 1, rows: [{}] }) // fail-path UPDATE
      .mockResolvedValueOnce({ rows: [{ ...mockCompletedRow(), status: 'FAILED' }] });
    mockValidateOk({ amount: '1.00' });

    const out = await service.handleSslcCallback('success', {
      tran_id: 'REG-REG1-1', val_id: 'VAL1', status: 'VALID', amount: '1.00', currency: 'BDT',
    });
    expect(out.payment.status).toBe('FAILED');
    expect(out.error).toMatch(/mismatch/);
  });

  test('fail/cancel settle without validation call; unknown tran_id 404s; replay idempotent', async () => {
    db.query
      .mockResolvedValueOnce({ rowCount: 1, rows: [initiated] })
      .mockResolvedValueOnce({ rowCount: 1, rows: [{}] })
      .mockResolvedValueOnce({ rows: [{ ...mockCompletedRow(), status: 'FAILED' }] });
    const failed = await service.handleSslcCallback('fail', { tran_id: 'REG-REG1-1' });
    expect(failed.payment.status).toBe('FAILED');
    expect(global.fetch).not.toHaveBeenCalled();

    jest.resetAllMocks();
    audit.record.mockResolvedValue();
    db.query
      .mockResolvedValueOnce({ rowCount: 1, rows: [initiated] })
      .mockResolvedValueOnce({ rowCount: 1, rows: [{}] })
      .mockResolvedValueOnce({ rows: [{ ...mockCompletedRow(), status: 'CANCELLED' }] });
    const cancelled = await service.handleSslcCallback('cancel', { tran_id: 'REG-REG1-1' });
    expect(cancelled.payment.status).toBe('CANCELLED');
    expect(global.fetch).not.toHaveBeenCalled();

    jest.resetAllMocks();
    db.query.mockResolvedValueOnce({ rowCount: 0, rows: [] });
    await expect(service.handleSslcCallback('success', { tran_id: 'nope', val_id: 'V' }))
      .rejects.toMatchObject({ statusCode: 404 });

    jest.resetAllMocks();
    db.query.mockResolvedValueOnce({ rowCount: 1, rows: [{ ...initiated, status: 'COMPLETED' }] });
    const replay = await service.handleSslcCallback('success', { tran_id: 'REG-REG1-1', val_id: 'V' });
    expect(replay.payment.status).toBe('COMPLETED');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test('missing tran_id → 400', async () => {
    await expect(service.handleSslcCallback('success', {})).rejects.toMatchObject({ statusCode: 400 });
  });
});
