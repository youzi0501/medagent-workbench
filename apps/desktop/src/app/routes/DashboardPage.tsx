import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ClipboardList,
  FileClock,
  KanbanSquare,
  Scan,
  Sparkles,
  Stethoscope,
  Workflow,
  BookOpen,
} from "lucide-react";
import { cn } from "@/lib/cn";
import css from "@/features/medical/Medical.module.css";
import { LlmSettingsDialog, LlmStatusBadge } from "@/features/medical/LlmSettingsDialog";
import { ModelInfoDialog } from "@/features/medical/ModelInfoDialog";
import { getAgentRuns, getLlmConfig, onLlmConfigChange, type LlmConfig } from "@/features/medical/llm";
import { CT_STUDIES, INITIAL_REPORTS, MEDICAL_AGENTS, statusLabel } from "@/features/medical/data";

/**
 * 工作台总览：今日概览的着陆页。
 *
 * 统计卡 + 快捷入口 + 智能体引擎状态（真实模型 / 演示模式一键切换配置）
 * + 五智能体一览与最近报告。所有数字与各页面数据同源。
 */
export function DashboardPage() {
  const { t } = useTranslation("pages");
  const navigate = useNavigate();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [cfg, setCfg] = useState<LlmConfig | null>(getLlmConfig());
  const [runs, setRuns] = useState(getAgentRuns());

  useEffect(() => onLlmConfigChange(setCfg), []);
  useEffect(() => {
    const id = window.setInterval(() => setRuns(getAgentRuns()), 2000);
    return () => window.clearInterval(id);
  }, []);

  const pending = INITIAL_REPORTS.filter((r) => r.status === "pending-review").length;

  const stats = [
    { label: t("medical.dashboard.statStudies"), value: CT_STUDIES.length, hint: t("medical.dashboard.statStudiesHint"), icon: Scan },
    { label: t("medical.dashboard.statReports"), value: INITIAL_REPORTS.length, hint: t("medical.dashboard.statReportsHint"), icon: ClipboardList },
    { label: t("medical.dashboard.statPending"), value: pending, hint: t("medical.dashboard.statPendingHint"), icon: FileClock },
    { label: t("medical.dashboard.statRuns"), value: runs, hint: t("medical.dashboard.statRunsHint"), icon: Sparkles },
  ];

  const quick = [
    { title: t("medical.dashboard.qAnalysis"), desc: t("medical.dashboard.qAnalysisDesc"), icon: Scan, to: "/imaging" },
    { title: t("medical.dashboard.qPipeline"), desc: t("medical.dashboard.qPipelineDesc"), icon: Workflow, to: "/workflow" },
    { title: t("medical.dashboard.qReport"), desc: t("medical.dashboard.qReportDesc"), icon: ClipboardList, to: "/reports" },
    { title: t("medical.dashboard.qConsult"), desc: t("medical.dashboard.qConsultDesc"), icon: Stethoscope, to: "/consult" },
    { title: t("medical.dashboard.qKnowledge"), desc: t("medical.dashboard.qKnowledgeDesc"), icon: BookOpen, to: "/knowledge" },
  ];

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1200px] px-6 py-6">
        {/* 顶部横幅：品牌 + 引擎状态 */}
        <div className={cn(css.heroCard, "mb-5")}>
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className={css.heroTitle}>{t("medical.dashboard.heroTitle")}</div>
              <div className={css.heroSub}>{t("medical.dashboard.heroSub")}</div>
            </div>
            <div className="-mt-1 shrink-0 rounded-full bg-white/15 px-1 py-1 backdrop-blur">
              <LlmStatusBadge onOpen={() => setSettingsOpen(true)} />
            </div>
          </div>
          <div className={css.heroAgents}>
            {MEDICAL_AGENTS.map((a) => (
              <span key={a.id} className={css.heroAgent}>
                {a.name}
              </span>
            ))}
          </div>
        </div>

        {/* 统计卡 */}
        <div className={cn(css.statGrid, "mb-5")}>
          {stats.map((s) => (
            <div key={s.label} className={css.statCard}>
              <div className="flex items-center justify-between">
                <span className={css.statLabel}>{s.label}</span>
                <s.icon size={15} className="text-accent" />
              </div>
              <span className={css.statValue}>{s.value}</span>
              <span className={css.statHint}>{s.hint}</span>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="flex flex-col gap-5">
            {/* 快捷入口 */}
            <section className={css.medCard}>
              <div className={css.medCardTitle}>
                <KanbanSquare size={14} className="text-accent" />
                {t("medical.dashboard.quickTitle")}
              </div>
              <div className={css.quickGrid}>
                {quick.map((q) => (
                  <button key={q.to} className={css.quickCard} onClick={() => navigate(q.to)}>
                    <span className={css.iconTile}>
                      <q.icon size={16} strokeWidth={1.8} />
                    </span>
                    <span className={css.quickText}>
                      <span className={css.quickTitle}>{q.title}</span>
                      <span className={css.quickDesc}>{q.desc}</span>
                    </span>
                  </button>
                ))}
              </div>
            </section>

            {/* 最近报告 */}
            <section className={css.medCard}>
              <div className={css.medCardTitle}>
                <ClipboardList size={14} className="text-accent" />
                {t("medical.dashboard.recentTitle")}
              </div>
              <div className="flex flex-col divide-y divide-faint">
                {INITIAL_REPORTS.slice(0, 3).map((r) => (
                  <button
                    key={r.id}
                    onClick={() => navigate("/reports")}
                    className="flex items-center gap-3 px-1 py-2.5 text-left hover:bg-surface-2/60"
                  >
                    <span className="flex-1 truncate text-[13px] text-text">
                      {r.examName} · {r.patientName}
                    </span>
                    <span
                      className={cn(
                        css.statusChip,
                        r.status === "draft" && css.statusDraft,
                        r.status === "pending-review" && css.statusPending,
                        r.status === "signed" && css.statusSigned,
                      )}
                    >
                      {statusLabel(r.status)}
                    </span>
                    <span className="font-mono text-[10.5px] text-muted">{r.createdAt}</span>
                  </button>
                ))}
              </div>
            </section>
          </div>

          {/* 智能体引擎侧栏 */}
          <aside className={css.medCard}>
            <div className={css.medCardTitle}>
              <Sparkles size={14} className="text-accent" />
              {t("medical.dashboard.engineTitle")}
            </div>
            <p className="mb-3 text-xs leading-relaxed text-muted">{t("medical.dashboard.engineDesc")}</p>
            <div className={cn(css.statCard, "mb-3")}>
              <span className={css.statLabel}>{t("medical.dashboard.engineMode")}</span>
              <span className={cn(css.statValue, "text-[18px] leading-snug")}>
                {cfg ? cfg.model : t("medical.llm.statusOff")}
              </span>
              <span className={css.statHint}>{cfg ? cfg.baseUrl.replace(/^https?:\/\//, "") : t("medical.dashboard.engineOffHint")}</span>
            </div>
            <button className={css.btnPrimary} onClick={() => setSettingsOpen(true)}>
              <Sparkles size={13} />
              {cfg ? t("medical.llm.settings") : t("medical.dashboard.engineSetup")}
            </button>
            {/* eslint-disable i18next/no-literal-string -- 模型学术信息入口，专名不随语言切换 */}
            <button
              className={cn(css.btnGhost, "mt-2 w-full")}
              onClick={() => setInfoOpen(true)}
            >
              模型详情 · 论文与更新
            </button>
            {/* eslint-enable i18next/no-literal-string */}
            <p className="mt-3 text-[10.5px] leading-relaxed text-muted">{t("medical.dashboard.enginePrivacy")}</p>
          </aside>
        </div>
      </div>
      <LlmSettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <ModelInfoDialog open={infoOpen} onClose={() => setInfoOpen(false)} />
    </div>
  );
}
