import AVFoundation
import Capacitor

/// Recorta y comprime un video en el teléfono antes de subirlo.
@objc(VideoToolsPlugin)
final class VideoToolsPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "VideoToolsPlugin"
    let jsName = "VideoTools"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "trim", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "append", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "discard", returnType: CAPPluginReturnPromise)
    ]

    private static let maximumBytes: Int64 = 40_000_000

    /// Escribe por partes una grabación hecha dentro de la app.
    @objc func append(_ call: CAPPluginCall) {
        guard let encoded = call.getString("data"), let data = Data(base64Encoded: encoded) else {
            call.reject("El video no es válido.")
            return
        }
        do {
            if let url = Self.fileURL(call.getString("path")) {
                guard Self.isOurs(url) else { return call.reject("El video no es válido.") }
                let handle = try FileHandle(forWritingTo: url)
                defer { try? handle.close() }
                try handle.seekToEnd()
                try handle.write(contentsOf: data)
                call.resolve(["path": url.absoluteString])
            } else {
                let url = Self.temporaryFile()
                try data.write(to: url)
                call.resolve(["path": url.absoluteString])
            }
        } catch {
            call.reject("No pudimos preparar el video.")
        }
    }

    @objc func trim(_ call: CAPPluginCall) {
        guard let source = Self.fileURL(call.getString("path")) else {
            call.reject("El video no es válido.")
            return
        }
        let start = max(0, call.getDouble("start") ?? 0)
        let duration = min(60, max(0.3, call.getDouble("duration") ?? 60))
        let muted = call.getBool("muted") ?? false
        Task {
            // 720p en H.264: se reproduce en cualquier teléfono y también en la web.
            // Si por el movimiento no cabe completo, se baja el tamaño en vez de cortarlo.
            for preset in [AVAssetExportPreset1280x720, AVAssetExportPreset960x540, AVAssetExportPreset640x480] {
                if let output = await Self.export(source, preset: preset, start: start, duration: duration, muted: muted) {
                    call.resolve(["path": output.absoluteString])
                    return
                }
            }
            call.reject("No pudimos preparar el video.")
        }
    }

    private static func export(_ source: URL, preset: String, start: Double, duration: Double, muted: Bool) async -> URL? {
        let original = AVURLAsset(url: source)
        var asset: AVAsset = original
        if muted {
            guard let silent = try? await withoutSound(original) else { return nil }
            asset = silent
        }
        guard let total = try? await asset.load(.duration).seconds,
              let export = AVAssetExportSession(asset: asset, presetName: preset) else { return nil }
        let output = temporaryFile()
        export.outputURL = output
        export.outputFileType = .mp4
        export.shouldOptimizeForNetworkUse = true
        export.fileLengthLimit = maximumBytes
        // La ubicación y otros datos del archivo no se comparten.
        export.metadataItemFilter = .forSharing()
        export.timeRange = CMTimeRange(
            start: CMTime(seconds: start, preferredTimescale: 600),
            duration: CMTime(seconds: duration, preferredTimescale: 600)
        )
        await export.export()
        let expected = min(duration, total - start)
        if export.status == .completed, let length = try? await AVURLAsset(url: output).load(.duration).seconds, length > expected - 0.5 {
            return output
        }
        CAPLog.print("VideoTools:", preset, export.error?.localizedDescription ?? "no cupo completo")
        try? FileManager.default.removeItem(at: output)
        return nil
    }

    /// El mismo video sin su pista de audio, con la orientación original.
    private static func withoutSound(_ asset: AVAsset) async throws -> AVAsset? {
        let composition = AVMutableComposition()
        guard let video = try await asset.loadTracks(withMediaType: .video).first,
              let track = composition.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid) else { return nil }
        try track.insertTimeRange(await video.load(.timeRange), of: video, at: .zero)
        track.preferredTransform = try await video.load(.preferredTransform)
        return composition
    }

    /// Sólo borra lo que este plugin creó.
    @objc func discard(_ call: CAPPluginCall) {
        if let url = Self.fileURL(call.getString("path")), Self.isOurs(url) {
            try? FileManager.default.removeItem(at: url)
        }
        call.resolve()
    }

    private static func temporaryFile() -> URL {
        FileManager.default.temporaryDirectory.appendingPathComponent("historia-\(UUID().uuidString).mp4")
    }

    private static func isOurs(_ url: URL) -> Bool {
        url.lastPathComponent.hasPrefix("historia-")
            && url.deletingLastPathComponent().standardizedFileURL.path == FileManager.default.temporaryDirectory.standardizedFileURL.path
    }

    private static func fileURL(_ value: String?) -> URL? {
        guard let value, !value.isEmpty else { return nil }
        if let url = URL(string: value), url.isFileURL { return url }
        return value.hasPrefix("/") ? URL(fileURLWithPath: value) : nil
    }
}
