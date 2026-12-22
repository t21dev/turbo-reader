/** Longest text, in characters, that still reads as a feed's summary. */
const SUMMARY_MAX = 600
/** Less text than this beside a picture is a caption: a comic or a photo
    post, which is the whole article. */
const CAPTION_MAX = 40

/** Whether an article's body looks like the summary some feeds send in place
    of the article. A guess from its length, so it only ever offers to load
    more, or loads more when the reader asked for that. Issue #18. */
export function looksLikeSummary(html: string): boolean {
  // Markup this long is an article; not worth parsing to count.
  if (html.length > 20_000) return false
  const doc = new DOMParser().parseFromString(html, "text/html")
  const length = (doc.body.textContent ?? "").replace(/\s+/g, " ").trim().length
  if (length > SUMMARY_MAX) return false
  return length >= CAPTION_MAX || !doc.querySelector("img, picture, video, audio, iframe")
}
