'use strict';

process.env.NODE_ENV = 'test';

const request = require('supertest');
const createApp = require('../src/app');

const app = createApp();

describe('api basics (no DB required)', () => {
  test('GET /health returns ok envelope', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
  });

  test('unknown route returns consistent error envelope', async () => {
    const res = await request(app).get('/api/does-not-exist-xyz');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  test('POST /api/registrations with invalid body returns 422 envelope', async () => {
    const res = await request(app).post('/api/registrations').send({ name: 'x' });
    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
  });

  test('GET /api/events is reachable (DB may be empty/unavailable -> 200 or 500 envelope)', async () => {
    const res = await request(app).get('/api/events');
    expect([200, 500]).toContain(res.status);
    expect(typeof res.body.success).toBe('boolean');
  });

  test('admin routes without token return 401', async () => {
    const res = await request(app).get('/api/admin/members');
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });
});
