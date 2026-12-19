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
        let is_light = preference.ends_with("-light");
        let base_pref = preference
            .strip_suffix("-light")
            .or_else(|| preference.strip_suffix("-dark"))
            .unwrap_or(preference);

        // Keep tint alpha whisper-low so real wallpaper/apps behind WinFinder
        // diffuse softly through the glass like viewing something in white oil or deep water.
        let tint = if is_light {
            (255, 255, 255, 6)
        } else {
            (14, 24, 38, 8)
        };

        let _ = window_vibrancy::clear_mica(window);
        let _ = window_vibrancy::clear_acrylic(window);
        let _ = window_vibrancy::clear_blur(window);

        if base_pref == "css-only" {
            return;
        }
        if base_pref == "mica" && tier == PlatformTier::Win11 {
            let _ = window_vibrancy::apply_mica(window, Some(!is_light));
            return;
        }
        if tier == PlatformTier::Win11 {
            let _ = window_vibrancy::apply_acrylic(window, Some(tint));
        } else {
            // Windows 10: DWM blur-behind gives true translucency over desktop/apps without Win10 acrylic drag lag.
            let _ = window_vibrancy::apply_blur(window, Some(tint));
        }
    }
    #[cfg(not(windows))]
    {
        let _ = (window, preference);
    }
}

/// Suppresses the Windows 11 DWM 1px outer frame border and forced corner rounding
/// on frameless transparent popup windows (such as the floating context menu).
pub fn disable_window_border(window: &tauri::WebviewWindow) {
    #[cfg(windows)]
    {
        use std::ffi::c_void;
        use std::mem::size_of;
        use windows::Win32::Foundation::HWND;
        use windows::Win32::Graphics::Dwm::{
            DwmSetWindowAttribute, DWMWCP_DONOTROUND, DWMWA_BORDER_COLOR, DWMWA_COLOR_NONE,
            DWMWA_WINDOW_CORNER_PREFERENCE,
        };

        if let Ok(raw) = window.hwnd() {
            let hwnd = HWND(raw.0 as *mut c_void);
            let corner_pref: u32 = DWMWCP_DONOTROUND.0 as u32;
            let border_none: u32 = DWMWA_COLOR_NONE;
            unsafe {
                let _ = DwmSetWindowAttribute(
                    hwnd,
                    DWMWA_WINDOW_CORNER_PREFERENCE,
                    &corner_pref as *const u32 as *const c_void,
                    size_of::<u32>() as u32,
                );
                let _ = DwmSetWindowAttribute(
                    hwnd,
                    DWMWA_BORDER_COLOR,
                    &border_none as *const u32 as *const c_void,
                    size_of::<u32>() as u32,
                );
            }
        }
    }
    #[cfg(not(windows))]
    {
        let _ = window;
    }
}
