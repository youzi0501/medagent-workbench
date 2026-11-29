import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2, PlugZap, Settings2, X } from "lucide-react";
import css from "./Medical.module.css";
import { LLM_PRESETS, clearLlmConfig, getLlmConfig, saveLlmConfig, testConnection } from "./llm";

/**
 * 大模型配置弹窗：接口地址 / API Key / 模型名 + 连接测试。
 *
 * 面向 OpenAI 兼容接口；提供常用预设一键填充。保存后通过
 * onLlmConfigChange 通知各页面即时切换 真实模型 / 演示模式。
 */
export function LlmSettingsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation("pages");
  const saved = getLlmConfig();
  const [baseUrl, setBaseUrl] = useState(saved?.baseUrl ?? LLM_PRESETS[0].baseUrl);
  const [apiKey, setApiKey] = useState(saved?.apiKey ?? "");
  const [model, setModel] = useState(saved?.model ?? LLM_PRESETS[0].model);
  const [summaryModel, setSummaryModel] = useState(saved?.summaryModel ?? LLM_PRESETS[0].summaryModel ?? "");
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; detail: string } | null>(null);

  useEffect(() => {
    if (open) setResult(null);
  }, [open]);

  if (!open) return null;

  const onTest = async () => {
    setTesting(true);
    setResult(null);
    saveLlmConfig({ baseUrl, apiKey, model, summaryModel: summaryModel || undefined });
    const r = await testConnection();
    setResult(r);
    setTesting(false);
  };

  const onSave = () => {
    saveLlmConfig({ baseUrl, apiKey, model, summaryModel: summaryModel || undefined });
    onClose();
  };

  const onClear = () => {
    clearLlmConfig();
    setApiKey("");
    setResult(null);
    onClose();
  };

  return (
    <div className={css.dialogMask} onClick={onClose}>
      <div className={css.dialog} onClick={(e) => e.stopPropagation()}>
        <div className={css.dialogHeader}>
          <Settings2 size={15} className="text-accent" />
          <span>{t("medical.llm.settings")}</span>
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
          <p className={css.dialogHint}>{t("medical.llm.hint")}</p>
          <label className={css.field}>
            <span>{t("medical.llm.provider")}</span>
            <div className={css.presetRow}>
              {LLM_PRESETS.map((p) => (
                <button
                  key={p.label}
                  className={css.presetChip}
                  data-on={baseUrl === p.baseUrl && model === p.model}
                  onClick={() => {
                    setBaseUrl(p.baseUrl);
                    setModel(p.model);
                    setSummaryModel(p.summaryModel ?? "");
                    // Ollama 类服务不校验密钥，但表单要求非空：自动填占位值。
                    if (p.noKey && !apiKey) setApiKey("ollama");
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </label>
          <label className={css.field}>
            <span>{t("medical.llm.baseUrl")}</span>
            <input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} spellCheck={false} />
          </label>
          <label className={css.field}>
            <span>{t("medical.llm.apiKey")}</span>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              // eslint-disable-next-line i18next/no-literal-string -- 格式提示
              placeholder={saved ? "********" : "sk-..."}
              spellCheck={false}
            />
          </label>
          <label className={css.field}>
            <span>{t("medical.llm.model")}</span>
            <input value={model} onChange={(e) => setModel(e.target.value)} spellCheck={false} />
          </label>
          <label className={css.field}>
            <span>{t("medical.llm.summaryModel")}</span>
            <input
              value={summaryModel}
              onChange={(e) => setSummaryModel(e.target.value)}
              placeholder={model}
              spellCheck={false}
            />
          </label>
          {result && (
            <p className={result.ok ? css.testOk : css.testFail}>
              {result.ok ? `✓ ${t("medical.llm.ok")} (${result.detail})` : `✗ ${t("medical.llm.fail")}: ${result.detail}`}
            </p>
          )}
        </div>
        <div className={css.dialogFooter}>
          {saved && (
            <button className={css.btnGhost} onClick={onClear}>
              {t("medical.llm.clear")}
            </button>
          )}
          <button className={css.btnGhost} onClick={onTest} disabled={testing || !apiKey}>
            {testing ? <Loader2 size={13} className="animate-spin" /> : <PlugZap size={13} />}
            {testing ? t("medical.llm.testing") : t("medical.llm.test")}
          </button>
          <button className={css.btnPrimary} onClick={onSave} disabled={!baseUrl || !apiKey || !model}>
            {t("medical.llm.save")}
          </button>
        </div>
      </div>
    </div>
  );
}

/** 引擎状态胶囊：已连接（真实模型名）/ 演示模式；点击打开配置。 */
export function LlmStatusBadge({ onOpen }: { onOpen: () => void }) {
  const { t } = useTranslation("pages");
  const cfg = getLlmConfig();
  return (
    <button className={css.engineBadge} data-on={!!cfg} onClick={onOpen} title={cfg?.baseUrl ?? undefined}>
      <span className={css.engineDot} />
      {cfg ? `${t("medical.llm.statusOn")} · ${cfg.model}` : t("medical.llm.statusOff")}
    </button>
  );
}
