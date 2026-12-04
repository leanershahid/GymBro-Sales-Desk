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
- **Team**: the desk's own team (not GymBro app users). Admins add people by name and email; they
  sign in with a one-tap emailed link (no password). Removing access works at once.
- New requests raise an in-app alert (and a desktop notification if allowed); the tab title shows
  how many are waiting. The desk refreshes every minute and when the tab regains focus.

Templates live in `src/lib/templates.js`; stages, lost reasons and outcomes in `src/lib/leads.js`.

## Who can do what (`supabase/schema.sql`)

| Who | Can |
|---|---|
| The website (public `anon` key) | Only call `submit_demo_request(...)`: validated, 5 per 10 minutes per network, same-day repeats merged, a hidden honeypot field drops bots. It can't read or change anything. |
| A signed-in **team member** | Read and change leads, outreach contacts and messages, upload posters; add to the timeline and send log (signed with their own name; neither can be edited or deleted). |
| A **team admin** | Also add, edit and remove team members, and delete leads and contacts. The last active admin can't be removed. |
| Anyone else who signs in | Nothing. |

Stage, owner, demo and onboarding changes, and the first contact (New → Contacted), are written to
the timeline by database triggers, so every client logs them the same way.

## One-time setup

1. **Create a Supabase project** (free tier is fine) at supabase.com.
2. **SQL Editor** → paste `supabase/schema.sql` → Run. Then add yourself as the first admin
   (the last line of that file):
   ```sql
   insert into public.team_members (name, email, role) values ('Your Name', 'you@example.com', 'admin');
   ```
3. **Authentication → URL Configuration**: set *Site URL* to the desk's address
   (`https://gymbro-sales-desk.vercel.app`) and add it under *Redirect URLs*. Email sign-in is on by
   default. Supabase's built-in email sender only sends a few emails per hour; for a bigger team add
   your own SMTP under *Authentication → Emails*.
4. **Project Settings → API**: copy the *Project URL* and the *anon public* key. In Vercel, set them
   as `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` on **both** projects (this desk and the
   marketing site, GymBro-Static), then redeploy both.

The anon key is meant to be public (it's in the website's code); the database rules above protect
the data. Never put the *service_role* key in either app.

## Develop

```
npm install
npm run dev       # http://localhost:8095
npm test          # helper unit tests
npm run test:db   # runs schema.sql on Postgres (PGlite) and checks the security rules
npm run build
```

Put `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` in `.env.development.local` for local runs.
