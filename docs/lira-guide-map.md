# Lira Guide Map — Personality Grounded in Real History & Quiet Mode

Single source of truth for Point 3 («Пересборка Лиры») in RadioAtlas Calm UI.

## OOUX Entity Map

| Entity | Owner / Storage | Single UI Home | Actions (CRUD × Owner) |
| --- | --- | --- | --- |
| `LiraInsight` (verified listening pattern) | Derived purely client-side from `trackHistory` + `knownStations` + `catalogPool` (`apps/webapp/src/lib/liraInsights.ts`) | `ChatSheet` empty welcome (`[data-lira-insight]`) | Read (auto-computed), Act (1-tap musical adventure query), Dismiss-via-Quiet («Сегодня просто послушаю»). Never fabricated or manually edited. |
| `LiraQuietMode` (listener preference) | Local browser preference `radio:lira-quiet:v1` (`apps/webapp/src/lib/liraQuietMode.ts`) | `ChatSheet` header toggle (`[data-lira-quiet-toggle]`) & calm quiet panel (`[data-lira-quiet-resume]`) | Read, Toggle On, Toggle Off. Persists across reloads on the listener's device. |
| `ListeningPatternContext` (API hint) | Optional sanitized string `<= 220` chars derived from `LiraInsight.apiSummary` | Sent inside `userTaste.listeningPattern` to `POST /ai/chat` (never shown as raw debug UI) | Read-only context for reply personalization; omitted when empty/insufficient history. |
| `LiraOpeningCards` (station offer) | Derived from current/selected station + `summary.catalogPool`/`topVoted` (`liraOpening.ts`) | `ChatSheet` empty welcome (`[data-chat-opening-card]`) | Read, Play/Pause, Show on Globe. Hidden while Quiet Mode is active. |

## State Matrix (`ChatSheet`, `CALM_PREVIEW`)

| State | Header Status | Opening Panel | Insight Card | Opening Cards | Prompt Chips | Composer |
| --- | --- | --- | --- | --- | --- | --- |
| **Default (empty history, normal)** | «Ваш музыкальный проводник» | Greeting + `openingLine` | Hidden (no fabrication) | Visible (up to 2) | Visible (`4` chips) | Active |
| **Verified History Insight (normal)** | «Ваш музыкальный проводник» | Greeting + `openingLine` | Visible (`genre-country-streak`, `station-loyalty`, or `time-ritual`) with 1-tap adventure + quiet button | Visible (up to 2) | Visible (`4` chips) | Active |
| **Active Conversation (normal)** | «Ваш музыкальный проводник» | Hidden | Hidden | Hidden | Visible (`4` chips) | Active |
| **Quiet Mode (empty or active chat)** | «Режим тишины» | Calm whisper + «Включить подсказки» (when empty) | Hidden | Hidden | Hidden | Active (listener can always write manually) |
| **Transport / Fallback Error** | Normal / Quiet | Unchanged | Unchanged | Unchanged | Unchanged (hidden in Quiet) | Retry button or DeepSeek offer card |

## Truthfulness Invariants

1. **Zero fabrication:** `detectLiraInsight` returns `null` unless `trackHistory` + `knownStations` mathematically prove a real pattern (`>= 2` distinct days for `genre-country-streak`, `>= 3` finds on one station for `station-loyalty`, or `>= 3` finds across `>= 2` distinct days in the current time window for `time-ritual`).
2. **Silence is respected:** When `quietMode === true`, Lira suppresses proactive observations, opening offer cards, and prompt chip rows, while still keeping the input composer open if the listener initiates a message.
3. **Bounded API context:** `userTaste.listeningPattern` strips control characters, collapses whitespace, caps at `220` chars, and instructs the model never to invent additional tracks, dates, or habits beyond that verified line.
4. **No GPU blur regression:** Calm Lira header, card surface, quiet toggle, and insight card stay `backdrop-filter: none`.
