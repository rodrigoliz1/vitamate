import ActivityKit
import AppIntents
import Foundation

/// La actividad de VITARUN en la pantalla bloqueada. Nunca lleva ubicación.
@available(iOS 16.2, *)
struct RunAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        /// Ahora menos el tiempo activo: iOS lleva la cuenta solo.
        var timerStart: Date
        var pausedAt: Date?
        var auto: Bool
        var meters: Double
        /// Segundos por kilómetro.
        var pace: Double?
        var lost: Bool
    }
    var id: String
    var sport: String
    var name: String
    var english: Bool
    var miles: Bool
    /// Ritmo a pie; velocidad en bicicleta.
    var byPace: Bool
    func text(_ spanish: String, _ english: String) -> String { self.english ? english : spanish }
}

enum RunRemote { static var handler: ((String) async -> Void)? }

/// Botones de la pantalla bloqueada. iOS los ejecuta dentro de la app, sin abrirla.
@available(iOS 17.0, *)
struct RunControlIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "Controlar actividad"
    static var isDiscoverable = false
    @Parameter(title: "Acción") var action: String
    init() {}
    init(_ action: String) { self.action = action }
    func perform() async throws -> some IntentResult { await RunRemote.handler?(action); return .result() }
}
