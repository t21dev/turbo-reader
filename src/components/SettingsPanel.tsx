import { useEffect, useRef, useState } from "react"
import {
  BellRing,
  Bot,
  ChevronDown,
  Download,
  HardDrive,
  Home as HomeIcon,
  Keyboard,
  Palette,
  Pipette,
  RotateCcw,
  Rss,
  Search,
  Type,
  Upload,
  X,
} from "lucide-react"
import { save as saveDialog } from "@tauri-apps/plugin-dialog"
import { api, type Group, type Source, type Stats } from "@/lib/api"
import { type HomePrefs } from "@/lib/home"
import { REFRESH_CHOICES, sinceLabel, type AppPrefs } from "@/lib/prefs"
import { pickAndImportOpml } from "@/lib/opml"
import { HomeSettings } from "@/components/HomeSettings"
import { BackgroundPrefs, Row, Switch } from "@/components/BackgroundPrefs"
import { AgentSettings } from "@/components/AgentSettings"
import { StorageSettings } from "@/components/StorageSettings"
import { TranslationSettings } from "@/components/TranslationSettings"
import { ShortcutSettings } from "@/components/ShortcutSettings"
import type { PromptSpec } from "@/components/Prompt"
import {
  ACCENTS,
  LINE_WIDTHS,
  accentHsl,
  normalizeHex,
  READER_FONTS,
  READER_SIZES,
  systemStack,
  useTheme,
  DENSITIES,
  type AccentKey,
  type Density,
  type FeedReading,
} from "@/lib/theme"
import { LANGUAGES, SYSTEM, languageSetting, locale, m, setLanguage, t, tn, tx, useLanguage } from "@/lib/i18n"
import { Menu, MenuItem, MenuSeparator } from "@/components/Menu"
import { ThemePicker } from "@/components/ThemePicker"
import { SystemFontList } from "@/components/SystemFonts"
import { UI_SCALES, setScale, useScale } from "@/lib/scale"
import { useDismissible } from "@/lib/presence"
import { cn } from "@/lib/utils"
import { fuzzyFilter } from "@/lib/fuzzy"
import { SETTINGS_INDEX, settingSearchFields, type SettingEntry } from "@/lib/settingsIndex"
import { hintFor, useBindings } from "@/lib/keymap"

export type SettingsTab = "appearance" | "reading" | "home" | "feeds" | "keys" | "storage" | "background" | "agents"

const TABS: { key: SettingsTab; label: string; icon: React.ReactNode }[] = [
  { key: "appearance", label: m("Appearance"), icon: <Palette size={14} /> },
  { key: "reading", label: m("Reading"), icon: <Type size={14} /> },
  { key: "home", label: m("Home"), icon: <HomeIcon size={14} /> },
  { key: "feeds", label: m("Feeds"), icon: <Rss size={14} /> },
  { key: "keys", label: m("Shortcuts"), icon: <Keyboard size={14} /> },
  { key: "storage", label: m("Storage"), icon: <HardDrive size={14} /> },
  { key: "background", label: m("Background"), icon: <BellRing size={14} /> },
  { key: "agents", label: m("AI agents"), icon: <Bot size={14} /> },
]

/** The tab Settings last showed, so reopening it goes back there. */
let lastTab: SettingsTab = "appearance"

/** One block of a tab. The tab's own name is the page heading, so a block only
    carries a title when a tab holds more than one. */
function Section({
  title,
  id,
  hidden,
  children,
}: {
  title?: string
  id?: string
  hidden?: boolean
  children: React.ReactNode
}) {
  if (hidden) return null
  return (
    <section id={id} className="border-t border-border py-5 first:border-t-0 first:pt-0">
      {title && <h3 className="mb-3 text-[11px] font-medium uppercase tracking-wider text-subtle">{title}</h3>}
      {children}
    </section>
  )
}

/** Line widths by name, on the segmented control and in a feed's summary. */
const LINE_WIDTH_LABELS: Record<keyof typeof LINE_WIDTHS, string> = {
  narrow: m("Narrow"),
  normal: m("Normal"),
  wide: m("Wide"),
}
const LINE_WIDTH_LINES: Record<keyof typeof LINE_WIDTHS, string> = {
  narrow: m("Narrow lines"),
  normal: m("Normal lines"),
  wide: m("Wide lines"),
}

/** A feed's own reading settings in a few words: "Vazirmatn · 112% · Right to left". */
function describeReading(r: FeedReading): string {
  const parts: string[] = []
  if (r.font === "system") parts.push(r.systemFont || t("Installed font"))
  else if (r.font) {
    const label = READER_FONTS.find((f) => f.key === r.font)?.label
    parts.push(label ? t(label) : r.font)
  }
  if (r.fontSize) parts.push(`${Math.round(r.fontSize * 100)}%`)
  if (r.lineWidth) parts.push(t(LINE_WIDTH_LINES[r.lineWidth]))
  if (r.direction) parts.push(r.direction === "rtl" ? t("Right to left") : t("Left to right"))
  return parts.join(" · ")
}

/** Feeds that read differently from the global settings, set from the
    article's menu (issue #8), each with a way back to the global settings. */
function FeedReadingList({ sources }: { sources: Source[] }) {
  const theme = useTheme()
  const rows = Object.entries(theme.feeds)
    .map(([id, r]) => ({ id: Number(id), r, name: sources.find((s) => s.id === Number(id))?.name }))
    .filter((x) => x.name !== undefined)
  return (
    <Field label={t("Feeds with their own settings")}>
      {rows.length === 0 ? (
        <p className="text-[11.5px] leading-relaxed text-subtle">
          {t(
            "None yet. In an article, open ··· and switch Typography to This feed to give its feed settings of its own.",
          )}
        </p>
      ) : (
        <ul className="space-y-0.5">
          {rows.map((x) => (
            <li key={x.id} className="flex items-center gap-3 rounded-lg px-2.5 py-1.5 hover:bg-secondary">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12.5px] text-foreground">{x.name}</span>
                <span className="block truncate text-[11px] text-subtle">{describeReading(x.r)}</span>
              </span>
              <button
                type="button"
                onClick={() => theme.clearFeed(x.id)}
                title={t("Read {feed} with the global settings", { feed: x.name ?? "" })}
                className="row h-7 shrink-0 px-2.5 text-[12px] text-muted-foreground hover:bg-elevated hover:text-foreground"
              >
                {t("Reset")}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Field>
  )
}

/** The eighth swatch: the system colour picker, showing the custom colour. */
function CustomSwatch() {
  const theme = useTheme()
  const on = theme.accent === "custom"
  return (
    <label
      title={t("Custom colour")}
      className={cn(
        "relative grid h-6 w-6 cursor-pointer place-items-center overflow-hidden rounded-full border-2 transition-[box-shadow,scale] duration-200 ease-out active:scale-[0.94]",
        on ? "border-popover shadow-[0_0_0_2px_hsl(var(--foreground))]" : "border-transparent",
      )}
      style={{
        background: on
          ? `hsl(${accentHsl("custom", theme.customAccent, theme.resolved)})`
          : "conic-gradient(from 0deg, #f43f5e, #f59e0b, #22c55e, #06b6d4, #6366f1, #d946ef, #f43f5e)",
      }}
      onClick={() => theme.set("accent", "custom")}
    >
      <Pipette size={11} className={on ? "text-background" : "text-white drop-shadow-[0_1px_2px_rgb(0_0_0/0.1),0_1px_1px_rgb(0_0_0/0.06)]"} />
      <input
        type="color"
        aria-label={t("Custom accent colour")}
        value={theme.customAccent}
        onChange={(e) => {
          theme.set("customAccent", e.target.value)
          theme.set("accent", "custom")
        }}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      />
    </label>
  )
}

/** Type or paste a hex code. Applied as soon as it is a whole colour. */
function HexInput() {
  const theme = useTheme()
  const [text, setText] = useState(theme.customAccent)
  // Follow the picker when it changes the colour.
  useEffect(() => setText(theme.customAccent), [theme.customAccent])
  const valid = normalizeHex(text) !== null
  return (
    <div className="mt-2 flex items-center gap-2">
      <input
        aria-label={t("Accent hex code")}
        value={text}
        spellCheck={false}
        maxLength={7}
        onChange={(e) => {
          setText(e.target.value)
          const hex = normalizeHex(e.target.value)
          if (hex) theme.set("customAccent", hex)
        }}
        onBlur={() => setText(theme.customAccent)}
        className={cn(
          "h-8 w-28 rounded-md border bg-secondary px-2.5 font-mono text-[12px] uppercase outline-hidden transition-colors duration-150 ease-out",
          valid ? "border-input focus:border-system" : "border-destructive",
        )}
      />
      <p className="text-[11px] leading-snug text-subtle">
        {valid
          ? t("Lightened or darkened a little if it would be hard to read.")
          : t("Use six hex digits, like {example}.", { example: "#4f8ff7" })}
      </p>
    </div>
  )
}

/** Density's names and the one line under the control, by level. */
const DENSITY_LABELS: Record<Density, string> = {
  spacious: m("Spacious"),
  comfortable: m("Comfortable"),
  compact: m("Compact"),
  dense: m("Dense"),
}
const DENSITY_NOTES: Record<Density, string> = {
  spacious: m("Taller rows, bigger thumbnails and three lines of snippet."),
  comfortable: m("The default: a thumbnail and two lines of snippet."),
  compact: m("No snippets and small thumbnails."),
  dense: m("One line per article, with no thumbnails."),
}

/** Three lines drawn closer together at each step from Spacious to Dense. */
function DensityGlyph({ step }: { step: number }) {
  const gap = [5, 4, 3, 1.5][step]
  return (
    <span aria-hidden className="flex shrink-0 flex-col" style={{ gap }}>
      <span className="h-[1.5px] w-3.5 rounded-full bg-current" />
      <span className="h-[1.5px] w-3.5 rounded-full bg-current" />
      <span className="h-[1.5px] w-3.5 rounded-full bg-current" />
    </span>
  )
}

/** The interface language: System, then each language by its own name. */
function LanguagePicker() {
  const lang = useLanguage()
  const setting = languageSetting()
  const label = setting === SYSTEM ? `${t("System")} · ${lang.name}` : lang.name
  return (
    <Menu
      label={t("Language")}
      width={220}
      trigger={({ open, toggle }) => (
        <button
          type="button"
          onClick={toggle}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-labelledby="appearance-language"
          className={cn(
            "row flex h-8 w-40 shrink-0 sm:w-[200px] items-center justify-between gap-2 border border-border bg-background px-2.5 text-[12.5px] text-foreground",
            "focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring/50",
            open ? "bg-secondary" : "hover:bg-secondary",
          )}
        >
          <span className="truncate">{label}</span>
          <ChevronDown size={14} className="shrink-0 text-subtle" />
        </button>
      )}
    >
      {(close) => (
        <>
          <MenuItem
            checked={setting === SYSTEM}
            onClick={() => {
              close()
              setLanguage(SYSTEM)
            }}
          >
            {t("System")}
          </MenuItem>
          <MenuSeparator />
          {LANGUAGES.map((l) => (
            <MenuItem
              key={l.code}
              checked={setting === l.code}
              onClick={() => {
                close()
                setLanguage(l.code)
              }}
            >
              <span lang={l.code}>{l.name}</span>
            </MenuItem>
          ))}
        </>
      )}
    </Menu>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mt-4 first:mt-0">
      <p className="mb-2 text-[12px] text-muted-foreground">{label}</p>
      {children}
    </div>
  )
}

/** A segmented control. One shape for every either/or setting in here. */
function Segmented<T extends string | number>({
  value,
  options,
  columns,
  onChange,
}: {
  value: T
  options: { value: T; label: React.ReactNode; title?: string; style?: React.CSSProperties }[]
  /** Wrap onto more rows past this many; one row by default. */
  columns?: number
  onChange: (v: T) => void
}) {
  return (
    <div
      role="radiogroup"
      className="grid gap-0.5 rounded-lg border border-border bg-background p-[3px]"
      style={{ gridTemplateColumns: `repeat(${columns ?? options.length}, minmax(0, 1fr))` }}
    >
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          title={o.title}
          onClick={() => onChange(o.value)}
          style={o.style}
          className={cn(
            "flex h-8 items-center justify-center gap-1.5 rounded-md px-2 text-[12px] font-medium leading-none",
            "transition-[background-color,color,scale] duration-200 ease-out active:scale-[0.96]",
            "focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring/50",
            value === o.value
              ? "bg-elevated text-foreground"
              : "text-subtle hover:text-muted-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function SettingsPanel({
  onClose,
  onImported,
  groups,
  sources,
  homePrefs,
  onHomePrefs,
  onHomeChanged,
  prefs,
  onPrefs,
  lastChecked,
  onSortChanged,
  confirm,
  focus,
  setting,
}: {
  onClose: () => void
  onImported: () => void
  groups: Group[]
  sources: Source[]
  homePrefs: HomePrefs
  onHomePrefs: (next: HomePrefs) => void
  onHomeChanged: () => void
  prefs: AppPrefs
  onPrefs: (next: AppPrefs) => void
  lastChecked: number | null
  onSortChanged: () => void
  /** Ask before doing something that cannot be undone. */
  confirm: (spec: PromptSpec) => void
  /** Open on this tab, as the home page's Customize button does. */
  focus?: SettingsTab
  /** Point at this setting on opening, by its label in the settings index. */
  setting?: string
}) {
  const [tab, setTabState] = useState<SettingsTab>(focus ?? lastTab)
  const setTab = (next: SettingsTab) => {
    lastTab = next
    setTabState(next)
  }
  const theme = useTheme()
  const scale = useScale()
  // The hint under "After Mark all as read" names the key in use now.
  useBindings()
  const [stats, setStats] = useState<Stats | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const { closing, dismiss } = useDismissible(onClose, 180)

  useEffect(() => {
    api
      .stats()
      .then(setStats)
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => ev.key === "Escape" && dismiss()
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [dismiss])

  async function importOpml() {
    setBusy("import")
    try {
      const added = await pickAndImportOpml()
      if (added === null) return
      setNote(tn(added, "Imported {count} feed.", "Imported {count} feeds."))
      onImported()
    } catch (err) {
      setNote(String(err))
    } finally {
      setBusy(null)
    }
  }

  async function exportOpml() {
    const path = await saveDialog({
      defaultPath: "turbo-reader-feeds.opml",
      filters: [{ name: "OPML", extensions: ["opml"] }],
    })
    if (!path) return
    setBusy("export")
    try {
      await api.writeTextFile(path, await api.exportOpml())
      setNote(t("Exported."))
    } catch (err) {
      setNote(String(err))
    } finally {
      setBusy(null)
    }
  }

  const activeScale = UI_SCALES.find((s) => s.value === scale) ?? UI_SCALES[1]

  const home = homePrefs
  const setHome = (patch: Partial<HomePrefs>) => onHomePrefs({ ...home, ...patch })

  // Interests and mutes live in the database, because the ranking that reads
  // them runs in Rust. Debounced per list: they used to share one timer, so
  // typing in Muted within 400ms of typing in Interests silently threw the
  // Interests edit away.
  const listTimers = useRef<Record<string, number>>({})
  const pending = useRef<Record<string, string>>({})
  function saveList(key: "home_interests" | "home_mutes", value: string) {
    const timers = listTimers.current
    pending.current[key] = value
    if (timers[key]) window.clearTimeout(timers[key])
    timers[key] = window.setTimeout(() => {
      delete timers[key]
      delete pending.current[key]
      void api.setSetting(key, value).then(onHomeChanged)
    }, 400)
  }
  // Closing Settings inside the debounce saves the edit instead of losing it.
  useEffect(
    () => () => {
      for (const id of Object.values(listTimers.current)) window.clearTimeout(id)
      const left = Object.entries(pending.current)
      if (left.length) {
        void Promise.all(left.map(([k, v]) => api.setSetting(k, v))).then(onHomeChanged)
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  // Search within Settings: the tabs give way to the settings that match, and
  // choosing one opens its tab and points at it.
  const [query, setQuery] = useState("")
  // The installed-font list under the font cards, opened from the ninth card.
  const [fontListOpen, setFontListOpen] = useState(false)
  const found = query.trim()
    ? fuzzyFilter(
        query,
        SETTINGS_INDEX.filter((e) => TABS.some((t) => t.key === e.target)),
        settingSearchFields,
      ).slice(0, 9)
    : []

  function goTo(entry: SettingEntry) {
    setQuery("")
    setTab(entry.target as SettingsTab)
    // Two frames: one for the tab to render, one for its layout.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        // Matched against the text on screen, so in the interface language.
        const want = t(entry.anchor ?? entry.label).toLowerCase()
        const label = [...document.querySelectorAll("#settings-body p, #settings-body span, #settings-body h3")].find(
          (n) => n.textContent?.trim().toLowerCase() === want,
        )
        const block = label?.parentElement
        if (!block) return
        block.scrollIntoView({ block: "center" })
        block.classList.add("settings-flash")
        window.setTimeout(() => block.classList.remove("settings-flash"), 1600)
      }),
    )
  }

  useEffect(() => {
    const entry = setting && SETTINGS_INDEX.find((e) => e.label === setting)
    if (entry) goTo(entry)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setting])

  const current = TABS.find((t) => t.key === tab) ?? TABS[0]
  const resettable = tab === "appearance" || tab === "reading"

  /** Up and down move between tabs, as in a native settings window. */
  function onTabKey(ev: React.KeyboardEvent) {
    if (ev.key !== "ArrowDown" && ev.key !== "ArrowUp") return
    ev.preventDefault()
    const i = TABS.findIndex((t) => t.key === tab)
    const next = TABS[(i + (ev.key === "ArrowDown" ? 1 : TABS.length - 1)) % TABS.length]
    setTab(next.key)
    requestAnimationFrame(() => document.getElementById(`settings-tab-${next.key}`)?.focus())
  }

  return (
    <div
      className={cn(
        "absolute inset-0 z-50 grid place-items-center bg-black/50 p-6",
        closing ? "animate-fade-out" : "animate-fade",
      )}
      onClick={dismiss}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        className={cn(
          "flex h-[min(680px,100%)] w-[min(880px,100%)] overflow-hidden rounded-xl border border-border bg-popover shadow-float",
          closing ? "animate-pop-out" : "animate-pop",
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <nav className="flex w-[200px] shrink-0 flex-col border-r border-border bg-background/40 p-2">
          <h2 id="settings-title" className="px-2.5 pb-3 pt-2.5 text-[14px] font-semibold tracking-tight">
            {t("Settings")}
          </h2>
          <div className="relative mb-2 px-0.5">
            <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-subtle" />
            <input
              id="settings-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && found[0]) goTo(found[0])
                // Escape clears first, and only closes Settings once empty.
                if (e.key === "Escape" && query) {
                  e.preventDefault()
                  e.stopPropagation()
                  e.nativeEvent.stopImmediatePropagation()
                  setQuery("")
                }
              }}
              placeholder={t("Search settings")}
              spellCheck={false}
              autoComplete="off"
              className="h-8 w-full rounded-lg border border-border bg-background/60 pl-7 pr-2 text-[12px] outline-hidden transition-colors duration-150 ease-out placeholder:text-subtle focus:border-system"
            />
          </div>
          {query.trim() ? (
            <div role="listbox" aria-label={t("Matching settings")} className="space-y-0.5" data-settings-results>
              {found.length === 0 ? (
                <p className="px-2.5 py-2 text-[12px] text-subtle">{t("No setting matches.")}</p>
              ) : (
                found.map((e, i) => (
                  <button
                    key={`${e.target}-${e.label}`}
                    type="button"
                    role="option"
                    aria-selected={i === 0}
                    onClick={() => goTo(e)}
                    className={cn(
                      "row flex w-full flex-col items-start px-2.5 py-1.5 text-left",
                      "focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring/50",
                      i === 0 ? "bg-secondary" : "hover:bg-secondary",
                    )}
                  >
                    <span className="text-[12.5px] text-foreground">{t(e.label)}</span>
                    <span className="text-[11px] text-subtle">{t(e.place)}</span>
                  </button>
                ))
              )}
            </div>
          ) : (
          <div
            role="tablist"
            aria-orientation="vertical"
            aria-label={t("Settings sections")}
            onKeyDown={onTabKey}
            className="space-y-0.5"
          >
            {TABS.map((tb) => (
              <button
                key={tb.key}
                id={`settings-tab-${tb.key}`}
                type="button"
                role="tab"
                aria-selected={tab === tb.key}
                aria-controls="settings-body"
                tabIndex={tab === tb.key ? 0 : -1}
                onClick={() => setTab(tb.key)}
                className={cn(
                  "row flex h-8 w-full items-center gap-2.5 px-2.5 text-left text-[12.5px]",
                  "focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring/50",
                  tab === tb.key
                    ? "bg-elevated font-medium text-foreground"
                    : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                )}
              >
                <span className={tab === tb.key ? "text-system" : "text-subtle"}>{tb.icon}</span>
                {t(tb.label)}
              </button>
            ))}
          </div>
          )}
        </nav>

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-[52px] shrink-0 items-center justify-between border-b border-border px-6">
            <h3 className="text-[14px] font-semibold tracking-tight text-foreground" data-settings-heading>
              {t(current.label)}
            </h3>
            <div className="flex items-center gap-0.5">
              {resettable && (
                <button
                  type="button"
                  onClick={() =>
                    confirm({
                      title: t("Reset appearance?"),
                      detail: t(
                        "Theme, accent, density, animations and reading settings go back to their defaults, and feeds with reading settings of their own follow them again. Your feeds and articles are not touched.",
                      ),
                      confirmLabel: t("Reset"),
                      destructive: true,
                      onConfirm: () => theme.reset(),
                    })
                  }
                  title={t("Reset appearance to defaults")}
                  className="row grid h-7 w-7 place-items-center text-muted-foreground hover:bg-secondary hover:text-foreground"
                >
                  <RotateCcw size={13} />
                </button>
              )}
              <button
                type="button"
                onClick={dismiss}
                title={t("Close (Esc)")}
                aria-label={t("Close settings")}
                className="row grid h-7 w-7 place-items-center text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                <X size={14} />
              </button>
            </div>
          </div>

          <div
            id="settings-body"
            role="tabpanel"
            aria-labelledby={`settings-tab-${tab}`}
            className="min-h-0 flex-1 overflow-y-auto px-6 py-5"
          >
        <Section hidden={tab !== "appearance"}>
          {/* First, so someone who can't read the current language finds it
              without hunting. */}
          <div className="border-b border-border pb-4">
            <Row
              id="appearance-language"
              title={t("Language")}
              detail={t("Menus, buttons and messages. Articles stay as they were written.")}
            >
              <LanguagePicker />
            </Row>
          </div>

          <Field label={t("Theme")}>
            <ThemePicker />
          </Field>

          <div className="mt-5 flex items-center justify-between gap-4">
            <p id="appearance-accent" className="text-[12px] text-muted-foreground">
              {t("Accent")}
            </p>
            <div role="radiogroup" aria-labelledby="appearance-accent" className="flex flex-wrap items-center gap-2">
              {(Object.keys(ACCENTS) as AccentKey[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={theme.accent === key}
                  aria-label={t(ACCENTS[key].label)}
                  title={t(ACCENTS[key].label)}
                  onClick={() => theme.set("accent", key)}
                  className={cn(
                    "h-6 w-6 rounded-full border-2 transition-[box-shadow,scale] duration-200 ease-out active:scale-[0.94]",
                    "focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring/50",
                    theme.accent === key
                      ? "border-popover shadow-[0_0_0_2px_hsl(var(--foreground))]"
                      : "border-transparent",
                  )}
                  style={{ background: `hsl(${ACCENTS[key][theme.resolved]})` }}
                />
              ))}
              <CustomSwatch />
            </div>
          </div>
          {theme.accent === "custom" && (
            <div className="flex justify-end">
              <HexInput />
            </div>
          )}

          <Field label={`${t("Density")} · ${t(DENSITY_LABELS[theme.density])}`}>
            <Segmented
              value={theme.density}
              onChange={(v) => theme.set("density", v)}
              options={DENSITIES.map((d, i) => ({
                value: d,
                title: t(DENSITY_LABELS[d]),
                label: (
                  <>
                    <DensityGlyph step={i} />
                    <span className="truncate">{t(DENSITY_LABELS[d])}</span>
                  </>
                ),
              }))}
            />
            <p className="mt-1.5 text-[11px] leading-relaxed text-subtle">{t(DENSITY_NOTES[theme.density])}</p>
          </Field>

          <div className="mt-5 space-y-4 border-t border-border pt-4">
            <Row
              id="appearance-size"
              title={`${t("Interface size")} · ${t(activeScale.label)} ${Math.round(scale * 100)}%`}
              detail={t("Ctrl and + / - / 0 step through these.")}
            >
              <div
                role="radiogroup"
                aria-labelledby="appearance-size"
                className="flex shrink-0 rounded-lg border border-border bg-background p-[2px]"
              >
                {UI_SCALES.map((s, i) => (
                  <button
                    key={s.value}
                    type="button"
                    role="radio"
                    aria-checked={scale === s.value}
                    title={`${t(s.label)} · ${Math.round(s.value * 100)}%`}
                    onClick={() => setScale(s.value)}
                    style={{ fontSize: `${10 + i * 2}px` }}
                    className={cn(
                      "h-7 w-10 rounded-md font-medium transition-colors duration-150",
                      "focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring/50",
                      scale === s.value ? "bg-elevated text-foreground" : "text-subtle hover:text-muted-foreground",
                    )}
                  >
                    Aa
                  </button>
                ))}
              </div>
            </Row>

            <Row id="appearance-motion" title={t("Animations")} detail={t("Off cuts every transition to a single frame.")}>
              <Switch
                on={theme.animations}
                labelledBy="appearance-motion"
                onToggle={() => theme.set("animations", !theme.animations)}
              />
            </Row>
          </div>
        </Section>

        <Section hidden={tab !== "reading"}>
          <Field label={t("Article font")}>
            <div role="radiogroup" aria-label={t("Article font")} className="grid grid-cols-2 gap-1.5">
              {READER_FONTS.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  role="radio"
                  aria-checked={theme.font === f.key}
                  onClick={() => theme.set("font", f.key)}
                  title={t(f.note)}
                  className={cn(
                    "row flex items-baseline gap-2 border px-2.5 py-2 text-left transition-colors duration-150",
                    theme.font === f.key
                      ? "border-system bg-elevated text-foreground"
                      : "border-border text-muted-foreground hover:bg-secondary",
                  )}
                >
                  <span className="text-[17px] leading-none" style={{ fontFamily: f.stack }}>
                    Aa
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[12px] font-medium" style={{ fontFamily: f.stack }}>
                      {t(f.label)}
                    </span>
                    <span className="block truncate text-[10.5px] text-subtle">{t(f.note)}</span>
                  </span>
                </button>
              ))}
              <button
                type="button"
                role="radio"
                aria-checked={theme.font === "system"}
                aria-expanded={fontListOpen}
                onClick={() => {
                  if (theme.systemFont) theme.set("font", "system")
                  setFontListOpen((v) => !v || !theme.systemFont)
                }}
                title={t("Use a font installed on this computer")}
                className={cn(
                  "row flex items-baseline gap-2 border px-2.5 py-2 text-left transition-colors duration-150",
                  theme.font === "system"
                    ? "border-system bg-elevated text-foreground"
                    : "border-border text-muted-foreground hover:bg-secondary",
                )}
              >
                <span
                  className="text-[17px] leading-none"
                  style={theme.systemFont ? { fontFamily: systemStack(theme.systemFont) } : undefined}
                >
                  Aa
                </span>
                <span className="min-w-0">
                  <span
                    className="block truncate text-[12px] font-medium"
                    style={theme.systemFont ? { fontFamily: systemStack(theme.systemFont) } : undefined}
                  >
                    {theme.systemFont || t("From this computer")}
                  </span>
                  <span className="block truncate text-[10.5px] text-subtle">
                    {theme.systemFont ? `${t("Installed font")} · ${t("Change")}` : t("Any installed font")}
                  </span>
                </span>
              </button>
            </div>
            {fontListOpen && (
              <SystemFontList
                value={theme.font === "system" ? theme.systemFont : ""}
                onPick={(family) => {
                  theme.set("systemFont", family)
                  theme.set("font", "system")
                }}
              />
            )}
          </Field>

          <Field label={t("Article text size")}>
            <Segmented
              value={theme.fontSize}
              onChange={(v) => theme.set("fontSize", v)}
              options={READER_SIZES.map((size, i) => ({
                value: size,
                label: "Aa",
                title: `${Math.round(size * 100)}%`,
                style: { fontSize: `${10 + i * 1.6}px` },
              }))}
            />
          </Field>

          <Field label={t("Line width")}>
            <Segmented
              value={theme.lineWidth}
              onChange={(v) => theme.set("lineWidth", v)}
              options={(Object.keys(LINE_WIDTHS) as (keyof typeof LINE_WIDTHS)[]).map((k) => ({
                value: k,
                label: t(LINE_WIDTH_LABELS[k]),
                title: t("{count} characters", { count: LINE_WIDTHS[k] }),
              }))}
            />
          </Field>

          <Field label={t("Text direction")}>
            <Segmented
              value={theme.direction}
              onChange={(v) => theme.set("direction", v)}
              options={[
                { value: "ltr", label: t("Left to right") },
                { value: "rtl", label: t("Right to left") },
              ]}
            />
          </Field>

          <FeedReadingList sources={sources} />
        </Section>

        <Section title={t("Translation")} hidden={tab !== "reading"}>
          <TranslationSettings on={prefs.translate} onToggle={() => onPrefs({ ...prefs, translate: !prefs.translate })} />
        </Section>

        <Section id="settings-home" hidden={tab !== "home"}>
          <HomeSettings
            home={home}
            setHome={setHome}
            saveList={saveList}
            groups={groups}
            sources={sources}
            onChanged={onHomeChanged}
            Field={Field}
            Segmented={Segmented}
          />
        </Section>

        <Section hidden={tab !== "feeds"}>
          <Field label={t("Check for new articles")}>
            <Segmented
              value={prefs.refreshMinutes}
              onChange={(v) => onPrefs({ ...prefs, refreshMinutes: v })}
              options={REFRESH_CHOICES.map((m) => ({
                value: m,
                label: m === 0 ? t("Off") : m < 60 ? t("{count}m", { count: m }) : t("{count}h", { count: m / 60 }),
                title: m === 0 ? t("Only when you press {key}", { key: "r" }) : t("Every {count} minutes", { count: m }),
              }))}
            />
            <p className="mt-1.5 text-[11px] text-subtle">
              {prefs.refreshMinutes === 0
                ? t("Manual only. Press {key}, or the refresh button.", { key: "r" })
                : t("Last checked {when}.", { when: sinceLabel(lastChecked) })}
            </p>
          </Field>

          <Field label={t("After a refresh")}>
            <Segmented
              value={prefs.quietRefresh ? "changed" : "all"}
              onChange={(v) => onPrefs({ ...prefs, quietRefresh: v === "changed" })}
              options={[
                { value: "changed", label: t("Update what changed") },
                { value: "all", label: t("Reload everything") },
              ]}
            />
            <p className="mt-1.5 text-[11px] leading-relaxed text-subtle">
              {prefs.quietRefresh
                ? t("A refresh with nothing new updates the feed list only, and a hidden window catches up when it is shown. Uses less CPU.")
                : t("Every refresh reloads the feed list, the articles and home, even with nothing new.")}
            </p>
          </Field>

          <Field label={t("Order")}>
            <Segmented
              value={prefs.feedSort}
              onChange={(v) => {
                onPrefs({ ...prefs, feedSort: v })
                void api.setSetting("feed_sort", v).then(onSortChanged)
              }}
              options={[
                { value: "manual", label: t("As imported") },
                { value: "alpha", label: t("Alphabetical") },
              ]}
            />
          </Field>

          <Field label={t("Read feeds")}>
            <Segmented
              value={prefs.hideReadFeeds ? "hide" : "show"}
              onChange={(v) => onPrefs({ ...prefs, hideReadFeeds: v === "hide" })}
              options={[
                { value: "show", label: t("Show") },
                { value: "hide", label: t("Hide") },
              ]}
            />
            <p className="mt-1.5 text-[11px] leading-relaxed text-subtle">
              {prefs.hideReadFeeds
                ? t("The sidebar lists only feeds with unread articles. A feed comes back when new articles arrive. Feeds that failed to update stay.")
                : t("The sidebar lists every feed, read or not.")}
            </p>
          </Field>

          <Field label={t("After Mark all as read")}>
            <Segmented
              value={prefs.afterMarkAll}
              onChange={(v) => onPrefs({ ...prefs, afterMarkAll: v })}
              options={[
                { value: "stay", label: t("Stay here") },
                { value: "next", label: t("Next unread feed") },
              ]}
            />
            <p className="mt-1.5 text-[11px] leading-relaxed text-subtle">
              {prefs.afterMarkAll === "next"
                ? t("Marking a feed read opens the next feed in the sidebar with unread articles. In a folder, the next folder.")
                : hintFor("nextFeed") ? (
                    tx("Or press {key} for the next unread feed at any time.", {
                      key: <kbd className="font-mono text-foreground">{hintFor("nextFeed")}</kbd>,
                    })
                  ) : (
                    t("Stays on the feed you marked read.")
                  )}
            </p>
          </Field>

          <Field label={t("Full articles")}>
            <Segmented
              value={prefs.fullArticles ? "always" : "ask"}
              onChange={(v) => onPrefs({ ...prefs, fullArticles: v === "always" })}
              options={[
                { value: "ask", label: t("When I ask") },
                { value: "always", label: t("Always load") },
              ]}
            />
            <p className="mt-1.5 text-[11px] leading-relaxed text-subtle">
              {prefs.fullArticles
                ? t("Opening an article that looks like a summary loads the rest from its website, in every feed.")
                : t("Some feeds send only a summary. The article then offers to load the rest from its website.")}
            </p>
          </Field>

          <Field label={t("YouTube videos")}>
            <Segmented
              value={prefs.youtubeInline ? "inline" : "browser"}
              onChange={(v) => onPrefs({ ...prefs, youtubeInline: v === "inline" })}
              options={[
                { value: "browser", label: t("Open in browser") },
                { value: "inline", label: t("Play here") },
              ]}
            />
            <p className="mt-1.5 text-[11px] leading-relaxed text-subtle">
              {t(
                "Playing here embeds YouTube's own player, so Google sees the view. The privacy-enhanced domain is used either way.",
              )}
            </p>
          </Field>

          <Field label="OPML">
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={importOpml}
                disabled={busy !== null}
                className="row flex h-9 items-center justify-center gap-2 border border-border text-[12px] text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-50"
              >
                <Upload size={13} />
                {t("Import OPML")}
              </button>
              <button
                type="button"
                onClick={exportOpml}
                disabled={busy !== null}
                className="row flex h-9 items-center justify-center gap-2 border border-border text-[12px] text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-50"
              >
                <Download size={13} />
                {t("Export OPML")}
              </button>
            </div>
          </Field>
          {note && <p className="animate-rise mt-2 text-[11px] text-subtle">{note}</p>}
        </Section>

        {stats && (
          <Section title={t("Library")} hidden={tab !== "feeds"}>
            <dl className="grid grid-cols-2 gap-y-2 text-[12px]">
              {[
                [t("Feeds"), stats.sources.toLocaleString(locale())],
                [t("Articles"), stats.items.toLocaleString(locale())],
                [t("Unread"), stats.unread.toLocaleString(locale())],
                [t("Starred"), stats.starred.toLocaleString(locale())],
              ].map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="tabular text-right text-foreground">{v}</dd>
                </div>
              ))}
            </dl>
          </Section>
        )}

        <Section hidden={tab !== "keys"}>
          <ShortcutSettings />
        </Section>

        <Section hidden={tab !== "storage"}>
          <StorageSettings
            confirm={confirm}
            onChanged={() => {
              onImported()
              api.stats().then(setStats).catch(() => undefined)
            }}
          />
        </Section>

        <Section hidden={tab !== "background"}>
          <BackgroundPrefs />
        </Section>

        <Section hidden={tab !== "agents"}>
          <AgentSettings confirm={confirm} />
        </Section>

          </div>
        </div>
      </div>
    </div>
  )
}
