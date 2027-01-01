import AVFoundation
import Capacitor
import Speech

/// Escucha una frase mientras la persona la dice, con el reconocimiento del propio iPhone.
/// Si el idioma está en el teléfono no sale nada de él; el audio nunca se guarda.
@objc(SpeechPlugin)
final class SpeechPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "SpeechPlugin"
    let jsName = "Speech"
    let pluginMethods: [CAPPluginMethod] = ["start", "stop"].map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }

    private let lane = DispatchQueue(label: "mx.vitamate.speech", qos: .userInitiated)
    private let engine = AVAudioEngine()
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private var recognizer: SFSpeechRecognizer?
    private var limit: DispatchWorkItem?
    private var turn = 0
    private var lastLevel = Date.distantPast

    @objc func start(_ call: CAPPluginCall) {
        let language = call.getString("language") ?? "en-US"
        let phrase = call.getString("phrase") ?? ""
        SFSpeechRecognizer.requestAuthorization { status in
            guard status == .authorized else { return call.reject("Sin permiso para escuchar.", "DENIED") }
            AVAudioSession.sharedInstance().requestRecordPermission { granted in
                guard granted else { return call.reject("Sin permiso para el micrófono.", "DENIED") }
                self.lane.async { self.begin(language, phrase, call) }
            }
        }
    }

    @objc func stop(_ call: CAPPluginCall) { lane.async { self.close(); call.resolve() } }

    private func begin(_ language: String, _ phrase: String, _ call: CAPPluginCall) {
        close()
        guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: language)), recognizer.isAvailable else { return call.reject("Este idioma no se puede escuchar ahora.", "UNAVAILABLE") }
        turn += 1
        let mine = turn
        let request = SFSpeechAudioBufferRecognitionRequest()
        request.shouldReportPartialResults = true
        request.taskHint = .dictation
        request.contextualStrings = [phrase]
        request.requiresOnDeviceRecognition = recognizer.supportsOnDeviceRecognition
        do {
            PhraseVoice.shared?.yield()
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .allowBluetooth])
            try session.setActive(true)
            let input = engine.inputNode
            let format = input.outputFormat(forBus: 0)
            guard format.sampleRate > 0, format.channelCount > 0 else { throw CocoaError(.fileReadUnknown) }
            input.removeTap(onBus: 0)
            input.installTap(onBus: 0, bufferSize: 1024, format: format) { [weak self] buffer, _ in
                request.append(buffer)
                self?.measure(buffer)
            }
            engine.prepare()
            try engine.start()
        } catch {
            close()
            // Si falló antes de abrir, cerrar no alcanza a devolver el audio.
            _ = PhraseVoice.shared?.takeBack()
            return call.reject("No pudimos abrir el micrófono.", "MIC")
        }
        self.request = request
        self.recognizer = recognizer
        task = recognizer.recognitionTask(with: request) { [weak self] result, error in
            guard let self else { return }
            self.lane.async {
                guard mine == self.turn else { return }
                if let result { self.notifyListeners("speech", data: ["text": result.bestTranscription.formattedString, "final": result.isFinal]) }
                if error != nil || result?.isFinal == true { self.close(); self.notifyListeners("speech", data: ["ended": true]) }
            }
        }
        // Nadie tarda más que esto en una frase corta.
        let work = DispatchWorkItem { [weak self] in
            guard let self, mine == self.turn else { return }
            self.close()
            self.notifyListeners("speech", data: ["ended": true])
        }
        limit = work
        lane.asyncAfter(deadline: .now() + 15, execute: work)
        call.resolve()
    }

    private func close() {
        turn += 1
        limit?.cancel()
        limit = nil
        guard request != nil || engine.isRunning else { return }
        engine.inputNode.removeTap(onBus: 0)
        engine.stop()
        request?.endAudio()
        task?.cancel()
        request = nil
        task = nil
        recognizer = nil
        let session = AVAudioSession.sharedInstance()
        // Dentro de una lección la voz se queda con el audio: la respuesta se oye sin esperar.
        if PhraseVoice.shared?.takeBack() == true { return }
        // Con un ambiente en pausa, el audio se queda abierto para que pueda seguir.
        if SoulSoundPlugin.current == nil { try? session.setActive(false, options: .notifyOthersOnDeactivation) }
        try? session.setCategory(.playback, mode: .default)
    }

    /// Qué tan fuerte se oye, de 0 a 1, para dibujar la onda.
    private func measure(_ buffer: AVAudioPCMBuffer) {
        guard Date().timeIntervalSince(lastLevel) > 0.06, let samples = buffer.floatChannelData?[0], buffer.frameLength > 0 else { return }
        lastLevel = Date()
        var sum: Float = 0
        for index in stride(from: 0, to: Int(buffer.frameLength), by: 4) { sum += samples[index] * samples[index] }
        let power = 20 * log10(max(0.000_01, sqrt(sum / Float(buffer.frameLength / 4 + 1))))
        notifyListeners("speech", data: ["level": Double(max(0, min(1, (power + 50) / 40)))])
    }
}
