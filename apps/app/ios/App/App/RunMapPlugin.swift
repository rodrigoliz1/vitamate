import Capacitor
import MapKit
import UIKit

/// Mapas de Apple dentro de la página. El elemento web se desliza, así que WebKit le crea una vista propia:
/// ahí se coloca el mapa, debajo de los botones de la app y junto con el resto de la página.
@objc(RunMapPlugin)
final class RunMapPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "RunMapPlugin"
    let jsName = "RunMap"
    let pluginMethods: [CAPPluginMethod] = ["create", "draw", "extend", "camera", "style", "cursor", "pencil", "remove", "picture", "path", "search"].map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }
    private var maps: [String: RunMapView] = [:]

    private func main(_ work: @escaping () -> Void) { DispatchQueue.main.async(execute: work) }
    private func with(_ call: CAPPluginCall, _ work: @escaping (RunMapView) -> Void) { let id = call.getString("id") ?? ""; main { if let map = self.maps[id] { work(map) }; call.resolve() } }

    /// `mark` es la altura del contenido del elemento: distinta en cada mapa, sirve para reconocerlo.
    @objc func create(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), let mark = call.getDouble("mark") else { return call.reject("Faltan datos.") }
        let options = call.jsObjectRepresentation
        main {
            self.maps.removeValue(forKey: id)?.leave()
            let map = RunMapView(frame: .zero)
            map.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            map.tell = { [weak self] name, data in self?.notifyListeners("map", data: data.merging(["id": id, "event": name]) { $1 }) }
            map.lost = { [weak self] in self?.place(id, mark, 100) { _ in } }
            self.maps[id] = map
            self.place(id, mark, 100) { ok in
                if ok { map.apply(options) }
                call.resolve(["ready": ok])
            }
        }
    }
    /// Pone el mapa en su hueco. WebKit puede rehacer ese hueco (al entrar la pantalla, al girar): entonces el mapa se queda sin ventana y se vuelve a colocar.
    private func place(_ id: String, _ mark: Double, _ tries: Int, _ done: @escaping (Bool) -> Void) {
        guard let map = maps[id] else { return done(false) }
        guard let web = webView, let host = Self.find(web, mark) else {
            if tries > 0 { DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) { self.place(id, mark, tries - 1, done) } } else { done(false) }
            return
        }
        host.isScrollEnabled = false
        host.clipsToBounds = true
        if map.superview !== host { map.frame = host.bounds; host.addSubview(map) }
        done(true)
    }
    private static func find(_ view: UIView, _ mark: Double) -> UIScrollView? {
        for child in view.subviews {
            if let scroll = child as? UIScrollView, abs(scroll.contentSize.height - mark) < 1.5 { return scroll }
            if let found = find(child, mark) { return found }
        }
        return nil
    }

    @objc func draw(_ call: CAPPluginCall) { let options = call.jsObjectRepresentation; with(call) { $0.apply(options) } }
    @objc func extend(_ call: CAPPluginCall) { let line = call.getString("line") ?? "", fresh = call.getBool("fresh") ?? false; with(call) { $0.extend(RunLine.read(line), fresh: fresh) } }
    @objc func camera(_ call: CAPPluginCall) { let action = call.getString("action") ?? "fit"; with(call) { $0.camera(action) } }
    @objc func style(_ call: CAPPluginCall) { let name = call.getString("name") ?? ""; with(call) { $0.style(name) } }
    @objc func cursor(_ call: CAPPluginCall) { let lat = call.getDouble("lat"), lon = call.getDouble("lon"); with(call) { $0.cursor(lat.flatMap { lat in lon.map { CLLocationCoordinate2D(latitude: lat, longitude: $0) } }) } }
    @objc func pencil(_ call: CAPPluginCall) { let on = call.getBool("on") ?? false; with(call) { $0.pencil(on) } }
    @objc func remove(_ call: CAPPluginCall) { let id = call.getString("id") ?? ""; main { self.maps.removeValue(forKey: id)?.leave(); call.resolve() } }

    /// Imagen fija del recorrido, con su mapa.
    @objc func picture(_ call: CAPPluginCall) {
        let lines = (call.getArray("lines") ?? []).compactMap { $0 as? String }.map(RunLine.read).filter { $0.count > 1 }
        guard !lines.isEmpty else { return call.reject("No hay recorrido.") }
        let size = CGSize(width: call.getDouble("width") ?? 360, height: call.getDouble("height") ?? 240), dark = call.getBool("dark") ?? true
        let options = MKMapSnapshotter.Options()
        options.size = size
        options.scale = 2
        options.traitCollection = UITraitCollection(userInterfaceStyle: dark ? .dark : .light)
        options.pointOfInterestFilter = .excludingAll
        let box = lines.flatMap { $0 }.reduce(MKMapRect.null) { $0.union(MKMapRect(origin: MKMapPoint($1), size: .init(width: 1, height: 1))) }
        options.mapRect = box.insetBy(dx: -max(200, box.width * 0.18), dy: -max(200, box.height * 0.18))
        MKMapSnapshotter(options: options).start(with: .global(qos: .userInitiated)) { snapshot, _ in
            guard let snapshot else { return call.reject("Sin conexión no hay mapa.") }
            let image = UIGraphicsImageRenderer(size: size, format: { let format = UIGraphicsImageRendererFormat(); format.scale = 2; return format }()).image { _ in
                snapshot.image.draw(at: .zero)
                for line in lines {
                    let path = UIBezierPath()
                    for (index, spot) in line.enumerated() { let point = snapshot.point(for: spot); if index == 0 { path.move(to: point) } else { path.addLine(to: point) } }
                    path.lineJoinStyle = .round; path.lineCapStyle = .round
                    UIColor.black.withAlphaComponent(0.55).setStroke(); path.lineWidth = 7; path.stroke()
                    UIColor.vitaLime.setStroke(); path.lineWidth = 4; path.stroke()
                }
            }
            guard let data = image.jpegData(compressionQuality: 0.85) else { return call.reject("No pudimos hacer la imagen.") }
            call.resolve(["image": "data:image/jpeg;base64," + data.base64EncodedString()])
        }
    }

    /// Camino a pie entre dos puntos. Sólo a pie: una ruta para coches no sirve para correr.
    @objc func path(_ call: CAPPluginCall) {
        guard let spots = (call.getArray("points") as? [[Double]]), spots.count == 2, spots.allSatisfy({ $0.count == 2 }) else { return call.reject("Faltan puntos.") }
        let places = spots.map { MKMapItem(placemark: MKPlacemark(coordinate: .init(latitude: $0[0], longitude: $0[1]))) }
        let request = MKDirections.Request()
        request.source = places[0]; request.destination = places[1]; request.transportType = .walking
        MKDirections(request: request).calculate { answer, _ in
            guard let route = answer?.routes.first else { return call.reject("No hay un camino a pie conocido.") }
            var spots = [CLLocationCoordinate2D](repeating: .init(), count: route.polyline.pointCount)
            route.polyline.getCoordinates(&spots, range: NSRange(location: 0, length: spots.count))
            call.resolve(["line": RunLine.write(spots), "meters": route.distance])
        }
    }
    @objc func search(_ call: CAPPluginCall) {
        let request = MKLocalSearch.Request()
        request.naturalLanguageQuery = call.getString("query") ?? ""
        if let lat = call.getDouble("lat"), let lon = call.getDouble("lon") { request.region = MKCoordinateRegion(center: .init(latitude: lat, longitude: lon), latitudinalMeters: 30_000, longitudinalMeters: 30_000) }
        MKLocalSearch(request: request).start { answer, _ in
            call.resolve(["items": (answer?.mapItems ?? []).prefix(8).map { ["name": $0.name ?? "", "detail": $0.placemark.title ?? "", "lat": $0.placemark.coordinate.latitude, "lon": $0.placemark.coordinate.longitude] as [String: Any] }])
        }
    }
}

extension UIColor {
    static let vitaLime = UIColor(red: 0.776, green: 0.890, blue: 0.447, alpha: 1)
    convenience init(hex: String) {
        let value = UInt32(hex.dropFirst(), radix: 16) ?? 0xC6E372
        self.init(red: CGFloat(value >> 16 & 255) / 255, green: CGFloat(value >> 8 & 255) / 255, blue: CGFloat(value & 255) / 255, alpha: 1)
    }
}

/// El mismo texto compacto de domain/run/geo.ts (`packLine`).
enum RunLine {
    static func read(_ text: String) -> [CLLocationCoordinate2D] {
        var values: [Int] = [], value = 0, shift = 0
        for byte in text.utf8 {
            let part = Int(byte) - 63
            guard part >= 0, part < 64, shift < 60 else { return [] }
            value |= (part & 31) << shift; shift += 5
            if part < 32 { values.append(value & 1 == 1 ? -(value + 1) / 2 : value / 2); value = 0; shift = 0 }
        }
        var out: [CLLocationCoordinate2D] = [], lat = 0, lon = 0
        for index in stride(from: 0, to: values.count - 1, by: 2) {
            lat += values[index]; lon += values[index + 1]
            let spot = CLLocationCoordinate2D(latitude: Double(lat) / 1e5, longitude: Double(lon) / 1e5)
            if CLLocationCoordinate2DIsValid(spot) { out.append(spot) }
        }
        return out
    }
    static func write(_ line: [CLLocationCoordinate2D]) -> String {
        var out = "", lat = 0, lon = 0
        func put(_ value: Int) { var left = value < 0 ? -value * 2 - 1 : value * 2; while left >= 32 { out.unicodeScalars.append(UnicodeScalar(UInt8(left % 32 + 95))); left /= 32 }; out.unicodeScalars.append(UnicodeScalar(UInt8(left + 63))) }
        for spot in line { let y = Int((spot.latitude * 1e5).rounded()), x = Int((spot.longitude * 1e5).rounded()); put(y - lat); put(x - lon); lat = y; lon = x }
        return out
    }
}

private final class RunTrace: MKPolyline { var color = UIColor.vitaLime; var width: CGFloat = 5; var dashed = false }
private final class RunShade: MKGradientLine { var width: CGFloat = 5 }
private class MKGradientLine: MKPolyline { var colors: [UIColor] = []; var stops: [CGFloat] = [] }
private final class RunZone: MKCircle {}
private final class RunPin: NSObject, MKAnnotation {
    @objc dynamic var coordinate: CLLocationCoordinate2D
    let kind: String, title: String?, key: String
    init(_ spot: CLLocationCoordinate2D, kind: String, title: String?, key: String) { coordinate = spot; self.kind = kind; self.title = title; self.key = key }
}

final class RunMapView: MKMapView, MKMapViewDelegate, UIGestureRecognizerDelegate {
    var tell: ((String, [String: Any]) -> Void)?
    var lost: (() -> Void)?
    private var tail: [CLLocationCoordinate2D] = []
    private var tailLine: RunTrace?
    private var marker: RunPin?
    private var following = false
    private var moving = false
    private var room = UIEdgeInsets(top: 30, left: 30, bottom: 30, right: 30)
    private lazy var pen = UIPanGestureRecognizer(target: self, action: #selector(penMoved))
    private var sketch: [CLLocationCoordinate2D] = []
    private var sketchLine: RunTrace?

    override init(frame: CGRect) {
        super.init(frame: frame)
        delegate = self
        showsCompass = true
        pointOfInterestFilter = MKPointOfInterestFilter(including: [.park, .fitnessCenter, .beach, .nationalPark, .restroom, .stadium])
        overrideUserInterfaceStyle = .dark
        let tap = UITapGestureRecognizer(target: self, action: #selector(tapped))
        tap.delegate = self
        addGestureRecognizer(tap)
        pen.maximumNumberOfTouches = 1
        pen.isEnabled = false
        addGestureRecognizer(pen)
    }
    required init?(coder: NSCoder) { nil }

    override func didMoveToWindow() {
        super.didMoveToWindow()
        if window == nil, lost != nil { DispatchQueue.main.async { [weak self] in self?.lost?() } }
    }
    func leave() { lost = nil; setUserTrackingMode(.none, animated: false); showsUserLocation = false; delegate = nil; removeFromSuperview() }

    func apply(_ options: [String: Any]) {
        if let edges = options["room"] as? [Double], edges.count == 4 { room = UIEdgeInsets(top: edges[0], left: edges[1], bottom: edges[2], right: edges[3]); layoutMargins = UIEdgeInsets(top: max(0, edges[0] - 20), left: 8, bottom: max(0, edges[2] - 20), right: 8) }
        if let name = options["style"] as? String { style(name) }
        if let light = options["light"] as? Bool { overrideUserInterfaceStyle = light ? .light : .dark }
        if let fixed = options["fixed"] as? Bool { isUserInteractionEnabled = !fixed }
        if let user = options["user"] as? Bool { showsUserLocation = user }
        if let tracks = options["tracks"] as? [[String: Any]] {
            removeOverlays(overlays); tailLine = nil; tail = []
            for track in tracks {
                var spots = RunLine.read(track["line"] as? String ?? "")
                guard spots.count > 1 else { continue }
                let width = track["width"] as? Double ?? 5
                if let colors = track["colors"] as? [String], let stops = track["stops"] as? [Double], colors.count == stops.count, colors.count > 1 {
                    let line = RunShade(coordinates: &spots, count: spots.count)
                    line.colors = colors.map(UIColor.init(hex:)); line.stops = stops.map { CGFloat($0) }; line.width = width
                    addOverlay(line, level: .aboveRoads)
                } else {
                    let line = RunTrace(coordinates: &spots, count: spots.count)
                    line.color = (track["color"] as? String).map(UIColor.init(hex:))?.withAlphaComponent(track["alpha"] as? Double ?? 1) ?? .vitaLime
                    line.width = width; line.dashed = track["dashed"] as? Bool ?? false
                    // El verde claro se pierde sobre los parques del mapa de día: lleva un borde oscuro.
                    if track["color"] == nil, !line.dashed, overrideUserInterfaceStyle != .dark {
                        let edge = RunTrace(coordinates: &spots, count: spots.count)
                        edge.color = UIColor(red: 0.13, green: 0.2, blue: 0.05, alpha: 0.85); edge.width = width + 4
                        addOverlay(edge, level: .aboveRoads)
                    }
                    addOverlay(line, level: .aboveRoads)
                }
            }
        }
        if let zones = options["zones"] as? [[String: Any]] {
            removeOverlays(overlays.filter { $0 is RunZone })
            for zone in zones { if let lat = zone["lat"] as? Double, let lon = zone["lon"] as? Double { addOverlay(RunZone(center: .init(latitude: lat, longitude: lon), radius: zone["radius"] as? Double ?? 200)) } }
        }
        if let pins = options["pins"] as? [[String: Any]] {
            removeAnnotations(annotations.filter { $0 is RunPin && $0 !== marker })
            addAnnotations(pins.compactMap { pin in
                guard let lat = pin["lat"] as? Double, let lon = pin["lon"] as? Double else { return nil }
                return RunPin(.init(latitude: lat, longitude: lon), kind: pin["kind"] as? String ?? "dot", title: pin["text"] as? String, key: pin["key"] as? String ?? "")
            })
        }
        if let action = options["camera"] as? String { camera(action) }
        if let lat = options["lat"] as? Double, let lon = options["lon"] as? Double { setRegion(MKCoordinateRegion(center: .init(latitude: lat, longitude: lon), latitudinalMeters: 1_500, longitudinalMeters: 1_500), animated: false) }
    }

    /// La corrida en vivo: se redibuja sólo la punta, no todo el recorrido.
    func extend(_ spots: [CLLocationCoordinate2D], fresh: Bool) {
        if fresh { tail = []; tailLine = nil }
        tail += spots
        guard tail.count > 1 else { return }
        let line = RunTrace(coordinates: &tail, count: tail.count)
        addOverlay(line, level: .aboveRoads)
        if let tailLine { removeOverlay(tailLine) }
        if tail.count > 60 { tail = [tail[tail.count - 1]]; tailLine = nil } else { tailLine = line }
    }

    func camera(_ action: String) {
        switch action {
        case "follow": following = true; setUserTrackingMode(.follow, animated: true); if region.span.latitudeDelta > 0.02 { zoom(700) }
        case "heading": following = true; setUserTrackingMode(.followWithHeading, animated: true)
        case "north": setUserTrackingMode(.none, animated: false); let camera = self.camera.copy() as! MKMapCamera; camera.heading = 0; camera.pitch = 0; setCamera(camera, animated: true)
        case "in": zoom(nil, by: 0.5)
        case "out": zoom(nil, by: 2)
        default:
            following = false
            setUserTrackingMode(.none, animated: false)
            var box = overlays.filter { !($0 is RunZone) }.reduce(MKMapRect.null) { $0.union($1.boundingMapRect) }
            if box.isNull { box = annotations.reduce(MKMapRect.null) { $0.union(MKMapRect(origin: MKMapPoint($1.coordinate), size: .init(width: 1, height: 1))) }.insetBy(dx: -4_000, dy: -4_000) }
            if !box.isNull { setVisibleMapRect(box.insetBy(dx: min(0, (box.width - 2_000) / 2), dy: min(0, (box.height - 2_000) / 2)), edgePadding: room, animated: false) }
        }
    }
    private func zoom(_ meters: Double?, by factor: Double = 1) {
        let center = meters == nil ? self.centerCoordinate : userLocation.location?.coordinate ?? centerCoordinate
        let next = meters.map { MKCoordinateRegion(center: center, latitudinalMeters: $0, longitudinalMeters: $0) } ?? MKCoordinateRegion(center: center, span: .init(latitudeDelta: min(100, region.span.latitudeDelta * factor), longitudeDelta: min(100, region.span.longitudeDelta * factor)))
        setRegion(next, animated: true)
    }
    func style(_ name: String) { mapType = name == "satellite" ? .hybrid : name == "muted" ? .mutedStandard : .standard }
    func cursor(_ spot: CLLocationCoordinate2D?) {
        guard let spot else { if let marker { removeAnnotation(marker) }; marker = nil; return }
        if let marker { marker.coordinate = spot } else { let pin = RunPin(spot, kind: "cursor", title: nil, key: ""); marker = pin; addAnnotation(pin) }
    }

    // MARK: Gestos

    @objc private func tapped(_ gesture: UITapGestureRecognizer) {
        guard !pen.isEnabled else { return }
        let spot = convert(gesture.location(in: self), toCoordinateFrom: self)
        tell?("tap", ["lat": spot.latitude, "lon": spot.longitude])
    }
    func pencil(_ on: Bool) { pen.isEnabled = on; isScrollEnabled = !on }
    @objc private func penMoved() {
        let spot = convert(pen.location(in: self), toCoordinateFrom: self)
        if pen.state == .began { sketch = [] }
        if let last = sketch.last, MKMapPoint(last).distance(to: MKMapPoint(spot)) < 6 { if pen.state != .ended { return } } else { sketch.append(spot) }
        if sketch.count > 1 { let line = RunTrace(coordinates: &sketch, count: sketch.count); addOverlay(line); if let sketchLine { removeOverlay(sketchLine) }; sketchLine = line }
        if pen.state == .ended || pen.state == .cancelled {
            if sketch.count > 1 { tell?("drawn", ["line": RunLine.write(sketch)]) }
            if let sketchLine { removeOverlay(sketchLine) }
            sketchLine = nil
        }
    }
    func gestureRecognizer(_ gesture: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool { true }
    func mapView(_ map: MKMapView, didChange mode: MKUserTrackingMode, animated: Bool) { if following, mode == .none { following = false; tell?("free", [:]) } }

    func mapView(_ map: MKMapView, rendererFor overlay: MKOverlay) -> MKOverlayRenderer {
        if let zone = overlay as? RunZone { let view = MKCircleRenderer(circle: zone); view.fillColor = UIColor.systemRed.withAlphaComponent(0.16); view.strokeColor = UIColor.systemRed.withAlphaComponent(0.8); view.lineWidth = 1.5; return view }
        if let line = overlay as? RunShade { let view = MKGradientPolylineRenderer(polyline: line); view.setColors(line.colors, locations: line.stops); view.lineWidth = line.width; view.lineCap = .round; view.lineJoin = .round; return view }
        if let line = overlay as? RunTrace { let view = MKPolylineRenderer(polyline: line); view.strokeColor = line.color; view.lineWidth = line.width; view.lineCap = .round; view.lineJoin = .round; if line.dashed { view.lineDashPattern = [2, 8] }; return view }
        return MKOverlayRenderer(overlay: overlay)
    }
    func mapView(_ map: MKMapView, viewFor annotation: MKAnnotation) -> MKAnnotationView? {
        guard let pin = annotation as? RunPin else { return nil }
        let view = map.dequeueReusableAnnotationView(withIdentifier: pin.kind) ?? MKAnnotationView(annotation: pin, reuseIdentifier: pin.kind)
        view.annotation = pin
        view.image = Self.badge(pin)
        view.isDraggable = pin.kind == "stop"
        view.canShowCallout = false
        view.displayPriority = pin.kind == "km" ? .defaultLow : .required
        view.zPriority = pin.kind == "cursor" ? .max : pin.kind == "km" ? .min : .defaultUnselected
        view.isAccessibilityElement = true
        view.accessibilityLabel = pin.title
        return view
    }
    func mapView(_ map: MKMapView, annotationView view: MKAnnotationView, didChange state: MKAnnotationView.DragState, fromOldState: MKAnnotationView.DragState) {
        if state == .ending || state == .canceling { view.dragState = .none }
        if state == .ending, let pin = view.annotation as? RunPin { tell?("moved", ["key": pin.key, "lat": pin.coordinate.latitude, "lon": pin.coordinate.longitude]) }
    }
    private static func badge(_ pin: RunPin) -> UIImage {
        let side: CGFloat = switch pin.kind { case "km": 20; case "cursor": 22; case "stop": 28; default: 24 }
        let back: UIColor = switch pin.kind { case "start": .vitaLime; case "end": .white; case "km": UIColor(hex: "#101214").withAlphaComponent(0.85); case "cursor": .white; case "friend": UIColor(hex: "#73D1C4"); default: UIColor(hex: "#101214") }
        return UIGraphicsImageRenderer(size: .init(width: side, height: side)).image { context in
            let box = CGRect(x: 1.5, y: 1.5, width: side - 3, height: side - 3)
            back.setFill(); context.cgContext.fillEllipse(in: box)
            (pin.kind == "stop" || pin.kind == "km" ? UIColor.vitaLime : UIColor(hex: "#101214")).setStroke(); context.cgContext.setLineWidth(pin.kind == "km" ? 1 : 3); context.cgContext.strokeEllipse(in: box)
            guard let text = pin.title, pin.kind == "km" || pin.kind == "stop" || pin.kind == "friend" else { return }
            let style: [NSAttributedString.Key: Any] = [.font: UIFont.systemFont(ofSize: pin.kind == "km" ? 9 : 12, weight: .bold), .foregroundColor: pin.kind == "friend" ? UIColor.black : UIColor.white]
            let short = String(text.prefix(3)) as NSString, size = short.size(withAttributes: style)
            short.draw(at: .init(x: (side - size.width) / 2, y: (side - size.height) / 2), withAttributes: style)
        }
    }
}
