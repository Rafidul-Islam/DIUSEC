'use strict';

// Admin dashboard backend support: authn/z, delegation (no duplicated domain
// logic), member update allowlist, stats shape, pagination/filtering, audit.
// DB + mail-adjacent collaborators are mocked; JWTs are real (trusted role
// comes from the token, never from a frontend "role" field).

jest.mock('../src/config/db', () => ({
  query: jest.fn(),
  withTransaction: jest.fn(),
}));
jest.mock('../src/modules/audit/service', () => ({ record: jest.fn(), list: jest.fn() }));
jest.mock('../src/modules/email/service', () => ({
  queueEmail: jest.fn(),
  attemptSend: jest.fn(),
  retryFailed: jest.fn(),
}));

process.env.NODE_ENV = 'test';

const request = require('supertest');
const createApp = require('../src/app');
const db = require('../src/config/db');
const audit = require('../src/modules/audit/service');
const { signAccess } = require('../src/utils/jwt');
const registrations = require('../src/modules/registrations/service');
const members = require('../src/modules/members/service');
const events = require('../src/modules/events/service');
const adminService = require('../src/modules/admin/service');

const app = createApp();
const adminToken = signAccess({ sub: 'admin-1', email: 'boss@example.com', role: 'ADMIN' }, 'admin');
const superToken = signAccess({ sub: 'super-1', email: 'root@example.com', role: 'SUPER_ADMIN' }, 'admin');
const memberToken = signAccess({ sub: 'member-1', email: 'mem@example.com', role: 'MEMBER' }, 'member');
const auth = (t) => ({ Authorization: `Bearer ${t}` });

beforeEach(() => {
  jest.resetAllMocks(); // drops stale Once queues between tests
  audit.record.mockResolvedValue();
});

describe('admin authentication (role from trusted JWT, never frontend)', () => {
  test('unauthenticated access to every dashboard group → 401 envelope', async () => {
    const urls = [
      ['get', '/api/admin/dashboard/stats'],
      ['get', '/api/admin/registrations'],
      ['get', '/api/admin/members'],
      ['patch', '/api/admin/members/some-id'],
      ['delete', '/api/admin/members/some-id'],
      ['get', '/api/admin/events'],
      ['get', '/api/admin/audit-logs'],
    ];
    for (const [method, url] of urls) {
      const res = await request(app)[method](url);
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    }
    const write = await request(app)
      .patch('/api/admin/registrations/some-id/approve')
      .send({ note: 'ok' });
    expect(write.status).toBe(401);
  });

  test('member token cannot reach admin APIs even claiming role=admin in body', async () => {
    const res = await request(app)
      .patch('/api/admin/members/some-id/status')
      .set(auth(memberToken))
      .send({ status: 'SUSPENDED', role: 'admin' });
    expect([401, 403]).toContain(res.status);
    expect(res.body.success).toBe(false);
  });
});

describe('dashboard statistics (live DB rollups, backward compatible)', () => {
  test('stats shape: by-status maps plus totals and upcomingEvents', async () => {
    db.query
      .mockResolvedValueOnce({ rows: [{ status: 'ACTIVE', n: 7 }, { status: 'SUSPENDED', n: 2 }] })
      .mockResolvedValueOnce({ rows: [{ status: 'PENDING', n: 3 }] })
      .mockResolvedValueOnce({ rows: [{ status: 'PUBLISHED', n: 4 }] })
      .mockResolvedValueOnce({ rows: [{ status: 'SENT', n: 9 }] })
      .mockResolvedValueOnce({ rows: [{ n: 2 }] });
    const stats = await adminService.dashboardStats();
    expect(stats.members).toEqual({ ACTIVE: 7, SUSPENDED: 2 });
    expect(stats.registrations).toEqual({ PENDING: 3 });
    expect(stats.totals).toEqual({ members: 9, registrations: 3, events: 4 });
    expect(stats.upcomingEvents).toBe(2);
  });

  test('GET /api/admin/dashboard/stats as admin → 200 with rollups', async () => {
    db.query
      .mockResolvedValueOnce({ rows: [{ status: 'ACTIVE', n: 1 }] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ n: 0 }] });
    const res = await request(app).get('/api/admin/dashboard/stats').set(auth(adminToken));
    expect(res.status).toBe(200);
    expect(res.body.data.totals.members).toBe(1);
    expect(res.body.data).toHaveProperty('upcomingEvents');
  });
});

describe('registration management (delegates to existing service)', () => {
  test('approve delegates to registrations.approve with token admin id + note', async () => {
    const spy = jest
      .spyOn(registrations, 'approve')
      .mockResolvedValue({ registration: { id: 'r1', status: 'APPROVED' }, member: { membership_id: 'CLUB-1' } });
    const res = await request(app)
      .patch('/api/admin/registrations/r1/approve')
      .set(auth(adminToken))
      .send({ note: 'looks good' });
    expect(res.status).toBe(200);
    expect(spy).toHaveBeenCalledWith('r1', 'admin-1', 'looks good');
    spy.mockRestore();
  });

  test('reject delegates to registrations.reject (creates no member there)', async () => {
    const spy = jest
      .spyOn(registrations, 'reject')
      .mockResolvedValue({ registration: { id: 'r1', status: 'REJECTED' } });
    const res = await request(app)
      .patch('/api/admin/registrations/r1/reject')
      .set(auth(adminToken))
      .send({});
    expect(res.status).toBe(200);
    expect(spy).toHaveBeenCalledWith('r1', 'admin-1', undefined);
    spy.mockRestore();
  });

  test('list supports status filter + search + pagination; invalid enums → 422', async () => {
    db.query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [{ total: 0 }] });
    const res = await request(app)
      .get('/api/admin/registrations?status=PENDING&search=jane&page=2&limit=5')
      .set(auth(adminToken));
    expect(res.status).toBe(200);
    const [sql, params] = db.query.mock.calls[0];
    expect(sql).toMatch(/r\.status/);
    expect(sql).toMatch(/ILIKE/);
    expect(params.slice(-2)).toEqual([5, 5]);

    const bad = await request(app)
      .get('/api/admin/registrations?status=BOGUS')
      .set(auth(adminToken));
    expect(bad.status).toBe(422);
  });
});

describe('member management (full-field update, audited status, guarded delete)', () => {
  test('PATCH /members/:id passes contact+identity fields, strips status, flags non-super role', async () => {
    const spy = jest.spyOn(members, 'adminUpdate').mockResolvedValue({ id: 'm1', name: 'New' });
    const res = await request(app)
      .patch('/api/admin/members/m1')
      .set(auth(adminToken))
      .send({ name: 'New', email: 'Evil@X.com', institutional_id: 'S-9', membership_id: 'X', status: 'ACTIVE' });
    expect(res.status).toBe(200);
    // status stripped by validation; membership_id forwarded (service enforces SUPER_ADMIN-only)
    expect(spy).toHaveBeenCalledWith(
      'm1',
      { name: 'New', email: 'Evil@X.com', institutional_id: 'S-9', membership_id: 'X' },
      'admin-1',
      { isSuperAdmin: false }
    );
    spy.mockRestore();
  });

  test('membership_id edit: 403 for ADMIN, accepted for SUPER_ADMIN', async () => {
    await expect(
      members.adminUpdate('m1', { membership_id: 'CLUB-2026-0099' }, 'admin-1', { isSuperAdmin: false })
    ).rejects.toMatchObject({ statusCode: 403 });

    db.query
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: 'm1', membership_id: 'CLUB-2026-0001', email: 'a@b.com', institutional_id: 'S-1' }],
      })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: 'm1', membership_id: 'CLUB-2026-0099', email: 'a@b.com', institutional_id: 'S-1' }],
      });
    const out = await members.adminUpdate(
      'm1',
      { membership_id: 'club-2026-0099' },
      'super-1',
      { isSuperAdmin: true }
    );
    expect(out.membership_id).toBe('CLUB-2026-0099');
  });

  test('adminUpdate normalizes email, validates ID format, maps duplicates to 409, audits changes', async () => {
    await expect(
      members.adminUpdate('m1', { membership_id: 'BOGUS' }, 'super-1', { isSuperAdmin: true })
    ).rejects.toMatchObject({ statusCode: 422 });

    db.query
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: 'm1', membership_id: 'CLUB-2026-0001', email: 'old@b.com', institutional_id: 'S-1' }],
      })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: 'm1', membership_id: 'CLUB-2026-0001', email: 'new@b.com', institutional_id: 'S-1' }],
      });
    const out = await members.adminUpdate('m1', { email: '  New@B.com ', password_hash: 'h' }, 'admin-1');
    expect(out.email).toBe('new@b.com');
    const [sql, params] = db.query.mock.calls[1];
    expect(sql).not.toMatch(/password_hash/);
    expect(params).not.toContain('h');
    expect(audit.record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        action: 'member.update',
        entity: 'member',
        entityId: 'm1',
        meta: expect.objectContaining({ fields: expect.arrayContaining(['email']) }),
      })
    );

    jest.resetAllMocks();
    audit.record.mockResolvedValue();
    db.query.mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ id: 'm1', membership_id: 'CLUB-2026-0001', email: 'a@b.com', institutional_id: 'S-1' }],
    });
    const dup = new Error('duplicate key');
    dup.code = '23505';
    db.query.mockRejectedValueOnce(dup);
    await expect(members.adminUpdate('m1', { email: 'taken@b.com' }, 'admin-1')).rejects.toMatchObject({
      statusCode: 409,
    });
  });

  test('adminDelete removes the row, audits a snapshot, 404s when missing', async () => {
    const target = { id: 'm9', membership_id: 'CLUB-2026-0009', name: 'Gone', email: 'g@x.com', status: 'INACTIVE' };
    db.withTransaction.mockImplementation(async (fn) => {
      const client = {
        query: jest
          .fn()
          .mockResolvedValueOnce({ rowCount: 1, rows: [target] })
          .mockResolvedValueOnce({ rowCount: 1, rows: [] }),
      };
      return fn(client);
    });
    const deleted = await members.adminDelete('m9', 'super-1');
    expect(deleted).toEqual({ id: 'm9', membership_id: 'CLUB-2026-0009', name: 'Gone', email: 'g@x.com', status: 'INACTIVE' });
    expect(deleted.password_hash).toBeUndefined();
    expect(audit.record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: 'member.delete', entity: 'member', entityId: 'm9', oldStatus: 'INACTIVE' })
    );

    db.withTransaction.mockImplementation(async (fn) => {
      const client = { query: jest.fn().mockResolvedValue({ rowCount: 0, rows: [] }) };
      return fn(client);
    });
    await expect(members.adminDelete('missing', 'super-1')).rejects.toMatchObject({ statusCode: 404 });
  });

  test('DELETE /members/:id: 403 for ADMIN, delegates for SUPER_ADMIN', async () => {
    const denied = await request(app).delete('/api/admin/members/m1').set(auth(adminToken));
    expect(denied.status).toBe(403);

    const spy = jest.spyOn(members, 'adminDelete').mockResolvedValue({ id: 'm1' });
    const res = await request(app).delete('/api/admin/members/m1').set(auth(superToken));
    expect(res.status).toBe(200);
    expect(spy).toHaveBeenCalledWith('m1', 'super-1');
    spy.mockRestore();
  });

  test('suspend/deactivate/reactivate via status endpoint; bad status → 422', async () => {
    const spy = jest.spyOn(members, 'adminUpdateStatus').mockResolvedValue({ id: 'm1', status: 'SUSPENDED' });
    for (const s of ['SUSPENDED', 'INACTIVE', 'ACTIVE']) {
      const res = await request(app)
        .patch('/api/admin/members/m1/status')
        .set(auth(adminToken))
        .send({ status: s });
      expect(res.status).toBe(200);
    }
    expect(spy).toHaveBeenCalledTimes(3);
    spy.mockRestore();

    const bad = await request(app)
      .patch('/api/admin/members/m1/status')
      .set(auth(adminToken))
      .send({ status: 'GODMODE' });
    expect(bad.status).toBe(422);
  });

  test('member search/filter/pagination passthrough', async () => {
    db.query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [{ total: 0 }] });
    const res = await request(app)
      .get('/api/admin/members?status=ACTIVE&search=CLUB&page=1&limit=10')
      .set(auth(adminToken));
    expect(res.status).toBe(200);
    expect(db.query.mock.calls[0][0]).toMatch(/membership_id ILIKE/);
  });
});

describe('event management (same service as public notice board)', () => {
  test('create/edit/remove delegate to events service; invalid create → 422', async () => {
    const c = jest.spyOn(events, 'adminCreate').mockResolvedValue({ id: 'e1', status: 'DRAFT' });
    const created = await request(app)
      .post('/api/admin/events')
      .set(auth(adminToken))
      .send({ title: 'Orientation Day', description: 'Welcome!' });
    expect(created.status).toBe(201);
    expect(c).toHaveBeenCalled();
    c.mockRestore();

    const u = jest.spyOn(events, 'adminUpdate').mockResolvedValue({ id: 'e1', status: 'PUBLISHED' });
    const updated = await request(app)
      .patch('/api/admin/events/e1')
      .set(auth(adminToken))
      .send({ status: 'PUBLISHED' });
    expect(updated.status).toBe(200);
    expect(u).toHaveBeenCalledWith('e1', expect.objectContaining({ status: 'PUBLISHED' }), 'admin-1');
    u.mockRestore();

    const bad = await request(app)
      .post('/api/admin/events')
      .set(auth(adminToken))
      .send({ title: 'AB' });
    expect(bad.status).toBe(422);

    const d = jest.spyOn(events, 'adminRemove').mockResolvedValue({ id: 'e1', status: 'ARCHIVED' });
    const removed = await request(app).delete('/api/admin/events/e1').set(auth(adminToken));
    expect(removed.status).toBe(200);
    expect(d).toHaveBeenCalledWith('e1', 'admin-1');
    d.mockRestore();
  });
});

describe('audit visibility', () => {
  test('admin can list audit logs with pagination', async () => {
    audit.list.mockResolvedValueOnce({
      rows: [{ id: 'a1', action: 'member.update' }],
      total: 1,
    });
    const res = await request(app).get('/api/admin/audit-logs?limit=10').set(auth(adminToken));
    expect(res.status).toBe(200);
    expect(res.body.data[0].action).toBe('member.update');
  });
});
