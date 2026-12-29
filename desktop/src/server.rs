use anyhow::{bail, Context, Result};
use crate::update::Install;
use std::env;
use std::io;
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

pub struct ServerGuard {
    child: Child,
}

impl Drop for ServerGuard {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

fn binary_name() -> &'static str {
    if cfg!(target_os = "windows") {
        "mivo-server.exe"
    } else {
        "mivo-server"
    }
}

fn existing_file(path: PathBuf) -> Option<PathBuf> {
    path.is_file().then_some(path)
}

fn executable_dir() -> Option<PathBuf> {
    env::current_exe().ok()?.parent().map(Path::to_path_buf)
}

fn repo_root() -> Option<PathBuf> {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .map(Path::to_path_buf)
}

fn find_server_binary() -> Result<PathBuf> {
    if let Ok(path) = env::var("MIVO_SERVER_BIN") {
        if let Some(path) = existing_file(PathBuf::from(path)) {
            return Ok(path);
        }
    }

    let name = binary_name();
    let mut candidates = Vec::new();

    if let Some(dir) = executable_dir() {
        candidates.push(dir.join(name));
        candidates.push(dir.join("binaries").join(name));
        #[cfg(target_os = "macos")]
        candidates.push(dir.join("../Resources").join(name));
    }

    if let Some(root) = repo_root() {
        candidates.push(root.join("desktop").join("binaries").join(name));
        candidates.push(root.join("dist-server").join(name));
    }

    for candidate in candidates {
        if let Some(path) = existing_file(candidate) {
            return Ok(path);
        }
    }

    bail!("could not find {name}; run `bun run desktop:build` or set MIVO_SERVER_BIN")
}

fn find_dist_dir() -> Result<PathBuf> {
    if let Ok(path) = env::var("MIVO_DIST_DIR") {
        let path = PathBuf::from(path);
        if path.join("index.html").is_file() {
            return Ok(path);
        }
    }

    let mut candidates = Vec::new();
    if let Some(dir) = executable_dir() {
        candidates.push(dir.join("dist"));
        #[cfg(target_os = "macos")]
        candidates.push(dir.join("../Resources").join("dist"));
    }
    if let Some(root) = repo_root() {
        candidates.push(root.join("app").join("dist"));
    }

    for candidate in candidates {
        if candidate.join("index.html").is_file() {
            return Ok(candidate);
        }
    }

    bail!("could not find the built frontend; run `bun run build:web` first")
}

pub fn data_dir() -> PathBuf {
    if let Some(path) = env::var_os("MIVO_DATA_DIR") {
        return PathBuf::from(path);
    }
    dirs::data_local_dir()
        .or_else(dirs::data_dir)
        .unwrap_or_else(|| env::current_dir().unwrap_or_else(|_| PathBuf::from(".")))
        .join("mivo")
}

const DEFAULT_DESKTOP_PORT: u16 = 47820;

fn port_is_free(port: u16) -> bool {
    TcpListener::bind(("127.0.0.1", port)).is_ok()
}

fn free_port() -> io::Result<u16> {
    let listener = TcpListener::bind(("127.0.0.1", 0))?;
    let port = listener.local_addr()?.port();
    drop(listener);
    Ok(port)
}

/// Keep the browser origin stable across launches so localStorage (JWT, theme, accent) and saved
/// passwords survive: they belong to `127.0.0.1:<port>`. The port is remembered in the data dir.
fn stable_port(data: &Path) -> u16 {
    let port_file = data.join("desktop-port");
    let saved = std::fs::read_to_string(&port_file)
        .ok()
        .and_then(|value| value.trim().parse::<u16>().ok())
        .filter(|port| *port > 1024);
    let preferred = saved.unwrap_or(DEFAULT_DESKTOP_PORT);

    // The backend of a window that just closed may still be shutting down.
    let deadline = Instant::now() + Duration::from_secs(3);
    loop {
        if port_is_free(preferred) {
            if saved.is_none() {
                let _ = std::fs::write(&port_file, preferred.to_string());
            }
            return preferred;
        }
        if Instant::now() >= deadline {
            break;
        }
        thread::sleep(Duration::from_millis(200));
    }

    // Never saved: a different port would start with empty settings on every later launch.
    let port = free_port().unwrap_or(preferred);
    eprintln!(
        "[mivo] port {preferred} is in use, using {port} for this session; settings stay with {preferred}"
    );
    port
}

fn wait_for_server(port: u16, timeout: Duration) -> io::Result<()> {
    let started = Instant::now();
    while started.elapsed() < timeout {
        if TcpStream::connect_timeout(
            &format!("127.0.0.1:{port}").parse().unwrap(),
            Duration::from_millis(250),
        )
        .is_ok()
        {
            return Ok(());
        }
        thread::sleep(Duration::from_millis(100));
    }
    Err(io::Error::new(
        io::ErrorKind::TimedOut,
        "the Mivo backend did not start in time",
    ))
}

pub fn start_if_needed(install: Option<&Install>) -> Result<Option<ServerGuard>> {
    if env::var("MIVO_URL")
        .map(|value| !value.is_empty())
        .unwrap_or(false)
    {
        return Ok(None);
    }

    let server = find_server_binary()?;
    let dist = find_dist_dir()?;
    let data = data_dir();
    std::fs::create_dir_all(&data).context("could not create the data directory")?;

    let port = env::var("MIVO_PORT")
        .ok()
        .and_then(|value| value.parse::<u16>().ok())
        .unwrap_or_else(|| stable_port(&data));
    let mut command = Command::new(&server);
    command
        .env("NODE_ENV", "production")
        .env("MIVO_HOST", "127.0.0.1")
        .env("MIVO_PORT", port.to_string())
        .env("MIVO_DATA_DIR", &data)
        .env("MIVO_DIST_DIR", &dist)
        .env("MIVO_PARENT_PID", std::process::id().to_string())
        .stdin(Stdio::null())
        .stdout(Stdio::inherit())
        .stderr(Stdio::inherit())
        .env_remove("MIVO_UPDATE_KIND");
    if let Some(install) = install {
        command.env("MIVO_UPDATE_KIND", install.kind);
    }
    #[cfg(target_os = "windows")]
    {
        // The backend is a console program; don't flash a terminal next to the window.
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    let mut child = command
        .spawn()
        .with_context(|| format!("could not start {}", server.display()))?;

    if let Err(error) = wait_for_server(port, Duration::from_secs(20)) {
        let _ = child.kill();
        let _ = child.wait();
        return Err(error).context("the Mivo backend did not become ready");
    }

    env::set_var("MIVO_URL", format!("http://127.0.0.1:{port}"));
    println!(
        "[mivo] backend ready at http://127.0.0.1:{port} (data: {})",
        data.display()
    );
    Ok(Some(ServerGuard { child }))
}
