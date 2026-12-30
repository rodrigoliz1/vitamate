import Capacitor
import UIKit

/// Abre el menú de compartir de iOS con una imagen creada en la app.
@objc(ShareSheetPlugin)
final class ShareSheetPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "ShareSheetPlugin"
    let jsName = "ShareSheet"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "shareImage", returnType: CAPPluginReturnPromise)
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
        DispatchQueue.main.async {
            guard let presenter = self.bridge?.viewController else {
                call.reject("No hay una pantalla disponible.")
                return
            }
            let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
            sheet.completionWithItemsHandler = { _, completed, _, _ in
                try? FileManager.default.removeItem(at: url)
                call.resolve(["completed": completed])
            }
            sheet.popoverPresentationController?.sourceView = presenter.view
            sheet.popoverPresentationController?.sourceRect = CGRect(x: presenter.view.bounds.midX, y: presenter.view.bounds.maxY - 80, width: 1, height: 1)
            presenter.present(sheet, animated: true)
        }
    }
}
