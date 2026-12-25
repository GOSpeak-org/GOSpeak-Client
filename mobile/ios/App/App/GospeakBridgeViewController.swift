import Capacitor

final class GospeakBridgeViewController: CAPBridgeViewController {
    // Release builds have no server.url in the config: load from the port the
    // native proxy actually bound. Dev builds keep their explicit Vite URL.
    override func instanceDescriptor() -> InstanceDescriptor {
        let descriptor = super.instanceDescriptor()
        if descriptor.serverURL == nil || (descriptor.serverURL?.isEmpty ?? true) {
            LocalProxyServer.shared.start()
            let port = LocalProxyServer.shared.boundPort()
            if port > 0 {
                descriptor.serverURL = "http://localhost:\(port)/"
            }
        }
        return descriptor
    }

    // capacitorDidLoad runs at the end of loadView(), after bridge exists but before loadWebView().
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        registerCustomPlugins(on: bridge)
    }
}

// registerPluginType is a no-op when autoRegisterPlugins is on, so app-local plugins must be registered as instances.
fileprivate func registerCustomPlugins(on bridge: CAPBridgeProtocol?) {
    guard let bridge = bridge else { return }
    if bridge.plugin(withName: "AudioSession") == nil {
        bridge.registerPluginInstance(AudioSessionPlugin())
    }
    if bridge.plugin(withName: "MediaControl") == nil {
        bridge.registerPluginInstance(MediaControlPlugin())
    }
    if bridge.plugin(withName: "ServerConfig") == nil {
        bridge.registerPluginInstance(ServerConfigPlugin())
    }
}
