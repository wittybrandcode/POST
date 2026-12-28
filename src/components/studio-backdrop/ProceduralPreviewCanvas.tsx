import React from 'react';
import type { ProceduralVariant } from '../../utils/studioBackdrop';

interface ProceduralPreviewCanvasProps {
  variant: ProceduralVariant;
  isDark: boolean;
}

function fillBg(ctx: CanvasRenderingContext2D, w: number, h: number, isDark: boolean) {
  ctx.fillStyle = isDark ? '#121317' : '#F4F3EF';
  ctx.fillRect(0, 0, w, h);
}

function drawGlyphsPreview(ctx: CanvasRenderingContext2D, w: number, h: number, isDark: boolean) {
  fillBg(ctx, w, h, isDark);
  const items = [
    ['أ', 0.16, 0.3, 28, false, 0.25],
    ['§', 0.38, 0.62, 22, true, 0.65],
    ['ق', 0.56, 0.28, 30, false, 0.32],
    ['،', 0.72, 0.56, 26, false, 0.28],
    ['م', 0.86, 0.34, 24, true, 0.55],
    ['ن', 0.24, 0.74, 20, false, 0.22],
    ['«', 0.66, 0.8, 22, false, 0.26],
  ] as const;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const [ch, x, y, sz, hot, a] of items) {
    ctx.font = `700 ${sz}px "Cairo", sans-serif`;
    ctx.fillStyle = hot
      ? `rgba(244, 0, 9, ${a})`
      : isDark
        ? `rgba(236, 236, 240, ${a})`
        : `rgba(24, 24, 27, ${a})`;
    ctx.fillText(ch, x * w, y * h);
  }
}

function drawDotMatrixPreview(ctx: CanvasRenderingContext2D, w: number, h: number, isDark: boolean) {
  fillBg(ctx, w, h, isDark);
  const step = 18;
  for (let y = 12; y < h; y += step) {
    for (let x = 14; x < w; x += step) {
      const d = Math.hypot(x - w * 0.55, y - h * 0.45);
      const hot = d < 36;
      const anchor = (x / step) % 3 === 1 && (y / step) % 3 === 1;
      if (anchor) {
        ctx.strokeStyle = hot
          ? 'rgba(244,0,9,0.75)'
          : isDark ? 'rgba(232,232,238,0.32)' : 'rgba(24,24,27,0.32)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x - 3, y);
        ctx.lineTo(x + 3, y);
        ctx.moveTo(x, y - 3);
        ctx.lineTo(x, y + 3);
        ctx.stroke();
      } else {
        ctx.fillStyle = hot
          ? 'rgba(244,0,9,0.7)'
          : isDark ? 'rgba(228,228,236,0.22)' : 'rgba(24,24,27,0.22)';
        ctx.beginPath();
        ctx.arc(x, y, hot ? 2.4 : 1.25, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function drawCitationsPreview(ctx: CanvasRenderingContext2D, w: number, h: number, isDark: boolean) {
  fillBg(ctx, w, h, isDark);
  const tags = [
    [0.14, 0.24, '[S1]', true],
    [0.54, 0.2, '§ 2.3', false],
    [0.34, 0.52, 'توثيق', false],
    [0.7, 0.48, '[S4]', true],
    [0.18, 0.78, 'أرشيف', false],
    [0.58, 0.78, '2026', false],
  ] as const;

  ctx.strokeStyle = isDark ? 'rgba(232,232,238,0.18)' : 'rgba(24,24,27,0.18)';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(tags[0][0] * w, tags[0][1] * h);
  ctx.lineTo(tags[1][0] * w, tags[0][1] * h);
  ctx.lineTo(tags[1][0] * w, tags[1][1] * h);
  ctx.moveTo(tags[2][0] * w, tags[2][1] * h);
  ctx.lineTo(tags[3][0] * w, tags[2][1] * h);
  ctx.lineTo(tags[3][0] * w, tags[3][1] * h);
  ctx.stroke();

  ctx.font = '600 10px "JetBrains Mono", monospace';
  ctx.textBaseline = 'middle';
  for (const [tx, ty, label, hot] of tags) {
    const px = tx * w;
    const py = ty * h;
    ctx.fillStyle = hot
      ? '#F40009'
      : isDark ? 'rgba(232,232,238,0.62)' : 'rgba(24,24,27,0.62)';
    ctx.fillRect(px - 2, py - 2, 4, 4);
    ctx.fillText(label, px + 6, py);
  }
}

function drawTypesetterPreview(ctx: CanvasRenderingContext2D, w: number, h: number, isDark: boolean) {
  fillBg(ctx, w, h, isDark);
  const cols = [0.06, 0.37, 0.68];
  const cw = w * 0.25;
  for (let c = 0; c < cols.length; c++) {
    const cx = cols[c] * w;
    ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(24,24,27,0.08)';
    ctx.beginPath();
    ctx.moveTo(cx + cw, 0);
    ctx.lineTo(cx + cw, h);
    ctx.stroke();

    for (let r = 0; r < 8; r++) {
      const y = 18 + r * 14;
      const isHead = r === 0 || r === 4;
      const bw = cw * (isHead ? 0.55 : 0.65 + ((r + c) % 3) * 0.1);
      ctx.fillStyle = isDark
        ? `rgba(232,232,238,${isHead ? 0.32 : 0.15})`
        : `rgba(24,24,27,${isHead ? 0.34 : 0.14})`;
      ctx.fillRect(cx + cw - bw - 6, y, bw, isHead ? 4 : 2);
      if (isHead) {
        ctx.fillStyle = 'rgba(244,0,9,0.68)';
        ctx.fillRect(cx + cw - 3, y, 2, 6);
      }
      if (c === 1 && r === 2) {
        ctx.fillStyle = '#F40009';
        ctx.fillRect(cx + cw - bw - 10, y - 3, 2, 8);
      }
    }
  }
}

function drawRadarPreview(ctx: CanvasRenderingContext2D, w: number, h: number, isDark: boolean) {
  fillBg(ctx, w, h, isDark);
  const cx = w * 0.5;
  const cy = h * 0.5;
  ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.1)' : 'rgba(24,24,27,0.1)';
  ctx.beginPath();
  ctx.moveTo(0, cy);
  ctx.lineTo(w, cy);
  ctx.moveTo(cx, 0);
  ctx.lineTo(cx, h);
  ctx.stroke();

  const radii = [18, 34, 52];
  for (let i = 0; i < radii.length; i++) {
    ctx.strokeStyle =
      i === 1
        ? 'rgba(244,0,9,0.45)'
        : isDark ? 'rgba(232,232,238,0.18)' : 'rgba(24,24,27,0.18)';
    ctx.beginPath();
    ctx.arc(cx, cy, radii[i], 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(244,0,9,0.55)';
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + 38, cy - 26);
  ctx.stroke();
  ctx.fillStyle = '#F40009';
  ctx.fillRect(cx + 26, cy - 21, 4, 4);
}

function drawInkConstellationPreview(ctx: CanvasRenderingContext2D, w: number, h: number, isDark: boolean) {
  fillBg(ctx, w, h, isDark);
  const pts = [
    [0.14, 0.28, false], [0.28, 0.58, true], [0.42, 0.24, false],
    [0.56, 0.48, false], [0.74, 0.22, true], [0.84, 0.6, false],
    [0.34, 0.8, false], [0.64, 0.8, false],
  ] as const;

  ctx.strokeStyle = isDark ? 'rgba(232,232,238,0.16)' : 'rgba(24,24,27,0.16)';
  ctx.lineWidth = 0.8;
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      if (Math.hypot((pts[i][0] - pts[j][0]) * w, (pts[i][1] - pts[j][1]) * h) < 76) {
        ctx.beginPath();
        ctx.moveTo(pts[i][0] * w, pts[i][1] * h);
        ctx.lineTo(pts[j][0] * w, pts[j][1] * h);
        ctx.stroke();
      }
    }
  }
  for (const [x, y, hot] of pts) {
    ctx.fillStyle = hot
      ? '#F40009'
      : isDark ? 'rgba(232,232,238,0.62)' : 'rgba(24,24,27,0.58)';
    ctx.beginPath();
    ctx.arc(x * w, y * h, hot ? 3 : 2, 0, Math.PI * 2);
    ctx.fill();
  }
}

export const ProceduralPreviewCanvas: React.FC<ProceduralPreviewCanvasProps> = ({
  variant,
  isDark,
}) => {
  const ref = React.useRef<HTMLCanvasElement | null>(null);

  React.useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const w = 220;
    const h = 138;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    switch (variant) {
      case 'editorial_glyphs':
        drawGlyphsPreview(ctx, w, h, isDark);
        break;
      case 'dot_matrix':
        drawDotMatrixPreview(ctx, w, h, isDark);
        break;
      case 'research_citations':
        drawCitationsPreview(ctx, w, h, isDark);
        break;
      case 'typesetter_lines':
        drawTypesetterPreview(ctx, w, h, isDark);
        break;
      case 'letterpress_radar':
        drawRadarPreview(ctx, w, h, isDark);
        break;
      case 'ink_constellation':
        drawInkConstellationPreview(ctx, w, h, isDark);
        break;
    }
  }, [variant, isDark]);

  return (
    <canvas
      ref={ref}
      className="w-full h-full block object-cover"
      aria-hidden="true"
    />
  );
};
