// Reading settings per feed (#8), fonts installed on the computer (#10),
// shortcuts the reader can change (#9), and the f key.
import { test, before, after } from "node:test"
import assert from "node:assert/strict"
import { launch, withShot } from "../lib/harness.mjs"
import { sleep } from "../lib/webdriver.mjs"

let ctx
const shot = (name, fn) => withShot(() => ctx, `feed-reading-${name}`, fn)
const isWindows = process.platform === "win32"

before(async () => {
  ctx = await launch()
  for (const p of ["/rss.xml", "/atom.xml", "/teaser.xml"]) {
    await ctx.s.invoke("add_source", { url: ctx.url(p), groupId: null })
  }
  await ctx.reloadUi()
  await ctx.leaveHome()
  await ctx.view("list")
})
after(async () => {
  await ctx?.stop()
})

/** The article on screen: its direction and the font it is drawn in. */
const article = () =>
  ctx.s.exec(`const a = document.querySelector('article.reader-column');
    return a ? { dir: a.getAttribute('dir'), font: getComputedStyle(a).getPropertyValue('--reader-font').trim() } : null`)

async function moreMenu(...path) {
  const btn = await ctx.s.waitFor(() => ctx.s.byLabel("More"), "the More button")
  await btn.click()
  for (const text of path) {
    const el = await ctx.s.waitFor(() => ctx.s.byText('[role="menu"] button', text), `"${text}" in More`)
    await el.click()
    await sleep(150)
  }
  await ctx.s.press("Escape")
  await sleep(200)
}

test("F1 a feed keeps its own direction, and the others keep theirs", shot("F1", async () => {
  await ctx.open("Alpha arrives within the hour")
  assert.equal((await article()).dir, "ltr", "precondition: left to right")
  await moreMenu("This feed", "Text direction", "Right to left")
  await ctx.s.waitFor(async () => (await article()).dir === "rtl", "this feed right to left")

  await ctx.open("Atom one")
  assert.equal((await article()).dir, "ltr", "another feed is untouched")
  const global = await ctx.s.exec(`return document.documentElement.style.getPropertyValue('--reader-dir')`)
  assert.equal(global, "ltr", "the global setting is untouched")

  await ctx.open("Alpha arrives within the hour")
  assert.equal((await article()).dir, "rtl", "the feed remembers")
  await ctx.reloadAndCheck()
  await ctx.leaveHome()
  await ctx.open("Alpha arrives within the hour")
  assert.equal((await article()).dir, "rtl", "and keeps it after reopening")
}))

test("F2 Settings lists the feed, and Reset gives it the global settings back", shot("F2", async () => {
  await ctx.settings("Reading")
  await ctx.waitText("Feeds with their own settings")
  await ctx.waitText("Right to left")
  const reset = await ctx.s.waitFor(
    () => ctx.s.byText("#settings-body button", "Reset"),
    "the feed's Reset",
  )
  await reset.click()
  await ctx.waitText("None yet")
  await ctx.closeSettings()
  await ctx.s.waitFor(async () => (await article()).dir === "ltr", "the feed back to left to right")
}))

test("F3 a font installed on the computer can be the article font", shot("F3", async () => {
  const fonts = await ctx.s.invoke("system_fonts")
  assert.ok(Array.isArray(fonts), "a list")
  if (isWindows) assert.ok(fonts.includes("Arial"), "Windows lists Arial")
  if (fonts.length === 0) return
  const pick = fonts.includes("Arial") ? "Arial" : fonts[0]

  await ctx.settings("Reading")
  const card = await ctx.s.waitFor(
    () => ctx.s.byText('[aria-label="Article font"] [role=radio]', "From this computer"),
    "the installed-font card",
  )
  await card.click()
  const row = await ctx.s.waitFor(
    () => ctx.s.byText('[role=listbox][aria-label="Installed fonts"] [role=option]', pick),
    `${pick} in the list`,
  )
  await row.click()
  await ctx.s.waitFor(
    async () =>
      (await ctx.s.exec(`return getComputedStyle(document.documentElement).getPropertyValue('--reader-font').trim()`)).startsWith(`"${pick}"`),
    `${pick} as the article font`,
  )
  await ctx.closeSettings()
  await ctx.reloadAndCheck()
  const font = await ctx.s.exec(`return getComputedStyle(document.documentElement).getPropertyValue('--reader-font').trim()`)
  assert.ok(font.startsWith(`"${pick}"`), "kept after reopening")
  await ctx.leaveHome()
}))

const bindings = () => ctx.s.exec(`return JSON.parse(localStorage.getItem('turbo-keys') || '{}')`)

test("F4 a shortcut can take a new key, and a key in use is named before it moves", shot("F4", async () => {
  await ctx.settings("Shortcuts")
  await (await ctx.s.waitFor(() => ctx.s.byText('[role=option]', "Star or unstar"), "Star or unstar")).click()
  await (await ctx.s.waitFor(() => ctx.s.byText("aside button", "Add another key"), "Add another key")).click()
  await ctx.waitText("Press a key")
  await ctx.s.press("x")
  await ctx.s.waitFor(async () => ((await bindings()).star ?? []).includes("x"), "x saved for Star")

  // j belongs to Next article: asked first, then moved.
  await (await ctx.s.waitFor(() => ctx.s.byText("aside button", "Add another key"), "Add another key")).click()
  await ctx.s.press("j")
  await ctx.waitText("is Next article now")
  await (await ctx.s.byText("aside button", "Move it here")).click()
  await ctx.s.waitFor(async () => {
    const b = await bindings()
    return (b.star ?? []).includes("j") && !(b.next ?? ["j"]).includes("j")
  }, "j moved from Next article to Star")
  // Escape while recording cancels, and does not close Settings.
  await (await ctx.s.byText("aside button", "Add another key")).click()
  await ctx.s.press("Escape")
  assert.ok(await ctx.s.exec(`return !!document.getElementById('settings-title')`), "Settings still open")
  await ctx.closeSettings()

  await ctx.open("Alpha arrives within the hour")
  await ctx.s.exec(`document.activeElement?.blur()`)
  const starred = () => ctx.s.exec(`return !!document.querySelector('[aria-label^="Unstar"]')`)
  const before = await starred()
  await ctx.s.press("x")
  await ctx.s.waitFor(async () => (await starred()) !== before, "x stars the article")
  await ctx.s.press("x")
  await ctx.s.waitFor(async () => (await starred()) === before, "and unstars it")
  // The sheet shows the new key.
  await ctx.s.press("?")
  await ctx.waitText("Star or unstar")
  const sheet = await ctx.pageText()
  assert.match(sheet, /x\s+j\s*Star or unstar/, "the sheet lists x and j for Star")
  await ctx.s.press("Escape")
  // the sheet plays its exit before it unmounts; keys wait for it
  await ctx.waitNoText("Change shortcuts", "the sheet to close")

  // Reset all puts the defaults back.
  await ctx.settings("Shortcuts")
  await (await ctx.s.waitFor(() => ctx.s.byText("aside button", "Reset all"), "Reset all")).click()
  await ctx.s.waitFor(async () => Object.keys(await bindings()).length === 0, "defaults back")
  await ctx.closeSettings()
}))

test("F5 pressing a key in the search shows what it does", shot("F5", async () => {
  await ctx.settings("Shortcuts")
  const box = await ctx.s.find("#shortcut-search")
  await box.click()
  await ctx.s.press("ArrowDown")
  await ctx.waitText("does")
  const options = await ctx.s.exec(`return [...document.querySelectorAll('[aria-label=Commands] [role=option]')].map(o => o.textContent)`)
  assert.equal(options.length, 1, "one command")
  assert.match(options[0], /Next article/)
  await ctx.closeSettings()
}))

test("F6 f loads the full article", shot("F6", async () => {
  await ctx.open("A teaser with a full page")
  await ctx.s.exec(`document.activeElement?.blur()`)
  await ctx.s.press("f")
  await ctx.waitText("FULL-BODY-MARKER", "the full article", { timeout: 15000 })
}))
