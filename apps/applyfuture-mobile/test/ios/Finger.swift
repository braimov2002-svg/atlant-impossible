import XCTest

/// The finger of test/phone.mjs on the simulator: asks it what to touch next. It is no part of the app.
///
/// It never asks what is on the screen: the phone answers that with a list of everything it shows, and with a long page in
/// the browser over the app one such list takes a minute. test/ios/read.swift reads the words from a picture instead.
final class Finger: XCTestCase {
    private let desk = "http://127.0.0.1:8790/check/finger/"
    private let phone = XCUIApplication(bundleIdentifier: "com.apple.springboard")

    func testFollow() throws {
        continueAfterFailure = true
        while true {
            guard let data = get("next"), let job = try? JSONSerialization.jsonObject(with: data) as? [String: Any], let what = job["do"] as? String else {
                Thread.sleep(forTimeInterval: 0.3)
                continue
            }
            let started = Date()
            switch what {
            case "touch":
                glass(job["x"] as? Double ?? 0.5, job["y"] as? Double ?? 0.5).tap()
            case "back":
                // From the edge, as one goes back in every app.
                glass(0, 0.5).press(forDuration: 0.05, thenDragTo: glass(0.9, 0.5))
            case "down":
                // A card that lies over the app is pushed away.
                glass(0.5, 0.1).press(forDuration: 0.05, thenDragTo: glass(0.5, 0.95))
            default:
                break
            }
            _ = get("done", ["id": "\(job["id"] ?? "")", "value": String(format: "%.1f s", Date().timeIntervalSince(started))])
            if what == "end" { return }
        }
    }

    /// A place on the screen in parts of its width and height.
    private func glass(_ x: Double, _ y: Double) -> XCUICoordinate {
        phone.coordinate(withNormalizedOffset: CGVector(dx: x, dy: y))
    }

    private func get(_ path: String, _ words: [String: String] = [:]) -> Data? {
        var url = URLComponents(string: desk + path)!
        if !words.isEmpty { url.queryItems = words.map { URLQueryItem(name: $0.key, value: $0.value) } }
        return try? Data(contentsOf: url.url!)
    }
}
