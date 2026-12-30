import { useEffect, useMemo, useRef, useState } from "react"
import { ArrowLeft, Check, Monitor, RotateCcw, Circle, CircleDot, Download, ExternalLink, EyeOff, FileDown, Globe, Link2, Loader2, MoreHorizontal, Printer, QrCode, Share2, Star, Type, BookOpen, Minimize2, AlertCircle, X } from "lucide-react"
import { openUrl } from "@tauri-apps/plugin-opener"
import { Lightbox } from "@/components/Lightbox"
import { save as saveDialog } from "@tauri-apps/plugin-dialog"
import { api, type ItemFull } from "@/lib/api"
import { READER_FONTS, READER_SIZES, readingStyle, systemStack, useTheme, type LineWidth, type Reading } from "@/lib/theme"
import { SystemFontList } from "@/components/SystemFonts"
import { hintFor, titled, useBindings } from "@/lib/keymap"

/** Fired by the full-article shortcut; the reader on screen loads it. */
export const LOAD_FULL_EVENT = "turbo-load-full"
import { EXIT_MS, motionOff } from "@/lib/presence"
import { looksLikeSummary } from "@/lib/summary"
import { directionOf, languageName, readingMinutes, translateArticle, type Translation } from "@/lib/translate"
import { videoId } from "@/lib/youtube"
import { VideoBlock } from "@/components/VideoBlock"
import { TranslateButton } from "@/components/TranslateButton"
import { cn, hostOf } from "@/lib/utils"
import { Menu, MenuChoices, MenuGroup, MenuItem, MenuSeparator } from "@/components/Menu"
import { locale, m, t, tn } from "@/lib/i18n"

type Props = {
  item: ItemFull | null
  /** Play YouTube inline rather than handing off to the browser. */
  youtubeInline: boolean
  /** Load the rest of any article that looks like a summary, unasked. */
  fullArticles: boolean
  /** Translating articles: whether it is on, into what, and where to turn it on. */
  translation: { on: boolean; to: string; onTo: (to: string) => void; onSetUp: () => void }
  /** Set the article's feed to always load full articles. */
  onAlwaysFull: (item: ItemFull) => Promise<void>
  onStar: (item: ItemFull) => void
  onToggleRead: (item: ItemFull) => void
  onHide: (item: ItemFull) => void
  onContentLoaded: (id: number, content: string) => void
  /** Card view has no list beside the reader, so it needs a way back. */
  onBack?: () => void
  /** Shown in a modal over home: a close button at the end of the toolbar. */
  onClose?: () => void
  /** Reading mode: the article alone, sidebar and list hidden. */
  reading?: boolean
  onToggleReading?: () => void
}

export function Reader({
  item,
  youtubeInline,
  fullArticles,
  translation,
  onAlwaysFull,
  onStar,
  onToggleRead,
  onHide,
  onContentLoaded,
  onBack,
  onClose,
  reading = false,
  onToggleReading,
}: Props) {
  const theme = useTheme()
  useBindings()
  const body = useRef<HTMLDivElement>(null)
  // Whether the typography choices in the menu apply to every feed or to this
  // article's feed alone. Issue #8. Opens on "This feed" for a feed that
  // already has settings of its own.
  const sourceId = item?.sourceId ?? null
  const ownSettings = sourceId !== null && theme.feeds[String(sourceId)] !== undefined
  const [feedScope, setFeedScope] = useState(ownSettings)
  useEffect(() => setFeedScope(ownSettings), [sourceId, ownSettings])
  const articleReading = theme.readingFor(sourceId)
  const shownReading: Reading = feedScope ? articleReading : theme.readingFor(null)
  function setReading<K extends keyof Reading>(key: K, value: Reading[K]) {
    if (feedScope && sourceId !== null) theme.setFeed(sourceId, key, value)
    else theme.set(key, value as never)
  }
  const [loadingFull, setLoadingFull] = useState<false | "auto" | "asked">(false)
  const [note, setNoteText] = useState<string | null>(null)
  const [noteError, setNoteError] = useState(false)
  const [noteLeaving, setNoteLeaving] = useState(false)
  // A failure reads as one: a warning in the destructive colour, not a check.
  const setNote = (text: string | null, error = false) => {
    setNoteError(error)
    setNoteText(text)
  }
  const [lightbox, setLightbox] = useState<{ src: string; alt: string; link: string | null } | null>(null)

  /**
   * Clicks inside the article. An image opens in the lightbox, and a link
   * opens in the browser: left to the webview, either one would navigate the
   * app window away from the reader with no way back.
   */
  function onContentClick(ev: React.MouseEvent<HTMLDivElement>) {
    // Left click opens; a middle click opens a link too. A right click is
    // left alone, for the context menu.
    if (ev.button !== 0 && ev.button !== 1) return
    const target = ev.target as HTMLElement
    const anchor = target.closest("a")
    const img = target.closest("img")
    if (img && ev.button === 0) {
      ev.preventDefault()
      setLightbox({ src: img.currentSrc || img.src, alt: img.alt, link: anchor?.href ?? null })
      return
    }
    if (!anchor) return
    const href = anchor.getAttribute("href") ?? ""
    if (href.startsWith("#")) return
    ev.preventDefault()
    if (/^(https?:|mailto:)/i.test(anchor.href)) void openUrl(anchor.href)
  }
  const [qr, setQr] = useState<string | null>(null)
  // The article on screen now, so a fetch that finishes after the reader has
  // moved on does not put its toast or spinner on the next one.
  const shown = useRef<number | null>(null)
  shown.current = item?.id ?? null
  // Articles already fetched automatically this session: a page that has no
  // fuller article is tried once, not on every visit.
  const autoTried = useRef(new Set<number>())

  // A new article always starts at the top, and the old one's toast goes away.
  useEffect(() => {
    body.current?.scrollTo({ top: 0 })
    setNote(null)
    setNoteLeaving(false)
    setQr(null)
    setLightbox(null)
    setLoadingFull(false)
  }, [item?.id])

  // The feed sent a summary and the rest is still on the website. A video is
  // not one: its description is all there is. Issue #18.
  const summary = useMemo(
    () => !!item?.link && !item.fullLoaded && !videoId(item.link) && looksLikeSummary(item.content),
    [item?.link, item?.fullLoaded, item?.content],
  )

  // The language it was written in, once that is clear. Asked again when the
  // full article arrives: a summary can be too short to tell.
  const [language, setLanguage] = useState<{ id: number; code: string } | null>(null)
  useEffect(() => {
    if (!item) return
    let live = true
    api
      .articleLanguage(item.id)
      .then((code) => live && setLanguage(code ? { id: item.id, code } : null))
      .catch(() => undefined)
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id, item?.content])

  // A video's description is not what there is to read.
  const minutes = useMemo(
    () => (item && !videoId(item.link) ? readingMinutes(item.content) : null),
    [item?.link, item?.content],
  )

  // Shown in place of the article it was made from, and of no other: opening
  // another article or loading the full one goes back to the original.
  const [translated, setTranslated] = useState<{ id: number; from: string; to: string; result: Translation } | null>(null)
  const [translating, setTranslating] = useState<number | null>(null)
  const lastTranslation = useRef(0)
  const translatedNow =
    translation.on && translated && translated.id === item?.id && translated.from === item.content ? translated : null

  // Feeds set to "Always load full articles" fetch the page on open (issue
  // #7), and so does every summary with that setting on for all feeds.
  const autoLoad = !!item?.link && (item.loadFull || (fullArticles && summary))
  useEffect(() => {
    if (!item || !autoLoad || autoTried.current.has(item.id)) return
    autoTried.current.add(item.id)
    void loadFull(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id, autoLoad])

  // The full-article shortcut, from the window's key handler.
  const loadFullRef = useRef<() => void>(() => undefined)
  useEffect(() => {
    const on = () => loadFullRef.current()
    window.addEventListener(LOAD_FULL_EVENT, on)
    return () => window.removeEventListener(LOAD_FULL_EVENT, on)
  }, [])

  // The toast fades out on its own rather than blinking away at 2.6s.
  useEffect(() => {
    if (!note) return
    setNoteLeaving(false)
    const leave = window.setTimeout(() => setNoteLeaving(true), 2600)
    const gone = window.setTimeout(() => setNote(null), 2600 + (motionOff() ? 0 : EXIT_MS))
    return () => {
      window.clearTimeout(leave)
      window.clearTimeout(gone)
    }
  }, [note])

  if (!item) {
    return (
      <section className="grid h-full flex-1 place-items-center bg-background">
        <p className="animate-rise text-[13px] text-subtle">{t("Select an article")}</p>
      </section>
    )
  }

  const video = videoId(item.link)

  const published = new Date(item.published * 1000).toLocaleString(locale(), {
    dateStyle: "medium",
    timeStyle: "short",
  })

  async function copyLink() {
    if (!item?.link) return
    try {
      await navigator.clipboard.writeText(item.link)
    } catch {
      // Older webviews refuse the async clipboard outside a secure context.
      const el = document.createElement("textarea")
      el.value = item.link
      el.style.position = "fixed"
      el.style.opacity = "0"
      document.body.appendChild(el)
      el.select()
      document.execCommand("copy")
      el.remove()
    }
    setNote(t("Link copied"))
  }

  /** The system share sheet: Windows' Share, or the Mac's. Linux webviews have
      none, so the item only shows where there is one. */
  const canShare = typeof navigator.share === "function"
  async function share() {
    if (!item?.link) return
    try {
      await navigator.share({ title: item.title, url: item.link })
    } catch (err) {
      // Closing the sheet without picking anything is not a failure.
      if (err instanceof DOMException && err.name === "AbortError") return
      setNote(t("Could not share: {error}", { error: err instanceof Error ? err.message : String(err) }), true)
    }
  }

  /** `auto`: loaded on open, unasked. The article simply arrives, so success
      needs no toast. A failure says why when its feed is set to always load;
      with the setting for every feed, a short post is often just short, so the
      prompt under it is enough. */
  async function loadFull(auto = false) {
    if (!item) return
    const id = item.id
    setLoadingFull(auto ? "auto" : "asked")
    try {
      const html = await api.loadFullContent(id)
      onContentLoaded(id, html)
      if (!auto && shown.current === id) setNote(t("Full article loaded"))
    } catch (err) {
      if (shown.current === id && (!auto || item.loadFull)) setNote(String(err), true)
    } finally {
      if (shown.current === id) setLoadingFull(false)
    }
  }

  async function translate(to: string) {
    if (!item) return
    const { id, title, content } = item
    const request = ++lastTranslation.current
    translation.onTo(to)
    setTranslating(id)
    try {
      const result = await translateArticle(id, { title, content }, to)
      if (shown.current === id && request === lastTranslation.current) setTranslated({ id, from: content, to, result })
    } catch (err) {
      if (shown.current === id) setNote(String(err), true)
    } finally {
      if (request === lastTranslation.current) setTranslating(null)
    }
  }

  /** From the prompt: this article now, and its feed's from here on. */
  async function alwaysFull() {
    if (!item) return
    // Loaded here, so the effect above must not fetch it a second time.
    autoTried.current.add(item.id)
    void loadFull()
    await onAlwaysFull(item)
  }

  // Not while the rest is already on its way by itself.
  const offerFull = summary && loadingFull !== "auto" && !(autoLoad && !autoTried.current.has(item.id))

  loadFullRef.current = () => {
    if (item?.link && !loadingFull) void loadFull()
  }

  async function saveMarkdown() {
    if (!item) return
    try {
      const { filename, markdown } = await api.articleMarkdown(item.id)
      const path = await saveDialog({
        defaultPath: filename,
        filters: [{ name: "Markdown", extensions: ["md"] }],
      })
      if (!path) return
      await api.writeTextFile(path, markdown)
      setNote(t("Saved as Markdown"))
    } catch (err) {
      setNote(String(err), true)
    }
  }

  /** The print dialog's "Save as PDF" is the whole feature. A print stylesheet
      strips the chrome, so what lands in the file is the article alone. */
  function savePdf() {
    window.print()
  }

  async function showQr() {
    if (!item?.link) return
    if (qr) {
      setQr(null)
      return
    }
    try {
      setQr(await api.qrSvg(item.link))
    } catch (err) {
      setNote(String(err))
    }
  }

  return (
    <section className="relative flex h-full min-w-0 flex-1 flex-col bg-background">
      <header className="no-print flex items-center gap-1 border-b border-border px-3 py-2">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            title={t("Back to articles (Esc)")}
            className="row grid h-7 w-7 shrink-0 place-items-center text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            <ArrowLeft size={15} />
          </button>
        )}
        <span className="truncate px-1 text-[12px] text-subtle">
          {item.sourceName}
          {item.link ? ` · ${hostOf(item.link)}` : ""}
        </span>
        <div className="flex-1" />

        <ToolButton
          label={titled(item.read ? m("Mark as unread") : m("Mark as read"), "read")}
          onClick={() => onToggleRead(item)}
        >
          {item.read ? <Circle size={14} /> : <CircleDot size={14} className="text-system" />}
        </ToolButton>

        <ToolButton
          label={titled(item.starred ? m("Unstar") : m("Star"), "star")}
          onClick={() => onStar(item)}
        >
          <Star size={14} className={item.starred ? "fill-starred text-starred" : undefined} />
        </ToolButton>

        {onToggleReading && (
          <ToolButton
            label={titled(reading ? m("Leave reading mode") : m("Reading mode"), "readingMode")}
            onClick={onToggleReading}
          >
            {reading ? <Minimize2 size={14} className="text-system" /> : <BookOpen size={14} />}
          </ToolButton>
        )}

        <ToolButton
          label={titled("Load full content", "full")}
          onClick={() => void loadFull()}
          disabled={!!loadingFull || !item.link}
        >
          {loadingFull ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <Download size={14} />
          )}
        </ToolButton>

        <TranslateButton
          on={translation.on}
          to={translation.to}
          busy={translating === item.id}
          disabled={!!loadingFull}
          translated={!!translatedNow}
          onTranslate={(to) => void translate(to)}
          onOriginal={() => setTranslated(null)}
          onSetUp={translation.onSetUp}
        />

        {item.link && (
          <ToolButton label={titled("Open in browser", "open")} onClick={() => void openUrl(item.link!)}>
            <Globe size={14} />
          </ToolButton>
        )}

        <Menu
          label={t("Article actions")}
          width={232}
          trigger={({ open, toggle }) => (
            <button
              type="button"
              onClick={toggle}
              title={t("More")}
              className={cn(
                "row grid h-7 w-7 place-items-center hover:bg-secondary hover:text-foreground",
                open ? "bg-secondary text-foreground" : "text-muted-foreground",
              )}
            >
              <MoreHorizontal size={15} />
            </button>
          )}
        >
          {(close) => (
            <>
              <MenuItem
                icon={<ExternalLink size={13} />}
                disabled={!item.link}
                onClick={() => {
                  close()
                  if (item.link) void openUrl(item.link)
                }}
                hint={hintFor("open").toUpperCase()}
              >
                {t("Open externally")}
              </MenuItem>
              <MenuItem
                icon={<Link2 size={13} />}
                disabled={!item.link}
                onClick={() => {
                  close()
                  void copyLink()
                }}
              >
                {t("Copy link")}
              </MenuItem>
              {canShare && (
                <MenuItem
                  icon={<Share2 size={13} />}
                  disabled={!item.link}
                  onClick={() => {
                    close()
                    void share()
                  }}
                >
                  {t("Share…")}
                </MenuItem>
              )}
              <MenuItem
                icon={<FileDown size={13} />}
                onClick={() => {
                  close()
                  void saveMarkdown()
                }}
              >
                {t("Save as Markdown")}
              </MenuItem>
              <MenuItem
                icon={<Printer size={13} />}
                onClick={() => {
                  close()
                  savePdf()
                }}
              >
                {t("Save as PDF")}
              </MenuItem>
              <MenuItem
                icon={<EyeOff size={13} />}
                onClick={() => {
                  close()
                  onHide(item)
                }}
              >
                {t("Hide article")}
              </MenuItem>

              <MenuSeparator />

              <p className="px-2 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wider text-subtle">
                {t("Typography applies to")}
              </p>
              <div
                role="radiogroup"
                aria-label={t("Typography applies to")}
                className="mx-1 mb-1 grid grid-cols-2 gap-0.5 rounded-lg border border-border bg-background p-[2px]"
              >
                {([false, true] as const).map((feed) => (
                  <button
                    key={String(feed)}
                    type="button"
                    role="radio"
                    aria-checked={feedScope === feed}
                    onClick={() => setFeedScope(feed)}
                    title={feed ? t("Only articles from {feed}", { feed: item.sourceName }) : t("Every feed without settings of its own")}
                    className={cn(
                      "flex h-7 items-center justify-center rounded-md px-2 text-[11.5px] font-medium",
                      "transition-[background-color,color] duration-150 ease-out",
                      "focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring/50",
                      feedScope === feed ? "bg-elevated text-foreground" : "text-subtle hover:text-muted-foreground",
                    )}
                  >
                    {feed ? t("This feed") : t("All feeds")}
                  </button>
                ))}
              </div>

              <MenuGroup icon={<Type size={13} />} label={t("Font")}>
                <MenuChoices
                  value={shownReading.font}
                  onChange={(v) => setReading("font", v)}
                  options={[
                    ...READER_FONTS.map((f) => ({
                      value: f.key,
                      label: t(f.label),
                      style: { fontFamily: f.stack },
                    })),
                    ...(shownReading.systemFont
                      ? [
                          {
                            value: "system" as const,
                            label: shownReading.systemFont,
                            style: { fontFamily: systemStack(shownReading.systemFont) },
                          },
                        ]
                      : []),
                  ]}
                />
              </MenuGroup>

              <MenuGroup icon={<Monitor size={13} />} label={t("Installed fonts")}>
                <SystemFontList
                  compact
                  value={shownReading.font === "system" ? shownReading.systemFont : ""}
                  onPick={(family) => {
                    setReading("systemFont", family)
                    setReading("font", "system")
                  }}
                />
              </MenuGroup>

              <MenuGroup icon={<span className="text-[11px] font-semibold">Aa</span>} label={t("Font size")}>
                <MenuChoices
                  columns={5}
                  value={shownReading.fontSize}
                  onChange={(v) => setReading("fontSize", v)}
                  options={READER_SIZES.map((size, i) => ({
                    value: size,
                    label: "Aa",
                    style: { fontSize: `${10 + i * 1.5}px` },
                  }))}
                />
              </MenuGroup>

              <MenuGroup icon={<span className="text-[11px]">↔</span>} label={t("Line width")}>
                <MenuChoices
                  columns={3}
                  value={shownReading.lineWidth}
                  onChange={(v) => setReading("lineWidth", v as LineWidth)}
                  options={[
                    { value: "narrow", label: t("Narrow") },
                    { value: "normal", label: t("Normal") },
                    { value: "wide", label: t("Wide") },
                  ]}
                />
              </MenuGroup>

              <MenuGroup icon={<span className="text-[11px]">¶</span>} label={t("Text direction")}>
                <MenuChoices
                  columns={2}
                  value={shownReading.direction}
                  onChange={(v) => setReading("direction", v)}
                  options={[
                    { value: "ltr", label: t("Left to right") },
                    { value: "rtl", label: t("Right to left") },
                  ]}
                />
              </MenuGroup>

              {feedScope && ownSettings && (
                <MenuItem
                  icon={<RotateCcw size={13} />}
                  onClick={() => {
                    if (sourceId !== null) theme.clearFeed(sourceId)
                    setFeedScope(false)
                  }}
                >
                  {t("Use the global settings here")}
                </MenuItem>
              )}

              <MenuSeparator />

              <MenuItem
                icon={<QrCode size={13} />}
                disabled={!item.link}
                onClick={() => void showQr()}
              >
                {qr ? t("Hide QR code") : t("QR code")}
              </MenuItem>
              {qr && (
                <div
                  className="animate-rise mx-1 mb-1 mt-1 overflow-hidden rounded-lg bg-white p-2"
                  dangerouslySetInnerHTML={{ __html: qr }}
                />
              )}
            </>
          )}
        </Menu>
        {onClose && (
          <ToolButton label={t("Close (Esc)")} onClick={onClose}>
            <X size={15} />
          </ToolButton>
        )}
      </header>

      <div ref={body} key={item.id} data-reader-body className="animate-rise min-h-0 flex-1 overflow-y-auto">
        <article
          className="reader-column mx-auto px-7 py-8"
          dir={translatedNow ? directionOf(translatedNow.to) : articleReading.direction}
          lang={translatedNow?.to}
          style={{ ...(ownSettings ? readingStyle(articleReading) : undefined), maxWidth: "var(--reader-width)" }}
        >
          {/* The title is in the reading font too, so a changed font changes
              the whole article, not only its body. Issue #16. */}
          <h1 className="font-(family-name:--reader-font) text-[1.6rem] font-semibold leading-tight tracking-tight">
            {translatedNow?.result.title ?? item.title}
          </h1>
          <p className="no-print mt-2 text-[12px] text-subtle">
            {item.author ? `${item.author} · ` : ""}
            {published}
            {language?.id === item.id && <span data-article-language>{` · ${languageName(language.code)}`}</span>}
            {minutes !== null && (
              <span data-reading-time>
                {" · "}
                {summary
                  ? tn(minutes, "{count} min summary", "{count} min summary")
                  : tn(minutes, "{count} min read", "{count} min read")}
              </span>
            )}
          </p>
          {video && item.link && (
            <VideoBlock
              id={video}
              title={item.title}
              link={item.link}
              inline={youtubeInline}
            />
          )}
          {/* Sanitised in Rust by feed::sanitise before it was ever stored.
              That allowlist is the security boundary, not this component. */}
          <div
            className="prose-feed mt-7"
            onClick={onContentClick}
            onAuxClick={onContentClick}
            dangerouslySetInnerHTML={{ __html: translatedNow?.result.content ?? item.content }}
          />
          {offerFull && (
            <div
              data-summary-prompt
              dir="ltr"
              className="no-print mt-7 border-t border-border pt-5 text-center"
            >
              <p className="text-[12px] text-subtle">{t("This looks like a summary.")}</p>
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadFull()}
                  disabled={!!loadingFull}
                  className={cn(PROMPT_BUTTON, "border-system bg-elevated font-medium text-system")}
                >
                  {loadingFull ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
                  {t("Load full content")}
                </button>
                {!item.loadFull && !fullArticles && (
                  <button
                    type="button"
                    onClick={() => void alwaysFull()}
                    disabled={!!loadingFull}
                    title={t("Only articles from {feed}", { feed: item.sourceName })}
                    className={cn(PROMPT_BUTTON, "border-border text-muted-foreground hover:text-foreground")}
                  >
                    {t("Always load full articles")}
                  </button>
                )}
              </div>
            </div>
          )}
        </article>
      </div>

      {note && (
        <div
          role={noteError ? "alert" : "status"}
          data-reader-note={noteError ? "error" : "ok"}
          className={cn(
            "no-print pointer-events-none absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-1.5",
            "rounded-full border border-border bg-popover px-3 py-1.5 text-[11.5px] text-foreground shadow-float",
            noteLeaving ? "animate-fade-out" : "animate-rise",
          )}
        >
          {noteError ? (
            <AlertCircle size={12} className="text-destructive" />
          ) : (
            <Check size={12} className="text-system" />
          )}
          {note}
        </div>
      )}
      {lightbox && <Lightbox {...lightbox} onClose={() => setLightbox(null)} />}
    </section>
  )
}

/** The buttons under a summary: DESIGN.md, Summary prompt. */
const PROMPT_BUTTON =
  "row flex h-9 items-center justify-center gap-2 border px-4 text-[12.5px] hover:bg-secondary disabled:opacity-50"

function ToolButton({
  children,
  label,
  onClick,
  disabled,
}: {
  children: React.ReactNode
  label: string
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      disabled={disabled}
      className="row grid h-7 w-7 place-items-center text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-35 disabled:hover:bg-transparent"
    >
      {children}
    </button>
  )
}
