import Capacitor
import UIKit

/// Mientras hay una partida abierta: deja girar la pantalla en las mesas de cartas, no la apaga sola
/// y pide un segundo gesto antes de que las orillas saquen de la app.
@objc(GameScreenPlugin)
public final class GameScreenPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "GameScreenPlugin"
    public let jsName = "GameScreen"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "enter", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "leave", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "turn", returnType: CAPPluginReturnPromise)
    ]

    @objc func enter(_ call: CAPPluginCall) {
        let turns = call.getBool("turns") ?? false
        DispatchQueue.main.async { [weak self] in
            self?.screen?.setGame(playing: true, turns: turns)
            call.resolve()
        }
    }

    @objc func leave(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            self?.screen?.setGame(playing: false, turns: false)
            call.resolve()
        }
    }

    /// Gira con un botón: sirve aunque el iPhone tenga bloqueada la rotación.
    @objc func turn(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            self?.screen?.turnGame()
            call.resolve()
        }
    }

    private var screen: MainViewController? { bridge?.viewController as? MainViewController }
}
