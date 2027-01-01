import SwiftUI
import WidgetKit

struct WatchEntry: TimelineEntry { let date: Date; let state: WatchState }

struct WatchProvider: TimelineProvider {
    func placeholder(in context: Context) -> WatchEntry { .init(date: Date(), state: .sample) }
    func getSnapshot(in context: Context, completion: @escaping (WatchEntry) -> Void) { completion(.init(date: Date(), state: context.isPreview ? .sample : .load())) }
    /// Cambia a medianoche y cada dos horas, por la comida que sigue; la app recarga cuando hay algo nuevo.
    func getTimeline(in context: Context, completion: @escaping (Timeline<WatchEntry>) -> Void) {
        let now = Date(), state = WatchState.load(), calendar = Calendar.current
        let midnight = calendar.date(byAdding: .day, value: 1, to: calendar.startOfDay(for: now)) ?? now.addingTimeInterval(86_400)
        let dates = ([now, midnight] + (1...11).map { now.addingTimeInterval(Double($0) * 7_200) }).sorted()
        completion(Timeline(entries: dates.map { .init(date: $0, state: state) }, policy: .atEnd))
    }
}

extension WatchState {
    static var sample: WatchState {
        let english = !(Locale.preferredLanguages.first?.hasPrefix("es") ?? true)
        return .init(day: .init(owner: "", english: english, day: key(Date()), nutrition: .init(kcal: 1240, kcalTarget: 2100, protein: 86, proteinTarget: 130), slots: [.init(type: "lunch", label: english ? "Lunch" : "Comida", time: "14:00", done: false)], plan: [], usual: [], order: [:], logged: [], training: nil))
    }
}

private struct TodayView: View {
    let entry: WatchEntry
    @Environment(\.widgetFamily) private var family
    private var value: WatchDay.Nutrition? { entry.state.nutrition(entry.date) }
    private var left: Double { max(0, (value?.kcalTarget ?? 0) - (value?.kcal ?? 0)) }
    private var progress: Double { guard let value, value.kcalTarget > 0 else { return 0 }; return min(1, value.kcal / value.kcalTarget) }
    private var number: String { value == nil ? "–" : left.formatted(.number.precision(.fractionLength(0))) }

    var body: some View {
        content.containerBackground(.clear, for: .widget).widgetURL(URL(string: "vitamate-watch://eat"))
    }

    @ViewBuilder private var content: some View {
        switch family {
        case .accessoryInline: Label(value == nil ? "VITAMATE" : "\(number) kcal", systemImage: "flame.fill")
        case .accessoryCorner:
            Text(number).font(.system(.title3, design: .rounded, weight: .semibold)).minimumScaleFactor(0.5).widgetCurvesContent()
                .widgetLabel { Gauge(value: progress) { Text("kcal") }.tint(.lime) }.privacySensitive()
        case .accessoryRectangular:
            HStack(spacing: 8) {
                Gauge(value: progress) { Image(systemName: "flame.fill") }.gaugeStyle(.accessoryCircularCapacity).tint(.lime).widgetAccentable()
                VStack(alignment: .leading, spacing: 0) {
                    Text("\(number) kcal").font(.headline).privacySensitive().minimumScaleFactor(0.8)
                    Text(entry.state.text("restantes", "left")).font(.caption2).foregroundStyle(.secondary)
                    if let slot = entry.state.slot(entry.date) { Text(entry.state.text("Sigue: ", "Next: ") + slot.label).font(.caption2).lineLimit(1) }
                }
                Spacer(minLength: 0)
            }
        default:
            Gauge(value: progress) { Image(systemName: "flame.fill") } currentValueLabel: { Text(number).minimumScaleFactor(0.5).privacySensitive() }
                .gaugeStyle(.accessoryCircular).tint(.lime).widgetAccentable()
        }
    }
}

struct TodayComplication: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "today", provider: WatchProvider()) { TodayView(entry: $0) }
            .configurationDisplayName(phrase("Tu día", "Your day"))
            .description(phrase("Lo que te queda por comer. Tócala para registrar.", "What you have left to eat. Tap it to log."))
            .supportedFamilies([.accessoryCircular, .accessoryCorner, .accessoryRectangular, .accessoryInline])
    }
}

struct BreatheComplication: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "breathe", provider: WatchProvider()) { _ in
            ZStack { AccessoryWidgetBackground(); Image(systemName: "wind").font(.title3.weight(.semibold)).widgetAccentable() }
                .containerBackground(.clear, for: .widget).widgetURL(URL(string: "vitamate-watch://breathe"))
                .accessibilityLabel(phrase("Respirar", "Breathe"))
        }
        .configurationDisplayName(phrase("Respirar", "Breathe"))
        .description(phrase("Abre una pausa guiada de un toque.", "Open a guided pause with one tap."))
        .supportedFamilies([.accessoryCircular, .accessoryCorner])
    }
}

private func phrase(_ spanish: String, _ english: String) -> String { Locale.preferredLanguages.first?.hasPrefix("es") ?? true ? spanish : english }
private extension Color { static let lime = Color(red: 0.776, green: 0.890, blue: 0.447) }

@main
struct VitaWatchWidgets: WidgetBundle {
    var body: some Widget { TodayComplication(); BreatheComplication() }
}
