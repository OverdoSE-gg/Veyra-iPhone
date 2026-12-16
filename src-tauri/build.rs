fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("ios") {
        println!("cargo:rerun-if-changed=ios/audio.m");
        cc::Build::new()
            .file("ios/audio.m")
            .flag("-fobjc-arc")
            .flag("-fblocks")
            .compile("veyra_ios");
        for framework in ["AVFoundation", "Foundation", "UIKit"] {
            println!("cargo:rustc-link-lib=framework={framework}");
        }
    }
    #[cfg(feature = "native")]
    tauri_build::build()
}
