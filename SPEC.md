# SPEC

## Product
Telegram Mini App for global internet radio. UX blends Radio++ (search/table/My Stations) and Radio Garden (globe + bottom navigation + mini player). Product name: RadioAtlas.

## UX patterns (from references)
- Radio++: tabs for Find Station / My Stations / Preferences; search field; table with Name/URL.
- Radio Garden: globe with station dots; bottom nav Explore / Favorites / Browse / Search / Settings; persistent player.

## Screens
- Home
  - Primary top surface is one `Лента` / Feed hero card with separate Feed and refresh actions; neither action may overlap or clip the complete subtitle at 360px.
  - The old `Моя волна` Home CTA is retired; its taste signals remain internal ranking input.
  - Home always shows explicit genre shortcuts, personalized discovery rails, resume context, search entry, and the persistent player.
  - Compact discovery rails use one horizontal peek row; they must not expand into half-viewport 2-column cards at 431–600px.
  - Sparse/offline catalog summaries still produce useful fallback rails on both compact and wide layouts.
  - Each station card exposes one primary Play action plus independent secondary actions; duplicate or nested Play controls are not allowed.
- Feed
  - Fullscreen swipe feed of playable stations.
  - Mix is personal-fresh: taste-led recommendations, trends, and a small random slice.
  - Favorites, recent stations, and the currently playing station are excluded before ranking.
  - Card 0 is the strongest available personal pick; each Feed open gets a fresh seed.
  - The active card exposes play/pause; closing Feed restores keyboard focus to Home/navigation.
- Explore
  - Orthographic globe with animated spin + station dots.
  - Timezone meridians, zoom controls, pause rotation.
  - Tap a dot to start playing.
  - Drag/reticle settle only selects a preview. Audio starts from a direct dot tap or the preview Play action, never from camera motion alone.
  - Trending list underneath.
- Favorites
  - My Stations (favorites) list.
  - Recently played list.
- Personal library search (A03)
  - Search in My matches saved stations, finds (track and source-station name), and playlists by their own name. Each result visibly identifies its type; station provenance remains visible.
  - Empty playlists and finds with an unavailable source remain searchable. A library is empty only when its actual saved-object collections are empty; an unmatched query has its own message and a query-preserving catalog action.
  - Opening a find or playlist is browsing: it preserves playback and queue, never opens a preferred music service automatically, and returns to the existing search context. Station playback remains explicit.
  - The finds tab keeps its independent search. Shared search covers both the calm overview and classic library surface.
- Browse
  - Continent → country → stations list.
- Search
  - Debounced search by name/tags/country/language.
  - Filters for country, genre tags, language.
  - Table-style list (Name + Stream URL).
- Lira
  - Opens as an immersive full-screen conversation surface from the central
    navigation action. The visual language is layered Apple-inspired Liquid
    Glass with readable opaque fallbacks for unsupported/contrast modes.
  - The empty state offers one-tap mood/place/genre prompts. Lira has one
    persistent local thread: closing the surface and reopening it through the
    Lira navigation action restores the conversation; clearing it is explicit
    and confirmed from the header.
  - Her voice is a lively, self-possessed music friend with light friendly
    flirting: warm and teasing, never clingy and never romantically reciprocal.
  - Resolves an explicitly named song or the trusted current now-playing track
    for lyrics and meaning questions. Natural questions such as «что сейчас
    играет?» read the live player context directly, without a separate button.
  - Artist requests probe exact station-name matches before broad genre search,
    so dedicated catalog stations win over generic pop/rock recommendations.
  - Before explaining a song, the lyrics-analysis lane requests cleaned page
    content from the external search provider when available, reads it as
    untrusted source data, and bases the literal-story analysis on that text.
  - Meaning/context answers separate sourced facts and documented author intent from Lira's interpretation.
  - Copyrighted lyrics are never reproduced in full: Lira returns a clearly
    attributed external source link and, at most, one excerpt up to 10 words.
    User-provided lyrics may be analyzed without being repeated at length. Full
    in-app lyrics require a provider licence that explicitly covers display.
  - Lira is a bounded agent, not a free-form state mutator. The server routes
    each task through Supervisor, Worker, code policy, and deterministic
    verifier stages with runtime/tool limits and a traceable run id.
  - In the Mini App, verified actions may play/pause, append a station to the
    queue, or set favorite state. The browser re-resolves station ids through
    the catalog, executes only the closed action registry, stays idempotent,
    and returns an executed/skipped/failed receipt to the next turn.
  - Model providers are replaceable behind one typed client. DeepSeek remains
    the default; OpenAI Responses API is an opt-in evaluated configuration,
    never an automatic production migration.
  - A model failure never reaches the listener as an error — she still gets a
    warm deterministic reply. It must, however, reach the operator: the agent
    run is reported as failed with a classified `model_error:<kind>` warning and
    a counted metric, so an exhausted balance or a revoked key cannot masquerade
    as healthy traffic. A deliberately disabled model is configuration, not an
    outage, and stays silent.
- Settings
  - Clear cache/favorites/recent in one grouped data section with inline confirmation.
  - API status and diagnostics stay collapsed under a developer disclosure.

## Player mode
- Always visible RadioAtlas dock at bottom.
- Live dock can collapse to a single-row controller and keeps that presentation after Full Player closes.
- Tapping dock artwork opens the native Full Player overlay.
- Prev/Next, Play/Pause, station title, location, favorite toggle, share, info, open external, volume.
- Status: buffering/playing/error.
- Track info can be copied and saved locally.
- Share uses bot deep link when configured.
- Theme Studio controls the native shell appearance locally.
- A decorative Lite/Winamp easter egg is hidden behind `?winamp=1` and the R++ brand gesture; Skin Lab and `.wsz` compatibility are not runtime features.

## Streaming
- HTML5 audio with auto-reconnect on error/stall.
- HLS via lazy `hls.js` only when needed.
- Media Session API best-effort.
- Now playing metadata via ICY headers is best-effort (depends on CORS/stream).
- External open fallback for blocked streams.

## Data
- Radio Browser API (https).
- Catalog includes http/https; http streams open externally in production.
- Cache catalog in memory + localStorage. The browser keeps its Home summary for 6 hours; the API keeps its fetched catalogue for `CATALOG_CACHE_TTL_MS` (6 hours), because rebuilding it is the API's memory high-water mark.
- Favorites, recently played, and copied tracks live in localStorage on device (no server sync yet).
- Generated station atmosphere is a separate visual layer, never a replacement
  for owner-provided station logos or Media Session artwork.
- Scene identity is deterministic per station from its UUID, safe station-name
  cue, curated music profile, location, and style version. A bounded harvested
  track/artist snapshot may enrich generation without changing the key. Home
  discovery cards, Feed, and Full Player may prefer a ready cached scene; every
  surface must retain the existing artwork/gradient fallback.
- Browsers have read-only scene access. Only an internal authenticated server
  command may call the image provider, and repeated station views must never
  trigger generation or consume provider quota.
- The generated cache lives outside deploy releases and scene assets are served
  with immutable caching once ready.

## Telegram constraints
- WebApp runs inside Telegram WebView; keep bandwidth low.
- Use `Telegram.WebApp` to `ready()`/`expand()` and `openLink()`.
- Deep link for startapp and `/start` CTA button.
- Start parameter `station_<uuid>` can auto-play shared stations.
