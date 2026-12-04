//! Forevector: the editor window's interface scale, Figma's View › Interface scale. It is the
//! webview's own zoom, as a browser zooms a page, so CSS pixels, pointer positions, and the device
//! pixel ratio stay in step (`src/app/forevector/interface-scale`). The page keeps the scale with
//! its preferences and sets it as it boots; the app keeps the last one as well, so the next launch
//! zooms the window before the page first paints.

use std::fs;
use std::path::Path;

use tauri::Manager;

const FILE_NAME: &str = "interface-scale";
/// The only window with an interface scale; the Software Update window stays at 100%.
const EDITOR_WINDOW: &str = "main";
/// The page's smallest and largest scales, in percent.
const MIN_PERCENT: u16 = 25;
const MAX_PERCENT: u16 = 500;

/// Why the interface scale could not be set.
#[derive(Debug, thiserror::Error, serde_with::SerializeDisplay)]
pub enum InterfaceScaleError {
    #[error("Interface scale out of range: {0}%")]
    OutOfRange(u16),
    #[error("Only the editor window has an interface scale")]
    NotTheEditor,
    #[error(transparent)]
    Tauri(#[from] tauri::Error),
}

/// `percent` as a zoom factor, if it is a scale the page offers.
fn zoom_factor(percent: u16) -> Option<f64> {
    (MIN_PERCENT..=MAX_PERCENT)
        .contains(&percent)
        .then(|| f64::from(percent) / 100.0)
}

fn read_percent(directory: &Path) -> Option<u16> {
    let percent = fs::read_to_string(directory.join(FILE_NAME))
        .ok()?
        .trim()
        .parse()
        .ok()?;
    zoom_factor(percent).map(|_| percent)
}

/// Best effort: a scale that is not kept only paints the next launch's first frame at 100%.
fn write_percent(directory: &Path, percent: u16) {
    if read_percent(directory) == Some(percent) {
        return;
    }
    let _ = fs::create_dir_all(directory);
    let _ = fs::write(directory.join(FILE_NAME), percent.to_string());
}

/// Zooms the editor window to `percent` and keeps it for the next launch.
#[tauri::command]
pub fn set_interface_scale<R: tauri::Runtime>(
    webview: tauri::Webview<R>,
    percent: u16,
) -> Result<(), InterfaceScaleError> {
    if webview.label() != EDITOR_WINDOW {
        return Err(InterfaceScaleError::NotTheEditor);
    }
    let factor = zoom_factor(percent).ok_or(InterfaceScaleError::OutOfRange(percent))?;
    webview.set_zoom(factor)?;
    if let Ok(directory) = webview.app_handle().path().app_data_dir() {
        write_percent(&directory, percent);
    }
    Ok(())
}

/// Zooms the editor window, just built, to the scale it last had, before its page paints.
pub fn restore<R: tauri::Runtime>(window: &tauri::WebviewWindow<R>) {
    let Ok(directory) = window.app_handle().path().app_data_dir() else {
        return;
    };
    let Some(factor) = read_percent(&directory).and_then(zoom_factor) else {
        return;
    };
    if let Err(error) = window.set_zoom(factor) {
        eprintln!("[interface-scale] could not zoom the window: {error}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn takes_the_scales_the_page_offers() {
        assert_eq!(zoom_factor(25), Some(0.25));
        assert_eq!(zoom_factor(100), Some(1.0));
        assert_eq!(zoom_factor(175), Some(1.75));
        assert_eq!(zoom_factor(500), Some(5.0));
        for percent in [0, 24, 501, u16::MAX] {
            assert_eq!(zoom_factor(percent), None, "{percent}");
        }
    }

    #[test]
    fn keeps_the_last_scale_for_the_next_launch() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(read_percent(dir.path()), None);
        write_percent(dir.path(), 150);
        assert_eq!(read_percent(dir.path()), Some(150));
        write_percent(dir.path(), 90);
        assert_eq!(read_percent(dir.path()), Some(90));
    }

    #[test]
    fn ignores_a_kept_scale_it_cannot_use() {
        let dir = tempfile::tempdir().unwrap();
        for text in ["", "large", "1.5", "0", "9000", "-100"] {
            fs::write(dir.path().join(FILE_NAME), text).unwrap();
            assert_eq!(read_percent(dir.path()), None, "{text:?}");
        }
        fs::write(dir.path().join(FILE_NAME), "120\n").unwrap();
        assert_eq!(read_percent(dir.path()), Some(120));
    }
}
