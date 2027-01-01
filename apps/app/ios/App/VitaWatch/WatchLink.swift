import Foundation
import SwiftUI
import WatchConnectivity
import WidgetKit
#if os(watchOS)
import WatchKit
#endif

enum Tap {
    case start, done, up, down, turn, fail
    func play() {
        #if os(watchOS)
        let type: WKHapticType = switch self { case .start: .start; case .done: .success; case .up: .directionUp; case .down: .directionDown; case .turn: .notification; case .fail: .failure }
        WKInterfaceDevice.current().play(type)
        #endif
    }
}

/// Estado vivo de la app del reloj y su plática con el iPhone.
@MainActor
final class WatchModel: NSObject, ObservableObject {
    @Published private(set) var state: WatchState
    /// Un gesto que no llegó al iPhone; se dice, no se finge.
    @Published var problem = false
    @Published private(set) var sendingSet = false

    init(_ state: WatchState = .load()) { self.state = state; super.init() }

    func start() {
        guard WCSession.isSupported() else { return }
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    func text(_ spanish: String, _ english: String) -> String { state.text(spanish, english) }

    /// Al abrir la app se pide lo último: el contexto guardado puede ser de hace horas.
    func refresh() {
        let session = WCSession.default
        guard WCSession.isSupported(), session.activationState == .activated else { return }
        take(session.receivedApplicationContext)
        guard session.isReachable else { return }
        session.sendMessage(["kind": "hello"], replyHandler: { reply in Task { @MainActor in self.take(reply) } }, errorHandler: { _ in })
    }

    /// Cada envío trae todo: lo que no venga ya no existe.
    func take(_ context: [String: Any]) {
        guard let at = context["at"] as? Double, at >= WatchState.store.double(forKey: "watch.at") else { return }
        WatchState.store.set(at, forKey: "watch.at")
        let decoder = JSONDecoder()
        state.day = (context["day"] as? String).flatMap { try? decoder.decode(WatchDay.self, from: Data($0.utf8)) }
        state.workout = (context["workout"] as? Data).flatMap { try? decoder.decode(WatchWorkout.self, from: $0) }
        state.settle()
        #if os(watchOS)
        RunWatch.shared.take(phone: context["run"] as? String)
        RunWatch.deliver()
        #endif
        WatchState.write(state.day, "watch.day")
        WatchState.write(state.workout, "watch.workout")
        savePending()
    }

    private func savePending() {
        WatchState.write(state.pending, "watch.pending")
        WidgetCenter.shared.reloadAllTimelines()
    }

    // MARK: Comer

    func log(_ food: WatchDay.Food, portion: Double) -> WatchMeal? {
        guard let day = state.day else { return nil }
        let now = Date()
        let meal = WatchMeal(id: UUID().uuidString.lowercased(), owner: day.owner, type: food.type ?? state.slot(now)?.type ?? "snack", at: now, portion: portion, food: food)
        state.pending.append(meal)
        savePending()
        guard let data = try? JSONEncoder.iso.encode(meal) else { return nil }
        deliver(["kind": "meal", "id": meal.id, "owner": meal.owner, "meal": String(decoding: data, as: UTF8.self)])
        Tap.done.play()
        return meal
    }

    func undo(_ meal: WatchMeal) {
        state.pending.removeAll { $0.id == meal.id }
        savePending()
        deliver(["kind": "undo", "id": meal.id, "owner": meal.owner])
        Tap.down.play()
    }

    /// Si el iPhone está a la mano llega al momento; si no, el sistema lo entrega cuando vuelva.
    /// Puede llegar dos veces: el iPhone reconoce el `id`.
    private func deliver(_ item: [String: Any]) {
        let session = WCSession.default
        guard WCSession.isSupported() else { return }
        if session.activationState == .activated, session.isReachable {
            session.sendMessage(item, replyHandler: { _ in }, errorHandler: { _ in session.transferUserInfo(item) })
        } else { session.transferUserInfo(item) }
    }

    // MARK: Entrenar

    /// Una serie vieja marcada tarde haría daño: o llega ahora, o se avisa.
    func completeSet() {
        guard let workout = state.workout, !sendingSet else { return }
        let session = WCSession.default
        guard session.activationState == .activated, session.isReachable else { problem = true; Tap.fail.play(); return }
        sendingSet = true
        session.sendMessage(["kind": "set", "session": workout.id], replyHandler: { reply in
            Task { @MainActor in
                self.sendingSet = false
                self.take(reply)
                if reply["done"] as? Bool == true { Tap.done.play() } else { self.problem = true; Tap.fail.play() }
            }
        }, errorHandler: { _ in Task { @MainActor in self.sendingSet = false; self.problem = true; Tap.fail.play() } })
    }
}

extension WatchModel: WCSessionDelegate {
    nonisolated func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) { Task { @MainActor in self.refresh() } }
    nonisolated func session(_ session: WCSession, didReceiveApplicationContext context: [String: Any]) { Task { @MainActor in self.take(context) } }
    nonisolated func session(_ session: WCSession, didReceiveUserInfo info: [String: Any] = [:]) { Task { @MainActor in self.take(info) } }
    #if os(watchOS)
    nonisolated func session(_ session: WCSession, didReceiveMessage message: [String: Any]) { if let run = message["run"] as? String { Task { @MainActor in RunWatch.shared.take(phone: run) } } }
    nonisolated func session(_ session: WCSession, didFinish transfer: WCSessionFileTransfer, error: Error?) { if error == nil { try? FileManager.default.removeItem(at: transfer.file.fileURL) } }
    #endif
    nonisolated func sessionReachabilityDidChange(_ session: WCSession) { if session.isReachable { Task { @MainActor in self.refresh() } } }
    #if os(iOS)
    nonisolated func sessionDidBecomeInactive(_ session: WCSession) {}
    nonisolated func sessionDidDeactivate(_ session: WCSession) {}
    #endif
}

extension JSONEncoder {
    /// JavaScript lee las fechas en este formato.
    static var iso: JSONEncoder { let encoder = JSONEncoder(); encoder.dateEncodingStrategy = .iso8601; return encoder }
}
