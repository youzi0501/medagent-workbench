---
name: ct-preprocess
description: Use when a medical imaging task involves CT data preparation — windowing, reslicing, HU measurement or lesion marking. Produces traceable preprocessing artifacts (windowed exports, measurement tables) with the exact parameters recorded, so every downstream finding can be reproduced. Covers the standard readout windows (brain/lung/mediastinum/bone), HU sanity ranges per tissue, and slice/coordinate conventions that diagnostic code most often gets wrong.
---

# CT 预处理与窗宽窗位（ct-preprocess）

影像分析智能体的第一步：把 CT 数据整理成可读片、可测量的形态，并把
每一步参数记录成工件（原仓库“可复现运行”原则在医学侧的落法）。

## 何时使用

- 任务涉及 CT 图像的预处理、显示或测量（窗宽窗位、层间浏览、HU 取样）。
- 影像分析智能体产出“影像所见清单”之前的任何图像整理工作。

## 标准读片窗

| 窗 | 窗宽 (WW) | 窗位 (WL) | 用途 |
|---|---|---|---|
| 脑窗 | 80 | 40 | 脑实质、急性出血 |
| 肺窗 | 1500 | -600 | 肺实质、气胸 |
| 纵隔窗 | 400 | 40 | 纵隔、软组织 |
| 骨窗 | 2000 | 500 | 骨折、骨质 |

灰度映射：`g = clamp((HU - (WL - WW/2)) / WW, 0, 1)`。

## 常见错误类（代码能跑但读片是错的）

- 坐标约定混用：层面/行/列 与 x/y/z 直接相加比较。先声明约定再计算。
- HU 量纲丢失：resize/归一化后当作 HU 报数。测量一律回原始 HU 体数据。
- 窗位预设用反（WL 当 WW 用）：检查斜率符号与动态范围。
- 距离测量未记录像素间距（pixel spacing）：结果标注 mm 必须乘 spacing。
- 各向同性假设：层厚 5 mm 与面内 0.7 mm 混合时体积估算错误。

## 工件要求

每次预处理输出三件套：参数记录（WW/WL/插值方式/spacing）、窗位化导出
图像、测量值表（HU + mm），全部落在会话工件目录，供报告生成智能体引用。
