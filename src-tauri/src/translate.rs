//! Translating an article, off until it is switched on in Settings > Reading.
//!
//! Text goes to Google's public endpoint, or to Azure Translator once the
//! reader has saved a key of their own. The page sends each paragraph with
//! numbered placeholders for its links and formatting, and reads only the text
//! back (`src/lib/translate.ts`), so nothing a service returns is ever used as
//! markup.

use crate::commands::AppState;
use regex::Regex;
use rusqlite::{Connection, OptionalExtension};
use serde::Serialize;
use serde_json::Value;
use std::sync::LazyLock;
use tauri::State;

const GOOGLE: &str = "https://translate.googleapis.com/translate_a/t";
const AZURE: &str = "https://api.cognitive.microsofttranslator.com/translate";

/// How much goes into one request. Azure takes 50,000 characters at most.
const BATCH_CHARS: usize = 8_000;
const BATCH_TEXTS: usize = 50;
/// The longest article sent, so one click cannot use up a month's allowance.
const MAX_CHARS: usize = 200_000;
/// Plenty to tell a language by.
const DETECT_CHARS: usize = 4_000;

fn e<T: std::fmt::Display>(err: T) -> String {
    err.to_string()
}

/* ------------------------------ the service ----------------------------- */

struct AzureKey {
    key: String,
    /// Empty for a "Global" resource, which needs none.
    region: String,
}

/// What Settings shows. The key itself never goes back to the page.
#[derive(Serialize)]
pub struct TranslationService {
    pub azure: bool,
    pub region: String,
}

fn azure_key(conn: &Connection) -> rusqlite::Result<Option<AzureKey>> {
    conn.query_row(
        "SELECT key, region FROM translation_key WHERE id = 1",
        [],
        |r| {
            Ok(AzureKey {
                key: r.get(0)?,
                region: r.get(1)?,
            })
        },
    )
    .optional()
}

fn save_key(conn: &Connection, key: &str, region: &str) -> Result<(), String> {
    let key = key.trim();
    // Azure shows regions as "West Europe" in places and wants "westeurope".
    let region = region.replace(char::is_whitespace, "").to_lowercase();
    if key.is_empty() || !key.chars().all(|c| c.is_ascii_graphic()) {
        return Err("That does not look like an Azure Translator key.".into());
    }
    if !region.chars().all(|c| c.is_ascii_alphanumeric()) {
        return Err("That does not look like an Azure region, such as westeurope.".into());
    }
    conn.execute(
        "INSERT INTO translation_key(id, key, region) VALUES(1, ?1, ?2)
         ON CONFLICT(id) DO UPDATE SET key = excluded.key, region = excluded.region",
        (key, &region),
    )
    .map_err(e)?;
    Ok(())
}

#[tauri::command]
pub fn translation_service(state: State<AppState>) -> Result<TranslationService, String> {
    let conn = state.db.lock().map_err(e)?;
    let saved = azure_key(&conn).map_err(e)?;
    Ok(TranslationService {
        azure: saved.is_some(),
        region: saved.map(|k| k.region).unwrap_or_default(),
    })
}

#[tauri::command]
pub fn set_translation_key(
    state: State<AppState>,
    key: String,
    region: String,
) -> Result<(), String> {
    let conn = state.db.lock().map_err(e)?;
    save_key(&conn, &key, &region)
}

#[tauri::command]
pub fn clear_translation_key(state: State<AppState>) -> Result<(), String> {
    let conn = state.db.lock().map_err(e)?;
    conn.execute("DELETE FROM translation_key", []).map_err(e)?;
    Ok(())
}

/* ------------------------------ translating ----------------------------- */

/// Each text in the language `to`, in the same order.
#[tauri::command]
pub async fn translate_texts(
    state: State<'_, AppState>,
    texts: Vec<String>,
    to: String,
) -> Result<Vec<String>, String> {
    let azure = {
        let conn = state.db.lock().map_err(e)?;
        azure_key(&conn).map_err(e)?
    };
    match azure {
        Some(key) => translate(&state.http, AZURE, Some(&key), &texts, &to).await,
        None => translate(&state.http, GOOGLE, None, &texts, &to).await,
    }
}

async fn translate(
    http: &reqwest::Client,
    url: &str,
    azure: Option<&AzureKey>,
    texts: &[String],
    to: &str,
) -> Result<Vec<String>, String> {
    if to.is_empty() || !to.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
        return Err(format!("{to} is not a language code."));
    }
    if texts.iter().map(|t| t.chars().count()).sum::<usize>() > MAX_CHARS {
        return Err("This article is too long to translate.".into());
    }
    let mut out = Vec::with_capacity(texts.len());
    for batch in batches(texts) {
        out.extend(match azure {
            Some(key) => ask_azure(http, url, key, batch, to).await?,
            None => ask_google(http, url, batch, to).await?,
        });
    }
    Ok(out)
}

/// The texts in runs small enough for one request each. A paragraph longer
/// than a whole batch goes alone.
fn batches(texts: &[String]) -> Vec<&[String]> {
    let mut out = Vec::new();
    let (mut start, mut chars) = (0, 0);
    for (i, text) in texts.iter().enumerate() {
        let len = text.chars().count();
        if i > start && (chars + len > BATCH_CHARS || i - start == BATCH_TEXTS) {
            out.push(&texts[start..i]);
            (start, chars) = (i, 0);
        }
        chars += len;
    }
    if start < texts.len() {
        out.push(&texts[start..]);
    }
    out
}

async fn ask_google(
    http: &reqwest::Client,
    url: &str,
    texts: &[String],
    to: &str,
) -> Result<Vec<String>, String> {
    let form: Vec<(&str, &str)> = texts.iter().map(|t| ("q", t.as_str())).collect();
    let res = http
        .post(url)
        .query(&[
            ("client", "gtx"),
            ("sl", "auto"),
            ("tl", to),
            ("format", "html"),
        ])
        .form(&form)
        .send()
        .await
        .map_err(|_| "Could not reach Google Translate.".to_string())?;
    if !res.status().is_success() {
        return Err(
            "Google Translate is refusing requests right now. Try again later, or add an Azure Translator key in Settings."
                .into(),
        );
    }
    let body = res.text().await.map_err(e)?;
    google_texts(&body, texts.len())
        .ok_or_else(|| "Google Translate sent an answer that could not be read.".into())
}

/// `[["text","de"],…]`, or `["text",…]` when it does not name the language.
fn google_texts(body: &str, expected: usize) -> Option<Vec<String>> {
    let Value::Array(rows) = serde_json::from_str(body).ok()? else {
        return None;
    };
    let texts: Option<Vec<String>> = rows
        .iter()
        .map(|row| match row {
            Value::Array(pair) => pair.first()?.as_str().map(str::to_owned),
            other => other.as_str().map(str::to_owned),
        })
        .collect();
    texts.filter(|t| t.len() == expected)
}

async fn ask_azure(
    http: &reqwest::Client,
    url: &str,
    key: &AzureKey,
    texts: &[String],
    to: &str,
) -> Result<Vec<String>, String> {
    // Azure's code for Central Kurdish is the one everyone else uses for Kurdish.
    let to = if to == "ckb" { "ku" } else { to };
    let body: Vec<Value> = texts
        .iter()
        .map(|t| serde_json::json!({ "Text": t }))
        .collect();
    let mut req = http
        .post(url)
        .query(&[("api-version", "3.0"), ("to", to), ("textType", "html")])
        .header("Ocp-Apim-Subscription-Key", &key.key)
        .header(reqwest::header::CONTENT_TYPE, "application/json");
    if !key.region.is_empty() {
        req = req.header("Ocp-Apim-Subscription-Region", &key.region);
    }
    let res = req
        .body(Value::Array(body).to_string())
        .send()
        .await
        .map_err(|_| "Could not reach Azure Translator.".to_string())?;
    match res.status().as_u16() {
        200 => {}
        401 => {
            return Err(
                "Azure did not accept the key. Check the key and region in Settings.".into(),
            )
        }
        403 => {
            return Err(
                "Azure refused the request. The key's free monthly allowance may be used up."
                    .into(),
            )
        }
        429 => return Err("Azure is limiting requests right now. Try again in a minute.".into()),
        code => return Err(format!("Azure Translator answered with error {code}.")),
    }
    let body = res.text().await.map_err(e)?;
    azure_texts(&body, texts.len())
        .ok_or_else(|| "Azure Translator sent an answer that could not be read.".into())
}

/// `[{"translations":[{"text":"…","to":"en"}]},…]`
fn azure_texts(body: &str, expected: usize) -> Option<Vec<String>> {
    let Value::Array(rows) = serde_json::from_str(body).ok()? else {
        return None;
    };
    let texts: Option<Vec<String>> = rows
        .iter()
        .map(|row| row["translations"][0]["text"].as_str().map(str::to_owned))
        .collect();
    texts.filter(|t| t.len() == expected)
}

/* ------------------------- the article's language ------------------------ */

static CODE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?is)<pre\b.*?</pre>|<code\b.*?</code>").unwrap());
static MARKUP: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?s)<[^>]*>|&#?\w+;").unwrap());

/// The language an article is written in, as an ISO 639-3 code, worked out on
/// this computer. None when the text is too short or too mixed to be sure.
#[tauri::command(async)]
pub fn article_language(state: State<AppState>, id: i64) -> Result<Option<String>, String> {
    let (title, content) = {
        let conn = state.db.lock().map_err(e)?;
        conn.query_row(
            "SELECT title, content FROM items WHERE id = ?1",
            [id],
            |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)),
        )
        .map_err(e)?
    };
    Ok(language_of(&title, &content))
}

fn language_of(title: &str, html: &str) -> Option<String> {
    let prose = CODE.replace_all(html, " ");
    let text = MARKUP.replace_all(&prose, " ");
    let sample: String = title
        .chars()
        .chain(std::iter::once(' '))
        .chain(text.split_whitespace().flat_map(|w| w.chars().chain([' '])))
        .take(DETECT_CHARS)
        .collect();
    whatlang::detect(&sample)
        .filter(|found| found.is_reliable())
        .map(|found| found.lang().code().to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{extract::Request, http::StatusCode, routing::post, Router};
    use std::sync::{Arc, Mutex};

    /// A stand-in service: answers every request with `status` and `body`, and
    /// keeps the head and body of each one.
    async fn service(status: u16, body: &'static str) -> (String, Arc<Mutex<Vec<String>>>) {
        let seen = Arc::new(Mutex::new(Vec::new()));
        let log = seen.clone();
        let app = Router::new().route(
            "/",
            post(move |req: Request| {
                let log = log.clone();
                async move {
                    let (head, sent) = req.into_parts();
                    let sent = axum::body::to_bytes(sent, usize::MAX).await.unwrap();
                    log.lock().unwrap().push(format!(
                        "{} {:?} {}",
                        head.uri,
                        head.headers,
                        String::from_utf8_lossy(&sent)
                    ));
                    (StatusCode::from_u16(status).unwrap(), body)
                }
            }),
        );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}/", listener.local_addr().unwrap());
        tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
        (url, seen)
    }

    fn texts(list: &[&str]) -> Vec<String> {
        list.iter().map(|s| s.to_string()).collect()
    }

    fn key(region: &str) -> AzureKey {
        AzureKey {
            key: "test-key".into(),
            region: region.into(),
        }
    }

    #[test]
    fn batches_keep_order_and_stay_small() {
        let many: Vec<String> = (0..120)
            .map(|i| format!("{i} {}", "x".repeat(300)))
            .collect();
        let split = batches(&many);
        assert_eq!(split.concat(), many);
        for b in &split {
            assert!(b.len() <= BATCH_TEXTS);
            assert!(b.iter().map(|t| t.len()).sum::<usize>() <= BATCH_CHARS);
        }
        let long = texts(&["a", &"y".repeat(BATCH_CHARS * 2), "b"]);
        assert_eq!(batches(&long).len(), 3);
        assert!(batches(&[]).is_empty());
    }

    #[test]
    fn answers_are_read_and_a_wrong_count_is_not() {
        assert_eq!(
            google_texts(r#"[["Hi","de"],["You","de"]]"#, 2),
            Some(texts(&["Hi", "You"]))
        );
        assert_eq!(google_texts(r#"["Hi"]"#, 1), Some(texts(&["Hi"])));
        assert_eq!(google_texts(r#"[["Hi","de"]]"#, 2), None);
        assert_eq!(google_texts("<html>", 1), None);
        let azure = r#"[{"translations":[{"text":"Hi","to":"en"}]}]"#;
        assert_eq!(azure_texts(azure, 1), Some(texts(&["Hi"])));
        assert_eq!(azure_texts(azure, 2), None);
        assert_eq!(azure_texts(r#"[{}]"#, 1), None);
    }

    #[tokio::test]
    async fn google_gets_the_texts_and_no_key() {
        let (url, seen) = service(200, r#"[["Hi & bye","de"],["You","de"]]"#).await;
        let http = reqwest::Client::new();
        let out = translate(&http, &url, None, &texts(&["Hallo", "Du"]), "en").await;
        assert_eq!(out, Ok(texts(&["Hi & bye", "You"])));
        let sent = seen.lock().unwrap().join("\n");
        assert!(sent.contains("tl=en") && sent.contains("format=html"));
        assert!(sent.contains("q=Hallo&q=Du"));
        assert!(!sent.to_lowercase().contains("ocp-apim"));
    }

    #[tokio::test]
    async fn azure_gets_the_key_and_region() {
        let (url, seen) = service(200, r#"[{"translations":[{"text":"Hi"}]}]"#).await;
        let http = reqwest::Client::new();
        let one = texts(&["Hallo"]);
        assert_eq!(
            translate(&http, &url, Some(&key("westeurope")), &one, "ckb").await,
            Ok(texts(&["Hi"]))
        );
        translate(&http, &url, Some(&key("")), &one, "en")
            .await
            .unwrap();
        let sent = seen.lock().unwrap();
        assert!(sent[0].contains(r#""ocp-apim-subscription-key": "test-key""#));
        assert!(sent[0].contains(r#""ocp-apim-subscription-region": "westeurope""#));
        assert!(sent[0].contains("to=ku&") && sent[0].contains("textType=html"));
        assert!(sent[0].contains(r#"[{"Text":"Hallo"}]"#));
        assert!(!sent[1].contains("subscription-region"));
    }

    #[tokio::test]
    async fn a_refusal_says_what_to_do() {
        let http = reqwest::Client::new();
        let one = texts(&["Hallo"]);
        let (google, _) = service(429, "").await;
        let err = translate(&http, &google, None, &one, "en")
            .await
            .unwrap_err();
        assert!(err.contains("Azure Translator key in Settings"));
        for (status, says) in [
            (401, "key and region"),
            (403, "allowance"),
            (429, "in a minute"),
        ] {
            let (azure, _) = service(status, "").await;
            let err = translate(&http, &azure, Some(&key("")), &one, "en")
                .await
                .unwrap_err();
            assert!(err.contains(says), "{status}: {err}");
        }
    }

    #[tokio::test]
    async fn nothing_is_sent_for_a_bad_language_or_a_huge_article() {
        let (url, seen) = service(200, "[]").await;
        let http = reqwest::Client::new();
        for to in ["", "en&x=1", "../en"] {
            assert!(translate(&http, &url, None, &texts(&["a"]), to)
                .await
                .is_err());
        }
        let huge = vec!["x".repeat(MAX_CHARS + 1)];
        assert!(translate(&http, &url, None, &huge, "en").await.is_err());
        assert!(seen.lock().unwrap().is_empty());
    }

    #[test]
    fn a_key_is_tidied_saved_and_replaced() {
        let c = Connection::open_in_memory().unwrap();
        crate::db::migrate_for_tests(&c);
        assert!(azure_key(&c).unwrap().is_none());
        save_key(&c, " abc123 ", "West Europe").unwrap();
        save_key(&c, "def456", "West Europe").unwrap();
        let saved = azure_key(&c).unwrap().unwrap();
        assert_eq!(
            (saved.key.as_str(), saved.region.as_str()),
            ("def456", "westeurope")
        );
        assert!(save_key(&c, "", "").is_err());
        assert!(save_key(&c, "two\nlines", "").is_err());
        assert!(save_key(&c, "abc", "west/europe").is_err());
        // Settings are all handed to the page; the key must not be among them.
        let leaked: i64 = c
            .query_row("SELECT COUNT(*) FROM settings", [], |r| r.get(0))
            .unwrap();
        assert_eq!(leaked, 0);
    }

    #[test]
    fn the_language_comes_from_the_prose() {
        let de = "<p>Ein entfernter, authentisierter Angreifer kann mehrere Schwachstellen ausnutzen, um Rechte zu erlangen.</p>";
        assert_eq!(
            language_of("Mehrere Schwachstellen", de).as_deref(),
            Some("deu")
        );
        let code = format!(
            "{de}<pre>{}</pre>",
            "the quick brown fox jumps over the lazy dog ".repeat(80)
        );
        assert_eq!(language_of("", &code).as_deref(), Some("deu"));
        assert_eq!(language_of("", "<img src=\"x.png\">"), None);
        assert_eq!(language_of("CVE-2026-1234", ""), None);
    }
}
