import ExpoModulesCore

/// JS arayüzü: VoIP anahtarı, gelen arama olayları (cevapla / kapat) ve giden aramayı sisteme bildirme.
public class MomentaCallModule: Module {
  public func definition() -> ModuleDefinition {
    Name("MomentaCall")

    Events("voipToken", "incomingCall", "answerCall", "endCall", "muteCall", "audioActivated")

    OnStartObserving {
      CallCenter.shared.emitter = { [weak self] name, body in
        self?.sendEvent(name, body)
      }
    }

    OnStopObserving {
      CallCenter.shared.emitter = nil
    }

    /// PushKit'i başlatır; anahtar hazırsa döner (değilse "voipToken" olayı gelir).
    Function("register") { () -> String? in
      CallCenter.shared.startPushKit()
      return CallCenter.shared.token
    }

    /// JS hazır değilken gelen olaylar (push ile uyanıp kilit ekranından cevaplanan arama gibi).
    Function("takePending") { () -> [[String: Any]] in
      CallCenter.shared.takePending()
    }

    Function("startCall") { (uuid: String, handle: String, name: String, info: [String: Any]) in
      guard let id = UUID(uuidString: uuid) else { return }
      CallCenter.shared.startCall(uuid: id, handle: handle, name: name, info: info)
    }

    Function("reportConnected") { (uuid: String) in
      guard let id = UUID(uuidString: uuid) else { return }
      CallCenter.shared.reportConnected(uuid: id)
    }

    Function("endCall") { (uuid: String) in
      guard let id = UUID(uuidString: uuid) else { return }
      CallCenter.shared.endCall(uuid: id)
    }
  }
}
