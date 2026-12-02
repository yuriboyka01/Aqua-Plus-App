# REDESIGN BRIEF — Aqua Plus RO Tech (Service Register direction)

Orchestrator: Claude (design director + reviewer). Worker: Antigravity. Owner: Nisanth.
Do ONE phase per task. Stop after each phase and report. Explain what you did and why.

## Problem
Current UI reads as generic AI-generated SaaS: navy+teal+mint palette, Plus Jakarta Sans,
10px uppercase mono eyebrows, tinted icon-squares, pills with dots, soft-shadow rounded cards,
asymmetric radii (5px 16px 16px), wave/ring decorations, giant zero-stat heroes on empty states.
A previous "redesign" pass only polished this same template. DO NOT polish. Change the direction.

## Users
Madurai RO technician + owner. Phone, one-handed, often outdoors in sunlight, Tamil + English
names/areas, logs 10+ visits a day. Speed and legibility beat decoration.

## Direction: "Service Register"
The technician's paper service register, made digital. Flat, ruled, dense, confident.
- Surface: warm paper (start #F4EFE6), ink text (start #1B1A17), hairline rules (#D9D1C2).
- ONE accent, ballpoint-ink blue (start #1D3FBB), used for the primary action + links only.
- Status without pill-dots: overdue = stamp red text/label (#B3261E), done = ink + check mark,
  due = bold ink. No green/amber fills. Contrast >= 4.5:1 on paper.
- Type: ONE sans family with tabular figures + Noto Sans Tamil fallback. Pick something with
  character. BANNED: Inter, Plus Jakarta Sans, DM Sans, Poppins, JetBrains Mono, any mono eyebrows.
  Dates/IDs in normal figures (e.g. "2 Dec", "AP-1005"), not mono caps.
- Shape: radius 2-4px, one value everywhere. No shadows except modal/sheet. No gradients.
- Lists = ruled rows (1px rule between), NOT a card per row, NO cards inside cards.
- Icons only when functional (call, WhatsApp, nav). No tinted icon squares. Stroke 1.5.
- Empty states: one plain sentence + one action. No illustration, no rings.
- Zero-state heroes are banned. If nothing due today, show "Nothing due" inline and surface
  the next upcoming visit / last logged visit instead.
- Counts inline as text ("0 due · 0 overdue"), not 3 stat tiles.

## Screen rules
- Today: compact date + one-line status, then the schedule as a ruled list. Quick actions as a
  plain text-button row, not 4 boxed tiles.
- Customers: row = Name / locality · ID / purifier model, right side = call + next due date.
  Show consent/"Unscheduled" ONLY when it is an exception, never repeated on every row.
  Normalize name casing in DISPLAY only (GOPAL / akshaya -> Gopal / Akshaya). No data changes.
- Log Visit: 2 stages max. (1) search-first customer pick, due-today/recent on top, no radio
  circles. (2) one scrollable form (Service / Parts / Notes) with a sticky "Save visit" and a
  review summary at the bottom. Behaviour IDENTICAL: same recordCompletedService flow,
  same inventory deduction, same reminder logic.
- Stock: inventory value inline text, not a hero panel. Parts as ruled rows with qty stepper.
- Queue: tabs as plain text tabs with counts; reminders as ruled rows.
- Dock: 5 items, flat, ink on paper. Log Visit = flat accent-filled button, not a mint pill.
- Keep: 44px touch targets, 16px inputs, safe-area insets, prefers-reduced-motion, focus rings.

## Hard guardrails
- Presentation only: CSS/TSX markup. NO changes to Firestore, rules, server, services, utils
  logic, types, tests, Capacitor/android config.
- No new dependencies, MCPs or fonts-as-packages without asking first (Google Fonts link OK).
- Follow AGENTS.md git rules. Never push. Never git reset --hard / force push. No destructive
  commands without asking. Work only inside C:\Users\nisan\Downloads\aquaplus-service.
- Laptop is 8GB RAM: do NOT spawn new chrome-* profile dirs under build/redesign-review.
  Reuse existing scripts (browser-review.mjs). One browser at a time. Close it after.
- Every phase must end with: `npm run lint` and `npm run build` passing, plus 375px
  screenshots of touched screens saved to build/redesign-review/v2/.

## PHASE PROMPTS

### Phase 0 — Audit + DESIGN.md (NO app code changes)
1. List which of src/pages/*.tsx, src/components/*.tsx are actually imported/rendered from
   src/main.tsx -> App.tsx -> OperationsWorkspace.tsx. Report dead code. Do NOT delete anything.
2. Inventory every screen/modal reachable from the 5 dock tabs + "More" menu + Login.
3. Finalize tokens and write DESIGN.md at project root: exact hex values (paper, ink, rule,
   accent, stamp-red), chosen font family + weights + Tamil fallback, type scale, spacing scale,
   one radius value, row/list pattern, button variants, status-label pattern.
4. Verify contrast ratios for every text/background pair in DESIGN.md.
5. Stop. Report: dead-code list, screen list, DESIGN.md summary. No edits outside DESIGN.md.

### Phase 1 — Tokens + primitives
Files: index.html (font link), src/index.css, src/operations.css (shared parts only),
src/components/OperationsUI.tsx, header, dock (MobileNav / OperationsWorkspace shell).
Replace palette/fonts/radius/shadows per DESIGN.md. Rebuild primitives: PageHeading,
EmptyState, SearchField, status label, button variants, ruled list row. Remove mono eyebrows,
lagoon-panel, ring/wave decorations, asymmetric radii. Keep class names where possible so
screens do not break. Then lint + build + 375px screenshots of every tab. Stop.

### Phases 2-6
Prompts written by Claude after screenshot review of the previous phase:
2 Today, 3 Customers, 4 Log Visit, 5 Stock + Queue, 6 Desktop + final QA.
