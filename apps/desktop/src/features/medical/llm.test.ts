import { describe, expect, it } from "vitest";
import { extractJson, getLlmConfig, saveLlmConfig, clearLlmConfig, LLM_PRESETS } from "./llm";

describe("大模型接入层（llm）", () => {
  it("配置读写：保存后可读、清除后为 null、半配置视为未配置", () => {
    window.localStorage.clear();
    expect(getLlmConfig()).toBeNull();
    saveLlmConfig({ baseUrl: LLM_PRESETS[0].baseUrl, apiKey: "sk-test", model: "glm-4.7" });
    expect(getLlmConfig()).toEqual({ baseUrl: LLM_PRESETS[0].baseUrl, apiKey: "sk-test", model: "glm-4.7" });
    clearLlmConfig();
    expect(getLlmConfig()).toBeNull();
    // 缺字段的坏数据不当作已配置。
    window.localStorage.setItem("ai4s.medical.llm", JSON.stringify({ baseUrl: "x" }));
    expect(getLlmConfig()).toBeNull();
    window.localStorage.setItem("ai4s.medical.llm", "{broken");
    expect(getLlmConfig()).toBeNull();
  });

  it("extractJson：裸 JSON、```json 围栏、带前后解释文字均可解析", () => {
    expect(extractJson<{ a: 1 }>('{"a":1}')).toEqual({ a: 1 });
    expect(extractJson<{ a: 1 }>("```json\n{\"a\":1}\n```")).toEqual({ a: 1 });
    expect(extractJson<{ findings: string[] }>("好的，结果如下：\n{\"findings\":[\"F1\"]}\n以上。")).toEqual({
      findings: ["F1"],
    });
  });

  it("extractJson：无法解析时抛出错误", () => {
    expect(() => extractJson("完全没有 JSON 结构")).toThrow();
  });

  it("预设覆盖主流 OpenAI 兼容服务商且格式完整", () => {
    for (const p of LLM_PRESETS) {
      expect(p.baseUrl).toMatch(/^https?:\/\//);
      expect(p.model.length).toBeGreaterThan(0);
      expect(p.label.length).toBeGreaterThan(0);
    }
    expect(LLM_PRESETS.length).toBeGreaterThanOrEqual(4);
  });
});
