import AVFoundation
import Capacitor
import MediaPlayer
import UIKit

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
        CAPPluginMethod(name: "hush", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "release", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "tune", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "chime", returnType: CAPPluginReturnPromise)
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

    /// Las frases de VitaLingo: se preparan antes de que las toquen y suenan desde la memoria.
    private let phrases = PhraseVoice()

    override public func load() { synthesizer.delegate = self }

    /// Prepara frases sin que se oiga nada. Con `hold`, el audio queda abierto hasta `release`.
    @objc func warm(_ call: CAPPluginCall) {
        phrases.prepare((call.getArray("texts") ?? []).compactMap { $0 as? String }, slow: (call.getArray("slow") ?? []).compactMap { $0 as? String }, language: call.getString("language") ?? "es-MX", hold: call.getBool("hold") ?? false)
        call.resolve()
    }

    @objc func say(_ call: CAPPluginCall) {
        guard let text = call.getString("text"), !text.isEmpty else { return call.resolve() }
        if Self.speaking { DispatchQueue.main.sync { self.finish() } }
        phrases.say(text, language: call.getString("language") ?? "es-MX", slow: call.getBool("slow") ?? false)
        call.resolve()
    }

    /// Guarda un efecto ya hecho (16 bits, un canal) para tocarlo por su nombre.
    @objc func tune(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), let text = call.getString("base64"), let data = Data(base64Encoded: text) else { return call.reject("Falta el sonido.") }
        phrases.tune(name, data, rate: call.getDouble("rate") ?? 24_000)
        call.resolve()
    }
    @objc func chime(_ call: CAPPluginCall) { phrases.chime(call.getString("name") ?? ""); call.resolve() }

    @objc func hush(_ call: CAPPluginCall) { phrases.hush(); call.resolve() }
    @objc func release(_ call: CAPPluginCall) { phrases.release(now: call.getBool("now") ?? false); call.resolve() }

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
            PhraseVoice.open = false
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

    static func voice(for language: String) -> AVSpeechSynthesisVoice? {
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
        utterance.voice = Self.voice(for: language)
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

/// Dice palabras y frases sueltas al instante. La voz del iPhone se convierte en sonido antes de que haga falta,
/// se guarda en la memoria y sale por un motor que ya está encendido: tocar sólo es reproducir.
final class PhraseVoice {
    private final class Clip {
        var parts: [AVAudioPCMBuffer] = []
        var done = false
        /// Ya empezó a oírse algo: el silencio del principio no se guarda.
        var started = false
        var bytes = 0
    }
    private struct Job: Equatable { let text: String; let language: String; let slow: Bool; var key: String { "\(language)|\(slow)|\(text)" } }

    /// El audio ya está abierto para las frases. Lo cierra quien lo use para otra cosa.
    static var open = false
    private(set) static weak var shared: PhraseVoice?
    private static let limit = 48_000_000

    private let lane = DispatchQueue(label: "mx.vitamate.voice", qos: .userInteractive)
    private let engine = AVAudioEngine()
    private let node = AVAudioPlayerNode()
    private var format: AVAudioFormat?
    /// Los efectos: varios a la vez, sin cortar la voz.
    private let bells = (0..<4).map { _ in AVAudioPlayerNode() }
    private var bell = 0
    private var bellFormat: AVAudioFormat?
    private var chimes: [String: AVAudioPCMBuffer] = [:]
    /// Lo último que se pidió: si el audio se reacomoda en ese instante, se repite.
    private var asked: (job: Job, at: Date, again: Bool)?
    private var rung: (name: String, at: Date)?
    private var clips: [String: Clip] = [:]
    private var order: [String] = []
    private var voices: [String: AVSpeechSynthesisVoice] = [:]
    private var queue: [Job] = []
    private var current: String?
    private var held = false
    private var away = false
    /// El micrófono está usando el audio.
    private var lent = false
    private var blocked: Bool { away || lent }
    private var idle: DispatchWorkItem?
    private var watchers: [NSObjectProtocol] = []
    /// Una voz prepara lo que viene y otra atiende lo que se acaba de tocar.
    private let ahead = PhraseRenderer()
    private let urgent = PhraseRenderer()
    /// Respaldo, por si la voz no se deja convertir en sonido.
    private let plain = AVSpeechSynthesizer()

    init() {
        Self.shared = self
        engine.attach(node)
        bells.forEach(engine.attach)
        watch(AVAudioSession.interruptionNotification) { me, note in
            let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt ?? 0
            Self.open = false
            if AVAudioSession.InterruptionType(rawValue: raw) == .ended, me.held { me.wake() }
        }
        watch(AVAudioSession.mediaServicesWereResetNotification) { me, _ in Self.open = false; me.format = nil; me.bellFormat = nil; if me.held { me.wake() } }
        // Conectar audífonos apaga el motor: se enciende de nuevo sin esperar al siguiente toque.
        watch(.AVAudioEngineConfigurationChange, from: engine) { me, _ in 
            me.format = nil
            me.bellFormat = nil
            if me.held { me.wake() }
            // Abrir el audio también avisa de un cambio, y se lleva la frase que apenas empezaba.
            if let asked = me.asked, !asked.again, me.current == asked.job.key, Date().timeIntervalSince(asked.at) < 0.6 { me.start(asked.job, again: true) }
        }
        watch(UIApplication.didEnterBackgroundNotification) { me, _ in me.away = true; me.current = nil; me.sleep() }
        watch(UIApplication.willEnterForegroundNotification) { me, _ in me.away = false; if me.held { me.wake() } }
        watch(UIApplication.didReceiveMemoryWarningNotification) { me, _ in me.forget() }
        if #available(iOS 17.0, *) { watch(AVSpeechSynthesizer.availableVoicesDidChangeNotification) { me, _ in me.voices = [:]; me.forget() } }
    }
    deinit { watchers.forEach(NotificationCenter.default.removeObserver) }

    private func watch(_ name: Notification.Name, from object: Any? = nil, _ action: @escaping (PhraseVoice, Notification) -> Void) {
        watchers.append(NotificationCenter.default.addObserver(forName: name, object: object, queue: nil) { [weak self] note in
            guard let self else { return }
            self.lane.async { action(self, note) }
        })
    }

    // MARK: Lo que se pide

    func prepare(_ texts: [String], slow: [String], language: String, hold: Bool) {
        lane.async {
            if hold { self.held = true; self.wake() }
            var jobs = texts.map { Job(text: $0, language: language, slow: false) } + slow.map { Job(text: $0, language: language, slow: true) }
            // Sin frases sólo se despierta la voz, que la primera vez tarda en cargar.
            if jobs.isEmpty && self.voices[language] == nil { jobs = [Job(text: "a", language: language, slow: false)] }
            guard !jobs.isEmpty else { return }
            self.queue = jobs.filter { self.clips[$0.key] == nil }
            self.next()
        }
    }

    func say(_ text: String, language: String, slow: Bool) {
        let job = Job(text: text, language: language, slow: slow)
        lane.async { self.start(job, again: false) }
    }

    private func start(_ job: Job, again: Bool) {
        asked = (job, Date(), again)
        // Con el micrófono a medio cerrar, la frase espera a que termine.
        guard !blocked else { return }
        wake()
        node.stop()
        if plain.isSpeaking { plain.stopSpeaking(at: .immediate) }
        current = job.key
        rest()
        if let clip = clips[job.key] {
            if clip.done { order.removeAll { $0 == job.key }; order.append(job.key) }
            clip.parts.forEach(play)
            return
        }
        queue.removeAll { $0 == job }
        render(job, with: urgent)
    }

    func tune(_ name: String, _ data: Data, rate: Double) {
        lane.async {
            let count = data.count / 2
            guard count > 0, let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 1), let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(count)), let out = buffer.floatChannelData?[0] else { return }
            data.withUnsafeBytes { raw in for index in 0..<count { out[index] = Float(Int16(littleEndian: raw.loadUnaligned(fromByteOffset: index * 2, as: Int16.self))) / 32_768 } }
            buffer.frameLength = AVAudioFrameCount(count)
            self.chimes[name] = buffer
        }
    }

    func chime(_ name: String) { lane.async { self.ring(name) } }

    private func ring(_ name: String) {
        guard let sound = chimes[name], !away else { return }
        guard !lent else { rung = (name, Date()); return }
        if held || Self.open || SoulSoundPlugin.current != nil { wake() } else if !NarratorPlugin.speaking {
            // Fuera de una lección hablada suena encima de la música de la persona, sin bajarla.
            let session = AVAudioSession.sharedInstance()
            if session.category != .playAndRecord { try? session.setCategory(.ambient, mode: .default, options: [.mixWithOthers]) }
            try? session.setActive(true)
        }
        if bellFormat != sound.format {
            for bell in bells { bell.stop(); engine.connect(bell, to: engine.mainMixerNode, format: sound.format) }
            bellFormat = sound.format
        }
        if !engine.isRunning { engine.prepare(); try? engine.start() }
        guard engine.isRunning else { return }
        let bell = bells[self.bell]
        self.bell = (self.bell + 1) % bells.count
        bell.stop()
        bell.scheduleBuffer(sound, completionHandler: nil)
        bell.play()
        rest()
    }

    func hush() { lane.async { self.current = nil; self.asked = nil; self.node.stop(); if self.plain.isSpeaking { self.plain.stopSpeaking(at: .immediate) } } }

    /// Se salió de la lección: la música de la persona vuelve a su volumen.
    /// Con `now`, el audio se suelta en el momento: alguien va a hablar.
    func release(now: Bool) { lane.async { self.held = false; self.queue = []; if now { self.idle?.cancel(); self.current = nil; self.sleep() } else { self.rest(after: 2) } } }

    /// Alguien va a abrir el micrófono: el motor no puede seguir usando la salida.
    func yield() { lane.sync { lent = true; current = nil; asked = nil; rung = nil; node.stop(); engine.stop(); Self.open = false } }
    /// El micrófono ya se cerró. Devuelve si la voz se queda con el audio.
    func takeBack() -> Bool {
        lane.sync {
            lent = false
            guard held && !blocked else { return false }
            wake()
            // Lo que se pidió mientras se cerraba.
            if let rung, Date().timeIntervalSince(rung.at) < 2 { ring(rung.name) }
            if let asked, Date().timeIntervalSince(asked.at) < 2 { start(asked.job, again: false) }
            rung = nil
            return true
        }
    }

    // MARK: Motor

    private func wake() {
        idle?.cancel()
        guard !blocked else { return }
        // Con un ambiente de VITASOUL encendido, el audio ya está abierto.
        if !Self.open { claim() }
        connect(format ?? AVAudioFormat(standardFormatWithSampleRate: 22_050, channels: 1)!)
    }

    private func claim() {
        guard SoulSoundPlugin.current == nil else { return }
        let session = AVAudioSession.sharedInstance()
        // La música de otra app baja de volumen; no se corta.
        try? session.setCategory(.playback, mode: .default, options: [.duckOthers])
        if (try? session.setActive(true)) != nil { Self.open = true }
    }

    private func connect(_ wanted: AVAudioFormat) {
        if format != wanted {
            node.stop()
            engine.connect(node, to: engine.mainMixerNode, format: wanted)
            format = wanted
        }
        guard !engine.isRunning else { return }
        engine.prepare()
        do { try engine.start() } catch {
            // Otra parte de la app cerró el audio sin avisar: se vuelve a pedir.
            claim()
            engine.prepare()
            try? engine.start()
        }
    }

    private func sleep() {
        node.stop()
        engine.stop()
        guard Self.open else { return }
        Self.open = false
        if NarratorPlugin.speaking || SoulSoundPlugin.current != nil || AVAudioSession.sharedInstance().category != .playback { return }
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    private func rest(after seconds: Double = 12) {
        idle?.cancel()
        guard !held else { return }
        let work = DispatchWorkItem { [weak self] in
            guard let self, !self.held else { return }
            self.current = nil
            self.sleep()
        }
        idle = work
        lane.asyncAfter(deadline: .now() + seconds, execute: work)
    }

    private func play(_ part: AVAudioPCMBuffer) {
        connect(part.format)
        guard engine.isRunning else { return }
        node.scheduleBuffer(part, completionHandler: nil)
        if !node.isPlaying { node.play() }
    }

    // MARK: Preparación

    /// Recorrer todas las voces instaladas tarda; se hace una vez por idioma.
    private func voice(_ language: String) -> AVSpeechSynthesisVoice? {
        if let known = voices[language] { return known }
        let found = NarratorPlugin.voice(for: language)
        voices[language] = found
        return found
    }

    private func next() {
        guard !ahead.busy, !away else { return }
        while let job = queue.first {
            queue.removeFirst()
            if clips[job.key] == nil { render(job, with: ahead); return }
        }
    }

    private func speech(_ job: Job) -> AVSpeechUtterance {
        let utterance = AVSpeechUtterance(string: job.text)
        utterance.voice = voice(job.language)
        utterance.rate = job.slow ? 0.08 : AVSpeechUtteranceDefaultSpeechRate
        return utterance
    }

    private func render(_ job: Job, with renderer: PhraseRenderer) {
        let key = job.key
        let clip = Clip()
        clips[key] = clip
        renderer.render(speech(job), patience: renderer === urgent ? 1.5 : 8, on: lane, part: { [weak self] buffer in
            guard let self, self.clips[key] === clip, let sound = Self.clean(buffer, skip: !clip.started) else { return }
            clip.started = true
            clip.parts.append(sound)
            clip.bytes += Int(sound.frameLength) * 4
            if self.current == key { self.play(sound) }
        }, end: { [weak self] whole in
            guard let self else { return }
            clip.done = true
            if self.clips[key] === clip {
                // Una frase a medias no se guarda.
                if clip.parts.isEmpty || !whole {
                    self.clips[key] = nil
                    if clip.parts.isEmpty && self.current == key { self.plain.speak(self.speech(job)) }
                } else { self.order.append(key); self.trim() }
            }
            if renderer === self.ahead { self.next() }
        })
    }

    private func trim() {
        var total = order.reduce(0) { $0 + (clips[$1]?.bytes ?? 0) }
        while total > Self.limit, order.count > 1 {
            let key = order.removeFirst()
            total -= clips[key]?.bytes ?? 0
            clips[key] = nil
        }
    }

    private func forget() { for key in order where key != current { clips[key] = nil }; order.removeAll { clips[$0] == nil } }

    /// Copia el sonido en un solo formato y, al principio, quita el silencio que la voz pone antes de hablar.
    private static func clean(_ buffer: AVAudioPCMBuffer, skip: Bool) -> AVAudioPCMBuffer? {
        let count = Int(buffer.frameLength)
        guard count > 0, let format = AVAudioFormat(standardFormatWithSampleRate: buffer.format.sampleRate, channels: 1) else { return nil }
        let step = buffer.stride
        let read: (Int) -> Float
        if let data = buffer.floatChannelData?[0] { read = { data[$0 * step] } }
        else if let data = buffer.int16ChannelData?[0] { read = { Float(data[$0 * step]) / 32_768 } }
        else if let data = buffer.int32ChannelData?[0] { read = { Float(data[$0 * step]) / 2_147_483_648 } }
        else { return nil }
        var from = 0
        if skip {
            while from < count, abs(read(from)) < 0.003 { from += 1 }
            if from == count { return nil }
            from = max(0, from - Int(format.sampleRate * 0.006))
        }
        guard let out = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(count - from)), let to = out.floatChannelData?[0] else { return nil }
        for index in from..<count { to[index - from] = read(index) }
        out.frameLength = AVAudioFrameCount(count - from)
        return out
    }
}

/// Convierte una frase en sonido, de una en una.
private final class PhraseRenderer: NSObject, AVSpeechSynthesizerDelegate {
    private var synthesizer = AVSpeechSynthesizer()
    private var lane: DispatchQueue?
    private var turn = 0
    private var parts = 0
    private var utterance: AVSpeechUtterance?
    private(set) var busy = false
    private var finish: ((Bool) -> Void)?

    /// Si llega otra frase, la anterior se deja a medias y cuenta como terminada.
    func render(_ utterance: AVSpeechUtterance, patience: Double, on lane: DispatchQueue, part: @escaping (AVAudioPCMBuffer) -> Void, end: @escaping (Bool) -> Void) {
        if busy { synthesizer.stopSpeaking(at: .immediate); renew(); close(false) }
        turn += 1
        parts = 0
        busy = true
        finish = end
        self.lane = lane
        self.utterance = utterance
        let mine = turn
        synthesizer.delegate = self
        synthesizer.write(utterance) { [weak self] buffer in
            guard let pcm = buffer as? AVAudioPCMBuffer else { return }
            lane.async {
                guard let self, mine == self.turn, self.busy else { return }
                // Según la voz, el final llega como un pedazo vacío o como un aviso aparte.
                guard pcm.frameLength > 1 else { if self.parts > 0 { self.close(true) }; return }
                self.parts += 1
                part(pcm)
            }
        }
        // Una voz que no contesta no puede dejar la lección muda.
        watch(mine, seen: 0, after: patience)
    }

    /// Las voces entregan más rápido de lo que se oyen: si dejan de llegar pedazos, la frase ya está completa.
    private func watch(_ mine: Int, seen: Int, after wait: Double) {
        lane?.asyncAfter(deadline: .now() + wait) { [weak self] in
            guard let self, mine == self.turn, self.busy else { return }
            if self.parts == 0 { self.renew(); self.close(false); return }
            if self.parts == seen { self.renew(); self.close(true); return }
            self.watch(mine, seen: self.parts, after: 1)
        }
    }

    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        // Detrás de los pedazos que ya están formados.
        lane?.async { [weak self] in guard let self, self.utterance === utterance else { return }; self.close(self.parts > 0) }
    }

    private func renew() { synthesizer.delegate = nil; synthesizer = AVSpeechSynthesizer() }

    private func close(_ whole: Bool) {
        guard busy else { return }
        busy = false
        utterance = nil
        let end = finish
        finish = nil
        end?(whole)
    }
}
