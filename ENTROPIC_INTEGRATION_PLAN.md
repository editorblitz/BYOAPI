# Entropic Analytics Integration Plan

Status: all five phases built on 2026-12-09. Chris confirmed the login cookie against the
real NGI API, connected a real Entropic token, and used the tracker in his own browser on
Windows. Nothing has been deployed to Replit or tested there. Chris is committing the
work himself.

Before deploying to Replit: `tzdata` is a new requirement; `ENCRYPTION_KEY` and
`FLASK_SECRET_KEY` must be set and fixed in Secrets; `.replit` now runs gunicorn with
`--timeout 120`.

Not yet tested: a real paste from the Copy links into Excel, and the tracker at a 60-day
lookback against the live API.

## Goal

Let users bring a second credential, an Entropic Analytics API token, alongside their NGI
login, so the site can host tools that read Entropic data. The first such tool is the LNG
Nominations Tracker, which exists today as a standalone file
(`C:\Users\chris\Desktop\LNG_Nominations_Tracker.html`).

Two things have to be solved along the way:

- The deployed app forgets logins when it idles, which would be twice as annoying with two
  credentials.
- The site needs a way to show which tools need which credential.

## Where things stand

- **Login is NGI-only.** `auth.py` encrypts the NGI email and key into the session. Every
  guard keys off `session['ngi_email_enc']`: `require_api_creds`, `require_api_creds_json`,
  the `before_request` check, and the `/` redirect in `app.py`.
- **No Entropic API calls exist.** The "Entropic Line Chart" and "Entropic Bar/Line Chart"
  tools are paste/CSV tools with Entropic branding. They need no Entropic key.
- **Sessions are files on disk.** `app.py` stores them in `./.flask_session`. `.replit`
  deploys to `cloudrun` (autoscale), where the disk is discarded when the instance idles,
  so every idle period logs everyone out. The always-on test instance keeps its disk.
- **Every login expires after 8 hours**, hardcoded in `auth.py`. `CLAUDE.md` describes a
  "Remember me" option, but the login form does not have one.
- **The NGI access token is stored in the session unencrypted** (`ngi_access_token`). It
  stays server-side, so this is fine as long as it never goes into a cookie.
- **Tool organization is centralized.** `TOOL_GROUPS` and `get_tools()` in `app.py` drive
  both the navbar dropdowns and the dashboard sections.

### The standalone tracker

- Calls `https://entropicanalytics.com/v0` straight from the browser with
  `Authorization: Token <token>`.
- Keeps the token and a data cache in `localStorage`.
- Makes one call to `/pipelines/cycles/?limit=1000` for cycle names, then pages through
  `/flows-by-cycle/?location_direction=<ld>&start_gas_day=&end_gas_day=&limit=1000` for
  each of 15 meters, four at a time.
- Builds its tables with a pure JS function, `buildModel(rows, meters, cycleNames)`, from
  rows shaped `{ld, gas_day, cycle, posted_at, qty}`.
- Draws its own SVG charts and has its own fonts (IBM Plex) and CSS. It does not use
  ECharts.

## Decisions made

1. **NGI stays the login.** Entropic is an optional second connection.
2. **One encrypted "remember this device" cookie** holds the NGI email, the NGI key and the
   Entropic token. It is opt-in through a checkbox on the login form.
3. **Entropic calls are proxied through the server**, like NGI calls. The token is not
   handed to page JavaScript.
4. **Tools are organized by topic, not by vendor**, with a badge showing the data source.
5. **Data work happens in Python, not in page JavaScript.** Fetching, paging, joining and
   every derived number are computed on the server, as the existing NGI tools do. The
   page's JavaScript only draws what it is given and handles display choices.
6. **Entropic flow data gets its own reusable layer.** The tracker is the first of many
   flow tools (by meter, by pipeline, then flows with prices), so it is built on shared
   code rather than as a one-off.

Decision 2 relaxes the rule in `CLAUDE.md` that credentials are never sent to the client:
the browser will hold them as ciphertext it cannot decrypt. `CLAUDE.md` should be updated
when this is built.

## Phase 1: Remember-me cookie

**Built 2026-12-09** in `auth.py` and `templates/auth.html`. Differences from the design
below:

- Restore re-checks the saved credentials with NGI before rebuilding the session. If NGI
  rejects them the cookie is deleted; if NGI cannot be reached the cookie is kept.
- The cookie is reissued on every restore, so the 30 days run from the last restore and
  an active user is never logged out by it.
- No rate limit on restore. NGI is only called after the cookie decrypts, which an
  attacker cannot forge, so there is nothing to hammer with.
- The cookie holds only the NGI email and key so far. The Entropic token joins it in
  Phase 2.

This comes first because it fixes the idle logout and is what makes a second credential
tolerable.

**Behaviour**

- The login form gets a "Remember me on this device" checkbox, off by default.
- When checked, the server encrypts the credentials with the existing Fernet cipher and
  sets them as a separate cookie lasting 30 days: `HttpOnly`, `Secure` in production,
  `SameSite=Lax`.
- When a request arrives with no live session but a valid cookie, the server decrypts it
  and rebuilds the session silently. This belongs in the `before_request` handler, ahead of
  the existing expiry check.
- Logout deletes the cookie.
- If decryption fails or the cookie is past its age limit, delete it and fall through to
  the login page.

**Details**

- Payload: JSON with the NGI email, NGI key, optional Entropic token and an issue time.
  Fernet tokens carry a timestamp, so `decrypt(..., ttl=...)` enforces the 30 days on the
  server regardless of what the browser claims.
- Do not put the NGI access token in the cookie. It is fetched again on the first NGI call
  after a restore, which `ngi_request()` already does.
- The 8-hour session expiry can stay. With the cookie present, expiry just triggers a
  silent restore.
- Rate-limit restore failures the same way as `/auth`, so a bad cookie cannot be used to
  hammer NGI.

**Deployment requirements**

- `ENCRYPTION_KEY` must be set in the deployment's Secrets and stay fixed. Changing it logs
  everyone out, which is also the only way to revoke remembered logins.
- `FLASK_SECRET_KEY` must be set too. If it is missing, `app.py` generates a random one on
  each start and every session cookie is invalidated.

**What this gives up**

- A cookie copied off a user's machine works as a login until it expires. The server cannot
  cancel one device, only everyone at once.
- Not suitable for shared computers, hence opt-in.

**Files:** `auth.py`, `templates/auth.html`, `CLAUDE.md`.

## Phase 2: Entropic connection

**Built 2026-12-09**: `providers/entropic.py`, the Connections page
(`templates/connections.html`, routes in `auth.py`), a navbar link, and the token added to
the remember-me cookie. Differences from the design below:

- **No Entropic field on the login form.** A second secret field there risks the browser
  treating the form as a password change and breaking the saved NGI login. The token is
  entered once on the Connections page and the cookie remembers it.
- **The token field is a masked text field, not a password field**, so the browser's
  password manager does not save it as a second login for the site and then offer it on
  the NGI form. The cost: a password manager will not hold the token, so a new device or
  a logout means pasting it again. Switching to the password-manager form described below
  is a small template change if that trade is preferred.
- **`auth.py` was not split.** Only the Entropic HTTP client went into `providers/`; the
  NGI code stays where it is. Moving it is a refactor with no behaviour change and can be
  done any time.
- **A saved Entropic token is not re-checked on restore.** If it has stopped working, the
  tools report it when used.
- **Paging links are only followed on the Entropic host**, so the token is never sent
  elsewhere.
- **Logging out forgets the Entropic token too**, since it deletes the cookie.

**Storage and helper**

- `session['entropic_token_enc']`, encrypted with the same cipher.
- `entropic_request(path, params)` beside `ngi_request()`: decrypts the token, sends
  `Authorization: Token <token>` to `ENTROPIC_API_BASE` (default
  `https://entropicanalytics.com/v0`), follows `next` links for paged results, and raises
  on failure.
- `require_entropic_json` decorator for API routes: returns a JSON 401 with
  `entropic_required: true` when no token is connected.
- Validate a token on save with one cheap call, `/pipelines/cycles/?limit=1`.

**Where the user enters it**

- A Connections page, linked from the navbar next to the user's email. It shows NGI as
  connected and Entropic as connected or not, with a form to add or replace the token and a
  button to disconnect.
- Build the Entropic form as a real username-and-password form (username pre-filled, e.g.
  "Entropic") so a password manager can save it as a second login for the site. This is the
  fallback for a new device or cleared cookies.
- An optional "Entropic API token" field on the login form, for people who have both.
- CSRF token and rate limiting on the connect route, as on `/auth`.
- Connecting or disconnecting rewrites the remember-me cookie if one is set.

**Things to watch**

- The login route calls `session.clear()`, which is correct, but the Entropic token then
  has to come from the login form or the cookie.
- Never log the token or include it in error messages returned to the browser.

**Structure**

`auth.py` is already 326 lines and mixes sessions with NGI calls. Split the provider code
out:

```
providers/
  ngi.py        # ngi_request, token refresh, verify
  entropic.py   # entropic_request, verify
auth.py         # sessions, cookie, decorators, login/logout/connections routes
```

Keep `from auth import ngi_request` working by re-exporting, so the twelve existing route
modules do not need to change.

**Files:** `auth.py`, new `providers/`, new `templates/connections.html`,
`templates/auth.html`, `templates/base.html`, `.env.example`.

## Phase 3: Tool registry and site organization

**Built 2026-12-09**: `tools_registry.py`, badges and lock state in `templates/base.html`
and `templates/dashboard.html`, and a `require_entropic_page` decorator. Differences from
the design below:

- **Only connections beyond the NGI login are badged.** Every signed-in user has NGI, so
  an "NGI" badge on 20 of 24 cards would be noise. Today no card shows a badge.
- **A locked tool links to the Connections page**, which sends the user on to the tool
  once the token is added. There is no separate "connect" panel on each tool page.
- The dashboard's filter buttons are still hardcoded in the template, so a new section
  needs a button added there by hand.

- Move `TOOL_GROUPS` and `get_tools()` out of `app.py` into `tools_registry.py`. With 24
  tools they are about half the file.
- Add a `requires` field to each tool: a list of credentials, e.g. `['ngi']`,
  `['entropic']`, `['ngi', 'entropic']` or `[]`. In the bullets below a single name means
  a one-item list.
  - Existing data tools: `'ngi'`.
  - The four paste/CSV chart tools: `None`. This also makes clear that the
    Entropic-branded chart tools do not need an Entropic key.
- Dashboard cards and navbar links show a small source badge. Tools whose credential is not
  connected show a lock state and link to the Connections page instead of failing.
- The context processor passes which providers are connected, so templates can decide.
- Keep sections by topic. The tracker goes in the existing LNG section beside LNG Flows and
  LNG Netbacks. Add a "Pipeline Flows" section when a second Entropic tool arrives.
- An Entropic tool page opened without a token renders a "Connect Entropic to use this
  tool" panel.

**Files:** `app.py`, new `tools_registry.py`, `templates/base.html`,
`templates/dashboard.html`, `static/css/styles.css`.

## Phase 4: Flows data layer

**Built 2026-12-09**: the `flows/` package. Differences from the design below:

- **Units are settled: Entropic returns Dth.** See "Units" below.
- **`series.py` was not written.** It was to define a chart-series shape shared with the
  price endpoints, and nothing needs that until the first flows-with-prices chart.
  `flows/units.py` holds the unit handling instead.
- **Flow functions take a `fetch` argument** from `auth.entropic_fetcher()` rather than
  reading the session themselves, because the parallel fetches run in worker threads
  where the session is not available. This also keeps the token out of the package.
- **The cache is in the server process**: 2 minutes for flows, 6 hours for cycle names,
  keyed per user. It is lost on restart and not shared between gunicorn workers.
- Only the by-cycle endpoint and the cycles lookup are wrapped so far. The by-gas-day
  route and the location lookups get added when a tool needs them.

Shared Python code that every flow tool builds on. Nothing in it is specific to LNG.

```
providers/
  entropic.py       # Phase 2: auth header, paging, errors. Knows HTTP, not gas.
flows/
  client.py         # one function per Entropic endpoint
  catalog.py        # named sets of meters and pipelines
  series.py         # common output shapes and unit conversion
  nominations.py    # cycle logic: first cycle, latest cycle, changes between cycles
```

**`flows/client.py`** wraps the endpoints as plain functions that return lists of dicts
with stable field names:

- `get_cycles()`: cycle id to name. Changes rarely, so cache it for the life of the
  process.
- `get_flows_by_cycle(location_direction, start_gas_day, end_gas_day)`: every posting for
  one meter, all pages followed.
- `get_flows_by_cycle_many(location_directions, start, end)`: the same for a list of
  meters, run through a small thread pool. Every multi-meter tool needs this, so the
  concurrency lives here once.
- Later additions go here as they are needed: daily flows by meter, flows by pipeline,
  meter and pipeline lookups for search boxes.

Endpoint reference: `Entropic Analytics API Hierarchy.md` (Chris's desktop, `WORK ACTIVE`
folder), dated Oct. 6, 2026. It is out of date in at least one respect: it gives the base
URL as `/api/`, which now redirects to `/v0/` (checked 2026-12-09). The live schema is at
`https://entropicanalytics.com/v0/schema/` and needs a token. Download it into the repo
as `ENTROPIC_API.json`, beside `API.json`, before building this phase. What the October
document says that shapes this layer:

- Four flow routes at four levels of detail: `/flows/` (every posted record),
  `/flows-by-cycle/` (a location-direction in one cycle, what the tracker uses),
  `/flows-by-gas-day/` (a location-direction per gas day) and `/flows-by-location/` (a
  location per gas day with its prevailing direction). Daily meter and pipeline charts
  should use the by-gas-day route, not roll up cycles themselves.
- All four filter by `pipeline`, `cycle`, `subdataset` and gas-day range, so by-pipeline
  pulls need no separate endpoint.
- Flow rows hold ids, not names. Names come from the lookup routes under `/pipelines/`:
  `locations`, `location-directions`, `directions`, `location-types`, `cycles` and the
  operator list itself. The client needs cached lookups for these.
- Directions carry a sign (receipt +1, delivery -1, and so on) so that summed flows net
  correctly. Pipeline-level totals must apply it.
- In-line and custody-transfer points (location type 39) are posted as both receipts and
  deliveries on some pipelines and double count unless dropped before summing.
- Paging is cursor based: follow `next` until null. `limit` up to at least 5,000 works.
- Live rows did not match the schema in places, so check real responses, not only the
  schema.
- The supply-demand routes returned 403 with Chris's key. Different users' keys may reach
  different data; tools must handle a 403 on one route without treating the token as bad.

**`flows/catalog.py`** holds named groups, starting with the 15 LNG feedgas meters and
their terminals, moved out of the standalone file. Each entry keeps the
location-direction id, pipeline, meter name, terminal and cycle type (`standard` or
`hourly`). Later tools add their own groups (a pipeline's meters, a region's citygates)
or let the user pick meters through a lookup.

**`flows/series.py`** defines the shape flow data is returned in. It should match what the
price endpoints already return to the charts (dates plus named series, each with a unit),
so that a later chart can put a flow series and an NGI price series on the same axes
without either side being reshaped. Check `data_routes/daily_prices.py` for the exact
shape before fixing this.

**Units.** Settled on 2026-12-09 from one full gas day of `/flows-by-gas-day/` (20,318
rows): `total_scheduled_quantity` and the capacity fields are already in Dth (the same
thing as MMBtu) whatever the pipeline posted in, and `original_unit` only records the
operator's unit. The evidence: rows posted in Mdth carry values like 2,847,000, not 2,847;
one TC Alberta point posted in both e3m3 and MMCF carries 21,375,700 and 21,377,736, which
only agree if both were converted; a TJ row carries 5,029,517. For MCF and GJ the
conversion factor is too close to 1 to tell from magnitudes alone, so those two are
inferred, not proven. `derived_fields` was empty on every row. The 15 LNG meters all post
in MMBtu or Dth, so the tracker is unaffected either way. The flows layer therefore stores
and computes in Dth and converts only for display.

- Every series carries its unit, so a chart can label its axis without guessing.
- Each tool declares a default display unit. Meter and pipeline analysis tools default to
  the original Dth. LNG tools default to Bcf/d.
- Converting to a volume unit needs a heat content, which is an assumption rather than
  data: Bcf/d = Dth / (heat content x 1,000,000), heat content in Dth per Mcf. The
  standalone file uses 1.037 and lets the user change it. Wherever a volume unit is shown,
  show the heat content used.
- MDth is plain scaling (Dth / 1,000) and needs no assumption.
- The conversion functions live in `flows/series.py` for anything computed or exported on
  the server. Switching the display unit on a page is done in the browser from the Dth
  values, so it does not refetch; the page gets the factor from the server rather than
  hardcoding it.

**`flows/nominations.py`** is the Python version of the standalone file's `buildModel`:

- Group postings by meter and gas day, ordered by posting time.
- First cycle: the Timely cycle for `standard` meters when it exists, otherwise the
  earliest posting.
- Latest cycle: the most recent posting.
- Change between consecutive cycles.
- Roll meters up to terminals and terminals up to the fleet.

**Caching.** A short server-side cache (a few minutes) on flow fetches keeps repeat page
loads from re-pulling everything. Key it per user token, not globally, because Entropic
accounts may not all be entitled to the same data.

**Flows with prices, later.** A combined route calls `ngi_request()` for the price series
and the flows layer for the flow series, aligns them by date in Python, and returns one
payload. Such a tool is registered with `requires` listing both credentials, so the
registry field from Phase 3 should accept a list from the start.

**Files:** new `flows/` package.

## Phase 5: LNG Nominations Tracker

**Built 2026-12-09**: `data_routes/lng_nominations.py`, `templates/lng_nominations.html`,
`static/js/lng_nominations.js`, `static/css/lng_nominations.css`, a dashboard thumbnail,
and the registry entry. Verified by running the standalone file's own `buildModel` in node
and the new Python model on the same 4,920 live postings: gas days, meter-day rows,
terminal and fleet totals and the cycle-by-cycle changes were all identical. Differences
from the design below, and from the standalone file:

- **The server also computes the day/day changes, revisions and percentages**, not only
  first and latest. The page's JavaScript converts units for display and draws.
- **Default unit is Bcf/d** (the standalone file opened in MDth). Dth is offered too.
- **Only Refresh calls Entropic** (Chris's choice, 2026-12-09). Opening the page shows the
  last data fetched in that browser, kept in `localStorage` per signed-in user and
  labelled with its age, as the standalone file did. Changing the lookback takes effect
  at the next Refresh.
- **Additions asked for after the first build:** the bottom log drawer the other tools
  have (the server reports per-meter row counts and timings for it), and "Copy Table" and
  "Copy Chart Data" links that copy tab-separated text.
- **Posts are ordered by parsed timestamp.** The standalone file compared the timestamp
  strings, which would misorder posts across a daylight-saving change.
- A live 30-day pull is 17 Entropic calls. It usually takes 4 to 8 seconds but one run
  took 15.7, which is half of gunicorn's default 30-second worker timeout, so `.replit` now
  runs gunicorn with `--timeout 120`.

**Backend:** `data_routes/lng_nominations.py`, a thin route module like the existing ones.

- Page route `/lng-nominations`, guarded by `require_api_creds`.
- `GET /api/lng-nominations?lookback=<days>`, guarded by `require_entropic_json`.
  - Works out the gas-day range (Central time, through tomorrow, as the standalone file
    does).
  - Calls `get_cycles()` and `get_flows_by_cycle_many()` for the LNG feedgas group.
  - Runs `flows/nominations.py`.
  - Returns render-ready JSON: fleet totals by gas day, terminal by day, meter by day, and
    the cycle-by-cycle detail, each with first and latest quantities, cycle names and
    posting times.
- No generic `/api/entropic/<path>` pass-through. Purpose-built routes are easier to secure
  and rate-limit.

**Frontend:** `templates/lng_nominations.html`, `static/js/lng_nominations.js`

- Extend `base.html`.
- The JavaScript keeps only presentation: drawing the tables and charts, sorting, which
  terminal or gas day is selected, and the status line.
- Removed from the page: the token field, the "Forget token" button, the Entropic fetch
  code, the meter list and `buildModel`.
- Units follow the rule in "Units" under Phase 4: the response is in Dth, the page
  defaults to Bcf/d because that is how LNG is usually discussed, and the user can switch
  to Dth or MDth. The heat content field from the standalone file carries over, default
  1.037 Dth per Mcf.
- The standalone file caches data in `localStorage`. Drop that in favour of the
  server-side cache.
- Charts: the standalone file draws its own SVG. Rebuild them in ECharts so the tool
  matches the rest of the site and can share chart code with later flow tools.
- Styling: adopt the site's `styles.css` and fonts instead of carrying over IBM Plex and
  the standalone stylesheet.
- Handle the JSON 401 responses: session expired, or Entropic not connected.

**Risks**

- A refresh is 16 or more Entropic calls. Under gunicorn's default 30-second worker timeout
  a slow fetch could be killed; the thread pool should keep it well inside that, but
  measure it.
- All users' calls now come from one server IP instead of each user's browser. If Entropic
  rate-limits by IP, lean on the cache or lower the concurrency.

**Also:** add a dashboard thumbnail in `static/images/tools/` and register the tool with
`requires: 'entropic'`.

## Testing

- Flask dependencies are not installed locally; pages are tested with the Playwright
  Chromium binary (see project memory).
- Cookie: log in with remember-me, delete `./.flask_session`, reload, and confirm the
  session is restored. Confirm logout removes the cookie and that a tampered or expired
  cookie lands on the login page.
- Entropic: valid token, invalid token, no token, token revoked mid-session.
- Tracker: compare its tables against the standalone file for the same lookback. The
  standalone file is the reference for whether the Python cycle logic is right.
- `flows/nominations.py` is pure Python with no network calls, so it can be unit-tested
  with saved sample postings. Cover a `standard` meter with and without a Timely cycle, an
  `hourly` meter, and a meter with a single posting.

## Found while building

- **Entropic answers 403, not 401, for an invalid token** on its data routes, with
  `{"detail": "Invalid token."}`. A key that lacks access to a route also gets 403, with a
  permission message. `providers/entropic.py` tells them apart by that text.
- **The supply-demand routes now return 200 with Chris's key** (they returned 403 in
  October), and `/supply-demand/national/current/` returns a different shape from the
  schema: a list of report objects with `report_cycle`, `report_date` and `data`.
- **`/flows-by-gas-day/` can return more than one row per meter per day**: 83 of 20,230
  meters did on the day checked, each pair differing by `subdataset`. A daily tool has to
  choose between them; do not sum them.
- **56 of 20,318 rows had negative quantities and 118 had none.**
- **The schema is saved as `ENTROPIC_API.json`** (downloaded 2026-12-09, version
  "1.0.0 (v0)").

## Open questions

Questions 2, 5 and 6 below are answered: no rate limiting was hit at four parallel
requests, the schema is downloaded, and quantities are in Dth.

1. **Entropic-only users.** Will everyone have an NGI key? Allowing login with Entropic
   alone means reworking every guard and is a much larger change. The plan assumes no.
2. **Entropic rate limits.** Unknown. Determines how aggressive the Phase 4 cache and
   concurrency should be.
5. **Current Entropic schema.** Route and field names for v0 are in `ENTROPIC_API.md`,
   from the docs page as pasted on 2026-12-09: the same 28 routes as October with the
   prefix changed from `/api/` to `/v0/`. Still unchecked: field types, query filters,
   and whether live rows match the schema.
6. **Are flow quantities normalized to Dth?** See "Units" under Phase 4.
