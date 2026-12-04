// swift-tools-version:5.9
import PackageDescription

// Forevector: Remove background on this Mac, with Apple's Vision framework. No dependencies: the
// desktop app calls it through a plain C interface (`desktop/src/images/vision.rs`).
let package = Package(
  name: "VisionMask",
  platforms: [.macOS(.v13)],
  products: [.library(name: "VisionMask", type: .static, targets: ["VisionMask"])],
  targets: [.target(name: "VisionMask")]
)
