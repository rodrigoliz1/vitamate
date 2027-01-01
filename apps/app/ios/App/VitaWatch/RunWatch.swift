#if os(watchOS)
import CoreLocation
import HealthKit
import SwiftUI
import WatchConnectivity
import WatchKit

/// La actividad que lleva el iPhone, como la cuenta `RunRecorder.glance`.
struct PhoneRun: Decodable, Equatable {
    var id, sport, phase: String
    var active, meters, pace, average: Double
    var miles, byPace: Bool
    var at = Date()
    private enum CodingKeys: String, CodingKey { case id, sport, phase, active, meters, pace, average, miles, byPace }
    var paused: Bool { phase != "running" }
}

enum RunSport: String, CaseIterable, Identifiable {
    case run, trail, walk, hike, ride, treadmill, indoorRide = "indoor_ride"
    var id: String { rawValue }
    var type: HKWorkoutActivityType { switch self { case .run, .trail, .treadmill: .running; case .walk: .walking; case .hike: .hiking; case .ride, .indoorRide: .cycling } }
    var indoor: Bool { self == .treadmill || self == .indoorRide }
    var byPace: Bool { self != .ride && self != .indoorRide }
    var icon: String { switch self { case .run: "figure.run"; case .trail, .hike: "figure.hiking"; case .walk: "figure.walk"; case .ride: "figure.outdoor.cycle"; case .treadmill: "figure.run.treadmill"; case .indoorRide: "figure.indoor.cycle" } }
    var names: (String, String) { switch self { case .run: ("Correr", "Run"); case .trail: ("Trail", "Trail run"); case .walk: ("Caminar", "Walk"); case .hike: ("Senderismo", "Hike"); case .ride: ("Bicicleta", "Ride"); case .treadmill: ("Caminadora", "Treadmill"); case .indoorRide: ("Bicicleta fija", "Indoor bike") } }
}

/// Graba una actividad con el reloj solo, o mide el pulso de la que lleva el iPhone. Nunca las dos cosas.
///
/// Con el reloj solo, la distancia, el pulso y la energía son los de Salud, y la actividad se guarda ahí con su recorrido.
/// El recorrido y el pulso pasan después al iPhone, que calcula lo demás.
@MainActor
final class RunWatch: NSObject, ObservableObject {
    static let shared = RunWatch()
    enum Mode { case idle, own, helper }
    struct Result { var seconds, meters: Double; var heart: Double?; var sport: RunSport }

    @Published private(set) var mode = Mode.idle
    @Published private(set) var sport = RunSport.run
    @Published private(set) var paused = false
    @Published private(set) var meters = 0.0
    @Published private(set) var heart: Double?
    @Published private(set) var pace: Double?
    @Published private(set) var laps: [Double] = []
    @Published private(set) var saving = false
    @Published var result: Result?
    @Published var problem: String?
    @Published private(set) var phone: PhoneRun?

    private let store = HKHealthStore()
    private var session: HKWorkoutSession?
    private(set) var builder: HKLiveWorkoutBuilder?
    private var route: HKWorkoutRouteBuilder?
    private let places = CLLocationManager()
    private var id = ""
    private var began = Date()
    private var samples: [[String: Any]] = []
    private var beats: [[Double]] = []
    private var pauses: [[String: Any]] = []
    private var pausedAt: Double?
    private var window: [(at: Date, meters: Double)] = []
    private var marked = 0
    private var file: FileHandle?

    override private init() { super.init(); places.delegate = self; places.activityType = .fitness; places.desiredAccuracy = kCLLocationAccuracyBest }

    // MARK: Empezar

    private func allow() async -> Bool {
        guard HKHealthStore.isHealthDataAvailable() else { return false }
        let numbers: [HKQuantityTypeIdentifier] = [.heartRate, .activeEnergyBurned, .distanceWalkingRunning, .distanceCycling]
        let kinds = Set(numbers.map { HKQuantityType($0) })
        try? await store.requestAuthorization(toShare: Set(kinds as Set<HKSampleType>).union([HKWorkoutType.workoutType(), HKSeriesType.workoutRoute()]), read: Set(kinds as Set<HKObjectType>))
        return store.authorizationStatus(for: .workoutType()) == .sharingAuthorized
    }

    func start(_ sport: RunSport) async {
        guard mode == .idle else { return }
        // El iPhone ya lleva una: se mide el pulso para ésa y no se abre otra.
        if let phone, Date().timeIntervalSince(phone.at) < 120 { await help(); return }
        mode = .own
        self.sport = sport
        if !sport.indoor, places.authorizationStatus == .notDetermined { places.requestWhenInUseAuthorization() }
        guard await allow() else { mode = .idle; problem = "health"; return }
        guard open(type: sport.type, indoor: sport.indoor) else { mode = .idle; problem = "start"; return }
        id = UUID().uuidString.lowercased()
        samples = []; beats = []; pauses = []; laps = []; pausedAt = nil; meters = 0; heart = nil; pace = nil; window = []; marked = 0; paused = false
        began = Date()
        session?.startActivity(with: began)
        try? await builder?.beginCollection(at: began)
        try? await builder?.addMetadata([HKMetadataKeyExternalUUID: id, HKMetadataKeyIndoorWorkout: sport.indoor])
        save(["id": id, "at": began.timeIntervalSince1970 * 1000, "sport": sport.rawValue], fresh: true)
        locate()
        Tap.start.play()
        tell(["kind": "run-recording", "on": true])
    }

    private func locate() {
        guard !sport.indoor else { return }
        route = HKWorkoutRouteBuilder(healthStore: store, device: .local())
        places.allowsBackgroundLocationUpdates = true
        places.startUpdatingLocation()
    }

    private func open(type: HKWorkoutActivityType, indoor: Bool) -> Bool {
        let setup = HKWorkoutConfiguration()
        setup.activityType = type
        setup.locationType = indoor ? .indoor : .outdoor
        guard let session = try? HKWorkoutSession(healthStore: store, configuration: setup) else { return false }
        attach(session, setup)
        return true
    }
    private func attach(_ session: HKWorkoutSession, _ setup: HKWorkoutConfiguration) {
        let builder = session.associatedWorkoutBuilder()
        session.delegate = self
        builder.delegate = self
        builder.dataSource = HKLiveWorkoutDataSource(healthStore: store, workoutConfiguration: setup)
        self.session = session
        self.builder = builder
    }

    /// Sólo pulso, para la actividad del iPhone. Al final no se guarda nada: la guarda él.
    func help() async {
        guard mode == .idle, await allow() else { return }
        let sport = phone.flatMap { RunSport(rawValue: $0.sport) } ?? .run
        guard open(type: sport.type, indoor: sport.indoor) else { return }
        mode = .helper
        let now = Date()
        session?.startActivity(with: now)
        try? await builder?.beginCollection(at: now)
        Tap.start.play()
    }

    /// El sistema volvió a abrir la app a media actividad.
    func recover() async {
        guard mode == .idle, let old = try? await store.recoverActiveWorkoutSession() else { return }
        attach(old, old.workoutConfiguration)
        let lines = (try? String(contentsOf: Self.draft, encoding: .utf8))?.split(separator: "\n").compactMap { try? JSONSerialization.jsonObject(with: Data($0.utf8)) as? [String: Any] } ?? []
        guard let head = lines.first, let known = head["id"] as? String, let at = head["at"] as? Double else { mode = .helper; return }
        mode = .own
        id = known; began = Date(timeIntervalSince1970: at / 1000); sport = RunSport(rawValue: head["sport"] as? String ?? "") ?? .run
        for line in lines.dropFirst() {
            if line["lat"] != nil { samples.append(line) } else if let beat = line["beat"] as? [Double] { beats.append(beat) } else if let lap = line["lap"] as? Double { laps.append(lap) } else if line["from"] != nil { pauses.append(line) }
        }
        file = try? FileHandle(forWritingTo: Self.draft)
        _ = try? file?.seekToEnd()
        paused = old.state == .paused
        if paused { pausedAt = Date().timeIntervalSince(began) }
        locate()
    }

    // MARK: Controles

    func toggle() {
        if mode == .helper { press(phone?.paused == true ? "resume" : "pause"); return }
        if paused { session?.resume() } else { session?.pause() }
    }
    func lap() {
        if mode == .helper { press("lap"); return }
        guard !paused else { return }
        let t = Date().timeIntervalSince(began)
        laps.append(t); save(["lap": t])
        Tap.turn.play()
    }
    private func press(_ action: String, sure: Bool = false) { tell(["kind": "run-press", "action": action, "sure": sure]); Tap.turn.play() }

    func finish() async {
        if mode == .helper { press("end", sure: true); await close(); return }
        guard mode == .own, !saving, let session, let builder else { return }
        saving = true
        let end = Date(), total = end.timeIntervalSince(began)
        if let from = pausedAt { pauses.append(["from": from, "to": total, "auto": false]); pausedAt = nil }
        places.stopUpdatingLocation()
        places.allowsBackgroundLocationUpdates = false
        session.end()
        let energy = builder.statistics(for: HKQuantityType(.activeEnergyBurned))?.sumQuantity()?.doubleValue(for: .kilocalorie())
        let average = builder.statistics(for: HKQuantityType(.heartRate))?.averageQuantity()?.doubleValue(for: Self.perMinute)
        let active = builder.elapsedTime
        try? await builder.endCollection(at: end)
        let workout = try? await builder.finishWorkout()
        if let workout, !samples.isEmpty { _ = try? await route?.finishRoute(with: workout, metadata: nil) }
        var data: [String: Any] = ["id": id, "at": began.timeIntervalSince1970 * 1000, "sport": sport.rawValue, "end": total, "active": active, "meters": meters, "samples": samples, "beats": beats, "pauses": pauses, "laps": laps]
        if let energy { data["kcal"] = energy }
        if let workout { data["healthId"] = workout.uuid.uuidString.lowercased() }
        if let owner = WatchState.load().day?.owner { data["owner"] = owner }
        send(data)
        result = Result(seconds: active, meters: meters, heart: average, sport: sport)
        tell(["kind": "run-recording", "on": false])
        try? file?.close(); file = nil
        try? FileManager.default.removeItem(at: Self.draft)
        reset()
        Tap.done.play()
    }
    /// Termina sin guardar nada, ni aquí ni en Salud.
    func discard() async {
        places.stopUpdatingLocation(); places.allowsBackgroundLocationUpdates = false
        session?.end(); builder?.discardWorkout()
        try? file?.close(); file = nil
        try? FileManager.default.removeItem(at: Self.draft)
        if mode == .own { tell(["kind": "run-recording", "on": false]) }
        reset()
    }
    private func close() async { session?.end(); builder?.discardWorkout(); reset() }
    private func reset() { session = nil; builder = nil; route = nil; mode = .idle; saving = false; paused = false; heart = nil }

    /// Lo que cuenta el iPhone de su actividad. Sin ella, el reloj deja de medir.
    func take(phone text: String?) {
        let next = text.flatMap { $0.isEmpty ? nil : try? JSONDecoder().decode(PhoneRun.self, from: Data($0.utf8)) }
        let before = phone
        phone = next
        if mode == .helper, next == nil, before != nil { Task { await close(); Tap.done.play() } }
        if mode == .helper, let next, let before, next.phase != before.phase { Tap.turn.play() }
    }

    // MARK: Archivo y envío

    private static let perMinute = HKUnit.count().unitDivided(by: .minute())
    private static let folder = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
    private static let draft = folder.appendingPathComponent("vitarun.jsonl")

    private func save(_ line: [String: Any], fresh: Bool = false) {
        guard let data = try? JSONSerialization.data(withJSONObject: line) else { return }
        if fresh { FileManager.default.createFile(atPath: Self.draft.path, contents: nil, attributes: [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication]); file = try? FileHandle(forWritingTo: Self.draft) }
        try? file?.write(contentsOf: data + Data("\n".utf8))
    }
    /// El sistema lo entrega aunque el iPhone esté lejos o la app cerrada.
    private func send(_ data: [String: Any]) {
        let name = Self.folder.appendingPathComponent("corrida-\(id).json")
        guard let bytes = try? JSONSerialization.data(withJSONObject: data), (try? bytes.write(to: name, options: .completeFileProtectionUntilFirstUserAuthentication)) != nil else { return }
        Self.deliver()
    }
    /// Lo que siga aquí no ha llegado: se vuelve a mandar. El iPhone reconoce el `id`.
    static func deliver() {
        guard WCSession.default.activationState == .activated else { return }
        let going = Set(WCSession.default.outstandingFileTransfers.compactMap { $0.file.metadata?["run"] as? String })
        for name in (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? [] where name.lastPathComponent.hasPrefix("corrida-") {
            let id = String(name.deletingPathExtension().lastPathComponent.dropFirst(8))
            if !going.contains(id) { WCSession.default.transferFile(name, metadata: ["run": id]) }
        }
    }
    private func tell(_ message: [String: Any]) {
        guard WCSession.default.activationState == .activated, WCSession.default.isReachable else { return }
        WCSession.default.sendMessage(message, replyHandler: { reply in Task { @MainActor in if let run = reply["run"] as? String { RunWatch.shared.take(phone: run) } } }, errorHandler: { _ in })
    }

    fileprivate func measured(_ type: HKQuantityType, _ stats: HKStatistics) {
        if type == HKQuantityType(.heartRate), let value = stats.mostRecentQuantity()?.doubleValue(for: Self.perMinute) {
            heart = value
            let at = stats.mostRecentQuantityDateInterval()?.end ?? Date()
            if mode == .helper { tell(["kind": "run-beat", "hr": value]) } else {
                let beat = [(at.timeIntervalSince(began) * 10).rounded() / 10, value.rounded()]
                beats.append(beat); save(["beat": beat])
                if beats.count % 6 == 0 { tell(["kind": "run-recording", "on": true]) }
            }
        }
        if mode == .own, type == HKQuantityType(.distanceWalkingRunning) || type == HKQuantityType(.distanceCycling), let value = stats.sumQuantity()?.doubleValue(for: .meter()) {
            meters = value
            window.append((Date(), value)); window.removeAll { Date().timeIntervalSince($0.at) > 30 }
            if let first = window.first, value - first.meters > 10 { pace = Date().timeIntervalSince(first.at) / (value - first.meters) * 1000 } else { pace = nil }
            if Int(value / 1000) > marked { marked = Int(value / 1000); Tap.turn.play() }
        }
    }
}

extension RunWatch: HKWorkoutSessionDelegate, HKLiveWorkoutBuilderDelegate, CLLocationManagerDelegate {
    nonisolated func workoutSession(_ session: HKWorkoutSession, didChangeTo state: HKWorkoutSessionState, from: HKWorkoutSessionState, date: Date) {
        Task { @MainActor in
            guard self.mode == .own else { return }
            let t = date.timeIntervalSince(self.began)
            if state == .paused, !self.paused { self.paused = true; self.pausedAt = t; self.pace = nil; self.window = []; Tap.down.play() }
            if state == .running, self.paused { self.paused = false; if let from = self.pausedAt { let pause: [String: Any] = ["from": from, "to": t, "auto": false]; self.pauses.append(pause); self.save(pause) }; self.pausedAt = nil; Tap.up.play() }
        }
    }
    nonisolated func workoutSession(_ session: HKWorkoutSession, didFailWithError error: Error) { Task { @MainActor in if self.mode == .helper { self.reset() } } }
    nonisolated func workoutBuilderDidCollectEvent(_ builder: HKLiveWorkoutBuilder) {}
    nonisolated func workoutBuilder(_ builder: HKLiveWorkoutBuilder, didCollectDataOf types: Set<HKSampleType>) {
        for case let type as HKQuantityType in types { if let stats = builder.statistics(for: type) { Task { @MainActor in self.measured(type, stats) } } }
    }
    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        Task { @MainActor in
            guard self.mode == .own, !self.saving else { return }
            let good = locations.filter { $0.horizontalAccuracy >= 0 && $0.horizontalAccuracy <= 50 && $0.timestamp >= self.began }
            for place in good {
                var line: [String: Any] = ["t": (place.timestamp.timeIntervalSince(self.began) * 100).rounded() / 100, "lat": (place.coordinate.latitude * 1e6).rounded() / 1e6, "lon": (place.coordinate.longitude * 1e6).rounded() / 1e6, "acc": place.horizontalAccuracy.rounded()]
                if place.verticalAccuracy > 0, place.verticalAccuracy <= 30 { line["alt"] = (place.altitude * 10).rounded() / 10 }
                if place.speed >= 0 { line["spd"] = (place.speed * 100).rounded() / 100 }
                if place.course >= 0 { line["dir"] = place.course.rounded() }
                self.samples.append(line); self.save(line)
            }
            if !good.isEmpty, !self.paused { try? await self.route?.insertRouteData(good) }
        }
    }
    nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {}
    nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) { Task { @MainActor in if self.mode == .own, !self.sport.indoor { self.places.startUpdatingLocation() } } }
}

final class WatchDelegate: NSObject, WKApplicationDelegate {
    /// El iPhone pidió el pulso de su actividad.
    func handle(_ workoutConfiguration: HKWorkoutConfiguration) { Task { @MainActor in await RunWatch.shared.help() } }
    func handleActiveWorkoutRecovery() { Task { @MainActor in await RunWatch.shared.recover() } }
}
#endif
