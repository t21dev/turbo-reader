// Joins class names like clsx and resolves Tailwind conflicts like
// tailwind-merge, so the last of two competing utilities wins.
export { cn } from "cn"
import { locale, t } from "@/lib/i18n"

/** Run `fn` once the page has nothing better to do, or after `timeout` ms at
    the latest. Returns a cancel function. Used to keep work that is not on
    screen yet out of the way of the first paint. */
export function whenIdle(fn: () => void, timeout = 1500): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(fn, { timeout })
    return () => window.cancelIdleCallback(id)
  }
  const id = window.setTimeout(fn, 200)
  return () => window.clearTimeout(id)
}

/** "now", "5m", "3h", "2d", then a short date, in the interface language. */
export function relativeTime(unixSeconds: number): string {
  const diff = Math.max(0, Date.now() / 1000 - unixSeconds)
  if (diff < 60) return t("now")
  if (diff < 3600) return t("{n}m", { n: Math.floor(diff / 60) })
  if (diff < 86400) return t("{n}h", { n: Math.floor(diff / 3600) })
  if (diff < 2592000) return t("{n}d", { n: Math.floor(diff / 86400) })
  return new Date(unixSeconds * 1000).toLocaleDateString(locale(), {
    month: "short",
    day: "numeric",
  })
}

export function hostOf(url?: string | null): string {
  if (!url) return ""
  try {
    return new URL(url).hostname.replace(/^www\./, "")
  } catch {
    return ""
  }
}
