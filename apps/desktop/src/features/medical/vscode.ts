/**
 * VS Code webview 桥：工作台以 VS Code 扩展运行时，前端跑在 webview 里。
 *
 * 浏览器没有 CORS 豁免、webview 里也没有 vite 代理，因此所有大模型请求
 * 改经扩展宿主进程（Node，无 CORS 限制）转发；本文件把宿主的分片回传
 * 重组成标准 Response，llm.ts 的 SSE/JSON 解析零改动。
 * 配置与计数通过宿主 globalState 持久化（webview 的 localStorage 不可靠），
 * 启动时先回灌 localStorage，之后读写仍走原路径并镜像给宿主。
 */

interface VscodeApi {
  postMessage(msg: unknown): void;
}

declare const acquireVsCodeApi: undefined | (() => VscodeApi);

function host(): VscodeApi | null {
  try {
    return typeof acquireVsCodeApi === "function" ? acquireVsCodeApi() : null;
  } catch {
    return null;
  }
}

const api = host();
/** 当前是否运行在 VS Code webview 中。 */
export const IN_VSCODE = api !== null;

let seq = 0;

interface Pending {
  onMeta: (status: number) => void;
  onChunk: (text: string) => void;
  onEnd: () => void;
  onFail: (err: Error) => void;
}

const pending = new Map<number, Pending>();

interface HostMessage {
  type: "llm-meta" | "llm-chunk" | "llm-end" | "llm-fail" | "storage-data";
  id: number;
  status?: number;
  text?: string;
  message?: string;
  values?: Record<string, string>;
}

if (IN_VSCODE) {
  window.addEventListener("message", (ev: MessageEvent<HostMessage>) => {
    const m = ev.data;
    if (!m || typeof m.id !== "number") return;
    if (m.type === "storage-data") {
      fireStorageReply(m.id, m.values ?? {});
      return;
    }
    const p = pending.get(m.id);
    if (!p) return;
    if (m.type === "llm-meta") p.onMeta(m.status ?? 200);
    else if (m.type === "llm-chunk" && m.text) p.onChunk(m.text);
    else if (m.type === "llm-end") p.onEnd();
    else if (m.type === "llm-fail") p.onFail(new Error(m.message || "HOST_FETCH_FAILED"));
  });
}

/**
 * fetch 的 webview 版本：请求转发到扩展宿主，返回标准 Response。
 * 浏览器模式下原样回落全局 fetch，llm.ts 两态共用同一份解析代码。
 */
export async function llmFetch(url: string, init: RequestInit): Promise<Response> {
  if (!IN_VSCODE || !api) return fetch(url, init);

  const id = ++seq;
  const encoder = new TextEncoder();
  let ctl: ReadableStreamDefaultController<Uint8Array> | null = null;
  let closed = false;

  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      ctl = c;
    },
    cancel() {
      api?.postMessage({ type: "llm-abort", id });
      pending.delete(id);
    },
  });

  const push = (text: string) => {
    if (closed || !ctl) return;
    try {
      ctl.enqueue(encoder.encode(text));
    } catch {
      // 面板销毁后的迟到分片，丢弃即可。
    }
  };
  const finish = () => {
    if (closed) return;
    closed = true;
    try {
      ctl?.close();
    } catch {
      // 重复关闭属正常竞态。
    }
    pending.delete(id);
  };

  const metaWait = new Promise<number>((resolve, reject) => {
    pending.set(id, {
      onMeta: resolve,
      onChunk: push,
      onEnd: finish,
      onFail: (err) => {
        pending.delete(id);
        reject(err);
      },
    });
  });

  api.postMessage({
    type: "llm",
    id,
    url,
    method: init.method ?? "GET",
    headers: (init.headers as Record<string, string>) ?? {},
    body: typeof init.body === "string" ? init.body : null,
  });

  // 调用方取消（会诊页停止生成）同样通知宿主中断上游请求。
  init.signal?.addEventListener("abort", () => {
    api?.postMessage({ type: "llm-abort", id });
    finish();
  });

  const status = await metaWait;
  // 4xx/5xx 的错误正文同样经流回传（llm.ts 会读出错误详情），不提前断管。
  return new Response(stream, { status });
}

/** 把 localStorage 写操作镜像到宿主 globalState（跨会话持久化）。 */
export function mirrorToHost(key: string, value: string | null): void {
  if (!IN_VSCODE || !api) return;
  api.postMessage({ type: "storage-set", key, value });
}

const storageWaiters = new Map<number, (v: Record<string, string>) => void>();
function fireStorageReply(id: number, values: Record<string, string>): void {
  const fn = storageWaiters.get(id);
  if (fn) {
    storageWaiters.delete(id);
    fn(values);
  }
}

/** 启动时从宿主回灌配置（带超时保护，宿主未就绪不阻塞界面）。 */
export async function seedFromHost(keys: string[]): Promise<void> {
  if (!IN_VSCODE || !api) return;
  const id = ++seq;
  const timeout = new Promise<null>((res) => setTimeout(() => res(null), 2000));
  const reply = new Promise<Record<string, string> | null>((res) => {
    storageWaiters.set(id, (v) => res(v));
    timeout.then(() => {
      if (storageWaiters.delete(id)) res(null);
    });
  });
  api.postMessage({ type: "storage-get", id, keys });
  const values = await reply;
  if (!values) return;
  for (const k of keys) {
    const v = values[k];
    if (typeof v === "string") window.localStorage.setItem(k, v);
  }
}

/** public 静态资源（/ct/*.png 等）在 webview 里的可用地址。
 * 浏览器模式下按小时加版本参数，防止资源文件更新后被缓存命中旧图。 */
export function assetUrl(p: string): string {
  if (!IN_VSCODE) {
    const v = Math.floor(Date.now() / 3600_000);
    return p.includes("?") ? `${p}&v=${v}` : `${p}?v=${v}`;
  }
  const base = (window as unknown as { __MEDAGENT_ASSET_BASE__?: string }).__MEDAGENT_ASSET_BASE__;
  if (!base) return p;
  return base + p.replace(/^\/+/, "");
}
