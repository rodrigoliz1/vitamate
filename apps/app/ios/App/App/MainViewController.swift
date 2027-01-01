import Capacitor
import UIKit

final class MainViewController: CAPBridgeViewController {
    /// Antes de que la app elija, el fondo es grafito: la hora y los íconos van en blanco.
    override var preferredStatusBarStyle: UIStatusBarStyle {
        let chosen = super.preferredStatusBarStyle
        return chosen == .default ? .lightContent : chosen
    }

    /// Lo que la app permite fuera de los juegos: en iPhone, sólo vertical.
    private(set) static var orientations: UIInterfaceOrientationMask = UIDevice.current.userInterfaceIdiom == .pad ? .all : .portrait
    private var playing = false
    /// Una llamada también puede tener la pantalla despierta: al salir se deja como estaba.
    private var wasAwake = false

    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { Self.orientations }
    /// En plena partida, el primer gesto desde la orilla no saca de la app: hace falta repetirlo.
    override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge { playing ? .all : [] }

    func setGame(playing: Bool, wide: Bool) {
        if playing && !self.playing { wasAwake = UIApplication.shared.isIdleTimerDisabled }
        if playing || self.playing { UIApplication.shared.isIdleTimerDisabled = playing || wasAwake }
        self.playing = playing
        setNeedsUpdateOfScreenEdgesDeferringSystemGestures()
        guard UIDevice.current.userInterfaceIdiom == .phone else { return }
        Self.orientations = wide ? .landscape : .portrait
        if #available(iOS 16.0, *) { setNeedsUpdateOfSupportedInterfaceOrientations() } else { UIViewController.attemptRotationToDeviceOrientation() }
        rotate(to: Self.orientations)
    }

    private func rotate(to mask: UIInterfaceOrientationMask) {
        guard #available(iOS 16.0, *) else { return }
        view.window?.windowScene?.requestGeometryUpdate(.iOS(interfaceOrientations: mask)) { _ in }
    }

    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(WorkoutActivityPlugin())
        bridge?.registerPluginInstance(ShareSheetPlugin())
        bridge?.registerPluginInstance(SocialInboxPlugin())
        bridge?.registerPluginInstance(VideoToolsPlugin())
        bridge?.registerPluginInstance(PhotoShelfPlugin())
        bridge?.registerPluginInstance(DeviceLockPlugin())
        bridge?.registerPluginInstance(PrivateVaultPlugin())
        bridge?.registerPluginInstance(CycleHealthPlugin())
        bridge?.registerPluginInstance(NarratorPlugin())
        bridge?.registerPluginInstance(SpeechPlugin())
        bridge?.registerPluginInstance(SoulSoundPlugin())
        bridge?.registerPluginInstance(CallAidPlugin())
        bridge?.registerPluginInstance(GameScreenPlugin())
        bridge?.registerPluginInstance(WidgetBridgePlugin())

        webView?.scrollView.delegate = self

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

/// Tocar la barra de la hora sube al inicio, como en cualquier app. La vista web no se desplaza:
/// lo hace su contenido, así que se le avisa.
extension MainViewController: UIScrollViewDelegate {
    func scrollViewShouldScrollToTop(_ scrollView: UIScrollView) -> Bool {
        webView?.evaluateJavaScript("window.dispatchEvent(new Event('statusTap'))")
        return false
    }

    /// Lo que hacía el delegado de Capacitor: la app no se amplía con dos dedos.
    func scrollViewWillBeginZooming(_ scrollView: UIScrollView, with view: UIView?) {
        scrollView.pinchGestureRecognizer?.isEnabled = false
    }
}
