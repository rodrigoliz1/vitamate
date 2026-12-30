import ActivityKit
import AppIntents
import Foundation
import UserNotifications

extension UNNotificationSound {
    /// Sonido propio (scripts/generate-notification-sound.py). Si cambia, cambia también
    /// el nombre del archivo: iOS guarda el anterior en memoria.
    static var vitamate: UNNotificationSound { UNNotificationSound(named: UNNotificationSoundName("vitamate-brinco.caf")) }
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

    static func store(steps: [WorkoutStep]) {
        UserDefaults.standard.set(try? JSONEncoder().encode(steps), forKey: stepsKey)
    }

    static func reset() {
        UserDefaults.standard.removeObject(forKey: stepsKey)
        UserDefaults.standard.removeObject(forKey: completedKey)
    }

    /// Entrega una sola vez las series marcadas fuera de la app, en milisegundos.
    static func drain() -> [Double] {
        let completed = UserDefaults.standard.array(forKey: completedKey) as? [Double] ?? []
        UserDefaults.standard.removeObject(forKey: completedKey)
        return completed
    }

    @available(iOS 16.2, *)
    static func completeSet(sessionId: String) async {
        let defaults = UserDefaults.standard
        guard let activity = Activity<WorkoutAttributes>.activities.first(where: { $0.attributes.sessionId == sessionId }),
              let data = defaults.data(forKey: stepsKey),
              var steps = try? JSONDecoder().decode([WorkoutStep].self, from: data), !steps.isEmpty else { return }
        let now = Date()
        var completed = defaults.array(forKey: completedKey) as? [Double] ?? []
        // Un doble toque no puede contar dos series.
        if let last = completed.last, now.timeIntervalSince1970 * 1000 - last < 3000 { return }
        let step = steps.removeFirst()
        completed.append(now.timeIntervalSince1970 * 1000)
        defaults.set(completed, forKey: completedKey)
        store(steps: steps)

        var state = activity.content.state
        let restEnd = step.restSeconds > 0 ? now.addingTimeInterval(step.restSeconds) : nil
        state.exerciseName = step.exerciseName
        state.detail = step.detail
        state.exerciseNumber = step.exerciseNumber
        state.actionLabel = step.actionLabel
        state.restStart = restEnd == nil ? nil : now
        state.restEnd = restEnd
        await activity.update(ActivityContent(state: state, staleDate: restEnd ?? now.addingTimeInterval(3 * 60 * 60)))

        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers: [restNotice])
        guard step.restSeconds > 1 else { return }
        let content = UNMutableNotificationContent()
        content.title = state.text("Descanso terminado", "Rest is over")
        content.body = "\(step.exerciseName) · \(step.detail)"
        content.sound = .vitamate
        content.threadIdentifier = "vitamate.workout"
        content.userInfo = ["cap_extra": ["path": "/entrenar?sesion=1"]]
        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: step.restSeconds, repeats: false)
        try? await center.add(UNNotificationRequest(identifier: restNotice, content: content, trigger: trigger))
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
