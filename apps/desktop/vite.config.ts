/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import pkg from "./package.json";

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  // 大模型接口的浏览器侧 CORS 代理：浏览器同源请求 /llm/*，由开发服务器
  // 转发到 open.bigmodel.cn（Tauri 桌面端与 VS Code 扩展无 CORS 限制，不走此代理）。
  server: {
    proxy: {
      "/llm": {
        target: "https://open.bigmodel.cn",
        changeOrigin: true,
        secure: true,
        rewrite: (path: string) => path.replace(/^\/llm/, ""),
      },
    },
  },
  // vscode 模式：产物给扩展 webview 加载，相对基址 + 独立输出目录。
  ...(mode === "vscode" ? { base: "./", build: { outDir: "dist-vscode", emptyOutDir: true } } : {}),
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  resolve: {
    alias: {
      "@": r("./src"),
      "@ai4s/shared": r("../../packages/shared/src/index.ts"),
      "@ai4s/sdk/mock-server": r("../../packages/sdk/src/mockServer.ts"),
      // Every ACP entry must precede the bare "@ai4s/sdk" prefix, which would
      // otherwise swallow them. `acp/stdio` (spawns an agent) and
      // `acp/serve-stdio` (IS the agent an editor spawns) are node-only;
      // nothing in the webview bundle may import either.
      "@ai4s/sdk/acp/serve-stdio": r("../../packages/sdk/src/acp/serve-stdio.ts"),
      "@ai4s/sdk/acp/stdio": r("../../packages/sdk/src/acp/stdio.ts"),
      "@ai4s/sdk/acp": r("../../packages/sdk/src/acp/index.ts"),
      "@ai4s/sdk": r("../../packages/sdk/src/index.ts"),
    },
  },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    css: false,
    // `--expose-gc` so a test can prove a retained string was actually released
    // rather than asserting the shape of the code that releases it. Only the
    // computer-use serve channel needs it today; it costs nothing elsewhere.
    execArgv: ["--expose-gc"],
  },
}));
