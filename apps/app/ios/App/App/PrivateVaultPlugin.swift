import Capacitor
import UIKit

/// Guarda los registros de VITACYCLE en un archivo que iOS mantiene cifrado mientras el iPhone está bloqueado
/// y que no entra a iCloud ni a las copias de la computadora. También tapa la pantalla en el selector de apps.
@objc(PrivateVaultPlugin)
final class PrivateVaultPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "PrivateVaultPlugin"
    let jsName = "PrivateVault"
    let pluginMethods: [CAPPluginMethod] = ["read", "write", "remove", "shield"].map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }

    /// Una sola fila: dos escrituras seguidas nunca se cruzan.
    private let queue = DispatchQueue(label: "mx.vitamate.vault")
    private var shielded = false
    private var cover: UIView?

    override func load() {
        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(hide), name: UIApplication.willResignActiveNotification, object: nil)
        center.addObserver(self, selector: #selector(reveal), name: UIApplication.didBecomeActiveNotification, object: nil)
    }

    private func file(_ call: CAPPluginCall) throws -> URL {
        // El nombre es el identificador de la cuenta: nada de rutas.
        guard let name = call.getString("name"), name.range(of: "^[A-Za-z0-9-]{1,64}$", options: .regularExpression) != nil else { throw CocoaError(.fileNoSuchFile) }
        var folder = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true).appendingPathComponent("vault", isDirectory: true)
        if !FileManager.default.fileExists(atPath: folder.path) {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true, attributes: [.protectionKey: FileProtectionType.complete])
        }
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try folder.setResourceValues(values)
        return folder.appendingPathComponent(name + ".json")
    }
    private func run(_ call: CAPPluginCall, _ work: @escaping (URL) throws -> PluginCallResultData) {
        queue.async {
            // El error no dice qué había dentro.
            do { call.resolve(try work(try self.file(call))) } catch { call.reject("No se pudo abrir el archivo privado.", "VAULT") }
        }
    }

    @objc func read(_ call: CAPPluginCall) {
        run(call) { url in
            guard FileManager.default.fileExists(atPath: url.path) else { return ["text": NSNull()] }
            return ["text": try String(contentsOf: url, encoding: .utf8)]
        }
    }
    @objc func write(_ call: CAPPluginCall) {
        guard let text = call.getString("text") else { return call.reject("Falta el contenido.") }
        run(call) { url in
            try Data(text.utf8).write(to: url, options: [.atomic, .completeFileProtection])
            return [:]
        }
    }
    @objc func remove(_ call: CAPPluginCall) {
        run(call) { url in
            if FileManager.default.fileExists(atPath: url.path) { try FileManager.default.removeItem(at: url) }
            return [:]
        }
    }
    @objc func shield(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        DispatchQueue.main.async {
            self.shielded = on
            if !on { self.reveal() }
            call.resolve()
        }
    }

    @objc private func hide() {
        guard shielded, cover == nil, let window = bridge?.viewController?.view.window else { return }
        let view = UIVisualEffectView(effect: UIBlurEffect(style: .systemThickMaterial))
        view.frame = window.bounds
        view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.backgroundColor = .systemBackground
        window.addSubview(view)
        cover = view
    }
    @objc private func reveal() {
        cover?.removeFromSuperview()
        cover = nil
    }
}
