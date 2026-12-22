import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Axis3d,
  Eraser,
  Grid,
  Hand,
  Maximize2,
  Minimize2,
  Minus,
  MoveUpRight,
  PanelRightClose,
  PenTool,
  Pencil,
  Redo2,
  RotateCcw,
  StickyNote,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { PaletteId } from '../types';

const PEN_ONLY_STORAGE_KEY = 'ap_whiteboard_pen_only_v1';
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 4;
const ZOOM_STEP = 0.25;

export type BoardTool = 'pen' | 'line' | 'arrow' | 'eraser';
export type BoardActiveTool = BoardTool | 'pan';
export type BoardViewMode = 'split' | 'canvas' | 'notes';
export type BoardInkKey = 'primary' | 'accent' | 'green' | 'red';

export interface BoardPoint {
  x: number; // 0..1 normalized relative to canvas width
  y: number; // 0..1 normalized relative to canvas height
}

export interface BoardStroke {
  id: string;
  tool: BoardTool;
  color: BoardInkKey;
  width: number;
  points: BoardPoint[];
}

export interface QuestionBoardState {
  strokes: BoardStroke[];
  redoStack: BoardStroke[];
  notes: string;
  showAxes: boolean;
  showGrid: boolean;
}

export function createEmptyBoardState(): QuestionBoardState {
  return {
    strokes: [],
    redoStack: [],
    notes: '',
    showAxes: false,
    showGrid: true,
  };
}

interface QuestionWhiteboardProps {
  questionId: string;
  questionLabel: string;
  palette: PaletteId;
  boardState: QuestionBoardState;
  onChangeState: (updater: (prev: QuestionBoardState) => QuestionBoardState) => void;
  expanded: boolean;
  onToggleExpanded: () => void;
  onClose: () => void;
}

const INK_CHOICES: { key: BoardInkKey; label: string; swatch: string }[] = [
  { key: 'primary', label: 'Ana Kalem', swatch: 'var(--text-primary)' },
  { key: 'accent', label: 'Vurgu (Talep / Eğri)', swatch: 'var(--accent-primary)' },
  { key: 'green', label: 'Yeşil (Arz / Denge)', swatch: 'var(--status-success-text)' },
  { key: 'red', label: 'Kırmızı (Kayma / Not)', swatch: 'var(--status-error-text)' },
];

function resolveInkColor(key: BoardInkKey, styles: CSSStyleDeclaration): string {
  const read = (v: string, fallback: string) => styles.getPropertyValue(v).trim() || fallback;
  switch (key) {
    case 'accent':
      return read('--accent-primary', '#38bdf8');
    case 'green':
      return read('--status-success-text', '#10b981');
    case 'red':
      return read('--status-error-text', '#f43f5e');
    case 'primary':
    default:
      return read('--text-primary', '#f8fafc');
  }
}

function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  size: number,
) {
  const angle = Math.atan2(toY - fromY, toX - fromX);
  ctx.beginPath();
  ctx.moveTo(toX, toY);
  ctx.lineTo(toX - size * Math.cos(angle - Math.PI / 6), toY - size * Math.sin(angle - Math.PI / 6));
  ctx.moveTo(toX, toY);
  ctx.lineTo(toX - size * Math.cos(angle + Math.PI / 6), toY - size * Math.sin(angle + Math.PI / 6));
  ctx.stroke();
}

export const QuestionWhiteboard: React.FC<QuestionWhiteboardProps> = ({
  questionId,
  questionLabel,
  palette,
  boardState,
  onChangeState,
  expanded,
  onToggleExpanded,
  onClose,
}) => {
  const [tool, setTool] = useState<BoardActiveTool>('pen');
  const [ink, setInk] = useState<BoardInkKey>('primary');
  const [strokeWidth, setStrokeWidth] = useState<number>(2.5);
  const [viewMode, setViewMode] = useState<BoardViewMode>('split');
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [penOnlyMode, setPenOnlyMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(PEN_ONLY_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(PEN_ONLY_STORAGE_KEY, penOnlyMode ? 'true' : 'false');
    } catch {
      // Depolama kullanılamıyorsa sessizce geç
    }
  }, [penOnlyMode]);

  const canvasContainerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const inkCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeStrokeRef = useRef<BoardStroke | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const activePointerTypeRef = useRef<string | null>(null);
  const lastPenSeenAtRef = useRef<number>(0);
  const isDrawingRef = useRef(false);

  const viewRef = useRef<{ zoom: number; panX: number; panY: number }>({
    zoom: 1,
    panX: 0,
    panY: 0,
  });
  const touchPointsRef = useRef<
    Map<number, { x: number; y: number; isPalm: boolean }>
  >(new Map());
  const pinchRef = useRef<{
    active: boolean;
    prevDist: number;
    prevMidX: number;
    prevMidY: number;
  }>({ active: false, prevDist: 0, prevMidX: 0, prevMidY: 0 });
  const panDragRef = useRef<{
    active: boolean;
    pointerId: number | null;
    lastX: number;
    lastY: number;
  }>({ active: false, pointerId: null, lastX: 0, lastY: 0 });

  const [canvasSize, setCanvasSize] = useState<{ w: number; h: number }>({ w: 420, h: 360 });
  const canvasSizeRef = useRef<{ w: number; h: number }>(canvasSize);
  canvasSizeRef.current = canvasSize;

  // Kapsayıcı boyutunu takip et (pencere veya "Genişlet" değişiminde çizimler ölçekli korunur)
  useEffect(() => {
    if (viewMode === 'notes') return;
    const container = canvasContainerRef.current;
    if (!container) return;

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(220, Math.floor(rect.width));
      const h = Math.max(220, Math.floor(rect.height));
      setCanvasSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(container);
    return () => ro.disconnect();
  }, [viewMode, expanded]);

  // Tüm vektör çizimlerini (ayrı mürekkep katmanında), arka plan karesini ve P-Q eksenini çiz
  const renderCanvas = useCallback(
    (previewStroke: BoardStroke | null = null) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const { w, h } = canvasSize;
      const physW = Math.floor(w * dpr);
      const physH = Math.floor(h * dpr);
      if (canvas.width !== physW || canvas.height !== physH) {
        canvas.width = physW;
        canvas.height = physH;
      }

      if (!inkCanvasRef.current) {
        inkCanvasRef.current = document.createElement('canvas');
      }
      const inkCanvas = inkCanvasRef.current;
      if (inkCanvas.width !== physW || inkCanvas.height !== physH) {
        inkCanvas.width = physW;
        inkCanvas.height = physH;
      }
      const inkCtx = inkCanvas.getContext('2d');
      if (!inkCtx) return;

      const { zoom: curZoom, panX, panY } = viewRef.current;

      const styles = window.getComputedStyle(document.documentElement);
      const bgColor = styles.getPropertyValue('--bg-primary').trim() || '#0b0f19';
      const gridColor = styles.getPropertyValue('--border-subtle').trim() || 'rgba(148,163,184,0.22)';
      const axisColor = styles.getPropertyValue('--text-muted').trim() || '#94a3b8';

      // --- KATMAN 1: Arka plan + Kılavuz çizgiler (Silgi bunları asla silemez) ---
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // 1. Arka plan
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, w, h);

      // Kamera dönüşümü (yakınlaştırma ve kaydırma)
      ctx.save();
      ctx.translate(panX, panY);
      ctx.scale(curZoom, curZoom);

      // 2. Kareli defter ızgarası (yakınlaştırma / kaydırma sırasında sonsuz alan kaplar)
      if (boardState.showGrid) {
        const step = 24;
        const minWX = -panX / curZoom;
        const maxWX = (w - panX) / curZoom;
        const minWY = -panY / curZoom;
        const maxWY = (h - panY) / curZoom;
        const startX = Math.floor(minWX / step) * step;
        const endX = Math.ceil(maxWX / step) * step;
        const startY = Math.floor(minWY / step) * step;
        const endY = Math.ceil(maxWY / step) * step;

        ctx.strokeStyle = gridColor;
        ctx.lineWidth = Math.max(0.35, 0.75 / curZoom);
        ctx.globalAlpha = 0.55;
        ctx.beginPath();
        for (let x = startX; x <= endX; x += step) {
          ctx.moveTo(x, startY);
          ctx.lineTo(x, endY);
        }
        for (let y = startY; y <= endY; y += step) {
          ctx.moveTo(startX, y);
          ctx.lineTo(endX, y);
        }
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // 3. İktisat / Matematik Grafik Ekseni (P - Q / Y - X)
      if (boardState.showAxes) {
        const padLeft = Math.max(36, Math.round(w * 0.1));
        const padBottom = Math.max(32, Math.round(h * 0.12));
        const padTop = 24;
        const padRight = 26;
        const originX = padLeft;
        const originY = h - padBottom;

        ctx.strokeStyle = axisColor;
        ctx.fillStyle = axisColor;
        ctx.lineWidth = 1.6;
        ctx.lineCap = 'round';

        // Dikey eksen (P / Y)
        ctx.beginPath();
        ctx.moveTo(originX, originY);
        ctx.lineTo(originX, padTop);
        ctx.stroke();
        drawArrowHead(ctx, originX, originY, originX, padTop, 8);

        // Yatay eksen (Q / X)
        ctx.beginPath();
        ctx.moveTo(originX, originY);
        ctx.lineTo(w - padRight, originY);
        ctx.stroke();
        drawArrowHead(ctx, originX, originY, w - padRight, originY, 8);

        // Eksen etiketleri
        ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillText('P / Y', originX - 28, padTop + 10);
        ctx.fillText('Q / X', w - padRight - 22, originY + 18);
        ctx.fillText('0', originX - 14, originY + 14);
      }

      ctx.restore();

      // --- KATMAN 2: Ayrı mürekkep katmanı (Silgi destination-out ile yalnızca çizimleri siler) ---
      inkCtx.setTransform(1, 0, 0, 1, 0, 0);
      inkCtx.clearRect(0, 0, physW, physH);

      const allStrokes = previewStroke
        ? [...boardState.strokes, previewStroke]
        : boardState.strokes;

      if (allStrokes.length > 0) {
        inkCtx.save();
        inkCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        inkCtx.translate(panX, panY);
        inkCtx.scale(curZoom, curZoom);

        for (const stroke of allStrokes) {
          if (stroke.points.length === 0) continue;

          inkCtx.lineCap = 'round';
          inkCtx.lineJoin = 'round';
          if (stroke.tool === 'eraser') {
            inkCtx.globalCompositeOperation = 'destination-out';
            inkCtx.strokeStyle = 'rgba(0, 0, 0, 1)';
            inkCtx.lineWidth = stroke.width * 5.5;
          } else {
            inkCtx.globalCompositeOperation = 'source-over';
            inkCtx.strokeStyle = resolveInkColor(stroke.color, styles);
            inkCtx.lineWidth = stroke.width;
          }

          if (stroke.tool === 'line' || stroke.tool === 'arrow') {
            const start = stroke.points[0];
            const end = stroke.points[stroke.points.length - 1];
            const x1 = start.x * w;
            const y1 = start.y * h;
            const x2 = end.x * w;
            const y2 = end.y * h;
            inkCtx.beginPath();
            inkCtx.moveTo(x1, y1);
            inkCtx.lineTo(x2, y2);
            inkCtx.stroke();
            if (stroke.tool === 'arrow' && Math.hypot(x2 - x1, y2 - y1) > 6) {
              drawArrowHead(inkCtx, x1, y1, x2, y2, Math.max(9, stroke.width * 3.5));
            }
          } else {
            inkCtx.beginPath();
            const first = stroke.points[0];
            inkCtx.moveTo(first.x * w, first.y * h);
            if (stroke.points.length === 1) {
              inkCtx.lineTo(first.x * w + 0.5, first.y * h + 0.5);
            } else {
              for (let i = 1; i < stroke.points.length - 1; i++) {
                const curr = stroke.points[i];
                const next = stroke.points[i + 1];
                const midX = ((curr.x + next.x) / 2) * w;
                const midY = ((curr.y + next.y) / 2) * h;
                inkCtx.quadraticCurveTo(curr.x * w, curr.y * h, midX, midY);
              }
              const last = stroke.points[stroke.points.length - 1];
              inkCtx.lineTo(last.x * w, last.y * h);
            }
            inkCtx.stroke();
          }
        }

        inkCtx.globalCompositeOperation = 'source-over';
        inkCtx.restore();

        // Mürekkep katmanını kılavuz çizgilerin üzerine birleştir
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(inkCanvas, 0, 0);
        ctx.restore();
      }

      ctx.restore();
    },
    [boardState.showAxes, boardState.showGrid, boardState.strokes, canvasSize],
  );

  const renderCanvasRef = useRef(renderCanvas);
  renderCanvasRef.current = renderCanvas;

  const applyView = useCallback((nextZoom: number, nextPanX: number, nextPanY: number) => {
    const clampedZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, nextZoom));
    const { w, h } = canvasSizeRef.current;
    const maxOffsetX = w * Math.max(1.2, clampedZoom);
    const maxOffsetY = h * Math.max(1.2, clampedZoom);
    const clampedPanX = Math.min(maxOffsetX, Math.max(-maxOffsetX, nextPanX));
    const clampedPanY = Math.min(maxOffsetY, Math.max(-maxOffsetY, nextPanY));

    viewRef.current = { zoom: clampedZoom, panX: clampedPanX, panY: clampedPanY };
    setZoom(clampedZoom);
    setPan({ x: clampedPanX, y: clampedPanY });
    renderCanvasRef.current(activeStrokeRef.current);
  }, []);

  const zoomAtPoint = useCallback(
    (targetZoom: number, screenX: number, screenY: number) => {
      const { zoom: oldZoom, panX: oldPanX, panY: oldPanY } = viewRef.current;
      const clampedZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, targetZoom));
      const worldX = (screenX - oldPanX) / oldZoom;
      const worldY = (screenY - oldPanY) / oldZoom;
      const nextPanX = screenX - worldX * clampedZoom;
      const nextPanY = screenY - worldY * clampedZoom;
      applyView(clampedZoom, nextPanX, nextPanY);
    },
    [applyView],
  );

  const handleZoomByStep = useCallback(
    (delta: number) => {
      const { w, h } = canvasSizeRef.current;
      const target = Math.round((viewRef.current.zoom + delta) * 100) / 100;
      zoomAtPoint(target, w / 2, h / 2);
    },
    [zoomAtPoint],
  );

  const handleResetView = useCallback(() => {
    applyView(1, 0, 0);
  }, [applyView]);

  // Soru değiştiğinde yakınlaştırmayı %100'e sıfırla
  useEffect(() => {
    viewRef.current = { zoom: 1, panX: 0, panY: 0 };
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [questionId]);

  // Tabletlerde tarayıcı kaydırma/yakınlaştırmasını engelle ve fare tekerleği / trackpad ile yakınlaştırmayı destekle
  useEffect(() => {
    if (viewMode === 'notes') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const blockTouchGesture = (ev: TouchEvent) => {
      ev.preventDefault();
    };
    const handleWheel = (ev: WheelEvent) => {
      ev.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const sx = ev.clientX - rect.left;
      const sy = ev.clientY - rect.top;
      const sensitivity = ev.ctrlKey ? 0.01 : 0.0018;
      const rawFactor = Math.exp(-ev.deltaY * sensitivity);
      const factor = Math.min(1.35, Math.max(0.74, rawFactor));
      zoomAtPoint(viewRef.current.zoom * factor, sx, sy);
    };
    const cleanupGlobalTouch = (ev: PointerEvent) => {
      if (ev.pointerType === 'touch' && touchPointsRef.current.has(ev.pointerId)) {
        touchPointsRef.current.delete(ev.pointerId);
        const remaining = Array.from(touchPointsRef.current.values()).filter((t) => !t.isPalm);
        if (pinchRef.current.active && remaining.length < 2) {
          pinchRef.current.active = false;
        }
      }
    };
    canvas.addEventListener('touchstart', blockTouchGesture, { passive: false });
    canvas.addEventListener('touchmove', blockTouchGesture, { passive: false });
    canvas.addEventListener('wheel', handleWheel, { passive: false });
    window.addEventListener('pointerup', cleanupGlobalTouch);
    window.addEventListener('pointercancel', cleanupGlobalTouch);
    return () => {
      canvas.removeEventListener('touchstart', blockTouchGesture);
      canvas.removeEventListener('touchmove', blockTouchGesture);
      canvas.removeEventListener('wheel', handleWheel);
      window.removeEventListener('pointerup', cleanupGlobalTouch);
      window.removeEventListener('pointercancel', cleanupGlobalTouch);
    };
  }, [viewMode, zoomAtPoint]);

  // Palet, soru veya çizimler değiştiğinde yeniden çiz
  useEffect(() => {
    if (viewMode === 'notes') return;
    renderCanvas(activeStrokeRef.current);
  }, [palette, questionId, renderCanvas, viewMode]);

  const getCanvasCoords = (clientX: number, clientY: number): { sx: number; sy: number } => {
    const canvas = canvasRef.current;
    if (!canvas) return { sx: 0, sy: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      sx: clientX - rect.left,
      sy: clientY - rect.top,
    };
  };

  const getNormalizedPointFromCoords = (clientX: number, clientY: number): BoardPoint => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const { zoom: curZoom, panX, panY } = viewRef.current;
    const wx = (sx - panX) / curZoom;
    const wy = (sy - panY) / curZoom;
    const x = wx / Math.max(1, rect.width);
    const y = wy / Math.max(1, rect.height);
    return { x, y };
  };

  const shouldRejectTouch = (e: React.PointerEvent<HTMLCanvasElement>): boolean => {
    if (e.pointerType !== 'touch') return false;
    // 1. Sadece Kalem modu açıksa tek parmak / avuç içi temasını çizim için yoksay
    if (penOnlyMode) return true;
    // 2. Yakın zamanda kalem (stylus) algılandıysa (hover dahil) avuç içini otomatik reddet
    if (performance.now() - lastPenSeenAtRef.current < 1500) return true;
    // 3. Geniş temas yüzeyi (avuç içi/bilek) ise otomatik reddet
    if (e.width > 34 || e.height > 34) return true;
    return false;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'pen') {
      lastPenSeenAtRef.current = performance.now();
      pinchRef.current.active = false;
    }

    // İki parmakla yakınlaştırma/uzaklaştırma ve kaydırma (Sadece Kalem modunda bile çalışır)
    if (e.pointerType === 'touch') {
      const { sx, sy } = getCanvasCoords(e.clientX, e.clientY);
      const isPalm = e.width > 42 || e.height > 42;
      touchPointsRef.current.set(e.pointerId, { x: sx, y: sy, isPalm });

      const activeTouches = Array.from(touchPointsRef.current.values()).filter((t) => !t.isPalm);
      const penActiveNow = isDrawingRef.current && activePointerTypeRef.current === 'pen';
      if (activeTouches.length === 2 && !penActiveNow) {
        // Önceden başlayan tek parmak çizimi varsa iptal et
        if (isDrawingRef.current && activePointerTypeRef.current === 'touch') {
          activeStrokeRef.current = null;
          isDrawingRef.current = false;
          activePointerIdRef.current = null;
          activePointerTypeRef.current = null;
          renderCanvas(null);
        }
        panDragRef.current.active = false;
        panDragRef.current.pointerId = null;

        const [p1, p2] = activeTouches;
        pinchRef.current = {
          active: true,
          prevDist: Math.hypot(p2.x - p1.x, p2.y - p1.y),
          prevMidX: (p1.x + p2.x) / 2,
          prevMidY: (p1.y + p2.y) / 2,
        };
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Desteklenmiyorsa geç
        }
        return;
      }
    }

    // Orta fare tuşu veya Kaydır (El) aracı ile tahtayı sürükle
    const isMiddleMouse = e.pointerType === 'mouse' && e.button === 1;
    if (isMiddleMouse || tool === 'pan') {
      if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return;
      if (e.pointerType === 'touch' && (e.width > 38 || e.height > 38)) return;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Desteklenmiyorsa geç
      }
      panDragRef.current = {
        active: true,
        pointerId: e.pointerId,
        lastX: e.clientX,
        lastY: e.clientY,
      };
      return;
    }

    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (pinchRef.current.active) return;
    if (shouldRejectTouch(e)) return;

    // Halihazırda bir çizim sürüyorsa:
    if (isDrawingRef.current) {
      // Avuç içi kalemden milisaniyeler önce değdiyse ve şimdi kalem geldiyse dokunmayı iptal edip kaleme geç
      if (e.pointerType === 'pen' && activePointerTypeRef.current === 'touch') {
        activeStrokeRef.current = null;
        isDrawingRef.current = false;
      } else {
        return;
      }
    }

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Bazı tarayıcılarda pointer capture desteklenmeyebilir
    }

    const pt = getNormalizedPointFromCoords(e.clientX, e.clientY);
    isDrawingRef.current = true;
    activePointerIdRef.current = e.pointerId;
    activePointerTypeRef.current = e.pointerType;
    activeStrokeRef.current = {
      id: `st-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tool,
      color: ink,
      width: strokeWidth,
      points: [pt],
    };
    renderCanvas(activeStrokeRef.current);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    // Kalem ekrana yaklaştığında (hover) zaman damgasını güncelle -> elinizi yasladığınızda otomatik reddeder
    if (e.pointerType === 'pen') {
      lastPenSeenAtRef.current = performance.now();
    }

    // İki parmak yakınlaştırma ve kaydırma güncellemesi
    if (e.pointerType === 'touch' && touchPointsRef.current.has(e.pointerId)) {
      const existing = touchPointsRef.current.get(e.pointerId)!;
      const { sx, sy } = getCanvasCoords(e.clientX, e.clientY);
      touchPointsRef.current.set(e.pointerId, { x: sx, y: sy, isPalm: existing.isPalm });

      if (pinchRef.current.active) {
        const activeTouches = Array.from(touchPointsRef.current.values()).filter((t) => !t.isPalm);
        if (activeTouches.length >= 2) {
          const [p1, p2] = activeTouches;
          const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
          const midX = (p1.x + p2.x) / 2;
          const midY = (p1.y + p2.y) / 2;
          const { zoom: oldZoom, panX: oldPanX, panY: oldPanY } = viewRef.current;
          const scaleFactor =
            pinchRef.current.prevDist > 12 ? dist / pinchRef.current.prevDist : 1;
          const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, oldZoom * scaleFactor));
          const worldX = (pinchRef.current.prevMidX - oldPanX) / oldZoom;
          const worldY = (pinchRef.current.prevMidY - oldPanY) / oldZoom;
          const nextPanX = midX - worldX * nextZoom;
          const nextPanY = midY - worldY * nextZoom;
          applyView(nextZoom, nextPanX, nextPanY);

          pinchRef.current = {
            active: true,
            prevDist: dist,
            prevMidX: midX,
            prevMidY: midY,
          };
        }
        return;
      }
    }

    // Kaydır aracı veya orta fare tuşu sürüklemesi
    if (panDragRef.current.active && panDragRef.current.pointerId === e.pointerId) {
      const dx = e.clientX - panDragRef.current.lastX;
      const dy = e.clientY - panDragRef.current.lastY;
      panDragRef.current.lastX = e.clientX;
      panDragRef.current.lastY = e.clientY;
      applyView(viewRef.current.zoom, viewRef.current.panX + dx, viewRef.current.panY + dy);
      return;
    }

    if (!isDrawingRef.current || !activeStrokeRef.current) return;
    if (activePointerIdRef.current !== null && e.pointerId !== activePointerIdRef.current) return;

    const curr = activeStrokeRef.current;
    const nativeEv = e.nativeEvent as PointerEvent;
    const coalesced =
      typeof nativeEv.getCoalescedEvents === 'function' ? nativeEv.getCoalescedEvents() : [];
    const samples = coalesced.length > 0 ? coalesced : [nativeEv];

    if (curr.tool === 'line' || curr.tool === 'arrow') {
      const lastSample = samples[samples.length - 1];
      curr.points = [curr.points[0], getNormalizedPointFromCoords(lastSample.clientX, lastSample.clientY)];
    } else {
      const minStep = 0.002 / Math.max(1, viewRef.current.zoom);
      let added = false;
      for (const sample of samples) {
        const pt = getNormalizedPointFromCoords(sample.clientX, sample.clientY);
        const prevPt = curr.points[curr.points.length - 1];
        const dist = Math.hypot(pt.x - prevPt.x, pt.y - prevPt.y);
        if (dist >= minStep) {
          curr.points.push(pt);
          added = true;
        }
      }
      if (!added) return;
    }
    renderCanvas(curr);
  };

  const finishStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'touch') {
      touchPointsRef.current.delete(e.pointerId);
      const remaining = Array.from(touchPointsRef.current.values()).filter((t) => !t.isPalm);
      if (pinchRef.current.active && remaining.length < 2) {
        pinchRef.current.active = false;
      }
    }

    if (panDragRef.current.active && panDragRef.current.pointerId === e.pointerId) {
      panDragRef.current.active = false;
      panDragRef.current.pointerId = null;
    }

    if (!isDrawingRef.current || !activeStrokeRef.current) return;
    if (activePointerIdRef.current !== null && e.pointerId !== activePointerIdRef.current) return;

    const completed = activeStrokeRef.current;
    isDrawingRef.current = false;
    activePointerIdRef.current = null;
    activePointerTypeRef.current = null;
    activeStrokeRef.current = null;

    if (e.type === 'pointercancel' && completed.points.length <= 2) {
      renderCanvas(null);
      return;
    }

    onChangeState((prev) => ({
      ...prev,
      strokes: [...prev.strokes, completed],
      redoStack: [],
    }));
  };

  const handleUndo = () => {
    onChangeState((prev) => {
      if (prev.strokes.length === 0) return prev;
      const last = prev.strokes[prev.strokes.length - 1];
      return {
        ...prev,
        strokes: prev.strokes.slice(0, -1),
        redoStack: [...prev.redoStack, last],
      };
    });
  };

  const handleRedo = () => {
    onChangeState((prev) => {
      if (prev.redoStack.length === 0) return prev;
      const restored = prev.redoStack[prev.redoStack.length - 1];
      return {
        ...prev,
        strokes: [...prev.strokes, restored],
        redoStack: prev.redoStack.slice(0, -1),
      };
    });
  };

  const handleClearCanvas = () => {
    onChangeState((prev) => ({
      ...prev,
      strokes: [],
      redoStack: [],
    }));
  };

  const toolItems: { id: BoardActiveTool; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'pen', label: 'Kalem', icon: PenTool },
    { id: 'line', label: 'Çizgi', icon: Minus },
    { id: 'arrow', label: 'Ok', icon: MoveUpRight },
    { id: 'eraser', label: 'Silgi (kılavuz çizgileri korur)', icon: Eraser },
    { id: 'pan', label: 'Kaydır (Tahtayı hareket ettir)', icon: Hand },
  ];

  const isViewTransformed = zoom !== 1 || Math.abs(pan.x) > 1 || Math.abs(pan.y) > 1;
  const zoomPercent = Math.round(zoom * 100);

  return (
    <section
      className="rounded-xl flex flex-col overflow-hidden h-full"
      style={{
        backgroundColor: 'var(--bg-card)',
        border: '1px solid var(--border-strong)',
      }}
      aria-label="Soru çözüm yazı tahtası"
    >
      {/* Üst Başlık ve Genişlet / Gizle Çubuğu */}
      <div
        className="px-3.5 py-2.5 flex items-center justify-between gap-2 shrink-0"
        style={{
          backgroundColor: 'var(--bg-elevated)',
          borderBottom: '1px solid var(--border-subtle)',
        }}
      >
        <div className="min-w-0">
          <div className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
            Yazı Tahtası &amp; Notlar
          </div>
          <div className="text-[11px] font-mono-num truncate" style={{ color: 'var(--text-muted)' }}>
            {questionLabel}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleExpanded}
            title={expanded ? 'Tahtayı normal boyuta döndür' : 'Grafik çizimi için tahtayı genişlet'}
            className="hidden lg:inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: expanded ? 'var(--accent-soft)' : 'var(--bg-card)',
              border: `1px solid ${expanded ? 'var(--accent-primary)' : 'var(--border-subtle)'}`,
              color: expanded ? 'var(--accent-primary)' : 'var(--text-secondary)',
            }}
          >
            {expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            <span>{expanded ? 'Daralt' : 'Genişlet'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            title="Yazı tahtasını gizle"
            aria-label="Yazı tahtasını gizle"
            className="min-w-[34px] min-h-[34px] px-2 rounded-md inline-flex items-center justify-center gap-1 text-xs font-medium cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <PanelRightClose className="w-4 h-4" />
            <span className="lg:hidden">Kapat</span>
          </button>
        </div>
      </div>

      {/* Görünüm Sekmeleri (Çizim + Not / Sadece Tahta / Sadece Not) */}
      <div
        className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0"
        style={{ borderBottom: '1px solid var(--border-subtle)' }}
      >
        <div
          className="inline-flex items-center rounded-lg p-0.5"
          style={{ backgroundColor: 'var(--bg-primary)', border: '1px solid var(--border-subtle)' }}
          role="tablist"
          aria-label="Tahta görünüm modu"
        >
          {(
            [
              ['split', 'Tahta + Not'],
              ['canvas', 'Tam Tahta'],
              ['notes', 'Sadece Not'],
            ] as [BoardViewMode, string][]
          ).map(([id, label]) => {
            const active = viewMode === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setViewMode(id)}
                className="px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer whitespace-nowrap transition-colors"
                style={{
                  backgroundColor: active ? 'var(--accent-primary)' : 'transparent',
                  color: active ? 'var(--accent-contrast)' : 'var(--text-secondary)',
                }}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Grafik Ekseni, Sadece Kalem (Avuç İçi Reddi) ve Izgara Anahtarları */}
        {viewMode !== 'notes' && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPenOnlyMode((prev) => !prev)}
              aria-pressed={penOnlyMode}
              title="Avuç içi reddi: Açıkken el/parmak temasını yoksayar, yalnızca tablet kalemi (M-Pencil / Stylus) ve fare ile çizer"
              className="min-h-[30px] px-2 py-1 rounded-md text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: penOnlyMode ? 'var(--accent-primary)' : 'var(--bg-elevated)',
                border: `1px solid ${penOnlyMode ? 'var(--accent-primary)' : 'var(--border-subtle)'}`,
                color: penOnlyMode ? 'var(--accent-contrast)' : 'var(--text-secondary)',
              }}
            >
              <Pencil className="w-3.5 h-3.5" />
              Sadece Kalem
            </button>

            <button
              type="button"
              onClick={() =>
                onChangeState((prev) => ({ ...prev, showAxes: !prev.showAxes }))
              }
              title="P–Q / Y–X Grafik Ekseni Ekle/Kaldır"
              className="min-h-[30px] px-2 py-1 rounded-md text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: boardState.showAxes ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                border: `1px solid ${boardState.showAxes ? 'var(--accent-primary)' : 'var(--border-subtle)'}`,
                color: boardState.showAxes ? 'var(--accent-primary)' : 'var(--text-secondary)',
              }}
            >
              <Axis3d className="w-3.5 h-3.5" />
              P–Q Ekseni
            </button>

            <button
              type="button"
              onClick={() =>
                onChangeState((prev) => ({ ...prev, showGrid: !prev.showGrid }))
              }
              title="Kareli ızgarayı aç/kapat"
              aria-label="Kareli ızgarayı aç veya kapat"
              className="min-w-[30px] min-h-[30px] rounded-md inline-flex items-center justify-center cursor-pointer"
              style={{
                backgroundColor: boardState.showGrid ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                border: `1px solid ${boardState.showGrid ? 'var(--accent-primary)' : 'var(--border-subtle)'}`,
                color: boardState.showGrid ? 'var(--accent-primary)' : 'var(--text-secondary)',
              }}
            >
              <Grid className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Çizim Araç Çubuğu */}
      {viewMode !== 'notes' && (
        <div
          className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderBottom: '1px solid var(--border-subtle)',
          }}
        >
          {/* Araçlar */}
          <div className="flex items-center gap-1">
            {toolItems.map((item) => {
              const Icon = item.icon;
              const active = tool === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTool(item.id)}
                  title={item.label}
                  aria-label={item.label}
                  className="min-w-[32px] min-h-[32px] px-2 rounded-md inline-flex items-center justify-center gap-1 text-[11px] font-medium cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--accent-primary)' : 'var(--bg-card)',
                    color: active ? 'var(--accent-contrast)' : 'var(--text-secondary)',
                    border: `1px solid ${active ? 'var(--accent-primary)' : 'var(--border-subtle)'}`,
                  }}
                >
                  <Icon className="w-3.5 h-3.5" />
                </button>
              );
            })}
          </div>

          {/* Renkler & Kalınlık */}
          <div className="flex items-center gap-1.5">
            {INK_CHOICES.map((c) => {
              const active = ink === c.key && tool !== 'eraser' && tool !== 'pan';
              return (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => {
                    setInk(c.key);
                    if (tool === 'eraser' || tool === 'pan') setTool('pen');
                  }}
                  title={c.label}
                  aria-label={c.label}
                  className="w-6 h-6 rounded-full inline-flex items-center justify-center cursor-pointer"
                  style={{
                    border: active ? '2px solid var(--accent-primary)' : '1px solid var(--border-strong)',
                    backgroundColor: 'var(--bg-card)',
                  }}
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full block"
                    style={{ backgroundColor: c.swatch }}
                  />
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setStrokeWidth((w) => (w <= 2.5 ? 4.5 : 2.5))}
              title={strokeWidth <= 2.5 ? 'Kalın uç (4.5px)' : 'İnce uç (2.5px)'}
              className="min-h-[28px] px-2 rounded-md text-[11px] font-mono-num cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              {strokeWidth <= 2.5 ? 'İnce' : 'Kalın'}
            </button>
          </div>

          {/* Geri Al / Yinele / Temizle */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleUndo}
              disabled={boardState.strokes.length === 0}
              title="Geri al"
              aria-label="Geri al"
              className="min-w-[30px] min-h-[30px] rounded-md inline-flex items-center justify-center cursor-pointer disabled:opacity-35"
              style={{
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={boardState.redoStack.length === 0}
              title="Yinele"
              aria-label="Yinele"
              className="min-w-[30px] min-h-[30px] rounded-md inline-flex items-center justify-center cursor-pointer disabled:opacity-35"
              style={{
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleClearCanvas}
              disabled={boardState.strokes.length === 0}
              title="Çizimleri temizle"
              aria-label="Çizimleri temizle"
              className="min-w-[30px] min-h-[30px] rounded-md inline-flex items-center justify-center cursor-pointer disabled:opacity-35"
              style={{
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--status-error-text)',
              }}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Çizim Tuvali */}
      {viewMode !== 'notes' && (
        <div
          ref={canvasContainerRef}
          className={`relative w-full overflow-hidden ${
            viewMode === 'canvas' ? 'flex-1 min-h-[360px]' : 'flex-1 min-h-[260px]'
          }`}
          style={{ backgroundColor: 'var(--bg-primary)' }}
        >
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishStroke}
            onPointerCancel={finishStroke}
            onContextMenu={(e) => e.preventDefault()}
            className={`w-full h-full block select-none ${
              tool === 'pan'
                ? 'cursor-grab active:cursor-grabbing'
                : tool === 'eraser'
                  ? 'cursor-cell'
                  : 'cursor-crosshair'
            }`}
            style={{ touchAction: 'none', WebkitTouchCallout: 'none' }}
          />

          {/* Yakınlaştırma / Uzaklaştırma Kontrol Çubuğu */}
          <div
            className="absolute right-2.5 bottom-2.5 flex items-center gap-1 rounded-lg px-1.5 py-1 shadow-sm"
            style={{
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--border-strong)',
            }}
            role="group"
            aria-label="Tahta yakınlaştırma kontrolleri"
          >
            <button
              type="button"
              onClick={() => handleZoomByStep(-ZOOM_STEP)}
              disabled={zoom <= MIN_ZOOM + 0.001}
              title="Uzaklaştır"
              aria-label="Uzaklaştır"
              className="min-w-[28px] min-h-[28px] rounded-md inline-flex items-center justify-center cursor-pointer disabled:opacity-35"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                color: 'var(--text-secondary)',
              }}
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={handleResetView}
              title="Görünümü sıfırla (%100 ve ortala)"
              aria-label={`Yakınlaştırma yüzde ${zoomPercent}, sıfırlamak için tıklayın`}
              className="min-h-[28px] px-2 rounded-md inline-flex items-center gap-1 text-[11px] font-mono-num font-medium cursor-pointer"
              style={{
                backgroundColor: isViewTransformed ? 'var(--accent-soft)' : 'transparent',
                color: isViewTransformed ? 'var(--accent-primary)' : 'var(--text-secondary)',
              }}
            >
              <span>%{zoomPercent}</span>
              {isViewTransformed && <RotateCcw className="w-3 h-3" />}
            </button>

            <button
              type="button"
              onClick={() => handleZoomByStep(ZOOM_STEP)}
              disabled={zoom >= MAX_ZOOM - 0.001}
              title="Yakınlaştır"
              aria-label="Yakınlaştır"
              className="min-w-[28px] min-h-[28px] rounded-md inline-flex items-center justify-center cursor-pointer disabled:opacity-35"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                color: 'var(--text-secondary)',
              }}
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          {boardState.strokes.length === 0 && !boardState.showAxes && (
            <div
              className="pointer-events-none absolute inset-x-4 top-3 text-[11px] text-center"
              style={{ color: 'var(--text-muted)' }}
            >
              {penOnlyMode
                ? 'Sadece Kalem açık: Kalemle yazın, iki parmakla yakınlaştırıp kaydırın'
                : 'İki parmakla veya fare tekerleğiyle yakınlaştırın · Silgi kılavuz çizgileri silmez'}
            </div>
          )}
        </div>
      )}

      {/* Yazılı Not Alanı */}
      {viewMode !== 'canvas' && (
        <div
          className={`p-3 flex flex-col gap-1.5 ${
            viewMode === 'notes' ? 'flex-1 min-h-[320px]' : 'h-36 shrink-0'
          }`}
          style={{
            borderTop: viewMode === 'split' ? '1px solid var(--border-subtle)' : undefined,
            backgroundColor: 'var(--bg-card)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor={`ap-board-notes-${questionId}`}
              className="inline-flex items-center gap-1.5 text-[11px] font-semibold"
              style={{ color: 'var(--text-secondary)' }}
            >
              <StickyNote className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
              Hızlı İşlem &amp; Notlar
            </label>
            {boardState.notes.length > 0 && (
              <button
                type="button"
                onClick={() => onChangeState((prev) => ({ ...prev, notes: '' }))}
                className="text-[11px] cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
              >
                Notu temizle
              </button>
            )}
          </div>
          <textarea
            id={`ap-board-notes-${questionId}`}
            value={boardState.notes}
            onChange={(e) => {
              const val = e.target.value;
              onChangeState((prev) => ({ ...prev, notes: val }));
            }}
            placeholder="Formül, esneklik hesabı veya kısa notlarınızı buraya yazın..."
            className="w-full flex-1 resize-none rounded-lg px-3 py-2 text-xs leading-relaxed"
            style={{
              backgroundColor: 'var(--bg-input)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />
        </div>
      )}
    </section>
  );
};
