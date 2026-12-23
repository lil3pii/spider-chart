# Design System (Phase 1 baseline; superseded and extended by the Phase 10A "Aurora" design baseline)

Context (ui-design-guardrails discovery): product is a personal data dashboard; persona is a non-technical
self-tracker (and a portfolio reviewer); vibe is minimalist, precise, data-first. Assumptions are stated here
because no design brief was provided. **Update (Phase 10A, 2026-11-11): the owner supplied an explicit design
brief and approved the "Aurora" baseline (futuristic, luxurious, ambient, immersive) — the rules below apply
on top of it and the Phase 1 aesthetic restrictions that conflict with it (glassmorphism, luminous accents)
are superseded by the owner-approved direction.**

## Tokens

Single source: `src/app/tokens.css` — seven coordinated theme identities, each with a Dark and a Light system
(Aurora/Ember/Mist/Nebula/Sakura/Coast/Cosmos; 14 combinations), verified by `npm run tokens:check`
(700 contrast checks across all combinations).

| Group | Rule |
|-------|------|
| Themes | Seven identities: Aurora (default, dark-first), Ember (dark-first, warm), Mist (light-first), Nebula (violet/cyan), Sakura (plum/rose), Coast (teal/sand), Cosmos (deep space: starlight blue, galaxy-gold core, with a slow spiral galaxy ring around the radar chart). Identity (`data-theme`) and appearance mode (`data-mode`, from UserSettings.theme: system/light/dark) are separate choices; every identity owns coordinated Dark and Light systems |
| Color | HSL triplets (surfaces may carry alpha for glass); text pairs >= 4.5:1 and graphics >= 3:1 checked separately for every theme and mode |
| Chart family | `--chart-1` to `--chart-6` per theme: coordinated series colors; differentiation uses stroke style and markers too, never color alone |
| Scales | `--primary-100..900` tonal scale, `--secondary`, `--tertiary` per theme; gradients (`--grad-score`, `--grad-edge`) and glow tokens (`--glow-primary`, `--glow-point`) |
| Field colors | 10 categorical colors (`--field-1` to `--field-10`), theme-independent, pass 3:1 on all six systems; user-chosen hex colors are stored on the field and render identically in every theme |
| Spacing | 8-point grid: 4, 8, 16, 24, 32, 48, 64 |
| Radius | 4, 8, 12 px |
| Targets | Minimum 44 px (`min-h-11`) for interactive elements |
| Typography | Self-hosted via next/font (build-time, no runtime requests): Space Grotesk (display), Inter (body, tabular numerals), Vazirmatn (Persian conversation); Inter's missing glyphs fall through to Vazirmatn automatically |
| Motion | Ambient background drifts slowly (90–135 s, transform/opacity only); chart draw-in and luminous point pulse; everything static under reduced motion (OS preference or UserSettings.reducedMotion) |
| Direction | Logical properties (`ms-`, `me-`, `start-`) so RTL can be added later (REQ-UI-05); Persian conversation text uses `.fa` (Vazirmatn, RTL) while the interface stays English |

Aesthetic guardrails that remain: no visual noise, no competing luminous colors, no layout shift from animation,
no thin light body text, no emoji as functional icons in production. Glass surfaces are purposeful (major
containers only, with the aurora-edge hairline), never on body text.

## Daily tasks and the Cosmos galaxy

- **Tick marks** (`UserSettings.taskTickStyle`, chosen in Settings → Appearance): `check` (the classic stroke),
  `popcorn`, `heart` (coloured by `taskHeartColor`), `bat`, `spider`, `slash` and `bomb`. Every mark is a
  hand-drawn SVG glyph (no emoji) with its own box skin and entrance animation, played once on the tick; a
  row that was already done when the window opens stays still and only shows the finished state. `slash`
  cuts the whole task row in half across the middle and strikes the title through.
- **Completion fill:** when a task is ticked, a soft gradient fill runs through the row from the start edge,
  with a bright leading edge and a one-shot sheen. Under reduced motion the fill and all marks appear in
  their final state without animating.
- **Cosmos galaxy ring** (`GalaxyRing`, shown only when `data-theme="cosmos"`): four spiral arms with bright
  spines, a blurred dust ring, 52 twinkling stars and 6 four-point flares, masked to an annulus that starts
  outside the radar's outer ring and its labels — the plot area stays clean. The arms turn slowly (190 s), the
  dust drifts the other way (320 s); the layer is `pointer-events: none` and stops under reduced motion.

## Components

| Component | Purpose | States covered in Phase 1 |
|-----------|---------|---------------------------|
| `AppHeader` | Brand and primary navigation | default, hover, focus-visible; wraps on narrow screens |
| `PlaceholderPanel` | Honest "not implemented yet" panel naming the delivering phase | default |
| Skip link (layout) | Keyboard shortcut to main content | hidden, focus-visible |

Full state matrix (hover, focus, active, disabled, loading, error) is added per interactive component as
components arrive (buttons and inputs in Phase 2).

## Responsive behavior

Home grid: one column below 768 px, two columns at 768 px and above, three columns (sidebar, chart, chat) at
1280 px and above. Verified visually only after the app runs (see README status).

## Phase 3 components

| Component | Purpose | States covered |
|-----------|---------|----------------|
| `RadarChart` | Interactive radar (custom SVG) with a data table as text alternative | hover, focus, selected, no-data marker (hollow, dashed), low confidence (hollow fill), polygon / line / points / none by data count |
| `FieldSidebar` | Indented field tree with add, add sub, edit, archive | default, selected, empty |
| `FieldForm` | Create and edit fields: color swatches, difficulty slider with live ceiling, weights, goal, weekly schedule | default, pending, error |
| `Workspace` | Loads fields and radar, owns selection and form state | loading, error with retry, empty, fewer than three axes, no scores yet, ready |

Meaning is never carried by color alone: no-data uses a hollow dashed marker plus the words "No data" in the table.

## Phase 4 components

| Component | Purpose | States covered |
|-----------|---------|----------------|
| `FieldDetailPanel` | Scores (day score, trend, contribution kept visibly separate), breakdown table, setup, trend, log form, entries, settings history, notes | default, no data, stale, low confidence |
| `TrendChart` | Line chart with day dots; absent days stay blank, long gaps dashed, dotted markers for setting changes | empty, single point, gaps |
| `ManualLogForm` | Per-field assessment with conditional ratio and reason controls | idle, pending, error, success with skipped list |
| `NotesSection` | Add, edit, delete notes | empty, editing, error |
| `loading.tsx`, `error.tsx` | Route-level loading and error with retry | loading, error |

Unconfirmed entries are labelled "Unconfirmed" in text in the entries table (never by color alone).
