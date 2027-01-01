import AVFoundation
import Capacitor
import MediaPlayer

/// Lee una lección con la voz del iPhone. Sigue con la pantalla bloqueada y se controla desde ahí.
@objc(NarratorPlugin)
public final class NarratorPlugin: CAPPlugin, CAPBridgedPlugin, AVSpeechSynthesizerDelegate {
    public let identifier = "NarratorPlugin"
    public let jsName = "Narrator"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "play", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pause", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "resume", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "seek", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "speed", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "warm", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "say", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hush", returnType: CAPPluginReturnPromise)
    ]

    /// Hay una lectura en curso o en pausa; los ambientes no le quitan el audio.
    private(set) static var speaking = false

    private let synthesizer = AVSpeechSynthesizer()
    private var parts: [String] = []
    private var index = 0
    private var rate: Float = 1
    private var language = "es-MX"
    private var title = "VITAMATE"
    private var current: AVSpeechUtterance?
    private var state = "stopped"
    private var targets: [(MPRemoteCommand, Any)] = []
    private var interruption: NSObjectProtocol?

    /// Las palabras sueltas de VitaLingo van por su propio carril: sin pantalla bloqueada y con la voz ya elegida.
    private let quick = AVSpeechSynthesizer()
    private let lane = DispatchQueue(label: "mx.vitamate.voice", qos: .userInteractive)
    private var known: [String: AVSpeechSynthesisVoice] = [:]
    private var idle: DispatchWorkItem?
    private var watchers: [NSObjectProtocol] = []
    /// El audio ya está abierto para la voz rápida. Lo cierra quien lo use para otra cosa.
    static var open = false

    override public func load() {
        synthesizer.delegate = self
        let center = NotificationCenter.default
        watchers.append(center.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: nil) { _ in Self.open = false })
        watchers.append(center.addObserver(forName: AVAudioSession.mediaServicesWereResetNotification, object: nil, queue: nil) { _ in Self.open = false })
        if #available(iOS 17.0, *) {
            watchers.append(center.addObserver(forName: AVSpeechSynthesizer.availableVoicesDidChangeNotification, object: nil, queue: nil) { [weak self] _ in
                guard let self else { return }
                self.lane.async { self.known = [:] }
            })
        }
    }

    /// Carga la voz antes de la primera palabra, sin que se oiga nada.
    @objc func warm(_ call: CAPPluginCall) {
        let language = call.getString("language") ?? "es-MX"
        lane.async {
            let silent = AVSpeechUtterance(string: "a")
            silent.voice = self.cached(language)
            silent.volume = 0
            silent.rate = AVSpeechUtteranceMaximumSpeechRate
            if !self.quick.isSpeaking { self.prepare(); self.quick.speak(silent); self.rest() }
            call.resolve()
        }
    }

    @objc func say(_ call: CAPPluginCall) {
        guard let text = call.getString("text"), !text.isEmpty else { return call.resolve() }
        let language = call.getString("language") ?? "es-MX"
        let slow = call.getBool("slow") ?? false
        if Self.speaking { DispatchQueue.main.sync { self.finish() } }
        lane.async {
            self.prepare()
            if self.quick.isSpeaking { self.quick.stopSpeaking(at: .immediate) }
            let utterance = AVSpeechUtterance(string: text)
            utterance.voice = self.cached(language)
            utterance.rate = slow ? 0.08 : AVSpeechUtteranceDefaultSpeechRate
            self.quick.speak(utterance)
            self.rest()
            call.resolve()
        }
    }

    @objc func hush(_ call: CAPPluginCall) {
        lane.async {
            if self.quick.isSpeaking { self.quick.stopSpeaking(at: .immediate) }
            call.resolve()
        }
    }

    private func prepare() {
        idle?.cancel()
        // Con un ambiente de VITASOUL encendido, el audio ya está abierto.
        if Self.open || SoulSoundPlugin.current != nil { return }
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playback, mode: .default)
        if (try? session.setActive(true)) != nil { Self.open = true }
    }

    /// Tras un rato callada suelta el audio, para que siga la música de la persona.
    private func rest() {
        let work = DispatchWorkItem { [weak self] in
            guard let self, Self.open else { return }
            if self.quick.isSpeaking { self.rest(); return }
            Self.open = false
            if Self.speaking || SoulSoundPlugin.current != nil || AVAudioSession.sharedInstance().category != .playback { return }
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        }
        idle = work
        lane.asyncAfter(deadline: .now() + 12, execute: work)
    }

    /// Recorrer todas las voces instaladas tarda; se hace una vez por idioma.
    private func cached(_ language: String) -> AVSpeechSynthesisVoice? {
        if let voice = known[language] { return voice }
        let voice = voice(for: language)
        known[language] = voice
        return voice
    }

    @objc func play(_ call: CAPPluginCall) {
        let parts = (call.getArray("parts") ?? []).compactMap { $0 as? String }
        guard !parts.isEmpty else { call.reject("No hay texto."); return }
        let from = call.getInt("from") ?? 0
        let speed = call.getFloat("speed") ?? 1
        let language = call.getString("language") ?? "es-MX"
        let title = call.getString("title") ?? "VITAMATE"
        DispatchQueue.main.async {
            do {
                let session = AVAudioSession.sharedInstance()
                try session.setCategory(.playback, mode: .spokenAudio)
                try session.setActive(true)
            } catch { call.reject("No pudimos reproducir el audio."); return }
            Self.open = false
            self.parts = parts
            self.rate = speed
            self.language = language
            self.title = title
            self.bindRemote()
            self.speak(from)
            call.resolve()
        }
    }

    @objc func pause(_ call: CAPPluginCall) { DispatchQueue.main.async { self.hold(); call.resolve() } }
    @objc func resume(_ call: CAPPluginCall) { DispatchQueue.main.async { self.go(); call.resolve() } }
    @objc func seek(_ call: CAPPluginCall) {
        let index = call.getInt("index") ?? 0
        DispatchQueue.main.async { if self.state != "stopped" { self.speak(index) }; call.resolve() }
    }
    @objc func speed(_ call: CAPPluginCall) {
        let value = call.getFloat("value") ?? 1
        DispatchQueue.main.async {
            self.rate = value
            if self.state == "playing" { self.speak(self.index) } else if self.state == "paused" { self.current = nil }
            call.resolve()
        }
    }
    @objc func stop(_ call: CAPPluginCall) { DispatchQueue.main.async { self.finish(); call.resolve() } }

    private func voice(for language: String) -> AVSpeechSynthesisVoice? {
        let base = String(language.prefix(2))
        let options = AVSpeechSynthesisVoice.speechVoices().filter { option in
            // «zh» también trae cantonés, que no es lo que se está estudiando.
            guard option.language.hasPrefix(base), option.language != "zh-HK" else { return false }
            // Las voces de broma existen desde iOS 17.
            if #available(iOS 17.0, *) { return !option.voiceTraits.contains(.isNoveltyVoice) }
            return true
        }
        // Primero la de mejor calidad que la persona tenga instalada; a igual calidad, la de su región.
        let best = options.max { left, right in
            (left.quality.rawValue, left.language == language ? 1 : 0) < (right.quality.rawValue, right.language == language ? 1 : 0)
        }
        if let best, best.quality != .default { return best }
        return AVSpeechSynthesisVoice(language: language) ?? best
    }

    private func speak(_ next: Int) {
        guard next < parts.count else { finish(ended: true); return }
        index = max(0, next)
        let utterance = AVSpeechUtterance(string: parts[index])
        utterance.voice = voice(for: language)
        // La escala de iOS no es proporcional: a 0.35 apenas se nota más lento. 0.08 alarga la frase unas 1.8 veces.
        utterance.rate = rate <= 0.5 ? 0.08 : min(AVSpeechUtteranceMaximumSpeechRate, AVSpeechUtteranceDefaultSpeechRate * (0.55 + rate * 0.45))
        utterance.postUtteranceDelay = 0.28
        current = utterance
        if synthesizer.isSpeaking || synthesizer.isPaused { synthesizer.stopSpeaking(at: .immediate) }
        synthesizer.speak(utterance)
        report("playing")
    }

    private func hold() {
        guard state == "playing" else { return }
        synthesizer.pauseSpeaking(at: .word)
        report("paused")
    }

    private func go() {
        guard state == "paused" else { return }
        try? AVAudioSession.sharedInstance().setActive(true)
        if current != nil, synthesizer.continueSpeaking() { report("playing") } else { speak(index) }
    }

    private func finish(ended: Bool = false) {
        guard state != "stopped" else { return }
        current = nil
        synthesizer.stopSpeaking(at: .immediate)
        for (command, target) in targets { command.removeTarget(target) }
        targets = []
        if let interruption { NotificationCenter.default.removeObserver(interruption) }
        interruption = nil
        state = "stopped"
        Self.speaking = false
        // Si suena un ambiente de VITASOUL, soltar el audio lo apagaría.
        if let ambience = SoulSoundPlugin.current {
            ambience.refresh()
        } else {
            MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        }
        notifyListeners("narrator", data: ["state": ended ? "ended" : "stopped", "index": index])
    }

    private func report(_ next: String) {
        state = next
        Self.speaking = true
        MPNowPlayingInfoCenter.default().nowPlayingInfo = [
            MPMediaItemPropertyTitle: title,
            MPMediaItemPropertyArtist: "VITAMATE",
            MPNowPlayingInfoPropertyPlaybackQueueIndex: index,
            MPNowPlayingInfoPropertyPlaybackQueueCount: parts.count,
            MPNowPlayingInfoPropertyPlaybackRate: next == "playing" ? 1 : 0
        ]
        notifyListeners("narrator", data: ["state": next, "index": index])
    }

    private func bindRemote() {
        guard targets.isEmpty else { return }
        let center = MPRemoteCommandCenter.shared()
        let bind: (MPRemoteCommand, @escaping () -> Void) -> Void = { command, action in
            command.isEnabled = true
            self.targets.append((command, command.addTarget { _ in action(); return .success }))
        }
        bind(center.playCommand) { [weak self] in self?.go() }
        bind(center.pauseCommand) { [weak self] in self?.hold() }
        bind(center.togglePlayPauseCommand) { [weak self] in
            guard let self else { return }
            if self.state == "playing" { self.hold() } else { self.go() }
        }
        bind(center.nextTrackCommand) { [weak self] in if let self { self.speak(self.index + 1) } }
        bind(center.previousTrackCommand) { [weak self] in if let self { self.speak(self.index - 1) } }
        // Una llamada o Siri la detienen; al terminar, sólo sigue si iOS lo sugiere.
        interruption = NotificationCenter.default.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] note in
            guard let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt else { return }
            if AVAudioSession.InterruptionType(rawValue: raw) == .began { self?.hold(); return }
            let options = AVAudioSession.InterruptionOptions(rawValue: note.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0)
            if options.contains(.shouldResume) { self?.go() }
        }
    }

    public func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        DispatchQueue.main.async { if utterance === self.current { self.speak(self.index + 1) } }
    }
}
