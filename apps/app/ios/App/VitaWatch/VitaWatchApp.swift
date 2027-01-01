import SwiftUI

@main
struct VitaWatchApp: App {
    @StateObject private var model = WatchModel()
    #if os(watchOS)
    @WKApplicationDelegateAdaptor(WatchDelegate.self) private var delegate
    #endif
    var body: some Scene {
        WindowGroup { HomeView().environmentObject(model).onAppear { model.start() } }
            // Con la app cerrada, el sistema la despierta para recibir lo nuevo.
            .backgroundTask(.watchConnectivity) { await model.start(); try? await Task.sleep(for: .seconds(3)) }
    }
}
