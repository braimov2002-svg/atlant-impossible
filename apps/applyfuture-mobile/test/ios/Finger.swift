import XCTest

/// The finger of test/phone.mjs on the simulator: asks it what to touch next. It is no part of the app.
final class Finger: XCTestCase {
    private let desk = "http://127.0.0.1:8790/check/finger/"
    private let app = XCUIApplication(bundleIdentifier: "com.applyfuture.app")
    private let phone = XCUIApplication(bundleIdentifier: "com.apple.springboard")

    func testFollow() throws {
        continueAfterFailure = true
        while true {
            guard let data = get("next"), let job = try? JSONSerialization.jsonObject(with: data) as? [String: Any], let what = job["do"] as? String else {
                Thread.sleep(forTimeInterval: 0.3)
                continue
            }
            let names = job["names"] as? [String] ?? []
            var answer = "yes"
            switch what {
            case "end":
                _ = get("done", ["id": "\(job["id"] ?? "")", "value": answer])
                return
            case "tap":
                if let it = wait(for: names, seconds: job["seconds"] as? Double ?? 20) { it.tap() } else { answer = "" }
            case "sees":
                if wait(for: names, seconds: job["seconds"] as? Double ?? 20) == nil { answer = "" }
            case "back":
                // From the edge, as one goes back in every app.
                let edge = app.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0.5))
                edge.press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)))
            default:
                answer = ""
            }
            _ = get("done", ["id": "\(job["id"] ?? "")", answer.isEmpty ? "error" : "value": answer.isEmpty ? String(app.debugDescription.prefix(6000)) : answer])
        }
    }

    /// The first of them to appear, in the app or in what the phone itself puts over it.
    private func wait(for names: [String], seconds: Double) -> XCUIElement? {
        let end = Date().addingTimeInterval(seconds)
        repeat {
            for place in [app, phone] {
                for kind in [place.buttons, place.links, place.navigationBars, place.staticTexts, place.textFields] {
                    for name in names {
                        let it = kind[name].firstMatch
                        if it.exists && it.isHittable { return it }
                    }
                }
            }
            Thread.sleep(forTimeInterval: 0.3)
        } while Date() < end
        return nil
    }

    private func get(_ path: String, _ words: [String: String] = [:]) -> Data? {
        var url = URLComponents(string: desk + path)!
        if !words.isEmpty { url.queryItems = words.map { URLQueryItem(name: $0.key, value: $0.value) } }
        return try? Data(contentsOf: url.url!)
    }
}
