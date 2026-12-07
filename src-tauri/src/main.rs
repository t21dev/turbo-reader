// Windows release builds must not spawn a console window.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // An AI agent starting Turbo Reader as an MCP server: no window at all.
    let args: Vec<String> = std::env::args().collect();
    if args.iter().any(|a| a == "--mcp") {
        std::process::exit(turbo_reader_lib::run_mcp_stdio(
            args.iter().any(|a| a == "--allow-write"),
        ));
    }
    // WebKitGTK's DMA-BUF renderer leaves the window unpainted on some
    // Linux desktops (KDE Plasma 6, issue #13; also some NVIDIA setups).
    // Off by default; setting the variable yourself, to 0 or 1, wins.
    #[cfg(target_os = "linux")]
    if std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
        // Set before any thread starts, so none can read it mid-change.
        std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
    }
    turbo_reader_lib::run()
}
