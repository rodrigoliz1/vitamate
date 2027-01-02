import CryptoKit
import Foundation

/// El mismo sobre que hace la app al escribir (`src/seal/crypto.ts`), para contestar desde la notificación.
/// Sin red ni interfaz: `tests/reply.test.ts` comprueba que la app pueda abrirlo.
enum SealedReply {
    struct Identity: Codable, Sendable { let user: String; let id: String; let secret: String }
    struct Key: Decodable, Sendable {
        let user: String
        let id: String
        let open: String
        enum CodingKeys: String, CodingKey { case user, id, open = "public" }
    }
    struct Copy: Encodable, Sendable { let i: String; let k: String }
    struct Envelope: Encodable, Sendable { let v: Int; let s: String; let n: String; let i: String; let c: String; let w: [String: Copy] }
    enum Failure: Error { case keys }

    private static func name(_ key: Data) -> String { SHA256.hash(data: key).prefix(16).map { String(format: "%02x", $0) }.joined() }

    /// Una llave de más dejaría leer a alguien que no está en el chat: no se cierra para nadie.
    static func seal(_ text: String, message: String, chat: String, temporary: Bool, me: Identity, keys: [Key]) throws -> Envelope {
        guard Set(keys.map(\.user)).count == keys.count, Set(keys.map(\.user)) == [me.user, chat], keys.contains(where: { $0.user == me.user && $0.id == me.id }),
              let secret = Data(base64Encoded: me.secret) else { throw Failure.keys }
        let mine = try P256.KeyAgreement.PrivateKey(derRepresentation: secret)
        let salt = SymmetricKey(size: .bits256).withUnsafeBytes { Data($0) }
        let key = SymmetricKey(size: .bits256)
        let iv = AES.GCM.Nonce()
        var plain = try JSONEncoder().encode(["body": text])
        // Relleno: el tamaño no delata si fue un «sí» o un «no».
        plain.append(Data(repeating: 32, count: 160 - plain.count % 160))
        let place = Data("vitamate/mensaje/1|\(message)|\(me.user)|\(chat)|\(temporary ? 1 : 0)|0".utf8)
        let box = try AES.GCM.seal(plain, using: key, nonce: iv, authenticating: place)
        let body = box.ciphertext + box.tag
        let bound = Data(SHA256.hash(data: place + Data(iv) + body))
        var copies: [String: Copy] = [:]
        for person in keys {
            guard let open = Data(base64Encoded: person.open), name(open) == person.id else { throw Failure.keys }
            let shared = try mine.sharedSecretFromKeyAgreement(with: P256.KeyAgreement.PublicKey(x963Representation: open))
            let wrap = shared.hkdfDerivedSymmetricKey(using: SHA256.self, salt: salt, sharedInfo: Data("vitamate/llave/1|\(me.id)|\(person.id)".utf8), outputByteCount: 32)
            let nonce = AES.GCM.Nonce()
            let copy = try AES.GCM.seal(key.withUnsafeBytes { Data($0) }, using: wrap, nonce: nonce, authenticating: bound)
            copies[person.id] = Copy(i: Data(nonce).base64EncodedString(), k: (copy.ciphertext + copy.tag).base64EncodedString())
        }
        return Envelope(v: 1, s: me.id, n: salt.base64EncodedString(), i: Data(iv).base64EncodedString(), c: body.base64EncodedString(), w: copies)
    }
}
