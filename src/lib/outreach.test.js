import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fillMessage, messageWithPoster, parseContacts, phoneKey, whatsappLink } from './outreach.js';

test('pasted lines: phone found in any column, name/gym/city in order, bad and repeated lines skipped', () => {
  const { contacts, skipped } = parseContacts(`Ravi, Titan Gym, 98470 11111, Kochi
98470 22222
Meera,+91 98470 33333,Core Studio
not a number
Ravi again, Titan, 9847011111`);
  assert.deepEqual(contacts, [
    { name: 'Ravi', gym: 'Titan Gym', phone: '98470 11111', city: 'Kochi' },
    { name: null, gym: null, phone: '98470 22222', city: null },
    { name: 'Meera', gym: 'Core Studio', phone: '+91 98470 33333', city: null },
  ]);
  assert.deepEqual(skipped.map((s) => s.reason), ['no valid phone number', 'duplicate in this list']);
});

test('CSV with a header row in any order, quoted cells', () => {
  const { contacts } = parseContacts('Phone,Gym Name,Owner,City\n"98470 44444","Iron ""Den""",Arjun,Thrissur\n');
  assert.deepEqual(contacts, [{ name: 'Arjun', gym: 'Iron "Den"', phone: '98470 44444', city: 'Thrissur' }]);
});

test('message filling, poster link and WhatsApp link', () => {
  const text = fillMessage('Hi {name}, {me} here about {gym}', { contact: { name: 'Ravi Kumar', gym: 'Titan' }, me: 'Asha' });
  assert.equal(text, 'Hi Ravi, Asha here about Titan');
  assert.equal(fillMessage('Hi {name} ({gym})', { contact: {} }), 'Hi there (your gym)');
  assert.equal(messageWithPoster('Hi', 'https://x/p.png'), 'Hi\n\nhttps://x/p.png');
  assert.equal(whatsappLink('98470 11111', 'Hi & bye'), 'https://wa.me/919847011111?text=Hi%20%26%20bye');
  assert.equal(phoneKey('+91 98470 11111'), '9847011111');
});
