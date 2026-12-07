import { useSyncExternalStore } from "react"
import { isMac } from "@/lib/platform"
import { m, t } from "@/lib/i18n"

/**
 * Keyboard shortcuts the reader can change. Issue #9.
 *
 * A key is stored as a combo string: modifiers in a fixed order, then the
 * key, joined with "+": "j", "Shift+j", "Mod+k", "Alt+ArrowLeft". "Mod" is
 * Ctrl on Windows and Linux and Cmd on macOS, so the defaults read the same
 * everywhere. A letter is stored in lower case with Shift as a modifier; any
 * other single character already carries its Shift ("?" not "Shift+/").
 *
 * Only what differs from the defaults is stored, so a default can change in
 * a later version without overwriting anyone's choice.
 */

export type ActionId =
  | "next"
  | "prev"
  | "scrollDown"
  | "scrollUp"
  | "pageDown"
  | "pageUp"
  | "nextFeed"
  | "prevFeed"
  | "back"
  | "forward"
  | "sidebar"
  | "view"
  | "home"
  | "palette"
  | "star"
  | "read"
  | "hide"
  | "open"
  | "readingMode"
  | "full"
  | "refresh"
  | "markAll"
  | "unread"
  | "dupes"
  | "sort"
  | "search"
  | "addFeed"
  | "settings"
  | "help"

export type Where = "Everywhere" | "Article lists" | "Article open"

/** Where an action works, as shown; render with `t(WHERE_LABELS[where])`. */
export const WHERE_LABELS: Record<Where, string> = {
  Everywhere: m("Everywhere"),
  "Article lists": m("Article lists"),
  "Article open": m("Article open"),
}

export type Action = {
  id: ActionId
  group: string
  label: string
  /** One line for the detail pane. */
  detail: string
  where: Where
  defaults: string[]
}

export const ACTIONS: Action[] = [
  { id: "next", group: m("Moving around"), label: m("Next article"), detail: m("Opens the article below the one open now."), where: "Article lists", defaults: ["j", "ArrowDown"] },
  { id: "prev", group: m("Moving around"), label: m("Previous article"), detail: m("Opens the article above the one open now."), where: "Article lists", defaults: ["k", "ArrowUp"] },
  { id: "scrollDown", group: m("Moving around"), label: m("Scroll the article down"), detail: m("Scrolls the open article a few lines. Free ↓ from Next article to use it here."), where: "Article open", defaults: [] },
  { id: "scrollUp", group: m("Moving around"), label: m("Scroll the article up"), detail: m("Scrolls the open article back a few lines. Free ↑ from Previous article to use it here."), where: "Article open", defaults: [] },
  { id: "pageDown", group: m("Moving around"), label: m("Scroll the list down"), detail: m("Scrolls the article list or cards a screen at a time without opening anything. In reading mode it scrolls the article."), where: "Article lists", defaults: ["PageDown", "Space"] },
  { id: "pageUp", group: m("Moving around"), label: m("Scroll the list up"), detail: m("Scrolls the article list or cards back a screen at a time. In reading mode it scrolls the article."), where: "Article lists", defaults: ["PageUp", "Shift+Space"] },
  { id: "nextFeed", group: m("Moving around"), label: m("Next unread feed"), detail: m("Opens the next feed in the sidebar that has unread articles. With a folder open, the next folder."), where: "Everywhere", defaults: ["Shift+j"] },
  { id: "prevFeed", group: m("Moving around"), label: m("Previous unread feed"), detail: m("Opens the previous feed in the sidebar that has unread articles. With a folder open, the previous folder."), where: "Everywhere", defaults: ["Shift+k"] },
  { id: "back", group: m("Moving around"), label: m("Back"), detail: m("Goes back to the last place you were, as in a browser."), where: "Everywhere", defaults: [isMac ? "Mod+[" : "Alt+ArrowLeft"] },
  { id: "forward", group: m("Moving around"), label: m("Forward"), detail: m("Goes forward again after Back."), where: "Everywhere", defaults: [isMac ? "Mod+]" : "Alt+ArrowRight"] },
  { id: "sidebar", group: m("Moving around"), label: m("Show or hide the sidebar"), detail: m("Folds the feed list away, or brings it back."), where: "Everywhere", defaults: ["Mod+b"] },
  { id: "view", group: m("Moving around"), label: m("Switch between cards and list"), detail: m("Changes how article lists are laid out."), where: "Article lists", defaults: ["v"] },
  { id: "home", group: m("Moving around"), label: m("Home"), detail: m("Goes to the home page, or back from it."), where: "Everywhere", defaults: ["g"] },
  { id: "palette", group: m("Moving around"), label: m("Search feeds and articles"), detail: m("Opens search over feeds, articles and settings."), where: "Everywhere", defaults: ["Mod+k"] },
  { id: "star", group: m("The article"), label: m("Star or unstar"), detail: m("Stars the open article, or takes the star away."), where: "Article open", defaults: ["s"] },
  { id: "read", group: m("The article"), label: m("Mark read or unread"), detail: m("Marks the open article read, or unread again."), where: "Article open", defaults: ["m"] },
  { id: "hide", group: m("The article"), label: m("Hide this article"), detail: m("Hides the open article from every list, after asking."), where: "Article open", defaults: ["h"] },
  { id: "open", group: m("The article"), label: m("Open in the browser"), detail: m("Opens the article's own page in your browser."), where: "Article open", defaults: ["o"] },
  { id: "readingMode", group: m("The article"), label: m("Reading mode"), detail: m("Shows the article alone, with the sidebar and list out of the way."), where: "Article open", defaults: ["z"] },
  { id: "full", group: m("The article"), label: m("Load the full article"), detail: m("Fetches the whole article from its page when the feed sends only part."), where: "Article open", defaults: ["f"] },
  { id: "refresh", group: m("The list"), label: m("Refresh every feed"), detail: m("Checks every feed for new articles now."), where: "Everywhere", defaults: ["r"] },
  { id: "markAll", group: m("The list"), label: m("Mark all as read"), detail: m("Marks every article in the list read, after asking."), where: "Article lists", defaults: ["a"] },
  { id: "unread", group: m("The list"), label: m("Unread only"), detail: m("Shows only unread articles, or all of them again."), where: "Article lists", defaults: ["u"] },
  { id: "dupes", group: m("The list"), label: m("Hide duplicates"), detail: m("Hides the same story from other feeds, or shows it again."), where: "Article lists", defaults: ["d"] },
  { id: "sort", group: m("The list"), label: m("Newest or oldest first"), detail: m("Turns the list's order around."), where: "Article lists", defaults: ["t"] },
  { id: "search", group: m("The list"), label: m("Search this list"), detail: m("Puts the cursor in the list's search box."), where: "Article lists", defaults: ["/", "Mod+f"] },
  { id: "addFeed", group: m("The list"), label: m("Add a feed"), detail: m("Opens Add a feed."), where: "Everywhere", defaults: ["n"] },
  { id: "settings", group: m("The window"), label: m("Settings"), detail: m("Opens Settings."), where: "Everywhere", defaults: [","] },
  { id: "help", group: m("The window"), label: m("Keyboard shortcuts"), detail: m("Shows the list of shortcuts."), where: "Everywhere", defaults: ["?"] },
]

/** Keys that stay as they are: shown in the list, never rebound. */
export const FIXED: { group: string; label: string; keys: string; where: Where }[] = [
  { group: m("Moving around"), label: m("Back to the list, close"), keys: "Escape", where: "Everywhere" },
  { group: m("Moving around"), label: m("Full screen"), keys: isMac ? "Ctrl+Mod+f" : "F11", where: "Everywhere" },
  { group: m("The window"), label: m("Interface size"), keys: "Mod+= Mod+-", where: "Everywhere" },
  { group: m("The window"), label: m("Reset the interface size"), keys: "Mod+0", where: "Everywhere" },
]

/** Combos that belong to the window and the fixed keys above. */
const RESERVED = new Set([
  "Escape",
  "Tab",
  "Shift+Tab",
  "Enter",
  "F11",
  "Mod+=",
  "Mod++",
  "Mod+-",
  "Mod+0",
  "Mod+Shift+=",
  "Mod+Shift++",
  "Ctrl+Mod+f",
])

const MODIFIER_KEYS = new Set(["Control", "Shift", "Alt", "Meta", "AltGraph", "CapsLock", "Fn", "OS"])

/** The combo a key press makes, or null for a modifier pressed alone. */
export function comboOf(ev: KeyboardEvent): string | null {
  if (MODIFIER_KEYS.has(ev.key) || ev.key === "Dead" || ev.key === "Unidentified") return null
  const mod = isMac ? ev.metaKey : ev.ctrlKey
  const ctrl = isMac && ev.ctrlKey
  const meta = !isMac && ev.metaKey
  let key = ev.key === " " ? "Space" : ev.key
  let shift = ev.shiftKey
  if (key.length === 1) {
    if (/[a-z]/i.test(key)) key = key.toLowerCase()
    // "?" and "!" already say Shift was held.
    else shift = false
  }
  const parts: string[] = []
  if (ctrl) parts.push("Ctrl")
  if (mod) parts.push("Mod")
  if (meta) parts.push("Meta")
  if (ev.altKey) parts.push("Alt")
  if (shift) parts.push("Shift")
  parts.push(key)
  return parts.join("+")
}

/** Whether a combo has Ctrl, Cmd or Alt in it: those still work while typing. */
export function hasCommandModifier(combo: string): boolean {
  return /(^|\+)(Mod|Ctrl|Alt|Meta)\+/.test(combo)
}

export function isReserved(combo: string): boolean {
  return RESERVED.has(combo)
}

const KEY_LABELS: Record<string, string> = {
  ArrowDown: "↓",
  ArrowUp: "↑",
  ArrowLeft: "←",
  ArrowRight: "→",
  Escape: "Esc",
  Space: "Space",
  PageDown: "PgDn",
  PageUp: "PgUp",
  Backspace: "⌫",
  Delete: "Del",
}

/** The combo as key caps: ["Ctrl", "Shift", "C"], or ["⌘", "K"] on a Mac. */
export function keyCaps(combo: string): string[] {
  // "+" itself is a key: "Mod++" is Mod then "+".
  const parts = combo.endsWith("++") ? [...combo.slice(0, -2).split("+"), "+"] : combo.split("+")
  return parts.map((p) => {
    if (p === "Mod") return isMac ? "⌘" : "Ctrl"
    if (p === "Ctrl") return isMac ? "⌃" : "Ctrl"
    if (p === "Alt") return isMac ? "⌥" : "Alt"
    if (p === "Shift") return isMac ? "⇧" : "Shift"
    if (p === "Meta") return "Win"
    if (KEY_LABELS[p]) return KEY_LABELS[p]
    return p.length === 1 ? p.toUpperCase() : p
  })
}

/** The combo in a tooltip: "Ctrl K", "j". Lower-case letters stay lower case
    there, as the shortcut sheet has always shown them. */
export function keyHint(combo: string): string {
  return keyCaps(combo)
    .map((c, i, all) => (i === all.length - 1 && all.length === 1 ? c.toLowerCase() : c))
    .join(" ")
}

/* --------------------------------- store --------------------------------- */

const KEY = "turbo-keys"
export type Overrides = Partial<Record<ActionId, string[]>>

function read(): Overrides {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return {}
    const o = JSON.parse(raw) as Record<string, unknown>
    const out: Overrides = {}
    for (const a of ACTIONS) {
      const v = o[a.id]
      if (Array.isArray(v)) out[a.id] = v.filter((k): k is string => typeof k === "string" && !isReserved(k))
    }
    return out
  } catch {
    return {}
  }
}

let overrides: Overrides = read()
let bindings = resolve(overrides)
const listeners = new Set<() => void>()

function resolve(o: Overrides): Record<ActionId, string[]> {
  const out = {} as Record<ActionId, string[]>
  for (const a of ACTIONS) out[a.id] = o[a.id] ?? a.defaults
  return out
}

function commit(next: Overrides) {
  // Drop entries that ended up the same as the default.
  for (const a of ACTIONS) {
    const v = next[a.id]
    if (v && v.length === a.defaults.length && v.every((k, i) => k === a.defaults[i])) delete next[a.id]
  }
  overrides = next
  bindings = resolve(next)
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    /* storage blocked */
  }
  for (const l of listeners) l()
}

export function getBindings(): Record<ActionId, string[]> {
  return bindings
}

/** The keys in use now, kept current in a component. */
export function useBindings(): Record<ActionId, string[]> {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => bindings,
  )
}

export function isChanged(id: ActionId): boolean {
  return overrides[id] !== undefined
}

/** The action a combo runs, if any. */
export function actionFor(combo: string): ActionId | null {
  for (const a of ACTIONS) if (bindings[a.id].includes(combo)) return a.id
  return null
}

/** Give `id` the key `combo`, taking it from whichever action had it. */
export function addKey(id: ActionId, combo: string) {
  const next: Overrides = { ...overrides }
  for (const a of ACTIONS) {
    if (a.id !== id && bindings[a.id].includes(combo)) next[a.id] = bindings[a.id].filter((k) => k !== combo)
  }
  if (!bindings[id].includes(combo)) next[id] = [...bindings[id], combo]
  commit(next)
}

export function removeKey(id: ActionId, combo: string) {
  commit({ ...overrides, [id]: bindings[id].filter((k) => k !== combo) })
}

/** Back to the action's default keys, taking them from any action that has
    one now, so no key ever runs two actions. */
export function resetAction(id: ActionId) {
  const next: Overrides = { ...overrides }
  delete next[id]
  const defaults = ACTIONS.find((a) => a.id === id)?.defaults ?? []
  for (const a of ACTIONS) {
    if (a.id !== id && bindings[a.id].some((k) => defaults.includes(k))) {
      next[a.id] = bindings[a.id].filter((k) => !defaults.includes(k))
    }
  }
  commit(next)
}

export function resetAll() {
  commit({})
}

/** A tooltip's shortcut for an action: its first key, or nothing if it has none. */
export function hintFor(id: ActionId): string {
  const first = bindings[id][0]
  return first ? keyHint(first) : ""
}

/** A tooltip with the action's key in brackets: "Refresh all feeds (r)",
    the label translated.
    Components that show one call useBindings() so it follows a change. */
export function titled(label: string, id: ActionId): string {
  const h = hintFor(id)
  return h ? `${t(label)} (${h})` : t(label)
}
