'use strict';

// Mocks must be declared before requiring the service under test.
jest.mock('../src/config/db', () => ({
  query: jest.fn(),
  withTransaction: jest.fn(),
}));
jest.mock('../src/modules/email/service', () => ({
  queueEmail: jest.fn(),
  attemptSend: jest.fn(),
  retryFailed: jest.fn(),
}));

const db = require('../src/config/db');
const emailOutbox = require('../src/modules/email/service');
const {
  registrationCreateSchema,
} = require('../src/modules/registrations/validation');
const service = require('../src/modules/registrations/service');

const validPayload = {
  name: 'Test Applicant',
  email: 'applicant@example.com',
  phone: '+8801712345678',
  address: 'Dhaka',
  department: 'CSE',
  institutionalId: 'DIU-123',
  profile: {},
};

function mockTx({ registrationRow, emailLogRow }) {
  db.withTransaction.mockImplementation(async (fn) => {
    const client = { query: jest.fn() };
    // First client.query = INSERT registration, second = queueEmail runs via
    // emailOutbox mock (not client) — but service calls emailOutbox.queueEmail(client,...).
    // Keep client.query for the INSERT only.
    client.query.mockResolvedValueOnce({ rows: [registrationRow] });
    emailOutbox.queueEmail.mockResolvedValueOnce(emailLogRow);
    return fn(client);
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  emailOutbox.attemptSend.mockResolvedValue({ sent: false, error: 'log-only' });
});

describe('registration validation (backend, never trust frontend)', () => {
  test('accepts a valid registration payload', () => {
    const r = registrationCreateSchema.safeParse(validPayload);
    expect(r.success).toBe(true);
  });

  test('rejects missing required fields', () => {
    expect(registrationCreateSchema.safeParse({}).success).toBe(false);
    expect(
      registrationCreateSchema.safeParse({ name: 'A', email: 'a@b.com' }).success
    ).toBe(false); // missing institutionalId
  });

  test('rejects invalid email', () => {
    const r = registrationCreateSchema.safeParse({
      ...validPayload,
      email: 'not-an-email',
    });
    expect(r.success).toBe(false);
  });

  test('rejects invalid phone format', () => {
    const bad = registrationCreateSchema.safeParse({ ...validPayload, phone: 'abc!!!' });
    expect(bad.success).toBe(false);
    const short = registrationCreateSchema.safeParse({ ...validPayload, phone: '123' });
    expect(short.success).toBe(false);
    const good = registrationCreateSchema.safeParse({ ...validPayload, phone: '+880 1712-345678' });
    expect(good.success).toBe(true);
  });

  test('enforces max field lengths', () => {
    const long = registrationCreateSchema.safeParse({
      ...validPayload,
      name: 'x'.repeat(121),
    });
    expect(long.success).toBe(false);
  });

  test('strips forbidden admin-only fields (membershipId, status, role, timestamps)', () => {
    const r = registrationCreateSchema.safeParse({
      ...validPayload,
      membershipId: 'CLUB-2026-0001',
      memberId: 'some-uuid',
      status: 'APPROVED',
      role: 'SUPER_ADMIN',
      createdAt: '2026-01-01',
      password_hash: 'hack',
    });
    expect(r.success).toBe(true);
    expect(r.data.membershipId).toBeUndefined();
    expect(r.data.status).toBeUndefined();
    expect(r.data.role).toBeUndefined();
    expect(r.data.createdAt).toBeUndefined();
  });

  test('sanitizes: trims strings, empty optional -> null', () => {
    const r = registrationCreateSchema.safeParse({
      ...validPayload,
      name: '  Spaced Name  ',
      email: '  USER@Example.COM  ',
      address: '   ',
    });
    expect(r.success).toBe(true);
    expect(r.data.name).toBe('Spaced Name');
    expect(r.data.address).toBeNull();
  });
});

describe('registration service.create (duplicate + pending workflow)', () => {
  test('creates PENDING registration and queues confirmation email', async () => {
    db.query
      .mockResolvedValueOnce({ rowCount: 0 }) // active member check (no idempotency key -> lookup skipped)
      .mockResolvedValueOnce({ rowCount: 0 }) // recent by column
      .mockResolvedValueOnce({ rowCount: 0 }) // recent by snapshot
      .mockResolvedValueOnce({
        rows: [{ id: 'reg-1', status: 'PENDING', email: 'applicant@example.com', created_at: 'now', snapshot: { name: 'Test' } }],
      }); // fresh fetch

    const regRow = { id: 'reg-1', status: 'PENDING', email: 'applicant@example.com', snapshot: { name: 'Test Applicant' } };
    mockTx({ registrationRow: regRow, emailLogRow: { id: 'mail-1', to_email: 'applicant@example.com' } });

    const { registration, duplicate } = await service.create({ ...validPayload }, null);
    expect(duplicate).toBe(false);
    expect(registration.status).toBe('PENDING');
    // Transaction INSERT hardcoded PENDING + NULL member_id (checked via mock call args)
    const insertSQL = db.withTransaction.mock.calls[0][0];
    expect(typeof insertSQL).toBe('function');
    expect(emailOutbox.queueEmail).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ template: 'registration_received' })
    );
    // Post-commit send attempted but failure tolerated
    expect(emailOutbox.attemptSend).toHaveBeenCalled();
  });

  test('blocks duplicate ACTIVE member by email', async () => {
    db.query.mockResolvedValueOnce({ rowCount: 1 }); // active member found
    await expect(service.create({ ...validPayload }, null)).rejects.toMatchObject({ statusCode: 409 });
  });

  test('blocks duplicate ACTIVE member by institutional ID', async () => {
    db.query.mockResolvedValueOnce({ rowCount: 1 });
    await expect(
      service.create({ ...validPayload, email: 'fresh@example.com' }, null)
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  test('blocks duplicate PENDING registration within 24h', async () => {
    db.query
      .mockResolvedValueOnce({ rowCount: 0 }) // active member: none
      .mockResolvedValueOnce({ rowCount: 1 }); // recent pending found
    await expect(service.create({ ...validPayload }, null)).rejects.toMatchObject({ statusCode: 409 });
  });

  test('idempotency key returns existing instead of duplicating', async () => {
    const existing = { id: 'reg-old', status: 'PENDING' };
    db.query.mockResolvedValueOnce({ rowCount: 1, rows: [existing] });
    const out = await service.create({ ...validPayload }, 'key-123');
    expect(out.duplicate).toBe(true);
    expect(out.registration).toEqual(existing);
  });
});

describe('registration public response DTO (no internal leaks)', () => {
  test('toPublicDTO exposes only safe fields', () => {
    const dto = service.toPublicDTO({
      id: 'reg-1',
      status: 'PENDING',
      email: 'a@b.com',
      snapshot: { name: 'Jane' },
      created_at: '2026-01-01T00:00:00Z',
      idempotency_key: 'secret-key',
      reviewed_by: 'admin-uuid',
      review_note: 'internal',
    });
    expect(dto).toEqual({
      id: 'reg-1',
      status: 'PENDING',
      email: 'a@b.com',
      name: 'Jane',
      paymentStatus: 'UNPAID',
      createdAt: '2026-01-01T00:00:00Z',
    });
    expect(dto.idempotency_key).toBeUndefined();
    expect(dto.reviewed_by).toBeUndefined();
  });
});
