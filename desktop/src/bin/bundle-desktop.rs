use std::env;
use std::path::PathBuf;

fn output_dir() -> PathBuf {
    let output = env::args()
        .nth(1)
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("release/desktop"));
    if output.is_absolute() {
        output
    } else {
        env::current_dir()
            .unwrap_or_else(|_| PathBuf::from("."))
            .join(output)
    }
}

fn enter_manifest_dir() -> anyhow::Result<()> {
    env::set_current_dir(env!("CARGO_MANIFEST_DIR"))?;
    Ok(())
}

#[cfg(target_os = "linux")]
fn main() -> anyhow::Result<()> {
    let output = output_dir();
    enter_manifest_dir()?;
    let bundle = cef::build_util::linux::build_bundle(&output, "mivo-desktop", true)?;
    println!("{}", bundle.display());
    Ok(())
}

#[cfg(target_os = "windows")]
fn main() -> anyhow::Result<()> {
    let output = output_dir();
    enter_manifest_dir()?;
    let bundle = cef::build_util::win::build_bundle(&output, "mivo-desktop", true)?;
    println!("{}", bundle.display());
    Ok(())
}

#[cfg(target_os = "macos")]
fn main() -> anyhow::Result<()> {
    use cef::build_util::mac::BundleInfo;
    use semver::Version;

    let output = output_dir();
    enter_manifest_dir()?;
    let info = BundleInfo::new(
        "Mivo",
        "app.mivo.desktop",
        "Mivo",
        "English",
        Version::new(0, 2, 0),
    );
    let bundle = cef::build_util::mac::build_bundle(&output, "mivo-desktop", info)?;
    println!("{}", bundle.display());
    Ok(())
}
