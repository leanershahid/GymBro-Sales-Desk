import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ONBOARDING_STEPS, clientHealth, daysQuiet, describeOnboarding, detectedSteps, isLive, nextStep, progress } from './onboarding.js';

const now = Date.parse('2026-12-20T10:00:00Z');
const done = (...keys) => Object.fromEntries(keys.map((k) => [k, { doneAt: '2026-12-18T10:00:00Z', by: 1 }]));

test('step keys are unique and in the format the API accepts', () => {
  const keys = ONBOARDING_STEPS.map((s) => s.key);
  assert.equal(new Set(keys).size, keys.length);
  keys.forEach((k) => assert.match(k, /^[a-z][a-z0-9-]{1,39}$/));
});

test('progress and next step', () => {
  const lead = { onboarding: done('payment', 'account') };
  assert.deepEqual(progress(lead), { done: 2, total: 12, pct: 17 });
  assert.equal(nextStep(lead).key, 'owner');
  assert.equal(isLive({ onboarding: done(...ONBOARDING_STEPS.map((s) => s.key)) }), true);
});

test('detected steps come from the live account and skip ticked ones', () => {
  const setup = { admins: 1, branches: 2, membershipPlans: 0, members: 40, staff: 0, paymentGateways: 0, accessDevices: 0, checkInsLast7Days: 0, membersSignedIn: 0 };
  const keys = detectedSteps({ onboarding: done('account') }, setup).map((s) => s.key);
  assert.deepEqual(keys, ['owner', 'branches', 'members']);
  assert.deepEqual(detectedSteps({ onboarding: {} }, null), []);
});

test('timeline text uses step titles', () => {
  assert.equal(describeOnboarding('Onboarding: plans done'), 'Membership plans & prices: done');
  assert.equal(describeOnboarding('Onboarding: old-step reopened'), 'old-step: reopened');
  assert.equal(describeOnboarding('GymBro account created: X'), 'GymBro account created: X');
});

test('health: live, late, stalled, on track', () => {
  assert.equal(clientHealth({ onboarding: done(...ONBOARDING_STEPS.map((s) => s.key)) }, now).key, 'live');
  assert.equal(clientHealth({ onboarding: {}, goLiveTarget: '2026-12-19T00:00:00Z', onboardingStartedAt: '2026-12-19T00:00:00Z' }, now).key, 'late');
  assert.equal(clientHealth({ onboarding: {}, onboardingStartedAt: '2026-12-01T00:00:00Z' }, now).key, 'stalled');
  assert.equal(clientHealth({ onboarding: done('payment'), onboardingStartedAt: '2026-12-01T00:00:00Z' }, now).key, 'ok');
  assert.equal(daysQuiet({ onboarding: done('payment'), onboardingStartedAt: '2026-12-01T00:00:00Z' }, now), 2);
});
