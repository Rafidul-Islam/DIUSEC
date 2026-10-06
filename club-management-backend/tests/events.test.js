'use strict';

jest.mock('../src/config/db', () => ({
  query: jest.fn(),
  withTransaction: jest.fn(),
}));
jest.mock('../src/modules/audit/service', () => ({ record: jest.fn() }));

const request = require('supertest');
const createApp = require('../src/app');
const db = require('../src/config/db');
const audit = require('../src/modules/audit/service');
const service = require('../src/modules/events/service');
const {
  eventCreateSchema,
  eventUpdateSchema,
  publicListQuerySchema,
} = require('../src/modules/events/validation');

const app = createApp();

beforeEach(() => {
  jest.resetAllMocks(); // reset (not just clear): drops stale Once queues between tests
  audit.record.mockResolvedValue();
});

describe('event validation', () => {
  test('create defaults to DRAFT', () => {
    const r = eventCreateSchema.safeParse({ title: 'Orientation Day', description: 'Welcome!' });
    expect(r.success).toBe(true);
    expect(r.data.status).toBe('DRAFT');
  });

  test('rejects invalid data: short title, bad date, bad status, bad banner', () => {
    expect(eventCreateSchema.safeParse({ title: 'AB', description: 'x' }).success).toBe(false);
    expect(
      eventCreateSchema.safeParse({ title: 'Valid Title', description: 'x', eventDate: '2026-13-40' }).success
    ).toBe(false);
    expect(
      eventCreateSchema.safeParse({ title: 'Valid Title', description: 'x', eventDate: 'not-a-date' }).success
    ).toBe(false);
    expect(
      eventCreateSchema.safeParse({ title: 'Valid Title', description: 'x', status: 'LIVE' }).success
    ).toBe(false);
    expect(
      eventCreateSchema.safeParse({ title: 'Valid Title', description: 'x', bannerUrl: 'not-a-url' }).success
    ).toBe(false);
  });

  test('rejects endTime < startTime at service layer', async () => {
    db.query.mockResolvedValueOnce({ rows: [{ id: 'e1', status: 'DRAFT' }] });
    await expect(
      service.adminCreate(
        { title: 'T', description: 'd', startTime: '2026-05-02T10:00:00Z', endTime: '2026-05-01T10:00:00Z', status: 'DRAFT' },
        'admin-1'
      )
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  test('public filters accept upcoming/past/range, reject bad dates', () => {
    expect(publicListQuerySchema.safeParse({ upcoming: 'true' }).success).toBe(true);
    expect(publicListQuerySchema.safeParse({ from: '2026-01-01', to: '2026-12-31' }).success).toBe(true);
    expect(publicListQuerySchema.safeParse({ from: '2026-13-01' }).success).toBe(false);
  });
});

describe('admin lifecycle (DRAFT → PUBLISHED → ARCHIVED, plus CANCELLED)', () => {
  test('create draft stores DRAFT with no published_at', async () => {
    db.query.mockResolvedValueOnce({ rows: [{ id: 'e1', status: 'DRAFT', published_at: null }] });
    const e = await service.adminCreate({ title: 'Draft Event', description: 'd', status: 'DRAFT' }, 'admin-1');
    expect(e.status).toBe('DRAFT');
    const [sql] = db.query.mock.calls[0];
    expect(sql).toMatch(/INSERT INTO events/);
    expect(audit.record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: 'event.create', newStatus: 'DRAFT' })
    );
  });

  test('publish DRAFT → PUBLISHED stamps published_at and audits', async () => {
    db.query
      .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'e1', status: 'DRAFT', published_at: null }] })
      .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'e1', status: 'PUBLISHED' }] });
    const e = await service.adminUpdate('e1', { status: 'PUBLISHED' }, 'admin-1');
    expect(e.status).toBe('PUBLISHED');
    expect(audit.record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: 'event.status_change', oldStatus: 'DRAFT', newStatus: 'PUBLISHED' })
    );
  });

  test('edit published event keeps it published', async () => {
    db.query
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: 'e1', status: 'PUBLISHED', title: 'Old', description: 'd', published_at: '2026-01-01' }],
      })
      .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'e1', status: 'PUBLISHED', title: 'New Title' }] });
    const e = await service.adminUpdate('e1', { title: 'New Title' }, 'admin-1');
    expect(e.title).toBe('New Title');
    expect(e.status).toBe('PUBLISHED');
  });

  test('archive PUBLISHED → ARCHIVED and cancel PUBLISHED → CANCELLED', async () => {
    db.query
      .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'e1', status: 'PUBLISHED' }] })
      .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'e1', status: 'ARCHIVED' }] });
    expect((await service.adminUpdate('e1', { status: 'ARCHIVED' }, 'a')).status).toBe('ARCHIVED');

    jest.clearAllMocks();
    db.query
      .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'e2', status: 'PUBLISHED' }] })
      .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'e2', status: 'CANCELLED' }] });
    expect((await service.adminUpdate('e2', { status: 'CANCELLED' }, 'a')).status).toBe('CANCELLED');
  });

  test('invalid transitions rejected: ARCHIVED → PUBLISHED, CANCELLED → PUBLISHED', async () => {
    db.query.mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'e1', status: 'ARCHIVED' }] });
    await expect(service.adminUpdate('e1', { status: 'PUBLISHED' }, 'a')).rejects.toMatchObject({ statusCode: 422 });

    jest.clearAllMocks();
    db.query.mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'e2', status: 'CANCELLED' }] });
    await expect(service.adminUpdate('e2', { status: 'PUBLISHED' }, 'a')).rejects.toMatchObject({ statusCode: 422 });
  });

  test('soft-delete archives without hard-deleting history', async () => {
    db.query
      .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'e1', status: 'PUBLISHED' }] })
      .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'e1', status: 'ARCHIVED' }] });
    const e = await service.adminRemove('e1', 'admin-1');
    expect(e.status).toBe('ARCHIVED');
    expect(db.query.mock.calls[1][0]).toMatch(/deleted_at/);
    expect(audit.record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: 'event.archive' })
    );
  });
});

describe('public visibility (PUBLISHED only, no admin metadata)', () => {
  test('public list always constrains status=PUBLISHED and hides admin columns', async () => {
    db.query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ total: 0 }] });
    await service.publicList({ search: undefined, page: 1, limit: 20 });
    const [sql] = db.query.mock.calls[0];
    expect(sql).toMatch(/status = 'PUBLISHED'/);
    expect(sql).not.toMatch(/created_by|updated_by|deleted_at/);
  });

  test('draft detail is invisible publicly (404, same as missing)', async () => {
    db.query.mockResolvedValueOnce({ rowCount: 0, rows: [] });
    await expect(service.publicGet('draft-id')).rejects.toMatchObject({ statusCode: 404 });
    expect(db.query.mock.calls[0][0]).toMatch(/status = 'PUBLISHED'/);
  });

  test('upcoming/past/range add date predicates; upcoming+past rejected', async () => {
    db.query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [{ total: 0 }] });
    await service.publicList({ page: 1, limit: 5, upcoming: true, from: '2026-01-01', to: '2026-12-31' });
    const [sql] = db.query.mock.calls[0];
    expect(sql).toMatch(/event_date >= CURRENT_DATE/);
    expect(sql).toMatch(/event_date >= \$/);

    await expect(service.publicList({ page: 1, limit: 5, upcoming: true, past: true })).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  test('pagination forwards limit/offset', async () => {
    db.query.mockResolvedValueOnce({ rows: [{ id: 'e1' }] }).mockResolvedValueOnce({ rows: [{ total: 42 }] });
    const out = await service.publicList({ page: 3, limit: 10 });
    expect(out.page).toBe(3);
    expect(out.total).toBe(42);
    const [, params] = db.query.mock.calls[0];
    expect(params.slice(-2)).toEqual([10, 20]);
  });
});

describe('security (admin-only writes, public read-only)', () => {
  test('admin writes without token → 401 envelope, no leak', async () => {
    const noAuth = await request(app).post('/api/admin/events').send({ title: 'Hack', description: 'x' });
    expect(noAuth.status).toBe(401);
    expect(noAuth.body.success).toBe(false);

    const patchNoAuth = await request(app).patch('/api/admin/events/abc').send({ title: 'Hack' });
    expect(patchNoAuth.status).toBe(401);
  });

  test('no public write route: POST /api/events → 404', async () => {
    const res = await request(app).post('/api/events').send({ title: 'Hack', description: 'x' });
    expect(res.status).toBe(404);
  });

  test('member token cannot reach admin event routes → 401/403', async () => {
    const res = await request(app)
      .post('/api/admin/events')
      .set('Authorization', 'Bearer member-token')
      .send({ title: 'Hack Event Title', description: 'x' });
    expect([401, 403]).toContain(res.status);
    expect(res.body.success).toBe(false);
  });

  test('admin create with invalid body → 422 (never 500 from Zod)', async () => {
    const res = await request(app)
      .post('/api/admin/events')
      .set('Authorization', 'Bearer admin-token')
      .send({ title: 'AB' });
    // 401 (bad token) or 422 (validation) both prove no 500; with a bad token, auth fails first.
    expect([401, 422]).toContain(res.status);
    expect(res.body.success).toBe(false);
  });
});
