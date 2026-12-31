import CoreImage
import Foundation
import ImageIO
import Vision

enum CutoutError: Error {
  case unreadable
  case noSubject
}

/// Fotoğraftaki kişiyi / nesneyi ayırır (Vision "konu ayırma", cihazda). Aynı boyutta iki PNG yazar: düz ve beyaz
/// kenarlı (çıkartma); boyutları aynı olduğu için editörde biri diğerinin yerine geçebilir.
@available(iOS 17.0, macOS 14.0, *)
enum Cutout {
  static let maxSide = 1200

  static func run(input: URL, plain: URL, outlined: URL) throws -> CGSize {
    let options: [CFString: Any] = [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceThumbnailMaxPixelSize: maxSide,
    ]
    guard let source = CGImageSourceCreateWithURL(input as CFURL, nil),
      let photo = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary)
    else { throw CutoutError.unreadable }

    let request = VNGenerateForegroundInstanceMaskRequest()
    let handler = VNImageRequestHandler(cgImage: photo)
    try handler.perform([request])
    guard let found = request.results?.first, !found.allInstances.isEmpty else { throw CutoutError.noSubject }
    let buffer = try found.generateMaskedImage(
      ofInstances: found.allInstances, from: handler, croppedToInstancesExtent: true)

    let subject = CIImage(cvPixelBuffer: buffer)
    let edge = max(4, (max(subject.extent.width, subject.extent.height) * 0.018).rounded())
    let canvas = subject.extent.insetBy(dx: -edge - 2, dy: -edge - 2).integral
    let empty = CIImage(color: .clear).cropped(to: canvas)
    let padded = subject.composited(over: empty)
    let white = padded.applyingFilter(
      "CIColorMatrix",
      parameters: [
        "inputRVector": CIVector(x: 0, y: 0, z: 0, w: 0),
        "inputGVector": CIVector(x: 0, y: 0, z: 0, w: 0),
        "inputBVector": CIVector(x: 0, y: 0, z: 0, w: 0),
        "inputBiasVector": CIVector(x: 1, y: 1, z: 1, w: 0),
      ])
    let sticker = subject.composited(over: white.applyingFilter("CIMorphologyMaximum", parameters: ["inputRadius": edge]))
      .cropped(to: canvas)

    let context = CIContext()
    let rgb = CGColorSpace(name: CGColorSpace.sRGB)!
    try context.writePNGRepresentation(of: padded.cropped(to: canvas), to: plain, format: .RGBA8, colorSpace: rgb)
    try context.writePNGRepresentation(of: sticker, to: outlined, format: .RGBA8, colorSpace: rgb)
    return canvas.size
  }
}
