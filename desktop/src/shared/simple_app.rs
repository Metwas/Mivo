use cef::*;
use std::cell::RefCell;

use super::simple_handler::*;

const FULLSCREEN_COMMAND: i32 = 1001;
/// Identifies the window to Linux docks and taskbars; must match StartupWMClass in the desktop entry
/// (scripts/package-appimage.ts), or they show Mivo as an unknown app.
const LINUX_APP_ID: &str = "mivo-desktop";

/// A string for CEF to read from a callback's output struct. `CefString::from(&str)` can't be used
/// there: cef-rs drops strings it owns when it copies the struct back, leaving the field empty.
/// CEF takes ownership of the buffer and frees it.
fn output_string(value: &str) -> CefString {
    let mut raw = unsafe { std::mem::zeroed() };
    unsafe { cef::sys::cef_string_utf8_to_utf16(value.as_ptr().cast(), value.len(), &mut raw) };
    CefString::from(raw)
}

wrap_window_delegate! {
    struct SimpleWindowDelegate {
        browser_view: RefCell<Option<BrowserView>>,
        runtime_style: RuntimeStyle,
        initial_show_state: ShowState,
    }

    impl ViewDelegate {
        fn preferred_size(&self, _view: Option<&mut View>) -> Size {
            Size {
                width: 1440,
                height: 960,
            }
        }
    }

    impl PanelDelegate {}

    impl WindowDelegate {
        fn on_window_created(&self, window: Option<&mut Window>) {
            // Add the browser view and show the window.
            let browser_view = self.browser_view.borrow();
            let (Some(window), Some(browser_view)) = (window, browser_view.as_ref()) else {
                return;
            };
            let mut view = View::from(browser_view);
            window.add_child_view(Some(&mut view));
            window.set_title(Some(&CefString::from("Mivo")));
            window.set_accelerator(FULLSCREEN_COMMAND, 122, 0, 0, 0, 1);
            apply_draggable_regions(&window);

            if self.initial_show_state != ShowState::HIDDEN {
                window.show();
            }
        }

        fn on_window_destroyed(&self, _window: Option<&mut Window>) {
            let mut browser_view = self.browser_view.borrow_mut();
            *browser_view = None;
        }

        fn can_close(&self, _window: Option<&mut Window>) -> i32 {
            // Allow the window to close if the browser says it's OK.
            let browser_view = self.browser_view.borrow();
            let browser_view = browser_view.as_ref().expect("BrowserView is None");
            if let Some(browser) = browser_view.browser() {
                let browser_host = browser.host().expect("BrowserHost is None");
                browser_host.try_close_browser()
            } else {
                1
            }
        }

        fn initial_show_state(&self, _window: Option<&mut Window>) -> ShowState {
            self.initial_show_state
        }

        fn is_frameless(&self, _window: Option<&mut Window>) -> i32 {
            1
        }

        fn with_standard_window_buttons(&self, _window: Option<&mut Window>) -> i32 {
            0
        }

        fn can_resize(&self, _window: Option<&mut Window>) -> i32 {
            1
        }

        fn can_maximize(&self, _window: Option<&mut Window>) -> i32 {
            1
        }

        fn can_minimize(&self, _window: Option<&mut Window>) -> i32 {
            1
        }

        fn on_accelerator(&self, window: Option<&mut Window>, command_id: i32) -> i32 {
            if command_id == FULLSCREEN_COMMAND {
                if let Some(window) = window {
                    let next = (window.is_fullscreen() == 0) as i32;
                    window.set_fullscreen(next);
                }
                return 1;
            }
            0
        }

        fn on_key_event(&self, window: Option<&mut Window>, event: Option<&KeyEvent>) -> i32 {
            #[cfg(target_os = "macos")]
            if let (Some(window), Some(event)) = (window, event) {
                let down = event.type_ == KeyEventType::KEYDOWN
                    || event.type_ == KeyEventType::RAWKEYDOWN;
                let ctrl_cmd_f = event.windows_key_code == 70
                    && (event.modifiers & 4) != 0
                    && (event.modifiers & 128) != 0;
                if down && ctrl_cmd_f {
                    let next = (window.is_fullscreen() == 0) as i32;
                    window.set_fullscreen(next);
                    return 1;
                }
            }
            0
        }

        fn on_window_bounds_changed(&self, window: Option<&mut Window>, _new_bounds: Option<&Rect>) {
            if let Some(window) = window {
                apply_draggable_regions(window);
            }
        }

        fn linux_window_properties(
            &self,
            _window: Option<&mut Window>,
            properties: Option<&mut LinuxWindowProperties>,
        ) -> i32 {
            let Some(properties) = properties else {
                return 0;
            };
            properties.wayland_app_id = output_string(LINUX_APP_ID);
            properties.wm_class_class = output_string(LINUX_APP_ID);
            properties.wm_class_name = output_string(LINUX_APP_ID);
            1
        }

        fn window_runtime_style(&self) -> RuntimeStyle {
            self.runtime_style
        }
    }
}

wrap_browser_view_delegate! {
    struct SimpleBrowserViewDelegate {
        runtime_style: RuntimeStyle,
    }

    impl ViewDelegate {
        fn minimum_size(&self, _view: Option<&mut View>) -> Size {
            Size {
                width: 900,
                height: 620,
            }
        }
    }

    impl BrowserViewDelegate {
        fn on_popup_browser_view_created(
            &self,
            _browser_view: Option<&mut BrowserView>,
            popup_browser_view: Option<&mut BrowserView>,
            _is_devtools: i32,
        ) -> i32 {
            // Create a new top-level Window for the popup. It will show itself after
            // creation.
            let mut window_delegate = SimpleWindowDelegate::new(
                RefCell::new(popup_browser_view.cloned()),
                self.runtime_style,
                ShowState::NORMAL,
            );
            window_create_top_level(Some(&mut window_delegate));

            // We created the Window.
            1
        }

        fn browser_runtime_style(&self) -> RuntimeStyle {
            self.runtime_style
        }
    }
}

wrap_app! {
    pub struct SimpleApp;

    impl App {
        fn browser_process_handler(&self) -> Option<BrowserProcessHandler> {
            Some(SimpleBrowserProcessHandler::new(RefCell::new(None)))
        }

        fn render_process_handler(&self) -> Option<RenderProcessHandler> {
            None
        }
    }
}

wrap_browser_process_handler! {
    struct SimpleBrowserProcessHandler {
        client: RefCell<Option<Client>>,
    }

    impl BrowserProcessHandler {
        fn on_context_initialized(&self) {
            debug_assert_ne!(currently_on(ThreadId::UI), 0);

            let command_line = command_line_get_global().expect("Failed to get command line");
            let runtime_style = RuntimeStyle::DEFAULT;

            {
                // SimpleHandler implements browser-level callbacks.
                let mut client = self.client.borrow_mut();
                *client = Some(SimpleHandlerClient::new(SimpleHandler::new(false)));
            }

            // Specify CEF browser settings here.
            let settings = BrowserSettings::default();

            // The Rust shell starts the Bun backend and exposes its loopback URL
            // through MIVO_URL. A --url switch still wins for debugging.
            let switch_url = CefString::from(&command_line.switch_value(Some(&CefString::from("url"))))
                .to_string();
            let env_url = std::env::var("MIVO_URL").unwrap_or_default();
            let url = if !switch_url.is_empty() {
                switch_url
            } else if !env_url.is_empty() {
                env_url
            } else {
                "http://127.0.0.1:8787".to_string()
            };
            // Tell the web client it is running inside the desktop shell. The
            // query parameter is used to render the custom window chrome.
            let (base, fragment) = match url.split_once('#') {
                Some((base, fragment)) => (base.to_string(), Some(fragment.to_string())),
                None => (url, None),
            };
            let separator = if base.contains('?') { '&' } else { '?' };
            let mut url = format!("{base}{separator}mivo-desktop=1");
            // `--bigscreen` opens straight into big screen, like Steam's Big Picture mode.
            if command_line.has_switch(Some(&CefString::from("bigscreen"))) == 1 {
                url.push_str("&bigscreen=1");
            }
            if let Some(fragment) = fragment {
                url.push('#');
                url.push_str(&fragment);
            }
            let url = CefString::from(url.as_str());

            // Views is enabled by default (add `--use-native` to disable).
            let use_views = command_line.has_switch(Some(&CefString::from("use-native"))) == 0;

            // If using Views create the browser using the Views framework, otherwise
            // create the browser using the native platform framework.
            if use_views {
                // Create the BrowserView.
                let mut client = self.default_client();
                let mut delegate = SimpleBrowserViewDelegate::new(runtime_style);
                let browser_view = browser_view_create(
                    client.as_mut(),
                    Some(&url),
                    Some(&settings),
                    None,
                    None,
                    Some(&mut delegate),
                );

                // Optionally configure the initial show state.
                let initial_show_state = CefString::from(
                    &command_line.switch_value(Some(&CefString::from("initial-show-state"))),
                )
                .to_string();
                let initial_show_state = match initial_show_state.as_str() {
                    "minimized" => ShowState::MINIMIZED,
                    "maximized" => ShowState::MAXIMIZED,
                    // Hidden show state is only supported on MacOS.
                    #[cfg(target_os = "macos")]
                    "hidden" => ShowState::HIDDEN,
                    _ => ShowState::NORMAL,
                };

                // Create the Window. It will show itself after creation.
                let mut delegate = SimpleWindowDelegate::new(
                    RefCell::new(browser_view),
                    runtime_style,
                    initial_show_state,
                );
                window_create_top_level(Some(&mut delegate));
            } else {
                // Information used when creating the native window.
                let window_info = WindowInfo {
                    runtime_style,
                    ..Default::default()
                };

                #[cfg(target_os = "windows")]
                let window_info = window_info.set_as_popup(Default::default(), "cefsimple");

                let mut client = self.default_client();
                browser_host_create_browser(
                    Some(&window_info),
                    client.as_mut(),
                    Some(&url),
                    Some(&settings),
                    None,
                    None,
                );
            }
        }

        fn default_client(&self) -> Option<Client> {
            self.client.borrow().clone()
        }
    }
}
