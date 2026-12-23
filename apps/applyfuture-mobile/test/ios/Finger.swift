import XCTest

/// The finger of test/phone.mjs on the simulator: asks it what to touch next. It is no part of the app.
///
/// To find a word it takes one picture of all that is on the screen (names and places) and looks there, and it touches the
/// glass at that place. Asked for one by one, every kind of button costs such a picture, and with a long page in the browser
/// over the app a single one takes a minute.
final class Finger: XCTestCase {
    private let desk = "http://127.0.0.1:8790/check/finger/"
    private let phone = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    private let app = XCUIApplication(bundleIdentifier: "com.applyfuture.app")
    /// They lend the app their pages: the browser and the list of files.
    private let browser = XCUIApplication(bundleIdentifier: "com.apple.SafariViewService")
    private let files = XCUIApplication(bundleIdentifier: "com.apple.DocumentManagerUICore.Service")

    func testFollow() throws {
        continueAfterFailure = true
        while true {
            guard let data = get("next"), let job = try? JSONSerialization.jsonObject(with: data) as? [String: Any], let what = job["do"] as? String else {
                Thread.sleep(forTimeInterval: 0.3)
                continue
            }
            let id = "\(job["id"] ?? "")"
            let names = job["names"] as? [String] ?? []
            switch what {
            case "tap", "sees":
                let started = Date()
                let (place, seen) = look(for: names)
                let time = String(format: "%.1f s", Date().timeIntervalSince(started))
                if let place {
                    if what == "tap" { glass(0, 0).withOffset(CGVector(dx: place.x, dy: place.y)).tap() }
                    _ = get("done", ["id": id, "value": "at \(Int(place.x)), \(Int(place.y)) after \(time)"])
                } else {
                    _ = get("done", ["id": id, "error": "not there after \(time). \(seen.prefix(2500))"])
                }
            case "back":
                // From the edge, as one goes back in every app.
                glass(0, 0.5).press(forDuration: 0.05, thenDragTo: glass(0.9, 0.5))
                _ = get("done", ["id": id, "value": "yes"])
            case "down":
                // A card that lies over the app is pushed away.
                glass(0.5, 0.1).press(forDuration: 0.05, thenDragTo: glass(0.5, 0.95))
                _ = get("done", ["id": id, "value": "yes"])
            default:
                _ = get("done", ["id": id, "value": "yes"])
                if what == "end" { return }
            }
        }
    }

    /// A place on the screen in parts of its width and height. It belongs to the phone, not to the app: that needs no picture.
    private func glass(_ x: Double, _ y: Double) -> XCUICoordinate {
        phone.coordinate(withNormalizedOffset: CGVector(dx: x, dy: y))
    }

    /// The middle of the first of these names to appear, or else what there was to read.
    private func look(for names: [String]) -> (CGPoint?, String) {
        let end = Date().addingTimeInterval(20)
        var seen = ""
        repeat {
            seen = ""
            for place in [phone, app, browser, files] where place.state == .runningForeground || place.state == .runningBackground {
                do {
                    var all: [XCUIElementSnapshot] = []
                    collect(try place.snapshot(), into: &all)
                    for name in names {
                        for it in all where it.label.caseInsensitiveCompare(name) == .orderedSame || it.identifier.caseInsensitiveCompare(name) == .orderedSame {
                            return (CGPoint(x: it.frame.midX, y: it.frame.midY), "")
                        }
                    }
                    for it in all { seen += "\(it.label.isEmpty ? it.identifier : it.label) (\(it.elementType.rawValue): \(Int(it.frame.midX)), \(Int(it.frame.midY))); " }
                } catch {
                    seen += "[\(error.localizedDescription)] "
                }
            }
            Thread.sleep(forTimeInterval: 0.3)
        } while Date() < end
        return (nil, seen)
    }

    /// Whatever has a name and a place. What stands on the pages themselves is the work of test/inside.js.
    private func collect(_ it: XCUIElementSnapshot, into all: inout [XCUIElementSnapshot]) {
        if it.elementType == .webView { return }
        if !(it.label.isEmpty && it.identifier.isEmpty) && it.frame.width > 0 && it.frame.height > 0 && it.elementType != .application { all.append(it) }
        for child in it.children { collect(child, into: &all) }
    }

    private func get(_ path: String, _ words: [String: String] = [:]) -> Data? {
        var url = URLComponents(string: desk + path)!
        if !words.isEmpty { url.queryItems = words.map { URLQueryItem(name: $0.key, value: $0.value) } }
        return try? Data(contentsOf: url.url!)
    }
}
