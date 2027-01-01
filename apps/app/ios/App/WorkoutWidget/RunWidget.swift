import ActivityKit
import AppIntents
import SwiftUI
import WidgetKit

private extension Color {
    static let graphite = Color(red: 0.063, green: 0.071, blue: 0.078)
    static let lime = Color(red: 0.776, green: 0.890, blue: 0.447)
}
private typealias RunContext = ActivityViewContext<RunAttributes>

/// VITARUN en la pantalla bloqueada y la Dynamic Island: tiempo, distancia y ritmo. Nunca dónde está la persona.
struct RunLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: RunAttributes.self) { context in
            VStack(alignment: .leading, spacing: 12) {
                HStack { Label(context.status, systemImage: context.icon).font(.subheadline.weight(.semibold)).foregroundStyle(Color.lime).lineLimit(1); Spacer(); Text("VITARUN").font(.caption.weight(.bold)).foregroundStyle(.white.opacity(0.6)) }
                HStack(alignment: .firstTextBaseline) {
                    Figure(value: context.distance, label: context.unit, size: 34)
                    Spacer()
                    VStack(alignment: .leading, spacing: 0) { RunClock(context: context).font(.system(size: 28, weight: .semibold, design: .rounded)); Text(context.attributes.text("tiempo", "time")).font(.caption2).foregroundStyle(.white.opacity(0.65)) }.frame(width: 104, alignment: .leading)
                    Spacer()
                    Figure(value: context.pace, label: context.paceUnit, size: 28)
                }
                RunButtons(context: context)
            }
            .foregroundStyle(.white).padding(16)
            .activityBackgroundTint(.graphite).activitySystemActionForegroundColor(.white)
            .widgetURL(URL(string: "mx.vitamate://vitarun/en-vivo"))
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) { Figure(value: context.distance, label: context.unit, size: 26).padding(.leading, 6) }
                DynamicIslandExpandedRegion(.trailing) { Figure(value: context.pace, label: context.paceUnit, size: 26).padding(.trailing, 6) }
                DynamicIslandExpandedRegion(.center) { RunClock(context: context).font(.system(size: 24, weight: .semibold, design: .rounded)).multilineTextAlignment(.center) }
                DynamicIslandExpandedRegion(.bottom) { RunButtons(context: context).padding(.horizontal, 6) }
            } compactLeading: {
                Image(systemName: context.icon).foregroundStyle(Color.lime)
            } compactTrailing: {
                Text("\(context.distance) \(context.unit)").font(.caption.weight(.semibold)).monospacedDigit().foregroundStyle(Color.lime)
            } minimal: {
                Image(systemName: context.icon).foregroundStyle(Color.lime)
            }
            .keylineTint(.lime).widgetURL(URL(string: "mx.vitamate://vitarun/en-vivo"))
        }
    }
}

private extension ActivityViewContext where Attributes == RunAttributes {
    var icon: String {
        if state.pausedAt != nil { return "pause.fill" }
        return switch attributes.sport { case "ride": "bicycle"; case "indoor_ride": "figure.indoor.cycle"; case "walk": "figure.walk"; case "hike", "trail": "figure.hiking"; default: "figure.run" }
    }
    var status: String {
        if isStale { return attributes.text("Sin datos recientes", "No recent data") }
        if state.pausedAt != nil { return state.auto ? attributes.text("Pausa automática", "Auto-paused") : attributes.text("En pausa", "Paused") }
        return state.lost ? attributes.text("Buscando GPS", "Looking for GPS") : attributes.name
    }
    private var size: Double { attributes.miles ? 1_609.344 : 1_000 }
    var distance: String { String(format: "%.2f", locale: Locale(identifier: attributes.english ? "en_US" : "es_MX"), state.meters / size) }
    var unit: String { attributes.miles ? "mi" : "km" }
    var paceUnit: String { attributes.byPace ? "/\(unit)" : attributes.miles ? "mph" : "km/h" }
    var pace: String {
        guard let pace = state.pace, pace > 0 else { return "--" }
        if !attributes.byPace { return String(format: "%.1f", 3_600 / pace / (size / 1_000)) }
        let whole = Int((pace * size / 1_000).rounded())
        return whole >= 3_600 ? "--" : String(format: "%d:%02d", whole / 60, whole % 60)
    }
}

private struct Figure: View {
    let value: String, label: String, size: CGFloat
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(value).font(.system(size: size, weight: .bold, design: .rounded)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.7)
            Text(label).font(.caption2).foregroundStyle(.white.opacity(0.65))
        }.accessibilityElement(children: .combine)
    }
}
private struct RunClock: View {
    let context: RunContext
    var body: some View {
        Text(timerInterval: context.state.timerStart...context.state.timerStart.addingTimeInterval(24 * 3_600), pauseTime: context.state.pausedAt, countsDown: false).monospacedDigit().lineLimit(1).minimumScaleFactor(0.7)
    }
}
private struct RunButtons: View {
    let context: RunContext
    var body: some View {
        if #available(iOS 17.0, *) {
            let paused = context.state.pausedAt != nil
            HStack(spacing: 10) {
                Button(intent: RunControlIntent(paused ? "resume" : "pause")) { Label(paused ? context.attributes.text("Reanudar", "Resume") : context.attributes.text("Pausar", "Pause"), systemImage: paused ? "play.fill" : "pause.fill").font(.headline).frame(maxWidth: .infinity, minHeight: 30) }
                    .buttonStyle(.borderedProminent).tint(.lime).foregroundStyle(Color.graphite)
                if !paused { Button(intent: RunControlIntent("lap")) { Label(context.attributes.text("Vuelta", "Lap"), systemImage: "flag.fill").font(.headline).frame(maxWidth: .infinity, minHeight: 30) }.buttonStyle(.bordered).tint(.white) }
            }
        }
    }
}
