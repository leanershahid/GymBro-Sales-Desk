// WhatsApp outreach helpers (no React, no network) — unit-tested in outreach.test.js.
import { phoneDigits } from './leads.js';

export const CONTACT_STATUSES = [
  { key: 'New', tone: 'gold', hint: 'Not messaged yet' },
  { key: 'Messaged', tone: 'sky', hint: 'Sent, no reply yet' },
  { key: 'Replied', tone: 'violet', hint: 'Wrote back' },
  { key: 'Interested', tone: 'brand', hint: 'Wants a demo' },
  { key: 'Not interested', tone: 'muted', hint: 'Said no for now' },
  { key: 'Do not contact', tone: 'err', hint: 'Asked us to stop. Never messaged again.' },
];
export const statusTone = (key) => CONTACT_STATUSES.find((s) => s.key === key)?.tone ?? 'muted';
/** Statuses a send list can include (never "Do not contact"). */
export const SENDABLE = ['New', 'Messaged', 'Replied', 'Interested', 'Not interested'];

/** Splits one CSV line, honouring "quoted, values". */
function splitCsvLine(line) {
  const out = []; let cur = ''; let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i += 1; } else if (ch === '"') quoted = false; else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',' || ch === '\t' || ch === ';') { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

const HEADERS = { name: ['name', 'owner', 'contact', 'owner name'], gym: ['gym', 'gym name', 'business', 'company'], phone: ['phone', 'mobile', 'whatsapp', 'number', 'phone number'], city: ['city', 'town', 'location', 'place'] };

/**
 * Turns pasted text or a CSV into contacts. Accepts a header row (name, gym, phone, city in any order)
 * or plain lines: "Ravi, Titan Gym, 98470 11111, Kochi" — or just a phone number per line. The phone is
 * whichever cell has 8–15 digits. Returns { contacts, skipped } with duplicates (same last 10 digits)
 * and lines without a valid phone skipped.
 */
export function parseContacts(text) {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return { contacts: [], skipped: [] };
  let map = null;
  const first = splitCsvLine(lines[0]).map((c) => c.toLowerCase());
  if (first.some((c) => HEADERS.phone.includes(c))) {
    map = Object.fromEntries(Object.entries(HEADERS).map(([k, names]) => [k, first.findIndex((c) => names.includes(c))]));
    lines.shift();
  }
  const seen = new Set(); const contacts = []; const skipped = [];
  for (const line of lines) {
    const cells = splitCsvLine(line);
    const isPhone = (c) => /^[+\d\s().-]+$/.test(c) && c.replace(/\D/g, '').length >= 8 && c.replace(/\D/g, '').length <= 15;
    let phone; let rest;
    if (map) {
      phone = cells[map.phone] ?? '';
      rest = { name: cells[map.name] ?? '', gym: cells[map.gym] ?? '', city: cells[map.city] ?? '' };
    } else {
      const pi = cells.findIndex(isPhone);
      phone = pi >= 0 ? cells[pi] : '';
      const others = cells.filter((_, i) => i !== pi);
      rest = { name: others[0] ?? '', gym: others[1] ?? '', city: others[2] ?? '' };
    }
    if (!isPhone(phone ?? '')) { skipped.push({ line, reason: 'no valid phone number' }); continue; }
    const key = phoneDigits(phone).slice(-10);
    if (seen.has(key)) { skipped.push({ line, reason: 'duplicate in this list' }); continue; }
    seen.add(key);
    contacts.push({
      name: rest.name.slice(0, 100) || null, gym: rest.gym.slice(0, 150) || null,
      phone: phone.trim().slice(0, 30), city: rest.city.slice(0, 100) || null,
    });
  }
  return { contacts, skipped };
}

/** The last 10 digits, for matching a number however it was typed. */
export const phoneKey = (phone) => phoneDigits(phone).slice(-10);

/** Fills {name}, {gym}, {me} for one contact. */
export function fillMessage(body, { contact, me }) {
  const first = (contact.name || '').trim().split(/\s+/)[0];
  return String(body ?? '')
    .replaceAll('{name}', first || 'there')
    .replaceAll('{gym}', contact.gym || 'your gym')
    .replaceAll('{me}', me || 'the GymBro team');
}

/** The message as sent: text, then the poster link (WhatsApp shows it as an image preview). */
export const messageWithPoster = (text, posterUrl) => (posterUrl ? `${text}\n\n${posterUrl}` : text);

/** wa.me link that opens the chat with the text ready. */
export const whatsappLink = (phone, text) => `https://wa.me/${phoneDigits(phone)}?text=${encodeURIComponent(text)}`;
