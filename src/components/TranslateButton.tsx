import { useEffect, useMemo, useRef, useState } from "react"
import { Check, Languages, Loader2, RotateCcw, Search } from "lucide-react"
import { Menu, MenuItem, MenuSeparator } from "@/components/Menu"
import { t } from "@/lib/i18n"
import { languageName, targets } from "@/lib/translate"
import { cn } from "@/lib/utils"

const BUTTON = "row grid h-7 w-7 place-items-center hover:bg-secondary hover:text-foreground"

/** The reader toolbar's Translate: a menu of languages, or, while translation
    is off, a dimmed button that opens the setting for it. */
export function TranslateButton({
  on,
  to,
  busy,
  disabled,
  translated,
  onTranslate,
  onOriginal,
  onSetUp,
}: {
  on: boolean
  /** The language used last, offered first. */
  to: string
  busy: boolean
  /** The full article is on its way, and would replace a translation. */
  disabled: boolean
  /** The article on screen is a translation. */
  translated: boolean
  onTranslate: (to: string) => void
  onOriginal: () => void
  onSetUp: () => void
}) {
  if (!on) {
    const label = t("Translate (off, click to set up)")
    return (
      <button
        type="button"
        onClick={onSetUp}
        title={label}
        aria-label={label}
        data-translate="off"
        className={cn(BUTTON, "text-muted-foreground opacity-35 focus-visible:opacity-100")}
      >
        <Languages size={14} />
      </button>
    )
  }
  return (
    <Menu
      label={t("Translate")}
      role="dialog"
      width={232}
      trigger={({ open, toggle }) => (
        <button
          type="button"
          onClick={toggle}
          disabled={busy || disabled}
          title={t("Translate")}
          aria-label={t("Translate")}
          aria-haspopup="dialog"
          aria-expanded={open}
          data-translate={translated ? "translated" : "on"}
          className={cn(
            BUTTON,
            "disabled:opacity-35 disabled:hover:bg-transparent",
            open ? "bg-secondary text-foreground" : translated ? "text-system" : "text-muted-foreground",
          )}
        >
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Languages size={14} />}
        </button>
      )}
    >
      {(close) => (
        <>
          {translated ? (
            <MenuItem
              icon={<RotateCcw size={13} />}
              onClick={() => {
                close()
                onOriginal()
              }}
            >
              {t("Show original")}
            </MenuItem>
          ) : (
            <MenuItem
              icon={<Languages size={13} />}
              onClick={() => {
                close()
                onTranslate(to)
              }}
            >
              {t("Translate to {language}", { language: languageName(to) })}
            </MenuItem>
          )}
          <MenuSeparator />
          <LanguageList
            value={to}
            onPick={(code) => {
              close()
              onTranslate(code)
            }}
          />
        </>
      )}
    </Menu>
  )
}

function LanguageList({ value, onPick }: { value: string; onPick: (code: string) => void }) {
  const [query, setQuery] = useState("")
  const all = useMemo(targets, [])
  // The menu is invisible until it is placed, and cannot take focus before.
  const search = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const frame = requestAnimationFrame(() => search.current?.focus())
    return () => cancelAnimationFrame(frame)
  }, [])
  const q = query.trim().toLowerCase()
  const shown = all.filter((l) => l.name.toLowerCase().includes(q) || l.code.toLowerCase() === q)
  return (
    <>
      <div className="relative">
        <Search size={13} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-subtle" />
        <input
          ref={search}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && q && shown[0]) onPick(shown[0].code)
          }}
          placeholder={t("Search languages")}
          aria-label={t("Search languages")}
          spellCheck={false}
          autoComplete="off"
          className="h-7 w-full rounded-md border border-transparent bg-secondary pl-7 pr-2 text-[12px] outline-hidden transition-colors duration-150 ease-out placeholder:text-subtle focus:border-system"
        />
      </div>
      <div
        role="listbox"
        aria-label={t("Languages")}
        className="mt-1 h-[220px] overflow-y-auto overscroll-contain"
      >
        {shown.length === 0 && <p className="px-2 py-2 text-[12px] text-subtle">{t("No language matches.")}</p>}
        {shown.map((l) => (
          <button
            key={l.code}
            type="button"
            role="option"
            aria-selected={l.code === value}
            onClick={() => onPick(l.code)}
            className={cn(
              "row flex h-7 w-full items-center gap-2 px-2 text-left text-[12.5px]",
              l.code === value
                ? "bg-elevated text-foreground"
                : "text-muted-foreground hover:bg-secondary hover:text-foreground",
            )}
          >
            <span className="min-w-0 flex-1 truncate">{l.name}</span>
            {l.code === value && <Check size={12} className="shrink-0 text-system" />}
          </button>
        ))}
      </div>
    </>
  )
}
