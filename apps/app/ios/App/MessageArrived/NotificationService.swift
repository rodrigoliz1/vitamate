import UserNotifications

/// Cuando llega un mensaje con la app cerrada, el teléfono le confirma al servidor que ya lo tiene:
/// es lo que le pinta la segunda palomita a quien lo mandó. No lee ni cambia el mensaje.
final class NotificationService: UNNotificationServiceExtension {
    private var show: ((UNNotificationContent) -> Void)?
    private var content: UNNotificationContent?
    private var task: URLSessionDataTask?

    override func didReceive(_ request: UNNotificationRequest, withContentHandler contentHandler: @escaping (UNNotificationContent) -> Void) {
        show = contentHandler
        content = request.content
        guard let receipt = request.content.userInfo["receipt"] as? [String: String], let message = receipt["message"], let key = receipt["key"],
              let address = Bundle.main.object(forInfoDictionaryKey: "ReceiptAddress") as? String, let url = URL(string: address), let body = try? JSONEncoder().encode(["message": message]) else { finish(); return }
        // La notificación no espera a una red lenta.
        var confirm = URLRequest(url: url, timeoutInterval: 6)
        confirm.httpMethod = "POST"
        confirm.setValue("application/json", forHTTPHeaderField: "Content-Type")
        confirm.setValue(key, forHTTPHeaderField: "X-Message-Key")
        confirm.httpBody = body
        task = URLSession.shared.dataTask(with: confirm) { [weak self] _, _, _ in DispatchQueue.main.async { self?.finish() } }
        task?.resume()
    }

    override func serviceExtensionTimeWillExpire() { finish() }

    private func finish() {
        guard let show, let content else { return }
        self.show = nil
        show(content)
    }
}
