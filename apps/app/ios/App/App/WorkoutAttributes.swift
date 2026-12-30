import ActivityKit
import Foundation

/// Datos compartidos entre la app y la extensión que dibuja la Dynamic Island.
@available(iOS 16.2, *)
struct WorkoutAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var exerciseName: String
        var detail: String
        var exerciseNumber: Int
        var exerciseTotal: Int
        /// Inicio equivalente: ahora menos el tiempo activo. iOS lleva la cuenta solo.
        var timerStart: Date
        var pausedAt: Date?
        var restStart: Date?
        var restEnd: Date?
        /// Texto del botón para marcar la serie; nil si no aplica.
        var actionLabel: String?
        /// Idioma elegido en VITAMATE; puede ser distinto al del iPhone.
        var english: Bool?

        func text(_ spanish: String, _ english: String) -> String {
            self.english == true ? english : spanish
        }
    }

    var sessionId: String
    var title: String
}
