import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Crosshair, Ruler, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import { cn } from "@/lib/cn";
import { applyWindow, makeSlice, type PhantomSlice } from "./phantom";
import { presetsForBodyPart, type CtStudy } from "./data";
import { assetUrl } from "./vscode";
import css from "./Medical.module.css";

/** 影像坐标 → 屏幕坐标的显示比例（mm/px，体模标称；真实数据用 study.mmPerPx）。 */
const MM_PER_PX = 0.68;

/**
 * CT 影像查看器：窗宽窗位、缩放平移、HU 探笔与距离测量。
 *
 * 渲染走两层 canvas：底层把 HU 体模按当前窗宽窗位栅格化，上层画
 * 缩放/平移后的影像与标注、测量线，互不干扰，调窗时只重栅格化一次。
 * 窗预设按检查部位给出（头颅：脑窗/软组织/骨窗；胸部：肺窗/纵隔/骨窗），
 * 切换检查时回到该部位的默认窗并重置视图。
 */
export function CtViewer({
  study,
  slice,
  findingsOverlay,
}: {
  study: CtStudy;
  slice: number;
  findingsOverlay: boolean;
}) {
  const { t } = useTranslation("pages");
  const baseRef = useRef<HTMLCanvasElement | null>(null);
  const viewRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const presets = useMemo(() => presetsForBodyPart(study.bodyPart), [study.bodyPart]);
  const [width, setWidth] = useState(presets[0].width);
  const [level, setLevel] = useState(presets[0].level);
  const [preset, setPreset] = useState(presets[0].id);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [hoverHu, setHoverHu] = useState<number | null>(null);
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(null);
  const [measuring, setMeasuring] = useState(false);
  /** 测量的两端（影像像素坐标）。 */
  const [measure, setMeasure] = useState<{ a: { x: number; y: number }; b?: { x: number; y: number } } | null>(null);
  const panDrag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  const sliceData = useMemo(
    () => makeSlice(study.bodyPart, slice, study.sliceCount, study.findings),
    [study, slice],
  );

  // 图像源（真实 DICOM 导出或用户上传）：加载后转伪 HU，复用整条调窗管线。
  const imageSrc = study.dataUrl ?? (study.imageUrl ? assetUrl(study.imageUrl) : undefined);
  const isImageStudy = !!imageSrc;
  const [imgSlice, setImgSlice] = useState<PhantomSlice | null>(null);
  useEffect(() => {
    setImgSlice(null);
    if (!imageSrc) return;
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (cancelled) return;
      // 方形画布居中 letterbox，接回现有方形渲染管线。
      const size = Math.max(img.width, img.height);
      const cv = document.createElement("canvas");
      cv.width = size;
      cv.height = size;
      const ctx = cv.getContext("2d");
      if (!ctx) return;
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, size, size);
      ctx.drawImage(img, (size - img.width) / 2, (size - img.height) / 2);
      const data = ctx.getImageData(0, 0, size, size).data;
      const hu = new Float32Array(size * size);
      // 8 位灰度 → 伪 HU（0..255 → -1000..+1000）：导出/上传的图像已含
      // 窗位信息，这里给交互调窗一个可用的动态范围，读值为相对参考。
      for (let i = 0; i < hu.length; i++) {
        const g = (data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2]) / 3;
        hu[i] = (g / 255) * 2000 - 1000;
      }
      setImgSlice({ size, hu });
    };
    img.src = imageSrc;
    return () => {
      cancelled = true;
    };
  }, [imageSrc]);

  const activeSlice = imgSlice ?? sliceData;
  const mmPerPx = study.mmPerPx ?? MM_PER_PX;

  // 切换检查：回到该部位的默认窗，并重置缩放/平移/测量。
  useEffect(() => {
    const p = presetsForBodyPart(study.bodyPart)[0];
    setPreset(p.id);
    setWidth(p.width);
    setLevel(p.level);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setMeasure(null);
  }, [study.id, study.bodyPart]);

  // 栅格化：HU → 灰度 ImageData（只在数据或窗宽窗位变化时执行）。
  useEffect(() => {
    const canvas = baseRef.current;
    if (!canvas) return;
    const { size, hu } = activeSlice;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const img = ctx.createImageData(size, size);
    for (let i = 0; i < hu.length; i++) {
      const g = applyWindow(hu[i], width, level);
      img.data[i * 4] = g;
      img.data[i * 4 + 1] = g;
      img.data[i * 4 + 2] = g;
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }, [activeSlice, width, level]);

  // 查看层：按缩放/平移绘制栅格影像 + 标注 + 测量线。
  const draw = useCallback(() => {
    const view = viewRef.current;
    const base = baseRef.current;
    const wrap = wrapRef.current;
    if (!view || !base || !wrap) return;
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    view.width = w;
    view.height = h;
    const ctx = view.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, w, h);
    const fitted = Math.min(w, h) * 0.94 * zoom;
    const dx = (w - fitted) / 2 + pan.x;
    const dy = (h - fitted) / 2 + pan.y;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(base, dx, dy, fitted, fitted);
    // 标注：智能体检出的病灶（影像归一化坐标 → 画布）。
    if (findingsOverlay && !isImageStudy) {
      ctx.lineWidth = 2;
      ctx.font = "12px system-ui, sans-serif";
      for (const f of study.findings) {
        if (f.slice !== slice) continue;
        const cx = dx + f.cx * fitted;
        const cy = dy + f.cy * fitted;
        const r = Math.max(10, f.r * fitted * 1.6);
        ctx.strokeStyle = f.confidence === "high" ? "#22d3ee" : "#fbbf24";
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = ctx.strokeStyle as string;
        ctx.fillText(f.id, cx + r + 5, cy - r - 5);
      }
    }
    // 测量线 + 端点。
    if (measure?.a) {
      const toCanvas = (p: { x: number; y: number }) => ({
        x: dx + (p.x / activeSlice.size) * fitted,
        y: dy + (p.y / activeSlice.size) * fitted,
      });
      const a = toCanvas(measure.a);
      const b = measure.b ? toCanvas(measure.b) : null;
      ctx.strokeStyle = "#4ade80";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      if (b) ctx.lineTo(b.x, b.y);
      else ctx.lineTo(a.x + 1, a.y + 1);
      ctx.stroke();
      for (const p of [a, b]) {
        if (!p) continue;
        ctx.fillStyle = "#4ade80";
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }, [zoom, pan, findingsOverlay, study, slice, measure, activeSlice, isImageStudy]);

  useEffect(() => {
    draw();
  }, [draw]);

  useEffect(() => {
    const onResize = () => draw();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [draw]);

  const canvasPos = (e: React.MouseEvent): { x: number; y: number } | null => {
    const view = viewRef.current;
    const wrap = wrapRef.current;
    if (!view || !wrap) return null;
    const rect = view.getBoundingClientRect();
    const fitted = Math.min(rect.width, rect.height) * 0.94 * zoom;
    const dx = (rect.width - fitted) / 2 + pan.x;
    const dy = (rect.height - fitted) / 2 + pan.y;
    const x = ((e.clientX - rect.left - dx) / fitted) * activeSlice.size;
    const y = ((e.clientY - rect.top - dy) / fitted) * activeSlice.size;
    if (x < 0 || y < 0 || x >= activeSlice.size || y >= activeSlice.size) return null;
    return { x, y };
  };

  const onCanvasClick = (e: React.MouseEvent) => {
    if (!measuring) return;
    const p = canvasPos(e);
    if (!p) return;
    setMeasure((m) => (!m || m.b ? { a: p } : { ...m, b: p }));
  };

  const onMouseMove = (e: React.MouseEvent) => {
    if (panDrag.current) {
      const d = panDrag.current;
      setPan({ x: d.px + (e.clientX - d.x), y: d.py + (e.clientY - d.y) });
      return;
    }
    const p = canvasPos(e);
    setHoverPos(p ? { x: e.clientX, y: e.clientY } : null);
    setHoverHu(p ? Math.round(activeSlice.hu[Math.floor(p.y) * activeSlice.size + Math.floor(p.x)]) : null);
  };

  const applyPreset = (id: string) => {
    const p = presets.find((w) => w.id === id);
    if (!p) return;
    setPreset(p.id);
    setWidth(p.width);
    setLevel(p.level);
  };

  const measureMm = measure?.b
    ? Math.hypot(measure.b.x - measure.a.x, measure.b.y - measure.a.y) * mmPerPx
    : null;

  return (
    <div className={css.viewerRoot}>
      <div className={css.viewerToolbar}>
        <div className={css.windowPresets}>
          {presets.map((p) => (
            <button
              key={p.id}
              className={cn(css.presetBtn, preset === p.id && css.presetActive)}
              onClick={() => applyPreset(p.id)}
            >
              {p.name}
            </button>
          ))}
        </div>
        <div className={css.viewerActions}>
          <button
            className={cn(css.toolBtn, measuring && css.toolActive)}
            title={t("medical.imaging.measure")}
            onClick={() => {
              setMeasuring((m) => !m);
              setMeasure(null);
            }}
          >
            <Ruler size={14} />
            {measureMm !== null && (
              // eslint-disable-next-line i18next/no-literal-string -- 单位符号
              <span>{measureMm.toFixed(1)} mm</span>
            )}
          </button>
          <button className={css.toolBtn} title={t("medical.imaging.zoomIn")} onClick={() => setZoom((z) => Math.min(6, z * 1.25))}>
            <ZoomIn size={14} />
          </button>
          <button className={css.toolBtn} title={t("medical.imaging.zoomOut")} onClick={() => setZoom((z) => Math.max(0.5, z / 1.25))}>
            <ZoomOut size={14} />
          </button>
          <button
            className={css.toolBtn}
            title={t("medical.imaging.reset")}
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
              setMeasure(null);
            }}
          >
            <RotateCcw size={14} />
          </button>
        </div>
      </div>
      <div
        ref={wrapRef}
        className={css.viewerCanvasWrap}
        onClick={onCanvasClick}
        onMouseDown={(e) => {
          if (!measuring) panDrag.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
        }}
        onMouseMove={onMouseMove}
        onMouseUp={() => (panDrag.current = null)}
        onMouseLeave={() => {
          panDrag.current = null;
          setHoverHu(null);
          setHoverPos(null);
        }}
      >
        <canvas ref={baseRef} className={css.baseCanvas} />
        <canvas
          ref={viewRef}
          className={css.viewCanvas}
          style={{ cursor: measuring ? "crosshair" : panDrag.current ? "grabbing" : "grab" }}
        />
        {hoverHu !== null && hoverPos && (
          <div className={css.huReadout} style={{ left: hoverPos.x + 14, top: hoverPos.y + 14 }}>
            <Crosshair size={11} /> {hoverHu} HU
          </div>
        )}
        {/* 角标信息栏：患者/层面/窗值，放射读片习惯的四个角落。 */}
        <div className={css.cornerTl}>
          {study.patientName} · {study.patientId}
        </div>
        <div className={css.cornerTr}>
          {study.modality} · {study.bodyPart}
        </div>
        {/* eslint-disable i18next/no-literal-string -- 读片角标：单位与缩写（放射读片惯例，不翻译） */}
        <div className={css.cornerBl}>
          {t("medical.imaging.sliceLabel", { current: slice + 1, total: study.sliceCount })} · {study.sliceThickness} mm
        </div>
        <div className={css.cornerBr}>
          WW {width} / WL {level}
        </div>
        {/* eslint-enable i18next/no-literal-string */}
      </div>
      <div className={css.windowSliders}>
        <label>
          <span>{t("medical.imaging.windowWidth")}</span>
          <input
            type="range"
            min={40}
            max={2400}
            step={10}
            value={width}
            onChange={(e) => {
              setWidth(Number(e.target.value));
              setPreset("custom");
            }}
          />
          <b>{width}</b>
        </label>
        <label>
          <span>{t("medical.imaging.windowLevel")}</span>
          <input
            type="range"
            min={-1000}
            max={1000}
            step={10}
            value={level}
            onChange={(e) => {
              setLevel(Number(e.target.value));
              setPreset("custom");
            }}
          />
          <b>{level}</b>
        </label>
      </div>
    </div>
  );
}
