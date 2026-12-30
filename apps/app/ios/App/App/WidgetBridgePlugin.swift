import Capacitor
import WidgetKit

/// Entrega a los widgets un resumen ya calculado y traducido por la app.
/// Vive solo en este iPhone, en el espacio que comparten la app y su extensión.
@objc(WidgetBridgePlugin)
final class WidgetBridgePlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "WidgetBridgePlugin"
    let jsName = "WidgetBridge"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "save", returnType: CAPPluginReturnPromise)]

    /// `summary` vacío (al cerrar sesión) borra todo lo que muestran los widgets.
    @objc func save(_ call: CAPPluginCall) {
        guard let store = UserDefaults(suiteName: "group.mx.vitamate.app") else { return call.resolve(["shared": false]) }
        if let summary = call.getString("summary"), !summary.isEmpty { store.set(Data(summary.utf8), forKey: "summary") } else { store.removeObject(forKey: "summary") }
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve(["shared": true])
    }
}
