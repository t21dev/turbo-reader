import type { SettingsTab } from "@/components/SettingsPanel"
import { isWindows } from "@/lib/platform"
import { m, t } from "@/lib/i18n"

/** Where a settings search result goes: a Settings tab, or a dialog. */
export type SettingTarget = SettingsTab | "about" | "shortcuts"

export type SettingEntry = {
  label: string
  /** Where it lives, shown beside the label. */
  place: string
  /** Other words people use for it. */
  keywords: string
  target: SettingTarget
  /** The label on screen to scroll to, when it differs from `label`. In
      English: compare it with the screen through `t(anchor ?? label)`. */
  anchor?: string
}

const A = "appearance" as const
const R = "reading" as const
const H = "home" as const
const F = "feeds" as const
const K = "keys" as const
const S = "storage" as const
const B = "background" as const
const G = "agents" as const

/** Every setting, by the names people look for. Search in the title bar and
    in Settings both read this, so a new setting goes here too. */
export const SETTINGS_INDEX: SettingEntry[] = [
  // Appearance
  { label: m("Theme"), place: m("Appearance"), keywords: "light dark paper linen nord vampire system mode colour color scheme", target: A },
  { label: m("Dark mode"), place: m("Appearance"), keywords: "theme night black", target: A, anchor: m("Theme") },
  { label: m("Light mode"), place: m("Appearance"), keywords: "theme day white bright", target: A, anchor: m("Theme") },
  { label: m("Paper theme"), place: m("Appearance"), keywords: "warm reading sepia cream", target: A, anchor: m("Theme") },
  { label: m("Linen theme"), place: m("Appearance"), keywords: "light soft grey beige off-white", target: A, anchor: m("Theme") },
  { label: m("Nord theme"), place: m("Appearance"), keywords: "dark blue grey cool arctic polar", target: A, anchor: m("Theme") },
  { label: m("Vampire theme"), place: m("Appearance"), keywords: "dark purple black gothic night", target: A, anchor: m("Theme") },
  { label: m("Accent colour"), place: m("Appearance"), keywords: "color highlight custom hex picker", target: A, anchor: m("Accent") },
  { label: m("Interface size"), place: m("Appearance"), keywords: "zoom scale bigger smaller ui text size", target: A },
  { label: m("Density"), place: m("Appearance"), keywords: "compact comfortable spacing rows", target: A },
  { label: m("Animations"), place: m("Appearance"), keywords: "motion reduce effects transitions", target: A },
  { label: m("Reset appearance"), place: m("Appearance"), keywords: "defaults restore theme", target: A, anchor: m("Theme") },
  // Reading
  { label: m("Article font"), place: m("Reading"), keywords: "typeface libron literata source serif merriweather atkinson mono", target: R },
  { label: m("Article text size"), place: m("Reading"), keywords: "font size bigger smaller", target: R },
  { label: m("Line width"), place: m("Reading"), keywords: "measure column narrow wide", target: R },
  { label: m("Text direction"), place: m("Reading"), keywords: "rtl ltr right to left arabic hebrew", target: R },
  { label: m("Installed fonts"), place: m("Reading"), keywords: "system font custom typeface computer local", target: R, anchor: m("Article font") },
  { label: m("Reading settings per feed"), place: m("Reading"), keywords: "feed own font size direction rtl language", target: R, anchor: m("Feeds with their own settings") },
  { label: m("Translate articles"), place: m("Reading"), keywords: "translation language google azure key foreign", target: R },
  // Home
  { label: m("Show the home page"), place: m("Home"), keywords: "start page landing dashboard", target: H },
  { label: m("Home sections"), place: m("Home"), keywords: "order glance search pinned categories reorder", target: H, anchor: m("Sections") },
  { label: m("Opening window"), place: m("Home"), keywords: "time range since midnight days", target: H },
  { label: m("Open articles"), place: m("Home"), keywords: "modal panel overlay reader leave home click", target: H },
  { label: m("Under the date"), place: m("Home"), keywords: "quote headline masthead", target: H },
  { label: m("Clock"), place: m("Home"), keywords: "time seconds", target: H },
  { label: m("Card size"), place: m("Home"), keywords: "small medium large", target: H },
  { label: m("Articles per category"), place: m("Home"), keywords: "count band limit", target: H },
  { label: m("Category layout"), place: m("Home"), keywords: "cards mosaic magazine compact headlines", target: H, anchor: m("Categories") },
  { label: m("Pinned feeds"), place: m("Home"), keywords: "pin favourite top", target: H },
  { label: m("Interests"), place: m("Home"), keywords: "keywords topics ranking boost", target: H },
  { label: m("Muted words"), place: m("Home"), keywords: "mute hide keywords filter", target: H, anchor: m("Muted") },
  // Feeds
  { label: m("Refresh interval"), place: m("Feeds"), keywords: "check for new articles schedule automatic minutes", target: F, anchor: m("Check for new articles") },
  { label: m("After a refresh"), place: m("Feeds"), keywords: "reload update quiet cpu performance battery efficient", target: F },
  { label: m("Feed order"), place: m("Feeds"), keywords: "sort alphabetical as imported", target: F, anchor: m("Order") },
  { label: m("Read feeds"), place: m("Feeds"), keywords: "hide unread only empty clutter sidebar show all caught up", target: F },
  { label: m("After Mark all as read"), place: m("Feeds"), keywords: "next feed auto advance navigate move on folder", target: F },
  { label: m("Full articles"), place: m("Feeds"), keywords: "always load full content summary teaser excerpt truncated short text", target: F },
  { label: m("YouTube videos"), place: m("Feeds"), keywords: "play inline browser embed video", target: F },
  { label: m("Import OPML"), place: m("Feeds"), keywords: "subscriptions migrate add feeds", target: F, anchor: m("OPML") },
  { label: m("Export OPML"), place: m("Feeds"), keywords: "backup subscriptions save feeds", target: F, anchor: m("OPML") },
  { label: m("Library stats"), place: m("Feeds"), keywords: "count articles unread starred", target: F, anchor: m("Library") },
  // Shortcuts
  { label: m("Change keyboard shortcuts"), place: m("Shortcuts"), keywords: "keys hotkeys keybindings rebind remap custom keyboard arrows", target: K },
  // Storage
  { label: m("Compact the database"), place: m("Storage"), keywords: "vacuum space disk size", target: S },
  { label: m("Downloaded full articles"), place: m("Storage"), keywords: "full content space remove", target: S },
  { label: m("Delete old read articles"), place: m("Storage"), keywords: "clean up space retention age", target: S, anchor: m("Old read articles") },
  { label: m("Clear the webview cache"), place: m("Storage"), keywords: "images cache space", target: S, anchor: m("Webview cache") },
  // Background
  { label: m("Keep running in the tray"), place: m("Background"), keywords: "system tray minimize close background menu bar", target: B },
  { label: m("Start at login"), place: m("Background"), keywords: "startup boot autostart", target: B },
  { label: m("New-article notifications"), place: m("Background"), keywords: "alerts notify system desktop", target: B },
  // Windows only: the setting is not shown anywhere else.
  ...(isWindows
    ? [{ label: m("Use less memory while hidden"), place: m("Background"), keywords: "ram performance tray minimise minimize efficient", target: B }]
    : []),
  // AI agents
  { label: m("Let AI agents connect"), place: m("AI agents"), keywords: "mcp server claude codex cursor enable", target: G, anchor: m("Allow AI agents to connect") },
  { label: m("Agent server port"), place: m("AI agents"), keywords: "mcp port http", target: G, anchor: m("Port") },
  { label: m("Allow other computers on my network"), place: m("AI agents"), keywords: "lan remote mcp", target: G },
  { label: m("API keys"), place: m("AI agents"), keywords: "mcp token key access create revoke", target: G },
  { label: m("Connect an agent"), place: m("AI agents"), keywords: "setup claude code codex claude desktop cursor config", target: G },
  { label: m("Recent agent activity"), place: m("AI agents"), keywords: "log calls history", target: G },
  // Elsewhere
  { label: m("Check for updates"), place: m("About"), keywords: "version new release upgrade", target: "about" },
  { label: m("Check for updates at launch"), place: m("About"), keywords: "automatic update startup", target: "about" },
  { label: m("About Turbo Reader"), place: m("About"), keywords: "version licence credits", target: "about" },
  { label: m("Keyboard shortcuts"), place: m("Help"), keywords: "keys hotkeys keyboard", target: "shortcuts" },
]

/** What a settings search matches: the label in the current language and in
    English, the place, and the English keywords. Show `t(label)`, `t(place)`. */
export function settingSearchFields(e: SettingEntry): string[] {
  const label = t(e.label)
  return [label, e.label, `${t(e.place)} ${label}`, e.keywords]
}
