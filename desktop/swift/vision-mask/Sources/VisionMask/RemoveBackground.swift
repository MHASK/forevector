import CoreGraphics
import CoreVideo
import Foundation
import ImageIO
import UniformTypeIdentifiers
import Vision

/// Why a background could not be removed, as the desktop app reads it (`desktop/src/images`).
enum MaskStatus: Int32 {
  case done = 0
  /// This macOS has no subject masks (they came in macOS 14).
  case unavailable = 1
  /// The bytes are not an image ImageIO reads.
  case unreadable = 2
  /// Vision found no subject to keep.
  case noSubject = 3
  case failed = 4
  case encodeFailed = 5
  /// More pixels than a mask is made for at once.
  case tooLarge = 6
}

/// The most pixels an image may have, about 16384 × 6100; larger ones are refused, not scaled.
let maxPixels = 100_000_000

/// The image's own RGB colour space, or sRGB for one in grey, CMYK, or an indexed space, which a
/// bitmap with an alpha channel cannot keep.
private func rgbSpace(of image: CGImage) -> CGColorSpace {
  if let space = image.colorSpace, space.model == .rgb { return space }
  return CGColorSpace(name: CGColorSpace.sRGB) ?? CGColorSpaceCreateDeviceRGB()
}

/// `image` with everything Vision does not see as its subject made transparent, at its own size
/// and in its own colour space, as PNG. The subject keeps its pixels exactly where the mask is
/// full, and its edges fade with the mask's own soft coverage.
@available(macOS 14, *)
func removeBackground(from data: Data) -> (png: Data?, status: MaskStatus) {
  guard let source = CGImageSourceCreateWithData(data as CFData, nil),
    let image = CGImageSourceCreateImageAtIndex(source, 0, nil)
  else { return (nil, .unreadable) }
  let width = image.width
  let height = image.height
  guard width > 0, height > 0 else { return (nil, .unreadable) }
  guard width * height <= maxPixels else { return (nil, .tooLarge) }

  let request = VNGenerateForegroundInstanceMaskRequest()
  let handler = VNImageRequestHandler(cgImage: image, options: [:])
  do {
    try handler.perform([request])
  } catch {
    return (nil, .failed)
  }
  guard let observation = request.results?.first, !observation.allInstances.isEmpty else {
    return (nil, .noSubject)
  }
  let mask: CVPixelBuffer
  do {
    mask = try observation.generateScaledMaskForImage(
      forInstances: observation.allInstances, from: handler)
  } catch {
    return (nil, .failed)
  }

  guard
    let context = CGContext(
      data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4,
      space: rgbSpace(of: image), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue),
    let pixels = context.data?.bindMemory(to: UInt8.self, capacity: width * height * 4)
  else { return (nil, .failed) }
  context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))

  guard applyMask(mask, to: pixels, width: width, height: height) else { return (nil, .failed) }
  guard let masked = context.makeImage() else { return (nil, .encodeFailed) }
  return encodePNG(masked).map { ($0, .done) } ?? (nil, .encodeFailed)
}

/// Scales each premultiplied pixel by the mask's coverage there. The mask is one 32-bit float per
/// pixel, from 0 for background to 1 for the subject, sampled to the image's size; both buffers'
/// first row is the image's top.
private func applyMask(
  _ mask: CVPixelBuffer, to pixels: UnsafeMutablePointer<UInt8>, width: Int, height: Int
) -> Bool {
  guard CVPixelBufferGetPixelFormatType(mask) == kCVPixelFormatType_OneComponent32Float else {
    return false
  }
  CVPixelBufferLockBaseAddress(mask, .readOnly)
  defer { CVPixelBufferUnlockBaseAddress(mask, .readOnly) }
  guard let base = CVPixelBufferGetBaseAddress(mask) else { return false }
  let maskWidth = CVPixelBufferGetWidth(mask)
  let maskHeight = CVPixelBufferGetHeight(mask)
  let rowBytes = CVPixelBufferGetBytesPerRow(mask)
  guard maskWidth > 0, maskHeight > 0 else { return false }
  for y in 0..<height {
    // A mask of another size is read at the nearest pixel.
    let maskY = maskHeight == height ? y : min(maskHeight - 1, y * maskHeight / height)
    let row = (base + maskY * rowBytes).assumingMemoryBound(to: Float32.self)
    for x in 0..<width {
      let maskX = maskWidth == width ? x : min(maskWidth - 1, x * maskWidth / width)
      let coverage = max(0, min(1, row[maskX]))
      if coverage >= 1 { continue }
      let pixel = pixels + (y * width + x) * 4
      for channel in 0..<4 {
        pixel[channel] = UInt8((Float(pixel[channel]) * coverage).rounded())
      }
    }
  }
  return true
}

private func encodePNG(_ image: CGImage) -> Data? {
  let data = NSMutableData()
  guard
    let destination = CGImageDestinationCreateWithData(
      data as CFMutableData, UTType.png.identifier as CFString, 1, nil)
  else { return nil }
  CGImageDestinationAddImage(destination, image, nil)
  return CGImageDestinationFinalize(destination) ? data as Data : nil
}

/// Whether this Mac can remove backgrounds.
@_cdecl("op_vision_mask_available")
public func opVisionMaskAvailable() -> Bool {
  if #available(macOS 14, *) { return true }
  return false
}

/// The image in `bytes` with its background removed, as PNG bytes this allocates and
/// `op_vision_mask_free` releases, their count in `outLength`. Nil on failure, with the reason in
/// `outStatus` (`MaskStatus`). Runs Vision synchronously, on the calling thread.
@_cdecl("op_vision_mask_remove_background")
public func opVisionMaskRemoveBackground(
  _ bytes: UnsafePointer<UInt8>?, _ length: Int, _ outLength: UnsafeMutablePointer<Int>,
  _ outStatus: UnsafeMutablePointer<Int32>
) -> UnsafeMutablePointer<UInt8>? {
  outLength.pointee = 0
  guard #available(macOS 14, *) else {
    outStatus.pointee = MaskStatus.unavailable.rawValue
    return nil
  }
  guard let bytes, length > 0 else {
    outStatus.pointee = MaskStatus.unreadable.rawValue
    return nil
  }
  let input = Data(bytes: bytes, count: length)
  let (png, status) = autoreleasepool { removeBackground(from: input) }
  outStatus.pointee = status.rawValue
  guard let png, !png.isEmpty else { return nil }
  let output = UnsafeMutablePointer<UInt8>.allocate(capacity: png.count)
  png.copyBytes(to: output, count: png.count)
  outLength.pointee = png.count
  return output
}

/// Releases bytes `op_vision_mask_remove_background` returned.
@_cdecl("op_vision_mask_free")
public func opVisionMaskFree(_ pointer: UnsafeMutablePointer<UInt8>?) {
  pointer?.deallocate()
}
