import Capacitor
import SwiftUI

struct CapacitorView: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> CAPBridgeViewController {
        PhoneViewController()
    }

    func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

final class PhoneViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(PhonePlugin())
        // "Back" with a finger from the edge, as in every app on this phone.
        webView?.allowsBackForwardNavigationGestures = true
    }
}
