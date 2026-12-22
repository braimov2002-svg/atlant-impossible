import Foundation
import Security

/// A few short secrets in the phone's own safe (the Keychain). They stay on this phone: a copy of it, or a move to a new one,
/// takes nothing along; there one signs in again.
struct Safe {
    private let service = "com.applyfuture.app"

    init() {
        // The Keychain outlives the app: whoever installs it anew starts anew.
        if !UserDefaults.standard.bool(forKey: "installed") {
            SecItemDelete([kSecClass: kSecClassGenericPassword, kSecAttrService: service] as CFDictionary)
            UserDefaults.standard.set(true, forKey: "installed")
        }
    }

    func get(_ name: String) -> String? {
        var ask = item(name)
        ask[kSecReturnData] = true
        var found: CFTypeRef?
        guard SecItemCopyMatching(ask as CFDictionary, &found) == errSecSuccess, let data = found as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    /// Without a value it is forgotten. False when the safe refuses.
    func set(_ name: String, _ value: String?) -> Bool {
        let gone = SecItemDelete(item(name) as CFDictionary)
        guard let value else { return gone == errSecSuccess || gone == errSecItemNotFound }
        var new = item(name)
        new[kSecValueData] = Data(value.utf8)
        new[kSecAttrAccessible] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        return SecItemAdd(new as CFDictionary, nil) == errSecSuccess
    }

    private func item(_ name: String) -> [CFString: Any] {
        [kSecClass: kSecClassGenericPassword, kSecAttrService: service, kSecAttrAccount: name]
    }
}
