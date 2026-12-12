package dev.gospeak.mobile;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.os.Build;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * 音频会话与输出路由。
 *
 * 只控制应用真正能控制的那件事：外放 / 听筒。有线耳机与蓝牙由系统在
 * MODE_IN_COMMUNICATION 下自动路由，应用既不该也无法可靠干预——旧实现靠
 * startBluetoothSco() / isWiredHeadsetOn() 去抢路由，既需要 BLUETOOTH 权限
 * （manifest 里没有，必然 SecurityException），又用了 API 31 / 35 先后废弃
 * 且返回值不可靠的接口。
 *
 * 路由切换在 API 31+ 走 AudioManager.setCommunicationDevice()：同步生效、
 * 不需要 SCO 权限、没有广播握手；API 31 以下退回 setSpeakerphoneOn()。
 */
@CapacitorPlugin(name = "AudioSession")
public class AudioSessionPlugin extends Plugin {

    private static final String ROUTE_SPEAKER = "speaker";
    private static final String ROUTE_EARPIECE = "earpiece";

    private Integer previousMode = null;
    private AudioDeviceInfo previousDevice = null;

    private Boolean previousSpeakerphone = null;

    private final BroadcastReceiver routeReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            JSObject data = new JSObject();
            data.put("kind", currentRoute(audioManager()));
            notifyListeners("routeChange", data);
        }
    };

    @Override
    public void load() {
        // ACTION_COMMUNICATION_DEVICE_CHANGED 覆盖 API 31+ 的全部通话设备切换
        // （蓝牙上下线、插拔有线耳机、外放/听筒）；ACTION_HEADSET_PLUG 兼容更低版本。
        // 只监听系统受保护广播，不需要 BLUETOOTH 等运行时权限。
        IntentFilter filter = new IntentFilter(AudioManager.ACTION_HEADSET_PLUG);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            // 用字符串字面量：该常量在 CI 使用的 android.jar 中不可见，
            // 但广播名在 API 31+ 设备上一致。
            filter.addAction("android.media.action.COMMUNICATION_DEVICE_CHANGED");
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            getContext().registerReceiver(routeReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            getContext().registerReceiver(routeReceiver, filter);
        }
    }

    private AudioManager audioManager() {
        return (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
    }

    private static JSArray routeList() {
        // JSArray.put() 返回父类 JSONArray，不能链式赋回 JSArray。
        JSArray routes = new JSArray();
        routes.put(new JSObject().put("kind", ROUTE_SPEAKER).put("label", "扬声器"));
        routes.put(new JSObject().put("kind", ROUTE_EARPIECE).put("label", "听筒"));
        return routes;
    }

    @SuppressWarnings("deprecation")
    private void applyRoute(AudioManager audio, String kind) {
        boolean speaker = ROUTE_SPEAKER.equals(kind);
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            audio.setSpeakerphoneOn(speaker);
            return;
        }
        int type = speaker
            ? AudioDeviceInfo.TYPE_BUILTIN_SPEAKER
            : AudioDeviceInfo.TYPE_BUILTIN_EARPIECE;
        for (AudioDeviceInfo device : audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
            if (device.getType() == type) {
                audio.setCommunicationDevice(device);
                return;
            }
        }
    }

    @SuppressWarnings("deprecation")
    private String currentRoute(AudioManager audio) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            return audio.isSpeakerphoneOn() ? ROUTE_SPEAKER : ROUTE_EARPIECE;
        }
        AudioDeviceInfo device = audio.getCommunicationDevice();
        return device != null && device.getType() == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER
            ? ROUTE_SPEAKER
            : ROUTE_EARPIECE;
    }

    @SuppressWarnings("deprecation")
    @PluginMethod
    public void activate(PluginCall call) {
        try {
            AudioManager audio = audioManager();
            // 只切通话模式，不碰路由：回前台会重复调用 activate，无条件把路由
            // 拉到外放会丢掉用户在房间里选的听筒。首次进入才落默认路由。
            if (previousMode == null) {
                previousMode = audio.getMode();
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    previousDevice = audio.getCommunicationDevice();
                } else {
                    previousSpeakerphone = audio.isSpeakerphoneOn();
                }
                applyRoute(audio, ROUTE_SPEAKER);
            }
            audio.setMode(AudioManager.MODE_IN_COMMUNICATION);
            call.resolve();
        } catch (Exception error) {
            call.reject("failed to activate audio session: " + error.getMessage());
        }
    }

    @SuppressWarnings("deprecation")
    @PluginMethod
    public void deactivate(PluginCall call) {
        try {
            AudioManager audio = audioManager();
            if (previousMode != null) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    audio.setCommunicationDevice(previousDevice);
                } else if (previousSpeakerphone != null) {
                    audio.setSpeakerphoneOn(previousSpeakerphone);
                }
                audio.setMode(previousMode);
                previousMode = null;
                previousDevice = null;
                previousSpeakerphone = null;
            }
            call.resolve();
        } catch (Exception error) {
            call.reject("failed to deactivate audio session: " + error.getMessage());
        }
    }

    @PluginMethod
    public void list(PluginCall call) {
        JSObject result = new JSObject();
        result.put("routes", routeList());
        call.resolve(result);
    }

    @PluginMethod
    public void current(PluginCall call) {
        JSObject result = new JSObject();
        result.put("kind", currentRoute(audioManager()));
        call.resolve(result);
    }

    @PluginMethod
    public void set(PluginCall call) {
        String kind = call.getString("kind");
        if (!ROUTE_SPEAKER.equals(kind) && !ROUTE_EARPIECE.equals(kind)) {
            call.reject("unsupported audio route: " + kind);
            return;
        }
        try {
            applyRoute(audioManager(), kind);
            call.resolve();
        } catch (Exception error) {
            call.reject("failed to set audio route: " + error.getMessage());
        }
    }
}
