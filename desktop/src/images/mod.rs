//! Forevector: Remove background on this Mac. The Swift library in `swift/vision-mask` asks
//! Apple's Vision framework for the image's subject and makes everything else transparent, on the
//! device, with no network. Other systems answer that it is unavailable, and the editor offers the
//! person's own fal or Recraft key instead (`src/app/forevector/images/background`).

use serde_with::SerializeDisplay;
use tauri::ipc::{InvokeBody, Request, Response};

#[cfg(target_os = "macos")]
mod vision;

/// The largest image the command takes, well above a 4096 × 4096 PNG.
pub const MAX_INPUT_BYTES: usize = 64 * 1024 * 1024;

/// Why a background could not be removed.
#[derive(Debug, PartialEq, Eq, thiserror::Error, SerializeDisplay)]
pub enum RemoveBackgroundError {
    #[error("image_remove_background needs a raw request body")]
    NotRaw,
    #[error("the image is empty")]
    Empty,
    #[error("the image is too large to remove its background here")]
    TooLarge,
    #[error("this Mac cannot remove backgrounds")]
    Unavailable,
    #[error("the image could not be read")]
    Unreadable,
    #[error("no subject was found in the image")]
    NoSubject,
    #[error("the background could not be removed")]
    Failed,
    #[error("the result could not be saved as PNG")]
    EncodeFailed,
    #[error("the background removal stopped: {0}")]
    Task(String),
}

/// The image a request carries, refused when empty or past `MAX_INPUT_BYTES`.
pub fn checked_input(body: &[u8]) -> Result<&[u8], RemoveBackgroundError> {
    if body.is_empty() {
        return Err(RemoveBackgroundError::Empty);
    }
    if body.len() > MAX_INPUT_BYTES {
        return Err(RemoveBackgroundError::TooLarge);
    }
    Ok(body)
}

/// What the Swift library's status code means: `MaskStatus` in `RemoveBackground.swift`.
pub fn status_error(status: i32) -> RemoveBackgroundError {
    match status {
        1 => RemoveBackgroundError::Unavailable,
        2 => RemoveBackgroundError::Unreadable,
        3 => RemoveBackgroundError::NoSubject,
        5 => RemoveBackgroundError::EncodeFailed,
        6 => RemoveBackgroundError::TooLarge,
        _ => RemoveBackgroundError::Failed,
    }
}

/// Whether this Mac can remove backgrounds itself (macOS 14 and later); false elsewhere.
#[tauri::command]
pub fn image_remove_background_available() -> bool {
    #[cfg(target_os = "macos")]
    return vision::available();
    #[cfg(not(target_os = "macos"))]
    false
}

/// The image in the raw request body with its background made transparent, as PNG bytes at the
/// image's own size. Vision runs on a blocking thread, since a large image takes a second or more.
#[tauri::command]
pub async fn image_remove_background(
    request: Request<'_>,
) -> Result<Response, RemoveBackgroundError> {
    let InvokeBody::Raw(body) = request.body() else {
        return Err(RemoveBackgroundError::NotRaw);
    };
    let input = checked_input(body)?.to_vec();
    #[cfg(target_os = "macos")]
    {
        tauri::async_runtime::spawn_blocking(move || vision::remove_background(&input))
            .await
            .map_err(|error| RemoveBackgroundError::Task(error.to_string()))?
            .map(Response::new)
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = input;
        Err(RemoveBackgroundError::Unavailable)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn refuses_an_empty_image() {
        assert_eq!(checked_input(&[]), Err(RemoveBackgroundError::Empty));
    }

    #[test]
    fn refuses_an_image_past_the_limit() {
        let body = vec![0_u8; MAX_INPUT_BYTES + 1];
        assert_eq!(checked_input(&body), Err(RemoveBackgroundError::TooLarge));
    }

    #[test]
    fn takes_an_image_at_the_limit() {
        let body = vec![1_u8; MAX_INPUT_BYTES];
        assert_eq!(checked_input(&body).map(<[u8]>::len), Ok(MAX_INPUT_BYTES));
    }

    #[test]
    fn reads_each_status_the_library_answers() {
        assert_eq!(status_error(1), RemoveBackgroundError::Unavailable);
        assert_eq!(status_error(2), RemoveBackgroundError::Unreadable);
        assert_eq!(status_error(3), RemoveBackgroundError::NoSubject);
        assert_eq!(status_error(4), RemoveBackgroundError::Failed);
        assert_eq!(status_error(5), RemoveBackgroundError::EncodeFailed);
        assert_eq!(status_error(6), RemoveBackgroundError::TooLarge);
        assert_eq!(status_error(42), RemoveBackgroundError::Failed);
    }

    #[test]
    fn says_what_failed_in_words() {
        assert_eq!(
            RemoveBackgroundError::NoSubject.to_string(),
            "no subject was found in the image"
        );
    }
}
