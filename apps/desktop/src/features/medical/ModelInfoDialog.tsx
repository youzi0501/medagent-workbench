import { BookOpen, FlaskConical, RefreshCw, X } from "lucide-react";
import css from "./Medical.module.css";
import { getLlmConfig } from "./llm";

/**
 * 模型详情面板：医学模型的论文出处、机构、职责分工与更新方式。
 *
 * 工作台的设计原则：诊断与报告生成由**经医学数据训练、有发表论文**的
 * 模型承担（MedGemma）；通用大语言模型仅做文本整理（Qwen2.5），不参与
 * 医学判断。本面板把这些依据直接呈现给使用者与评审。
 */
export function ModelInfoDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  const cfg = getLlmConfig();
  return (
    <div className={css.dialogMask} onClick={onClose}>
      <div className={css.dialog} onClick={(e) => e.stopPropagation()}>
        <div className={css.dialogHeader}>
          <BookOpen size={15} className="text-accent" />
          {/* eslint-disable-next-line i18next/no-literal-string -- 模型学术信息为专名，不随语言切换 */}
          <span>模型详情 · 论文出处与更新</span>
          <button
            className={css.dialogClose}
            onClick={onClose}
            // eslint-disable-next-line i18next/no-literal-string -- aria 标签
            aria-label="close"
          >
            <X size={14} />
          </button>
        </div>
        <div className={css.dialogBody}>
          {/* eslint-disable i18next/no-literal-string -- 模型名称/论文编号/机构为专名 */}
          <section className="mb-3">
            <p className="mb-1 text-xs font-semibold text-text">医学诊断模型（主模型）</p>
            <p className="text-[11.5px] leading-relaxed text-muted">
              <b className="text-text">MedGemma-4B-it</b> · Google Health AI 发布，Gemma-3 多模态底座
              经医学数据指令微调。承担：影像分析（读 CT）、鉴别诊断、预检分诊——
              即影像工作站「分析当前图像」、流水线诊断环节与会诊页前三个智能体。
              <br />
              论文：<a className="text-accent underline" href="https://arxiv.org/abs/2507.05201" target="_blank" rel="noreferrer">arXiv:2507.05201（MedGemma Technical Report）</a>
              <br />
              当前实例：<b className="text-text">{cfg ? `${cfg.model} @ ${cfg.baseUrl.replace(/^https?:\/\//, "")}` : "未连接（演示模式）"}</b>
            </p>
          </section>
          <section className="mb-3">
            <p className="mb-1 text-xs font-semibold text-text">文本整理模型（辅助）</p>
            <p className="text-[11.5px] leading-relaxed text-muted">
              <b className="text-text">Qwen2.5-7B-Instruct</b> · 阿里。仅负责把医学模型的输出
              整理为结构化报告与质控小结（排版、术语一致性），不参与诊断判断。
              <br />
              论文：<a className="text-accent underline" href="https://arxiv.org/abs/2412.15115" target="_blank" rel="noreferrer">arXiv:2412.15115（Qwen2.5 Technical Report）</a>
            </p>
          </section>
          <section className="mb-3">
            <p className="mb-1 flex items-center gap-1 text-xs font-semibold text-text">
              <FlaskConical size={12} /> 双模型分工
            </p>
            <p className="text-[11.5px] leading-relaxed text-muted">
              预检分诊 → 影像分析 → 诊断建议：<b className="text-text">MedGemma</b>（医学判断）
              <br />
              报告生成 → 医生审核：<b className="text-text">Qwen2.5</b>（仅整理输出）
              <br />
              医学诊断的全部依据来自训练过的医学模型；通用模型只做排版员。
            </p>
          </section>
          <section>
            <p className="mb-1 flex items-center gap-1 text-xs font-semibold text-text">
              <RefreshCw size={12} /> 更新与升级（服务器执行）
            </p>
            <p className="text-[11.5px] leading-relaxed text-muted">
              更新权重：<code className="rounded bg-surface-2 px-1">cd ~/medagent-models &amp;&amp; bash fetch-models.sh</code>
              再执行 <code className="rounded bg-surface-2 px-1">ollama create medgemma -f Modelfile.medgemma</code>
              <br />
              升级候选：MedGemma 1.5（
              <a className="text-accent underline" href="https://arxiv.org/abs/2604.05081" target="_blank" rel="noreferrer">arXiv:2604.05081</a>
              ，原生支持 CT/MRI 三维体数据）
              <br />
              全部候选模型对比与论文清单：
              <a className="text-accent underline" href="https://github.com/youzi0501/medagent-models" target="_blank" rel="noreferrer">medagent-models 仓库</a>
            </p>
          </section>
          {/* eslint-enable i18next/no-literal-string */}
        </div>
      </div>
    </div>
  );
}
