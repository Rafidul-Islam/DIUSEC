'use strict';

const env = require('../../config/env');

function clubName() {
  return env.club?.name || 'Club';
}

function contactLine() {
  const contact = env.club?.contactEmail;
  return contact ? `Questions? Contact us at ${contact}.` : 'Questions? Contact the club admin.';
}

// Initial confirmation only: received + PENDING review. Never claims approval;
// the separate membership_approved template covers the approve step.
function registrationReceived(name, { registrationId } = {}) {
  const club = clubName();
  const reference = registrationId ? `Reference ID: ${registrationId}\n` : '';
  const contact = contactLine();
  return {
    subject: `${club} — registration received (pending review)`,
    text:
      `Hi ${name},\n\n` +
      `Thanks for registering with ${club}. This confirms we received your application.\n` +
      reference +
      `Status: PENDING review. We will email you again once it is approved or rejected.\n` +
      `You are not yet an approved member.\n\n` +
      `${contact}\n\n— ${club} Team`,
    html:
      `<p>Hi ${name},</p>` +
      `<p>Thanks for registering with ${club}. This confirms we received your application.</p>` +
      (registrationId ? `<p>Reference ID: <code>${registrationId}</code></p>` : '') +
      `<p>Status: <b>PENDING</b> review. We will email you again once it is approved or rejected.</p>` +
      `<p>You are not yet an approved member.</p>` +
      `<p>${contact}</p><p>— ${club} Team</p>`,
  };
}

function membershipApproved(name, membershipId) {
  return {
    subject: `Membership approved — your ID is ${membershipId}`,
    text: `Hi ${name},\n\nCongratulations! Your membership is ACTIVE.\nYour Membership ID: ${membershipId}\nKeep it safe — you will need it for club activities.\n\n— Club Team`,
    html: `<p>Hi ${name},</p><p>Congratulations! Your membership is <b>ACTIVE</b>.</p><p>Your Membership ID: <code>${membershipId}</code></p><p>Keep it safe — you will need it for club activities.</p><p>— Club Team</p>`,
  };
}

function membershipRejected(name, note) {
  return {
    subject: 'Update on your club registration',
    text: `Hi ${name},\n\nAfter review, your registration was REJECTED.${note ? `\nNote from reviewer: ${note}` : ''}\nYou may re-apply with corrected information.\n\n— Club Team`,
    html: `<p>Hi ${name},</p><p>After review, your registration was <b>REJECTED</b>.</p>${note ? `<p>Note from reviewer: ${note}</p>` : ''}<p>You may re-apply with corrected information.</p><p>— Club Team</p>`,
  };
}

module.exports = { registrationReceived, membershipApproved, membershipRejected };
