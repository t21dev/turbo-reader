import {
  Check,
  Download,
  ExternalLink,
  FolderPlus,
  Link2,
  Pencil,
  Pin,
  PinOff,
  RefreshCw,
  Trash2,
} from "lucide-react"
import { openUrl } from "@tauri-apps/plugin-opener"
import type { Group, Source } from "@/lib/api"
import { ContextMenu, type MenuPoint } from "@/components/ContextMenu"
import { MenuGroup, MenuItem, MenuSeparator } from "@/components/Menu"
import { cn } from "@/lib/utils"
import { t } from "@/lib/i18n"

/** How many articles a feed keeps. 0 is everything. Issue #334. */
export const KEEP_LIMITS = [0, 50, 100, 250, 1000] as const

export type SourceTarget = { kind: "source"; source: Source; at: MenuPoint }
export type GroupTarget = { kind: "group"; group: Group; at: MenuPoint }
export type RailTarget = { kind: "rail"; at: MenuPoint }
export type Target = SourceTarget | GroupTarget | RailTarget

export type SidebarActions = {
  retrySource: (s: Source) => void
  renameSource: (s: Source) => void
  moveSource: (s: Source, groupId: number | null) => void
  setKeepLimit: (s: Source, limit: number) => void
  toggleFullContent: (s: Source) => void
  togglePin: (s: Source) => void
  deleteSource: (s: Source) => void
  renameGroup: (g: Group) => void
  deleteGroup: (g: Group) => void
  newGroup: () => void
}

export function SidebarContextMenu({
  target,
  groups,
  onClose,
  actions,
}: {
  target: Target | null
  groups: Group[]
  onClose: () => void
  actions: SidebarActions
}) {
  return (
    <ContextMenu at={target?.at ?? null} onClose={onClose} width={224}>
      {(close) => {
        const run = (fn: () => void) => () => {
          close()
          fn()
        }
        if (!target) return null

        if (target.kind === "rail") {
          return (
            <MenuItem icon={<FolderPlus size={13} />} onClick={run(actions.newGroup)}>
              {t("New folder")}
            </MenuItem>
          )
        }

        if (target.kind === "group") {
          const g = target.group
          return (
            <>
              <MenuItem icon={<Pencil size={13} />} onClick={run(() => actions.renameGroup(g))}>
                {t("Rename folder")}
              </MenuItem>
              <MenuItem icon={<FolderPlus size={13} />} onClick={run(actions.newGroup)}>
                {t("New folder")}
              </MenuItem>
              <MenuSeparator />
              <MenuItem
                icon={<Trash2 size={13} />}
                danger
                onClick={run(() => actions.deleteGroup(g))}
              >
                {t("Delete folder")}
              </MenuItem>
            </>
          )
        }

        const s = target.source
        return (
          <>
            {s.lastError && (
              <>
                <MenuItem icon={<RefreshCw size={13} />} onClick={run(() => actions.retrySource(s))}>
                  {t("Retry feed")}
                </MenuItem>
                <MenuSeparator />
              </>
            )}
            <MenuItem icon={<Pencil size={13} />} onClick={run(() => actions.renameSource(s))}>
              {t("Rename")}
            </MenuItem>
            <MenuItem
              icon={s.pinned ? <PinOff size={13} /> : <Pin size={13} />}
              onClick={run(() => actions.togglePin(s))}
            >
              {s.pinned ? t("Unpin from home") : t("Pin to home")}
            </MenuItem>

            <MenuGroup icon={<FolderPlus size={13} />} label={t("Move to")}>
              <Choice
                label={t("No folder")}
                active={s.groupId === null}
                onClick={run(() => actions.moveSource(s, null))}
              />
              {groups.map((g) => (
                <Choice
                  key={g.id}
                  label={g.name}
                  active={s.groupId === g.id}
                  onClick={run(() => actions.moveSource(s, g.id))}
                />
              ))}
            </MenuGroup>

            <MenuGroup icon={<span className="text-[11px]">#</span>} label={t("Keep")}>
              {KEEP_LIMITS.map((n) => (
                <Choice
                  key={n}
                  label={n === 0 ? t("Everything") : t("Last {count}", { count: n })}
                  active={s.keepLimit === n}
                  onClick={run(() => actions.setKeepLimit(s, n))}
                />
              ))}
            </MenuGroup>

            <MenuItem
              icon={<Download size={13} />}
              onClick={run(() => actions.toggleFullContent(s))}
              checked={s.fullContent}
            >
              {t("Always load full articles")}
            </MenuItem>

            <MenuSeparator />

            {s.siteUrl && (
              <MenuItem
                icon={<ExternalLink size={13} />}
                onClick={run(() => void openUrl(s.siteUrl as string))}
              >
                {t("Open website")}
              </MenuItem>
            )}
            <MenuItem
              icon={<Link2 size={13} />}
              onClick={run(() => void copy(s.url))}
            >
              {t("Copy feed URL")}
            </MenuItem>

            <MenuSeparator />

            <MenuItem
              icon={<Trash2 size={13} />}
              danger
              onClick={run(() => actions.deleteSource(s))}
            >
              {t("Delete feed")}
            </MenuItem>
          </>
        )
      }}
    </ContextMenu>
  )
}

function Choice({
  label,
  active,
  onClick,
}: {
  label: string
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-[12px]",
        "transition-colors duration-100 ease-out",
        active ? "text-foreground" : "text-subtle hover:bg-secondary hover:text-muted-foreground",
      )}
    >
      <span className="grid w-3 shrink-0 place-items-center">
        {active && <Check size={11} className="text-system" />}
      </span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
    </button>
  )
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const el = document.createElement("textarea")
    el.value = text
    el.style.position = "fixed"
    el.style.opacity = "0"
    document.body.appendChild(el)
    el.select()
    document.execCommand("copy")
    el.remove()
  }
}
