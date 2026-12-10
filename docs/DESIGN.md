# Design reference

This file describes the look every ValueSkins screen will follow. The only source is the home page: `apps/web/app/(landing)/page.tsx`, `apps/web/components/landing/`, the `.hm` rules and tokens in `apps/web/app/home.css`, and `docs/SPEC.md` section 18 (the "Homepage" and "Deal calculator" bullets).

Status: written from the home page, with the founder's decisions in section 7. Every screen follows it as of Part 8 of the design work. Anything marked **Proposed** has no example on the home page.

`apps/web/app/styles/tokens.css` is the one token source: the `--hm-*` values below, plus the shorter names the components read (`--bg`, `--ink`, `--accent`, `--border-field` and so on), each pointing at a `--hm-*` value. `/dev/components` (non-production builds) shows every shared component in every state, including pink and danger side by side.

These are older looks and are not the reference, even where a comment calls them "the approved look": `apps/web/app/landing.css` (`.v3`, removed in Part 3), the rest of `apps/web/app/styles/`, and `docs/DESIGN_HANDOFF.md`.

## 1. Principles

- A cool off-white ground with ink type. Colour is rare, so it means something.
- Rani pink is the brand and every action. Lime is only the creator's money. Green is only a status.
- One shape rule: anything you press is a pill. Containers are 32px on the outside and 16px on the inside.
- Headlines use a condensed, heavy cut of Bricolage Grotesque. Everything else is the regular cut.
- Light only. Every text pairing meets WCAG AA (4.5:1, or 3:1 for input edges and focus rings).
- Motion is transform and opacity only, and all of it stops under `prefers-reduced-motion`.
- Working screens are calmer than the marketing page: same tokens, type, shapes and colour meanings, but no tilting cards, no marquee bands and no decorative motion.

## 2. Tokens

All values are in `apps/web/app/styles/tokens.css`, the one token source (`apps/web/app/home.css` reads them). Contrast ratios are WCAG relative luminance, computed from the hex values.

### 2.1 Colour

| Token               | Value                     | Role                                                                              |
| ------------------- | ------------------------- | --------------------------------------------------------------------------------- |
| `--hm-bg`           | `#f3f3f0`                 | Page ground                                                                       |
| `--hm-bg-2`         | `#e9e9e4`                 | Band ground, pills, hover ground, bar track                                       |
| `--hm-surface`      | `#fcfcfa`                 | Cards, tiles, ticket, glass base                                                  |
| `--hm-ink`          | `#111114`                 | Text, ink button, dark tile                                                       |
| `--hm-ink-2`        | `#46464c`                 | Body text, the fee segment                                                        |
| `--hm-ink-3`        | `#66666d`                 | Small text, legends                                                               |
| `--hm-line`         | `#d9d9d3`                 | Hairlines and card borders                                                        |
| `--hm-line-strong`  | `#a9a9a2`                 | Rules and decoration: FAQ rules, hatching, disabled edges                         |
| `--hm-line-field`   | `#6f6f68`                 | The edge of an input, a checkbox, an outline pill and the FAQ marker (decision 6) |
| `--hm-accent`       | `#d6195f`                 | Rani pink: fills, actions, focus ring                                             |
| `--hm-accent-hover` | `#bb1452`                 | Hover on an accent fill                                                           |
| `--hm-accent-press` | `#a01046`                 | Pressed accent fill in the app (the home page presses with a scale only)          |
| `--hm-accent-ink`   | `#b0124d`                 | The accent as text on light grounds                                               |
| `--hm-accent-soft`  | `#fbe2eb`                 | Tint: creator tile, picked row, focus halo                                        |
| `--hm-accent-mid`   | `#ef8fb2`                 | The accent on ink grounds (`--accent-on-dark`)                                    |
| `--hm-on-accent`    | `#fcfcfa`                 | Text on the accent                                                                |
| `--hm-ok`           | `#17733e`                 | Status text                                                                       |
| `--hm-ok-soft`      | `#e1f2e7`                 | Status pill ground                                                                |
| `--hm-lime`         | `#c6e043`                 | The creator's 70% payment, the creator total                                      |
| `--hm-lime-soft`    | `#e6f2a6`                 | The creator's 30% payment                                                         |
| `--hm-on-lime`      | `#111114`                 | Text on lime (the ink)                                                            |
| `--hm-lime-edge`    | `#7c9018`                 | The 1px edge of the soft lime swatch only                                         |
| `--hm-glyph`        | `rgb(255 255 255 / 0.16)` | The giant rupee sign on the money tile                                            |

### 2.2 Contrast of the pairings the home page uses

Text pairings (need 4.5:1):

| Text on ground                                  | Ratio                     |
| ----------------------------------------------- | ------------------------- |
| ink on bg / surface                             | 16.95 / 18.35             |
| ink-2 on bg / surface / bg-2 / accent-soft      | 8.43 / 9.12 / 7.69 / 7.67 |
| ink-3 on bg / surface                           | 5.12 / 5.55               |
| ink-3 on bg-2                                   | 4.68 (tight)              |
| ink-3 on accent-soft                            | 4.66 (tight)              |
| on-accent on accent                             | 4.91                      |
| on-accent on accent-hover                       | 6.13                      |
| accent-ink on bg / surface / bg-2 / accent-soft | 6.21 / 6.73 / 5.67 / 5.65 |
| ink on lime / lime-soft                         | 12.70 / 15.81             |
| ok on surface / bg / ok-soft                    | 5.75 / 5.31 / 5.07        |
| bg on ink (ink button, dark tile)               | 16.95                     |
| bg on ink-2 (ink button hover)                  | 8.43                      |

Non-text pairings (need 3:1):

| Edge or icon on ground                                                                       | Ratio       | Result                                                                                  |
| -------------------------------------------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------- |
| accent on bg (focus ring, calculator focus border)                                           | 4.54        | passes                                                                                  |
| accent on surface                                                                            | 4.91        | passes                                                                                  |
| accent on ink (icon in the dark tile)                                                        | 3.74        | passes                                                                                  |
| ink focus ring on the accent block                                                           | 3.74        | passes                                                                                  |
| lime-edge on bg                                                                              | 3.22        | passes                                                                                  |
| line-strong on bg / surface (the old calculator input border, outline pills and menu button) | 2.13 / 2.30 | **below 3:1**, replaced by `--hm-line-field` (4.55 on bg, 4.14 on bg-2), see decision 6 |
| line on bg (hairlines)                                                                       | 1.27        | decorative only                                                                         |
| lime on bg / surface                                                                         | 1.34 / 1.45 | fill only, never an edge                                                                |
| lime-soft on bg                                                                              | 1.07        | needs `--hm-lime-edge`                                                                  |

### 2.2a Pairings checked by the test

`apps/web/test/designTokens.test.ts` reads this table, resolves each token from `apps/web/app/styles/tokens.css` and fails when a pairing is below its minimum. The first column is the text, icon or edge colour, the second the ground it sits on, the third the minimum ratio (4.5 for text, 3 for control edges, focus rings and icons). The app tokens are the names the components use; each points at a `--hm-*` value in section 2.1. `--hm-line-field` (`#6f6f68`) is the control edge of decision 6.

| Colour             | Ground           | Minimum |
| ------------------ | ---------------- | ------- |
| `--ink`            | `--bg`           | 4.5     |
| `--ink`            | `--surface`      | 4.5     |
| `--ink`            | `--sunken`       | 4.5     |
| `--ink-muted`      | `--bg`           | 4.5     |
| `--ink-muted`      | `--surface`      | 4.5     |
| `--ink-muted`      | `--sunken`       | 4.5     |
| `--ink-muted`      | `--accent-soft`  | 4.5     |
| `--ink-muted`      | `--lime`         | 4.5     |
| `--ink-muted`      | `--lime-soft`    | 4.5     |
| `--ink-subtle`     | `--bg`           | 4.5     |
| `--ink-subtle`     | `--surface`      | 4.5     |
| `--ink-subtle`     | `--sunken`       | 4.5     |
| `--ink-subtle`     | `--accent-soft`  | 4.5     |
| `--accent-ink`     | `--bg`           | 4.5     |
| `--accent-ink`     | `--surface`      | 4.5     |
| `--accent-ink`     | `--sunken`       | 4.5     |
| `--accent-ink`     | `--accent-soft`  | 4.5     |
| `--on-accent`      | `--accent`       | 4.5     |
| `--on-accent`      | `--accent-hover` | 4.5     |
| `--on-accent`      | `--accent-press` | 4.5     |
| `--on-accent`      | `--success`      | 4.5     |
| `--on-accent`      | `--danger`       | 4.5     |
| `--on-accent`      | `--danger-hover` | 4.5     |
| `--success`        | `--bg`           | 4.5     |
| `--success`        | `--surface`      | 4.5     |
| `--success`        | `--success-soft` | 4.5     |
| `--danger`         | `--bg`           | 4.5     |
| `--danger`         | `--surface`      | 4.5     |
| `--danger`         | `--sunken`       | 4.5     |
| `--danger`         | `--danger-soft`  | 4.5     |
| `--warning`        | `--bg`           | 4.5     |
| `--warning`        | `--surface`      | 4.5     |
| `--warning`        | `--warning-soft` | 4.5     |
| `--info`           | `--bg`           | 4.5     |
| `--info`           | `--surface`      | 4.5     |
| `--info`           | `--info-soft`    | 4.5     |
| `--lime-ink`       | `--lime`         | 4.5     |
| `--lime-ink`       | `--lime-soft`    | 4.5     |
| `--bg`             | `--ink`          | 4.5     |
| `--on-dark`        | `--dark`         | 4.5     |
| `--on-dark`        | `--dark-raised`  | 4.5     |
| `--on-dark-muted`  | `--dark`         | 4.5     |
| `--accent-on-dark` | `--dark`         | 4.5     |
| `--tone-pink-ink`  | `--tone-pink`    | 4.5     |
| `--tone-grey-ink`  | `--tone-grey`    | 4.5     |
| `--tone-blue-ink`  | `--tone-blue`    | 4.5     |
| `--tone-plum-ink`  | `--tone-plum`    | 4.5     |
| `--tone-ink-ink`   | `--tone-ink`     | 4.5     |
| `--border-field`   | `--bg`           | 3       |
| `--border-field`   | `--surface`      | 3       |
| `--border-field`   | `--sunken`       | 3       |
| `--border-field`   | `--accent-soft`  | 3       |
| `--accent`         | `--bg`           | 3       |
| `--accent`         | `--surface`      | 3       |
| `--accent`         | `--sunken`       | 3       |
| `--accent`         | `--dark`         | 3       |
| `--ink`            | `--accent`       | 3       |
| `--lime-edge`      | `--bg`           | 3       |
| `--danger`         | `--bg`           | 3       |
| `--danger`         | `--surface`      | 3       |

### 2.3 Type

- Body and UI: Bricolage Grotesque (`--font-sans`, from `--font-bricolage`), 17px with a line height of 1.55 and `font-optical-sizing: auto` inside `.hm`.
- Display cut: Bricolage Grotesque with the `opsz` and `wdth` axes, loaded in `components/landing/fonts.ts` and put on the root element by `lib/fonts.ts` as `--font-hm-display`, exposed as `--hm-display`. Weight 800, `font-stretch: 76%`. Use it for headlines and numerals on the marketing page. Condensed numerals use a stretch of 78% to 80%.
- Wordmark: Instrument Serif italic for "Skins" (`.wordmark em` in `apps/web/app/styles/shell.css`), coloured with `--accent`.
- Tabular figures for amounts: `.hm-num`. Weights: regular body, 600 for emphasis (`.hm-strong`), 650 for small headings, 700 for kickers and tags, 800 for the display cut.

| Class                                                  | Size                                     | Line height | Letter spacing | Notes                             |
| ------------------------------------------------------ | ---------------------------------------- | ----------- | -------------- | --------------------------------- |
| `.hm-h1`                                               | `clamp(3.75rem, 1rem + 8.6vw, 10.5rem)`  | 0.88        | -0.012em       | display cut                       |
| `.hm-h2`                                               | `clamp(2.4rem, 1.2rem + 3.6vw, 4.75rem)` | 0.95        | -0.012em       | display cut, `text-wrap: balance` |
| `.hm-cta-title`                                        | `clamp(3.5rem, 0.6rem + 9.6vw, 11.5rem)` | 0.86        | -0.015em       | display cut                       |
| `.hm-rules-list li`                                    | `clamp(2.25rem, 1.2rem + 3.4vw, 4.5rem)` | 1.1         | -0.01em        | display cut, even items outlined  |
| `.hm-how-label`                                        | `clamp(2.5rem, 1.4rem + 2vw, 3.75rem)`   | 0.95        | -0.01em        | display cut                       |
| `.hm-h3`                                               | 21px                                     | 1.2         |                | weight 650                        |
| `.hm-lede`                                             | `clamp(18px, 1rem + 0.4vw, 21px)`        | 1.45        |                | `--hm-ink-2`, at most 34ch        |
| `.hm-ticket-title`, `.hm-mini-title`                   | 20px                                     |             |                | weight 650                        |
| `.hm-kicker`                                           | 15px                                     |             |                | weight 700, `--hm-accent-ink`     |
| `.hm-small`, `.hm-note`, `.hm-reason`, `.hm-calc-help` | 14px                                     |             |                | `--hm-ink-3` for `.hm-small`      |
| `.hm-example`                                          | 12px                                     |             |                | weight 600                        |
| `.hm-tag`                                              | 12px                                     |             |                | weight 700                        |
| `.hm-faq-item summary`                                 | `clamp(18px, 1rem + 0.4vw, 21px)`        |             |                | weight 600                        |
| `.hm-figure-num`                                       | `clamp(22px, 1.2rem + 0.6vw, 28px)`      |             |                | weight 700, shrinks to 12px       |
| `.hm-calc-input` digits                                | 32px to 44px, shrinking to a 16px floor  |             |                | weight 800, stretch 80%           |
| `.hm-sat-amount`                                       | 32px (26px at 480px and under)           |             |                | stretch 80%                       |
| `.hm-tile-figure`                                      | 40px to 56px                             |             |                | stretch 80%                       |

### 2.4 Spacing and layout

- `--hm-wrap` 1320px. `--hm-gutter` `clamp(16px, 4vw, 48px)`. `--hm-section` `clamp(88px, 11vw, 168px)`.
- Hero padding: `clamp(32px, 5vw, 64px)` above, `clamp(56px, 7vw, 104px)` below. Hero grid gap 48px.
- Tile padding: sides `clamp(24px, 4vw, 52px)`, `.hm-tile` `clamp(24px, 3vw, 40px)`, `.hm-costs-card` `clamp(20px, 3vw, 40px)`, `.hm-cta-block` `clamp(32px, 7vw, 104px)`.
- Gaps: bento 16px, sides 20px (24px from 900px).
- Layouts: hero 7fr/5fr from 1024px; sides 7fr/5fr from 900px; how it works 5fr/7fr with a 96px gap from 1024px; costs 4fr/8fr with a 64px gap; FAQ 5fr/7fr with a 96px gap; bento 12 columns from 900px.
- Tap targets: at least 44px for `.hm-btn`, `.hm-links a`, `.hm-text-link`, `.hm-pause`, `.hm-menu-btn`, and the FAQ summary.

### 2.5 Radii

- `--hm-r-xl` 32px: `.hm-side`, `.hm-costs-card`, `.hm-tile`, `.hm-cta-block`, `.hm-panel`.
- `--hm-r` 16px: `.hm-calc-input`, `.hm-figure`, `.hm-sat`, `.hm-applicants li`, `.hm-calc-empty`.
- `--hm-pill` 999px: everything pressable.
- Off the rule today: 24px on the ticket, `.hm-mini`, `.hm-record` and the open mobile menu; 12px on `.hm-nav-mark` and `.hm-record li`; 10px on `.hm-sat-amount`. See decision 7: app screens snap to the rule.

### 2.6 Shadows

- `--hm-shadow`: `0 1px 2px rgb(17 17 20 / 0.06), 0 24px 48px -24px rgb(17 17 20 / 0.28)`. Raised navigation bar, mini cards.
- `--hm-shadow-lg`: `0 2px 6px rgb(17 17 20 / 0.08), 0 40px 80px -32px rgb(17 17 20 / 0.42)`.
- Primary button glow: `0 12px 24px -14px var(--hm-accent)`. Ink button: `0 16px 32px -18px rgb(17 17 20 / 0.7)`.
- Ticket: a pair of `drop-shadow` filters (needed for the notch cut-outs).

### 2.7 Borders

- 1px `--hm-line`: raised navigation bar, `.hm-side-brand`, `.hm-costs-card`, `.hm-tile`, `.hm-rules` top and bottom, footer top.
- 1px `--hm-line-strong`: `.hm-menu-btn`, `.hm-free li`, `.hm-how-steps li` top, `.hm-faq-item` top.
- 1.5px `--hm-line-strong`: `.hm-faq-plus`. 2px `--hm-line-strong`: `.hm-calc-input`.

### 2.8 Motion

Easings: `--hm-ease` is `cubic-bezier(0.16, 1, 0.3, 1)`. `--hm-spring` is `cubic-bezier(0.34, 1.56, 0.64, 1)`.

| What moves                                      | Duration and easing                           | Class                                          |
| ----------------------------------------------- | --------------------------------------------- | ---------------------------------------------- |
| Headline lines rise from a mask                 | 0.95s `--hm-ease`, second line delayed 120ms  | `.hm-line > span`                              |
| Hero lede, actions and ticket fade up 20px      | 0.9s, delays 200, 420, 560ms                  | `.hm-enter`                                    |
| Scroll entrance: opacity and `translateY(28px)` | 0.7s opacity, 0.8s transform, 80ms stagger    | `.hm.js [data-rise]`                           |
| Rules marquee                                   | 52s linear, infinite                          | `.hm-rules-track`                              |
| Close lines slide in                            | scroll-driven `view()` timeline               | `.hm-cta-line`                                 |
| Button press, magnet, tag                       | 0.4s `--hm-spring` transform, 0.2s background | `.hm-btn`                                      |
| Hero depth shift                                | 0.9s `--hm-ease`                              | `.hm-depth-*`, fine pointer only               |
| Bar segments                                    | 0.6s to 0.8s `--hm-ease`                      | `.hm-split-seg`, `.hm-calc-seg`                |
| Figures count up                                | 600ms cubic ease-out                          | `useCountUp` in `components/landing/motion.ts` |
| Navigation glass                                | 0.3s ease                                     | `.hm-nav-in`                                   |
| Menu drop                                       | 0.35s `--hm-ease`                             | `.hm-links.is-open`                            |
| FAQ plus rotation and answer fade               | 0.4s spring, 0.45s `--hm-ease`                | `.hm-faq-plus`, `.hm-faq-item[open] p`         |

Under `prefers-reduced-motion: reduce` every animation and transition is off, the marquee becomes a static wrapped list, entrances never start (`useRiseIn` returns early) and figures jump to their value. Background-colour and shadow transitions are the only non-transform, non-opacity changes.

## 3. Colour meaning rules

| Colour                               | Means                                                                                | Allowed                                                                                                                                                  | Never                                                                              |
| ------------------------------------ | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Rani pink (`--hm-accent`)            | The brand, and every action                                                          | Primary button fill, focus ring, the current step, tag on, FAQ open marker, accent blocks. `--hm-accent-ink` for pink text. `--hm-accent-soft` for tints | As a status, as money, as an error                                                 |
| Lime (`--hm-lime`, `--hm-lime-soft`) | The creator's money only: the 30% and 70% UPI payments and what the creator receives | A fill under `--hm-on-lime` ink text. A bar segment or swatch. The soft swatch may have the `--hm-lime-edge` 1px edge                                    | Text, icon or border on a light ground. The ValueSkins fee. Any status. Decoration |
| Green (`--hm-ok`)                    | A status only (confirmed, applied, done)                                             | Status text on `--hm-ok-soft` or a light ground                                                                                                          | Money, brand, actions, decoration                                                  |
| Ink and greys                        | Text, structure, and the ValueSkins fee segment                                      | Everything else                                                                                                                                          | Never carry meaning on their own                                                   |

`apps/web/test/homeStyles.test.ts` pins the lime rule to a list of 10 selectors. The same discipline applies to the whole app.

## 4. Components as the home page draws them

### 4.1 Buttons (`.hm-btn`, mapped in `components/landing/HomeSignIn.tsx`)

- Base: pill, 44px high, 20px padding, weight 600, 16px, accent fill, `--hm-on-accent` text, glow shadow.
- `hm-btn hm-btn-sm`: the navigation bar sign-in, 14px padding, icon hidden at 420px and under.
- `hm-btn hm-btn-lg`: hero action, 60px high, 30px padding, 18px type.
- `hm-btn hm-btn-lg hm-btn-ink`: the closing action on the accent block. Ink ground, `--hm-bg` text, `--hm-ink-2` on hover.
- States: hover goes to `--hm-accent-hover`. Pressed sets `--press: 0.96`. Disabled shows `cursor: progress`. Focus shows the 3px ring (ink on the accent block). Magnet shift (`useMagnet.ts`, 10px reach, 4px in the navigation bar) on a fine pointer without reduced motion only.
- Other pressables: `.hm-menu-btn` (pill, 1px `--hm-line-strong`, below 960px), `.hm-pause` (underlined text button, 14px), `.hm-skip` (ink pill that drops in on focus).

### 4.2 Links

- `.hm a` inherits colour. `.hm-text-link`: weight 600, underline offset 4px, 44px target.
- `.hm-links a` (navigation): pill, `--hm-ink-2`, hover to `--hm-bg-2` ground and `--hm-ink` text.

### 4.3 Navigation bar (`components/landing/HomeNav.tsx`, `.hm-nav`)

- Sticky at `top: 12px`, z-index 40. `.hm-nav-in` is a 64px pill with a transparent 1px border.
- Glass state, `[data-raised]`: 80% `--hm-surface` mix, `--hm-line` border, `--hm-shadow`, `backdrop-filter: blur(18px) saturate(1.6)`. Falls back to solid surface under `prefers-reduced-transparency`.
- Raised when an `IntersectionObserver` on `.hm-sentinel` leaves view, or when the menu is open.
- Links from 960px. Below that, a Menu button opens `.hm-links.is-open`, a 24px-radius card with 52px rows. Escape closes it.

### 4.4 Cards and tiles

- `.hm-side-brand`: surface card with a 1px line. `.hm-side-creator`: flat `--hm-accent-soft` panel. Both 32px.
- `.hm-tile`: `-money` (accent with a radial highlight and the rupee glyph), `-insta` (accent-soft to surface gradient), `-invoice` (`--hm-bg-2`, no border), `-public` (ink ground, `--hm-bg` text), `-record` (surface). 32px.
- `.hm-mini`, `.hm-record`: 24px, surface, `--hm-shadow`.
- `.hm-panel`, `.hm-cta-block`: accent with radial gradients and a ring texture, 32px.
- Ticket: `.hm-ticket-main`, `.hm-perf`, `.hm-ticket-foot`, tilted -3deg. Marketing only.
- Satellite cards `.hm-sat` (`-creator`, `-upi`, `-record`): 16px. Marketing only.

### 4.5 Amount field (`.hm-calc-input`, `DealCalculator.tsx`)

- 76px high, 2px `--hm-line-strong` border, 16px radius, `--hm-bg` ground, `container-type: inline-size`.
- The rupee sign is an absolutely placed span (`pointer-events: none`, `--hm-ink-3`). The box carries `data-affix`.
- One focus ring: the box draws it with `:focus-within` (accent border plus a `0 0 0 4px var(--hm-accent-soft)` halo). The control inside draws none (rule `.hm [data-affix] :is(input, select, textarea):focus`, pinned by `homeStyles.test.ts`).
- Results: `.hm-calc-bar` 18px high with `translateX` segments (fee ink-2, advance lime-soft, final lime, fee keeps 10px minimum). `.hm-figure` tiles are 16px cards with a 10px swatch; `.hm-figure-total` is lime with ink text. Amounts size to their tile with container query units.

### 4.6 Badges and pills

- `.hm-example`: 12px pill on `--hm-bg-2`. `.hm-tag`: grey, accent with `scale(1.06)` when `[data-on]`.
- `.hm-apply`: accent pill that flips to `--hm-ok-soft` and `--hm-ok` at 1.04 scale.
- `.hm-free li`: outline pill, 1px `--hm-line-strong`. `.hm-how-n-upi`: lime pill.
- `.hm-mono`: 40px monograms. `-brand` is an ink square with a 12px radius. `-creator` is an accent-soft circle.

### 4.7 FAQ (`components/landing/Faq.tsx`, native `<details class="hm-faq-item">`)

- Summary: flex, at least 44px, 22px padding, marker hidden. Top rule 1px `--hm-line-strong`.
- `.hm-faq-plus`: 40px circle drawn with two 14px by 2px bars. Hover turns its border ink. Open rotates it 45deg and fills it accent with `--hm-on-accent`.
- Answer: 17px, `--hm-ink-2`, 60ch, fades in.

### 4.8 Footer

The shared `.site-footer` (`components/shell/SiteChrome.tsx`), restyled under `.hm` (the `.site-footer` rules in `home.css`): `--hm-bg-2` ground, `--hm-ink` text, 1px `--hm-line` top, wordmark and mail link in `--hm-accent-ink`, legal text `--hm-ink-3`, accent focus ring.

### 4.9 Section bands

| Section      | Ground                             |
| ------------ | ---------------------------------- |
| Rules strip  | `--hm-bg`, hairline top and bottom |
| Sides        | `--hm-bg`                          |
| How it works | `--hm-bg-2`, full width            |
| Costs        | `--hm-bg`                          |
| Promises     | `--hm-bg`                          |
| FAQ          | `--hm-bg`                          |
| Close        | accent block                       |
| Footer       | `--hm-bg-2`                        |

### 4.10 Focus and hover

- Focus: `.hm :focus-visible` is a 3px solid `--hm-accent` outline with a 3px offset. Ink inside `.hm-cta`. Accent in the footer.
- Hover: `.hm-btn` and `.hm-btn-ink` background, `.hm-links a` background and colour, `.hm-faq-item summary:hover .hm-faq-plus` border, `.hm-rules-band:hover` pauses the marquee.

## 5. How the look adapts for app screens

All of this uses the home page's tokens. Where the home page has no example it is marked **Proposed**.

### 5.1 General rules for working screens

- Same ground, ink, pink, lime and green meanings as section 3. Same type, with the display cut subject to decision 2.
- No tilt, no marquee, no parallax, no scroll-driven or decorative motion, no radial gradient blocks. Allowed motion: press feedback, menus, modals, toasts, bars filling, a status badge popping on a live change, and rows that arrive by realtime rising in gently. All transform and opacity, all off under reduced motion.
- Pills for anything pressed. Cards 32px for page-level containers and 16px for things inside them. **Proposed:** a card inside a card is always 16px.
- Content first: one accent block per screen at most, and only for the one action that moves the deal.

### 5.2 Dense admin variant (`.admin-frame`, `apps/web/app/styles/shell.css`)

- Ground `--hm-bg`, flat `--hm-surface` cards with a 1px `--hm-line` border and no shadow, 16px radius, and card padding of 16px by 20px. The page title is the regular cut (`.admin-frame h1.t-h1` in `base.css`), never the display cut (decision 2).
- Solid top bar (no glass) with an "Admin" tag in ink, not pink.
- Tables: 14px text, 40px rows, `--hm-line` row rules, tabular figures, monospace identifiers. Wide tables scroll inside their card. On phones rows stack as cards. The creator's money is lime wherever it shows (the deal's Amounts and UPI records, and the advance and final on a dispute's deal card), as it is everywhere else.
- Actions stay pills and stay pink. Pink stays the primary action in admin (decision 10). Secondary actions are ink outline pills, destructive ones the danger red.

### 5.3 Forms (**Proposed**, based on the amount field)

- Label above, 14px help text in `--hm-ink-3` below, error in the danger colour (decision 4) with an icon.
- Text inputs: 56px high, 16px radius, 2px border in `--hm-line-field` (decision 6), `--hm-bg` ground. Focus is the amount field's ring: accent border and a 4px `--hm-accent-soft` halo.
- Inputs with a prefix or suffix use `data-affix` and draw one ring on the box.
- Checkbox, radio and select follow the same border, radius and ring. Date fields keep today's behaviour.
- A choice that decides which form opens (the kind of deal) is a row of surface cards, each one link with a heading and one line, side by side from 768px and stacked on phones.
- A text to read before an action (the Guide for brands) is a folding card that starts open, with its required checkbox directly under it.

### 5.4 Tables and lists (**Proposed**)

- Lists are surface cards, 16px radius, 1px `--hm-line`, 16px to 24px padding, a pill-shaped action at the end of the row. Row hover is `--hm-bg-2`.
- Filter chips and tabs are outline pills with a `--hm-line-field` edge: transparent at rest, ink with `--hm-bg` text when selected.

### 5.5 Empty states (**Proposed**)

- An icon in an accent-soft circle, one 21px heading, one 17px line in `--hm-ink-2`, and at most one pill action. No illustration.

### 5.6 Loading skeletons (**Proposed**)

- Shapes match the content they replace, in `--hm-bg-2` on `--hm-surface`, with the shimmer as a transform of a pale gradient. Static under reduced motion. A failed read shows what did not load and **Try again**, never an empty state.

### 5.7 Modals, toasts and bottom sheets

- Modal: `--hm-surface`, 32px radius, `--hm-shadow-lg`, scrim of ink at about 50%, focus trapped, Escape closes. On phones it becomes a bottom sheet with 32px top corners.
- Toast: `--hm-surface` with a 1px `--hm-line` edge, 32px radius, an icon and words, above the tab bar. Success and information leave after 6 seconds; errors stay until closed. Only a success icon is green.
- Popover (resume card): surface, 16px radius, `--hm-shadow`.

### 5.8 Phone tab bar (**Proposed**)

- Solid `--hm-surface` bar with a 1px `--hm-line` top rule, 64px high, each tab at least 44px. Current tab: `--hm-accent-ink` label and an accent-soft pill behind the icon. Sits above the bottom of the page and below toasts.

### 5.9 Step rail

- The deal steps use ink segments for done, an accent segment for the current step and `--hm-line` for to come. The onboarding steps mark done with an ink check and the current step with an accent ring and `--hm-accent-soft`. On phones the onboarding rail becomes "Step 2 of 4" with a thin bar.

A barter deal's step rail has 6 to 11 steps, so its columns follow the number of steps, on the desktop bar and the phone segment bar.

### 5.9a Barter delivery panels (`apps/web/components/deal`)

They sit in the Next step panel and use the existing form, quote, callout and record styles; there are no new colours.

- Address form: one column, with city, state, PIN code and mobile number in two columns from the tablet width. A grey +91 sits inside the mobile field (`.input.has-code`).
- Ship to: a card with the address and the mobile number in mono, each with a small secondary copy button.
- Courier form: courier name and tracking ID side by side. A problem is reported with the same reason box and counter as a payment that did not arrive.
- One primary button per step; the "not received" choice is secondary.
- Shipments and Returns are record rows with a badge: waiting "On the way", ok "Received" or "Returned", error "Not received" with the reason.
- When an approved deal owes both the money and the return, the two blocks are stacked with an `.t-h3` heading each and a rule between them.

### 5.10 Money display

- Format `₹10,000.00`, `en-IN` grouping, from `Money` and `computeBreakdown`. Tabular figures (`.hm-num`). Paise one shade lighter (`--hm-ink-3`) in large amounts.
- Identifiers, unique transaction references (UTRs) and UPI IDs use the system monospace.
- The ValueSkins fee is ink. The creator's 30% and 70% and "You receive" follow decision 1 (lime fill under ink text, never lime text).

- Barter terms are label and value rows. A retail price is plain ink, because it is not money anyone is paid; money for the creator is the lime fill; no money is the words "No money, barter", never `₹0.00`. The kind is a quiet badge, "Barter: At a location".

### 5.11 Status and deadline badges (**Proposed**)

- Status badge: pill, 12px to 14px, weight 700. Done and confirmed use `--hm-ok` on `--hm-ok-soft`. In progress uses ink on `--hm-bg-2`. Needs action uses `--hm-accent-ink` on `--hm-accent-soft`. Cancelled and error use the danger colour (decision 4).
- Deadline badge: same shape. Overdue uses the danger colour. Today uses accent-soft. Otherwise grey.

### 5.12 Owner page (`/owner`, `apps/web/app/owner/owner.css`)

The dashboard brief in section 5.13 replaces this section tab by tab; where they disagree, 5.13 wins for every screen already rebuilt.

- The home page look (`.hm`) with the dashboard frame of 5.13, on `--hm-*` tokens only. The tab title is the body font (5.13); section headings are `.hm-h3` with a 14px `--hm-ink-3` line under them.
- The date range is a row of outline pills with a `--hm-line-field` edge, ink with `--hm-bg` text when selected (`aria-pressed`), as in section 5.4. Custom adds two labelled date fields and an Apply pill.
- Number cards are flat surface cards, 16px radius, a 1px `--hm-line` edge and no shadow, as in the dense admin variant: a 14px label, a 22px tabular amount and a 14px line saying what it counts. One column on a phone, two from 560 pixels, four from 1000.
- Creators earned is the only lime, through `Money creator="total"`, on its card and in its table column. The ValueSkins fee, GST and budgets are ink (section 3). `owner.css` names no lime colour.
- The revenue chart is plain SVG: ink bars on a surface card, at least 12 bar slots wide so a short range shows narrow bars rather than a block, the month span under it ("Oct 2026 to Dec 2026, oldest on the left"), and every month's revenue as the text alternative. No chart library.
- The month table follows section 5.2: 14px text, 40px rows, `--hm-line` rules, tabular figures, scrolling inside its own box so the page never scrolls sideways at 390 pixels.
- Loading is skeleton cards, empty is one line in `--hm-ink-2` on a surface card, and a failed read is `LoadError` with Try again.
- Razorpay fees and Net to ValueSkins are ink cards like the rest. A Razorpay figure that could not be loaded is the words "Razorpay data could not be loaded" in 14px `--hm-ink-2` (`owner-unavailable`), never ₹0.00, on its card, in its month cell and in its deal cell.
- Settlements sits between Money and Every deal: the app's `dt dt-stack` table (stacked cards below 768 pixels), with the status as a `Badge` (Processed ok, Created wait, Failed error) and the bank reference in mono. Empty and unavailable are one line on a surface card.
- Every deal: the filters (a status `Select`, a search `Input` and a Show hidden deals `Checkbox`) sit in one row that wraps on a phone. The table is the app's `dt dt-stack` inside `dt-wrap` (section 5.2), with a `data-label` on every cell, so below 768 pixels each row becomes a stacked card like the admin tables. Creator amount, advance and final are lime through `Money creator`; every other amount is ink. Previous and Next come from the admin `Pager`.
- A hidden row is greyed out: `--hm-bg-2` ground and `--hm-ink-3` text (`owner-row-hidden`), with Show again in place of Hide from totals.
- Money in progress and Platform health sit between Settlements and Every deal and add no class and no colour: number cards (`owner-card`), the app's `dt dt-stack` tables and `owner-table`. The still-owed amounts are lime through `Money creator="total"`, and a "Not received" amount takes the lime of its stage (`advance` or `final`). Failed payment amounts and everything else are ink. Each group of money in progress is a heading, a 14px `--hm-ink-3` line with its count and amount, and its table; an empty group is the word "None" on a surface card.
- Deal funnel sits above Every deal on the Deals tab and adds `owner-funnel-bar` and `owner-funnel-fill` (an 8px track on `--hm-bg-2` with a `--hm-ink-3` fill, hidden from screen readers). Everything else is `owner-card` number cards and the app's `dt dt-stack` tables.
- Creators and brands sits below Every deal. Its number cards, breakdown tables and lists use the same classes as the Money section, with no new colour: `owner-card`, `owner-table` and the `dt dt-stack` table. A breakdown is a small surface card with a 14px `--hm-ink-2` caption and a two-column table; four across from 1000 pixels, two from 768, one on a phone. The deleted-accounts line is 14px `--hm-ink-3` text under the cards.
- The sign-up chart is the revenue chart's pattern with a pair of bars for each month: creators `--hm-ink`, brands `--hm-ink-3` (`owner-chart-bar-brand`), a text legend under it, and every month as the text alternative. The lists' filters sit in one row that wraps on a phone, and a creator's Total earned and Still owed are lime through `Money creator="total"` while a brand's spend and fees are ink.
- Download CSV is a small secondary `Button` (`owner-download`) beside the table heading (`owner-heading-row`, wrapping on a phone), with "Preparing the file" beside it while it runs and the failure in a `role="alert"` line. It adds no colour.
- Phone rules (390 pixels): row headers (`th scope="row"`) in a stacked table are laid out like the cells (a 96px label column, from `data-label`); every table link (`.idc`, the content link) is at least `--tap` (44px) tall below 768 pixels or on a touch screen; loading placeholders are `role="status"`; the deal page sections are never folded.
- The deal page `/owner/deals/<id>` reuses the deal page sections (`Section`, `PaymentRecord`, the fee list and the history), read only, in a drawer on the Deals tab. Each email is a `details` row that opens to its text.

### 5.13 Owner dashboard

The owner page is a dashboard, not a report. A person opening it must see how the business is doing within five seconds.

**Layout**

- Desktop (1024 pixels and wider):
  - a fixed left sidebar, 232 pixels wide: the ValueSkins wordmark, then the tabs Overview, Money, Deals, Creators, Brands and Health, and Log out at the bottom
  - the content area to its right, with a maximum width of 1200 pixels
- Phone and tablet (under 1024 pixels):
  - the sidebar becomes a top bar with the wordmark and a menu button
  - the menu opens the same tab list
- Every tab has a sticky top bar holding:
  - the tab title (28 pixels, the body font, weight 600: not the giant display font)
  - the date range picker
  - the deal type filter, a segmented control (All, Normal, At a location, Products shipped; the `owner-pill` look) that becomes a select under 640 pixels
  - the comparison text, for example "1 to 6 Dec 2026 compared with 1 to 6 Nov 2026"
- Every tab follows three layers, top to bottom:
  1. a row of at most 5 headline number cards
  2. one or two charts
  3. a table, or a list of things to act on

**Overview tab**

- Headline cards in a grid: one column on a phone, two from 560 pixels, five from 1280 pixels.
- Under them, a row of two parts: the "Revenue and deal value" chart (two thirds) and the "Needs you" panel (one third) from 1024 pixels, stacked with the chart first below that.
- "Needs you" rows are 52 pixels or taller: a 20 pixel icon in `--hm-ink-3`, one sentence, and a View link (at least 44 pixels tall). An empty panel shows the one-line "All clear" tick.
- "Latest deals" is the standard table with 6 columns; the deal type is a small grey pill (`--hm-bg-2`), never lime or accent.

**Money tab**

- Five headline cards: Net revenue, ValueSkins revenue, Razorpay fees, GST collected and Owed to creators (right now, so no change line).
- "Where each rupee went": stacked bars, one a period, creator share in lime, the fee before GST in accent and GST in ink 3. The tooltip lists all three and the total. Product value is never in it.
- "Month by month": the standard table with 7 columns; Razorpay's fees are the small grey line under Net.
- "Settlements" and "Owed to creators" side by side from 1024 pixels (two thirds and one third), stacked below. Owed rows are compact links, 52 pixels tall: stage, deals, and the amount with the lime dot. Nothing owed shows the "All clear" tick.

**Deals tab**

- Five headline cards: Published, Confirmed, Completed, Completion rate, Applications per published deal.
- "Deal funnel": horizontal bars in ink at 80% opacity, one for each stage the API lists, each ending with its count and the share of the stage before. Under it a small table "Time between stages" (median and average) and, only when there are any, one grey line of cancelled deals by stage.
- The deal table: 7 columns (Deal, Brand to creator, Status, Deal value, Creator amount, ValueSkins fee, Created); the short id and the grey type pill sit under the title. The status select, search and Show hidden sit in a row above it.
- The deal drawer groups its facts under small uppercase headings in `--hm-ink-3` (12 pixels, weight 600): People, Money, Dates, Barter (barter deals only), Payments, Content, Disputes, Emails, History. Hide from totals or Show again is a secondary button under the title. "Retail price (information only)" is plain ink text, never a money colour.

**Creators and Brands tabs**

- Five headline cards each. The first (Creators, Brands) is everyone right now, so it has no change line; New in range has the change and a sparkline. Sign-up numbers carry "All deal types" in their information button.
- "Sign-ups": bars in ink at 80% opacity, one a period, with a hidden text table.
- Creators only: four small breakdown cards in a row from 1024 pixels (two a row from 640, stacked below), City, Gender, Age band and Follower band, each with horizontal bars in ink at 80% and the count at the end of each bar. City shows the 8 biggest and groups the rest as Other.
- The people tables have 7 columns. Creators: Creator (username, the name in small grey text), City, Followers, Deals completed, Earned and Still owed (both with the lime dot), Last active. Brands: Brand (username, the billing name in small grey text), Billing state, Deals posted, Deals completed, Total spend, ValueSkins fees, Last active. Only the ranking headers sort (Deals completed and Earned; Total spend), and they rank the whole list through the API. Search and filters sit in a row above, Download CSV beside the heading, and "2 deleted accounts" is one 13 pixel grey line under the table.
- The creator and brand drawers use the deal drawer's groups (Contact, Profile or Billing, Account, Activity, Deals). The person's deals are compact rows, 52 pixels tall: the title with the short id and the grey type pill under it, and the status pill on the right, each a link to the deal drawer.

**Health tab**

- Nothing wrong: one large card with a 28 pixel "All clear" and a tick in `--hm-ok`, then a compact checklist of all ten checks (two columns from 768 pixels), each with a tick and 0 in `--hm-ink-3`. Nothing else.
- Problems: one card for each check with a problem, its title with an information button, its count (30 pixels, weight 600, `--hm-accent-ink`) on the right, and the standard table of its rows. The checks that are fine collapse into one line with a tick, "8 other checks are fine".

**Headline number card**

- A small label (13 pixels, `--hm-ink-3`).
- The value (30 pixels, weight 600, tabular figures).
- The change against the previous period: an arrow and a percentage, in `--hm-ok` when good and `--hm-accent-ink` when bad, or "No earlier data" in `--hm-ink-3`.
- A sparkline (40 pixels high, no axes) of the value over the range.
- No description line. Each definition moves into an information button next to the label, which opens a small tooltip on hover or focus.

**Charts**

- Use Recharts.
- Every chart has: a title, labelled axes with short Indian number formatting (₹2K, ₹1.2L, ₹1.5Cr), light horizontal grid lines in `--hm-line`, a hover tooltip showing exact values, and a legend when there is more than one series.
- Colours, always with the same meaning:
  - ValueSkins money is `--hm-accent`
  - creator money is `--hm-lime`
  - GST is `--hm-ink-3`
  - deal value is `--hm-ink`
- A chart with fewer than 2 data points shows the number in large text instead, with "More history appears as deals come in."

**Tables**

- At most 7 columns at desktop width, with no sideways scrolling at 1024 pixels and wider.
- One line per row: 52 pixels tall, with the main text plus at most one line of small grey text under it.
- Sortable column headers, numbers right-aligned with tabular figures, and 25 rows a page.
- Clicking a row opens a details drawer from the right (480 pixels wide on desktop, full screen on a phone) with everything else about that row. Escape or the close button closes it, and focus returns to the row.
- Lime is used only as the creator colour in charts and as a small dot next to creator amounts. No lime pill backgrounds behind numbers in tables. The dot is 8 pixels and takes its fill from the creator-money class, so `owner.css` never names lime. A barter deal with no money shows "Products only" or "Visit only" in `--hm-ink-3`, with no dot.
- Below 768 pixels a table row becomes a stacked card: each cell on its own line, with its column name before it.

**Quiet when there is nothing to say**

- A group or list with nothing in it is not drawn.
- When everything in a section is fine, it shows one line with a tick, for example "All clear: no disputes, failed payments, failed emails or webhook errors."
- The Health tab shows a red dot with a count in the sidebar only when there is a problem.

**Text**

- Remove every explanation line under cards and section headings. Definitions live in information tooltips.
- Use short headings.
- Show durations under 48 hours in hours (for example "5 h"), and longer ones in days with one decimal (for example "3.5 days").

Status: the rules above in 5.12 describe the page before the dashboard. Steps 2 to 6 of the redesign replace them tab by tab; where they disagree, this section wins for every screen already rebuilt.

## 6. Route map

Current look: `.hm` (the home page look), `.v3` (the older look from `landing.css`, removed in Part 3), or "app" (the app styles in `apps/web/app/styles/`, restyled in Part 2). Every page inherits `app/layout.tsx`, which loads `globals.css` and the five style files.

| Route                                                                          | File under `apps/web/app`                               | Current look                                                                                                              | Shell and main components                                                                                                                                                                                                                                                                                                                                               | Redesign             |
| ------------------------------------------------------------------------------ | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| `/`                                                                            | `(landing)/page.tsx`                                    | `.hm`                                                                                                                     | `components/landing/Landing`, `HomeNav`, `Hero`, `Faq`, `FinalCta`; shared footer from `SiteChrome`                                                                                                                                                                                                                                                                     | Reference, no change |
| `/how-it-works`                                                                | `(landing)/how-it-works/page.tsx`                       | `.hm` public frame; the step pictures are in `app/public.css` (Part 3)                                                    | `components/public/HowItWorksPage`, `landing/HomeNav`, `landing/HomeSignIn`, `landing/screens/Screens`, `SiteFooter`                                                                                                                                                                                                                                                    | Done in Part 3       |
| `/terms`, `/privacy`, `/refunds`                                               | `(public)/{terms,privacy,refunds}/page.tsx`             | `.hm` public frame (Part 3)                                                                                               | `(public)/layout.tsx`, `PublicFrame`, `SiteHeader` (the navigation bar), `SiteFooter`, `content/ContentPage`                                                                                                                                                                                                                                                            | Done in Part 3       |
| `/contact`                                                                     | `(public)/contact/page.tsx`                             | `.hm` public frame (Part 3)                                                                                               | `public/ContactPage`                                                                                                                                                                                                                                                                                                                                                    | Done in Part 3       |
| `/login?error=`                                                                | `(public)/login/page.tsx`                               | `.hm` public frame (Part 3)                                                                                               | `public/SignInError`                                                                                                                                                                                                                                                                                                                                                    | Done in Part 3       |
| `/signin/email`                                                                | `(public)/signin/email/page.tsx`                        | `.hm` public frame (Part 3)                                                                                               | `public/EmailSignIn`                                                                                                                                                                                                                                                                                                                                                    | Done in Part 3       |
| `/verify-email`                                                                | `verify-email/page.tsx`                                 | `.hm` public frame when signed out, the setup bar when signed in (Part 3)                                                 | `onboarding/VerifyEmail`                                                                                                                                                                                                                                                                                                                                                | Done in Part 3       |
| 404, errors                                                                    | `not-found.tsx`, `error.tsx`                            | `.hm` public frame (Part 3)                                                                                               | `PublicFrame`, `status-*` classes                                                                                                                                                                                                                                                                                                                                       | Done in Part 3       |
| Fatal error                                                                    | `global-error.tsx`                                      | inline styles on the new colours (Part 3)                                                                                 | none                                                                                                                                                                                                                                                                                                                                                                    | Done in Part 3       |
| `/home`                                                                        | `home/page.tsx`                                         | redirect and skeleton only                                                                                                | `PageSkeleton`                                                                                                                                                                                                                                                                                                                                                          | Part 2 (skeleton)    |
| `/onboarding`                                                                  | `(setup)/onboarding/page.tsx`                           | `app` styles on the new tokens (Part 4)                                                                                   | `(setup)/layout.tsx`, `SetupTopbar`, `onboarding/OnboardingFlow`, `Stepper`, `forms/*`                                                                                                                                                                                                                                                                                  | Done in Part 4       |
| `/settings`                                                                    | `(app)/settings/page.tsx`                               | `app` styles on the new tokens (Part 4)                                                                                   | `AppShell`, `settings/SettingsPage`, `forms/*`                                                                                                                                                                                                                                                                                                                          | Done in Part 4       |
| `/deals`, `/applications`, `/my-deals` (creator)                               | `(app)/deals`, `applications`, `my-deals`               | `app` styles on the new tokens, creator money in lime (Part 5)                                                            | `AppShell`, `RolePage`, `creator/*`, `DealCard`, `lists/*`                                                                                                                                                                                                                                                                                                              | Done in Part 5       |
| `/campaigns`, `/campaigns/new`, `/campaigns/[id]/edit` (brand)                 | `(app)/campaigns/...`                                   | `app` styles on the new tokens, creator money in lime (Part 5)                                                            | `AppShell`, `RolePage`, `brand/*`, `DealForm`, `DateField`                                                                                                                                                                                                                                                                                                              | Done in Part 5       |
| `/deals/[id]` (both roles)                                                     | `(app)/deals/[id]/page.tsx`                             | `app` styles on the new tokens, creator money in lime (Part 6)                                                            | `AppShell`, `deal/DealPage`, `deal/panels/*`                                                                                                                                                                                                                                                                                                                            | Done in Part 6       |
| `/admin`                                                                       | `(admin)/admin/page.tsx`                                | redirect                                                                                                                  | none                                                                                                                                                                                                                                                                                                                                                                    | none                 |
| `/admin/deals`, `/admin/deals/[id]`, `/admin/disputes`, `/admin/disputes/[id]` | `(admin)/admin/...`                                     | `app` styles, dense admin variant on the new tokens (Part 7)                                                              | `AdminShell`, `Pager`, `admin/*`                                                                                                                                                                                                                                                                                                                                        | Done in Part 7       |
| `/owner/login`, `/owner`                                                       | `owner/login/page.tsx`, `owner/(dashboard)/` (six tabs) | `.hm`, with its own bar: the wordmark and, once logged in, Log out (owner page, SPEC 12a). `noindex`, linked from nowhere | `owner/*` (`OwnerFrame`, `OwnerTabs`, `OwnerRangePicker`, `OwnerKindFilter`, `OwnerOverview`, `OwnerMoneyTab`, `OwnerDealsTab`, `OwnerDealsSection`, `OwnerDealDrawer` at `/owner/deals/<id>`, `OwnerCreatorsTab`, `OwnerBrandsTab`, `OwnerPeopleParts`, `OwnerHealth`, and `owner/ui`), `Money`, `Field`, `Button`, `Callout`, `LoadError`; `owner.css` (section 5.12) | Done (owner step 3)  |
| `/dev/components`                                                              | `dev/components/page.tsx`                               | app                                                                                                                       | `dev/ComponentSheet`                                                                                                                                                                                                                                                                                                                                                    | Part 2               |
| `/dev/login`                                                                   | `dev/login/page.tsx`                                    | `.hm` public frame without the footer (Part 3)                                                                            | `dev/DevLoginForm`, `PublicFrame`                                                                                                                                                                                                                                                                                                                                       | Done in Part 3       |
| `/dev/error`                                                                   | `dev/error/page.tsx`                                    | throws on purpose                                                                                                         | none                                                                                                                                                                                                                                                                                                                                                                    | none                 |

Shared pieces and the part that restyles them: `components/ui/*`, `components/lists/*`, `components/shell/*` and `app/styles/*` in Part 2.

## 7. Decisions

The ten open questions of the first version of this file, answered by the founder. They are settled, and they override anything above that reads differently.

1. **Lime in the app.** Lime may appear in the app (and in the How it works pictures) only on the creator's money: the 30% and 70% amounts, "You receive" and the creator total, on both the brand's and the creator's screens. Always a fill under ink text, never text, an icon or a border. The fee stays ink. Statuses stay green.
2. **Display cut.** App screens use the condensed display cut only for the page title (the one `h1` per page). Section headings, body text and controls stay in the regular Bricolage Grotesque. The admin area does not use the display cut at all.
3. **Saffron.** Every saffron use maps to rani pink: primary action, hover and press, focus ring, current step, accent text and accent tint. Where saffron marked a "key money moment" that is the creator's money, lime is used as in decision 1. Any other money stays ink.
4. **Danger, warning and information.** Today's values stay (danger `#b42318`, warning `#8a5a00`, information `#2f4b7c`, each with its soft tint). Success uses the home page's green (`#17733e` on `#e1f2e7`). Danger must never be confused with rani pink: every danger state also carries an icon and words, and destructive buttons use the danger red, never pink. Every pairing is checked for contrast (section 2.2 and `apps/web/test/designTokens.test.ts`).
5. **Wordmark.** As on the home page: "Value" in the sans, "Skins" in the serif italic, in the pink accent text colour.
6. **Edges.** Inputs, checkboxes, radio buttons and outline pills get a darker edge, `--hm-line-field`, that reaches at least 3:1 against every ground they sit on. The home page's amount field and outline pills use it too. This is the one allowed visual change to the home page, because it fixes an accessibility gap.
7. **Radii.** One rule everywhere: anything you press is a pill; containers (cards, modals, sheets, panels) are 32px; things inside a container are 16px. Inputs follow the home page's amount field. The dense admin variant may use 16px for its cards and tables. The one exception is the 6px mark of a checkbox, which would otherwise become a circle and look like a radio button.
8. **Other colours.** The avatar and monogram tints move to the new palette with their ink at AA. `themeColor` is the page ground `#f3f3f0`. The Razorpay Checkout theme colour is the rani pink accent `#d6195f`.
9. **Public header.** Public pages use the home page's floating navigation bar (glass on scroll, Menu on phones), with the same links to the home page's sections and to `/how-it-works`. Every behaviour of today's public header stays: the Sign in button with its waking and "Try again" states, and the links. Public pages keep the shared footer. This is done in Part 3.
10. **Admin.** Admin keeps pink for its primary actions, so pink means "action" everywhere. Secondary admin actions are outline pills in ink. Destructive ones use the danger red. Admin keeps the plainer, denser layout.

## 8. Conflicts

Where other files disagreed with the home page, or with each other, when this file was written. Items marked **Resolved** were fixed by the design foundation (Part 2); the rest are fixed by the part named.

- **SPEC section 18, opening paragraph.** Says the app uses one system "taken from the home page, the approved look". The tokens it named were saffron in `tokens.css` (now rani pink, **resolved** in Part 2 and described in SPEC section 18). The home page is rani pink and lime with its own tokens.
- **SPEC section 18, "Look" bullet.** Warm ground `#FBF8F4`, saffron `#C2410C`, near-black contrast sections, `#FF7A3D` on dark, radii 14, 18 and 24. The home page has a cool ground `#F3F3F0`, rani pink, no dark sections, and radii 32, 16 and pill.
- **Resolved in Part 3. SPEC section 18, sentence about `landing.css`.** Said the home page's styles are `landing.css` under `.v3`. They are `home.css` under `.hm`, and no page imports `landing.css` any more.
- **Resolved in Part 3. SPEC section 18, "Public pages".** Said How it works uses the home page's look and has a dark band. It used `.v3` saffron; it now uses the `.hm` frame and an accent block.
- **SPEC section 18, focus ring.** The Look bullet says 3px. The Accessibility bullet says 2px. The code uses 3px.
- **Resolved in Part 3. SPEC section 18, header.** `SiteHeader` was the old `.v3` `Nav`. It is now the home page's navigation bar.
- **`docs/DESIGN_HANDOFF.md`.** Marked superseded but describes a third look: vermilion `#D2340C`, cool grey ground, Geist and Geist Mono, 6px radii, no shadows, a 2px focus ring.
- **Resolved. `apps/web/app/styles/tokens.css`, lines 3 to 5.** Says its values come from the home page, the approved look. They are saffron.
- **`apps/web/app/landing.css`.** Its header called the saffron `.v3` look the approved home look. Removed in Part 3.
- **Resolved in Part 3. `apps/web/app/(landing)/layout.tsx`.** Wrapped the home page in `.v3`. It now passes its children through.
- **Resolved in Part 3. `apps/web/app/styles/shell.css`, lines 56 to 64.** Said the public header is the home page's own navigation. It now is; the old wrapper rule is removed.
- **`apps/web/components/landing/`.** `Nav.tsx` and `SignIn.tsx` used `.v3` classes; both are removed in Part 3. `screens/Screens.tsx` now uses `pic-*` classes from `app/public.css`.
- **Resolved. `apps/web/lib/razorpay.ts`, line 90.** Checkout colour `#D2340C`, the old vermilion, matching neither saffron nor rani pink.
- **`apps/web/app/layout.tsx`.** `themeColor` is `#fbf8f4`. The home page paints `#f3f3f0`, so the browser chrome colour differs on `/`.
- **Resolved in Part 3. `apps/web/app/global-error.tsx`.** Hard-coded saffron and warm grounds; now the new colours, still inline.
- **Resolved. Input edge contrast.** `.hm-calc-input`, `.hm-menu-btn` and `.hm-free li` use `--hm-line-strong`, 2.13:1 on `--hm-bg`, below the 3:1 SPEC asks for on input edges.
- **Not verified.** The home page's lighter radial highlights on `.hm-tile-money` and `.hm-cta-block` give about 2.8:1 to 2.9:1 against `--hm-on-accent`. The text sits in the darker part of the block, but this was read from the CSS and not checked in a rendered page.
- **Unused token.** `--hm-accent-mid` is declared and not used by any `.hm` rule.
- **Tests (resolved for `tokens.css`).** `homeStyles.test.ts` checks only `home.css`; `designTokens.test.ts` now checks `tokens.css`. Nothing checks `landing.css` or the documents against it.
