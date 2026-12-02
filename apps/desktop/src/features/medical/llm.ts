/**
 * 医学智能体的大模型接入层。
 *
 * 面向 OpenAI 兼容的 /chat/completions 接口（智谱 GLM、DeepSeek、Moonshot、
 * 本地 Ollama/LM Studio 等均可），配置保存在 localStorage；未配置时上层
 * 功能回退到演示脚本（见 WorkflowPage/ImagingPage 的 fallback 分支）。
 * 密钥只留在本机，不经过任何第三方服务。
 * VS Code webview 模式下请求经扩展宿主转发（见 ./vscode.ts），无 CORS 限制。
 */

import { IN_VSCODE, llmFetch, mirrorToHost, seedFromHost } from "./vscode";

export interface LlmConfig {
  /** 接口根地址，如 https://open.bigmodel.cn/api/paas/v4 。 */
  baseUrl: string;
  apiKey: string;
  /** 主模型：医学诊断 / 影像分析（如服务器上的 medgemma）。 */
  model: string;
  /** 总结模型：报告整理 / 流水线收尾（如 qwen2.5），缺省回落主模型。 */
  summaryModel?: string;
}

const CFG_KEY = "ai4s.medical.llm";
const RUNS_KEY = "ai4s.medical.runs";

/** 常用预设：下拉快捷选择，仍可自由编辑。 */
export interface LlmPreset {
  label: string;
  baseUrl: string;
  model: string;
  summaryModel?: string;
  /** true = 该服务无需 API Key（Ollama），选中时自动填占位密钥。 */
  noKey?: boolean;
}

export const LLM_PRESETS: LlmPreset[] = [
  { label: "实验室服务器 Ollama", baseUrl: "http://10.14.6.11:11434/v1", model: "medgemma", summaryModel: "qwen2.5-med", noKey: true },
  { label: "服务器模型·SSH隧道", baseUrl: "http://localhost:11434/v1", model: "medgemma", summaryModel: "qwen2.5-med", noKey: true },
  { label: "智谱 GLM Coding Plan", baseUrl: "https://open.bigmodel.cn/api/anthropic", model: "GLM-5.3-Flash" },
  { label: "智谱 GLM", baseUrl: "https://open.bigmodel.cn/api/paas/v4", model: "glm-4.7" },
  { label: "DeepSeek", baseUrl: "https://api.deepseek.com/v1", model: "deepseek-chat" },
  { label: "Moonshot", baseUrl: "https://api.moonshot.cn/v1", model: "moonshot-v1-8k" },
  { label: "本地 Ollama", baseUrl: "http://localhost:11434/v1", model: "qwen2.5:7b", noKey: true },
];

export function getLlmConfig(): LlmConfig | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(CFG_KEY);
    if (!raw) return null;
    const cfg = JSON.parse(raw) as LlmConfig;
    if (!cfg.baseUrl || !cfg.apiKey || !cfg.model) return null;
    return cfg;
  } catch {
    return null;
  }
}

export function saveLlmConfig(cfg: LlmConfig): void {
  const raw = JSON.stringify(cfg);
  window.localStorage.setItem(CFG_KEY, raw);
  mirrorToHost(CFG_KEY, raw);
  emitChange();
}

export function clearLlmConfig(): void {
  window.localStorage.removeItem(CFG_KEY);
  mirrorToHost(CFG_KEY, null);
  emitChange();
}

/** 智能体运行计数（工作台总览的统计卡），每次流水线/会诊调用 +1。 */
export function bumpAgentRuns(): number {
  const n = Number(window.localStorage.getItem(RUNS_KEY) ?? "0") + 1;
  window.localStorage.setItem(RUNS_KEY, String(n));
  mirrorToHost(RUNS_KEY, String(n));
  return n;
}

export function getAgentRuns(): number {
  return Number(window.localStorage.getItem(RUNS_KEY) ?? "0");
}

/** VS Code 模式启动时从扩展宿主回灌配置与计数（浏览器模式为空操作）。 */
export async function seedLlmState(): Promise<void> {
  await seedFromHost([CFG_KEY, RUNS_KEY]);
  // VS Code 扩展首次运行且无任何配置：默认接入实验室服务器医学模型，
  // 让工作台开箱即用（Ollama 不校验密钥，占位即可；用户可随时改配）。
  if (IN_VSCODE && !getLlmConfig()) {
    const p = LLM_PRESETS[0];
    saveLlmConfig({ baseUrl: p.baseUrl, apiKey: "ollama", model: p.model, summaryModel: p.summaryModel });
  }
}

/** 订阅配置变化（配置弹窗保存后各页面即时刷新引擎状态）。 */
type Listener = (cfg: LlmConfig | null) => void;
const listeners = new Set<Listener>();
export function onLlmConfigChange(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function emitChange(): void {
  const cfg = getLlmConfig();
  listeners.forEach((fn) => fn(cfg));
}

/** Anthropic Messages 协议（智谱 Coding Plan、Claude 兼容端点）。 */
function isAnthropic(baseUrl: string): boolean {
  return /\/anthropic(\/|$)/.test(baseUrl.replace(/\/+$/, ""));
}

function anthropicUrl(baseUrl: string): string {
  const root = baseUrl.replace(/\/+$/, "");
  return /\/v1\/messages$/.test(root) ? root : `${root}/v1/messages`;
}

/** OpenAI 消息 → Anthropic 格式：system 抽出，图像 dataURL 转 base64 块。 */
function toAnthropicPayload(
  model: string,
  messages: ChatMessage[],
  opts: ChatOptions,
  stream: boolean,
): Record<string, unknown> {
  const system: string[] = [];
  const rest: { role: "user" | "assistant"; content: unknown }[] = [];
  for (const m of messages) {
    if (m.role === "system") {
      system.push(typeof m.content === "string" ? m.content : m.content.filter((p) => p.type === "text").map((p) => p.text).join("\n"));
      continue;
    }
    if (typeof m.content === "string") {
      rest.push({ role: m.role, content: m.content });
      continue;
    }
    const blocks: Record<string, unknown>[] = [];
    for (const part of m.content) {
      if (part.type === "text") {
        blocks.push({ type: "text", text: part.text });
      } else {
        const m2 = part.image_url.url.match(/^data:([^;]+);base64,(.*)$/);
        if (!m2) continue;
        blocks.push({ type: "image", source: { type: "base64", media_type: m2[1], data: m2[2] } });
      }
    }
    rest.push({ role: m.role, content: blocks });
  }
  const payload: Record<string, unknown> = {
    model,
    max_tokens: opts.maxTokens ?? 2048,
    messages: rest,
    stream,
  };
  if (system.length) payload.system = system.join("\n\n");
  return payload;
}

function anthropicHeaders(apiKey: string): Record<string, string> {
  return {
    "Content-Type": "application/json",
    "x-api-key": apiKey,
    "anthropic-version": "2023-06-01",
  };
}

/** Anthropic 非流式响应：拼接 text 块（跳过 thinking）。 */
function anthropicText(data: unknown): string {
  const content = (data as { content?: { type: string; text?: string }[] })?.content ?? [];
  return content.filter((b) => b.type === "text").map((b) => b.text ?? "").join("");
}

function endpoint(baseUrl: string): string {
  const root = baseUrl.replace(/\/+$/, "");
  return /\/chat\/completions$/.test(root) ? root : `${root}/chat/completions`;
}

/** OpenAI 兼容消息内容：纯文本或多模态部件（文本 + 图像 dataURL）。 */
export type ContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string | ContentPart[];
}

interface ChatOptions {
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  /** 覆盖调用模型：传 "summary" 用总结模型，否则按显式模型名。 */
  use?: "summary" | string;
}

/** 本次实际使用的模型名（总结用途回落 summaryModel → 主模型）。 */
function pickModel(cfg: LlmConfig, opts: ChatOptions): string {
  if (opts.use === "summary") return cfg.summaryModel || cfg.model;
  return cfg.model;
}

/** 非流式补全：一次性返回全文。 */
export async function chat(messages: ChatMessage[], opts: ChatOptions = {}): Promise<string> {
  const cfg = getLlmConfig();
  if (!cfg) throw new Error("LLM_NOT_CONFIGURED");
  const anth = isAnthropic(cfg.baseUrl);
  const useModel = pickModel(cfg, opts);
  const res = await llmFetch(anth ? anthropicUrl(cfg.baseUrl) : endpoint(cfg.baseUrl), {
    method: "POST",
    headers: anth
      ? anthropicHeaders(cfg.apiKey)
      : { "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
    body: anth
      ? JSON.stringify(toAnthropicPayload(useModel, messages, opts, false))
      : JSON.stringify({
          model: useModel,
          messages,
          temperature: opts.temperature ?? 0.3,
          max_tokens: opts.maxTokens ?? 2048,
          stream: false,
        }),
    signal: opts.signal,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status}${text ? `: ${text.slice(0, 300)}` : ""}`);
  }
  const data = await res.json();
  const content: string = anth
    ? anthropicText(data)
    : (data?.choices?.[0]?.message?.content ?? "");
  if (!content) throw new Error("EMPTY_RESPONSE");
  return content;
}

/** 流式补全：逐 token 回调 onDelta，返回拼合全文（会诊对话用）。 */
export async function chatStream(
  messages: ChatMessage[],
  onDelta: (delta: string) => void,
  opts: ChatOptions = {},
): Promise<string> {
  const cfg = getLlmConfig();
  if (!cfg) throw new Error("LLM_NOT_CONFIGURED");
  const anth = isAnthropic(cfg.baseUrl);
  const useModel = pickModel(cfg, opts);
  const res = await llmFetch(anth ? anthropicUrl(cfg.baseUrl) : endpoint(cfg.baseUrl), {
    method: "POST",
    headers: anth
      ? anthropicHeaders(cfg.apiKey)
      : { "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
    body: anth
      ? JSON.stringify(toAnthropicPayload(useModel, messages, opts, true))
      : JSON.stringify({
          model: useModel,
          messages,
          temperature: opts.temperature ?? 0.3,
          max_tokens: opts.maxTokens ?? 2048,
          stream: true,
        }),
    signal: opts.signal,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status}${text ? `: ${text.slice(0, 300)}` : ""}`);
  }
  if (!res.body) throw new Error("NO_STREAM_BODY");
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let full = "";
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const s = line.trim();
      if (!s.startsWith("data:")) continue;
      const payload = s.slice(5).trim();
      if (payload === "[DONE]") continue;
      try {
        const json = JSON.parse(payload);
        const delta: string = anth
          ? (json?.delta?.text ?? "") // content_block_delta（跳过 thinking）
          : (json?.choices?.[0]?.delta?.content ?? "");
        if (delta) {
          full += delta;
          onDelta(delta);
        }
      } catch {
        // SSE 半包属正常情况，留在 buffer 里的残余下一轮拼接。
      }
    }
  }
  if (!full) throw new Error("EMPTY_RESPONSE");
  return full;
}

/** 从模型回复中提取第一个 JSON 对象（允许 ```json 包裹与前后解释文字）。 */
export function extractJson<T>(text: string): T {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidates = [fenced?.[1], text];
  for (const c of candidates) {
    if (!c) continue;
    const start = c.indexOf("{");
    const end = c.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(c.slice(start, end + 1)) as T;
      } catch {
        // 尝试下一个候选。
      }
    }
  }
  throw new Error("JSON_PARSE_FAILED");
}

/** 连接测试：发一条最小请求，返回模型回声或错误信息。 */
export async function testConnection(): Promise<{ ok: boolean; detail: string }> {
  try {
    const reply = await chat(
      [
        { role: "system", content: "You are a connectivity probe. Reply with the single word: OK." },
        { role: "user", content: "ping" },
      ],
      { maxTokens: 8, temperature: 0 },
    );
    return { ok: true, detail: reply.trim().slice(0, 40) || "OK" };
  } catch (e) {
    return { ok: false, detail: e instanceof Error ? e.message : String(e) };
  }
}
