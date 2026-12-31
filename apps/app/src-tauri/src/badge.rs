//! The number on the app's icon.

use tauri::{AppHandle, Runtime};

use crate::{error::Result, window};

/// Unread messages; 0 takes the number away. Android shows a dot by itself
/// while there is a notification.
#[tauri::command]
pub async fn badge_set<R: Runtime>(app: AppHandle<R>, count: u32) -> Result<()> {
    let Some(window) = window::main(&app) else {
        return Ok(());
    };
    #[cfg(any(target_vendor = "apple", target_os = "linux"))]
    window.set_badge_count((count > 0).then_some(count.into()))?;
    // Windows has no numbers, only a small picture over the icon.
    #[cfg(windows)]
    window.set_overlay_icon((count > 0).then(dot))?;
    #[cfg(target_os = "android")]
    let _ = (window, count);
    Ok(())
}

/// A round dot in the colour of a badge.
#[cfg(any(windows, test))]
fn dot() -> tauri::image::Image<'static> {
    const SIZE: i32 = 32;
    let middle = f64::from(SIZE - 1) / 2.0;
    let pixels = (0..SIZE * SIZE)
        .flat_map(|index| {
            let across = f64::from(index % SIZE) - middle;
            let down = f64::from(index / SIZE) - middle;
            let edge = middle - across.hypot(down);
            [
                0xdc,
                0x26,
                0x26,
                (edge.clamp(0.0, 1.0) * 255.0).round() as u8,
            ]
        })
        .collect();
    tauri::image::Image::new_owned(pixels, SIZE as u32, SIZE as u32)
}

#[cfg(test)]
mod tests {
    use super::dot;

    #[test]
    fn dot_is_round() {
        let dot = dot();
        let opacity = |x: usize, y: usize| dot.rgba()[(y * 32 + x) * 4 + 3];
        assert_eq!(dot.rgba().len(), 32 * 32 * 4);
        assert_eq!(opacity(0, 0), 0);
        assert_eq!(opacity(16, 16), 255);
    }
}
