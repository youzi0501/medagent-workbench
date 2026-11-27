import { describe, expect, it } from "vitest";
import { KNOWLEDGE, KNOWLEDGE_CATEGORIES, searchKnowledge, type KnowledgeCategory } from "./knowledge";

describe("医学知识库（knowledge）", () => {
  it("五大分类齐全且每个分类至少一条条目", () => {
    const ids = new Set(KNOWLEDGE_CATEGORIES.map((c) => c.id as KnowledgeCategory));
    expect(ids.size).toBe(5);
    for (const id of ids) {
      expect(KNOWLEDGE.some((e) => e.category === id)).toBe(true);
    }
  });

  it("全文检索命中与空查询全量返回", () => {
    expect(searchKnowledge("")).toHaveLength(KNOWLEDGE.length);
    expect(searchKnowledge("窗宽").length).toBeGreaterThan(0);
    expect(searchKnowledge("Fleischner").length).toBeGreaterThan(0);
    expect(searchKnowledge("血管周围间隙").length).toBeGreaterThan(0);
    expect(searchKnowledge("不存在的关键词xyzzy")).toHaveLength(0);
  });

  it("读片窗条目的四组窗值与工作站预设一致", () => {
    const win = KNOWLEDGE.find((e) => e.id === "k-windows");
    expect(win).toBeDefined();
    const table = win!.sections[0].table!;
    const rows = table.rows.map((r) => r.join(","));
    expect(rows.some((r) => r.includes("80") && r.includes("40"))).toBe(true); // 脑窗
    expect(rows.some((r) => r.includes("1500") && r.includes("-600"))).toBe(true); // 肺窗
    expect(rows.some((r) => r.includes("400") && r.includes("40"))).toBe(true); // 纵隔窗
    expect(rows.some((r) => r.includes("2000") && r.includes("500"))).toBe(true); // 骨窗
  });

  it("HU 参考条目覆盖空气、水、软组织与骨质", () => {
    const hu = KNOWLEDGE.find((e) => e.id === "k-hu")!;
    const all = hu.sections[0].table!.rows.flat().join(" ");
    for (const key of ["空气", "脂肪", "水", "脑脊液", "肌肉", "钙化", "皮质骨"]) {
      expect(all).toContain(key);
    }
  });
});
