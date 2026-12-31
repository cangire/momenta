import ExpoModulesCore

public class MomentaCutoutModule: Module {
  public func definition() -> ModuleDefinition {
    Name("MomentaCutout")

    /// Konu ayırma iOS 17 ile geldi; eski sürümde düğme hiç görünmez.
    Constant("supported") { () -> Bool in
      if #available(iOS 17.0, *) { return true }
      return false
    }

    AsyncFunction("cut") { (input: URL) -> [String: Any] in
      guard #available(iOS 17.0, *) else {
        throw Exception(name: "Unsupported", description: "iOS 17 gerekir", code: "ERR_CUTOUT_UNAVAILABLE")
      }
      let base = FileManager.default.temporaryDirectory.appendingPathComponent("cutout-\(UUID().uuidString)")
      let plain = base.appendingPathExtension("p.png")
      let outlined = base.appendingPathExtension("o.png")
      do {
        let size = try Cutout.run(input: input, plain: plain, outlined: outlined)
        return [
          "plain": plain.absoluteString, "outlined": outlined.absoluteString,
          "width": size.width, "height": size.height,
        ]
      } catch CutoutError.noSubject {
        throw Exception(name: "NoSubject", description: "Konu bulunamadı", code: "ERR_CUTOUT_NO_SUBJECT")
      } catch {
        throw Exception(name: "Failed", description: error.localizedDescription, code: "ERR_CUTOUT_FAILED")
      }
    }
  }
}
