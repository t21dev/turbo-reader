import { createContext, useContext, useEffect, useMemo, useState } from "react"
import { m } from "@/lib/i18n"

/**
 * "paper" and "linen" are light palettes for reading and use the light
 * accents; "nord" and "vampire" are dark palettes and use the dark ones.
 */
export type Mode = "light" | "dark" | "system" | "paper" | "linen" | "nord" | "vampire"

/** The palettes drawn on top of light or dark: each is a class on <html>. */
export const PALETTES = ["paper", "linen", "nord", "vampire"] as const
const DARK_MODES: readonly Mode[] = ["dark", "nord", "vampire"]
const MODES: readonly Mode[] = ["light", "dark", "system", ...PALETTES]

/** Accents are stored as HSL triples so they drop straight into the tokens. */
export const ACCENTS = {
  blue: { label: m("Blue"), dark: "215 90% 68%", light: "215 78% 50%" },
  violet: { label: m("Violet"), dark: "262 83% 72%", light: "262 72% 52%" },
  teal: { label: m("Teal"), dark: "172 66% 55%", light: "173 70% 36%" },
  green: { label: m("Green"), dark: "152 52% 54%", light: "152 62% 36%" },
  amber: { label: m("Amber"), dark: "38 92% 60%", light: "32 92% 44%" },
  rose: { label: m("Rose"), dark: "347 85% 70%", light: "347 72% 50%" },
  mono: { label: m("Mono"), dark: "0 0% 78%", light: "0 0% 28%" },
} as const

export type AccentKey = keyof typeof ACCENTS
/** A preset, or the reader's own colour from `customAccent`. */
export type Accent = AccentKey | "custom"

export const DEFAULT_CUSTOM_ACCENT = "#4f8ff7"

/** "#abc" or "#aabbcc", with or without the hash, as "#aabbcc"; otherwise null. */
export function normalizeHex(input: string): string | null {
  const m = input.trim().replace(/^#/, "").toLowerCase()
  if (/^[0-9a-f]{6}$/.test(m)) return `#${m}`
  if (/^[0-9a-f]{3}$/.test(m)) return `#${[...m].map((c) => c + c).join("")}`
  return null
}

/** Hex to an HSL triple, the shape the tokens take. */
export function hexToHsl(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  const r = ((n >> 16) & 255) / 255
  const g = ((n >> 8) & 255) / 255
  const b = (n & 255) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  let h = 0
  let s = 0
  if (d > 0) {
    s = d / (1 - Math.abs(2 * l - 1))
    if (max === r) h = ((g - b) / d) % 6
    else if (max === g) h = (b - r) / d + 2
    else h = (r - g) / d + 4
    h *= 60
    if (h < 0) h += 360
  }
  return [Math.round(h), Math.round(s * 100), Math.round(l * 100)]
}

/** The accent as tokens want it. A custom colour keeps its hue and
    saturation, but its lightness is held to a band that stays readable on
    the background, so near-black on dark or near-white on light still works. */
export function accentHsl(accent: Accent, custom: string, resolved: "light" | "dark"): string {
  if (accent !== "custom") return ACCENTS[accent][resolved]
  const [h, s, l] = hexToHsl(normalizeHex(custom) ?? DEFAULT_CUSTOM_ACCENT)
  const [lo, hi] = resolved === "dark" ? [55, 82] : [28, 52]
  return `${h} ${s}% ${Math.min(hi, Math.max(lo, l))}%`
}
/** From the most room to the least. Comfortable is the default. */
export const DENSITIES = ["spacious", "comfortable", "compact", "dense"] as const
export type Density = (typeof DENSITIES)[number]
export type ReaderFont =
  | "sans"
  | "libron"
  | "literata"
  | "sourceserif"
  | "merriweather"
  | "atkinson"
  | "serif"
  | "mono"
  /** A font installed on the computer, named by `systemFont`. Issue #10. */
  | "system"
export type Direction = "ltr" | "rtl"

/** Article typefaces. All bundled and open source (SIL OFL), so they work
    offline; only Latin glyphs are bundled, and anything else falls back to
    the system serif. A face is only loaded once text on screen uses it. */
/** Every article font ends with these: the system's own fonts for scripts the
    reading fonts do not carry (Cyrillic, Greek, Arabic, Hebrew, CJK, Indic and
    the rest), then each platform's colour emoji font. A character missing
    from the chosen font is drawn from here, one character at a time. */
const SANS_FALLBACK =
  'ui-sans-serif, system-ui, -apple-system, "Segoe UI", "Noto Sans", sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol", "Noto Color Emoji"'
const SERIF_FALLBACK =
  'Georgia, "Iowan Old Style", "Times New Roman", "Noto Serif", serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol", "Noto Color Emoji"'

export const READER_FONTS: { key: ReaderFont; label: string; note: string; stack: string }[] = [
  { key: "sans", label: "Geist", note: m("The app's own sans"), stack: `"Geist Variable", ${SANS_FALLBACK}` },
  { key: "libron", label: "Libron", note: m("Serif tuned for e-readers"), stack: `"Libron", ${SERIF_FALLBACK}` },
  { key: "literata", label: "Literata", note: m("Made for long e-book reading"), stack: `"Literata Variable", ${SERIF_FALLBACK}` },
  { key: "sourceserif", label: "Source Serif", note: m("Adobe's screen text serif"), stack: `"Source Serif 4 Variable", ${SERIF_FALLBACK}` },
  { key: "merriweather", label: "Merriweather", note: m("Drawn for reading on screens"), stack: `"Merriweather Variable", ${SERIF_FALLBACK}` },
  { key: "atkinson", label: "Atkinson", note: m("Hyperlegible, for low vision"), stack: `"Atkinson Hyperlegible Next Variable", ${SANS_FALLBACK}` },
  { key: "serif", label: m("System serif"), note: m("Georgia, nothing extra loaded"), stack: SERIF_FALLBACK },
  { key: "mono", label: m("Mono"), note: "Geist Mono", stack: `"Geist Mono Variable", ui-monospace, monospace, ${SANS_FALLBACK}` },
]

/** The stack for a font installed on the computer. The name is the family
    as the system lists it; quotes and backslashes cannot occur in one, and
    are dropped so a stored name can never break out of the CSS string. */
export function systemStack(name: string): string {
  const clean = name.replace(/["\\]/g, "").trim()
  return clean ? `"${clean}", ${SANS_FALLBACK}` : READER_FONTS[0].stack
}

/** The CSS font stack for a reading font. */
export function fontStack(font: ReaderFont, systemFont: string): string {
  if (font === "system") return systemStack(systemFont)
  return (READER_FONTS.find((f) => f.key === font) ?? READER_FONTS[0]).stack
}

/** Article body sizes, in rem. The UI chrome is scaled separately by zoom. */
export const READER_SIZES = [0.86, 0.94, 1.02, 1.12, 1.24] as const
export const LINE_WIDTHS = { narrow: 58, normal: 68, wide: 84 } as const
export type LineWidth = keyof typeof LINE_WIDTHS

export type Prefs = {
  mode: Mode
  accent: Accent
  /** The colour picked for the custom accent, kept even while a preset is on. */
  customAccent: string
  density: Density
  font: ReaderFont
  /** The installed family `font: "system"` uses, kept while another font is on. */
  systemFont: string
  fontSize: number
  lineWidth: LineWidth
  direction: Direction
  animations: boolean
}

/** What reading looks like: the global settings, or a feed's own. */
export type Reading = Pick<Prefs, "font" | "systemFont" | "fontSize" | "lineWidth" | "direction">
export const READING_KEYS = ["font", "systemFont", "fontSize", "lineWidth", "direction"] as const

/** A feed's own reading settings, by feed id. Only what was set for the feed
    is stored; the rest follows the global settings. Issue #8. */
export type FeedReading = Partial<Reading>

const DEFAULTS: Prefs = {
  mode: "system",
  accent: "blue",
  customAccent: DEFAULT_CUSTOM_ACCENT,
  density: "comfortable",
  font: "sans",
  systemFont: "",
  fontSize: 0.94,
  lineWidth: "normal",
  direction: "ltr",
  animations: true,
}

type ThemeState = Prefs & {
  set: <K extends keyof Prefs>(key: K, value: Prefs[K]) => void
  /** Resets the appearance, and every feed's own reading settings with it. */
  reset: () => void
  resolved: "light" | "dark"
  /** Feeds with reading settings of their own, by feed id. */
  feeds: Record<string, FeedReading>
  /** How a feed's articles read: its own settings over the global ones. */
  readingFor: (sourceId: number | null | undefined) => Reading
  setFeed: <K extends keyof Reading>(sourceId: number, key: K, value: Reading[K]) => void
  /** The feed follows the global settings again. */
  clearFeed: (sourceId: number) => void
}

const Ctx = createContext<ThemeState | null>(null)
const KEY = "turbo-theme"
const FEEDS_KEY = "turbo-feed-reading"

/** One stored feed entry, keeping only values that are still valid. */
function cleanReading(o: Partial<Record<keyof Reading, unknown>>): FeedReading {
  const r: FeedReading = {}
  if (o.font === "system" || READER_FONTS.some((f) => f.key === o.font)) r.font = o.font as ReaderFont
  if (typeof o.systemFont === "string" && o.systemFont.trim()) r.systemFont = o.systemFont
  if (READER_SIZES.includes(o.fontSize as never)) r.fontSize = o.fontSize as number
  if (typeof o.lineWidth === "string" && o.lineWidth in LINE_WIDTHS) r.lineWidth = o.lineWidth as LineWidth
  if (o.direction === "ltr" || o.direction === "rtl") r.direction = o.direction
  return r
}

function readFeeds(): Record<string, FeedReading> {
  try {
    const raw = localStorage.getItem(FEEDS_KEY)
    if (!raw) return {}
    const out: Record<string, FeedReading> = {}
    for (const [id, v] of Object.entries(JSON.parse(raw) as Record<string, object>)) {
      const r = cleanReading(v ?? {})
      if (Object.keys(r).length > 0) out[id] = r
    }
    return out
  } catch {
    return {}
  }
}

function readStored(): Prefs {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return DEFAULTS
    const o = JSON.parse(raw) as Partial<Prefs>
    return {
      mode: MODES.includes(o.mode as Mode) ? o.mode! : DEFAULTS.mode,
      accent:
        o.accent === "custom" || (o.accent && o.accent in ACCENTS) ? o.accent : DEFAULTS.accent,
      customAccent: normalizeHex(o.customAccent ?? "") ?? DEFAULTS.customAccent,
      density: DENSITIES.includes(o.density as Density) ? o.density! : DEFAULTS.density,
      font: o.font === "system" || READER_FONTS.some((f) => f.key === o.font) ? o.font! : DEFAULTS.font,
      systemFont: typeof o.systemFont === "string" ? o.systemFont : DEFAULTS.systemFont,
      fontSize: READER_SIZES.includes(o.fontSize as never) ? o.fontSize! : DEFAULTS.fontSize,
      lineWidth: o.lineWidth && o.lineWidth in LINE_WIDTHS ? o.lineWidth : DEFAULTS.lineWidth,
      direction: o.direction === "rtl" ? "rtl" : "ltr",
      animations: o.animations !== false,
    }
  } catch {
    return DEFAULTS
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [prefs, setPrefs] = useState<Prefs>(readStored)
  const [feeds, setFeeds] = useState<Record<string, FeedReading>>(readFeeds)
  useEffect(() => {
    try {
      localStorage.setItem(FEEDS_KEY, JSON.stringify(feeds))
    } catch {
      /* storage blocked */
    }
  }, [feeds])
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia("(prefers-color-scheme: dark)").matches,
  )

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)")
    const onChange = (ev: MediaQueryListEvent) => setSystemDark(ev.matches)
    mq.addEventListener("change", onChange)
    return () => mq.removeEventListener("change", onChange)
  }, [])

  const resolved: "light" | "dark" =
    prefs.mode === "system" ? (systemDark ? "dark" : "light") : DARK_MODES.includes(prefs.mode) ? "dark" : "light"

  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle("dark", resolved === "dark")
    for (const p of PALETTES) root.classList.toggle(p, prefs.mode === p)
    root.dataset.density = prefs.density
    root.dataset.motion = prefs.animations ? "full" : "none"

    const hsl = accentHsl(prefs.accent, prefs.customAccent, resolved)
    root.style.setProperty("--system", hsl)
    root.style.setProperty("--unread", hsl)
    root.style.setProperty("--ring", hsl)

    root.style.setProperty("--reader-font", fontStack(prefs.font, prefs.systemFont))
    root.style.setProperty("--reader-size", `${prefs.fontSize}rem`)
    root.style.setProperty("--reader-width", `${LINE_WIDTHS[prefs.lineWidth]}ch`)
    root.style.setProperty("--reader-dir", prefs.direction)

    try {
      localStorage.setItem(KEY, JSON.stringify(prefs))
    } catch {
      /* storage blocked */
    }
  }, [prefs, resolved])

  const value = useMemo<ThemeState>(
    () => ({
      ...prefs,
      resolved,
      set: (key, v) => setPrefs((p) => ({ ...p, [key]: v })),
      reset: () => {
        setPrefs(DEFAULTS)
        setFeeds({})
      },
      feeds,
      readingFor: (sourceId) => {
        const own = sourceId == null ? undefined : feeds[String(sourceId)]
        const global: Reading = {
          font: prefs.font,
          systemFont: prefs.systemFont,
          fontSize: prefs.fontSize,
          lineWidth: prefs.lineWidth,
          direction: prefs.direction,
        }
        return own ? { ...global, ...own } : global
      },
      setFeed: (sourceId, key, v) =>
        setFeeds((f) => ({ ...f, [String(sourceId)]: { ...f[String(sourceId)], [key]: v } })),
      clearFeed: (sourceId) =>
        setFeeds((f) => {
          const next = { ...f }
          delete next[String(sourceId)]
          return next
        }),
    }),
    [prefs, resolved, feeds],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

/** The reading variables for an article, as inline style: what a feed's own
    settings put in place of the global ones set on <html>. */
export function readingStyle(r: Reading): React.CSSProperties {
  return {
    "--reader-font": fontStack(r.font, r.systemFont),
    "--reader-size": `${r.fontSize}rem`,
    "--reader-width": `${LINE_WIDTHS[r.lineWidth]}ch`,
  } as React.CSSProperties
}

export function useTheme() {
  const v = useContext(Ctx)
  if (!v) throw new Error("useTheme must be used inside ThemeProvider")
  return v
}
