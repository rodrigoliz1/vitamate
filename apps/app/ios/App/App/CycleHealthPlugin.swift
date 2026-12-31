import Capacitor
import HealthKit

/// Puente de VITACYCLE con Salud. Lee sólo lo autorizado y escribe únicamente el sangrado que la persona anotó.
@objc(CycleHealthPlugin)
final class CycleHealthPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "CycleHealthPlugin"
    let jsName = "CycleHealth"
    let pluginMethods: [CAPPluginMethod] = ["available", "authorize", "read", "write"].map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }

    private let store = HKHealthStore()
    private static let prefix = "vitacycle.flow."
    private let flow = HKObjectType.categoryType(forIdentifier: .menstrualFlow)!
    private let categories: [(name: String, type: HKCategoryType)] = {
        var list: [(String, HKCategoryType)] = [
            ("flow", HKObjectType.categoryType(forIdentifier: .menstrualFlow)!),
            ("spotting", HKObjectType.categoryType(forIdentifier: .intermenstrualBleeding)!),
            ("mucus", HKObjectType.categoryType(forIdentifier: .cervicalMucusQuality)!),
            ("ovulation", HKObjectType.categoryType(forIdentifier: .ovulationTestResult)!)
        ]
        if let pregnancy = HKObjectType.categoryType(forIdentifier: .pregnancyTestResult) { list.append(("pregnancy", pregnancy)) }
        return list
    }()
    private let temperature = HKObjectType.quantityType(forIdentifier: .basalBodyTemperature)!

    /// Los días se guardan como los vivió la persona, sin convertir a otro huso.
    private static func formatter() -> DateFormatter {
        let format = DateFormatter()
        format.calendar = Calendar(identifier: .gregorian)
        format.locale = Locale(identifier: "en_US_POSIX")
        format.dateFormat = "yyyy-MM-dd"
        return format
    }
    private func day(_ sample: HKSample, _ format: DateFormatter) -> String {
        if let name = sample.metadata?[HKMetadataKeyTimeZone] as? String, let zone = TimeZone(identifier: name) { format.timeZone = zone } else { format.timeZone = .current }
        return format.string(from: sample.startDate)
    }

    @objc func available(_ call: CAPPluginCall) { call.resolve(["available": HKHealthStore.isHealthDataAvailable()]) }

    /// iOS no dice si se negó la lectura: sólo que ya se preguntó. La escritura sí se puede consultar.
    @objc func authorize(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else { return call.resolve(["asked": false, "canWrite": false]) }
        let read: Set<HKObjectType> = call.getBool("read") ?? false ? Set(categories.map { $0.type as HKObjectType } + [temperature]) : []
        let share: Set<HKSampleType> = call.getBool("write") ?? false ? [flow] : []
        store.requestAuthorization(toShare: share, read: read) { done, _ in
            call.resolve(["asked": done, "canWrite": self.store.authorizationStatus(for: self.flow) == .sharingAuthorized])
        }
    }

    @objc func read(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable(), let from = CycleHealthPlugin.formatter().date(from: call.getString("from") ?? "") else { return call.resolve(["samples": []]) }
        let predicate = HKQuery.predicateForSamples(withStart: from, end: Date(), options: .strictStartDate)
        let mine = HKSource.default().bundleIdentifier
        let group = DispatchGroup()
        let lock = NSLock()
        var samples: [[String: Any]] = []
        func add(_ list: [[String: Any]]) { lock.lock(); samples += list; lock.unlock() }
        for (name, type) in categories {
            group.enter()
            // Sin permiso, Salud responde vacío o con error; en los dos casos no hay nada que traer.
            store.execute(HKSampleQuery(sampleType: type, predicate: predicate, limit: 3_000, sortDescriptors: nil) { _, found, _ in
                let format = CycleHealthPlugin.formatter()
                add((found as? [HKCategorySample] ?? []).map { sample in
                    ["type": name, "day": self.day(sample, format), "value": sample.value, "start": sample.metadata?[HKMetadataKeyMenstrualCycleStart] as? Bool ?? false, "own": sample.sourceRevision.source.bundleIdentifier == mine]
                })
                group.leave()
            })
        }
        group.enter()
        store.execute(HKSampleQuery(sampleType: temperature, predicate: predicate, limit: 3_000, sortDescriptors: nil) { _, found, _ in
            let format = CycleHealthPlugin.formatter()
            add((found as? [HKQuantitySample] ?? []).map { sample in
                ["type": "bbt", "day": self.day(sample, format), "value": sample.quantity.doubleValue(for: .degreeCelsius()), "own": sample.sourceRevision.source.bundleIdentifier == mine]
            })
            group.leave()
        })
        group.notify(queue: .main) { call.resolve(["samples": samples]) }
    }

    /// Deja en Salud exactamente estos días desde `from`: agrega, corrige y quita. Sólo toca lo que escribió VITAMATE.
    @objc func write(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable(), store.authorizationStatus(for: flow) == .sharingAuthorized, let from = CycleHealthPlugin.formatter().date(from: call.getString("from") ?? "") else { return call.resolve(["written": false]) }
        let values = ["yes": 1, "light": 2, "medium": 3, "heavy": 4]
        let format = CycleHealthPlugin.formatter()
        var wanted: [String: (value: Int, start: Bool, date: Date)] = [:]
        for item in call.getArray("days", JSObject.self) ?? [] {
            guard let key = item["day"] as? String, let date = format.date(from: key), let value = values[item["flow"] as? String ?? ""] else { continue }
            wanted[key] = (value, item["start"] as? Bool ?? false, date.addingTimeInterval(12 * 3_600))
        }
        let own = NSCompoundPredicate(andPredicateWithSubpredicates: [HKQuery.predicateForSamples(withStart: from, end: nil, options: .strictStartDate), HKQuery.predicateForObjects(from: HKSource.default())])
        store.execute(HKSampleQuery(sampleType: flow, predicate: own, limit: HKObjectQueryNoLimit, sortDescriptors: nil) { _, found, error in
            guard error == nil else { return call.resolve(["written": false]) }
            var stale: [HKObject] = []
            for sample in found as? [HKCategorySample] ?? [] {
                guard let id = sample.metadata?[HKMetadataKeySyncIdentifier] as? String, id.hasPrefix(CycleHealthPlugin.prefix) else { continue }
                let key = String(id.dropFirst(CycleHealthPlugin.prefix.count))
                if let same = wanted[key], same.value == sample.value, same.start == (sample.metadata?[HKMetadataKeyMenstrualCycleStart] as? Bool ?? false) { wanted[key] = nil } else { stale.append(sample) }
            }
            let version = Int(Date().timeIntervalSince1970)
            let fresh = wanted.map { key, item in
                HKCategorySample(type: self.flow, value: item.value, start: item.date, end: item.date, metadata: [HKMetadataKeyMenstrualCycleStart: item.start, HKMetadataKeySyncIdentifier: CycleHealthPlugin.prefix + key, HKMetadataKeySyncVersion: version, HKMetadataKeyWasUserEntered: true, HKMetadataKeyTimeZone: TimeZone.current.identifier])
            }
            let save = { if fresh.isEmpty { call.resolve(["written": true]) } else { self.store.save(fresh) { ok, _ in call.resolve(["written": ok]) } } }
            if stale.isEmpty { save() } else { self.store.delete(stale) { ok, _ in if ok { save() } else { call.resolve(["written": false]) } } }
        })
    }
}
