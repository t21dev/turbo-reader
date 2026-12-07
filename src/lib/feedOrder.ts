import type { Group, Scope, Source } from "@/lib/api"

/** Feeds in the order the sidebar shows them: each folder's feeds in folder
    order, then the feeds in no folder. */
export function sidebarOrder(groups: Group[], sources: Source[]): Source[] {
  const out: Source[] = []
  for (const g of groups) for (const s of sources) if (s.groupId === g.id) out.push(s)
  const known = new Set(groups.map((g) => g.id))
  for (const s of sources) if (s.groupId === null || !known.has(s.groupId)) out.push(s)
  return out
}

export type FeedTarget = { scope: "source" | "group"; id: number }

/**
 * The next (or previous) feed with unread articles after the one open now,
 * going round to the start. Issue #11.
 *
 * With a folder open it steps between folders instead. From anywhere else
 * (All, Starred, home) it starts at the top of the sidebar. Whatever is open
 * now is never the answer, so after marking it read it counts as finished
 * even if the counts have not caught up yet.
 */
export function nextUnread(
  groups: Group[],
  sources: Source[],
  scope: Scope,
  scopeId: number | null,
  dir: 1 | -1,
): FeedTarget | null {
  if (scope === "group") {
    const unread = (id: number) => sources.some((s) => s.groupId === id && s.unread > 0)
    const at = groups.findIndex((g) => g.id === scopeId)
    const g = step(groups, at, dir, (g) => g.id !== scopeId && unread(g.id))
    return g ? { scope: "group", id: g.id } : null
  }
  const order = sidebarOrder(groups, sources)
  const at = scope === "source" ? order.findIndex((s) => s.id === scopeId) : -1
  const s = step(order, at, dir, (s) => !(scope === "source" && s.id === scopeId) && s.unread > 0)
  return s ? { scope: "source", id: s.id } : null
}

/** The first entry after `at` in direction `dir` that passes, going round. */
function step<T>(list: T[], at: number, dir: 1 | -1, ok: (x: T) => boolean): T | null {
  const n = list.length
  // From nowhere, forward starts at the top and back starts at the bottom.
  const start = at < 0 ? (dir === 1 ? -1 : n) : at
  for (let i = 1; i <= n; i++) {
    const x = list[(((start + dir * i) % n) + n) % n]
    if (ok(x)) return x
  }
  return null
}
