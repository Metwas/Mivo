#![cfg_attr(
    all(not(debug_assertions), target_os = "windows"),
    windows_subsystem = "windows"
)]

mod server;
mod shared;
mod update;

#[cfg(target_os = "macos")]
mod mac;

use cef::*;

fn apply_cef_switches(cmd_line: &CommandLine) {
    // Keep Chromium on the GPU path instead of falling back to software
    // compositing for media-heavy pages.
    for switch in [
        "enable-gpu-rasterization",
        "enable-zero-copy",
        "ignore-gpu-blocklist",
        "enable-native-gpu-memory-buffers",
        "enable-accelerated-video-decode",
        "enable-accelerated-2d-canvas",
        "enable-gpu-compositing",
        "enable-oop-rasterization",
        "disable-background-timer-throttling",
        "disable-renderer-backgrounding",
        "disable-backgrounding-occluded-windows",
        "disable-session-crashed-bubble",
        "hide-crash-restore-bubble",
        "hide-controls",
    ] {
        cmd_line.append_switch(Some(&CefString::from(switch)));
    }

    cmd_line.append_switch_with_value(
        Some(&CefString::from("autoplay-policy")),
        Some(&CefString::from("no-user-gesture-required")),
    );
    cmd_line.append_switch_with_value(
        Some(&CefString::from("enable-features")),
        Some(&CefString::from("CanvasOopRasterization")),
    );

    // Wayland compositors such as KWin draw their own title bar around the frameless window, so
    // run through XWayland, where Chromium can turn that off.
    #[cfg(target_os = "linux")]
    cmd_line.append_switch_with_value(
        Some(&CefString::from("ozone-platform")),
        Some(&CefString::from("x11")),
    );

    #[cfg(target_os = "macos")]
    cmd_line.append_switch(Some(&CefString::from("force_high_performance_gpu")));

    #[cfg(target_os = "windows")]
    cmd_line.append_switch_with_value(
        Some(&CefString::from("disable-features")),
        Some(&CefString::from("CalculateNativeWinOcclusion")),
    );
}

fn main() -> anyhow::Result<()> {
    let install = update::Install::detect();
    let server = server::start_if_needed(install.as_ref())?;

    let _library = shared::load_cef();
    let args = cef::args::Args::new();
    let Some(cmd_line) = args.as_cmd_line() else {
        anyhow::bail!("failed to parse the Chromium command line");
    };

    apply_cef_switches(&cmd_line);
    let was_browser_process =
        shared::run_main(args.as_main_args(), &cmd_line, std::ptr::null_mut());

    // Chromium's helper processes run this same executable, so only the process that owns the
    // backend may install an update.
    if let (true, Some(server), Some(install)) = (was_browser_process, server, install) {
        drop(server);
        install.finish(&server::data_dir());
    }
    Ok(())
}
