# Turbo Reader design

This file records how Turbo Reader looks and behaves today, taken from the code. New UI must follow it. If the code and this file disagree, fix one of them on purpose; do not let them drift.

Sources of truth: `src/index.css` (tokens, utilities, motion, and the Tailwind v4 `@theme` blocks that map tokens, fonts, radii, shadows, easings and animations), `src/lib/theme.tsx` (modes, accent, density, reading prefs), `src/lib/i18n.ts` (interface language), `src/lib/scale.ts` (interface size), `index.html` (first paint).

## Principles

- **Content first, chrome quiet.** The UI is greyscale. Colour is reserved for the accent (`system`), unread, starred and destructive. Article text is the loudest thing on screen.
- **Small and dense, but legible.** UI text sits between 10.5px and 13.5px. Controls are 28px (`h-7`) or 32px (`h-8`) tall. No large buttons, no hero type outside empty and welcome screens.
- **Hairlines, not boxes.** Panes are separated by one 1px `border-border` line. Surfaces differ by a few percent of lightness, not by shadow, except floating layers.
- **Rows never move on hover.** Hover changes colour only (`.row`, `src/index.css:378`). Lift on hover is kept for cards and the welcome choices.
- **Lean by default.** Background features start off and are switchable (Welcome "All off to start", `src/components/Welcome.tsx:161`). Animations can be turned off entirely.
- **Plain copy.** Labels are short sentences in sentence case. Helper text explains consequences ("Nothing about your feeds is sent."), never sells.

## Colour tokens

All colours are HSL triples on CSS variables, consumed as `hsl(var(--x))` through Tailwind names declared in `@theme inline` (`src/index.css:24`). `inline` makes each utility read the triple where it is used, so the runtime accent and the theme classes apply everywhere. Opacity modifiers (`bg-system/10`, `border-border/60`) work through Tailwind v4's `color-mix()`.

Six palettes exist. `:root` is light, `.paper` and `.linen` override light on top of it, `.dark` replaces it, and `.nord` and `.vampire` override dark on top of it (the provider sets `dark` with them, so `dark:` variants and the dark accents apply). Each palette is a class on `<html>` (`PALETTES`, `src/lib/theme.tsx`), and `index.html` paints its background for the first frame. Paper and Linen inherit `--destructive`, `--unread`, `--starred`, `--system` and density from `:root`; Nord and Vampire inherit `--unread` and `--system` from `.dark`.

| Token | Light (`:root`) | Paper (`.paper`) | Dark (`.dark`) | Use |
|---|---|---|---|---|
| `background` | `0 0% 98.4%` | `40 33% 93.5%` | `0 0% 5.1%` | App and pane background |
| `foreground` | `0 0% 9%` | `30 18% 17%` | `0 0% 93%` | Primary text, titles, unread headlines |
| `card` | `0 0% 100%` | `42 38% 96.5%` | `0 0% 7.3%` | Card grid tiles, welcome choices, home search |
| `popover` | `0 0% 100%` | `42 40% 97%` | `0 0% 8.6%` | Dialogs, menus, settings panel, toasts |
| `elevated` | `0 0% 94.5%` | `38 26% 87.5%` | `0 0% 12%` | Selected row, active segment, scrollbar thumb, switch track off |
| `primary` | `0 0% 9%` | `30 18% 17%` | `0 0% 93%` | Confirm button fill only (Prompt) |
| `primary-foreground` | `0 0% 98%` | `42 40% 97%` | `0 0% 6%` | Text on primary |
| `secondary` | `0 0% 95%` | `38 28% 89.5%` | `0 0% 11%` | Hover fill, input fill, code blocks |
| `muted` | `0 0% 95%` | `38 28% 89.5%` | `0 0% 11%` | Same value as secondary; rarely used directly |
| `muted-foreground` | `0 0% 40%` | `30 12% 36%` | `0 0% 58%` | Secondary text, idle icons, read headlines |
| `subtle` | `0 0% 58%` | `32 9% 50%` | `0 0% 40%` | Tertiary text: meta lines, section labels, helper text, placeholders |
| `accent` | `0 0% 95.5%` | `38 28% 90%` | `0 0% 10.5%` | Neutral hover for title bar window buttons. Not the accent colour |
| `destructive` | `345 82% 42%` | (light) | `347 77% 58%` | Rose red. Errors, delete, destructive confirm and destructive buttons |
| `destructive-foreground` | `0 0% 98%` | (light) | `0 0% 98%` | Text on destructive |
| `border` | `0 0% 90%` | `37 22% 82%` | `0 0% 12.5%` | Every hairline. Applied globally via `* { @apply border-border }` |
| `input` | `0 0% 88%` | `37 20% 78%` | `0 0% 15%` | Input borders, unchecked checkbox, scrollbar hover |
| `ring` | `0 0% 45%` | `30 10% 42%` | `0 0% 55%` | Overwritten at runtime by the accent (see below) |
| `unread` | `215 78% 50%` | (light) | `215 90% 68%` | Overwritten at runtime by the accent |
| `starred` | `38 92% 44%` | (light) | `38 92% 60%` | Star icon fill (`fill-starred text-starred`). Not tied to accent |
| `system` | `215 78% 50%` | (light) | `215 90% 68%` | The accent. Overwritten at runtime |

The three newer palettes, on the same tokens (light rows for Linen, dark rows for Nord and Vampire; a blank cell inherits):

| Token | Linen (`.linen`) | Nord (`.nord`) | Vampire (`.vampire`) |
|---|---|---|---|
| `background` | `45 14% 94.5%` | `220 16% 22%` | `270 22% 8%` |
| `foreground` | `220 9% 16%` | `218 27% 92%` | `280 20% 92%` |
| `card` | `45 20% 97.5%` | `220 16% 24.5%` | `272 22% 10.5%` |
| `popover` | `45 22% 98%` | `221 16% 26%` | `272 22% 12%` |
| `elevated` | `43 10% 88.5%` | `220 16% 30.5%` | `274 20% 16.5%` |
| `primary` / `primary-foreground` | `220 9% 16%` / `45 22% 98%` | `218 27% 92%` / `220 16% 20%` | `280 20% 92%` / `270 22% 8%` |
| `secondary`, `muted` | `44 12% 90.5%` | `221 16% 27.5%` | `273 20% 14.5%` |
| `muted-foreground` | `220 6% 38%` | `219 18% 72%` | `275 12% 66%` |
| `subtle` | `40 5% 52%` | `219 12% 56%` | `275 9% 47%` |
| `accent` | `44 12% 91%` | `221 16% 27%` | `273 20% 13.5%` |
| `destructive` | | `354 48% 62%` | `352 85% 62%` |
| `border` | `42 10% 84%` | `220 16% 29%` | `273 18% 17%` |
| `input` | `42 9% 79%` | `220 16% 33%` | `273 17% 21%` |
| `ring` | `220 6% 42%` | `193 43% 67%` | `280 40% 70%` |
| `starred` | | `40 71% 73%` | `45 90% 62%` |

Linen is the crisp light page (cool slate ink on a pale grey-beige), against Paper's warm one. Nord follows the Nord colour scheme's Polar Night and Snow Storm. Vampire is near-black with a purple cast.

Other root variables: `--radius: 0.625rem`, density variables (see Spacing), reading variables (`--reader-font`, `--reader-size`, `--reader-width`), and easings `--ease-out: cubic-bezier(0.16, 1, 0.3, 1)`, `--ease-in: cubic-bezier(0.7, 0, 0.84, 0)`, `--ease-in-out: cubic-bezier(0.65, 0, 0.35, 1)` (`@theme`, `src/index.css:68`; they replace Tailwind's own `ease-out`, `ease-in` and `ease-in-out`, so the utilities and `var(--ease-out)` are the same curve).

Text selection is `hsl(var(--foreground) / 0.18)` (`src/index.css:346`).

Shadows (`@theme`, `src/index.css:72`): `shadow-float` for anything that floats above panes (dialogs, menus, settings panel, toasts, the reader note), a fixed black-alpha value, the same in every theme; `shadow-card` for card tiles at rest, the same geometry drawn in the `card` colour, so a tile at rest shows almost no shadow and lifts into `shadow-float` on hover. (Under Tailwind v3 the name `shadow-card` also matched the `card` colour and recoloured the shadow; the v4 theme keeps that look on purpose.)

## Accent

The accent token is `--system`. Use it as `text-system`, `bg-system`, `border-system`, `border-system/50`, `bg-system/10`.

- Presets live in `ACCENTS` (`src/lib/theme.tsx:7`): blue (default), violet, teal, green, amber, rose, mono. Each has a `light` and a `dark` HSL triple. Paper and Linen use the light one, Nord and Vampire the dark one.
- Custom accent: any hex. `accentHsl()` (`src/lib/theme.tsx:57`) keeps hue and saturation and clamps lightness to 28 to 52% on light and 55 to 82% on dark so it stays readable.
- `ThemeProvider` writes the result to `--system`, `--unread` and `--ring` on `<html>` (`src/lib/theme.tsx:183`). So unread dots and focus rings always match the accent, and the CSS values for those three are only the pre-mount defaults.
- Where the accent appears: active row indicator bar, unread dot, focused input border, on switch, selected radio card border, checked checkbox, links in articles, the update pill, success icons, the first chevron of the logo (`TurboMark`, `src/components/TitleBar.tsx:182`).
- The accent is a signal, never a large fill. The biggest accent fill is the 36x20 switch track. Buttons that need emphasis use `border-system bg-elevated`, not a solid accent background.

## Typography

**UI face.** `font-sans` is Geist Variable with system and colour emoji fallbacks; `font-mono` is Geist Mono Variable (`@theme`, `src/index.css:59`). Body sets `font-feature-settings: "rlig" 1, "calt" 1, "ss01" 1`, antialiased, `user-select: none` except inputs (`src/index.css:313`).

**UI scale actually in use** (arbitrary px sizes, not Tailwind's `text-sm` and friends):

| Size | Role | Example |
|---|---|---|
| `text-[10.5px]` | Key hints, mono metadata, font notes, `kbd` | `Menu.tsx:149`, `Shortcuts.tsx:108` |
| `text-[11px] font-medium uppercase tracking-wider text-subtle` | Section labels | `SettingsPanel.tsx:58`, `Sidebar.tsx:154` |
| `text-[11px]` | Meta lines (source, time), helper text, counts | `ArticleList.tsx:120` |
| `text-[11.5px]` | Row detail text, reader note, errors in settings | `BackgroundPrefs.tsx:163` |
| `text-[12px]` | Default control and body text: buttons, inputs, field labels, snippets | `SettingsPanel.tsx:134` |
| `text-[12.5px]` | Row titles in settings, menu items, dialog inputs | `BackgroundPrefs.tsx:160`, `Menu.tsx:140` |
| `text-[13px]` | Sidebar rows, list headlines, app name | `Sidebar.tsx:59`, `ArticleList.tsx:157` |
| `text-[13.5px] font-semibold tracking-tight` | Dialog titles | `Prompt.tsx:101` |
| `text-[14px] font-semibold tracking-tight` | Panel titles (Settings, Shortcuts) | `SettingsPanel.tsx:370` |
| `text-[1.45rem]` or `text-[1.6rem]`, `font-semibold leading-tight tracking-tight` | Page titles: Home, Welcome, article title | `Home.tsx:263`, `Reader.tsx:354` |

Weights: 400 for body, `font-medium` for labels and unread headlines, `font-semibold` for titles. Headings get `tracking-tight`. Read headlines drop to `font-normal text-muted-foreground`.

**Other scripts.** Geist covers Latin, Greek and Cyrillic. In the interface languages that need more (Bangla, Hindi, Arabic, Urdu, Chinese, Japanese) the chrome falls back to the system UI font through the `font-sans` stack. `<html lang>` is set to the interface language, so CJK picks Japanese or Chinese glyphs. No web fonts are added for them.

Numbers that change or line up (counts, times, versions, sizes) get `.tabular` (`src/index.css:373`).

**Reading.** Article bodies use `.prose-feed` (`src/index.css:402`): `var(--reader-font)`, `var(--reader-size)`, `leading-[1.7]`, `text-foreground/90`, links `text-system` with `decoration-system/40`. The article title is in `var(--reader-font)` as well (`font-(family-name:--reader-font)`), at its own `text-[1.6rem]`, so the chosen font covers the whole article. The column is `max-width: var(--reader-width)` with `px-7 py-8` (`Reader.tsx:350`).

- Fonts (`READER_FONTS`, `src/lib/theme.tsx:87`): Geist (default), Libron, Literata, Source Serif 4, Merriweather, Atkinson Hyperlegible Next, System serif (Georgia), Geist Mono. All bundled OFL fonts, Latin only, declared in `src/reading-fonts.css`.
- Sizes (rem): `0.86, 0.94 (default), 1.02, 1.12, 1.24`.
- Line widths: narrow `58ch`, normal `68ch` (default), wide `84ch`.
- Installed fonts (issue #10): `font: "system"` with `systemFont`, a family name from the `system_fonts` command (`src-tauri/src/fonts.rs`), stacked by `systemStack()` with the sans fallbacks. Nothing is bundled. Picked from the **Installed font list** below.
- Direction: ltr or rtl.
- Per feed (issue #8): a feed can override any of the above (`theme.feeds`, stored as `turbo-feed-reading`). The Reader sets the overrides as inline `--reader-*` variables and `dir` on its `<article>`; `<html>` keeps the global values. The switch is the Reader menu's "Typography applies to: All feeds / This feed", and Settings > Reading lists the feeds that have their own settings, each with Reset. Reset appearance clears them too.

Reading prefs affect the article only. The UI chrome is scaled separately.

## Spacing and layout

- Window: custom title bar `h-10` (`TitleBar.tsx:67`), then three panes: sidebar `w-[260px]` (`Sidebar.tsx:120`), article list `w-[380px]` (`ArticleList.tsx:39`), reader `flex-1`. Panes are separated by `border-r border-border`.
- The sidebar collapses by animating width to 0 with `-translate-x-3 opacity-0` over 280ms (`App.tsx:618`).
- Pane headers: `border-b border-border px-3 py-2` (reader), `px-2 py-2` (list).
- Page content (Home, Welcome): centred column, `max-w-[1180px] px-6 pt-7` for Home, `max-w-[640px] px-6 pt-14` for Welcome.
- Side panel (Settings): `w-[380px]`, sections `px-5 py-5` with `border-t` between them.
- Dialogs: `max-w-[380px]` (Prompt, Add feed), `max-w-[620px]` (Shortcuts); body `px-5 pt-4 pb-4`, footer `border-t px-4 py-3`.
- Gaps: `gap-0.5` between icon buttons, `gap-1.5` between paired buttons and grid choices, `gap-2` icon to label, `gap-4` between a settings row's text and its control.
- Field rhythm: label `mb-2`, fields `mt-4`, helper text `mt-1.5`.

**Interface size** (`src/lib/scale.ts`): webview zoom 0.9, 1 (default), 1.15, 1.3, stepped with Ctrl/Cmd `+`, `-`, `0`. Never build a separate font-size setting for chrome.

**Density** (`DENSITIES` in `src/lib/theme.tsx`; `:root[data-density="…"]` in `src/index.css`). Four levels from the most room to the least; Comfortable is the default and has no block of its own (it is `:root`).

| Variable | Spacious | Comfortable | Compact | Dense |
|---|---|---|---|---|
| `--row-h` | 2.25rem | 2rem | 1.75rem | 1.5rem |
| `--card-min` | 300px | 255px | 215px | 190px |
| `--card-gap` | 1.25rem | 1rem | 0.625rem | 0.5rem |
| `--card-pad` | 1.5rem | 1.25rem | 0.75rem | 0.5rem |
| `--card-inset` | 1rem | 0.875rem | 0.625rem | 0.5rem |

Beyond the variables: Spacious pads `.list-row` to 0.875rem top and bottom, shows three lines of `.snippet` and grows `.thumb` to 4.5rem. Compact hides `.snippet`, shrinks `.thumb` to 2.5rem, and sets list `article h3` to 12.5px. Dense hides `.snippet` and `.thumb`, pads `.list-row` to 0.375rem and cuts `article h3` to one 12.5px line. New list surfaces must size from these variables (`h-(--row-h)`, `gap-(--card-gap)`; Tailwind v4's shorthand for `h-[var(--row-h)]`), carry `.list-row` on each row, and mark their secondary prose `.snippet` and thumbnails `.thumb`.

## Shape and borders

- Radii from `--radius` (10px): `rounded-sm` 6px, `rounded-md` 8px, `rounded-lg` 10px, `rounded-xl` 14px.
- `rounded-md`: inputs, small swatches, segmented items, thumbnails, `kbd`.
- `rounded-lg`: `.row` (every hoverable row and icon button), segmented track, dialog inputs.
- `rounded-xl`: dialogs, menus, toasts, cards, the Home search field.
- `rounded-full`: switches, pills (update, counts), dots, the reader note.
- Borders are always 1px `border-border` (or `border-input` on form fields). Lists use `border-border/60` between items. Selected choices swap to `border-system`. Swatches use `border-2`.
- Modal scrims: `bg-black/50` for centred dialogs, `bg-black/40` for the settings side panel.

## Iconography

- Library: `lucide-react` only, default stroke width.
- Sizes: 13 in buttons with text, menu items and section actions; 14 in toolbar icon buttons, sidebar rows and status lines; 15 for the reader back and more buttons and the welcome choices; 12 for meta-line icons (star, hide, feed icon); 10 to 11 for pins and the toast close.
- Icons inherit colour. Tint only for meaning: `text-system` (active, success), `text-destructive` (error), `fill-starred text-starred` (starred).
- Spinners: `Loader2` or `RefreshCw` with `animate-spin`.

## Motion

- Animate transform, opacity and colour. The one height animation uses `.collapse-grid` (`grid-template-rows`, `src/index.css:390`); do not animate `height`.
- Entrances use `--ease-out`; exits use `--ease-in`, run faster, and end with `forwards`.
- Each `animate-*` class below is an `--animate-*` theme variable with its `@keyframes`, in the `@theme` block of `src/index.css`. A new animation goes there too; a plain `.animate-x` class would sit outside Tailwind's layers and beat every utility.

| Class | Duration | Use |
|---|---|---|
| `animate-rise` | 260ms | Content appearing: panes, notes, errors, empty states. Stagger with `animationDelay` 40 to 120ms |
| `animate-card` | 300ms | First 18 cards, delay `min(i, 12) * 18ms` (`CardGrid.tsx:71`) |
| `animate-menu` / `animate-menu-out` | 140 / 110ms | Dropdowns and context menus |
| `animate-pop` / `animate-pop-out` | 220 / 150ms | Centred dialogs |
| `animate-fade` / `animate-fade-out` | 160 / 150ms, linear | Scrims |
| `animate-slide-in` / `animate-slide-out` | 220 / 180ms | Settings side panel |

- Transitions: `duration-150` for colour, `duration-200 ease-out` for transforms and toggles, `duration-100` for menu item hover.
- Press feedback: `active:scale-[0.96]` (segments), `0.97` (dialog buttons), `0.94` (swatches).
- Hover lift: cards `hover:translate-y-[-3px] hover:shadow-float`; welcome choices `translate-y-[-2px]`. Tailwind v4 moves elements with the `translate` and `scale` properties, not `transform`, so a transition list names them: `transition-[translate,box-shadow]`, `transition-[background-color,scale]`.
- Exits are driven by `useDismissible(onClose, ms)` (`src/lib/presence.ts`), which keeps the element mounted for the exit animation.
- **Animations off:** `:root[data-motion="none"]` cuts every animation and transition to 1ms (`src/index.css:488`). `prefers-reduced-motion` caps them at 150ms. State must still land correctly at 1ms.

## Components

Reuse these class strings. Line numbers point at the reference implementation.

**Icon button** (`Reader.tsx:393`, ToolButton). `row grid h-7 w-7 place-items-center text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-35 disabled:hover:bg-transparent`. Always `type="button"`, `title`, and `aria-label` when icon-only. Toggled on: `bg-elevated text-system` (`ArticleList.tsx:67`), or `bg-secondary text-foreground` for an open trigger (`Reader.tsx:216`). Smaller variant in section headers: `h-6 w-6 text-subtle` (`Sidebar.tsx:160`).

**Set-up icon button** (`TranslateButton.tsx`). For a toolbar feature that is off: the icon button at `opacity-35`, full on keyboard focus. Unlike a disabled one it can be clicked, and opens the setting that turns the feature on; its label says so.

**Secondary button** (`SettingsPanel.tsx:622`). `row flex h-9 items-center justify-center gap-2 border border-border text-[12px] text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-50`, icon size 13.

**Emphasised button** (`SettingsPanel.tsx:709`, `Welcome.tsx:147`). `row flex h-9 items-center gap-2 border border-system bg-elevated px-4 text-[12.5px] font-medium text-foreground hover:bg-secondary disabled:border-border disabled:opacity-50`.

**Dialog buttons** (`Prompt.tsx:136`, `Prompt.tsx:144`). Cancel: `row h-8 px-3 text-[12px] text-muted-foreground hover:bg-secondary hover:text-foreground`. Confirm: `row h-8 px-3 text-[12px] font-medium active:scale-[0.97] bg-primary text-primary-foreground hover:bg-primary/90`, or `bg-destructive text-destructive-foreground` when destructive. This is the only place solid fills are used.

**Destructive outline button** (`StorageSettings.tsx`, `Action` with `tone="destructive"`). For an in-pane action that deletes something or cannot be undone, before its confirmation dialog: `row h-8 border px-3 text-[12px] font-medium border-destructive/40 text-destructive hover:border-destructive/70 hover:bg-destructive/10`. Never solid; the solid fill stays for the confirm button in the dialog.

**Text input** (`Prompt.tsx:120`, `AddFeedDialog.tsx:149`). `h-9 w-full rounded-lg border border-input bg-secondary px-2.5 text-[12.5px] outline-hidden transition-colors duration-150 ease-out placeholder:text-subtle focus:border-system`. Compact search: `h-7 rounded-md border-transparent bg-secondary pl-7 text-[12px]` with a 13px `Search` icon at `left-2` (`ArticleList.tsx:60`). URLs, hex codes and ports use `font-mono`. Invalid state: `border-destructive` (`SettingsPanel.tsx:119`).

**Section and field** (`SettingsPanel.tsx`). Section: `border-t border-border py-5 first:border-t-0 first:pt-0`; the uppercase 11px label only when a tab holds more than one section, since the tab name is already the heading. Field: `mt-4 first:mt-0`, label `mb-2 text-[12px] text-muted-foreground`. Helper text below: `mt-1.5 text-[11px] leading-relaxed text-subtle`.

**Setting row with control** (`BackgroundPrefs.tsx:156`). `flex items-start justify-between gap-4`; title `text-[12.5px] font-medium text-foreground` with an `id`; detail `mt-0.5 text-[11.5px] leading-relaxed text-subtle`; control on the right, labelled by the title id.

**Switch** (`BackgroundPrefs.tsx:170`). `role="switch"`, `aria-checked`, `aria-labelledby`. Track `relative mt-0.5 h-5 w-9 rounded-full border transition-colors duration-200 ease-out`, on `border-system bg-system`, off `border-border bg-elevated`. Knob `h-3.5 w-3.5 rounded-full`, on `translate-x-4 bg-background`, off `bg-muted-foreground`.

**Segmented control** (`SettingsPanel.tsx:141`). Track `role="radiogroup"`, `grid gap-0.5 rounded-lg border border-border bg-background p-[3px]`, equal columns. Item `role="radio"` with `aria-checked`, `flex h-8 items-center justify-center gap-1.5 rounded-md px-2 text-[12px] font-medium`; selected `bg-elevated text-foreground`, idle `text-subtle hover:text-muted-foreground`; `focus-visible:ring-2 focus-visible:ring-ring/50`. Use it for every either/or setting. Inline compact variant beside a row: `p-[2px]`, items `h-7 text-[11.5px]` (`BackgroundPrefs.tsx:117`).

**Radio cards** (`SettingsPanel.tsx:489`). `role="radiogroup"` grid `grid-cols-2 gap-1.5`; each `row flex border px-2.5 py-2 text-left`, selected `border-system bg-elevated text-foreground`, idle `border-border text-muted-foreground hover:bg-secondary`. Title 12px medium, note `text-[10.5px] text-subtle`.

**Theme gallery** (`ThemePicker.tsx`). The one theme chooser, in Welcome and Settings > Appearance. A `role="radiogroup"` in three rows: System on its own (it is both), then **Light themes** (Light, Paper, Linen) and **Dark themes** (Dark, Nord, Vampire), each a `role="group"` under a section label (`text-[11px] font-medium uppercase tracking-wider text-subtle`, `mb-1.5`). Rows are `grid grid-cols-3 gap-2` (`gap-3` in Welcome), `gap-3` apart (`gap-4` in Welcome); a new theme goes in the row its `dark` flag puts it in. The cards are radio cards (`row flex flex-col gap-2 border p-1.5`, selected `border-system bg-elevated`, idle `border-border hover:bg-secondary`). Each card holds a small window (`h-14`, `h-16` in Welcome, `rounded-[6px] border`) drawn in its own palette: the palette classes (`light-preview`, `dark`, `paper`, `nord` …) on the preview element scope the tokens, and an inline `--system` keeps the reader's accent. System is half light, half dark. Under it the name (12px medium) and one note (10.5px subtle).

**Accent dots** (`SettingsPanel.tsx`, Appearance). A setting line with the label left and a row of `h-6 w-6 rounded-full` radio swatches right, `gap-2`; selected `border-2 border-popover` plus a 2px `foreground` ring drawn as a box-shadow. The custom colour is the last dot (the conic exception below), and opens the hex field under the row.

**Density control** (`SettingsPanel.tsx`, Appearance). The segmented control with four items, each a `DensityGlyph` (three 1.5px lines whose gap shrinks 5, 4, 3, 1.5px from Spacious to Dense) beside the level's name. The field label carries the current level ("Density · Comfortable"), and one helper line under it says what the level does.

**Select dropdown** (`SettingsPanel.tsx`, `LanguagePicker`). For a choice of more than four options; four or fewer use a segmented control. A `Menu` whose trigger is `row flex h-8 w-40 sm:w-[200px] items-center justify-between border border-border bg-background px-2.5 text-[12.5px]` with a 14px `ChevronDown` in `text-subtle`, `bg-secondary` while open; the options are `MenuItem`s with `checked`. Each language is written in its own name with `lang` set. The Language row is the first thing in Appearance, so someone who can't read the current language finds it at once.

**Menu placement** (`Menu.tsx`). Every dropdown's panel is portalled to `<body>` with `fixed` coordinates taken from its trigger, so no scrolling or `overflow-hidden` container (Settings, a dialog) can cut it off. It opens below the trigger, or above when it fits better there; its `max-height` stops 8px short of the window on that side and it scrolls inside itself; it is clamped 8px inside the window's left and right edges, and narrows on a window narrower than its width. Scrolling the page under it closes it, as a native select does.

**Checkbox cards** (`Welcome.tsx:113`). Same card shape with `role="checkbox"`; the box is `h-4 w-4 rounded-[4px] border`, checked `border-system bg-system text-background` with `Check size={11} strokeWidth={3}`.

**Sidebar row** (`Sidebar.tsx:28`). `row relative flex w-full items-center gap-2 pr-2 text-[13px] h-(--row-h)`; active `bg-elevated font-medium text-foreground` plus a 3px `bg-system` bar that grows from `h-0` to `h-4`; idle `text-muted-foreground hover:bg-secondary hover:text-foreground`. Counts: `tabular text-[11px] text-subtle`, capped at `999+`. A row action, such as retry on a failing feed, is a sibling button laid over the right edge (`row absolute right-1.5 h-6 w-6 bg-secondary`), shown on `group-hover` and focus, never a button inside the row button (`Sidebar.tsx`, `Retryable`).

**Article list item** (`ArticleList.tsx:130`). `border-b border-border/60 px-3 py-2.5`; active `bg-elevated` plus a 2px `bg-system` left bar; hover `bg-secondary/70`; read `opacity-[0.78]`. Meta line 11px subtle with `·` separators; unread dot `h-1.5 w-1.5 rounded-full bg-system`; secondary actions `opacity-0 group-hover:opacity-70`. Each row carries `.list-row` (`content-visibility: auto`), so rows off screen skip layout; anything drawn inside a row must stay inside its box.

**Card** (`CardGrid.tsx:70`). `rounded-xl border border-border bg-card shadow-card`, 16:10 cover, hover lift to `shadow-float`, read `opacity-[0.72]`. On home, an article opened from there stays where it was, dimmed, until the app restarts. Each card carries `.card-tile` (`content-visibility: auto`), the same off-screen saving as list rows.

**Menu** (`Menu.tsx:104`). Panel `rounded-xl border border-border bg-popover p-1 shadow-float` with `animate-menu`; items `flex h-8 items-center gap-2.5 rounded-lg px-2 text-[12.5px] text-muted-foreground hover:bg-secondary hover:text-foreground`, icon in a `w-4` slot, shortcut hint `tabular text-[10.5px] text-subtle`; separator `my-1 h-px bg-border`. An on/off item (`checked`) is a `menuitemcheckbox` with `aria-checked` and, while on, a 12px `Check` in `text-system` at the end of the row. A label inside a menu uses the uppercase 11px style (`ArticleList.tsx:221`). Context menus share the panel classes (`ContextMenu.tsx:106`).

**Dialog** (`Prompt.tsx:78`). Scrim `absolute inset-0 grid place-items-center bg-black/50 p-6` with fade; panel `role="dialog" aria-modal="true" aria-labelledby`, `w-full max-w-[380px] overflow-hidden rounded-xl border border-border bg-popover shadow-float` with pop. Escape and scrim click dismiss. The confirm button gets focus.

**Tabbed modal** (`SettingsPanel.tsx`). For settings and anything else with several sections. Centred on the dialog scrim, `h-[min(680px,100%)] w-[min(880px,100%)] rounded-xl border border-border bg-popover shadow-float`, `animate-pop`. A 200px left rail (`border-r bg-background/40 p-2`) holds the title and a vertical `role="tablist"`: each tab `row flex h-8 items-center gap-2.5 px-2.5 text-[12.5px]`, a 14px icon in `text-subtle` (`text-system` when selected), selected `bg-elevated font-medium text-foreground`. Up and Down move between tabs. The right side has a 52px header (`border-b px-6`, the tab name as a 14px semibold heading, actions and close on the right) over a scrolling `px-6 py-5` body. Only the selected tab renders. The tab last used is reopened.

**Reader panel** (`HomeReader.tsx`). An article opened from home, over it: the Reader in a full-height panel, `h-full w-[min(920px,100%)] rounded-xl border border-border bg-background shadow-float` with pop, on a `bg-black/50 p-4` scrim with fade, `z-40` so every other dialog opens above it. The Reader's toolbar ends with a close icon button (`X`, 15). Escape, the close button and a scrim click dismiss it; Escape waits while another dialog is open over it. Home's "Open articles" setting switches back to leaving home for the article view.

**About dialog** (`AboutDialog.tsx`). `max-w-[440px]` dialog from the title bar's Info button: the mark in a 48px bordered tile, name and the running version (read from the app, never typed in), then hairline-separated blocks for the update check and links.

**Toast** (`Toaster.tsx:10`). Bottom-right stack, `rounded-xl border bg-popover px-3 py-2.5 text-[12px] shadow-float animate-rise`; `role="status"` with a `text-system` check, or `role="alert"` with `border-destructive/40` and `AlertCircle`.

**Transient note** (`Reader.tsx:376`). Centred pill at the bottom of a pane: `rounded-full border border-border bg-popover px-3 py-1.5 text-[11.5px] shadow-float`, `role="status"`.

**Inline messages.** Success: 14px icon in `text-system` plus 12px text (`SettingsPanel.tsx:716`). Error: `role="alert"`, `text-[12px] leading-relaxed text-destructive` with `AlertCircle size={14}` (`Prompt.tsx:125`).

**Summary prompt** (`Reader.tsx`, `data-summary-prompt`). Under an article body that looks like a feed's summary: `mt-7 border-t border-border pt-5 text-center`, one quiet line in `text-[12px] text-subtle`, then two `h-9 px-4 text-[12.5px]` buttons in a centred `flex flex-wrap gap-2` row: **Load full content** is the emphasised button with its icon and label in the accent (`border-system bg-elevated text-system`), **Always load full articles** the secondary one. In the flow of the article, where the text stops, never floating; hidden in print and while the article loads by itself.

**Sortable list** (`Sortable.tsx`, `SortableList`). Any list the reader puts in order, instead of up and down buttons. Each row starts with a grip on the left: `GripVertical` 13px in a `row grid h-8 w-5 cursor-grab touch-none text-subtle hover:text-foreground` button, labelled `Reorder <name>`, with the segmented focus ring. Dragging uses pointer events, not HTML5 drag and drop. The lifted row follows the pointer with `bg-popover shadow-float`, and the rows it passes step aside with `transition-[translate] duration-200 ease-out`. Up and Down on a focused grip move the row one place, and a `role="status"` line announces the new position.

**Empty states.** One quiet line, centred, `animate-rise text-[12px] text-subtle` (`ArticleList.tsx:186`), or `text-[13px]` in the reader (`Reader.tsx:69`). Point to the next action in words, with the key in `text-foreground` (`Sidebar.tsx:246`). No illustrations.

**Installed font list** (`SystemFonts.tsx`, `SystemFontList`). The compact search over a `role="listbox"` of rows, `row h-8 text-[14px]` (`h-7 text-[13px]` in a menu), each family's name drawn in its own face, the chosen one `bg-elevated` with a 12px `Check` in `text-system`. Rows carry `content-visibility: auto` so hundreds of faces cost little. Opened from the ninth font card in Settings > Reading and the Reader menu's "Installed fonts" group.

**Language list** (`TranslateButton.tsx`). The compact search over a 220px `role="listbox"` of `row h-7 text-[12.5px]` rows, the last one used `bg-elevated` with a 12px `Check` in `text-system`. In a `role="dialog"` menu with the search focused, so typing filters; Enter takes the first match.

**Shortcut editor** (`ShortcutSettings.tsx`, Settings > Shortcuts, issue #9). Two panes. Left: a search box that also takes a key press ("press a key to see what it does", shown as key caps in a `border-system` box), an All / Changed · N inline segmented control, then the commands under uppercase 11px group labels as `row h-9` options with the first key's caps and `+N` on the right; a changed command shows a 6px `bg-system` dot; the fixed keys close the list, dimmed. Right: a 248px `sticky` pane, `rounded-xl border bg-background/40 p-4`, with the group and where it works, the command as a 14px semibold heading, one line on what it does, each key in an `h-9 rounded-lg border bg-background` row with Remove, the recording row in `border-system` ("Press a key", "Esc cancels"), a clash as a `border-system/40 bg-system/10` box with Move it here (emphasised outline) and Cancel, "Add another key", then the default keys with Reset. Key caps are the shortcut sheet's `kbd` at `min-w-[1.6rem]`.

**Keyboard hints.** In titles, from the keymap: `title={titled("Refresh all feeds", "refresh")}` gives `Refresh all feeds (r)` with the reader's own key, and a component showing one calls `useBindings()` (`src/lib/keymap.ts`). Never type a key into a title. In prose: `<kbd className="font-mono text-foreground">` (`Welcome.tsx:176`). In the shortcuts sheet: `kbd` with `min-w-[2.1rem] rounded-md border border-border bg-background px-1.5 py-0.5 font-mono text-[10.5px]` (`Shortcuts.tsx:108`).

**Pills.** Update pill `h-6 rounded-full border border-system/40 px-2.5 text-[11px] font-medium text-system hover:bg-system/10` (`TitleBar.tsx:99`). Count pill `tabular rounded-full bg-secondary px-1.5 text-[10px] font-medium text-muted-foreground` (`TitleBar.tsx:89`).

## Theming rules

- Every colour goes through a token. No raw hex, `rgb()`, `hsl()` or Tailwind palette colours (`bg-gray-*`, `text-white`) in components. Known exceptions are listed under Do / Don't.
- "Accent" means `system`. The Tailwind `accent` token is a neutral hover grey; do not use it for a brand colour.
- Check every new surface in light, paper, linen, dark, nord and vampire, with at least two accents (blue, plus mono or amber). Paper is warm, so anything that assumes neutral grey shows up there.
- Layering, back to front: `background`, `card`, `popover`. Hover and selection sit on top as `secondary` and `elevated`.
- A new token goes in all three blocks of `src/index.css` (paper only if it should differ from light) and as a `--color-*` line in the `@theme inline` block.
- If a first-paint background changes, update `index.html` too, which hardcodes it.

## Accessibility

- Icon-only buttons have `title` and `aria-label`. Shortcut letters go in the title.
- Custom controls use real roles: `radiogroup`/`radio` with `aria-checked`, `switch` with `aria-labelledby`, `checkbox`, `menu`/`menuitem`, `aria-expanded` on submenus, `dialog` with `aria-modal` and `aria-labelledby`.
- Errors use `role="alert"`; passive confirmations use `role="status"`.
- Decorative glyphs and indicator bars are `aria-hidden`.
- Focus: inputs show `focus:border-system`; segmented items show `focus-visible:ring-2 focus-visible:ring-ring/50`, and `--ring` follows the accent. Most other buttons rely on the browser's default outline. New controls should add the segmented ring pattern, and never `outline-hidden` without a replacement.
- Escape closes every overlay. Every action has a keyboard path: a new one-key action goes in `ACTIONS` in `src/lib/keymap.ts`, which feeds the handler in `App.tsx`, the shortcut sheet and Settings > Shortcuts.
- The custom accent is lightness-clamped for contrast. `subtle` is the lowest-contrast text; keep it for secondary information, never for the only copy of something important.
- Respect both the Animations setting and `prefers-reduced-motion`.

## Do / Don't

Do:
- Use `.row` for anything hoverable that sits in a list or toolbar.
- A hover fill never ends flush with the text it holds: give the row `-mx-2 px-2` so the fill reaches 8px past the content, and keep a divider between rows on the `<li>`, not the rounded row (home headlines, `Home.tsx` `Headlines`).
- Use the px type scale above and `tracking-tight` on headings.
- Use `border-system bg-elevated` to mark a selected or recommended choice.
- Use `.tabular` on numbers, `font-mono` on codes, URLs and keys.
- Ship new features off by default, with a switch in Settings.

Don't:
- Fill large areas with the accent, or use gradients.
- Add shadows to in-pane elements; shadows are for floating layers and cards.
- Move rows on hover, or animate `height` or `width` (the sidebar rail is the one exception).
- Use Tailwind's named text sizes (`text-sm`) for chrome; they only appear inside `.prose-feed`.
- Add another icon set, emoji in UI text, or a second sans face.

Existing exceptions, not precedents: the Windows close button red `#e81123` and `#c50f1f` (`TitleBar.tsx:173`), the custom-swatch rainbow (`SettingsPanel.tsx:78`), white behind the QR code (`Reader.tsx:339`), black and white video chrome (`VideoBlock.tsx:32`), generated hues in `CoverFallback.tsx:49`, and print styles.

## Checklist for new UI

1. Colours only from tokens; checked in light, paper and dark, and with a non-blue accent.
2. Text sizes from the scale; section labels uppercase 11px `tracking-wider text-subtle`.
3. Controls `h-7` (icon) or `h-8`/`h-9` (text); icons 13 or 14.
4. Hover is colour only; motion uses the `animate-*` classes with `ease-out`, and works with animations off.
5. Lists size from the density variables; snippets carry `.snippet`.
6. Roles, `aria-*`, a `title` with the shortcut, Escape to close, visible focus.
7. Empty and error states written as one plain sentence.
8. An existing pattern from Components was reused before a new one was written.
9. Every visible string, `title`, `aria-label`, placeholder and toast goes through `t()`, `tn()` or `tx()` from `src/lib/i18n.ts` (module-level labels use `m()`); see docs/translating.md. Checked with a long language (German) and a non-Latin one (Bengali or Japanese): nothing clips or overflows.
10. Lists checked at all four densities.
