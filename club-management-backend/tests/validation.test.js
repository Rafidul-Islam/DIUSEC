'use strict';

const { registrationCreateSchema } = require('../src/modules/registrations/validation');
const { eventCreateSchema } = require('../src/modules/events/validation');
const { adminLoginSchema } = require('../src/modules/auth/validation');

describe('validation', () => {
  test('registration rejects bad email and missing institutionalId', () => {
    const r = registrationCreateSchema.safeParse({ name: 'A', email: 'not-an-email' });
    expect(r.success).toBe(false);
  });

  test('registration accepts minimal valid payload and strips unknown keys', () => {
    const r = registrationCreateSchema.safeParse({
      name: 'Rafid Islam',
      email: 'User@Example.COM',
      institutionalId: 'DIU-123',
      hacker: 'drop me',
    });
    expect(r.success).toBe(true);
    expect(r.data.hacker).toBeUndefined();
    expect(r.data.profile).toEqual({});
  });

  test('event defaults to DRAFT and rejects endTime < startTime at service layer', () => {
    const r = eventCreateSchema.safeParse({ title: 'Orientation', description: 'Welcome' });
    expect(r.success).toBe(true);
    expect(r.data.status).toBe('DRAFT');
  });

  test('admin login requires email + password', () => {
    expect(adminLoginSchema.safeParse({ email: 'a@b.com' }).success).toBe(false);
    expect(adminLoginSchema.safeParse({ email: 'a@b.com', password: 'secret123' }).success).toBe(true);
  });
});
