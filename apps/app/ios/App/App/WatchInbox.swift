import Capacitor
import UIKit
import WatchConnectivity

/// Plática con el Apple Watch. Arranca con la app y no con la interfaz: el reloj puede
/// despertar al iPhone sin abrirla, y lo que mande se guarda aquí hasta que la app lo registre.
final class WatchInbox: NSObject, WCSessionDelegate {
    static let shared = WatchInbox()
    static let changed = Notification.Name("vitamate.watch.changed")
    private static let dayKey = "vitamate.watch.day", queueKey = "vitamate.watch.queue", seenKey = "vitamate.watch.seen"
    private let defaults = UserDefaults.standard
    private let lock = NSLock()

    func start() {
        guard WCSession.isSupported() else { return }
        NotificationCenter.default.addObserver(self, selector: #selector(workoutChanged), name: WorkoutRemote.changed, object: nil)
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    var paired: Bool { WCSession.isSupported() && WCSession.default.activationState == .activated && WCSession.default.isPaired }

    // MARK: Del iPhone al reloj

    /// Sin día (sesión cerrada) el reloj queda vacío.
    func publish(day: String) {
        if day.isEmpty { defaults.removeObject(forKey: Self.dayKey) } else { defaults.set(day, forKey: Self.dayKey) }
        push(complication: true)
    }

    private var context: [String: Any] {
        var value: [String: Any] = ["at": Date().timeIntervalSince1970]
        guard let day = defaults.string(forKey: Self.dayKey) else { return value }
        value["day"] = day
        if let workout = WorkoutRemote.current, let data = try? JSONEncoder().encode(workout) { value["workout"] = data }
        return value
    }

    private func push(complication: Bool) {
        guard WCSession.isSupported() else { return }
        let session = WCSession.default
        guard session.activationState == .activated, session.isPaired, session.isWatchAppInstalled else { return }
        let value = context
        try? session.updateApplicationContext(value)
        // La carátula se actualiza aunque la app del reloj esté cerrada.
        if complication, session.isComplicationEnabled, session.remainingComplicationUserInfoTransfers > 0 { session.transferCurrentComplicationUserInfo(value) }
    }

    @objc private func workoutChanged() { push(complication: false) }

    // MARK: Del reloj al iPhone

    /// Un envío puede llegar dos veces, y «deshacer» antes que su comida: cada uno cuenta una sola vez.
    private func keep(_ item: [String: Any]) {
        guard let kind = item["kind"] as? String, kind == "meal" || kind == "undo", let id = item["id"] as? String, let owner = item["owner"] as? String else { return }
        lock.lock()
        var seen = defaults.stringArray(forKey: Self.seenKey) ?? []
        var queue = defaults.array(forKey: Self.queueKey) as? [[String: String]] ?? []
        let fresh = !seen.contains("\(kind):\(id)")
        if fresh {
            seen.append("\(kind):\(id)")
            if kind == "undo", !seen.contains("meal:\(id)") { seen.append("meal:\(id)") }
            queue.append(["kind": kind, "id": id, "owner": owner, "meal": item["meal"] as? String ?? ""])
            defaults.set(Array(seen.suffix(400)), forKey: Self.seenKey)
            defaults.set(queue, forKey: Self.queueKey)
        }
        lock.unlock()
        if fresh { NotificationCenter.default.post(name: Self.changed, object: nil) }
    }

    var queue: [[String: String]] {
        lock.lock(); defer { lock.unlock() }
        return defaults.array(forKey: Self.queueKey) as? [[String: String]] ?? []
    }

    /// Se borra hasta que la app ya lo guardó.
    func forget(_ done: [String]) {
        lock.lock(); defer { lock.unlock() }
        let left = (defaults.array(forKey: Self.queueKey) as? [[String: String]] ?? []).filter { !done.contains("\($0["kind"] ?? ""):\($0["id"] ?? "")") }
        defaults.set(left, forKey: Self.queueKey)
    }

    func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
        guard message["kind"] as? String == "set" else {
            keep(message)
            return replyHandler(context)
        }
        let id = message["session"] as? String ?? ""
        Task { @MainActor in
            let active = UIApplication.shared.applicationState == .active
            let done = await WorkoutRemote.completeSet(sessionId: id, notice: !active)
            if done { NotificationCenter.default.post(name: Self.changed, object: nil) }
            replyHandler(self.context.merging(["done": done]) { $1 })
        }
    }

    func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) { keep(userInfo) }
    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) { push(complication: false) }
    func sessionWatchStateDidChange(_ session: WCSession) { push(complication: false) }
    func sessionDidBecomeInactive(_ session: WCSession) {}
    /// Al cambiar de reloj hay que volver a empezar.
    func sessionDidDeactivate(_ session: WCSession) { session.activate() }
}

@objc(WatchBridgePlugin)
final class WatchBridgePlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "WatchBridgePlugin"
    let jsName = "WatchBridge"
    let pluginMethods: [CAPPluginMethod] = ["publish", "pending", "done", "paired"].map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }

    override func load() {
        NotificationCenter.default.addObserver(self, selector: #selector(changed), name: WatchInbox.changed, object: nil)
    }

    @objc private func changed() { notifyListeners("watch", data: [:]) }

    @objc func publish(_ call: CAPPluginCall) { WatchInbox.shared.publish(day: call.getString("day") ?? ""); call.resolve() }
    @objc func pending(_ call: CAPPluginCall) { call.resolve(["items": WatchInbox.shared.queue]) }
    @objc func done(_ call: CAPPluginCall) { WatchInbox.shared.forget((call.getArray("keys") ?? []).compactMap { $0 as? String }); call.resolve() }
    @objc func paired(_ call: CAPPluginCall) { call.resolve(["paired": WatchInbox.shared.paired]) }
}
