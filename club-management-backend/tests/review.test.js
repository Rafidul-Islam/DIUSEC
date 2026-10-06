'use strict';

// Review hardening: malformed UUIDs map to 404 (never 500), and email-log
// listing validates its query (bad status/limit → 422, not pg errors).
process.env.NODE_ENV = 'test';

const request = require('supertest');
const createApp = require('../src/app');
const { errorHandler } = require('../src/middleware/errorHandler');
const { signAccess } = require('../src/utils/jwt');

const app = createApp();
const adminToken = signAccess({ sub: 'admin-1', email: 'boss@example.com', role: 'ADMIN' }, 'admin');

function fakeRes() {
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  return res;
}

describe('review hardening', () => {
  test('pg 22P02 (malformed UUID) → 404 NOT_FOUND envelope', () => {
    const res = fakeRes();
    errorHandler({ code: '22P02', message: 'invalid input syntax for type uuid' }, {}, res, () => {});
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({
      success: false,
      error: { code: 'NOT_FOUND', message: 'Not found' },
    });
  });

  test('unknown 500s → INTERNAL_ERROR without driver codes', () => {
    const res = fakeRes();
    errorHandler({ code: '28000', message: 'Ident auth failed' }, {}, res, () => {});
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json.mock.calls[0][0].error.code).toBe('INTERNAL_ERROR');
  });

  test('email-log listing rejects bad status and negative limit with 422', async () => {
    const badStatus = await request(app)
      .get('/api/admin/email-logs?status=BOGUS')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(badStatus.status).toBe(422);
    const badLimit = await request(app)
      .get('/api/admin/email-logs?limit=-5')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(badLimit.status).toBe(422);
  });
});
