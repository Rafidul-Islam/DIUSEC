'use strict';

// Full lifecycle integration review tests — real services, in-memory fake PG.
// Covers: Registration → Confirmation Email → Approval → Membership ID →
// Active Member, plus Rejection, Event publish → public board, and a full
// unauthorized-access matrix over every admin operation.

process.env.NODE_ENV = 'test';

jest.mock('../src/config/db', () => ({
  query: jest.fn(),
  withTransaction: jest.fn(),
}));
jest.mock('../src/modules/audit/service', () => ({
  record: jest.fn(),
  list: jest.fn(),
}));
jest.mock('../src/config/mail', () => ({ sendMail: jest.fn() }));

const request = require('supertest');
const createApp = require('../src/app');
const db = require('../src/config/db');
const audit = require('../src/modules/audit/service');
const { sendMail } = require('../src/config/mail');
const { signAccess } = require('../src/utils/jwt');
const registrations = require('../src/modules/registrations/service');
const members = require('../src/modules/members/service');
const events = require('../src/modules/events/service');
const authSvc = require('../src/modules/auth/service');

const app = createApp();
const adminToken = signAccess({ sub: 'admin-1', email: 'boss@example.com', role: 'ADMIN' }, 'admin');
const memberToken = signAccess({ sub: 'member-1', email: 'mem@example.com', role: 'MEMBER' }, 'member');
const YEAR = new Date().getUTCFullYear();

// ---- Minimal fake Postgres: routes the REAL SQL strings services emit ----
function makeStore() {
  return { regs: new Map(), members: new Map(), counters: {}, mails: new Map(), n: 0 };
}
function installFake(store) {
  async function fakeQuery(sql, params = []) {
    const q = sql.replace(/\s+/g, ' ');
    // Idempotency lookup
    if (q.includes('FROM registrations WHERE idempotency_key')) {
      const rows = [...store.regs.values()].filter((r) => r.idempotency_key === params[0]);
      return { rowCount: rows.length, rows };
    }
    // Active-member duplicate guard
    if (q.includes("WHERE status = 'ACTIVE' AND (email")) {
      const rows = [...store.members.values()].filter(
        (m) => m.status === 'ACTIVE' && (m.email === params[0] || m.institutional_id === params[1])
      );
      return { rowCount: rows.length, rows: rows.map((m) => ({ id: m.id })) };
    }
    // Recent-pending guards
    if (q.includes("status = 'PENDING'") && q.includes('INTERVAL')) {
      const rows = [...store.regs.values()].filter(
        (r) =>
          r.status === 'PENDING' &&
          (r.email === params[0] || r.institutional_id === params[1] || r.snapshot?.institutionalId === params[0])
      );
      return { rowCount: rows.length, rows: rows.map((r) => ({ id: r.id })) };
    }
    // Registration INSERT (with or without institutional_id column)
    if (q.startsWith('INSERT INTO registrations')) {
      store.n += 1;
      const withInst = q.includes('institutional_id');
      const row = {
        id: `reg-${store.n}`,
        member_id: null,
        snapshot: params[0],
        email: withInst ? params[1] : params[1],
        institutional_id: withInst ? params[2] : params[0]?.institutionalId || null,
        status: 'PENDING',
        idempotency_key: withInst ? params[3] : params[2],
        reviewed_at: null,
        reviewed_by: null,
        review_note: null,
        created_at: new Date().toISOString(),
      };
      if ([...store.regs.values()].some((r) => r.idempotency_key && r.idempotency_key === row.idempotency_key)) {
        const e = new Error('duplicate idempotency');
        e.code = '23505';
        throw e;
      }
      store.regs.set(row.id, row);
      return { rowCount: 1, rows: [{ ...row }] };
    }
    // Email outbox INSERT
    if (q.startsWith('INSERT INTO email_logs')) {
      store.n += 1;
      const row = {
        id: `mail-${store.n}`,
        to_email: params[0],
        template: params[1],
        registration_id: params[2],
        member_id: params[3],
        status: 'QUEUED',
        attempts: 0,
        last_error: null,
        sent_at: null,
      };
      store.mails.set(row.id, row);
      return { rowCount: 1, rows: [{ ...row }] };
    }
    // Email outbox status flip
    if (q.includes('UPDATE email_logs SET status=')) {
      const row = store.mails.get(params[0]);
      const sent = q.includes("'SENT'");
      Object.assign(row, {
        status: sent ? 'SENT' : 'FAILED',
        attempts: row.attempts + 1,
        sent_at: sent ? new Date().toISOString() : row.sent_at,
        last_error: sent ? null : params[1],
      });
      return { rowCount: 1, rows: [{ ...row }] };
    }
    // Registration SELECT by id (plain, FOR UPDATE, fresh fetch)
    if (q.includes('FROM registrations') && q.includes('WHERE id')) {
      const row = store.regs.get(params[0]);
      if (q.includes('LEFT JOIN admins')) {
        return row
          ? { rowCount: 1, rows: [{ ...row, reviewed_by_email: null }] }
          : { rowCount: 0, rows: [] };
      }
      return row ? { rowCount: 1, rows: [{ ...row }] } : { rowCount: 0, rows: [] };
    }
    // Counter upsert / lock / bump
    if (q.includes('INSERT INTO membership_counters')) {
      if (!(YEAR in store.counters)) store.counters[YEAR] = 0;
      return { rowCount: 0, rows: [] };
    }
    if (q.includes('FROM membership_counters')) {
      return { rowCount: 1, rows: [{ last_seq: store.counters[YEAR] ?? 0 }] };
    }
    if (q.includes('UPDATE membership_counters')) {
      store.counters[YEAR] = params[0];
      return { rowCount: 1, rows: [] };
    }
    // Members INSERT (UNIQUE backstops enforced like Postgres)
    if (q.startsWith('INSERT INTO members')) {
      const [membership_id, name, email, phone, address, department, institutional_id, profile] = params;
      for (const m of store.members.values()) {
        if (m.membership_id === membership_id) {
          const e = new Error('dup membership_id');
          e.code = '23505';
          e.constraint = 'members_membership_id_key';
          e.detail = `Key (membership_id)=(${membership_id}) already exists.`;
          throw e;
        }
        if (m.email === email) {
          const e = new Error('dup email');
          e.code = '23505';
          e.constraint = 'members_email_key';
          throw e;
        }
      }
      store.n += 1;
      const row = {
        id: `mem-${store.n}`,
        membership_id,
        name,
        email,
        phone,
        address,
        department,
        institutional_id,
        profile,
        status: 'ACTIVE',
        password_hash: null,
      };
      store.members.set(row.id, row);
      return { rowCount: 1, rows: [{ ...row }] };
    }
    // Members SELECT by id / ACTIVE dup scan
    if (q.includes('FROM members') && q.includes('WHERE id')) {
      const row = store.members.get(params[0]);
      return row ? { rowCount: 1, rows: [{ ...row }] } : { rowCount: 0, rows: [] };
    }
    if (q.includes('SELECT id, membership_id FROM members')) {
      const rows = [...store.members.values()].filter(
        (m) => m.status === 'ACTIVE' && (m.email === params[0] || m.institutional_id === params[1])
      );
      return { rowCount: rows.length, rows };
    }
    // Members UPDATE (linked activation / password / status shared shape)
    if (q.startsWith('UPDATE members SET')) {
      const id = params[params.length - 1];
      const row = store.members.get(id);
      if (!row) return { rowCount: 0, rows: [] };
      if (q.includes('password_hash = $1')) row.password_hash = params[0];
      else if (q.includes('membership_id = $1, status = $2')) {
        row.membership_id = params[0];
        row.status = params[1];
      } else {
        // linked-activation full update: membership_id,name,email,phone,address,dept,inst,profile
        const [mid, name, email, phone, address, dept, inst, prof] = params;
        Object.assign(row, {
          membership_id: mid,
          name,
          email,
          phone,
          address,
          department: dept,
          institutional_id: inst,
          profile: prof,
          status: 'ACTIVE',
          deleted_at: null,
        });
      }
      return { rowCount: 1, rows: [{ ...row }] };
    }
    // Members SELECT by email (login / set-password)
    if (q.includes('FROM members WHERE email')) {
      const row = [...store.members.values()].find((m) => m.email === params[0]);
      return row ? { rowCount: 1, rows: [{ ...row }] } : { rowCount: 0, rows: [] };
    }
    // Registration status flips
    if (q.includes("SET status='APPROVED'")) {
      const row = store.regs.get(params[0]);
      Object.assign(row, { status: 'APPROVED', reviewed_at: new Date().toISOString(), reviewed_by: params[1], review_note: params[2], member_id: params[3] });
      return { rowCount: 1, rows: [{ ...row }] };
    }
    if (q.includes("SET status='REJECTED'")) {
      const row = store.regs.get(params[0]);
      Object.assign(row, { status: 'REJECTED', reviewed_at: new Date().toISOString(), reviewed_by: params[1], review_note: params[2] });
      return { rowCount: 1, rows: [{ ...row }] };
    }
    // Events
    if (q.startsWith('INSERT INTO events')) {
      store.n += 1;
      const [title, description, banner_url, event_date, start_time, end_time, location, registration_info, status] = params;
      const row = {
        id: `evt-${store.n}`,
        title,
        description,
        banner_url,
        event_date,
        start_time,
        end_time,
        location,
        registration_info,
        status,
        published_at: status === 'PUBLISHED' ? new Date().toISOString() : null,
        created_by: params[9],
        updated_by: params[9],
        created_at: new Date().toISOString(),
      };
      store.events = store.events || new Map();
      store.events.set(row.id, row);
      return { rowCount: 1, rows: [{ ...row }] };
    }
    if (q.includes('FROM events WHERE id')) {
      const row = (store.events || new Map()).get(params[0]);
      if (!row) return { rowCount: 0, rows: [] };
      if (q.includes("status = 'PUBLISHED'") && row.status !== 'PUBLISHED') return { rowCount: 0, rows: [] };
      return { rowCount: 1, rows: [{ ...row }] };
    }
    if (q.includes('UPDATE events SET')) {
      if (q.includes("status='ARCHIVED', deleted_at")) {
        const row = (store.events || new Map()).get(params[0]);
        Object.assign(row, { status: 'ARCHIVED', deleted_at: new Date().toISOString() });
        return { rowCount: 1, rows: [{ ...row }] };
      }
      const id = params[9];
      const row = (store.events || new Map()).get(id);
      if (!row) return { rowCount: 0, rows: [] };
      // adminUpdate merged positional shape
      const [title, description, banner_url, event_date, start_time, end_time, location, registration_info, status] = params;
      Object.assign(row, { title, description, banner_url, event_date, start_time, end_time, location, registration_info, status });
      if (status === 'PUBLISHED' && !row.published_at) row.published_at = new Date().toISOString();
      return { rowCount: 1, rows: [{ ...row }] };
    }
    if (q.includes('FROM events') && q.includes('COUNT')) {
      const onlyPublished = q.includes("status = 'PUBLISHED'");
      let rows = [...(store.events || new Map()).values()];
      if (onlyPublished) rows = rows.filter((e) => e.status === 'PUBLISHED');
      return { rows: [{ total: rows.length }] };
    }
    if (q.includes('FROM events') && q.includes('LIMIT')) {
      const onlyPublished = q.includes("status = 'PUBLISHED'");
      let rows = [...(store.events || new Map()).values()];
      if (onlyPublished) rows = rows.filter((e) => e.status === 'PUBLISHED');
      if (q.includes('COUNT')) return { rows: [{ total: rows.length }] };
      const limit = params[params.length - 2];
      const offset = params[params.length - 1];
      return { rows: rows.slice(offset, offset + limit), rowCount: rows.length };
    }
    throw new Error(`fakeQuery: unhandled SQL: ${sql.slice(0, 120)}`);
  }
  db.query.mockImplementation(fakeQuery);
  db.withTransaction.mockImplementation(async (fn) => fn({ query: fakeQuery }));
}

const applicant = {
  name: 'Lifecycle User',
  email: 'lifecycle@example.com',
  phone: '+8801712345678',
  address: 'Dhaka',
  department: 'CSE',
  institutionalId: 'LC-001',
  profile: {},
};

beforeEach(() => {
  jest.resetAllMocks();
  audit.record.mockResolvedValue();
  sendMail.mockResolvedValue({ sent: true });
});

describe('lifecycle: Registration → Email → Approval → Membership ID → Active Member', () => {
  test('full happy path with auditable, unique, stable artefacts', async () => {
    const store = makeStore();
    installFake(store);

    // 1. Public registration → PENDING + confirmation email queued AND sent.
    const { registration, duplicate } = await registrations.create({ ...applicant }, 'life-key-1');
    expect(duplicate).toBe(false);
    expect(registration.status).toBe('PENDING');
    expect(registration.member_id).toBeNull();
    const confirmMail = [...store.mails.values()].find((m) => m.template === 'registration_received');
    expect(confirmMail).toBeDefined();
    expect(confirmMail.status).toBe('SENT');
    expect(sendMail).toHaveBeenCalled();
    const confirmBody = sendMail.mock.calls[0][0];
    expect(confirmBody.to).toBe('lifecycle@example.com');
    expect(confirmBody.subject).toMatch(/pending review/i);
    expect(confirmBody.text).toContain(registration.id);
    expect(confirmBody.text).not.toMatch(/membership is active/i);

    // 2. Admin approves → ACTIVE member + unique ID, registration APPROVED.
    const out = await registrations.approve(registration.id, 'admin-1', 'verified');
    expect(out.registration.status).toBe('APPROVED');
    expect(out.registration.reviewed_by).toBe('admin-1');
    expect(out.member.status).toBe('ACTIVE');
    expect(out.member.membership_id).toMatch(/^CLUB-\d{4}-\d{4,}$/);
    const approvalMail = [...store.mails.values()].find((m) => m.template === 'membership_approved');
    expect(approvalMail.status).toBe('SENT');
    const approvalBody = sendMail.mock.calls[sendMail.mock.calls.length - 1][0];
    expect(approvalBody.text).toContain(out.member.membership_id);

    // 3. Audit trail covers the approval.
    expect(audit.record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        action: 'registration.approve',
        entity: 'registration',
        entityId: registration.id,
        oldStatus: 'PENDING',
        newStatus: 'APPROVED',
      })
    );

    // 4. Member can set a password and log in (ACTIVE identity works).
    await authSvc.memberSetPassword({
      email: 'lifecycle@example.com',
      institutionalId: 'LC-001',
      newPassword: 'StrongPass123!',
    });
    const login = await authSvc.memberLogin({ email: 'lifecycle@example.com', password: 'StrongPass123!' });
    expect(login.member.membership_id).toBe(out.member.membership_id);
    expect(login.accessToken).toBeDefined();
    expect(login.member.password_hash).toBeUndefined();

    // 5. Second approval attempt → 409, no duplicate member minted.
    const memberCount = store.members.size;
    await expect(registrations.approve(registration.id, 'admin-1')).rejects.toMatchObject({ statusCode: 409 });
    expect(store.members.size).toBe(memberCount);
  });

  test('email failure still persists the PENDING registration (retryable)', async () => {
    const store = makeStore();
    installFake(store);
    sendMail.mockResolvedValueOnce({ sent: false, error: 'SMTP down' });

    const { registration } = await registrations.create({ ...applicant, email: 'failmail@example.com', institutionalId: 'LC-9' }, 'life-key-f');
    expect(registration.status).toBe('PENDING');
    expect(store.regs.get(registration.id)).toBeDefined();
    const log = [...store.mails.values()].find((m) => m.template === 'registration_received');
    expect(log.status).toBe('FAILED');
    expect(log.attempts).toBe(1);
  });
});

describe('lifecycle: Registration → Rejection (no member, no ID)', () => {
  test('reject flips status, preserves record, mints nothing', async () => {
    const store = makeStore();
    installFake(store);
    const { registration } = await registrations.create({ ...applicant }, 'life-key-r');
    const countersBefore = { ...store.counters };

    const out = await registrations.reject(registration.id, 'admin-1', 'incomplete documents');
    expect(out.registration.status).toBe('REJECTED');
    expect(store.members.size).toBe(0);
    expect(store.counters).toEqual(countersBefore);
    expect(store.regs.get(registration.id).status).toBe('REJECTED');
    const mail = [...store.mails.values()].find((m) => m.template === 'membership_rejected');
    expect(mail).toBeDefined();
    expect(audit.record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: 'registration.reject', oldStatus: 'PENDING', newStatus: 'REJECTED' })
    );
  });
});

describe('lifecycle: Admin → Event → Publish → Public board (and edits reflect)', () => {
  test('draft invisible → published visible → edit reflected → archive hides', async () => {
    const store = makeStore();
    installFake(store);

    const draft = await events.adminCreate(
      { title: 'Orientation 2026', description: 'Welcome!', eventDate: '2026-11-01', status: 'DRAFT' },
      'admin-1'
    );
    expect(draft.status).toBe('DRAFT');
    await expect(events.publicGet(draft.id)).rejects.toMatchObject({ statusCode: 404 });
    expect((await events.publicList({ page: 1, limit: 10 })).rows).toHaveLength(0);

    const published = await events.adminUpdate(draft.id, { status: 'PUBLISHED' }, 'admin-1');
    expect(published.status).toBe('PUBLISHED');
    expect(published.published_at).toBeTruthy();
    const board = await events.publicList({ page: 1, limit: 10 });
    expect(board.rows.map((e) => e.id)).toContain(draft.id);
    expect(await events.publicGet(draft.id)).toBeTruthy();

    const edited = await events.adminUpdate(draft.id, { title: 'Orientation 2026 (Updated)' }, 'admin-1');
    expect(edited.title).toBe('Orientation 2026 (Updated)');
    expect((await events.publicGet(draft.id)).title).toBe('Orientation 2026 (Updated)');

    await events.adminUpdate(draft.id, { status: 'ARCHIVED' }, 'admin-1');
    await expect(events.publicGet(draft.id)).rejects.toMatchObject({ statusCode: 404 });
    expect((await events.publicList({ page: 1, limit: 10 })).rows).toHaveLength(0);
  });
});

describe('unauthorized access matrix: every admin operation', () => {  const cases = [
    ['get', '/api/admin/dashboard/stats'],
    ['get', '/api/admin/registrations'],
    ['get', '/api/admin/registrations/some-id'],
    ['patch', '/api/admin/registrations/some-id/approve'],
    ['patch', '/api/admin/registrations/some-id/reject'],
    ['get', '/api/admin/members'],
    ['get', '/api/admin/members/some-id'],
    ['patch', '/api/admin/members/some-id'],
    ['patch', '/api/admin/members/some-id/status'],
    ['get', '/api/admin/events'],
    ['post', '/api/admin/events'],
    ['patch', '/api/admin/events/some-id'],
    ['delete', '/api/admin/events/some-id'],
    ['get', '/api/admin/email-logs'],
    ['post', '/api/admin/email-logs/some-id/retry'],
    ['get', '/api/admin/audit-logs'],
  ];
  test.each(cases)('%s %s without token → 401', async (method, url) => {
    const res = await request(app)[method](url).send({});
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });
  test.each(cases)('%s %s with member token → 401/403', async (method, url) => {
    const res = await request(app)[method](url).set('Authorization', `Bearer ${memberToken}`).send({});
    expect([401, 403]).toContain(res.status);
    expect(res.body.success).toBe(false);
  });
});
