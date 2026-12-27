# RUNBOOK
## 2026-11-01 — Brokenbeats stalls on RU despite a working foreign route

Owner proposes FI193.8.114.209 after NL desktop SSH fails. Application tunnel
still answers:8399relay and3399 foreign API. Actual Brokenbeats audio via3399 is
healthy (>100KB/2.77s), while RU direct/main/public paths return200 audio/aac,
then stop at exactly24007bytes through8/12/18s. NoLife control works. Actual
browser Retry starts with our proxy; do not infer initial order from the final
failed direct currentSrc. Sol/Astra contract prefers configured foreign egress
only for the two exact measured Brokenbeats mounts. Luna implemented API only;
no generic body splice, frontend change or global foreign reroute. FI has no
RadioAtlas runtime and was not modified; switching fallback alone cannot fix
accepted-but-stalled direct media. New branch excludes unpublished d69d691.
[Evidence and release criteria](docs/BROKENBEATS-ROUTING-2026-11-01.md),
[contract](docs/CONTRACT-brokenbeats-egress-2026-11-01.md).

First candidate a2f8e43 was correctly blocked: CI462pass/7skip/1failure in a
headphone fixture identity snapshot. It raced the prior Pause's React metadata
settlement (Mock Song/Tokyo FM -> Tokyo FM/Japan), reproduced1/156cases locally.
Luna added concrete paused/playing/exact-identity waits without removing any
assertion; identical repeats pass156/156. Root/Astra reviewed. No player source
change; local full serial and new-SHA CI are still required for publication.

## 2026-10-23 — main PWA category mitigation; physical acceptance open

Second04577b9 export has42entries, three hidden system resumes in playback,
resolved16/14/20ms with retained position/readyState4. Return restores JSauto;
the last fresh automatic lab visit contains no Play. Owner separately reports
main Pause/Play works after lab but fails after app refresh/reopen (NOT phone
reboot). Carryover/navigation effects remain alternatives to category causality.
Owner also reports installed PWA has +/-10 while browser tabs have Next/Previous.
Sol/Astra accepted a narrow main installed-Apple-PWA category mitigation for
implementation/release; Luna implemented code/tests. Explicit Play may acquire auto to
playback once, retain through Pause/switch/retry, conditionally restore on
Stop/unmount. No new pagehide/handler/recovery policy. Tabs unchanged, lab still
default-auto. Main audible iPhone, OS buttons, call and wrong-app activation
acceptance remain OPEN. Sol verified both typechecks,994units/119files,
full functional463passed/7skips(13.1min),build and four expected-red ownership
mutations. Astra independently reviewed final code without blockers. Publication
requires exact-SHA CI/deploy and server/public smoke; the local receipt is
output/main-pwa-category/RELEASE-RECEIPT.md. This entry alone claims no deploy.
[Contract](docs/CONTRACT-main-pwa-playback-category-2026-10-23.md),
[implementation and checks](docs/MAIN-PWA-PLAYBACK-2026-10-23.md),
[trace chronology](docs/IOS-PLAYBACK-TRIAL-04577b9-2026-10-23.md).

## 2026-10-23 — first positive trial (historical, before the follow-up above)

Owner confirms audible resume in standalone lab04577b9, playback/applied,
originalTypeauto. Four hidden system Pause/Play pairs (1.301–5.068s pauses)
resolve16–21ms with retained position/readyState4. All60entries reviewed by Sol
and Astra. Final manual_heard is retrospective after a concluding Pause.
Short-cycle physical result accepted; no same-build automatic control, full20s
post-resume observation, long-pause/call/Next or wrong-app activation acceptance.
At this point main integration was held for a same-build automatic control.
The later follow-up above supports a separate bounded mitigation; it does not
turn this first trial into causal proof.
[Evidence and procedure](docs/IOS-PLAYBACK-TRIAL-04577b9-2026-10-23.md).

## 2026-10-21 — isolated PWA fails before hidden Play callback

Physical standalone f70f66e acceptance failed. Owner's23:57 export contains42
events across two visits: hidden Pause reached the lab both times, kept the
source buffered (readyState4,t9.6/10.8), and was followed by no hidden Play
callback. Owner confirms pressing Play on the named Minimal PWA player card,
then seeing Not Playing; they did not press the empty widget's Play, which can
launch Apple Music. Do not request that action. The journal continues after
return, including a paused manual_silence marker. There is no hidden resolved
Play/growing-clock silence in this export; do not substitute the older7da trace.
The first visible resume resolves50ms and progresses9.6->15.7. A visible Stop
followed97ms later by pagehide is compatible with Return, not proof of OS Stop.
The cover is our icon192; null AudioSession state is unknown, not inactive.

This reproduces the failure without application recovery logic. Handler
registration, native routing and process wake eligibility remain alternatives.
The next bounded experiment adds an explicit opt-in AudioSession playback type
before initial Play, retaining it through Pause with conditional owned restore
on release. Default stays automatic; no rebind, timer, source replacement or main
player change. The report identifies trial/application result and command source.
[Contract](docs/CONTRACT-audio-session-trial-2026-10-21.md).
Neither this trial nor desktop media progress closes physical acceptance or the
wrong-PWA activation incident. Keep installations intact and export evidence.

## 2026-10-20 — minimal installed-PWA player isolation

The owner authorized a minimal player and production release for iPhone testing.
The implementation uses a separate same-origin `/audio-lab.html` Vite document,
entered from Settings developer diagnostics after Stop of the main player.
It uses one native element and fixed NoLife proxy source, standard MediaSession
Play/Pause/Stop, no recovery engine/WebAudio/AudioSession override or new timer.
The local bounded journal and manual heard/silent marks do not measure native
process affiliation or audible output automatically. This is not a proven repair.
[Contract and physical procedure](docs/CONTRACT-minimal-pwa-player-2026-10-20.md).
System Stop releases the element and keeps the report available; Return exits
the page. The entry is directly under Settings → For developers → Minimal PWA
player. Do not install another PWA or clear the current one for this comparison.
Local verification/publication evidence is kept in `output/minimal-pwa-player/`;
the physical iPhone background incident remains open regardless of those checks.

## 2026-10-20 — correction: sound depends on another PWA being foreground

Owner confirms iOS 26.6.1. Ordinary Safari and Chrome tabs work. Reinstalling
RadioAtlas replaced ±10 with Next/Previous but did not repair silence. Owner
then removed the unrelated retailer PWA: artwork now opens a different installed
PWA («Родня»). The initial report of restored operation was qualified immediately
afterward: sound worked ONLY while that other PWA was foreground. Returning to
Home or locking the screen reproduces failure. **No working environment
workaround or background recovery has been established.** The earlier recovery
interpretation was premature. Sound and wrong-target activation both remain open.
Investigate native presenting/host attribution and background eligibility as a
common hypothesis, not a proven mechanism. Do not request more PWA deletions.

The default-off AudioSession diagnostic proposal was stopped before Luna made
any runtime/test edits. No source change or production release was performed.
[Chronology and limits](docs/IOS-ACCEPTANCE-7da63c4-2026-10-20.md);
[unsubmitted native-activation field-report draft](docs/WEBKIT-PWA-ACTIVATION-2026-10-20.md).

## 2026-10-20 — 7da63c4 failed physical acceptance; wrong PWA activation

The owner retested NoLife-Radio on published `7da63c4`: after system Pause,
sound never returned. The new recorder distinguishes accepted buffered Play
without progress from a later reconnect whose native clock advances for forty
seconds while hidden, still inaudibly according to the owner. A no-progress
watchdog cannot detect that latter failure. Do not label media-time progress
as audible recovery or close the incident using automated release gates.

The retailer «Лента» is another installed PWA and is shown separately from
RadioAtlas in the app switcher. The owner reports that system-player artwork
opens it. The earlier internal-Feed restoration explanation below was wrong;
absence of an address bar does not identify the foreground web app. ±10-second
controls remain visible despite a skippable queue. Native Now Playing ownership
is a supported investigation direction, not a proven common root cause.
See [trace reconstruction, source evidence and next controlled comparison](docs/IOS-ACCEPTANCE-7da63c4-2026-10-20.md).

## 2026-10-20 — iPhone acceptance failed on ce12fc0

Release `ce12fc04a24adba44947a43b15ab17e51bb59d04` passed the required
same-SHA CI and production publication, but the owner's physical standalone
retest failed. System Play reached the app and no longer immediately emptied
the buffered source; native media time nevertheless stayed at 7.9 seconds for
52.791 seconds after the first hidden Play. Another hidden Play was followed
by emptied after 15.722 seconds. A foreground attempt also produced native
decode error 3. Neither timer suspension nor an upstream failure is established
by the current trace: it lacks recovery decisions and watchdog execution data.

The owner originally described «Лента» in a window **without an address bar**.
The later screenshots establish that this was the separate retailer PWA, not
RadioAtlas Feed; the initial restoration explanation was incorrect.
The owner recalled NamKoCom Radio and NoLife-Radio; the trace cannot associate
the two playback cycles with those stations. Disappearing Now Playing artwork
and seek buttons remain physical observations, not measured system UI state.

The bounded follow-up is documented in
[CONTRACT-ios-session-followup-2026-10-20](docs/CONTRACT-ios-session-followup-2026-10-20.md):
clear stale live position state, disable unsupported live seek actions and
extend the existing opt-in local recorder. A separate measured route repair
prefers the existing proxy for NamKoCom's exact MP3 mount, retaining direct
fallback; other mounts and NoLife routing are unchanged. Do not call this a verified repair
of silent locked-screen resume or add speculative recovery timers/AudioSession
overrides. The iPhone incident remains open.

## 2026-10-20 — explicit Play after a healthy hidden pause

First release attempt `5c2f9f8` was held before deployment: CI39454890161
passed types/fast tests but both browser jobs failed installing Chromium.
The GitHub runner had migrated to Ubuntu 26.04, unsupported by locked
Playwright 1.57. Browser CI and manual baseline drawing now pin Ubuntu 24.04;
test commands, expectations and same-SHA deploy gates remain intact.

Owner's physical iPhone standalone trace on `f4ef231` delivered both system
Pause and Play while hidden. After a 2.319-second pause, Play was followed by
`audio_emptied` in 34 ms (`currentTime` 25.9 → 0, `readyState` 4 → 0).
Playback restarted only after foregrounding. Recovery debt from interruption
bookkeeping was being spent as an unconditional source reload, although debt
does not prove that an attached buffer is unusable.

The repair separates a direct explicit Play/progress trial from same-station
recovery after observed failure, preserving the frozen-unpaused case investigated
in `01a233a`. No silent keepalive or MediaSession handler changes. Release,
verification and remaining physical-device acceptance are recorded in
[EXPLICIT-PLAY-REPAIR-2026-10-20](docs/EXPLICIT-PLAY-REPAIR-2026-10-20.md).
Do not close the iPhone incident using unit/browser results alone.

## 2026-10-11 — global GPT-6 Luna text release

Owner approved $5 total, including live checks. Separate campaign
`lira-gpt6-luna-global-text-v1` in the existing persistent ledger; never reset
comparison/owner-trial or silently raise its cap. Operator helper
`addGlobalTextBudgetCampaign(path, 5000000)` is additive/idempotent, rejects
mismatches; runtime only opens a pre-provisioned ledger. Runtime refuses caps
above $5. Conservative reservations are not the OpenAI invoice.

Opt-in shared API configuration: `LIRA_GLOBAL_GPT_ENABLED=1` and
`LIRA_GLOBAL_GPT_BUDGET_LIMIT_USD=5`; reuse the existing server-only dedicated
`LIRA_PILOT_OPENAI_API_KEY`, loopback relay base and persistent budget path.
DeepSeek remains explicit reserve. Primary/default/reserve share the same
Tavily client and existing daily cap. Screenshot UI/runtime is excluded from
this selective release; no NL relay update is required for existing text calls.

Activated 11.10: release522e0e0, CI38114337642 required jobs success,
deploy38114337640 success; current/API/bot/harvester/health verified.
Global reserved after live checks 71,727 micro-USD of 5,000,000. Prior campaigns
unchanged. Details/quality gaps: docs/LIRA-GLOBAL-2026-10-11.md.
Deploy copies shared configuration to
the release and recreates PM2 processes; ephemeral `pm2 set` is not durable.
Back up configuration before changing only these nonsecret flags; never print
or copy keys locally. Disable global mode by setting its flag to 0, then deploy
or recreate only our API process with its correct cwd; this restores the
previous configured default/pilot routes and does not erase the ledger.

## 2026-10-09 — owner-only GPT-6 Luna bot pilot

Published `b3255b3`: same-SHA gating CI37918923820 and deploy37918923784 success.
RU current, bot process and public API health verified. Pixel report did not
run because Chromium installation failed. Three internal owner requests proved
Luna selection and reserved $0.017528 of owner-trial; epoch/Amiga followups
returned no cards, so this is a provider trial, not a quality-upgrade receipt.

Server-only opt-in: `LIRA_PILOT_TELEGRAM_ID` (exact numeric owner identity),
`LIRA_PILOT_OPENAI_API_KEY` (dedicated key),
`LIRA_PILOT_OPENAI_BASE_URL=http://127.0.0.1:8399/openai`,
`LIRA_PILOT_BUDGET_DB_PATH=/opt/RadioAtlas/shared/data/lira-luna-budget-20261009.sqlite`.
Do not change `AI_PROVIDER`, the global `OPENAI_API_KEY`, vision settings or
DeepSeek settings to enable this pilot. Web/Mini App and other bot users remain
on the default runtime. Pilot has no Tavily; both runtimes share admission caps.

Ledger campaigns: $1.00 comparison + $1.99 owner trial; one separately recorded
smoke cost estimate $0.0000138. Runtime/eval open **existing** state only.
Explicit operator `eval:lira -- --init-budget` initializes an absent file once,
without a model call, and refuses an existing filename. Never delete/recreate
the DB or change campaign IDs to bypass exhaustion. Missing/corrupt state or
unknown model/endpoint fails closed. Report conservative reservations separately
from usage-based estimated cost; provider billing is authoritative.

RU model lookup returned `unsupported_country_region_territory`; NL worked.
The existing NL Telegram relay now owns only the fixed POST `/openai/responses`
route for Luna: 128KiB request, 1MiB response, two active requests, 20s deadline,
text-only, <=1000 output tokens, no streaming/tools/background or provider storage.
Unknown Authorization-bearing routes are refused before Telegram forwarding.
Deploy matching `telegram-relay.mjs` + `openai-relay.mjs` to the relay's sibling
directory; retain existing unrelated helpers. Restart the active service
explicitly (`enable --now` alone is insufficient), then prove credentialless
GET `/openai/responses` =>405 and invalid Telegram token =>401 **before** any
real bearer request. Keep provider errors sanitized and paths/keys out of logs.

Disabling the pilot: remove `LIRA_PILOT_TELEGRAM_ID` from shared API env and
restart our API normally; keep the ledger so re-enabling cannot reset spend.
Rollback the relay entrypoint only with a matching module set; no neighboring
service, kernel limit or public port change is required.

Evidence and current publication state: [pilot report](docs/LIRA-LUNA-PILOT-2026-10-09.md).

## 2026-10-08 — reliability publication and Lira repair

Deploy37369724539 for a653d54 initially failed before deploy: GitHub could not
acquire a hosted runner. CI37369724677 was green. Re-running only failed deploy
jobs on08.10 passed the same-SHA gate and deployment; RU release symlink,
public/api health and public bundle marker confirmed a653d54. Do not describe
an unacquired runner as an application crash or queued deploy as publication.
Lira repair uses a separate master-based backport, not the unaccepted calm-home
composition. See docs/LIRA-REPAIR-2026-10-08.md for tests and inspected captures.
Current slice made no billable model calls; all earlier paid journals stay closed.

## 2026-10-03 — optional Tavily fallback through the Telegram relay

When a direct Tavily search returns 403, the API makes one fallback request to
`http://127.0.0.1:8399/tavily/search` through the existing RadioAtlas Telegram
relay, when the API's existing `TELEGRAM_API_ROOT` points at that loopback. The
direct attempt and fallback share the same absolute eight-second API deadline;
a successful relay response can mark relay egress preferred for later searches
in that API process. The relay has its own eight-second upstream deadline and
forwards to the fixed `https://api.tavily.com/search` endpoint. Other
`/tavily...` paths are rejected locally and are never sent to Telegram.

The Tavily key remains configured only in the API environment. On the Russian
host, its bearer header travels in process memory over the existing loopback
connection and SSH tunnel to the NL relay, then over TLS to Tavily. The relay
holds it only in memory for that request: it neither loads an API key from its
environment nor stores or logs the key or request path. This adds no service,
environment variable or tunnel; it reuses `TELEGRAM_API_ROOT` and the existing
port-8399 tunnel. `AI_WEB_SEARCH_ENABLED` and `TAVILY_API_KEY` remain the API's
existing feature toggle and credential.

The NL relay entry and helper must be installed beside each other because the
entry imports the helper relatively:

- `/opt/RadioAtlas/shared/telegram-relay.mjs`
- `/opt/RadioAtlas/shared/tavily-relay.mjs`

Before this change, the entry was saved at
`/opt/RadioAtlas/hotfixes/lira-tavily-20261003/original-telegram-relay.mjs`.
To roll back, restore that entry and restart only the existing relay service:

```bash
cp /opt/RadioAtlas/hotfixes/lira-tavily-20261003/original-telegram-relay.mjs /opt/RadioAtlas/shared/telegram-relay.mjs
systemctl restart radioatlas-telegram-relay.service
systemctl --no-pager --full status radioatlas-telegram-relay.service
```

The old entry does not import the helper, so the helper can remain in place.
Do not restart the API, bot, tunnel or other services for this rollback.

Secret handling for this slice: the owner explicitly authorized server-only
environment reads needed for the agreed $3 music campaign and egress diagnosis.
The launcher loads existing API credentials into its child process; key values
are never printed, persisted by the runner or copied off the server. The normal
restriction still applies when no such owner authorization exists.


## 2026-10-01 — NL radio upstream sockets exhausted TCP memory

On NL (`rodnya-vps`), the RadioAtlas API still ran release `2096836`.
Before mitigation: 959 API file descriptors (938 socket descriptors), TCP
memory 177104 pages (~692 MiB), `tcp_mem` upper threshold 177012 pages,
and available host RAM 189 MiB. Restarting **only** `radioatlas-api` reduced
TCP memory to 30 pages and restored 2374 MiB available RAM. Bot and harvester
remained stopped; neighbours and kernel limits were not changed.

The pinned-agent response wrapper eagerly read live bodies without consumer
backpressure. Cancelling its locked underlying stream failed, and graceful
agent close waited for an infinite request. It now pulls one chunk on demand,
cancels the owning reader, and destroys the agent on cancellation/error.
Client disconnects also abort requests before headers; metadata probes abort
unfinished bodies before removing their deadline. In-flight manifest work is
client-owned (completed manifest caching remains), so one caller cannot abort
another caller's fetch.

Regression fixtures assert actual peer TCP closure, repeated cancellation,
bounded producer backpressure, pre-header disconnection, and independent
manifest callers. Five regressions fail on the old NL source and pass with
the backport. Deployment and post-release observations are recorded in
`docs/NL-TCP-INCIDENT-2026-10-01.md`.

## 2026-09-27 — station-card release stopped on a real dock swipe race

Release `fbad6b5` was refused before deployment: CI run `36329910169`
passed the fast gate but failed the legacy dock's left-swipe case (399 passed,
7 skipped). The unchanged case reproduced locally in 1/12 repetitions at six
workers. Event observations showed a touch starting on the plain track `div`
and metadata replacing it with a `button` before the drag finished; subsequent
touch events no longer bubbled through the dock.

A controlled regression holds the metadata response until after native CDP
touchstart. The old markup disconnects the original target. The fix keeps the
track row and text span mounted, adding button semantics and keyboard actions
only when a capturable track exists. The no-track state remains plain text.
This changes neither the queue nor playback transport. Keep the original real
touch, vertical-scroll and tap tests; do not replace them with synthetic clicks.
Final verification and actual release are recorded in
`docs/RELEASE-STATION-CARDS-2026-09-27.md`.

## 2026-09-20 — release CI stopped on a persistence-test race

The `fa67e2a` release was refused before server deployment: CI run
`35533192651` failed the daily-series durability test (597/598 API tests).
The test slept 400ms after scheduling a debounced asynchronous write, then
read the old file before persistence completed. It now awaits the existing
`flushObservabilityStore()` promise; the two-day assertion remains intact.
No API runtime change. Focused durability 6/6, full API 598/598 with a temporary
observability store, and root test typecheck passed. On this long-lived local
checkout, the unisolated API contract run hit the metrics key ceiling; use a
fresh temporary `OBSERVABILITY_STORE_PATH` for verification, not production data.
Logs: `output/1c3-release-*.log`.

## Dev
```bash
npm install
npm run dev:webapp
npm run dev:bot
```

Use Node.js 24+ and npm 10+. The API account and station-intelligence stores use
`node:sqlite`, so older Node runtimes are not supported.

## Node runtime on the VPS

Production runs **Node 24.19.0** (NodeSource apt, `node_24.x nodistro`) since
2026-08-15; it was 22.22.0 before. CI and `engines.node` track the same major on
purpose — a green gate on a runtime nobody runs proves less than it looks like.

The runtime is **shared with the neighbouring services on this box**, so an
upgrade is not a RadioAtlas-only decision. Who is affected:

- `rodnya-backend.service` and `rodnya-web-static.service` run `/usr/bin/node`
  directly and restart with it. Both are pure JS (no native modules), so a major
  bump is cheap — but they do need an explicit `systemctl restart`.
- FoddersGameBot runs under Docker Compose and uses its image's node. Unaffected.
- RadioAtlas's own native modules (`@resvg/resvg-js`, `lightningcss`, rollup,
  rolldown) are all N-API prebuilds and `npm ci` runs per deploy, so there is
  nothing to rebuild by hand.

Upgrade sequence that was actually used:

```bash
cp -a /etc/apt/sources.list.d/nodesource.list /root/nodesource.list.bak-$(date +%F-%H%M%S)
echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_24.x nodistro main"   > /etc/apt/sources.list.d/nodesource.list
apt-get update && apt-get install -s -y nodejs   # dry run first: expect ONE Inst line
apt-get install -y nodejs
pm2 start /opt/RadioAtlas/current/ecosystem.config.cjs --update-env && pm2 save
systemctl restart rodnya-backend.service rodnya-web-static.service
```

⚠ **Do not use `pm2 update`.** It is the documented way to move the daemon onto
a new node, and on this box (pm2 6.0.14) it hung: it killed the God daemon and
every app, then never returned, leaving the API down and `:3001` refusing
connections. Recovery is to kill the stuck `pm2 update` process and start from
the ecosystem file, which is what the deploy script does anyway:

```bash
pkill -f "pm2 update"
pm2 start /opt/RadioAtlas/current/ecosystem.config.cjs --update-env
pm2 save
```

Verify the upgrade against all four surfaces, not just `/health`:

```bash
node -v && npm -v                                             # 24.x / 11.x
curl -sS http://127.0.0.1:3001/health                         # {"ok":true}
curl -sS -o /dev/null -w '%{http_code}
' http://127.0.0.1:8080/health   # rodnya backend
curl -sS -o /dev/null -w '%{http_code}
' http://127.0.0.1:8098/         # rodnya static
curl -sS -o /dev/null -D- http://127.0.0.1:3001/share/story/<uuid>.png | grep -i fallback
```

The story card is the one that matters most: an `x-radioatlas-fallback` header
means satori/resvg did NOT render and the native path is broken on the new
runtime. No header means it rendered live.

Rollback: restore the saved `nodesource.list`, `apt-get update`, then
`apt-get install -y --allow-downgrades nodejs=22.*`, and repeat the same restart
sequence.

## Bot env
- `BOT_TOKEN`: Telegram bot token
- `WEBAPP_URL`: public webapp URL
- `API_URL`: API base used by the bot for billing, reachability, and AI calls. In production use the canonical URL `https://radioatlas.ru/api`, not a redirected alias such as `https://radioatlas.duckdns.org/api`.
- `WEBAPP_DEEPLINK`: optional deep link
- `INTERNAL_WEBHOOK_TOKEN`: shared secret used as the `X-Internal-Token` header on the bot → API billing webhook forward. Must match the API's `INTERNAL_WEBHOOK_TOKEN` exactly. Generate with `openssl rand -hex 32`. If unset, the bot logs a warning at startup and still **always replies** to the user with the T0.2b apology copy (rather than silent disappointment) — the forward itself is skipped.
- `AI_ENABLED`: set to `1` only when the API process also has `AI_ENABLED=1` and the key selected by `AI_PROVIDER`. If bot AI is enabled while the API AI endpoint is missing or unreachable, private text messages degrade to the warm fallback.
- `SUPPORT_HANDLE`: where users are directed when a billing webhook forward fails or the bot env is misconfigured (T0.2b apology copy). Format is a Telegram handle like `@ahjkuio` (the default fallback) — switch to `@radioatlas_support` once that account is live. Each failure path also emits a single-line JSON stderr log: `event: 'billing_webhook_forward_skipped' | 'billing_webhook_forward_failed' | 'billing_webhook_succeeded_no_keyboard'`, `reason: 'empty-payload' | 'api-url-missing' | 'env-missing' | 'network' | 'http-<status>' | 'webapp-url-missing'`, plus `purchaseId`, `chargeId`, and on `reason: 'network'` an `error` string (extracted via `error.message`, since `JSON.stringify(new Error('x'))` is `'{}'`).

## API env
- `INTERNAL_WEBHOOK_TOKEN`: shared secret required on `POST /billing/telegram/webhook`. Requests without `X-Internal-Token` or with a mismatched value get 401. If the env is empty the route rejects every call (fail-closed). Must match the bot's `INTERNAL_WEBHOOK_TOKEN` exactly.
- `AI_ENABLED` + provider key: enable the Mini App `/ai/chat` and internal `/internal/bot/ai-chat` endpoints. `AI_PROVIDER=deepseek` (default) reads `DEEPSEEK_API_KEY`; `AI_PROVIDER=openai` reads `OPENAI_API_KEY`. A missing selected key leaves AI disabled.
- `DEEPSEEK_BASE_URL`, `DEEPSEEK_MODEL`, `OPENAI_BASE_URL`, `OPENAI_MODEL`, `AI_REASONING_EFFORT`, `AI_MAX_OUTPUT_TOKENS`, `AI_TIMEOUT_SEC`: optional model tuning. OpenAI defaults to `gpt-5.6-luna` through the Responses API. Keep DeepSeek as production default until the same representative Lira prompt set passes quality, latency, action-success, and token-cost comparison.
- `AI_WEB_SEARCH_ENABLED` + `TAVILY_API_KEY`: optional grounded web search for factual questions; required for sourced song-creation context, documented author intent, and resolving a direct lyrics page. A direct Tavily 403 can use the optional fallback through the existing loopback Telegram relay on port 8399; see the dated relay note above. Without it Lira still offers a safe external lyrics search link and may interpret supplied text/metadata, but must not invent factual history.
- `BILLING_RECONCILE_ENABLED`: T0.2c reconcile sweep toggle. Defaults to enabled. Set to `0` in tests/CI (or for emergency stop) to keep the in-process `setInterval` from firing real `getStarTransactions` calls; the `/test/billing/trigger-reconcile` fixture endpoint stays available regardless and runs a single sweep cycle synchronously. Sweep needs `TELEGRAM_BOT_TOKEN`/`BOT_TOKEN` (already used by the invoice flow) — boot logs a warning and skips the sweep if the env is missing. Assumes single API instance; PM2 cluster mode would need a DB-side lease (see `billingReconciliation.ts` header). The sweep emits these structured stderr log events: `billing_reconcile_dead_letter` (`{purchaseId, attempts, lastError}` — fires once per row when `reconcile_attempts` crosses 4→5), `billing_reconcile_telegram_fetch_failed` (Telegram API outage, this tick skipped, no row state mutated), `billing_reconcile_grant_failed` (in-process `confirmBillingPurchase` threw — rare, row still attempts++ on next tick), `billing_reconcile_tick_crashed` (defensive catch around the whole tick — should never fire, indicates a bug).
- `ALLOWED_ORIGINS`: comma-separated allow-list of origins permitted to read the API cross-origin (exact match, case-insensitive on scheme+host). Required in production - the API process exits non-zero on boot if `NODE_ENV=production` and this is empty. In dev (any other `NODE_ENV`) it falls back to `http://localhost:5173,http://localhost:5174,http://127.0.0.1:5173,http://127.0.0.1:5174`. The production value at the time of writing is:
  ```
  ALLOWED_ORIGINS=https://radioatlas.duckdns.org,https://web.telegram.org,https://k.telegram.org,https://a.telegram.org,https://z.telegram.org
  ```
  Requests with no `Origin` header (curl, server-to-server, liveness probes) pass through with no CORS headers attached. Browsers receiving a response without `Access-Control-Allow-Origin` for a non-allow-listed origin will refuse the response automatically; the API does **not** 403 on a mismatched origin so that legitimate same-origin POSTs that happen to include an `Origin` header are not broken.
- `NODE_ENV`: set to `production` on every production deploy. Drives the `ALLOWED_ORIGINS` requirement above (and future production-only guards).
- `CATALOG_CACHE_TTL_MS`: how long a fetched catalogue stays authoritative. Defaults to 6 hours. The rebuild is the API's memory high-water mark (292MB steady -> 789MB peak), so this is a memory knob as much as a freshness one; the web app caches its Home summary for 6h anyway. Minimum 60s.
- `CATALOG_DATA_DIR`: where the fallback catalogue snapshot is written. Production pins it to `/opt/RadioAtlas/shared/data/catalog`; the default resolves next to `apps/api/dist`, which on the VPS is inside the release directory, so every deploy discarded the freshest catalogue and left only the bundled artifact to fall back on. Tests point it at a temp directory — without it, the mirror-race integration test overwrites the developer's own 70MB snapshot with its two fixture stations.
- `OBSERVABILITY_STORE_PATH`: absolute path of the metrics file. Production pins it to `/opt/RadioAtlas/shared/data/observability/metrics.json` through `ecosystem.config.cjs`; leaving it unset resolves next to `apps/api/dist`, which on the VPS means inside the release directory and therefore wiped by the next deploy. See "Where the metrics live" below. `OBSERVABILITY_RETENTION_MS` (7 days) and `OBSERVABILITY_BACKUP_COUNT` (2) tune the same store.
- `SCENE_ARTWORK_ENABLED`: optional cached station-atmosphere generator. Keep `0`
  until the Cloudflare account and token below are configured. Public web clients
  can only read cached scenes; they cannot start generation.
- `CLOUDFLARE_ACCOUNT_ID` + `CLOUDFLARE_API_TOKEN`: Cloudflare Workers AI REST
  credentials for `@cf/black-forest-labs/flux-2-klein-4b`. The token needs only
  Workers AI Read and Edit permissions and must never use a `VITE_*` name.
- `SCENE_ARTWORK_DIR`: persistent absolute cache directory. Production should use
  `/opt/RadioAtlas/shared/scene-artwork`; do not store generated files inside a
  release directory because old releases are pruned.
- `SCENE_ARTWORK_DAILY_CAP`, `SCENE_ARTWORK_CONCURRENCY`,
  `SCENE_ARTWORK_QUEUE_MAX`, `SCENE_ARTWORK_STYLE_VERSION`: optional safety and
  cache-version controls. Defaults are deliberately conservative for the free
  Workers AI daily allowance.

### Test fixtures
`ENABLE_TEST_AUTH_FIXTURES=1` exists only for dev / CI / contract tests. It MUST NOT be set in production:
- The API process **refuses to boot** when `NODE_ENV=production` and `ENABLE_TEST_AUTH_FIXTURES=1` (boot assertion in `apps/api/src/index.ts`, fail-closed with exit 1 + fatal stderr).
- As defence-in-depth, `registerAuthRoutes` and `registerBillingRoutes` **also refuse to register the `/test/*` surfaces** if a caller bypasses the boot assertion and wires them with `nodeEnv: 'production'`. They log a fatal "test fixtures attempted to wire in production - refusing" line and skip the block; the rest of the API keeps serving traffic.
- When `NODE_ENV=production` and `ENABLE_TEST_AUTH_FIXTURES` is unset (the correct prod posture) the `/test/*` routes are simply **not registered** - hitting any of them returns 404.

Gated endpoints behind the flag (every one of these mints state on the live store and would let an unauthenticated caller forge sessions / flip billing if exposed):
- `POST /test/auth/seed-conflict`     — seed a current+incoming account pair and return a session token.
- `POST /test/auth/issue-session`     — mint a fresh session token for an arbitrary accountId.
- `POST /test/auth/expire-session`    — force a session row's `expires_at` into the past.
- `POST /test/auth/inspect-session`   — read `{ exists, expiresAt, accountId }` for a token.
- `POST /test/billing/seed-purchase`  — create a pending billing purchase row for an accountId (bypasses the Telegram round-trip used by `/billing/telegram/create-invoice`).

Additionally, `apps/api/src/googleAuth.ts` and `apps/api/src/vkAuth.ts` short-circuit their `fixture-google:` / `fixture-vk:` credential decoders on the same env var so the contract test credentials cannot be forged against a production deploy.

## Webapp env
- `VITE_TG_BOT`: bot username used to build share deep links
- `VITE_API_URL`: optional API base for catalog/proxy (empty by default)
- `VITE_AI_ENABLED`: Lira navigation flag. Vite dev defaults it on unless explicitly set to `0`; production requires `1`. Replies additionally require API `AI_ENABLED=1` plus the selected provider key.
- `VITE_GLOBE_SATELLITE_TILE_URL`: optional satellite tile template for close Globe zoom (`{z}/{x}/{y}` placeholders). Defaults to Esri World Imagery; leave empty only if you want the bundled Blue Marble fallback at every zoom level.

For local browser QA, run `npm run dev:webapp` and `npm run dev:api` in separate
terminals. If only Vite is running, `/api/image` proxy `ECONNREFUSED` messages are
expected; they do not mean the webapp command was wrong.

Lira song QA:
- With a known current track, ask «что сейчас играет?» in ordinary chat text:
  the Mini App must send bounded `track + stationName` context to `/ai/chat` and
  Lira must answer from it without a model call. When metadata is missing, she
  may name the active station but must not invent a track.
- Close and reopen Lira from the central navigation action, then reload the app:
  the same single local thread must return. Clearing it requires confirmation.
- Ask «включи The Weeknd»: the exact `Exclusively The Weeknd` catalog card must
  lead; a generic pop slate must not replace it.
- Ask for lyrics only: expect no full lyrics, an external source link, and no station cards.
- Ask about meaning: with Tavily enabled, expect a lyrics-content search before
  the meaning/context search, one short excerpt at most, and a full-text source
  button. Cleaned page text is model context only and is never returned wholesale.
- Ask about meaning and creation context: sourced facts stay distinct from interpretation.
- Paste lyrics for analysis: the reply may analyze them but must not echo long passages.
- Disable Tavily: expect an honest grounding limitation, not invented history.

Lira agent QA:
- With a station playing, ask «добавь текущую в очередь», repeat it, and confirm
  the first action appends once while the second is reported as already queued.
- Ask «добавь текущую в избранное», repeat it, then «убери текущую из
  избранного»; favorite state must be idempotent and match the last command.
- Ask «поставь на паузу» twice; playback pauses once and the second turn changes
  no state. Without an active station, queue/favorite commands return a bounded
  `needs_input` response.
- Inspect `/observability`: retained `agentRuns` include provider/model, route,
  status, steps, tool timings, verifier result, warnings, duration, and tokens.
- For a provider A/B, run the same prompt/locale/current-station fixtures once
  with `AI_PROVIDER=deepseek`, then with `AI_PROVIDER=openai`; do not compare
  unlike traffic or switch production from a single anecdotal answer.

### Dead-provider triage (model_error)

Every model failure degrades to a warm deterministic reply on purpose, so a
listener never sees an error — which means a dead provider is invisible unless
you look for it. Since 2026-08-14 the run carries the failure out:

- The agent run is recorded as `status: failed` with a `model_error:<kind>`
  warning. Kinds: `billing`, `auth`, `rate_limit`, `provider_unavailable`,
  `timeout`, `network`, `http`. A deliberately disabled model (`AI_ENABLED=0`
  or a missing key) is configuration, NOT a model error, and stays silent.
- Counters: `ai_model_error` and `ai_model_error:<provider>:<kind>`, visible in
  `/observability` and `/observability/prometheus`.
- `billing` and `auth` additionally raise an observability alert (and hit
  `OBSERVABILITY_ALERT_WEBHOOK` when configured), throttled to one alert per
  provider+kind per 15 minutes. The other kinds are counted, not alerted —
  they are expected to recover on their own.
- Alert on `ai_model_error:*:billing`, `ai_model_error:*:auth`, and on a
  sustained rise in `ai_agent_run:failed`. These counters are only meaningful
  because the store now survives a deploy — see "Where the metrics live".
  A window that shows `ai_chat_request` but no `ai_agent_run:*` at all means the
  process restarted, not that the runs vanished.
- `modelErrors` never reaches the browser; `/ai/chat` still returns only
  reply/stations/serviceLinks/sources/actions plus the bounded `run` object.

Check a provider balance directly (values are never printed, only status):

```bash
# DeepSeek — 402 "Insufficient Balance" is the 2026-08-14 production failure.
curl -sS https://api.deepseek.com/user/balance \
  -H "Authorization: Bearer $DEEPSEEK_API_KEY"
```

Automated provider eval:
```bash
# Actual offline contracts: no dotenv, credentials or billable calls.
# --out resolves from apps/api (the npm workspace).
npm run eval:lira:offline -- --out=../../output/lira-offline-contracts.json

# Static provider-run planning only; this entry loads dotenv/config.
# Does not run contracts or validate current provider prices/model availability.
npm run eval:lira -- --dry-run

# Only after owner agrees a provider budget; existing API environment:
npm run eval:lira -- --provider=both --repeat=3 --out=artifacts/lira-provider-eval.json
```
The offline entry checks 17 deterministic scenarios with fixed expected UUIDs,
actions and station facts through the real agent/catalogue adapter. It fails
on unexpected model calls, external citations, service links or hidden writes.
Its report explicitly says `modelQualityAssessed: false`.

The provider runner requires that offline preflight to pass, then executes its
six separate model prompts. The offline total never increases provider passRate.
The fixture catalogue now respects country/tag constraints; comparisons with
older provider reports must account for this change. These automatic checks
are necessary contracts, not a human assessment of answer interest or truth.
The runner records every reply for human quality review. Cost is an
uncached estimate. Price defaults can be overridden with
`LIRA_EVAL_{DEEPSEEK,OPENAI}_{INPUT,OUTPUT}_USD_PER_MTOK`; verify the linked
provider price pages before a production decision.

Lyrics-content retrieval uses Tavily `include_raw_content: text` only on the
deterministic lyrics-analysis query. It consumes more provider credits than the
ordinary snippet path; keep the existing daily cap conservative and use a
licensed lyrics-display provider before ever rendering complete lyrics in-app.

## Deep link
- Share links use `startapp=station_<uuid>`; webapp auto-plays if station exists.

## Running the E2E suite locally

Two failures here happen before a single spec runs, so they look like a broken
checkout rather than a broken environment. Both are environment.

### No browser is installed locally, and nothing but CI installs one

`npm run test:webapp` needs a browser binary, and nothing in this repository
downloads it for you. Neither `playwright` nor `@playwright/test` declares a
`postinstall`, so `npm ci` and `npm install` fetch the library and not the
browser. CI's `browser` job runs `npx playwright install --with-deps chromium`
itself, which is why it can run the suite on a bare runner and your checkout
cannot. Run the download once per Playwright revision — it is
pinned per version, not per machine, so a bump to `@playwright/test` (declared
`^1.47.2`, currently resolving to 1.57, which wants `chromium-1200`) re-raises
the same failure on a machine whose cache is full:

```bash
npx playwright install chromium
```

Without it the suite fails with `browserType.launch: Executable doesn't exist
at ...`. Chromium is sufficient: `apps/webapp/playwright.config.ts` declares no
`projects`, so the run never asks for Firefox or WebKit. Beware that a machine
which already has a Playwright cache from some other project — the MCP browser
tools populate one — passes this without the command, which is exactly how the
gap survived: it is invisible on every box that has already hit it elsewhere.

### `http://127.0.0.1:4311/health is already used`

`playwright.config.ts` spawns two servers of its own before testing: the API
through `npm --prefix ../api run serve:e2e` on port **4311**, and Vite on
`PLAYWRIGHT_WEBAPP_PORT` (default **5174**). Only the webapp port has an
environment override — the API port is a literal on line 6 of the config, so
there is no way to move the suite off 4311. `reuseExistingServer` is false
unless `PLAYWRIGHT_REUSE_SERVER=1`.

The abort is an HTTP probe, not a port check: Playwright GETs the configured
`url` and treats 2xx/3xx as "already used". So this exact message means another
**e2e API** is answering `/health`. Something else holding 4311 — anything not
speaking HTTP, or anything answering 404 there — produces no such message at
all; Playwright spawns its own API, which then dies on `EADDRINUSE` in the
server log. In the root `npm test` chain this lands last, after typecheck and
the api/bot/script suites have already passed, so what an orphan costs is the
final exit code and a minute, not the earlier results.

The usual culprit is an e2e API that outlived the run that spawned it.
`serve:e2e` is plain `tsx src/index.ts` with no watcher, so in a process list it
is indistinguishable from a dev API; the port is what identifies it, and
`curl http://127.0.0.1:4311/health` answering `{"ok":true}` when no suite is
running is the confirmation.

Find the owner and end it:

```bash
netstat -ano | grep :4311
```
```powershell
Get-NetTCPConnection -LocalPort 4311 -State Listen | ForEach-Object {
  Get-CimInstance Win32_Process -Filter "ProcessId = $($_.OwningProcess)" |
    Select-Object ProcessId, CreationDate, CommandLine
}
Stop-Process -Id <pid> -Force
```

Print the command line before killing anything: a bare PID in a section whose
premise is "you cannot tell these two apart" has you kill blind. The e2e API
reads `... tsx ... src/index.ts` with no `watch`; your own `npm run dev:api`
supervisor carries `watch` and sits on 3001.

The other escape is to let the suite attach to what is already there:

```bash
PLAYWRIGHT_REUSE_SERVER=1 npm run test:webapp
```

That is a diagnostic shortcut, not a fix, and it is the more dangerous of the
two. It attaches to whatever answers on 4311 and 5174 regardless of who started
it — an API from another worktree or another branch, serving a different account
store, a different observability store and a different catalogue than the config
would have handed a fresh server. (All three are pinned to temp paths by
`playwright.config.ts`; `CATALOG_DATA_DIR` only joined them on 2026-08-17, so
before that even a fresh e2e server was reading the developer's own snapshot.) A suite that passes that way has tested the
neighbouring checkout, which is how green results survive genuinely broken code.
Use it to iterate on a spec you are actively debugging, never to conclude that
the suite is green.

## Measuring geometry in an E2E test

`boundingBox()` returns the TRANSFORMED box. Any assertion about size or
position taken while a mount animation is in flight measures the animation, not
the product — and it only fails under parallel load, because contention decides
whether the round-trip lands inside the window.

The Feed is the sharp case: `.station-feed-overlay` animates from
`scale(0.965)` over 240ms, so a 44px control measures 42.46px and misses a
43.5px floor. Use the helper before measuring:

```ts
await waitForAnimationsToSettle(page, '.station-feed-overlay');
```

It waits only for FINITE animations — the Feed's live dot pulses forever, and
waiting on that hangs the test instead of fixing it.

Do not fix this class by loosening a threshold. The touch-target floor, the
no-overflow rule and the #86 never-auto-switch rule are product contracts; the
measurement is what was wrong, not the number.

The suite also runs the API through `apps/api`'s `serve:e2e` script, NOT `dev`.
`dev` is `tsx watch`: editing an API source while the suite runs restarts the
shared server mid-request and fails whichever specs are talking to it.

### Why `toBeVisible()` was not a gate

The failing test did wait — `await expect(page.locator('.station-feed-card-name')
.first()).toBeVisible()` — and it gated on nothing. That element is
`opacity: 0` until `[data-focus=true]`, and **Playwright counts an opacity-0
element as visible**: it checks display, visibility and a non-empty box. So the
wait resolved at the instant the overlay mounted, i.e. at t=0 of the animation.

The threshold arithmetic: the assertion passes only once the overlay's scale
reaches 43.5/44 = 0.98864, which on `cubic-bezier(0.22, 0.9, 0.24, 1)` is ~47ms
into the 240ms. A `toBeVisible()` on a fading-in element buys none of it.

### Three things not to reach for when this suite is red

- **`emulateMedia({ reducedMotion: 'reduce' })` or `animations: 'disabled'`** to
  settle geometry. Both work, and both quietly change the subject from "what a
  default-settings user gets" to "what a reduced-motion user gets". Wait for the
  animation instead.
- **Raising a tolerance** — `43.5` for the touch-target floor, `0.04` for the
  visual baselines, `toBeLessThanOrEqual(0)` for document overflow. These are the
  product contracts; the measurement is what was wrong, never the number.
- **`retries` in `playwright.config.ts`.** It would hide exactly the signal that
  made this diagnosable: a spec failing twice on the same line is a defect, and
  retries erase the difference between that and noise.

If a test ever needs Playwright's `page.clock`, install it AFTER boot, not
before `goto`: `clock.install()` fakes `requestIdleCallback`, which the app uses
to preload the playback runtime, so a pre-`goto` install deletes the code path
under test.

## iPhone interruption investigation (2026-09-22, not fixed yet)

Owner reports iPhone 11, Home Screen app added via Chrome: after a call or
background pause, the OS player no longer offers working RadioAtlas resume;
car controls cannot resume until the app is opened. Exact iOS version and the
runtime user agent are not yet captured. The browser used to add the icon does
not prove the installed app's user agent or its audio graph mode.

Baseline `headphone-transport.spec.ts` on `07d76ad`: 11 passed, exit 0. This
harness invokes registered MediaSession callbacks itself; it cannot establish
that iOS delivers a callback to a suspended Home Screen app. Ordinary pause
does not clear our audio src or station metadata. Explicit stop does. Do not
change stop into pause or add silent keepalive audio based on this report.

WebKit reports [243258](https://bugs.webkit.org/show_bug.cgi?id=243258),
[243256](https://bugs.webkit.org/show_bug.cgi?id=243256), and
[261858](https://bugs.webkit.org/show_bug.cgi?id=261858) describe related loss
of PWA/system media controls on older iOS versions. These are hypotheses,
not confirmation of the owner's current cause. Apple's normal remote Web
Inspector workflow requires a Mac; see
[Inspecting iOS](https://developer.apple.com/documentation/safari-developer-tools/inspecting-ios).

The opt-in recorder is under **Моё → Настройки → Для разработчиков →
Диагностика → Показать → Начать на 20 минут**. It records up to 200 events
locally, including received MediaSession commands, our metadata/playback-state
updates, audio progress/state and lifecycle events. Export contains build/runtime
information but no station IDs, names, track text or stream URLs. It never sends
the report automatically. Expiry stops recording but retains the trace; a new
recording replaces the previous one. If storage fails, the UI says the trace
lasts only until the app closes. Do not interpret that case as durable evidence.
Copy has a visible readonly-text fallback when the clipboard is unavailable.

The 2026-10-20 follow-up adds optional `control` summaries to v1 entries and
sparse `transport_resume_native`, `transport_attach`, `transport_play_settled`
and recovery-decision events. `transport_attach` identifies an actual app
attachment, unlike an unexplained native emptied event. Watchdog ticks/age and
the last executed decision distinguish missing execution from pending/debt/pause
guards; they do not explain why execution was delayed. Tick summaries do not
create persisted per-tick events. `sessionSeq` is an anonymous lifecycle counter;
`queueSkippable` describes the app queue, not the buttons actually drawn by iOS.
Old v1 entries without control remain readable. The recorder remains local,
opt-in, capped and unable to establish audible output or OS-card visibility.

Device acceptance must distinguish these outcomes:

- MediaSession play received, media time resumes: native progress is confirmed;
  verify audible output separately before accepting the physical trial.
- Play received, source stays present but time stalls/errors: inspect live-stream recovery.
- No recorded Play until foregrounding: investigate delivery/suspension; absence alone
  is not proof if storage or recording failed.
- New `session_started` after returning: the provider initialized again; investigate
  page recreation/remount rather than claiming background recovery. Development
  StrictMode can initialize twice, so this alone does not prove an OS process kill.

Reproduce while parked: start a trace, explicitly play a station, background
the app, interrupt/pause, wait, press the actual car/headphone Play, then reopen
and copy the trace without starting a new recording. Note the interruption and
Play times and the exact iOS version from Settings separately (the UA may not
expose that version). Compare the same station in a normal Safari tab separately.
Android is an independent platform check, never evidence that iPhone passes.
Connected Samsung ADB was detected but unauthorized; no device inspection has
been performed until the owner approves its USB debugging prompt.

### Local repair on 2026-10-05; physical acceptance still open

`docs/RELIABILITY-2026-10-05.md` records three related repairs. Native pause now
holds the current station/source and explicit-resume debt; automatic error/ended
recovery cannot undo it. Explicit Play reconnects an unpaused but interrupted
stalled stream and resumes an interrupted AudioContext, guarded against a newer
pause/switch. Apple mobile WebKit uses native audio even with Chrome/Firefox/Edge
branding. Unit and registered-handler browser tests do not establish that iOS
delivers an actual car/headphone command. Follow the parked trace procedure above;
do not mark the owner's iPhone report fixed without that trial.

### Cross-device library repair on 2026-10-05

New `/me` profile libraries include a content revision (SHA256 of sanitized
persisted library; regenerated read `updatedAt` is excluded). New clients send
`baseRevision` with `/me/library`; stale writes return409 with the authenticated
account's latest profile. Compare and persist happen without an intervening
await after obtaining the DB. No database migration or clock synchronization.
Old clients remain compatible without a revision but do not get CAS protection.

Visible authenticated clients pull on return/online and every60s, with a5s
duplicate throttle; hidden clients do not poll. Library pulls and writes never
change playback/queue. Offline failures retain authentication/local data; pending
same-account writes retry on return/online. Local edit sequences are separate
from server/rebased payloads so undo and failure/reauth do not discard newer
intent. They are in-memory; restart-before-save/offline tombstones remain open.
Explicit saved queues no longer have the120 ceiling; automatic personal-radio
refill still does. Existing cloud favorites200/collection128 limits remain.

## iPhone background buffering: stale waiting timers (2026-09-08)

24/7 Chiptune Radio (MP3 station `197e37b1-57ee-436c-a5d7-587716508893`)
was reported to stop after about 30 seconds with the screen locked, in both
Safari and Telegram. Production events showed repeated buffering reconnects
on the proxy candidate. Direct and same-origin proxy probes each delivered
about 2.02 MB in 65 seconds, about 32.1 KB/s, with no chunk gap >= 2 seconds.
These are developer-machine network observations, not an iPhone lock-screen pass.

The client waiting/stalled timeout reloaded the source after six seconds even
when native `currentTime` had advanced and no `playing`/`timeupdate` event reached
JavaScript. It now samples position at the event and again before recovery:
progress preserves the element and restores the playing UI; frozen position
still recovers. A stale timer after Pause or a superseded session does nothing.
Mounted-hook tests first reproduced both erroneous loads, then passed with the
guard; the frozen-stream control continues to reconnect. Existing background
return permission and intentional Pause rules remain in effect.

Physical iPhone acceptance is still required: play this station, lock the screen
for several minutes, verify sound continues, and verify intentional Pause holds.
This fix removes a demonstrated destructive recovery path; it does not establish
that every iOS background interruption has the same cause.

## `Alt-Svc` on the edge was changed for VPN routes (2026-09-08)

Recorded from the Codex operation on 2026-09-08 (clarified 2026-09-10): Caddy's
`radioatlas.ru, www.radioatlas.ru` block in `/etc/caddy/Caddyfile` received
`header >Alt-Svc clear`. The shared server's HTTP/3 listener and other host
blocks were not disabled or edited. Config was validated and gracefully
reloaded. Backup: `/etc/caddy/Caddyfile.bak-radioatlas-vpn-20260908`.

At that time `/`, `/api/health` and the public JS entry responded 200 with
`Alt-Svc: clear`. The owner then reported Home loaded over the same iPhone
mobile + AmneziaWG Finland connection using `?vpn-check=1`. That query is not
an application feature. This supports a transport/cache-negotiation hypothesis,
but is not a controlled A/B proof of QUIC as the sole cause: the query and
header reset changed together. No MTU/VPN/DNS changes were made.

These are dated incident observations, not a claim that today's live config
was rechecked. On a new failure, check the current header first:

```bash
curl -sSI https://radioatlas.ru/ | grep -i '^alt-svc'
```

To undo, remove only the dated RadioAtlas comment and header directive, validate
and gracefully reload Caddy. Do not restore the full backup over newer changes
to other services. Current Windows SSH alias: `fodders` (Git's ssh executable).

## Isolated local development (2026-09-10)

`npm run dev:local` starts API + Vite on 127.0.0.1:4341 / :5184 with the
matching proxy. Data is isolated under the current worktree's `.tmp/dev-local`;
AI, billing reconciliation and test auth fixtures are off. The existing catalog
snapshot is used rather than a live catalog refresh. `-- --check` validates
dependencies and free ports without starting servers. Ctrl+C stops both child
process trees. Change RADIO_DEV_WEB_PORT and RADIO_DEV_API_PORT together for
another concurrent session. Details and checkout map: `docs/WORKING-SETUP.md`.

## Is a station's stream actually flaky?

`tools/probe-stream.mjs` reads a live stream and reports throughput plus every
gap in delivery, which answers the question a listener complaint cannot:

```bash
node tools/probe-stream.mjs "https://rr-00.hostingradio.ru/rr0096.aacp" 180 rodnye
node tools/probe-stream.mjs "http://127.0.0.1:3001/stream?url=<encoded>" 60 via-proxy
```

Run it on the VPS, not a laptop: a datacentre IP is what production actually
uses, and several hosts answer it differently (the probe sends a browser
User-Agent and follows redirects for that reason).

Read it like this, using the 2026-08-16 investigation of «Родные Нулевые» as the
worked example:

- **Throughput against the nominal bitrate** is the real health check. That
  station delivered 99 kbps against a declared 96 — no shortfall, nothing wrong.
- **Gaps are not automatically stalls.** It showed 27 gaps of 2-3s over three
  minutes and 95 over ten — every one of them between 2.0 and 3.3s, one every
  ~6 seconds: the server flushes in large blocks rather than streaming
  continuously. A flaky stream looks different: irregular gaps, and throughput
  that falls short of the nominal bitrate. A control station on the same box (TGRT FM) had none,
  so the pattern is that server's, not ours — and our `/stream` proxy reproduced
  it unchanged, adding nothing.
- A buffered `<audio>` element rides through a 3s delivery gap without
  `currentTime` ever going flat, so this cannot trip the 9s silent-stall
  watchdog. It does leave less margin on a mobile connection, which is the
  plausible reading of that listener's two genuine `audio_buffering_reconnect`
  events — as distinct from the four `audio_silent_stall` events, which were the
  watchdog bug fixed the same day.

## Blank-screen troubleshooting

The HTML shell must render even if the Telegram SDK cannot be downloaded.
`/vendor/telegram-web-app.js` is intentionally self-hosted **and async**; changing
it to synchronous or `defer` makes a hanging request a full-page outage before
`<body>` exists. React consumers initialise from the current SDK state and
listen for `radioatlas:telegram-sdk-ready` if the script arrives later.

On the affected phone/network, open these separately:

1. `https://radioatlas.ru/api/health`
2. `https://radioatlas.ru/vendor/telegram-web-app.js`

If health opens but the SDK stalls, the app should still render and the fault is
specific to that asset/network path (VPN, mobile carrier, MTU/QUIC or filtering),
not API health. Reproduce the safety property in Playwright by holding the SDK
route open; `tests/sdk-fail-open.spec.ts` must still reach the Home shell.

## Audio troubleshooting
- If stream fails, confirm `https://` and test with browser.
- A native browser player showing a pause icon is not evidence of playback.
  Inspect `currentTime`, `readyState`, and `buffered`: `currentTime=0` plus
  `readyState=0` is a startup stall even when `error` is null. Secure direct
  MP3/AAC candidates normally run direct first and then through the same-origin
  `/api/stream` fallback; extensionless and HLS sources remain proxy-first.
  Gamesboro was the production example on 2026-09-01: its direct route stayed at
  `readyState=0` for 25–30 seconds, while the RU proxy sustained the stream, so
  `radio.gamesboro.org` is a measured proxy-first exception. Test the proxy as
  `/api/stream?url=<encoded upstream>` — `/stream` without `/api` is the SPA.
- For HLS streams, ensure `hls.js` loads (check console).
- Globe QA: dragging/settling may select a preview but must not switch audio; use a direct point tap or the visible Play action to tune.
- Feed QA: opening Feed while a station is already current must not auto-switch it; the active card play/pause control owns manual transport.
- Dock QA: collapse to the one-row live controller, open/close Full Player, and confirm the collapsed presentation is restored.
- Telegram WebView may block mixed content; keep https-only or add proxy.
- Track metadata is best-effort and depends on CORS/ICY support.
- Silent-stall watchdog: it recovers a stream whose `currentTime` stays flat for
  9s while unpaused. It reads the position directly rather than trusting
  `timeupdate` delivery, because a backgrounded tab withholds those events while
  playback continues — before 2026-08-16 that made it tear down healthy streams
  the moment a listener returned to the app. `audio_silent_stall` climbing
  alongside `audio_visibility_change` is the signature of that class of bug.
- Heavy metadata/fetch probing is protected server-side with rate limiting, in-flight dedupe, caching, and shared concurrency caps.
- Runtime gauges and latency percentiles are exposed at `/observability` and `/observability/prometheus`.

## User data
- Favorites + recently played are stored in browser localStorage per device.
- Copied track history is stored in localStorage per device.
- Theme Studio themes are stored locally in browser storage.
- The `?winamp=1` easter-egg/debug path is decorative Lite/Winamp only; it does not support Skin Lab or `.wsz` imports.

## Writing a file the API cannot afford to lose

Three files here survive a restart and matter after it: the metrics store, the
fallback catalogue snapshot, and generated scene artwork. All three must be
written the same way, and `sceneArtwork.ts` has had it right all along:

```ts
const temporary = resolve(dir, `.${randomUUID()}.tmp`);
try {
  await writeFile(temporary, contents);
  await rename(temporary, target);      // atomic on POSIX
} catch (error) {
  await unlink(temporary).catch(() => {});
  throw error;
}
```

Every part earns its place, and two of them were learned the hard way on
2026-08-15:

- **rename, not writeFile.** A plain write is not atomic: a reader can see half
  a file, and a process killed mid-write leaves a truncated one. That is how the
  metrics store lost its history the first time.
- **A UNIQUE temp name.** A shared `<target>.tmp` collides as soon as two writes
  overlap — the first renames it away, the second fails `ENOENT`. It happened to
  the catalogue snapshot (fatal: the call sites are fire-and-forget, so the
  rejection killed the process) and then, hours later, to the metrics store.
- **Unlink on failure**, or a failed write leaves a stray file per attempt.
- **One writer at a time**, enforced inside the module. Debouncing the CALLER
  only spaces out when writes start, not how long they take.

## SQLite contention

`account-store.sqlite` has more than one opener: the API, a second API process
in any test or staging run, and the nightly backup unit that attaches to it at
04:20 UTC. It runs in WAL mode, but until 2026-08-15 it set no `busy_timeout`,
so a contended statement failed IMMEDIATELY with SQLITE_BUSY instead of waiting.

What that looks like from outside: `/catalog/summary` answering **502**, because
`listCatalogProfileOverrides` threw `database is locked` inside the profiled
catalogue build. In production that is a listener seeing a broken Home screen
because a backup happened to be running. It surfaced on CI, where two spawned
APIs shared one database file.

`PRAGMA busy_timeout = 5000` now matches what the station-intelligence store has
always had. Tests that spawn an API should also point `ACCOUNT_STORE_PATH` (and
`CATALOG_DATA_DIR`) at their own temp directory rather than sharing the
developer's.

## Backups

`account-store.sqlite` holds accounts, sessions, favourites, playlists, referrals,
the audit trail and Telegram Stars purchases. Until 2026-07-25 nothing backed it
up at all — the only systemd timers matching "backup" on that box belong to dpkg
and to two neighbouring projects.

**What runs now.** `radioatlas-sqlite-backup.timer`, nightly at 04:20 UTC, keeping
14 copies in `/opt/RadioAtlas/backups`. It uses `node:sqlite`'s `backup()` (the
online backup API) rather than `cp`, because the store is in WAL mode with a WAL
larger than the database, so a plain copy can capture a torn state. Every run
re-opens the snapshot it just wrote, runs `PRAGMA integrity_check`, and requires
the `accounts` table to be non-empty; a failure deletes the partial file and
exits non-zero, which shows up as a failed unit.

    systemctl status radioatlas-sqlite-backup.service
    journalctl -u radioatlas-sqlite-backup.service -n 20

**Restore.** Rehearsed on production data (18/18 tables, 6554/6554 rows,
0 differing) — do it the same way:

    gunzip -c /opt/RadioAtlas/backups/account-store-<stamp>.sqlite.gz > /tmp/restore.sqlite
    node -e 'const {DatabaseSync}=require("node:sqlite");
             const d=new DatabaseSync("/tmp/restore.sqlite",{readOnly:true});
             console.log(d.prepare("SELECT count(*) n FROM accounts").get());'
    # only once that looks right:
    pm2 stop radioatlas-api
    cp /tmp/restore.sqlite /opt/RadioAtlas/shared/data/account-store.sqlite
    rm -f /opt/RadioAtlas/shared/data/account-store.sqlite-wal           /opt/RadioAtlas/shared/data/account-store.sqlite-shm
    pm2 start radioatlas-api

Delete the stale `-wal`/`-shm` sidecars. Leaving them next to a restored database
is the classic way to lose the restore.

### Off-box replication — TODO, needs one manual step

Every copy currently lives on the same disk as its source, and `/opt` is at 92%.
The backup job prints a WARNING on every run until this is configured; that
warning is the reminder, do not silence it.

**Chosen destination: Cloudflare R2.** The account already exists (Workers AI
generates the scene backgrounds), a year of daily snapshots is ~1.31GB against a
10GB free tier, and R2 charges nothing for egress — which is exactly when you
need it. ⚠ The existing `CLOUDFLARE_API_TOKEN` is Workers-AI-scoped and returns
**403 on R2** (verified), so this needs its own token.

Owner steps (~2 minutes, must be done by a human — creating credentials is not
something the assistant does):

1. Cloudflare dashboard → R2 → create bucket `radioatlas-backups`, location
   automatic. Leave public access OFF.
2. R2 → Manage API tokens → Create API token.
   Permission **Object Read & Write**, scoped to that ONE bucket. No admin, no
   account-wide scope. Note the Access Key ID and Secret Access Key.
3. Append the two SECRET values to `/opt/RadioAtlas/shared/env/api.env` (this
   file is not in git). The account id defaults to the `CLOUDFLARE_ACCOUNT_ID`
   already in that file, and the bucket defaults to `radioatlas-backups`, so
   nothing else needs typing:

       R2_ACCESS_KEY_ID=<from step 2>
       R2_SECRET_ACCESS_KEY=<from step 2>

4. Verify: `systemctl start radioatlas-sqlite-backup.service` then
   `journalctl -u radioatlas-sqlite-backup.service -n 5`. Each line should end
   with `replicated <n>KB` instead of `not-configured`, and the WARNING should
   be gone.
5. Set a bucket lifecycle rule to expire objects after ~400 days, so the free
   tier is never the thing that breaks the backup.

The uploader is `deploy/server/s3put.mjs` — a dependency-free SigV4 PUT, since
the box has no rclone or aws-cli. Its signing is verified against AWS's own
published test vector in `s3put.test.mjs`, so the algorithm is known-good before
a real bucket exists; only the live credentials are untested.

## Cache
- Client catalog responses use an IndexedDB TTL cache with localStorage fallback; Home summary TTL is 6 hours.
- Clear cache via Settings screen.
<!-- Removed 2026-08-17: "The webapp build embeds a compact 32-station Home
     bootstrap derived from artifacts/catalog-fast.json". No such embed exists —
     no build step reads artifacts/, apps/webapp/public/ holds no station
     payload, and nothing in apps/webapp/src carries one. The line was written
     in July, three months after 271b38c deleted both the static file and the
     fetch that read it. It is left as a comment because this is the file
     CLAUDE.md tells you to read BEFORE diagnosing production, and a fabricated
     mechanism in it is worse than a gap. -->
- The larger direct-Radio-Browser fallback stays lazy and is cached separately.
- Refresh catalog artifacts with `npm run catalog:update`.
- `npm run geo:check` audits where the globe puts its dots: it runs the real
  `geoResolver.ts` over the whole dump with the state anchors the Globe builds,
  and fails if a synthesized dot lands in the wrong country, or if the artifact
  carries coordinates that are not coordinates (0,0 or out of range). Takes
  about 30s and reads `artifacts/catalog-full.json`; `CATALOG_PATH` points it
  at another dump.

## Legacy Lite/Winamp easter egg
- The main player uses the native RadioAtlas Full Player overlay.
- The legacy Lite/Winamp path is decorative only and can be opened with `?winamp=1` or the R++ brand gesture.
- Skin Lab and `.wsz`/`.zip` skin imports are removed from the runtime.

## Deploy (Telegram Mini App)
1. Host `apps/webapp` on HTTPS. Here that is the VPS in the next section,
   behind Caddy; a push to `master` is the deploy.
2. Create a bot via BotFather and set Web App URL (Menu Button).
3. Set `BOT_TOKEN` + `WEBAPP_URL` in `apps/bot/.env`.
4. Set `VITE_TG_BOT` in `apps/webapp/.env` and redeploy.

## Deploy (VPS)
1. Install Node 24+, Caddy, and Python 3.
2. Build webapp:
   ```bash
   npm install
   npm --workspace apps/webapp run build
   ```
3. Serve `apps/webapp/dist` with Caddy (the production edge); Caddy also reverse-proxies `/api` -> `127.0.0.1:3001`.
   `deploy/radioatlas.nginx.conf` is kept only as a reference for the `/api` proxy + gzip settings (nginx is not in the serving path).
4. If the old `radioatlas-static` service exists from a previous setup, retire it:
   ```bash
   bash /opt/RadioAtlas/current/deploy/server/install-radioatlas-static-origin.sh
   ```
5. Run bot:
   - `apps/bot/.env`: `BOT_TOKEN`, `WEBAPP_URL=https://your-domain`
   - use systemd or pm2 to keep it alive.
6. BotFather: set Web App URL to `https://your-domain`.

## Deploy (GitHub Actions -> VPS)
1. Add GitHub Actions secrets:
   - `SERVER_HOST`
   - `SERVER_USER`
   - `SERVER_SSH_KEY`
2. On the server, run `deploy/bootstrap-server.sh` once.
3. Fill or verify:
   - `/opt/RadioAtlas/shared/env/bot.env`
   - `/opt/RadioAtlas/shared/env/api.env`
   - `/opt/RadioAtlas/shared/env/webapp.env`
4. Push to the default branch (`master` right now; `main` is also supported by the workflow).

Deploy flow:
- Canonical workflow: `.github/workflows/deploy-server.yml`, and there is deliberately no second
  deploy config in the tree. A root `vercel.json` and an `apps/webapp/vercel.json` outlived the
  Vercel host they were written for and were deleted on 2026-08-17; the webapp one rewrote
  `/api/*` to `http://212.69.84.167:3001`, which stopped answering when the API moved to the
  loopback-only bind in `apps/api/src/index.ts` (still overridable with `API_BIND_HOST`, which
  nothing in the deploy sets). Caddy is the edge and `apps/webapp/src/lib/apiBase.ts` holds the
  canonical base. `deploy/post-deploy-smoke.sh` greps the served shell for a legacy Vercel origin
  and exits 1 on a hit, but nothing runs it: its only caller is a manual step in
  `deploy/OAUTH_SETUP.md`, and the workflow's own smoke is the inline `curl .../api/health`, which
  never fetches the shell. Recreate the Vercel files only alongside a Vercel workflow something
  actually runs.
- GitHub Actions uploads the repository over SSH directly into `/opt/RadioAtlas/releases/<git_sha>`.
- The server runs `deploy/server/deploy-release.sh <git_sha>`.
- Shared env files from `/opt/RadioAtlas/shared/env` are copied into the release before build.
- `npm ci`, `npm --workspace apps/webapp run build`, `npm --workspace apps/api run build`, and `npm --workspace apps/bot run build` run on the server.
- The webapp build is pinned to the release SHA through `SOURCE_COMMIT=<git_sha>`, which
  `apps/webapp/vite.config.ts` truncates to seven characters and compiles into the bundle as
  `__APP_COMMIT__`. `assert_webapp_build_provenance` in `deploy-release.sh` then greps the
  freshly built `dist/index.html` and `dist/assets` for that short SHA and aborts before
  switching `/opt/RadioAtlas/current` if it is missing. The hazard is real because the build
  runs on the VPS, whose own git checkout is frozen: without the check a release can be built
  from the wrong source and nothing downstream notices. This gate used to demand a CSS asset
  literally named `-<short_sha>.css`, which meant stamping the commit into asset filenames —
  and that rotated *every* chunk hash on *every* release (25 byte-identical 1MB maplibre
  copies piled up in one release's assets dir, and every listener re-downloaded the bundle
  after each deploy). The stamp is gone, the CSS hash is content-derived again, and the
  provenance grep guards the same hazard directly.
- PM2 launches `apps/api/dist/index.js` and `apps/bot/dist/index.js` directly from the release workspace instead of routing through `npm --workspace`.
- `/opt/RadioAtlas/current` is switched to the new release after a successful build, then PM2 reloads from `ecosystem.config.cjs`.
- Deploy now waits for `http://127.0.0.1:3001/health` before reporting success, and dumps `pm2` status/logs if the API fails to come back.
- **T_audit_4 — external smoke**: after the SSH deploy returns, the workflow curls the **public** URL (`https://radioatlas.ru/api/health`) from the GH Actions runner with `--max-time 10 --retry 3 --retry-delay 5`. Non-2xx or a body missing `{ok:true}` **hard-fails** the job — this is the gate the 2026-05-27 incident bypassed (the in-script healthcheck hits `127.0.0.1:3001`, not the public Caddy edge). It names the canonical host rather than the `radioatlas.duckdns.org` alias, and it must: the probe does not pass `--location`, so aiming it at a redirected alias would measure the redirect instead of the edge and fail the `!= 200` check on every deploy. To run the same probe manually:
  ```
  curl -sS -o /tmp/smoke.json -w 'HTTP %{http_code}\n' --max-time 10 --retry 3 --retry-delay 5 https://radioatlas.ru/api/health && cat /tmp/smoke.json
  ```
  Expect `HTTP 200` + `{"ok":true}`.
- **T_audit_6 — chunk preservation**: `deploy-release.sh` rsyncs the previous release's `apps/webapp/dist/assets/*` into the new release additively (`rsync -a --ignore-existing`) before the symlink swap. Vite content-hashes chunks, so a deploy that rebuilds (say) `Home.tsx` would delete `Home-{oldHash}.js`; preserving it keeps every cached `index-*.js` resolvable for at least one more deploy. It is additive but not unbounded: carried chunks older than `CHUNK_RETENTION_DAYS` (default **14**) are expired from the new release, which is safe because Caddy serves `index.html` as `no-store` — only a session that was already open across a deploy needs an old chunk, and those live hours. Without that expiry the carried assets compounded with the retired filename stamp into 661 files under 43 basenames in a single release. `npm run test:scripts` runs the rsync-flag test (it skips on hosts without `rsync`, so it proves something on Linux and CI, not on Windows).
- After the release switch, Caddy serves the new `current/apps/webapp/dist` automatically: it resolves the `current` symlink per request, so no edge reload is needed. The deploy no longer touches nginx (T_infra_1).
- **The edge's last `handle` does `try_files {path} /index.html`, and that matches FILES but NOT directories.** Measured 2026-08-26 against production: `/fonts/`, `/fonts` and `/globe/` all return the 5152-byte SPA shell, byte-identical to `/`, although `dist/fonts/` certainly exists. Anything that needs to be served as its own document must therefore be a file with an extension — which is why `scripts/buildStationPages.mts` writes `station/<uuid>.html` rather than `station/<uuid>/index.html`. Note the failure mode if this is ever forgotten: the SPA reads the path too, so a human lands on the right page and nothing looks wrong, while every crawler silently receives an empty shell. Clean URLs would need `try_files {path} {path}/index.html /index.html`, and Caddy here is also the edge for the neighbours' services.
- **Caddy has no MIME entry for `.webmanifest`, so it served the manifest with no `Content-Type` at all.** Measured 2026-08-26 with a raw header dump: `/manifest.webmanifest` came back `200` carrying `Cache-Control` and `Vary` and nothing else. Fixed by renaming the file to `manifest.json`, which Caddy's mime table knows AND which the existing `@appStatic` rule already names — so it now also gets the one-day cache instead of `no-store`, with no edge config change. Whether Chrome would have refused to install over the missing type was never tested; it was wrong either way, and the rename was free. `sw.js`, `og-cover.png` and the icons still fall through to the last `handle` and are served `no-store`; they work, they are just refetched.
- **`@appStatic` names three files that do not exist in `dist`.** `/catalog-fast.json` and `/catalog-full.json` both 404 (checked 2026-08-26 — there is not a single `.json` at the root of a built `dist`), and `/manifest.json` was dead config until the rename above gave it something to match. Harmless, but do not read that matcher as a description of what the site serves.

## 2026-08-17 — a deploy took 20 minutes and the site was unreachable for most of it

A push at 06:10 UTC took **20m44s** to deploy where every deploy before it took
about 1m10s, and for most of that window `https://radioatlas.ru/` timed out —
from the outside AND from the box itself. It was not a bad release: `current`
still pointed at the previous SHA the whole time, and the API answered
`http://127.0.0.1:3001/health` in **4ms** throughout. What was starved was the
edge, not the app.

What the box looked like during it:

```
load average: 10.7 → 14.8      (2 vCPU)
Mem: 3904 total, 127 free      Swap: 2047 total, 1610 used
vmstat: r=16-24, sy=69-71%, wa=0        # kernel time, not disk wait
rsync --server ... /opt/RadioAtlas/releases/<sha>/   ETIME 14:11
git-remote-https ... FoddersGameBot.git              # a NEIGHBOUR, mid-fetch
```

Two things had to line up. The push carried the nightly `chore: refresh catalog
artifacts` commit as well as its own, because that workflow's commit does not
trigger a deploy on its own — GitHub does not run workflows for pushes made with
`GITHUB_TOKEN` — so the first human push after it ships **both**. The deploy
rsync has no `--link-dest` and the release directory is created empty, so it
transfers the whole tree every time; with `artifacts/` changed that is about
107MB of JSON instead of a few hundred KB of delta. And a neighbouring service
happened to be fetching from GitHub at the same time on the same 2-core box.

Caddy stayed `active` and kept its listener on 443, but a request to it over
loopback timed out with zero bytes, which is what CPU starvation looks like from
the outside.

**What was changed afterwards, and what is still unproven.** The upload step now
passes `--link-dest` against `readlink -f current`, plus `--checksum` and
`--stats`. Two things were measured on the box before that shipped:

- `--link-dest` on its own would have linked NOTHING. rsync's quick check is
  size + mtime, and a git checkout stamps every file with the checkout time —
  `package.json` is byte-identical across two releases and its mtimes are nine
  minutes apart. `--checksum` is what makes the comparison real, and it is
  cheap: 0.107s to hash the 37MB catalogue, ~0.4s for the 132MB tree.
- Nothing can corrupt the previous release through it. rsync writes a changed
  file new and renames it, and every in-place write later in the deploy (`cp` of
  the env files, the `sed -i` on `apps/bot/.env`) targets a gitignored file that
  was never in the transfer.

Measured on the first deploy that used it, from `--stats`:

```
Number of regular files transferred: 3      (of 650)
Total file size: 89,304,773 bytes
sent 37,866 bytes  received 3,503 bytes     speedup 2,158
```

**It saves wire, not disk**, and that was not the intention going in: `-a`
preserves mtimes, a git checkout stamps every file with the checkout time, so
source and previous release always differ in a preserved attribute and rsync
copies from local disk instead of hard-linking. `stat -c %h` on the new release
is 1, and each release is still its own 132MB. Dropping `-t` would make it link;
untested, and 260MB is not worth another change to this path while the disk has
15GB free.

It is NOT proven to be the cure for the outage above: the evidence fits the
neighbour's concurrent fetch as well as it fits our payload, and the deploys
after it were back to about a minute either way. `--stats` is in the command so
the next slow deploy reports what it actually sent instead of leaving another
inference.

## 2026-08-19 — the site was down twice, for two different reasons, and nobody noticed

Two outages in one day, both invisible from inside the app, both found by
accident while doing unrelated work. This is the same family as the 2026-08-17
entry above: **the edge starved, not the app.** Three occurrences now.

**Morning, ~5 hours.** No TLS handshake completed — from outside AND from the box
on loopback — for our vhost and for a neighbour's on the same Caddy. Plain `:80`
answered in 8ms; our API answered `127.0.0.1:3001/health` in 18ms throughout. The
box had **135 MB free of 3904**, swap **1801/2047**, load average 8.9, and Caddy's
RSS had been squeezed to **12 MB**. The single largest process was ours:
`radioatlas-api` at **619 MB**, 5h uptime, no restarts. `pm2 restart
radioatlas-api` freed it (135 MB free to 1609, swap to 1555) and HTTPS returned
immediately with a 66ms handshake.

**Evening, again.** Same symptom, different cause, and this time NOT us. Memory
was fine — swap 896/2047 with 1151 MB free — but the box has **2 cores** and
`vmstat` reported **35% steal, sustained, with 0% idle**, system time above 40%.
squid and a neighbour's python were each burning ~50% CPU while our node sat at
**1% and answered in 6ms**. A TLS handshake is expensive arithmetic; with a third
of the CPU taken by the hypervisor and the rest contended, Caddy could not finish
one. Nothing in our code fixes that.

**Resolution.** The owner changed the server's IP (radioatlas.ru is now
77.67.89.164) and the VM landed on different hardware. Measured 3 hours later:
**steal 0%, idle 91-93%, load 0.18, swap 2 MB of 2047**, handshake 56ms from the
box and 0.79s from a Russian ISP. The move solved it; no tuning was needed.

**How to tell these apart quickly, because they look identical:**

    free -m                 # morning shape: free < 200 MB, swap near full
    vmstat 4 3              # evening shape: st ~35, id 0
    ps -eo rss,comm --sort=-rss | head    # who is actually biggest
    curl --resolve radioatlas.ru:443:127.0.0.1 https://radioatlas.ru/   # from the box

If memory is the shape and we are the biggest process, restarting our API is
correct and safe. If steal is the shape, it is the host, and neither restarting
nor `systemctl` on Caddy creates CPU — that one is an owner decision about where
the box lives. Never restart Caddy to "fix" it: it is shared with the
neighbours, and it was never the thing that was broken.

**Detection.** `.github/workflows/uptime.yml` now probes a full HTTPS request
from GitHub every 15 minutes and fails the job when the handshake does not
complete. It exists because ping, DNS and `http://` would each have reported
everything healthy for all five hours of the morning outage.

**Why the API process is often young.** `cron_restart: '0 1 * * *'` in
`ecosystem.config.cjs` restarts it daily at 01:00 UTC (04:00 Moscow). Measured
2026-08-23: RSS climbs about 19 MB an hour — 361 MB at two hours old, 689 MB at
nineteen, heap 157 to 413, external 30 to 194 — with no plateau, and a restart
returns it to the floor. Left alone it reaches `max_memory_restart` (896 MB) and
pm2 reaps it at whatever hour that happens to be. The scheduled restart makes
that moment predictable instead of random; it is NOT a fix, and the cause of the
growth is still open. A process with a few hours of uptime around 01:00 UTC is
therefore expected, not a symptom.

## Incident capture
- Save current production logs and process state:
  - `bash /opt/RadioAtlas/current/deploy/server/capture-incident-artifacts.sh`
- Artifacts are stored under `/opt/RadioAtlas/shared/incidents/<timestamp>-radioatlas-incident`
- Saved data includes:
  - `journalctl -u caddy`
  - `pm2` logs and process list
  - `ss`, `ps`, `uptime`, `df`, `free`
  - parsed `remote_ip` / `user-agent` / `uri` summary for `radioatlas.duckdns.org`

## Health guard
- Install or refresh the automatic API health guard:
  - `bash /opt/RadioAtlas/current/deploy/server/install-health-guard.sh`
- This installs a `systemd` timer that checks `http://127.0.0.1:3001/health` every 2 minutes and restarts `radioatlas-api` through `pm2` if the API stops responding.

## Station metadata harvester

A pm2 cron one-shot (`radioatlas-harvester`, hourly at :07, `autorestart:false`)
that probes stations through our own `/metadata` and records observed tracks and
artists into `station-intelligence.sqlite`. It feeds Lira's recent-track/top-
artist enrichment and the generated-scene prompts. Between ticks pm2 shows it as
`stopped` with pid 0 — that is normal for a cron app, not a fault.

Read a run from the `done:` line in `radioatlas-harvester-out.log`:

```
done: processed=172 withTitle=114 withoutTitle=58 recorded=114 \
      failures=19 stationFailures=19 tripped=false pruned=0
```

- `processed=0` with `tripped=true` on consecutive runs is the failure mode to
  watch for. It means the run died on the head of the queue before touching
  anything, and — because `stale` order re-selects the least-recently-harvested
  stations first — the NEXT run will pick the same head. Confirm with
  `already-harvested stations on record:` staying frozen across runs.
- `stationFailures` counts individual unreachable streams (refused, DNS,
  timeout). Ordinary harvesting: a large number here is not an incident. These
  are stamped as attempted, so they rotate to the back of the queue.
- `failures - stationFailures` is upstream pressure from our OWN api (429/5xx).
  That is the number that should stay at zero; a persistent non-zero value means
  `/metadata` is rate-limiting or overloaded and the breaker is doing its job.

Run one pass by hand (it is a one-shot, so this is safe at any time):

```bash
cd /opt/RadioAtlas/current/apps/api
HARVESTER_ENABLED=1 HARVEST_ORDER=stale HARVEST_LIMIT=40 \
  API_BASE=http://127.0.0.1:3001 \
  STATION_INTEL_DB_PATH=/opt/RadioAtlas/shared/data/station-intelligence.sqlite \
  node --import tsx ../../scripts/harvestMetadata.mjs
```

`API_BASE` and `STATION_INTEL_DB_PATH` come from the pm2 `env` block in
`ecosystem.config.cjs`, NOT from `shared/env/api.env` — sourcing api.env alone
leaves the script on its defaults, which point at a dev port and a
release-local database. The give-away is `already-harvested stations on record:
0` plus every probe failing: that is the wrong database and a port with nothing
behind it, not a broken harvester.

Gate it off with `HARVESTER_ENABLED=0` in `ecosystem.config.cjs` (the script
no-ops and exits).

## Catalogue refresh memory

There are two catalogue refresh paths. `.github/workflows/catalog-artifacts.yml`
runs `scripts/updateCatalog.mjs` daily at 03:25 UTC and commits refreshed
artifacts. The running API also refreshes its in-memory Radio Browser catalogue
lazily after the six-hour TTL below. Both paths ingest Radio Browser's current
rows and formal health fields; neither measures sustained audio throughput, and
a saved `StationLite` snapshot is not automatically rewritten just because a
broadcaster moved to a new URL. Playback transport fallback is therefore still
required for routes that are formally online but unusable from the listener's
network.

`getCatalog('full')` refreshes every `CATALOG_CACHE_TTL_MS` (6 hours since
2026-08-15, 30 minutes before that) and that refresh is the API's memory
high-water mark. Measured against the live
60 309-station catalogue on 2026-08-15, after pm2 killed the process four times
in one day (1020-1114MB against the 896MB `max_memory_restart`), once
mid-request for a real listener:

| what | cost |
| --- | --- |
| the catalogue parsed (steady state) | ~74MB of objects, ~130MB heap with its search index |
| `attachSearchIndex` | a full second copy of every station object, +48MB |
| refresh overlap (new copy built while the old is still referenced) | +134MB |
| **losing mirrors, before the fix** | **~74MB each, x3** |
| **`JSON.stringify` for the snapshot, before the fix** | **+137MB string, +69MB Buffer** |

Two of those were waste and are gone:

- **The mirror race did not stop the losers.** `RADIO_BROWSER_URLS` defaults to
  four mirrors, raced with `Promise.any`, each pulling up to 12 pages x 10 000
  stations. The winner settled the race and the other three kept downloading
  and accumulating their own complete catalogue. They now share an
  `AbortController` that fires the moment a winner exists. Besides the memory,
  this stops downloading the catalogue four times per refresh.
- **The snapshot was serialised whole.** `persistCatalogSnapshot` is now a
  chunked, temp-file-then-rename write; byte-identical output, peak measured at
  +40MB instead of +206MB.

Measured on production after both fixes (10s sampling, refresh triggered by hand
once the TTL had expired — the refresh is lazy and a quiet hour never triggers
one):

```
steady          292-294 MB
refresh         591 -> 789 MB peak -> 732 -> 480 MB
```

789MB against a 896MB cap. That is 107MB of headroom, and one Лира turn during
a refresh is roughly +80MB — so this is mitigated rather than solved, and the
remaining peak is the refresh legitimately holding two catalogues at once.

To reproduce the measurement: wait for the TTL to lapse (or start the API with
`CATALOG_CACHE_TTL_MS=60000`), then
`curl 'http://127.0.0.1:3001/catalog/summary?seed=$(date +%s)'` and sample
`ps -o rss= -p $(pm2 pid radioatlas-api)`. Note pm2 rewrites the process title,
so `ps | grep index.js` finds nothing — take the pid from pm2.

### The box is oversubscribed, and mostly not by us

Checked 2026-08-15 while `/catalog/summary` took 60s and then 13ms: **swap was
at 2000MB of 2047MB.** That is the real explanation for a request that hangs and
then answers instantly — the catalogue had been paged out and had to be faulted
back in.

Who is actually using the machine (RSS / swap):

```
RadioAtlas api   673 MB   (largest single process; not in the top swap users)
python main.py   334 MB   289 MB swapped
remnawave rw-*   360 MB   118 MB swapped
dockerd          175 MB
rodnya backend    83 MB
minio / searxng   67 / 37 MB   150 MB swapped (searxng)
```

Consequences for this service:

- **Do not raise `max_memory_restart`.** Giving RadioAtlas more resident memory
  takes it from a machine that is already swapping, and the processes that get
  pushed out are the neighbours.
- Reducing RadioAtlas's peak helps the whole box, which is why
  `CATALOG_CACHE_TTL_MS` now defaults to 6 hours: the refresh is the peak, and
  it used to happen 48 times a day.

### The heap cap, and why it is not the pm2 cap

`node_args: '--max-old-space-size=640'` on `radioatlas-api`. The two limits are
different things and confusing them is expensive:

- `max_memory_restart: 896M` watches **RSS** and ends in a graceful pm2 restart.
- `--max-old-space-size` bounds the **V8 old space** and ends in a fatal OOM.

RSS is heap plus external buffers, code, stacks and fragmentation — measured
here as ~90MB above `heapTotal`. Size the flag from the heap, never from RSS.

Measured against a real catalogue refresh, the heaviest moment the process has
(2026-08-16, 62 423 stations, a 71-second refetch):

```
default   rss 557MB  heapUsed 352MB  heapTotal 468MB
640MB     rss 479MB  heapUsed 278MB  heapTotal 394MB   refresh completed normally
```

The cap is never reached (394 of 640): it changes V8's growth policy rather than
squeezing the working set, which is the whole point — the process settles ~78MB
lower and still has ~165MB of RSS headroom under the pm2 cap for a Лира turn
(+67MB) or a harvester tick (+42MB).

To re-measure after any change to the catalogue path, run an API with a short
`CATALOG_CACHE_TTL_MS`, wait for the boot warm to FINISH, wait out the
hard-coded 5-minute profiled cache, then request `/catalog/search` and confirm
the response took tens of seconds — a fast answer means you measured a cache
hit, not a refresh. `runtime:heap_used_mb`, `runtime:heap_total_mb` and
`runtime:external_mb` are gauges on `/observability` for exactly this.

If the API starts getting memory-killed again, check these in order:

```bash
grep "exceeds --max-memory-restart" /root/.pm2/pm2.log | tail -5   # NOT in the app logs
pm2 jlist | node -pe '...'                                          # current rss
```

Idle RSS is ~400MB and that is expected — it is the catalogue. Anything above
~700MB sustained means a refresh overlapped with something else; the levers are
`CATALOG_MAX_PAGES` (12), `RADIO_BROWSER_URLS` (fewer mirrors), and
`CACHE_TTL_MS`. Do not raise `max_memory_restart` past ~900MB without checking
`free -m` first: the box has 3.9GB total and shares it with the rodnya services.

## Observability alerts
- Prometheus scrape target: `/observability/prometheus` (requires `X-Internal-Token`)
- Important gauges:
  - `runtime_process_cpu_percent`
  - `media_inflight_shared`
  - `media_inflight_metadata`
  - `media_inflight_fetch`
- Important counters:
  - `media_overload:*`
  - `media_rate_limit:*`
  - `error:GET:/metadata`
  - `error:GET:/fetch`

### Where the metrics live

`/opt/RadioAtlas/shared/data/observability/metrics.json`, pinned by
`OBSERVABILITY_STORE_PATH` in the api block of `ecosystem.config.cjs`.

This matters more than it looks. Until 2026-08-15 the path resolved next to
`apps/api/dist`, so the store lived **inside the release**: every deploy booted
against an empty file and `prune_old_releases` deleted the older ones. Three
live release directories held three disjoint stores, and the AI counters existed
in exactly one of them — which is why "watch `ai_model_error:*`" quietly could
not be done. The existing per-release stores were merged into the shared file
once, by hand, before the fix shipped.

Two guards keep it from coming back: the API logs
`[Observability] WARNING: metrics store ... sits inside a release directory` at
boot, `/observability` reports `persistence.ephemeral`, and
`apps/api/test/observability.storePath.test.ts` asserts the pm2 config points
outside `releases/`.

The file is written with write-then-`rename`, so a reader sees either the whole
previous state or the whole new one, and a process killed mid-write leaves the
previous file intact. Hydration falls back to `metrics.json.1.bak` /
`.2.bak` (copied at most once a minute) and preserves an unreadable live file as
`metrics.json.corrupt` instead of overwriting it.

That is not theoretical: on 2026-08-15, ninety minutes after the store was moved
here, pm2 restarted the API for exceeding `max_memory_restart` mid-flush, the
next boot read a truncated file, hydration failed, and the process wrote its own
near-empty state over the history (`ai_chat_request` went 6 → 3). Log lines to
watch for:

```
[Observability] recovered metrics from <path>.1.bak after an unreadable store
[Observability] kept the unreadable store as <path>.corrupt
```

The first means the safety net worked. The second means every copy was
unreadable and the file was set aside for inspection.

The store has exactly one writer at a time, enforced inside the store rather
than at the call site. The first version of this fix serialised only the
debounced path and used one shared `<store>.tmp`, which produced
`[Observability] failed to persist state ENOENT: rename …metrics.json.tmp` in
production within hours — the debounce spaces out when a flush STARTS, not how
long it takes. Temp names are now unique per write as well.

Read the current store without the API (for example while it is restarting):

```bash
node -e 'const o=require("/opt/RadioAtlas/shared/data/observability/metrics.json");
         console.log(Object.fromEntries(Object.entries(o.counters).filter(([k])=>k.startsWith("ai_"))))'
```

### Client events

`POST /observability/client-event` is the web app's only telemetry channel and
it is unauthenticated, so the accepted names are a **closed** list in
`apps/api/src/observability.ts` — the counter key is built from the name, and
counters are the one structure the age-based prune never touches.

Closed is not the same as short. Until 2026-08-15 the list held six
infrastructure names while the web app emitted 47, so every product, playback
and account-session event was answered `400 unknown event name`, dropped, and
logged as a console error in the listener's browser. The four families now
accepted:

- infrastructure: `client_error`, `deeplink_*`, `hls_error`, `share_story`
- product: `app_opened`, `play_attempt`, `play_success`, `stream_failure`,
  `skip`, `like`, `search_query`, `queue_*`, `station_*`, …
- playback runtime: `audio_*`
- account session: `session_*`

Adding a `reportProductEvent`/`reportSessionEvent`/`reportPlaybackEvent` name in
the web app without adding it here fails
`apps/api/test/observability.clientEvents.test.ts`, which reads the web app
sources rather than trusting a comment. To check a single name against a live
API:

```bash
curl -sS -X POST http://127.0.0.1:3001/observability/client-event   -H 'Content-Type: application/json' -d '{"name":"play_attempt"}'
```

`{"ok":true}` accepted, `{"error":"unknown event name"}` rejected.

### Playback counters: what `play_attempt` is not

`play_attempt` counts every play the UI starts. `play_success` counts the ones
that reached audio. **Their ratio is not a success rate**, and reading it as one
is an easy mistake — 248 attempts against 38 successes looks like a catastrophe
and is not.

The missing ones are supersessions: the Feed starts a play for every card it
passes and replaces all but the last. That path returned silently, so those
attempts left no trace at all. `play_superseded` now counts them, and the
arithmetic reconciles:

```
play_attempt  =  play_success + stream_failure + play_superseded + (in flight)
```

Read `play_success / (play_attempt - play_superseded)` when you want a success
rate, and treat a large `play_superseded` as ordinary Feed browsing rather than
a problem.

**Compute it from `counterWindows`, never from `counters`.** The store survives
deploys, so the top-level counters are totals since the file was created, and
they cannot be read as a rate across a change in what is counted: on 2026-08-17
they stood at 248 attempts, 38 successes, 1 supersede and 3 failures — 206
unaccounted for — which is not a 15% success rate but the sum of a pre-fix era
that did not count supersedes and a post-fix era with almost no traffic. The
payload carries `counterWindows.last1h` and `counterWindows.last24h`, each an
object of increments with a `since` timestamp, and only the counters that
actually moved:

⚠ **Every client counter carries a `client_event:` prefix, and the command
printed here did not.** It read `c.play_attempt`, which is `undefined` in every
store this project has ever written, so the line printed `0/0` no matter how
much traffic the box had seen — an idle night and a busy day look identical.
Verified against production 2026-09-02 over the same 24 hours: the bare names
returned `undefined`, the prefixed ones returned 67 attempts, 46 successes and 7
supersedes. Server-side counters carry their own prefixes too
(`media_success:stream`), so only a key you have actually seen in the payload is
safe to type.

```bash
node -e '
  const o = require("/tmp/o.json").counterWindows.last24h;
  const n = (k) => o.counters["client_event:" + k] || 0;
  const den = n("play_attempt") - n("play_superseded");
  console.log(`since ${new Date(o.since).toISOString()}: ${n("play_success")}/${den}`);
'
```

An empty window is an idle window, not a broken one — this box sees very little
traffic at night.

### "Did that change help" is a different question, and needs `counterDaily`

The windows above cannot answer it. They are built from hourly buckets capped at
`MAX_COUNTER_BUCKETS = 25`, so the store holds **25 hours and no more** — on
2026-09-02 the effect of the previous day's black-screen fix could not be read
out of it at all, because every bucket in it was already after the fix. There
was no "before" anywhere on the box.

`counterDaily` is the answer: an array, oldest first, one entry per day with a
readable `date`, covering 90 days for a short allow-list of counters
(`DAILY_COUNTER_KEYS` in `observabilityStore.ts` — reach, playback and stream
transport). It cannot be backfilled, so the series begins the day it deployed.

```bash
node -e '
  const days = require("/tmp/o.json").counterDaily || [];
  const n = (d, k) => d.counters["client_event:" + k] || 0;
  for (const d of days) {
    const den = n(d, "play_attempt") - n(d, "play_superseded");
    console.log(`${d.date}  opened ${String(n(d, "app_opened")).padStart(4)}  played ${n(d, "play_success")}/${den}`);
  }
'
```

A day missing from the array is a day nothing on the list moved — the API opens
a day only when an allow-listed counter arrives, so the gaps are real silence
rather than lost data.

### Saved finds and later use

Read `client_event:find_captured` for saves and `client_event:find_action` for
explicit service searches or station play requests from a saved find. The
second event contains only the usual session ID, `action` (service or station),
`surface` (postcard, list or home) and `ageBucket`. The server discards detail.
No song name, find ID, station ID, destination URL or exact capture time is
needed. Opening a sheet, pausing, or changing a preference alone does not count.

The fixed daily counter `find_action:day_1_7` is a subset of the action total.
It counts requests made one to seven local calendar days after capture.
The other buckets are `same_day`, `older` and `unknown` (including future dates).
Daily storage groups requests by UTC day. Repeated actions count separately.
These are intent counts, not unique listener retention, confirmed playback
or matches found by an external service. Do not divide this week's actions by
this week's saves to infer a cohort rate. There is no historical backfill.

### Lira constraint, receipt and grounding counters

Three more things the roadmap says to watch, none of which emitted a number
before 2026-08-15. Same rule as the card gate: the retained agent run keeps no
prompt text, so these are counters, never transcripts.

**Explicit «без …» constraint filter.** The vocabulary in
`EXPLICIT_STATION_EXCLUSIONS` is small and hand-audited on purpose — a false
positive silently hides good stations — and the roadmap asks to grow it from
real misses.

- `ai_exclusion_clause` — the listener wrote an exclusion clause at all.
- `ai_exclusion_matched:<id>` — a known constraint fired. `<id>` always comes
  from the repo-owned list, never from chat text.
- `ai_exclusion_removed` — cards were actually removed.
- `ai_exclusion_unmatched` — **the miss counter.** A clause matched nothing the
  list knows. This is the evidence for widening the vocabulary; it does not say
  what was asked, and deliberately cannot.
- `ai_exclusion_emptied` — the constraint removed every card, so the turn fell
  back to external link search. Rare, and worse for the listener than a miss:
  the promise was kept so hard nothing is left to play.

`unmatched / clause` is the ratio to watch. High means the vocabulary is short.
`emptied` climbing means a `stationPattern` is too broad.

**Agent action receipts.** The browser reports what it actually did with an
action Lira proposed. These were parsed and fed back into the conversation, but
counted nowhere — so a client that FAILED to carry out a promised action left no
server-side trace.

- `ai_action_receipt:<kind>:<status>` — closed: six kinds x
  executed/skipped/failed.
- `ai_action_receipt_failed` — aggregate. Alert on a sustained rise: it means
  Lira is promising things the app cannot deliver.

**Grounding provider.** A capped or failing Tavily degrades silently — the
listener still gets a warm answer, just without the sources Lira was supposed to
cite. That is exactly how the 2026-08-14 model outage hid for a day.

- `ai_web_search:<ok|empty|capped|error|disabled>`
- `ai_web_search_degraded` — `capped` + `error`. Alert on a sustained rise; a
  steady stream means the daily cap or the key needs attention before anyone
  concludes Lira has "started making things up".

### Lira card-gate counters

The gate that keeps station cards off an answer to a question reports which
predicate fired. The retained agent run carries **no prompt text**, so these
counters are the only production evidence available for tuning those predicates
— there is nothing to grep for a transcript.

- `ai_cards_gate:knowledge` / `:song` / `:song_topic` / `:opinion` — the
  predicate matched this turn (a turn can match more than one).
- `ai_cards_gate_dropped` — the gate actually removed cards from the reply.
- `ai_cards_gate_released` — a predicate matched but `isExplicitMusicRequest`
  kept the cards («посоветуй джаз, почему бы и нет?»).

How to read it before widening any of these vocabularies:

- `ai_cards_gate:opinion` staying at 0 over a real traffic window means nobody
  phrases questions that way — that is an argument against widening it, not for.
- `ai_cards_gate_released` climbing means a predicate has grown greedy and is
  matching requests, and is being saved only by the escape hatch.
- `ai_cards_gate_dropped` far below the sum of the reason counters means the
  planner rarely had cards to drop, so the gate is mostly theoretical.

## API proxy (http streams + catalog)
1. Build and run:
   ```bash
   npm --workspace apps/api run build
   pm2 start /opt/RadioAtlas/apps/api/dist/index.js --name radioatlas-api --cwd /opt/RadioAtlas/apps/api
   ```
2. Caddy: reverse-proxy `/api` to `http://127.0.0.1:3001`.
3. Webapp env:
   - `VITE_API_URL=https://your-domain/api`
4. Runtime override:
   - Settings screen can override API base (saved to localStorage).

## Generated station atmosphere

Generation is an operator action, never a public browser action. Start the API
with scene artwork enabled, then seed a pack through the existing internal token:

```powershell
$env:RADIOATLAS_API_URL='http://127.0.0.1:3001'
$env:INTERNAL_WEBHOOK_TOKEN='same-value-as-apps-api-env'
npm run artwork:generate
```

Append one or more Radio Browser station UUIDs to generate only those scenes.
Without arguments the helper selects up to `SCENE_PACK_LIMIT` stations from the
catalog summary (default and hard maximum: 50). Each station gets a stable
music-identity key from its UUID, safe name cue, curated genre profile, location,
and style version. Harvested recent tracks/top artists enrich the prompt when
available but stay out of the key, so an ordinary song transition does not spend
quota. The current FLUX REST
endpoint returns JPEG despite its PNG schema, so the API validates both formats
and serves the byte-derived MIME type. Repeated app views do not consume Workers
AI quota.

Production deploys read `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` from
GitHub Actions secrets, write them only to `/opt/RadioAtlas/shared/env/api.env`,
and keep images in `/opt/RadioAtlas/shared/scene-artwork`. The deploy seeds at
most a small 16-station starter set while the active style has fewer than eight
station-specific backgrounds. Old style versions coexist for rollback and do
not suppress seeding after a version bump. `SCENE_PACK_STATION_IDS` may prepend
comma-separated priority UUIDs; production currently reserves the first slot
for Yumi Co. Radio. Station logos are never replaced.

Operational checks:

- `GET /artwork/scene/:stationId` is read-only and returns scene status/URL.
- `POST /internal/artwork/scenes/generate` requires the exact
  `X-Internal-Token`; missing or wrong tokens fail closed.
- Keep `SCENE_ARTWORK_DAILY_CAP=60` and concurrency `1` for the initial free
  rollout. A failed provider request leaves the existing station artwork or
  procedural gradient intact.
- Changing the prompt art direction requires a new
  `SCENE_ARTWORK_STYLE_VERSION`; do not overwrite an approved visual pack in
  place.

## Extractor service (NewPipe-style, YouTube blocked)
1. Install Java 17 + Gradle.
2. Run:
   ```bash
   cd apps/extractor
   gradle run
   ```
3. API env:
   - `EXTRACTOR_URL=http://127.0.0.1:4001`
4. Webapp:
   - Search -> Links -> "Extract streams".

## Legacy debug tools
- Legacy webapp diagnostics scripts are stored in `tools/legacy-debug/webapp`.
- Run them from repo root, for example:
  - `node tools/legacy-debug/webapp/debug-icy.js`
  - `node tools/legacy-debug/webapp/check-top-radio.js`

## Auto-deploy to VPS (GitHub Actions)

This repo uses `.github/workflows/deploy-server.yml` as the single production deploy workflow for pushes to `master` or `main`.

### 1) Prepare server once
On VPS:
```bash
sudo bash /opt/RadioAtlas/current/deploy/server/bootstrap-server.sh
```

Create env files:
- `/opt/RadioAtlas/shared/env/api.env`
- `/opt/RadioAtlas/shared/env/bot.env`
- `/opt/RadioAtlas/shared/env/webapp.env`

Deploy script reads those files and injects them into each release before build.

### 2) Add GitHub secrets
In repo settings -> Secrets and variables -> Actions:
- `SERVER_HOST` (example: `212.69.84.167`)
- `SERVER_USER` (example: `root`)
- `SERVER_SSH_KEY` (private key matching a public key in `~/.ssh/authorized_keys` on server)

### 3) How release works
- Workflow uploads code to `/opt/RadioAtlas/releases/<git_sha>`
- Runs `deploy/server/deploy-release.sh <git_sha>` remotely
- Script runs `npm ci`, builds webapp/api/bot, switches `/opt/RadioAtlas/current` symlink, and verifies the local API health endpoint
- PM2 reloads services with the new release
- Keeps the release `current` points at plus `RELEASE_KEEP_EXTRA` older ones — default 2, so
  three release directories survive — and `rm -rf`s the rest. Chunk preservation only ever
  reads the single previous release, so the extras exist purely for a manual rollback; at
  ~530MB each, a deeper history was costing gigabytes of a 59GB disk for a rollback depth
  nobody has used.
