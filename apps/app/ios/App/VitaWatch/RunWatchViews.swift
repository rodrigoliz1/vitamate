#if os(watchOS)
import SwiftUI

private func clock(_ seconds: Double) -> String { let s = Int(max(0, seconds)); return s >= 3600 ? String(format: "%d:%02d:%02d", s / 3600, s / 60 % 60, s % 60) : String(format: "%02d:%02d", s / 60, s % 60) }
private func far(_ meters: Double, _ miles: Bool) -> String { String(format: "%.2f", meters / (miles ? 1609.344 : 1000)) }
private func speed(_ pace: Double?, byPace: Bool, miles: Bool) -> String {
    guard let pace, pace > 0 else { return "--" }
    let unit = miles ? 1.609344 : 1
    if !byPace { return String(format: "%.1f", 3600 / pace / unit) }
    let value = Int((pace * unit).rounded())
    return value >= 3600 ? "--" : String(format: "%d:%02d", value / 60, value % 60)
}

struct RunView: View {
    @EnvironmentObject private var model: WatchModel
    @ObservedObject private var run = RunWatch.shared
    var body: some View {
        Group {
            if let result = run.result { Done(result: result) }
            else if run.mode == .own { Live() }
            else if let phone = run.phone { Mirror(phone: phone) }
            else { Choose() }
        }
        .alert(model.text("No pudimos empezar", "We could not start"), isPresented: Binding(get: { run.problem != nil }, set: { if !$0 { run.problem = nil } })) {} message: {
            Text(run.problem == "health" ? model.text("Permite que VITAMATE guarde entrenamientos en Ajustes > Salud.", "Allow VITAMATE to save workouts in Settings > Health.") : model.text("Cierra otros entrenamientos e inténtalo de nuevo.", "Close other workouts and try again."))
        }
    }
}

private struct Choose: View {
    @EnvironmentObject private var model: WatchModel
    @ObservedObject private var run = RunWatch.shared
    var body: some View {
        List(RunSport.allCases) { sport in
            Button { Task { await run.start(sport) } } label: {
                Label { Text(model.text(sport.names.0, sport.names.1)).font(.headline) } icon: { Image(systemName: sport.icon).foregroundStyle(Color.lime) }.padding(.vertical, 6)
            }
        }.navigationTitle("VITARUN")
    }
}

private struct Number: View {
    let value: String, label: String
    var big = false
    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 4) {
            Text(value).font(.system(size: big ? 44 : 30, weight: .bold, design: .rounded)).monospacedDigit().minimumScaleFactor(0.6).lineLimit(1)
            Text(label).font(.caption).foregroundStyle(.secondary)
            Spacer(minLength: 0)
        }.accessibilityElement(children: .combine)
    }
}

private struct Buttons: View {
    @EnvironmentObject private var model: WatchModel
    @ObservedObject private var run = RunWatch.shared
    let paused: Bool
    @State private var sure = false
    var body: some View {
        VStack(spacing: 8) {
            Button { run.toggle() } label: { Label(paused ? model.text("Reanudar", "Resume") : model.text("Pausar", "Pause"), systemImage: paused ? "play.fill" : "pause.fill").font(.headline).foregroundStyle(Color.ink).frame(maxWidth: .infinity) }.buttonStyle(.borderedProminent).tint(.lime)
            HStack {
                Button { run.lap() } label: { Label(model.text("Vuelta", "Lap"), systemImage: "flag.fill").labelStyle(.iconOnly).frame(maxWidth: .infinity) }.disabled(paused).accessibilityLabel(model.text("Vuelta", "Lap"))
                Button(role: .destructive) { sure = true } label: { Label(model.text("Terminar", "Finish"), systemImage: "stop.fill").labelStyle(.iconOnly).frame(maxWidth: .infinity) }.accessibilityLabel(model.text("Terminar", "Finish"))
            }
        }
        .disabled(run.saving)
        .confirmationDialog(model.text("¿Terminar la actividad?", "Finish the activity?"), isPresented: $sure, titleVisibility: .visible) {
            Button(model.text("Terminar y guardar", "Finish and save")) { Task { await run.finish() } }
            if run.mode == .own { Button(model.text("Descartar", "Discard"), role: .destructive) { Task { await run.discard() } } }
            Button(model.text("Seguir", "Keep going"), role: .cancel) {}
        }
    }
}

private struct Live: View {
    @EnvironmentObject private var model: WatchModel
    @ObservedObject private var run = RunWatch.shared
    var body: some View {
        TabView {
            TimelineView(.periodic(from: .now, by: 1)) { _ in
                VStack(spacing: 0) {
                    Number(value: clock(run.builder?.elapsedTime ?? 0), label: run.paused ? model.text("en pausa", "paused") : "", big: true).foregroundStyle(run.paused ? Color.peach : Color.lime)
                    Number(value: far(run.meters, false), label: "km")
                    Number(value: speed(run.pace, byPace: run.sport.byPace, miles: false), label: run.sport.byPace ? "/km" : "km/h")
                    Number(value: run.heart.map { "\(Int($0))" } ?? "--", label: model.text("lpm", "bpm"))
                }.scenePadding(.horizontal)
            }
            Buttons(paused: run.paused).scenePadding(.horizontal)
        }
        .tabViewStyle(.verticalPage)
        .navigationBarBackButtonHidden()
    }
}

/// La actividad del iPhone vista desde el reloj.
private struct Mirror: View {
    @EnvironmentObject private var model: WatchModel
    @ObservedObject private var run = RunWatch.shared
    let phone: PhoneRun
    var body: some View {
        TabView {
            TimelineView(.periodic(from: .now, by: 1)) { context in
                let late = context.date.timeIntervalSince(phone.at)
                VStack(spacing: 0) {
                    Number(value: clock(phone.active + (phone.paused ? 0 : min(late, 30))), label: phone.paused ? model.text("en pausa", "paused") : "", big: true).foregroundStyle(phone.paused ? Color.peach : Color.lime)
                    Number(value: far(phone.meters, phone.miles), label: phone.miles ? "mi" : "km")
                    Number(value: speed(phone.pace > 0 ? phone.pace : phone.average, byPace: phone.byPace, miles: phone.miles), label: phone.byPace ? (phone.miles ? "/mi" : "/km") : phone.miles ? "mph" : "km/h")
                    if run.mode == .helper { Number(value: run.heart.map { "\(Int($0))" } ?? "--", label: model.text("lpm", "bpm")) }
                    else { Button(model.text("Medir mi pulso", "Measure my heart rate")) { Task { await run.help() } }.font(.footnote) }
                    if late > 30 { Text(model.text("Sin contacto con el iPhone", "No contact with your iPhone")).font(.caption2).foregroundStyle(Color.peach) }
                }.scenePadding(.horizontal)
            }
            Buttons(paused: phone.paused).scenePadding(.horizontal)
        }.tabViewStyle(.verticalPage)
    }
}

private struct Done: View {
    @EnvironmentObject private var model: WatchModel
    let result: RunWatch.Result
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 2) {
                Label(model.text("Guardada", "Saved"), systemImage: "checkmark.circle.fill").font(.headline).foregroundStyle(Color.lime)
                Number(value: far(result.meters, false), label: "km")
                Number(value: clock(result.seconds), label: "")
                if result.meters > 50 { Number(value: speed(result.seconds / result.meters * 1000, byPace: result.sport.byPace, miles: false), label: result.sport.byPace ? "/km" : "km/h") }
                if let heart = result.heart { Number(value: "\(Int(heart))", label: model.text("lpm", "bpm")) }
                Text(model.text("Tu iPhone la recibe solo, con su mapa.", "Your iPhone gets it on its own, with the map.")).font(.footnote).foregroundStyle(.secondary)
                Button(model.text("Listo", "Done")) { RunWatch.shared.result = nil }.padding(.top, 4)
            }.scenePadding(.horizontal)
        }.navigationBarBackButtonHidden()
    }
}
#endif
