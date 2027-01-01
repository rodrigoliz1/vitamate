import ActivityKit
import AppIntents
import SwiftUI
import WidgetKit

@main
struct WorkoutWidgetBundle: WidgetBundle {
    var body: some Widget {
        NutritionWidget()
        MealWidget()
        TrainingWidget()
        LingoWidget()
        WorkoutLiveActivity()
        RunLiveActivity()
    }
}

private extension Color {
    static let forest = Color(red: 0.063, green: 0.071, blue: 0.078)
    static let leaf = Color(red: 0.776, green: 0.890, blue: 0.447)
    static let peach = Color(red: 0.686, green: 0.847, blue: 0.227)
}

private typealias Context = ActivityViewContext<WorkoutAttributes>

struct WorkoutLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: WorkoutAttributes.self) { context in
            LockScreenView(context: context)
                .activityBackgroundTint(.forest)
                .activitySystemActionForegroundColor(.white)
                .widgetURL(URL(string: "mx.vitamate://entrenar?sesion=1"))
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    PhaseIcon(phase: context.phase).font(.title2).padding(.leading, 6)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    PhaseClock(context: context)
                        .font(.system(.title2, design: .rounded).weight(.semibold))
                        .frame(width: 92, alignment: .trailing)
                        .padding(.trailing, 4)
                }
                DynamicIslandExpandedRegion(.center) {
                    Text(context.phase.label(context.state))
                        .font(.subheadline.weight(.medium))
                        .foregroundStyle(context.phase.tint)
                        .lineLimit(1)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(alignment: .leading, spacing: 8) {
                        Text(context.state.exerciseName).font(.headline).lineLimit(1)
                        ExerciseSteps(state: context.state)
                        CompleteSetButton(context: context)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 6)
                }
            } compactLeading: {
                PhaseIcon(phase: context.phase)
            } compactTrailing: {
                PhaseClock(context: context).frame(maxWidth: 52)
            } minimal: {
                PhaseIcon(phase: context.phase)
            }
            .keylineTint(.leaf)
            .widgetURL(URL(string: "mx.vitamate://entrenar?sesion=1"))
        }
    }
}

private enum Phase {
    case training, resting, restOver, paused, forgotten

    var icon: String {
        switch self {
        case .training: "dumbbell.fill"
        case .resting: "timer"
        case .restOver: "bolt.fill"
        case .paused: "pause.fill"
        case .forgotten: "questionmark.circle.fill"
        }
    }

    var tint: Color {
        switch self {
        case .training, .paused, .forgotten: .leaf
        case .resting, .restOver: .peach
        }
    }

    func label(_ state: WorkoutAttributes.ContentState) -> String {
        switch self {
        case .training: state.detail
        case .resting: state.text("Descanso", "Rest")
        case .restOver: state.text("Tu turno", "Your turn") + " · \(state.detail)"
        case .paused: state.text("En pausa", "Paused")
        case .forgotten: state.text("¿Sigues entrenando?", "Still training?")
        }
    }
}

private extension ActivityViewContext where Attributes == WorkoutAttributes {
    var phase: Phase {
        if state.pausedAt != nil { return .paused }
        if let end = state.restEnd { return isStale || end <= .now ? .restOver : .resting }
        return isStale ? .forgotten : .training
    }
}

private struct PhaseIcon: View {
    let phase: Phase
    var body: some View {
        Image(systemName: phase.icon).foregroundStyle(phase.tint).accessibilityHidden(true)
    }
}

/// iOS actualiza estos textos por su cuenta; no hace falta despertar la app.
private struct PhaseClock: View {
    let context: Context
    var body: some View {
        Group {
            if context.phase == .resting, let end = context.state.restEnd {
                Text(timerInterval: min(.now, end)...end, countsDown: true)
            } else {
                WorkoutClock(state: context.state)
            }
        }
        .monospacedDigit()
        .multilineTextAlignment(.trailing)
        .foregroundStyle(context.phase.tint)
    }
}

private struct WorkoutClock: View {
    let state: WorkoutAttributes.ContentState
    var body: some View {
        Text(
            timerInterval: state.timerStart...state.timerStart.addingTimeInterval(24 * 60 * 60),
            pauseTime: state.pausedAt,
            countsDown: false
        )
        .monospacedDigit()
        .multilineTextAlignment(.trailing)
    }
}

/// Solo aparece cuando toca trabajar: durante el descanso estorbaría.
private struct CompleteSetButton: View {
    let context: Context
    var body: some View {
        if #available(iOS 17.0, *), let label = context.state.actionLabel, context.phase == .training || context.phase == .restOver {
            Button(intent: CompleteSetIntent(sessionId: context.attributes.sessionId)) {
                Label(label, systemImage: "checkmark")
                    .font(.headline)
                    .frame(maxWidth: .infinity, minHeight: 30)
            }
            .buttonStyle(.borderedProminent)
            .tint(.leaf)
            .foregroundStyle(Color.forest)
        }
    }
}

private struct ExerciseSteps: View {
    let state: WorkoutAttributes.ContentState
    var body: some View {
        HStack(spacing: 4) {
            ForEach(1...max(1, state.exerciseTotal), id: \.self) { step in
                Capsule()
                    .fill(step < state.exerciseNumber ? Color.leaf : step == state.exerciseNumber ? Color.peach : Color.white.opacity(0.2))
                    .frame(height: 4)
            }
        }
        .accessibilityElement()
        .accessibilityLabel(state.text("Ejercicio \(state.exerciseNumber) de \(state.exerciseTotal)", "Exercise \(state.exerciseNumber) of \(state.exerciseTotal)"))
    }
}

private struct LockScreenView: View {
    let context: Context
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .center, spacing: 12) {
                VStack(alignment: .leading, spacing: 3) {
                    Label(context.phase.label(context.state), systemImage: context.phase.icon)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(context.phase.tint)
                        .lineLimit(1)
                    Text(context.state.exerciseName)
                        .font(.headline)
                        .foregroundStyle(.white)
                        .lineLimit(2)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 8)
                PhaseClock(context: context)
                    .font(.system(size: 34, weight: .semibold, design: .rounded))
                    .frame(width: 112, alignment: .trailing)
                    .minimumScaleFactor(0.7)
                    .lineLimit(1)
            }
            ExerciseSteps(state: context.state)
            if context.phase == .resting {
                HStack {
                    Text(context.state.text("Tiempo total", "Total time")).foregroundStyle(.white.opacity(0.7))
                    Spacer()
                    WorkoutClock(state: context.state).foregroundStyle(.white.opacity(0.85))
                }
                .font(.footnote)
            }
            CompleteSetButton(context: context)
        }
        .padding(16)
    }
}
