import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Bot, CircleDot, ImagePlus, Layers, Loader2, Scan, Sparkles } from "lucide-react";
import { cn } from "@/lib/cn";
import css from "@/features/medical/Medical.module.css";
import { CtViewer } from "@/features/medical/CtViewer";
import { CT_STUDIES, type CtStudy, type Finding } from "@/features/medical/data";
import { LlmSettingsDialog, LlmStatusBadge } from "@/features/medical/LlmSettingsDialog";
import {
  bumpAgentRuns,
  chat,
  extractJson,
  getLlmConfig,
  onLlmConfigChange,
  type ChatMessage,
  type ContentPart,
  type LlmConfig,
} from "@/features/medical/llm";
import { assetUrl } from "@/features/medical/vscode";

/** 演示模式下逐条“检出”病灶的节拍（ms）。 */
const FINDING_STEP_MS = 1100;

/**
 * 影像工作站：CT 阅片 + 影像分析智能体协同。
 *
 * 三栏布局：检查列表 / 影像查看器 / 智能体分析面板。已配置大模型时
 * “重新分析”真实调用影像分析智能体（返回结构化所见 JSON，坐标仍取
 * 体模真值做标注），未配置时回退到逐条出现的演示脚本。
 */
export function ImagingPage() {
  const { t } = useTranslation("pages");
  const [uploads, setUploads] = useState<CtStudy[]>([]);
  const studies = useMemo(() => [...uploads, ...CT_STUDIES], [uploads]);
  const [studyId, setStudyId] = useState(CT_STUDIES[0].id);
  const study = useMemo(() => studies.find((s) => s.id === studyId) ?? studies[studies.length - 1], [studies, studyId]);
  const isImageStudy = !!(study.dataUrl || study.imageUrl);
  const [slice, setSlice] = useState(0);
  const [overlay, setOverlay] = useState(true);
  // 智能体分析状态：idle → running → done，findings 逐条出现。
  const [phase, setPhase] = useState<"idle" | "running" | "done">("done");
  const [shownFindings, setShownFindings] = useState(study.findings.length);
  /** 真实 LLM 产出的所见（覆盖展示文案，坐标取自体模真值）。 */
  const [llmFindings, setLlmFindings] = useState<Finding[] | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const [cfg, setCfg] = useState<LlmConfig | null>(getLlmConfig());
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => onLlmConfigChange(setCfg), []);
  const findings = llmFindings ?? study.findings;

  // 切换检查：定位到首个病灶所在层（无病灶则回第 1 层），并重置分析进度。
  useEffect(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    const first = study.findings[0]?.slice ?? 0;
    setSlice(Math.min(Math.max(0, first), study.sliceCount - 1));
    setPhase("done");
    setShownFindings(study.findings.length);
    setLlmFindings(null);
  }, [study]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  /** 演示模式：脚本节拍逐条显示。 */
  const runScripted = () => {
    setLlmFindings(null);
    setPhase("running");
    setShownFindings(0);
    study.findings.forEach((_, i) => {
      timers.current.push(
        setTimeout(() => {
          setShownFindings(i + 1);
          if (i === study.findings.length - 1) setPhase("done");
        }, (i + 1) * FINDING_STEP_MS),
      );
    });
  };

  /** 真实模式：调用影像分析智能体，输出结构化所见 JSON。 */
  const runReal = async () => {
    setPhase("running");
    setShownFindings(0);
    bumpAgentRuns();
    try {
      const dossier = [
        `患者：${study.patientName}（${study.demographic}）`,
        `检查：${study.modality} ${study.bodyPart}，${study.sliceCount} 层 × ${study.sliceThickness} mm`,
        `临床表现：${study.clinicalHistory}`,
        "CT 序列病灶检出候选（含精确测量）：",
        ...study.findings.map((f) => `- ${f.id}：${f.finding}，大小 ${f.size}，平均 CT 值 ${f.hu} HU，第 ${f.slice + 1} 层`),
        "",
        "请以放射科规范术语对每个候选病灶书写影像所见（定位 + 大小 + 密度 + 边缘），并给出置信度。",
        '严格只返回 JSON：{"findings":[{"id":"F1","finding":"…","confidence":"high|medium|low"}]}',
      ].join("\n");
      const reply = await chat(
        [
          {
            role: "system",
            content:
              "你是医学影像分析助手。按读片规范输出结构化所见：仅描述客观所见，不做定性诊断；" +
              "术语规范，每条所见包含定位、大小、密度与边缘特征。",
          },
          { role: "user", content: dossier },
        ],
        { temperature: 0.2 },
      );
      const parsed = extractJson<{ findings: { id: string; finding: string; confidence: string }[] }>(reply);
      // 坐标与测量取体模真值，LLM 文案与置信度覆盖展示层。
      const merged: Finding[] = study.findings.map((f, i) => {
        const hit = parsed.findings?.find((p) => p.id === f.id) ?? parsed.findings?.[i];
        return hit
          ? {
              ...f,
              finding: hit.finding || f.finding,
              confidence: hit.confidence === "high" || hit.confidence === "medium" || hit.confidence === "low" ? hit.confidence : f.confidence,
            }
          : f;
      });
      setLlmFindings(merged);
      // 逐条出现的节奏保留，演示观感一致。
      merged.forEach((_, i) =>
        timers.current.push(
          setTimeout(() => {
            setShownFindings(i + 1);
            if (i === merged.length - 1) setPhase("done");
          }, (i + 1) * 500),
        ),
      );
    } catch {
      setLlmFindings(null);
      setPhase("done");
      setShownFindings(study.findings.length);
    }
  };

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const onUpload = (files: FileList | null) => {
    const file = files?.[0];
    if (!file || !file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = () => {
      const id = `IMG-${Date.now()}`;
      const uploaded: CtStudy = {
        id,
        patientName: `${t("medical.imaging.uploadedName")} ${uploads.length + 1}`,
        patientId: file.name.replace(/\.[^.]+$/, "").slice(0, 18),
        demographic: "—",
        modality: "IMG",
        bodyPart: file.name.includes("胸") ? "胸部（上传）" : file.name.includes("腹") ? "腹部（上传）" : "头颅（上传）",
        clinicalHistory: t("medical.imaging.uploadedHistory"),
        studyDate: new Date().toLocaleString("zh-CN", { hour12: false }),
        sliceThickness: 0,
        sliceCount: 1,
        findings: [],
        dataUrl: String(reader.result),
      };
      setUploads((u) => [uploaded, ...u]);
      setStudyId(id);
    };
    reader.readAsDataURL(file);
  };

  /** 视觉大模型分析：真实/上传图像 → 所见清单（无画布标注）。 */
  const [imgAnalyzing, setImgAnalyzing] = useState(false);
  const [imgError, setImgError] = useState<string | null>(null);
  const analyzeImage = async () => {
    if (!cfg) {
      setSettingsOpen(true);
      return;
    }
    setImgAnalyzing(true);
    setImgError(null);
    bumpAgentRuns();
    try {
      let dataUrl = study.dataUrl;
      if (!dataUrl && study.imageUrl) {
        const blob = await fetch(assetUrl(study.imageUrl)).then((r) => r.blob());
        dataUrl = await new Promise<string>((resolve) => {
          const fr = new FileReader();
          fr.onload = () => resolve(String(fr.result));
          fr.readAsDataURL(blob);
        });
      }
      if (!dataUrl) throw new Error("NO_IMAGE");
      const parts: ContentPart[] = [
        {
          type: "text",
          text:
            `这是${study.bodyPart} CT 检查的断层图像（检查部位来自申请信息）。` +
            "请按该部位读片规范列出最多 5 条客观影像所见（定位 + 密度 + 形态），" +
            "并给出每条的置信度。不做最终诊断，不编造未见到的结构。" +
            "严格只返回 JSON：{\"findings\":[{\"id\":\"F1\",\"finding\":\"…\",\"confidence\":\"high|medium|low\"}]}",
        },
        { type: "image_url", image_url: { url: dataUrl } },
      ];
      const messages: ChatMessage[] = [
        { role: "system", content: "你是医学影像分析助手，仅描述客观所见，术语规范。" },
        { role: "user", content: parts },
      ];
      const reply = await chat(messages, { temperature: 0.2, maxTokens: 1024 });
      const parsed = extractJson<{ findings: { id: string; finding: string; confidence: string }[] }>(reply);
      const mapped: Finding[] = (parsed.findings ?? []).slice(0, 5).map((f, i) => ({
        id: f.id || `F${i + 1}`,
        cx: 0,
        cy: 0,
        r: 0,
        slice: 0,
        finding: f.finding,
        size: "—",
        hu: 0,
        confidence: f.confidence === "high" || f.confidence === "low" ? f.confidence : "medium",
      }));
      setLlmFindings(mapped);
      setShownFindings(mapped.length);
      setPhase("done");
    } catch (e) {
      setImgError(e instanceof Error ? e.message : String(e));
    } finally {
      setImgAnalyzing(false);
    }
  };

  const runAgent = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    if (cfg) void runReal();
    else runScripted();
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex h-full max-w-[1400px] flex-col px-6 py-6">
        <header className="mb-4 flex items-start gap-3">
          <div className={css.iconTile}>
            <Scan size={17} strokeWidth={1.8} />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="font-serif text-xl leading-tight text-text">{t("medical.imaging.title")}</h1>
            <p className="mt-0.5 text-sm text-muted">{t("medical.imaging.subtitle")}</p>
          </div>
          <div className="mt-1 shrink-0">
            <LlmStatusBadge onOpen={() => setSettingsOpen(true)} />
          </div>
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[240px_minmax(0,1fr)_300px]">
          {/* 检查列表 */}
          <aside className="flex min-h-0 flex-col gap-2">
            <div className="text-xs font-semibold text-muted">{t("medical.imaging.studyList")}</div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                onUpload(e.target.files);
                e.target.value = "";
              }}
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 rounded-md border border-dashed border-border bg-surface px-3 py-2 text-xs text-muted hover:border-accent hover:text-accent"
            >
              <ImagePlus size={13} />
              {t("medical.imaging.upload")}
            </button>
            <div className="flex-1 space-y-1.5 overflow-y-auto pr-0.5">
              {studies.map((s) => (
                <StudyRow key={s.id} study={s} active={s.id === study.id} onClick={() => setStudyId(s.id)} />
              ))}
            </div>
            <div className="rounded-lg border border-border bg-surface-2 px-3 py-2 text-[11px] leading-relaxed text-muted">
              {t("medical.imaging.phantomNote")}
            </div>
          </aside>

          {/* 影像查看器 */}
          <section className="flex min-h-[520px] flex-col gap-2">
            <CtViewer study={{ ...study, findings }} slice={slice} findingsOverlay={overlay && phase === "done"} />
            <div className="flex items-center gap-3">
              <Layers size={14} className="shrink-0 text-muted" />
              <input
                type="range"
                min={0}
                max={study.sliceCount - 1}
                value={slice}
                onChange={(e) => setSlice(Number(e.target.value))}
                className="flex-1"
                aria-label={t("medical.imaging.sliceSlider")}
              />
              <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-xs text-muted">
                <input type="checkbox" checked={overlay} onChange={(e) => setOverlay(e.target.checked)} />
                {t("medical.imaging.overlay")}
              </label>
            </div>
          </section>

          {/* 智能体分析面板 */}
          <aside className={cn(css.medCard, "flex min-h-0 flex-col")}>
            <div className={css.medCardTitle}>
              <Bot size={14} className="text-accent" />
              {t("medical.imaging.agentPanel")}
            </div>
            <div className="mb-2 rounded-md bg-surface-2 px-3 py-2 text-xs leading-relaxed text-muted">
              {study.clinicalHistory}
            </div>
            {isImageStudy ? (
              <>
                <button
                  onClick={() => void analyzeImage()}
                  disabled={imgAnalyzing}
                  className="mb-2 inline-flex items-center justify-center gap-1.5 rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-accent-fg disabled:opacity-60"
                >
                  {imgAnalyzing ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                  {imgAnalyzing ? t("medical.imaging.analyzing") : t("medical.imaging.analyzeImage")}
                </button>
                {!cfg && (
                  <p className="mb-2 text-[11px] leading-relaxed text-amber-600">{t("medical.imaging.needVision")}</p>
                )}
                {imgError && (
                  // eslint-disable-next-line i18next/no-literal-string -- 中文冒号连接符
                  <p className="mb-2 text-[11px] text-rose-600">{t("medical.consult.errFailed")}：{imgError}</p>
                )}
                <p className="mb-2 text-[10.5px] leading-relaxed text-muted">{t("medical.imaging.imageNote")}</p>
                {study.source && <p className="mb-2 text-[10.5px] leading-relaxed text-muted">{study.source}</p>}
              </>
            ) : (
              <button
                onClick={runAgent}
                disabled={phase === "running"}
                className="mb-3 inline-flex items-center justify-center gap-1.5 rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-accent-fg disabled:opacity-60"
              >
                {phase === "running" ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                {phase === "running" ? t("medical.imaging.analyzing") : t("medical.imaging.rerun")}
              </button>
            )}
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto">
              {phase === "idle" && (
                <p className="text-xs text-muted">{t("medical.imaging.idleHint")}</p>
              )}
              {findings.slice(0, shownFindings).map((f) => (
                <div key={f.id} className="rounded-md border border-border px-3 py-2">
                  <div className="mb-1 flex items-center gap-1.5">
                    <CircleDot
                      size={11}
                      className={f.confidence === "high" ? "text-cyan-500" : "text-amber-500"}
                    />
                    <span className="font-mono text-[11px] font-semibold text-text">{f.id}</span>
                    <span className="ml-auto text-[10px] text-muted">
                      {t(`medical.confidence.${f.confidence}`)}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-text">{f.finding}</p>
                  {/* eslint-disable i18next/no-literal-string -- 测量元数据：单位与分隔符 */}
                  <p className="mt-1 font-mono text-[10.5px] text-muted">
                    {t("medical.imaging.sizeLabel")} {f.size} · {f.hu} HU ·{" "}
                    {t("medical.imaging.sliceShort", { n: f.slice + 1 })}
                  </p>
                  {/* eslint-enable i18next/no-literal-string */}
                </div>
              ))}
              {phase === "done" && shownFindings === findings.length && (
                <p className="pt-1 text-[11px] leading-relaxed text-muted">
                  {t("medical.imaging.disclaimer")}
                </p>
              )}
            </div>
          </aside>
        </div>
      </div>
      <LlmSettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}

function StudyRow({ study, active, onClick }: { study: CtStudy; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "rounded-lg border px-3 py-2.5 text-left transition-colors",
        active ? "border-accent bg-accent/5" : "border-border bg-surface hover:border-accent/50",
      )}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="truncate text-xs font-semibold text-text">{study.patientName}</span>
        <span className="shrink-0 font-mono text-[10px] text-muted">{study.id}</span>
      </div>
      <div className="mt-0.5 truncate text-[11px] text-muted">
        {study.bodyPart} · {study.demographic}
      </div>
      <div className="mt-0.5 font-mono text-[10px] text-muted">{study.studyDate}</div>
    </button>
  );
}
