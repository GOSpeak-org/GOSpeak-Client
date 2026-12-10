import AVFoundation
import Capacitor
import Foundation

@objc(AudioSessionPlugin)
public class AudioSessionPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AudioSessionPlugin"
    public let jsName = "AudioSession"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "activate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "deactivate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "list", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "current", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise),
    ]

    @objc func activate(_ call: CAPPluginCall) {
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(
                .playAndRecord,
                mode: .voiceChat,
                options: [.allowBluetooth, .allowBluetoothA2DP, .defaultToSpeaker]
            )
            try session.setActive(true, options: [])
            call.resolve()
        } catch {
            call.reject("failed to activate audio session: \(error.localizedDescription)")
        }
    }

    @objc func deactivate(_ call: CAPPluginCall) {
        do {
            try AVAudioSession.sharedInstance().setActive(
                false,
                options: [.notifyOthersOnDeactivation]
            )
            call.resolve()
        } catch {
            call.reject("failed to deactivate audio session: \(error.localizedDescription)")
        }
    }

    @objc func list(_ call: CAPPluginCall) {
        var routes: [[String: String]] = [
            ["kind": "speaker", "label": "扬声器"],
            ["kind": "earpiece", "label": "听筒"],
        ]
        let available = AVAudioSession.sharedInstance().availableInputs ?? []
        for input in available {
            switch input.portType {
            case .bluetoothHFP, .bluetoothLE:
                routes.append(["kind": "bluetooth", "label": "蓝牙耳机"])
            case .headsetMic, .headphones:
                routes.append(["kind": "headset", "label": "有线耳机"])
            default:
                break
            }
        }
        call.resolve(["routes": routes])
    }

    private func currentRouteKind() -> String {
        let outputs = AVAudioSession.sharedInstance().currentRoute.outputs
        if outputs.contains(where: {
            $0.portType == .bluetoothHFP || $0.portType == .bluetoothLE
        }) {
            return "bluetooth"
        }
        if outputs.contains(where: {
            $0.portType == .headphones || $0.portType == .headsetMic
        }) {
            return "headset"
        }
        if outputs.contains(where: { $0.portType == .builtInReceiver }) {
            // 听筒输出是 builtInReceiver；不认它就会把听筒回显成「扬声器」
            return "earpiece"
        }
        return "speaker"
    }

    override public func load() {
        // 系统级路由变化（插拔耳机、蓝牙上下线、音频被中断恢复）由系统通知驱动，
        // 否则设置页会一直显示进房时的旧路由。
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(handleRouteChange),
            name: AVAudioSession.routeChangeNotification,
            object: nil
        )
    }

    @objc private func handleRouteChange() {
        let kind = currentRouteKind()
        // 通知可能在任意线程到达，JS 事件必须在桥接线程派发
        DispatchQueue.main.async { [weak self] in
            self?.notifyListeners("routeChange", data: ["kind": kind])
        }
    }

    deinit {
        NotificationCenter.default.removeObserver(self)
    }

    @objc func current(_ call: CAPPluginCall) {
        call.resolve(["kind": currentRouteKind()])
    }

    @objc func set(_ call: CAPPluginCall) {
        let kind = call.getString("kind") ?? "speaker"
        do {
            let session = AVAudioSession.sharedInstance()
            let available = session.availableInputs ?? []
            if kind == "speaker" {
                try session.overrideOutputAudioPort(.speaker)
            } else if kind == "earpiece" {
                try session.overrideOutputAudioPort(.none)
            } else if kind == "bluetooth" {
                guard available.contains(where: {
                    $0.portType == .bluetoothHFP || $0.portType == .bluetoothLE
                }) else {
                    call.reject("bluetooth audio route is unavailable")
                    return
                }
                try session.overrideOutputAudioPort(.none)
            } else if kind == "headset" {
                guard available.contains(where: {
                    $0.portType == .headsetMic || $0.portType == .headphones
                }) else {
                    call.reject("wired headset audio route is unavailable")
                    return
                }
                try session.overrideOutputAudioPort(.none)
            } else {
                call.reject("unsupported audio route: \(kind)")
                return
            }
            call.resolve()
        } catch {
            call.reject("failed to set audio route: \(error.localizedDescription)")
        }
    }
}
