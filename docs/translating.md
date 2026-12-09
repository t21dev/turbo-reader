# Translating Turbo Reader

Turbo Reader's window can be shown in other languages, the same way as Porter and Kitab. Settings › Appearance › Language picks one, and **System** (the default) follows the computer's language.

That covers the whole window: menus, settings, buttons, messages and dialogs, plus the tray menu and the notifications after a background refresh. Articles, feed names and anything else that comes from a feed stay as they were written, and so do error messages that come straight from the operating system or a website.

You don't need to know TypeScript or Rust to translate. Each language is one JSON file in `src/locales/`, and a new file there shows up in the app with no code to change.

## Languages

| Code | Language | Status |
|---|---|---|
| `en` | English | Built in: the English in the code |
| `ar` | العربية (Arabic) | Draft, needs a native speaker's review. Right to left (see below) |
| `bn` | বাংলা (Bangla) | Draft, needs review |
| `de` | Deutsch (German) | Draft, needs review |
| `el` | Ελληνικά (Greek) | AI-assisted draft, reviewed by its translator, Giannis ([#14](https://github.com/t21dev/turbo-reader/issues/14)) |
| `es` | Español (Spanish) | Draft, needs review |
| `fr` | Français (French) | Draft, needs review |
| `hi` | हिन्दी (Hindi) | Draft, needs review |
| `ja` | 日本語 (Japanese) | Draft, needs review |
| `pt-BR` | Português (Brasil) | Draft, needs review. Also chosen for other Portuguese |
| `ur` | اردو (Urdu) | Draft, needs review. Right to left (see below) |
| `zh-CN` | 简体中文 (Simplified Chinese) | Draft, needs review |
| `zh-TW` | 繁體中文 (Traditional Chinese) | Draft, needs review. Also chosen for Hong Kong and Macau |

Run `npm run check:i18n` for up-to-date numbers.

## How a catalog looks

```json
{
  "@language": "Deutsch",
  "@translators": "Your name",
  "Settings": "Einstellungen",
  "Imported {count} feeds": "{count} Feeds importiert",
  "Mark all as read": ""
}
```

- **The key is the English** exactly as Turbo Reader shows it, including `…`, curly quotes and capitals. Never change a key; change only the value.
- **A blank value shows the English.** A language works while it's only partly done, so you can translate a few texts at a time.
- **`@` keys describe the file.** `"@language"` is the language's name written in that language (it appears in the language picker), `"@translators"` credits you, and `"@direction": "rtl"` marks a language written right to left. They're never shown as text.
- **Placeholders** such as `{count}` must stay in the translation, but you can move them. The check fails if one goes missing.
- **Some keys come in pairs for counting**, such as `"{count} article"` and `"{count} articles"`. Turbo Reader picks one with the language's own rules: the first for what your language calls one, the second for everything else. Translate both, even if your language uses one form for all numbers.
- **Short times** `"{n}m"`, `"{n}h"`, `"{n}d"` are the minutes, hours and days beside each article. Keep them as short as your language allows.
- **Leave names alone.** Product names (Turbo Reader, RSS, OPML, YouTube, GitHub, Claude Code), key names and addresses stay as they are.
- **Keep it short and plain.** Buttons and rows have little room. Match the tone of the English: short sentences, sentence case, no exclamation marks.

## Finish a language Turbo Reader has

```
npm run check:i18n -- --fill de    # adds every missing text to de.json, blank
```

Translate the blank values and open a pull request. `npm run check:i18n -- de` lists what's still missing.

## Start a new language

```
npm run check:i18n -- --new ko 한국어
```

This writes `src/locales/ko.json` with every text Turbo Reader shows, blank. Use a [BCP 47](https://www.w3.org/International/articles/language-tags/) code: `ja`, `de`, `bn`, `pt-BR`. Translate what you can and open a pull request. The file is picked up on the next build, and **System** chooses it for people whose computer uses that language.

If computers name your language with tags other than the file's code (Chinese arrives as `zh-Hans-CN` or `zh-HK`, for example), say so in the pull request. `bestMatch` in `src/lib/i18n.ts` then needs a line.

## Right-to-left languages

Arabic, Urdu, Persian, Hebrew and other right-to-left languages work like the rest, with `"@direction": "rtl"` in the file (`--new` adds it for them). Write the translation in its normal order and don't add direction marks: Turbo Reader reads each text right to left and keeps "…", full stops and names on the correct side.

The window itself keeps its left-to-right arrangement for now, as in Porter and Kitab. Articles written right to left already have their own switch: Settings › Reading › Text direction, or per feed.

## Seeing your translation

Run Turbo Reader from source (README › Building), open Settings › Appearance › Language and pick it. Before sending, run:

```
npm run check:i18n -- --strict    # every catalog parses, placeholders kept, no stale texts
```

## For developers: making text translatable

- Wrap text the user sees in `t("…")` from `src/lib/i18n.ts`, with values as `t("Imported {count} feeds", { count })`. That includes `aria-label`, `title`, `placeholder`, toasts and confirm dialogs. Pass a literal string: the check finds texts by reading the code, so it can't see a variable or a template literal.
- Never build a sentence from pieces: word order differs between languages. For a sentence with an element inside it, use `tx("Press {key} to add a feed", { key: <kbd>n</kbd> })`.
- For counts, use `tn(count, "{count} article", "{count} articles")`, never `"s"` on the end. Format numbers and dates with `locale()`: `n.toLocaleString(locale())`.
- Labels in a module-level constant can't call `t()` when the file loads. Mark them with `m("Appearance")` and render them with `t(label)`. `titled("Refresh all feeds", "refresh")` from `keymap.ts` translates its label itself.
- Components just call `t()`: the root re-renders when the language changes (`LanguageRoot` in `src/main.tsx`). A `memo` component that shows text calls `useLanguage()` so it re-renders too.
- Text Rust shows by itself (tray menu, notifications) goes through `tr()` / `trn()` in `src-tauri/src/strings.rs`, and its English goes in the `NATIVE` list in `src/lib/nativeStrings.ts`, which sends the translations to Rust.
- After changing UI text, run `npm run check:i18n`. Texts whose English changed show up as "unused" in each catalog: move their translations to the new English, or delete them.
- Scripts that Geist doesn't cover (Bangla, Hindi, Arabic, Urdu, Chinese, Japanese) use the system's UI font, so no font work is needed (DESIGN.md, Typography).
