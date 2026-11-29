import ExpoModulesCore
import UIKit

/// Uygulama açılır açılmaz PushKit'i başlatır: uygulama kapalıyken gelen VoIP push da teslim edilsin
/// (iOS, push ile uyandırdığı uygulamada kaydın hemen yapılmasını bekler).
public class MomentaCallAppDelegate: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    CallCenter.shared.startPushKit()
    return true
  }
}
