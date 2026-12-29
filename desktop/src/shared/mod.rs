//! Rust port of the [`cefsimple`](https://github.com/chromiumembedded/cef/tree/master/tests/cefsimple) example.

use cef::*;

pub mod simple_app;
pub mod simple_handler;

#[cfg(target_os = "macos")]
pub type Library = library_loader::LibraryLoader;

#[cfg(not(target_os = "macos"))]
pub struct Library;

#[allow(dead_code)]
pub fn load_cef() -> Library {
    #[cfg(target_os = "macos")]
    let library = {
        let loader = library_loader::LibraryLoader::new(&std::env::current_exe().unwrap(), false);
        assert!(loader.load());
        loader
    };
    #[cfg(not(target_os = "macos"))]
    let library = Library;

    // Initialize the CEF API version.
    let _ = api_hash(sys::CEF_API_VERSION_LAST, 0);

    #[cfg(target_os = "macos")]
    crate::mac::setup_simple_application();

    library
}

/// Mivo only ever needs one window, but Chromium will restore previous windows
/// after an unclean shutdown. Drop the session state so a launch cannot spawn
/// duplicate app windows.
fn clear_session_restore(profile: &std::path::Path) {
    let default = profile.join("Default");
    for dir in ["Sessions", "Sessions_Encrypted"] {
        let _ = std::fs::remove_dir_all(default.join(dir));
    }
    for file in [
        "Current Session",
        "Current Tabs",
        "Last Session",
        "Last Tabs",
    ] {
        let _ = std::fs::remove_file(default.join(file));
    }
}

/// Caches written by an older version are dead weight after an update: the page's assets have new
/// names and Chromium rebuilds the rest. Sign-in, theme and other site data are kept.
fn clear_outdated_caches(profile: &std::path::Path) {
    let marker = profile.join("mivo-version");
    let version = env!("CARGO_PKG_VERSION");
    if std::fs::read_to_string(&marker).is_ok_and(|previous| previous == version) {
        return;
    }
    let default = profile.join("Default");
    for dir in [
        "Cache",
        "Code Cache",
        "GPUCache",
        "DawnGraphiteCache",
        "DawnWebGPUCache",
    ] {
        let _ = std::fs::remove_dir_all(default.join(dir));
    }
    let _ = std::fs::remove_dir_all(profile.join("GPUPersistentCache"));
    let _ = std::fs::write(marker, version);
}

/// Returns whether this was the main browser process, as opposed to a Chromium helper.
#[allow(dead_code)]
pub fn run_main(main_args: &MainArgs, cmd_line: &CommandLine, sandbox_info: *mut u8) -> bool {
    let switch = CefString::from("type");
    let is_browser_process = cmd_line.has_switch(Some(&switch)) != 1;

    let ret = execute_process(Some(main_args), None, sandbox_info);

    if is_browser_process {
        println!("launch browser process");
        assert_eq!(ret, -1, "cannot execute browser process");
    } else {
        let process_type = CefString::from(&cmd_line.switch_value(Some(&switch)));
        println!("launch process {process_type}");
        assert!(ret >= 0, "cannot execute non-browser process");
        // non-browser process does not initialize cef
        return false;
    }

    let profile = std::env::var_os("MIVO_CEF_CACHE_DIR")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|| {
            dirs::data_local_dir()
                .or_else(dirs::data_dir)
                .unwrap_or_else(|| std::env::current_dir().unwrap_or_else(|_| ".".into()))
                .join("mivo")
                .join("cef")
        });
    clear_session_restore(&profile);
    let cache = profile.join("cache");
    let _ = std::fs::create_dir_all(&cache);
    clear_outdated_caches(&profile);
    let cache_path = CefString::from(cache.to_string_lossy().as_ref());
    let root_cache_path = CefString::from(profile.to_string_lossy().as_ref());
    let remote_debugging_port = std::env::var("MIVO_CEF_DEBUG_PORT")
        .ok()
        .and_then(|value| value.parse::<i32>().ok())
        .unwrap_or(0);

    let mut app = simple_app::SimpleApp::new();

    let settings = Settings {
        no_sandbox: (!cfg!(feature = "sandbox")) as _,
        cache_path,
        root_cache_path,
        persist_session_cookies: 1,
        log_severity: LogSeverity::WARNING,
        background_color: 0xff000000,
        remote_debugging_port,
        ..Default::default()
    };
    assert_eq!(
        initialize(
            Some(main_args),
            Some(&settings),
            Some(&mut app),
            sandbox_info,
        ),
        1
    );

    #[cfg(target_os = "macos")]
    let _delegate = crate::mac::setup_simple_app_delegate();

    run_message_loop();

    shutdown();
    true
}
