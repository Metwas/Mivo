//! Installs an update that the backend downloaded (see server/src/desktopUpdate.ts).
//!
//! The backend stages a verified file in `<data>/updates` and points `ready.json` at it. The shell
//! installs it here, once Chromium and the backend have exited:
//!
//! - AppImage: the new file replaces the running one with an atomic rename.
//! - Windows: the Inno Setup installer runs silently and relaunches the app itself.

use anyhow::{bail, Context, Result};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::{env, fs};

static RELAUNCH: AtomicBool = AtomicBool::new(false);

/// The user asked to restart now, rather than to update on the next quit.
pub fn request_relaunch() {
    RELAUNCH.store(true, Ordering::Relaxed);
}

/// An install that is able to replace itself.
pub struct Install {
    /// Tells the backend which release asset to download.
    pub kind: &'static str,
    /// The AppImage, or the installed executable on Windows.
    path: PathBuf,
}

impl Install {
    /// Returns `None` for development builds, unpacked bundles and read-only locations.
    #[cfg(target_os = "linux")]
    pub fn detect() -> Option<Self> {
        let path = fs::canonicalize(env::var_os("APPIMAGE")?).ok()?;
        // A terminal or editor that is itself an AppImage leaks these variables to its children.
        // Make sure they describe this process before offering to overwrite anything.
        let mount = fs::canonicalize(env::var_os("APPDIR")?).ok()?;
        if !env::current_exe().ok()?.starts_with(mount) {
            return None;
        }

        let probe = temporary_path(&path);
        fs::File::create(&probe).ok()?;
        let _ = fs::remove_file(&probe);
        Some(Self {
            kind: "appimage",
            path,
        })
    }

    #[cfg(target_os = "windows")]
    pub fn detect() -> Option<Self> {
        let path = env::current_exe().ok()?;
        // Written by the installer; a copied folder doesn't have it.
        path.with_file_name("unins000.exe")
            .is_file()
            .then_some(Self {
                kind: "windows",
                path,
            })
    }

    #[cfg(not(any(target_os = "linux", target_os = "windows")))]
    pub fn detect() -> Option<Self> {
        None
    }

    /// Call after Chromium has shut down and the backend has stopped.
    pub fn finish(&self, data: &Path) {
        let relaunch = RELAUNCH.load(Ordering::Relaxed);
        let updates = data.join("updates");

        let relaunching = match self.install_staged(&updates, relaunch) {
            Ok(relaunching) => relaunching,
            Err(error) => {
                eprintln!("[mivo] could not install the update: {error:#}");
                // Drop the staged file so a broken update isn't retried on every quit. The
                // backend shows the failure on the next launch.
                let _ = fs::remove_dir_all(&updates);
                let _ = fs::create_dir_all(&updates);
                let _ = fs::write(updates.join("error.txt"), format!("{error:#}"));
                false
            }
        };

        if relaunch && !relaunching {
            if let Err(error) = detached(&self.path).spawn() {
                eprintln!("[mivo] could not restart: {error}");
            }
        }
    }

    /// Returns whether something else (the Windows installer) takes care of the relaunch.
    fn install_staged(&self, updates: &Path, relaunch: bool) -> Result<bool> {
        let Ok(manifest) = fs::read_to_string(updates.join("ready.json")) else {
            return Ok(false);
        };
        let manifest: serde_json::Value = serde_json::from_str(&manifest)?;
        let version = manifest["version"].as_str().context("missing version")?;
        if semver::Version::parse(version)? <= semver::Version::parse(env!("CARGO_PKG_VERSION"))? {
            return Ok(false);
        }

        let name = manifest["name"].as_str().context("missing file name")?;
        if Path::new(name).file_name() != Some(name.as_ref()) {
            bail!("invalid file name {name:?}");
        }
        let staged = updates.join(name);
        let size = fs::metadata(&staged).context("missing download")?.len();
        if Some(size) != manifest["size"].as_u64() {
            bail!("the download has the wrong size");
        }

        self.apply(&staged, updates, relaunch)
    }

    #[cfg(not(target_os = "windows"))]
    fn apply(&self, staged: &Path, updates: &Path, _relaunch: bool) -> Result<bool> {
        // The data directory can be on another filesystem, so copy next to the AppImage first and
        // then swap it in one step. The running copy stays mounted until this process exits.
        let temporary = temporary_path(&self.path);
        let replace = || -> Result<()> {
            fs::copy(staged, &temporary)?;
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                fs::set_permissions(&temporary, fs::Permissions::from_mode(0o755))?;
            }
            fs::File::open(&temporary)?.sync_all()?;
            fs::rename(&temporary, &self.path)?;
            Ok(())
        };
        if let Err(error) = replace() {
            let _ = fs::remove_file(&temporary);
            return Err(error).with_context(|| format!("could not replace {}", self.path.display()));
        }

        let _ = fs::remove_dir_all(updates);
        Ok(false)
    }

    #[cfg(target_os = "windows")]
    fn apply(&self, staged: &Path, updates: &Path, relaunch: bool) -> Result<bool> {
        let mut installer = detached(staged);
        installer.args([
            "/VERYSILENT",
            "/SUPPRESSMSGBOXES",
            "/NORESTART",
            "/FORCECLOSEAPPLICATIONS",
        ]);
        if relaunch {
            installer.arg("/RELAUNCH=1");
        }
        installer.spawn().context("could not start the installer")?;
        // The installer is in use until it finishes; the backend deletes it on the next launch.
        let _ = fs::remove_file(updates.join("ready.json"));
        Ok(relaunch)
    }
}

#[cfg(not(target_os = "windows"))]
fn temporary_path(path: &Path) -> PathBuf {
    let mut name = std::ffi::OsString::from(".");
    name.push(path.file_name().unwrap_or_default());
    name.push(".update");
    path.with_file_name(name)
}

/// A child that starts from a clean slate: `MIVO_URL` would make it skip its own backend, and the
/// AppImage variables describe the copy that is about to go away.
fn detached(program: &Path) -> Command {
    let mut command = Command::new(program);
    command
        .env_remove("MIVO_URL")
        .env_remove("APPIMAGE")
        .env_remove("APPDIR")
        .env_remove("ARGV0")
        .env_remove("OWD")
        .stdin(Stdio::null());
    command
}
