//! The Swift library in `swift/vision-mask`, through its plain C functions: the image goes in as
//! bytes, the PNG comes back in memory the library allocated and frees again.

use std::ffi::c_void;

use super::{status_error, RemoveBackgroundError};

extern "C" {
    fn op_vision_mask_available() -> bool;
    fn op_vision_mask_remove_background(
        bytes: *const u8,
        length: isize,
        out_length: *mut isize,
        out_status: *mut i32,
    ) -> *mut u8;
    fn op_vision_mask_free(pointer: *mut c_void);
}

pub fn available() -> bool {
    // SAFETY: takes no arguments and only reads the system version.
    unsafe { op_vision_mask_available() }
}

/// `image` with its background removed, as PNG. Runs Vision on the calling thread.
pub fn remove_background(image: &[u8]) -> Result<Vec<u8>, RemoveBackgroundError> {
    let length = isize::try_from(image.len()).map_err(|_| RemoveBackgroundError::TooLarge)?;
    let mut out_length: isize = 0;
    let mut status: i32 = 0;
    // SAFETY: `image` outlives the call, which only reads `length` bytes of it, and the out
    // pointers point at locals the call writes once.
    let output = unsafe {
        op_vision_mask_remove_background(
            image.as_ptr(),
            length,
            &raw mut out_length,
            &raw mut status,
        )
    };
    if output.is_null() {
        return Err(status_error(status));
    }
    let count = usize::try_from(out_length).unwrap_or(0);
    // SAFETY: a non-null answer points at `out_length` bytes the library allocated, which are
    // copied before the library frees them, once.
    let png = unsafe { std::slice::from_raw_parts(output, count) }.to_vec();
    // SAFETY: `output` came from the library and is freed once, after the copy above.
    unsafe { op_vision_mask_free(output.cast()) };
    if png.is_empty() {
        return Err(RemoveBackgroundError::EncodeFailed);
    }
    Ok(png)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A PNG of `width` × `height` RGB pixels `pixel` gives, its data in stored (uncompressed)
    /// deflate blocks, so the test needs no compression library.
    fn png(width: u32, height: u32, pixel: impl Fn(u32, u32) -> [u8; 3]) -> Vec<u8> {
        let mut raw = Vec::new();
        for y in 0..height {
            raw.push(0); // no filter
            for x in 0..width {
                raw.extend_from_slice(&pixel(x, y));
            }
        }
        let mut zlib = vec![0x78, 0x01];
        let blocks: Vec<&[u8]> = raw.chunks(65_535).collect();
        for (index, block) in blocks.iter().enumerate() {
            zlib.push(u8::from(index + 1 == blocks.len()));
            let size = u16::try_from(block.len()).expect("a block fits in 16 bits");
            zlib.extend_from_slice(&size.to_le_bytes());
            zlib.extend_from_slice(&(!size).to_le_bytes());
            zlib.extend_from_slice(block);
        }
        let (mut a, mut b) = (1_u32, 0_u32);
        for byte in &raw {
            a = (a + u32::from(*byte)) % 65_521;
            b = (b + a) % 65_521;
        }
        zlib.extend_from_slice(&((b << 16) | a).to_be_bytes());

        let mut ihdr = Vec::new();
        ihdr.extend_from_slice(&width.to_be_bytes());
        ihdr.extend_from_slice(&height.to_be_bytes());
        ihdr.extend_from_slice(&[8, 2, 0, 0, 0]);
        let mut file = vec![0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a];
        for (kind, data) in [(b"IHDR", ihdr), (b"IDAT", zlib), (b"IEND", Vec::new())] {
            file.extend_from_slice(&u32::try_from(data.len()).expect("small").to_be_bytes());
            let mut chunk = kind.to_vec();
            chunk.extend_from_slice(&data);
            file.extend_from_slice(&chunk);
            file.extend_from_slice(&crc32(&chunk).to_be_bytes());
        }
        file
    }

    fn crc32(bytes: &[u8]) -> u32 {
        let mut crc = 0xffff_ffff_u32;
        for byte in bytes {
            crc ^= u32::from(*byte);
            for _ in 0..8 {
                crc = if crc & 1 == 1 {
                    (crc >> 1) ^ 0xedb8_8320
                } else {
                    crc >> 1
                };
            }
        }
        !crc
    }

    /// The width, height and colour type a PNG's header gives.
    fn header(png: &[u8]) -> (u32, u32, u8) {
        let word = |at: usize| u32::from_be_bytes(png[at..at + 4].try_into().expect("4 bytes"));
        (word(16), word(20), png[25])
    }

    #[test]
    fn refuses_bytes_that_are_not_an_image() {
        if !available() {
            return;
        }
        assert_eq!(
            remove_background(b"not an image"),
            Err(RemoveBackgroundError::Unreadable)
        );
    }

    /// A red disc on a striped wall: Vision keeps the disc and clears the wall, at the image's size,
    /// as a PNG with an alpha channel. Runs the real framework on this Mac.
    #[test]
    fn removes_the_background_around_a_subject() {
        if !available() {
            return;
        }
        let (width, height) = (320, 240);
        let input = png(width, height, |x, y| {
            let (dx, dy) = (f64::from(x) - 160.0, f64::from(y) - 130.0);
            if dx * dx + dy * dy < 70.0 * 70.0 {
                [220, 60, 40]
            } else if (x / 16 + y / 16) % 2 == 0 {
                [190, 205, 200]
            } else {
                [160, 175, 172]
            }
        });
        let output = remove_background(&input).expect("Vision keeps the disc");
        assert_eq!(&output[..8], b"\x89PNG\r\n\x1a\n");
        let (out_width, out_height, color_type) = header(&output);
        assert_eq!((out_width, out_height), (width, height));
        assert_eq!(color_type, 6, "RGBA");
        assert_ne!(output, input);
    }
}
