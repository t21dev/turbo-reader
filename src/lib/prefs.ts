import { t, tn } from "@/lib/i18n"
import { isTarget } from "@/lib/translate"

/** Preferences that are not about appearance and not about the home page. */
export type AppPrefs = {
  /** Minutes between automatic refreshes. 0 switches polling off. */
  refreshMinutes: number
  /** "manual" keeps the imported order, "alpha" sorts by name. Issue #539. */
  feedSort: "manual" | "alpha"
  /** Play YouTube videos inside the reader rather than in the browser. */
  youtubeInline: boolean
  /** Ask GitHub for a newer release at launch. */
  updateCheck: boolean
  /** After a refresh that brings nothing new, update the feed list only, and
      while the window is hidden, wait until it is shown. Off reloads every
      list after every refresh, as before. */
  quietRefresh: boolean
  /** After Mark all as read in a feed or folder, stay, or open the next one
      with unread articles. Issue #11. */
  afterMarkAll: "stay" | "next"
  /** In the sidebar, hide feeds with nothing unread, and folders whose feeds
      are all read. They come back when new articles arrive. Issue #17. */
  hideReadFeeds: boolean
  /** Load the full article when one that looks like a summary is opened, in
      every feed. Off asks in the article instead. Issue #18. */
  fullArticles: boolean
  /** Offer to translate articles. Off sends nothing to a translation service. */
  translate: boolean
  /** The language articles were last translated into, or null before the
      first time: then it is the language of the interface. */
  translateTo: string | null
}

export const REFRESH_CHOICES = [0, 15, 30, 60, 180] as const

export const PREF_DEFAULTS: AppPrefs = {
  refreshMinutes: 30,
  feedSort: "manual",
  youtubeInline: false,
  updateCheck: true,
  quietRefresh: true,
  afterMarkAll: "stay",
  hideReadFeeds: false,
  fullArticles: false,
  translate: false,
  translateTo: null,
}

const KEY = "turbo-prefs"

export function readPrefs(): AppPrefs {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return PREF_DEFAULTS
    const o = JSON.parse(raw) as Partial<AppPrefs>
    return {
      refreshMinutes: REFRESH_CHOICES.includes(o.refreshMinutes as never)
        ? o.refreshMinutes!
        : PREF_DEFAULTS.refreshMinutes,
      feedSort: o.feedSort === "alpha" ? "alpha" : "manual",
      youtubeInline: o.youtubeInline === true,
      updateCheck: o.updateCheck !== false,
      quietRefresh: o.quietRefresh !== false,
      afterMarkAll: o.afterMarkAll === "next" ? "next" : "stay",
      hideReadFeeds: o.hideReadFeeds === true,
      fullArticles: o.fullArticles === true,
      translate: o.translate === true,
      translateTo: isTarget(o.translateTo) ? o.translateTo : null,
    }
  } catch {
    return PREF_DEFAULTS
  }
}

export function writePrefs(prefs: AppPrefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs))
  } catch {
    /* storage blocked */
  }
}

/** "4 minutes ago", for the line under the refresh setting. */
export function sinceLabel(at: number | null): string {
  if (!at) return t("not yet this session")
  const mins = Math.floor((Date.now() - at) / 60_000)
  if (mins < 1) return t("just now")
  if (mins < 60) return tn(mins, "{count} minute ago", "{count} minutes ago")
  const hours = Math.floor(mins / 60)
  return hours === 1 ? t("an hour ago") : tn(hours, "{count} hour ago", "{count} hours ago")
}
