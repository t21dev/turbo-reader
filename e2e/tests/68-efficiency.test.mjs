// Doing less work without doing anything differently: quiet refreshes, the
// feed list without its inline favicons, less memory while hidden, a refresh
// that stores only what is new, and rows off screen skipping layout. Each is
// checked for what it saves and for what the reader sees, which must be the
// same as before.
import { test, before, after } from "node:test"
import assert from "node:assert/strict"
import { launch, withShot } from "../lib/harness.mjs"
import { sleep } from "../lib/webdriver.mjs"

let ctx
const shot = (name, fn) => withShot(() => ctx, `efficiency-${name}`, fn)
const isWindows = process.platform === "win32"

before(async () => {
  ctx = await launch()
  // Feeds that never change, so a refresh brings nothing new.
  for (const p of ["/rss.xml", "/etag.xml"]) {
    await ctx.s.invoke("add_source", { url: ctx.url(p), groupId: null })
  }
  await ctx.s.invoke("fetch_all")
  await ctx.reloadUi()
  await ctx.leaveHome()
  await ctx.view("list")
  await (await ctx.railOrFail("All articles")).click()
  await sleep(400)
})
after(async () => {
  await ctx?.stop()
})

/** Count the window's IPC calls by command, passing every one through. */
async function spy() {
  await ctx.s.exec(`
    window.__ipc = {};
    if (!window.__ipcSpy) {
      window.__ipcSpy = true;
      const real = window.fetch.bind(window);
      window.fetch = (input, init) => {
        const url = typeof input === 'string' ? input : input.url;
        const at = url.indexOf('ipc.localhost/');
        if (at !== -1) {
          const name = decodeURIComponent(url.slice(at + 14).split('?')[0]);
          let args = null;
          try { args = init && typeof init.body === 'string' ? JSON.parse(init.body) : null } catch {}
          (window.__ipc[name] = window.__ipc[name] || []).push(args);
        }
        return real(input, init);
      };
    }`)
}
const callArgs = (cmd) => ctx.s.exec(`return (window.__ipc || {})[arguments[0]] || []`, cmd)
const calls = async (cmd) => (await callArgs(cmd)).length

/** Refresh from inside the page, as the refresh button's command does, and
    wait for the window to take the result in. */
async function refreshFromPage() {
  await ctx.s.exec(`window.__TAURI_INTERNALS__.invoke('fetch_all')`)
  await ctx.s.waitFor(async () => (await calls("list_sources")) > 0, "the feed list to update after the refresh")
  await sleep(800)
}

const growTitles = async () =>
  (await ctx.items()).map((x) => x.title).filter((t) => t.startsWith("Grow item"))
const newestGrow = async () =>
  (await growTitles()).sort((a, b) => Number(a.split(" ").pop()) - Number(b.split(" ").pop())).pop()

/* -------------------------------------------------------------------------- */

test("E1 quiet refresh is the default, and a refresh with nothing new reloads only the feed list", shot("E1", async () => {
  await ctx.settings("Feeds")
  assert.ok((await ctx.pageText()).includes("After a refresh"), "the setting is in Settings > Feeds")
  const chosen = await ctx.s.exec(
    `return [...document.querySelectorAll('[role=radio][aria-checked=true]')].map(b => b.textContent.trim())`,
  )
  assert.ok(chosen.includes("Update what changed"), `selected: ${chosen}`)
  await ctx.closeSettings()

  const before = await ctx.titles()
  await spy()
  await refreshFromPage()
  assert.equal(await calls("list_items"), 0, "the article list was not reloaded")
  assert.equal(await calls("home_summary"), 0, "nor home")
  assert.ok((await calls("list_sources")) >= 1, "the feed list was, for last checked and failures")
  assert.deepEqual(await ctx.titles(), before, "the list on screen is unchanged")
}))

test("E2 a refresh that brings something new still shows it at once", shot("E2", async () => {
  await ctx.s.invoke("add_source", { url: ctx.url("/grow.xml"), groupId: null })
  await spy()
  // grow.xml gains an article on every fetch.
  await refreshFromPage()
  await ctx.s.waitFor(async () => (await calls("list_items")) > 0, "the article list to reload")
  const newest = await newestGrow()
  await ctx.s.waitFor(async () => (await ctx.titles()).includes(newest), `"${newest}" in the list`)
}))

test("E3 a second refresh stores only the new article, not the ones already there", shot("E3", async () => {
  const grow = (await growTitles()).length
  const before = (await ctx.stats()).items
  const report = await ctx.s.invoke("fetch_all")
  assert.equal(report.new_items, 1, "one new article from the growing feed")
  assert.equal((await ctx.stats()).items, before + 1, "and exactly one more stored")
  const titles = await growTitles()
  assert.equal(titles.length, grow + 1)
  assert.equal(new Set(titles).size, titles.length, "no duplicates")
  assert.equal(report.sources, 3, "every feed was checked")
  assert.deepEqual(report.errors, [], "and none failed")
}))

test("E4 Reload everything brings back the old behaviour", shot("E4", async () => {
  // Without the growing feed, a refresh brings nothing new.
  await ctx.s.invoke("delete_source", { id: (await ctx.source("Growing")).id })
  await ctx.settings("Feeds")
  await ctx.s.exec(
    `[...document.querySelectorAll('[role=radio]')].find(b => b.textContent.trim() === 'Reload everything').click()`,
  )
  await ctx.s.waitFor(
    () => ctx.s.exec(`return JSON.parse(localStorage.getItem('turbo-prefs') || '{}').quietRefresh === false`),
    "the choice saved",
  )
  await ctx.closeSettings()
  await spy()
  await refreshFromPage()
  await ctx.s.waitFor(async () => (await calls("list_items")) > 0, "the article list reloaded anyway")

  // and back, for the tests after this one
  await ctx.settings("Feeds")
  await ctx.s.exec(
    `[...document.querySelectorAll('[role=radio]')].find(b => b.textContent.trim() === 'Update what changed').click()`,
  )
  await ctx.s.waitFor(
    () => ctx.s.exec(`return JSON.parse(localStorage.getItem('turbo-prefs') || '{}').quietRefresh === true`),
    "switched back",
  )
  await ctx.closeSettings()
}))

test("E5 the feed list is sent without inline favicons, which still show in the sidebar", shot("E5", async () => {
  // The icon lookup after a refresh stores the fixture's favicon inline.
  await ctx.s.waitFor(
    async () => (await ctx.sources()).some((x) => (x.iconUrl ?? "").startsWith("data:")),
    "a favicon stored inline",
    { timeout: 20000 },
  )
  await ctx.reloadUi()
  await ctx.leaveHome()
  await spy()
  await refreshFromPage()
  const args = await callArgs("list_sources")
  assert.ok(args.length > 0, "the feed list reloaded")
  assert.ok(args.every((a) => a && a.inlineIcons === false), `asked without icons: ${JSON.stringify(args)}`)
  assert.equal(await calls("source_icons"), 0, "the cached icons were reused")
  await ctx.s.waitFor(
    () => ctx.s.exec(`return [...document.querySelectorAll('aside img')].some(i => i.src.startsWith('data:'))`),
    "the favicon in the sidebar",
  )
  // Agents and older callers still get the icons.
  const raw = await ctx.s.invoke("list_sources")
  assert.ok(raw.some((x) => (x.icon_url ?? "").startsWith("data:")), "list_sources still sends icons by default")
}))

test("E6 less memory while hidden is on by default, can be switched off, and hiding loses nothing", shot("E6", async () => {
  const prefs = await ctx.s.invoke("get_background")
  assert.equal(prefs.lowMemoryHidden, true, "on by default")
  if (!isWindows) return

  await ctx.settings("Background")
  const sw = `[role=switch][aria-labelledby=bg-memory]`
  await ctx.s.waitFor(() => ctx.s.exec(`return !!document.querySelector(arguments[0])`, sw), "the switch in Settings > Background")
  assert.equal(await ctx.s.exec(`return document.querySelector(arguments[0]).getAttribute('aria-checked')`, sw), "true")
  await ctx.closeSettings()

  // Open an article, hide the window to the tray and bring it back: the page
  // is exactly where it was.
  const first = (await ctx.titles())[0]
  await ctx.open(first)
  await ctx.s.invoke("set_background", { prefs: { ...(await ctx.s.invoke("get_background")), closeToTray: true } })
  await ctx.s.exec(`window.__TAURI_INTERNALS__.invoke('plugin:window|close', { label: 'main' }).catch(() => null)`)
  await sleep(1200)
  assert.equal(await ctx.s.invoke("plugin:window|is_visible", { label: "main" }), false, "hidden")
  await ctx.s.exec(`window.__TAURI_INTERNALS__.invoke('plugin:window|show', { label: 'main' })`)
  await ctx.s.exec(`window.__TAURI_INTERNALS__.invoke('plugin:window|set_focus', { label: 'main' })`)
  await ctx.s.waitFor(async () => (await ctx.s.invoke("plugin:window|is_visible", { label: "main" })) === true, "shown again")
  assert.equal(await ctx.readerTitle(), first, "the same article is still open")
  await ctx.s.invoke("set_background", { prefs: { ...(await ctx.s.invoke("get_background")), closeToTray: false } })

  // Switched off, and remembered.
  await ctx.settings("Background")
  await ctx.s.exec(`document.querySelector(arguments[0]).click()`, sw)
  await ctx.s.waitFor(async () => (await ctx.s.invoke("get_background")).lowMemoryHidden === false, "switched off")
  await ctx.closeSettings()
  await ctx.reloadUi()
  assert.equal((await ctx.s.invoke("get_background")).lowMemoryHidden, false, "still off after a reload")
}))

test("E7 rows and cards off screen skip layout, and the list still scrolls and opens them", shot("E7", async () => {
  await ctx.leaveHome()
  // Cards first: with an article open, card view shows the reader instead.
  await ctx.view("cards")
  await ctx.s.waitFor(() => ctx.s.exec(`return !!document.querySelector('article.card-tile')`), "the card grid")
  const cardCv = await ctx.s.exec(`return getComputedStyle(document.querySelector('article.card-tile')).contentVisibility`)
  assert.equal(cardCv, "auto", "cards use content-visibility")

  await ctx.view("list")
  const cv = await ctx.s.exec(
    `const r = document.querySelector('article.list-row'); return r ? getComputedStyle(r).contentVisibility : null`,
  )
  assert.equal(cv, "auto", "rows too")
  // The last row can be reached and opened.
  const titles = await ctx.titles()
  const last = titles[titles.length - 1]
  await ctx.s.exec(`[...document.querySelectorAll('article.list-row')].pop().scrollIntoView()`)
  await ctx.open(last)
}))
