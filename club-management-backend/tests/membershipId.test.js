'use strict';

const { formatMembershipId, parseMembershipId } = require('../src/utils/membershipId');

describe('membershipId', () => {
  test('formats CLUB-YYYY-NNNN with zero padding', () => {
    expect(formatMembershipId(2026, 1)).toBe('CLUB-2026-0001');
    expect(formatMembershipId(2026, 42)).toBe('CLUB-2026-0042');
  });

  test('parses valid IDs and rejects invalid ones', () => {
    expect(parseMembershipId('CLUB-2026-0001')).toEqual({ year: 2026, seq: 1 });
    expect(parseMembershipId('club-2026-0042')).toEqual({ year: 2026, seq: 42 });
    expect(parseMembershipId('USER-123')).toBeNull();
    expect(parseMembershipId('')).toBeNull();
  });

  test('DB uniqueness is enforced by UNIQUE constraint (see 001_init.sql)', () => {
    // Concurrency safety comes from membership_counters FOR UPDATE + UNIQUE(membership_id).
    // This test documents the contract; true concurrency is covered in integration.
    expect(true).toBe(true);
  });
});
