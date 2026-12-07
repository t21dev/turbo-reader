import { useEffect, useState } from "react"
import { AlertTriangle, Plus, RotateCcw, Search, X } from "lucide-react"
import {
  ACTIONS,
  FIXED,
  actionFor,
  addKey,
  comboOf,
  hasCommandModifier,
  isChanged,
  isReserved,
  keyCaps,
  removeKey,
  resetAction,
  resetAll,
  useBindings,
  type Action,
  type ActionId,
  WHERE_LABELS,
} from "@/lib/keymap"
import { t, tx } from "@/lib/i18n"
import { cn } from "@/lib/utils"

/** A combo as key caps, the shortcut sheet's kbd style. */
function Caps({ combo, dim = false }: { combo: string; dim?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1">
      {keyCaps(combo).map((c, i) => (
        <kbd
          key={i}
          className={cn(
            "inline-block min-w-[1.6rem] rounded-md border border-border bg-background px-1.5 py-0.5 text-center font-mono text-[10.5px]",
            dim ? "text-subtle" : "text-foreground",
          )}
        >
          {c}
        </kbd>
      ))}
    </span>
  )
}

/** What a key press while recording turned into, before it is saved. */
type Pending = { combo: string; owner: ActionId } | { combo: string; reserved: true } | null

/**
 * Settings > Shortcuts. Issue #9. Every one-key action, and the Ctrl/Cmd
 * ones, can take other keys, more than one, or none. A key that already runs
 * something else is named before it moves. Escape, full screen and the
 * interface size stay fixed.
 */
export function ShortcutSettings() {
  const bindings = useBindings()
  const [query, setQuery] = useState("")
  // A key pressed in the search box: find what it does.
  const [keyQuery, setKeyQuery] = useState<string | null>(null)
  const [changedOnly, setChangedOnly] = useState(false)
  const [selected, setSelected] = useState<ActionId>("next")
  const [recording, setRecording] = useState(false)
  const [pending, setPending] = useState<Pending>(null)

  const changedCount = ACTIONS.filter((a) => isChanged(a.id)).length
  const q = query.trim().toLowerCase()
  const matches = (a: Action) => {
    if (changedOnly && !isChanged(a.id)) return false
    if (keyQuery) return bindings[a.id].includes(keyQuery)
    if (!q) return true
    return (
      a.label.toLowerCase().includes(q) ||
      t(a.label).toLowerCase().includes(q) ||
      a.group.toLowerCase().includes(q) ||
      t(a.group).toLowerCase().includes(q) ||
      bindings[a.id].some((k) => k.toLowerCase() === q || keyCaps(k).join(" ").toLowerCase() === q)
    )
  }
  const groups = [...new Set(ACTIONS.map((a) => a.group))]
    .map((g) => ({ g, actions: ACTIONS.filter((a) => a.group === g && matches(a)) }))
    .filter((x) => x.actions.length > 0)
  const fixed = changedOnly || keyQuery ? [] : FIXED.filter((f) => !q || f.label.toLowerCase().includes(q) || t(f.label).toLowerCase().includes(q))

  const action = ACTIONS.find((a) => a.id === selected)!

  // Recording: the next key press is the new key. Captured before anything
  // else, so Escape cancels here instead of closing Settings.
  useEffect(() => {
    if (!recording) return
    const onKey = (ev: KeyboardEvent) => {
      ev.preventDefault()
      ev.stopPropagation()
      ev.stopImmediatePropagation()
      if (ev.key === "Escape") {
        setRecording(false)
        setPending(null)
        return
      }
      const combo = comboOf(ev)
      if (!combo) return
      if (isReserved(combo)) {
        setPending({ combo, reserved: true })
        return
      }
      const owner = actionFor(combo)
      if (owner && owner !== selected) {
        setPending({ combo, owner })
        setRecording(false)
        return
      }
      addKey(selected, combo)
      setPending(null)
      setRecording(false)
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [recording, selected])

  function pick(id: ActionId) {
    setSelected(id)
    setRecording(false)
    setPending(null)
  }

  const ownerLabel = (id: ActionId) => {
    const label = ACTIONS.find((a) => a.id === id)?.label
    return label ? t(label) : id
  }

  return (
    <div className="flex items-start gap-5">
      <div className="min-w-0 flex-1">
        <div className="mb-3 flex items-center gap-2">
          <div className="relative flex-1">
            <Search size={13} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-subtle" />
            {keyQuery ? (
              <div className="flex h-8 items-center gap-2 rounded-lg border border-system bg-secondary pl-7 pr-1 text-[12px] text-muted-foreground">
                <span className="flex-1">
                  {tx("What {key} does", { key: <Caps combo={keyQuery} /> })}
                </span>
                <button
                  type="button"
                  onClick={() => setKeyQuery(null)}
                  aria-label={t("Clear the key")}
                  className="row grid h-6 w-6 place-items-center text-subtle hover:bg-elevated hover:text-foreground"
                >
                  <X size={12} />
                </button>
              </div>
            ) : (
              <input
                id="shortcut-search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    if (query) {
                      e.preventDefault()
                      e.stopPropagation()
                      e.nativeEvent.stopImmediatePropagation()
                      setQuery("")
                    }
                    return
                  }
                  // A key that cannot be typed (Ctrl K, an arrow) asks what it does.
                  const combo = comboOf(e.nativeEvent)
                  const typed = !hasCommandModifier(combo ?? "") && (e.key.length === 1 || /^(Backspace|Delete|ArrowLeft|ArrowRight|Home|End|Tab|Enter)$/.test(e.key))
                  if (!combo || typed) return
                  e.preventDefault()
                  setQuery("")
                  setKeyQuery(combo)
                }}
                placeholder={t("Search commands, or press a key to see what it does")}
                spellCheck={false}
                autoComplete="off"
                className="h-8 w-full rounded-lg border border-border bg-background/60 pl-7 pr-2 text-[12px] outline-hidden transition-colors duration-150 ease-out placeholder:text-subtle focus:border-system"
              />
            )}
          </div>
          <div role="radiogroup" aria-label={t("Show")} className="grid shrink-0 grid-cols-2 gap-0.5 rounded-lg border border-border bg-background p-[2px]">
            {([false, true] as const).map((only) => (
              <button
                key={String(only)}
                type="button"
                role="radio"
                aria-checked={changedOnly === only}
                onClick={() => setChangedOnly(only)}
                className={cn(
                  "flex h-7 items-center justify-center rounded-md px-2.5 text-[11.5px] font-medium",
                  "transition-[background-color,color] duration-150 ease-out",
                  "focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring/50",
                  changedOnly === only ? "bg-elevated text-foreground" : "text-subtle hover:text-muted-foreground",
                )}
              >
                {only ? t("Changed · {count}", { count: changedCount }) : t("All")}
              </button>
            ))}
          </div>
        </div>

        {groups.length === 0 && fixed.length === 0 && (
          <p className="px-2.5 py-3 text-[12px] text-subtle">
            {keyQuery ? t("That key does nothing yet.") : changedOnly ? t("No shortcut has been changed.") : t("No command matches.")}
          </p>
        )}

        <div role="listbox" aria-label={t("Commands")} className="space-y-3">
          {groups.map(({ g, actions }) => (
            <section key={g}>
              <h4 className="mb-1 px-2.5 text-[11px] font-medium uppercase tracking-wider text-subtle">{t(g)}</h4>
              {actions.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  role="option"
                  aria-selected={selected === a.id}
                  onClick={() => pick(a.id)}
                  className={cn(
                    "row grid h-9 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-2.5 text-left",
                    "focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring/50",
                    selected === a.id ? "bg-elevated" : "hover:bg-secondary",
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span className={cn("truncate text-[12.5px]", selected === a.id ? "font-medium text-foreground" : "text-foreground/90")}>
                      {t(a.label)}
                    </span>
                    {isChanged(a.id) && (
                      <span aria-label={t("Changed")} title={t("Changed from the default")} className="h-1.5 w-1.5 shrink-0 rounded-full bg-system" />
                    )}
                  </span>
                  <span className="flex items-center gap-1.5">
                    {bindings[a.id].length === 0 ? (
                      <span className="text-[11px] text-subtle">{t("None")}</span>
                    ) : (
                      <>
                        <Caps combo={bindings[a.id][0]} />
                        {bindings[a.id].length > 1 && (
                          <span className="tabular text-[11px] text-subtle">+{bindings[a.id].length - 1}</span>
                        )}
                      </>
                    )}
                  </span>
                </button>
              ))}
            </section>
          ))}
          {fixed.length > 0 && (
            <section>
              <h4 className="mb-1 px-2.5 text-[11px] font-medium uppercase tracking-wider text-subtle">{t("Fixed")}</h4>
              {fixed.map((f) => (
                <div key={f.label} className="grid h-9 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-2.5">
                  <span className="truncate text-[12.5px] text-muted-foreground">{t(f.label)}</span>
                  <span className="flex items-center gap-1.5">
                    {f.keys.split(" ").map((k) => (
                      <Caps key={k} combo={k} dim />
                    ))}
                  </span>
                </div>
              ))}
            </section>
          )}
        </div>
      </div>

      <aside
        aria-label={t("Keys for {action}", { action: t(action.label) })}
        className="sticky top-0 flex w-[248px] shrink-0 flex-col gap-3 rounded-xl border border-border bg-background/40 p-4"
      >
        <div>
          <p className="text-[11px] text-subtle">
            {t(action.group)} · {t(WHERE_LABELS[action.where])}
          </p>
          <h4 className="mt-0.5 text-[14px] font-semibold tracking-tight text-foreground">{t(action.label)}</h4>
          <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">{t(action.detail)}</p>
        </div>

        <div className="space-y-1.5">
          <p className="text-[11px] font-medium uppercase tracking-wider text-subtle">{t("Keys")}</p>
          {bindings[action.id].length === 0 && !recording && (
            <p className="text-[11.5px] text-subtle">{t("No key. Add one below.")}</p>
          )}
          {bindings[action.id].map((k) => (
            <div key={k} className="flex h-9 items-center gap-2 rounded-lg border border-border bg-background pl-2 pr-1">
              <span className="flex-1">
                <Caps combo={k} />
              </span>
              <button
                type="button"
                onClick={() => removeKey(action.id, k)}
                className="row h-7 px-2 text-[11.5px] text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                {t("Remove")}
              </button>
            </div>
          ))}
          {recording && (
            <div
              role="status"
              className="flex h-9 items-center gap-2 rounded-lg border border-system bg-background pl-2 pr-2.5"
            >
              <span className="flex-1 text-[11.5px] text-muted-foreground">
                {pending && "reserved" in pending ? <Caps combo={pending.combo} /> : t("Press a key")}
              </span>
              <span className="text-[11px] text-subtle">{t("Esc cancels")}</span>
            </div>
          )}
          {pending && "reserved" in pending && (
            <p className="text-[11.5px] leading-relaxed text-subtle">
              {t("That key is kept for closing things, focus or the interface size. Try another.")}
            </p>
          )}
          {pending && "owner" in pending && (
            <div className="rounded-lg border border-system/40 bg-system/10 p-2.5">
              <p className="flex items-start gap-1.5 text-[12px] leading-snug text-foreground">
                <AlertTriangle size={13} className="mt-px shrink-0 text-system" />
                <span>
                  {t("{key} is {action} now.", { key: keyCaps(pending.combo).join("+"), action: ownerLabel(pending.owner) })}
                </span>
              </p>
              <div className="mt-2 flex gap-1">
                <button
                  type="button"
                  onClick={() => {
                    addKey(action.id, pending.combo)
                    setPending(null)
                  }}
                  className="row h-7 border border-system bg-elevated px-2.5 text-[12px] font-medium text-foreground hover:bg-secondary active:scale-[0.97]"
                >
                  {t("Move it here")}
                </button>
                <button
                  type="button"
                  onClick={() => setPending(null)}
                  className="row h-7 px-2.5 text-[12px] text-muted-foreground hover:bg-secondary hover:text-foreground"
                >
                  {t("Cancel")}
                </button>
              </div>
            </div>
          )}
          {!recording && (
            <button
              type="button"
              onClick={() => {
                setPending(null)
                setRecording(true)
              }}
              className="row flex h-8 items-center gap-1.5 border border-border px-2.5 text-[12px] text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              <Plus size={13} />
              {bindings[action.id].length === 0 ? t("Add a key") : t("Add another key")}
            </button>
          )}
        </div>

        <div className="space-y-1.5 border-t border-border pt-3">
          <p className="text-[11px] font-medium uppercase tracking-wider text-subtle">{t("Default")}</p>
          <div className="flex items-center gap-2">
            <span className="flex flex-1 flex-wrap items-center gap-1.5">
              {action.defaults.length === 0 ? (
                <span className="text-[11.5px] text-subtle">{t("None")}</span>
              ) : (
                action.defaults.map((k) => <Caps key={k} combo={k} dim />)
              )}
            </span>
            {isChanged(action.id) && (
              <button
                type="button"
                onClick={() => resetAction(action.id)}
                className="row h-7 px-2 text-[11.5px] text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                {t("Reset")}
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
          <p className="text-[11px] leading-relaxed text-subtle">{t("Saved on this computer and used at once.")}</p>
          {changedCount > 0 && (
            <button
              type="button"
              onClick={() => {
                resetAll()
                setPending(null)
                setRecording(false)
              }}
              title={t("Every shortcut back to its default")}
              className="row flex h-7 shrink-0 items-center gap-1 px-2 text-[11.5px] text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              <RotateCcw size={12} />
              {t("Reset all")}
            </button>
          )}
        </div>
      </aside>
    </div>
  )
}
