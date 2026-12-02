# DESIGN.md — Aqua Plus RO Tech ("Service Register")

Direction: **Service Register** — the technician's paper service register, made digital. Flat, ruled, dense, confident, and legible outdoors in Madurai sunlight with one-handed phone operation.

> Scope of this document: Canonical visual & component specification for Phases 1–6. Presentation-only; zero changes to Firestore, rules, server adapters, business logic, types, or tests.

---

## 1. Color Tokens

Strictly warm paper, carbon ink, hairline rules, one ballpoint-blue accent, and one stamp red. No cool grays, no teal/mint/amber/green fills, no gradients.

| Token | Hex | Role |
|---|---|---|
| `--color-paper` | `#F4EFE6` | Primary page & workspace background (warm register paper) |
| `--color-paper-alt` | `#EAE2D3` | Subtle warm band for table headers, active row press/hover, summary strips |
| `--color-sheet` | `#FAF7F1` | Raised surface for modals, drawers, dropdown menus, and form inputs |
| `--color-ink` | `#1B1A17` | Primary text, headings, due-today emphasis, completed check marks |
| `--color-ink-muted` | `#59544A` | Secondary text, locality/model metadata, captions, inactive tab labels |
| `--color-rule` | `#D9D1C2` | `1px` hairline horizontal dividers between list rows and sections |
| `--color-rule-strong` | `#8C8374` | `1px` borders on inputs, selects, and secondary outline buttons |
| `--color-accent` | `#1D3FBB` | **Sole accent** (ballpoint-ink blue): primary CTA fill, text links, active tab underline, focus ring |
| `--color-accent-hover` | `#152F8F` | Hover/active state for `--color-accent` primary CTA and links |
| `--color-accent-tint` | `#E6EAF6` | Subtle selected-row highlight in pickers (functional selection only) |
| `--color-stamp-red` | `#B3261E` | Overdue status text/stamp, out-of-stock label, destructive actions, validation errors |
| `--color-stamp-red-tint` | `#F9E8E6` | Error alert banner fill only (never used for status pill-dots) |

---

## 2. WCAG AA Contrast Verification

All text and interactive UI combinations verified mathematically via WCAG 2.1 relative luminance (`>= 4.5:1` for normal text, `>= 3.0:1` for non-text UI component boundaries):

| Foreground / Background Pair | Contrast Ratio | Standard | Result |
|---|---|---|---|
| `--color-ink` (`#1B1A17`) on `--color-paper` (`#F4EFE6`) | **15.19:1** | AA >= 4.5:1 | Pass (AAA) |
| `--color-ink` (`#1B1A17`) on `--color-sheet` (`#FAF7F1`) | **16.27:1** | AA >= 4.5:1 | Pass (AAA) |
| `--color-ink` (`#1B1A17`) on `--color-paper-alt` (`#EAE2D3`) | **13.52:1** | AA >= 4.5:1 | Pass (AAA) |
| `--color-ink` (`#1B1A17`) on `--color-accent-tint` (`#E6EAF6`) | **14.47:1** | AA >= 4.5:1 | Pass (AAA) |
| `--color-ink-muted` (`#59544A`) on `--color-paper` (`#F4EFE6`) | **6.57:1** | AA >= 4.5:1 | Pass |
| `--color-ink-muted` (`#59544A`) on `--color-sheet` (`#FAF7F1`) | **7.03:1** | AA >= 4.5:1 | Pass (AAA) |
| `--color-ink-muted` (`#59544A`) on `--color-paper-alt` (`#EAE2D3`) | **5.84:1** | AA >= 4.5:1 | Pass |
| `--color-accent` (`#1D3FBB`) on `--color-paper` (`#F4EFE6`) | **7.39:1** | AA >= 4.5:1 | Pass (AAA) |
| `--color-accent` (`#1D3FBB`) on `--color-sheet` (`#FAF7F1`) | **7.92:1** | AA >= 4.5:1 | Pass (AAA) |
| `--color-accent` (`#1D3FBB`) on `--color-paper-alt` (`#EAE2D3`) | **6.58:1** | AA >= 4.5:1 | Pass |
| `--color-accent` (`#1D3FBB`) on `--color-accent-tint` (`#E6EAF6`) | **7.04:1** | AA >= 4.5:1 | Pass (AAA) |
| `#FFFFFF` on `--color-accent` (`#1D3FBB`) | **8.46:1** | AA >= 4.5:1 | Pass (AAA) |
| `#FFFFFF` on `--color-accent-hover` (`#152F8F`) | **11.44:1** | AA >= 4.5:1 | Pass (AAA) |
| `--color-stamp-red` (`#B3261E`) on `--color-paper` (`#F4EFE6`) | **5.71:1** | AA >= 4.5:1 | Pass |
| `--color-stamp-red` (`#B3261E`) on `--color-sheet` (`#FAF7F1`) | **6.11:1** | AA >= 4.5:1 | Pass |
| `--color-stamp-red` (`#B3261E`) on `--color-paper-alt` (`#EAE2D3`) | **5.08:1** | AA >= 4.5:1 | Pass |
| `--color-stamp-red` (`#B3261E`) on `--color-stamp-red-tint` (`#F9E8E6`) | **5.51:1** | AA >= 4.5:1 | Pass |
| `#FFFFFF` on `--color-stamp-red` (`#B3261E`) | **6.54:1** | AA >= 4.5:1 | Pass |
| `--color-paper` (`#F4EFE6`) on `--color-ink` (`#1B1A17`) | **15.19:1** | AA >= 4.5:1 | Pass (AAA) |
| `--color-rule-strong` (`#8C8374`) on `--color-paper` (`#F4EFE6`) | **3.27:1** | UI >= 3.0:1 | Pass |
| `--color-rule-strong` (`#8C8374`) on `--color-sheet` (`#FAF7F1`) | **3.50:1** | UI >= 3.0:1 | Pass |

Note: `--color-rule` (`#D9D1C2`, 1.32:1) is reserved strictly for internal horizontal hairline row dividers where row text provides identification—never for standalone interactive input boundaries.

---

## 3. Typography

- **Primary Font Family**: `"IBM Plex Sans", "Noto Sans Tamil", system-ui, -apple-system, sans-serif`
- **Google Fonts Import**:
  `https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700&family=Noto+Sans+Tamil:wght@400;500;600;700&display=swap`
- **Weights**: `400` (regular body/metadata), `500` (medium labels/tabs), `600` (semibold row titles/buttons), `700` (bold page headings, overdue stamps, primary counts).
- **Tabular Figures**: Applied globally on numbers, dates, IDs (`AP-1005`), quantities, and rupee amounts via `font-variant-numeric: tabular-nums; font-feature-settings: "tnum" 1;`.
- **Banned**: `Inter`, `Plus Jakarta Sans`, `DM Sans`, `Poppins`, `JetBrains Mono`, monospace font stacks, and 10px uppercase mono eyebrows. Dates and IDs render in normal sentence-case sans figures (e.g., `2 Dec`, `AP-1005`).

### Type Scale

| Role | Size / Line-Height | Weight | Tracking | Notes |
|---|---|---|---|---|
| Page Title (`h1`) | `24px / 1.15` (mobile) · `28px / 1.15` (desktop) | `700` | `-0.02em` | Compact register header, no hero sizing |
| Section Heading (`h2`) | `17px / 1.25` | `700` | `-0.015em` | Paired with inline counts or plain link |
| Row Primary / Title | `15px / 1.35` | `600` | `0` | Customer name, part name, visit title |
| Body / Form Input | `14px / 1.45` (`16px` in inputs `< 768px`) | `400`–`500` | `0` | `16px` mobile input floor prevents zoom |
| Metadata / Sub-row | `13px / 1.4` | `400` | `0` | Locality, purifier model, date, bin code |
| Compact Label / Status / Dock | `12px / 1.25` | `600`–`700` | `0.01em` | Tabular counts, overdue stamps, dock items |

---

## 4. Shape, Elevation & Spacing

- **Single Border Radius**: `--radius: 3px` everywhere (buttons, inputs, modals/sheets, search fields, dock primary button, stamp outlines). Zero `16px`/`9999px`/asymmetric (`5px 16px 16px`) radii.
- **Shadows**: None (`box-shadow: none`) on cards, list rows, header, dock, and buttons. Shadow permitted **only** on elevated modals/sheets/popovers:
  `--shadow-sheet: 0 8px 28px rgba(27, 26, 23, 0.18);`
- **Gradients**: None.
- **Icons**: `lucide-react` at `strokeWidth={1.5}` everywhere. Functional use only (phone call, WhatsApp, navigation, add, log visit, search, clear, check). No tinted icon-square wrappers or decorative concentric rings.

### Spacing Scale (`4px` base)

| Token | Value | Typical Use |
|---|---|---|
| `--space-1` | `4px` | Tight inline icon-to-label gap, stamp padding |
| `--space-2` | `8px` | Row internal vertical rhythm, button gaps |
| `--space-3` | `12px` | Row vertical padding (`12px 0`), compact section gaps |
| `--space-4` | `16px` | Page horizontal gutter (mobile), section spacing |
| `--space-5` | `20px` | Modal/sheet internal padding |
| `--space-6` | `24px` | Major section separation |

---

## 5. Core Component Patterns

### 5.1 Ruled List / Row Pattern
- Lists render directly on `--color-paper` (`#F4EFE6`) as ruled rows—never a card per row, never cards inside cards.
- Container: `border-top: 1px solid var(--color-rule); border-bottom: 1px solid var(--color-rule);`
- Row (`li + li`): `border-top: 1px solid var(--color-rule);`
- Padding: `12px 4px` (mobile) / `12px 8px` (desktop), minimum touch height `48px`.
- Interactive rows highlight with `background: var(--color-paper-alt)` on hover/active.

### 5.2 Button Variants (`min-height: 44px`, `border-radius: 3px`)
1. **Primary (`action-primary`)**: Solid `--color-accent` (`#1D3FBB`) fill, `#FFFFFF` text, `600` weight, no border. Hover: `#152F8F`. Used for the primary task CTA (e.g., `Save visit`, `New customer`, `Log Visit` dock action).
2. **Secondary / Outline (`action`)**: Transparent or `--color-sheet` (`#FAF7F1`) fill, `1px solid var(--color-rule-strong)` (`#8C8374`), `--color-ink` (`#1B1A17`) text. Hover: `--color-paper-alt` (`#EAE2D3`).
3. **Subtle / Text Link (`action-subtle`)**: Transparent background, no border, `--color-accent` (`#1D3FBB`) text (or `--color-ink` for neutral utility icons), underline on hover for navigation links (`Queue →`, `History →`).
4. **Destructive (`action-danger`)**: `--color-sheet` or transparent fill with `1px solid var(--color-stamp-red)` and `--color-stamp-red` text (or solid `--color-stamp-red` with `#FFFFFF` text only inside final delete confirmation dialogs).

### 5.3 Status Labels (No Pill-Dots, No Green/Amber Fills)
- **Overdue**: `--color-stamp-red` (`#B3261E`) bold label (`700`), optional `1px solid #B3261E` stamp border with `3px` radius and `2px 6px` padding (e.g., `OVERDUE · 4d` or `4d overdue`).
- **Due today**: Bold `--color-ink` (`#1B1A17`, `700`), e.g., `Due today`.
- **Done / Completed**: `--color-ink` (`#1B1A17`, `600`) paired with a `Check` (`strokeWidth={1.5}`) mark.
- **Upcoming / Scheduled**: `--color-ink-muted` (`#59544A`, `500`) with date in normal tabular figures (e.g., `14 Dec`).
- **Exceptions (Paused / Unscheduled / Archived)**: `--color-ink-muted` (`#59544A`) plain text label, rendered **only** when the record is an exception—never repeated on healthy rows.

### 5.4 PageHeading, SearchField & EmptyState
- **PageHeading**: Single-line or compact 2-line register header. `h1` (`24–28px`, `700`) + single inline summary line (`--color-ink-muted`, tabular figures: e.g., `2 Dec · 0 due · 0 overdue`). No 10px mono eyebrows.
- **SearchField**: `min-height: 44px`, `--color-sheet` (`#FAF7F1`) fill, `1px solid var(--color-rule-strong)` border, `3px` radius, `16px` input font on mobile, `2px solid var(--color-accent)` focus border/ring.
- **EmptyState**: Plain ruled block (`padding: 16px 0; border-block: 1px solid var(--color-rule)`), **one plain sentence** + **one optional link/button action**. Zero giant `0` stat cards, zero concentric rings, zero empty-icon circles.

### 5.5 Shell: Header & 5-Item Mobile Dock
- **Mobile Header**: Flat `--color-paper` (`#F4EFE6`) with `1px solid var(--color-rule)` bottom border, `--color-ink` text, search toggle, and `More` menu button (`>= 44px`).
- **Mobile Bottom Dock (`MobileNav`)**: 5 equal columns on `--color-paper` (`#F4EFE6`) with `1px solid var(--color-rule)` top border + `env(safe-area-inset-bottom)`. Active destination uses `--color-ink` (`700`) with a `2px solid var(--color-accent)` top indicator bar. Center `Log Visit` is a flat `--color-accent` (`#1D3FBB`) filled button with `#FFFFFF` text (`3px` radius, no pill, no shadow).
- **Desktop Sidebar**: Flat `--color-paper-alt` (`#EAE2D3`) rail with `1px solid var(--color-rule)` right border, `--color-ink` text, flat `--color-accent` `Log Visit` button.

---

## 6. Guardrails & Accessibility Floor

- **Touch Targets**: Minimum `44px × 44px` on all interactive buttons, links (`tel:`, `wa.me`), tabs, and steppers on mobile/coarse pointers.
- **Inputs**: Minimum `16px` font size on `<input>`, `<select>`, `<textarea>` below `768px`.
- **Safe Areas**: Preserve `env(safe-area-inset-top | right | bottom | left)` in header, dock, main scroll padding, and full-screen mobile sheets.
- **Focus & Motion**: `:focus-visible` uses `2px solid var(--color-accent)` with `2px` offset. `@media (prefers-reduced-motion: reduce)` disables all non-essential transitions and animations.
