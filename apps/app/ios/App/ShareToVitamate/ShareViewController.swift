import UIKit
import UniformTypeIdentifiers

/// Desde Fotos, Compartir y VITAMATE: guarda una copia para la app y la abre para elegir a quién mandarla o dónde publicarla.
@objc(ShareViewController)
final class ShareViewController: UIViewController {
    private static let group = "group.mx.vitamate.app"
    private let title_ = UILabel()
    private let text = UILabel()
    private let spinner = UIActivityIndicatorView(style: .large)
    private let button = UIButton(type: .system)
    private var english: Bool { Locale.preferredLanguages.first?.hasPrefix("en") ?? false }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor { $0.userInterfaceStyle == .dark ? UIColor(red: 16 / 255, green: 18 / 255, blue: 20 / 255, alpha: 1) : UIColor(red: 246 / 255, green: 247 / 255, blue: 243 / 255, alpha: 1) }
        title_.font = .preferredFont(forTextStyle: .title2).bold()
        title_.text = english ? "Opening VITAMATE" : "Abriendo VITAMATE"
        text.font = .preferredFont(forTextStyle: .body)
        text.textColor = .secondaryLabel
        for label in [title_, text] { label.textAlignment = .center; label.numberOfLines = 0; label.adjustsFontForContentSizeCategory = true }
        button.setTitle(english ? "Done" : "Listo", for: .normal)
        button.titleLabel?.font = .preferredFont(forTextStyle: .headline)
        button.addTarget(self, action: #selector(finish), for: .touchUpInside)
        button.isHidden = true
        let stack = UIStackView(arrangedSubviews: [spinner, title_, text, button])
        stack.axis = .vertical
        stack.alignment = .center
        stack.spacing = 14
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            stack.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 32),
            stack.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -32)
        ])
        spinner.startAnimating()
        Task { await collect() }
    }

    private func collect() async {
        let providers = (extensionContext?.inputItems as? [NSExtensionItem] ?? []).flatMap { $0.attachments ?? [] }
        guard let root = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: Self.group) else { return fail() }
        let folder = root.appendingPathComponent("Compartido", isDirectory: true).appendingPathComponent(UUID().uuidString, isDirectory: true)
        guard (try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)) != nil else { return fail() }
        var saved = 0
        for (index, provider) in providers.prefix(11).enumerated() {
            let type: UTType = provider.hasItemConformingToTypeIdentifier(UTType.movie.identifier) ? .movie : .image
            if await Self.copy(provider, type, to: folder, named: String(format: "%02d", index)) { saved += 1 }
        }
        guard saved > 0, (try? Data().write(to: folder.appendingPathComponent("lista"))) != nil else {
            try? FileManager.default.removeItem(at: folder)
            return fail()
        }
        if open() { try? await Task.sleep(nanoseconds: 700_000_000); finish() } else { waitForPerson() }
    }

    /// El archivo que entrega iOS se borra al salir del bloque: ahí mismo se copia.
    private static func copy(_ provider: NSItemProvider, _ type: UTType, to folder: URL, named name: String) async -> Bool {
        let file = await withCheckedContinuation { (done: CheckedContinuation<Bool, Never>) in
            provider.loadFileRepresentation(forTypeIdentifier: type.identifier) { url, _ in
                guard let url else { return done.resume(returning: false) }
                let ending = url.pathExtension.isEmpty ? (type == .movie ? "mov" : "jpg") : url.pathExtension
                done.resume(returning: (try? FileManager.default.copyItem(at: url, to: folder.appendingPathComponent("\(name).\(ending)"))) != nil)
            }
        }
        if file || type == .movie { return file }
        // Una captura recién hecha llega como imagen, sin archivo.
        return await withCheckedContinuation { done in
            provider.loadItem(forTypeIdentifier: UTType.image.identifier) { item, _ in
                let data = (item as? UIImage)?.jpegData(compressionQuality: 0.92) ?? (item as? Data)
                done.resume(returning: data.flatMap { try? $0.write(to: folder.appendingPathComponent("\(name).jpg")) } != nil)
            }
        }
    }

    private func open() -> Bool {
        guard let url = URL(string: "mx.vitamate://compartir") else { return false }
        let selector = NSSelectorFromString("openURL:options:completionHandler:")
        var responder: UIResponder? = self
        while let current = responder {
            // Es el mismo camino que usan las demás apps para llevar de Fotos a la suya.
            if let application = current as? UIApplication, application.responds(to: selector), let method = application.method(for: selector) {
                typealias Open = @convention(c) (AnyObject, Selector, NSURL, NSDictionary, AnyObject?) -> Void
                unsafeBitCast(method, to: Open.self)(application, selector, url as NSURL, [:] as NSDictionary, nil)
                return true
            }
            responder = current.next
        }
        return false
    }

    private func waitForPerson() {
        spinner.stopAnimating()
        title_.text = english ? "Ready" : "Listo"
        text.text = english ? "Open VITAMATE to choose who to send it to or where to post it." : "Abre VITAMATE para elegir a quién mandarlo o dónde publicarlo."
        button.isHidden = false
    }

    private func fail() {
        spinner.stopAnimating()
        title_.text = english ? "We couldn't open that" : "No pudimos abrir eso"
        text.text = english ? "Try again with other photos or a shorter video." : "Inténtalo de nuevo con otras fotos o un video más corto."
        button.isHidden = false
    }

    @objc private func finish() { extensionContext?.completeRequest(returningItems: nil) }
}

private extension UIFont {
    func bold() -> UIFont { fontDescriptor.withSymbolicTraits(.traitBold).map { UIFont(descriptor: $0, size: 0) } ?? self }
}
