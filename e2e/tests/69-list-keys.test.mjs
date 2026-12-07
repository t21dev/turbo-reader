// Issue #12: scroll the list or cards with PageDown, PageUp and Space without
// opening anything. Issue #11: Shift+J and Shift+K step through the feeds
// with unread articles in sidebar order, and Mark all as read can move on to
// the next one.
import { test, before, after } from "node:test"
import assert from "node:assert/strict"
import { launch, withShot } from "../lib/harness.mjs"
import { sleep } from "../lib/webdriver.mjs"

let ctx
const shot = (name, fn) => withShot(() => ctx, `listkeys-${name}`, fn)

// Sidebar order: folder Alpha (RSS, Atom), folder Bravo (JSON, closed), then
// Big Feed in no folder.
let alpha, bravo
before(async () => {
  ctx = await launch()
  alpha = await ctx.s.invoke("create_group", { name: "Alpha" })
  bravo = await ctx.s.invoke("create_group", { name: "Bravo" })
  await ctx.s.invoke("add_source", { url: ctx.url("/rss.xml"), groupId: alpha })
  await ctx.s.invoke("add_source", { url: ctx.url("/atom.xml"), groupId: alpha })
  await ctx.s.invoke("add_source", { url: ctx.url("/feed.json"), groupId: bravo })
  await ctx.s.invoke("add_source", { url: ctx.url("/big.xml"), groupId: null })
  await ctx.s.invoke("set_group_expanded", { id: alpha, expanded: true })
  await ctx.s.invoke("set_group_expanded", { id: bravo, expanded: false })
  await ctx.reloadUi()
  await ctx.leaveHome()
})
after(async () => {
  await ctx?.stop()
})

const key = async (k, opts) => {
  await ctx.s.exec(`document.activeElement?.blur()`)
  await ctx.s.press(k, opts)
}
const listTop = () => ctx.s.exec(`return document.querySelector('[data-list-body]')?.scrollTop ?? null`)
const cardTitle = () => ctx.s.exec(`return document.querySelector('[data-card-title]')?.textContent ?? null`)
const order = async () => {
  // Feeds in sidebar order, read back from the backend.
  const s = await ctx.sources()
  const groups = await ctx.groups()
  return [...groups.flatMap((g) => s.filter((x) => x.groupId === g.id)), ...s.filter((x) => x.groupId === null)]
}
const scrolledPast = async (from, dir, what) =>
  ctx.s.waitFor(async () => {
    const now = await listTop()
    return dir > 0 ? now > from + 50 : now < from - 50
  }, what)

test("L1 PageDown, Space and PageUp scroll the list without opening an article", shot("L1", async () => {
  await ctx.view("list")
  await (await ctx.railOrFail("Big Feed")).click()
  await ctx.s.waitFor(async () => (await ctx.titles()).length === 60, "the sixty big items")
  assert.equal(await listTop(), 0)

  await key("PageDown")
  await scrolledPast(0, 1, "PageDown to scroll the list")
  const afterPage = await listTop()
  await key("Space")
  await scrolledPast(afterPage, 1, "Space to scroll further")
  const afterSpace = await listTop()
  await key("PageUp")
  await scrolledPast(afterSpace, -1, "PageUp to scroll back")
  assert.equal(await ctx.readerTitle(), null, "nothing was opened")
  const unread = (await ctx.items({ scope: "source", id: (await ctx.source("Big Feed")).id })).filter((i) => !i.read)
  assert.equal(unread.length, 60, "nothing was marked read")
}))

test("L2 with an article open, PageDown still scrolls the list and the article stays", shot("L2", async () => {
  await ctx.s.exec(`document.querySelector('[data-list-body]').scrollTop = 0`)
  await ctx.open("Big item 1")
  const from = await listTop()
  await key("PageDown")
  await scrolledPast(from, 1, "the list to scroll")
  assert.equal(await ctx.readerTitle(), "Big item 1", "the same article stays open")
}))

test("L3 Space on a focused button presses it rather than scrolling", shot("L3", async () => {
  // Let the last smooth scroll finish, then measure.
  await sleep(800)
  const from = await listTop()
  const btn = await ctx.s.waitFor(() => ctx.s.byLabel("Mark all"), "the mark-all button")
  await ctx.s.exec(`arguments[0].focus()`, btn)
  await ctx.s.press("Space")
  await ctx.s.waitFor(() => ctx.s.exec(`return document.querySelector('[role="menu"]') !== null`), "the mark-all menu to open")
  await sleep(400)
  assert.equal(await listTop(), from, "the list did not scroll")
  await ctx.s.press("Escape")
  await sleep(200)
}))

test("L4 the card grid scrolls with PageDown too", shot("L4", async () => {
  // Close the article, so the cards show rather than the reader.
  await ctx.s.waitFor(async () => {
    if (await ctx.readerTitle()) await key("Escape")
    return (await ctx.readerTitle()) === null
  }, "the article to close")
  await ctx.view("cards")
  await ctx.s.waitFor(async () => (await cardTitle()) === "Big Feed", "the Big Feed cards")
  await ctx.s.waitFor(() => ctx.s.exec(`const b = document.querySelector('[data-list-body]'); return b && b.scrollHeight > b.clientHeight`), "cards taller than the window")
  const from = await listTop()
  await key("PageDown")
  await scrolledPast(from, 1, "the cards to scroll")
}))

test("L5 Shift+J and Shift+K go round the unread feeds in sidebar order, opening a closed folder", shot("L5", async () => {
  const feeds = await order()
  assert.equal(feeds.length, 4)
  await (await ctx.s.waitFor(() => ctx.s.byText("aside button", "All articles"), "All articles")).click()
  await ctx.s.waitFor(async () => (await cardTitle()) === "All articles", "All articles")

  // From All it starts at the top of the sidebar.
  for (const f of [...feeds, feeds[0]]) {
    await key("j", { shift: true })
    await ctx.s.waitFor(async () => (await cardTitle()) === f.name, `Shift+J to open ${f.name}`)
  }
  await key("k", { shift: true })
  await ctx.s.waitFor(async () => (await cardTitle()) === feeds[3].name, "Shift+K to go round backwards")

  // The feed in the closed folder Bravo was opened, so Bravo was opened too.
  const b = (await ctx.groups()).find((g) => g.id === bravo)
  assert.equal(b.expanded, true, "the closed folder was opened and saved that way")
}))

test("L6 with a folder open, Shift+J goes to the next folder", shot("L6", async () => {
  await (await ctx.railOrFail("Alpha")).click()
  await ctx.s.waitFor(async () => (await cardTitle()) === "Alpha", "the Alpha folder")
  await key("j", { shift: true })
  await ctx.s.waitFor(async () => (await cardTitle()) === "Bravo", "Shift+J to open Bravo")
}))

test("L7 after Mark all as read, the setting moves on to the next unread feed", shot("L7", async () => {
  // L6 clicked the Alpha folder, which also folds it; open it again.
  await ctx.s.invoke("set_group_expanded", { id: alpha, expanded: true })
  await ctx.reloadUi()
  await ctx.leaveHome()
  // Off by default: marking all read stays put.
  const feeds = await order()
  await (await ctx.railOrFail(feeds[0].name)).click()
  await ctx.s.waitFor(async () => (await cardTitle()) === feeds[0].name, feeds[0].name)
  await key("a")
  await ctx.confirmDialog()
  await ctx.s.waitFor(async () => (await ctx.source(feeds[0].name)).unread === 0, "the first feed read")
  await sleep(400)
  assert.equal(await cardTitle(), feeds[0].name, "stays on the feed by default")

  await ctx.settings("Feeds")
  const opt = await ctx.s.waitFor(
    () => ctx.s.exec(`return [...document.querySelectorAll('[role=dialog] button')].find(b => b.textContent.trim() === 'Next unread feed') ?? null`),
    "the Next unread feed option",
  )
  await ctx.s.exec(`arguments[0].click()`, opt)
  await sleep(200)
  assert.equal(await ctx.s.exec(`return JSON.parse(localStorage.getItem('turbo-prefs')).afterMarkAll`), "next")
  await ctx.closeSettings()

  await (await ctx.railOrFail(feeds[1].name)).click()
  await ctx.s.waitFor(async () => (await cardTitle()) === feeds[1].name, feeds[1].name)
  await key("a")
  await ctx.confirmDialog()
  await ctx.s.waitFor(async () => (await cardTitle()) === feeds[2].name, `Mark all as read to move on to ${feeds[2].name}`)
  assert.equal((await ctx.source(feeds[1].name)).unread, 0)

  // The setting survives a restart of the page.
  await ctx.reloadUi()
  assert.equal(await ctx.s.exec(`return JSON.parse(localStorage.getItem('turbo-prefs')).afterMarkAll`), "next")
}))

test("L8 with every feed read, Shift+J says so and stays", shot("L8", async () => {
  await ctx.s.invoke("mark_all_read", { filter: { scope: "all" } })
  await ctx.reloadUi()
  await ctx.leaveHome()
  const feeds = await order()
  await (await ctx.railOrFail(feeds[3].name)).click()
  await ctx.s.waitFor(async () => (await cardTitle()) === feeds[3].name, feeds[3].name)
  await key("j", { shift: true })
  await ctx.waitText("Every feed is read.")
  assert.equal(await cardTitle(), feeds[3].name)
}))
