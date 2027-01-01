import AVFoundation
import Capacitor
import MediaPlayer

/// Ambientes de VITASOUL: repite sin cortes un archivo hecho por la app, también con la pantalla apagada,
/// y lo baja poco a poco al terminar el temporizador.
@objc(SoulSoundPlugin)
final class SoulSoundPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "SoulSoundPlugin"
    let jsName = "SoulSound"
    let pluginMethods: [CAPPluginMethod] = ["play", "timer", "pause", "resume", "stop"].map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }

    /// El ambiente encendido, aunque esté en pausa.
    private(set) static weak var current: SoulSoundPlugin?

    private var player: AVAudioPlayer?
    private var ending: DispatchWorkItem?
    private var closing: DispatchWorkItem?
    private var targets: [(MPRemoteCommand, Any)] = []
    private var observers: [NSObjectProtocol] = []
    private var title = "VITASOUL"

    /// Cambiar la mezcla no corta el sonido: la nueva entra mientras la anterior se va.
    @objc func play(_ call: CAPPluginCall) {
        guard let text = call.getString("base64"), let data = Data(base64Encoded: text) else { return call.reject("Falta el sonido.") }
        let title = call.getString("title") ?? "VITASOUL"
        DispatchQueue.main.async {
            do {
                let session = AVAudioSession.sharedInstance()
                try session.setCategory(.playback, mode: .default)
                try session.setActive(true)
                let next = try AVAudioPlayer(data: data)
                next.numberOfLoops = -1
                next.volume = 0
                guard next.play() else { throw CocoaError(.fileReadUnknown) }
                next.setVolume(1, fadeDuration: self.player == nil ? 1.5 : 0.5)
                let old = self.player
                old?.setVolume(0, fadeDuration: 0.5)
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { old?.stop() }
                self.closing?.cancel()
                self.closing = nil
                self.player = next
                Self.current = self
                self.title = title
                self.bind()
                self.report("playing")
                call.resolve()
            } catch { call.reject("No pudimos reproducir el sonido.") }
        }
    }

    /// Segundos para apagarse; 0 lo deja sin límite. Los últimos 30 (o menos) son para desvanecerse.
    @objc func timer(_ call: CAPPluginCall) {
        let seconds = call.getDouble("seconds") ?? 0
        DispatchQueue.main.async {
            self.ending?.cancel()
            self.ending = nil
            if seconds > 0 {
                let fade = min(30, seconds / 2)
                let work = DispatchWorkItem { [weak self] in self?.close(fade: fade) }
                self.ending = work
                DispatchQueue.main.asyncAfter(deadline: .now() + seconds - fade, execute: work)
            }
            call.resolve()
        }
    }

    @objc func pause(_ call: CAPPluginCall) { DispatchQueue.main.async { self.hold(); call.resolve() } }
    @objc func resume(_ call: CAPPluginCall) { DispatchQueue.main.async { self.go(); call.resolve() } }
    @objc func stop(_ call: CAPPluginCall) { DispatchQueue.main.async { self.close(fade: 1); call.resolve() } }

    private func close(fade: TimeInterval) {
        guard let player, closing == nil || fade <= 1 else { return }
        ending?.cancel()
        ending = nil
        closing?.cancel()
        player.setVolume(0, fadeDuration: fade)
        let work = DispatchWorkItem { [weak self] in self?.end() }
        closing = work
        DispatchQueue.main.asyncAfter(deadline: .now() + fade, execute: work)
    }

    private func end() {
        player?.stop()
        player = nil
        Self.current = nil
        closing = nil
        for (command, target) in targets { command.removeTarget(target) }
        targets = []
        observers.forEach(NotificationCenter.default.removeObserver)
        observers = []
        NarratorPlugin.open = false
        if !NarratorPlugin.speaking {
            MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        }
        notifyListeners("soulSound", data: ["state": "stopped"])
    }

    private func hold() { guard let player, player.isPlaying else { return }; player.pause(); report("paused") }
    private func go() {
        guard let player, !player.isPlaying else { return }
        try? AVAudioSession.sharedInstance().setActive(true)
        if player.play() { report("playing") }
    }

    /// Recupera la pantalla bloqueada cuando la voz termina.
    func refresh() { if let player { report(player.isPlaying ? "playing" : "paused") } }

    private func report(_ state: String) {
        MPNowPlayingInfoCenter.default().nowPlayingInfo = [
            MPMediaItemPropertyTitle: title,
            MPMediaItemPropertyArtist: "VITAMATE",
            MPNowPlayingInfoPropertyIsLiveStream: true,
            MPNowPlayingInfoPropertyPlaybackRate: state == "playing" ? 1 : 0
        ]
        notifyListeners("soulSound", data: ["state": state])
    }

    private func bind() {
        guard targets.isEmpty else { return }
        let center = MPRemoteCommandCenter.shared()
        let add: (MPRemoteCommand, @escaping () -> Void) -> Void = { command, action in
            command.isEnabled = true
            self.targets.append((command, command.addTarget { _ in action(); return .success }))
        }
        add(center.playCommand) { [weak self] in self?.go() }
        add(center.pauseCommand) { [weak self] in self?.hold() }
        add(center.togglePlayPauseCommand) { [weak self] in if self?.player?.isPlaying == true { self?.hold() } else { self?.go() } }
        observers.append(NotificationCenter.default.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] note in
            guard let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt else { return }
            // iOS ya la pausó: se avisa aunque el reproductor diga que no suena.
            if AVAudioSession.InterruptionType(rawValue: raw) == .began { self?.player?.pause(); self?.report("paused"); return }
            let options = AVAudioSession.InterruptionOptions(rawValue: note.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0)
            if options.contains(.shouldResume) { self?.go() }
        })
        // Al desconectar los audífonos no se queda sonando en la bocina.
        observers.append(NotificationCenter.default.addObserver(forName: AVAudioSession.routeChangeNotification, object: nil, queue: .main) { [weak self] note in
            let raw = note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt ?? 0
            if AVAudioSession.RouteChangeReason(rawValue: raw) == .oldDeviceUnavailable { self?.player?.pause(); self?.report("paused") }
        })
    }
}
