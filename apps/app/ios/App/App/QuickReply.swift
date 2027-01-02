import Security
import UIKit
import UserNotifications

/// Contestar un mensaje desde su notificación, aunque la app esté cerrada.
/// El texto se cifra aquí con la llave de la persona; el servidor nunca lo ve.
final class QuickReply {
    static let shared = QuickReply()
    static let category = "vitamate.message"
    private static let action = "REPLY", textsKey = "vitamate.reply.texts"
    private let defaults = UserDefaults.standard

    struct Texts: Codable { let reply: String; let send: String; let hint: String; let failed: String }
    private var texts: Texts? { defaults.data(forKey: Self.textsKey).flatMap { try? JSONDecoder().decode(Texts.self, from: $0) } }

    /// Sin llave no hay botón: no se ofrece algo que no va a salir. Con el teléfono bloqueado pide Face ID.
    var option: UNNotificationCategory? {
        guard let texts else { return nil }
        let reply = UNTextInputNotificationAction(identifier: Self.action, title: texts.reply, options: [.authenticationRequired], textInputButtonTitle: texts.send, textInputPlaceholder: texts.hint)
        return UNNotificationCategory(identifier: Self.category, actions: [reply], intentIdentifiers: [])
    }

    func allow(_ me: SealedReply.Identity, texts: Texts) -> Bool {
        guard ReplyKey.save(me), let data = try? JSONEncoder().encode(texts) else { return false }
        defaults.set(data, forKey: Self.textsKey)
        PillBox.shared.refresh {}
        return true
    }

    func clear() {
        ReplyKey.delete()
        defaults.removeObject(forKey: Self.textsKey)
        PillBox.shared.refresh {}
    }

    /// Devuelve `false` si la respuesta es de otra parte de la app.
    func handle(_ response: UNNotificationResponse, done: @escaping () -> Void) -> Bool {
        guard response.actionIdentifier == Self.action, let typed = (response as? UNTextInputNotificationResponse)?.userText else { return false }
        let content = response.notification.request.content
        let text = String(typed.trimmingCharacters(in: .whitespacesAndNewlines).prefix(2_000))
        guard !text.isEmpty, let chat = content.userInfo["chat"] as? String, UUID(uuidString: chat) != nil else { done(); return true }
        let temporary = content.userInfo["temporary"] as? Bool ?? false
        let (person, thread) = (content.title, content.threadIdentifier)
        Task { @MainActor in
            let time = UIApplication.shared.beginBackgroundTask(withName: "Responder")
            if let badge = await send(text, to: chat, temporary: temporary) {
                SocialInbox.shared.setBadge(badge)
                let center = UNUserNotificationCenter.current()
                let read = await center.deliveredNotifications().filter { $0.request.content.userInfo["chat"] as? String == chat }
                center.removeDeliveredNotifications(withIdentifiers: read.map(\.request.identifier))
            } else { await warn(text, person: person, chat: chat, temporary: temporary, thread: thread) }
            done()
            if time != .invalid { UIApplication.shared.endBackgroundTask(time) }
        }
        return true
    }

    private struct Keys: Decodable { let keys: [SealedReply.Key] }
    private struct Sent: Decodable { let badge: Int }
    private struct Message: Encodable { let id: String; let sealed: SealedReply.Envelope; let temporary: Bool }

    /// Nulo si no salió. El mismo id en cada intento: si sólo se perdió la respuesta, no se manda dos veces.
    @MainActor private func send(_ text: String, to chat: String, temporary: Bool) async -> Int? {
        guard let me = ReplyKey.read(), let (base, token) = SocialInbox.shared.address else { return nil }
        let place = base.appendingPathComponent("chats").appendingPathComponent(chat), id = UUID().uuidString.lowercased()
        func ask(_ path: String, _ body: Data? = nil) async throws -> (Data, Int) {
            var request = URLRequest(url: place.appendingPathComponent(path), cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 9)
            request.setValue("Inbox \(token)", forHTTPHeaderField: "Authorization")
            if let body { request.httpMethod = "POST"; request.httpBody = body; request.setValue("application/json", forHTTPHeaderField: "Content-Type") }
            let (data, response) = try await URLSession.shared.data(for: request)
            return (data, (response as? HTTPURLResponse)?.statusCode ?? 0)
        }
        for turn in 0..<2 {
            do {
                let (list, found) = try await ask("keys")
                if found >= 400 && found < 500 { return nil }
                let keys = try JSONDecoder().decode(Keys.self, from: list).keys
                let sealed = try SealedReply.seal(text, message: id, chat: chat, temporary: temporary, me: me, keys: keys)
                let (answer, status) = try await ask("messages", JSONEncoder().encode(Message(id: id, sealed: sealed, temporary: temporary)))
                if status == 200 { return (try? JSONDecoder().decode(Sent.self, from: answer).badge) ?? 0 }
                // 409: alguien cambió de llave; se vuelve a cerrar con la nueva.
                if status >= 400 && status < 500 && status != 409 { return nil }
            } catch is SealedReply.Failure { return nil } catch { /* Sin red: un intento más. */ }
            if turn == 0 { try? await Task.sleep(nanoseconds: 1_200_000_000) }
        }
        return nil
    }

    /// Lo escrito no se pierde: queda en un aviso que abre el chat y deja intentarlo otra vez.
    private func warn(_ text: String, person: String, chat: String, temporary: Bool, thread: String) async {
        let content = UNMutableNotificationContent()
        content.title = person
        content.body = "\(texts?.failed ?? "No se envió") «\(text.prefix(160))»"
        content.sound = .vitamate
        content.threadIdentifier = thread
        content.categoryIdentifier = Self.category
        content.userInfo = ["chat": chat, "temporary": temporary, "cap_extra": ["path": "/social/mensajes/\(chat)\(temporary ? "?temporal=1" : "")"]]
        try? await UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: "social.reply.\(UUID().uuidString)", content: content, trigger: nil))
    }
}

/// La llave de los chats, sólo en este iPhone y sólo con el teléfono desbloqueado.
private enum ReplyKey {
    private static let query: [CFString: Any] = [kSecClass: kSecClassGenericPassword, kSecAttrService: "mx.vitamate.app.reply", kSecAttrAccount: "chats"]

    static func save(_ me: SealedReply.Identity) -> Bool {
        guard let data = try? JSONEncoder().encode(me) else { return false }
        delete()
        var item = query
        item[kSecValueData] = data
        item[kSecAttrAccessible] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        return SecItemAdd(item as CFDictionary, nil) == errSecSuccess
    }
    static func read() -> SealedReply.Identity? {
        var item = query
        item[kSecReturnData] = true
        var result: CFTypeRef?
        guard SecItemCopyMatching(item as CFDictionary, &result) == errSecSuccess, let data = result as? Data else { return nil }
        return try? JSONDecoder().decode(SealedReply.Identity.self, from: data)
    }
    static func delete() { SecItemDelete(query as CFDictionary) }
}
