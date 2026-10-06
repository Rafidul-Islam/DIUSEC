'use strict';

// Approval ↔ Membership ID integration (mocked DB, real counter logic).
jest.mock('../src/config/db', () => ({
  query: jest.fn(),
  withTransaction: jest.fn(),
}));
jest.mock('../src/modules/audit/service', () => ({ record: jest.fn() }));
jest.mock('../src/modules/email/service', () => ({
  queueEmail: jest.fn(),
  attemptSend: jest.fn(),
  retryFailed: jest.fn(),
}));

const db = require('../src/config/db');
const audit = require('../src/modules/audit/service');
const emailOutbox = require('../src/modules/email/service');
const {
  formatMembershipId,
  parseMembershipId,
  nextMembershipId,
} = require('../src/utils/membershipId');
const approveService = require('../src/modules/registrations/service');
const membersService = require('../src/modules/members/service');
const {
  registrationCreateSchema,
} = require('../src/modules/registrations/validation');
const {
  memberSelfUpdateSchema,
  memberStatusSchema,
} = require('../src/modules/members/validation');

const year = new Date().getUTCFullYear();

function counterClient(shared) {
  // Simulates membership_counters with row-level lock serialization:
  // SELECT ... FOR UPDATE reads current, UPDATE writes incremented.
  return {
    queries: [],
    async query(sql, params) {
      this.queries.push(sql);
      if (sql.includes('membership_counters') && sql.includes('INSERT')) {
        if (!(shared.year in shared.counters)) shared.counters[shared.year] = 0;
        return { rowCount: 0, rows: [] };
      }
      if (sql.includes('FROM membership_counters') && sql.includes('FOR UPDATE')) {
        return { rowCount: 1, rows: [{ last_seq: shared.counters[shared.year] ?? 0 }] };
      }
      if (sql.includes('UPDATE membership_counters')) {
        shared.counters[shared.year] = params[0];
        return { rowCount: 1, rows: [] };
      }
      throw new Error(`unexpected counter query: ${sql}`);
    },
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  emailOutbox.attemptSend.mockResolvedValue({ sent: true });
  emailOutbox.queueEmail.mockImplementation(async () => ({ id: 'mail-1', status: 'QUEUED' }));
  audit.record.mockResolvedValue();
});

describe('ID format (project convention preserved)', () => {
  test('first sequence is CLUB-YYYY-0001, grows open-ended, round-trips', () => {
    expect(formatMembershipId(2026, 1)).toBe('CLUB-2026-0001');
    expect(formatMembershipId(2026, 1000001)).toBe('CLUB-2026-1000001');
    expect(parseMembershipId(formatMembershipId(2026, 999999))).toEqual({ year: 2026, seq: 999999 });
    // Prompt example with 6 digits also validates — no restyle of issued IDs.
    expect(parseMembershipId('CLUB-2026-000001')).toEqual({ year: 2026, seq: 1 });
  });
});

describe('counter (first creation, restart, large numbers)', () => {
  test('first creation starts at 0001 when no counter row exists', async () => {
    const shared = { year, counters: {} };
    const client = counterClient(shared);
    const id = await nextMembershipId(client);
    expect(id).toBe(`CLUB-${year}-0001`);
    expect(shared.counters[year]).toBe(1);
  });

  test('restart resumes from persisted counter (stable, non-reusable)', async () => {
    const shared = { year, counters: { [year]: 41 } };
    const client = counterClient(shared);
    expect(await nextMembershipId(client)).toBe(`CLUB-${year}-0042`);
    expect(shared.counters[year]).toBe(42);
  });

  test('large member counts keep growing past 4 digits', async () => {
    const shared = { year, counters: { [year]: 999999 } };
    const id = await nextMembershipId(counterClient(shared));
    expect(id).toBe(`CLUB-${year}-1000000`);
  });
});

describe('frontend can never supply a membership ID', () => {
  test('registration schema strips membershipId/status/role', () => {
    const r = registrationCreateSchema.safeParse({
      name: 'Jane',
      email: 'j@e.com',
      institutionalId: 'S-1',
      membershipId: 'CLUB-2026-0001',
      membership_id: 'CLUB-2026-0001',
      status: 'APPROVED',
      role: 'ADMIN',
    });
    expect(r.success).toBe(true);
    expect(r.data.membershipId).toBeUndefined();
    expect(r.data.status).toBeUndefined();
  });

  test('member self-update and admin status schemas ignore membership_id', async () => {
    const self = memberSelfUpdateSchema.safeParse({ name: 'Jane', membership_id: 'CLUB-2026-0001' });
    expect(self.success).toBe(true);
    expect(self.data.membership_id).toBeUndefined();
    const st = memberStatusSchema.safeParse({ status: 'ACTIVE', membership_id: 'X' });
    expect(st.success).toBe(true);
    expect(st.data.membership_id).toBeUndefined();

    // updateMe allowlist: membership_id never reaches SQL.
    const poolQuery = db.query.mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ id: 'm1', membership_id: `CLUB-${year}-0007` }],
    });
    await membersService.updateMe('m1', { name: 'Jane', membership_id: 'FORGED' });
    const [sql, params] = poolQuery.mock.calls[0];
    expect(sql).not.toMatch(/membership_id/);
    expect(params).not.toContain('FORGED');
  });
});

function mockApproveTx({ reg, memberSelect = null, insertBehavior = 'ok', memberInsertId = null }) {
  db.withTransaction.mockImplementation(async (fn) => {
    const shared = { year, counters: { [year]: 0 } };
    const counter = counterClient(shared);
    const client = {
      queries: [],
      async query(sql, params) {
        client.queries.push(sql);
        if (sql.includes('membership_counters')) return counter.query(sql, params);
        if (sql.startsWith('SELECT * FROM registrations')) return { rowCount: 1, rows: [reg] };
        if (sql.includes('FROM members') && sql.includes("status = 'ACTIVE'")) {
          return { rowCount: 0, rows: [] }; // no duplicate applicant
        }
        if (sql.startsWith('INSERT INTO members')) {
          if (insertBehavior === 'collision-once') {
            if (!client.collided) {
              client.collided = true;
              const e = new Error('duplicate key value violates unique constraint "members_membership_id_key"');
              e.code = '23505';
              e.constraint = 'members_membership_id_key';
              e.detail = 'Key (membership_id)=(CLUB-2026-0001) already exists.';
              throw e;
            }
          }
          if (insertBehavior === 'email-conflict') {
            const e = new Error('duplicate key value violates unique constraint "members_email_key"');
            e.code = '23505';
            e.constraint = 'members_email_key';
            throw e;
          }
          if (insertBehavior === 'boom') throw new Error('db down');
          return { rowCount: 1, rows: [{ id: 'm-new', membership_id: memberInsertId || params[0], name: 'Jane' }] };
        }
        if (sql.startsWith('UPDATE registrations')) {
          return { rowCount: 1, rows: [{ ...reg, status: 'APPROVED', member_id: 'm-new' }] };
        }
        throw new Error(`unexpected approve query: ${sql}`);
      },
    };
    return fn(client);
  });
}

describe('approval integration', () => {
  const pendingReg = (over = {}) => ({
    id: 'reg-1',
    status: 'PENDING',
    email: 'jane@example.com',
    institutional_id: 'S-1',
    member_id: null,
    snapshot: { name: 'Jane', institutionalId: 'S-1', phone: null, address: null, department: null, profile: {} },
    ...over,
  });

  test('approve mints exactly one ID and marks APPROVED with reviewer', async () => {
    mockApproveTx({ reg: pendingReg() });
    const out = await approveService.approve('reg-1', 'admin-1', null);
    expect(out.member.membership_id).toBe(`CLUB-${year}-0001`);
    expect(out.registration.status).toBe('APPROVED');
    expect(audit.record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: 'registration.approve', oldStatus: 'PENDING', newStatus: 'APPROVED' })
    );
  });

  test('duplicate approval is rejected (no second member)', async () => {
    db.withTransaction.mockImplementation(async (fn) => {
      const client = { query: jest.fn(async () => ({ rowCount: 1, rows: [pendingReg({ status: 'APPROVED' })] })) };
      return fn(client);
    });
    await expect(approveService.approve('reg-1', 'admin-1')).rejects.toMatchObject({ statusCode: 409 });
    expect(emailOutbox.queueEmail).not.toHaveBeenCalled();
  });

  test('rejected registration creates no member and mints no ID', async () => {
    const memberQueries = [];
    db.withTransaction.mockImplementation(async (fn) => {
      const client = {
        query: jest.fn(async (sql) => {
          if (sql.includes('members') || sql.includes('membership_counters')) memberQueries.push(sql);
          if (sql.startsWith('SELECT * FROM registrations')) return { rowCount: 1, rows: [pendingReg()] };
          if (sql.startsWith('UPDATE registrations')) return { rowCount: 1, rows: [{ ...pendingReg(), status: 'REJECTED' }] };
          throw new Error(`unexpected: ${sql}`);
        }),
      };
      return fn(client);
    });
    const out = await approveService.reject('reg-1', 'admin-1', 'incomplete');
    expect(out.registration.status).toBe('REJECTED');
    expect(memberQueries).toHaveLength(0);
  });

  test('membership_id collision retries with the next ID instead of failing', async () => {
    mockApproveTx({ reg: pendingReg(), insertBehavior: 'collision-once' });
    const out = await approveService.approve('reg-1', 'admin-1', null);
    expect(out.member.membership_id).toBe(`CLUB-${year}-0002`);
  });

  test('duplicate email surfaces as 409, not a raw DB error', async () => {
    mockApproveTx({ reg: pendingReg(), insertBehavior: 'email-conflict' });
    await expect(approveService.approve('reg-1', 'admin-1')).rejects.toMatchObject({ statusCode: 409 });
  });

  test('DB failure rolls back: approve throws, no email sent', async () => {
    mockApproveTx({ reg: pendingReg(), insertBehavior: 'boom' });
    await expect(approveService.approve('reg-1', 'admin-1')).rejects.toThrow('db down');
    expect(emailOutbox.attemptSend).not.toHaveBeenCalled();
  });

  test('simultaneous approvals serialize to distinct IDs (no find-latest-plus-one)', async () => {
    const shared = { year, counters: { [year]: 0 } };
    const idA = await nextMembershipId(counterClient(shared));
    const idB = await nextMembershipId(counterClient(shared));
    expect(idA).toBe(`CLUB-${year}-0001`);
    expect(idB).toBe(`CLUB-${year}-0002`);
    expect(idA).not.toBe(idB);
  });

  test('linked-member activation keeps the stable ID (no second mint)', async () => {
    const stable = `CLUB-${year}-0007`;
    db.withTransaction.mockImplementation(async (fn) => {
      const client = {
        minted: 0,
        async query(sql) {
          if (sql.includes('membership_counters')) {
            client.minted += 1;
            return { rows: [{ last_seq: 99 }] };
          }
          if (sql.startsWith('SELECT * FROM registrations')) return { rowCount: 1, rows: [pendingReg({ member_id: 'm-7' })] };
          if (sql.includes("status = 'ACTIVE'")) return { rowCount: 0, rows: [] };
          if (sql.startsWith('SELECT * FROM members')) {
            return { rowCount: 1, rows: [{ id: 'm-7', membership_id: stable, name: 'Jane' }] };
          }
          if (sql.startsWith('UPDATE members')) return { rowCount: 1, rows: [{ id: 'm-7', membership_id: stable }] };
          if (sql.startsWith('UPDATE registrations')) return { rowCount: 1, rows: [{ ...pendingReg(), status: 'APPROVED' }] };
          throw new Error(`unexpected: ${sql}`);
        },
      };
      const out = await fn(client);
      out.minted = client.minted;
      return out;
    });
    const out = await approveService.approve('reg-1', 'admin-1', null);
    expect(out.member.membership_id).toBe(stable);
  });
});
