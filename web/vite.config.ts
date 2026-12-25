import { defineConfig } from "vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";
import net from "node:net";
import { visualizer } from "rollup-plugin-visualizer";
import { createBuildDefines } from "../scripts/build-defines.mjs";
import { themeBootstrapScript } from "./src/utils/themeBootstrap";

function findAvailablePort(startPort: number): Promise<number> {
  if (startPort >= 65536) {
    return Promise.resolve(42069);
  }

  return new Promise((resolve) => {
    const server = net.createServer();
    server.listen(startPort, () => {
      server.close(() => resolve(startPort));
    });
    server.on("error", () => resolve(findAvailablePort(startPort + 1)));
  });
}

// Vite 8 的 HTMLOptions 类型未覆盖构建期 html.minify 对象配置；该配置由 Vite
// 运行时解析，类型缺口在这里显式说明，避免继续使用无原因的 @ts-ignore。
// @ts-expect-error 上述 HTMLOptions 类型缺口，配置在 Vite 运行时有效。
export default defineConfig(async ({ mode }) => {
  const base = "/";
  const isProduction = mode === "production";
  const devtoolsPort = isProduction ? 42069 : await findAvailablePort(42069);

  // 条件编译常量由 client/scripts/build-defines.mjs 统一生成（SSOT）：
  // GOSPEAK_TARGET 决定 web / desktop / mobile；仅 mobile 区分 iOS / Android，
  // 未设置平台时默认 android，iOS 构建里 __GOSPEAK_IOS__ 守卫的 UI 块会被摇树剔除。
  const define = createBuildDefines(process.env);
  const gospeakTarget = JSON.parse(define.__GOSPEAK_TARGET__) as "web" | "desktop" | "mobile";
  const isIos = define.__GOSPEAK_IOS__ === "true";

  // 后端源可配置，默认沿用本地开发地址；四处代理统一引用。
  const backendOrigin = process.env.GOSPEAK_API_ORIGIN ?? "http://localhost:8998";

  return {
    // 条件编译注入常量（app/web/types/gospeak-build.d.ts 提供类型）
    define,
    base,
    plugins: [
      devtools({
        eventBusConfig: { port: devtoolsPort },
      }),
      tanstackRouter({
        target: "react",
        autoCodeSplitting: true,
        routesDirectory: "./src/pages", // 路由目录
        generatedRouteTree: "./src/routeTree.gen.ts",
        quoteStyle: "single",
        semicolons: false,
        routeFileIgnorePrefix: "-", // -开头的文件会被忽略
        routeFileIgnorePattern: "components", // 忽略遍历文件夹下的components 文件夹
      }),
      react(),
      tailwindcss(),
      {
        // 主题引导：module 脚本是 deferred 的，深色用户会先看到一帧白底。
        // 这段必须在 <head> 里同步执行，且与 themeStore 共用同一份 key。
        name: "gospeak-theme-bootstrap",
        transformIndexHtml(html: string) {
          return html.replace(
            "</head>",
            `<script>${themeBootstrapScript()}</script></head>`,
          );
        },
      },
      // 打包结果可视化
      // 默认关闭，需要时 BUILD_STATS=1 pnpm build
      ...(isProduction && process.env.BUILD_STATS === "1"
        ? [
            {
              ...visualizer({
                filename: "dist/stats.html",
                title: "Bundle Analyzer",
                template: "treemap", // treemap, sunburst, network
                gzipSize: true,
                brotliSize: true,
                open: true,
              }),
              apply: "build",
            },
          ]
        : []),
    ],
    // 代理
    server: {
      port: 3000,
      // 端口必须固定：桌面端 dev（GOSPEAK_DESKTOP_DEV=1）把 devWindowURL 写死成
      // http://127.0.0.1:3000，端口被占时若静默漂移到 3001，窗口会加载到空地址白屏。
      // 宁可启动直接失败，也不要让地址与端口不一致。
      strictPort: true,
      open: true,
      host: "0.0.0.0",
      proxy: {
        "/api/v1": {
          target: backendOrigin,
          changeOrigin: true,
          ws: true,
        },
        "/ws": {
          target: backendOrigin,
          changeOrigin: true,
          ws: true,
        },
        "/uploads": {
          target: backendOrigin,
          changeOrigin: true,
        },
        "/plugins": {
          target: backendOrigin,
          changeOrigin: true,
        },
      },
      // 监听 symlinked workspace 包源码以实现 HMR
      watch: {
        ignored: [
          "!**/packages/sfu-client/src/**",
          "!**/packages/components/src/**",
          "!**/packages/desktop/src/**",
          "!**/packages/i18n/src/**",
          "!**/packages/mobile-capabilities/src/**",
          "!**/packages/api-client/src/**",
          "!**/packages/protocol/src/**",
          "!**/packages/platform/src/**",
          "!**/packages/realtime/src/**",
          "!**/packages/voice/src/**",
        ],
      },
    },
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
        "#": path.resolve(__dirname, "./types"),
      },
    },
    optimizeDeps: {
      exclude: [
        "fsevents",
        "@gospeak/sfu-client",
        "@gospeak/components",
        // workspace 源码直引（不预打包），保证 define 注入的条件编译常量生效且支持 HMR
        "@gospeak/desktop",
        "@gospeak/i18n",
        "@gospeak/mobile-capabilities",
        "@gospeak/api-client",
        "@gospeak/protocol",
        "@gospeak/platform",
        "@gospeak/realtime",
        "@gospeak/voice",
      ],
      rolldownOptions: {
        define: {
          global: "globalThis",
        },
        treeshake: true,
      },
    },
    esbuild: {
      // 只丢调试噪声。console.warn / error 是 clientLog 的采集入口，
      // 全量 drop 会让产线一条 app 日志都收不到（依赖库的告警反而还在）。
      drop: isProduction ? ["debugger"] : [],
      pure: isProduction
        ? ["console.log", "console.debug", "console.info"]
        : [],
      legalComments: "inline",
    },
    html: {
      minify: isProduction
        ? {
            collapseBooleanAttributes: true,
            decodeEntities: true,
            minifyCSS: true,
            minifyJS: true,
            processConditionalComments: true,
            removeEmptyAttributes: true,
            removeRedundantAttributes: true,
            trimCustomFragments: true,
            useShortDoctype: true,
            removeComments: true,
            preserveLineBreaks: false,
            collapseWhitespace: true,
          }
        : false,
    },
    build: {
      // 各目标产物必须平级：Vite 每次构建会清空 outDir，若共用 dist，
      // web / desktop 构建会互相覆盖。desktop 产物由 mygo.config.ts 同步到 webui/dist。
      outDir:
        gospeakTarget === "desktop"
          ? "dist-desktop"
          : gospeakTarget === "mobile"
            ? isIos
              ? "dist-mobile-ios"
              : "dist-mobile-android"
            : "dist",
      target: "es2022",
      cssMinify: isProduction ? "lightningcss" : false,
      minify: isProduction ? "esbuild" : false,
      sourcemap: isProduction ? false : "inline",
      cssCodeSplit: true,
      reportCompressedSize: false,
      chunkSizeWarningLimit: 500, // 提高警告阈值 500 KB
      rollupOptions: {
        output: {
          manualChunks: (id: string) => {
            // 数组映射分包
            const chunkGroups = {
              vendor: ["/react/", "/react-dom/"],
              router: ["@tanstack/react-router"],
              ui: ["@radix-ui/", "clsx", "sonner", "lucide-react"],
            };

            // 包
            if (id.includes("node_modules")) {
              for (const [chunkName, dependencies] of Object.entries(chunkGroups)) {
                if (dependencies.some((dep) => id.includes(dep))) {
                  return chunkName;
                }
              }
            }

            // 对于不匹配任何条件的模块，返回 undefined 让 Rolldown 自动处理
            return undefined;
          },
          // 优化文件名
          assetFileNames: (assetInfo: { names?: string[] }) => {
            const name = assetInfo.names?.[0] ?? "";
            if (name.endsWith(".css")) {
              return "assets/[name].[hash].css";
            }
            return "assets/[name].[hash].[ext]";
          },
          chunkFileNames: "chunks/[name].[hash].js",
          entryFileNames: "entries/[name].[hash].js",
        },
        input: {
          index: "index.html",
        },
      },
    },
  };
});
