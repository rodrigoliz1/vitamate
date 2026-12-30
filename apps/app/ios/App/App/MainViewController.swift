import Capacitor
import UIKit

final class MainViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(WorkoutActivityPlugin())
        bridge?.registerPluginInstance(ShareSheetPlugin())
        bridge?.registerPluginInstance(SocialInboxPlugin())

        // La app dibuja su propia barra superior; el difuminado de iOS 26 usaría
        // el fondo claro de la vista web y dejaría una franja gris en modo oscuro.
        if #available(iOS 26.0, *) {
            webView?.scrollView.topEdgeEffect.isHidden = true
            webView?.scrollView.bottomEdgeEffect.isHidden = true
        }
        let background = UIColor { traits in
            traits.userInterfaceStyle == .dark
                ? UIColor(red: 16 / 255, green: 23 / 255, blue: 19 / 255, alpha: 1)
                : UIColor(red: 248 / 255, green: 246 / 255, blue: 239 / 255, alpha: 1)
        }
        webView?.backgroundColor = background
        webView?.scrollView.backgroundColor = background
    }
}
