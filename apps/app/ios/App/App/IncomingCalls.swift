import AVFoundation
import CallKit
import PushKit
import UIKit

/// Muestra las llamadas de VITAMATE como llamadas del iPhone: suenan con el teléfono bloqueado y la app cerrada.
///
/// iOS le quita el micrófono a la vista web mientras hay una llamada del sistema. Por eso CallKit sólo
/// hace sonar y contestar: en cuanto la app está al frente se cierra esa llamada y sigue la de la app.
@MainActor
final class IncomingCalls: NSObject {
    static let shared = IncomingCalls()
    nonisolated static let changed = Notification.Name("vitamate.calls.changed")
    private static let service = URL(string: "https://api.vitamate.mx/v1/calls/")!
    /// Cuánto suena, y cuánto se espera a que la app llegue al frente después de contestar.
    private static let ringing: TimeInterval = 45
    private static let opening: TimeInterval = 22

    private struct Ring { let id: String; let uuid: UUID; var key: String?; var answered = false; var ready = false; let since = Date() }

    private(set) var token: String?
    private var current: Ring?
    /// Contestada aquí y todavía no atendida por la app.
    private var answered: (id: String, at: Date)?
    private var declined: [String] = []
    /// Las que ya terminaron en este teléfono: un aviso tardío no vuelve a sonar.
    private var past: [String] = []
    private var held = false
    private var registry: PKPushRegistry?
    private var watch: Task<Void, Never>?
    private var time: UIBackgroundTaskIdentifier = .invalid

    private lazy var provider: CXProvider = {
        let settings = CXProviderConfiguration()
        settings.supportsVideo = true
        settings.maximumCallGroups = 1
        settings.maximumCallsPerCallGroup = 1
        settings.supportedHandleTypes = [.generic]
        // El registro de llamadas está en el chat: aquí sólo se guardaría cuánto tardó en abrir la app.
        settings.includesCallsInRecents = false
        settings.iconTemplateImageData = Self.mark()
        let provider = CXProvider(configuration: settings)
        provider.setDelegate(self, queue: .main)
        return provider
    }()

    /// Debe llamarse al abrir la app, también cuando iOS la abre en segundo plano por una llamada.
    func start() {
        let registry = PKPushRegistry(queue: .main)
        registry.delegate = self
        registry.desiredPushTypes = [.voIP]
        self.registry = registry
        NotificationCenter.default.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { _ in
            MainActor.assumeIsolated { IncomingCalls.shared.handOver() }
        }
    }

    // MARK: Lo que pide la app

    /// Devuelve falso si esa llamada ya se atendió o se rechazó en este teléfono.
    func ring(id: String, name: String, completion: @escaping (Result<Bool, Error>) -> Void) {
        if current?.id == id { completion(.success(true)); return }
        if past.contains(id) { completion(.success(false)); return }
        guard current == nil, let uuid = UUID(uuidString: id) else { completion(.failure(CXErrorCodeIncomingCallError(.unknown))); return }
        begin(Ring(id: id, uuid: uuid, key: nil), name: name) { error in
            if let error { completion(.failure(error)) } else { completion(.success(true)) }
        }
    }

    func over(id: String) { if current?.id == id { finish(.remoteEnded) } }
    func hold(_ on: Bool) { held = on }

    /// Lo que se contestó o rechazó en la pantalla del sistema. Cada cosa se entrega una vez.
    func take() -> [String: Any] {
        var state: [String: Any] = ["declined": declined]
        if let token { state["token"] = token }
        if let current { state["ringing"] = current.id }
        if let answered, -answered.at.timeIntervalSinceNow < 60 { state["answered"] = answered.id }
        answered = nil
        declined = []
        return state
    }

    // MARK: La llamada

    private func begin(_ ring: Ring, name: String, done: @escaping (Error?) -> Void) {
        current = ring
        let update = CXCallUpdate()
        update.remoteHandle = CXHandle(type: .generic, value: name)
        update.localizedCallerName = name
        // Como video, al contestar iOS desbloquea y abre la app, que es donde se habla.
        update.hasVideo = true
        update.supportsHolding = false
        update.supportsGrouping = false
        update.supportsUngrouping = false
        update.supportsDTMF = false
        provider.reportNewIncomingCall(with: ring.uuid, update: update) { [weak self] error in
            MainActor.assumeIsolated {
                // No Molestar o un contacto bloqueado: iOS no la muestra.
                if error != nil, self?.current?.uuid == ring.uuid { self?.forget() }
                done(error)
            }
        }
        follow()
    }

    private func forget() {
        if let current { past = Array((past + [current.id]).suffix(20)) }
        current = nil
        watch?.cancel()
        watch = nil
        guard time != .invalid else { return }
        UIApplication.shared.endBackgroundTask(time)
        time = .invalid
    }

    private func finish(_ reason: CXCallEndedReason) {
        guard let uuid = current?.uuid else { return }
        provider.reportCall(with: uuid, endedAt: nil, reason: reason)
        forget()
        announce()
    }

    private func announce() { NotificationCenter.default.post(name: Self.changed, object: nil) }

    /// Contestada y con la app al frente: se suelta el audio del sistema y sigue la app.
    private func handOver() {
        guard let ring = current, ring.answered, ring.ready, UIApplication.shared.applicationState == .active else { return }
        provider.reportCall(with: ring.uuid, endedAt: nil, reason: .remoteEnded)
        forget()
        Task {
            // El micrófono queda libre un instante después de cerrar la llamada del sistema.
            try? await Task.sleep(nanoseconds: 350_000_000)
            answered = (ring.id, Date())
            announce()
        }
    }

    /// Si quien llama cuelga, este teléfono deja de sonar aunque la app no haya abierto.
    private func follow() {
        if time == .invalid { time = UIApplication.shared.beginBackgroundTask(withName: "Llamada entrante") {
            MainActor.assumeIsolated {
                let shared = IncomingCalls.shared
                guard shared.time != .invalid else { return }
                UIApplication.shared.endBackgroundTask(shared.time)
                shared.time = .invalid
            }
        } }
        watch?.cancel()
        watch = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 2_500_000_000)
                guard !Task.isCancelled, let self, let ring = self.current else { return }
                let age = -ring.since.timeIntervalSinceNow
                if !ring.answered && age > Self.ringing { self.finish(.unanswered); return }
                if ring.answered && age > Self.ringing + Self.opening { self.finish(.failed); return }
                guard let key = ring.key else { continue }
                if await Self.stillRinging(ring.id, key: key) == false, !Task.isCancelled, self.current?.id == ring.id { self.finish(.remoteEnded); return }
            }
        }
    }

    private static func request(_ id: String, key: String, action: String? = nil) -> URLRequest {
        var address = service.appendingPathComponent(id).appendingPathComponent("phone")
        if let action { address = address.appendingPathComponent(action) }
        var request = URLRequest(url: address, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 8)
        request.httpMethod = action == nil ? "GET" : "POST"
        request.setValue(key, forHTTPHeaderField: "X-Call-Key")
        return request
    }
    /// Sin red no se sabe: sigue sonando.
    private static func stillRinging(_ id: String, key: String) async -> Bool? {
        struct Reply: Decodable { let ringing: Bool }
        guard let (data, response) = try? await URLSession.shared.data(for: request(id, key: key)), (response as? HTTPURLResponse)?.statusCode == 200 else { return nil }
        return (try? JSONDecoder().decode(Reply.self, from: data))?.ringing
    }
    private static func tellDeclined(_ id: String, key: String) {
        let work = UIApplication.shared.beginBackgroundTask(withName: "Rechazar llamada")
        Task {
            for wait: UInt64 in [0, 1, 3] {
                try? await Task.sleep(nanoseconds: wait * 1_000_000_000)
                if let (_, response) = try? await URLSession.shared.data(for: request(id, key: key, action: "decline")), let status = (response as? HTTPURLResponse)?.statusCode, status < 500 { break }
            }
            if work != .invalid { UIApplication.shared.endBackgroundTask(work) }
        }
    }

    /// La V de VITAMATE en blanco, como la pide iOS para el botón que abre la app.
    private static func mark() -> Data? {
        UIGraphicsImageRenderer(size: CGSize(width: 40, height: 40)).image { _ in
            let line = UIBezierPath()
            line.move(to: CGPoint(x: 9.5, y: 11))
            line.addLine(to: CGPoint(x: 20, y: 28))
            line.addLine(to: CGPoint(x: 30.5, y: 11))
            line.lineWidth = 8.6
            line.lineCapStyle = .round
            line.lineJoinStyle = .round
            UIColor.white.setStroke()
            line.stroke()
        }.pngData()
    }
}

extension IncomingCalls: @preconcurrency PKPushRegistryDelegate {
    func pushRegistry(_ registry: PKPushRegistry, didUpdate pushCredentials: PKPushCredentials, for type: PKPushType) {
        token = pushCredentials.token.map { String(format: "%02x", $0) }.joined()
        announce()
    }

    func pushRegistry(_ registry: PKPushRegistry, didInvalidatePushTokenFor type: PKPushType) { token = nil }

    /// iOS cierra la app si un aviso de llamada no termina en una llamada: todos los caminos la reportan.
    func pushRegistry(_ registry: PKPushRegistry, didReceiveIncomingPushWith payload: PKPushPayload, for type: PKPushType, completion: @escaping () -> Void) {
        let data = payload.dictionaryPayload
        let id = (data["call"] as? String)?.lowercased() ?? UUID().uuidString.lowercased()
        let uuid = UUID(uuidString: id) ?? UUID()
        let name = data["name"] as? String ?? "VITAMATE"
        let ended = data["ended"] as? Bool ?? false
        if current?.id == id {
            if let key = data["key"] as? String { current?.key = key }
            let update = CXCallUpdate()
            update.localizedCallerName = name
            provider.reportNewIncomingCall(with: uuid, update: update) { _ in completion() }
            if ended { finish(.remoteEnded) }
            return
        }
        if ended || held || current != nil || past.contains(id) || UUID(uuidString: id) == nil {
            // Ya terminó, o el micrófono está ocupado: se reporta y se cierra en el mismo momento.
            let passing = UUID()
            let update = CXCallUpdate()
            update.localizedCallerName = name
            provider.reportNewIncomingCall(with: passing, update: update) { _ in completion() }
            provider.reportCall(with: passing, endedAt: nil, reason: ended ? .remoteEnded : .unanswered)
            return
        }
        begin(Ring(id: id, uuid: uuid, key: data["key"] as? String), name: name) { _ in completion() }
        announce()
    }
}

extension IncomingCalls: @preconcurrency CXProviderDelegate {
    func providerDidReset(_ provider: CXProvider) { forget() }

    func provider(_ provider: CXProvider, perform action: CXAnswerCallAction) {
        guard current?.uuid == action.callUUID else { action.fail(); return }
        current?.answered = true
        action.fulfill()
        // iOS activa su audio al contestar: se espera a que termine para devolverlo limpio.
        Task {
            try? await Task.sleep(nanoseconds: 500_000_000)
            guard current?.uuid == action.callUUID else { return }
            current?.ready = true
            handOver()
        }
    }

    func provider(_ provider: CXProvider, perform action: CXEndCallAction) {
        action.fulfill()
        guard let ring = current, ring.uuid == action.callUUID else { return }
        if let key = ring.key { Self.tellDeclined(ring.id, key: key) }
        declined.append(ring.id)
        forget()
        announce()
    }
}
