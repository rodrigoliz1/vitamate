import Capacitor
import UIKit
import UserNotifications

/// El pastillero del iPhone. Programa los avisos y guarda lo que se contesta desde la notificación,
/// aunque la app esté cerrada; la app lo registra en la cuenta cuando se abre.
final class PillBox {
    static let shared = PillBox()
    static let changed = Notification.Name("vitamate.pills.changed")
    static let category = "VITAMATE_PILLS"
    private static let planKey = "vitamate.pills.plan", queueKey = "vitamate.pills.queue", snoozeKey = "vitamate.pills.snoozed"
    private let defaults = UserDefaults.standard
    private let lane = DispatchQueue(label: "mx.vitamate.pills")
    private let center = UNUserNotificationCenter.current()

    private var plan: PillPlan? { defaults.data(forKey: Self.planKey).flatMap { try? JSONDecoder().decode(PillPlan.self, from: $0) } }
    private var queue: [[String: String]] {
        get { defaults.array(forKey: Self.queueKey) as? [[String: String]] ?? [] }
        set { defaults.set(newValue, forKey: Self.queueKey) }
    }

    // MARK: Desde la app

    /// Sin plan (sesión cerrada) no queda ningún aviso.
    func publish(_ text: String, done: @escaping () -> Void) {
        lane.async {
            if text.isEmpty {
                for key in [Self.planKey, Self.queueKey, Self.snoozeKey] { self.defaults.removeObject(forKey: key) }
            } else if let data = text.data(using: .utf8), let next = try? JSONDecoder().decode(PillPlan.self, from: data) {
                if let plan = self.plan, plan.owner != next.owner { self.queue = []; self.defaults.removeObject(forKey: Self.snoozeKey) }
                self.defaults.set(data, forKey: Self.planKey)
            }
            self.sync(done)
        }
    }

    func pending(_ reply: @escaping ([[String: String]]) -> Void) { lane.async { reply(self.queue) } }
    /// Se borra hasta que la app ya lo guardó en la cuenta.
    func forget(_ ids: [String]) { lane.async { self.queue = self.queue.filter { !ids.contains($0["id"] ?? "") } } }

    /// iOS dio tiempo en segundo plano: se alcanzan a programar los siguientes.
    func refresh(done: @escaping () -> Void) { lane.async { self.sync(done) } }

    // MARK: Desde la notificación

    /// Devuelve `false` si la respuesta es de otra parte de la app.
    func handle(_ response: UNNotificationResponse, done: @escaping () -> Void) -> Bool {
        let request = response.notification.request, info = request.content.userInfo, action = response.actionIdentifier
        let delivered = response.notification.date
        if request.content.categoryIdentifier == Self.category {
            guard ["TAKEN", "LATER", "SKIP"].contains(action), let doses = info["pillDoses"] as? [String], let time = info["pillTime"] as? String else { return false }
            let day = info["pillDay"] as? String ?? PillSchedule.day(delivered, .current)
            lane.async {
                if action == "LATER" {
                    var snoozed = self.snoozed
                    snoozed["\(time)|\(day)"] = Date().timeIntervalSince1970 + PillSchedule.snooze
                    self.defaults.set(snoozed, forKey: Self.snoozeKey)
                } else {
                    let known = self.answered
                    for dose in doses where !known.contains(PillSchedule.key(dose, time, day)) { self.keep(["kind": "dose", "reminder": dose, "time": time, "day": day, "outcome": action == "TAKEN" ? "completed" : "skipped"]) }
                }
                self.sync { done(); self.tell() }
            }
            return true
        }
        guard action == "COMPLETE" || action == "WATER", let extra = info["cap_extra"] as? [String: Any], let reminder = extra["reminderId"] as? String else { return false }
        lane.async {
            self.keep(["kind": action == "WATER" ? "water" : "dose", "reminder": reminder, "time": extra["time"] as? String ?? "", "day": PillSchedule.day(delivered, .current), "outcome": "completed"])
            done()
            self.tell()
        }
        return true
    }

    private func keep(_ item: [String: String]) {
        guard let owner = plan?.owner else { return }
        queue = Array((queue + [item.merging(["id": UUID().uuidString.lowercased(), "owner": owner, "at": ISO8601DateFormatter().string(from: Date())]) { old, _ in old }]).suffix(300))
    }
    private func tell() { NotificationCenter.default.post(name: Self.changed, object: nil) }

    private var snoozed: [String: Double] {
        let old = Date().timeIntervalSince1970 - 86_400
        return (defaults.dictionary(forKey: Self.snoozeKey) as? [String: Double] ?? [:]).filter { $0.value > old }
    }
    /// Lo que la cuenta ya sabe, más lo que se contestó y todavía no le llega.
    private var answered: Set<String> {
        Set(plan?.answered ?? []).union(queue.filter { $0["kind"] == "dose" }.map { PillSchedule.key($0["reminder"] ?? "", $0["time"] ?? "", $0["day"] ?? "") })
    }

    // MARK: Avisos

    /// Corre en `lane`; espera a iOS para que dos cambios seguidos no se encimen.
    private func sync(_ done: @escaping () -> Void) {
        let plan = self.plan, answered = self.answered, snoozed = self.snoozed
        let alerts = plan.map { PillSchedule.alerts($0, answered: answered, snoozed: snoozed, now: Date(), calendar: .current) } ?? []
        let wait = DispatchGroup()
        wait.enter()
        center.getPendingNotificationRequests { requests in
            self.center.removePendingNotificationRequests(withIdentifiers: requests.map(\.identifier).filter { $0.hasPrefix("pill.") })
            wait.leave()
        }
        wait.enter()
        center.getDeliveredNotifications { shown in
            // Lo contestado no se queda en la pantalla bloqueada.
            let old = shown.filter { notice in
                let info = notice.request.content.userInfo
                guard notice.request.identifier.hasPrefix("pill.") else { return false }
                guard plan != nil, let doses = info["pillDoses"] as? [String], let time = info["pillTime"] as? String else { return true }
                let day = info["pillDay"] as? String ?? PillSchedule.day(notice.date, .current)
                return snoozed["\(time)|\(day)"].map { $0 > Date().timeIntervalSince1970 } == true || doses.allSatisfy { answered.contains(PillSchedule.key($0, time, day)) }
            }
            self.center.removeDeliveredNotifications(withIdentifiers: old.map(\.request.identifier))
            wait.leave()
        }
        // Los botones se juntan en un solo lugar: iOS reemplaza la lista completa cada vez.
        let texts = plan?.texts, reply = QuickReply.shared.option
        wait.enter()
        center.getNotificationCategories { known in
            var mine: Set<UNNotificationCategory> = []
            if let reply { mine.insert(reply) }
            if let texts {
                mine.insert(UNNotificationCategory(identifier: Self.category, actions: [
                    UNNotificationAction(identifier: "TAKEN", title: texts.take),
                    UNNotificationAction(identifier: "LATER", title: texts.later),
                    UNNotificationAction(identifier: "SKIP", title: texts.skip)
                ], intentIdentifiers: [], hiddenPreviewsBodyPlaceholder: texts.dueMany))
            }
            let kept = known.filter { $0.identifier != QuickReply.category && (texts == nil || $0.identifier != Self.category) }
            self.center.setNotificationCategories(kept.union(mine))
            wait.leave()
        }
        _ = wait.wait(timeout: .now() + 5)
        let adding = DispatchGroup()
        for alert in alerts {
            let content = UNMutableNotificationContent()
            content.title = alert.title
            content.body = alert.body
            content.sound = .vitamate
            content.categoryIdentifier = Self.category
            content.threadIdentifier = "vitamate.medication"
            content.interruptionLevel = .timeSensitive
            content.relevanceScore = 1
            var info: [String: Any] = ["pillDoses": alert.doses, "pillTime": alert.time, "cap_extra": ["path": "/pastillero"]]
            if let day = alert.day { info["pillDay"] = day }
            content.userInfo = info
            adding.enter()
            center.add(UNNotificationRequest(identifier: alert.id, content: content, trigger: UNCalendarNotificationTrigger(dateMatching: alert.when, repeats: alert.repeats))) { _ in adding.leave() }
        }
        _ = adding.wait(timeout: .now() + 8)
        done()
    }
}

/// Recibe las notificaciones antes que la interfaz: «Ya me las tomé» funciona con la app cerrada.
/// Lo que no es suyo pasa a Capacitor, como siempre.
final class NoticeDesk: NSObject, UNUserNotificationCenterDelegate {
    static let shared = NoticeDesk()
    /// La persona está leyendo el chat de VITACOACH: su respuesta ya se ve ahí.
    var coachOpen = false
    private weak var next: UNUserNotificationCenterDelegate?
    /// Lo que se tocó antes de que la interfaz estuviera lista.
    private var early: [UNNotificationResponse] = []

    func start() { UNUserNotificationCenter.current().delegate = self }

    /// Capacitor se pone a sí mismo al abrir: se queda detrás de este.
    func settle() {
        let center = UNUserNotificationCenter.current()
        if center.delegate !== self { next = center.delegate; center.delegate = self }
        let waiting = early
        early = []
        for response in waiting { next?.userNotificationCenter?(center, didReceive: response, withCompletionHandler: {}) }
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification, withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        let content = notification.request.content
        if content.categoryIdentifier == PillBox.category { return completionHandler([.banner, .list, .sound]) }
        if content.threadIdentifier == "vitamate.coach", coachOpen { return completionHandler([]) }
        // «Vuelve» no tiene sentido con la app abierta.
        if content.threadIdentifier == "vitamate.nudge" { return completionHandler([]) }
        if next?.userNotificationCenter?(center, willPresent: notification, withCompletionHandler: completionHandler) == nil { completionHandler([.banner, .list, .sound]) }
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse, withCompletionHandler completionHandler: @escaping () -> Void) {
        let finish = { DispatchQueue.main.async(execute: completionHandler) }
        if PillBox.shared.handle(response, done: finish) || QuickReply.shared.handle(response, done: finish) { return }
        if next?.userNotificationCenter?(center, didReceive: response, withCompletionHandler: completionHandler) == nil { early.append(response); completionHandler() }
    }
}

@objc(PillBoxPlugin)
final class PillBoxPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "PillBoxPlugin"
    let jsName = "PillBox"
    let pluginMethods: [CAPPluginMethod] = ["publish", "pending", "done", "coach"].map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }

    override func load() { NotificationCenter.default.addObserver(self, selector: #selector(changed), name: PillBox.changed, object: nil) }
    @objc private func changed() { notifyListeners("pills", data: [:]) }

    @objc func publish(_ call: CAPPluginCall) { PillBox.shared.publish(call.getString("plan") ?? "") { call.resolve() } }
    @objc func pending(_ call: CAPPluginCall) { PillBox.shared.pending { call.resolve(["items": $0]) } }
    @objc func done(_ call: CAPPluginCall) { PillBox.shared.forget((call.getArray("ids") ?? []).compactMap { $0 as? String }); call.resolve() }
    @objc func coach(_ call: CAPPluginCall) {
        let open = call.getBool("open") ?? false
        DispatchQueue.main.async { NoticeDesk.shared.coachOpen = open; call.resolve() }
    }
}
