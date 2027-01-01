import Capacitor
import CallKit
import UIKit

/// Lo que una llamada necesita del teléfono: que suene como llamada y que la pantalla no se apague
/// sola, porque al bloquearse se cortaría la cámara.
@objc(CallAidPlugin)
public final class CallAidPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "CallAidPlugin"
    public let jsName = "CallAid"
    public let pluginMethods: [CAPPluginMethod] = ["awake", "ring", "over", "hold", "state"].map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }

    public override func load() {
        NotificationCenter.default.addObserver(self, selector: #selector(changed), name: IncomingCalls.changed, object: nil)
    }
    @objc private func changed() { notifyListeners("change", data: [:]) }

    @objc func awake(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        DispatchQueue.main.async {
            UIApplication.shared.isIdleTimerDisabled = on
            call.resolve()
        }
    }
    /// «shown» falso: ya se atendió en este teléfono. Si iOS no deja mostrarla, falla y suena dentro de la app.
    @objc func ring(_ call: CAPPluginCall) {
        guard let id = call.getString("id")?.lowercased(), let name = call.getString("name") else { call.reject("Falta la llamada."); return }
        Task { @MainActor in
            IncomingCalls.shared.ring(id: id, name: name) { result in
                switch result {
                case .success(let shown): call.resolve(["shown": shown])
                case .failure(let error): call.reject(error.localizedDescription)
                }
            }
        }
    }
    @objc func over(_ call: CAPPluginCall) {
        let id = call.getString("id")?.lowercased() ?? ""
        Task { @MainActor in IncomingCalls.shared.over(id: id); call.resolve() }
    }
    @objc func hold(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        Task { @MainActor in IncomingCalls.shared.hold(on); call.resolve() }
    }
    @objc func state(_ call: CAPPluginCall) {
        Task { @MainActor in call.resolve(IncomingCalls.shared.take()) }
    }
}
