/**
 * 医学智能体桌面工作台 — 领域数据层。
 *
 * 定义辅助诊断流水线上的医学智能体、结构化报告模板与 CT 检查数据。
 * 原仓库（Open Science Desktop）以“科研会话”为中心；重构后以“一次
 * 辅助诊断流程”为中心：预检分诊 → 影像分析 → 诊断建议 → 报告生成 →
 * 医生审核，每一环对应一个可配置的智能体。
 */

/** 智能体在流水线中的角色。 */
export type AgentRole = "triage" | "imaging" | "diagnosis" | "report" | "review";

export interface MedicalAgent {
  id: string;
  role: AgentRole;
  /** 展示名称（各语言界面下保持中文医学术语原样）。 */
  name: string;
  /** 一句话职责。 */
  summary: string;
  /** 输入工件。 */
  inputs: string[];
  /** 输出工件。 */
  outputs: string[];
  /** 默认绑定的模型（与运行时模型目录对接）。 */
  model: string;
  /** 系统提示词（可编辑，保存到工作区）。 */
  prompt: string;
  /** 可调用的工具/技能。 */
  tools: string[];
  /** 主题色（CSS 变量值），用于流程图与卡片描边。 */
  color: string;
}

/** 医学辅助诊断流水线：按执行顺序排列。 */
export const MEDICAL_AGENTS: MedicalAgent[] = [
  {
    id: "agent-triage",
    role: "triage",
    name: "预检分诊智能体",
    summary: "读取申请单与患者信息，核对检查部位与禁忌证，生成结构化预检摘要。",
    inputs: ["检查申请单", "患者信息"],
    outputs: ["预检摘要", "流程任务清单"],
    model: "medgemma",
    prompt:
      "你是放射科预检分诊助手。阅读检查申请单，核对患者年龄、性别、临床诊断与检查部位是否一致，" +
      "标记妊娠、肾功能不全等对比剂禁忌风险，输出结构化预检摘要与待办清单。不给出诊断结论。",
    tools: ["申请单解析", "禁忌证知识库"],
    color: "#0e7490",
  },
  {
    id: "agent-imaging",
    role: "imaging",
    name: "影像分析智能体",
    summary: "对 CT 序列执行预处理与病灶检出，输出带坐标的影像所见清单。",
    inputs: ["CT 序列", "预检摘要"],
    outputs: ["影像所见清单", "病灶标注坐标"],
    model: "medgemma",
    prompt:
      "你是医学影像分析助手。按读片规范逐层浏览 CT 序列：先整体后局部，先平扫后增强。" +
      "对每个可疑病灶记录所在层面、位置、大小（长径×短径，mm）、密度（HU 值）与边缘特征，" +
      "输出结构化所见清单。仅描述客观所见，不做定性诊断。",
    tools: ["CT 预处理", "窗宽窗位调节", "病灶检出", "HU 测量"],
    color: "#0f766e",
  },
  {
    id: "agent-diagnosis",
    role: "diagnosis",
    name: "诊断建议智能体",
    summary: "结合临床信息与影像所见，给出鉴别诊断建议与置信度，附循证依据。",
    inputs: ["影像所见清单", "临床信息"],
    outputs: ["鉴别诊断建议", "循证依据引用"],
    model: "medgemma",
    prompt:
      "你是放射科诊断建议助手。基于影像所见与临床信息列出不超过 3 项鉴别诊断，" +
      "按可能性排序并给出置信度（高/中/低），每项附诊断依据与建议的进一步检查。" +
      "所有结论必须可追溯到具体影像所见，输出供医生参考，不作为最终诊断。",
    tools: ["医学指南检索", "鉴别诊断知识库"],
    color: "#7c3aed",
  },
  {
    id: "agent-report",
    role: "report",
    name: "报告生成智能体",
    summary: "按报告模板将影像所见与诊断建议整理为结构化报告草稿。",
    inputs: ["影像所见清单", "诊断建议", "报告模板"],
    outputs: ["报告草稿（检查所见 + 影像诊断）"],
    model: "qwen2.5-med",
    prompt:
      "你是放射报告书写助手。严格按所选模板生成报告：检查所见按解剖顺序描述，" +
      "使用规范医学术语，阳性所见在前、重要阴性所见在后；影像诊断与所见一一对应，" +
      "必要时给出建议复查间隔。生成后自检术语一致性。",
    tools: ["报告模板库", "术语规范化"],
    color: "#b45309",
  },
  {
    id: "agent-review",
    role: "review",
    name: "医生审核智能体",
    summary: "对报告草稿执行质控校验（遗漏、矛盾、术语），提示需医生复核的项目。",
    inputs: ["报告草稿"],
    outputs: ["质控意见", "复核标记"],
    model: "qwen2.5-med",
    prompt:
      "你是报告质控助手。逐条核对报告草稿：所见与诊断是否一一对应，测量值单位是否规范，" +
      "是否存在描述矛盾或遗漏检查部位，是否符合模板结构。输出质控意见清单并标注需人工复核处。" +
      "最终签发权始终归医生。",
    tools: ["质控规则库", "术语校验"],
    color: "#be123c",
  },
];

/** CT 窗宽窗位预设：放射科常规读片窗。 */
export interface WindowPreset {
  id: string;
  name: string;
  /** 窗宽（Window Width，HU）。 */
  width: number;
  /** 窗位（Window Level，HU）。 */
  level: number;
}

export const WINDOW_PRESETS: WindowPreset[] = [
  { id: "brain", name: "脑窗", width: 80, level: 40 },
  { id: "lung", name: "肺窗", width: 1500, level: -600 },
  { id: "mediastinum", name: "纵隔窗", width: 400, level: 40 },
  { id: "soft-tissue", name: "软组织窗", width: 350, level: 50 },
  { id: "bone", name: "骨窗", width: 2000, level: 500 },
];

/** 按检查部位给出适用的窗预设：头颅看脑窗/软组织/骨，胸部看肺/纵隔/骨。
 *  窗位本质是显示映射，任何窗理论上可用于任何部位，但读片预设按部位
 *  分工提供，避免“头颅出现肺窗”的误导（首个为该部位的默认窗）。 */
export function presetsForBodyPart(bodyPart: string): WindowPreset[] {
  const byId = Object.fromEntries(WINDOW_PRESETS.map((w) => [w.id, w]));
  if (bodyPart.includes("胸")) {
    return [byId.lung, byId.mediastinum, byId.bone];
  }
  if (bodyPart.includes("腹")) {
    return [byId["soft-tissue"], byId.mediastinum, byId.bone];
  }
  return [byId.brain, byId["soft-tissue"], byId.bone];
}

/** 病灶标注：智能体检出结果的可视化。 */
export interface Finding {
  id: string;
  /** 病灶中心（影像坐标系，0–1 归一化）。 */
  cx: number;
  cy: number;
  /** 病灶半径（归一化）。 */
  r: number;
  /** 层面索引。 */
  slice: number;
  finding: string;
  /** 长径×短径（mm）。 */
  size: string;
  /** 平均 CT 值（HU）。 */
  hu: number;
  confidence: "high" | "medium" | "low";
  /** 体模渲染用的目标密度（HU）；缺省为低密度软化灶。 */
  targetHu?: number;
}

export interface CtStudy {
  id: string;
  patientName: string;
  patientId: string;
  /** 年龄与性别（展示用）。 */
  demographic: string;
  modality: string;
  bodyPart: string;
  clinicalHistory: string;
  studyDate: string;
  /** 标称层厚（mm）。 */
  sliceThickness: number;
  sliceCount: number;
  /** 智能体影像分析产出的所见。 */
  findings: Finding[];
  /** 真实影像（相对 public 的 URL，如 /ct/x.png）；无则用合成体模。 */
  imageUrl?: string;
  /** 用户上传图像的 dataURL（本地会话内有效）。 */
  dataUrl?: string;
  /** 面内像素间距（mm/px），测量换算用；缺省为体模标称 0.68。 */
  mmPerPx?: number;
  /** 数据来源标注（公开数据集署名）。 */
  source?: string;
}

/** 演示用检查数据：八例覆盖常见教学场景——缺血与出血性病变、阳性与
 *  阴性读片、单发与多发灶、头颅与胸部、门诊与体检来源。 */
export const CT_STUDIES: CtStudy[] = [
  {
    id: "CT-2026-1029",
    patientName: "示例患者 甲",
    patientId: "P1002101",
    demographic: "男，67 岁",
    modality: "CT",
    bodyPart: "头颅（平扫）",
    clinicalHistory: "突发右侧肢体无力伴言语不清 3 小时。",
    studyDate: "2026-10-29 08:42",
    sliceThickness: 5,
    sliceCount: 3,
    findings: [
      {
        id: "F1",
        cx: 0.385,
        cy: 0.52,
        r: 0.052,
        slice: 1,
        finding: "左侧基底节区椭圆形稍低密度影，边缘欠清",
        size: "12×9 mm",
        hu: 24,
        confidence: "high",
        targetHu: 22,
      },
      {
        id: "F2",
        cx: 0.63,
        cy: 0.36,
        r: 0.028,
        slice: 2,
        finding: "右侧侧脑室旁点状钙化灶",
        size: "3×3 mm",
        hu: 142,
        confidence: "medium",
        targetHu: 140,
      },
    ],
  },
  {
    id: "CT-2026-1103",
    patientName: "示例患者 丁",
    patientId: "P1002418",
    demographic: "男，42 岁",
    modality: "CT",
    bodyPart: "头颅（平扫）",
    clinicalHistory: "头部外伤后头痛伴呕吐 2 小时。",
    studyDate: "2026-11-03 14:10",
    sliceThickness: 5,
    sliceCount: 3,
    findings: [
      {
        id: "F1",
        cx: 0.62,
        cy: 0.47,
        r: 0.058,
        slice: 1,
        finding: "右侧基底节区类圆形高密度影，边界清楚，周围可见低密度水肿带",
        size: "16×14 mm",
        hu: 64,
        confidence: "high",
        targetHu: 65,
      },
    ],
  },
  {
    id: "CT-2026-1105",
    patientName: "示例患者 戊",
    patientId: "P1002450",
    demographic: "女，35 岁",
    modality: "CT",
    bodyPart: "头颅（平扫）",
    clinicalHistory: "体检头颅 CT，无神经系统症状。",
    studyDate: "2026-11-05 09:05",
    sliceThickness: 5,
    sliceCount: 3,
    findings: [],
  },
  {
    id: "CT-2026-1108",
    patientName: "示例患者 己",
    patientId: "P1002487",
    demographic: "男，78 岁",
    modality: "CT",
    bodyPart: "头颅（平扫）",
    clinicalHistory: "头晕伴记忆力下降半年。",
    studyDate: "2026-11-08 10:30",
    sliceThickness: 5,
    sliceCount: 3,
    findings: [
      {
        id: "F1",
        cx: 0.36,
        cy: 0.44,
        r: 0.034,
        slice: 1,
        finding: "左侧放射冠小圆形低密度灶",
        size: "7×6 mm",
        hu: 20,
        confidence: "medium",
        targetHu: 20,
      },
      {
        id: "F2",
        cx: 0.655,
        cy: 0.56,
        r: 0.03,
        slice: 1,
        finding: "右侧基底节区小圆形低密度灶",
        size: "6×5 mm",
        hu: 22,
        confidence: "medium",
        targetHu: 22,
      },
    ],
  },
  {
    id: "CT-2026-1030",
    patientName: "示例患者 乙",
    patientId: "P1002247",
    demographic: "女，54 岁",
    modality: "CT",
    bodyPart: "头颅（平扫）",
    clinicalHistory: "头晕伴步态不稳 1 周，既往高血压病史。",
    studyDate: "2026-10-30 10:15",
    sliceThickness: 5,
    sliceCount: 3,
    findings: [
      {
        id: "F1",
        cx: 0.62,
        cy: 0.58,
        r: 0.034,
        slice: 1,
        finding: "右侧小脑半球斑片状低密度影",
        size: "8×7 mm",
        hu: 21,
        confidence: "medium",
        targetHu: 21,
      },
    ],
  },
  {
    id: "CT-2026-1031",
    patientName: "示例患者 丙",
    patientId: "P1002312",
    demographic: "男，48 岁",
    modality: "CT",
    bodyPart: "胸部（平扫）",
    clinicalHistory: "体检发现右肺结节，复查。",
    studyDate: "2026-10-31 09:30",
    sliceThickness: 3,
    sliceCount: 3,
    findings: [
      {
        id: "F1",
        cx: 0.58,
        cy: 0.44,
        r: 0.03,
        slice: 1,
        finding: "右肺上叶磨玻璃结节，边缘清楚",
        size: "6×5 mm",
        hu: -320,
        confidence: "medium",
        targetHu: -380,
      },
    ],
  },
  {
    id: "CT-2026-1110",
    patientName: "示例患者 庚",
    patientId: "P1002523",
    demographic: "男，55 岁",
    modality: "CT",
    bodyPart: "胸部（平扫）",
    clinicalHistory: "咳嗽 1 月，吸烟 30 年。",
    studyDate: "2026-11-10 15:20",
    sliceThickness: 3,
    sliceCount: 3,
    findings: [
      {
        id: "F1",
        cx: 0.44,
        cy: 0.4,
        r: 0.035,
        slice: 1,
        finding: "左肺上叶实性结节，边缘可见浅分叶",
        size: "9×8 mm",
        hu: -35,
        confidence: "high",
        targetHu: -50,
      },
      {
        id: "F2",
        cx: 0.5,
        cy: 0.62,
        r: 0.02,
        slice: 2,
        finding: "隆突下钙化淋巴结",
        size: "4×4 mm",
        hu: 138,
        confidence: "medium",
        targetHu: 130,
      },
    ],
  },
  {
    id: "CT-2026-1112",
    patientName: "示例患者 辛",
    patientId: "P1002544",
    demographic: "女，61 岁",
    modality: "CT",
    bodyPart: "胸部（平扫）",
    clinicalHistory: "刺激性干咳 2 周。",
    studyDate: "2026-11-12 08:55",
    sliceThickness: 3,
    sliceCount: 3,
    findings: [
      {
        id: "F1",
        cx: 0.6,
        cy: 0.52,
        r: 0.026,
        slice: 1,
        finding: "右肺中叶磨玻璃结节",
        size: "5×5 mm",
        hu: -390,
        confidence: "low",
        targetHu: -420,
      },
    ],
  },
  {
    id: "CT-REAL-693",
    patientName: "公开数据集 · 胸部",
    patientId: "NEMA-693",
    demographic: "公开教学数据",
    modality: "CT",
    bodyPart: "胸部（真实 CT）",
    clinicalHistory:
      "真实 DICOM 数据（pydicom-data，MIT 许可）：NEMA 经典胸部 CT，512×512，层厚 5 mm，像素间距 0.479 mm。全动态范围导出，可用窗预设调节观察。",
    studyDate: "—",
    sliceThickness: 5,
    sliceCount: 1,
    findings: [],
    imageUrl: "/ct/real-chest-full.png",
    mmPerPx: 0.4785,
    source: "pydicom-data（NEMA 示例数据）",
  },
  {
    id: "CT-REAL-ABD",
    patientName: "公开数据集 · 腹部",
    patientId: "PANCREAS",
    demographic: "公开教学数据",
    modality: "CT",
    bodyPart: "腹部（真实 CT）",
    clinicalHistory:
      "真实 DICOM 数据（pydicom-data，MIT 许可）：腹部 CT（胰腺层面），512×512，像素间距 0.859 mm。全动态范围导出，建议软组织窗观察。",
    studyDate: "—",
    sliceThickness: 5,
    sliceCount: 1,
    findings: [],
    imageUrl: "/ct/real-abdomen-full.png",
    mmPerPx: 0.8594,
    source: "pydicom-data（DICOM 标准补充示例）",
  },
  {
    id: "CT-REAL-ECT",
    patientName: "公开数据集 · 头颅",
    patientId: "ECT-SUPPL",
    demographic: "公开教学数据",
    modality: "CT",
    bodyPart: "头颅（真实 CT）",
    clinicalHistory:
      "真实 DICOM 数据（pydicom-data，MIT 许可）：DICOM 标准增强 CT 补充示例，512×512，取第 1 帧。图像较稀疏，供对比教学。",
    studyDate: "—",
    sliceThickness: 5,
    sliceCount: 1,
    findings: [],
    imageUrl: "/ct/real-ect-f1.png",
    source: "pydicom-data（DICOM 标准补充示例）",
  },
  {
    id: "CT-REAL-FILM",
    patientName: "外源胶片 · 头颅",
    patientId: "FILM-DEID",
    demographic: "已脱敏",
    modality: "CT",
    bodyPart: "头颅（真实胶片翻拍）",
    clinicalHistory:
      "临床胶片手机翻拍（用户提供，已脱敏）：从 20 余幅断层网格中自动裁出含病灶的单一层面，左侧颞枕叶区类圆形高密度灶。用于测试医学模型对非数据集来源真实图像的泛化能力。",
    studyDate: "—",
    sliceThickness: 5,
    sliceCount: 1,
    findings: [],
    imageUrl: "/ct/real-film-slice.png",
    source: "外源胶片翻拍（脱敏）",
  },
];

/** 报告生命周期状态。 */
export type ReportStatus = "draft" | "pending-review" | "signed";

export interface ReportTemplate {
  id: string;
  name: string;
  bodyPart: string;
  /** 检查所见段落骨架，{…} 为智能体填充槽位。 */
  findingsSkeleton: string;
  /** 影像诊断段落骨架。 */
  impressionSkeleton: string;
}

export const REPORT_TEMPLATES: ReportTemplate[] = [
  {
    id: "tpl-brain-plain",
    name: "头颅 CT 平扫",
    bodyPart: "头颅",
    findingsSkeleton:
      "头颅形态如常，脑实质密度{密度描述}，中线结构居中。{病灶描述}脑室系统{脑室描述}，脑沟、脑裂、脑池{脑外间隙描述}。颅骨骨质{骨质描述}。",
    impressionSkeleton: "{诊断意见}。",
  },
  {
    id: "tpl-brain-trauma",
    name: "头颅 CT 平扫（外伤）",
    bodyPart: "头颅",
    findingsSkeleton:
      "头颅形态如常，脑实质密度{密度描述}，中线结构{中线描述}。{病灶描述}脑室系统{脑室描述}，脑沟、脑裂、脑池{脑外间隙描述}。颅骨骨质{骨质描述}，头皮软组织{头皮描述}。",
    impressionSkeleton: "{诊断意见}。",
  },
  {
    id: "tpl-chest-plain",
    name: "胸部 CT 平扫",
    bodyPart: "胸部",
    findingsSkeleton:
      "胸廓对称，气管及主支气管通畅。双肺纹理{肺纹理描述}，{病灶描述}。肺门不大，纵隔居中，其内{淋巴结描述}。心影大小如常，双侧胸腔{胸腔描述}。胸壁软组织及骨质{胸壁描述}。",
    impressionSkeleton: "{诊断意见}。",
  },
  {
    id: "tpl-abdomen-plain",
    name: "腹部 CT 平扫",
    bodyPart: "腹部",
    findingsSkeleton:
      "肝脏大小、形态如常，实质密度{肝脏描述}。胆囊{胆囊描述}，胰腺{胰腺描述}，脾脏{脾脏描述}。双肾{肾脏描述}，双侧肾盂、输尿管未见扩张。腹腔及腹膜后{腹膜后描述}。",
    impressionSkeleton: "{诊断意见}。",
  },
];

export interface Report {
  id: string;
  studyId: string;
  patientName: string;
  patientId: string;
  templateId: string;
  examName: string;
  findings: string;
  impression: string;
  status: ReportStatus;
  /** 各智能体环节完成情况，用于流程页与报告页联动展示。 */
  agentSteps: { role: AgentRole; done: boolean }[];
  createdAt: string;
  signedBy?: string;
}

/** 初始报告列表：六份覆盖三种状态与阴性/阳性病例，演示完整生命周期。 */
export const INITIAL_REPORTS: Report[] = [
  {
    id: "R-2026-1101",
    studyId: "CT-2026-1029",
    patientName: "示例患者 甲",
    patientId: "P1002101",
    templateId: "tpl-brain-plain",
    examName: "头颅 CT 平扫",
    findings:
      "头颅形态如常，脑实质密度左侧基底节区可见椭圆形稍低密度影（12×9 mm，CT 值约 24 HU），边缘欠清，余脑实质密度未见明显异常，中线结构居中。脑室系统大小、形态如常，脑沟、脑裂、脑池未见增宽。颅骨骨质结构完整，未见明确骨折征象。",
    impression: "左侧基底节区腔隙性脑梗死灶，建议结合 MRI 进一步检查。",
    status: "pending-review",
    agentSteps: [
      { role: "triage", done: true },
      { role: "imaging", done: true },
      { role: "diagnosis", done: true },
      { role: "report", done: true },
      { role: "review", done: true },
    ],
    createdAt: "2026-10-29 09:20",
  },
  {
    id: "R-2026-1113",
    studyId: "CT-2026-1103",
    patientName: "示例患者 丁",
    patientId: "P1002418",
    templateId: "tpl-brain-trauma",
    examName: "头颅 CT 平扫（外伤）",
    findings:
      "头颅形态如常，脑实质密度右侧基底节区可见类圆形高密度影（16×14 mm，CT 值约 64 HU），边界清楚，周围可见环形低密度水肿带，余脑实质密度未见明显异常，中线结构居中。脑室系统大小、形态如常，脑沟、脑裂、脑池未见增宽。颅骨骨质结构完整，头皮软组织未见肿胀。",
    impression: "右侧基底节区脑出血（急性期）伴周围水肿，建议临床密切随访复查。",
    status: "pending-review",
    agentSteps: [
      { role: "triage", done: true },
      { role: "imaging", done: true },
      { role: "diagnosis", done: true },
      { role: "report", done: true },
      { role: "review", done: false },
    ],
    createdAt: "2026-11-03 15:02",
  },
  {
    id: "R-2026-1115",
    studyId: "CT-2026-1105",
    patientName: "示例患者 戊",
    patientId: "P1002450",
    templateId: "tpl-brain-plain",
    examName: "头颅 CT 平扫",
    findings:
      "头颅形态如常，脑实质密度均匀，未见异常密度影，中线结构居中。脑室系统大小、形态如常，脑沟、脑裂、脑池未见增宽及变窄。颅骨骨质结构完整，未见明确骨折征象。",
    impression: "头颅 CT 平扫颅内未见异常。",
    status: "signed",
    agentSteps: [
      { role: "triage", done: true },
      { role: "imaging", done: true },
      { role: "diagnosis", done: true },
      { role: "report", done: true },
      { role: "review", done: true },
    ],
    createdAt: "2026-11-05 10:40",
    signedBy: "王医师",
  },
  {
    id: "R-2026-1102",
    studyId: "CT-2026-1031",
    patientName: "示例患者 丙",
    patientId: "P1002312",
    templateId: "tpl-chest-plain",
    examName: "胸部 CT 平扫",
    findings:
      "胸廓对称，气管及主支气管通畅。右肺上叶可见磨玻璃结节（6×5 mm，CT 值约 -320 HU），边缘清楚。双肺纹理走行自然，肺门不大，纵隔居中，其内未见肿大淋巴结。双侧胸腔未见积液征象。",
    impression: "右肺上叶磨玻璃结节，建议 6–12 个月 CT 随访复查。",
    status: "draft",
    agentSteps: [
      { role: "triage", done: true },
      { role: "imaging", done: true },
      { role: "diagnosis", done: true },
      { role: "report", done: false },
      { role: "review", done: false },
    ],
    createdAt: "2026-10-31 10:02",
  },
  {
    id: "R-2026-1117",
    studyId: "CT-2026-1112",
    patientName: "示例患者 辛",
    patientId: "P1002544",
    templateId: "tpl-chest-plain",
    examName: "胸部 CT 平扫",
    findings:
      "胸廓对称，气管及主支气管通畅。右肺中叶可见磨玻璃结节（5×5 mm，CT 值约 -390 HU），密度浅淡。双肺纹理走行自然，肺门不大，纵隔居中，其内未见肿大淋巴结。双侧胸腔未见积液征象。",
    impression: "待完善：右肺中叶淡薄磨玻璃影，建议薄层 CT 靶重建进一步评估。",
    status: "draft",
    agentSteps: [
      { role: "triage", done: true },
      { role: "imaging", done: true },
      { role: "diagnosis", done: false },
      { role: "report", done: false },
      { role: "review", done: false },
    ],
    createdAt: "2026-11-12 09:31",
  },
  {
    id: "R-2026-1088",
    studyId: "CT-2026-1030",
    patientName: "示例患者 乙",
    patientId: "P1002247",
    templateId: "tpl-brain-plain",
    examName: "头颅 CT 平扫",
    findings:
      "头颅形态如常，右侧小脑半球斑片状低密度影（8×7 mm，CT 值约 21 HU），余脑实质密度未见明显异常，中线结构居中。脑室系统大小、形态如常，脑沟、脑裂、脑池未见增宽。颅骨骨质结构完整。",
    impression: "右侧小脑半球腔隙性梗死灶可能，建议结合临床及 MRI 检查。",
    status: "signed",
    agentSteps: [
      { role: "triage", done: true },
      { role: "imaging", done: true },
      { role: "diagnosis", done: true },
      { role: "report", done: true },
      { role: "review", done: true },
    ],
    createdAt: "2026-10-30 11:00",
    signedBy: "王医师",
  },
];

export function statusLabel(status: ReportStatus): string {
  switch (status) {
    case "draft":
      return "草稿";
    case "pending-review":
      return "待审核";
    case "signed":
      return "已签发";
  }
}

/** 流水线执行日志的每一行。 */
export interface PipelineLogEntry {
  agentId: string;
  at: string;
  text: string;
  kind: "info" | "ok" | "warn";
}
