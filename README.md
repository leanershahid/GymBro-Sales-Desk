# GymBro Sales Desk

A small web app for following up GymBro demo requests. The marketing site's "Book a demo" form
saves each request as a **lead** in the GymBro API (the existing `Leads` / `LeadActivities`
tables); the desk is where the team works them.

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
- **All leads**: search, filter by stage/owner, export CSV.
- **Insights**: median first-response time, win rate, pipeline by stage, lost reasons, sources.
- New requests raise an in-app alert (and a desktop notification if allowed); the tab title shows
  how many are waiting. The desk refreshes every minute and when the tab regains focus.

Templates live in `src/lib/templates.js`; stages, lost reasons and outcomes in `src/lib/leads.js`.

## One-time setup

1. **Sales tenant.** In the GymBro app (super admin), create a tenant for the GymBro team, e.g.
   "GymBro Sales", and note its id. Add the sales people as admin or staff users there; staff need
   the **Leads** module.
2. **API settings on Render** (`render.yaml`):
   - `DemoRequests__TenantId` = that tenant's id.
   - `Cors__AllowedOrigins__1` = the marketing site's origin (e.g. `https://gymbro.example`).
   - `Cors__AllowedOrigins__2` = this desk's origin.
   Redeploy the API; the `LeadFollowUpFields` migration adds the new lead columns on startup.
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
