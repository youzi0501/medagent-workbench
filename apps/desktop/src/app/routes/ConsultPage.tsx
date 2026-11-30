import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Bot, Eraser, ImagePlus, Send, Stethoscope, User, X } from "lucide-react";
import { cn } from "@/lib/cn";
import css from "@/features/medical/Medical.module.css";
import { LlmSettingsDialog, LlmStatusBadge } from "@/features/medical/LlmSettingsDialog";
import { bumpAgentRuns, chatStream, getLlmConfig, onLlmConfigChange, type ChatMessage, type ContentPart, type LlmConfig } from "@/features/medical/llm";
import { MEDICAL_AGENTS } from "@/features/medical/data";

interface Turn {
  role: "user" | "assistant";
  text: string;
  /** 用户随消息附带的图像（dataURL），交由医学模型视觉通道分析。 */
  image?: string;
}

/**
 * 智能体会诊：选择任一医学智能体直接对话。
 *
 * 每个智能体携带各自的系统提示词（角色、约束、禁止事项）与多轮上下文；
 * 已配置大模型时流式输出真实回复，未配置时提示先去工作台配置。
 */
export function ConsultPage() {
  const { t } = useTranslation("pages");
  const [agentId, setAgentId] = useState(MEDICAL_AGENTS[1].id);
  const agent = MEDICAL_AGENTS.find((a) => a.id === agentId) ?? MEDICAL_AGENTS[1];
  const [cfg, setCfg] = useState<LlmConfig | null>(getLlmConfig());
  const [settingsOpen, setSettingsOpen] = useState(false);
  /** 每个智能体独立的会话历史（id → 轮次）。 */
  const [history, setHistory] = useState<Record<string, Turn[]>>({});
  const [input, setInput] = useState("");
  /** 待随下一条消息发送的图像（dataURL）。 */
  const [attach, setAttach] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [streaming, setStreaming] = useState(false);
  const [streamText, setStreamText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => onLlmConfigChange(setCfg), []);
  const turns = history[agentId] ?? [];

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [turns.length, streamText]);

  // 切换智能体时丢弃未完成的流。
  useEffect(() => () => abortRef.current?.abort(), []);

  const suggestions = [
    t("medical.consult.s1"),
    t("medical.consult.s2"),
    t("medical.consult.s3"),
  ];

  /** 选图/贴图 → dataURL，挂在下一条消息上交给模型视觉通道。 */
  const readImage = (file: File | undefined | null) => {
    if (!file || !file.type.startsWith("image/")) return;
    const fr = new FileReader();
    fr.onload = () => setAttach(String(fr.result));
    fr.readAsDataURL(file);
  };

  const send = async (text: string) => {
    const q = text.trim();
    if (!q || streaming) return;
    if (!cfg) {
      setSettingsOpen(true);
      return;
    }
    setError(null);
    setInput("");
    const img = attach;
    setAttach(null);
    const userTurn: Turn = { role: "user", text: q, image: img ?? undefined };
    setHistory((h) => ({ ...h, [agentId]: [...(h[agentId] ?? []), userTurn] }));
    setStreaming(true);
    setStreamText("");
    bumpAgentRuns();
    // 历史轮次按原样回放：带图的用户轮转回多模态部件，文本轮保持字符串。
    const asContent = (t2: Turn): string | ContentPart[] =>
      t2.image
        ? [
            { type: "text", text: t2.text },
            { type: "image_url", image_url: { url: t2.image } },
          ]
        : t2.text;
    const messages: ChatMessage[] = [
      {
        role: "system",
        content:
          agent.prompt +
          " 你处于医生工作台的会诊对话模式：回答保持专业、结构化、简明；" +
          "始终使用规范医学术语并给出依据；结尾提醒内容仅供医生参考。用中文回答。",
      },
      ...turns.map((t2) => ({ role: t2.role, content: asContent(t2) }) as ChatMessage),
      { role: "user", content: asContent(userTurn) },
    ];
    abortRef.current = new AbortController();
    try {
      const full = await chatStream(
        messages,
        (d) => setStreamText((s) => s + d),
        { signal: abortRef.current.signal, temperature: 0.4 },
      );
      setHistory((h) => ({ ...h, [agentId]: [...(h[agentId] ?? []), { role: "assistant", text: full }] }));
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") {
        // 用户中断：保留已生成部分。
        setStreamText((s) => {
          if (s) setHistory((h) => ({ ...h, [agentId]: [...(h[agentId] ?? []), { role: "assistant", text: s }] }));
          return "";
        });
      } else {
        setError(e instanceof Error ? e.message : String(e));
      }
    } finally {
      setStreaming(false);
      setStreamText("");
      abortRef.current = null;
    }
  };

  return (
    <div className="h-full overflow-hidden">
      <div className="mx-auto flex h-full max-w-[1200px] gap-4 px-6 py-6">
        {/* 左：智能体选择 */}
        <aside className="flex w-[228px] shrink-0 flex-col gap-3">
          <header>
            <h1 className="font-serif text-xl leading-tight text-text">{t("medical.consult.title")}</h1>
            <p className="mt-0.5 text-xs text-muted">{t("medical.consult.subtitle")}</p>
          </header>
          <div className="flex flex-col gap-2 overflow-y-auto">
            {MEDICAL_AGENTS.map((a) => {
              const Icon = a.role === "diagnosis" ? Stethoscope : Bot;
              return (
                <button
                  key={a.id}
                  className={cn(css.agentPick, a.id === agentId && css.agentPickActive)}
                  style={{ "--agent-color": a.color } as React.CSSProperties}
                  onClick={() => {
                    abortRef.current?.abort();
                    setAgentId(a.id);
                  }}
                >
                  <span className={css.agentAvatar}>
                    <Icon size={15} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold text-text">{a.name}</span>
                    <span className="block truncate text-[10.5px] text-muted">
                      {/* 显示实际承担该角色的模型：诊断链路主模型，报告/质控走总结模型。 */}
                      {a.role === "report" || a.role === "review"
                        ? cfg?.summaryModel || cfg?.model || a.model
                        : cfg?.model || a.model}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          <LlmStatusBadge onOpen={() => setSettingsOpen(true)} />
        </aside>

        {/* 右：对话区 */}
        <section className={cn(css.medCard, "flex min-w-0 flex-1 flex-col p-0")}>
          <div className="flex items-center gap-2 border-b border-border px-4 py-2.5">
            <span className="h-2 w-2 rounded-full" style={{ background: agent.color }} />
            <span className="text-[13px] font-semibold text-text">{agent.name}</span>
            <span className="truncate text-[11px] text-muted">— {agent.summary}</span>
            <button
              className="ml-auto inline-flex items-center gap-1 text-[11px] text-muted hover:text-text"
              onClick={() => {
                abortRef.current?.abort();
                setHistory((h) => ({ ...h, [agentId]: [] }));
                setError(null);
              }}
            >
              <Eraser size={12} />
              {t("medical.consult.clear")}
            </button>
          </div>

          <div ref={scrollRef} className={css.chatScroll}>
            {turns.length === 0 && !streaming && (
              <div className="flex h-full flex-col items-center justify-center gap-3 py-10 text-center">
                <span className={css.iconTile}>
                  <Stethoscope size={18} />
                </span>
                <p className="text-xs text-muted">{t("medical.consult.empty")}</p>
                <div className="flex flex-wrap justify-center gap-2">
                  {suggestions.map((s) => (
                    <button key={s} className={css.suggestChip} onClick={() => send(s)}>
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {turns.map((turn, i) => (
              <div key={i} className={cn(css.bubbleRow, turn.role === "user" && css.bubbleRowMe)}>
                {turn.role === "assistant" ? (
                  <span className={css.agentAvatar} style={{ "--agent-color": agent.color } as React.CSSProperties}>
                    <Bot size={14} />
                  </span>
                ) : (
                  <span className={cn(css.agentAvatar, "bg-slate-400")} style={{ "--agent-color": "#94a3b8" } as React.CSSProperties}>
                    <User size={14} />
                  </span>
                )}
                <div className={cn(css.bubbleSide, turn.role === "user" && "items-end")}>
                  <span className={css.bubbleName}>
                    {/* eslint-disable-next-line i18next/no-literal-string -- 智能体中文名截取 */}
                    {turn.role === "assistant" ? agent.name.replace("智能体", "") : t("medical.consult.me")}
                  </span>
                  <div className={cn(css.bubble, turn.role === "assistant" ? css.bubbleAgent : css.bubbleMe)}>
                    {turn.image && (
                      // eslint-disable-next-line i18next/no-literal-string -- 图片无障碍描述随图内容
                      <img src={turn.image} alt="用户附图" className="mb-1.5 max-h-48 rounded-md border border-border" />
                    )}
                    {turn.text}
                  </div>
                </div>
              </div>
            ))}
            {streaming && (
              <div className={css.bubbleRow}>
                <span className={css.agentAvatar} style={{ "--agent-color": agent.color } as React.CSSProperties}>
                  <Bot size={14} />
                </span>
                <div className={css.bubbleSide}>
                  <span className={css.bubbleName}>
                    {/* eslint-disable-next-line i18next/no-literal-string -- 智能体中文名截取 */}
                    {agent.name.replace("智能体", "")}
                  </span>
                  <div className={cn(css.bubble, css.bubbleAgent)}>
                    {streamText || (
                      <span className={css.typingDots}>
                        <i />
                        <i />
                        <i />
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}
            {error && (
              // eslint-disable-next-line i18next/no-literal-string -- 中文冒号连接符
              <p className="text-center text-xs text-rose-600">{t("medical.consult.errFailed")}：{error}</p>
            )}
          </div>

          <div className="border-t border-border p-3">
            {attach && (
              <div className="mb-2 flex items-center gap-2 rounded-lg border border-border bg-surface-2 px-2 py-1.5">
                {/* eslint-disable-next-line i18next/no-literal-string -- 附图缩略图的替代文本 */}
                <img src={attach} alt="待发送附图" className="h-10 w-10 rounded object-cover" />
                {/* eslint-disable-next-line i18next/no-literal-string -- 功能提示 */}
                <span className="flex-1 text-[11px] text-muted">已附加图像，发送后将由医学模型视觉分析</span>
                <button
                  className="text-muted hover:text-text"
                  onClick={() => setAttach(null)}
                  // eslint-disable-next-line i18next/no-literal-string -- aria 标签
                  aria-label="移除附图"
                >
                  <X size={13} />
                </button>
              </div>
            )}
            <div className="flex items-end gap-2">
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  readImage(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              <button
                className="inline-flex h-[44px] w-9 shrink-0 items-center justify-center rounded-lg border border-border text-muted hover:border-accent hover:text-accent"
                onClick={() => fileRef.current?.click()}
                // eslint-disable-next-line i18next/no-literal-string -- 操作提示
                aria-label="附加图像"
                title="附加图像（也可直接 Ctrl+V 粘贴）"
              >
                <ImagePlus size={15} />
              </button>
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onPaste={(e) => {
                  const f = Array.from(e.clipboardData.files).find((x) => x.type.startsWith("image/"));
                  if (f) {
                    e.preventDefault();
                    readImage(f);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void send(input);
                  }
                }}
                rows={2}
                placeholder={t("medical.consult.inputPlaceholder")}
                className="max-h-32 min-h-[44px] flex-1 resize-y rounded-lg border border-border bg-surface px-3 py-2 text-[13px] text-text outline-none focus:border-accent"
              />
              <button
                onClick={() => (streaming ? abortRef.current?.abort() : void send(input))}
                disabled={!input.trim() && !streaming}
                className={cn(css.btnPrimary, "h-[44px] px-4 disabled:opacity-40")}
              >
                <Send size={14} />
                {streaming ? t("medical.consult.stop") : t("medical.consult.send")}
              </button>
            </div>
            <p className="mt-2 text-[10.5px] text-muted">{t("medical.consult.disclaimer")}</p>
          </div>
        </section>
      </div>
      <LlmSettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}
