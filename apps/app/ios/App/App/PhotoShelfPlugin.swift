import Capacitor
import ImageIO
import Photos
import PhotosUI
import UIKit
import UniformTypeIdentifiers

/// El carrete para la galería de la app: álbumes, lo más reciente y miniaturas.
/// También recibe lo que se comparte desde Fotos.
@objc(PhotoShelfPlugin)
final class PhotoShelfPlugin: CAPPlugin, CAPBridgedPlugin, PHPhotoLibraryChangeObserver {
    let identifier = "PhotoShelfPlugin"
    let jsName = "PhotoShelf"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "access", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "albums", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "items", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "thumbs", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "chooseMore", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openSettings", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "takeShared", returnType: CAPPluginReturnPromise)
    ]

    private static let group = "group.mx.vitamate.app"
    private static let inbox = "Compartido"
    private let queue = DispatchQueue(label: "mx.vitamate.photoshelf", qos: .userInitiated)
    private let manager = PHCachingImageManager()
    /// Consultas ya hechas. Sólo se tocan dentro de `queue`.
    private var fetched: [String: PHFetchResult<PHAsset>] = [:]
    private var observing = false

    override func load() {
        manager.allowsCachingHighQualityImages = false
        queue.async { Self.sweep() }
    }

    deinit { if observing { PHPhotoLibrary.shared().unregisterChangeObserver(self) } }

    // MARK: - Permiso

    /// `ask`: sólo entonces aparece la pregunta de iOS.
    @objc func access(_ call: CAPPluginCall) {
        let ask = call.getBool("ask") ?? false
        Task {
            var status = PHPhotoLibrary.authorizationStatus(for: .readWrite)
            if status == .notDetermined && ask { status = await PHPhotoLibrary.requestAuthorization(for: .readWrite) }
            call.resolve(["state": Self.name(status)])
        }
    }

    private static func name(_ status: PHAuthorizationStatus) -> String {
        switch status {
        case .authorized: return "full"
        case .limited: return "limited"
        case .notDetermined: return "ask"
        default: return "denied"
        }
    }

    private var allowed: Bool {
        let status = PHPhotoLibrary.authorizationStatus(for: .readWrite)
        return status == .authorized || status == .limited
    }

    /// Con acceso limitado, elegir qué más puede ver la app.
    @objc func chooseMore(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard var top = self?.bridge?.viewController else { return call.resolve() }
            while let next = top.presentedViewController { top = next }
            PHPhotoLibrary.shared().presentLimitedLibraryPicker(from: top) { _ in call.resolve() }
        }
    }

    @objc func openSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
            call.resolve()
        }
    }

    // MARK: - Álbumes y contenido

    private static func options(_ kind: String) -> PHFetchOptions {
        let options = PHFetchOptions()
        let image = NSPredicate(format: "mediaType == %d", PHAssetMediaType.image.rawValue)
        let video = NSPredicate(format: "mediaType == %d", PHAssetMediaType.video.rawValue)
        options.predicate = kind == "photos" ? image : kind == "videos" ? video : NSCompoundPredicate(orPredicateWithSubpredicates: [image, video])
        return options
    }

    private static func collection(_ album: String) -> PHAssetCollection? {
        album.isEmpty
            ? PHAssetCollection.fetchAssetCollections(with: .smartAlbum, subtype: .smartAlbumUserLibrary, options: nil).firstObject
            : PHAssetCollection.fetchAssetCollections(withLocalIdentifiers: [album], options: nil).firstObject
    }

    /// Sin ordenar por fecha: así queda en el orden en que se guardó cada cosa, como en Recientes de Fotos.
    private func assets(_ album: String, _ kind: String) -> PHFetchResult<PHAsset>? {
        let key = "\(kind)|\(album)"
        if let known = fetched[key] { return known }
        guard let collection = Self.collection(album) else { return nil }
        let result = PHAsset.fetchAssets(in: collection, options: Self.options(kind))
        if !observing { observing = true; PHPhotoLibrary.shared().register(self) }
        fetched[key] = result
        return result
    }

    private static func describe(_ asset: PHAsset) -> [String: Any] {
        ["id": asset.localIdentifier, "video": asset.mediaType == .video, "seconds": asset.duration]
    }

    @objc func albums(_ call: CAPPluginCall) {
        guard allowed else { return call.resolve(["albums": []]) }
        let kind = call.getString("kind") ?? "all"
        queue.async { [weak self] in
            guard let self else { return call.resolve(["albums": []]) }
            var list: [[String: Any]] = []
            let add = { (collection: PHAssetCollection, id: String) in
                guard let result = self.assets(id, kind), result.count > 0 || id.isEmpty else { return }
                var entry: [String: Any] = ["id": id, "title": collection.localizedTitle ?? "", "count": result.count]
                if let last = result.lastObject { entry["cover"] = last.localIdentifier }
                list.append(entry)
            }
            if let all = Self.collection("") { add(all, "") }
            let smart: [PHAssetCollectionSubtype] = [.smartAlbumFavorites, .smartAlbumVideos, .smartAlbumSelfPortraits, .smartAlbumLivePhotos, .smartAlbumDepthEffect, .smartAlbumPanoramas, .smartAlbumScreenshots, .smartAlbumSlomoVideos, .smartAlbumTimelapses, .smartAlbumAnimated]
            let mine = PHAssetCollection.fetchAssetCollections(with: .album, subtype: .any, options: nil)
            mine.enumerateObjects { collection, _, _ in add(collection, collection.localIdentifier) }
            for subtype in smart {
                if let collection = PHAssetCollection.fetchAssetCollections(with: .smartAlbum, subtype: subtype, options: nil).firstObject { add(collection, collection.localIdentifier) }
            }
            call.resolve(["albums": list])
        }
    }

    /// Lo último guardado primero.
    @objc func items(_ call: CAPPluginCall) {
        guard allowed else { return call.resolve(["total": 0, "items": []]) }
        let album = call.getString("album") ?? ""
        let kind = call.getString("kind") ?? "all"
        let offset = max(0, call.getInt("offset") ?? 0)
        let limit = min(300, max(1, call.getInt("limit") ?? 120))
        queue.async { [weak self] in
            guard let result = self?.assets(album, kind) else { return call.resolve(["total": 0, "items": []]) }
            let total = result.count
            let from = min(offset, total)
            let items = (from..<min(total, from + limit)).map { Self.describe(result.object(at: total - 1 - $0)) }
            call.resolve(["total": total, "items": items])
        }
    }

    @objc func thumbs(_ call: CAPPluginCall) {
        let ids = (call.getArray("ids", String.self) ?? []).prefix(60)
        let side = CGFloat(min(600, max(80, call.getInt("side") ?? 240)))
        guard allowed, !ids.isEmpty else { return call.resolve(["thumbs": [:]]) }
        queue.async { [weak self] in
            guard let self else { return call.resolve(["thumbs": [:]]) }
            var found: [PHAsset] = []
            PHAsset.fetchAssets(withLocalIdentifiers: Array(ids), options: nil).enumerateObjects { asset, _, _ in found.append(asset) }
            let lock = NSLock()
            var thumbs: [String: String] = [:]
            let group = DispatchGroup()
            for asset in found {
                group.enter()
                self.thumb(asset, side) { image in
                    // Comprimir fuera de la cola principal mantiene fluida la pantalla.
                    DispatchQueue.global(qos: .userInitiated).async {
                        if let data = image?.jpegData(compressionQuality: 0.72) {
                            lock.lock(); thumbs[asset.localIdentifier] = "data:image/jpeg;base64," + data.base64EncodedString(); lock.unlock()
                        }
                        group.leave()
                    }
                }
            }
            group.notify(queue: self.queue) { call.resolve(["thumbs": thumbs]) }
        }
    }

    /// La miniatura del teléfono; si lo original sólo está en iCloud, la que haya.
    private func thumb(_ asset: PHAsset, _ side: CGFloat, _ done: @escaping (UIImage?) -> Void) {
        let options = PHImageRequestOptions()
        options.deliveryMode = .highQualityFormat
        options.resizeMode = .fast
        options.isNetworkAccessAllowed = false
        let size = CGSize(width: side, height: side)
        manager.requestImage(for: asset, targetSize: size, contentMode: .aspectFill, options: options) { [weak self] image, _ in
            if image != nil { return done(image) }
            guard let self else { return done(nil) }
            let rough = PHImageRequestOptions()
            rough.deliveryMode = .fastFormat
            rough.isNetworkAccessAllowed = true
            self.manager.requestImage(for: asset, targetSize: size, contentMode: .aspectFill, options: rough) { image, _ in done(image) }
        }
    }

    func photoLibraryDidChange(_ change: PHChange) {
        queue.async { [weak self] in
            guard let self else { return }
            let touched = self.fetched.values.contains { change.changeDetails(for: $0) != nil }
            guard touched else { return }
            self.fetched = [:]
            self.notifyListeners("changed", data: [:])
        }
    }

    // MARK: - Lo compartido desde Fotos

    /// Entrega lo que dejó la extensión de compartir y lo quita de su buzón.
    @objc func takeShared(_ call: CAPPluginCall) {
        queue.async {
            guard let root = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: Self.group)?.appendingPathComponent(Self.inbox, isDirectory: true),
                  let folders = try? FileManager.default.contentsOfDirectory(at: root, includingPropertiesForKeys: [.creationDateKey]) else {
                return call.resolve(["items": []])
            }
            let made = { (url: URL) in (try? url.resourceValues(forKeys: [.creationDateKey]))?.creationDate ?? .distantPast }
            // «lista» se escribe al final: una carpeta sin ella todavía se está copiando.
            let ready = folders.filter { FileManager.default.fileExists(atPath: $0.appendingPathComponent("lista").path) }.sorted { made($0) > made($1) }
            var items: [[String: Any]] = []
            if let newest = ready.first, made(newest) > Date().addingTimeInterval(-3_600) {
                let files = (try? FileManager.default.contentsOfDirectory(at: newest, includingPropertiesForKeys: nil)) ?? []
                for file in files.filter({ $0.lastPathComponent != "lista" }).sorted(by: { $0.lastPathComponent < $1.lastPathComponent }) {
                    let video = UTType(filenameExtension: file.pathExtension)?.conforms(to: .movie) ?? false
                    let output = FileManager.default.temporaryDirectory.appendingPathComponent("historia-\(UUID().uuidString).\(video ? file.pathExtension : "jpg")")
                    if video { guard (try? FileManager.default.moveItem(at: file, to: output)) != nil else { continue } } else {
                        guard let data = Self.photo(file), (try? data.write(to: output)) != nil else { continue }
                    }
                    items.append(["path": output.absoluteString, "video": video])
                }
            }
            for folder in ready { try? FileManager.default.removeItem(at: folder) }
            for folder in folders where made(folder) < Date().addingTimeInterval(-3_600) { try? FileManager.default.removeItem(at: folder) }
            call.resolve(["items": items])
        }
    }

    /// Derecha y con un tamaño que no agota la memoria. No conserva la ubicación.
    private static func photo(_ url: URL) -> Data? {
        guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
              let image = CGImageSourceCreateThumbnailAtIndex(source, 0, [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: 2_160] as CFDictionary) else { return nil }
        return UIImage(cgImage: image).jpegData(compressionQuality: 0.92)
    }

    /// Copias temporales que ya nadie usa.
    private static func sweep() {
        let folder = FileManager.default.temporaryDirectory
        let files = (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: [.contentModificationDateKey])) ?? []
        for file in files where file.lastPathComponent.hasPrefix("historia-") {
            let changed = (try? file.resourceValues(forKeys: [.contentModificationDateKey]))?.contentModificationDate ?? Date()
            if changed < Date().addingTimeInterval(-172_800) { try? FileManager.default.removeItem(at: file) }
        }
    }
}
