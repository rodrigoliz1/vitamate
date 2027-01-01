import SwiftUI
#if os(watchOS)
import WatchKit
#endif

/// Inhala 4, suelta 6: el ritmo «Calma» de VITASOUL. Se sigue con los ojos cerrados, por las vibraciones.
enum Breath {
    static let inhale = 4.0, exhale = 6.0, cycle = inhale + exhale
    /// Qué tan abierta va la guía, de 0 a 1.
    static func open(_ time: Double) -> Double {
        let at = time.truncatingRemainder(dividingBy: cycle)
        let part = at < inhale ? at / inhale : 1 - (at - inhale) / exhale
        return 0.5 - cos(part * .pi) / 2
    }
    static func inhaling(_ time: Double) -> Bool { time.truncatingRemainder(dividingBy: cycle) < inhale }
}

#if os(watchOS)
/// Mantiene las vibraciones con la muñeca abajo.
private final class Keeper {
    private var session: WKExtendedRuntimeSession?
    func start() { stop(); let next = WKExtendedRuntimeSession(); next.start(); session = next }
    func stop() { if session?.state == .running { session?.invalidate() }; session = nil }
}
#else
private final class Keeper { func start() {}; func stop() {} }
#endif

struct BreatheView: View {
    @EnvironmentObject private var model: WatchModel
    @AppStorage("breathe.minutes") private var last = 1
    @State private var started: Date?
    @State private var minutes = 1
    @State private var finished = false
    @State private var keeper = Keeper()
    @Environment(\.accessibilityReduceMotion) private var still

    var body: some View {
        Group {
            if finished { end } else if let started { guide(started) } else { choose }
        }
        .scenePadding(.horizontal)
        .navigationTitle(started == nil ? model.text("Respirar", "Breathe") : "")
        .onDisappear { keeper.stop() }
    }

    private var choose: some View {
        VStack(spacing: 8) {
            Text(model.text("Inhala 4, suelta 6. Tu reloj te guía con vibraciones.", "In for 4, out for 6. Your watch guides you with taps.")).font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.center)
            HStack(spacing: 6) {
                ForEach([1, 3, 5], id: \.self) { value in
                    Button { begin(value) } label: {
                        VStack(spacing: -2) { Text("\(value)").font(.system(.title2, design: .rounded, weight: .bold)); Text("min").font(.caption2) }
                            .foregroundStyle(value == last ? Color.ink : .white).frame(maxWidth: .infinity, minHeight: 56)
                            .background(value == last ? Color.mint : Color.white.opacity(0.14), in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                    }.buttonStyle(.plain).accessibilityLabel(model.text("\(value) minutos", "\(value) minutes"))
                }
            }
        }
    }

    private func begin(_ value: Int) {
        minutes = value; last = value
        keeper.start()
        started = Date()
    }

    private func guide(_ start: Date) -> some View {
        TimelineView(.animation(minimumInterval: 1 / 30)) { context in
            let time = max(0, context.date.timeIntervalSince(start)), open = Breath.open(time), left = max(0, Double(minutes * 60) - time)
            ZStack {
                Circle().fill(Color.mint.opacity(0.22)).scaleEffect(still ? 1 : 0.5 + 0.5 * open)
                Circle().fill(Color.mint.opacity(still ? 0.35 + 0.55 * open : 0.85)).scaleEffect(still ? 0.72 : 0.36 + 0.36 * open)
                Text(Breath.inhaling(time) ? model.text("Inhala", "Inhale") : model.text("Suelta", "Exhale")).font(.headline).foregroundStyle(Color.ink)
            }
            .overlay(alignment: .bottomTrailing) { Text("\(Int(left) / 60):\(String(format: "%02d", Int(left) % 60))").font(.caption2).monospacedDigit().foregroundStyle(.secondary) }
        }
        .task(id: start) { await pulse(from: start) }
    }

    /// Cada cambio se calcula desde el inicio: las vibraciones no se van atrasando.
    private func pulse(from start: Date) async {
        let total = Double(minutes * 60)
        var at = 0.0, inhale = true
        while at < total {
            let wait = start.addingTimeInterval(at).timeIntervalSinceNow
            if wait > 0 { try? await Task.sleep(for: .seconds(wait)) }
            if Task.isCancelled { return }
            (inhale ? Tap.up : Tap.down).play()
            at += inhale ? Breath.inhale : Breath.exhale
            inhale.toggle()
        }
        let wait = start.addingTimeInterval(total).timeIntervalSinceNow
        if wait > 0 { try? await Task.sleep(for: .seconds(wait)) }
        if Task.isCancelled { return }
        Tap.done.play()
        keeper.stop()
        withAnimation { finished = true }
    }

    private var end: some View {
        VStack(spacing: 8) {
            Image(systemName: "leaf.fill").font(.system(size: 32)).foregroundStyle(Color.mint)
            Text(model.text("Listo", "Done")).font(.headline)
            Text(model.text("Sigue a tu ritmo.", "Carry on at your own pace.")).font(.footnote).foregroundStyle(.secondary)
            Button(model.text("Otra vez", "Again")) { finished = false; started = nil }.buttonStyle(.bordered)
        }
    }
}
