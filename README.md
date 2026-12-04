# GymBro Sales Desk

The GymBro team's web app for taking a gym from **demo request to live client**. It has its **own
Supabase database**, separate from the GymBro app's: the marketing site's "Book a demo" form and this
desk both talk to it straight from the browser, and its row-level security decides who may do what.
Gym owners never see it.

## What it does

- **Today**: new requests to answer first (with a waiting timer: answering within 5 minutes
  wins far more demos), overdue and today's follow-ups, this week's demos, and open leads with no
  next step.
- **Pipeline**: open leads by stage (New → Contacted → Demo booked → Proposal sent → Negotiation),
  drag a card to move it; drop on *Won* when they sign up.
- **Lead panel**: call, email, or WhatsApp with a ready message (first reply, demo confirmation,
  reminder, missed demo, after demo, nudge, last try); change stage, owner, demo time; log a
  call/WhatsApp/demo/visit/note with an outcome and the next follow-up; full timeline of who did
  what. Marking a lead lost asks for the reason.
- **Clients**: every won lead becomes a client with a 12-step onboarding checklist (plan & payment →
  GymBro account → owner login → branches → plans → Razorpay → staff → members → check-in →
  training → live → 30-day call) and a go-live date. Clients are flagged *Stalled* after 7 quiet days
  and *Past go-live date* when the agreed date passes. Steps are defined in `src/lib/onboarding.js`.
- **All leads**: search, filter by stage/owner, export CSV.
- **Insights**: median first-response time, win rate, pipeline by stage, lost reasons, sources.
- **Outreach**: WhatsApp messages to gym owners, sent from your own WhatsApp.
  - *Messages*: a library of texts (with `{name}`, `{gym}`, `{me}`) and optional posters (upload an
    image or paste a link). Five starter messages come with the database; edit or replace them.
  - *Contacts*: paste a list or upload a CSV (name, gym, phone, city); duplicates are skipped. Each
    contact has a status (New → Messaged → Replied → Interested / Not interested / Do not contact),
    a send history, and "Make a lead" to move an interested owner into the pipeline.
  - *Send*: pick a message and who gets it (from Contacts, or type/paste numbers right there; new
    numbers are saved to Contacts); the desk goes person by person, opening their WhatsApp
    chat with the text ready. Press Send in WhatsApp, then "Sent, next" (logged). "Do not contact"
    numbers can never be messaged. On a phone you can share the poster image itself.
  WhatsApp restricts numbers that send many unexpected messages, so send at a steady pace and honour
  STOP replies.
- **Team**: the desk's own team (not GymBro app users). There's no sign-in: each person picks their
  name once per device (top right), so the timeline and send log show who did what. Admin actions
  (managing the team, deleting) follow the picked person's role.
- New requests raise an in-app alert (and a desktop notification if allowed); the tab title shows
  how many are waiting. The desk refreshes every minute and when the tab regains focus.

Templates live in `src/lib/templates.js`; stages, lost reasons and outcomes in `src/lib/leads.js`.

## Who can do what (`supabase/schema.sql`)

| Who | Can |
|---|---|
| The website (public `anon` key) | Only call `submit_demo_request(...)`: validated, 5 per 10 minutes per network, same-day repeats merged, a hidden honeypot field drops bots. It can't read or change anything. |
| The **desk** (requests carrying the desk key), as the picked team member | Read and change leads, outreach contacts and messages, upload posters; add to the timeline and send log (signed with their own name; neither can be edited or deleted). |
| …when the picked member is an **admin** | Also add, edit and remove team members, and delete leads and contacts. The last active admin can't be removed. |
| Anyone without the desk key | Nothing. |

Stage, owner, demo and onboarding changes, and the first contact (New → Contacted), are written to
the timeline by database triggers, so every client logs them the same way.

## No sign-in: the desk key

The desk has no sign-in screen. Instead, every request carries a long random **desk key**
(`VITE_DESK_KEY`) that the database checks (`supabase/002_desk_key.sql`). The website never has it,
so the public key in the website's code can still only submit demo requests.

The key is built into the desk's code, so **anyone who knows the desk's address can use it**: keep
the address private. If it leaks, run `select public.new_desk_key();` again, put the new key in
Vercel and redeploy; the old key stops working immediately.

## One-time setup

1. **Create a Supabase project** (free tier is fine) at supabase.com.
2. **SQL Editor** → run `supabase/schema.sql`, then `supabase/002_desk_key.sql`, then
   `supabase/003_first_admin.sql`. (The first admin is added from the desk: while the team is empty
   it shows a "Set up the team" form. Or in SQL:
   `insert into public.team_members (name, email, role) values ('Your Name', 'you@example.com', 'admin');`)
3. Still in the SQL Editor, create the desk key and copy the value it shows (it's shown once):
   ```sql
   select public.new_desk_key();
   ```
4. **Project Settings → API Keys** (and *Data API* for the URL): copy the Project URL and the
   **publishable** key (`sb_publishable_…`, or the legacy *anon* key). Never use a *secret* /
   *service_role* key in either app.
5. **Vercel**:
   - Sales Desk project: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_DESK_KEY`.
   - Marketing site (GymBro-Static): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` only — **never the
     desk key**.
   Redeploy both.

## Poster uploads (optional)

Supabase only lets its dashboard change file storage, so this part isn't in the SQL files. Without
it, posters still work: paste an image link in a message instead of uploading.

1. **Storage → New bucket**: name `posters`, turn **Public bucket** on, create.
2. **Storage → Policies** → `posters` → **New policy → For full customization**, three times, one each
   for **INSERT**, **UPDATE** and **DELETE**:
   - Target roles: `anon` and `authenticated`
   - Definition: `bucket_id = 'posters' and public.is_team_member()`

Note: whether Supabase's storage service passes the desk key through to these rules hasn't been
tested on a live project; if uploads are refused, use image links.

## Develop

```
npm install
npm run dev       # http://localhost:8095
npm test          # helper unit tests
npm run test:db   # runs schema.sql on Postgres (PGlite) and checks the security rules
npm run build
```

Put `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and `VITE_DESK_KEY` in `.env.development.local` for local runs.
