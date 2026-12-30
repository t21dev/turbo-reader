import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Info, Keyboard, LayoutGrid, List as ListIcon, Search, Settings2, Menu as MenuIcon } from "lucide-react"
import { listen } from "@tauri-apps/api/event"
import { useStoreCopy, useUpdateCheck } from "@/lib/updates"
import { pickAndImportOpml } from "@/lib/opml"
import { openUrl } from "@tauri-apps/plugin-opener"
import { TitleBar } from "@/components/TitleBar"
import { NotificationBell } from "@/components/Notifications"
import { Menu, MenuItem, MenuSeparator } from "@/components/Menu"
import { Sidebar } from "@/components/Sidebar"
import { ArticleList } from "@/components/ArticleList"
import { CardGrid } from "@/components/CardGrid"
import { Reader } from "@/components/Reader"
import type { SettingsTab } from "@/components/SettingsPanel"
import { Home } from "@/components/Home"
import { HomeReader } from "@/components/HomeReader"
import { Prompt, type PromptSpec } from "@/components/Prompt"
import { AddFeedDialog } from "@/components/AddFeedDialog"
import { Toaster } from "@/components/Toaster"
import { attempt, notify, reason } from "@/lib/notify"
import { SidebarContextMenu, type Target } from "@/components/SidebarMenus"
import { readHomePrefs, writeHomePrefs, type HomePrefs } from "@/lib/home"
import { installScale } from "@/lib/scale"
import {
  api,
  INLINE_ICON,
  type Group,
  type HomeItem,
  type ItemFull,
  type ItemSummary,
  type Scope,
  type Source,
} from "@/lib/api"
import { readPrefs, writePrefs, type AppPrefs } from "@/lib/prefs"
import { defaultTarget } from "@/lib/translate"
import { cn, whenIdle } from "@/lib/utils"
import { useNavHistory } from "@/lib/navHistory"
import { nextUnread } from "@/lib/feedOrder"
import { actionFor, comboOf, hasCommandModifier, hintFor, titled, useBindings } from "@/lib/keymap"
import { LOAD_FULL_EVENT } from "@/components/Reader"
import { t, tn } from "@/lib/i18n"

// Panels that are not on the first screen load in their own chunk, so the
// launch has less script to parse. They are fetched once the app is idle, so
// opening one later is still instant.
const loadSettings = () => import("@/components/SettingsPanel")
const loadPalette = () => import("@/components/CommandPalette")
const loadAbout = () => import("@/components/AboutDialog")
const loadShortcuts = () => import("@/components/Shortcuts")
const loadWelcome = () => import("@/components/Welcome")
const SettingsPanel = lazy(() => loadSettings().then((m) => ({ default: m.SettingsPanel })))
const CommandPalette = lazy(() => loadPalette().then((m) => ({ default: m.CommandPalette })))
const AboutDialog = lazy(() => loadAbout().then((m) => ({ default: m.AboutDialog })))
const Shortcuts = lazy(() => loadShortcuts().then((m) => ({ default: m.Shortcuts })))
const Welcome = lazy(() => loadWelcome().then((m) => ({ default: m.Welcome })))

export default function App() {
  // Tooltips and menu hints show the reader's own keys.
  useBindings()
  const [groups, setGroups] = useState<Group[]>([])
  const [sources, setSources] = useState<Source[]>([])
  const [items, setItems] = useState<ItemSummary[]>([])
  const [current, setCurrent] = useState<ItemFull | null>(null)
  // Reading mode: just the article, with the sidebar and list out of the way.
  const [reading, setReading] = useState(false)
  useEffect(() => {
    if (!current) setReading(false)
  }, [current])

  const [scope, setScope] = useState<Scope>("all")
  const [scopeId, setScopeId] = useState<number | null>(null)
  // Kept between launches, like the view: whoever reads unread only wants it
  // still on after a restart. Issue #15.
  const [unreadOnly, setUnreadOnly] = useState(() => localStorage.getItem("turbo-unread-only") === "on")
  useEffect(() => {
    try {
      localStorage.setItem("turbo-unread-only", unreadOnly ? "on" : "off")
    } catch {
      /* storage blocked */
    }
  }, [unreadOnly])
  const [hideDuplicates, setHideDuplicates] = useState(true)
  const [sort, setSort] = useState<"newest" | "oldest">("newest")
  const [searchInput, setSearchInput] = useState("")
  const [search, setSearch] = useState("")

  const [busy, setBusy] = useState(false)
  /** Feeds being retried one at a time, so each control can show it. */
  const [retrying, setRetrying] = useState<Set<number>>(new Set())
  const [loading, setLoading] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  // Set when Settings is opened from home's Customize button.
  const [settingsFocus, setSettingsFocus] = useState<SettingsTab | undefined>(undefined)
  const [settingsSetting, setSettingsSetting] = useState<string | undefined>(undefined)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [aboutOpen, setAboutOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [view, setView] = useState<"cards" | "list">(
    () => (localStorage.getItem("turbo-view") as "cards" | "list") ?? "cards",
  )
  const [sidebarOpen, setSidebarOpen] = useState(
    () => localStorage.getItem("turbo-sidebar") !== "closed",
  )
  const [homePrefs, setHomePrefs] = useState<HomePrefs>(readHomePrefs)
  // Home opens on launch when it is enabled: the point of it is being the
  // first thing you see.
  const [atHome, setAtHome] = useState(() => readHomePrefs().enabled)
  // Home has its own layout, so the list/card view does not apply there.
  const onHomePage = atHome && homePrefs.enabled
  const [homeRevision, setHomeRevision] = useState(0)
  // Articles opened from home since the app started. One Set for the whole
  // session: home reads it whenever it reloads.
  const openedFromHome = useRef(new Set<number>()).current
  // An article opened from home in the panel over it, rather than leaving
  // home: its feed, which the full article does not carry, for unread counts.
  const [homeReading, setHomeReading] = useState<{ sourceId: number } | null>(null)
  // Leaving home, or the article going (hidden, say), closes the panel too.
  useEffect(() => {
    if (!onHomePage || !current) setHomeReading(null)
  }, [onHomePage, current])
  const [menuTarget, setMenuTarget] = useState<Target | null>(null)
  const [prompt, setPrompt] = useState<PromptSpec | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [prefs, setPrefs] = useState<AppPrefs>(readPrefs)
  // A newer release on GitHub, checked at launch unless switched off. Never
  // for the Microsoft Store copy, which the Store updates.
  const storeCopy = useStoreCopy()
  const update = useUpdateCheck(prefs.updateCheck && storeCopy === false)
  // When any feed was last checked, from the database, so it is right after a
  // restart and reflects scheduled refreshes as well as manual ones.
  const lastChecked = useMemo(() => {
    const newest = Math.max(0, ...sources.map((s) => s.lastFetched ?? 0))
    return newest > 0 ? newest * 1000 : null
  }, [sources])
  const searchTimer = useRef<number | null>(null)

  // The identity of the list on screen. Changing it means a different set of
  // articles, which is the signal the panes use to scroll back to the top.
  const scopeKey = `${scope}:${scopeId}:${unreadOnly}:${hideDuplicates}:${sort}:${search}`

  useEffect(() => installScale(), [])
  useEffect(
    () =>
      whenIdle(() => {
        for (const load of [loadSettings, loadPalette, loadAbout, loadShortcuts]) void load()
      }, 4000),
    [],
  )

  // Whether the feed list has loaded once, so the welcome screen for an empty
  // library never flashes up during an ordinary start.
  const [treeLoaded, setTreeLoaded] = useState(false)

  // Favicons stored inline, kept here rather than sent with every reload of
  // the feed list: they are most of its bytes and change only when an icon
  // lookup finds one ("icons-updated").
  const inlineIcons = useRef<Map<number, string> | null>(null)
  const loadTree = useCallback(async (opts?: { icons?: boolean }) => {
    const fresh = opts?.icons === true || inlineIcons.current === null
    const [g, s, ic] = await Promise.all([
      api.listGroups(),
      api.listSources(false),
      fresh ? api.sourceIcons() : null,
    ])
    if (ic) inlineIcons.current = new Map(ic)
    // A feed whose icon is not in the cache yet (just added, say): fetch again.
    if (s.some((x) => x.iconUrl === INLINE_ICON && !inlineIcons.current!.has(x.id))) {
      inlineIcons.current = new Map(await api.sourceIcons())
    }
    const cache = inlineIcons.current!
    const next = s.map((x) => (x.iconUrl === INLINE_ICON ? { ...x, iconUrl: cache.get(x.id) ?? null } : x))
    setGroups(g)
    setSources(next)
    setTreeLoaded(true)
    return { groups: g, sources: next }
  }, [])

  const loadItems = useCallback(async () => {
    setLoading(true)
    try {
      setItems(
        await api.listItems({
          scope,
          id: scopeId ?? undefined,
          unreadOnly,
          hideDuplicates,
          sort,
          search: search.trim() || undefined,
          limit: 300,
        }),
      )
    } finally {
      setLoading(false)
    }
  }, [scope, scopeId, unreadOnly, hideDuplicates, sort, search])

  useEffect(() => {
    void loadTree()
  }, [loadTree])

  // Refresh once when the window opens, if anything is stale. Guarded by a ref
  // so React 19's StrictMode double-mount doesn't fire two fetches.
  const didAutoFetch = useRef(false)
  useEffect(() => {
    if (didAutoFetch.current || sources.length === 0) return
    const stale = sources.some((s) => !s.lastFetched || Date.now() / 1000 - s.lastFetched > 900)
    if (!stale) return
    didAutoFetch.current = true
    // Once the first screen is in: a refresh stores articles under the same
    // database lock the first screen's queries wait for.
    whenIdle(() => void refresh())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sources.length])

  // Home opens at launch with the article list behind it, so the list loads
  // once home is in rather than alongside it. Leaving home first loads it then.
  const itemsLaunched = useRef(false)
  const deferredItems = useRef<(() => void) | null>(null)
  useEffect(() => {
    if (!itemsLaunched.current && onHomePage) {
      itemsLaunched.current = true
      const run = () => {
        deferredItems.current = null
        void loadItems()
      }
      const cancel = whenIdle(run)
      deferredItems.current = () => {
        cancel()
        run()
      }
      return cancel
    }
    itemsLaunched.current = true
    deferredItems.current = null
    void loadItems()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadItems])
  useEffect(() => {
    if (!onHomePage) deferredItems.current?.()
  }, [onHomePage])

  // Refreshing on a schedule happens in Rust (see spawn_refresh_schedule), so
  // it runs while the window is minimised and keeps time across restarts. The
  // page only listens, and tells the backend which interval was chosen.
  useEffect(() => {
    void api.setSetting("refresh_minutes", prefs.refreshMinutes)
  }, [prefs.refreshMinutes])

  // What a finished refresh reloads. Everything, unless "quiet refresh" is on
  // (Settings > Feeds, the default): then a refresh with nothing new updates
  // the feed list alone (last checked, failing feeds), since the articles and
  // home are as they were, and a hidden window waits until it is shown.
  const quietRefresh = useRef(prefs.quietRefresh)
  quietRefresh.current = prefs.quietRefresh
  const afterRefresh = useRef<(full: boolean) => void>(() => undefined)
  afterRefresh.current = (full) => {
    if (!full) {
      void loadTree()
      return
    }
    void Promise.all([loadTree(), loadItems()])
    setHomeRevision((n) => n + 1)
  }
  const pendingReload = useRef<"none" | "tree" | "full">("none")

  useEffect(() => {
    const started = listen("refresh-started", () => setBusy(true))
    // Icons are looked up after the articles land, so only the tree reloads.
    const icons = listen("icons-updated", () => void loadTree({ icons: true }))
    // The payload is the refresh's report, straight from Rust (snake_case),
    // or nothing when an AI agent changed something.
    const updated = listen<{ new_items?: number } | null>("feeds-updated", (ev) => {
      setBusy(false)
      const quiet = quietRefresh.current
      const full = !quiet || !ev.payload || (ev.payload.new_items ?? 1) > 0
      if (quiet && document.visibilityState === "hidden") {
        if (full) pendingReload.current = "full"
        else if (pendingReload.current === "none") pendingReload.current = "tree"
        return
      }
      afterRefresh.current(full)
    })
    const onVisible = () => {
      if (document.visibilityState !== "visible" || pendingReload.current === "none") return
      const full = pendingReload.current === "full"
      pendingReload.current = "none"
      afterRefresh.current(full)
    }
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      void started.then((off) => off())
      void updated.then((off) => off())
      void icons.then((off) => off())
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [loadTree])

  // The input stays instant; the query it drives is debounced, so typing
  // doesn't fire a round trip per keystroke.
  const onSearch = (q: string) => {
    setSearchInput(q)
    if (searchTimer.current) window.clearTimeout(searchTimer.current)
    searchTimer.current = window.setTimeout(() => setSearch(q), 180)
  }

  useEffect(
    () => () => {
      if (searchTimer.current) window.clearTimeout(searchTimer.current)
    },
    [],
  )

  /** For every Reader: its Translate button, or the way to switch it on. */
  const translation = {
    on: prefs.translate,
    to: prefs.translateTo ?? defaultTarget(),
    onTo: (to: string) => updatePrefs({ ...prefs, translateTo: to }),
    onSetUp: () => {
      setSettingsFocus("reading")
      setSettingsSetting("Translate articles")
      setSettingsOpen(true)
    },
  }

  function updatePrefs(next: AppPrefs) {
    setPrefs(next)
    writePrefs(next)
  }

  /* ----------------------------- feed admin ---------------------------- */

  /** "Always load full articles", from the prompt under a summary. */
  async function alwaysLoadFull(it: ItemFull) {
    await attempt(t("Changing the feed"), async () => {
      await api.updateSource(it.sourceId, { fullContent: true })
      setCurrent((prev) => (prev && prev.id === it.id ? { ...prev, loadFull: !prev.fullLoaded } : prev))
      await afterTreeChange()
    })
  }

  async function afterTreeChange() {
    await Promise.all([loadTree(), loadItems()])
    setHomeRevision((n) => n + 1)
  }

  /** Imported feeds are saved without articles, so fetch them straight away. */
  async function afterImport() {
    await Promise.all([loadTree(), loadItems()])
    await refresh()
  }

  // The welcome screen's starter feeds: subscribe to all at once, then say how
  // it went. Each subscription fetches its own articles.
  async function subscribeStarters(urls: string[]) {
    const results = await Promise.allSettled(urls.map((url) => api.addSource(url, null)))
    const failed = urls.filter((_, i) => results[i].status === "rejected")
    await afterTreeChange()
    const added = urls.length - failed.length
    if (added > 0) notify(tn(added, "Subscribed to {count} feed.", "Subscribed to {count} feeds."))
    if (failed.length > 0) {
      notify(t("Could not subscribe to {urls}. Try again later.", { urls: failed.join(", ") }), "error")
    }
    // Their icons arrive with the next refresh; start one now.
    if (added > 0) void refresh()
  }

  // The welcome steps start on an empty library and stay until finished, so
  // adding the first feed does not cut the remaining steps short.
  const [welcome, setWelcome] = useState(false)
  useEffect(() => {
    if (treeLoaded && sources.length === 0) setWelcome(true)
  }, [treeLoaded, sources.length])

  const sidebarActions = {
    retrySource: (s: Source) => void retrySource(s.id),

    renameSource: (s: Source) =>
      setPrompt({
        title: t("Rename feed"),
        field: { label: t("Name"), value: s.name },
        confirmLabel: t("Rename"),
        onConfirm: async (name) => {
          await api.updateSource(s.id, { name })
          await afterTreeChange()
        },
      }),

    moveSource: (s: Source, groupId: number | null) =>
      void attempt(t("Moving the feed"), async () => {
        await api.moveSource(s.id, groupId)
        await afterTreeChange()
      }),

    // A lower limit deletes articles, so it asks first and says how many.
    // A limit that removes nothing needs no confirmation.
    setKeepLimit: (s: Source, keepLimit: number) =>
      void attempt(t("Changing retention"), async () => {
        const removes = await api.retentionPreview(s.id, keepLimit)
        const apply = async () => {
          await api.updateSource(s.id, { keepLimit })
          await afterTreeChange()
        }
        if (removes === 0) return apply()
        setPrompt({
          title: t("Keep only the last {count} from {name}?", { count: keepLimit, name: s.name }),
          detail: tn(
            removes,
            "This removes {count} older article now, and keeps trimming as new ones arrive. Starred articles are always kept. This cannot be undone.",
            "This removes {count} older articles now, and keeps trimming as new ones arrive. Starred articles are always kept. This cannot be undone.",
          ),
          confirmLabel: t("Remove {count}", { count: removes }),
          destructive: true,
          onConfirm: apply,
        })
      }),

    toggleFullContent: (s: Source) =>
      void attempt(t("Changing the feed"), async () => {
        await api.updateSource(s.id, { fullContent: !s.fullContent })
        await afterTreeChange()
      }),

    togglePin: (s: Source) =>
      void attempt(s.pinned ? t("Unpinning") : t("Pinning"), async () => {
        await api.setPinned(s.id, !s.pinned)
        await afterTreeChange()
      }),

    deleteSource: (s: Source) =>
      setPrompt({
        title: t("Delete {name}?", { name: s.name }),
        detail: t(
          "The feed and every article it brought in are removed. Starred articles go too. This cannot be undone.",
        ),
        confirmLabel: t("Delete"),
        destructive: true,
        onConfirm: async () => {
          await api.deleteSource(s.id)
          if (scope === "source" && scopeId === s.id) select("all", null)
          await afterTreeChange()
        },
      }),

    renameGroup: (g: Group) =>
      setPrompt({
        title: t("Rename folder"),
        field: { label: t("Name"), value: g.name },
        confirmLabel: t("Rename"),
        onConfirm: async (name) => {
          await api.renameGroup(g.id, name)
          await afterTreeChange()
        },
      }),

    deleteGroup: (g: Group) =>
      setPrompt({
        title: t("Delete the folder {name}?", { name: g.name }),
        detail: t("Its feeds are kept and moved out of the folder. No articles are removed."),
        confirmLabel: t("Delete folder"),
        destructive: true,
        onConfirm: async () => {
          await api.deleteGroup(g.id)
          if (scope === "group" && scopeId === g.id) select("all", null)
          await afterTreeChange()
        },
      }),

    newGroup: () =>
      setPrompt({
        title: t("New folder"),
        field: { label: t("Name"), value: "", placeholder: t("Reading") },
        confirmLabel: t("Create"),
        onConfirm: async (name) => {
          await api.createGroup(name)
          await afterTreeChange()
        },
      }),
  }

  /** Fetch one failing feed again, and say how it went. The tree, the list,
      home and the bell all reload from the feeds-updated event. */
  async function retrySource(id: number) {
    if (retrying.has(id)) return
    const name = sources.find((x) => x.id === id)?.name ?? t("The feed")
    setRetrying((prev) => new Set(prev).add(id))
    try {
      const report = await api.fetchSource(id)
      const error = report.errors[0]?.[1]
      if (error) notify(t("{name} is still failing: {error}", { name, error }), "error")
      else
        notify(
          report.newItems > 0
            ? tn(
                report.newItems,
                "{name} is working again, with {count} new article.",
                "{name} is working again, with {count} new articles.",
                { name },
              )
            : t("{name} is working again.", { name }),
        )
    } catch (err) {
      notify(t("Retrying {name} failed: {error}", { name, error: reason(err) }), "error")
    } finally {
      setRetrying((prev) => {
        const next = new Set(prev)
        next.delete(id)
        return next
      })
    }
  }

  async function refresh() {
    setBusy(true)
    try {
      await api.fetchAll()
      // The refresh's "feeds-updated" reloads what changed. Reloading here as
      // well did all of it twice; quiet refresh leaves it to the event.
      if (!prefs.quietRefresh) {
        await Promise.all([loadTree(), loadItems()])
        setHomeRevision((n) => n + 1)
      }
    } catch (err) {
      notify(t("Refreshing failed: {error}", { error: String(err) }), "error")
    } finally {
      setBusy(false)
    }
  }

  function updateHomePrefs(next: HomePrefs) {
    setHomePrefs(next)
    writeHomePrefs(next)
  }

  /** Opening anything from home shows it in the panel over home, or leaves
      home for the reader when the reader prefers that. */
  async function openFromHome(it: HomeItem) {
    openedFromHome.add(it.id)
    if (homePrefs.openIn === "page") {
      setAtHome(false)
      await selectItem({ ...it, author: null } as ItemSummary)
      return
    }
    // Only once the article is in: before that, `current` may still be one
    // from the article view, and the panel would open on it.
    if (await selectItem({ ...it, author: null } as ItemSummary))
      setHomeReading({ sourceId: it.sourceId })
  }

  /** Closing the panel clears the article, and reloads home so the story
      just read shows as read. */
  function closeHomeReader() {
    setHomeReading(null)
    setCurrent(null)
    setHomeRevision((n) => n + 1)
  }

  /** Shows an article. True once it is on screen. */
  async function selectItem(it: ItemSummary): Promise<boolean> {
    const full = await attempt(t("Opening the article"), () => api.getItem(it.id))
    if (!full) return false
    setCurrent(full)
    if (!it.read) {
      if ((await attempt(t("Marking it read"), () => api.setRead([it.id], true))) === undefined) return true
      setItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, read: true } : x)))
      setSources((prev) =>
        prev.map((s) => (s.id === it.sourceId ? { ...s, unread: Math.max(0, s.unread - 1) } : s)),
      )
    }
    return true
  }

  async function toggleStar(id: number, starred: boolean) {
    if ((await attempt(starred ? t("Starring") : t("Unstarring"), () => api.setStarred(id, starred))) === undefined) return
    setItems((prev) => prev.map((x) => (x.id === id ? { ...x, starred } : x)))
    setCurrent((prev) => (prev && prev.id === id ? { ...prev, starred } : prev))
  }

  async function toggleRead(id: number, sourceId: number | undefined, read: boolean) {
    if ((await attempt(t("Changing read state"), () => api.setRead([id], read))) === undefined) return
    setItems((prev) => prev.map((x) => (x.id === id ? { ...x, read } : x)))
    setCurrent((prev) => (prev && prev.id === id ? { ...prev, read } : prev))
    if (sourceId !== undefined) {
      setSources((prev) =>
        prev.map((s) =>
          s.id === sourceId ? { ...s, unread: Math.max(0, s.unread + (read ? -1 : 1)) } : s,
        ),
      )
    }
  }

  /** Hiding has no undo in the interface, so it confirms. Enter accepts. */
  function hide(id: number) {
    const title = items.find((x) => x.id === id)?.title ?? current?.title ?? t("this article")
    setPrompt({
      title: t("Hide this article?"),
      detail: t("\"{title}\" will not appear in any list again, including search.", { title }),
      confirmLabel: t("Hide"),
      destructive: true,
      onConfirm: async () => {
        await api.setHidden([id], true)
        setItems((prev) => prev.filter((x) => x.id !== id))
        setCurrent((prev) => (prev && prev.id === id ? null : prev))
        await loadTree()
        setHomeRevision((n) => n + 1)
      },
    })
  }

  /** Marking everything read cannot be undone, so it says how many first. */
  async function markAllRead(olderThanDays?: number) {
    const before =
      olderThanDays === undefined
        ? undefined
        : Math.floor(Date.now() / 1000) - olderThanDays * 86400
    const filter = { scope, id: scopeId ?? undefined, before }
    const count = await attempt(t("Counting unread articles"), () => api.markAllReadPreview(filter))
    if (count === undefined) return
    if (count === 0) {
      notify(t("Nothing here is unread."))
      return
    }
    // Whole sentences for each case, so a translation can order them freely.
    const name = scopeName()
    const days = olderThanDays
    const detail =
      days === undefined
        ? name !== null
          ? t("Every unread article in {name}. This cannot be undone.", { name })
          : scope === "starred"
            ? t("Every unread article among your starred articles. This cannot be undone.")
            : t("Every unread article across every feed. This cannot be undone.")
        : name !== null
          ? tn(
              days,
              "Every unread article older than {count} day in {name}. This cannot be undone.",
              "Every unread article older than {count} days in {name}. This cannot be undone.",
              { name },
            )
          : scope === "starred"
            ? tn(
                days,
                "Every unread article older than {count} day among your starred articles. This cannot be undone.",
                "Every unread article older than {count} days among your starred articles. This cannot be undone.",
              )
            : tn(
                days,
                "Every unread article older than {count} day across every feed. This cannot be undone.",
                "Every unread article older than {count} days across every feed. This cannot be undone.",
              )
    setPrompt({
      title: tn(count, "Mark {count} article as read?", "Mark {count} articles as read?"),
      detail,
      confirmLabel: t("Mark as read"),
      destructive: true,
      onConfirm: async () => {
        await api.markAllRead(filter)
        const [tree] = await Promise.all([loadTree(), loadItems()])
        setHomeRevision((n) => n + 1)
        // Issue #11: on to the next feed or folder, if the reader asked for
        // that. Not after marking only the older ones: this one has unread
        // articles left.
        if (prefs.afterMarkAll === "next" && olderThanDays === undefined && (scope === "source" || scope === "group")) {
          goToUnreadFeed(1, tree)
        }
      },
    })
  }

  /** Open the next or previous feed with unread articles, in sidebar order.
      Pass the tree just loaded when the state has not caught up with it. */
  function goToUnreadFeed(dir: 1 | -1, tree?: { groups: Group[]; sources: Source[] }) {
    const g = tree?.groups ?? groups
    const target = nextUnread(g, tree?.sources ?? sources, onHomePage ? "all" : scope, onHomePage ? null : scopeId, dir)
    if (!target) {
      notify(t("Every feed is read."))
      return
    }
    // A feed in a closed folder: open the folder, so the sidebar shows where you are.
    const folder = target.scope === "source" ? (tree?.sources ?? sources).find((x) => x.id === target.id)?.groupId : null
    const closed = g.find((x) => x.id === folder && !x.expanded)
    if (closed) {
      setGroups((prev) => prev.map((x) => (x.id === closed.id ? { ...x, expanded: true } : x)))
      void api.setGroupExpanded(closed.id, true)
    }
    select(target.scope, target.id)
  }

  /** The reverse, for starting a feed or folder over. Also asks first: which
      articles were read cannot be recovered afterwards. */
  async function markAllUnread() {
    const filter = { scope, id: scopeId ?? undefined }
    const count = await attempt(t("Counting read articles"), () => api.markAllUnreadPreview(filter))
    if (count === undefined) return
    if (count === 0) {
      notify(t("Nothing here is read yet."))
      return
    }
    setPrompt({
      title: tn(count, "Mark {count} article as unread?", "Mark {count} articles as unread?"),
      detail: unreadDetail(),
      confirmLabel: t("Mark as unread"),
      destructive: true,
      onConfirm: async () => {
        await api.markAllUnread(filter)
        await Promise.all([loadTree(), loadItems()])
        setHomeRevision((n) => n + 1)
      },
    })
  }

  /** The feed or folder the current list comes from, for confirmations; null
      for starred and everything. */
  function scopeName(): string | null {
    return scope === "source"
      ? (sources.find((x) => x.id === scopeId)?.name ?? t("this feed"))
      : scope === "group"
        ? (groups.find((x) => x.id === scopeId)?.name ?? t("this folder"))
        : null
  }

  /** What marking everything unread does, for its confirmation. */
  function unreadDetail() {
    const name = scopeName()
    return name !== null
      ? t("Every read article in {name}. Hidden articles stay hidden. Which ones you had read cannot be recovered.", { name })
      : scope === "starred"
        ? t("Every read article among your starred articles. Hidden articles stay hidden. Which ones you had read cannot be recovered.")
        : t("Every read article across every feed. Hidden articles stay hidden. Which ones you had read cannot be recovered.")
  }

  /** The current list's name, shown above the cards. */
  const scopeTitle =
    scope === "source"
      ? (sources.find((x) => x.id === scopeId)?.name ?? t("Feed"))
      : scope === "group"
        ? (groups.find((x) => x.id === scopeId)?.name ?? t("Folder"))
        : scope === "starred"
          ? t("Starred")
          : unreadOnly
            ? t("Unread")
            : t("All articles")

  function select(nextScope: Scope, id: number | null) {
    setAtHome(false)
    // the Unread entry reuses the "all" scope with the filter switched on
    if (nextScope === "all" && id === -1) {
      setScope("all")
      setScopeId(null)
      setUnreadOnly(true)
    } else {
      setScope(nextScope)
      setScopeId(id)
      if (nextScope === "all") setUnreadOnly(false)
    }
    setCurrent(null)
  }

  function toggleSidebar() {
    setSidebarOpen((v) => {
      localStorage.setItem("turbo-sidebar", v ? "closed" : "open")
      return !v
    })
  }

  function toggleView() {
    const next = view === "cards" ? "list" : "cards"
    setView(next)
    localStorage.setItem("turbo-view", next)
  }

  // Back and forward, as in a browser: Alt+Left and Alt+Right (Cmd+[ and
  // Cmd+] on macOS) and the mouse's side buttons step through the places
  // visited: home, a feed or folder, unread only, and the article open there.
  type Place = { home: boolean; scope: Scope; id: number | null; unread: boolean; item: number | null }
  const nav = useNavHistory<Place>(
    { home: atHome, scope, id: scopeId, unread: unreadOnly, item: current?.id ?? null },
    useCallback((p: Place) => `${p.home}|${p.scope}|${p.id}|${p.unread}|${p.item}`, []),
    useCallback((p: Place) => {
      setAtHome(p.home)
      setScope(p.scope)
      setScopeId(p.id)
      setUnreadOnly(p.unread)
      if (p.item === null) setCurrent(null)
      else
        void api
          .getItem(p.item)
          .then(setCurrent)
          .catch(() => setCurrent(null))
    }, []),
  )
  useEffect(() => {
    // The side buttons arrive as mouseup with button 3 (back) and 4 (forward).
    const onMouse = (ev: MouseEvent) => {
      if (ev.button !== 3 && ev.button !== 4) return
      ev.preventDefault()
      if (ev.button === 3) nav.back()
      else nav.forward()
    }
    window.addEventListener("mouseup", onMouse)
    return () => window.removeEventListener("mouseup", onMouse)
  }, [nav])

  // Keyboard. Fluent Reader issue #592 asked for shortcuts and never got them.
  // Which key runs which action is the reader's choice (Settings > Shortcuts,
  // issue #9, src/lib/keymap.ts); Escape stays fixed. Nothing fires while a
  // text field has focus, except combos with Ctrl, Cmd or Alt.
  useEffect(() => {
    function onKey(ev: KeyboardEvent) {
      // While a dialog is open its keys are its own. Without this, pressing h
      // with a confirmation focused would act on the article behind it.
      if (prompt || addOpen || settingsOpen || shortcutsOpen || paletteOpen || aboutOpen) return
      const el = ev.target as HTMLElement | null
      const typing =
        el?.tagName === "INPUT" || el?.tagName === "TEXTAREA" || el?.isContentEditable === true
      // The panel over home closes itself on Escape, and the list's steps
      // would act on the list behind it, not on what is shown.
      const panel = homeReading !== null && onHomePage

      if (ev.key === "Escape") {
        if (typing) (el as HTMLInputElement).blur()
        else if (panel) return
        else if (reading) setReading(false)
        else if (current) setCurrent(null)
        return
      }

      const combo = comboOf(ev)
      if (!combo) return
      const action = actionFor(combo)
      if (!action) return
      // Combos with Ctrl, Cmd or Alt still work in a text field; Back and
      // Forward do not, as before.
      if (typing && (!hasCommandModifier(combo) || action === "back" || action === "forward")) return
      if (panel && (action === "next" || action === "prev" || action === "home" || action === "readingMode")) return
      if (action === "pageDown" || action === "pageUp") {
        // Home scrolls as a page does.
        if (onHomePage) return
        // Inside the article, PageDown and Space scroll it, as they always did.
        if (el?.closest("[data-reader-body]")) return
        // Space on a focused button presses it.
        if (combo.endsWith("Space") && el?.closest("button, a, select, summary, [role]")) return
      }

      const idx = items.findIndex((i) => i.id === current?.id)
      const focusSearch = () => {
        if (view === "cards") toggleView()
        window.setTimeout(() => document.getElementById("turbo-search")?.focus(), 0)
      }
      const scroll = (dir: 1 | -1) => {
        const bodies = document.querySelectorAll<HTMLElement>("[data-reader-body]")
        bodies[bodies.length - 1]?.scrollBy({ top: dir * 96, behavior: "smooth" })
      }
      // A screen at a time, less a little, so the last line stays in view.
      // The list or cards if they are on screen, otherwise the article.
      const page = (dir: 1 | -1) => {
        const box =
          document.querySelector<HTMLElement>("[data-list-body]") ??
          [...document.querySelectorAll<HTMLElement>("[data-reader-body]")].pop()
        box?.scrollBy({ top: dir * Math.max(80, box.clientHeight - 64), behavior: "smooth" })
      }
      ev.preventDefault()
      switch (action) {
        case "palette":
          setPaletteOpen(true)
          break
        case "back":
          nav.back()
          break
        case "forward":
          nav.forward()
          break
        case "sidebar":
          toggleSidebar()
          break
        case "search":
          focusSearch()
          break
        case "next": {
          const next = items[Math.min(items.length - 1, idx + 1)]
          if (next) void selectItem(next)
          break
        }
        case "prev": {
          const prev = items[Math.max(0, idx - 1)]
          if (prev) void selectItem(prev)
          break
        }
        case "scrollDown":
          scroll(1)
          break
        case "scrollUp":
          scroll(-1)
          break
        case "pageDown":
          page(1)
          break
        case "pageUp":
          page(-1)
          break
        case "nextFeed":
          goToUnreadFeed(1)
          break
        case "prevFeed":
          goToUnreadFeed(-1)
          break
        case "star":
          if (current) void toggleStar(current.id, !current.starred)
          break
        case "read":
          if (current) {
            const row = items.find((i) => i.id === current.id)
            void toggleRead(current.id, row?.sourceId ?? current.sourceId, !current.read)
          }
          break
        case "hide":
          if (current) void hide(current.id)
          break
        case "open":
          if (current?.link) void attempt(t("Opening the article"), () => openUrl(current.link!))
          break
        case "full":
          // The reader on screen does the fetch, so its spinner and note show.
          if (current) window.dispatchEvent(new CustomEvent(LOAD_FULL_EVENT))
          break
        case "refresh":
          void refresh()
          break
        case "markAll":
          void markAllRead()
          break
        case "unread":
          setUnreadOnly((v) => !v)
          break
        case "dupes":
          setHideDuplicates((v) => !v)
          break
        case "readingMode":
          if (current) setReading((v) => !v)
          break
        case "sort":
          setSort((s) => (s === "newest" ? "oldest" : "newest"))
          break
        case "view":
          // Home has one layout of its own; the view applies to article lists.
          if (!onHomePage) toggleView()
          break
        case "home":
          if (homePrefs.enabled) setAtHome((v) => !v)
          break
        case "addFeed":
          setAddOpen(true)
          break
        case "help":
          setShortcutsOpen((v) => !v)
          break
        case "settings":
          setSettingsOpen(true)
          break
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  })

  const totalUnread = sources.reduce((n, s) => n + s.unread, 0)

  return (
    <div className="relative flex h-full w-full flex-col overflow-clip">
      <TitleBar
        update={update}
        unread={totalUnread}
        busy={busy}
        sidebarOpen={sidebarOpen}
        onToggleSidebar={toggleSidebar}
        onRefresh={refresh}
      >
        {!onHomePage && (
          <button
            type="button"
            onClick={toggleView}
            title={view === "cards" ? titled("Switch to list view", "view") : titled("Switch to card view", "view")}
            aria-label={view === "cards" ? t("Switch to list view") : t("Switch to card view")}
            className="row grid h-7 w-7 place-items-center text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            {view === "cards" ? <ListIcon size={14} /> : <LayoutGrid size={14} />}
          </button>
        )}
        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          title={titled("Search feeds, articles and settings", "palette")}
          aria-label={t("Search feeds, articles and settings")}
          className="row grid h-7 w-7 place-items-center text-muted-foreground hover:bg-secondary hover:text-foreground"
        >
          <Search size={14} />
        </button>
        <NotificationBell
          update={update}
          onOpenFeed={(id) => select("source", id)}
          onRefresh={refresh}
          onRetryFeed={retrySource}
          retrying={retrying}
        />
        {/* Settings, shortcuts and About share one menu. The view switch stays
            out here, and only where there is a list for it to change. */}
        <Menu
          width={232}
          label={t("Menu")}
          trigger={({ open, toggle }) => (
            <button
              type="button"
              onClick={toggle}
              title={t("Menu")}
              aria-label={t("Menu")}
              className={cn(
                "row grid h-7 w-7 place-items-center hover:bg-secondary hover:text-foreground",
                open ? "bg-secondary text-foreground" : "text-muted-foreground",
              )}
            >
              <MenuIcon size={15} />
            </button>
          )}
        >
          {(close) => (
            <>
              <MenuItem
                icon={<Settings2 size={13} />}
                hint={hintFor("settings")}
                onClick={() => {
                  close()
                  setSettingsOpen(true)
                }}
              >
                {t("Settings")}
              </MenuItem>
              <MenuItem
                icon={<Keyboard size={13} />}
                hint={hintFor("help")}
                onClick={() => {
                  close()
                  setShortcutsOpen(true)
                }}
              >
                {t("Keyboard shortcuts")}
              </MenuItem>
              <MenuSeparator />
              <MenuItem
                icon={<Info size={13} />}
                onClick={() => {
                  close()
                  setAboutOpen(true)
                }}
              >
                {t("About Turbo Reader")}
              </MenuItem>
            </>
          )}
        </Menu>
      </TitleBar>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* The rail slides out rather than popping, and its width animates so
            the panes beside it move with it instead of snapping afterwards. */}
        <div
          className={cn(
            "min-h-0 shrink-0 overflow-hidden",
            "transition-[width,opacity,translate] duration-280 ease-out",
            sidebarOpen && !reading ? "w-[260px] opacity-100" : "w-0 -translate-x-3 opacity-0",
          )}
        >
          <Sidebar
            atHome={atHome}
            homeEnabled={homePrefs.enabled}
            onHome={() => setAtHome(true)}
            groups={groups}
            sources={sources}
            scope={scope}
            scopeId={scopeId}
            unreadOnly={unreadOnly}
            onSelect={select}
            onToggleGroup={async (id, expanded) => {
              setGroups((prev) => prev.map((g) => (g.id === id ? { ...g, expanded } : g)))
              await api.setGroupExpanded(id, expanded)
            }}
            onAddFeed={() => setAddOpen(true)}
            onContextMenu={setMenuTarget}
            onNewGroup={sidebarActions.newGroup}
            onRetry={retrySource}
            retrying={retrying}
            hideReadFeeds={prefs.hideReadFeeds}
          />
        </div>

        {welcome ? (
          <Suspense fallback={null}>
            <Welcome
              feedCount={sources.length}
              onDone={() => setWelcome(false)}
              onAddFeed={() => setAddOpen(true)}
              onImportOpml={async () => {
                const added = await pickAndImportOpml()
                if (added === null) return
                notify(tn(added, "Imported {count} feed.", "Imported {count} feeds."))
                await afterImport()
              }}
              onSubscribe={subscribeStarters}
            />
          </Suspense>
        ) : onHomePage ? (
          <Home
            prefs={homePrefs}
            onPrefs={updateHomePrefs}
            onCustomize={() => {
              setSettingsFocus("home")
              setSettingsOpen(true)
            }}
            onOpen={(it) => void openFromHome(it)}
            onStar={(it) => void toggleStar(it.id, !it.starred)}
            onScope={select}
            opened={openedFromHome}
            revision={homeRevision}
            refreshing={busy}
          />
        ) : view === "list" ? (
          <>
            {!reading && <ArticleList
              items={items}
              sources={sources}
              selectedId={current?.id ?? null}
              search={searchInput}
              sort={sort}
              unreadOnly={unreadOnly}
              hideDuplicates={hideDuplicates}
              loading={loading}
              scopeKey={scopeKey}
              onSelect={(it) => void selectItem(it)}
              onSearch={onSearch}
              onToggleSort={() => setSort((s) => (s === "newest" ? "oldest" : "newest"))}
              onToggleUnread={() => setUnreadOnly((v) => !v)}
              onToggleDuplicates={() => setHideDuplicates((v) => !v)}
              onMarkAllRead={(days) => void markAllRead(days)}
              onMarkAllUnread={() => void markAllUnread()}
              onStar={(it) => void toggleStar(it.id, !it.starred)}
              onHide={(it) => void hide(it.id)}
            />}
            <Reader
              item={current}
              youtubeInline={prefs.youtubeInline}
              fullArticles={prefs.fullArticles}
              translation={translation}
              onAlwaysFull={alwaysLoadFull}
              onStar={(it) => void toggleStar(it.id, !it.starred)}
              onToggleRead={(it) =>
                void toggleRead(it.id, items.find((x) => x.id === it.id)?.sourceId, !it.read)
              }
              onHide={(it) => void hide(it.id)}
              onContentLoaded={(id, content) =>
                setCurrent((prev) => (prev && prev.id === id ? { ...prev, content, loadFull: false, fullLoaded: true } : prev))
              }
              reading={reading}
              onToggleReading={() => setReading((v) => !v)}
            />
          </>
        ) : current ? (
          <Reader
            item={current}
            youtubeInline={prefs.youtubeInline}
            fullArticles={prefs.fullArticles}
            translation={translation}
            onAlwaysFull={alwaysLoadFull}
            onStar={(it) => void toggleStar(it.id, !it.starred)}
            onToggleRead={(it) =>
              void toggleRead(it.id, items.find((x) => x.id === it.id)?.sourceId, !it.read)
            }
            onHide={(it) => void hide(it.id)}
            onContentLoaded={(id, content) =>
              setCurrent((prev) => (prev && prev.id === id ? { ...prev, content, loadFull: false, fullLoaded: true } : prev))
            }
            onBack={() => setCurrent(null)}
            reading={reading}
            onToggleReading={() => setReading((v) => !v)}
          />
        ) : (
          <CardGrid
            items={items}
            sources={sources}
            loading={loading}
            scopeKey={scopeKey}
            onSelect={(it) => void selectItem(it)}
            onStar={(it) => void toggleStar(it.id, !it.starred)}
            onHide={(it) => void hide(it.id)}
            title={scopeTitle}
            onMarkAllRead={(days) => void markAllRead(days)}
            onMarkAllUnread={() => void markAllUnread()}
            unreadOnly={unreadOnly}
            hideDuplicates={hideDuplicates}
            sort={sort}
            onToggleUnread={() => setUnreadOnly((v) => !v)}
            onToggleDuplicates={() => setHideDuplicates((v) => !v)}
            onToggleSort={() => setSort((s) => (s === "newest" ? "oldest" : "newest"))}
          />
        )}
      </div>

      <Suspense fallback={null}>
        {settingsOpen && (
          <SettingsPanel
            groups={groups}
            sources={sources}
            homePrefs={homePrefs}
            onHomePrefs={updateHomePrefs}
            prefs={prefs}
            onPrefs={updatePrefs}
            lastChecked={lastChecked}
            onSortChanged={afterTreeChange}
            onHomeChanged={() => {
                setHomeRevision((n) => n + 1)
                // A category's layout lives on the group, so reload those too.
                void loadTree()
              }}
            onClose={() => {
              setSettingsOpen(false)
              setSettingsFocus(undefined)
              setSettingsSetting(undefined)
            }}
            confirm={setPrompt}
            focus={settingsFocus}
            setting={settingsSetting}
            onImported={afterImport}
          />
        )}

        {shortcutsOpen && (
          <Shortcuts
            onClose={() => setShortcutsOpen(false)}
            onCustomize={() => {
              setShortcutsOpen(false)
              setSettingsFocus("keys")
              setSettingsOpen(true)
            }}
          />
        )}
        {aboutOpen && <AboutDialog onClose={() => setAboutOpen(false)} prefs={prefs} onPrefs={updatePrefs} />}
        {paletteOpen && (
          <CommandPalette
            groups={groups}
            sources={sources}
            onClose={() => setPaletteOpen(false)}
            onFolder={(id) => select("group", id)}
            onSource={(id) => select("source", id)}
            onArticle={(it) => {
              setAtHome(false)
              void selectItem(it)
            }}
            onSetting={(target) => {
              if (target === "about") setAboutOpen(true)
              else if (target === "shortcuts") setShortcutsOpen(true)
              else {
                setSettingsFocus(target)
                setSettingsOpen(true)
              }
            }}
            onSearchAll={(q) => {
              select("all", null)
              if (view === "cards") toggleView()
              if (searchTimer.current) window.clearTimeout(searchTimer.current)
              setSearchInput(q)
              setSearch(q)
            }}
          />
        )}
      </Suspense>

      {homeReading && onHomePage && current && (
        <HomeReader
          onClose={closeHomeReader}
          covered={!!prompt || addOpen || settingsOpen || shortcutsOpen || paletteOpen || aboutOpen}
        >
          {(dismiss) => (
            <Reader
              item={current}
              youtubeInline={prefs.youtubeInline}
              fullArticles={prefs.fullArticles}
              translation={translation}
              onAlwaysFull={alwaysLoadFull}
              onStar={(it) => void toggleStar(it.id, !it.starred)}
              onToggleRead={(it) => void toggleRead(it.id, homeReading.sourceId, !it.read)}
              onHide={(it) => void hide(it.id)}
              onContentLoaded={(id, content) =>
                setCurrent((prev) => (prev && prev.id === id ? { ...prev, content, loadFull: false, fullLoaded: true } : prev))
              }
              onClose={dismiss}
            />
          )}
        </HomeReader>
      )}

      <SidebarContextMenu
        target={menuTarget}
        groups={groups}
        onClose={() => setMenuTarget(null)}
        actions={sidebarActions}
      />
      <AddFeedDialog
        open={addOpen}
        groups={groups}
        defaultGroupId={scope === "group" ? scopeId : null}
        onClose={() => setAddOpen(false)}
        onAdded={async (id) => {
          await afterTreeChange()
          const name = (await api.listSources()).find((x) => x.id === id)?.name
          notify(name ? t("Subscribed to {name}.", { name }) : t("Subscribed."))
          select("source", id)
        }}
        onShowExisting={(id) => select("source", id)}
      />
      <Prompt spec={prompt} onClose={() => setPrompt(null)} />
      <Toaster />
    </div>
  )
}
