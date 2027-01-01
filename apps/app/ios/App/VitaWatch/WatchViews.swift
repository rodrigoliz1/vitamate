import SwiftUI

extension Color {
    static let lime = Color(red: 0.776, green: 0.890, blue: 0.447)
    static let ink = Color(red: 0.063, green: 0.071, blue: 0.078)
    static let mint = Color(red: 0.45, green: 0.82, blue: 0.77)
    static let peach = Color(red: 1, green: 0.71, blue: 0.44)
}

enum Place: Hashable { case eat, food(WatchDay.Food), breathe, train, run }

struct HomeView: View {
    @EnvironmentObject private var model: WatchModel
    @State var path: [Place] = []
    @Environment(\.scenePhase) private var phase

    var body: some View {
        NavigationStack(path: $path) {
            ScrollView {
                VStack(spacing: 8) {
                    if model.state.day == nil { Welcome() } else { Today() }
                    if let workout = model.state.workout { WorkoutCard(workout: workout) { path = [.train] } }
                    if model.state.day != nil { Door(title: model.text("Comer", "Eat"), detail: nextMeal, icon: "fork.knife", color: .lime) { path = [.eat] } }
                    #if os(watchOS)
                    RunDoor { path = [.run] }
                    #endif
                    Door(title: model.text("Respirar", "Breathe"), detail: model.text("1, 3 o 5 minutos", "1, 3 or 5 minutes"), icon: "wind", color: .mint) { path = [.breathe] }
                    if model.state.workout == nil, let next = model.state.day?.training?.next { Door(title: next, detail: model.state.day?.training?.nextDetail ?? "", icon: "dumbbell.fill", color: .peach) { path = [.train] } }
                }.padding(.horizontal, 2)
            }
            .navigationTitle("VITAMATE")
            .navigationDestination(for: Place.self) { place in
                switch place {
                case .eat: EatView { path.append(.food($0)) }
                case .food(let food): FoodView(food: food) { path = [] }
                case .breathe: BreatheView()
                case .train: TrainView()
                case .run:
                    #if os(watchOS)
                    RunView()
                    #else
                    EmptyView()
                    #endif
                }
            }
        }
        .tint(.lime)
        .onOpenURL { url in
            switch url.host { case "eat": path = model.state.day == nil ? [] : [.eat]; case "breathe": path = [.breathe]; case "train": path = [.train]; case "run": path = [.run]; default: path = [] }
        }
        .onChange(of: phase) { _, now in if now == .active { model.refresh() } }
        .alert(model.text("Tu iPhone no respondió", "Your iPhone did not answer"), isPresented: $model.problem) {} message: { Text(model.text("Acércalo y marca la serie otra vez.", "Bring it closer and mark the set again.")) }
    }

    private var nextMeal: String { model.state.slot(Date())?.label ?? model.text("Registrar algo", "Log something") }
}

private struct Welcome: View {
    @EnvironmentObject private var model: WatchModel
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(model.text("Abre VITAMATE en tu iPhone", "Open VITAMATE on your iPhone")).font(.headline)
            Text(model.text("Con tu sesión iniciada, tu día aparece aquí solo.", "Once you are signed in, your day shows up here.")).font(.footnote).foregroundStyle(.secondary)
        }.frame(maxWidth: .infinity, alignment: .leading).padding(.vertical, 4)
    }
}

struct Ring: View {
    let progress: Double
    var width: CGFloat = 7
    var body: some View {
        ZStack {
            Circle().stroke(Color.white.opacity(0.16), lineWidth: width)
            Circle().trim(from: 0, to: min(1, max(0, progress))).stroke(Color.lime, style: StrokeStyle(lineWidth: width, lineCap: .round)).rotationEffect(.degrees(-90))
        }.padding(width / 2)
    }
}

private struct Today: View {
    @EnvironmentObject private var model: WatchModel
    var body: some View {
        // Al cambiar el día el conteo vuelve a cero con la app abierta.
        TimelineView(.everyMinute) { context in
            if let value = model.state.nutrition(context.date) {
                HStack(spacing: 10) {
                    Ring(progress: value.kcalTarget > 0 ? value.kcal / value.kcalTarget : 0)
                        .frame(width: 52, height: 52)
                        .overlay { Image(systemName: "flame.fill").font(.system(size: 17)).foregroundStyle(Color.lime) }
                    VStack(alignment: .leading, spacing: 0) {
                        Text(abs(value.kcalTarget - value.kcal).formatted(.number.precision(.fractionLength(0)))).font(.system(.title2, design: .rounded, weight: .bold)).monospacedDigit().minimumScaleFactor(0.7).lineLimit(1)
                        Text(value.kcal <= value.kcalTarget ? model.text("kcal restantes", "kcal left") : model.text("kcal sobre tu meta", "kcal over your goal")).font(.caption2).foregroundStyle(.secondary)
                        Text(model.text("Proteína", "Protein") + " \(Int(value.protein))/\(Int(value.proteinTarget)) g").font(.caption2).foregroundStyle(.secondary).monospacedDigit()
                    }.privacySensitive()
                    Spacer(minLength: 0)
                }
                .accessibilityElement(children: .combine)
            }
        }
    }
}

#if os(watchOS)
private struct RunDoor: View {
    @EnvironmentObject private var model: WatchModel
    @ObservedObject private var run = RunWatch.shared
    let open: () -> Void
    private var live: Bool { run.mode != .idle || run.phone != nil }
    var body: some View {
        Door(title: live ? model.text("Actividad en curso", "Activity in progress") : model.text("Correr", "Run"), detail: live ? "VITARUN" : model.text("Con o sin tu iPhone", "With or without your iPhone"), icon: "figure.run", color: .lime, action: open)
            .onChange(of: live) { _, now in if now { open() } }
    }
}
#endif

private struct Door: View {
    let title: String, detail: String, icon: String, color: Color
    let action: () -> Void
    var body: some View {
        Button(action: action) {
            HStack(spacing: 10) {
                Image(systemName: icon).font(.system(size: 17, weight: .semibold)).foregroundStyle(Color.ink).frame(width: 34, height: 34).background(color, in: Circle())
                VStack(alignment: .leading, spacing: 0) {
                    Text(title).font(.headline).lineLimit(1).minimumScaleFactor(0.8)
                    if !detail.isEmpty { Text(detail).font(.caption2).foregroundStyle(.secondary).lineLimit(1) }
                }
                Spacer(minLength: 0)
            }.padding(.vertical, 8).padding(.horizontal, 10).background(Color.white.opacity(0.11), in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        }.buttonStyle(.plain)
    }
}

// MARK: - Comer

struct EatView: View {
    @EnvironmentObject private var model: WatchModel
    let open: (WatchDay.Food) -> Void
    var body: some View {
        let now = Date(), plan = model.state.planned(now), usual = model.state.usual(now)
        List {
            if !plan.isEmpty { Section(model.text("De tu plan", "From your plan")) { ForEach(plan) { row($0) } } }
            if !usual.isEmpty { Section(model.text("Lo que comes seguido", "What you often eat")) { ForEach(usual) { row($0) } } }
            if plan.isEmpty && usual.isEmpty {
                Text(model.text("Registra comida en tu iPhone y aquí la repites de un toque.", "Log food on your iPhone and repeat it here with one tap.")).font(.footnote).foregroundStyle(.secondary).listRowBackground(Color.clear)
            }
        }
        .navigationTitle(model.state.slot(now)?.label ?? model.text("Comer", "Eat"))
    }
    private func row(_ food: WatchDay.Food) -> some View {
        Button { open(food) } label: {
            VStack(alignment: .leading, spacing: 1) {
                Text(food.name).font(.body).lineLimit(2)
                Text("\(Int(food.kcal)) kcal · \(Int(food.protein)) g " + model.text("prot.", "protein")).font(.caption2).foregroundStyle(.secondary)
            }.padding(.vertical, 3)
        }
    }
}

struct FoodView: View {
    @EnvironmentObject private var model: WatchModel
    let food: WatchDay.Food
    let close: () -> Void
    @State private var portion = 1.0
    @State private var saved: WatchMeal?

    var body: some View {
        Group { if let saved { done(saved) } else { choose } }.scenePadding(.horizontal)
    }

    private var choose: some View {
        VStack(spacing: 6) {
            Text(food.name).font(.headline).multilineTextAlignment(.center).lineLimit(2).minimumScaleFactor(0.8)
            HStack(spacing: 8) {
                step("minus", model.text("Menos", "Less"), -0.5)
                VStack(spacing: -2) {
                    Text(Portion.name(portion)).font(.system(size: 34, weight: .bold, design: .rounded)).contentTransition(.numericText())
                    Text(portion <= 1 ? model.text("porción", "serving") : model.text("porciones", "servings")).font(.caption2).foregroundStyle(.secondary)
                }.frame(maxWidth: .infinity).accessibilityElement(children: .combine)
                step("plus", model.text("Más", "More"), 0.5)
            }
            Text("\(Int((food.kcal * portion).rounded())) kcal").font(.footnote).foregroundStyle(.secondary).monospacedDigit()
            Button { withAnimation { saved = model.log(food, portion: portion) } } label: { Text(model.text("Registrar", "Log")).font(.headline).foregroundStyle(Color.ink).frame(maxWidth: .infinity) }
                .buttonStyle(.borderedProminent).tint(.lime)
        }
        .modifier(Crown(value: $portion))
    }

    private func step(_ icon: String, _ label: String, _ change: Double) -> some View {
        Button { withAnimation { portion = min(3, max(0.5, portion + change)) } } label: { Image(systemName: icon).font(.system(size: 16, weight: .bold)).frame(width: 40, height: 40).background(Color.white.opacity(0.14), in: Circle()) }
            .buttonStyle(.plain).accessibilityLabel(label).disabled(change < 0 ? portion <= 0.5 : portion >= 3)
    }

    private func done(_ meal: WatchMeal) -> some View {
        VStack(spacing: 6) {
            Image(systemName: "checkmark.circle.fill").font(.system(size: 42)).foregroundStyle(Color.lime)
            Text(model.text("Registrado", "Logged")).font(.headline)
            Text("\(food.name) · \(Int(meal.kcal)) kcal").font(.caption).foregroundStyle(.secondary).multilineTextAlignment(.center).lineLimit(2)
            Button(model.text("Deshacer", "Undo")) { model.undo(meal); close() }.buttonStyle(.bordered)
        }
        .navigationBarBackButtonHidden()
        // Tiempo de sobra para arrepentirse; después vuelve solo al inicio.
        .task { try? await Task.sleep(for: .seconds(5)); if !Task.isCancelled { close() } }
    }
}

private struct Crown: ViewModifier {
    @Binding var value: Double
    func body(content: Content) -> some View {
        #if os(watchOS)
        content.focusable().digitalCrownRotation($value, from: 0.5, through: 3, by: 0.5, sensitivity: .low, isContinuous: false, isHapticFeedbackEnabled: true)
        #else
        content
        #endif
    }
}

// MARK: - Entrenar

private struct WorkoutCard: View {
    @EnvironmentObject private var model: WatchModel
    let workout: WatchWorkout
    let open: () -> Void
    var body: some View {
        Button(action: open) {
            VStack(alignment: .leading, spacing: 1) {
                Text(model.text("Entrenando", "Training")).font(.caption2.weight(.semibold)).opacity(0.7)
                Text(workout.exercise).font(.headline).lineLimit(1).minimumScaleFactor(0.8)
                Text(workout.detail).font(.caption2)
            }.foregroundStyle(Color.ink).frame(maxWidth: .infinity, alignment: .leading).padding(10).background(Color.lime, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        }.buttonStyle(.plain)
    }
}

struct TrainView: View {
    @EnvironmentObject private var model: WatchModel
    var body: some View {
        Group { if let workout = model.state.workout { active(workout) } else { next } }.scenePadding(.horizontal)
    }

    private func active(_ workout: WatchWorkout) -> some View {
        TimelineView(.periodic(from: .now, by: 1)) { context in
            let resting = workout.restEnd.map { $0 > context.date } ?? false
            VStack(spacing: 5) {
                Text(workout.exercise).font(.headline).multilineTextAlignment(.center).lineLimit(2).minimumScaleFactor(0.75)
                Text(workout.detail).font(.caption).foregroundStyle(.secondary)
                if workout.paused {
                    Text(model.text("En pausa. Retómalo en tu iPhone.", "Paused. Resume it on your iPhone.")).font(.footnote).multilineTextAlignment(.center)
                } else if resting, let start = workout.restStart, let end = workout.restEnd {
                    VStack(spacing: 2) {
                        Text(timerInterval: min(context.date, end)...end, countsDown: true).font(.system(size: 38, weight: .bold, design: .rounded)).monospacedDigit().foregroundStyle(Color.lime).multilineTextAlignment(.center)
                        ProgressView(value: max(0, end.timeIntervalSince(context.date)), total: max(1, end.timeIntervalSince(start))).tint(.lime)
                        Text(model.text("Descanso", "Rest")).font(.caption2).foregroundStyle(.secondary)
                    }
                } else if workout.action == nil {
                    Text(model.text("Sigue en tu iPhone.", "Continue on your iPhone.")).font(.footnote).foregroundStyle(.secondary)
                }
                if !workout.paused, let action = workout.action {
                    Button { model.completeSet() } label: { Text(action).font(.headline).foregroundStyle(Color.ink).lineLimit(2).minimumScaleFactor(0.8).frame(maxWidth: .infinity) }
                        .buttonStyle(.borderedProminent).tint(.lime).disabled(model.sendingSet)
                }
            }
            .onChange(of: resting) { before, now in if before && !now { Tap.turn.play() } }
        }
        .navigationTitle("\(workout.number)/\(workout.total)")
    }

    private var next: some View {
        VStack(spacing: 6) {
            Image(systemName: "dumbbell.fill").font(.system(size: 28)).foregroundStyle(Color.peach)
            if let training = model.state.day?.training, let title = training.next {
                Text(title).font(.headline).multilineTextAlignment(.center)
                if let detail = training.nextDetail { Text(detail).font(.caption).foregroundStyle(.secondary) }
            }
            Text(model.text("Empiézalo en tu iPhone y aquí marcas tus series.", "Start it on your iPhone and mark your sets here.")).font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.center)
        }.navigationTitle(model.text("Entrenar", "Train"))
    }
}
