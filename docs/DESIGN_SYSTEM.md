# Design System (Phase 1 baseline)

Context (ui-design-guardrails discovery): product is a personal data dashboard; persona is a non-technical
self-tracker (and a portfolio reviewer); vibe is minimalist, precise, data-first. Assumptions are stated here
because no design brief was provided.

## Tokens

Single source: `src/app/tokens.css`, verified by `npm run tokens:check` (72 contrast checks, light and dark).

| Group | Rule |
|-------|------|
| Color | HSL triplets; text pairs >= 4.5:1; graphic colors (focus ring, field colors) >= 3:1 on page and card in both modes |
| Field colors | 10 categorical colors (`--field-1` to `--field-10`), chosen to pass 3:1 on both light and dark surfaces; never the only status cue |
| Spacing | 8-point grid: 4, 8, 16, 24, 32, 48, 64 |
| Radius | 4, 8, 12 px |
| Targets | Minimum 44 px (`min-h-11`) for interactive elements |
| Typography | System font stack for now (no external font load, no license risk); user font choice arrives in Phase 8 |
| Motion | `prefers-reduced-motion` disables transitions globally; chart motion rules in Phase 8 |
| Direction | Logical properties (`ms-`, `me-`, `start-`) so RTL can be added later (REQ-UI-05) |

Forbidden unless requested: neon or purple gradients, glassmorphism, fully rounded pill buttons for standard actions, emoji as functional icons, thin light body text.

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
