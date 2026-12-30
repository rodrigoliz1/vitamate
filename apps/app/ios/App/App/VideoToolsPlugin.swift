import AVFoundation
import Capacitor
import CoreImage
import Photos
import UIKit

/// Recorta y comprime un video en el teléfono antes de subirlo.
@objc(VideoToolsPlugin)
final class VideoToolsPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "VideoToolsPlugin"
    let jsName = "VideoTools"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "trim", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "append", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "discard", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "savePhoto", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveVideo", returnType: CAPPluginReturnPromise)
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

    // MARK: - Guardar en Fotos

    private enum SaveError: LocalizedError {
        case permission, media
        var errorDescription: String? {
            switch self {
            case .permission: return "Permite que VITAMATE agregue a Fotos en Ajustes."
            case .media: return "No pudimos guardarla. Inténtalo de nuevo."
            }
        }
    }

    /// Sólo se pide permiso para agregar: VITAMATE no lee la fototeca.
    private static func addToLibrary(_ change: @escaping () -> Void) async throws {
        let status = await PHPhotoLibrary.requestAuthorization(for: .addOnly)
        guard status == .authorized || status == .limited else { throw SaveError.permission }
        try await PHPhotoLibrary.shared().performChanges(change)
    }

    private static func message(_ error: Error) -> String {
        (error as? SaveError)?.errorDescription ?? "No pudimos guardarla. Inténtalo de nuevo."
    }

    @objc func savePhoto(_ call: CAPPluginCall) {
        guard let encoded = call.getString("data"), let data = Data(base64Encoded: encoded), UIImage(data: data) != nil else {
            return call.reject("La imagen no es válida.")
        }
        Task {
            do {
                try await Self.addToLibrary { PHAssetCreationRequest.forAsset().addResource(with: .photo, data: data, options: nil) }
                call.resolve()
            } catch { call.reject(Self.message(error)) }
        }
    }

    /// Arma el video vertical como se ve en la historia: fondo, filtro, textos y música.
    @objc func saveVideo(_ call: CAPPluginCall) {
        Task {
            var files: [URL] = []
            defer { files.forEach { try? FileManager.default.removeItem(at: $0) } }
            do {
                let source = try await Self.local(call.getString("path"), files: &files)
                var music: URL?
                let track = call.getObject("music")
                if let address = track?["url"] as? String { music = try await Self.local(address, files: &files) }
                let overlay = call.getString("overlay").flatMap { Data(base64Encoded: $0) }.flatMap { CIImage(data: $0) }
                let scene = Scene(
                    center: CGPoint(x: call.getDouble("x") ?? 0.5, y: call.getDouble("y") ?? 0.5),
                    scale: call.getDouble("scale") ?? 1,
                    rotation: call.getDouble("rotation") ?? 0,
                    flip: call.getBool("flip") ?? false,
                    colors: (call.getArray("colors") as? [String] ?? []).compactMap(Self.color),
                    matrix: call.getArray("matrix") as? [Double],
                    overlay: overlay
                )
                let output = try await Self.compose(
                    source, scene: scene,
                    start: max(0, call.getDouble("start") ?? 0),
                    duration: min(61, max(0.3, call.getDouble("duration") ?? 60)),
                    muted: call.getBool("muted") ?? false,
                    music: music, musicStart: (track?["start"] as? NSNumber)?.doubleValue ?? 0
                )
                files.append(output)
                try await Self.addToLibrary { PHAssetCreationRequest.forAsset().addResource(with: .video, fileURL: output, options: nil) }
                call.resolve()
            } catch {
                CAPLog.print("VideoTools save:", error.localizedDescription)
                call.reject(Self.message(error))
            }
        }
    }

    private struct Scene {
        let center: CGPoint
        let scale: Double
        let rotation: Double
        let flip: Bool
        let colors: [CIColor]
        let matrix: [Double]?
        let overlay: CIImage?
    }

    private static let canvas = CGRect(x: 0, y: 0, width: 1080, height: 1920)

    /// En el simulador se prueba con un servidor de esta computadora.
    private static func isTestServer(_ url: URL) -> Bool {
        #if targetEnvironment(simulator)
        return url.host == "127.0.0.1"
        #else
        return false
        #endif
    }

    /// Un archivo del teléfono, o uno de internet que primero se descarga.
    private static func local(_ value: String?, files: inout [URL]) async throws -> URL {
        if let url = fileURL(value) { return url }
        guard let value, let url = URL(string: value), url.scheme == "https" || isTestServer(url) else { throw SaveError.media }
        let (temporary, response) = try await URLSession.shared.download(from: url)
        guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw SaveError.media }
        // AVFoundation reconoce el formato por la extensión.
        let destination = FileManager.default.temporaryDirectory
            .appendingPathComponent("historia-\(UUID().uuidString).\(url.pathExtension.isEmpty ? "mp4" : url.pathExtension)")
        try FileManager.default.moveItem(at: temporary, to: destination)
        files.append(destination)
        return destination
    }

    private static func color(_ hex: String) -> CIColor? {
        guard hex.count == 7, let value = Int(hex.dropFirst(), radix: 16) else { return nil }
        return CIColor(red: CGFloat(value >> 16) / 255, green: CGFloat(value >> 8 & 255) / 255, blue: CGFloat(value & 255) / 255)
    }

    private static func compose(_ source: URL, scene: Scene, start: Double, duration: Double, muted: Bool, music: URL?, musicStart: Double) async throws -> URL {
        let asset = AVURLAsset(url: source)
        guard let video = try await asset.loadTracks(withMediaType: .video).first else { throw SaveError.media }
        let total = try await asset.load(.duration).seconds
        let length = min(duration, total - start)
        guard length > 0.1 else { throw SaveError.media }
        let range = CMTimeRange(start: CMTime(seconds: start, preferredTimescale: 600), duration: CMTime(seconds: length, preferredTimescale: 600))
        let mix = AVMutableComposition()
        guard let picture = mix.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid) else { throw SaveError.media }
        try picture.insertTimeRange(range, of: video, at: .zero)
        picture.preferredTransform = try await video.load(.preferredTransform)
        if !muted, let sound = try await asset.loadTracks(withMediaType: .audio).first,
           let voice = mix.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) {
            try? voice.insertTimeRange(range, of: sound, at: .zero)
        }
        if let music {
            let song = AVURLAsset(url: music)
            if let sound = try await song.loadTracks(withMediaType: .audio).first,
               let track = mix.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) {
                let available = max(0, try await song.load(.duration).seconds - musicStart)
                let piece = CMTimeRange(start: CMTime(seconds: musicStart, preferredTimescale: 600), duration: CMTime(seconds: min(length, available), preferredTimescale: 600))
                try track.insertTimeRange(piece, of: sound, at: .zero)
            }
        }

        let background = gradient(scene.colors)
        // Sin manejo de color: los filtros se calculan igual que en la vista previa.
        let context = CIContext(options: [.workingColorSpace: NSNull(), .outputColorSpace: NSNull(), .cacheIntermediates: false])
        let overlay = scene.overlay.map { image in
            image.transformed(by: CGAffineTransform(scaleX: canvas.width / image.extent.width, y: canvas.height / image.extent.height))
        }
        let composition = AVMutableVideoComposition(asset: mix) { request in
            var frame = request.sourceImage
            let size = frame.extent.size
            frame = frame.transformed(by: CGAffineTransform(translationX: -frame.extent.minX - size.width / 2, y: -frame.extent.minY - size.height / 2))
            if let matrix = scene.matrix, matrix.count == 12 {
                func row(_ index: Int) -> CIVector { CIVector(x: matrix[index * 4], y: matrix[index * 4 + 1], z: matrix[index * 4 + 2], w: 0) }
                frame = frame.applyingFilter("CIColorMatrix", parameters: [
                    "inputRVector": row(0), "inputGVector": row(1), "inputBVector": row(2),
                    "inputAVector": CIVector(x: 0, y: 0, z: 0, w: 1),
                    "inputBiasVector": CIVector(x: matrix[3], y: matrix[7], z: matrix[11], w: 0)
                ]).applyingFilter("CIColorClamp")
            }
            // En Core Image el eje vertical va hacia arriba: se invierten la altura y el giro.
            let scale = canvas.width * scene.scale / size.width
            let place = CGAffineTransform(scaleX: scene.flip ? -scale : scale, y: scale)
                .concatenating(CGAffineTransform(rotationAngle: -scene.rotation * .pi / 180))
                .concatenating(CGAffineTransform(translationX: scene.center.x * canvas.width, y: (1 - scene.center.y) * canvas.height))
            var result = frame.transformed(by: place).composited(over: background)
            if let overlay { result = overlay.composited(over: result) }
            request.finish(with: result.cropped(to: canvas), context: context)
        }
        composition.renderSize = canvas.size
        composition.frameDuration = CMTime(value: 1, timescale: 30)

        guard let export = AVAssetExportSession(asset: mix, presetName: AVAssetExportPresetHighestQuality) else { throw SaveError.media }
        let output = temporaryFile()
        export.outputURL = output
        export.outputFileType = .mp4
        export.videoComposition = composition
        export.metadataItemFilter = .forSharing()
        await export.export()
        guard export.status == .completed else {
            try? FileManager.default.removeItem(at: output)
            throw export.error ?? SaveError.media
        }
        return output
    }

    private static func gradient(_ colors: [CIColor]) -> CIImage {
        let top = colors.first ?? CIColor(red: 35 / 255, green: 40 / 255, blue: 44 / 255)
        let bottom = colors.count > 1 ? colors[1] : top
        let filter = CIFilter(name: "CILinearGradient", parameters: [
            "inputPoint0": CIVector(x: 0, y: canvas.height), "inputColor0": top,
            "inputPoint1": CIVector(x: 0, y: 0), "inputColor1": bottom
        ])
        return (filter?.outputImage ?? CIImage(color: top)).cropped(to: canvas)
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
