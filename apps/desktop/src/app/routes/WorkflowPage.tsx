import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check as Check0, ChevronRight, Loader2, Play, Terminal, Workflow, Zap } from "lucide-react";
import { cn } from "@/lib/cn";
import css from "@/features/medical/Medical.module.css";
import { LlmSettingsDialog, LlmStatusBadge } from "@/features/medical/LlmSettingsDialog";
import { MEDICAL_AGENTS, CT_STUDIES, type MedicalAgent, type PipelineLogEntry } from "@/features/medical/data";
import { bumpAgentRuns, chat, getLlmConfig, onLlmConfigChange, type ChatMessage, type LlmConfig } from "@/features/medical/llm";

/** 演示模式下每个智能体环节的模拟运行时长（ms）。 */
const STEP_MS = 1600;

/** 演示脚本：与影像工作站的示例患者甲对应（未配置大模型时使用）。 */
const RUN_SCRIPT: Record<string, string[]> = {
  "agent-triage": [
    "读取申请单：头颅 CT 平扫（CT-REAL-FILM 外源胶片）",
    "核对：男，67 岁，临床诊断“突发右侧肢体无力 3 小时”，部位一致",
    "输出预检摘要，无对比剂禁忌，任务清单已下发",
  ],
  "agent-imaging": [
    "载入序列：3 层 × 5 mm，默认脑窗（WW 80 / WL 40）",
    "逐层读片：第 2 层左侧基底节区检出低密度灶 F1（12×9 mm，24 HU）",
    "第 3 层右侧侧脑室旁检出钙化点 F2（3×3 mm，142 HU）",
    "影像所见清单与标注坐标已写入工件",
  ],
  "agent-diagnosis": [
    "结合临床“突发局灶神经功能缺损”：",
    "① 腔隙性脑梗死（可能性：高）— 与突发起病、基底节区低密度相符",
    "② 血管周围间隙（可能性：低）— 建议结合 MRI DWI 鉴别",
    "循证依据：《急性缺血性脑卒中影像评估指南》已附引用",
  ],
  "agent-report": [
    "套用模板：头颅 CT 平扫（tpl-brain-plain）",
    "填充检查所见 6 处槽位，术语规范化校验通过",
    "报告草稿 R-2026-1101 已生成，进入待审核",
  ],
  "agent-review": [
    "质控：所见与诊断一一对应 ✓ 测量单位规范 ✓",
    "提示：建议补充“结合 MRI 检查”的随访间隔",
    "已推送至医生工作台，等待签发（最终决定权：医生）",
  ],
};

/** 真实模式下每个环节给下一个智能体的输入摘要（dossier）。 */
function caseDossier(previous: { agent: string; output: string }[]): string {
  const study = CT_STUDIES[0];
  const lines = [
    `患者：${study.patientName}（${study.demographic}），病历号 ${study.patientId}`,
    `检查：${study.modality} ${study.bodyPart}，${study.studyDate}，${study.sliceCount} 层 × ${study.sliceThickness} mm`,
    `临床表现：${study.clinicalHistory}`,
    "影像所见清单（影像分析智能体产出）：",
    ...study.findings.map((f) => `- ${f.id} ${f.finding}（${f.size}，${f.hu} HU，第 ${f.slice + 1} 层，置信度 ${f.confidence === "high" ? "高" : f.confidence === "medium" ? "中" : "低"}）`),
  ];
  if (previous.length) {
    lines.push("", "前序智能体输出：");
    for (const p of previous) lines.push(`【${p.agent}】${p.output}`);
  }
  lines.push("", "请严格按本环节职责输出：条目式，每行一条，不超过 6 条，不重复前序内容。");
  return lines.join("\n");
}

/**
 * 智能体编排：辅助诊断流水线的总览与试运行。
 *
 * 已配置大模型时按环节真实调用（各智能体的系统提示词 + 工件在环间
 * 流转），未配置时回退到演示脚本；两种模式共用同一日志面板。
 */
export function WorkflowPage() {
  const { t } = useTranslation("pages");
  const [expandedId, setExpandedId] = useState<string | null>(MEDICAL_AGENTS[1].id);
  const [prompts, setPrompts] = useState<Record<string, string>>(() =>
    Object.fromEntries(MEDICAL_AGENTS.map((a) => [a.id, a.prompt])),
  );
  const [running, setRunning] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const [logs, setLogs] = useState<PipelineLogEntry[]>([]);
  const logEndRef = useRef<HTMLDivElement | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const [cfg, setCfg] = useState<LlmConfig | null>(getLlmConfig());
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => onLlmConfigChange(setCfg), []);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [logs]);

  const now = () =>
    new Date().toLocaleTimeString("zh-CN", { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" });

  const appendLog = (agentId: string, text: string, kind: PipelineLogEntry["kind"] = "info") =>
    setLogs((ls) => [...ls, { agentId, at: now(), text, kind }]);

  /** 演示模式：脚本 + 定时节拍。 */
  const runScripted = () => {
    setRunning(true);
    setLogs([]);
    setActiveIdx(0);
    let delay = 0;
    MEDICAL_AGENTS.forEach((agent, idx) => {
      RUN_SCRIPT[agent.id].forEach((text, line) => {
        delay += STEP_MS / RUN_SCRIPT[agent.id].length;
        timers.current.push(
          setTimeout(() => {
            appendLog(agent.id, text, line === RUN_SCRIPT[agent.id].length - 1 && idx < MEDICAL_AGENTS.length - 1 ? "ok" : "info");
          }, delay),
        );
      });
      timers.current.push(setTimeout(() => setActiveIdx(idx + 1), delay));
    });
    timers.current.push(
      setTimeout(() => {
        setRunning(false);
        setActiveIdx(-1);
        appendLog("system", t("medical.workflow.doneScripted"), "ok");
      }, delay + 300),
    );
  };

  /** 真实模式：逐环节调用大模型，输出作为下一环节输入（工件流转）。 */
  const runReal = async () => {
    setRunning(true);
    setLogs([]);
    setActiveIdx(0);
    bumpAgentRuns();
    appendLog("system", `${t("medical.workflow.engineOn")} · ${cfg?.model}`, "ok");
    const previous: { agent: string; output: string }[] = [];
    try {
      for (let idx = 0; idx < MEDICAL_AGENTS.length; idx++) {
        const agent = MEDICAL_AGENTS[idx];
        const t0 = performance.now();
        appendLog(agent.id, t("medical.workflow.agentStart"));
        const messages: ChatMessage[] = [
          { role: "system", content: prompts[agent.id] || agent.prompt },
          { role: "user", content: caseDossier(previous) },
        ];
        // 报告生成与医生审核环节走总结模型（整理/质控），其余走医学主模型。
        const reply = await chat(messages, {
          temperature: 0.3,
          maxTokens: 1024,
          use: agent.role === "report" || agent.role === "review" ? "summary" : undefined,
        });
        const ms = Math.round(performance.now() - t0);
        for (const line of reply.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 8)) {
          appendLog(agent.id, line);
        }
        appendLog(agent.id, `${t("medical.workflow.agentDone")}（${ms} ms）`, "ok");
        previous.push({ agent: agent.name, output: reply });
        setActiveIdx(idx + 1);
      }
      appendLog("system", t("medical.workflow.doneReal"), "ok");
    } catch (e) {
      appendLog("system", `${t("medical.workflow.errFailed")}：${e instanceof Error ? e.message : String(e)}`, "warn");
    } finally {
      setRunning(false);
      setActiveIdx(-1);
    }
  };

  const runPipeline = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    if (cfg) void runReal();
    else runScripted();
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1200px] px-6 py-6">
        <header className="mb-4 flex items-start gap-3">
          <div className={css.iconTile}>
            <Workflow size={17} strokeWidth={1.8} />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="font-serif text-xl leading-tight text-text">{t("medical.workflow.title")}</h1>
            <p className="mt-0.5 text-sm text-muted">{t("medical.workflow.subtitle")}</p>
          </div>
          <div className="mt-1 flex shrink-0 items-center gap-2">
            <LlmStatusBadge onOpen={() => setSettingsOpen(true)} />
            <button
              onClick={runPipeline}
              disabled={running}
              className="inline-flex items-center gap-1.5 rounded-md bg-accent px-3.5 py-1.5 text-xs font-medium text-accent-fg disabled:opacity-60"
            >
              {running ? <Loader2 size={13} className="animate-spin" /> : cfg ? <Zap size={13} /> : <Play size={13} />}
              {running
                ? t("medical.workflow.running")
                : cfg
                  ? t("medical.workflow.runReal")
                  : t("medical.workflow.run")}
            </button>
          </div>
        </header>

        {/* 流水线卡片 */}
        <div className={css.pipelineRow}>
          {MEDICAL_AGENTS.map((agent, i) => (
            <AgentCard
              key={agent.id}
              agent={agent}
              prompt={prompts[agent.id]}
              active={running && activeIdx === i}
              expanded={expandedId === agent.id}
              done={running && activeIdx > i}
              onToggle={() => setExpandedId((cur) => (cur === agent.id ? null : agent.id))}
              onPrompt={(p) => setPrompts((ps) => ({ ...ps, [agent.id]: p }))}
            />
          ))}
        </div>

        {/* 运行日志 */}
        <section className={css.medCard}>
          <div className={css.medCardTitle}>
            <Terminal size={14} className="text-accent" />
            {t("medical.workflow.logs")}
          </div>
          <div className="max-h-[320px] min-h-[120px] overflow-y-auto rounded-md bg-surface-2 px-3 py-2">
            {logs.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted">{t("medical.workflow.logsEmpty")}</p>
            ) : (
              logs.map((l, i) => {
                const agent = MEDICAL_AGENTS.find((a) => a.id === l.agentId);
                return (
                  <div key={i} className={css.logLine}>
                    <span className={css.logTime}>{l.at}</span>
                    <span className="shrink-0" style={{ color: agent?.color ?? "var(--muted)" }}>
                      {/* eslint-disable-next-line i18next/no-literal-string -- 智能体中文名截取 */}
                      [{agent?.name.replace("智能体", "") ?? t("medical.workflow.system")}]
                    </span>
                    <span className={l.kind === "ok" ? css.logOk : l.kind === "warn" ? css.logWarn : undefined}>
                      {l.text}
                    </span>
                  </div>
                );
              })
            )}
            <div ref={logEndRef} />
          </div>
        </section>
      </div>
      <LlmSettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}

function AgentCard({
  agent,
  prompt,
  active,
  expanded,
  done,
  onToggle,
  onPrompt,
}: {
  agent: MedicalAgent;
  prompt: string;
  active: boolean;
  expanded: boolean;
  done: boolean;
  onToggle: () => void;
  onPrompt: (p: string) => void;
}) {
  const { t } = useTranslation("pages");
  return (
    <>
      {agent.role !== "triage" && (
        <div className={css.agentArrow}>
          <ChevronRight size={16} className={cn(done && "text-emerald-600")} />
        </div>
      )}
      <div
        className={cn(css.agentCard, active && css.agentCardActive)}
        style={{ "--agent-color": agent.color } as React.CSSProperties}
      >
        <button onClick={onToggle} className="text-left">
          <div className={cn(css.agentName, "flex items-center gap-1.5")}>
            {done && <Check0 className="text-emerald-600" size={12} />}
            {agent.name}
          </div>
        </button>
        <div className={css.agentModel}>{agent.model}</div>
        <p className={css.agentSummary}>{agent.summary}</p>
        <div className={css.agentIo}>
          {agent.inputs.map((x) => (
            <span key={x} className={css.ioTag}>
              → {x}
            </span>
          ))}
          {/* eslint-disable i18next/no-literal-string -- 工件符号（输入/输出标记） */}
          {agent.outputs.map((x) => (
            <span key={x} className={css.ioTag}>
              ● {x}
            </span>
          ))}
          {/* eslint-enable i18next/no-literal-string */}
        </div>
        {expanded && (
          <div className="mt-1">
            <div className="mb-1 text-[10.5px] font-semibold text-muted">{t("medical.workflow.prompt")}</div>
            <textarea
              value={prompt}
              onChange={(e) => onPrompt(e.target.value)}
              rows={6}
              className="w-full resize-y rounded-md border border-border bg-surface px-2 py-1.5 text-[11px] leading-relaxed text-text outline-none focus:border-accent"
            />
            <div className="mt-1 flex flex-wrap gap-1">
              {agent.tools.map((tool) => (
                <span key={tool} className={css.ioTag}>
                  {tool}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </>
  );
}
