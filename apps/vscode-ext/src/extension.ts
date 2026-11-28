import * as vscode from "vscode";
import * as fs from "node:fs";
import * as path from "node:path";

/**
 * 医学智能体工作台 · VS Code 扩展宿主。
 *
 * 职责只有三件事：
 * 1. 把 webview 前端（../desktop 构建出的 dist-vscode）装进编辑器区面板；
 * 2. 代理大模型请求：webview 无 CORS 豁免、也无 vite 代理，fetch 一律
 *    转到这里（Node fetch，无同源限制），流式响应按分片回传；
 * 3. 用 globalState 持久化前端配置（webview 的 localStorage 不跨会话）。
 */

interface LlmRequestMsg {
  type: "llm";
  id: number;
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string | null;
}
interface LlmAbortMsg {
  type: "llm-abort";
  id: number;
}
interface StorageGetMsg {
  type: "storage-get";
  id: number;
  keys: string[];
}
interface StorageSetMsg {
  type: "storage-set";
  key: string;
  value: string | null;
}
type WebviewMessage = LlmRequestMsg | LlmAbortMsg | StorageGetMsg | StorageSetMsg;

/** 相对地址 → 真实端点：/llm/* 是浏览器演示遗留的代理前缀，这里还原成源站。 */
function resolveUrl(url: string): string {
  if (url.startsWith("/llm")) return "https://open.bigmodel.cn" + url.slice(4);
  if (/^https?:\/\//i.test(url)) return url;
  throw new Error(`UNSUPPORTED_URL: ${url}`);
}

function buildHtml(webview: vscode.Webview, webRoot: vscode.Uri): string {
  const indexPath = path.join(webRoot.fsPath, "index.html");
  let html = fs.readFileSync(indexPath, "utf8");
  const nonce = `${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
  const toWebUri = (rel: string) =>
    webview.asWebviewUri(vscode.Uri.joinPath(webRoot, rel.replace(/^\.?\//, ""))).toString();

  // vite 以 base './' 产出，资源引用改写为 webview 安全 URI。
  html = html.replace(/(src|href)="([^"]+)"/g, (all, attr: string, val: string) => {
    if (/^(https?:|data:|#|vscode-)/i.test(val)) return all;
    return `${attr}="${toWebUri(val)}"`;
  });

  const assetBase = toWebUri("").replace(/\/+$/, "");
  const csp = [
    "default-src 'none'",
    `img-src ${webview.cspSource} https: data: blob:`,
    `script-src 'nonce-${nonce}' ${webview.cspSource}`,
    `style-src ${webview.cspSource} 'unsafe-inline'`,
    `font-src ${webview.cspSource} data:`,
    `connect-src ${webview.cspSource}`,
    `worker-src ${webview.cspSource} blob:`,
  ].join("; ");
  const bootstrap =
    `<meta http-equiv="Content-Security-Policy" content="${csp}">` +
    `<script nonce="${nonce}">window.__MEDAGENT_ASSET_BASE__=${JSON.stringify(assetBase + "/")};</script>`;
  html = html.replace(/<head([^>]*)>/i, `<head$1>${bootstrap}`);
  return html;
}

function wireMessages(webview: vscode.Webview, context: vscode.ExtensionContext): void {
  const controllers = new Map<number, AbortController>();

  webview.onDidReceiveMessage(async (raw: WebviewMessage) => {
    const m = raw;
    if (m.type === "llm") {
      const ac = new AbortController();
      controllers.set(m.id, ac);
      try {
        const res = await fetch(resolveUrl(m.url), {
          method: m.method,
          headers: m.headers,
          body: m.body ?? undefined,
          signal: ac.signal,
        });
        void webview.postMessage({ type: "llm-meta", id: m.id, status: res.status, ok: res.ok });
        if (res.body) {
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            const text = decoder.decode(value, { stream: true });
            if (text) void webview.postMessage({ type: "llm-chunk", id: m.id, text });
          }
          const tail = decoder.decode();
          if (tail) void webview.postMessage({ type: "llm-chunk", id: m.id, text: tail });
        }
        void webview.postMessage({ type: "llm-end", id: m.id });
      } catch (e) {
        void webview.postMessage({
          type: "llm-fail",
          id: m.id,
          message: e instanceof Error ? e.message : String(e),
        });
      } finally {
        controllers.delete(m.id);
      }
    } else if (m.type === "llm-abort") {
      controllers.get(m.id)?.abort();
    } else if (m.type === "storage-get") {
      const values: Record<string, string> = {};
      for (const k of m.keys ?? []) {
        const v = context.globalState.get<string>(k);
        if (typeof v === "string") values[k] = v;
      }
      void webview.postMessage({ type: "storage-data", id: m.id, values });
    } else if (m.type === "storage-set") {
      await context.globalState.update(m.key, m.value ?? undefined);
    }
  });
}

export function activate(context: vscode.ExtensionContext): void {
  let panel: vscode.WebviewPanel | null = null;

  const open = () => {
    if (panel) {
      panel.reveal();
      return;
    }
    const webRoot = vscode.Uri.joinPath(context.extensionUri, "web");
    panel = vscode.window.createWebviewPanel(
      "medagent.workbench",
      "医学智能体工作台",
      vscode.ViewColumn.One,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [webRoot],
      },
    );
    panel.webview.html = buildHtml(panel.webview, webRoot);
    wireMessages(panel.webview, context);
    panel.onDidDispose(() => {
      panel = null;
    });
  };

  context.subscriptions.push(vscode.commands.registerCommand("medagent.open", open));

  // 启动 VS Code 即进入工作台：对使用者而言“打开这个软件就是打开工作台”。
  open();
}

export function deactivate(): void {
  // 面板随订阅生命周期由 VS Code 回收，无需额外清理。
}
