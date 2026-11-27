---
name: radiology-report
description: Use when writing, structuring or quality-controlling a radiology report (CT/MRI/X-ray), or when the report-generation agent drafts one. Enforces the two-section structure (检查所见 findings / 影像诊断 impression), template slot discipline, standardized measurements with units, findings-to-impression correspondence, and the disclaimer that the agent drafts while the physician signs. Never invents findings not present in the imaging agent's清单.
---

# 放射报告书写（radiology-report）

报告生成智能体与医生审核智能体共用的书写规范。

## 何时使用

- 起草结构化放射报告（含“AI 生成草稿”按钮触发的流程）。
- 质控一份报告草稿（所见与诊断是否一一对应、术语与单位是否规范）。

## 结构（两段式，缺一不可）

1. **检查所见（Findings）**：按解剖顺序描述；阳性所见在前、重要阴性
   所见在后；每个病灶必须带定位 + 大小（长径×短径 mm）+ 密度/信号
   特征；测量值来自 ct-preprocess 工件，不得凭记忆转写。
2. **影像诊断（Impression）**：与所见逐条对应；按重要性排序；
   需要随访时给出具体间隔（如“6–12 个月 CT 随访”）。

## 书写规则

- 术语规范化：使用标准放射学术语（“磨玻璃结节”而非“毛玻璃影”）。
- 禁止编造：只能引用影像分析智能体所见清单中存在的条目；清单外
  发现一律回到影像端确认，不允许在报告端“补充”。
- 单位与数值：大小 mm、密度 HU、间隔月；范围用波浪号（12×9 mm）。
- 置信度：不做定性结论的地方写“可能/考虑”，不给概率数字。
- 免责边界：草稿页脚固定声明——草稿由智能体辅助生成，签发权在医师。

## 质控清单（医生审核智能体执行）

- [ ] 所见与诊断条目一一对应，无遗漏、无多余
- [ ] 每个测量值可在工件表中回溯
- [ ] 术语符合模板与规范用语
- [ ] 随访建议具体（检查方式 + 间隔）
- [ ] 无与临床信息矛盾的表述
