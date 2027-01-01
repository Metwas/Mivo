//! Installs an update that the backend downloaded (see server/src/desktopUpdate.ts).
//!
//! The backend stages a verified file in `<data>/updates` and points `ready.json` at it. The shell
//! installs it here, once Chromium and the backend have exited:
//!
//! - AppImage: the new file replaces the running one with an atomic rename.
//! - Unpacked AppImage (`--appimage-extract`, as installers like zap do on systems without FUSE 2):
//!   the new AppImage is unpacked next to the old folder, and the two folders are swapped.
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

/// How the running copy is laid out on disk.
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
enum Layout {
    /// A single file: the AppImage, or the installed executable on Windows.
    File,
    /// An unpacked AppImage folder (`squashfs-root`), started through its `AppRun`.
    Unpacked,
}

/// An install that is able to replace itself.
pub struct Install {
    /// Tells the backend which release asset to download.
    pub kind: &'static str,
    /// The AppImage, the unpacked AppImage folder, or the installed executable on Windows.
    path: PathBuf,
    layout: Layout,
}

impl Install {
    /// Returns `None` for development builds, plain bundles and read-only locations.
    #[cfg(target_os = "linux")]
    pub fn detect() -> Option<Self> {
        Self::appimage().or_else(Self::unpacked)
    }

    #[cfg(target_os = "linux")]
    fn appimage() -> Option<Self> {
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
            layout: Layout::File,
        })
    }

    /// An AppImage unpacked with `--appimage-extract`. It downloads the same AppImage as a normal
    /// install, and is updated by unpacking that next to it.
    #[cfg(target_os = "linux")]
    fn unpacked() -> Option<Self> {
        let exe = fs::canonicalize(env::current_exe().ok()?).ok()?;
        let root = exe
            .ancestors()
            .skip(1)
            .find(|dir| dir.join("AppRun").is_file() && dir.join("usr/lib/mivo").is_dir())?
            .to_path_buf();
        // The new copy is unpacked beside this one and the two are swapped, so the folder that
        // holds it must be writable.
        let probe = root.parent()?.join(format!(".mivo-probe-{}", std::process::id()));
        fs::File::create(&probe).ok()?;
        let _ = fs::remove_file(&probe);
        Some(Self {
            kind: "appimage",
            path: root,
            layout: Layout::Unpacked,
        })
    }

    /// What to run to start Mivo again.
    fn launcher(&self) -> PathBuf {
        match self.layout {
            Layout::File => self.path.clone(),
            Layout::Unpacked => self.path.join("AppRun"),
        }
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
                layout: Layout::File,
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
            if let Err(error) = detached(&self.launcher()).spawn() {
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
        if let Layout::Unpacked = self.layout {
            self.replace_unpacked(staged)?;
            let _ = fs::remove_dir_all(updates);
            return Ok(false);
        }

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

    /// Unpacks the new AppImage next to the running folder, then swaps the two folders. If the swap
    /// fails, the old folder is put back.
    #[cfg(not(target_os = "windows"))]
    fn replace_unpacked(&self, staged: &Path) -> Result<()> {
        let parent = self.path.parent().context("the install folder has no parent")?;
        let name = self.path.file_name().context("the install folder has no name")?.to_string_lossy().into_owned();
        let work = parent.join(format!(".{name}.update"));
        let old = parent.join(format!(".{name}.old"));
        let _ = fs::remove_dir_all(&work);
        let _ = fs::remove_dir_all(&old);
        fs::create_dir_all(&work)?;

        let swap = || -> Result<()> {
            let image = work.join("Mivo.AppImage");
            fs::copy(staged, &image)?;
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                fs::set_permissions(&image, fs::Permissions::from_mode(0o755))?;
            }
            let mut unpack = detached(&image);
            unpack
                .arg("--appimage-extract")
                .current_dir(&work)
                .stdout(Stdio::null())
                .stderr(Stdio::null());
            let status = unpack.status().context("could not run the new AppImage")?;
            if !status.success() {
                bail!("unpacking the new AppImage failed ({status})");
            }
            let fresh = work.join("squashfs-root");
            if !fresh.join("AppRun").is_file() {
                bail!("the new AppImage has no AppRun");
            }

            // This process keeps running from the old files until it exits; Linux allows moving
            // and deleting them meanwhile.
            fs::rename(&self.path, &old).context("could not move the old copy aside")?;
            if let Err(error) = fs::rename(&fresh, &self.path) {
                let _ = fs::rename(&old, &self.path);
                return Err(error).context("could not move the new copy into place");
            }
            Ok(())
        };
        let result = swap();
        let _ = fs::remove_dir_all(&work);
        let _ = fs::remove_dir_all(&old);
        result.with_context(|| format!("could not update {}", self.path.display()))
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
