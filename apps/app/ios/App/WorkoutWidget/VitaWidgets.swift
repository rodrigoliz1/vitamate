import ImageIO
import SwiftUI
import WidgetKit

// MARK: - Lo que la app comparte

/// Contrato con `services/widgets.ts`. Los textos llegan en el idioma elegido en la app.
struct Summary: Decodable {
    struct Nutrition: Decodable { let kcal, kcalTarget, protein, proteinTarget, carbs, carbsTarget, fat, fatTarget: Double }
    struct Meal: Decodable { let at: Double; let label, name, detail: String; let image: String? }
    struct Training: Decodable { let done, total: Int; let next, nextDetail, firstTitle, firstDetail: String? }
    struct Streak: Decodable { let days: Int; let active: [String] }

    let english: Bool
    let day: String
    let weekStart: String
    let nutrition: Nutrition?
    let meals: [Meal]
    let training: Training?
    let streak: Streak
}

struct DayEntry: TimelineEntry {
    let date: Date
    let summary: Summary?

    private static let keys: DateFormatter = {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter
    }()
    static func key(_ date: Date) -> String { keys.string(from: date) }
    private static func monday(_ date: Date) -> Date {
        let calendar = Calendar(identifier: .gregorian)
        return calendar.date(byAdding: .day, value: -((calendar.component(.weekday, from: date) + 5) % 7), to: calendar.startOfDay(for: date)) ?? date
    }

    var english: Bool { summary?.english ?? !(Locale.preferredLanguages.first?.hasPrefix("es") ?? true) }
    func text(_ spanish: String, _ english: String) -> String { self.english ? english : spanish }

    /// Lo consumido es de su día: al pasar la medianoche vuelve a cero sin abrir la app.
    var nutrition: Summary.Nutrition? {
        guard let value = summary?.nutrition, summary?.day != Self.key(date) else { return summary?.nutrition }
        return .init(kcal: 0, kcalTarget: value.kcalTarget, protein: 0, proteinTarget: value.proteinTarget, carbs: 0, carbsTarget: value.carbsTarget, fat: 0, fatTarget: value.fatTarget)
    }
    /// La que sigue; una comida se queda hora y media después de su horario.
    var meal: Summary.Meal? { summary?.meals.first { $0.at / 1000 > date.timeIntervalSince1970 - 5400 } }
    /// El lunes la semana de entrenamiento empieza de nuevo.
    var training: Summary.Training? {
        guard let value = summary?.training, summary?.weekStart != Self.key(Self.monday(date)) else { return summary?.training }
        return .init(done: 0, total: value.total, next: value.firstTitle, nextDetail: value.firstDetail, firstTitle: value.firstTitle, firstDetail: value.firstDetail)
    }
    var activeToday: Bool { summary?.streak.active.contains(Self.key(date)) ?? false }
    /// Hoy y ayer la racha sigue viva; si pasó más tiempo ya no se promete.
    var streak: Int {
        guard let streak = summary?.streak else { return 0 }
        let start = Calendar.current.startOfDay(for: date)
        let recent = (0...1).compactMap { Calendar.current.date(byAdding: .day, value: -$0, to: start) }.map(Self.key)
        return summary?.day == Self.key(date) || recent.contains(where: streak.active.contains) ? streak.days : 0
    }
    var week: [(letter: String, active: Bool, today: Bool)] {
        let letters = Array(english ? "MTWTFSS" : "LMXJVSD")
        return (0..<7).map { offset in
            let key = Self.key(Calendar.current.date(byAdding: .day, value: offset, to: Self.monday(date)) ?? date)
            return (String(letters[offset]), summary?.streak.active.contains(key) ?? false, key == Self.key(date))
        }
    }

    static var sample: DayEntry {
        let now = Date()
        let english = !(Locale.preferredLanguages.first?.hasPrefix("es") ?? true)
        let days = (0..<5).compactMap { Calendar.current.date(byAdding: .day, value: -$0, to: now) }.map(key)
        return .init(date: now, summary: .init(
            english: english, day: key(now), weekStart: key(monday(now)),
            nutrition: .init(kcal: 1240, kcalTarget: 2100, protein: 86, proteinTarget: 130, carbs: 140, carbsTarget: 230, fat: 38, fatTarget: 66),
            meals: [.init(at: now.addingTimeInterval(3600).timeIntervalSince1970 * 1000, label: english ? "Lunch" : "Comida", name: english ? "Fish tacos" : "Tacos de pescado", detail: "620 kcal · 44 g", image: "fish-tacos")],
            training: .init(done: 2, total: 4, next: english ? "Upper body B" : "Torso B", nextDetail: "50 min", firstTitle: nil, firstDetail: nil),
            streak: .init(days: 5, active: days)))
    }
}

struct DayProvider: TimelineProvider {
    private var summary: Summary? {
        UserDefaults(suiteName: "group.mx.vitamate.app")?.data(forKey: "summary").flatMap { try? JSONDecoder().decode(Summary.self, from: $0) }
    }
    func placeholder(in context: Context) -> DayEntry { .sample }
    func getSnapshot(in context: Context, completion: @escaping (DayEntry) -> Void) {
        let entry = DayEntry(date: Date(), summary: summary)
        completion(context.isPreview && entry.summary == nil ? .sample : entry)
    }
    /// Un cambio por comida y uno a medianoche, durante dos días; la app avisa cuando hay datos nuevos.
    func getTimeline(in context: Context, completion: @escaping (Timeline<DayEntry>) -> Void) {
        let now = Date(), summary = summary, calendar = Calendar.current
        let midnights = (1...2).compactMap { calendar.date(byAdding: .day, value: $0, to: calendar.startOfDay(for: now)) }
        let changes = (summary?.meals ?? []).map { Date(timeIntervalSince1970: $0.at / 1000 + 5401) }.filter { $0 > now && $0 < midnights.last ?? now }
        let dates = [now] + (midnights + changes).sorted()
        completion(Timeline(entries: dates.map { DayEntry(date: $0, summary: summary) }, policy: .atEnd))
    }
}

// MARK: - Piezas

/// Para la galería de widgets, que sigue el idioma del iPhone.
private func phrase(_ spanish: String, _ english: String) -> String { Locale.preferredLanguages.first?.hasPrefix("es") ?? true ? spanish : english }

private extension Color {
    static let ink = Color(red: 0.063, green: 0.071, blue: 0.078)
    static let lime = Color(red: 0.686, green: 0.847, blue: 0.227)
    static let limeText = Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? UIColor(red: 0.776, green: 0.890, blue: 0.447, alpha: 1) : UIColor(red: 0.30, green: 0.41, blue: 0.05, alpha: 1) })
    static let peachBar = Color(red: 1, green: 0.71, blue: 0.44)
    static let skyBar = Color(red: 0.60, green: 0.74, blue: 0.90)
    static let surface = Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? UIColor(red: 0.063, green: 0.071, blue: 0.078, alpha: 1) : .white })
}

private extension View {
    @ViewBuilder func surface(_ color: Color = .surface) -> some View {
        if #available(iOS 17.0, *) { containerBackground(color, for: .widget) } else { padding().frame(maxWidth: .infinity, maxHeight: .infinity).background(color) }
    }
    @ViewBuilder func clearSurface() -> some View {
        if #available(iOS 17.0, *) { containerBackground(.clear, for: .widget) } else { self }
    }
}

private func number(_ value: Double) -> String { Int(value.rounded()).formatted() }
private func ratio(_ value: Double, _ target: Double) -> Double { target > 0 ? min(1, max(0, value / target)) : 0 }

private struct Ring: View {
    let progress: Double
    var width: CGFloat = 9
    var body: some View {
        ZStack {
            Circle().stroke(Color.primary.opacity(0.1), lineWidth: width)
            Circle().trim(from: 0, to: progress).stroke(Color.lime, style: StrokeStyle(lineWidth: width, lineCap: .round)).rotationEffect(.degrees(-90))
        }.padding(width / 2)
    }
}

private struct MacroBar: View {
    let name: String, value: Double, target: Double, color: Color
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(alignment: .firstTextBaseline) {
                Text(name).foregroundStyle(.secondary)
                Spacer(minLength: 4)
                Text("\(number(value))/\(number(target)) g").fontWeight(.semibold).monospacedDigit().privacySensitive()
            }.font(.caption).lineLimit(1).minimumScaleFactor(0.8)
            GeometryReader { box in
                Capsule().fill(Color.primary.opacity(0.1)).overlay(alignment: .leading) { Capsule().fill(color).frame(width: box.size.width * ratio(value, target)) }
            }.frame(height: 6)
        }.accessibilityElement(children: .combine)
    }
}

private struct Dish: View {
    let id: String?
    /// La foto ya viene dentro de la app; se reduce al leerla porque un widget tiene muy poca memoria.
    private var photo: UIImage? {
        guard let id, id.range(of: "^[a-z0-9-]+$", options: .regularExpression) != nil else { return nil }
        let app = Bundle.main.bundleURL.deletingLastPathComponent().deletingLastPathComponent()
        guard let source = CGImageSourceCreateWithURL(app.appendingPathComponent("public/media/meals/\(id).webp") as CFURL, nil),
              let image = CGImageSourceCreateThumbnailAtIndex(source, 0, [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceThumbnailMaxPixelSize: 480] as CFDictionary) else { return nil }
        return UIImage(cgImage: image)
    }
    var body: some View {
        if let photo { Image(uiImage: photo).resizable().scaledToFill() } else {
            ZStack { Color.lime.opacity(0.22); Image(systemName: "fork.knife").font(.title2).foregroundStyle(Color.limeText) }
        }
    }
}

private struct WeekRow: View {
    let entry: DayEntry
    var body: some View {
        HStack(spacing: 0) {
            ForEach(Array(entry.week.enumerated()), id: \.offset) { _, day in
                VStack(spacing: 4) {
                    Text(day.letter).font(.system(size: 10, weight: day.today ? .bold : .medium)).foregroundStyle(day.today ? AnyShapeStyle(.primary) : AnyShapeStyle(.secondary))
                    Circle().fill(day.active ? Color.lime : Color.primary.opacity(0.1)).frame(width: 12, height: 12)
                        .overlay { if day.today && !day.active { Circle().stroke(Color.lime, lineWidth: 1.5) } }
                }.frame(maxWidth: .infinity)
            }
        }.accessibilityHidden(true)
    }
}

private struct Welcome: View {
    let entry: DayEntry
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Image(systemName: "leaf.fill").font(.title2).foregroundStyle(Color.limeText)
            Spacer(minLength: 0)
            Text(entry.text("Abre VITAMATE", "Open VITAMATE")).font(.headline)
            Text(entry.text("Aquí verás tu día.", "Your day will show here.")).font(.caption).foregroundStyle(.secondary)
        }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}

private struct Steps: View {
    let training: Summary.Training
    var body: some View {
        HStack(spacing: 4) { ForEach(0..<max(1, training.total), id: \.self) { index in Capsule().fill(index < training.done ? Color.lime : Color.primary.opacity(0.12)).frame(height: 6) } }.accessibilityHidden(true)
    }
}

// MARK: - Nutrición de hoy

struct NutritionWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "nutrition", provider: DayProvider()) { NutritionView(entry: $0) }
            .configurationDisplayName(phrase("Nutrición de hoy", "Today's nutrition"))
            .description(phrase("Lo que te queda del día: calorías, proteína, carbohidratos y grasa.", "What you have left today: calories, protein, carbs and fat."))
            .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .accessoryCircular, .accessoryRectangular, .accessoryInline])
    }
}

private struct NutritionView: View {
    @Environment(\.widgetFamily) private var family
    let entry: DayEntry

    var body: some View {
        content.widgetURL(URL(string: "mx.vitamate://nutricion"))
    }

    @ViewBuilder private var content: some View {
        if let day = entry.nutrition {
            let left = day.kcalTarget - day.kcal
            let caption = left >= 0 ? entry.text("kcal libres", "kcal left") : entry.text("kcal de más", "kcal over")
            switch family {
            case .accessoryCircular:
                Gauge(value: ratio(day.kcal, day.kcalTarget)) { Text("kcal") } currentValueLabel: { Text(number(abs(left))).privacySensitive() }
                    .gaugeStyle(.accessoryCircularCapacity).clearSurface()
                    .accessibilityLabel("\(number(abs(left))) \(caption)")
            case .accessoryRectangular:
                VStack(alignment: .leading, spacing: 2) {
                    Text("\(number(abs(left))) \(caption)").font(.headline).widgetAccentable().privacySensitive()
                    Text("\(entry.text("Proteína", "Protein")) \(number(day.protein))/\(number(day.proteinTarget)) g").font(.caption).privacySensitive()
                    ProgressView(value: ratio(day.kcal, day.kcalTarget))
                }.frame(maxWidth: .infinity, alignment: .leading).clearSurface()
            case .accessoryInline:
                Label("\(number(abs(left))) \(caption)", systemImage: "fork.knife").clearSurface()
            case .systemSmall:
                VStack(spacing: 8) {
                    ring(left, caption, day)
                    Text("\(entry.text("Proteína", "Protein")) \(number(day.protein))/\(number(day.proteinTarget)) g").font(.caption.weight(.medium)).foregroundStyle(.secondary).lineLimit(1).minimumScaleFactor(0.75).privacySensitive()
                }.surface()
            case .systemLarge:
                VStack(alignment: .leading, spacing: 0) {
                    HStack(spacing: 18) { ring(left, caption, day).frame(width: 124, height: 124); bars(day) }
                    if let meal = entry.meal { Spacer(minLength: 10); Divider(); Spacer(minLength: 10); MealRow(entry: entry, meal: meal) }
                    if let training = entry.training { Spacer(minLength: 10); Divider(); Spacer(minLength: 10); TrainingRow(entry: entry, training: training) }
                }.surface()
            default:
                HStack(spacing: 18) { ring(left, caption, day); bars(day) }.surface()
            }
        } else if family == .accessoryInline { Text("VITAMATE").clearSurface() }
        else if family == .accessoryCircular { Image(systemName: "fork.knife").clearSurface() }
        else if family == .accessoryRectangular { Text(entry.text("Abre VITAMATE", "Open VITAMATE")).clearSurface() }
        else { Welcome(entry: entry).surface() }
    }

    private func ring(_ left: Double, _ caption: String, _ day: Summary.Nutrition) -> some View {
        ZStack {
            Ring(progress: ratio(day.kcal, day.kcalTarget))
            VStack(spacing: 0) {
                Text(number(abs(left))).font(.system(.title2, design: .rounded).weight(.bold)).monospacedDigit().privacySensitive()
                Text(caption).font(.system(size: 10, weight: .medium)).foregroundStyle(.secondary)
            }.lineLimit(1).minimumScaleFactor(0.6).padding(.horizontal, 16)
        }.aspectRatio(1, contentMode: .fit).accessibilityElement(children: .combine)
    }
    private func bars(_ day: Summary.Nutrition) -> some View {
        VStack(spacing: 11) {
            MacroBar(name: entry.text("Proteína", "Protein"), value: day.protein, target: day.proteinTarget, color: .lime)
            MacroBar(name: entry.text("Carbos", "Carbs"), value: day.carbs, target: day.carbsTarget, color: .peachBar)
            MacroBar(name: entry.text("Grasa", "Fat"), value: day.fat, target: day.fatTarget, color: .skyBar)
        }
    }
}

private struct MealRow: View {
    let entry: DayEntry, meal: Summary.Meal
    var body: some View {
        HStack(spacing: 12) {
            Dish(id: meal.image).frame(width: 72, height: 72).clipShape(RoundedRectangle(cornerRadius: 13, style: .continuous))
            VStack(alignment: .leading, spacing: 2) {
                Text("\(meal.label) · \(Date(timeIntervalSince1970: meal.at / 1000).formatted(date: .omitted, time: .shortened))").font(.caption.weight(.semibold)).foregroundStyle(Color.limeText)
                Text(meal.name).font(.subheadline.weight(.semibold)).lineLimit(2).fixedSize(horizontal: false, vertical: true)
                Text(meal.detail).font(.caption).foregroundStyle(.secondary).lineLimit(1)
            }
            Spacer(minLength: 0)
        }.accessibilityElement(children: .combine)
    }
}

private struct TrainingRow: View {
    let entry: DayEntry, training: Summary.Training
    var body: some View {
        VStack(alignment: .leading, spacing: 7) {
            HStack(alignment: .firstTextBaseline) {
                Text(training.next ?? entry.text("Semana completada", "Week completed")).font(.subheadline.weight(.semibold)).lineLimit(1)
                Spacer(minLength: 6)
                Text("\(training.done)/\(training.total)").font(.subheadline.weight(.semibold)).monospacedDigit().foregroundStyle(.secondary)
            }
            Steps(training: training)
        }.accessibilityElement(children: .combine)
    }
}

// MARK: - Siguiente comida

struct MealWidget: Widget {
    var body: some WidgetConfiguration {
        let configuration = StaticConfiguration(kind: "meal", provider: DayProvider()) { MealView(entry: $0) }
            .configurationDisplayName(phrase("Siguiente comida", "Next meal"))
            .description(phrase("El platillo que sigue en tu menú, con su foto y su hora.", "The next dish on your menu, with its photo and time."))
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular])
        if #available(iOS 17.0, *) { return configuration.contentMarginsDisabled() } else { return configuration }
    }
}

private struct MealView: View {
    @Environment(\.widgetFamily) private var family
    let entry: DayEntry

    var body: some View { content.widgetURL(URL(string: "mx.vitamate://plan-semanal")) }

    @ViewBuilder private var content: some View {
        if let meal = entry.meal {
            let time = Date(timeIntervalSince1970: meal.at / 1000).formatted(date: .omitted, time: .shortened)
            let when = Calendar.current.isDate(Date(timeIntervalSince1970: meal.at / 1000), inSameDayAs: entry.date) ? time : entry.text("mañana", "tomorrow")
            switch family {
            case .accessoryRectangular:
                VStack(alignment: .leading, spacing: 1) {
                    Text("\(meal.label) · \(when)").font(.caption.weight(.semibold)).widgetAccentable()
                    Text(meal.name).font(.headline).lineLimit(2).minimumScaleFactor(0.8)
                }.frame(maxWidth: .infinity, alignment: .leading).clearSurface()
            case .systemSmall:
                VStack(alignment: .leading, spacing: 1) {
                    Spacer(minLength: 0)
                    Text("\(meal.label) · \(when)").font(.caption2.weight(.semibold)).foregroundStyle(Color(red: 0.776, green: 0.890, blue: 0.447))
                    Text(meal.name).font(.subheadline.weight(.bold)).foregroundStyle(.white).lineLimit(3).minimumScaleFactor(0.85)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomLeading).padding(14)
                .modifier(PhotoSurface(id: meal.image))
            default:
                HStack(spacing: 0) {
                    GeometryReader { box in Dish(id: meal.image).frame(width: box.size.width, height: box.size.height).clipped() }.frame(maxWidth: 138)
                    VStack(alignment: .leading, spacing: 4) {
                        Text("\(meal.label) · \(when)").font(.caption.weight(.semibold)).foregroundStyle(Color.limeText)
                        Text(meal.name).font(.headline).lineLimit(3).minimumScaleFactor(0.85)
                        Text(meal.detail).font(.caption).foregroundStyle(.secondary).lineLimit(2)
                    }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading).padding(16)
                }.modifier(FlatSurface())
            }
        } else if family == .accessoryRectangular { Text(entry.summary == nil ? entry.text("Abre VITAMATE", "Open VITAMATE") : entry.text("Menú de hoy completo", "Today's menu done")).clearSurface() }
        else if entry.summary == nil { Welcome(entry: entry).padding(16).modifier(FlatSurface()) }
        else {
            VStack(alignment: .leading, spacing: 6) {
                Image(systemName: "checkmark.circle.fill").font(.title2).foregroundStyle(Color.limeText)
                Spacer(minLength: 0)
                Text(entry.text("Todo al día", "All caught up")).font(.headline)
                Text(entry.text("Tu menú sigue en la app.", "Your menu continues in the app.")).font(.caption).foregroundStyle(.secondary)
            }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading).padding(16).modifier(FlatSurface())
        }
    }
}

private struct FlatSurface: ViewModifier {
    func body(content: Content) -> some View {
        if #available(iOS 17.0, *) { content.containerBackground(Color.surface, for: .widget) } else { content.background(Color.surface) }
    }
}

private struct PhotoSurface: ViewModifier {
    let id: String?
    private var photo: some View {
        GeometryReader { box in
            Dish(id: id).frame(width: box.size.width, height: box.size.height).clipped()
                .overlay(LinearGradient(colors: [.clear, .black.opacity(0.55), .black.opacity(0.9)], startPoint: .top, endPoint: .bottom))
        }
    }
    func body(content: Content) -> some View {
        if #available(iOS 17.0, *) { content.containerBackground(for: .widget) { photo } } else { content.background(photo) }
    }
}

// MARK: - Racha y entrenamiento

struct TrainingWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "training", provider: DayProvider()) { TrainingView(entry: $0) }
            .configurationDisplayName(phrase("Racha y entrenamiento", "Streak and training"))
            .description(phrase("Tu racha y lo que falta entrenar esta semana.", "Your streak and what's left to train this week."))
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular])
    }
}

private struct TrainingView: View {
    @Environment(\.widgetFamily) private var family
    let entry: DayEntry

    var body: some View { content.widgetURL(URL(string: family == .systemSmall || family == .accessoryCircular ? "mx.vitamate://logros" : "mx.vitamate://entrenar")) }

    private var flame: some View { Image(systemName: "flame.fill").foregroundStyle(entry.streak > 0 ? Color.orange : Color.secondary) }
    private var days: String { entry.streak == 1 ? entry.text("día", "day") : entry.text("días", "days") }

    @ViewBuilder private var content: some View {
        if entry.summary == nil {
            if family == .accessoryCircular { Image(systemName: "flame.fill").clearSurface() }
            else if family == .accessoryRectangular { Text(entry.text("Abre VITAMATE", "Open VITAMATE")).clearSurface() }
            else { Welcome(entry: entry).surface() }
        } else {
            switch family {
            case .accessoryCircular:
                ZStack {
                    AccessoryWidgetBackground()
                    VStack(spacing: 0) { Image(systemName: "flame.fill").font(.caption); Text("\(entry.streak)").font(.system(.title3, design: .rounded).weight(.bold)) }
                }.clearSurface().accessibilityLabel(entry.text("Racha de \(entry.streak) días", "\(entry.streak)-day streak"))
            case .accessoryRectangular:
                VStack(alignment: .leading, spacing: 2) {
                    Text(entry.training?.next ?? entry.text("Semana completada", "Week completed")).font(.headline).lineLimit(1).widgetAccentable()
                    if let training = entry.training {
                        Text(entry.text("\(training.done) de \(training.total) esta semana", "\(training.done) of \(training.total) this week")).font(.caption)
                        ProgressView(value: ratio(Double(training.done), Double(training.total)))
                    }
                }.frame(maxWidth: .infinity, alignment: .leading).clearSurface()
            case .systemSmall:
                VStack(alignment: .leading, spacing: 0) {
                    HStack(spacing: 6) { flame.font(.title2); Spacer(); if entry.activeToday { Image(systemName: "checkmark.circle.fill").foregroundStyle(Color.limeText) } }
                    Spacer(minLength: 0)
                    HStack(alignment: .firstTextBaseline, spacing: 5) {
                        Text("\(entry.streak)").font(.system(size: 42, weight: .bold, design: .rounded)).monospacedDigit()
                        Text(days).font(.subheadline.weight(.medium)).foregroundStyle(.secondary)
                    }.accessibilityElement(children: .combine)
                    Spacer(minLength: 6)
                    WeekRow(entry: entry)
                }.surface()
            default:
                VStack(alignment: .leading, spacing: 0) {
                    HStack(alignment: .top) {
                        VStack(alignment: .leading, spacing: 2) {
                            if let training = entry.training {
                                Text(training.next == nil ? entry.text("Bien hecho", "Well done") : entry.text("Sigue", "Up next")).font(.caption.weight(.semibold)).foregroundStyle(Color.limeText)
                                Text(training.next ?? entry.text("Semana completada", "Week completed")).font(.title3.weight(.bold)).lineLimit(1).minimumScaleFactor(0.75)
                                Text(training.next == nil ? entry.text("Hoy toca recuperarte.", "Time to recover.") : training.nextDetail ?? "").font(.caption).foregroundStyle(.secondary)
                            } else { Text(entry.text("Tu racha", "Your streak")).font(.title3.weight(.bold)) }
                        }
                        Spacer(minLength: 8)
                        HStack(spacing: 4) { flame; Text("\(entry.streak)").font(.system(.title3, design: .rounded).weight(.bold)) }
                            .accessibilityElement(children: .ignore).accessibilityLabel(entry.text("Racha de \(entry.streak) días", "\(entry.streak)-day streak"))
                    }
                    Spacer(minLength: 8)
                    if let training = entry.training {
                        HStack(spacing: 10) { Steps(training: training); Text("\(training.done)/\(training.total)").font(.caption.weight(.semibold)).monospacedDigit().foregroundStyle(.secondary) }
                        Spacer(minLength: 10)
                    }
                    WeekRow(entry: entry)
                }.surface()
            }
        }
    }
}
