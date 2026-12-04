# GymBro Sales Desk

The GymBro team's web app for taking a gym from **demo request to live client**. The marketing
site's "Book a demo" form saves each request as a **lead** in the GymBro API (the existing
`Leads` / `LeadActivities` tables); the desk is where the team follows it up, and once it's won,
runs the client's onboarding. Gym owners never see it.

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
  training → live → 30-day call). Create the client's GymBro gym (or link an existing one) from the
  desk; the desk then reads that gym's live numbers (branches, plans, staff, members, app sign-ins,
  check-ins) and flags steps that look done so you can tick them in one click. Clients are flagged
  *Stalled* after 7 quiet days and *Past go-live date* when the agreed date passes. Every tick is on
  the timeline. Steps are defined in `src/lib/onboarding.js`.
- **All leads**: search, filter by stage/owner, export CSV.
- **Insights**: median first-response time, win rate, pipeline by stage, lost reasons, sources.
- New requests raise an in-app alert (and a desktop notification if allowed); the tab title shows
  how many are waiting. The desk refreshes every minute and when the tab regains focus.

Templates live in `src/lib/templates.js`; stages, lost reasons and outcomes in `src/lib/leads.js`.

## One-time setup

1. **No sign-in.** The desk opens straight away; each person picks their name once per device
   (top right) so the timeline shows who did what. It talks to the API's `/api/sales-desk` routes,
   which act as an admin of the GymBro team's own tenant only: other gyms' data is never reachable
   through them. **Anyone who can reach the desk can read and change every lead and client and
   create gyms**, so keep its address private.
2. **API settings on Render** (`render.yaml`):
   - `DemoRequests__TenantId` = the GymBro team's tenant id (the super admin account's tenant).
   - `SalesDesk__Open` = `true` to open the desk; set it to `false` to shut it at once.
   - `Cors__AllowedOrigins__1` = the marketing site's origin (e.g. `https://gymbro.example`).
   - `Cors__AllowedOrigins__2` = this desk's origin.
   Redeploy the API; the `LeadFollowUpFields` and `LeadClientOnboarding` migrations add the new
   lead columns on startup.
3. **Deploy this folder** as its own Vercel project (root directory `sales-desk`; `vercel.json`
   is included). Set `VITE_API_URL` only if the API isn't `https://gymbro-application.onrender.com/api`
   (and update `connect-src` in `vercel.json` to match).

## Develop

```
npm install
npm run dev     # http://localhost:8095
npm test        # helper unit tests
npm run build
```

`VITE_API_URL` in `.env.development.local` points the dev build at another API.
