use winfinder_shared_types::PlatformTier;

pub fn detect_platform_tier() -> PlatformTier {
    #[cfg(windows)]
    {
        if is_windows_11() {
            PlatformTier::Win11
        } else {
            PlatformTier::Win10
        }
    }
    #[cfg(not(windows))]
    {
        PlatformTier::Linux
    }
}

#[cfg(windows)]
fn is_windows_11() -> bool {
    use std::os::windows::process::CommandExt;
    use std::process::Command;
    use std::sync::OnceLock;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    static IS_WIN11: OnceLock<bool> = OnceLock::new();
    *IS_WIN11.get_or_init(|| {
        let out = Command::new("reg")
            .args([
                "query",
                r"HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion",
                "/v",
                "CurrentBuildNumber",
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .output();
        if let Ok(output) = out {
            let text = String::from_utf8_lossy(&output.stdout);
            for token in text.split_whitespace() {
                if let Ok(build) = token.parse::<u32>() {
                    return build >= 22000;
                }
            }
        }
        false
    })
}

pub fn apply_window_vibrancy(window: &tauri::WebviewWindow, preference: &str) {
    #[cfg(windows)]
    {
        let tier = detect_platform_tier();
        // On Windows 10 we intentionally skip native Acrylic to avoid known Win10 drag-lag;
        // the CSS translucent fallback handles glass rendering smoothly at 60-120fps.
        if tier == PlatformTier::Win11 {
            let _ = match preference {
                "acrylic" => window_vibrancy::apply_acrylic(window, Some((24, 24, 28, 120))),
                "css-only" => Ok(()),
                _ => window_vibrancy::apply_mica(window, None),
            };
        } else {
            let _ = window_vibrancy::clear_acrylic(window);
            let _ = window_vibrancy::clear_mica(window);
        }
    }
    #[cfg(not(windows))]
    {
        let _ = (window, preference);
    }
}
