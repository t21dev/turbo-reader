import { accentHsl, useTheme, type Mode } from "@/lib/theme"
import { m, t } from "@/lib/i18n"
import { cn } from "@/lib/utils"

/** Each theme card renders in that theme's own tokens: the palette classes
    work on any element, and `light-preview` brings light back inside a dark
    window. */
type Look = { mode: Mode; label: string; note: string; scope: string; dark: boolean }

const LOOKS: Look[] = [
  { mode: "system", label: m("System"), note: m("Follows your computer"), scope: "", dark: false },
  { mode: "light", label: m("Light"), note: m("Bright and neutral"), scope: "light-preview", dark: false },
  { mode: "dark", label: m("Dark"), note: m("Easy at night"), scope: "dark", dark: true },
  { mode: "paper", label: m("Paper"), note: m("Warm, for long reads"), scope: "light-preview paper", dark: false },
  { mode: "linen", label: m("Linen"), note: m("Crisp and soft"), scope: "light-preview linen", dark: false },
  { mode: "nord", label: m("Nord"), note: m("Cool blue-grey"), scope: "dark nord", dark: true },
  { mode: "vampire", label: m("Vampire"), note: m("Deep purple night"), scope: "dark vampire", dark: true },
]

/** The gallery's rows: System, which is both, on its own, then the light
    themes and the dark ones, each under its own label. */
const GROUPS: { label: string | null; looks: Look[] }[] = [
  { label: null, looks: LOOKS.filter((l) => l.mode === "system") },
  { label: m("Light themes"), looks: LOOKS.filter((l) => l.mode !== "system" && !l.dark) },
  { label: m("Dark themes"), looks: LOOKS.filter((l) => l.dark) },
]

/** A small page of the app: a sidebar with the active feed, and a list. */
function Preview() {
  return (
    <div className="flex h-full gap-1.5 bg-background p-2">
      <div className="w-1/4 space-y-1 rounded-[3px] bg-card p-1">
        <div className="h-1 w-3/4 rounded-full bg-system" />
        <div className="h-1 w-full rounded-full bg-muted-foreground/40" />
        <div className="h-1 w-2/3 rounded-full bg-muted-foreground/40" />
      </div>
      <div className="flex-1 space-y-1.5 py-0.5">
        <div className="flex items-center gap-1">
          <div className="h-1 w-1 shrink-0 rounded-full bg-system" />
          <div className="h-1.5 w-2/3 rounded-full bg-foreground/80" />
        </div>
        <div className="h-1 w-full rounded-full bg-muted-foreground/40" />
        <div className="h-1 w-5/6 rounded-full bg-muted-foreground/40" />
        <div className="h-1 w-3/4 rounded-full bg-muted-foreground/40" />
      </div>
    </div>
  )
}

/**
 * The theme gallery: one card per theme, each a small window drawn in its own
 * palette with the reader's accent. Welcome and Settings > Appearance share it.
 */
export function ThemePicker({ className, size = "md" }: { className?: string; size?: "md" | "lg" }) {
  const theme = useTheme()
  // The scoped palettes reset `--system` to their default blue; the cards
  // show the accent the reader picked instead.
  const accent = (dark: boolean) =>
    ({ "--system": accentHsl(theme.accent, theme.customAccent, dark ? "dark" : "light") }) as React.CSSProperties
  return (
    <div
      role="radiogroup"
      aria-label={t("Theme")}
      className={cn("flex flex-col", size === "lg" ? "gap-4" : "gap-3", className)}
    >
      {GROUPS.map((g) => (
        <div key={g.label ?? "system"} role={g.label ? "group" : undefined} aria-label={g.label ? t(g.label) : undefined}>
          {g.label && (
            <p aria-hidden className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-subtle">
              {t(g.label)}
            </p>
          )}
          <div className={cn("grid grid-cols-3", size === "lg" ? "gap-3" : "gap-2")}>
            {g.looks.map((l) => {
              const on = theme.mode === l.mode
              return (
                <button
                  key={l.mode}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => theme.set("mode", l.mode)}
                  className={cn(
                    "row flex flex-col gap-2 border p-1.5 text-left transition-colors duration-150",
                    "focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring/50",
                    on ? "border-system bg-elevated" : "border-border hover:bg-secondary",
                  )}
                >
                  <span
                    aria-hidden
                    className={cn("block overflow-hidden rounded-[6px] border border-border", size === "lg" ? "h-16" : "h-14")}
                  >
                    {l.mode === "system" ? (
                      <span className="flex h-full">
                        <span className="light-preview block w-1/2 overflow-hidden" style={accent(false)}>
                          <Preview />
                        </span>
                        <span className="dark block w-1/2 overflow-hidden" style={accent(true)}>
                          <Preview />
                        </span>
                      </span>
                    ) : (
                      <span className={cn("block h-full", l.scope)} style={accent(l.dark)}>
                        <Preview />
                      </span>
                    )}
                  </span>
                  <span className="min-w-0 px-0.5">
                    <span className="block truncate text-[12px] font-medium text-foreground">{t(l.label)}</span>
                    <span className="block truncate text-[10.5px] text-subtle">{t(l.note)}</span>
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}
