import Capacitor
import QuickLook
import UIKit

/// What the pages need of the phone and Capacitor has not (src/bridge.ts). The methods run one after another on a queue of
/// their own, so they may write files; whatever is shown goes to the main one.
@objc(PhonePlugin)
final class PhonePlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "PhonePlugin"
    let jsName = "Phone"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "get", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "write", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "save", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "look", returnType: CAPPluginReturnPromise)
    ]

    private let safe = Safe()
    /// Files on their way to the reader or to a folder of the phone.
    private let handed = FileManager.default.temporaryDirectory.appendingPathComponent("handed", isDirectory: true)
    private var read: URL?
    private var saving: CAPPluginCall?

    override func load() {
        // Whoever was given them last time has read them by now.
        try? FileManager.default.removeItem(at: handed)
    }

    // MARK: - The safe

    @objc func get(_ call: CAPPluginCall) {
        call.resolve(["value": safe.get(call.getString("name", "")) as Any? ?? NSNull()])
    }

    @objc func set(_ call: CAPPluginCall) {
        if safe.set(call.getString("name", ""), call.getString("value")) {
            call.resolve()
        } else {
            call.reject("The safe does not take it")
        }
    }

    // MARK: - Files

    @objc func write(_ call: CAPPluginCall) {
        do {
            let file = try call.getString("path").map(inside) ?? place(call.getString("name", ""))
            guard let data = Data(base64Encoded: call.getString("data", "")) else { throw CocoaError(.coderReadCorrupt) }
            let pen = try FileHandle(forWritingTo: file)
            defer { try? pen.close() }
            _ = try pen.seekToEnd()
            try pen.write(contentsOf: data)
            call.resolve(["path": file.path])
        } catch {
            call.reject("The file could not be written", nil, error)
        }
    }

    @objc func open(_ call: CAPPluginCall) {
        guard let file = try? inside(call.getString("path", "")) else { return call.reject("The file is gone") }
        DispatchQueue.main.async {
            guard QLPreviewController.canPreview(file as NSURL) else { return call.reject("no_reader") }
            self.read = file
            let reader = QLPreviewController()
            reader.dataSource = self
            self.bridge?.viewController?.present(reader, animated: true)
            call.resolve()
        }
    }

    @objc func save(_ call: CAPPluginCall) {
        guard let file = try? inside(call.getString("path", "")) else { return call.reject("The file is gone") }
        DispatchQueue.main.async {
            self.saved(false)
            self.saving = call
            let ask = UIDocumentPickerViewController(forExporting: [file], asCopy: true)
            ask.delegate = self
            self.bridge?.viewController?.present(ask, animated: true)
            ask.presentationController?.delegate = self
        }
    }

    private func saved(_ done: Bool) {
        saving?.resolve(["done": done])
        saving = nil
    }

    /// A new place for a file: two of the same name do not meet.
    private func place(_ name: String) throws -> URL {
        let own = handed.appendingPathComponent(UUID().uuidString, isDirectory: true)
        try FileManager.default.createDirectory(at: own, withIntermediateDirectories: true)
        let plain = name.components(separatedBy: CharacterSet(charactersIn: "/\\:").union(.controlCharacters)).joined(separator: "_")
        let ending = (plain as NSString).pathExtension
        // Counted in bytes, a name of Cyrillic letters is twice as long as it looks.
        let start = (plain as NSString).deletingPathExtension.prefix(100)
        let file = own.appendingPathComponent(start.isEmpty || start.hasPrefix(".") ? "file" : String(start))
        let full = ending.isEmpty ? file : file.appendingPathExtension(ending)
        try Data().write(to: full)
        return full
    }

    /// The file at this address, if it is one of ours.
    private func inside(_ path: String) throws -> URL {
        let file = URL(fileURLWithPath: path).standardizedFileURL
        guard file.path.hasPrefix(handed.standardizedFileURL.path + "/"), FileManager.default.fileExists(atPath: file.path) else {
            throw CocoaError(.fileNoSuchFile)
        }
        return file
    }

    // MARK: - The colour of the phone's own parts: keyboard, reader, lists

    @objc func look(_ call: CAPPluginCall) {
        let styles: [String: UIUserInterfaceStyle] = ["light": .light, "dark": .dark]
        DispatchQueue.main.async {
            self.bridge?.viewController?.view.window?.overrideUserInterfaceStyle = styles[call.getString("theme", "")] ?? .unspecified
            call.resolve()
        }
    }
}

extension PhonePlugin: QLPreviewControllerDataSource {
    func numberOfPreviewItems(in controller: QLPreviewController) -> Int { read == nil ? 0 : 1 }
    func previewController(_ controller: QLPreviewController, previewItemAt index: Int) -> QLPreviewItem { read! as NSURL }
}

extension PhonePlugin: UIDocumentPickerDelegate, UIAdaptivePresentationControllerDelegate {
    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) { saved(true) }
    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { saved(false) }
    /// Pushed down with a finger.
    func presentationControllerDidDismiss(_ presentationController: UIPresentationController) { saved(false) }
}
