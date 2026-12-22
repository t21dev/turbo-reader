// C (issue #18). Feeds that send only a summary: the prompt under it, always
// loading one feed's articles from there, and the setting for every feed.
import { test, before, after } from "node:test"
import assert from "node:assert/strict"
import { launch, withShot } from "../lib/harness.mjs"
import { sleep } from "../lib/webdriver.mjs"

let ctx
const shot = (name, fn) => withShot(() => ctx, `summary-${name}`, fn)

before(async () => {
  ctx = await launch()
  for (const p of ["/summaries.xml", "/summaries-all.xml", "/blocked.xml"]) {
    await ctx.s.invoke("add_source", { url: ctx.url(p), groupId: null })
  }
  await list()
})
after(async () => {
  await ctx?.stop()
})

async function list() {
  await ctx.reloadUi()
  await ctx.leaveHome()
  await ctx.view("list")
  await (await ctx.railOrFail("All articles")).click()
  await sleep(300)
}
const body = () => ctx.s.exec(`return document.querySelector('.prose-feed')?.innerHTML ?? ''`)
const toast = () => ctx.s.exec(`return document.querySelector('[data-reader-note]')?.textContent ?? null`)
const buttons = () =>
  ctx.s.exec(`const p = document.querySelector('[data-summary-prompt]');
              return p ? [...p.querySelectorAll('button')].map((b) => b.textContent.trim()) : null`)
const press = async (label) => {
  const b = await ctx.s.waitFor(() => ctx.s.byText("[data-summary-prompt] button", label), `"${label}" under the summary`)
  await b.click()
}
const loaded = () => ctx.s.waitFor(async () => (await body()).includes("FULL-BODY-MARKER"), "the full article")
const setPref = async (on) => {
  await ctx.s.exec(
    `const p = JSON.parse(localStorage.getItem('turbo-prefs') ?? '{}'); p.fullArticles = arguments[0];
     localStorage.setItem('turbo-prefs', JSON.stringify(p))`, on)
  await list()
}

test("S1 a summary offers the full article, and loads it", shot("S1", async () => {
  await ctx.open("A summary that offers the rest")
  assert.deepEqual(await buttons(), ["Load full content", "Always load full articles"])
  await sleep(300)
  assert.ok(!(await body()).includes("FULL-BODY-MARKER"), "nothing is fetched unasked")
  await press("Load full content")
  await loaded()
  assert.equal(await buttons(), null, "nothing left to offer")
  const src = await ctx.source("Fixture Summaries")
  assert.equal(src.fullContent, false, "the feed is not changed")
}))

test("S2 a whole article and a comic are not summaries", shot("S2", async () => {
  await ctx.open("A whole article")
  assert.equal(await buttons(), null)
  await ctx.open("A comic")
  assert.equal(await buttons(), null)
}))

test("S3 always load full articles sets the feed and loads this one", shot("S3", async () => {
  await ctx.open("A second summary")
  await press("Always load full articles")
  await loaded()
  await ctx.s.waitFor(async () => (await ctx.source("Fixture Summaries")).fullContent === true, "the feed to be set")
  assert.equal(await buttons(), null)
}))

test("S4 a page that refuses says why and keeps the offer", shot("S4", async () => {
  await ctx.open("A teaser behind a bot check")
  await press("Load full content")
  await ctx.s.waitFor(async () => /only shows the full article in a browser/.test((await toast()) ?? ""), "the reason")
  assert.deepEqual(await buttons(), ["Load full content", "Always load full articles"])
}))

test("S5 the setting loads summaries from every feed on open", shot("S5", async () => {
  await setPref(true)
  await ctx.open("A summary loaded by the setting")
  await loaded()
  assert.equal(await toast(), null, "no toast for an automatic load")

  // A post that is just short: no error for something nobody asked for.
  await ctx.open("A short post")
  await ctx.s.waitFor(async () => (await buttons()) !== null, "the offer once the page had no more")
  assert.deepEqual(await buttons(), ["Load full content"], "always is already on")
  assert.equal(await toast(), null)
  await setPref(false)
}))

test("S6 the prompt in each theme", async () => {
  await ctx.open("A short post")
  for (const mode of ["light", "paper", "linen", "dark", "nord", "vampire"]) {
    await ctx.s.exec(
      `const c = document.documentElement.classList;
       for (const p of ['paper', 'linen', 'nord', 'vampire']) c.toggle(p, p === arguments[0]);
       c.toggle('dark', ['dark', 'nord', 'vampire'].includes(arguments[0]))`, mode)
    await sleep(150)
    await ctx.shot(`summary-theme-${mode}`)
  }
})
