/**
 * 程序化 CT 体模：按检查部位合成一层 HU（Hounsfield Unit）影像数据。
 *
 * 真实 DICOM 解码超出本课程实践范围；这里用确定的几何 + 高斯噪声合成
 * 接近真实读片体验的灰度体模（颅骨/脑实质/脑室/病灶，或肺/纵隔/骨/
 * 结节），供影像工作站演示窗宽窗位、测量与智能体标注。支持每层多个
 * 病灶、每个病灶独立的目标密度（低密度梗死灶、高密度急性出血、磨玻璃
 * 或实性肺结节均可表达）。
 */

export interface PhantomSlice {
  /** 影像尺寸（正方形，像素）。 */
  size: number;
  /** 每像素 HU 值，行优先。 */
  hu: Float32Array;
}

/** 病灶定义：归一化坐标 + 目标 CT 值。 */
export interface PhantomFinding {
  cx: number;
  cy: number;
  r: number;
  slice: number;
  /** 病灶核心密度（HU）：脑梗死 ≈ 22、急性出血 ≈ 65、磨玻璃 ≈ -380、实性结节 ≈ -60。 */
  targetHu?: number;
}

/** 确定性伪随机（mulberry32）：同一 seed 同一层可复现，符合工件可追溯原则。 */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 两点距离场：到线段的最短距离（用于拉长病灶）。 */
function distToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  const t = lenSq === 0 ? 0 : Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  return Math.hypot(px - cx, py - cy);
}

/** 把一个软边圆形病灶混入 HU 数据：中心最接近 targetHu，向外渐变。 */
function blendLesion(
  hu: Float32Array,
  size: number,
  f: PhantomFinding,
  slice: number,
  sliceCount: number,
) {
  const strength = slice === f.slice ? 1 : Math.abs(slice - f.slice) === 1 ? 0.45 : 0;
  if (strength <= 0) return;
  const target = f.targetHu ?? 22;
  const lx = f.cx * size;
  const ly = f.cy * size;
  const lr = f.r * size;
  const soft = target < 0 ? 0.8 : 0.6; // 磨玻璃边缘更软，实性/出血略清
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - lx, y - ly);
      if (d >= lr * 1.35) continue;
      const t = Math.min(1, d / lr);
      const falloff = Math.max(0, 1 - t * t * soft);
      const i = y * size + x;
      hu[i] = hu[i] * (1 - falloff * strength) + target * falloff * strength;
    }
  }
  void sliceCount;
}

/** 头颅横断面体模：颅骨环 + 脑实质 + 脑室 + 若干病灶。 */
function headSlice(size: number, slice: number, lesions: PhantomFinding[] = []): PhantomSlice {
  const hu = new Float32Array(size * size);
  const rand = rng(0x5eed + slice);
  const c = size / 2;
  // 各解剖结构半径（占尺寸比例）随层面轻微变化，模拟不同扫描层。
  const skullOuter = size * (0.415 - slice * 0.008);
  const skullInner = size * 0.375;
  const brainR = skullInner - size * 0.004;
  const ventricleR = size * (0.05 + slice * 0.006);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - c, y - c);
      let v: number;
      if (d > skullOuter) {
        v = -1000; // 头周空气
      } else if (d > skullInner) {
        v = 1100 + rand() * 140; // 颅板骨质
      } else {
        v = 36 + rand() * 4 - 2; // 脑实质
        // 脑室（双侧，前后拉长的“蝶形”）：CSF 密度。
        const vl = distToSegment(x, y, c - size * 0.13, c - size * 0.06, c - size * 0.07, c + size * 0.09);
        const vr = distToSegment(x, y, c + size * 0.07, c - size * 0.06, c + size * 0.13, c + size * 0.09);
        if (Math.min(vl, vr) < ventricleR) v = 6 + rand() * 3;
        // 脑沟伪影：外缘一圈蛛网膜下腔。
        else if (d > brainR * 0.93) v = 12 + rand() * 6;
      }
      hu[y * size + x] = v;
    }
  }
  for (const f of lesions) blendLesion(hu, size, f, slice, 3);
  return { size, hu };
}

/** 胸部横断面体模：双肺（含结节）+ 纵隔心影 + 脊柱骨。 */
function chestSlice(size: number, slice: number, lesions: PhantomFinding[] = []): PhantomSlice {
  const hu = new Float32Array(size * size);
  const rand = rng(0xc57 + slice);
  const c = size / 2;
  const bodyR = size * 0.46; // 胸廓软组织外缘
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (x - c) / bodyR;
      const ny = (y - c) / bodyR;
      let v: number;
      if (nx * nx + ny * ny > 1) {
        v = -1000; // 体周空气
      } else {
        v = 42 + rand() * 6; // 胸壁软组织
        // 双肺野：两个偏置椭圆，肺窗下才清晰。
        const lungL = Math.hypot((x - c + size * 0.17) / (size * 0.155), (y - c) / (size * 0.24));
        const lungR = Math.hypot((x - c - size * 0.17) / (size * 0.155), (y - c) / (size * 0.24));
        if (lungL < 1 || lungR < 1) v = -820 + rand() * 60; // 肺实质含气
        // 纵隔与心影：中央偏左前类圆。
        const med = Math.hypot((x - c + size * 0.02) / (size * 0.15), (y - c + size * 0.05) / (size * 0.13));
        if (med < 1) v = 40 + rand() * 8;
        // 脊柱：后中央骨结构。
        const spine = Math.hypot((x - c) / (size * 0.075), (y - c - size * 0.27) / (size * 0.06));
        if (spine < 1) v = 950 + rand() * 160;
        // 气管：前中线低密度圆。
        const airway = Math.hypot((x - c) / (size * 0.032), (y - c - size * 0.17) / (size * 0.032));
        if (airway < 1) v = -900 + rand() * 40;
      }
      hu[y * size + x] = v;
    }
  }
  for (const f of lesions) blendLesion(hu, size, f, slice, 3);
  return { size, hu };
}

/** 生成指定检查、指定层（0 起）的体模数据；所有病灶统一传入。 */
export function makeSlice(
  bodyPart: string,
  slice: number,
  sliceCount: number,
  findings: PhantomFinding[] = [],
): PhantomSlice {
  const size = 384;
  if (bodyPart.includes("胸")) return chestSlice(size, slice, findings);
  // 多层检查但病灶定位层在范围外时按第 1 层处理，保证体模非空。
  const s = Math.min(Math.max(0, slice), Math.max(0, sliceCount - 1));
  return headSlice(size, s, findings);
}

/** HU → 8 位灰度：线性窗宽窗位映射（放射读片的标准变换）。 */
export function applyWindow(hu: number, width: number, level: number): number {
  const lo = level - width / 2;
  const g = ((hu - lo) / width) * 255;
  return Math.max(0, Math.min(255, g));
}
