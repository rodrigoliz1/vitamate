import SwiftUI
import WidgetKit

// MARK: - VitaLingo: racha, meta del día y palabra del día

/// Contrato con `vitalingo/widget.ts`. Trae dos semanas de palabras para que cambien sin abrir la app.
struct LingoSummary: Decodable {
    struct Word: Decodable { let day, word, meaning, icon: String; let reading: String? }
    let english: Bool
    let day: String
    let flag: String
    let streak: Int
    let active: [String]
    let xp, goal: Int
    let words: [Word]
}

struct LingoEntry: TimelineEntry {
    let date: Date
    let summary: LingoSummary?

    var english: Bool { summary?.english ?? !(Locale.preferredLanguages.first?.hasPrefix("es") ?? true) }
    func text(_ spanish: String, _ english: String) -> String { self.english ? english : spanish }
    private var key: String { DayEntry.key(date) }
    var studied: Bool { summary?.active.contains(key) ?? false }
    /// Hoy y ayer la racha sigue viva; si pasó más tiempo ya no se promete.
    var streak: Int {
        guard let summary else { return 0 }
        let yesterday = DayEntry.key(Calendar.current.date(byAdding: .day, value: -1, to: date) ?? date)
        return summary.day == key || studied || summary.active.contains(yesterday) ? summary.streak : 0
    }
    var xp: Int { summary?.day == key ? summary?.xp ?? 0 : 0 }
    var progress: Double { guard let goal = summary?.goal, goal > 0 else { return 0 }; return min(1, Double(xp) / Double(goal)) }
    var word: LingoSummary.Word? { summary?.words.first { $0.day == key } }
    /// Pico avisa según la hora: por la noche, si falta la lección, se preocupa.
    var late: Bool { !studied && Calendar.current.component(.hour, from: date) >= 19 }
    var nudge: String {
        if studied { return xp >= summary?.goal ?? 0 ? text("¡Meta cumplida!", "Goal reached!") : text("¡Vas muy bien!", "Going great!") }
        if streak > 0 { return late ? text("Tu racha te espera", "Your streak is waiting") : text("Cinco minutos y listo", "Five minutes and done") }
        return text("Empieza hoy", "Start today")
    }

    static var sample: LingoEntry {
        let english = !(Locale.preferredLanguages.first?.hasPrefix("es") ?? true)
        let today = DayEntry.key(Date())
        return .init(date: Date(), summary: .init(english: english, day: today, flag: "🇫🇷", streak: 7, active: [today], xp: 20, goal: 30, words: [.init(day: today, word: "la maison", meaning: english ? "the house" : "la casa", icon: "🏠", reading: nil)]))
    }
}

struct LingoProvider: TimelineProvider {
    private var summary: LingoSummary? {
        UserDefaults(suiteName: "group.mx.vitamate.app")?.data(forKey: "lingo").flatMap { try? JSONDecoder().decode(LingoSummary.self, from: $0) }
    }
    func placeholder(in context: Context) -> LingoEntry { .sample }
    func getSnapshot(in context: Context, completion: @escaping (LingoEntry) -> Void) { completion(context.isPreview && summary == nil ? .sample : .init(date: Date(), summary: summary)) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<LingoEntry>) -> Void) {
        let now = Date(), calendar = Calendar.current, summary = summary
        var moments = [now]
        for offset in 0..<4 {
            guard let day = calendar.date(byAdding: .day, value: offset, to: calendar.startOfDay(for: now)) else { continue }
            moments += [day, calendar.date(bySettingHour: 19, minute: 0, second: 0, of: day)].compactMap { $0 }.filter { $0 > now }
        }
        completion(Timeline(entries: moments.map { .init(date: $0, summary: summary) }, policy: .atEnd))
    }
}

private extension Color {
    static let hummingbird = Color(red: 0.043, green: 0.435, blue: 0.400)
    static let wing = Color(red: 0.784, green: 0.949, blue: 0.314)
}

/// Los trazos de Pico, iguales a los de `Pico.tsx`: sólo usa órdenes absolutas M, L, C, Q y Z.
private struct Trace: Shape {
    let data: String
    func path(in rect: CGRect) -> Path {
        let scale = min(rect.width, rect.height) / 120
        var path = Path(), order: Character = "M", numbers: [CGFloat] = []
        func point(_ index: Int) -> CGPoint { CGPoint(x: rect.minX + numbers[index] * scale, y: rect.minY + numbers[index + 1] * scale) }
        func draw() {
            switch (order, numbers.count) {
            case ("M", 2): path.move(to: point(0)); order = "L"; numbers = []
            case ("L", 2): path.addLine(to: point(0)); numbers = []
            case ("Q", 4): path.addQuadCurve(to: point(2), control: point(0)); numbers = []
            case ("C", 6): path.addCurve(to: point(4), control1: point(0), control2: point(2)); numbers = []
            default: break
            }
        }
        for piece in data.split(separator: " ") {
            if let number = Double(piece) { numbers.append(CGFloat(number)); draw() } else if piece == "Z" { path.closeSubpath() } else if let letter = piece.first { order = letter; numbers = [] }
        }
        return path
    }
}

private struct PicoFace: View {
    let sad: Bool
    private func oval(_ x: CGFloat, _ y: CGFloat, _ rx: CGFloat, _ ry: CGFloat, _ turn: Double, _ color: Color, _ unit: CGFloat) -> some View {
        Ellipse().fill(color).frame(width: rx * 2 * unit, height: ry * 2 * unit).rotationEffect(.degrees(turn)).position(x: x * unit, y: y * unit)
    }
    var body: some View {
        GeometryReader { box in
            let unit = min(box.size.width, box.size.height) / 120
            let ink = Color(red: 0.063, green: 0.141, blue: 0.165), teal = Color(red: 0.078, green: 0.722, blue: 0.651)
            ZStack {
                Trace(data: "M 38 74 L 10 104 L 32 98 L 34 112 L 52 82 Z").fill(Color(red: 0.090, green: 0.494, blue: 0.447))
                Trace(data: "M 54 56 C 38 28 22 20 8 22 C 18 34 24 56 50 68 Z").fill(Color(red: 0.059, green: 0.624, blue: 0.561))
                oval(62, 68, 27, 30, 28, teal, unit)
                oval(68, 78, 16, 19, 30, Color(red: 0.851, green: 0.984, blue: 0.937), unit)
                oval(76, 42, 22, 22, 0, teal, unit)
                Trace(data: "M 94 40 L 119 33 L 95 50 Z").fill(Color(red: 0.149, green: 0.192, blue: 0.227))
                Trace(data: "M 62 52 C 70 62 84 62 92 52 C 86 66 68 68 62 52 Z").fill(Color(red: 1, green: 0.365, blue: 0.451))
                if sad {
                    oval(80, 39, 6.5, 6.5, 0, .white, unit)
                    oval(81.5, 41.5, 4, 4, 0, ink, unit)
                    Trace(data: "M 72 29 L 86 33").stroke(ink, style: StrokeStyle(lineWidth: 3 * unit, lineCap: .round))
                } else {
                    Trace(data: "M 73 39 Q 79 31 85 39").stroke(ink, style: StrokeStyle(lineWidth: 4 * unit, lineCap: .round))
                }
                Trace(data: "M 60 68 C 48 46 32 40 20 46 C 30 54 36 76 60 80 Z").fill(Color.wing)
            }
        }.aspectRatio(1, contentMode: .fit).accessibilityHidden(true)
    }
}

struct LingoWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "lingo", provider: LingoProvider()) { LingoView(entry: $0) }
            .configurationDisplayName("VitaLingo")
            .description(phrase("Tu racha de idiomas, la meta del día y una palabra nueva.", "Your language streak, daily goal and a new word."))
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular, .accessoryInline])
    }
}

private struct LingoView: View {
    @Environment(\.widgetFamily) private var family
    let entry: LingoEntry

    var body: some View { content.widgetURL(URL(string: "mx.vitamate://vitalingo")) }

    private var goal: some View {
        GeometryReader { box in
            Capsule().fill(Color.white.opacity(0.22)).overlay(alignment: .leading) { Capsule().fill(Color.wing).frame(width: box.size.width * entry.progress) }
        }.frame(height: 7).accessibilityLabel(entry.text("\(entry.xp) de \(entry.summary?.goal ?? 0) XP hoy", "\(entry.xp) of \(entry.summary?.goal ?? 0) XP today"))
    }
    private var flame: some View {
        HStack(spacing: 4) {
            Image(systemName: "flame.fill").foregroundStyle(entry.studied ? Color.orange : Color.white.opacity(0.55))
            Text("\(entry.streak)").font(.system(.title2, design: .rounded).weight(.bold)).monospacedDigit()
        }.accessibilityElement(children: .ignore).accessibilityLabel(entry.text("Racha de \(entry.streak) días", "\(entry.streak)-day streak"))
    }

    @ViewBuilder private var content: some View {
        switch family {
        case .accessoryCircular:
            Gauge(value: entry.progress) { Text("XP") } currentValueLabel: { VStack(spacing: 0) { Image(systemName: "flame.fill").font(.caption2); Text("\(entry.streak)").font(.system(.body, design: .rounded).weight(.bold)) } }
                .gaugeStyle(.accessoryCircularCapacity).clearSurface().accessibilityLabel(entry.text("Racha de \(entry.streak) días", "\(entry.streak)-day streak"))
        case .accessoryRectangular:
            VStack(alignment: .leading, spacing: 1) {
                if let word = entry.word { Text(word.word).font(.headline).lineLimit(1).widgetAccentable(); Text(word.meaning).font(.caption).lineLimit(1) } else { Text("VitaLingo").font(.headline).widgetAccentable() }
                Text("\(Image(systemName: "flame.fill")) \(entry.streak) · \(entry.xp)/\(entry.summary?.goal ?? 0) XP").font(.caption)
            }.frame(maxWidth: .infinity, alignment: .leading).clearSurface()
        case .accessoryInline:
            Label(entry.word.map { "\($0.word) · \($0.meaning)" } ?? "VitaLingo", systemImage: "character.bubble").clearSurface()
        case .systemSmall:
            VStack(alignment: .leading, spacing: 6) {
                HStack(alignment: .top) { flame; Spacer(minLength: 0); PicoFace(sad: entry.late).frame(width: 62, height: 62).padding(.top, -6).padding(.trailing, -6) }
                Spacer(minLength: 0)
                Text(entry.nudge).font(.subheadline.weight(.semibold)).lineLimit(2).minimumScaleFactor(0.8)
                goal
            }.foregroundStyle(.white).environment(\.colorScheme, .dark).surface(.hummingbird)
        default:
            HStack(spacing: 14) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("\(entry.summary?.flag ?? "") \(entry.text("Palabra del día", "Word of the day"))").font(.caption.weight(.semibold)).foregroundStyle(Color.wing)
                    if let word = entry.word {
                        Text(word.word).font(.title2.weight(.bold)).lineLimit(2).minimumScaleFactor(0.7)
                        if let reading = word.reading { Text(reading).font(.caption).foregroundStyle(.white.opacity(0.8)).lineLimit(1) }
                        Text("\(word.icon) \(word.meaning)").font(.subheadline).foregroundStyle(.white.opacity(0.92)).lineLimit(1)
                    } else { Text(entry.text("Abre VitaLingo para empezar", "Open VitaLingo to start")).font(.headline) }
                    Spacer(minLength: 0)
                    goal
                }.frame(maxWidth: .infinity, alignment: .leading)
                VStack(spacing: 2) { PicoFace(sad: entry.late).frame(width: 88, height: 88); flame }
            }.foregroundStyle(.white).environment(\.colorScheme, .dark).surface(.hummingbird)
        }
    }
}
