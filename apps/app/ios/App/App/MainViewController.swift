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
        bridge?.registerPluginInstance(WatchBridgePlugin())
        bridge?.registerPluginInstance(KeyboardFollowPlugin())
        bridge?.registerPluginInstance(PillBoxPlugin())
        bridge?.registerPluginInstance(RunPlugin())
        bridge?.registerPluginInstance(PermissionsPlugin())
        bridge?.registerPluginInstance(RunMapPlugin())
        NoticeDesk.shared.settle()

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

/// En los chats el teclado baja pegado al dedo. iOS lo mueve; aquí se mide dónde va en cada cuadro
/// para que el campo de texto baje junto con él.
@objc(KeyboardFollowPlugin)
final class KeyboardFollowPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "KeyboardFollowPlugin"
    let jsName = "KeyboardFollow"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise)]

    private let mark = UIView()
    private var on = false
    private var link: CADisplayLink?
    private var full: CGFloat = 0
    private var sent: CGFloat = -1
    private var last: CGFloat = 0
    private var moving = false
    private var lists: [UIScrollView] = []

    override func load() {
        DispatchQueue.main.async {
            guard let web = self.webView else { return }
            self.mark.isUserInteractionEnabled = false
            self.mark.translatesAutoresizingMaskIntoConstraints = false
            web.addSubview(self.mark)
            NSLayoutConstraint.activate([self.mark.topAnchor.constraint(equalTo: web.keyboardLayoutGuide.topAnchor), self.mark.leadingAnchor.constraint(equalTo: web.leadingAnchor), self.mark.widthAnchor.constraint(equalToConstant: 1), self.mark.heightAnchor.constraint(equalToConstant: 1)])
            let center = NotificationCenter.default
            center.addObserver(self, selector: #selector(self.shown), name: UIResponder.keyboardDidShowNotification, object: nil)
            center.addObserver(self, selector: #selector(self.hidden), name: UIResponder.keyboardDidHideNotification, object: nil)
        }
    }

    @objc func set(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        DispatchQueue.main.async { self.on = on; self.apply(); call.resolve() }
    }

    /// Cada lista que se desliza en la página es una vista propia de iOS.
    private func apply() {
        lists = []
        func visit(_ view: UIView) {
            if let list = view as? UIScrollView, list !== webView?.scrollView { lists.append(list) }
            view.subviews.forEach(visit)
        }
        if let web = webView { visit(web) }
        lists.forEach { $0.keyboardDismissMode = on ? .interactive : .none }
    }

    @objc private func shown() {
        guard on else { return }
        apply()
        full = height()
        last = full
        moving = false
        sent = -1
        link?.invalidate()
        let link = CADisplayLink(target: self, selector: #selector(tick))
        if #available(iOS 15.0, *) { link.preferredFrameRateRange = CAFrameRateRange(minimum: 60, maximum: 120, preferred: 120) }
        link.add(to: .main, forMode: .common)
        self.link = link
    }

    @objc private func hidden() {
        link?.invalidate()
        link = nil
        if moving { moving = false; send(0) }
    }

    private func height() -> CGFloat {
        guard let web = webView else { return 0 }
        return max(0, web.bounds.height - (mark.layer.presentation() ?? mark.layer).frame.minY)
    }

    @objc private func tick() {
        let now = height()
        let speed = now - last
        last = now
        if !moving {
            guard now < full - 1, lists.contains(where: { $0.panGestureRecognizer.state == .changed }) else { return }
            moving = true
        }
        // La página dibuja un poco después: se le manda hacia dónde va, no dónde estaba.
        let ahead = min(full, max(0, now + speed * 1.5))
        if abs(ahead - sent) >= 0.5 { send(ahead) }
        // Lo soltaron a medias y volvió a subir.
        if now >= full - 0.5, !lists.contains(where: { $0.panGestureRecognizer.state == .changed }) { moving = false; sent = -1; send(-1) }
    }

    private func send(_ height: CGFloat) {
        sent = height
        webView?.evaluateJavaScript("window.dispatchEvent(new CustomEvent('keyboardFollow',{detail:\(Double(height))}))")
    }
}
