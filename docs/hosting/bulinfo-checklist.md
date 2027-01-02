# Bulinfo cPanel — questions and answers

Questions sent to Bulinfo support (24/7, 02 9699 100); answers received **2026-11-22** and checked
ourselves where marked. The owner's own checks in cPanel on **2026-12-13** (task D3) are in
[What is set up on the server](#what-is-set-up-on-the-server-2026-12-13) below.

| # | Question | Why we need it | Answer |
|---|---|---|---|
| 1 | Which plan supports running **two Node.js applications** at the same time (API + Next.js web), each on its own subdomain? | Web and API are separate Node apps | ✅ **Yes** — two projects can run at the same time on PRO. |
| 2 | Which **Node.js versions** are available in "Setup Node.js App"? We need the current LTS (22 or 24). | Framework requirements | ✅ Checked by the owner in cPanel (2026-11-25): 14.21.3, 16.20.2 (marked "recommended" — **do not use**), 18.20.8, 19.9.0, 20.20.2, 22.23.5, 24.22.3. **Updated 2026-12-13:** 14.21.3, 16.20.2, 18.20.8, 19.9.0, 20.20.2, 22.24.0, **24.24.0** — we use **24.24.0** for both apps (24.22.3 is gone; matches `engines` ≥ 24.11). |
| 3 | Are Node apps managed by **Passenger**? Are idle apps stopped, and after how long? Can we keep the API always running? | Cold starts and background work | ✅ Idle projects are **not stopped**. The web server is **LiteSpeed** (seen on 2026-11-17: `lsws` error pages), which runs Node apps through its own Node.js support. |
| 4 | Is **cron** available, and what is the minimum interval (we want every 5 minutes)? | Batch closing, notifications | ✅ Cron available, **no execution-time limit**; resources count against the account. Every 5 minutes is fine (each `tick` run is short). |
| 5 | **PostgreSQL version**, maximum connections per account, and is remote access possible for running migrations from CI? | Database setup and deploys | ✅ **PostgreSQL 16.15**, up to **100 connections**. Migrations run on the server over SSH as a deploy step (no remote DB access needed). CI now tests on PostgreSQL 16 (D-059). |
| 6 | Memory limit **per process** and per account; any limit on number of processes (`NPROC`) and entry processes (`EP`)? | Next.js and API memory use | ✅ **1.4 GB RAM** and **100 processes** for the **whole account** (shared by web, API, cron, mail). Budget: web ≈ 250–350 MB, API ≈ 150–200 MB, `tick` ≈ 100 MB for seconds — fits; DB pool stays at 5 per app. |
| 7 | **SSH with key authentication** and rsync allowed? | Deploys from GitHub Actions | ✅ **Yes. SSH activated on 2026-12-13:** host **87.121.18.11**, port **1022**, user **`kummieeu`**, login **with a key only** (no password). The private key stays with the owner and, later, in the GitHub Actions secrets — never in the repo. |
| 8 | Are **outgoing HTTPS requests** allowed to any host (payment provider, couriers, Firebase)? | Integrations | ✅ No restrictions on Bulinfo's side; the other side may need our server IP allowed (e.g. the bank's vPOS). Server IP: **87.121.18.11**. |
| 9 | Free **SSL** (Let's Encrypt / AutoSSL) for the main domain and subdomains? | HTTPS everywhere | ✅ Checked 2026-11-17: valid Let's Encrypt certificates on kummie.eu, www, api, admin, mail; http → https redirects on. **2026-12-13:** Let's Encrypt through AutoSSL for kummie.eu, \*.kummie.eu, api.kummie.eu and admin.kummie.eu; Force HTTPS Redirect on for all three domains. |
| 10 | Outgoing email limits (we read ~300/hour) and whether SPF/DKIM/DMARC can be set for our domain. | Order emails reaching inboxes | ✅ Mailboxes hello@, support@, contact@; SPF, DKIM and DMARC (`p=none`) set; test e-mail arrived in the inbox (2026-11-17). |
| 11 | Backup policy: frequency, retention, and how to restore a single database. | Disaster recovery | ✅ Restores (databases and files) through **cPanel → JetBackup 5**: full incremental copies **every day at about 08:30, kept 7 days** (checked 2026-12-13). Because 7 days is short, our own nightly `pg_dump` is **kept 30 days and copied off the server** (task D4). |
| 12 | Server location (country / data centre). | GDPR and latency | ✅ **Data centre in Sofia, Bulgaria** (confirmed 2026-12-13). Written into the privacy draft (`docs/legal/drafts/privacy.md`, sections 4 and 7). |

**Chosen (2026-11-16): PRO, already paid, until 04.10.2027** (D-040). Domain kummie.eu registered
there too; DNS on ns5/ns6.bulinfo.org, MX on the hosting.

## What is set up on the server (2026-12-13)

Checked by the owner in cPanel (task D3). These are the values the deploy (task D4) uses.

| Item | Value |
|---|---|
| SSH | host **87.121.18.11**, port **1022**, user **`kummieeu`**, login **with a key** (the cPanel password is not used for SSH) |
| Home directory | **`/storage/kummieeu`** (not `/home/…`) |
| Document root — kummie.eu (web) | `/storage/kummieeu/public_html` |
| Document root — api.kummie.eu (API) | `/storage/kummieeu/api.kummie.eu` |
| Document root — admin.kummie.eu (admin, static) | `/storage/kummieeu/admin.kummie.eu` |
| HTTPS | Force HTTPS Redirect on for all three; Let's Encrypt (AutoSSL) for kummie.eu, \*.kummie.eu, api.kummie.eu, admin.kummie.eu |
| PostgreSQL | no databases yet; cPanel prefixes database and user names with **`kummieeu_`** (e.g. `kummieeu_kummie`) |
| Node.js | 14.21.3, 16.20.2, 18.20.8, 19.9.0, 20.20.2, 22.24.0, **24.24.0** — we use **24.24.0** for web and API; no applications created yet |
| Cron | no jobs yet; Cron Email is the owner's real address, so **every job writes output only on an error** (otherwise each 5-minute run would send an e-mail) |
| Photos (`MEDIA_DIR`) | **`/storage/kummieeu/kummie-media`** — created, empty; outside every document root and release folder (D-061) |
| Backups | JetBackup 5: full incremental copies every day at about 08:30, kept 7 days; our nightly `pg_dump` kept 30 days and copied encrypted to Hetzner, Germany (D-130) |
| Data centre | Sofia, Bulgaria |

## Owner actions before the first upload

1. ✅ Node versions read (2026-11-25; again 2026-12-13): **24.24.0** — we use it.
2. ✅ cPanel 2FA on (2026-11-25).
3. ✅ SSH activated by Bulinfo (2026-12-13): `ssh -p 1022 kummieeu@87.121.18.11`, key login.
4. ✅ cPanel checked (2026-12-13): home directory, document roots, HTTPS, SSL, PostgreSQL, Node.js,
   cron and backups — table above. **D3 is done.**
5. ✅ Photo folder created **outside** the deployed app: `/storage/kummieeu/kummie-media`; it becomes
   `MEDIA_DIR`, so a new release never deletes product photos (D-061).
6. Next, together (task D4) — step by step in [deploy.md](deploy.md), section 1: create the PostgreSQL database and user in cPanel (`kummieeu_…`), add
   the GitHub deploy key, create the two Node apps on 24.24.0, set their environment variables and
   the cron lines (output only on errors). Check once on the server that photo upload works
   (`sharp` ships a ready-made Linux build; no compiler needed).

## Check on the phone after the first upload

- Online with the phone's storage full, pages open normally and never show "Няма връзка с интернет"
  (found in the review of PR 71, fixed in D19: the page is returned first, the copy is saved after).
- Without a connection: an opened page is still readable, a new one shows the offline page.

## Notes

- Node: the project currently requires Node ≥ 24.11 (`package.json` engines, `.nvmrc`). Nothing in
  the code needs more than Node 22 except that setting; if Bulinfo offers only 22, the engines and
  the build target are lowered and CI checks both.
- PostgreSQL 16 vs 17: local development stays on 17; every migration uses features available
  since PostgreSQL 13 or earlier, and CI runs the database tests on 16 to match production.
