import Capacitor
import CoreLocation
import HealthKit
import UIKit

/// Puente de VITARUN: registrar, sensores y Salud.
@objc(RunPlugin)
final class RunPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "RunPlugin"
    let jsName = "VitaRun"
    let pluginMethods: [CAPPluginMethod] = ["status", "ask", "prepare", "cool", "start", "press", "state", "trace", "track", "clear", "voice", "share", "sensors", "healthAsk", "healthSave", "healthList", "healthRead", "healthDelete", "watch", "watchRuns", "watchDone"].map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }
    private var recorder: RunRecorder { .shared }

    override func load() {
        DispatchQueue.main.async {
            self.recorder.listener = { [weak self] name, data in self?.notifyListeners(name, data: data) }
        }
        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(sensorsChanged), name: RunSensors.changed, object: nil)
        center.addObserver(self, selector: #selector(runsArrived), name: WatchInbox.runs, object: nil)
    }
    @objc private func sensorsChanged() { if hasListeners("sensors") { notifyListeners("sensors", data: RunSensors.shared.state) } }
    @objc private func runsArrived() { notifyListeners("watchRun", data: [:]) }

    private func main(_ work: @escaping () -> Void) { DispatchQueue.main.async(execute: work) }

    @objc func status(_ call: CAPPluginCall) { main { call.resolve(self.recorder.permission.merging(["busy": self.recorder.busy]) { $1 }) } }
    @objc func ask(_ call: CAPPluginCall) {
        let what = call.getString("what") ?? "location"
        main { if what == "motion" { self.recorder.askMotion { call.resolve(self.recorder.permission) } } else { self.recorder.askLocation(); call.resolve(self.recorder.permission) } }
    }
    @objc func prepare(_ call: CAPPluginCall) { main { self.recorder.prepare(); call.resolve() } }
    @objc func cool(_ call: CAPPluginCall) { main { self.recorder.cool(); call.resolve() } }

    @objc func start(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), let owner = call.getString("owner"), let config = call.getString("config") else { return call.reject("Faltan datos.") }
        let meta = call.getString("meta") ?? "{}", at = call.getDouble("at") ?? Date().timeIntervalSince1970 * 1000
        main {
            if let held = self.recorder.head, held.owner != owner { self.recorder.put() }
            if WatchInbox.shared.recording { return call.resolve(["problem": "watch"]) }
            if let problem = self.recorder.start(.init(id: id, at: at, owner: owner, config: config, meta: meta)) { call.resolve(["problem": problem]) } else { call.resolve(["view": RunEngine.json(self.recorder.view)]) }
        }
    }
    @objc func press(_ call: CAPPluginCall) { let action = call.getString("action") ?? ""; main { self.recorder.press(action); call.resolve(["view": RunEngine.json(self.recorder.view)]) } }

    /// Lo que está en curso o quedó sin guardar de esta cuenta.
    @objc func state(_ call: CAPPluginCall) {
        let owner = call.getString("owner") ?? ""
        main {
            if let held = self.recorder.head, held.owner != owner { self.recorder.put() }
            guard !owner.isEmpty, self.recorder.restore(owner: owner), let head = self.recorder.head else { return call.resolve([:]) }
            call.resolve(["id": head.id, "at": head.at, "config": head.config, "meta": head.meta, "view": RunEngine.json(self.recorder.view), "interrupted": self.recorder.interrupted, "simulated": self.recorder.simulated, "voice": self.recorder.voice])
        }
    }
    @objc func trace(_ call: CAPPluginCall) { main { call.resolve(["lines": self.recorder.trace]) } }
    @objc func track(_ call: CAPPluginCall) { main { if let track = self.recorder.track { call.resolve(["track": track, "simulated": self.recorder.simulated]) } else { call.reject("No hay actividad.") } } }
    @objc func clear(_ call: CAPPluginCall) { let id = call.getString("id"); main { if self.recorder.head?.id == id { self.recorder.clear() }; call.resolve() } }
    @objc func voice(_ call: CAPPluginCall) { let on = call.getBool("on") ?? true; main { self.recorder.voice = on; call.resolve() } }

    /// Empieza a mandar la posición a VITA LIVE, o deja de hacerlo si no viene dirección.
    @objc func share(_ call: CAPPluginCall) {
        let url = call.getString("url").flatMap(URL.init), key = call.getString("key")
        main { self.recorder.share(url?.scheme == "https" || url?.host == "localhost" ? url.flatMap { url in key.map { .init(url: url, key: $0) } } : nil); call.resolve() }
    }

    @objc func sensors(_ call: CAPPluginCall) {
        let action = call.getString("action") ?? "", id = call.getString("id") ?? "", wheel = call.getDouble("wheel")
        main {
            let sensors = RunSensors.shared
            if let wheel { UserDefaults.standard.set(wheel, forKey: "vitamate.run.wheel") }
            switch action { case "scan": sensors.scan(); case "stop": sensors.endScan(); case "save": sensors.save(id); case "forget": sensors.forget(id); default: break }
            call.resolve(sensors.state)
        }
    }

    // MARK: Salud

    private let health = RunHealth()
    @objc func healthAsk(_ call: CAPPluginCall) { let write = call.getBool("write") ?? false; Task { call.resolve(["ok": await health.ask(write: write)]) } }
    @objc func healthSave(_ call: CAPPluginCall) {
        guard let text = call.getString("data"), let data = try? JSONDecoder().decode(RunHealth.Outgoing.self, from: Data(text.utf8)) else { return call.reject("Faltan datos.") }
        Task { do { call.resolve(["id": try await health.save(data)]) } catch { call.reject("No pudimos guardar en Salud.") } }
    }
    @objc func healthList(_ call: CAPPluginCall) { let days = call.getInt("days") ?? 90; Task { call.resolve(["items": await health.list(days: days)]) } }
    @objc func healthRead(_ call: CAPPluginCall) { guard let id = call.getString("id").flatMap(UUID.init) else { return call.reject("Falta el entrenamiento.") }; Task { if let text = await health.read(id) { call.resolve(["data": text]) } else { call.reject("Ya no está en Salud.") } } }
    @objc func healthDelete(_ call: CAPPluginCall) { guard let id = call.getString("id").flatMap(UUID.init) else { return call.resolve() }; Task { await health.delete(id); call.resolve() } }

    // MARK: Reloj

    @objc func watch(_ call: CAPPluginCall) {
        let action = call.getString("action") ?? ""
        main {
            if action == "sensor" { self.health.openWatch() }
            call.resolve(WatchInbox.shared.runState)
        }
    }
    @objc func watchRuns(_ call: CAPPluginCall) { call.resolve(["items": WatchInbox.shared.waitingRuns]) }
    @objc func watchDone(_ call: CAPPluginCall) { WatchInbox.shared.forgetRun(call.getString("id") ?? ""); call.resolve() }
}

/// Entrenamientos y recorridos en Salud. Escribe lo que se midió; las calorías estimadas no se escriben.
final class RunHealth {
    struct Outgoing: Decodable {
        struct Pause: Decodable { var from, to: Double; var auto: Bool }
        struct Spot: Decodable { var t, lat, lon: Double; var acc, alt, spd, dir: Double? }
        struct Beat: Decodable { var t, v: Double }
        var id: String
        var at: Double
        var seconds, meters: Double
        var activity: String
        var indoor: Bool
        /// La distancia la escribió la persona: no es una medición y no se guarda.
        var typed: Bool
        var pauses: [Pause]
        var laps: [Double]
        var spots: [Spot]
        /// Pulso de una banda Bluetooth. El del reloj ya está en Salud.
        var beats: [Beat]
    }
    private let store = HKHealthStore()
    private static let types: [(String, HKWorkoutActivityType)] = [("running", .running), ("walking", .walking), ("hiking", .hiking), ("cycling", .cycling)]
    private let foot = HKQuantityType.quantityType(forIdentifier: .distanceWalkingRunning)!, wheels = HKQuantityType.quantityType(forIdentifier: .distanceCycling)!, heart = HKQuantityType.quantityType(forIdentifier: .heartRate)!

    func ask(write: Bool) async -> Bool {
        guard HKHealthStore.isHealthDataAvailable() else { return false }
        let read: Set<HKObjectType> = [.workoutType(), HKSeriesType.workoutRoute(), foot, wheels, heart]
        let share: Set<HKSampleType> = write ? [.workoutType(), HKSeriesType.workoutRoute(), foot, wheels, heart] : []
        do { try await store.requestAuthorization(toShare: share, read: read) } catch { return false }
        return !write || store.authorizationStatus(for: .workoutType()) == .sharingAuthorized
    }

    /// Guardar dos veces la misma actividad devuelve la que ya estaba.
    func save(_ run: Outgoing) async throws -> String {
        let known = HKQuery.predicateForObjects(withMetadataKey: HKMetadataKeyExternalUUID, allowedValues: [run.id])
        if let old = await samples(.workoutType(), known, limit: 1).first { return old.uuid.uuidString.lowercased() }
        let start = Date(timeIntervalSince1970: run.at / 1000), end = start.addingTimeInterval(max(1, run.seconds))
        let setup = HKWorkoutConfiguration()
        setup.activityType = Self.types.first { $0.0 == run.activity }?.1 ?? (run.activity == "spinning" ? .cycling : .other)
        setup.locationType = run.indoor ? .indoor : .outdoor
        let builder = HKWorkoutBuilder(healthStore: store, configuration: setup, device: .local())
        try await builder.beginCollection(at: start)
        var items: [HKSample] = []
        let type = setup.activityType == .cycling ? wheels : foot
        if run.meters > 0, !run.typed, store.authorizationStatus(for: type) == .sharingAuthorized { items.append(HKQuantitySample(type: type, quantity: HKQuantity(unit: .meter(), doubleValue: run.meters), start: start, end: end)) }
        if store.authorizationStatus(for: heart) == .sharingAuthorized {
            let unit = HKUnit.count().unitDivided(by: .minute())
            items += run.beats.filter { $0.t >= 0 && $0.t <= run.seconds }.map { let at = start.addingTimeInterval($0.t); return HKQuantitySample(type: heart, quantity: HKQuantity(unit: unit, doubleValue: $0.v), start: at, end: at) }
        }
        if !items.isEmpty { try await builder.addSamples(items) }
        var events = run.pauses.filter { $0.to > $0.from && $0.to < run.seconds }.flatMap { pause in [
            HKWorkoutEvent(type: .pause, dateInterval: DateInterval(start: start.addingTimeInterval(pause.from), duration: 0), metadata: nil),
            HKWorkoutEvent(type: .resume, dateInterval: DateInterval(start: start.addingTimeInterval(pause.to), duration: 0), metadata: nil)] }
        events += run.laps.filter { $0 > 0 && $0 < run.seconds }.map { HKWorkoutEvent(type: .lap, dateInterval: DateInterval(start: start.addingTimeInterval($0), duration: 0), metadata: nil) }
        if !events.isEmpty { try? await builder.addWorkoutEvents(events.sorted { $0.dateInterval.start < $1.dateInterval.start }) }
        try await builder.addMetadata([HKMetadataKeyExternalUUID: run.id, HKMetadataKeyIndoorWorkout: run.indoor])
        try await builder.endCollection(at: end)
        guard let workout = try await builder.finishWorkout() else { throw CocoaError(.fileWriteUnknown) }
        if !run.spots.isEmpty, store.authorizationStatus(for: HKSeriesType.workoutRoute()) == .sharingAuthorized {
            let route = HKWorkoutRouteBuilder(healthStore: store, device: .local())
            let places = run.spots.map { CLLocation(coordinate: .init(latitude: $0.lat, longitude: $0.lon), altitude: $0.alt ?? 0, horizontalAccuracy: $0.acc ?? 10, verticalAccuracy: $0.alt == nil ? -1 : 10, course: $0.dir ?? -1, speed: $0.spd ?? -1, timestamp: start.addingTimeInterval($0.t)) }
            for from in stride(from: 0, to: places.count, by: 500) { try? await route.insertRouteData(Array(places[from..<min(places.count, from + 500)])) }
            _ = try? await route.finishRoute(with: workout, metadata: nil)
        }
        return workout.uuid.uuidString.lowercased()
    }

    /// Sólo se puede borrar lo que VITAMATE guardó; iOS rechaza lo demás.
    func delete(_ id: UUID) async { if let workout = await samples(.workoutType(), HKQuery.predicateForObject(with: id), limit: 1).first { try? await store.delete(workout) } }

    private func samples(_ type: HKSampleType, _ predicate: NSPredicate?, limit: Int = HKObjectQueryNoLimit) async -> [HKSample] {
        await withCheckedContinuation { done in store.execute(HKSampleQuery(sampleType: type, predicate: predicate, limit: limit, sortDescriptors: [NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: true)]) { _, found, _ in done.resume(returning: found ?? []) }) }
    }

    func list(days: Int) async -> [[String: Any]] {
        let since = HKQuery.predicateForSamples(withStart: Date().addingTimeInterval(-Double(days) * 86_400), end: nil), mine = Bundle.main.bundleIdentifier ?? ""
        return await samples(.workoutType(), since).compactMap { item in
            guard let workout = item as? HKWorkout, let type = Self.types.first(where: { $0.1 == workout.workoutActivityType })?.0, workout.duration >= 60 else { return nil }
            // Lo que VITAMATE guardó en Salud ya está aquí.
            guard !workout.sourceRevision.source.bundleIdentifier.hasPrefix(mine) else { return nil }
            return ["id": workout.uuid.uuidString.lowercased(), "at": workout.startDate.timeIntervalSince1970 * 1000, "elapsed": workout.endDate.timeIntervalSince(workout.startDate), "active": workout.duration, "type": type, "indoor": workout.metadata?[HKMetadataKeyIndoorWorkout] as? Bool ?? false, "meters": workout.totalDistance?.doubleValue(for: .meter()) ?? 0, "source": workout.sourceRevision.source.name]
        }
    }

    func read(_ id: UUID) async -> String? {
        guard let workout = await samples(.workoutType(), HKQuery.predicateForObject(with: id), limit: 1).first as? HKWorkout else { return nil }
        let start = workout.startDate
        var rows: [[String: Any]] = []
        for case let route as HKWorkoutRoute in await samples(HKSeriesType.workoutRoute(), HKQuery.predicateForObjects(from: workout)) {
            for place in await places(route) {
                var row: [String: Any] = ["t": place.timestamp.timeIntervalSince(start), "lat": place.coordinate.latitude, "lon": place.coordinate.longitude, "acc": max(0, place.horizontalAccuracy)]
                if place.verticalAccuracy > 0 { row["alt"] = place.altitude }
                if place.speed >= 0 { row["spd"] = place.speed }
                if place.course >= 0 { row["dir"] = place.course }
                rows.append(row)
            }
        }
        let unit = HKUnit.count().unitDivided(by: .minute())
        let beats = await samples(heart, HKQuery.predicateForSamples(withStart: start, end: workout.endDate)).compactMap { $0 as? HKQuantitySample }.map { [$0.startDate.timeIntervalSince(start), $0.quantity.doubleValue(for: unit)] }
        var pauses: [[String: Any]] = [], open: Double?, laps: [Double] = []
        for event in (workout.workoutEvents ?? []).sorted(by: { $0.dateInterval.start < $1.dateInterval.start }) {
            let t = event.dateInterval.start.timeIntervalSince(start)
            switch event.type {
            case .pause, .motionPaused: if open == nil { open = t }
            case .resume, .motionResumed: if let from = open { pauses.append(["from": from, "to": t, "auto": event.type == .motionResumed]); open = nil }
            case .lap: laps.append(t)
            default: break
            }
        }
        return RunEngine.json(["samples": rows, "beats": beats, "pauses": pauses, "laps": laps, "end": workout.endDate.timeIntervalSince(start)] as [String: Any])
    }
    private func places(_ route: HKWorkoutRoute) async -> [CLLocation] {
        await withCheckedContinuation { done in
            var all: [CLLocation] = []
            store.execute(HKWorkoutRouteQuery(route: route) { _, part, finished, error in all += part ?? []; if finished || error != nil { done.resume(returning: all) } })
        }
    }

    /// Abre VITAMATE en el reloj para que mida el pulso de la actividad que lleva el iPhone.
    func openWatch() {
        guard HKHealthStore.isHealthDataAvailable() else { return }
        let setup = HKWorkoutConfiguration()
        setup.activityType = .running
        setup.locationType = .outdoor
        store.startWatchApp(with: setup) { _, _ in }
    }
}
