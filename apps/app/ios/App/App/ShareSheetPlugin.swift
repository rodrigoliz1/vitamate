import Capacitor
import UIKit

/// Abre el menú de compartir de iOS con una imagen creada en la app o con un enlace.
@objc(ShareSheetPlugin)
final class ShareSheetPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "ShareSheetPlugin"
    let jsName = "ShareSheet"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "shareImage", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "shareLink", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "shareFile", returnType: CAPPluginReturnPromise)
    ]

    @objc func shareImage(_ call: CAPPluginCall) {
        guard let base64 = call.getString("base64"), let data = Data(base64Encoded: base64) else {
            call.reject("La imagen no es válida.")
            return
        }
        // Un archivo con nombre conserva el PNG y da vista previa en el menú.
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("VITAMATE.png")
        do { try data.write(to: url, options: .atomic) } catch {
            call.reject("No pudimos preparar la imagen.")
            return
        }
        present([url], for: call) { try? FileManager.default.removeItem(at: url) }
    }

    @objc func shareLink(_ call: CAPPluginCall) {
        guard let value = call.getString("url"), let url = URL(string: value), url.scheme == "https" else {
            call.reject("El enlace no es válido.")
            return
        }
        let text = call.getString("text") ?? ""
        present(text.isEmpty ? [url] : [text, url], for: call) {}
    }

    /// Archivo temporal protegido: se borra al cerrar el menú.
    @objc func shareFile(_ call: CAPPluginCall) {
        let binary = call.getString("base64").flatMap { Data(base64Encoded: $0) }
        guard let data = binary ?? call.getString("text").map({ Data($0.utf8) }), let name = call.getString("name"), name.range(of: "^[A-Za-z0-9._-]{1,60}$", options: .regularExpression) != nil else {
            call.reject("El archivo no es válido.")
            return
        }
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(name)
        do { try data.write(to: url, options: [.atomic, .completeFileProtection]) } catch {
            call.reject("No pudimos preparar el archivo.")
            return
        }
        present([url], for: call) { try? FileManager.default.removeItem(at: url) }
    }

    private func present(_ items: [Any], for call: CAPPluginCall, cleanup: @escaping () -> Void) {
        DispatchQueue.main.async {
            guard let presenter = self.bridge?.viewController else {
                cleanup()
                call.reject("No hay una pantalla disponible.")
                return
            }
            let sheet = UIActivityViewController(activityItems: items, applicationActivities: nil)
            sheet.completionWithItemsHandler = { _, completed, _, _ in
                cleanup()
                call.resolve(["completed": completed])
            }
            sheet.popoverPresentationController?.sourceView = presenter.view
            sheet.popoverPresentationController?.sourceRect = CGRect(x: presenter.view.bounds.midX, y: presenter.view.bounds.maxY - 80, width: 1, height: 1)
            presenter.present(sheet, animated: true)
        }
    }
}
