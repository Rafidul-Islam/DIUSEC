'use strict';

// The local simulator must mirror the real client's contract closely enough
// for the payment service and its execute verification to run unchanged.

process.env.BKASH_MOCK = 'true';
process.env.PUBLIC_API_URL = process.env.PUBLIC_API_URL || 'http://localhost:3000';
process.env.MEMBERSHIP_FEE_BDT = process.env.MEMBERSHIP_FEE_BDT || '200.00';

const bkash = require('../src/modules/payments/bkash');

beforeEach(() => {
  bkash._resetCache();
});

describe('mock bKash client', () => {
  test('is selected and reports configured/mock', () => {
    expect(bkash.isMock()).toBe(true);
    expect(bkash.isConfigured()).toBe(true);
  });

  test('grant returns a fake token without network access', async () => {
    const r = await bkash.grant();
    expect(r.ok).toBe(true);
    expect(r.data.id_token).toBe('mock-bkash-token');
  });

  test('create returns a local checkout URL and stores payment details', async () => {
    const r = await bkash.createPayment({
      amount: '200.00',
      currency: 'BDT',
      merchantInvoiceNumber: 'REG-TEST-1',
      payerReference: 'payer@example.com',
      callbackURL: 'http://localhost:3000/api/payments/bkash/callback',
    });
    expect(r.ok).toBe(true);
    expect(r.data.paymentID).toMatch(/^MOCKPAY-/);
    expect(r.data.bkashURL).toContain('/api/payments/mock/bkash/checkout?paymentID=');

    const stored = bkash.getMockPayment(r.data.paymentID);
    expect(stored).toMatchObject({
      amount: '200.00',
      currency: 'BDT',
      merchantInvoiceNumber: 'REG-TEST-1',
      payerReference: 'payer@example.com',
    });
  });

  test('execute returns a Completed transaction matching the create details', async () => {
    const created = await bkash.createPayment({
      amount: '200.00',
      merchantInvoiceNumber: 'REG-TEST-2',
      payerReference: 'payer@example.com',
    });
    const executed = await bkash.executePayment(created.data.paymentID);
    expect(executed.ok).toBe(true);
    expect(executed.data).toMatchObject({
      paymentID: created.data.paymentID,
      transactionStatus: 'Completed',
      amount: '200.00',
      currency: 'BDT',
      merchantInvoiceNumber: 'REG-TEST-2',
    });
    expect(executed.data.trxID).toMatch(/^MOCKTRX-/);
  });

  test('execute recovers from a restart using the DB row context', async () => {
    const executed = await bkash.executePayment('MOCKPAY-after-restart', {
      amount: '200.00',
      currency: 'BDT',
      merchantInvoiceNumber: 'REG-TEST-3',
      payerReference: 'payer@example.com',
    });
    expect(executed.ok).toBe(true);
    expect(executed.data.merchantInvoiceNumber).toBe('REG-TEST-3');
    expect(executed.data.amount).toBe('200.00');
    expect(executed.data.paymentID).toBe('MOCKPAY-after-restart');
  });

  test('searchTransaction finds a mock trxID and rejects unknown ones', async () => {
    const created = await bkash.createPayment({
      amount: '200.00',
      merchantInvoiceNumber: 'REG-TEST-4',
      payerReference: 'payer@example.com',
    });
    const executed = await bkash.executePayment(created.data.paymentID);
    const found = await bkash.searchTransaction(executed.data.trxID);
    expect(found.ok).toBe(true);
    expect(found.data.trxID).toBe(executed.data.trxID);

    const missing = await bkash.searchTransaction('MOCKTRX-DOES-NOT-EXIST');
    expect(missing.ok).toBe(false);
    expect(missing.status).toBe(404);
  });

  test('reset clears the in-memory simulator state', async () => {
    const created = await bkash.createPayment({
      amount: '200.00',
      merchantInvoiceNumber: 'REG-TEST-5',
      payerReference: 'payer@example.com',
    });
    expect(bkash.getMockPayment(created.data.paymentID)).not.toBeNull();
    bkash._resetCache();
    expect(bkash.getMockPayment(created.data.paymentID)).toBeNull();
  });
});
