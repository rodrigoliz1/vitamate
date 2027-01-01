import ActivityKit
import AppIntents
import Foundation
import UserNotifications

extension UNNotificationSound {
    /// Sonido propio (scripts/generate-notification-sound.py). Si cambia, cambia también
    /// el nombre del archivo: iOS guarda el anterior en memoria.
    static var vitamate: UNNotificationSound { UNNotificationSound(named: UNNotificationSoundName("vitamate-vita.caf")) }
}

/// Lo que sigue tras marcar una serie. La app calcula la lista completa por adelantado
/// para que la pantalla bloqueada avance sin despertar la interfaz.
struct WorkoutStep: Codable {
    var exerciseName: String
    var detail: String
    var exerciseNumber: Int
    var restSeconds: Double
    /// nil cuando ya no se puede marcar desde fuera (ejercicio por tiempo o final).
    var actionLabel: String?
}

enum WorkoutRemote {
    static let restNotice = "vitamate.workout.rest"
    private static let stepsKey = "vitamate.workout.steps"
    private static let completedKey = "vitamate.workout.completed"
    private static let lastKey = "vitamate.workout.last"
    private static let currentKey = "vitamate.workout.current"
    static let changed = Notification.Name("vitamate.workout.changed")

    /// El entrenamiento abierto, para el Apple Watch. Contrato con `WatchWorkout`.
    struct Current: Codable {
        var id, title, exercise, detail: String
        var number, total: Int
        var timerStart: Date
        var paused: Bool
        var restStart, restEnd: Date?
        var action: String?
        var english: Bool
    }

    static var current: Current? { UserDefaults.standard.data(forKey: currentKey).flatMap { try? JSONDecoder().decode(Current.self, from: $0) } }

    static func store(current: Current?) {
        if let current, let data = try? JSONEncoder().encode(current) { UserDefaults.standard.set(data, forKey: currentKey) } else { UserDefaults.standard.removeObject(forKey: currentKey) }
        NotificationCenter.default.post(name: changed, object: nil)
    }

    static func store(steps: [WorkoutStep]) {
        UserDefaults.standard.set(try? JSONEncoder().encode(steps), forKey: stepsKey)
    }

    static func reset() {
        UserDefaults.standard.removeObject(forKey: stepsKey)
        UserDefaults.standard.removeObject(forKey: completedKey)
        store(current: nil)
    }

    /// Entrega una sola vez las series marcadas fuera de la app, en milisegundos.
    static func drain() -> [Double] {
        let completed = UserDefaults.standard.array(forKey: completedKey) as? [Double] ?? []
        UserDefaults.standard.removeObject(forKey: completedKey)
        return completed
    }

    /// La marcan la pantalla bloqueada, la Dynamic Island y el Apple Watch. Dice si contó.
    @discardableResult
    static func completeSet(sessionId: String, notice: Bool = true) async -> Bool {
        let defaults = UserDefaults.standard
        guard var now = current, now.id == sessionId, !now.paused,
              let data = defaults.data(forKey: stepsKey),
              var steps = try? JSONDecoder().decode([WorkoutStep].self, from: data), !steps.isEmpty else { return false }
        let date = Date(), stamp = date.timeIntervalSince1970 * 1000
        // Un doble toque no puede contar dos series.
        if stamp - defaults.double(forKey: lastKey) < 3000 { return false }
        defaults.set(stamp, forKey: lastKey)
        let step = steps.removeFirst()
        defaults.set((defaults.array(forKey: completedKey) as? [Double] ?? []) + [stamp], forKey: completedKey)
        store(steps: steps)

        let restEnd = step.restSeconds > 0 ? date.addingTimeInterval(step.restSeconds) : nil
        now.exercise = step.exerciseName
        now.detail = step.detail
        now.number = step.exerciseNumber
        now.action = step.actionLabel
        now.restStart = restEnd == nil ? nil : date
        now.restEnd = restEnd
        store(current: now)

        if #available(iOS 16.2, *), let activity = Activity<WorkoutAttributes>.activities.first(where: { $0.attributes.sessionId == sessionId }) {
            var state = activity.content.state
            state.exerciseName = now.exercise
            state.detail = now.detail
            state.exerciseNumber = now.number
            state.actionLabel = now.action
            state.restStart = now.restStart
            state.restEnd = restEnd
            await activity.update(ActivityContent(state: state, staleDate: restEnd ?? date.addingTimeInterval(3 * 60 * 60)))
        }

        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers: [restNotice])
        guard notice, step.restSeconds > 1 else { return true }
        let content = UNMutableNotificationContent()
        content.title = now.english ? "Rest is over" : "Descanso terminado"
        content.body = "\(step.exerciseName) · \(step.detail)"
        content.sound = .vitamate
        content.threadIdentifier = "vitamate.workout"
        content.userInfo = ["cap_extra": ["path": "/entrenar?sesion=1"]]
        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: step.restSeconds, repeats: false)
        try? await center.add(UNNotificationRequest(identifier: restNotice, content: content, trigger: trigger))
        return true
    }
}

/// Botón «Hice 10 repeticiones» de la pantalla bloqueada y la Dynamic Island.
/// iOS lo ejecuta en el proceso de la app, sin abrirla.
@available(iOS 17.0, *)
struct CompleteSetIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "Marcar serie"
    static var isDiscoverable = false

    @Parameter(title: "Sesión") var sessionId: String

    init() {}
    init(sessionId: String) { self.sessionId = sessionId }

    func perform() async throws -> some IntentResult {
        await WorkoutRemote.completeSet(sessionId: sessionId)
        return .result()
    }
}
