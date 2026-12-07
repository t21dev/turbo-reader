import { useEffect } from "react"
import { X } from "lucide-react"
import { ACTIONS, FIXED, comboOf, keyHint, useBindings, type ActionId } from "@/lib/keymap"
import { t } from "@/lib/i18n"
import { useDismissible } from "@/lib/presence"
import { cn } from "@/lib/utils"

/** The sheet's groups, from the keys in use now. An action with no key is
    left out; the fixed keys sit with the group they belong to. */
function groups(bindings: Record<ActionId, string[]>) {
  const titles = [...new Set([...ACTIONS.map((a) => a.group), ...FIXED.map((f) => f.group)])]
  return titles.map((title) => ({
    title,
    keys: [
      ...ACTIONS.filter((a) => a.group === title && bindings[a.id].length > 0).map(
        (a) => [bindings[a.id].map(keyHint).join("  "), t(a.label)] as [string, string],
      ),
      ...FIXED.filter((f) => f.group === title).map(
        (f) => [f.keys.split(" ").map(keyHint).join("  "), t(f.label)] as [string, string],
      ),
    ],
  }))
}

export function Shortcuts({ onClose, onCustomize }: { onClose: () => void; onCustomize?: () => void }) {
  const { closing, dismiss } = useDismissible(onClose)
  const bindings = useBindings()

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape" || bindings.help.includes(comboOf(ev) ?? "")) dismiss()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [dismiss, bindings])

  return (
    <div
      className={cn(
        "absolute inset-0 z-60 grid place-items-center bg-black/50 p-6",
        closing ? "animate-fade-out" : "animate-fade",
      )}
      onClick={dismiss}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-title"
        className={cn(
          "w-full max-w-[620px] max-h-[calc(100vh-48px)] overflow-y-auto overflow-x-hidden overscroll-contain rounded-xl border border-border bg-popover shadow-float",
          closing ? "animate-pop-out" : "animate-pop",
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <h2 id="shortcuts-title" className="text-[14px] font-semibold tracking-tight">
            {t("Keyboard shortcuts")}
          </h2>
          <button
            type="button"
            onClick={dismiss}
            title={t("Close (Esc)")}
            className="row grid h-7 w-7 place-items-center text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            <X size={14} />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-x-7 gap-y-5 px-5 py-5">
          {groups(bindings).map((g) => (
            <section key={g.title}>
              <h3 className="mb-2 text-[11px] font-medium uppercase tracking-wider text-subtle">
                {t(g.title)}
              </h3>
              <dl className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5">
                {g.keys.map(([key, what]) => (
                  <div key={what} className="contents">
                    <dt>
                      <kbd className="inline-block min-w-[2.1rem] rounded-md border border-border bg-background px-1.5 py-0.5 text-center font-mono text-[10.5px] text-foreground">
                        {key}
                      </kbd>
                    </dt>
                    <dd className="text-[12px] text-muted-foreground">{what}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
        {onCustomize && (
          <div className="flex items-center justify-between border-t border-border px-5 py-3">
            <p className="text-[11.5px] text-subtle">{t("Every key here can be changed.")}</p>
            <button
              type="button"
              onClick={onCustomize}
              className="row h-8 px-3 text-[12px] text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              {t("Change shortcuts")}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
