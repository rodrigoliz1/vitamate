import Capacitor
import UIKit

final class MainViewController: CAPBridgeViewController {
    /// Antes de que la app elija, el fondo es grafito: la hora y los íconos van en blanco.
    override var preferredStatusBarStyle: UIStatusBarStyle {
        let chosen = super.preferredStatusBarStyle
        return chosen == .default ? .lightContent : chosen
    }

    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(WorkoutActivityPlugin())
        bridge?.registerPluginInstance(ShareSheetPlugin())
        bridge?.registerPluginInstance(SocialInboxPlugin())
        bridge?.registerPluginInstance(VideoToolsPlugin())
        bridge?.registerPluginInstance(DeviceLockPlugin())
        bridge?.registerPluginInstance(NarratorPlugin())
        bridge?.registerPluginInstance(CallAidPlugin())
        bridge?.registerPluginInstance(WidgetBridgePlugin())

        // La app dibuja su propia barra superior; el difuminado de iOS 26 usaría
        // el fondo claro de la vista web y dejaría una franja gris en modo oscuro.
        if #available(iOS 26.0, *) {
            webView?.scrollView.topEdgeEffect.isHidden = true
            webView?.scrollView.bottomEdgeEffect.isHidden = true
        }
        let background = UIColor { traits in
            traits.userInterfaceStyle == .dark
                ? UIColor(red: 16 / 255, green: 18 / 255, blue: 20 / 255, alpha: 1)
                : UIColor(red: 246 / 255, green: 247 / 255, blue: 243 / 255, alpha: 1)
        }
        webView?.backgroundColor = background
        webView?.scrollView.backgroundColor = background
    }
}
