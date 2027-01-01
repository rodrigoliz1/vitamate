import ActivityKit
import Capacitor
import UIKit
import UserNotifications

/// Lleva el entrenamiento abierto a la Dynamic Island y a la pantalla bloqueada,
/// y programa avisos de continuidad mientras la app está en segundo plano.
@objc(WorkoutActivityPlugin)
final class WorkoutActivityPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "WorkoutActivityPlugin"
    let jsName = "WorkoutActivity"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "sync", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "drainSets", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "end", returnType: CAPPluginReturnPromise)
    ]

    private struct Session {
        let id: String
        let title: String
        let exerciseName: String
        let detail: String
        let exerciseNumber: Int
        let exerciseTotal: Int
        let timerStart: Date
        let pausedAt: Date?
        let restStart: Date?
        let restEnd: Date?
        let actionLabel: String?
        let english: Bool

        func text(_ spanish: String, _ english: String) -> String {
            self.english ? english : spanish
        }
    }

    /// Minutos tras salir de la app. Se detiene a las dos horas para no insistir.
    private static let reminderMinutes = [10, 20, 35, 50, 75, 100, 120]
    private static let forgottenAfter: TimeInterval = 3 * 60 * 60
    private static let restNotice = WorkoutRemote.restNotice
    private static var noticeIds: [String] {
        reminderMinutes.map { "vitamate.workout.\($0)" } + [restNotice]
    }

    private var session: Session?
    /// Encadena las operaciones para que un cierre nunca adelante a un inicio.
    private var queue: Task<Void, Never>?

    override func load() {
        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(didEnterBackground), name: UIApplication.didEnterBackgroundNotification, object: nil)
        center.addObserver(self, selector: #selector(willEnterForeground), name: UIApplication.willEnterForegroundNotification, object: nil)
        clearNotices()
    }

    @objc func sync(_ call: CAPPluginCall) {
        guard let id = call.getString("sessionId"), let exerciseName = call.getString("exerciseName") else {
            call.reject("Faltan datos de la sesión.")
            return
        }
        let now = Date()
        let restEnd = call.getDouble("restEndsAt").map { Date(timeIntervalSince1970: $0 / 1000) }
        let session = Session(
            id: id,
            title: call.getString("title") ?? "Entrenamiento",
            exerciseName: exerciseName,
            detail: call.getString("detail") ?? "",
            exerciseNumber: call.getInt("exerciseNumber") ?? 1,
            exerciseTotal: max(1, call.getInt("exerciseTotal") ?? 1),
            timerStart: now.addingTimeInterval(-(call.getDouble("elapsedSeconds") ?? 0)),
            pausedAt: call.getBool("paused") == true ? now : nil,
            restStart: restEnd?.addingTimeInterval(-(call.getDouble("restSeconds") ?? 0)),
            restEnd: restEnd,
            actionLabel: call.getString("actionLabel"),
            english: call.getString("language") == "en"
        )
        WorkoutRemote.store(steps: (call.getArray("steps") ?? []).compactMap { value in
            guard let step = value as? JSObject, let name = step["exerciseName"] as? String else { return nil }
            return WorkoutStep(
                exerciseName: name,
                detail: step["detail"] as? String ?? "",
                exerciseNumber: (step["exerciseNumber"] as? NSNumber)?.intValue ?? 1,
                restSeconds: (step["restSeconds"] as? NSNumber)?.doubleValue ?? 0,
                actionLabel: step["actionLabel"] as? String
            )
        })
        WorkoutRemote.store(current: .init(id: id, title: session.title, exercise: exerciseName, detail: session.detail, number: session.exerciseNumber, total: session.exerciseTotal, timerStart: session.timerStart, paused: session.pausedAt != nil, restStart: session.restStart, restEnd: restEnd, action: session.pausedAt == nil ? session.actionLabel : nil, english: session.english))
        DispatchQueue.main.async {
            self.session = session
            // Al bloquear justo después de un cambio, la app ya puede estar atrás.
            if UIApplication.shared.applicationState == .background { self.scheduleNotices() }
            self.enqueue {
                call.resolve(["liveActivity": await Self.present(session)])
            }
        }
    }

    /// Series marcadas desde la pantalla bloqueada mientras la app estaba atrás.
    @objc func drainSets(_ call: CAPPluginCall) {
        call.resolve(["completedAt": WorkoutRemote.drain()])
    }

    @objc func end(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.session = nil
            WorkoutRemote.reset()
            self.clearNotices()
            self.enqueue {
                await Self.dismissAll()
                call.resolve()
            }
        }
    }

    private func enqueue(_ work: @escaping () async -> Void) {
        let previous = queue
        queue = Task {
            await previous?.value
            await work()
        }
    }

    // MARK: Live Activity

    private static func present(_ session: Session) async -> Bool {
        guard #available(iOS 16.2, *), ActivityAuthorizationInfo().areActivitiesEnabled else { return false }
        let state = WorkoutAttributes.ContentState(
            exerciseName: session.exerciseName,
            detail: session.detail,
            exerciseNumber: session.exerciseNumber,
            exerciseTotal: session.exerciseTotal,
            timerStart: session.timerStart,
            pausedAt: session.pausedAt,
            restStart: session.restStart,
            restEnd: session.restEnd,
            actionLabel: session.pausedAt == nil ? session.actionLabel : nil,
            english: session.english
        )
        // Al caducar, iOS redibuja sin que la app despierte: así cambia de
        // «Descanso» a «Tu turno», o pregunta si la sesión quedó olvidada.
        let content = ActivityContent(state: state, staleDate: session.restEnd ?? Date().addingTimeInterval(forgottenAfter))
        var current: Activity<WorkoutAttributes>?
        for activity in Activity<WorkoutAttributes>.activities {
            if activity.attributes.sessionId == session.id, activity.activityState == .active || activity.activityState == .stale {
                current = activity
            } else {
                await activity.end(nil, dismissalPolicy: .immediate)
            }
        }
        if let current {
            await current.update(content)
            return true
        }
        do {
            _ = try Activity.request(attributes: WorkoutAttributes(sessionId: session.id, title: session.title), content: content)
            return true
        } catch {
            CAPLog.print("WorkoutActivity: \(error.localizedDescription)")
            return false
        }
    }

    private static func dismissAll() async {
        guard #available(iOS 16.2, *) else { return }
        for activity in Activity<WorkoutAttributes>.activities {
            await activity.end(nil, dismissalPolicy: .immediate)
        }
    }

    // MARK: Avisos de continuidad

    @objc private func didEnterBackground() { scheduleNotices() }
    @objc private func willEnterForeground() { clearNotices() }

    private func clearNotices() {
        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers: Self.noticeIds)
        center.removeDeliveredNotifications(withIdentifiers: Self.noticeIds)
    }

    private func scheduleNotices() {
        guard let session else { return }
        clearNotices()
        if let restEnd = session.restEnd {
            let seconds = restEnd.timeIntervalSinceNow
            if seconds > 1 {
                notify(id: Self.restNotice, after: seconds, title: session.text("Descanso terminado", "Rest is over"), body: "\(session.exerciseName) · \(session.detail)")
            }
        }
        if session.pausedAt != nil {
            notify(id: "vitamate.workout.20", after: 20 * 60, title: session.text("Tu entrenamiento está en pausa", "Your workout is paused"), body: session.text("Retómalo cuando quieras o termínalo para guardar tu avance.", "Pick it up whenever you like, or finish it to save your progress."))
            return
        }
        let active = Int(Date().timeIntervalSince(session.timerStart) / 60)
        for minutes in Self.reminderMinutes {
            let last = minutes == Self.reminderMinutes.last
            notify(
                id: "vitamate.workout.\(minutes)",
                after: TimeInterval(minutes * 60),
                title: last ? session.text("¿Ya terminaste de entrenar?", "Finished training?") : session.text("Tu entrenamiento sigue abierto", "Your workout is still open"),
                body: last
                    ? session.text("Abre VITAMATE para guardar \(session.title).", "Open VITAMATE to save \(session.title).")
                    : session.text("Llevas \(active + minutes) min. Sigues en \(session.exerciseName), \(session.detail.lowercased()).", "\(active + minutes) min so far. You're on \(session.exerciseName), \(session.detail.lowercased()).")
            )
        }
    }

    private func notify(id: String, after seconds: TimeInterval, title: String, body: String) {
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        content.sound = .vitamate
        content.threadIdentifier = "vitamate.workout"
        // Formato que entiende el plugin de notificaciones de Capacitor al tocar el aviso.
        content.userInfo = ["cap_extra": ["path": "/entrenar?sesion=1"]]
        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: seconds, repeats: false)
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: id, content: content, trigger: trigger))
    }
}
