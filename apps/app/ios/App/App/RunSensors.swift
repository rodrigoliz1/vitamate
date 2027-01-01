import CoreBluetooth
import Foundation

/// Sensores Bluetooth con perfiles públicos: pulso, zancada, cadencia y potencia. Se conectan sólo mientras hacen falta.
final class RunSensors: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate {
    enum Kind { case heart, cadence, power }
    static let shared = RunSensors()
    static let changed = Notification.Name("vitamate.run.sensors")

    private static let heart = CBUUID(string: "180D"), foot = CBUUID(string: "1814"), bike = CBUUID(string: "1816"), power = CBUUID(string: "1818")
    private static let services = [heart, foot, bike, power]
    private static let values: Set<CBUUID> = [CBUUID(string: "2A37"), CBUUID(string: "2A53"), CBUUID(string: "2A5B"), CBUUID(string: "2A63")]
    private static let savedKey = "vitamate.run.sensors"

    private var central: CBCentralManager?
    private var known: [UUID: CBPeripheral] = [:]
    private var found: [UUID: (name: String, kinds: [String])] = [:]
    private var scanning = false
    private var wanted = false
    private var latest: [Kind: (value: Double, at: Date)] = [:]
    private var wheel: (turns: UInt32, time: UInt16)?
    private var crank: (turns: UInt16, time: UInt16)?
    private var gone: (meters: Double, at: Date)?
    /// Metros por vuelta de rueda. 700 × 25 por omisión.
    var wheelSize: Double { let saved = UserDefaults.standard.double(forKey: "vitamate.run.wheel"); return saved > 0.5 ? saved : 2.105 }

    private var saved: [String: String] { get { UserDefaults.standard.dictionary(forKey: Self.savedKey) as? [String: String] ?? [:] } set { UserDefaults.standard.set(newValue, forKey: Self.savedKey) } }

    func fresh(_ kind: Kind) -> Double? { latest[kind].flatMap { Date().timeIntervalSince($0.at) < 6 ? $0.value : nil } }
    /// Metros desde que se conectó, si el sensor los mide.
    var distance: Double? { gone.flatMap { Date().timeIntervalSince($0.at) < 10 ? $0.meters : nil } }

    var state: [String: Any] {
        let on: String = switch central?.state { case .poweredOn: "on"; case .poweredOff: "off"; case .unauthorized: "denied"; case .unsupported: "none"; default: CBCentralManager.authorization == .denied ? "denied" : "idle" }
        let ids = Set(saved.keys).union(scanning ? found.keys.map(\.uuidString) : [])
        return ["bluetooth": on, "scanning": scanning, "items": ids.sorted().map { id -> [String: Any] in
            let uuid = UUID(uuidString: id)
            return ["id": id, "name": saved[id] ?? uuid.flatMap { found[$0]?.name } ?? "Sensor", "kinds": uuid.flatMap { found[$0]?.kinds } ?? [], "saved": saved[id] != nil, "connected": uuid.flatMap { known[$0]?.state } == .connected]
        }, "hr": fresh(.heart) ?? 0, "cad": fresh(.cadence) ?? 0, "pow": fresh(.power) ?? 0]
    }

    /// La primera vez, iOS pregunta por Bluetooth.
    func scan() { scanning = true; wake() }
    func endScan() { scanning = false; central?.stopScan(); if !wanted { rest() }; tell() }
    func save(_ id: String) { guard let uuid = UUID(uuidString: id) else { return }; saved[id] = found[uuid]?.name ?? "Sensor"; connect(); tell() }
    func forget(_ id: String) { saved[id] = nil; if let uuid = UUID(uuidString: id), let item = known.removeValue(forKey: uuid) { central?.cancelPeripheralConnection(item) }; tell() }
    func reconnect() { guard !saved.isEmpty else { return }; wanted = true; wake() }
    func rest() {
        wanted = false
        guard !scanning else { return }
        known.values.forEach { central?.cancelPeripheralConnection($0) }
        known = [:]; latest = [:]; wheel = nil; crank = nil; gone = nil
    }

    private func wake() { if central == nil { central = CBCentralManager(delegate: self, queue: .main) } else { centralManagerDidUpdateState(central!) } }
    private func tell() { NotificationCenter.default.post(name: Self.changed, object: nil) }

    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        if central.state == .poweredOn { if scanning { central.scanForPeripherals(withServices: Self.services) }; connect() }
        tell()
    }
    private func connect() {
        guard let central, central.state == .poweredOn else { return }
        for item in central.retrievePeripherals(withIdentifiers: saved.keys.compactMap(UUID.init)) where known[item.identifier] == nil || item.state == .disconnected {
            known[item.identifier] = item
            item.delegate = self
            // Queda pendiente hasta que aparezca; no gasta mientras tanto.
            central.connect(item)
        }
    }
    func centralManager(_ central: CBCentralManager, didDiscover item: CBPeripheral, advertisementData: [String: Any], rssi: NSNumber) {
        let services = advertisementData[CBAdvertisementDataServiceUUIDsKey] as? [CBUUID] ?? []
        let names: [CBUUID: String] = [Self.heart: "hr", Self.foot: "foot", Self.bike: "bike", Self.power: "power"]
        found[item.identifier] = (item.name ?? "Sensor", services.compactMap { names[$0] })
        tell()
    }
    func centralManager(_ central: CBCentralManager, didConnect item: CBPeripheral) { item.discoverServices(Self.services); tell() }
    func centralManager(_ central: CBCentralManager, didDisconnectPeripheral item: CBPeripheral, error: Error?) {
        wheel = nil; crank = nil
        if (wanted || scanning), saved[item.identifier.uuidString] != nil { central.connect(item) }
        tell()
    }
    func peripheral(_ item: CBPeripheral, didDiscoverServices error: Error?) { item.services?.forEach { item.discoverCharacteristics(Array(Self.values), for: $0) } }
    func peripheral(_ item: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) { service.characteristics?.filter { Self.values.contains($0.uuid) }.forEach { item.setNotifyValue(true, for: $0) } }

    func peripheral(_ item: CBPeripheral, didUpdateValueFor value: CBCharacteristic, error: Error?) {
        guard let data = value.value, data.count >= 2 else { return }
        read(value.uuid.uuidString, [UInt8](data))
        tell()
    }

    /// Formatos del Bluetooth SIG. Cada lectura se revisa: un paquete corto se ignora.
    func read(_ id: String, _ bytes: [UInt8], at: Date = Date()) {
        func u16(_ index: Int) -> UInt16? { index + 1 < bytes.count ? UInt16(bytes[index]) | UInt16(bytes[index + 1]) << 8 : nil }
        func u32(_ index: Int) -> UInt32? { guard let low = u16(index), let high = u16(index + 2) else { return nil }; return UInt32(low) | UInt32(high) << 16 }
        func put(_ kind: Kind, _ value: Double, _ range: ClosedRange<Double>) { if range.contains(value) { latest[kind] = (value, at) } }
        switch id {
        case "2A37":
            if let value = bytes[0] & 1 == 0 ? UInt16(bytes[1]) : u16(1) { put(.heart, Double(value), 25...240) }
        case "2A53":
            guard let speed = u16(1), bytes.count > 3 else { return }
            // Muchos sensores cuentan un solo pie.
            let cadence = Double(bytes[3])
            put(.cadence, cadence < 110 ? cadence * 2 : cadence, 30...260)
            // Se integra la velocidad: la distancia total es opcional y cada marca la reinicia a su manera.
            let meters = gone.map { $0.meters + Double(speed) / 256 * min(5, max(0, at.timeIntervalSince($0.at))) } ?? 0
            gone = (meters, at)
        case "2A5B":
            var index = 1
            if bytes[0] & 1 != 0, let turns = u32(1), let time = u16(5) {
                if let wheel { gone = ((gone?.meters ?? 0) + min(200, Double(turns &- wheel.turns) * wheelSize), at) } else if gone == nil { gone = (0, at) }
                wheel = (turns, time)
                index = 7
            }
            if bytes[0] & 2 != 0, let turns = u16(index), let time = u16(index + 2) {
                if let crank, time != crank.time { put(.cadence, Double(turns &- crank.turns) / (Double(time &- crank.time) / 1024) * 60, 10...220) }
                crank = (turns, time)
            }
        case "2A63":
            if let value = u16(2) { put(.power, Double(Int16(bitPattern: value)), 0...2500) }
        default: break
        }
    }
}
