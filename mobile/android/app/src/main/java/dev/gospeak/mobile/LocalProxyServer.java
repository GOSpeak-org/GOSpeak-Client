package dev.gospeak.mobile;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Log;

import java.io.BufferedInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketException;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadFactory;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Local loopback reverse proxy. The WebView loads http://localhost:<port>/ so the
 * page, API and WebSocket share one origin. Static assets are served from the
 * bundled "public" assets; API/WS traffic is forwarded to the configured backend.
 *
 * <p>本类只负责监听生命周期与连接分发；请求解析见 {@link ProxyHttpParser}，
 * HTTP/WS 转发见 {@link HttpProxyForwarder} / {@link WebSocketForwarder}，
 * 响应改写见 {@link ProxyResponses}，静态资源见 {@link StaticAssetServer}。
 */
public final class LocalProxyServer {

    public static final int PORT_FIRST = (int) proxyrules.Proxyrules.mobileProxyPortFirst();
    public static final int PORT_LAST = (int) proxyrules.Proxyrules.mobileProxyPortLast();

    static final String PREFS_NAME = "gospeak";
    static final String KEY_BASE_URL = "gospeak.server.baseUrl";
    private static final String KEY_PROXY_PORT = "gospeak.proxyPort";

    private static final String TAG = "GOSpeakProxy";
    private static final int HEADER_TIMEOUT_MS = 10_000;
    // 有界工作池：缓存循环 keep-alive / WebSocket 隧道会长期占住 worker，
    // 无界 cachedThreadPool 在异常流量下会无限建线程直到 OOM。
    private static final int MAX_WORKER_THREADS = 64;
    private static final int WORKER_QUEUE_CAPACITY = 128;
    private static final long WORKER_KEEP_ALIVE_SECONDS = 30L;

    private static final LocalProxyServer INSTANCE = new LocalProxyServer();

    private final AtomicBoolean running = new AtomicBoolean(false);
    private final AtomicLong connectionIds = new AtomicLong();

    private volatile String baseUrl = "";
    private volatile int port;
    private Context appContext;
    private ServerSocket serverSocket;
    private Thread acceptThread;
    private ExecutorService workers;

    private LocalProxyServer() {
    }

    public static LocalProxyServer getInstance() {
        return INSTANCE;
    }

    public static void start(Context context) {
        INSTANCE.startInternal(context);
    }

    /** Port the listener actually bound to; 0 until start() succeeds. */
    public static int getPort() {
        return INSTANCE.port;
    }

    /** True when capacitor.config.json carries an explicit dev server URL. */
    public static boolean hasConfiguredServerUrl(String url) {
        return url != null && !url.trim().isEmpty();
    }

    public static void stop() {
        INSTANCE.stopInternal();
    }

    static void setBaseUrl(String url) {
        INSTANCE.baseUrl = url == null ? "" : url.trim();
    }

    static String readBaseUrl(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        return prefs.getString(KEY_BASE_URL, "").trim();
    }

    private synchronized void startInternal(Context context) {
        if (running.get()) {
            return;
        }
        Context app = context.getApplicationContext();
        appContext = app;
        baseUrl = readBaseUrl(app);

        ThreadPoolExecutor pool = new ThreadPoolExecutor(
                MAX_WORKER_THREADS,
                MAX_WORKER_THREADS,
                WORKER_KEEP_ALIVE_SECONDS,
                TimeUnit.SECONDS,
                new LinkedBlockingQueue<Runnable>(WORKER_QUEUE_CAPACITY),
                new ThreadFactory() {
                    @Override
                    public Thread newThread(Runnable task) {
                        Thread thread = new Thread(task, "gospeak-proxy-conn-" + connectionIds.incrementAndGet());
                        thread.setDaemon(true);
                        return thread;
                    }
                },
                new ThreadPoolExecutor.AbortPolicy());
        // 空闲时回收线程，避免常驻 64 个线程；有并发任务时按需补回。
        pool.allowCoreThreadTimeOut(true);

        ServerSocket socket = null;
        int chosenPort = readPersistedPort(app);
        if (chosenPort >= PORT_FIRST && chosenPort <= PORT_LAST) {
            socket = tryBind(chosenPort);
        }
        if (socket == null) {
            for (int candidate = PORT_FIRST; candidate <= PORT_LAST; candidate++) {
                socket = tryBind(candidate);
                if (socket != null) {
                    chosenPort = candidate;
                    break;
                }
            }
        }
        if (socket == null) {
            try {
                socket = new ServerSocket();
                socket.setReuseAddress(true);
                socket.bind(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 64);
                chosenPort = socket.getLocalPort();
            } catch (IOException error) {
                Log.e(TAG, "failed to bind an ephemeral loopback port", error);
                pool.shutdownNow();
                return;
            }
        }

        workers = pool;
        serverSocket = socket;
        port = chosenPort;
        if (chosenPort >= PORT_FIRST && chosenPort <= PORT_LAST) {
            writePersistedPort(app, chosenPort);
        }
        running.set(true);

        Thread acceptor = new Thread(new Runnable() {
            @Override
            public void run() {
                acceptLoop();
            }
        }, "gospeak-proxy-accept");
        acceptor.setDaemon(true);
        acceptThread = acceptor;
        acceptor.start();

        Log.i(TAG, "listening on http://localhost:" + port + "/");
    }

    private static ServerSocket tryBind(int candidate) {
        try {
            ServerSocket socket = new ServerSocket();
            socket.setReuseAddress(true);
            socket.bind(new InetSocketAddress(InetAddress.getLoopbackAddress(), candidate), 64);
            return socket;
        } catch (IOException ignored) {
            return null;
        }
    }

    private static int readPersistedPort(Context context) {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .getInt(KEY_PROXY_PORT, 0);
    }

    private static void writePersistedPort(Context context, int value) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
                .putInt(KEY_PROXY_PORT, value).apply();
    }

    private synchronized void stopInternal() {
        if (!running.getAndSet(false)) {
            return;
        }
        ProxySockets.closeQuietly(serverSocket);
        if (workers != null) {
            workers.shutdownNow();
        }
        if (acceptThread != null) {
            acceptThread.interrupt();
        }
        serverSocket = null;
        acceptThread = null;
        workers = null;
        Log.i(TAG, "stopped");
    }

    private void acceptLoop() {
        while (running.get() && serverSocket != null && !serverSocket.isClosed()) {
            try {
                final Socket client = serverSocket.accept();
                client.setTcpNoDelay(true);
                client.setSoTimeout(HEADER_TIMEOUT_MS);
                ExecutorService pool = workers;
                if (pool == null || pool.isShutdown()) {
                    ProxySockets.closeQuietly(client);
                    continue;
                }
                try {
                    pool.execute(new Runnable() {
                        @Override
                        public void run() {
                            handleConnection(client);
                        }
                    });
                } catch (RejectedExecutionException rejected) {
                    // 工作池与队列都满了：直接关闭连接，不再建新线程。
                    Log.w(TAG, "proxy worker pool saturated, dropping connection");
                    ProxySockets.closeQuietly(client);
                }
            } catch (SocketTimeoutException ignored) {
                // accept itself has no timeout; kept for completeness
            } catch (SocketException error) {
                if (running.get()) {
                    Log.w(TAG, "accept failed: " + error.getMessage());
                }
                break;
            } catch (IOException error) {
                if (running.get()) {
                    Log.w(TAG, "accept failed: " + error.getMessage());
                }
                break;
            }
        }
    }

    private void handleConnection(Socket client) {
        try (Socket socket = client;
             InputStream input = new BufferedInputStream(socket.getInputStream());
             OutputStream output = socket.getOutputStream()) {

            ProxyRequest request = ProxyHttpParser.readRequest(input);
            if (request == null) {
                ProxyResponses.sendSimple(output, 400, "text/plain; charset=utf-8", "Bad Request".getBytes(StandardCharsets.UTF_8));
                return;
            }
            if (!ProxyHttpParser.isAllowedMethod(request.method)) {
                ProxyResponses.sendSimple(output, 405, "text/plain; charset=utf-8", "Method Not Allowed".getBytes(StandardCharsets.UTF_8));
                return;
            }

            if (ProxyHttpParser.isWebSocket(request)) {
                client.setSoTimeout(0);
                new WebSocketForwarder(baseUrl).forward(request, input, output, socket);
                return;
            }
            if (ProxyHttpParser.isProxied(request.path)) {
                new HttpProxyForwarder(baseUrl, port).forward(request, output);
                return;
            }
            StaticAssetServer.handle(appContext, request, output);
        } catch (SocketTimeoutException error) {
            Log.d(TAG, "connection timed out");
        } catch (IOException error) {
            Log.d(TAG, "connection error: " + error.getMessage());
        }
    }
}
