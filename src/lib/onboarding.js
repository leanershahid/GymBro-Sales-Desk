// The client onboarding checklist, from signed up to live. Edit steps here; keys are stored on the
// lead (lowercase letters, digits and dashes), so don't rename a key once clients have used it.

export const ONBOARDING_STEPS = [
  {
    key: 'payment', phase: 'Sign-up', title: 'Plan & first payment',
    hint: 'Plan agreed and the first invoice paid.',
  },
  {
    key: 'account', phase: 'Sign-up', title: 'GymBro account created',
    hint: 'Their gym exists in GymBro.',
  },
  {
    key: 'owner', phase: 'Sign-up', title: 'Owner login shared',
    hint: 'The owner has an admin login and has signed in.',
  },
  {
    key: 'branches', phase: 'Set-up', title: 'Gym profile & branches',
    hint: 'Name, logo, address and each branch.',
  },
  {
    key: 'plans', phase: 'Set-up', title: 'Membership plans & prices',
    hint: 'Monthly, quarterly, yearly, PT packs…',
  },
  {
    key: 'payments', phase: 'Set-up', title: 'Online payments (Razorpay)',
    hint: 'Their Razorpay keys added so members can pay online.',
  },
  {
    key: 'staff', phase: 'Set-up', title: 'Staff & trainers added',
    hint: 'Front desk and trainers have their own logins.',
  },
  {
    key: 'members', phase: 'Set-up', title: 'Members imported',
    hint: 'Existing members moved in (Excel import or added).',
  },
  {
    key: 'checkin', phase: 'Set-up', title: 'Check-in set up',
    hint: 'QR, face check-in or door device working.',
  },
  {
    key: 'training', phase: 'Launch', title: 'Team training done',
    hint: 'Owner and staff walked through daily use.',
  },
  {
    key: 'golive', phase: 'Launch', title: 'Live: members using it',
    hint: 'Members checking in and signing in to the app.',
  },
  {
    key: 'review', phase: 'Launch', title: '30-day check-in call',
    hint: 'How is it going, anything missing, ask for a review/referral.',
  },
];

/** "Onboarding: plans done" (as the API logs it) → "Membership plans & prices: done". */
export function describeOnboarding(text) {
  const m = /^Onboarding: ([a-z0-9-]+) (done|reopened)$/.exec(text ?? '');
  if (!m) return text;
  const step = ONBOARDING_STEPS.find((s) => s.key === m[1]);
  return `${step ? step.title : m[1]}: ${m[2] === 'done' ? 'done' : 'reopened'}`;
}

export function progress(lead) {
  const done = ONBOARDING_STEPS.filter((s) => lead.onboarding?.[s.key]).length;
  return { done, total: ONBOARDING_STEPS.length, pct: Math.round((done / ONBOARDING_STEPS.length) * 100) };
}

export const nextStep = (lead) => ONBOARDING_STEPS.find((s) => !lead.onboarding?.[s.key]) ?? null;
export const isLive = (lead) => !nextStep(lead);

/** Days since anything was ticked (or since onboarding began) — "stalled" after 7. */
export function daysQuiet(lead, now = Date.now()) {
  const times = Object.values(lead.onboarding ?? {}).map((s) => Date.parse(s.doneAt));
  const last = Math.max(Date.parse(lead.onboardingStartedAt ?? lead.updatedAt ?? lead.createdAt), ...times);
  return Math.floor((now - last) / 86400000);
}

/** Where a client stands: live, overdue for go-live, stalled, or on track. */
export function clientHealth(lead, now = Date.now()) {
  if (isLive(lead)) return { key: 'live', label: 'Live', tone: 'brand' };
  if (lead.goLiveTarget && Date.parse(lead.goLiveTarget) < now) return { key: 'late', label: 'Past go-live date', tone: 'err' };
  if (daysQuiet(lead, now) >= 7) return { key: 'stalled', label: 'Stalled', tone: 'gold' };
  return { key: 'ok', label: 'On track', tone: 'sky' };
}
