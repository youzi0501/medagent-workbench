import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Bot,
  Check,
  ClipboardList,
  FileSignature,
  Loader2,
  PenLine,
  Scan,
  Sparkles,
  Stethoscope,
} from "lucide-react";
import { cn } from "@/lib/cn";
import css from "@/features/medical/Medical.module.css";
import {
  INITIAL_REPORTS,
  MEDICAL_AGENTS,
  REPORT_TEMPLATES,
  CT_STUDIES,
  statusLabel,
  type AgentRole,
  type Report,
  type ReportStatus,
} from "@/features/medical/data";
import { LlmSettingsDialog, LlmStatusBadge } from "@/features/medical/LlmSettingsDialog";
import { bumpAgentRuns, chat, extractJson, getLlmConfig, onLlmConfigChange, type LlmConfig } from "@/features/medical/llm";

const ROLE_ICON: Record<AgentRole, typeof Bot> = {
  triage: ClipboardList,
  imaging: Scan,
  diagnosis: Stethoscope,
  report: PenLine,
  review: Check,
};

/**
 * 报告中心：结构化报告的生命周期管理。
 *
 * 列表 + 编辑器双栏。编辑器按“检查所见 / 影像诊断”两段式组织，与
 * 报告生成智能体的输出结构一致；状态流（草稿 → 待审核 → 已签发）
 * 对应医生审核环节的最终把关。
 */
export function ReportsPage() {
  const { t } = useTranslation("pages");
  const [reports, setReports] = useState<Report[]>(INITIAL_REPORTS);
  const [selectedId, setSelectedId] = useState(INITIAL_REPORTS[0].id);
  const report = reports.find((r) => r.id === selectedId) ?? reports[0];
  const [filter, setFilter] = useState<ReportStatus | "all">("all");

  const visible = useMemo(
    () => (filter === "all" ? reports : reports.filter((r) => r.status === filter)),
    [reports, filter],
  );

  const update = (patch: Partial<Report>) =>
    setReports((rs) => rs.map((r) => (r.id === report.id ? { ...r, ...patch } : r)));

  const [generating, setGenerating] = useState(false);
  const [cfg, setCfg] = useState<LlmConfig | null>(getLlmConfig());
  const [settingsOpen, setSettingsOpen] = useState(false);
  useEffect(() => onLlmConfigChange(setCfg), []);

  /** 模板兜底：演示模式下的槽位填充（未配置大模型时使用）。 */
  const fillTemplate = () => {
    const tpl = REPORT_TEMPLATES.find((tp) => tp.id === report.templateId) ?? REPORT_TEMPLATES[0];
    update({
      findings: tpl.findingsSkeleton
        .replace("{密度描述}", "左侧基底节区可见椭圆形稍低密度影，余脑实质密度未见明显异常")
        .replace("{病灶描述}", "病灶边界欠清，范围约 12×9 mm")
        .replace("{脑室描述}", "大小、形态如常")
        .replace("{脑外间隙描述}", "未见增宽")
        .replace("{骨质描述}", "结构完整，未见明确骨折征象")
        .replace("{肺纹理描述}", "走行自然")
        .replace("{胸腔描述}", "未见积液征象")
        .replace("{胸壁描述}", "未见异常")
        .replace("{肝脏描述}", "未见异常")
        .replace("{胆囊描述}", "大小如常，壁不厚")
        .replace("{胰腺描述}", "形态密度如常")
        .replace("{脾脏描述}", "大小形态如常")
        .replace("{肾脏描述}", "未见结石及积水")
        .replace("{淋巴结描述}", "未见肿大淋巴结")
        .replace("{中线描述}", "居中")
        .replace("{头皮描述}", "未见肿胀")
        .replace("{腹膜后描述}", "未见肿大淋巴结"),
      impression: "左侧基底节区腔隙性脑梗死灶，建议结合 MRI 进一步检查。",
    });
  };

  /** AI 填充：把当前检查的影像所见/诊断建议整理进模板（演示）。 */
  const aiFill = async () => {
    const finish = () => {
      update({
        status: "pending-review",
        agentSteps: MEDICAL_AGENTS.map((a) => ({ role: a.role, done: true })),
      });
    };
    if (!cfg) {
      fillTemplate();
      finish();
      return;
    }
    setGenerating(true);
    bumpAgentRuns();
    try {
      const study = CT_STUDIES.find((s) => s.id === report.studyId);
      const tpl = REPORT_TEMPLATES.find((tp) => tp.id === report.templateId) ?? REPORT_TEMPLATES[0];
      const reply = await chat(
        [
          {
            role: "system",
            content:
              "你是放射报告书写助手。严格按模板结构生成报告：检查所见按解剖顺序描述，使用规范医学术语，" +
              "阳性所见在前、重要阴性所见在后；影像诊断与所见一一对应，必要时给出复查建议。",
          },
          {
            role: "user",
            content: [
              `检查：${report.examName}（${study?.bodyPart ?? ""}）`,
              `患者：${report.patientName}（${study?.demographic ?? ""}）`,
              `临床表现：${study?.clinicalHistory ?? ""}`,
              "影像所见清单：",
              ...(study?.findings ?? []).map(
                (f) => `- ${f.finding}（${f.size}，${f.hu} HU，第 ${f.slice + 1} 层）`,
              ),
              "",
              `报告模板骨架：${tpl.findingsSkeleton}`,
              '请填充为完整报告，严格只返回 JSON：{"findings":"…","impression":"…"}',
            ].join("\n"),
          },
        ],
        { temperature: 0.3 },
      );
      const parsed = extractJson<{ findings: string; impression: string }>(reply);
      update({ findings: parsed.findings ?? report.findings, impression: parsed.impression ?? report.impression });
    } catch {
      fillTemplate();
    } finally {
      finish();
      setGenerating(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex h-full max-w-[1400px] flex-col px-6 py-6">
        <header className="mb-4 flex items-start gap-3">
          <div className={css.iconTile}>
            <ClipboardList size={17} strokeWidth={1.8} />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="font-serif text-xl leading-tight text-text">{t("medical.reports.title")}</h1>
            <p className="mt-0.5 text-sm text-muted">{t("medical.reports.subtitle")}</p>
          </div>
          <div className="mt-1 shrink-0">
            <LlmStatusBadge onOpen={() => setSettingsOpen(true)} />
          </div>
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
          {/* 报告列表 */}
          <aside className="flex min-h-0 flex-col gap-2">
            <div className="flex gap-1.5">
              {/* eslint-disable-next-line i18next/no-literal-string -- 状态机常量，非显示文案 */}
              {(["all", "draft", "pending-review", "signed"] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-[11px] transition-colors",
                    filter === f ? "border-accent bg-accent text-accent-fg" : "border-border text-muted hover:border-accent/50",
                  )}
                >
                  {f === "all" ? t("medical.reports.all") : statusLabel(f)}
                </button>
              ))}
            </div>
            <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5">
              {visible.map((r) => (
                <button
                  key={r.id}
                  onClick={() => setSelectedId(r.id)}
                  className={cn(
                    "w-full rounded-lg border px-3 py-2.5 text-left transition-colors",
                    r.id === report.id ? "border-accent bg-accent/5" : "border-border bg-surface hover:border-accent/50",
                  )}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-text">{r.examName}</span>
                    <StatusChip status={r.status} />
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-muted">
                    {r.patientName} · {r.patientId}
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] text-muted">{r.createdAt}</div>
                </button>
              ))}
            </div>
          </aside>

          {/* 编辑器 */}
          <section className={cn(css.medCard, "min-h-0 overflow-y-auto")}>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-text">{report.examName}</span>
              <StatusChip status={report.status} />
              <span className="font-mono text-[11px] text-muted">{report.id}</span>
              <div className="ml-auto flex gap-2">
                <button
                  onClick={() => void aiFill()}
                  disabled={report.status === "signed" || generating}
                  className="inline-flex items-center gap-1.5 rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-accent-fg disabled:opacity-50"
                >
                  {generating ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                  {generating ? t("medical.reports.generating") : t("medical.reports.aiFill")}
                </button>
                <button
                  onClick={() => update({ status: "signed", signedBy: "王医师" })}
                  disabled={report.status === "signed"}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs text-text disabled:opacity-50"
                >
                  <FileSignature size={13} />
                  {t("medical.reports.sign")}
                </button>
              </div>
            </div>

            {/* 患者信息条 */}
            <div className="mb-3 grid grid-cols-2 gap-x-4 gap-y-1 rounded-md bg-surface-2 px-3 py-2 text-[11.5px] text-muted sm:grid-cols-4">
              <span>{t("medical.reports.patient")}: <b className="text-text">{report.patientName}</b></span>
              <span>{t("medical.reports.patientId")}: <b className="font-mono text-text">{report.patientId}</b></span>
              <span>{t("medical.reports.exam")}: <b className="text-text">{report.examName}</b></span>
              <span>{t("medical.reports.signedBy")}: <b className="text-text">{report.signedBy ?? "—"}</b></span>
            </div>

            {/* 流水线环节进度 */}
            <div className="mb-3 flex flex-wrap items-center gap-1.5">
              {report.agentSteps.map((step) => {
                const agent = MEDICAL_AGENTS.find((a) => a.role === step.role)!;
                const Icon = ROLE_ICON[step.role];
                return (
                  <span
                    key={step.role}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px]",
                      step.done ? "border-transparent text-white" : "border-border text-muted",
                    )}
                    style={step.done ? { background: agent.color } : undefined}
                  >
                    <Icon size={10} />
                    {/* eslint-disable-next-line i18next/no-literal-string -- 智能体中文名截取 */}
                    {agent.name.replace("智能体", "")}
                  </span>
                );
              })}
            </div>

            <label className="mb-1 block text-xs font-semibold text-text">
              {t("medical.reports.findings")}
            </label>
            <textarea
              value={report.findings}
              onChange={(e) => update({ findings: e.target.value })}
              disabled={report.status === "signed"}
              rows={7}
              className="mb-4 w-full resize-y rounded-md border border-border bg-surface px-3 py-2 text-[13px] leading-relaxed text-text outline-none focus:border-accent disabled:opacity-70"
            />
            <label className="mb-1 block text-xs font-semibold text-text">
              {t("medical.reports.impression")}
            </label>
            <textarea
              value={report.impression}
              onChange={(e) => update({ impression: e.target.value })}
              disabled={report.status === "signed"}
              rows={3}
              className="w-full resize-y rounded-md border border-border bg-surface px-3 py-2 text-[13px] leading-relaxed text-text outline-none focus:border-accent disabled:opacity-70"
            />
            <p className="mt-3 text-[11px] leading-relaxed text-muted">{t("medical.reports.disclaimer")}</p>
          </section>
        </div>
      </div>
      <LlmSettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}

function StatusChip({ status }: { status: ReportStatus }) {
  return (
    <span
      className={cn(
        css.statusChip,
        status === "draft" && css.statusDraft,
        status === "pending-review" && css.statusPending,
        status === "signed" && css.statusSigned,
      )}
    >
      {statusLabel(status)}
    </span>
  );
}
