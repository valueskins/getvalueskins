# Deployment

**No staging environment is set up.** Production (section 21, `valueskins.com` and `api.valueskins.com`) is the only deployed environment. Check a change locally before it goes to production. The order of the switch from the live app is in `docs/CUTOVER.md`.

Sections 1 to 15, 17 and 18 were written to put a staging environment (`staging.valueskins.com` and `api-staging.valueskins.com`) on the internet. It was never set up, and they are kept as the steps for setting one up later. Production reuses some of their steps, and section 21 says which. Sections 16, 16a, 19 and 20 apply to production as well.

**Staging is not in `render.yaml`.** `render.yaml` describes production only, so applying it creates production only. To set staging up, create its web service and database by hand in the Render dashboard with the settings in section 18, where "Blueprint" steps appear. Nothing here is done by code: `render.yaml` and `apps/web/vercel.json` describe the setup, and you click through the dashboards below.

Dashboard menu names change often. Where a name below could not be checked against the current dashboard, it says "look for". The values and URLs are exact.

## 1. What you are building

This is the staging environment, which is not set up (see the note at the top).

| Piece           | URL                                  | Where it runs                                                            | Deploys from                      |
| --------------- | ------------------------------------ | ------------------------------------------------------------------------ | --------------------------------- |
| Web (Next.js)   | `https://staging.valueskins.com`     | Vercel, project `valueskins-staging-web`                                 | `main`, root directory `apps/web` |
| API (Express)   | `https://api-staging.valueskins.com` | Render web service `valueskins-api-staging` (paid, always-on, Singapore) | `main`, after CI passes           |
| Database        | internal only                        | Render Postgres `valueskins-staging-db` (free plan, Singapore)           | created by the Blueprint          |
| Email           | from `notifications@valueskins.com`  | Resend                                                                   | -                                 |
| Payments        | test mode only                       | Razorpay                                                                 | -                                 |
| Instagram login | tester accounts only                 | Meta app in Development mode                                             | -                                 |

Cookies: the web app and the API are both under `valueskins.com`, so the session cookie (`vs_session_staging`, domain `.valueskins.com`, Secure, SameSite=Lax) is sent between them.

## 2. Before you start

Accounts and access you need:

- GitHub: admin on `valueskins/getvalueskins` (to install the Render and Vercel apps).
- Render account with a payment method (the API service is paid).
- Vercel account. Vercel's free Hobby plan is for personal, non-commercial use; check Vercel's terms and use a paid plan for a company project.
- Meta developer account (developers.facebook.com).
- Razorpay account, test mode (Route is not used).
- Resend account.
- Access to the DNS records of `valueskins.com`.
- An Instagram **Professional** (Business or Creator) account to use as a tester. A personal account cannot sign in.

Values you will collect (write them down in a private place, never in the repo):

| Value                                    | You get it in |
| ---------------------------------------- | ------------- |
| Instagram app id, Instagram app secret   | section 5     |
| Meta app secret                          | section 5     |
| Razorpay test key id and key secret      | section 6     |
| Razorpay webhook secret (you make it up) | section 6     |
| Resend API key                           | section 7     |
| Company address and state                | you know them |

Start section 7 (Resend) early: DNS verification can take from minutes to hours.

## 3. Merge to main

`render.yaml` and `apps/web/vercel.json` must be on `main` before you create anything, because both platforms read `main`. Merge the pull request that added them, then continue.

## 4. Check the local build (optional, 2 minutes)

```bash
pnpm install
pnpm typecheck && pnpm lint && pnpm test && pnpm build
```

All four must pass; CI runs the same commands.

## 5. Meta app (Instagram login)

1. Go to developers.facebook.com, **My Apps**, **Create App**. Choose the business-type app. Name it `ValueSkins`.
2. Add the **Instagram** product, then open **Instagram > API setup with Instagram login**. Look for the section called **Set up Instagram business login**, then **Business login settings**.
3. Copy these two values (the Instagram app id is **not** the Meta app id):
   - **Instagram app ID** is `INSTAGRAM_APP_ID`.
   - **Instagram app secret** (click Show) is `INSTAGRAM_APP_SECRET`.
4. In **Business login settings**, fill in:
   - **OAuth redirect URIs:** `https://api-staging.valueskins.com/api/auth/instagram/callback` (exact match: https, no trailing slash).
   - **Deauthorize callback URL:** `https://api-staging.valueskins.com/api/meta/deauthorize`
   - **Data deletion request URL:** `https://api-staging.valueskins.com/api/meta/data-deletion`

   Click Save. If you start with Facebook's own screens and cannot find these fields, search the dashboard for "Deauthorize callback URL".

5. Open **App settings > Basic**:
   - Copy **App secret** (click Show) as `META_APP_SECRET`.
   - Set **Privacy policy URL** to `https://staging.valueskins.com/privacy` (do this after section 10 makes the page live; Meta may check that the URL loads).
   - Fill the **App icon** (1024x1024), **Category**, and a **Business email** when you prepare the review (section 15).
6. Add your tester: **App roles > Roles**, add your Instagram account under **Instagram Testers** (look for "Add Instagram testers"). Then open the Instagram app on the tester account: **Settings > Apps and websites > Tester invites**, and accept.
7. Leave the app in **Development** mode. Only people with a role on the app (including Instagram testers) can sign in until Meta approves the app review.

Which secret signs Meta's callbacks is not stated in Meta's docs. The API accepts a `signed_request` signed with either `META_APP_SECRET` or `INSTAGRAM_APP_SECRET`, so both must be set.

## 6. Razorpay (test mode)

1. In the Razorpay dashboard, switch to **Test Mode**.
2. Open **Accounts & Settings** and look for **API keys** (under Website and app settings). Generate a **test** key. Copy:
   - Key id (starts with `rzp_test_`) is `RAZORPAY_KEY_ID`. The web app opens Checkout with the key the fee order returns, so it always matches the server, and the web needs no Razorpay variable.
   - Key secret (shown once) is `RAZORPAY_KEY_SECRET`.
3. Make up a webhook secret: run `openssl rand -hex 32` and keep the result. It is `RAZORPAY_WEBHOOK_SECRET`.
4. The webhook: the API now has `POST /api/webhooks/razorpay`, so register it once the API is deployed (section 8):
   - **Accounts & Settings > Webhooks > + Add New Webhook** (make sure Test Mode is on).
   - **Webhook URL:** `https://api-staging.valueskins.com/api/webhooks/razorpay`
   - **Secret:** the value from step 3. Same value as the Render variable.
   - **Alert email:** `valueskinsfounder@gmail.com`
   - **Active events** to tick: `payment.captured`, `payment.failed`, `order.paid`. Only the commission goes through Razorpay (the advance and final are direct UPI payments), so no transfer or Route events are needed. Any other event is stored and ignored.
   - In test mode Razorpay may ask for an OTP; its docs give `754081` for test mode.
5. Payment capture must be **automatic** (**Accounts & Settings**, the payment capture setting). The API creates Orders without a capture flag; with manual capture, payments stop at `authorized` and the API answers "not captured" instead of moving the deal.

The API refuses to start if `RAZORPAY_KEY_ID` does not start with `rzp_test_` on staging. Never put a live key on staging.

## 7. Resend (email)

1. In Resend, **Domains > Add Domain**: `valueskins.com`. Pick the region closest to India if it asks.
2. Resend shows DNS records. You will add them in section 10 (copy them exactly as shown; do not retype). They are normally a DKIM TXT record at `resend._domainkey`, an SPF TXT record, and an MX record on a `send` subdomain.
3. Click **Verify** once the DNS records exist (section 10).
4. **API Keys > Create API Key**, permission "Sending access", domain `valueskins.com`. Copy it as `RESEND_API_KEY` (shown once).

Until the domain is verified, sends fail and are recorded as FAILED in the `email_log` table; nothing crashes.

## 7a. Brevo (overflow when Resend is over its limit)

The Resend free plan stops at 100 emails a day. The Brevo free plan sends 300 a day, so Brevo takes over, one email at a time, when Resend refuses because of its daily, monthly or rate limit or fails on its side (HTTP status 500 to 599). Any other Resend error is final and is not sent again. This is optional: with `BREVO_API_KEY` empty, nothing changes.

1. In Brevo, create an account, then add and verify the sender: the domain `valueskins.com` (or at least the address in `EMAIL_FROM`). Brevo shows the DNS records to add; copy them exactly as shown (section 10 says where records go). Without a verified sender, Brevo refuses every send, and the email is recorded as FAILED with both errors. (Brevo's menu names change: use its documentation at `developers.brevo.com` if a name here is not found.)
2. Create an API key in Brevo's dashboard (the SMTP and API section). Copy it as `BREVO_API_KEY` (shown once).
3. Set `BREVO_API_KEY` in the Render dashboard (production: a prompted variable) and restart the service. Never commit it.
4. Check: in a deal's admin page, the **Emails** list shows "Sent by Resend" or "Sent by Brevo" under each email. A wrong `RESEND_API_KEY` does not test the overflow: a rejected key is a final error and is not sent again.

The `email_log.provider` column needs migration 0013: run `pnpm db:migrate` against the database before deploying this version (section 21.4).

## 8. Render (API and database)

> `render.yaml` no longer contains staging (see the top of this file). The Blueprint steps below show how staging was set up and which settings it has. To recreate it, create the web service and the Postgres database by hand in the dashboard with the same settings.

1. In Render, **New > Blueprint**.
2. Connect GitHub and pick `valueskins/getvalueskins`. Branch `main`. Render reads `render.yaml`.
3. Render lists the web service `valueskins-api-staging` and the database `valueskins-staging-db`, and asks for the variables marked "sync: false". Enter them:

   | Variable                   | Value                                                                                 |
   | -------------------------- | ------------------------------------------------------------------------------------- |
   | `INSTAGRAM_APP_ID`         | from section 5                                                                        |
   | `INSTAGRAM_APP_SECRET`     | from section 5                                                                        |
   | `META_APP_SECRET`          | from section 5                                                                        |
   | `RAZORPAY_KEY_ID`          | from section 6 (`rzp_test_...`)                                                       |
   | `RAZORPAY_KEY_SECRET`      | from section 6                                                                        |
   | `RAZORPAY_WEBHOOK_SECRET`  | from section 6 step 3                                                                 |
   | `RESEND_API_KEY`           | from section 7                                                                        |
   | `BREVO_API_KEY`            | optional, from section 7a: leave it unset on staging unless you test the overflow     |
   | `ADMIN_INSTAGRAM_USER_IDS` | `none` for now (you set the real id in section 14)                                    |
   | `COMPANY_ADDRESS`          | the company address                                                                   |
   | `COMPANY_STATE`            | the company state, for example `Karnataka`                                            |
   | `COMPANY_GSTIN`            | the company GSTIN. Staging charges GST at 18%, so the API refuses to start without it |
   | `COMMISSION_SAC_CODE`      | the SAC code your CA confirms (SPEC 21)                                               |

4. Click **Deploy Blueprint** (or **Apply**). If Render rejects `plan: free` on the database, open Render's Blueprint spec page, find the current identifier for the free Postgres plan, and change that one line in `render.yaml`. Do not switch to a paid tier by accident. If it rejects the web plan `0.5c-512mb`, use the identifier Render's compute plans page lists for the 512 MB, 0.5 CPU plan (formerly "Starter").
5. Wait for the first deploy. The build installs, builds `packages/shared` and the API; the pre-deploy command then runs the database migrations; the service starts only when `/healthz` answers.
6. Open the service page and copy its default address, for example `https://valueskins-api-staging.onrender.com`. Check `<that address>/api/health`: it must show `{"ok":true}`.

**Migration 0011 (indexes).** It creates five indexes on `deals` (composite and partial, SPEC 15) and then drops the three single-column ones they replace. It only builds indexes, so it is safe to run while the app serves; on a large table it takes seconds.

**Migration 0010 (one open dispute per deal).** It adds a unique index so a deal has at most one open dispute. Before it does, it marks every extra open dispute on the same deal as resolved with the resolution "Closed automatically when one open dispute per deal became the rule.", keeping the newest one open. Staging may have such rows from testing. Nothing is emailed, and the closed disputes are still listed in the admin views.

If the deploy fails, open the **Logs** tab. A line starting `Invalid environment configuration` names the missing or wrong variable. A line starting `Startup guard failed` means a safety rule stopped the API on purpose (for example a live Razorpay key on staging, or `EMAIL_TRANSPORT=console` in production).

## 9. Vercel (web)

1. In Vercel, **Add New > Project**, import `valueskins/getvalueskins`.
2. **Root Directory:** click Edit and choose `apps/web`. Leave "Include source files outside of the Root Directory" enabled (the app imports `packages/shared`).
3. **Framework Preset:** Next.js. Leave the build and install commands alone: `apps/web/vercel.json` sets them.
4. Name the project `valueskins-staging-web`.
5. **Environment Variables** (add each for the Production environment):

   | Variable                       | Value                                |
   | ------------------------------ | ------------------------------------ |
   | `NEXT_PUBLIC_API_URL`          | `https://api-staging.valueskins.com` |
   | `NEXT_PUBLIC_ENABLE_DEV_LOGIN` | `true`                               |

6. Click **Deploy**. Then in **Settings > General**, set **Node.js Version** to `22.x`. In **Settings > Git**, check that **Production Branch** is `main`.
7. **Settings > Domains > Add Domain:** `staging.valueskins.com`. Vercel shows a CNAME value for this project. Copy it for section 10.

Variables starting `NEXT_PUBLIC_` are baked in at build time. The web project also takes an optional `NEXT_PUBLIC_SENTRY_DSN` (section 12a). After changing one, redeploy (**Deployments > ... > Redeploy**).

Pull request preview deployments on their own `*.vercel.app` address are build checks only: that address is not `WEB_ORIGIN`, the session cookie is set for `.valueskins.com`, and the Instagram callback sends you back to `WEB_ORIGIN`, so sign-in cannot work there. This is decided, not a gap: sign-in is tested on `staging.valueskins.com` only. To try a web branch with sign-in, serve it there for a while (section 9a).

"Sign in with email" on the home page follows the API's `GET /api/config` (`authEmailEnabled`, from Render's `AUTH_EMAIL_ENABLED`). There is no web variable for it. The project needs only the two variables above: delete any other `NEXT_PUBLIC_` variable it still has in **Settings > Environment Variables**.

## 9a. Checking a web branch on staging

Use this to check a web branch with real sign-in before it is merged. It is the only way to test sign-in on a branch: `*.vercel.app` previews cannot sign in (section 9). While it runs, `staging.valueskins.com` serves the branch instead of `main`. Nothing changes on Render or Meta.

1. In Vercel, project `valueskins-staging-web`, **Settings > Environment Variables**: make sure the two variables in step 5 above also exist for the **Preview** environment, with the same values. You can limit them to the branch (Vercel lets you scope a Preview variable to one Git branch). Then redeploy the branch's latest preview, because `NEXT_PUBLIC_` values are baked in at build time.
2. **Settings > Domains > `staging.valueskins.com` > Edit**: connect the domain to the **Preview** environment and enter the branch name in **Git Branch** (for example `feat/web-shell`). Save. Each new push to the branch now updates `staging.valueskins.com`. To pin one deployment instead, `vercel alias set <deployment-url> staging.valueskins.com` works too.
3. Check sign-in on `https://staging.valueskins.com`: section 13 steps 2 to 10.
4. When you are done, edit the domain again and connect it back to **Production** (branch `main`). Check that `staging.valueskins.com` shows `main` again.

Pushes to the branch while it holds the domain go live on staging straight away, so tell anyone else testing staging first.

## 10. DNS records

Add these where the DNS for `valueskins.com` is managed. Lower the TTL (for example 300 seconds) first if your provider lets you.

| Name               | Type                    | Value                                                        | Where the value comes from        |
| ------------------ | ----------------------- | ------------------------------------------------------------ | --------------------------------- |
| `api-staging`      | CNAME                   | the Render address from section 8 step 6, without `https://` | Render service page               |
| `staging`          | CNAME                   | the value Vercel showed in section 9 step 7                  | Vercel project, Domains           |
| the Resend records | as shown (TXT, TXT, MX) | as shown                                                     | Resend, Domains, `valueskins.com` |

Rules:

- Remove any `AAAA` record on `api-staging` (Render uses IPv4).
- Do not turn on a proxy (for example Cloudflare orange cloud) for these two names unless you know the proxy chain; the API's client-IP handling assumes Render's own proxy (section 19).
- Add the Resend records exactly as Resend displays them, including the host names.

Then:

1. **Render:** service > **Settings > Custom Domains**. The Blueprint already lists `api-staging.valueskins.com`. Click **Verify**. Render then issues the HTTPS certificate on its own.
2. **Vercel:** **Settings > Domains** shows `staging.valueskins.com` turn valid. HTTPS is automatic.
3. **Resend:** **Domains > valueskins.com > Verify**.

Check from your computer:

```bash
dig +short CNAME api-staging.valueskins.com
dig +short CNAME staging.valueskins.com
curl -s https://api-staging.valueskins.com/api/health
curl -sI https://staging.valueskins.com/privacy | head -1
```

The third prints `{"ok":true}` and the fourth `HTTP/2 200`.

## 11. Finish the Meta settings that need live URLs

Now that `https://staging.valueskins.com/privacy` loads, set it as the **Privacy policy URL** in **App settings > Basic** (section 5 step 5).

Optional check that the callbacks are reachable and that signatures verify (uses an app secret from your own shell, never committed):

```bash
SECRET='paste the Instagram app secret or the Meta app secret' node -e '
const c = require("crypto");
const p = Buffer.from(JSON.stringify({ algorithm: "HMAC-SHA256", issued_at: Math.floor(Date.now() / 1000), user_id: "deploy-check" })).toString("base64url");
console.log(c.createHmac("sha256", process.env.SECRET).update(p).digest("base64url") + "." + p);
' > /tmp/signed_request.txt

curl -s -X POST https://api-staging.valueskins.com/api/meta/deauthorize \
  --data-urlencode "signed_request=$(cat /tmp/signed_request.txt)"
rm /tmp/signed_request.txt
```

Expected: `{"ok":true}`. A bad signature gives `403 INVALID_SIGNED_REQUEST`.

## 12. Razorpay webhook

Register it in section 6 step 4. To check it end to end, pay a commission (section 13 step 12) and watch the payment become `CAPTURED` from the webhook.

Razorpay's dashboard shows each delivery and its response code. A healthy delivery answers `200`. A `400` means the signature did not match: the `RAZORPAY_WEBHOOK_SECRET` on Render and the secret in the webhook form differ. A processing problem does not change the `200`: it is recorded on the event row and emailed to `DISPUTE_EMAIL` (which is `SUPPORT_EMAIL` unless you set it) as an "Admin alert".

## 12a. Sentry (optional, errors only)

Sentry is off until you give it a DSN. It receives errors only: no performance data, no replays, no sessions. Before an event leaves, the user and IP, request headers, cookies, bodies and query strings, breadcrumbs, stack variables, emails, UPI IDs, bank-account-shaped numbers, PAN, IFSC and tokens are removed (`packages/shared/src/scrub.ts`; the same scrubber cleans the logs).

1. In Sentry, create two projects: **Node.js** (the API) and **Next.js** (the web app). A DSN is a public ingest URL, not a secret; copy each.
2. Render > the API service > **Environment**: `SENTRY_DSN` = the Node project's DSN. Save (it redeploys).
3. Vercel > the web project > **Settings > Environment Variables**: `NEXT_PUBLIC_SENTRY_DSN` = the Next.js project's DSN. Redeploy the project (the value is baked in at build time).
4. Check the API. In the Render **Shell**:

   ```bash
   pnpm --filter @valueskins/api exec node -e "import('./dist/observability/sentry.js').then(async (m) => { m.initSentry(process.env.SENTRY_DSN, 'staging'); m.captureError(new Error('Sentry test from DEPLOYMENT 12a'), 'manual test'); await m.flushSentry(); console.log('sent'); })"
   ```

   It prints `sent`, and the error appears in the Node project within a minute.

5. Check the web app. Open `https://staging.valueskins.com`, the browser's developer tools, **Console**, and run `setTimeout(() => { throw new Error('Sentry web test') })`. The error appears in the Next.js project, and the console shows no "Content Security Policy" error.
6. Open one of the events. It must show no email address, UPI ID, cookie, user or IP. If it does, turn Sentry off (blank both variables) and tell engineering.

To turn it off: blank `SENTRY_DSN` and `NEXT_PUBLIC_SENTRY_DSN` and redeploy. See `docs/RUNBOOK.md` for what to do with the errors.

## 13. Verification run-through

Do these in order on a clean browser profile. This is the "done" check for staging.

1. `https://api-staging.valueskins.com/api/health` shows `{"ok":true}` over HTTPS.
2. `https://staging.valueskins.com/` loads over HTTPS and shows "Sign in with Instagram", and "Sign in with email" under it (staging only: it follows `AUTH_EMAIL_ENABLED`).
3. `/how-it-works`, `/terms`, `/privacy`, `/refunds` and `/contact` load without signing in. Yellow "Not in this version" boxes mark passages about things the app does not do yet; they never show on a production build. `/no-such-page` shows the 404 page.
4. `https://staging.valueskins.com/dev/login`: enter a username, pick a role, click **Sign in**. You land on `/onboarding`. Click **Sign out** at the top.
5. **Email sign-in:** **Sign in with email**, enter your email, **Send code**. The email arrives from `notifications@valueskins.com` (check spam). Enter the code. You land on `/onboarding` at "Connect your Instagram". Click **Sign out**.
6. **Instagram sign-in:** **Sign in with Instagram** with the tester account. Approve the permission. You land on `/onboarding` at "Is this you?", showing the picture, name, username, account type, followers, posts, engagement and bio.
7. A personal Instagram account, or any account that is not Business or Creator, lands on `/login?error=account_type_unsupported`: "This Instagram account cannot sign in" with the "How to switch" steps. An Instagram **Business** account signs in as a brand and a **Creator** account as a creator, with no account type question.
8. In Render, **Logs** shows requests and no errors.
9. **Creator onboarding.** Sign in with a Creator Instagram account (or dev login as a creator):
   1. "Is this you?": check the details, click **This is me**. There is no account type question: the role comes from the Instagram account type. (An email-only account is asked to **Connect Instagram** first and cannot finish setting up until it does.)
   2. **Add your email**, **Send link**. The page shows "Check your inbox", and **Send the link again** counts down from 60 seconds. Open the emailed link in the same browser: "Email confirmed". Click **Continue**. To check the other case, send a new link and open it in a private window: it also says "Email confirmed", asks you to go back to the first browser, and does not sign you in there.
   3. **Your profile:** name, city, age (18 to 99) and gender, and tick "I am 18 or older". **Save profile**. It saves once and is then locked.
   4. **Get paid by UPI:** a bank account number, PAN or IFSC code in the UPI ID field is explained at once. Enter a UPI ID such as `yourname@okaxis`, the name on the account, tick the consent box, **Save UPI ID** (or **Do this later**). You land on **Deals**.
   5. **Settings** shows the email as verified, the profile read-only with "write to us", the UPI ID masked like `yo•••@okaxis` with the name and consent date, and the Instagram numbers. The full UPI ID never appears again. `GET /api/me/payout-upi` returns the same masked form.
   6. Opening `/campaigns` as a creator shows the 404 page.
10. **Brand onboarding.** Sign in with a Business Instagram account (or dev login as a brand): the same steps, with brand name, city, website and an optional hiring pitch, then **Billing details** (a GSTIN, if entered, must be valid). **Save and finish** lands on **Campaigns**, with **Post a deal** in the top bar. `/deals` shows the 404 page. **Sign out** from the menu under your username goes back to the home page.
11. **A full deal on the screens, in two browsers (the web done check).** Use two browsers, or one normal window and one private window, so the brand and the creator are signed in at the same time. Keep both open side by side: every step below should appear in the other window within a second or two, without a reload, with a short note at the top right.
    1. **Brand: post.** Sign in as a Business account (or dev login as a brand with billing details). **Post a deal**: a title, **Insert template**, a budget (commas appear as you type, and the breakdown shows from ₹2,000.00, the minimum `GET /api/config` returns), and three dates from the calendars. Leave the page and come back: "You have changes saved on this device" offers them back. **Publish**, read the confirm, **Publish**. The deal page opens on "Confirm one creator".
    2. **Creator: apply.** Sign in as a Creator account with a UPI ID saved. **Deals** shows "1 new deal" at the top; press it. Open the deal, **Apply**, confirm. The button turns to Applied, and **Applications** lists it.
    3. **Brand: confirm.** The applicant appears without a reload. **Confirm**, read the amounts, confirm. The creator's page shows "Waiting for ... to pay the ValueSkins fee".
    4. **Brand: the fee.** **Pay ValueSkins fee: ₹885.00** opens Razorpay Checkout (test mode). Close it once: "Checkout closed. Nothing was charged." Then pay with a test card or test UPI ID from Razorpay's test-payment page. The page shows "Fee paid" and moves on; the tax invoice appears under Documents.
    5. **Brand: the advance by UPI.** The panel shows the creator's full UPI ID and name, **Pay with UPI app** and a QR code. On a phone, scan the code or open the link: the UPI app must show the creator's name and exactly the advance. **You do not need to send money**: close the app, enter any reference of 6 to 40 characters, **I have paid**.
    6. **Creator: confirm.** "The brand says it paid ... to cr•••@...". Press **Not received** once, with a reason: the brand sees the reason and the struck-through record, and records again. Then **I received it**: both pages move to Advance confirmed.
    7. **Creator: share.** A non-Drive link is refused ("Must be a Google Drive link"). Share a Google Drive link.
    8. **Brand: review.** **Suggest changes**, write what should change, send. The creator sees the feedback, shares a new link, and the brand **Approve**s (the confirm names the final amount).
    9. **The final.** The brand pays and records the final the same way; the creator confirms. Both pages show "This deal is complete", the four documents, and **Download deal record**.
    10. **On a phone width** (390 px) the pages fit without sideways scrolling, the sections fold, and the steps show as "Step 4 of 9".

11a. **The same deal through the API (curl, optional).** Useful when a screen misbehaves, to tell a web problem from an API one. You need `curl` and `jq`, two email addresses you can read (one brand, one creator), and a Render **Shell** for the payout fallback. Each person gets a cookie file, so run everything in one terminal session:

    ```bash
    API=https://api-staging.valueskins.com/api
    ORIGIN=https://staging.valueskins.com
    # call METHOD PATH COOKIEFILE [JSON]  (Origin is required on every non-GET request)
    call() { curl -sS -X "$1" "$API$2" -H "Origin: $ORIGIN" -H 'Content-Type: application/json' -b "$3" -c "$3" ${4:+-d "$4"}; echo; }

    # 1. Sign in with dev login (staging only). In dev login the role stands in for the Instagram account type.
    call POST /dev/login brand.jar '{"username":"test_brand","role":"BRAND"}'
    # 2. Onboard the brand: verified email (open the emailed link, copy the token from its address), profile (saved once), billing.
    call POST /me/email brand.jar '{"email":"brand-test@example.com"}'
    call POST /me/email/verify brand.jar '{"token":"PASTE-THE-TOKEN"}'
    call PUT /me/profile brand.jar '{"name":"Test Brand","city":"Bengaluru","website":"https://brand.example","adultConfirmed":true}'
    call PUT /me/billing brand.jar '{"billingName":"Test Brand Pvt Ltd","billingAddress":"1 Main Road, Bengaluru","billingState":"Karnataka"}'
    # 3. Do the same for the creator: role CREATOR, creator.jar, a second email, and a profile of
    #    {"name":"Test Creator","city":"Pune","age":24,"gender":"FEMALE","adultConfirmed":true}. No billing.

    # 4. Read the public config the web app will use.
    curl -sS $API/config

    # 5. Brand: create a draft, edit it, publish it. Deadlines must be in the future (a deadline is 23:59:59 IST on that date).
    DEAL=$(call POST /deals brand.jar '{"title":"Test deal"}' | jq -r .deal.id)
    call PATCH /deals/$DEAL brand.jar "{\"description\":\"Content type: 3 posts\",\"budgetRupees\":10000,\"applicationDeadline\":\"$(date -d '+3 days' +%F)\",\"contentUploadDeadline\":\"$(date -d '+10 days' +%F)\",\"dealDeadline\":\"$(date -d '+15 days' +%F)\"}"
    call POST /deals/$DEAL/publish brand.jar '{}'          # status OPEN, breakdown frozen, email 1 arrives

    # 6. Creator: the deal is in the feed; see whether Apply is allowed.
    call GET /deals/feed creator.jar
    call GET /deals/$DEAL creator.jar                       # allowedActions[].reason says why Apply is disabled
    ```

    The creator can only apply once they have saved a UPI ID, name and consent (section 13 step 9). With curl, using the creator's cookie file:

    ```bash
    call PUT /me/payout-upi creator.jar '{"vpa":"test.creator@okaxis","name":"Test Creator","consent":true}'   # answers the masked ID
    ```

    Then continue:

    ```bash
    # 7. Creator applies; brand sees the applicant and confirms.
    call POST /deals/$DEAL/applications creator.jar '{}'    # email 2 goes to the brand
    APP=$(call GET /deals/$DEAL/applications brand.jar | jq -r '.items[0].id')
    call POST /applications/$APP/confirm brand.jar '{}'     # deal CONFIRMED, email 3 goes to the creator
    call GET /deals/$DEAL brand.jar                         # status CONFIRMED, creatorPayoutSet true
    call GET /users/$(call GET /me creator.jar | jq -r .user.id)/resume brand.jar
    ```

    Expected: every call answers with JSON and no `error`; the deal ends `CONFIRMED`; emails 1, 2 and 3 arrive; a second `confirm` answers `409`. To cancel instead: `call POST /deals/$DEAL/cancel brand.jar '{"reason":"changed plans"}'` while the deal is `OPEN` or `CONFIRMED`. Once the fee is paid (`COMMISSION_PAID` onward) the brand's cancel answers `409 CANCELLATION_NOT_POSSIBLE`; only an admin can cancel then (section 13 step 13).

12. **The three payments (test mode).** Prerequisites: step 11 done so a deal is `CONFIRMED` with a creator who has saved a UPI ID (step 9); the webhook from section 6 step 4 registered with the payment events ticked; automatic capture on (section 6 step 6). The commission uses a Razorpay test card or test UPI id from Razorpay's test-payment page; nothing real is charged. The advance and final are paid outside Razorpay and need no money to move.

    In a Render **Shell**, define a small query helper once:

    ```bash
    q() { pnpm --filter @valueskins/api exec node -e "const {Pool}=require('pg');const p=new Pool({connectionString:process.env.DATABASE_URL});p.query(process.argv[1]).then(r=>{console.log(JSON.stringify(r.rows,null,1));return p.end()})" "$1"; }
    DEAL=PASTE-THE-DEAL-ID
    ```

    1. **Fee.** Signed in as the brand in a browser, open `https://staging.valueskins.com/deals/<DEAL>`. Click **Pay ValueSkins fee: ...**, pay in Checkout. Expected: the page says "Fee paid", the deal moves to `COMMISSION_PAID`, and the brand and creator get an email. If the page shows an error, `q "select * from webhook_events order by received_at desc limit 5"` shows what Razorpay sent and any error.
    2. **Advance: pay the creator by UPI, record it, the creator confirms.** The advance is not paid through Razorpay. The brand pays the creator's UPI ID itself, and the creator confirms the money arrived; that confirmation is what moves the deal. With the deal in `COMMISSION_PAID`:

       ```bash
       call GET /deals/$DEAL/direct-payment brand.jar          # the amount, the creator's name and UPI ID, upiUri, "blocked" if not payable
       call POST /deals/$DEAL/direct-payment brand.jar '{"stage":"ADVANCE","reference":"TEST12345678"}'   # records it; the deal does not move; email 17 to the creator
       call GET /deals/$DEAL creator.jar                       # directPayments[0].id, status AWAITING_CONFIRMATION, action CONFIRM_PAYMENT_RECEIVED
       DP=PASTE-THE-RECORD-ID
       call POST /direct-payments/$DP/confirm creator.jar '{}' # ADVANCE_PAID, email 5 to both with the payment record PDF
       ```

       To try the other path first, say it did not arrive: `call POST /direct-payments/$DP/not-received creator.jar '{"reason":"Nothing arrived"}'` (emails 18 and an admin alert; the deal stays in `COMMISSION_PAID`), then record again with another reference.

    3. **Check the UPI link and QR code on a phone.** Open `https://staging.valueskins.com/deals/<DEAL>` as the brand while the advance is due. It shows the payee name, the UPI ID, the amount, **Pay with UPI app** and a QR code. Scan the QR code, or open the link on a phone with a UPI app: the app must show the creator's name on the account and exactly the advance amount. **You do not need to send the money**: close the app, then record any reference (6 to 40 characters) and confirm as the creator.
    4. **Upload and approve.** With the deal in `ADVANCE_PAID`:

       ```bash
       call POST /deals/$DEAL/content creator.jar '{"link":"https://drive.google.com/file/d/test/view"}'   # CONTENT_UPLOADED, email 6 to the brand
       call POST /deals/$DEAL/approve brand.jar '{}'                                                        # APPROVED, email 8 to the creator
       ```

       To try a revision first: `call POST /deals/$DEAL/feedback brand.jar '{"feedback":"Please reshoot the intro"}'` (email 7), then upload again.

    5. **Final: the same, with `"stage":"FINAL"`.** `GET /deals/$DEAL/direct-payment` now returns the final; record it and confirm as the creator. Expected: `COMPLETED`, email 9 to both with the final payment record attached, then email 10 with the deal report.
    6. **The four PDFs.** Download them as the brand (or the creator) and open them:

       ```bash
       for kind in commission-invoice advance-payment-record final-payment-record adp; do curl -sS -b brand.jar -o "$kind.pdf" "$API/deals/$DEAL/documents/$kind"; done
       ```

       Expected: four PDFs with the rupee sign showing, the numbers `VS/...` on the invoice and `VS-PR/...` on the two payment records, and the wording "Paid directly by the brand to the creator by UPI. ValueSkins did not receive or hold this money." on the records. The creator's UPI ID is masked on every document, and the deal report lists every direct payment, a not-received one included. `call GET /deals/$DEAL/emails brand.jar` and `call GET /deals/$DEAL/events brand.jar` show the deal's communication history and timeline.

    The `adp` document is the deal record: its PDF is titled "ValueSkins Deal Record" and downloads as `ValueSkins-Deal-Record-<short id>.pdf`, and email 10 is "Deal record ready". Emails and PDFs say "ValueSkins fee", never "commission". The deal's `documents` list (`GET /api/deals/$DEAL`) gives the number and date of each document that exists.

    Deals paid through Route before Prompt 13 have no payment records: use a fresh deal. On staging the commission document is a GST tax invoice: ₹750 plus 18% GST is ₹885.

    The fee is the only Razorpay payment: `q "select type, amount_paise, status from payments where deal_id = '$DEAL'"` shows the commission as `CAPTURED`, and `direct_payments` holds the other two: `q "select stage, amount_paise, reference, confirmed_at, disputed_at from direct_payments where deal_id = '$DEAL' order by recorded_at"`. The three amounts add up to the budget.

13. **Disputes and the admin screens.** In the browser, signed in with the Instagram account listed in `ADMIN_INSTAGRAM_USER_IDS` (section 14), `https://staging.valueskins.com` opens on `/admin/deals`, with the "Admin" tag. Check, in order:

    - **Deals:** pick a status, and type the first letters of a deal's short id (any case). Previous and Next page through the list. An unknown id says "No deals start with ...".
    - **A deal:** open one from step 11 or 12. Fee payment shows the Razorpay ids and the tax invoice number; UPI records show every record, masked; Emails lists each email with its address. Press **Resend** on one: a note says "Email sent again", and the email arrives again.
    - **A dispute:** as the brand or the creator of that deal, press **Raise a dispute** on its deal page. As the admin, **Disputes** shows it under Open. Open it, write a resolution, **Mark resolved**: both sides get email 15b, the dispute moves to Resolved, and the deal does not change.
    - **Cancel:** on a deal between Fee paid and Approved, **Cancel deal** asks for a note and an optional refund reference, then both sides get email 11. On any other deal the button is disabled with the reason.
    - **Not an admin:** sign in as a brand or a creator, or sign out, and open `/admin/deals`: the 404 page.

    The same checks with curl, for when the screens are not deployed. Needs a deal from step 12 (any status from `COMMISSION_PAID`), and your admin session: sign in at `https://staging.valueskins.com` with the Instagram account listed in `ADMIN_INSTAGRAM_USER_IDS` (section 14), then copy the value of the `vs_session_staging` cookie from the browser's developer tools (Application > Cookies). Admin accounts are Instagram accounts: an email-only account is never an admin. Every admin route answers 404 to anyone else, so a 404 on the first call means the cookie or the admin id is wrong.

    ```bash
    ADMIN_SESSION=PASTE-THE-COOKIE-VALUE
    # acall METHOD PATH [JSON]
    acall() { curl -sS -X "$1" "$API$2" -H "Origin: $ORIGIN" -H 'Content-Type: application/json' -H "Cookie: vs_session_staging=$ADMIN_SESSION" ${3:+-d "$3"}; echo; }

    # 1. Raise a dispute as the brand or the creator. Email 15 goes to DISPUTE_EMAIL with both parties in CC.
    call POST /deals/$DEAL/disputes brand.jar '{"subject":"Test dispute","description":"Checking the admin flow"}'

    # 2. Resolve it as the admin. Email 15b goes to both parties.
    acall GET '/admin/disputes?status=OPEN'
    DISPUTE=PASTE-THE-DISPUTE-ID
    acall POST /admin/disputes/$DISPUTE/resolve '{"resolution":"Checked and settled","refundReference":"rfnd_test_1"}'

    # 3. Find a deal, see everything about it, and force-cancel a stuck one (COMMISSION_PAID to APPROVED). Email 11 goes to both parties.
    acall GET '/admin/deals?q=SHORTID'                     # the short id is on the deal and in every email
    acall GET /admin/deals/$DEAL
    acall POST /admin/deals/$DEAL/cancel '{"note":"Creator unreachable; refunded in the Razorpay dashboard","refundReference":"rfnd_test_1"}'

    # 4. Resend any email (the id is in /admin/deals/$DEAL, "emails"). Invoices and payment records are attached again.
    acall POST /admin/emails/PASTE-THE-EMAIL-ID/resend '{}'
    ```

    The API never moves money. The advance and final are paid by the brand directly to the creator, so an admin who cancels a deal records any refund the parties arranged in the cancel or resolve call (the optional reference); the commission is refunded by hand in the Razorpay dashboard, if at all. `/admin/deals/$DEAL` lists every direct payment, a not-received one included.

14. **Scheduled jobs.** The API runs thirteen jobs on a timetable in Indian time (SPEC 14). There is nothing to set up: they start with the service, and each run writes one log line, `job finished` (or `job skipped` or `job failed`), with `job`, `status`, `durationMs` and counts such as `selected` and `sent`. Read them in Render, **Logs**, by searching for `"job"`. `webhook-sweeper` runs every hour, `instagram-refresh` runs at 08:15, `cleanup` at 08:30, `shipping-address-sweep` at 08:45, `fee-reminder`, `shipping-address-reminder`, `shipping-overdue`, `return-due-reminder`, `return-confirm-reminder`, `payment-due-reminder` and `review-reminder` at 10:00, `confirm-payment-reminder` at 00:00, 06:00, 12:00 and 18:00, and `content-overdue` at 23:59. After a sleep or a restart, a job that was due runs at the start (log line `job finished`, or `job skipped` with the reason `already run`).

    To try one now, in the Render **Shell** (add `SUPPORT_EMAIL` first if the shell has no `.env`; on Render it is already in the service environment):

    ```bash
    pnpm --filter @valueskins/api run job:deploy -- --list                  # the jobs and their schedules
    pnpm --filter @valueskins/api run job:deploy -- fee-reminder            # run one once, with the real clock
    ```

    Expected: it prints the result, for example `{"job":"fee-reminder","status":"ok","durationMs":58,"counts":{"selected":1,"sent":1}}`, and exits 0 (1 if the job failed, or the name is wrong). Run it a second time the same day: `sent` is 0 and `alreadySent` is 1, because a reminder goes to a person at most once per deal per day (`email_log`). A reminder is sent only when the deal fits its rule: the fee reminder needs a deal in `CONFIRMED` for over 24 hours, the payment-due reminder a deal in `COMMISSION_PAID` (or `APPROVED`) for over 24 hours with no advance (or final) payment recorded, the confirm-payment reminder a recorded payment waiting over 12 hours, the review reminder content waiting over 3 days. To see one by hand on staging, move a test deal's timestamp back in the Render shell database, for example `update deals set confirmed_at = now() - interval '2 days' where short_id = '...'`.

    Notes:

    - A job takes a Postgres lock, so a run started by hand while the schedule is running it answers `status: skipped` and does nothing. The same lock keeps two instances, or a deploy overlap, from running a job twice.
    - `instagram-refresh` covers users who used the app in the last 30 days (`users.last_active_at`, written at most once an hour). The column was empty before this feature, so the first runs refresh only people who come back after the deploy.
    - The seeded deals on staging sit in `CONFIRMED`, `COMMISSION_PAID` and `APPROVED`, so after 24 hours the seeded `@example.com` addresses get reminders. Resend rejects those addresses and the rows are logged as `FAILED`; that is expected and harmless.
    - There is no switch to turn the jobs off without a code change. To stop all of them quickly, suspend the Render service.

15. **Live updates (Socket.io).** Nothing to set up. To check it end to end, use two terminals on your laptop (Node 22) in the repo, `pnpm install` done. Sign in as a creator in a browser at `https://staging.valueskins.com`, then copy the value of the `vs_session_staging` cookie from the developer tools (Application > Cookies) into the command:

    ```bash
    # An unauthenticated socket is refused: expect "refused: unauthorized".
    node --input-type=module -e "
    import { io } from 'socket.io-client';
    const s = io('https://api-staging.valueskins.com', { transports: ['websocket'], reconnection: false });
    s.on('connect', () => { console.log('connected (unexpected)'); s.close(); });
    s.on('connect_error', (e) => { console.log('refused:', e.message); s.close(); });
    "

    # A signed-in creator connects and hears deals as they are published: expect "connected", then one line per event.
    node --input-type=module -e "
    import { io } from 'socket.io-client';
    const s = io('https://api-staging.valueskins.com', { transports: ['websocket'], extraHeaders: { cookie: 'vs_session_staging=PASTE-THE-COOKIE-VALUE' } });
    s.on('connect', () => console.log('connected'));
    s.on('connect_error', (e) => console.log('refused:', e.message));
    for (const name of ['deal:new', 'deal:closed', 'deal:updated', 'application:new']) s.on(name, (p) => console.log(name, JSON.stringify(p)));
    "
    ```

    Run them from `apps/api` (where `socket.io-client` is installed), for example with `pnpm --filter @valueskins/api exec node ...`. With the second command running, publish a deal as a brand (step 11): the creator's terminal prints `deal:new` with the title, the brand's username and picture, the budget, the creator amount and the two deadlines, and nothing else. Confirm the creator for a deal: it prints `deal:closed`. A creator is only in `feed:creators` after finishing onboarding. If every websocket attempt fails on staging but works locally, check that nothing in front of Render blocks `Upgrade: websocket` (Render's web services support WebSockets with no extra setting; confirm this on first deploy).

Both sign-in methods working for tester accounts and `/privacy` being public is the definition of done for this setup.

## 14. Seed staging and set the admin

Seed (loads fixed demo data; safe to run twice; refuses `NODE_ENV=production`):

1. Render > service `valueskins-api-staging` > **Shell**.
2. Run:

   ```bash
   pnpm --filter @valueskins/api run db:seed:deploy
   ```

   It prints `seed complete`.

Admin: after your first Instagram sign-in, find your Instagram user id in the same Shell:

```bash
pnpm --filter @valueskins/api exec node -e "const {Pool}=require('pg');const p=new Pool({connectionString:process.env.DATABASE_URL});p.query('select username, instagram_user_id from users where instagram_user_id is not null order by created_at desc limit 5').then(r=>{console.table(r.rows);return p.end()})"
```

Copy your `instagram_user_id`, then Render > service > **Environment**, set `ADMIN_INSTAGRAM_USER_IDS` to it (comma-separated for several), and save. The service redeploys. Sign in again to pick up `is_admin`: you land on `/admin/deals`, with the "Admin" tag.

To check the admin screens without your Instagram account (locally, or on staging where dev login is on), tick **Admin** on `/dev/login` with a new username. It works only when the user is created and never in production (section 6.2 of the SPEC). You can still open your own brand or creator pages by their address, and their user menu links back to Admin.

## 15. Meta app review screencast checklist

Meta needs a screencast for `instagram_business_basic` showing the end-to-end experience and how the data is used. Before you record:

- [ ] Replace the text in `apps/web/content/privacy.md` and `terms.md` with the real, lawyer-reviewed text, resolve every "Not in this version" note, and deploy it. It must say what is collected, why, and how to delete data.
- [ ] App settings > Basic is complete: privacy policy URL, app icon 1024x1024, category, business email. Open the app's **App Review** area and read its requirements list; Meta may also ask for Business Verification.
- [ ] A dedicated Instagram Professional test account is added as an Instagram Tester and has accepted.
- [ ] The redirect URI, deauthorize callback and data deletion URL are saved (section 5).
- [ ] Staging is healthy (section 13). The free database is not about to expire (section 17).
- [ ] Do one full dry run first.

Recording:

- [ ] English narration or captions. 1080p. Browser address bar visible, showing `https://staging.valueskins.com`.
- [ ] Be signed out of Instagram first so the login screen shows.
- [ ] Open the home page, click **Sign in with Instagram**.
- [ ] Show the Instagram permission screen and say which permission it asks for (`instagram_business_basic`) and why.
- [ ] Approve. Show the onboarding "Is this you?" step with the username, name, picture, followers, posts, engagement rate and bio, and say how each is used (shown to brands when the creator applies to a deal).
- [ ] Open `/privacy` and scroll to the deletion section.
- [ ] In **Settings**, click **Delete account** to show data deletion, or say that Instagram's deauthorize and data deletion callbacks do the same.
- [ ] Do not show secrets: no app secret, tokens, `.env`, or dashboard variable values.

Submission text for reviewers: the staging URL, the step-by-step above, and the tester login for the test account (and a note about two-factor authentication if it is on).

## 16. Rollback

**API (Render).** Service > **Events** (or **Deploys**) > pick the last good deploy > **Rollback**. Database migrations are not undone by a rollback. Write migrations so the previous code still works after them (add columns before using them; remove them in a later change). A rollback to a deploy older than the last applied migration starts with a warning (production's API logs the migrations the code does not know, section 21.4, and starts), so that rule is what keeps a rollback safe: never write a migration that the previous code cannot run against. If a migration itself is bad: the pre-deploy command fails, the deploy fails, and the old version keeps serving. Fix forward with a new migration. Production's database is restored as `docs/RUNBOOK.md` section 7 says.

**Web, staging (Vercel), if a staging environment is set up.** Project > **Deployments** > open the last good Production deployment > the menu > **Instant Rollback** (or **Promote to Production**).

**Web, production (Netlify).** There is no Git link, so the rollback is either a re-run of the deploy workflow for the last good commit, or Netlify's **Publish deploy** on an earlier deploy. Section 21.10 has the steps.

**Switch features off without code.**

- Email sign-in: Render `AUTH_EMAIL_ENABLED=false` (production must always have it `false`: the API refuses to start otherwise). The web hides "Sign in with email" within five minutes of the next page load (`GET /api/config` is never cached by the browser or a proxy, and the web keeps what it fetched for five minutes); no web redeploy is needed.
- Posting deals: `DEAL_POSTING_MODE=off` (or `admins`), then restart the service. Publishing answers `403 POSTING_NOT_OPEN` and drafts keep working. Deals already published are not touched.
- Barter deals: `BARTER_DEALS_MODE=off` (or `admins`), then restart. Creating, editing, publishing and applying to barter deals answer `403 BARTER_NOT_OPEN`. Deals already published stay visible.
- Fee payments: `PAYMENTS_MODE=off` (or `admins`), then restart. The fee order endpoint answers `503 PAYMENTS_NOT_OPEN`. With `off` the Razorpay webhook also answers 404, so switch to `off` only when no fee order is open; use `admins` to close payments to everyone else while keeping the webhook working.
- Dev login: Render `ENABLE_DEV_LOGIN=false` (and, on a staging environment if one is set up, Vercel `NEXT_PUBLIC_ENABLE_DEV_LOGIN=false` and redeploy). Production never has it (the API refuses it, and the production web build refuses it with the production API address).

**Undo a merge.** Revert the pull request on GitHub. The production web app changes only when the `deploy-web-production` workflow is started by hand after CI has passed on the revert (a preview first, then production, within the budget in section 21.6), and the production API is deployed by hand (section 21.10).

## 16a. Opening payments and posting

Production starts closed: with `PAYMENTS_MODE` and `DEAL_POSTING_MODE` unset, both are `off`. Nothing needs setting for the first launch. Each takes `off`, `admins` (only users in `ADMIN_INSTAGRAM_USER_IDS`) or `on`, and takes effect when the API restarts. No deploy is needed.

| Environment  | `PAYMENTS_MODE`                       | `DEAL_POSTING_MODE`    |
| ------------ | ------------------------------------- | ---------------------- |
| Local and CI | unset, which is `on`                  | unset, which is `on`   |
| Staging      | `on`, if one is set up                | `on`, if one is set up |
| Production   | unset, which is `off`, until you open | unset, until you open  |

**Decision of 11 November 2026: paid hosting is no longer a step.** Production stays on free hosting (Render free, Neon free, Netlify free), and `PAYMENTS_MODE` and `DEAL_POSTING_MODE` may be `on` there. No startup guard ties the two modes to a hosting tier. Production is awake only from 07:00 to 01:00 India Standard Time on purpose (Render free hours), so scheduled jobs catch up when the service wakes (SPEC 14).

While payments are `off` in production, the Razorpay variables can be left out. To open payments:

1. In the production service set `RAZORPAY_KEY_ID` (a `rzp_live_` key), `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` and `COMPANY_GSTIN`. The API refuses to start in production with `PAYMENTS_MODE` other than `off` if any is missing, or if the key is a test key.
2. Register the live webhook in Razorpay (section 12, with the production URL and the live secret).
3. Set `PAYMENTS_MODE=admins` and restart. Sign in as an admin (an admin added to `ADMIN_INSTAGRAM_USER_IDS` must sign in again) and run one small real deal.
4. Set `PAYMENTS_MODE=on` and restart.

To open posting, set `DEAL_POSTING_MODE=admins`, check with an admin, then `on`, and restart each time. Until it is `on`, brands see a banner and the Publish button says why it is off.

**Barter deals.** `BARTER_DEALS_MODE` takes the same values and defaults: `off` in production, `on` elsewhere. Leave it `off` in production until the founders switch it on; the steps are in SPEC 22. The switch does not close the fee of a barter deal that is already confirmed: that follows `PAYMENTS_MODE`.

**Releasing the barter records and admin pages.** No migration or environment variable. Deploy the API first, then the web: the new owner and admin screens read fields only the new API sends.

**Releasing returns.** Migration 0022 adds the `deal_returns` table; no new environment variable. Production is migrated by hand (section 21.4): run `pnpm db:migrate` before the new API is deployed, or it will not start.

**Releasing shipments.** Migration 0021 adds the `deal_shipments` table; no new environment variable. Production is migrated by hand (section 21.4): run `pnpm db:migrate` before the new API is deployed, or it will not start.

**Releasing the shipping address.** Do this before the new API is deployed anywhere, or it will not start.

1. Staging: no staging environment is set up. If one is set up later, barter deals are `on` there, so add `SHIPPING_ADDRESS_ENCRYPTION_KEY` to its API service in Render (**Environment**) before it deploys this code. Make the value with `openssl rand -base64 32`.
2. Local development: add the same kind of value to your own `apps/api/.env`.
3. Production: run `pnpm db:migrate` (migration 0020, section 21.4). Then open the API service in Render, **Environment**, and check that `SHIPPING_ADDRESS_ENCRYPTION_KEY` has a value. `render.yaml` asks Render to generate it, but check rather than rely on that; if it is missing, add one made with the command above. Then deploy the API.

Keep a copy of each value in the company's password manager. If it is lost or changed, stored addresses cannot be read again and creators must enter them again.

**Releasing the barter deal states.** Migration 0019 only adds the status `PRODUCT_RECEIVED`. Run `pnpm db:migrate` before deploying the API (section 21.4): the API refuses to start otherwise. PostgreSQL cannot remove an enum value, so a rollback keeps it; the earlier API starts with a warning, and no deal can be in the new status while barter deals have never been open. No environment variable changes.

**Releasing the barter deal page.** Release the API and the web in the same window, API first: the web shows the new "Change" address action and the ship-by and receipt dates the API now sends. No migration or environment variable of its own. To see each step on a development database, `pnpm db:seed` adds one deal at every step after the fee (titles starting "Seed barter:", between the seeded `brand_one` and `creator_one`) when `SHIPPING_ADDRESS_ENCRYPTION_KEY` is set; the API must run with the same key.

**Releasing the guide tick to production.** The new API needs the tick to publish, and the old API rejects what the new web sends. So release both in one window, in this order: `pnpm db:migrate` (migration 0018, section 21.4), then deploy the API, then deploy the web. Brands may be unable to publish between the last two steps.

Then tell people. In the Render Shell (available once the service is on a paid instance type), run each command without `--send` first (it prints counts and sends nothing), then with it:

```bash
pnpm --filter @valueskins/api run notify:launch:deploy -- --audience brands
pnpm --filter @valueskins/api run notify:launch:deploy -- --audience brands --send
pnpm --filter @valueskins/api run notify:launch:deploy -- --audience creators
pnpm --filter @valueskins/api run notify:launch:deploy -- --audience creators --send
```

It emails each onboarded account with a verified email once. Every send is recorded in `email_log`, so running it again sends nothing new, and a send that failed is tried again. It prints counts, never addresses. Do this after posting is `on`. There is no email for payments opening: the "We will email you when they do" text on the fee button is not backed by a script yet.

## 17. The free Postgres expires after 30 days

Render's free Postgres expires 30 days after creation, with a 14-day grace period before deletion, and has no backups. Put a reminder in your calendar for day 25.

- To keep the data: Render > `valueskins-staging-db` > upgrade to a paid plan.
- To start fresh: delete the database in the dashboard, then in the Blueprint choose **Manual Sync** so it is recreated. The service gets the new connection string, the pre-deploy command runs the migrations, then reseed (section 14). Everyone signs in again.

Only one free Postgres can be active per Render workspace.

## 18. Reference: environment variables

### Render, API service `valueskins-api-staging`

These are staging's settings. Rows that say `render.yaml` mean the earlier file that created staging: staging is now managed by hand (see the top of this file), so change a value in the Render dashboard.

| Variable                          | Staging value                                                    | Where it comes from                                                                                                                                                |
| --------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `NODE_VERSION`                    | `22`                                                             | `render.yaml` (Render setting, not read by the app)                                                                                                                |
| `PORT`                            | injected by Render                                               | Render sets it (default 10000); not in `render.yaml`                                                                                                               |
| `NODE_ENV`                        | `staging`                                                        | `render.yaml`                                                                                                                                                      |
| `DATABASE_URL`                    | internal connection string                                       | `render.yaml`, from `valueskins-staging-db`                                                                                                                        |
| `TEST_DATABASE_URL`               | omitted (defaults to empty)                                      | Vitest only                                                                                                                                                        |
| `WEB_ORIGIN`                      | `https://staging.valueskins.com`                                 | `render.yaml`                                                                                                                                                      |
| `COOKIE_DOMAIN`                   | `.valueskins.com`                                                | `render.yaml`                                                                                                                                                      |
| `SESSION_COOKIE_NAME`             | `vs_session_staging`                                             | `render.yaml`                                                                                                                                                      |
| `SESSION_SECRET`                  | generated                                                        | Render generates it                                                                                                                                                |
| `TOKEN_ENCRYPTION_KEY`            | generated                                                        | Render generates it; if you change it, stored Instagram tokens cannot be decrypted (users sign in again)                                                           |
| `SHIPPING_ADDRESS_ENCRYPTION_KEY` | set by hand                                                      | `openssl rand -base64 32`. Encrypts shipping addresses (SPEC 7.2a). Required while `BARTER_DEALS_MODE` is not `off`; changing it makes stored addresses unreadable |
| `INSTAGRAM_APP_ID`                | prompted                                                         | Meta, Instagram business login settings (section 5)                                                                                                                |
| `INSTAGRAM_APP_SECRET`            | prompted                                                         | Meta, Instagram business login settings (section 5)                                                                                                                |
| `INSTAGRAM_REDIRECT_URI`          | `https://api-staging.valueskins.com/api/auth/instagram/callback` | `render.yaml`; must match Meta exactly                                                                                                                             |
| `META_APP_SECRET`                 | prompted                                                         | Meta, App settings > Basic (section 5)                                                                                                                             |
| `RAZORPAY_KEY_ID`                 | prompted, `rzp_test_...`                                         | Razorpay test mode (section 6)                                                                                                                                     |
| `RAZORPAY_KEY_SECRET`             | prompted                                                         | Razorpay test mode (section 6)                                                                                                                                     |
| `RAZORPAY_WEBHOOK_SECRET`         | prompted                                                         | you make it up (section 6); same value in the Razorpay webhook form                                                                                                |
| `BREVO_API_KEY`                   | prompted, optional                                               | Brevo (section 7a). Empty means no overflow when Resend is over its limit. Never needed for the API to start                                                       |
| `RESEND_API_KEY`                  | prompted                                                         | Resend (section 7)                                                                                                                                                 |
| `EMAIL_FROM`                      | `ValueSkins <notifications@valueskins.com>`                      | `render.yaml`                                                                                                                                                      |
| `EMAIL_TRANSPORT`                 | `resend`                                                         | `render.yaml`; `console` is refused in production                                                                                                                  |
| `ADMIN_INSTAGRAM_USER_IDS`        | prompted (`none`, then your id)                                  | section 14                                                                                                                                                         |
| `OWNER_EMAIL`                     | optional, set by hand                                            | The one address that may log in to `/owner` (section 21.13). Leave it out to keep owner login closed on staging                                                    |
| `SUPPORT_EMAIL`                   | `founder@valueskins.com`                                         | `render.yaml`. Required, with no default anywhere. The one address users write to: every email footer, the reply-to and error messages                             |
| `DISPUTE_EMAIL`                   | omitted (defaults to `SUPPORT_EMAIL`)                            | optional: where disputes and admin alerts go, if not the support address                                                                                           |
| `ENABLE_DEV_LOGIN`                | `true`                                                           | `render.yaml`; the variable is required, and must be `false` in production (section 21)                                                                            |
| `COMPANY_LEGAL_NAME`              | `Valueskins Private Limited`                                     | `render.yaml`                                                                                                                                                      |
| `COMPANY_ADDRESS`                 | prompted                                                         | you                                                                                                                                                                |
| `COMPANY_STATE`                   | prompted                                                         | you                                                                                                                                                                |
| `COMPANY_GSTIN`                   | prompted                                                         | your GSTIN; required while `GST_RATE_BPS` is above 0, which is the default                                                                                         |
| `COMMISSION_SAC_CODE`             | prompted                                                         | your CA (SPEC 21)                                                                                                                                                  |
| `AUTH_EMAIL_ENABLED`              | `true`                                                           | `render.yaml`; staging and tests only, the API refuses `true` when `NODE_ENV=production`                                                                           |
| `GST_RATE_BPS`                    | `1800`                                                           | `render.yaml`; optional, defaults to 1800 (18%). The fee is a flat ₹750 plus this GST                                                                              |
| `PAYMENTS_MODE`                   | `on`                                                             | `render.yaml`; `off`, `admins` or `on`. Unset means `off` in production and `on` elsewhere (section 16a)                                                           |
| `DEAL_POSTING_MODE`               | `on`                                                             | `render.yaml`; `off`, `admins` or `on`. Unset means `off` in production and `on` elsewhere (section 16a)                                                           |
| `BARTER_DEALS_MODE`               | `on`                                                             | `off`, `admins` or `on`. Unset means `off` in production and `on` elsewhere (section 16a)                                                                          |
| `SENTRY_DSN`                      | optional, blank turns it off                                     | Sentry project settings (RUNBOOK). Errors only; personal data is removed before sending                                                                            |
| `LOG_LEVEL`                       | optional, default `info`                                         | set `debug` only while debugging                                                                                                                                   |

**Razorpay keys.** `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` may be left out while `PAYMENTS_MODE=off`. When a key id is set it must match the environment (`rzp_test_` outside production, `rzp_live_` in production).

**`SUPPORT_EMAIL` in every environment.** The API refuses to start without it, and no code or example file supplies a value. The value is `founder@valueskins.com` in production (set in `render.yaml`), and on staging (set by hand in the dashboard) if one is set up. Create that mailbox before the deploy: it becomes the reply-to, the footer line of every email and the address in error messages, and `DISPUTE_EMAIL` follows it unless you set one. Local development and CI use a test value of your own in `apps/api/.env`.

### Vercel, project `valueskins-staging-web`

| Variable                       | Staging value                        | Where it comes from                                                                  |
| ------------------------------ | ------------------------------------ | ------------------------------------------------------------------------------------ |
| `NEXT_PUBLIC_API_URL`          | `https://api-staging.valueskins.com` | fixed                                                                                |
| `NEXT_PUBLIC_ENABLE_DEV_LOGIN` | `true`                               | fixed on staging; a build with this true and the production API URL fails on purpose |

### Local development

Copy `apps/api/.env.example` to `apps/api/.env` and `apps/web/.env.example` to `apps/web/.env.local`. For the web app locally use `NEXT_PUBLIC_API_URL=http://localhost:4000`, and set both flags to `true`.

**Demo data for design review.** `pnpm db:seed-demo` (`apps/api/scripts/seed-demo.ts`) empties the local database and fills it with one brand and three creators, a deal in every status a paid deal can have, more applicants on the open deals, and UPI payments at every stage: recorded and waiting for the creator, marked not received, and confirmed. Run `pnpm db:migrate` first; it needs a complete `apps/api/.env`, like the API itself. It refuses to run when `NODE_ENV=production` or when `DATABASE_URL` is not on this machine (`localhost`, `127.0.0.1` or `::1`), so it can never touch staging or production. Then sign in at `/dev/login` with one of its usernames: `kurta.co.example` (the brand), or `meera.styles.example`, `rohan.eats.example` and `anaya.reels.example` (the creators). For the admin screens, tick **Admin** with a new username. `pnpm db:seed` (the smaller fixture set the tests use) is unchanged.

## 19. Known limitations

- **Client IP behind Render.** The API trusts one proxy hop (`trust proxy` is 1). Render's docs do not state how many proxies sit in front of a service. If the real count is higher, per-IP rate limits (SPEC 13) could key on a shared address. Check this before production, for example by testing the login limit from two networks.
- **Invoices for older payments:** payments captured before invoicing shipped have no invoice, receipt or deal report. Documents are rendered on demand and never stored.
- **Migration 0008 is destructive on staging.** It deletes the old Route advance and final payments, their receipts and the receipt counter, drops the `transfers` table, and renumbers payment records from `VS-PR/.../000001`. Deals already past `COMMISSION_PAID` keep their status but have no direct payment records: use fresh deals.
- **Migration 0007 is destructive on staging.** It drops the `creator_payout_accounts` table, so test creators' old Route linked-account rows are gone and every creator must save a UPI ID (section 13 step 9) before applying. Linked accounts in Razorpay's dashboard are not touched.
- **Settlement events** (`settlement.processed`) are stored and ignored.
- **Webhook processing runs after the response.** If the API stops between storing an event and processing it, that event stays unprocessed (`processed_at` empty in `webhook_events`), and Razorpay does not send the same event id again. The `webhook-sweeper` job processes it within about 12 minutes (rows with no `processed_at` and no `error`, more than 2 minutes old, oldest first, at most 50 a run). A row with an `error` is not swept: it was processed and failed, the admin was alerted, and it needs a person. Re-delivering an event from Razorpay's dashboard does nothing for a stored event id.
- **Jobs run inside the API process.** Render keeps one instance, so they run once; a second instance is safe (the lock) but does nothing extra. A job that fails is logged, not emailed (SPEC 14). Reminder emails carry no link to the deal, because the temporary pages are replaced soon.
- **Live updates run in the API process.** Socket.io is attached to the API's HTTP server (SPEC 10), so there is one instance and nothing extra to configure; the web app must connect with credentials to the API origin, and its CSP allows the API origin over `https` and `wss` (see the CSP note below). A second Render instance would need the Redis adapter and sticky sessions first. The web app connects once signed in and onboarded, and re-reads over REST on every event, on reconnect and on window focus.
- **Resume shows deal amounts.** `GET /api/users/:id/resume` returns the budget of each completed deal, as SPEC 11 says. Whether showing amounts publicly is intended is still SPEC open decision 5.
- **Terms, Privacy, Refunds and How it works** are rendered from `apps/web/content/*.md`. The text is adapted from the live site and waits for the final wording; passages about things the app does not do yet are marked (see `apps/web/content/README.md`).
- **Free database** has no backups and expires (section 17).
- **OAuth state cookie** `vs_ig_oauth_state` has the same name in every environment, and staging and production will share the cookie domain `.valueskins.com`. Complete one sign-in at a time when testing both.
- **Meta review** can require Business Verification; check the App Review requirements in the Meta dashboard.
- **Dependency advisories.** CI blocks on `pnpm audit --prod --audit-level critical` and reports the rest. The remaining advisories are in test and build tooling that never runs in production (vitest, vite, esbuild, Tailwind 3's `braces`) and are listed in `docs/RUNBOOK.md`.
- **Content Security Policy.** The web app sends a CSP with a fresh nonce on every page (`apps/web/lib/csp.ts`, SPEC 18). Nothing to set: it reads `NEXT_PUBLIC_API_URL` for the API's `https` and `wss` origins. Its only third parties are Razorpay Checkout and, when `NEXT_PUBLIC_SENTRY_DSN` is set, the one host in that DSN (nothing for Sentry while it is unset), plus Instagram's image CDNs for profile pictures. Razorpay does not publish a CSP list; the Razorpay hosts were found by opening Checkout with the policy in place. Because of the nonce, every page renders on request instead of being cached as a static file.
  - **Check it on staging** (with section 9a, or after a merge): open `https://staging.valueskins.com`, then the browser's developer tools, **Console**. Pages show no "Content Security Policy" errors. Then run the fee step of section 13 step 11 (Razorpay test card): Checkout opens, the payment goes through, and the console still shows no CSP error. If Checkout is blocked, the error names the host and directive: add that host to `RAZORPAY` in `apps/web/lib/csp.ts` in a web fix.
  - **Sentry** is in (section 12a). The policy allows exactly the host of `NEXT_PUBLIC_SENTRY_DSN`. If you change the Sentry project or region, change the DSN and redeploy the web project; the policy follows. A browser console error naming a `sentry.io` host means the DSN and the deployed build disagree.

## 20. Troubleshooting

| Symptom                                                                                    | Likely cause and fix                                                                                                                                                                                                                                                         |
| ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Instagram says "Invalid redirect_uri"                                                      | The URI in Meta must equal `INSTAGRAM_REDIRECT_URI` character for character (https, no trailing slash).                                                                                                                                                                      |
| After Instagram you land on `/login?error=state_invalid`                                   | The sign-in took more than 5 minutes, was opened in a different browser, or cookies are blocked. Start again from the home page.                                                                                                                                             |
| `/login?error=instagram_account_rejected`                                                  | Instagram signed someone in but refused that account (Meta error code 100 at the long-lived token or the profile). Check which account Instagram is signed in to in that browser; it must be a Business or Creator account. The API log has the step and Meta's `fbtraceId`. |
| `/login?error=account_type_unsupported`                                                    | The Instagram account is not a Business or Creator account (a personal account, or Meta sent no account type). Switch it to a Professional Business or Creator account in Instagram settings.                                                                                |
| `/login?error=account_type_change_blocked`                                                 | The account's Instagram type changed (Business to Creator or back), but it already has deals or applications in its old role. Write to `SUPPORT_EMAIL`; the account type is not changed automatically once there is activity.                                                |
| `409 PROFILE_LOCKED`                                                                       | The profile is saved once. To correct it, update the row by hand (Render Shell: set the fields and, to let the user save again, `profile_locked_at = null`).                                                                                                                 |
| Render deploy fails with `COMPANY_GSTIN is required when GST_RATE_BPS is above 0`          | GST is charged by default. Set `COMPANY_GSTIN` in Render, or set `GST_RATE_BPS=0` on a test service that should not charge GST.                                                                                                                                              |
| Sign-in works but `/me` says you are signed out                                            | `COOKIE_DOMAIN` must be `.valueskins.com`, and both hosts must be under `valueskins.com`. Check the cookie in the browser developer tools.                                                                                                                                   |
| API returns `403 ORIGIN_MISMATCH`                                                          | `WEB_ORIGIN` must equal the web address exactly, with no trailing slash.                                                                                                                                                                                                     |
| "Sign in with email" button missing                                                        | `AUTH_EMAIL_ENABLED` is not `true` on Render. The web reads it from `GET /api/config`, kept by the web for five minutes.                                                                                                                                                     |
| Email routes return 404                                                                    | `AUTH_EMAIL_ENABLED` is not `true` on Render.                                                                                                                                                                                                                                |
| Emails do not arrive                                                                       | The Resend domain is not verified, or the key is wrong. Look for FAILED rows in `email_log` (Shell, then `psql`-style query as in section 14).                                                                                                                               |
| Production fails to start with `is required when PAYMENTS_MODE is not "off" in production` | `PAYMENTS_MODE` is `admins` or `on` but a live Razorpay value or `COMPANY_GSTIN` is missing. Set it, or set `PAYMENTS_MODE=off` (section 16a).                                                                                                                               |
| Publish answers `403 POSTING_NOT_OPEN` or the fee answers `503 PAYMENTS_NOT_OPEN`          | `DEAL_POSTING_MODE` or `PAYMENTS_MODE` is closed for that user. In `admins` mode an admin who was added recently must sign in again. Change the variable and restart (section 16a).                                                                                          |
| Render deploy fails with `Invalid environment`                                             | A required variable is missing or wrong; the log names it.                                                                                                                                                                                                                   |
| Render build fails on `--frozen-lockfile`                                                  | `pnpm-lock.yaml` is out of date. Run `pnpm install` locally and commit the lockfile.                                                                                                                                                                                         |
| The web build fails mentioning `NEXT_PUBLIC_ENABLE_DEV_LOGIN`                              | The guard stopped a build that has dev login on and the production API URL. On staging, set the flag to false for the Vercel project. On production it must not be set anywhere: not in GitHub, not in the Netlify site settings.                                            |
| `deploy-web-production` fails at "Check the deploy inputs"                                 | A secret or variable named in the log is empty (section 21.6). Add it under the repository's **Settings > Secrets and variables > Actions**, then **Run workflow** again. `NEXT_PUBLIC_API_URL` must be exactly `https://api.valueskins.com`.                                |
| `deploy-web-production` fails in "Build and deploy to Netlify" with an authorisation error | `NETLIFY_AUTH_TOKEN` expired or was revoked, or `NETLIFY_SITE_ID` is not a site that token can reach. Create a new token and replace the secret (section 21.6).                                                                                                              |
| A merge to `main` did not change the production web app                                    | By design: nothing deploys by itself. Start `deploy-web-production` by hand (a preview, then production, section 21.6).                                                                                                                                                      |
| `deploy-web-production` stops at "Confirm CI passed for this commit"                       | CI has not succeeded for the head of `main`: it is still running, failed, or never ran (the message names the state). Wait for CI, or fix it, then **Run workflow** again.                                                                                                   |
| `deploy-web-production` stops at "Refuse anything but main"                                | It was started from another branch. Run it again with **Branch** set to `main`.                                                                                                                                                                                              |
| The production site shows "Site not available"                                             | The Netlify Free plan has run out of credits for the month and pauses every site on the account (section 21.6). Wait for the monthly reset, or move the account to a paid plan. A rollback does not help.                                                                    |
| Everyone gets `429`                                                                        | See the client IP limitation in section 19.                                                                                                                                                                                                                                  |
| Webhook deliveries show `400`                                                              | `RAZORPAY_WEBHOOK_SECRET` on Render differs from the secret in the Razorpay webhook form.                                                                                                                                                                                    |
| `/dev/login` is a 404                                                                      | `NEXT_PUBLIC_ENABLE_DEV_LOGIN` is not `true` for that build. Set it and redeploy.                                                                                                                                                                                            |
| The console shows "Refused to ... because it violates the Content Security Policy"         | A host the page needs is not in `apps/web/lib/csp.ts`. The message names the host and the directive. For Razorpay, add it to `RAZORPAY`; for the API, check `NEXT_PUBLIC_API_URL` in the deploy (Vercel on staging, a GitHub Actions variable on production).                |
| `/admin/deals` is a 404 for your admin account                                             | Your Instagram user id is not in `ADMIN_INSTAGRAM_USER_IDS`, or you have not signed in again since it was set (section 14).                                                                                                                                                  |

## 21. Production

Production is `valueskins.com` (web) and `api.valueskins.com` (API). It goes live **closed and free**:

- `PAYMENTS_MODE=off` and `DEAL_POSTING_MODE=off`, with no Razorpay variable set, because the company bank account and the live Razorpay account are not ready. Brands can set up a profile and billing and save drafts; Publish and the fee show a reason.
- **Free hosting** until payments open: the web app on Netlify's Free plan, the API on Render's free instance type, and the database on Neon's free plan. Section 21.8 says what that means, and section 21.9 is the move to paid, which must happen before either launch gate leaves `off`.
- No data is imported from the live app.

This section holds every setting and who provides it. The order of the switch, the checks and the rollback are in `docs/CUTOVER.md`. Nothing here is done by code: `render.yaml` describes the Render side, `apps/web/netlify.toml` and `.github/workflows/deploy-web-production.yml` describe the web side, and you click through the dashboards.

### 21.1 What you are building

| Piece           | URL                                  | Where it runs                                                                | Deploys from                                                                                           |
| --------------- | ------------------------------------ | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Web (Next.js)   | `https://valueskins.com`             | **Netlify** Free plan, site `valueskins-web`, **no Git link**                | GitHub Actions `deploy-web-production`, started by hand from `main` after CI has passed (section 21.6) |
| API (Express)   | `https://api.valueskins.com`         | Render web service `valueskins-api`, **free instance type**, Singapore       | `main`, **by hand** (Manual Deploy)                                                                    |
| Database        | internal to the API                  | **Neon**, a Free plan project: Postgres 16, Singapore, **direct** connection | migrations **by hand** (section 21.4)                                                                  |
| Email           | from `notifications@valueskins.com`  | Resend                                                                       | -                                                                                                      |
| Payments        | not connected                        | no Razorpay variable is set until payments open (section 16a)                | -                                                                                                      |
| Instagram login | everyone with a Professional account | the same Meta app the live app uses, in Live mode                            | -                                                                                                      |
| Errors          | -                                    | Sentry, two production projects (Node.js and Next.js)                        | -                                                                                                      |

Cookies: the web app and the API are both under `valueskins.com`, so the session cookie (`vs_session`, domain `.valueskins.com`, Secure, SameSite=Lax) is sent between them.

**Who is who.** The names are the roles used in `docs/CUTOVER.md`: **Engineer** (maintains this repo and runs Render and Neon), **Saketh** (maintains the live app and, if it is his, the Meta app), **Founders** (decide, and hold the company records and the support mailbox), **DNS owner** (the Cloudflare account for `valueskins.com`), and **the CA** (the company's chartered accountant, for tax details).

### 21.2 Every value, where it comes from, and who provides it

**Render, API service `valueskins-api`.** A value marked "file" is written in `render.yaml` and is reset to that value by every Blueprint sync, so never change it by hand. A value marked "prompted" is `sync: false`: Render asks for it once, when the Blueprint is applied, and the dashboard owns it afterwards.

| Variable                          | Value                                                            | Where it comes from                                                                                                                                                                          | Who provides it                                    |
| --------------------------------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `NODE_VERSION`                    | `22` (file)                                                      | `render.yaml`                                                                                                                                                                                | Engineer                                           |
| `NODE_ENV`                        | `production` (file)                                              | `render.yaml`. Turns on the production startup guards                                                                                                                                        | Engineer                                           |
| `DATABASE_URL`                    | prompted: Neon's **direct** connection string                    | Neon console, **Connect**, with "Connection pooling" **off** (section 21.3). The host has no `-pooler` in it and the string ends in `?sslmode=require`. The API refuses to start otherwise   | Engineer (the Neon account holder)                 |
| `WEB_ORIGIN`                      | prompted: `https://next.valueskins.com`                          | The address people use for the web app, no trailing slash. It is the temporary check address until `docs/CUTOVER.md` step C2, then `https://valueskins.com`                                  | Engineer                                           |
| `COOKIE_DOMAIN`                   | `.valueskins.com` (file)                                         | SPEC 19                                                                                                                                                                                      | Engineer                                           |
| `SESSION_COOKIE_NAME`             | `vs_session` (file)                                              | SPEC 19                                                                                                                                                                                      | Engineer                                           |
| `SESSION_SECRET`                  | generated                                                        | Render generates it on the first apply                                                                                                                                                       | Render, automatic                                  |
| `TOKEN_ENCRYPTION_KEY`            | generated                                                        | Render generates it. Changing it later makes stored Instagram tokens unreadable, so everyone signs in again                                                                                  | Render, automatic                                  |
| `SHIPPING_ADDRESS_ENCRYPTION_KEY` | generated                                                        | Render generates it for a new service. Check it exists (see "Releasing the shipping address"). Changing it makes stored addresses unreadable                                                 | Render, or the Engineer                            |
| `INSTAGRAM_APP_ID`                | prompted                                                         | Meta app: **Instagram > API setup with Instagram login > Business login settings** (section 5 step 3). This is not the Meta app id                                                           | Meta app owner (Saketh if it is his)               |
| `INSTAGRAM_APP_SECRET`            | prompted                                                         | The same page, **Show**                                                                                                                                                                      | Meta app owner                                     |
| `INSTAGRAM_REDIRECT_URI`          | `https://api.valueskins.com/api/auth/instagram/callback` (file)  | `render.yaml`. It must match the redirect URI added in Meta exactly (21.7)                                                                                                                   | Engineer writes it, Meta app owner adds it in Meta |
| `META_APP_SECRET`                 | prompted                                                         | Meta app: **App settings > Basic > App secret**. The API accepts a signed request made with this or the Instagram app secret, so set both                                                    | Meta app owner                                     |
| `BREVO_API_KEY`                   | prompted, optional                                               | Brevo: an API key in the SMTP and API section (section 7a). Empty means Resend only                                                                                                          | Engineer (the Brevo account holder)                |
| `RESEND_API_KEY`                  | prompted                                                         | Resend: **API Keys > Create API Key**, "Sending access", domain `valueskins.com` (section 7). Shown once                                                                                     | Engineer (the Resend account holder)               |
| `EMAIL_FROM`                      | `ValueSkins <notifications@valueskins.com>` (file)               | The Resend sending domain                                                                                                                                                                    | Engineer                                           |
| `EMAIL_TRANSPORT`                 | `resend` (file)                                                  | The API refuses `console` in production                                                                                                                                                      | Engineer                                           |
| `ADMIN_INSTAGRAM_USER_IDS`        | prompted: `none` at first, then the admins' ids, comma-separated | Each admin's `instagram_user_id`, read from the database after they sign in once (section 14, run from your own machine: section 21.4). An admin signs in again to pick it up                | Engineer reads it, the admin signs in              |
| `OWNER_EMAIL`                     | prompted: the owner's email address                              | The one address that may log in to `/owner` (section 21.13). Never write it in the repository, which is public. Without it, owner login is closed and the API still starts                   | Founders decide, Engineer sets it                  |
| `SUPPORT_EMAIL`                   | `founder@valueskins.com` (file)                                  | The mailbox users write to. It is the reply-to and the footer of every email. `DISPUTE_EMAIL` follows it                                                                                     | Founders (the mailbox must exist and receive mail) |
| `ENABLE_DEV_LOGIN`                | `false` (file)                                                   | The variable is required; the API refuses `true` in production                                                                                                                               | Engineer                                           |
| `AUTH_EMAIL_ENABLED`              | `false` (file)                                                   | The API refuses `true` in production. Sign-in is Instagram only                                                                                                                              | Engineer                                           |
| `SENTRY_DSN`                      | prompted                                                         | Sentry: the Node.js project's DSN (section 12a). Blank turns Sentry off                                                                                                                      | Engineer                                           |
| `COMPANY_LEGAL_NAME`              | `Valueskins Private Limited` (file)                              | Printed on the fee invoice                                                                                                                                                                   | Founders                                           |
| `COMPANY_ADDRESS`                 | prompted                                                         | The registered address, as it must appear on the invoice                                                                                                                                     | Saketh or the Founders, from the company records   |
| `COMPANY_STATE`                   | prompted                                                         | The state of registration, for example `Karnataka`. It decides CGST and SGST or IGST on the invoice (SPEC 7.4)                                                                               | Saketh or the Founders                             |
| `COMPANY_GSTIN`                   | prompted                                                         | The GST registration certificate. It is also on the live site's legal pages. **Needed now:** `GST_RATE_BPS` is above 0, and the API refuses to start without it, even while payments are off | Saketh or the Founders                             |
| `COMMISSION_SAC_CODE`             | prompted                                                         | The code the CA confirms for the fee (SPEC 21)                                                                                                                                               | The CA, through a Founder                          |
| `GST_RATE_BPS`                    | `1800` (file)                                                    | REPLACEMENT_PLAN 2.2: a flat ₹750.00 plus 18% GST                                                                                                                                            | Engineer                                           |
| `PAYMENTS_MODE`                   | prompted: `off`                                                  | SPEC 19. Closes the ValueSkins fee. Changing it needs a restart, not a deploy (section 16a)                                                                                                  | Founders decide, Engineer sets it                  |
| `DEAL_POSTING_MODE`               | prompted: `off`                                                  | SPEC 19. Closes publishing. Same                                                                                                                                                             | Founders decide, Engineer sets it                  |
| `BARTER_DEALS_MODE`               | prompted: `off`                                                  | SPEC 19. Closes barter deals. Same                                                                                                                                                           | Founders decide, Engineer sets it                  |

**Left out on purpose.**

- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET`. They are optional while `PAYMENTS_MODE=off`, and there are no live keys yet. When payments open you add all three in the dashboard (section 16a); the API refuses to start with payments on and any of them missing, or with a test key.
- `DISPUTE_EMAIL`: it follows `SUPPORT_EMAIL`. `TEST_DATABASE_URL`: tests only. `PORT`: Render sets it.
- There is no Render database: the database is on Neon, so `render.yaml` has no `databases:` section.

**GitHub Actions, the production web deploy.** The Netlify site has no variables of its own. The workflow reads these from the repo (**Settings > Secrets and variables > Actions**) and the build bakes the `NEXT_PUBLIC_` ones in.

| Name                           | Kind              | Value                        | Where it comes from                                                                                                                                                                              | Who provides it                |
| ------------------------------ | ----------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------ |
| `NETLIFY_AUTH_TOKEN`           | secret            | a Netlify personal token     | Netlify: **User settings > Applications > Personal access tokens** (section 21.6). Shown once. Expires, so note the renewal date                                                                 | Engineer (the Netlify account) |
| `NETLIFY_SITE_ID`              | secret            | the site's ID (a UUID)       | Netlify: the site's **Project configuration > General > Project information** (section 21.6). It is not a password, but the workflow treats it as one                                            | Engineer                       |
| `NEXT_PUBLIC_API_URL`          | variable          | `https://api.valueskins.com` | The API address. It must be exactly this host: the workflow refuses anything else, a build with this host is a production build (it hides the "Not in this version" notes) and refuses dev login | Engineer                       |
| `NEXT_PUBLIC_SENTRY_DSN`       | variable          | the Next.js project's DSN    | Sentry (section 12a). Blank turns Sentry off. Baked in at build time, so deploy again after changing it                                                                                          | Engineer                       |
| `NEXT_PUBLIC_ENABLE_DEV_LOGIN` | **not set, ever** | -                            | Never on production, in GitHub or in Netlify. A build with it `true` and the production API address fails on purpose                                                                             | -                              |

`apps/web/vercel.json` is for **staging only**: no staging Vercel project is set up, so nothing builds from it today (sections 9 and 18 describe one). Production does not use Vercel and never reads that file. `apps/web/netlify.toml` is for production only and holds no values.

### 21.3 Neon: the production database

**Who:** Engineer, with a Founder if the Neon account belongs to the company.

1. Sign in at Neon (neon.com) with the company account and create a **project** on the **Free** plan. Name it `valueskins`.
2. **Postgres version: 16.** **Region: AWS Asia Pacific (Singapore)** (`aws-ap-southeast-1`), next to the Render API in Singapore. Leave the default branch (`main`) and database; if Neon lets you name the database, use `valueskins`.
3. Open the project dashboard and click **Connect** (look for a button with that name). Choose the branch, the database and the role, and **turn "Connection pooling" off**. Copy the connection string. It must have **both** of these:
   - a host **without** `-pooler` in its name (for example `ep-cool-darkness-123456.ap-southeast-1.aws.neon.tech`). A pooled string has `ep-...-pooler...` in the host: do not use it. The pooler runs PgBouncer in transaction mode, where session-level advisory locks do not work, and the scheduled jobs and the migrations depend on them. The API refuses to start with a pooled host.
   - `?sslmode=require` at the end. The API refuses to start in production without it. (This version of the `pg` driver treats `sslmode=require` as `verify-full`, so Neon's certificate is checked, and prints a warning about that when it starts. The warning is harmless. `sslmode=verify-full` also works and silences it.)
4. The string holds the password. Keep it in your password manager and paste it only into the Render prompt for `DATABASE_URL` and into the migration command (21.4). Never put it in a file, a chat, a ticket or the repo.
5. Neon's Free plan, from Neon's pages (checked 21 Oct 2026): 1 GB of storage per project, 100 compute-hours per project per month, the compute **scales to zero after 5 minutes without activity** (it cannot be turned off on Free), and the restore window is **6 hours**.

**Verify:** run the migration command in 21.4. It prints the database host, then what it applies, and fails with a reason if it cannot connect.

### 21.4 Running the migrations by hand

Free Render instances have no pre-deploy command, and the API never migrates on start or in the build. So you run the migrations yourself, from your own machine, **before the first deploy and before every deploy that adds a migration** (a new file in `apps/api/drizzle/`).

From the repo root, on the commit you are about to deploy:

```bash
git checkout main && git pull && pnpm install
read -rs DATABASE_URL && export DATABASE_URL && pnpm --filter @valueskins/api run db:migrate; unset DATABASE_URL
```

`read -rs` waits for you to paste Neon's direct connection string and press Enter. The string is not shown, is not kept in your shell history and is never written to a file. `unset` removes it afterwards. The command prints the database host (never the password), then `to apply: ...` or `no migrations to apply`, then `migrations applied`. It refuses a pooled host, and a remote host without `sslmode`. Never set `NODE_ENV=test` for it, and `pnpm db:seed` refuses production on its own.

**The startup check.** Every time the API starts, before it listens, it connects to the database and compares the migrations the database has applied with the migrations in the code. It refuses to start only when the **code** has migrations the **database** has not applied. When the database is ahead of the code it logs a warning and starts. Either way the log names the migrations:

- **Refuses to start: the code has migrations the database has not applied.** `The code has N migration(s) the database has not applied: 0012_x`, then `Startup check failed`, and the process exits with code 1, so Render shows a failed start with the reason. Run the command above, then deploy again. A merged migration that was edited counts here too, under its new hash: do not edit a merged migration, write a new one.
- **Starts with a warning: the database has migrations the code does not know.** `The database has N migration(s) this code does not know (hash ..., applied ...). The database is ahead of this code. Starting anyway.` This is what you see after migrating before a deploy, after a rollback to older code, and for the old version of an edited migration. It is safe as long as migrations are written so the previous code keeps working against them (section 16): add before you use, remove in a later change. A warning that stays after the new code is deployed means the database has a migration that is not in `main`: find out why.
- **It cannot connect:** `Could not connect to the database at <host>. <reason>`. The reason comes from the error code (host not found, refused, timeout, wrong password, TLS). It never prints the connection string.

Two things follow from this:

- **Migrate first, then deploy.** The other order fails: new code against a database that lacks its migration refuses to start. Between the two, the old code runs against the newer database, and even if the free API sleeps and wakes in that gap it starts, with the warning.
- **A rollback works** (section 21.10), because a database that is ahead only warns.

**Running queries and checks against production.** A free Render instance has **no Shell** (Render's documentation). For `docs/RUNBOOK.md`'s `q` helper, the admin id lookup of section 14 and the checks in `docs/CUTOVER.md`, run them from your own machine the same way: `read -rs DATABASE_URL && export DATABASE_URL`, define `q` from the RUNBOOK, run your `select`, then `unset DATABASE_URL`. Use `select` statements only.

### 21.5 Creating the Render service

Prerequisites: this `render.yaml` is on `main` (section 3), Neon is set up (21.3), the migrations have been run (21.4), and Resend and Sentry exist (21.7).

1. In Render, **New > Blueprint**, connect GitHub, pick `valueskins/getvalueskins`, branch `main`, and leave the Blueprint path as `render.yaml`. **This creates production only**: the file has no staging, and no staging environment is set up.
2. Render lists the variables marked `sync: false` and asks for them. Enter:

   | Prompt                                     | Enter                                        |
   | ------------------------------------------ | -------------------------------------------- |
   | `DATABASE_URL`                             | Neon's direct connection string (21.3)       |
   | `WEB_ORIGIN`                               | `https://next.valueskins.com`                |
   | `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET` | from the Meta app (21.2)                     |
   | `META_APP_SECRET`                          | from the Meta app                            |
   | `RESEND_API_KEY`                           | from Resend                                  |
   | `BREVO_API_KEY`                            | from Brevo (section 7a), or leave it blank   |
   | `ADMIN_INSTAGRAM_USER_IDS`                 | `none`                                       |
   | `SENTRY_DSN`                               | the Node.js project's DSN, or leave it blank |
   | `COMPANY_ADDRESS`, `COMPANY_STATE`         | the company's address and state              |
   | `COMPANY_GSTIN`                            | the company GSTIN                            |
   | `COMMISSION_SAC_CODE`                      | the code the CA confirmed                    |
   | `PAYMENTS_MODE`                            | `off`                                        |
   | `DEAL_POSTING_MODE`                        | `off`                                        |
   | `BARTER_DEALS_MODE`                        | `off`                                        |

3. Apply. If Render rejects the free instance type in Singapore (its documentation does not say which instance types each region has), tell the Engineer: the choices are another Render region, with the Neon project created in the nearest AWS region, or a paid instance.
4. The API has **manual deploys**. If it did not build when you applied, open the service and use **Manual Deploy > Deploy latest commit**. The build installs, builds `packages/shared` and the API, and starts it. A free instance has no pre-deploy step, so nothing migrates here.
5. Open the service page and copy its default address, for example `https://valueskins-api.onrender.com`. `<that address>/api/health` must show `{"ok":true}`. The first request can take about a minute (section 21.8).
6. In the service's **Logs** look for two lines: the startup line with the three launch modes `off` and `razorpayMode` `none`, and `database reachable, migrations match the code`. A line starting `Invalid environment configuration` names a missing or wrong variable. `Startup guard failed` is a safety rule stopping the API on purpose (a pooled database host, no `sslmode`, a missing live payment value, and so on). `Could not connect to the database` and `migration(s) the database has not applied` are the startup check stopping the API (21.4). `migration(s) this code does not know` is only a warning: the database is ahead of the code, and the API starts.
7. **Settings > Custom Domains** should list `api.valueskins.com`. Click **Verify** once the DNS record exists (section 10 and `docs/CUTOVER.md` step A7).

### 21.6 The Netlify site and the deploy workflow

**Who:** Engineer, with a Founder if the Netlify account is the company's.

**Why there is no Git link.** Netlify's Free plan cannot connect to a private organization repo, so the site is never linked to Git. `.github/workflows/deploy-web-production.yml` builds `apps/web` on a GitHub runner and uploads the result with the Netlify CLI (version pinned in the workflow, 27.14.0, which brings Netlify's Next.js runtime 5.16.3 with it). `apps/web/netlify.toml` holds the build command (`packages/shared`, then `next build`), the publish directory, Node 22 and the Next.js runtime, and no Git, branch or preview settings. Netlify runs the pages and API-style routes as a Netlify Function and the CSP middleware as an Edge Function. Staging is not changed: it stays on Vercel (sections 9 and 9a).

**Create the site, by hand, once.** Menu names change; look for the words in bold.

1. Sign in to Netlify with the company account, on the **Free** plan. The Founders should read Netlify's Self-Serve Subscription Agreement for the Free plan before launch: Netlify's forum answers say commercial use is allowed, but its credit documentation does not say so.
2. Create an empty site: **Add new project > Deploy manually** (upload any small folder, for example one file, just to create the site), or from your machine `netlify login` then `netlify sites:create --name valueskins-web`. **Do not** import a repository and do not connect Git. If Netlify offers to link GitHub, decline. The site name gives the address `valueskins-web.netlify.app` (or the name Netlify assigns).
3. **Find the Site ID.** Open the site, then **Project configuration > General > Project information**. The **Project ID** (a UUID) is `NETLIFY_SITE_ID`.
4. **Create the access token.** Netlify: your avatar, **User settings > Applications > Personal access tokens > New access token**. Description `GitHub Actions valueskins-web`, set an **expiry** and write the renewal date in the Engineer's calendar. Copy the token when it is shown (it is shown once). The token can reach every site of the account it was made on, so create it on an account that holds only this site if you can, and never paste it into a chat, a ticket or a file.
5. **GitHub.** Repository **Settings > Secrets and variables > Actions**. On **Secrets** add `NETLIFY_AUTH_TOKEN` and `NETLIFY_SITE_ID`. On **Variables** add `NEXT_PUBLIC_API_URL` = `https://api.valueskins.com` and `NEXT_PUBLIC_SENTRY_DSN` = the Next.js DSN from section 12a (or leave it blank to keep Sentry off). Do this **before** the first deploy: with an input missing, the workflow stops at "Check the deploy inputs" and names it.
6. **Do not add environment variables in the Netlify site settings.** GitHub is the only source. Anything set there would also reach the build; the dev-login guard would still stop a production build with `NEXT_PUBLIC_ENABLE_DEV_LOGIN=true`, but there is nothing to gain by splitting the settings over two places.
7. **Domains.** `next.valueskins.com` first (`docs/CUTOVER.md` step A7), then `valueskins.com` and `www.valueskins.com` at the switch (step C3). The DNS records are in section 10 and `docs/CUTOVER.md`.

**How a deploy works.** Nothing deploys by itself: a merge to `main` changes the code but not the live site. A deploy is started by hand, and every production deploy costs 15 credits, so there is a budget.

- **Deploy budget: at most 8 production deploys a month**, which is 120 of the 300 credits and leaves 180 for traffic. Each production deploy is **checked first on a free preview** of the same commit. Batch web changes, merge them, preview once, and deploy once. Keep a note of the month's count (the Netlify credit usage page shows it).
- **To start a deploy.**
  1. Merge the pull request and wait for **CI** to pass on `main` (Actions > CI). The workflow refuses a commit CI has not passed.
  2. GitHub **Actions > deploy-web-production > Run workflow**. Leave **Branch** as `main` and **target** as `preview`, then **Run workflow**.
  3. Open the run. The step "Build and deploy a preview to Netlify" shows the preview address (a draft deploy, not the live site). Check that the build worked and the public pages (home, how it works, terms) render. A preview is served from a `*.netlify.app` address, so sign-in and the pages that call the API cannot work there: the API accepts requests only from `WEB_ORIGIN` (`https://valueskins.com`), the session cookie belongs to `.valueskins.com`, and the Instagram sign-in returns to `WEB_ORIGIN`. Those can be checked only on `https://valueskins.com` after the production deploy (step 4), so keep the production deploy rollback in mind (section 21.10).
  4. If it is right, run the workflow again with **target** `production`. Watch the step "Build and deploy to Netlify" and open `https://valueskins.com` afterwards.
- **What it refuses.** It starts only from `main` (a run from another branch fails at "Refuse anything but main"), never for a fork, and it deploys the head of `main` after asking GitHub, with the workflow's own token, whether the **CI** workflow succeeded for that exact commit. If not it stops with "CI has not succeeded for commit ..." and the state (`in_progress`, `failure`, `none` and so on): wait for CI, or fix it and merge. A missing secret or variable stops it at "Check the deploy inputs" (names only), and `NEXT_PUBLIC_API_URL` must be exactly `https://api.valueskins.com`, for a preview too.
- **What a preview costs.** Netlify's credit pages (checked 12 Nov 2026: how credits work, last updated 12 Aug 2026, and credit-based pricing plans, last updated 30 Oct 2026) list deploy previews and branch deploys at 0 deploy credits, and say deploys are billed by type, not by how they were started. They do not name a CLI draft deploy outright, so it was checked on the real site: **the first preview run, on 12 November 2026, used no deploy credits** (the credit usage page was the same before and after). Requests to a preview still count toward the request meter.
- The deploy steps set the two secrets and the two variables and nothing else, build, and upload (to a draft address for a preview, to the production site for a production deploy). The token goes in as an environment variable, is never printed, and is never given to the install step. The run's log shows the deploy address.
- Changing `NEXT_PUBLIC_API_URL` or `NEXT_PUBLIC_SENTRY_DSN` does not deploy by itself, because the values are baked into the build. Start a deploy as above.
- A web change that needs a new API endpoint must not be deployed before the API has been deployed to production by hand.
- The first request after a quiet spell can be slow on the API (section 21.8). The web app's wake-up call to `GET /healthz` is made by the visitor's browser, so it works the same on Netlify.

**What the Free plan costs.** Checked in Netlify's documentation on 21 Oct 2026. The plan has **300 credits a month**, with a hard limit: no rollover and no way to buy more.

| Use                                           | Credits                                                                       |
| --------------------------------------------- | ----------------------------------------------------------------------------- |
| One **production deploy**                     | 15                                                                            |
| Bandwidth                                     | 20 per GB                                                                     |
| Web requests (the edge middleware counts too) | 2 per 10,000                                                                  |
| Function compute                              | 10 per GB-hour                                                                |
| Deploy previews and branch deploys            | 0 (the workflow's preview target makes one, see "What a preview costs" above) |

So deploys alone cap the month at 20, and the budget above (at most 8 production deploys a month) keeps them to 120 credits. Traffic is on top: the app's first load is roughly 250 kB of JavaScript, so 10,000 first loads is about 2.5 GB, about 50 credits, plus requests and page renders (every page renders on request). These are estimates, not Netlify figures.

- **When the credits run out, every site on the Netlify account is paused.** Visitors see a "Site not available" page at each address, including `valueskins.com`, until the credits reset at the start of the next billing cycle or the account moves to a paid plan. A rollback does not help, because nothing is served. Keep this Netlify account for the production site only.
- **Watch it.** Open the Netlify account's billing and credit usage page every week, and before every production deploy. Under about 60 credits left, stop deploying until the reset, or move to a paid plan first. Section 21.9 lists this before launch.

**Things not confirmed from the documentation, to check once on the real site.** (1) Which Node.js version the Netlify Function runs on when the build is local; `apps/web/netlify.toml` sets `NODE_VERSION = "22"` for the build, and the function version is shown in the function's page after the first deploy. (2) That **Publish deploy** (below) works on a site that has only ever been deployed from the CLI. Netlify's documentation describes it for sites in general and mentions Git only for the auto-publish warning. Try it once after the first two deploys (section 21.10). (3) Netlify advises a subdomain such as `www` as the primary domain when DNS is outside Netlify, because an apex domain cannot use its direct DNS routing. We keep the apex (`valueskins.com`) as the main address, with Cloudflare answering for it by CNAME flattening (`docs/CUTOVER.md` C3). If the apex gives trouble, the fallback is to make `www` the primary and redirect the apex to it, which is a Founders' decision because it changes the public address.

### 21.7 Resend, Meta and Sentry

**Resend** (section 7). Add the domain `valueskins.com` and the records Resend shows, as **DNS only**. They are on their own names (`resend._domainkey` and `send`), so the apex mail (Zoho) is not touched. Create a "Sending access" key for the domain. Resend is called over HTTPS, so Render's block on the SMTP ports does not matter.

**Meta**: the same app the live app uses (`docs/REPLACEMENT_PLAN.md` section 1). The app must be in **Live** mode, or both founders must hold a role on it. These are the production values; the section 5 steps say where each field is.

| Field (Business login settings, or App settings > Basic) | Production value                                                              | When it changes (`docs/CUTOVER.md`)                        |
| -------------------------------------------------------- | ----------------------------------------------------------------------------- | ---------------------------------------------------------- |
| OAuth redirect URIs                                      | add `https://api.valueskins.com/api/auth/instagram/callback`, keep the others | A8, before the checks. The old URI is removed after a week |
| Deauthorize callback URL                                 | `https://api.valueskins.com/api/meta/deauthorize`                             | C1, at the switch. It holds one URL, so note the old one   |
| Data deletion request URL                                | `https://api.valueskins.com/api/meta/data-deletion`                           | C1, at the switch. One URL, note the old one               |
| Privacy policy URL                                       | `https://valueskins.com/privacy`                                              | C4, after the web domain has moved                         |
| Terms of Service URL (if one is set)                     | `https://valueskins.com/terms`                                                | C4                                                         |

The live app's legal pages are at `/legal/privacy`, `/legal/terms` and `/legal/refund`. The new app uses `/privacy`, `/terms` and `/refunds` and has no redirect from the old paths.

**Sentry** (section 12a). Two production projects: Node.js for `SENTRY_DSN` and Next.js for `NEXT_PUBLIC_SENTRY_DSN`. There is no Shell on the free API, so step 4 of section 12a (the API test error) runs from your own machine, with the DSN in the command and `'production'` where it says `'staging'`. That checks the DSN and what is scrubbed, with the same code the API uses, but it is not sent from the running service.

**Razorpay**: nothing is created or changed for production now. The old app's webhook is left until the week after the switch (`docs/CUTOVER.md` section E).

### 21.8 What the free tier means

By the founders' decision of 11 November 2026, production stays on free instances, including after payments open. The limits below are accepted, not temporary. Production is awake only from 07:00 to 01:00 India Standard Time on purpose.

- **The API sleeps.** Render spins a free web service down after 15 minutes without traffic, and it takes about a minute to wake. Render shows browsers a loading page meanwhile. The first request after a quiet spell is slow. The web app softens this: it calls `GET /healthz` on every first page load without waiting, the Instagram button shows "Connecting..." while it waits for the answer, and after 60 seconds without one it says "We could not reach ValueSkins. Try again." with a "Try again" button.
- **Neon sleeps too.** Its compute scales to zero after 5 minutes without activity, and wakes on the next query, which takes a moment. `GET /api/health` runs a query, so one call wakes both; `GET /healthz` runs none, so it wakes only the API.
- **Nothing may query the database on a short timer.** Any query more often than every 5 minutes stops Neon from ever sleeping. The rate limiter library's own cleanup timer is off (`clearExpiredByTimeout: false`); the daily `cleanup` job deletes old rate limit rows. `webhook-sweeper` runs hourly, not every 10 minutes, so an event left unprocessed by a restart can wait up to an hour.
- **Scheduled jobs run only while the API is awake, and catch up when it wakes.** The reminders and the Instagram token refresh are `node-cron` schedules inside the API process, and `node-cron` skips a run that falls due while the service sleeps. So each successful run is recorded in the `job_runs` table, and at every start the API runs, one after another and in the background, each job whose scheduled time passed without a success since (SPEC 14). `instagram-refresh` and `cleanup` are scheduled at 08:15 and 08:30 India Standard Time, after the 07:00 wake. On the first start after migration 0012 every job runs once, because nothing is recorded yet: reminders send at most one email per deal per day, so this is safe. **Before deploying this version, run `pnpm db:migrate` against Neon (section 21.4):** the API refuses to start while migration 0012 is not applied. Run a job by hand with `docs/RUNBOOK.md` ("Running a job by hand") from a service that has a Shell, which the free instance does not.
- **The Render health check must never touch the database.** Render calls the health check path every few seconds for as long as the API is awake. `render.yaml` sets it to `GET /healthz`, which answers `{"ok":true}` with no database query, no session lookup and no rate limiter (the global rate limiter writes to PostgreSQL). If the health check queried the database, Neon would never reach its five minutes of quiet and would never scale to zero while the API is awake, and the free plan's 100 compute-unit hours would run out in the middle of the month. `GET /api/health` still queries the database: use it by hand for a deeper check, and never as Render's health check path. The web app's wake-up call also uses `/healthz`, so a visitor who never signs in does not wake the database. The startup check (21.4) runs one query when the API starts, which is fine. **Order:** deploy the API first, then sync the Blueprint (or change **Settings > Health Check Path** in the dashboard) to `/healthz`: an API without the route would fail the check. Staging was created by hand, so set its **Health Check Path** to `/healthz` in the dashboard too.
- **Live updates drop.** The sockets close when the API sleeps and reconnect when it wakes.
- **Render may restart a free service at any time**, and counts 750 free instance hours per workspace per month across all free services.
- **No Shell** on a free instance (21.4), and **no pre-deploy command**.
- **Neon's restore window is 6 hours**, and storage is capped at 1 GB. A daily encrypted backup kept for 30 days covers the rest (section 21.12). `docs/RUNBOOK.md` section 7 says how to restore. Before a migration, create a Neon branch from `main` in the console (a copy of the data as it is now), so there is something to go back to, and delete it afterwards.
- **The web app has a monthly credit limit.** Netlify's Free plan pauses every site on the account when its 300 credits are used (section 21.6). One production deploy is 15 of them.
- **Email and the minimum budget (decisions of 11 November 2026).** Email goes through Resend first (100 emails a day on the free plan), then Brevo as overflow (300 a day on the free plan) when Resend is over its daily, monthly or rate limit or fails on its side, if `BREVO_API_KEY` is set (section 7a). The minimum deal budget is ₹2,000.
- **No hosting tier guard.** The API starts in production with `PAYMENTS_MODE` or `DEAL_POSTING_MODE` set to `on` on free hosting, by the founders' decision of 11 November 2026. The payment values are still checked (section 16a). If the production service still has the old hosting tier variable in the Render dashboard, delete it: it is ignored, but it is no longer used.

### 21.9 Moving to paid (optional)

Not required since 11 November 2026. If the founders later choose to move, do all of this **before** `PAYMENTS_MODE` or `DEAL_POSTING_MODE` become `on` (a closed test by admins on free hosting is section 21.11), in this order. No guard checks that the rest is done, so the Engineer ticks each item.

1. **Render: a paid instance type** for `valueskins-api` (look for **Settings > Instance Type**, for example `0.5c-512mb`). The service no longer sleeps, and now has a Shell. Change `plan: free` in `render.yaml` to the same plan in the same pull request as step 2, so the next Blueprint sync does not set it back.
2. **Restore the pre-deploy migration command.** In `render.yaml` add `preDeployCommand: pnpm --filter @valueskins/api run db:migrate:deploy` back under the service, and merge it. From then on Render migrates before each deploy, and the manual command in 21.4 is only a fallback. Update the section 21.4 and `docs/CUTOVER.md` text in the same pull request. (The startup check stays on.)
3. **A database with a longer restore window.** Either a paid Neon plan (look at Neon's pricing page for the plan and its restore window), or a paid Render Postgres database (Render keeps point-in-time recovery for 3 days on the Hobby workspace plan and 7 on Pro and above). If you leave Neon, move the data first (a dump and restore into the new database), run the migration check against it, and change `DATABASE_URL` in the dashboard. Keep the direct connection and TLS rules from 21.3.
4. **Check the Netlify credits.** Open the account's credit usage. If the month so far has used more than half of the 300 credits, or you expect a launch to bring real traffic, move the Netlify account to a paid plan first (look at Netlify's pricing page for the plan and its credits). Nothing in the app changes: the workflow keeps deploying to the same site. The startup guard does not check this.
5. **Practise the restore** once (`docs/RUNBOOK.md` section 7), and write down how long it took. SPEC 22 asks for it.
6. **Check that the jobs run:** `pnpm --filter @valueskins/api run job:deploy -- --list` in the new Shell, then one job by hand, then look for `job finished` in the logs.
7. **Then** section 16a: the live Razorpay values, `PAYMENTS_MODE=admins`, and the rest.

### 21.10 Deploying, rollback and backups

- **Deploying the API.** Check the change locally, then merge to `main` as usual. If the change adds a migration, run it first (21.4); then open Render > `valueskins-api` > **Manual Deploy > Deploy latest commit** straight away. Read the **Logs** until you see `database reachable, migrations match the code`.
- **Rolling back the API.** Render > service > **Events** > the last good deploy > **Rollback** (section 16). It does not undo migrations, and the older code starts against the newer database with a warning (21.4). That is safe only if every migration since that deploy was written so the older code keeps working. If one was not, the older code fails at the query that needs the old schema: fix forward with a new deploy, or restore the database (`docs/RUNBOOK.md` section 7).
- **Deploying the web.** Merge to `main` and wait for CI to pass. Then start `deploy-web-production` by hand: a preview first, then production (section 21.6, within 8 production deploys a month). Watch it under **Actions**. Then open `https://valueskins.com` and check the page loads.
- **Rolling back the web.** There is no Git link, so use one of these:
  1. **Re-run the production run for the last good commit.** GitHub **Actions > deploy-web-production**, pick the green production run for that commit, **Re-run all jobs**. It builds that commit again with the variables as they are now, and still checks that CI passed for it. It costs 15 credits. GitHub keeps runs for a limited time (about 30 days), after which this is not possible. Starting the workflow fresh always deploys the head of `main`, so to go back to an older commit by this route, revert on `main` first.
  2. **Publish an earlier Netlify deploy.** Netlify > the site > **Deploys**, open an earlier successful production deploy, **Publish deploy**. It is instant and builds nothing. The next web deploy replaces it, so decide at once whether to revert the pull request on GitHub as well (the revert reaches the live site only when you start a deploy).
     If the problem is only the API address or the Sentry DSN, fix the GitHub variable and start a deploy again instead.
- **Backups.** See 21.8: on Neon Free the restore window is 6 hours. The daily encrypted backup (21.12) is kept for 30 days. On a paid plan the window is longer (21.9).
- **Changing a value.** A `value:` entry in `render.yaml` changes by editing the file and merging. A prompted value changes in the dashboard under **Environment**, and the service restarts.

### 21.11 Opening payments and posting later

Section 21.9 first, then section 16a. These two gates are prompted variables on purpose, so no merge and no deploy is needed to change them.

**Admin testing on the free tier.** The founders can test with real admin accounts before paid hosting: set `DEAL_POSTING_MODE=admins` and, if the fee is part of the test, `PAYMENTS_MODE=admins` with the live Razorpay values and `COMPANY_GSTIN` (section 16a, step 1; the payment checks are unchanged, so the fee is a real ₹885.00). `ADMIN_INSTAGRAM_USER_IDS` must list the founders, who sign in again after it changes. Set a mode to `on` to open it to everyone. Know these limits before you start:

- **Reminders and scheduled jobs run only while the API is awake.** The free instance sleeps after 15 minutes without traffic, and a job whose time passes while it sleeps is skipped (section 21.8). A test deal can therefore miss its reminders and the Instagram token refresh.
- **Every test deal must be cancelled or completed before `docs/CUTOVER.md` section C (the switch).** An open deal is visible to every creator who signs in, not only to admins, and it stays visible after the switch. Before C0, check `select status, count(*) from deals group by status` and cancel or finish anything that is not `COMPLETED` or `CANCELLED`.

### 21.12 Encrypted daily backups

**What it is.** Neon Free restores only a short window (section 21.8). `.github/workflows/backup.yml` takes a `pg_dump` of the production database every day at 21:00 Coordinated Universal Time (02:30 India Standard Time, when the API is asleep anyway), encrypts it with `age` to a public key, deletes the plain file and uploads only the encrypted `.age` file as an artifact kept for **30 days**. **The repository is public, and anyone signed in to GitHub can download a public repository's workflow artifacts, so a backup is encrypted before it is uploaded and the plain dump never leaves the runner.** Only the person who holds the private key can read a backup. The workflow never runs for a pull request or a fork, a manual run must start from `main`, and it never prints the database address (the log of a public repository is public; `pg_dump`'s own error text is kept in a file that nothing shows).

**Who:** Engineer, with a Founder who keeps the private key.

1. **Create the read-only role in Neon.** In the Neon **SQL Editor**, connected to the production database as its owner, run the following (replace the password with a long random one, and `<owner>` with the role that owns the tables, the one in the API's `DATABASE_URL`). The role is made with SQL on purpose: a role made in the Neon console joins `neon_superuser` and is not read-only.

   ```sql
   CREATE ROLE backup_reader WITH LOGIN PASSWORD '<a long random password>';
   GRANT CONNECT ON DATABASE <database> TO backup_reader;
   GRANT pg_read_all_data TO backup_reader;
   ```

   `pg_read_all_data` is a built-in PostgreSQL role that can only read: SELECT on every table, view and sequence and USAGE on every schema, now and for tables created later, and nothing else (no insert, update, delete, create or drop). It covers everything `pg_dump` touches, including the `drizzle` migration journal and any schema Neon adds, so no grant can be forgotten. Neon's own documentation (checked 12 November 2026) says roles made with SQL are not in `neon_superuser`, which includes `pg_read_all_data`, so it has to be granted as above. The first manual run on 12 November 2026 failed with "the backup role is missing a privilege" using only table, sequence and schema grants on `public` and `drizzle`, which is why this is the main route.

   **If `GRANT pg_read_all_data` is refused** ("permission denied to grant role"), use these grants instead (replace `<owner>` with the role in the API's `DATABASE_URL`), and add `GRANT USAGE ON SCHEMA <name>` and `GRANT SELECT ON ALL TABLES IN SCHEMA <name>` for every other schema the failed run names under "Missing":

   ```sql
   GRANT USAGE ON SCHEMA public, drizzle TO backup_reader;
   GRANT SELECT ON ALL TABLES IN SCHEMA public, drizzle TO backup_reader;
   GRANT SELECT ON ALL SEQUENCES IN SCHEMA public, drizzle TO backup_reader;
   ALTER DEFAULT PRIVILEGES FOR ROLE <owner> IN SCHEMA public, drizzle GRANT SELECT ON TABLES TO backup_reader;
   ALTER DEFAULT PRIVILEGES FOR ROLE <owner> IN SCHEMA public, drizzle GRANT SELECT ON SEQUENCES TO backup_reader;
   ```

   When a run fails with the hint "the backup role is missing a privilege", the log now also lists up to five lines such as `Missing: permission denied for schema neon`: the object that needs a grant, and nothing else from the error. Never give this role more than read access.

2. **Connection string.** Neon > the production branch > **Connect**, role `backup_reader`, with **Connection pooling switched off**: the host must **not** contain `-pooler`, because `pg_dump` does not work through the pooler (it uses `SET` statements; Neon's own documentation says to use the direct connection). It must end with `?sslmode=require`. Compare with section 21.3.
3. **Make the key pair, on a machine that is not the server and is not online while you do it.** Install `age` (`apt install age` on Ubuntu 22.04 or later), then `age-keygen -o key.txt`. It prints `Public key: age1...` and writes the private key to `key.txt`. **Keep `key.txt` offline, in two places** (for example two encrypted removable drives held by two Founders). **If the private key is lost, every backup is unreadable.** Never put `key.txt` in GitHub, a chat or an email. The `age1...` line is the public key and is safe to share.
4. **GitHub.** Repository **Settings > Secrets and variables > Actions**. On **Secrets** add `BACKUP_DATABASE_URL` (the string from step 2). On **Variables** add `BACKUP_AGE_RECIPIENT` (the `age1...` public key from step 3). With either missing the workflow stops at "Check the backup inputs" and names it (never the value).
5. **Run it once by hand.** (The `pg_dump` client must be the same version as the Neon server or newer. Neon's production database is **PostgreSQL 18** (`select version();` on 12 November 2026), so `backup.yml` installs the version-18 client from PostgreSQL's own package repository; if the log says the server is newer than the client, raise `POSTGRES_CLIENT_VERSION` in the workflow and the `postgres:18` image in the runbook's restore steps.) **Actions > backup > Run workflow**, Branch `main`. Read the log: it should end with "Dump written: N entries." and "Encrypted backup written.", and the run should have one artifact, `valueskins-backup-<run id>`, holding one `valueskins-<date>.dump.age` file. If it fails, the log gives a fixed hint (credentials, a missing privilege, an unreachable host, TLS, a server newer than the client) but never the error text or the address, so fix the step above and run again. The workflow runs on Ubuntu 24.04, pinned: `ubuntu-latest` moved to Ubuntu 26.04, whose archive has no PostgreSQL 16 client, and the first run failed at the install step for that reason. The `apt-get install` of `age` (a package from Ubuntu's `universe` section) and the grants are the likely remaining first-run problems.
6. **Do the first restore** (`docs/RUNBOOK.md` section 7, "From the daily encrypted backup") and write down how long it took. SPEC 22 asks for a restore tested once.

**Keeping it working.**

- The run starts at 21:00 Coordinated Universal Time but GitHub can start a scheduled run late, and may drop one when load is high (the start of an hour is a busy time). Open **Actions > backup** every week and check the last run is green and has an artifact.
- **GitHub turns scheduled workflows off in a public repository after 60 days with no repository activity.** A merged pull request counts as activity, but if the repository is quiet, check that the workflow is still enabled (a banner appears on its page) and enable it again if not.
- Artifacts are kept 30 days; nothing is kept longer. A failed run does not delete older artifacts.
- The dump wakes Neon's compute for a few minutes a day, which is negligible against the 100 compute-unit hours a month (section 21.8). If those hours run out, Neon suspends the compute and the backup fails until the next billing period.
- Rotating the key: make a new pair, change `BACKUP_AGE_RECIPIENT`, and keep the old private key for as long as old artifacts (30 days) may be needed.
- A backup is a copy of production data. Handle a decrypted dump like the database itself: use it on a trusted machine and delete it afterwards.

### 21.13 The owner page

`https://valueskins.com/owner` is a private page for the company owner (SPEC 12a). It has its own login: a 6-digit code emailed to one address, `OWNER_EMAIL`. It has nothing to do with `/admin` or `ADMIN_INSTAGRAM_USER_IDS`, and it works while user email sign-in (`AUTH_EMAIL_ENABLED`) is off.

**Who:** the Founders choose the address, the Engineer sets it.

**Deal type filter and barter analytics.** This part changes the API and `packages/shared` only. It needs no migration, no environment variable and no dashboard setting; deploy the API and the web application as usual. The web application ignores the new fields until a later step shows them, but two things it already shows change meaning: the Deal funnel table has eight stages (it has no Advance confirmed row, because the page sends no deal type, which means all kinds), and Take rate is now the take rate of normal deals only.

**Setting `OWNER_EMAIL` on Render.**

1. Render > service `valueskins-api` > **Environment**. When the Blueprint is applied, Render prompts for `OWNER_EMAIL` (`sync: false` in `render.yaml`); otherwise add it there.
2. Enter the owner's address, for example `owner@example.com` with the real one in its place. Spaces around it and capital letters do not matter. Never put the real address in the repository, a pull request or a document in it: the repository is public.
3. Save. The service restarts with the new value. No deploy is needed.

**Closed when empty.** Without `OWNER_EMAIL`, owner login is closed to everyone: the login page still answers "If this email is allowed, a code has been sent." for any address, but no code is made or sent. The API starts normally. To close owner login later, delete the variable in the dashboard. Do not enter a placeholder such as `none`: the API refuses to start when `OWNER_EMAIL` is set to something that is not an email address.

**Logging in for the first time.**

1. Open `https://valueskins.com/owner`. It goes to `/owner/login`.
2. Enter the address in `OWNER_EMAIL` and click **Send code**.
3. The email "Your ValueSkins owner login code" arrives from `notifications@valueskins.com` (check spam). Enter the code within 10 minutes and click **Log in**. You land on `/owner`.
4. **Log out** ends the session. A session lasts 12 hours from login and is never extended: after that the page goes back to `/owner/login`.

**Limits.** A code works once, and stops working after 5 wrong tries or 10 minutes. A new code cancels the older one. At most 5 codes are sent in an hour; a 6th request in that hour gets the usual answer but no email, so wait for the hour to pass. Each IP address may try the two login steps 10 times an hour (then a 15-minute pause).

**What ends every owner session.** Changing `OWNER_EMAIL`, deleting it, or changing `SESSION_SECRET`. The owner tables store a keyed hash of the address, never the address itself, and the key is `SESSION_SECRET`.

**Money numbers and hidden deals.** The Money section needs migration 0015 (`owner_hidden_deals` and an index on `deals.commission_paid_at`): run `pnpm db:migrate` against the database before deploying that version (section 21.4). No environment variable changes.

**Razorpay fees, net and settlements.** No migration and no environment variable changes. The owner page reads Razorpay with the API's existing `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`, read only. Without them, the Razorpay numbers show "Razorpay data could not be loaded" and the rest of the page works. Outside production the API uses test keys, and test mode may have no settlements, so a local run may show "No settlements yet". Razorpay answers are kept for 10 minutes, so a new settlement can take that long to appear.

**Every deal and the deal page.** The Every deal table on `/owner/deals` and the read-only drawer at `/owner/deals/<id>` need migration 0016 (an index on `deals.created_at`): run `pnpm db:migrate` against the database before deploying this version (section 21.4). No environment variable changes. A deal is hidden from the owner numbers with **Hide from totals** on its row, and shown again by ticking **Show hidden deals** and clicking **Show again**.

**Creators and brands.** The Creators and Brands tabs of `/owner` (totals, sign-ups by month, and the lists of every creator and every brand) needs migration 0017 (an index on `users (role, created_at)`): run `pnpm db:migrate` against the database before deploying this version (section 21.4). The API refuses to start until it is applied (section 21.4). No environment variable changes, and no new setting at Render, Netlify, Vercel or Razorpay. Here the date range is the day people signed up, not a deal date, and the numbers leave out hidden deals. The lists show email addresses and never a UPI ID (SPEC 12a). To check it: open `/owner/creators` and search a username in Every creator.

**Money in progress and platform health.** No migration and no environment variable change, so there is nothing to run before deploying and nothing to set at Render, Netlify, Vercel or Razorpay. Money in progress is always right now and ignores the date range; platform health follows it, except open disputes. Webhook events are counted with hidden deals in them because a stored event has no deal. To check it: open `/owner`, and compare a group's count with the deals in that status on `/admin/deals`.

**Deal funnel and leaderboards.** (The leaderboards are no longer on the page; see the dashboard note below.) No migration and no environment variable change, so there is nothing to run before deploying and nothing to set at Render, Netlify, Vercel or Razorpay. The funnel follows the range by the date a deal was created and the leaderboards by the date the fee was paid. To check it: open `/owner/deals`, set the range to All time, and compare Fee paid in the funnel with Deals with fee paid on Overview (`/owner`). With any other range they differ, because the funnel goes by the date the deal was created and the Overview cards by the date the fee was paid.

**CSV downloads.** No migration and no environment variable change. Each of the four tables has a **Download CSV** button (SPEC 12a): the file holds the range and filters on screen, up to 20,000 rows (a bigger one is refused with a message to choose a shorter range), 30 downloads an hour. The files hold email addresses of creators and brands, so keep them off shared drives. They never hold a UPI ID. Nothing is stored on the server: each file is built when asked for.

**All the owner steps, in order.** Do these once for a new environment, then use the checks below after every deploy.

1. Run `pnpm db:migrate` against the database (section 21.4). The owner page needs migrations 0014 to 0017; later changes to the owner page add none. On production, do this by hand before the deploy.
2. Set `OWNER_EMAIL` on `valueskins-api` at Render. Save, and wait for the service to restart. Never put the address in the repository.
3. Make sure `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` are set (read only use). Without them the page works and the Razorpay numbers say "Razorpay data could not be loaded".
4. Make sure email works (`EMAIL_FROM`, Resend), because the login code arrives by email.
5. Open `https://valueskins.com/owner`, **Send code**, enter the emailed code and **Log in**.
6. Nothing at Netlify, Vercel, DNS or Meta changes for the owner page. There is no sitemap and no link to it, on purpose.

**The dashboard frame.** `/owner` is now six tabs (SPEC 12a): `/owner`, `/owner/money`, `/owner/deals`, `/owner/creators`, `/owner/brands` and `/owner/health`, with a sidebar and a sticky top bar. No migration, no environment variable change and nothing to set at Render, Netlify, Vercel or Razorpay. The web build gains the `recharts` package. It needs no change to the content security policy: it draws SVG and runs no script of its own. The Leaderboards section is gone from the page and the API route stays. A link to `/owner/deals/<id>` opens the Deals tab with that deal in a drawer. To check it: open each tab from the sidebar, set a range and see it stay in the address when you change tab, and open a deal from Every deal and close it with Escape.

**Comparison and trends (API).** The owner summary answers a previous period and a series, the funnel answers hours between stages, and `GET /owner/attention` is new (SPEC 12a). API only: no migration, no environment variable change and nothing to set at Render, Netlify, Vercel or Razorpay. Nothing shows on the page yet; the web uses them in a later step. To check it, with the owner cookie from a logged-in browser: open `/api/owner/summary?from=2026-12-01&to=2026-12-06` and see `previousRange` is 1 to 6 November and `series.bucket` is `day`; open `/api/owner/attention` and see only things that exist.

**Finishing the dashboard (phone and accessibility).** Web only. No migration and no environment variable change, so there is nothing to run before deploying and nothing to set at Render, Netlify, Vercel or Razorpay. The headline cards are two a row on a phone, each change shows its arrow and its sign, every chart has a sentence for screen readers, and every tap target is at least 44 pixels (SPEC 12a).

**What to check after every deploy.** Ten minutes, on production.

1. Open `/owner/login`, log in with a code, and land on `/owner`. A wrong code stays on the page with a plain message.
2. Every tab loads, with no "Could not load" message:
   - Overview: the cards, Revenue and deal value, Needs you and Latest deals.
   - Money: the cards, Where each rupee went, Month by month, Settlements and Owed to creators.
   - Deals: the cards, Deal funnel and Every deal.
   - Creators: the cards, Sign-ups, the four breakdowns and Every creator.
   - Brands: the cards, Sign-ups and Every brand.
   - Health: "All clear", or one card for each check with a problem.
3. Set the range to All time. Fee paid in the funnel (Deals tab) equals Deals with fee paid on Overview.
4. Choose each deal type in the top bar: Normal, At a location, then Products shipped. The address keeps `kind=` and every tab link keeps it. The Overview cards, the funnel and Every deal change; the Creators and Brands cards and their Sign-ups charts do not (their information buttons say "All deal types"). Go back to All.
5. Click **Download CSV** on Month by month with the range All time and open the file in a spreadsheet. The Deals with fee paid and Revenue columns add up to Deals with fee paid on Overview and ValueSkins revenue on the Money tab. Then download Every deal: it has one row for each deal in the table, with the same columns.
6. View page source of `/owner`: it has `noindex`. The site has no sitemap, so `/sitemap.xml` is a 404.
7. Open `/owner/deals/<id>` for any deal: the Deals tab opens with the deal in a drawer. Open a creator from Every creator and a brand from Every brand: each drawer lists that person's deals, and a deal opens the deal drawer. Escape closes each drawer.
8. The red dot beside Health shows only when something other than money owed to creators needs you (`/api/owner/attention`). The dot uses fixed windows (failures over the last 7 days, the rest right now) and Health uses the range, so with a short range the two can differ.
9. **Log out**. `/owner` goes to `/owner/login`, and a download link opened in the same browser answers 401.
10. On a phone (or a 390 pixel window): no sideways scroll, the headline cards are two a row, every table is stacked cards (Month by month too), the deal type is a select, a drawer fills the screen, and the buttons are easy to tap. On a computer, press Tab through a tab: the focus ring is always visible.
