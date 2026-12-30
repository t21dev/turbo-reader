/// <reference lib="es2022.intl" />
import { api } from "@/lib/api"
import { locale } from "@/lib/i18n"

/** The step-by-step guide to an Azure Translator key. */
export const TRANSLATION_GUIDE = "https://github.com/t21dev/turbo-reader/blob/main/docs/translation.md"

/** The languages both Google and Azure translate into, by the codes both take. */
const TARGETS = (
  "af am ar as awa az ba be bg bho bn bo bs ca ce ceb ckb cs cv cy da de doi dv dz el en es et eu fa fi fil fj fo fr " +
  "fr-CA ga gl gom gu ha haw he hi hr ht hu hy id ig is it iu ja jv ka kha kk km kmr kn ko ky la lb ln lo lt luo lus " +
  "lv mai mg mi mk ml mn-Cyrl mr ms mt my nb ne nl nso oc or pa pl ps pt pt-PT ro ru rw sa sat sd si sk sl sm sn so " +
  "sq sr-Cyrl st su sv sw ta te tet tg th ti tk tn to tr tt ty ug uk ur uz vi xh yo yue zh-Hans zh-Hant zu"
).split(" ")

const RTL = new Set(["ar", "ckb", "dv", "fa", "he", "ps", "sd", "ug", "ur"])

export function directionOf(code: string): "ltr" | "rtl" {
  return RTL.has(code) ? "rtl" : "ltr"
}

/** The language to offer first: the one the app itself is shown in. */
export function defaultTarget(): string {
  const code = locale()
  if (code === "zh-CN") return "zh-Hans"
  if (code === "zh-TW") return "zh-Hant"
  return TARGETS.includes(code) ? code : code.split("-")[0]
}

export function isTarget(code: unknown): code is string {
  return typeof code === "string" && TARGETS.includes(code)
}

/** Names WebView2 does not have. */
const NAMES: Record<string, string> = {
  awa: "Awadhi",
  ba: "Bashkir",
  bo: "Tibetan",
  ce: "Chechen",
  cv: "Chuvash",
  dz: "Dzongkha",
  fj: "Fijian",
  kha: "Khasi",
  luo: "Luo",
  sat: "Santali",
  tet: "Tetum",
  ty: "Tahitian",
}

/** A language's name in the language of the interface. */
export function languageName(code: string): string {
  try {
    const name = new Intl.DisplayNames([locale()], { type: "language" }).of(code)
    return !name || name === code ? (NAMES[code] ?? code) : name
  } catch {
    return code
  }
}

/** Every language to translate into, by name. */
export function targets(): { code: string; name: string }[] {
  return TARGETS.map((code) => ({ code, name: languageName(code) })).sort((a, b) =>
    a.name.localeCompare(b.name, locale()),
  )
}

// ------------------------------ reading time ------------------------------

const WORDS_A_MINUTE = 220

/** Minutes to read an article, or null when it has no text to read. Code is
    left out: it is looked over, not read word by word. */
export function readingMinutes(html: string): number | null {
  const doc = new DOMParser().parseFromString(html, "text/html")
  for (const el of doc.querySelectorAll("pre")) el.remove()
  // Counts words in scripts that put no spaces between them, too.
  let words = 0
  for (const s of new Intl.Segmenter(undefined, { granularity: "word" }).segment(doc.body.textContent ?? "")) {
    if (s.isWordLike) words++
  }
  return words === 0 ? null : Math.max(1, Math.round(words / WORDS_A_MINUTE))
}

// ------------------------------- translating ------------------------------

const BLOCK =
  "address,article,aside,blockquote,caption,center,col,colgroup,dd,details,div,dl,dt,figcaption,figure,footer," +
  "h1,h2,h3,h4,h5,h6,header,hr,li,main,nav,ol,p,pre,section,summary,table,tbody,td,tfoot,th,thead,tr,ul"
/** Put back exactly as they were, never translated. */
const FIXED = "audio,br,code,img,kbd,picture,samp,source,track,var,video,wbr"
/** Of those, the ones whose text is sent, so the sentence around it makes sense. */
const FIXED_TEXT = "code,kbd,samp,var"
const LETTER = /\p{L}/u

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")

/** Stretches of text and inline formatting that belong to one block. */
function runsIn(parent: Element, out: ChildNode[][] = []): ChildNode[][] {
  let run: ChildNode[] = []
  const flush = () => {
    if (run.some((n) => LETTER.test(n.textContent ?? ""))) out.push(run)
    run = []
  }
  for (const node of parent.childNodes) {
    if (node instanceof Element && (node.matches(BLOCK) || node.querySelector(BLOCK))) {
      flush()
      if (!node.matches("pre")) runsIn(node, out)
    } else {
      run.push(node)
    }
  }
  flush()
  return out
}

/** A run as text to send. Its elements become numbered tags with nothing on
    them, so no address of a link or a picture leaves the computer. */
function encode(nodes: Iterable<Node>, elements: Element[]): string {
  let s = ""
  for (const node of nodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      s += escape(node.nodeValue ?? "")
    } else if (node instanceof Element) {
      const i = elements.push(node) - 1
      if (node.matches(FIXED_TEXT)) {
        s += `<code i="${i}" class="notranslate">${escape(node.textContent ?? "")}</code>`
      } else if (node.matches(FIXED)) {
        s += node.matches("br") ? `<br i="${i}">` : `<img i="${i}">`
      } else {
        s += `<span i="${i}">${encode(node.childNodes, elements)}</span>`
      }
    }
  }
  return s
}

/** Google puts a space between an element and the punctuation next to it. */
const tidy = (s: string) => s.replace(/^\s+(?=[.,)]+(\s|$))/, "").replace(/\(\s+$/, "(")

/** The answer as nodes: the article's own elements, by number, around the
    text that came back. Any other markup in it is dropped. */
function decode(answer: string, elements: Element[]): DocumentFragment {
  const out = document.createDocumentFragment()
  const placed = new Set<number>()
  const build = (from: Node, to: Node) => {
    for (const node of from.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        to.appendChild(document.createTextNode(tidy(node.nodeValue ?? "")))
        continue
      }
      if (!(node instanceof Element)) continue
      const i = Number(node.getAttribute("i") || NaN)
      const own = elements[i]
      if (!own) {
        build(node, to)
      } else if (own.matches(FIXED)) {
        if (!placed.has(i)) to.appendChild(own.cloneNode(true))
      } else {
        build(node, to.appendChild(own.cloneNode(false)))
      }
      placed.add(i)
    }
  }
  build(new DOMParser().parseFromString(answer, "text/html").body, out)
  // A picture the service lost still belongs to the article.
  elements.forEach((el, i) => {
    if (!placed.has(i) && el.matches("audio,img,picture,video")) out.appendChild(el.cloneNode(true))
  })
  return out
}

export type Translation = { title: string; content: string }

/** This session's translations, so going back to one asks for nothing. */
const kept = new Map<string, { source: Translation; result: Translation }>()
const KEEP = 30

export async function translateArticle(id: number, source: Translation, to: string): Promise<Translation> {
  const key = `${id} ${to}`
  const old = kept.get(key)
  if (old && old.source.title === source.title && old.source.content === source.content) return old.result

  const doc = new DOMParser().parseFromString(source.content, "text/html")
  const runs = runsIn(doc.body).map((nodes) => {
    const elements: Element[] = []
    return { nodes, elements, text: encode(nodes, elements) }
  })
  const [title, ...answers] = await api.translateTexts([escape(source.title), ...runs.map((r) => r.text)], to)
  runs.forEach((run, i) => {
    run.nodes[0].before(decode(answers[i], run.elements))
    for (const node of run.nodes) node.remove()
  })
  // Code stays left to right in an article that no longer is.
  if (directionOf(to) === "rtl") for (const el of doc.querySelectorAll("pre")) el.setAttribute("dir", "ltr")
  const result = {
    title: decode(title, []).textContent ?? "",
    content: doc.body.innerHTML,
  }
  kept.delete(key)
  kept.set(key, { source, result })
  if (kept.size > KEEP) kept.delete(kept.keys().next().value!)
  return result
}
