import Foundation

/// Lo que el iPhone le cuenta al reloj. Contrato con `services/watch.ts`; los textos llegan en el idioma de la app.
struct WatchDay: Codable, Equatable {
    struct Nutrition: Codable, Equatable { var kcal, kcalTarget, protein, proteinTarget: Double }
    struct Slot: Codable, Equatable { var type, label, time: String; var done: Bool }
    struct Food: Codable, Equatable, Identifiable, Hashable {
        var id, name: String
        var kcal, protein, carbs, fat: Double
        var grams: Double?
        var source: String
        /// Sólo en lo que viene del plan: su día, su comida y su lugar.
        var day, type, planSlotId, planOptionId: String?
    }
    struct Training: Codable, Equatable { var done, total: Int; var next, nextDetail: String? }

    var owner: String
    var english: Bool
    var day: String
    var nutrition: Nutrition?
    var slots: [Slot]
    var plan: [Food]
    var usual: [Food]
    /// Por tipo de comida, los `id` de `usual` en orden.
    var order: [String: [String]]
    /// Registros del reloj que el iPhone ya sumó.
    var logged: [String]
    var training: Training?
}

/// El entrenamiento abierto en el iPhone. Contrato con `WorkoutRemote.Current`.
struct WatchWorkout: Codable, Equatable {
    var id, title, exercise, detail: String
    var number, total: Int
    var timerStart: Date
    var paused: Bool
    var restStart, restEnd: Date?
    var action: String?
}

struct WatchMeal: Codable, Equatable {
    var id, owner, type: String
    var at: Date
    var portion: Double
    var food: WatchDay.Food
    var kcal: Double { (food.kcal * portion).rounded() }
    var protein: Double { (food.protein * portion).rounded() }
}

/// Lo guardado en el reloj: lo comparten la app y las complicaciones.
struct WatchState {
    static let store = UserDefaults(suiteName: "group.mx.vitamate.app") ?? .standard
    var day: WatchDay?
    var workout: WatchWorkout?
    /// Registrado aquí y todavía sin confirmar por el iPhone.
    var pending: [WatchMeal] = []

    static func read<T: Decodable>(_ key: String) -> T? { store.data(forKey: key).flatMap { try? JSONDecoder().decode(T.self, from: $0) } }
    static func load() -> WatchState { .init(day: read("watch.day"), workout: read("watch.workout"), pending: read("watch.pending") ?? []) }
    static func write<T: Encodable>(_ value: T?, _ key: String) {
        if let value, let data = try? JSONEncoder().encode(value) { store.set(data, forKey: key) } else { store.removeObject(forKey: key) }
    }

    private static let keys: DateFormatter = {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter
    }()
    static func key(_ date: Date) -> String { keys.string(from: date) }

    var english: Bool { day?.english ?? !(Locale.preferredLanguages.first?.hasPrefix("es") ?? true) }
    func text(_ spanish: String, _ english: String) -> String { self.english ? english : spanish }

    private func mine(_ date: Date) -> [WatchMeal] {
        guard let day else { return [] }
        return pending.filter { $0.owner == day.owner && Self.key($0.at) == Self.key(date) && !day.logged.contains($0.id) }
    }

    /// Lo del iPhone más lo que aún no le llega. A medianoche empieza de cero.
    func nutrition(_ date: Date) -> WatchDay.Nutrition? {
        guard let day, var value = day.nutrition else { return nil }
        if day.day != Self.key(date) { value.kcal = 0; value.protein = 0 }
        for meal in mine(date) { value.kcal += meal.kcal; value.protein += meal.protein }
        return value
    }

    /// La comida pendiente cuyo horario queda más cerca; es la misma regla del iPhone.
    func slot(_ date: Date) -> WatchDay.Slot? {
        guard let day else { return nil }
        var open = day.slots
        if day.day == Self.key(date) { open.removeAll { $0.done } }
        for meal in mine(date) { if let index = open.firstIndex(where: { $0.type == meal.type }) { open.remove(at: index) } }
        let clock = Calendar.current.component(.hour, from: date) * 60 + Calendar.current.component(.minute, from: date)
        func distance(_ slot: WatchDay.Slot) -> Int {
            let parts = slot.time.split(separator: ":").compactMap { Int($0) }
            return parts.count > 1 ? abs(parts[0] * 60 + parts[1] - clock) : .max
        }
        return open.min { distance($0) < distance($1) }
    }

    /// Lo planeado para hoy que falta, primero lo de esta comida.
    func planned(_ date: Date) -> [WatchDay.Food] {
        guard let day else { return [] }
        let taken = Set(mine(date).compactMap(\.food.planSlotId)), now = slot(date)?.type
        let left = day.plan.filter { $0.day == Self.key(date) && !taken.contains($0.planSlotId ?? "") }
        return left.filter { $0.type == now } + left.filter { $0.type != now }
    }

    func usual(_ date: Date) -> [WatchDay.Food] {
        guard let day else { return [] }
        let ids = day.order[slot(date)?.type ?? "snack"] ?? []
        return ids.compactMap { id in day.usual.first { $0.id == id } }
    }

    /// El resumen del iPhone ya trae lo confirmado; lo de hace días ya no cuenta aquí.
    mutating func settle(now: Date = Date()) {
        let known = Set(day?.logged ?? [])
        pending.removeAll { known.contains($0.id) || now.timeIntervalSince($0.at) > 2 * 86_400 }
    }
}

enum Portion {
    static let all: [Double] = [0.5, 1, 1.5, 2, 2.5, 3]
    static func name(_ value: Double) -> String {
        let whole = Int(value), half = value != Double(whole)
        return half ? (whole == 0 ? "½" : "\(whole)½") : "\(whole)"
    }
}
