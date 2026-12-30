import Capacitor
import UIKit

/// Durante una llamada la pantalla no se apaga sola: al bloquearse se cortaría la cámara.
@objc(CallAidPlugin)
public final class CallAidPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "CallAidPlugin"
    public let jsName = "CallAid"
    public let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "awake", returnType: CAPPluginReturnPromise)]

    @objc func awake(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        DispatchQueue.main.async {
            UIApplication.shared.isIdleTimerDisabled = on
            call.resolve()
        }
    }
}
