import { describe, expect, it } from "vitest";
import {
  CT_STUDIES,
  INITIAL_REPORTS,
  MEDICAL_AGENTS,
  REPORT_TEMPLATES,
  WINDOW_PRESETS,
  presetsForBodyPart,
  statusLabel,
} from "./data";

describe("医学领域数据（data）", () => {
  it("智能体流水线：五个角色、顺序固定、提示词与工具非空", () => {
    expect(MEDICAL_AGENTS.map((a) => a.role)).toEqual(["triage", "imaging", "diagnosis", "report", "review"]);
    for (const a of MEDICAL_AGENTS) {
      expect(a.prompt.length).toBeGreaterThan(40);
      expect(a.inputs.length).toBeGreaterThan(0);
      expect(a.outputs.length).toBeGreaterThan(0);
      expect(a.tools.length).toBeGreaterThan(0);
      expect(a.model.length).toBeGreaterThan(0);
      expect(a.color).toMatch(/^#[0-9a-f]{6}$/i);
    }
    // 医生审核是最后一环：最终决定权的顺序保证。
    expect(MEDICAL_AGENTS[MEDICAL_AGENTS.length - 1].name).toContain("医生审核");
  });

  it("示例检查：至少八例、覆盖头颅与胸部、含阴性病例与多发灶", () => {
    expect(CT_STUDIES.length).toBeGreaterThanOrEqual(8);
    expect(CT_STUDIES.some((s) => s.bodyPart.includes("头颅"))).toBe(true);
    expect(CT_STUDIES.some((s) => s.bodyPart.includes("胸"))).toBe(true);
    // 阴性病例（无病灶）：阴性读片是质控的重要场景。
    expect(CT_STUDIES.some((s) => s.findings.length === 0)).toBe(true);
    // 多发灶病例。
    expect(CT_STUDIES.some((s) => s.findings.length >= 2)).toBe(true);
    // 高密度出血与低密度梗死并存（targetHu 分层）。
    const hus = CT_STUDIES.flatMap((s) => s.findings.map((f) => f.targetHu ?? 0));
    expect(hus.some((h) => h >= 60)).toBe(true);
    expect(hus.some((h) => h > 0 && h <= 30)).toBe(true);
    for (const s of CT_STUDIES) {
      expect(s.findings.every((f) => f.slice < s.sliceCount)).toBe(true);
      expect(s.findings.every((f) => f.id.length > 0)).toBe(true);
    }
    // 病例号唯一。
    expect(new Set(CT_STUDIES.map((s) => s.id)).size).toBe(CT_STUDIES.length);
  });

  it("报告：覆盖三种状态、所见与诊断一一对应（非空成对）", () => {
    expect(INITIAL_REPORTS.length).toBeGreaterThanOrEqual(6);
    const statuses = new Set(INITIAL_REPORTS.map((r) => r.status));
    expect(statuses).toEqual(new Set(["draft", "pending-review", "signed"]));
    for (const r of INITIAL_REPORTS) {
      expect(r.findings.length).toBeGreaterThan(10);
      expect(r.impression.length).toBeGreaterThan(4);
      expect(r.agentSteps).toHaveLength(5);
      // 已签发报告必须有签发医师，且五环节全完成。
      if (r.status === "signed") {
        expect(r.signedBy).toBeTruthy();
        expect(r.agentSteps.every((s) => s.done)).toBe(true);
      }
    }
    // 每份报告都能回溯到一份检查（工件可追溯）。
    for (const r of INITIAL_REPORTS) {
      expect(CT_STUDIES.some((s) => s.id === r.studyId)).toBe(true);
    }
  });

  it("报告模板：至少四套、槽位语法统一、骨架与槽位自洽", () => {
    expect(REPORT_TEMPLATES.length).toBeGreaterThanOrEqual(4);
    for (const t of REPORT_TEMPLATES) {
      expect(t.findingsSkeleton).toMatch(/\{.+\}/);
      expect(t.impressionSkeleton).toContain("{诊断意见}");
    }
  });

  it("窗宽窗位预设与教学标准一致", () => {
    const byId = Object.fromEntries(WINDOW_PRESETS.map((w) => [w.id, w]));
    expect(byId.brain).toEqual({ id: "brain", name: "脑窗", width: 80, level: 40 });
    expect(byId.lung.width).toBe(1500);
    expect(byId.lung.level).toBe(-600);
    expect(byId.mediastinum.width).toBe(400);
    expect(byId.bone.level).toBe(500);
  });

  it("窗预设按部位分工：头颅不出现肺窗、胸部不出现脑窗，默认窗正确", () => {
    const head = presetsForBodyPart("头颅（平扫）");
    const chest = presetsForBodyPart("胸部（平扫）");
    expect(head.map((p) => p.id)).toEqual(["brain", "soft-tissue", "bone"]);
    expect(chest.map((p) => p.id)).toEqual(["lung", "mediastinum", "bone"]);
    expect(head).not.toContainEqual(expect.objectContaining({ id: "lung" }));
    expect(chest).not.toContainEqual(expect.objectContaining({ id: "brain" }));
  });

  it("状态标签中文映射完整", () => {
    expect(statusLabel("draft")).toBe("草稿");
    expect(statusLabel("pending-review")).toBe("待审核");
    expect(statusLabel("signed")).toBe("已签发");
  });
});
