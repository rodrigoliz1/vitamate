import BackgroundTasks
import Capacitor
import Security
import UIKit
import UserNotifications

struct SocialNotice: Decodable, Sendable {
    let id: String
    let title: String
    let body: String
    let path: String
    let thread: String
    /// A quién se contesta sin abrir la app.
    var chat: String?
    var temporary: Bool?
}

/// Revisa la bandeja de Amigos cuando la app no está al frente y la convierte en
/// notificaciones normales de iOS. No depende de APNs: iOS decide cuándo dar
/// tiempo en segundo plano, así que estos avisos pueden tardar.
@MainActor
final class SocialInbox {
    static let shared = SocialInbox()
    private static let taskIdentifier = "mx.vitamate.app.inbox"
    private static let addressKey = "vitamate.social-inbox.url"
    /// Al salir de la app, iOS concede unos segundos: se revisa varias veces.
    private static let farewellChecks: [UInt64] = [3, 7, 12]

    private struct Reply: Decodable, Sendable {
        let notices: [SocialNotice]
        let badge: Int?
    }

    private var farewell: Task<Void, Never>?
    private var farewellTime: UIBackgroundTaskIdentifier = .invalid

    /// Debe llamarse antes de que termine de abrir la app.
    func start() {
        BGTaskScheduler.shared.register(forTaskWithIdentifier: Self.taskIdentifier, using: .main) { task in
            MainActor.assumeIsolated { SocialInbox.shared.run(task) }
        }
        let center = NotificationCenter.default
        center.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { _ in
            MainActor.assumeIsolated { SocialInbox.shared.leave() }
        }
        center.addObserver(forName: UIApplication.willEnterForegroundNotification, object: nil, queue: .main) { _ in
            MainActor.assumeIsolated { SocialInbox.shared.endFarewell() }
        }
    }

    var isConfigured: Bool { InboxKey.read() != nil && UserDefaults.standard.string(forKey: Self.addressKey) != nil }

    /// Dónde está la bandeja y con qué llave se pide.
    var address: (URL, String)? {
        guard let token = InboxKey.read(), let text = UserDefaults.standard.string(forKey: Self.addressKey), let url = URL(string: text) else { return nil }
        return (url, token)
    }

    func configure(address: String, token: String) -> Bool {
        guard InboxKey.save(token) else { return false }
        UserDefaults.standard.set(address, forKey: Self.addressKey)
        return true
    }

    func clear() {
        endFarewell()
        BGTaskScheduler.shared.cancel(taskRequestWithIdentifier: Self.taskIdentifier)
        InboxKey.delete()
        QuickReply.shared.clear()
        UserDefaults.standard.removeObject(forKey: Self.addressKey)
        Task {
            // Lo que ya estaba en la pantalla bloqueada tampoco se queda.
            let center = UNUserNotificationCenter.current()
            let shown = await center.deliveredNotifications().map(\.request.identifier).filter { $0.hasPrefix("social.") }
            center.removeDeliveredNotifications(withIdentifiers: shown)
        }
    }

    /// Devuelve los que iOS aceptó: los demás vuelven a intentarse.
    @discardableResult
    func post(_ notices: [SocialNotice], badge: Int?) async -> [String] {
        var shown: [String] = []
        let center = UNUserNotificationCenter.current()
        for notice in notices {
            let content = UNMutableNotificationContent()
            content.title = notice.title
            content.body = notice.body
            content.sound = .vitamate
            content.threadIdentifier = notice.thread
            content.userInfo = ["cap_extra": ["path": notice.path]]
            if let chat = notice.chat {
                content.categoryIdentifier = QuickReply.category
                content.userInfo = ["cap_extra": ["path": notice.path], "chat": chat, "temporary": notice.temporary ?? false]
            }
            if let badge { content.badge = NSNumber(value: badge) }
            // El id del aviso evita repetirlo.
            if (try? await center.add(UNNotificationRequest(identifier: "social.\(notice.id)", content: content, trigger: nil))) != nil { shown.append(notice.id) }
        }
        return shown
    }

    func setBadge(_ count: Int) {
        if #available(iOS 16.0, *) { UNUserNotificationCenter.current().setBadgeCount(count) } else { UIApplication.shared.applicationIconBadgeNumber = count }
    }

    private func schedule() {
        guard isConfigured else { return }
        let request = BGAppRefreshTaskRequest(identifier: Self.taskIdentifier)
        request.earliestBeginDate = Date(timeIntervalSinceNow: 15 * 60)
        try? BGTaskScheduler.shared.submit(request)
    }

    private func run(_ task: BGTask) {
        schedule()
        let work = Task {
            await withCheckedContinuation { done in PillBox.shared.refresh { done.resume() } }
            let succeeded = await check()
            task.setTaskCompleted(success: succeeded)
        }
        task.expirationHandler = { work.cancel() }
    }

    private func leave() {
        schedule()
        // Otra parte de la app puede haber reemplazado los botones de las notificaciones.
        PillBox.shared.refresh {}
        guard isConfigured, farewell == nil else { return }
        farewellTime = UIApplication.shared.beginBackgroundTask(withName: "Avisos de Amigos") {
            MainActor.assumeIsolated { SocialInbox.shared.endFarewell() }
        }
        guard farewellTime != .invalid else { return }
        farewell = Task {
            for delay in Self.farewellChecks {
                try? await Task.sleep(nanoseconds: delay * 1_000_000_000)
                if Task.isCancelled { return }
                _ = await check()
            }
            endFarewell()
        }
    }

    private func endFarewell() {
        farewell?.cancel()
        farewell = nil
        guard farewellTime != .invalid else { return }
        UIApplication.shared.endBackgroundTask(farewellTime)
        farewellTime = .invalid
    }

    private func confirm(_ ids: [String], url: URL, token: String) async {
        var request = URLRequest(url: url.appendingPathComponent("shown"), timeoutInterval: 10)
        request.httpMethod = "POST"
        request.setValue("Inbox \(token)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try? JSONEncoder().encode(["ids": ids])
        _ = try? await URLSession.shared.data(for: request)
    }

    private func check() async -> Bool {
        // Con la app al frente, los avisos los pide y muestra la propia app.
        guard UIApplication.shared.applicationState == .background,
              let token = InboxKey.read(),
              let address = UserDefaults.standard.string(forKey: Self.addressKey), let url = URL(string: address) else { return true }
        // Sin permiso no se toma nada: se queda en la bandeja.
        let settings = await UNUserNotificationCenter.current().notificationSettings()
        guard settings.authorizationStatus == .authorized || settings.authorizationStatus == .provisional else { return true }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
        request.setValue("Inbox \(token)", forHTTPHeaderField: "Authorization")
        // El servidor los aparta y espera la confirmación: si se corta la red, vuelven.
        request.setValue("1", forHTTPHeaderField: "X-Vitamate-Confirm")
        guard let (data, response) = try? await URLSession.shared.data(for: request), let status = (response as? HTTPURLResponse)?.statusCode else { return false }
        if status == 401 { clear(); return true }
        guard status == 200, let reply = try? JSONDecoder().decode(Reply.self, from: data) else { return false }
        // Si la sesión cambió mientras respondía, esos avisos ya no son de aquí.
        guard InboxKey.read() == token else { return true }
        let accepted = await post(reply.notices, badge: reply.badge)
        if !accepted.isEmpty { await confirm(accepted, url: url, token: token) }
        return true
    }
}

/// La llave sólo permite pedir avisos. Se lee con el teléfono bloqueado, pero no
/// sale de este equipo ni de su respaldo.
private enum InboxKey {
    private static let query: [CFString: Any] = [kSecClass: kSecClassGenericPassword, kSecAttrService: "mx.vitamate.app.inbox", kSecAttrAccount: "social"]

    static func save(_ token: String) -> Bool {
        delete()
        var item = query
        item[kSecValueData] = Data(token.utf8)
        item[kSecAttrAccessible] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        return SecItemAdd(item as CFDictionary, nil) == errSecSuccess
    }

    static func read() -> String? {
        var item = query
        item[kSecReturnData] = true
        var result: CFTypeRef?
        guard SecItemCopyMatching(item as CFDictionary, &result) == errSecSuccess, let data = result as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    static func delete() { SecItemDelete(query as CFDictionary) }
}

@objc(SocialInboxPlugin)
final class SocialInboxPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "SocialInboxPlugin"
    let jsName = "SocialInbox"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "configure", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "allowReply", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "post", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setBadge", returnType: CAPPluginReturnPromise)
    ]

    @objc func status(_ call: CAPPluginCall) {
        Task { @MainActor in
            call.resolve(["configured": SocialInbox.shared.isConfigured, "backgroundRefresh": UIApplication.shared.backgroundRefreshStatus == .available])
        }
    }

    @objc func configure(_ call: CAPPluginCall) {
        guard let address = call.getString("url"), URL(string: address)?.host != nil, let token = call.getString("token"), !token.isEmpty else {
            call.reject("Faltan datos para activar los avisos.")
            return
        }
        Task { @MainActor in
            if SocialInbox.shared.configure(address: address, token: token) { call.resolve() } else { call.reject("No pudimos guardar la llave de avisos.") }
        }
    }

    @objc func allowReply(_ call: CAPPluginCall) {
        guard let user = call.getString("user"), let id = call.getString("id"), let secret = call.getString("secret"),
              let reply = call.getString("reply"), let send = call.getString("send"), let hint = call.getString("hint"), let failed = call.getString("failed"),
              QuickReply.shared.allow(.init(user: user, id: id, secret: secret), texts: .init(reply: reply, send: send, hint: hint, failed: failed)) else {
            call.reject("No pudimos activar las respuestas.")
            return
        }
        call.resolve()
    }

    @objc func clear(_ call: CAPPluginCall) {
        Task { @MainActor in
            SocialInbox.shared.clear()
            SocialInbox.shared.setBadge(0)
            call.resolve()
        }
    }

    @objc func post(_ call: CAPPluginCall) {
        let notices = (call.getArray("notices") ?? []).compactMap { item -> SocialNotice? in
            guard let item = item as? JSObject, let id = item["id"] as? String, let title = item["title"] as? String, let body = item["body"] as? String,
                  let path = item["path"] as? String, let thread = item["thread"] as? String else { return nil }
            return SocialNotice(id: id, title: title, body: body, path: path, thread: thread, chat: item["chat"] as? String, temporary: item["temporary"] as? Bool)
        }
        Task { @MainActor in
            await SocialInbox.shared.post(notices, badge: nil)
            call.resolve()
        }
    }

    @objc func setBadge(_ call: CAPPluginCall) {
        let count = max(0, call.getInt("count") ?? 0)
        // Al leer un chat, sus notificaciones también se retiran.
        let thread = call.getString("clearThread")
        Task { @MainActor in
            let center = UNUserNotificationCenter.current()
            SocialInbox.shared.setBadge(count)
            if let thread {
                let delivered = await center.deliveredNotifications().filter { $0.request.content.threadIdentifier == thread }
                center.removeDeliveredNotifications(withIdentifiers: delivered.map(\.request.identifier))
            }
            call.resolve()
        }
    }
}
