#[cfg(target_os = "windows")]
fn main() {
    winres::WindowsResource::new()
        .set_icon("resources/win/mivo.ico")
        .compile()
        .expect("could not embed the Windows application icon");
}

#[cfg(target_os = "linux")]
fn main() {
    // The bundled libcef.so sits next to the executable.
    println!("cargo:rustc-link-arg=-Wl,-rpath,$ORIGIN");
}

#[cfg(target_os = "macos")]
fn main() {
    // CEF is loaded explicitly from Chromium Embedded Framework.framework.
}
