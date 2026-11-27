import { describe, expect, it } from "vitest";
import { applyWindow, makeSlice } from "./phantom";
import { CT_STUDIES } from "./data";

/** 取影像中心区域平均 HU（粗粒度组织采样）。 */
function meanHu(hu: Float32Array, size: number, cx: number, cy: number, r: number): number {
  let sum = 0;
  let n = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = x / size;
      const ny = y / size;
      if (Math.hypot(nx - cx, ny - cy) <= r) {
        sum += hu[y * size + x];
        n++;
      }
    }
  }
  return sum / n;
}

describe("CT 体模（phantom）", () => {
  it("头颅体模：颅骨高密度、脑实质软组织密度、脑室接近脑脊液", () => {
    const { size, hu } = makeSlice("头颅（平扫）", 1, 3);
    expect(size).toBe(384);
    // 颅板（12 点方向取样）
    const skull = meanHu(hu, size, 0.5, 0.11, 0.02);
    expect(skull).toBeGreaterThan(800);
    // 脑实质（中心偏后）
    const brain = meanHu(hu, size, 0.5, 0.58, 0.05);
    expect(brain).toBeGreaterThan(20);
    expect(brain).toBeLessThan(55);
    // 侧脑室区密度接近 CSF（取样左脑室中心附近）
    const vent = meanHu(hu, size, 0.40, 0.5, 0.02);
    expect(vent).toBeLessThan(20);
  });

  it("胸部体模：肺野含气、脊柱骨、纵隔软组织密度分层正确", () => {
    const { size, hu } = makeSlice("胸部（平扫）", 1, 3);
    const lung = meanHu(hu, size, 0.32, 0.28, 0.035);
    expect(lung).toBeLessThan(-600);
    const spine = meanHu(hu, size, 0.5, 0.77, 0.03);
    expect(spine).toBeGreaterThan(700);
    const med = meanHu(hu, size, 0.49, 0.55, 0.04);
    expect(med).toBeGreaterThan(20);
    expect(med).toBeLessThan(60);
  });

  it("病灶按目标密度渲染：低密度梗死 vs 高密度急性出血", () => {
    const infarct = makeSlice("头颅（平扫）", 1, 3, [
      { cx: 0.385, cy: 0.52, r: 0.05, slice: 1, targetHu: 22 },
    ]);
    const low = meanHu(infarct.hu, infarct.size, 0.385, 0.52, 0.015);
    expect(low).toBeLessThan(32);

    const hemorrhage = makeSlice("头颅（平扫）", 1, 3, [
      { cx: 0.62, cy: 0.47, r: 0.055, slice: 1, targetHu: 65 },
    ]);
    const high = meanHu(hemorrhage.hu, hemorrhage.size, 0.62, 0.47, 0.015);
    expect(high).toBeGreaterThan(50);
  });

  it("同一输入可复现（可追溯原则），且邻层病灶密度衰减", () => {
    // 病灶放在远离脑室的外周白质区，避免解剖基线干扰密度比较。
    const f = [{ cx: 0.3, cy: 0.3, r: 0.05, slice: 1, targetHu: 22 }];
    const a = makeSlice("头颅（平扫）", 1, 3, f);
    const b = makeSlice("头颅（平扫）", 1, 3, f);
    expect(Array.from(a.hu)).toEqual(Array.from(b.hu));
    // 邻层（slice 0 距病灶层 1 层）受 45% 强度影响：中心密度高于全强度灶。
    const full = meanHu(a.hu, a.size, 0.3, 0.3, 0.015);
    const near = makeSlice("头颅（平扫）", 0, 3, f);
    const adjacent = meanHu(near.hu, near.size, 0.3, 0.3, 0.015);
    expect(adjacent).toBeGreaterThan(full);
  });

  it("所有示例检查的体模均可生成且非空", () => {
    for (const s of CT_STUDIES) {
      for (let i = 0; i < s.sliceCount; i++) {
        const { hu } = makeSlice(s.bodyPart, i, s.sliceCount, s.findings);
        expect(hu.length).toBe(384 * 384);
        expect(hu.some((v) => v !== 0)).toBe(true);
      }
    }
  });
});

describe("窗宽窗位映射（applyWindow）", () => {
  it("线性映射与端点截断", () => {
    // 脑窗 WW80/WL40：范围 [0, 80]
    expect(applyWindow(40, 80, 40)).toBeCloseTo(127.5, 0);
    expect(applyWindow(0, 80, 40)).toBe(0);
    expect(applyWindow(80, 80, 40)).toBe(255);
    expect(applyWindow(-1000, 80, 40)).toBe(0); // 低于窗截断
    expect(applyWindow(1200, 80, 40)).toBe(255); // 高于窗截断
  });

  it("肺窗下肺实质可见而脑窗下全黑（读片窗的意义）", () => {
    const lungHu = -820;
    expect(applyWindow(lungHu, 1500, -600)).toBeGreaterThan(30);
    expect(applyWindow(lungHu, 80, 40)).toBe(0);
  });
});
