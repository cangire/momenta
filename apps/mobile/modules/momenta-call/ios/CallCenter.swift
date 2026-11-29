import AVFoundation
import CallKit
import Foundation
import PushKit

/// Uygulama boyunca tek: VoIP push kaydı (PushKit) ve sistem arama ekranı (CallKit).
/// iOS kuralı: her VoIP push'ta hemen `reportNewIncomingCall` çağrılmalı, yoksa uygulama sonlandırılır.
/// JavaScript hazır değilken (uygulama push ile uyandırıldıysa) olaylar biriktirilir; JS `takePending` ile alır.
final class CallCenter: NSObject, PKPushRegistryDelegate, CXProviderDelegate {
  static let shared = CallCenter()

  private let provider: CXProvider
  private let controller = CXCallController()
  private var registry: PKPushRegistry?
  private(set) var token: String?
  /// Bilinen aramalar: kimlik → push içeriği (kind, id, callerName, callerId).
  private var calls: [UUID: [String: Any]] = [:]
  private var pending: [[String: Any]] = []
  /// JS dinliyorsa olay doğrudan gider; dinlemiyorsa biriktirilir.
  var emitter: ((String, [String: Any]) -> Void)?

  private override init() {
    let config = CXProviderConfiguration()
    config.supportsVideo = false
    config.maximumCallGroups = 1
    config.maximumCallsPerCallGroup = 1
    config.supportedHandleTypes = [.generic]
    config.includesCallsInRecents = false
    provider = CXProvider(configuration: config)
    super.init()
    provider.setDelegate(self, queue: nil)
  }

  // MARK: PushKit

  func startPushKit() {
    if registry != nil { return }
    let r = PKPushRegistry(queue: .main)
    r.delegate = self
    r.desiredPushTypes = [.voIP]
    registry = r
  }

  func pushRegistry(_ registry: PKPushRegistry, didUpdate credentials: PKPushCredentials, for type: PKPushType) {
    let t = credentials.token.map { String(format: "%02x", $0) }.joined()
    token = t
    emit("voipToken", ["token": t])
  }

  func pushRegistry(_ registry: PKPushRegistry, didInvalidatePushTokenFor type: PKPushType) {
    token = nil
  }

  func pushRegistry(
    _ registry: PKPushRegistry,
    didReceiveIncomingPushWith payload: PKPushPayload,
    for type: PKPushType,
    completion: @escaping () -> Void
  ) {
    let data = payload.dictionaryPayload
    let uuid = (data["uuid"] as? String).flatMap { UUID(uuidString: $0) } ?? UUID()
    let name = (data["callerName"] as? String) ?? "Momenta"
    var info: [String: Any] = ["uuid": uuid.uuidString]
    for key in ["kind", "id", "callerName", "callerId"] {
      if let v = data[key] { info[key] = v }
    }
    calls[uuid] = info

    let update = CXCallUpdate()
    update.remoteHandle = CXHandle(type: .generic, value: (data["callerId"] as? String) ?? name)
    update.localizedCallerName = name
    update.hasVideo = false
    update.supportsHolding = false
    update.supportsGrouping = false
    update.supportsUngrouping = false
    update.supportsDTMF = false
    provider.reportNewIncomingCall(with: uuid, update: update) { _ in completion() }
    emit("incomingCall", info)
  }

  // MARK: CallKit

  func providerDidReset(_ provider: CXProvider) {
    calls.removeAll()
  }

  func provider(_ provider: CXProvider, perform action: CXAnswerCallAction) {
    configureAudio()
    emit("answerCall", calls[action.callUUID] ?? ["uuid": action.callUUID.uuidString])
    action.fulfill()
  }

  func provider(_ provider: CXProvider, perform action: CXEndCallAction) {
    emit("endCall", calls[action.callUUID] ?? ["uuid": action.callUUID.uuidString])
    calls.removeValue(forKey: action.callUUID)
    action.fulfill()
  }

  func provider(_ provider: CXProvider, perform action: CXStartCallAction) {
    configureAudio()
    provider.reportOutgoingCall(with: action.callUUID, startedConnectingAt: nil)
    action.fulfill()
  }

  func provider(_ provider: CXProvider, perform action: CXSetMutedCallAction) {
    emit("muteCall", ["uuid": action.callUUID.uuidString, "muted": action.isMuted])
    action.fulfill()
  }

  func provider(_ provider: CXProvider, didActivate audioSession: AVAudioSession) {
    emit("audioActivated", [:])
  }

  func provider(_ provider: CXProvider, didDeactivate audioSession: AVAudioSession) {}

  private func configureAudio() {
    let s = AVAudioSession.sharedInstance()
    try? s.setCategory(.playAndRecord, mode: .voiceChat, options: [.allowBluetooth, .allowBluetoothA2DP, .defaultToSpeaker])
  }

  // MARK: JS'ten

  /// Giden birebir sesli sohbet: sistem arama göstergesine (kilit ekranı, Dynamic Island) düşer.
  func startCall(uuid: UUID, handle: String, name: String, info: [String: Any]) {
    calls[uuid] = info
    let action = CXStartCallAction(call: uuid, handle: CXHandle(type: .generic, value: handle))
    action.contactIdentifier = name
    controller.request(CXTransaction(action: action)) { [weak self] error in
      guard error == nil, let self else { return }
      let update = CXCallUpdate()
      update.localizedCallerName = name
      update.hasVideo = false
      self.provider.reportCall(with: uuid, updated: update)
    }
  }

  func reportConnected(uuid: UUID) {
    provider.reportOutgoingCall(with: uuid, connectedAt: nil)
  }

  /// Arama bitti (odadan çıkıldı): sistem ekranından da kalksın.
  func endCall(uuid: UUID) {
    guard calls[uuid] != nil else { return }
    calls.removeValue(forKey: uuid)
    controller.request(CXTransaction(action: CXEndCallAction(call: uuid))) { _ in }
  }

  func takePending() -> [[String: Any]] {
    let p = pending
    pending.removeAll()
    return p
  }

  private func emit(_ name: String, _ body: [String: Any]) {
    if let emitter {
      emitter(name, body)
    } else if name != "voipToken" && name != "audioActivated" {
      pending.append(["type": name, "body": body])
    }
  }
}
