// Unread only stays on after a restart (issue #15), and the sidebar can hide
// feeds with nothing unread (issue #17).
import { test, before, after } from "node:test"
import assert from "node:assert/strict"
import { launch, withShot } from "../lib/harness.mjs"
import { sleep } from "../lib/webdriver.mjs"

let ctx
const shot = (name, fn) => withShot(() => ctx, `readfeeds-${name}`, fn)

before(async () => {
  ctx = await launch()
  await ctx.s.invoke("add_source", { url: ctx.url("/rss.xml"), groupId: null })
  await ctx.s.invoke("add_source", { url: ctx.url("/atom.xml"), groupId: null })
  await ctx.reloadUi()
  await ctx.leaveHome()
  await ctx.view("list")
})
after(async () => {
  await ctx?.stop()
})

const prefs = () => ctx.s.exec(`return JSON.parse(localStorage.getItem('turbo-prefs') || '{}')`)
const shown = (label) => ctx.s.exec(`return [...document.querySelectorAll('aside button')].some(b => b.textContent.includes(arguments[0]))`, label)

test("F1 unread only survives a restart", shot("F1", async () => {
  await (await ctx.railOrFail("Fixture RSS")).click()
  await sleep(300)
  await ctx.s.exec(`document.activeElement?.blur()`)
  await ctx.s.press("u")
  await ctx.s.waitFor(() => ctx.s.byLabel("Showing unread only (u)"), "unread only on")
  assert.equal(await ctx.s.exec(`return localStorage.getItem('turbo-unread-only')`), "on")

  await ctx.reloadAndCheck()
  // Straight to the feed: leaveHome would click All articles, which is the
  // way to switch unread only off.
  await (await ctx.railOrFail("Fixture RSS")).click()
  await sleep(300)
  assert.ok(await ctx.s.byLabel("Showing unread only (u)"), "still unread only after a restart")

  // switching it off is kept too
  await ctx.s.exec(`document.activeElement?.blur()`)
  await ctx.s.press("u")
  await ctx.s.waitFor(() => ctx.s.byLabel("Showing all articles (u)"), "unread only off")
  await ctx.reloadAndCheck()
  assert.equal(await ctx.s.exec(`return localStorage.getItem('turbo-unread-only')`), "off")
}))

test("F2 Read feeds › Hide leaves out feeds with nothing unread, and brings them back", shot("F2", async () => {
  await ctx.leaveHome()
  assert.equal((await prefs()).hideReadFeeds ?? false, false, "off by default")
  await ctx.s.invoke("mark_all_read", { filter: { scope: "source", id: (await ctx.source("Fixture Atom")).id } })
  await ctx.reloadUi()
  await ctx.leaveHome()
  assert.ok(await shown("Fixture Atom"), "a read feed shows while the setting is off")

  await ctx.settings("Feeds")
  const hide = await ctx.s.waitFor(
    () => ctx.s.exec(`return [...document.querySelectorAll('[role=dialog] [role=radio], [role=dialog] button')].find(b => b.textContent.trim() === 'Hide') ?? null`),
    "the Hide option under Read feeds",
  )
  await ctx.s.exec(`arguments[0].click()`, hide)
  await sleep(200)
  assert.equal((await prefs()).hideReadFeeds, true)
  await ctx.closeSettings()

  await ctx.s.waitFor(async () => !(await shown("Fixture Atom")), "the read feed to leave the sidebar")
  assert.ok(await shown("Fixture RSS"), "a feed with unread articles stays")

  // The feed that is open stays until you leave it.
  await (await ctx.railOrFail("Fixture RSS")).click()
  await sleep(300)
  await ctx.s.exec(`document.activeElement?.blur()`)
  await ctx.s.press("a")
  await ctx.confirmDialog()
  await ctx.s.waitFor(async () => (await ctx.source("Fixture RSS")).unread === 0, "the open feed read")
  await sleep(400)
  assert.ok(await shown("Fixture RSS"), "the open feed stays while it is open")
  await (await ctx.railOrFail("All articles")).click()
  await ctx.waitText("All caught up.")
  assert.equal(await shown("Fixture RSS"), false, "every feed read: none listed")

  // New articles bring a feed back.
  const one = (await ctx.items({ scope: "source", id: (await ctx.source("Fixture Atom")).id }))[0]
  await ctx.s.invoke("set_read", { ids: [one.id], read: false })
  await ctx.reloadUi()
  await ctx.leaveHome()
  await ctx.s.waitFor(() => shown("Fixture Atom"), "the feed back with an unread article")
  await ctx.waitNoText("All caught up.")

  // and the choice survives a restart
  await ctx.reloadAndCheck()
  assert.equal((await prefs()).hideReadFeeds, true)
  assert.equal(await shown("Fixture RSS"), false)
}))
