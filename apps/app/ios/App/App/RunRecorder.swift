import ActivityKit
import AudioToolbox
import AVFoundation
import CallKit
import CoreLocation
import CoreMotion
import JavaScriptCore
import UIKit

/// La lógica de VITARUN (packages/domain/src/run) cargada en JavaScriptCore: la misma que usa la web y que tiene pruebas.
/// Corre dentro de la app y no en la página, que iOS detiene al bloquear la pantalla.
final class RunEngine {
    private let context: JSContext
    private let object: JSValue

    init?(source: URL? = Bundle.main.url(forResource: "run-engine", withExtension: "js", subdirectory: "public")) {
        guard let source, let text = try? String(contentsOf: source, encoding: .utf8), let context = JSContext() else { return nil }
        context.exceptionHandler = { _, error in print("VITARUN:", error?.toString() ?? "error") }
        context.evaluateScript(text)
        guard let object = context.objectForKeyedSubscript("VitaRun"), object.isObject else { return nil }
        self.context = context
        self.object = object
    }

    func call(_ name: String, _ arguments: Any...) -> String? {
        let value = object.invokeMethod(name, withArguments: arguments)
        return value?.isString == true ? value?.toString() : nil
    }
    static func json(_ value: Any) -> String { (try? JSONSerialization.data(withJSONObject: value)).map { String(decoding: $0, as: UTF8.self) } ?? "{}" }
    static func read(_ text: String?) -> [String: Any] { text.flatMap { try? JSONSerialization.jsonObject(with: Data($0.utf8)) as? [String: Any] } ?? [:] }
}

/// Registra una actividad: ubicación, sensores, voz, pantalla bloqueada y archivo. Todo ocurre en el hilo principal.
///
/// Cada lectura y cada botón se escriben en un archivo al momento. Si la app se cierra, se vuelven a pasar por el motor
/// y la actividad queda igual que estaba. El GPS sólo está encendido al preparar o registrar.
final class RunRecorder: NSObject, CLLocationManagerDelegate {
    static let shared = RunRecorder()

    struct Head: Codable {
        var id: String
        /// Milisegundos desde 1970.
        var at: Double
        var owner: String
        var config: String
        /// Lo que la app quiera guardar junto: nombre, equipo, plan. Aquí no se interpreta.
        var meta: String
    }

    private(set) var head: Head?
    private(set) var view: [String: Any] = [:]
    /// Se cerró la app a media actividad y falta decidir si sigue.
    private(set) var interrupted = false
    private(set) var simulated = false
    /// Hacia la página. Sólo se usa con la app a la vista.
    var listener: ((String, [String: Any]) -> Void)?

    private let manager = CLLocationManager()
    private let sensors = RunSensors.shared
    private let steps = CMPedometer()
    private let altimeter = CMAltimeter()
    private var engine: RunEngine?
    private var file: FileHandle?
    private var timer: DispatchSourceTimer?
    private var config: [String: Any] = [:]
    private var warm = false
    private var cooling: DispatchWorkItem?
    private var lastT = 0.0
    private var synced = Date.distantPast
    private var drawn = Date.distantPast
    private var drawnPhase = ""
    private var relative: (at: Date, value: Double)?
    private var base: Double?
    private var walked: (at: Date, meters: Double, cadence: Double?)?
    private var odo = 0.0
    private var odoBase = 0.0
    private var spot: CLLocation?
    private let speaker = RunSpeaker()
    private let calls = CXCallObserver()

    var voice = true
    var busy: Bool { head != nil && phase != "done" && !interrupted }
    var phase: String { view["phase"] as? String ?? "" }
    private var outdoor: Bool { config["outdoor"] as? Bool ?? true }
    private var english: Bool { config["lang"] as? String == "en" }

    private override init() {
        super.init()
        manager.delegate = self
        manager.activityType = .fitness
        manager.desiredAccuracy = kCLLocationAccuracyBest
        manager.pausesLocationUpdatesAutomatically = false
        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(left), name: UIApplication.didEnterBackgroundNotification, object: nil)
        center.addObserver(self, selector: #selector(back), name: UIApplication.willEnterForegroundNotification, object: nil)
        if #available(iOS 17.0, *) { RunRemote.handler = { [weak self] action in await MainActor.run { self?.press(action) } } }
    }

    // MARK: Permisos y señal

    var permission: [String: Any] {
        let status: String = switch manager.authorizationStatus { case .authorizedAlways, .authorizedWhenInUse: "granted"; case .denied, .restricted: "denied"; default: "ask" }
        let motion: String = switch CMPedometer.authorizationStatus() { case .authorized: "granted"; case .denied, .restricted: "denied"; default: "ask" }
        return ["location": status, "precise": manager.accuracyAuthorization == .fullAccuracy, "services": true, "motion": CMPedometer.isStepCountingAvailable() ? motion : "none"]
    }
    func askLocation() {
        if manager.authorizationStatus == .notDetermined { manager.requestWhenInUseAuthorization() }
        else if manager.accuracyAuthorization == .reducedAccuracy { manager.requestTemporaryFullAccuracyAuthorization(withPurposeKey: "Actividad") { [weak self] _ in DispatchQueue.main.async { self?.tellPermission() } } }
    }
    /// Pedir el dato es la única forma de que iOS pregunte.
    func askMotion(_ done: @escaping () -> Void) {
        guard CMPedometer.isStepCountingAvailable() else { return done() }
        steps.queryPedometerData(from: Date().addingTimeInterval(-60), to: Date()) { [weak self] _, _ in DispatchQueue.main.async { if let self, self.timer != nil, self.walked == nil { self.move() }; done() } }
    }
    private func tellPermission() { listener?("permission", permission) }

    /// Busca señal antes de empezar. Se apaga solo: al salir de la app o a los cinco minutos.
    func prepare() {
        sensors.reconnect()
        guard head == nil || interrupted, manager.authorizationStatus == .authorizedWhenInUse || manager.authorizationStatus == .authorizedAlways else { return }
        warm = true
        manager.desiredAccuracy = kCLLocationAccuracyBest
        manager.startUpdatingLocation()
        cooling?.cancel()
        let work = DispatchWorkItem { [weak self] in self?.cool() }
        cooling = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 300, execute: work)
    }
    func cool() {
        warm = false
        cooling?.cancel()
        if !busy { manager.stopUpdatingLocation(); sensors.rest() }
    }

    // MARK: Archivo

    private static let folder: URL = {
        var folder = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("vitarun", isDirectory: true)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true, attributes: [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication])
        // Un recorrido a medias no viaja en la copia de iCloud.
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try? folder.setResourceValues(values)
        return folder
    }()
    private static func path(_ owner: String) -> URL { folder.appendingPathComponent("\(owner.filter { $0.isLetter || $0.isNumber || $0 == "-" }).jsonl") }

    private func write(_ line: String) {
        guard let file else { return }
        try? file.write(contentsOf: Data((line + "\n").utf8))
        // Lo escrito sobrevive a que se cierre la app; esto, además, a que se apague el teléfono.
        if Date().timeIntervalSince(synced) > 15 { try? file.synchronize(); synced = Date() }
    }

    /// Lo que quedó sin guardar de esta cuenta, si lo hay.
    @discardableResult
    func restore(owner: String) -> Bool {
        if let head { return head.owner == owner }
        guard let text = try? String(contentsOf: Self.path(owner), encoding: .utf8) else { return false }
        let lines = text.split(separator: "\n")
        guard let first = lines.first, let saved = try? JSONDecoder().decode(Head.self, from: Data(first.utf8)), let engine = RunEngine() else { return false }
        // El último renglón pudo quedar a medias.
        let inputs = lines.dropFirst().filter { (try? JSONSerialization.jsonObject(with: Data($0.utf8))) != nil }
        let out = RunEngine.read(engine.call("load", saved.config, "[\(inputs.joined(separator: ","))]"))
        guard let view = out["view"] as? [String: Any] else { return false }
        self.engine = engine
        self.view = view
        head = saved
        config = RunEngine.read(saved.config)
        voice = config["voice"] as? Bool ?? true
        lastT = view["elapsed"] as? Double ?? 0
        odo = (inputs.last { $0.contains("\"odo\"") }).flatMap { RunEngine.read(String($0))["odo"] as? Double } ?? 0
        file = try? FileHandle(forWritingTo: Self.path(owner))
        _ = try? file?.seekToEnd()
        if !text.hasSuffix("\n") { try? file?.write(contentsOf: Data("\n".utf8)) }
        interrupted = phase != "done"
        return true
    }

    // MARK: La actividad

    private var now: Double { max(lastT, Date().timeIntervalSince1970 - (head?.at ?? 0) / 1000) }

    func start(_ next: Head) -> String? {
        guard head == nil else { return "busy" }
        guard let engine = RunEngine() else { return "engine" }
        let config = RunEngine.read(next.config)
        if config["outdoor"] as? Bool ?? true, manager.authorizationStatus == .denied || manager.authorizationStatus == .restricted { return "location" }
        guard let data = try? JSONEncoder().encode(next) else { return "disk" }
        let path = Self.path(next.owner)
        guard FileManager.default.createFile(atPath: path.path, contents: data + Data("\n".utf8), attributes: [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication]), let file = try? FileHandle(forWritingTo: path) else { return "disk" }
        _ = try? file.seekToEnd()
        self.engine = engine
        self.file = file
        self.config = config
        head = next
        voice = config["voice"] as? Bool ?? true
        lastT = 0; odo = 0; odoBase = 0; trail = []; walked = nil; base = nil; relative = nil; spot = nil; simulated = false; interrupted = false
        take(engine.call("start", next.config))
        run()
        return nil
    }

    private func run() {
        cooling?.cancel()
        warm = false
        if outdoor {
            manager.allowsBackgroundLocationUpdates = true
            manager.showsBackgroundLocationIndicator = true
            manager.desiredAccuracy = kCLLocationAccuracyBest
            manager.startUpdatingLocation()
        }
        sensors.reconnect()
        move()
        timer?.cancel()
        let timer = DispatchSource.makeTimerSource(queue: .main)
        timer.schedule(deadline: .now() + 1, repeating: 1, leeway: .milliseconds(100))
        timer.setEventHandler { [weak self] in self?.tick() }
        timer.resume()
        self.timer = timer
        RunScreen.show(head: head, config: config, view: view)
    }
    /// Pasos y altura relativa. Si el permiso llega con la actividad ya empezada, arrancan en ese momento.
    private func move() {
        if CMPedometer.authorizationStatus() == .authorized {
            let from = Date()
            odoBase = odo
            steps.startUpdates(from: from) { [weak self] data, _ in
                guard let data else { return }
                DispatchQueue.main.async { self?.walked = (Date(), data.distance?.doubleValue ?? 0, data.currentCadence.map { $0.doubleValue * 60 }) }
            }
            if outdoor, CMAltimeter.isRelativeAltitudeAvailable() {
                altimeter.startRelativeAltitudeUpdates(to: .main) { [weak self] data, _ in if let data { self?.relative = (Date(), data.relativeAltitude.doubleValue) } }
            }
        }
    }

    // MARK: VITA LIVE

    /// A dónde mandar la posición mientras dura la actividad. Sólo existe si la persona eligió con quién compartirla.
    struct Beacon { var url: URL; var key: String }
    private(set) var beacon: Beacon?
    private var told = Date.distantPast
    private var telling = false
    private var trail: [CLLocationCoordinate2D] = []
    func share(_ next: Beacon?) { beacon = next; told = .distantPast }
    /// Cada quince segundos, lo último. Si no hay red, la siguiente vez lleva todo lo recorrido.
    private func signal(done: Bool = false) {
        guard let beacon, done || (!telling && Date().timeIntervalSince(told) >= 15) else { return }
        var body: [String: Any] = ["key": beacon.key]
        if done { body["done"] = true } else {
            guard let spot, ["running", "paused", "auto"].contains(phase) else { return }
            body["point"] = ["lat": spot.coordinate.latitude, "lon": spot.coordinate.longitude, "at": ISO8601DateFormatter.string(from: spot.timestamp, timeZone: .init(secondsFromGMT: 0)!, formatOptions: [.withInternetDateTime, .withFractionalSeconds]), "line": trail.count > 1 ? RunLine.write(trail) : "", "meters": view["meters"] as? Double ?? 0, "active": view["active"] as? Double ?? 0, "phase": phase] as [String: Any]
        }
        var request = URLRequest(url: beacon.url, timeoutInterval: 12)
        request.httpMethod = "PUT"
        request.setValue("application/json", forHTTPHeaderField: "content-type")
        request.httpBody = Data(RunEngine.json(body).utf8)
        told = Date(); telling = true
        // Al terminar, la app puede irse a dormir antes de avisar: se pide un momento más.
        let task = done ? UIApplication.shared.beginBackgroundTask(expirationHandler: nil) : .invalid
        URLSession.shared.dataTask(with: request) { [weak self] data, answer, _ in
            let ended = (answer as? HTTPURLResponse)?.statusCode == 401 || (data.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }?["open"] as? Bool) == false
            DispatchQueue.main.async {
                self?.telling = false
                // Dejó de compartirse o ya venció.
                if ended, self?.beacon?.url == beacon.url { self?.beacon = nil }
                if task != .invalid { UIApplication.shared.endBackgroundTask(task) }
            }
        }.resume()
        if done { self.beacon = nil }
    }
    private func leaveTrail(_ place: CLLocation) {
        guard beacon != nil, place.horizontalAccuracy <= 50, phase == "running" else { return }
        if let last = trail.last, CLLocation(latitude: last.latitude, longitude: last.longitude).distance(from: place) < 15 { return }
        trail.append(place.coordinate)
        // El trazo que se comparte no crece sin fin: a la mitad de detalle cada vez que se llena.
        if trail.count > 1_200 { trail = trail.enumerated().filter { $0.offset % 2 == 0 }.map(\.element) }
    }

    private func stop() {
        timer?.cancel(); timer = nil
        manager.stopUpdatingLocation()
        manager.allowsBackgroundLocationUpdates = false
        steps.stopUpdates(); altimeter.stopRelativeAltitudeUpdates()
        sensors.rest()
        RunScreen.end()
    }

    private func feed(_ input: [String: Any], save: Bool = true) {
        guard let engine, head != nil, phase != "done" else { return }
        let text = RunEngine.json(input)
        if save { write(text) }
        lastT = max(lastT, input["t"] as? Double ?? 0)
        take(engine.call("input", text))
    }

    private func take(_ text: String?) {
        let out = RunEngine.read(text)
        guard let view = out["view"] as? [String: Any] else { return }
        self.view = view
        let cues = out["cues"] as? [[String: Any]] ?? []
        for cue in cues {
            if cue["buzz"] as? Bool == true { AudioServicesPlaySystemSound(kSystemSoundID_Vibrate) }
            if voice, let words = cue["text"] as? String, !calls.calls.contains(where: { !$0.hasEnded }) { speaker.say(words, english: english) }
        }
        WatchInbox.shared.publish(run: glance)
        if UIApplication.shared.applicationState != .background { listener?("run", ["view": RunEngine.json(view), "cues": cues.compactMap { $0["text"] as? String }]) }
        // La pantalla bloqueada lleva el reloj sola: sólo se le mandan los cambios, cada diez segundos o al pausar.
        if phase != drawnPhase || Date().timeIntervalSince(drawn) >= 10 { drawnPhase = phase; drawn = Date(); RunScreen.show(head: head, config: config, view: view) }
    }

    private func tick() {
        guard busy else { return }
        if !outdoor { indoor() }
        feed(["k": "tick", "t": round(now * 100) / 100], save: false)
        signal()
    }

    /// Lo último que dijeron los sensores, si es reciente.
    private func body(into sample: inout [String: Any]) {
        if let value = sensors.fresh(.heart) ?? WatchInbox.shared.heart { sample["hr"] = value.rounded() }
        if let value = sensors.fresh(.cadence) { sample["cad"] = value.rounded() } else if let walked, let cadence = walked.cadence, cadence > 0, Date().timeIntervalSince(walked.at) < 8 { sample["cad"] = cadence.rounded() }
        if let value = sensors.fresh(.power) { sample["pow"] = value.rounded() }
    }

    private var beat = 0
    /// Caminadora y bicicleta fija: distancia del sensor o del podómetro. Sin ninguno, sólo tiempo y pulso.
    private func indoor() {
        beat += 1
        guard beat % 2 == 0, phase != "paused" else { return }
        var sample: [String: Any] = ["k": "s", "t": round(now * 100) / 100]
        if let meters = sensors.distance { odo = max(odo, odoBase + meters); sample["odo"] = odo }
        else if config["foot"] as? Bool == true, let walked { odo = max(odo, odoBase + walked.meters); sample["odo"] = (odo * 10).rounded() / 10 }
        body(into: &sample)
        if sample.count > 2 { feed(sample) }
    }

    /// Botones de la app, la pantalla bloqueada y el reloj.
    func press(_ action: String) {
        guard head != nil else { return }
        if interrupted {
            // El tiempo que la app estuvo cerrada cuenta como pausa: no se inventa lo que pasó.
            guard action == "resume" || action == "end" else { return }
            feed(["k": "pause", "t": lastT])
            interrupted = false
            if action == "resume" { run() }
        }
        guard ["pause", "resume", "lap", "end"].contains(action) else { return }
        feed(["k": action, "t": action == "end" && timer == nil ? lastT : round(now * 100) / 100])
        if action == "pause", outdoor { manager.desiredAccuracy = kCLLocationAccuracyHundredMeters }
        if action == "resume", outdoor { manager.desiredAccuracy = kCLLocationAccuracyBest }
        if action == "end" { signal(done: true); try? file?.synchronize(); stop(); speaker.hush(); listener?("ended", [:]) }
    }

    var trace: String { engine?.call("trace") ?? "[]" }
    var track: String? { engine?.call("track") }
    /// Lo que ve el reloj. Sin ubicación.
    var glance: [String: Any]? {
        guard let head, phase != "done", !interrupted else { return nil }
        return ["id": head.id, "sport": config["sport"] as? String ?? "run", "phase": phase, "active": view["active"] as? Double ?? 0, "meters": view["meters"] as? Double ?? 0, "pace": view["pace"] as? Double ?? 0, "average": view["average"] as? Double ?? 0, "miles": config["miles"] as? Bool ?? false, "byPace": config["byPace"] as? Bool ?? true]
    }

    /// Ya se guardó, o la persona la descartó.
    func clear() {
        guard let head else { return }
        if timer != nil { stop() }
        signal(done: true); trail = []
        try? file?.close()
        try? FileManager.default.removeItem(at: Self.path(head.owner))
        file = nil; engine = nil; self.head = nil; view = [:]; interrupted = false; drawnPhase = ""
        WatchInbox.shared.publish(run: nil)
    }
    /// Cambió la cuenta: lo de la otra se queda en su archivo.
    func put() {
        guard head != nil, !busy else { return }
        beacon = nil; trail = []
        try? file?.close()
        file = nil; engine = nil; head = nil; view = [:]; interrupted = false
    }

    // MARK: Ubicación

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        tellPermission()
        if busy, outdoor, manager.authorizationStatus == .authorizedWhenInUse || manager.authorizationStatus == .authorizedAlways { manager.startUpdatingLocation() }
    }
    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {}

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let last = locations.last else { return }
        listener?("gps", ["acc": last.horizontalAccuracy, "lat": last.coordinate.latitude, "lon": last.coordinate.longitude, "age": -last.timestamp.timeIntervalSinceNow])
        guard busy, let head else { return }
        for place in locations {
            let t = place.timestamp.timeIntervalSince1970 - head.at / 1000
            guard t >= 0, place.horizontalAccuracy >= 0 else { continue }
            #if !targetEnvironment(simulator)
            if place.sourceInformation?.isSimulatedBySoftware == true { simulated = true }
            #endif
            var sample: [String: Any] = ["k": "s", "t": (t * 100).rounded() / 100, "lat": (place.coordinate.latitude * 1e6).rounded() / 1e6, "lon": (place.coordinate.longitude * 1e6).rounded() / 1e6, "acc": place.horizontalAccuracy.rounded()]
            if place.speed >= 0 { sample["spd"] = (place.speed * 100).rounded() / 100 }
            if place.course >= 0 { sample["dir"] = place.course.rounded() }
            if place.verticalAccuracy > 0, place.verticalAccuracy <= 30 {
                // El barómetro mide bien los cambios y el GPS da el punto de partida.
                if let relative, Date().timeIntervalSince(relative.at) < 15 {
                    if base == nil, place.verticalAccuracy <= 15 { base = place.altitude - relative.value }
                    if let base { sample["alt"] = ((base + relative.value) * 10).rounded() / 10; sample["baro"] = true }
                }
                if sample["alt"] == nil { sample["alt"] = (place.altitude * 10).rounded() / 10 }
            }
            body(into: &sample)
            spot = place
            feed(sample)
            leaveTrail(place)
        }
    }

    @objc private func left() { if !busy { cool() } }
    @objc private func back() {
        guard busy else { return }
        // Sin GPS, la app pudo estar detenida: el podómetro sí siguió contando.
        if !outdoor { tick() }
        listener?("back", [:])
    }
}

/// Avisos hablados. Baja la música un momento y la devuelve; no la detiene.
final class RunSpeaker: NSObject, AVSpeechSynthesizerDelegate {
    private let synthesizer = AVSpeechSynthesizer()
    private var waiting = 0
    override init() { super.init(); synthesizer.delegate = self }

    func say(_ text: String, english: Bool) {
        // Si la app ya está sonando (una lección, un ambiente), la voz sale por ahí mismo.
        if !NarratorPlugin.speaking, SoulSoundPlugin.current == nil {
            let session = AVAudioSession.sharedInstance()
            guard session.category != .playAndRecord else { return }
            PhraseVoice.open = false
            try? session.setCategory(.playback, mode: .voicePrompt, options: [.duckOthers, .interruptSpokenAudioAndMixWithOthers])
            try? session.setActive(true)
        }
        // Más de dos avisos en fila ya no le sirven a nadie.
        if waiting > 2 { synthesizer.stopSpeaking(at: .word); waiting = 0 }
        let utterance = AVSpeechUtterance(string: text)
        utterance.voice = NarratorPlugin.voice(for: english ? "en-US" : "es-MX")
        waiting += 1
        synthesizer.speak(utterance)
    }
    func hush() { synthesizer.stopSpeaking(at: .word) }
    private func finished() {
        waiting = max(0, waiting - 1)
        guard waiting == 0, !NarratorPlugin.speaking, SoulSoundPlugin.current == nil, !PhraseVoice.open, AVAudioSession.sharedInstance().category == .playback else { return }
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }
    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) { DispatchQueue.main.async { self.finished() } }
    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) { DispatchQueue.main.async { self.finished() } }
}

/// Pantalla bloqueada y Dynamic Island.
enum RunScreen {
    private static var queue: Task<Void, Never>?
    private static func enqueue(_ work: @escaping () async -> Void) { let previous = queue; queue = Task { await previous?.value; await work() } }

    static func show(head: RunRecorder.Head?, config: [String: Any], view: [String: Any]) {
        guard #available(iOS 16.2, *), let head, config["lockScreen"] as? Bool ?? true, let phase = view["phase"] as? String, phase != "done", ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        let active = view["active"] as? Double ?? 0, paused = phase == "paused" || phase == "auto"
        let state = RunAttributes.ContentState(
            timerStart: Date().addingTimeInterval(-active), pausedAt: paused ? Date() : nil, auto: phase == "auto",
            meters: view["meters"] as? Double ?? 0, pace: view["average"] as? Double, lost: view["gps"] as? String == "lost")
        enqueue {
            // Si en dos minutos no llega nada, iOS la muestra como atrasada.
            let content = ActivityContent(state: state, staleDate: Date().addingTimeInterval(paused ? 3 * 3600 : 120))
            if let current = Activity<RunAttributes>.activities.first(where: { $0.attributes.id == head.id && ($0.activityState == .active || $0.activityState == .stale) }) { await current.update(content); return }
            for old in Activity<RunAttributes>.activities { await old.end(nil, dismissalPolicy: .immediate) }
            _ = try? Activity.request(attributes: RunAttributes(id: head.id, sport: config["sport"] as? String ?? "run", name: config["name"] as? String ?? "VITARUN", english: config["lang"] as? String == "en", miles: config["miles"] as? Bool ?? false, byPace: config["byPace"] as? Bool ?? true), content: content)
        }
    }
    static func end() {
        guard #available(iOS 16.2, *) else { return }
        enqueue { for activity in Activity<RunAttributes>.activities { await activity.end(nil, dismissalPolicy: .immediate) } }
    }
}
