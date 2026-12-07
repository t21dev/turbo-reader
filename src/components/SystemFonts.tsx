import { useEffect, useState } from "react"
import { Check, Search } from "lucide-react"
import { api } from "@/lib/api"
import { systemStack } from "@/lib/theme"
import { cn } from "@/lib/utils"
import { locale, t } from "@/lib/i18n"

/** Asked once a session: the list only changes when a font is installed. */
let cached: Promise<string[]> | null = null
function loadFonts(): Promise<string[]> {
  cached ??= api.systemFonts().catch(() => {
    cached = null
    return []
  })
  return cached
}

/**
 * The fonts installed on this computer, each name drawn in its own face, with
 * a filter. Issue #10. Used in Settings > Reading and in the article's Font
 * menu. Rows off screen skip layout, so a few hundred faces cost little.
 */
export function SystemFontList({
  value,
  onPick,
  compact = false,
}: {
  /** The family in use, or "" for none. */
  value: string
  onPick: (family: string) => void
  /** The menu's narrower version. */
  compact?: boolean
}) {
  const [fonts, setFonts] = useState<string[] | null>(null)
  const [query, setQuery] = useState("")
  useEffect(() => {
    let live = true
    void loadFonts().then((f) => live && setFonts(f))
    return () => {
      live = false
    }
  }, [])

  const q = query.trim().toLowerCase()
  const shown = fonts?.filter((f) => f.toLowerCase().includes(q)) ?? []

  return (
    <div
      className={cn(
        "flex flex-col gap-0.5 rounded-lg border border-border bg-background p-1",
        compact ? "mt-1" : "mt-2",
      )}
    >
      <div className="relative">
        <Search size={13} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-subtle" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            // Escape clears the filter first, before closing what holds it.
            if (e.key === "Escape" && query) {
              e.preventDefault()
              e.stopPropagation()
              e.nativeEvent.stopImmediatePropagation()
              setQuery("")
            }
          }}
          placeholder={
            fonts
              ? t("Search {count} installed fonts", { count: fonts.length.toLocaleString(locale()) })
              : t("Looking for installed fonts")
          }
          aria-label={t("Search installed fonts")}
          spellCheck={false}
          autoComplete="off"
          className="h-7 w-full rounded-md border border-transparent bg-secondary pl-7 pr-2 text-[12px] outline-hidden transition-colors duration-150 ease-out placeholder:text-subtle focus:border-system"
        />
      </div>
      <div
        role="listbox"
        aria-label={t("Installed fonts")}
        className={cn("overflow-y-auto overscroll-contain", compact ? "max-h-[180px]" : "max-h-[240px]")}
      >
        {fonts !== null && shown.length === 0 && (
          <p className="px-2 py-2 text-[12px] text-subtle">
            {fonts.length === 0 ? t("No installed fonts could be listed on this computer.") : t("No installed font matches.")}
          </p>
        )}
        {shown.map((f) => (
          <button
            key={f}
            type="button"
            role="option"
            aria-selected={f === value}
            onClick={() => onPick(f)}
            title={f}
            className={cn(
              "row flex w-full items-center gap-2 px-2 text-left [contain-intrinsic-size:auto_32px] [content-visibility:auto]",
              compact ? "h-7 text-[13px]" : "h-8 text-[14px]",
              f === value ? "bg-elevated text-foreground" : "text-muted-foreground hover:bg-secondary hover:text-foreground",
            )}
          >
            <span className="min-w-0 flex-1 truncate" style={{ fontFamily: systemStack(f) }}>
              {f}
            </span>
            {f === value && <Check size={12} className="shrink-0 text-system" />}
          </button>
        ))}
      </div>
    </div>
  )
}
