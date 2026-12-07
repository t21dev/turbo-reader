//! Text the Rust side shows, in the interface language: the tray menu and the
//! notifications. The page owns the translations (`src/locales/`); it sends
//! the few strings Rust needs at start and whenever the language changes, as
//! a map from the English text to its translation. Until then, and for any
//! string it didn't send, the English is shown.

use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};

use tauri::AppHandle;

static STRINGS: OnceLock<Mutex<HashMap<String, String>>> = OnceLock::new();

fn table() -> &'static Mutex<HashMap<String, String>> {
    STRINGS.get_or_init(|| Mutex::new(HashMap::new()))
}

/// `en` in the interface language, with each `{name}` filled from `values`.
pub fn tr(en: &str, values: &[(&str, String)]) -> String {
    let mut text = table()
        .lock()
        .ok()
        .and_then(|t| t.get(en).filter(|v| !v.trim().is_empty()).cloned())
        .unwrap_or_else(|| en.to_string());
    for (name, value) in values {
        text = text.replace(&format!("{{{name}}}"), value);
    }
    text
}

/// One of two texts by count, as the page's `tn()` does for one and many.
pub fn trn(count: i64, one: &str, other: &str, values: &[(&str, String)]) -> String {
    let mut all = vec![("count", count.to_string())];
    all.extend(values.iter().cloned());
    tr(if count == 1 { one } else { other }, &all)
}

/// The page's translations of the strings above; relabels the tray if it is up.
#[tauri::command]
pub fn set_ui_strings(app: AppHandle, strings: HashMap<String, String>) {
    if let Ok(mut t) = table().lock() {
        *t = strings;
    }
    crate::background::relabel_tray(&app);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn english_until_translated_and_fills_values() {
        assert_eq!(
            trn(1, "{count} new article", "{count} new articles", &[]),
            "1 new article"
        );
        assert_eq!(
            trn(3, "{count} new article", "{count} new articles", &[]),
            "3 new articles"
        );
        assert_eq!(
            tr(
                "{list} and {count} more feeds",
                &[("list", "A, B".into()), ("count", "2".into())]
            ),
            "A, B and 2 more feeds"
        );
    }
}
