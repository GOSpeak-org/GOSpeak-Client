package dev.gospeak.mobile;

import java.io.IOException;
import java.net.ServerSocket;
import java.net.Socket;
import java.util.concurrent.atomic.AtomicBoolean;

/** Socket 关闭辅助：代理连接与隧道共用，吞掉关闭异常。 */
final class ProxySockets {

    private ProxySockets() {
    }

    static void closeBoth(AtomicBoolean closed, Socket first, Socket second) {
        if (closed.compareAndSet(false, true)) {
            closeQuietly(first);
            closeQuietly(second);
        }
    }

    static void closeQuietly(Socket socket) {
        if (socket != null) {
            try {
                socket.close();
            } catch (IOException ignored) {
                // nothing to do
            }
        }
    }

    static void closeQuietly(ServerSocket socket) {
        if (socket != null) {
            try {
                socket.close();
            } catch (IOException ignored) {
                // nothing to do
            }
        }
    }
}
