import Foundation
import Security

/// The xAI API key, stored in the login keychain. The value is never logged.
enum KeychainStore {
    static let service = "com.grok.read-aloud"
    static let account = "xai-api-key"

    static func read() -> String? {
        let query: [String: Any] = [
            secKey(kSecClass): secObject(kSecClassGenericPassword),
            secKey(kSecAttrService): service,
            secKey(kSecAttrAccount): account,
            secKey(kSecReturnData): true,
            secKey(kSecMatchLimit): secObject(kSecMatchLimitOne),
        ]
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        guard status == errSecSuccess, let data = item as? Data else { return nil }
        let value = String(data: data, encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let value, !value.isEmpty else { return nil }
        return value
    }

    static func save(_ secret: String) throws {
        let trimmed = secret.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { throw KeychainError(status: errSecParam) }
        let data = Data(trimmed.utf8)
        let query: [String: Any] = [
            secKey(kSecClass): secObject(kSecClassGenericPassword),
            secKey(kSecAttrService): service,
            secKey(kSecAttrAccount): account,
        ]
        let attributes: [String: Any] = [secKey(kSecValueData): data]
        let updated = SecItemUpdate(query as CFDictionary, attributes as CFDictionary)
        if updated == errSecSuccess { return }
        if updated != errSecItemNotFound { throw KeychainError(status: updated) }
        var add = query
        add[secKey(kSecValueData)] = data
        add[secKey(kSecAttrAccessible)] = secObject(kSecAttrAccessibleAfterFirstUnlock)
        let added = SecItemAdd(add as CFDictionary, nil)
        if added != errSecSuccess { throw KeychainError(status: added) }
    }

    static func delete() {
        let query: [String: Any] = [
            secKey(kSecClass): secObject(kSecClassGenericPassword),
            secKey(kSecAttrService): service,
            secKey(kSecAttrAccount): account,
        ]
        SecItemDelete(query as CFDictionary)
    }
}

/// Security constants are `CFString` in the Swift overlay and `Unmanaged<CFString>`
/// in the C import. Either form has to become a dictionary key the SecItem calls accept.
private func secKey(_ value: CFString) -> String {
    value as String
}

private func secKey(_ value: Unmanaged<CFString>) -> String {
    value.takeUnretainedValue() as String
}

private func secObject(_ value: CFString) -> Any {
    value
}

private func secObject(_ value: Unmanaged<CFString>) -> Any {
    value.takeUnretainedValue()
}

struct KeychainError: LocalizedError {
    var status: OSStatus

    var errorDescription: String? {
        "The key could not be saved in the Keychain (\(status))."
    }
}
