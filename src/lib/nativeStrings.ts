import { invoke } from "@tauri-apps/api/core"
import { m, onLanguageChange, t } from "@/lib/i18n"

/** What the Rust side shows by itself: the tray menu and the notifications
    after a background refresh (src-tauri/src/strings.rs). Rust keeps these
    in English until the page sends their translations. */
const NATIVE = [
  m("Open Turbo Reader"),
  m("Refresh now"),
  m("Quit Turbo Reader"),
  m("{count} new article"),
  m("{count} new articles"),
  m("{list} and {count} more feeds"),
  m("{count} new article while you were away"),
  m("{count} new articles while you were away"),
  m("{list} and {count} more"),
]

function send() {
  const strings = Object.fromEntries(NATIVE.map((en) => [en, t(en)]))
  void invoke("set_ui_strings", { strings }).catch(() => undefined)
}

/** Sends the strings now and again after every language change. */
export function syncNativeStrings() {
  send()
  onLanguageChange(send)
}
