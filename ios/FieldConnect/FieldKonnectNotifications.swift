import CoreLocation
import Foundation
import React
import UserNotifications

@objc(FieldKonnectNotifications)
class FieldKonnectNotifications: NSObject {
  @objc
  static func requiresMainQueueSetup() -> Bool {
    false
  }

  @objc(requestAuthorization:rejecter:)
  func requestAuthorization(
    resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    let center = UNUserNotificationCenter.current()
    center.requestAuthorization(options: [.alert, .sound, .badge]) { granted, error in
      if let error = error {
        reject("notification_permission_failed", error.localizedDescription, error)
        return
      }

      resolve(granted)
    }
  }

  @objc(showNotification:message:resolver:rejecter:)
  func showNotification(
    title: String,
    message: String,
    resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    let content = UNMutableNotificationContent()
    content.title = title
    content.body = message
    content.sound = .default

    let request = UNNotificationRequest(
      identifier: "fieldkonnect-location-\(UUID().uuidString)",
      content: content,
      trigger: nil
    )

    UNUserNotificationCenter.current().add(request) { error in
      if let error = error {
        reject("notification_failed", error.localizedDescription, error)
        return
      }

      resolve(true)
    }
  }
}

@objc(AppInfo)
class AppInfo: NSObject {
  @objc
  static func requiresMainQueueSetup() -> Bool {
    false
  }

  @objc
  func constantsToExport() -> [AnyHashable: Any] {
    [
      "versionName": Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0.0.0",
      "versionCode": Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "0",
    ]
  }
}

/// Detects simulated locations (Xcode / 3uTools / iTools virtual location and
/// similar spoofers) using CLLocationSourceInformation (iOS 15+).
@objc(MockLocationDetector)
class MockLocationDetector: NSObject, CLLocationManagerDelegate {
  private var manager: CLLocationManager?
  private var pending: [RCTPromiseResolveBlock] = []
  private var timeoutWork: DispatchWorkItem?

  @objc
  static func requiresMainQueueSetup() -> Bool {
    false
  }

  @objc(checkMockLocation:rejecter:)
  func checkMockLocation(
    resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    DispatchQueue.main.async {
      let manager = self.manager ?? CLLocationManager()
      manager.delegate = self
      self.manager = manager

      let status: CLAuthorizationStatus
      if #available(iOS 14.0, *) {
        status = manager.authorizationStatus
      } else {
        status = CLLocationManager.authorizationStatus()
      }
      guard status == .authorizedAlways || status == .authorizedWhenInUse else {
        resolve(["isMock": false, "checked": false, "reason": "no_permission"])
        return
      }

      self.pending.append(resolve)
      if self.pending.count > 1 { return }

      manager.desiredAccuracy = kCLLocationAccuracyBest
      manager.requestLocation()

      let work = DispatchWorkItem { [weak self] in
        self?.finish(["isMock": false, "checked": false, "reason": "timeout"])
      }
      self.timeoutWork = work
      DispatchQueue.main.asyncAfter(deadline: .now() + 15, execute: work)
    }
  }

  func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
    guard let location = locations.last else { return }
    finish([
      "isMock": isSimulated(location),
      "checked": true,
      "latitude": location.coordinate.latitude,
      "longitude": location.coordinate.longitude,
    ])
  }

  private func isSimulated(_ location: CLLocation) -> Bool {
    #if targetEnvironment(simulator)
    // Every location on the iOS Simulator is software-simulated, so the check
    // would always block the app there. Real devices are still checked.
    return false
    #else
    if #available(iOS 15.0, *) {
      return location.sourceInformation?.isSimulatedBySoftware ?? false
    }
    return false
    #endif
  }

  func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
    finish(["isMock": false, "checked": false, "reason": error.localizedDescription])
  }

  private func finish(_ result: [String: Any]) {
    timeoutWork?.cancel()
    timeoutWork = nil
    let callbacks = pending
    pending = []
    callbacks.forEach { $0(result) }
  }
}
