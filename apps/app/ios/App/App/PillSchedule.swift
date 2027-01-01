import Foundation

/// Lo que la app entrega: qué se toma, a qué hora y qué días. Los textos llegan ya en el idioma de la persona.
struct PillPlan: Codable {
    struct Dose: Codable { let id: String; let time: String; let weekdays: [Int]; let name: String; let detail: String; let since: Double }
    struct Texts: Codable { let dueOne, dueMany, againOne, againMany, againBody, hidden, take, later, skip: String }
    let owner: String
    let texts: Texts
    let doses: [Dose]
    /// Dosis ya contestadas: «id|08:00|2027-01-01».
    let answered: [String]
}

struct PillAlert: Equatable {
    let id: String
    let when: DateComponents
    let repeats: Bool
    let title: String
    let body: String
    let doses: [String]
    let time: String
    /// Falta en los que se repiten: ahí el día es el de la entrega.
    let day: String?
}

/// Decide qué avisos hacen falta. Los de cada horario se repiten solos, aunque la app no se vuelva a abrir;
/// los de «¿ya te la tomaste?» van uno por uno, para las dosis más cercanas.
enum PillSchedule {
    static let again = 10.0 * 60, tries = 6, snooze = 30.0 * 60
    /// iOS guarda 64 avisos entre todos.
    static let limit = 24

    static func key(_ id: String, _ time: String, _ day: String) -> String { "\(id)|\(time)|\(day)" }

    static func day(_ date: Date, _ calendar: Calendar) -> String {
        let parts = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
    }

    static func alerts(_ plan: PillPlan, answered: Set<String>, snoozed: [String: Double], now: Date, calendar: Calendar) -> [PillAlert] {
        var base: [PillAlert] = []
        var pending: [(at: Date, start: Date, late: Bool, time: String, day: String, doses: [PillPlan.Dose])] = []
        let today = calendar.component(.weekday, from: now) - 1
        for time in Set(plan.doses.map(\.time)).sorted() {
            let clock = time.split(separator: ":").compactMap { Int($0) }
            guard clock.count == 2 else { continue }
            let all = plan.doses.filter { $0.time == time }
            let on = (0..<7).map { weekday in all.filter { $0.weekdays.contains(weekday) } }
            func moment(_ offset: Int) -> Date? {
                guard let date = calendar.date(byAdding: .day, value: offset, to: now) else { return nil }
                return calendar.date(bySettingHour: clock[0], minute: clock[1], second: 0, of: date)
            }
            func left(_ offset: Int, _ date: Date) -> [PillPlan.Dose] {
                let day = day(date, calendar)
                return on[((today + offset) % 7 + 7) % 7].filter { !answered.contains(key($0.id, time, day)) }
            }
            guard let first = moment(0) else { continue }
            let rest = left(0, first)
            // Lo de hoy ya se contestó antes de la hora: ese día se aparta de los que se repiten.
            let special = first > now && rest.count != on[today].count
            if !special, let daily = on.first, !daily.isEmpty, on.allSatisfy({ $0.map(\.id) == daily.map(\.id) }) {
                base.append(due(plan, "base.\(time)", DateComponents(hour: clock[0], minute: clock[1]), true, daily, time, nil))
            } else {
                for weekday in 0..<7 where !on[weekday].isEmpty {
                    if special && weekday == today {
                        if !rest.isEmpty { base.append(due(plan, "base.\(time).now", exact(first, calendar), false, rest, time, day(first, calendar))) }
                        if let next = moment(7) { base.append(due(plan, "base.\(time).next", exact(next, calendar), false, on[weekday], time, day(next, calendar))) }
                    } else {
                        base.append(due(plan, "base.\(time).\(weekday)", DateComponents(hour: clock[0], minute: clock[1], weekday: weekday + 1), true, on[weekday], time, nil))
                    }
                }
            }
            for offset in -1...2 {
                guard let at = moment(offset) else { continue }
                let name = day(at, calendar)
                let doses = left(offset, at).filter { at.timeIntervalSince1970 >= $0.since - 60 }
                guard !doses.isEmpty else { continue }
                let later = snoozed["\(time)|\(name)"].map(Date.init(timeIntervalSince1970:))
                pending.append((at, later ?? at, later != nil, time, name, doses))
            }
        }
        var follow: [PillAlert] = []
        for item in pending.sorted(by: { $0.start < $1.start }) {
            for step in (item.late ? 0 : 1)...tries {
                let moment = item.start.addingTimeInterval(Double(step) * again)
                guard moment > now, follow.count < limit else { continue }
                follow.append(ask(plan, "again.\(item.day).\(item.time).\(step)", exact(moment, calendar), item.doses, item.time, item.day))
            }
        }
        return base + follow
    }

    private static func exact(_ date: Date, _ calendar: Calendar) -> DateComponents { calendar.dateComponents([.year, .month, .day, .hour, .minute, .second], from: date) }

    private static func list(_ plan: PillPlan, _ doses: [PillPlan.Dose]) -> String {
        if doses.contains(where: { $0.name.isEmpty }) { return plan.texts.hidden }
        if doses.count == 1 { return doses[0].detail }
        return doses.map { $0.detail.isEmpty ? $0.name : "\($0.name): \($0.detail)" }.joined(separator: "\n")
    }
    private static func title(_ one: String, _ many: String, _ doses: [PillPlan.Dose]) -> String {
        doses.count == 1 && !doses[0].name.isEmpty ? one.replacingOccurrences(of: "%@", with: doses[0].name) : many
    }
    private static func due(_ plan: PillPlan, _ id: String, _ when: DateComponents, _ repeats: Bool, _ doses: [PillPlan.Dose], _ time: String, _ day: String?) -> PillAlert {
        PillAlert(id: "pill.\(id)", when: when, repeats: repeats, title: title(plan.texts.dueOne, plan.texts.dueMany, doses), body: list(plan, doses), doses: doses.map(\.id), time: time, day: day)
    }
    private static func ask(_ plan: PillPlan, _ id: String, _ when: DateComponents, _ doses: [PillPlan.Dose], _ time: String, _ day: String) -> PillAlert {
        let names = doses.count > 1 ? "\(list(plan, doses))\n" : ""
        return PillAlert(id: "pill.\(id)", when: when, repeats: false, title: title(plan.texts.againOne, plan.texts.againMany, doses), body: names + plan.texts.againBody, doses: doses.map(\.id), time: time, day: day)
    }
}
