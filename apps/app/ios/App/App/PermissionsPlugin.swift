import AVFoundation
import Capacitor
import CoreBluetooth
import CoreLocation
import CoreMotion
import HealthKit
import Photos
import Speech
import UIKit

/// Los permisos del iPhone, en un solo lugar: cómo está cada uno y cómo pedirlo.
/// «ask» todavía no se pregunta; «granted» y «denied» ya se contestaron; «none» no existe en este aparato.
@objc(PermissionsPlugin)
final class PermissionsPlugin: CAPPlugin, CAPBridgedPlugin, CLLocationManagerDelegate, CBCentralManagerDelegate {
    let identifier = "PermissionsPlugin"
    let jsName = "PhonePermissions"
    let pluginMethods: [CAPPluginMethod] = ["status", "ask", "settings"].map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }

    private let store = HKHealthStore()
    private let steps = CMPedometer()
    private var locator: CLLocationManager?
    private var central: CBCentralManager?
    private var waitingLocation: (() -> Void)?
    private var waitingBluetooth: (() -> Void)?

    @objc func status(_ call: CAPPluginCall) {
        Task { @MainActor in call.resolve(await self.all()) }
    }

    /// Termina cuando la persona contesta. Si ya había contestado, iOS no vuelve a preguntar.
    @objc func ask(_ call: CAPPluginCall) {
        let what = call.getString("what") ?? ""
        Task { @MainActor in
            switch what {
            case "health": await self.askHealth()
            case "camera": _ = await AVCaptureDevice.requestAccess(for: .video)
            case "microphone": _ = await AVCaptureDevice.requestAccess(for: .audio)
            case "photos": _ = await PHPhotoLibrary.requestAuthorization(for: .readWrite)
            case "speech": await withCheckedContinuation { done in SFSpeechRecognizer.requestAuthorization { _ in done.resume() } }
            case "motion": await self.askMotion()
            case "location": await self.askLocation()
            case "bluetooth": await self.askBluetooth()
            default: return call.reject("Ese permiso no existe.")
            }
            call.resolve(await self.all())
        }
    }

    @objc func settings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let url = URL(string: UIApplication.openSettingsURLString) else { return call.resolve() }
            UIApplication.shared.open(url) { _ in call.resolve() }
        }
    }

    // MARK: Estado

    @MainActor private func all() async -> [String: Any] {
        [
            "health": await healthState(),
            "camera": media(.video), "microphone": media(.audio), "photos": photos, "speech": speech, "motion": motion,
            "location": location, "bluetooth": bluetooth,
        ]
    }
    private func media(_ type: AVMediaType) -> String {
        switch AVCaptureDevice.authorizationStatus(for: type) { case .authorized: "granted"; case .notDetermined: "ask"; default: "denied" }
    }
    private var photos: String {
        switch PHPhotoLibrary.authorizationStatus(for: .readWrite) { case .authorized, .limited: "granted"; case .notDetermined: "ask"; default: "denied" }
    }
    private var speech: String {
        switch SFSpeechRecognizer.authorizationStatus() { case .authorized: "granted"; case .notDetermined: "ask"; default: "denied" }
    }
    private var motion: String {
        guard CMPedometer.isStepCountingAvailable() else { return "none" }
        return switch CMPedometer.authorizationStatus() { case .authorized: "granted"; case .notDetermined: "ask"; default: "denied" }
    }
    private var location: String {
        switch CLLocationManager().authorizationStatus { case .authorizedAlways, .authorizedWhenInUse: "granted"; case .notDetermined: "ask"; default: "denied" }
    }
    private var bluetooth: String {
        switch CBCentralManager.authorization { case .allowedAlways: "granted"; case .notDetermined: "ask"; default: "denied" }
    }
    /// Salud nunca dice si dejaron leer: sólo si ya se preguntó.
    private func healthState() async -> String {
        guard HKHealthStore.isHealthDataAvailable() else { return "none" }
        let asked = try? await store.statusForAuthorizationRequest(toShare: written, read: read)
        return asked == .unnecessary ? "granted" : "ask"
    }

    // MARK: Preguntar

    private var read: Set<HKObjectType> {
        var types: Set<HKObjectType> = [.workoutType(), HKSeriesType.workoutRoute()]
        for id: HKQuantityTypeIdentifier in [.stepCount, .activeEnergyBurned, .restingHeartRate, .heartRate, .distanceWalkingRunning, .distanceCycling] { types.insert(HKQuantityType(id)) }
        types.insert(HKCategoryType(.sleepAnalysis))
        return types
    }
    /// Sólo lo que mide VITARUN, y se guarda cuando la persona lo enciende allá.
    private var written: Set<HKSampleType> {
        [.workoutType(), HKSeriesType.workoutRoute(), HKQuantityType(.distanceWalkingRunning), HKQuantityType(.distanceCycling), HKQuantityType(.heartRate)]
    }
    private func askHealth() async {
        guard HKHealthStore.isHealthDataAvailable() else { return }
        try? await store.requestAuthorization(toShare: written, read: read)
    }
    /// Pedir el dato es la única forma de que iOS pregunte.
    private func askMotion() async {
        guard CMPedometer.isStepCountingAvailable() else { return }
        await withCheckedContinuation { done in steps.queryPedometerData(from: Date().addingTimeInterval(-60), to: Date()) { _, _ in done.resume() } }
    }
    @MainActor private func askLocation() async {
        guard location == "ask" else { return }
        await withCheckedContinuation { done in
            waitingLocation = { done.resume() }
            let locator = CLLocationManager()
            self.locator = locator
            locator.delegate = self
            locator.requestWhenInUseAuthorization()
        }
        locator = nil
    }
    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        // iOS avisa también al crearse, antes de que contesten.
        guard manager.authorizationStatus != .notDetermined else { return }
        let done = waitingLocation
        waitingLocation = nil
        done?()
    }
    @MainActor private func askBluetooth() async {
        guard bluetooth == "ask" else { return }
        await withCheckedContinuation { done in
            waitingBluetooth = { done.resume() }
            central = CBCentralManager(delegate: self, queue: .main, options: [CBCentralManagerOptionShowPowerAlertKey: false])
        }
        central = nil
    }
    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        guard CBCentralManager.authorization != .notDetermined || central.state == .unsupported else { return }
        let done = waitingBluetooth
        waitingBluetooth = nil
        done?()
    }
}
