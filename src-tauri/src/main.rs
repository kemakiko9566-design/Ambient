#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[cfg(target_os = "windows")]
use tauri::Manager;

#[cfg(target_os = "windows")]
fn shape_window(
    hwnd: windows_sys::Win32::Foundation::HWND,
    width: u32,
    height: u32,
    scale_factor: f64,
) {
    use windows_sys::Win32::Graphics::Gdi::{CreateRoundRectRgn, DeleteObject, SetWindowRgn};

    if width == 0 || height == 0 || !scale_factor.is_finite() || scale_factor <= 0.0 {
        return;
    }
    let radius = if height as f64 / scale_factor < 100.0 { 30.0 } else { 23.0 };
    let diameter = (radius * 2.0 * scale_factor).round() as i32;
    // The OS clips the native window as well as the webview. Pixels outside the
    // capsule cannot become a rectangular backdrop, even if compositing changes.
    unsafe {
        let region = CreateRoundRectRgn(0, 0, width as i32 + 1, height as i32 + 1, diameter, diameter);
        if region.is_null() {
            return;
        }
        // A successful SetWindowRgn transfers ownership to Windows.
        if SetWindowRgn(hwnd, region, 1) == 0 {
            DeleteObject(region as _);
        }
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_persisted_scope::init())
        .setup(|app| {
            #[cfg(target_os = "windows")]
            if let Some(window) = app.get_webview_window("main") {
                if let (Ok(hwnd), Ok(size), Ok(scale)) = (window.hwnd(), window.outer_size(), window.scale_factor()) {
                    shape_window(hwnd.0 as _, size.width, size.height, scale);
                }
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            #[cfg(target_os = "windows")]
            if matches!(event, tauri::WindowEvent::Resized(_) | tauri::WindowEvent::ScaleFactorChanged { .. }) {
                if let (Ok(hwnd), Ok(size), Ok(scale)) = (window.hwnd(), window.outer_size(), window.scale_factor()) {
                    shape_window(hwnd.0 as _, size.width, size.height, scale);
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("Unable to start Ambient");
}
