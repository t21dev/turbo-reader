import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { Check, ChevronRight } from "lucide-react"
import { motionOff } from "@/lib/presence"
import { cn } from "@/lib/utils"

/** The menu's exit is shorter than a panel's; a dropdown that lingers feels
    unresponsive, because the next click is usually already on its way. */
const MENU_EXIT_MS = 110
/** Space between the trigger and the panel, and between the panel and the window's edge. */
const GAP = 6
const EDGE = 8

/** A dropdown anchored to its trigger. Scales up from the trigger on open and
    back down on close, and flips to the other side when it would run off the
    window. Escape closes it, as does a click anywhere outside. */
export function Menu({
  trigger,
  children,
  align = "end",
  width = 216,
  label,
  role = "menu",
}: {
  trigger: (props: { open: boolean; toggle: () => void }) => ReactNode
  children: ReactNode | ((close: () => void) => ReactNode)
  align?: "start" | "end"
  width?: number
  label?: string
  role?: "menu" | "dialog"
}) {
  const [open, setOpen] = useState(false)
  const [closing, setClosing] = useState(false)
  const [pos, setPos] = useState<{
    left: number
    width: number
    up: boolean
    top?: number
    bottom?: number
    maxHeight: number
  } | null>(null)
  const host = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const timer = useRef<number | null>(null)

  // The panel stays mounted while it animates out, so a close reads as a
  // close rather than the menu blinking out of existence.
  const close = useCallback(() => {
    if (timer.current !== null) return
    if (motionOff()) {
      setOpen(false)
      return
    }
    setClosing(true)
    timer.current = window.setTimeout(() => {
      timer.current = null
      setClosing(false)
      setOpen(false)
    }, MENU_EXIT_MS)
  }, [])

  const toggle = useCallback(() => {
    // A click on the trigger while the menu is still animating out means
    // "open it again". Treating it as another close swallowed the click.
    if (closing) {
      if (timer.current !== null) window.clearTimeout(timer.current)
      timer.current = null
      setClosing(false)
      return
    }
    if (open) close()
    else setOpen(true)
  }, [open, closing, close])

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current)
    },
    [],
  )

  useEffect(() => {
    if (!open || closing) return
    const inside = (target: EventTarget | null) =>
      !!target && (host.current?.contains(target as Node) || panel.current?.contains(target as Node))
    const onDown = (ev: MouseEvent) => {
      if (!inside(ev.target)) close()
    }
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.stopPropagation()
        close()
      }
    }
    // The panel floats over the page, so when what's under it scrolls, the
    // trigger moves away from it. Close, as a native dropdown does. Scrolling
    // inside the panel itself is fine.
    const onScroll = (ev: Event) => {
      if (!inside(ev.target)) close()
    }
    window.addEventListener("mousedown", onDown)
    window.addEventListener("keydown", onKey, true)
    window.addEventListener("scroll", onScroll, true)
    return () => {
      window.removeEventListener("mousedown", onDown)
      window.removeEventListener("keydown", onKey, true)
      window.removeEventListener("scroll", onScroll, true)
    }
  }, [open, closing, close])

  // The panel lives on <body> with fixed coordinates, so no scrolling or
  // clipped container (Settings, a dialog) can cut it off. It opens below
  // the trigger, or above it when the menu fits better there, never grows
  // past the window on that side (a long menu scrolls inside itself), and
  // stays inside the window's left and right edges on narrow windows.
  useLayoutEffect(() => {
    if (!open || closing || !host.current) return
    const place = () => {
      if (!host.current) return
      const r = host.current.getBoundingClientRect()
      const vw = window.innerWidth
      const vh = window.innerHeight
      const w = Math.min(width, vw - EDGE * 2)
      const natural = panel.current?.scrollHeight ?? 260
      const below = vh - r.bottom - GAP - EDGE
      const above = r.top - GAP - EDGE
      const up = below < natural && above > below
      const left =
        align === "end"
          ? Math.min(Math.max(EDGE, r.right - w), vw - w - EDGE)
          : Math.max(EDGE, Math.min(r.left, vw - w - EDGE))
      setPos({
        left,
        width: w,
        up,
        top: up ? undefined : r.bottom + GAP,
        bottom: up ? vh - r.top + GAP : undefined,
        maxHeight: Math.max(120, up ? above : below),
      })
    }
    place()
    window.addEventListener("resize", place)
    return () => window.removeEventListener("resize", place)
  }, [open, closing, width, align])

  useEffect(() => {
    if (!open) setPos(null)
  }, [open])

  return (
    <div ref={host} className="relative">
      {trigger({ open, toggle })}
      {open &&
        createPortal(
          <div
            ref={panel}
            role={role}
            aria-label={label}
            style={{
              left: pos?.left ?? 0,
              top: pos?.top,
              bottom: pos?.bottom,
              width: pos?.width ?? width,
              maxHeight: pos?.maxHeight,
              // Measured before it shows, so it never paints in the wrong spot.
              visibility: pos ? "visible" : "hidden",
            }}
            className={cn(
              "fixed z-70 overflow-y-auto overflow-x-hidden overscroll-contain rounded-xl border border-border bg-popover p-1 shadow-float",
              pos?.up ? "origin-bottom" : "origin-top",
              closing ? "animate-menu-out" : "animate-menu",
            )}
          >
            {typeof children === "function" ? children(close) : children}
          </div>,
          document.body,
        )}
    </div>
  )
}

export function MenuItem({
  icon,
  children,
  onClick,
  danger,
  disabled,
  hint,
  checked,
}: {
  icon?: ReactNode
  children: ReactNode
  onClick?: () => void
  danger?: boolean
  disabled?: boolean
  hint?: string
  /** An on/off option: a check at the end while it is on. */
  checked?: boolean
}) {
  return (
    <button
      type="button"
      role={checked === undefined ? "menuitem" : "menuitemcheckbox"}
      aria-checked={checked}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex h-8 w-full items-center gap-2.5 rounded-lg px-2 text-left text-[12.5px]",
        "transition-colors duration-100 ease-out disabled:opacity-40",
        danger
          ? "text-destructive hover:bg-destructive/12"
          : "text-muted-foreground hover:bg-secondary hover:text-foreground",
      )}
    >
      {icon && <span className="grid w-4 shrink-0 place-items-center">{icon}</span>}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {hint && <span className="tabular shrink-0 text-[10.5px] text-subtle">{hint}</span>}
      {checked && <Check size={12} className="shrink-0 text-system" />}
    </button>
  )
}

/** A nested list that opens in place, so the panel never has to float twice. */
export function MenuGroup({
  icon,
  label,
  children,
  defaultOpen,
}: {
  icon?: ReactNode
  label: string
  children: ReactNode
  defaultOpen?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen ?? false)
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={cn(
          "flex h-8 w-full items-center gap-2.5 rounded-lg px-2 text-left text-[12.5px]",
          "text-muted-foreground transition-colors duration-100 ease-out",
          "hover:bg-secondary hover:text-foreground",
        )}
      >
        {icon && <span className="grid w-4 shrink-0 place-items-center">{icon}</span>}
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <ChevronRight
          size={12}
          className={cn("shrink-0 transition-transform duration-200 ease-out", open && "rotate-90")}
        />
      </button>
      <div className="collapse-grid" data-open={open}>
        <div className="overflow-hidden">
          <div className="pb-1 pl-6 pr-1 pt-0.5">{children}</div>
        </div>
      </div>
    </div>
  )
}

export function MenuSeparator() {
  return <div className="my-1 h-px bg-border" />
}

/** A row of mutually exclusive choices, used for font and size pickers. */
export function MenuChoices<T extends string | number>({
  value,
  options,
  onChange,
  columns,
}: {
  value: T
  options: { value: T; label: string; style?: React.CSSProperties }[]
  onChange: (v: T) => void
  columns?: number
}) {
  return (
    <div
      className="grid gap-0.5"
      style={{ gridTemplateColumns: `repeat(${columns ?? 1}, minmax(0, 1fr))` }}
    >
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          onClick={() => onChange(o.value)}
          style={o.style}
          className={cn(
            "flex h-7 items-center justify-center rounded-md px-2 text-[12px]",
            "transition-[background-color,color,scale] duration-150 ease-out active:scale-[0.96]",
            value === o.value
              ? "bg-elevated text-foreground"
              : "text-subtle hover:bg-secondary hover:text-muted-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
