//! File dialogs for the desktop shell.
//!
//! When the page has registered its themed picker, `<input type="file">` requests are forwarded to
//! it: the page browses the disk through `mivo://fs/...` frame navigations and the shell answers by
//! calling `window.__mivoFileDialog.resolve(id, result)`. The chosen paths are handed to CEF's
//! `FileDialogCallback`, so Chromium still reads the files and builds real `File` objects.
//!
//! The filesystem routes only answer while a dialog is open and only with that dialog's token, and
//! they return names and metadata, never file contents. Otherwise (picker not registered, disabled
//! in settings, or `MIVO_NATIVE_FILE_DIALOG` set) the system dialog is used.

use cef::*;
use percent_encoding::percent_decode_str;
use serde_json::{json, Value};
use std::collections::hash_map::RandomState;
use std::hash::{BuildHasher, Hasher};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::UNIX_EPOCH;

const SCHEME: &str = "mivo://fs/";
/// Windows virtual key code for F24, a key no keyboard sends, used to hand the page a user gesture.
const VK_F24: i32 = 0x87;
const MAX_ENTRIES: usize = 20_000;

static PAGE_PICKER: AtomicBool = AtomicBool::new(false);
static PENDING: Mutex<Option<Pending>> = Mutex::new(None);

#[derive(Clone, Copy, PartialEq, Eq)]
enum Mode {
    Open,
    OpenMultiple,
    Folder,
    Save,
}

impl Mode {
    fn from_cef(mode: FileDialogMode) -> Self {
        if mode == FileDialogMode::OPEN_MULTIPLE {
            Self::OpenMultiple
        } else if mode == FileDialogMode::OPEN_FOLDER {
            Self::Folder
        } else if mode == FileDialogMode::SAVE {
            Self::Save
        } else {
            Self::Open
        }
    }

    fn name(self) -> &'static str {
        match self {
            Self::Open => "open",
            Self::OpenMultiple => "open-multiple",
            Self::Folder => "folder",
            Self::Save => "save",
        }
    }
}

struct Pending {
    token: String,
    mode: Mode,
    callback: FileDialogCallback,
}

pub struct Request {
    mode: Mode,
    title: String,
    default_path: String,
    filters: Vec<Value>,
}

impl Request {
    pub fn new(
        mode: FileDialogMode,
        title: Option<&CefString>,
        default_path: Option<&CefString>,
        accept_filters: Option<&mut CefStringList>,
        accept_extensions: Option<&mut CefStringList>,
        accept_descriptions: Option<&mut CefStringList>,
    ) -> Self {
        Self {
            mode: Mode::from_cef(mode),
            title: title.map(CefString::to_string).unwrap_or_default(),
            default_path: default_path.map(CefString::to_string).unwrap_or_default(),
            filters: filters(
                strings(accept_filters),
                strings(accept_extensions),
                strings(accept_descriptions),
            ),
        }
    }

    /// Show the themed picker in the page when it has registered one; otherwise return the request
    /// so the caller can fall back to the system dialog.
    pub fn show_in_page(self, frame: Option<Frame>, callback: FileDialogCallback) -> Result<(), (Self, FileDialogCallback)> {
        let enabled = PAGE_PICKER.load(Ordering::Acquire) && std::env::var_os("MIVO_NATIVE_FILE_DIALOG").is_none();
        let Some(frame) = frame.filter(|_| enabled) else {
            return Err((self, callback));
        };

        let token = new_token();
        let default = Path::new(&self.default_path);
        let (directory, name) = if self.default_path.is_empty() {
            (None, None)
        } else if default.is_dir() {
            (Some(default.to_path_buf()), None)
        } else {
            (
                default.parent().filter(|parent| parent.is_dir()).map(Path::to_path_buf),
                default.file_name().map(|name| name.to_string_lossy().into_owned()),
            )
        };
        let payload = json!({
            "token": token,
            "mode": self.mode.name(),
            "title": self.title,
            // null lets the page reopen the last folder the user browsed.
            "directory": directory.map(|directory| directory.to_string_lossy().into_owned()),
            "name": name,
            "filters": self.filters,
        });

        let previous = PENDING.lock().unwrap().replace(Pending {
            token,
            mode: self.mode,
            callback,
        });
        if let Some(previous) = previous {
            previous.callback.cancel();
        }

        run_js(&frame, &format!("window.__mivoFileDialog?.open({payload})"));
        Ok(())
    }

    /// The system dialog. On Linux it must not block CEF's UI thread: Chromium's message pump owns
    /// the default glib context there, so the dialog runs on a worker and CEF marshals the result.
    pub fn show_native(self, callback: FileDialogCallback) {
        #[cfg(target_os = "linux")]
        std::thread::spawn(move || finish(&callback, self.pick_native()));

        // macOS requires dialogs on the main thread, which is CEF's UI thread there.
        #[cfg(not(target_os = "linux"))]
        finish(&callback, self.pick_native());
    }

    fn pick_native(self) -> Vec<PathBuf> {
        let mut dialog = rfd::FileDialog::new();
        if !self.title.is_empty() {
            dialog = dialog.set_title(&self.title);
        }
        if !self.default_path.is_empty() {
            let path = Path::new(&self.default_path);
            if let Some(directory) = path.parent() {
                dialog = dialog.set_directory(directory);
            }
            if let Some(name) = path.file_name().and_then(|value| value.to_str()) {
                dialog = dialog.set_file_name(name);
            }
        }

        match self.mode {
            Mode::OpenMultiple => dialog.pick_files().unwrap_or_default(),
            Mode::Folder => dialog.pick_folder().into_iter().collect(),
            Mode::Save => dialog.save_file().into_iter().collect(),
            Mode::Open => dialog.pick_file().into_iter().collect(),
        }
    }
}

fn finish(callback: &FileDialogCallback, paths: Vec<PathBuf>) {
    if paths.is_empty() {
        callback.cancel();
        return;
    }

    let mut list = CefStringList::new();
    for path in paths {
        list.append(&path.to_string_lossy());
    }
    callback.cont(Some(&mut list));
}

/// A main-frame navigation drops the page's picker; whatever is open is cancelled.
pub fn reset() {
    PAGE_PICKER.store(false, Ordering::Release);
    if let Some(pending) = PENDING.lock().unwrap().take() {
        pending.callback.cancel();
    }
}

/// Handle a `mivo://fs/...` navigation. Returns false when the URL is not one of ours.
pub fn handle_url(browser: &Browser, url: &str) -> bool {
    let Some(rest) = url.strip_prefix(SCHEME) else {
        return false;
    };
    let (op, query) = rest.split_once('?').unwrap_or((rest, ""));
    let params = parse_query(query);
    let param = |key: &str| {
        params
            .iter()
            .find(|(name, _)| name == key)
            .map(|(_, value)| value.as_str())
    };

    if op == "register" {
        PAGE_PICKER.store(param("enabled") != Some("0"), Ordering::Release);
        return true;
    }

    // Browsers open a file picker only in answer to real input, and gamepad buttons don't count.
    // A key sent from here is real input: the page catches this F24 press and opens its picker.
    if op == "gesture" {
        if let Some(host) = browser.host() {
            for type_ in [KeyEventType::RAWKEYDOWN, KeyEventType::KEYUP] {
                let event = KeyEvent {
                    type_,
                    windows_key_code: VK_F24,
                    ..Default::default()
                };
                host.send_key_event(Some(&event));
            }
        }
        return true;
    }

    // Everything else requires the open dialog's token.
    let token = param("token").unwrap_or_default();
    let mode = {
        let pending = PENDING.lock().unwrap();
        match pending.as_ref() {
            Some(pending) if !token.is_empty() && pending.token == token => pending.mode,
            _ => return true,
        }
    };

    let Some(frame) = browser.main_frame() else {
        return true;
    };
    let id = param("id").unwrap_or("0").parse::<u64>().unwrap_or(0);

    match op {
        "places" => respond(&frame, id, places()),
        "list" => {
            let path = PathBuf::from(param("path").unwrap_or_default());
            // Slow disks or network mounts must not stall the UI thread; frames are thread-safe.
            std::thread::spawn(move || respond(&frame, id, list_dir(&path)));
        }
        "choose" => {
            let names: Vec<&str> = params
                .iter()
                .filter(|(key, _)| key == "name")
                .map(|(_, value)| value.as_str())
                .collect();
            let directory = Path::new(param("dir").unwrap_or_default());
            match validate(mode, directory, &names) {
                Ok(paths) => {
                    if let Some(pending) = PENDING.lock().unwrap().take() {
                        finish(&pending.callback, paths);
                    }
                    respond(&frame, id, json!({ "ok": true }));
                }
                Err(error) => respond(&frame, id, json!({ "ok": false, "error": error })),
            }
        }
        "cancel" => {
            if let Some(pending) = PENDING.lock().unwrap().take() {
                pending.callback.cancel();
            }
        }
        _ => {}
    }

    true
}

fn respond(frame: &Frame, id: u64, result: Value) {
    run_js(frame, &format!("window.__mivoFileDialog?.resolve({id}, {result})"));
}

fn run_js(frame: &Frame, code: &str) {
    frame.execute_java_script(Some(&CefString::from(code)), None, 0);
}

fn validate(mode: Mode, directory: &Path, names: &[&str]) -> Result<Vec<PathBuf>, String> {
    if !directory.is_absolute() || !directory.is_dir() {
        return Err("That folder is no longer available.".into());
    }
    if names.iter().any(|name| {
        name.is_empty() || *name == "." || *name == ".." || name.contains(['/', '\\'])
    }) {
        return Err("That name isn't valid.".into());
    }

    let paths: Vec<PathBuf> = names.iter().map(|name| directory.join(name)).collect();
    match mode {
        Mode::Folder => match paths.as_slice() {
            [] => Ok(vec![directory.to_path_buf()]),
            [path] if path.is_dir() => Ok(paths),
            _ => Err("Choose a single folder.".into()),
        },
        Mode::Save => match paths.as_slice() {
            [path] if !path.is_dir() => Ok(paths),
            [_] => Err("A folder with that name already exists.".into()),
            _ => Err("Enter a file name.".into()),
        },
        Mode::Open | Mode::OpenMultiple => {
            if paths.is_empty() || (mode == Mode::Open && paths.len() > 1) {
                return Err("Choose a file.".into());
            }
            if paths.iter().any(|path| !path.is_file()) {
                return Err("Some of those files are no longer available.".into());
            }
            Ok(paths)
        }
    }
}

fn list_dir(path: &Path) -> Value {
    let path = match std::path::absolute(path) {
        Ok(path) => path,
        Err(error) => return json!({ "ok": false, "error": error.to_string() }),
    };
    let reader = match std::fs::read_dir(&path) {
        Ok(reader) => reader,
        Err(error) => return json!({ "ok": false, "error": read_error(&error) }),
    };

    let mut entries = Vec::new();
    let mut truncated = false;
    for entry in reader.flatten() {
        if entries.len() >= MAX_ENTRIES {
            truncated = true;
            break;
        }
        let name = entry.file_name().to_string_lossy().into_owned();
        // Follow symlinks so linked folders open like folders; keep broken links as files.
        let Ok(meta) = std::fs::metadata(entry.path()).or_else(|_| entry.metadata()) else {
            continue;
        };
        let modified = meta
            .modified()
            .ok()
            .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
            .map(|duration| duration.as_millis() as u64)
            .unwrap_or(0);
        entries.push(json!({
            "name": name,
            "dir": meta.is_dir(),
            "size": if meta.is_dir() { 0 } else { meta.len() },
            "modified": modified,
            "hidden": is_hidden(&name, &meta),
        }));
    }

    let crumbs: Vec<Value> = {
        let mut list: Vec<Value> = path
            .ancestors()
            .map(|ancestor| {
                let name = ancestor
                    .file_name()
                    .map(|name| name.to_string_lossy().into_owned())
                    .unwrap_or_else(|| ancestor.to_string_lossy().into_owned());
                json!({ "name": name, "path": ancestor.to_string_lossy() })
            })
            .collect();
        list.reverse();
        list
    };

    json!({
        "ok": true,
        "path": path.to_string_lossy(),
        "parent": path.parent().map(|parent| parent.to_string_lossy().into_owned()),
        "crumbs": crumbs,
        "entries": entries,
        "truncated": truncated,
    })
}

fn read_error(error: &std::io::Error) -> String {
    match error.kind() {
        std::io::ErrorKind::PermissionDenied => "You don't have permission to open this folder.".into(),
        std::io::ErrorKind::NotFound => "This folder no longer exists.".into(),
        _ => error.to_string(),
    }
}

#[cfg(windows)]
fn is_hidden(name: &str, meta: &std::fs::Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;
    const FILE_ATTRIBUTE_HIDDEN: u32 = 0x2;
    name.starts_with('.') || meta.file_attributes() & FILE_ATTRIBUTE_HIDDEN != 0
}

#[cfg(not(windows))]
fn is_hidden(name: &str, _meta: &std::fs::Metadata) -> bool {
    name.starts_with('.')
}

fn places() -> Value {
    let home = dirs::home_dir();
    // Without XDG user-dirs config the `dirs` lookups return None; try the usual folder instead.
    let place = |kind: &str, name: &str, path: Option<PathBuf>| {
        path.or_else(|| home.as_ref().map(|home| home.join(name)))
            .filter(|path| path.is_dir())
            .map(|path| json!({ "kind": kind, "name": name, "path": path.to_string_lossy() }))
    };

    let mut folders: Vec<Value> = [
        place("home", "Home", home.clone()),
        place("desktop", "Desktop", dirs::desktop_dir()),
        place("documents", "Documents", dirs::document_dir()),
        place("downloads", "Downloads", dirs::download_dir()),
        place("pictures", "Pictures", dirs::picture_dir()),
        place("music", "Music", dirs::audio_dir()),
        place("videos", "Videos", dirs::video_dir()),
    ]
    .into_iter()
    .flatten()
    .collect();
    // XDG dirs can point at $HOME when unset; drop those duplicates.
    let mut seen = std::collections::HashSet::new();
    folders.retain(|place| seen.insert(place["path"].as_str().unwrap_or_default().to_owned()));

    json!({ "folders": folders, "volumes": volumes() })
}

#[cfg(target_os = "windows")]
fn volumes() -> Vec<Value> {
    (b'A'..=b'Z')
        .map(|letter| format!("{}:\\", letter as char))
        .filter(|root| Path::new(root).is_dir())
        .map(|root| json!({ "kind": "drive", "name": root.trim_end_matches('\\'), "path": root }))
        .collect()
}

#[cfg(not(target_os = "windows"))]
fn volumes() -> Vec<Value> {
    let mut volumes = vec![json!({ "kind": "drive", "name": "File system", "path": "/" })];
    let user = std::env::var("USER").unwrap_or_default();
    let roots: Vec<PathBuf> = if cfg!(target_os = "macos") {
        vec!["/Volumes".into()]
    } else {
        vec![
            Path::new("/run/media").join(&user),
            Path::new("/media").join(&user),
            "/media".into(),
            "/mnt".into(),
        ]
    };

    for root in roots {
        let Ok(reader) = std::fs::read_dir(&root) else {
            continue;
        };
        for entry in reader.flatten() {
            let path = entry.path();
            // `/media/$USER` is a container, not a volume.
            if !path.is_dir() || (!user.is_empty() && path == Path::new("/media").join(&user)) {
                continue;
            }
            volumes.push(json!({
                "kind": "volume",
                "name": entry.file_name().to_string_lossy(),
                "path": path.to_string_lossy(),
            }));
        }
    }
    volumes
}

fn strings(list: Option<&mut CefStringList>) -> Vec<String> {
    list.map(|list| {
        // Borrow CEF's list without taking ownership, so it isn't freed here.
        let raw: *mut sys::_cef_string_list_t = list.into();
        CefStringList::from(raw).into_iter().collect()
    })
    .unwrap_or_default()
}

/// Each `accept` entry ("image/*", ".png") with the extensions CEF resolved for it.
fn filters(accept: Vec<String>, extensions: Vec<String>, descriptions: Vec<String>) -> Vec<Value> {
    accept
        .iter()
        .enumerate()
        .filter_map(|(index, filter)| {
            let mut list: Vec<String> = extensions
                .get(index)
                .map(String::as_str)
                .unwrap_or_default()
                .split(';')
                .chain(filter.strip_prefix('.').map(|_| filter.as_str()))
                .map(|extension| extension.trim().trim_start_matches('.').to_lowercase())
                .filter(|extension| !extension.is_empty())
                .collect();
            list.sort();
            list.dedup();
            if list.is_empty() {
                return None;
            }
            let label = descriptions
                .get(index)
                .filter(|description| !description.is_empty())
                .cloned()
                .unwrap_or_else(|| filter.clone());
            Some(json!({ "label": label, "extensions": list }))
        })
        .collect()
}

fn parse_query(query: &str) -> Vec<(String, String)> {
    query
        .split('&')
        .filter(|pair| !pair.is_empty())
        .map(|pair| {
            let (key, value) = pair.split_once('=').unwrap_or((pair, ""));
            let decode = |text: &str| percent_decode_str(text).decode_utf8_lossy().into_owned();
            (decode(key), decode(value))
        })
        .collect()
}

fn new_token() -> String {
    let part = || {
        let mut hasher = RandomState::new().build_hasher();
        hasher.write_u128(
            std::time::SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|duration| duration.as_nanos())
                .unwrap_or(0),
        );
        hasher.finish()
    };
    format!("{:016x}{:016x}", part(), part())
}
