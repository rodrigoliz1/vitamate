import Capacitor
import LocalAuthentication

/// Pide Face ID, Touch ID o el código del iPhone antes de enseñar el registro privado.
@objc(DeviceLockPlugin)
public final class DeviceLockPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "DeviceLockPlugin"
    public let jsName = "DeviceLock"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "verify", returnType: CAPPluginReturnPromise)
    ]

    @objc func available(_ call: CAPPluginCall) {
        call.resolve(["available": LAContext().canEvaluatePolicy(.deviceOwnerAuthentication, error: nil)])
    }

    @objc func verify(_ call: CAPPluginCall) {
        let context = LAContext()
        let reason = call.getString("reason") ?? "VITAMATE"
        guard context.canEvaluatePolicy(.deviceOwnerAuthentication, error: nil) else {
            call.resolve(["ok": false])
            return
        }
        context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: reason) { ok, _ in
            call.resolve(["ok": ok])
        }
    }
}
