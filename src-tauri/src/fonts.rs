//! The font families installed on this computer, for Settings > Reading.
//!
//! Issue #10. The reader can use any installed font by its family name: the
//! webview finds it itself, so nothing is bundled and nothing is downloaded.
//! This only lists what is there, so the font can be chosen by eye. Each
//! platform is asked in its own way, with nothing added to the build:
//! DirectWrite on Windows, fontconfig's `fc-list` on Linux, and AppKit through
//! `osascript` on macOS. A platform that cannot answer gives an empty list.

/// Every installed family, sorted and without duplicates. Names starting with
/// `@` (vertical CJK variants on Windows) and `.` (macOS system internals)
/// are left out: no one picks those for reading.
#[tauri::command(async)]
pub fn system_fonts() -> Vec<String> {
    let mut names: Vec<String> = families()
        .into_iter()
        .map(|n| n.trim().to_string())
        .filter(|n| !n.is_empty() && !n.starts_with('@') && !n.starts_with('.'))
        .collect();
    names.sort_by_key(|n| n.to_lowercase());
    names.dedup_by(|a, b| a.eq_ignore_ascii_case(b));
    names
}

#[cfg(windows)]
fn families() -> Vec<String> {
    windows_families().unwrap_or_default()
}

#[cfg(windows)]
fn windows_families() -> windows::core::Result<Vec<String>> {
    use windows::core::{w, BOOL};
    use windows::Win32::Graphics::DirectWrite::{
        DWriteCreateFactory, IDWriteFactory, IDWriteFontCollection, DWRITE_FACTORY_TYPE_SHARED,
    };

    let mut out = Vec::new();
    unsafe {
        let factory: IDWriteFactory = DWriteCreateFactory(DWRITE_FACTORY_TYPE_SHARED)?;
        let mut collection: Option<IDWriteFontCollection> = None;
        factory.GetSystemFontCollection(&mut collection, false)?;
        let Some(collection) = collection else {
            return Ok(out);
        };
        for i in 0..collection.GetFontFamilyCount() {
            let Ok(family) = collection.GetFontFamily(i) else {
                continue;
            };
            let Ok(names) = family.GetFamilyNames() else {
                continue;
            };
            // The English name is the one CSS matches most reliably; a family
            // without one has only its own language's name, which works too.
            let mut index = 0u32;
            let mut exists = BOOL(0);
            if names
                .FindLocaleName(w!("en-us"), &mut index, &mut exists)
                .is_err()
                || !exists.as_bool()
            {
                index = 0;
            }
            let Ok(len) = names.GetStringLength(index) else {
                continue;
            };
            let mut buf = vec![0u16; len as usize + 1];
            if names.GetString(index, &mut buf).is_ok() {
                out.push(String::from_utf16_lossy(&buf[..len as usize]));
            }
        }
    }
    Ok(out)
}

#[cfg(target_os = "linux")]
fn families() -> Vec<String> {
    // The first family name of each font: a font can list several, the
    // English one first.
    lines(std::process::Command::new("fc-list").args([":", "--format", "%{family[0]}\n"]))
}

#[cfg(target_os = "macos")]
fn families() -> Vec<String> {
    lines(std::process::Command::new("osascript").args([
        "-l",
        "JavaScript",
        "-e",
        "ObjC.import('AppKit'); $.NSFontManager.sharedFontManager.availableFontFamilies.js.map(f => f.js).join('\\n')",
    ]))
}

#[cfg(not(any(windows, target_os = "linux", target_os = "macos")))]
fn families() -> Vec<String> {
    Vec::new()
}

#[cfg(any(target_os = "linux", target_os = "macos"))]
fn lines(cmd: &mut std::process::Command) -> Vec<String> {
    match cmd.output() {
        Ok(out) if out.status.success() => String::from_utf8_lossy(&out.stdout)
            .lines()
            .map(str::to_string)
            .collect(),
        _ => Vec::new(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lists_installed_families_without_duplicates() {
        let names = system_fonts();
        let mut lower: Vec<String> = names.iter().map(|n| n.to_lowercase()).collect();
        lower.dedup();
        assert_eq!(lower.len(), names.len());
        assert!(names
            .iter()
            .all(|n| !n.starts_with('@') && !n.starts_with('.')));
        // Every Windows install has Arial; elsewhere the list may be empty.
        #[cfg(windows)]
        assert!(names.iter().any(|n| n == "Arial"), "{names:?}");
    }
}
