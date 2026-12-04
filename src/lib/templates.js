// Ready WhatsApp messages for each step of the demo follow-up. Edit the wording here.
// {name}, {gym}, {demo}, {me} are filled in from the lead and the signed-in person.

export const TEMPLATES = [
  {
    key: 'first',
    label: 'First reply',
    when: (l) => l.status === 'New',
    text: 'Hi {name}, this is {me} from GymBro 👋 Thanks for asking for a demo for {gym}! When is a good time for a quick 20-minute walkthrough this week?',
  },
  {
    key: 'confirm',
    label: 'Demo confirmation',
    when: (l) => !!l.demoAt,
    text: 'Hi {name}, your GymBro demo for {gym} is confirmed for {demo} ✅ We\'ll show memberships, online payments, check-in and the member app. Reply here if you need to change the time.',
  },
  {
    key: 'reminder',
    label: 'Demo reminder',
    when: (l) => !!l.demoAt,
    text: 'Hi {name}, quick reminder of your GymBro demo at {demo}. See you then! 💪',
  },
  {
    key: 'noshow',
    label: 'Missed demo',
    when: (l) => !!l.demoAt,
    text: 'Hi {name}, we missed you at the demo today, no worries! Would you like to pick another time this week?',
  },
  {
    key: 'after',
    label: 'After demo',
    when: (l) => ['Qualified', 'Proposal', 'Negotiation'].includes(l.status),
    text: 'Hi {name}, thanks for your time today! As promised, here is a summary of what GymBro can do for {gym}. Any questions from your team? Happy to help you get set up.',
  },
  {
    key: 'nudge',
    label: 'Gentle follow-up',
    when: () => true,
    text: 'Hi {name}, just checking in on GymBro for {gym}. Is now still a good time to look at it, or should I reach out later?',
  },
  {
    key: 'close',
    label: 'Last try',
    when: () => true,
    text: 'Hi {name}, I haven\'t heard back, so I\'ll stop following up for now. If you want to see GymBro for {gym} later, just reply here anytime 🙂',
  },
];

export function fillTemplate(text, { lead, me }) {
  const demo = lead.demoAt
    ? new Date(lead.demoAt).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
    : 'the scheduled time';
  return text
    .replaceAll('{name}', lead.firstName || 'there')
    .replaceAll('{gym}', lead.company || 'your gym')
    .replaceAll('{demo}', demo)
    .replaceAll('{me}', me || 'the GymBro team');
}
