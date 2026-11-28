import "./lib/polyfills";
import React from "react";
import ReactDOM from "react-dom/client";
import { RouterProvider } from "react-router-dom";
import "./i18n";
import { LocaleProvider } from "./app/providers/LocaleProvider";
import { ThemeProvider } from "./app/providers/ThemeProvider";
import { ZoomProvider } from "./app/providers/ZoomProvider";
import { router } from "./app/router";
import { logDebug } from "./lib/tauri";
import { consumeUrlToken, installGatewayAuthGuard } from "./lib/webMode";
import { seedLlmState } from "./features/medical/llm";
import "./index.css";

// Web client: adopt a token from the opened link (so a copied URL just works),
// then catch gateway 401s (rotated/revoked token) → re-auth. Both before any
// OpenCodeClient binds fetch or the app reads the stored token.
consumeUrlToken();
installGatewayAuthGuard();

// VS Code 模式：先从扩展宿主回灌大模型配置（webview 的 localStorage
// 不跨会话），再挂载界面；浏览器模式此调用直接返回。不用顶层 await
// （esbuild 构建目标不支持），改走异步启动。
void (async () => {
  await seedLlmState();

  // Errors nothing caught go to debug.log too: a callback that throws can leave
  // a view stuck with no other trace (the console is not kept).
  const describe = (e: unknown) => (e instanceof Error ? (e.stack ?? `${e.name}: ${e.message}`) : String(e));
  window.addEventListener("error", (e) => void logDebug(`uncaught ${describe(e.error ?? e.message)}`));
  window.addEventListener("unhandledrejection", (e) => void logDebug(`unhandled rejection ${describe(e.reason)}`));

  ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
      <LocaleProvider>
        <ThemeProvider>
          <ZoomProvider>
            <RouterProvider router={router} />
          </ZoomProvider>
        </ThemeProvider>
      </LocaleProvider>
    </React.StrictMode>,
  );
})();
