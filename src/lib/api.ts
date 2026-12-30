import { invoke } from "@tauri-apps/api/core"

export type Group = {
  id: number
  name: string
  position: number
  expanded: boolean
  homeLayout: BandLayout | null
}

export type Source = {
  id: number
  url: string
  name: string
  siteUrl: string | null
  iconUrl: string | null
  groupId: number | null
  unread: number
  lastFetched: number | null
  lastError: string | null
  keepLimit: number
  pinned: boolean
  /** Load each article's own page when it is opened. Issue #7. */
  fullContent: boolean
}

export type ItemSummary = {
  id: number
  sourceId: number
  sourceName: string
  title: string
  link: string | null
  author: string | null
  published: number
  snippet: string
  thumbnail: string | null
  read: boolean
  starred: boolean
}

export type ItemFull = {
  id: number
  sourceId: number
  sourceName: string
  title: string
  link: string | null
  author: string | null
  published: number
  content: string
  read: boolean
  starred: boolean
  /** Its feed asks for full articles and this one is not loaded yet. */
  loadFull: boolean
  /** Its full article was already loaded from the website. */
  fullLoaded: boolean
}

/** What listSources(false) puts in place of a favicon stored inline. */
export const INLINE_ICON = "inline:"

/** The MCP server for AI agents. Off by default. */
export type McpConfig = { enabled: boolean; port: number; lan: boolean }
export type McpStatus = { config: McpConfig; listening: string | null; error: string | null }
export type McpKey = {
  id: number
  name: string
  prefix: string
  write: boolean
  created: number
  lastUsed: number | null
}
/** The notification bell's history. */
export type AppNotification = {
  id: number
  kind: "refresh" | "agent"
  title: string
  body: string | null
  sourceId: number | null
  created: number
  seen: boolean
}

export type NotificationSummary = {
  unseen: number
  failing: { id: number; name: string; error: string }[]
  recent: AppNotification[]
}

/** Settings > Storage. Sizes are bytes. */
export type StorageInfo = {
  dbBytes: number
  reclaimableBytes: number
  articles: number
  fullCount: number
  fullBytes: number
  webviewBytes: number
  webviewPending: boolean
}

export type OldRead = { count: number; bytes: number }

export type McpActivity = { at: number; key: string; tool: string }

/** Background mode. All off by default. */
/** How an agent starts Turbo Reader for stdio: the command and the
    arguments that go before `--mcp`. */
export type McpLaunch = {
  command: string
  args: string[]
}

export type BackgroundPrefs = {
  /** Closing the window keeps the app running in the tray. */
  closeToTray: boolean
  /** New-article notifications after background refreshes. */
  notify: "off" | "all" | "pinned"
  /** Ask the webview to use less memory while the window is hidden or
      minimised. Windows only; on by default. */
  lowMemoryHidden: boolean
}

/** Which service translates articles. */
export type TranslationService = { azure: boolean; region: string }

export type UpdateCheck = {
  current: string
  latest: string | null
  newer: boolean
  url: string
  published: string | null
  /** The command that updates this copy, when Scoop or Homebrew installed it. */
  upgrade: string | null
}

export type SourcePreview = {
  /** The feed address found, which may differ from what was typed. */
  url: string
  title: string
  siteUrl: string | null
  itemCount: number
  latest: { title: string; published: number }[]
  /** True when the address typed was a page and the feed came from it. */
  discovered: boolean
  existing: { id: number; name: string } | null
}

export type HomeWindow = "today" | "week" | "month"
export type BandLayout = "cards" | "mosaic" | "magazine" | "compact" | "headlines"

export type HomeItem = {
  id: number
  sourceId: number
  sourceName: string
  title: string
  link: string | null
  published: number
  snippet: string
  thumbnail: string | null
  read: boolean
  starred: boolean
  /** Why the ranking put this here, for the tooltip. */
  why: string
}

export type Home = {
  counts: { today: number; week: number; month: number }
  buckets: { day: number; count: number }[]
  pinned: { id: number; name: string; iconUrl: string | null; unread: number }[]
  bands: {
    groupId: number | null
    name: string
    layout: BandLayout
    unread: number
    items: HomeItem[]
  }[]
  quote: { text: string; author: string | null } | null
}

export type Scope = "all" | "source" | "group" | "starred"

export type Filter = {
  scope?: Scope
  id?: number
  unreadOnly?: boolean
  search?: string
  hideDuplicates?: boolean
  sort?: "newest" | "oldest"
  limit?: number
  offset?: number
  /** Unix seconds. mark_all_read only: stop at items published before this. */
  before?: number
}

export type FetchReport = {
  sources: number
  newItems: number
  notModified: number
  errors: [string, string][]
  elapsedMs: number
}

export type Stats = {
  sources: number
  items: number
  unread: number
  starred: number
  dbBytes: number
}

/** Rust returns snake_case; normalise once here so components stay clean. */
function camel<T>(v: unknown): T {
  if (Array.isArray(v)) return v.map((x) => camel(x)) as unknown as T
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {}
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      out[k.replace(/_([a-z])/g, (_, c) => c.toUpperCase())] = camel(val)
    }
    return out as T
  }
  return v as T
}

const call = async <T>(cmd: string, args?: Record<string, unknown>): Promise<T> =>
  camel<T>(await invoke(cmd, args))

export const api = {
  listGroups: () => call<Group[]>("list_groups"),
  createGroup: (name: string) => call<number>("create_group", { name }),
  renameGroup: (id: number, name: string) => call<void>("rename_group", { id, name }),
  deleteGroup: (id: number) => call<void>("delete_group", { id }),
  setGroupExpanded: (id: number, expanded: boolean) =>
    call<void>("set_group_expanded", { id, expanded }),

  /** Every feed. With `inlineIcons: false`, a favicon stored inline comes
      back as INLINE_ICON and the window fills it from sourceIcons. */
  listSources: (inlineIcons = true) => call<Source[]>("list_sources", { inlineIcons }),
  /** The favicons stored inline, by feed id. */
  sourceIcons: () => invoke<[number, string][]>("source_icons"),
  addSource: (url: string, groupId?: number | null) =>
    call<number>("add_source", { url, groupId: groupId ?? null }),
  deleteSource: (id: number) => call<void>("delete_source", { id }),
  /** Rename a feed, change its retention, or have it load full articles.
      Moving is moveSource. */
  updateSource: (id: number, patch: { name?: string; keepLimit?: number; fullContent?: boolean }) =>
    call<void>("update_source", {
      id,
      name: patch.name ?? null,
      keepLimit: patch.keepLimit ?? null,
      fullContent: patch.fullContent ?? null,
    }),
  /** Put a feed in a folder, or take it out of one with null. */
  moveSource: (id: number, groupId: number | null) =>
    call<void>("move_source", { id, groupId }),
  /** Check what is behind an address before subscribing to it. */
  previewSource: (url: string) => call<SourcePreview>("preview_source", { url }),
  /** How many articles a new retention limit would remove. */
  retentionPreview: (id: number, limit: number) =>
    call<number>("retention_preview", { id, limit }),
  /** How many articles a mark-all-read would change. */
  markAllReadPreview: (filter: Filter) => call<number>("mark_all_read_preview", { filter }),

  fetchAll: () => call<FetchReport>("fetch_all"),
  /** Fetch one feed now, to retry one that is failing. */
  fetchSource: (id: number) => call<FetchReport>("fetch_source", { id }),

  listItems: (filter: Filter) => call<ItemSummary[]>("list_items", { filter }),
  getItem: (id: number) => call<ItemFull>("get_item", { id }),
  /** Font families installed on this computer, sorted. Issue #10. */
  systemFonts: () => invoke<string[]>("system_fonts"),
  setRead: (ids: number[], read: boolean) => call<void>("set_read", { ids, read }),
  setStarred: (id: number, starred: boolean) => call<void>("set_starred", { id, starred }),
  markAllRead: (filter: Filter) => call<number>("mark_all_read", { filter }),
  markAllUnread: (filter: Filter) => call<number>("mark_all_unread", { filter }),
  /** How many read articles a mark-all-unread would change. */
  markAllUnreadPreview: (filter: Filter) => call<number>("mark_all_unread_preview", { filter }),

  importOpml: (xml: string) => call<number>("import_opml", { xml }),
  exportOpml: () => call<string>("export_opml"),

  getSettings: () => call<Record<string, unknown>>("get_settings"),
  setSetting: (key: string, value: unknown) => call<void>("set_setting", { key, value }),
  stats: () => call<Stats>("stats"),

  setHidden: (ids: number[], hidden: boolean) =>
    call<void>("set_hidden", { ids, hidden }),
  loadFullContent: (id: number) => call<string>("load_full_content", { id }),
  articleMarkdown: (id: number) =>
    call<{ filename: string; markdown: string }>("article_markdown", { id }),
  /** An ISO 639-3 code, or null when it is not clear. Worked out offline. */
  articleLanguage: (id: number) => call<string | null>("article_language", { id }),
  translateTexts: (texts: string[], to: string) => call<string[]>("translate_texts", { texts, to }),
  translationService: () => call<TranslationService>("translation_service"),
  setTranslationKey: (key: string, region: string) => call<void>("set_translation_key", { key, region }),
  clearTranslationKey: () => call<void>("clear_translation_key"),
  qrSvg: (text: string) => call<string>("qr_svg", { text }),
  checkForUpdates: () => call<UpdateCheck>("check_for_updates"),
  getBackground: () => call<BackgroundPrefs>("get_background"),
  setBackground: (prefs: BackgroundPrefs) => call<BackgroundPrefs>("set_background", { prefs }),
  startHidden: () => call<boolean>("start_hidden"),
  mcpStatus: () => call<McpStatus>("mcp_status"),
  mcpConfigure: (config: McpConfig) => call<McpStatus>("mcp_configure", { config }),
  mcpKeys: () => call<McpKey[]>("mcp_keys"),
  mcpCreateKey: (name: string, write: boolean) => call<string>("mcp_create_key", { name, write }),
  mcpRevokeKey: (id: number) => call<void>("mcp_revoke_key", { id }),
  mcpActivity: () => call<McpActivity[]>("mcp_activity"),
  mcpLanAddresses: () => call<string[]>("mcp_lan_addresses"),
  mcpExePath: () => call<McpLaunch>("mcp_exe_path"),
  inFlatpak: () => call<boolean>("in_flatpak"),
  inStorePackage: () => call<boolean>("in_store_package"),
  startAtLogin: () => call<boolean>("start_at_login"),
  setStartAtLogin: (on: boolean) => call<boolean>("set_start_at_login", { on }),
  notificationsSummary: () => call<NotificationSummary>("notifications_summary"),
  notificationsPage: (before?: number, limit?: number) =>
    call<{ items: AppNotification[]; hasMore: boolean }>("notifications_page", { before, limit }),
  notificationsMarkSeen: () => call<void>("notifications_mark_seen"),
  notificationsClear: () => call<void>("notifications_clear"),
  notificationsRemove: (id: number) => call<void>("notifications_remove", { id }),
  storageInfo: () => call<StorageInfo>("storage_info"),
  storageCompact: () => call<StorageInfo>("storage_compact"),
  storageClearFull: () => call<number>("storage_clear_full"),
  storageOldRead: (days: number) => call<OldRead>("storage_old_read", { days }),
  storageDeleteOldRead: (days: number) => call<number>("storage_delete_old_read", { days }),
  storageClearWebview: (clear: boolean) => call<void>("storage_clear_webview", { clear }),
  restartApp: () => call<void>("restart_app"),
  settleWindow: () => call<void>("settle_window"),
  /** Show the window, maximized if it was left maximized. */
  revealWindow: () => call<boolean>("reveal_window"),

  home: (req: { window?: HomeWindow; perBand?: number; masthead?: string; kept?: number[] }) =>
    call<Home>("home_summary", { req }),
  setPinned: (id: number, pinned: boolean) => call<void>("set_pinned", { id, pinned }),
  setGroupLayout: (id: number, layout: BandLayout | null) =>
    call<void>("set_group_layout", { id, layout }),
  quotesPath: () => call<string>("quotes_path"),

  readTextFile: (path: string) => call<string>("read_text_file", { path }),
  writeTextFile: (path: string, contents: string) =>
    call<void>("write_text_file", { path, contents }),
  downloadImage: (url: string, path: string) =>
    call<void>("download_image", { url, path }),
  imageBytes: (url: string) => call<ArrayBuffer>("image_bytes", { url }),

  skillStatus: () => call<SkillTarget[]>("skill_status"),
  skillInstall: (agent: string) => call<SkillTarget[]>("skill_install", { agent }),
  skillRemove: (agent: string) => call<SkillTarget[]>("skill_remove", { agent }),
  skillContent: () => call<string>("skill_content"),
}

/** An agent that can hold the Turbo Reader skill, and the copy it has. */
export type SkillTarget = {
  id: string
  label: string
  path: string
  /** The agent is installed on this computer. */
  detected: boolean
  /** The skill version installed there, or null when it is not. */
  installed: string | null
  current: string
  outdated: boolean
}
