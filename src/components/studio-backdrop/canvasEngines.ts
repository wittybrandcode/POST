export type CanvasEngineVariant =
  | 'editorial_glyphs'
  | 'dot_matrix'
  | 'research_citations'
  | 'typesetter_lines'
  | 'letterpress_radar'
  | 'ink_constellation';

export interface EngineState {
  width: number;
  height: number;
  mouseX: number;
  mouseY: number;
  isDark: boolean;
  time: number;
}

export interface CanvasEngineInstance {
  step: (ctx: CanvasRenderingContext2D, state: EngineState) => void;
  resize: (width: number, height: number) => void;
}

const ARABIC_GLYPHS = [
  'أ', 'ب', 'ت', 'ث', 'ج', 'ح', 'خ', 'د', 'ر', 'ز',
  'س', 'ش', 'ص', 'ض', 'ط', 'ع', 'غ', 'ف', 'ق', 'ك',
  'ل', 'م', 'ن', 'ه', 'و', 'ي', '،', '؛', '«', '»',
  '§', '¶', '—', '؟',
];

const CITATION_TOKENS = [
  '[S1]', '[S2]', '[S3]', '[S4]', '[S5]', '[S6]',
  '§ 2.3', '§ 5.1', '§ 1.4', 'ص. 12', 'ص. 48', 'فهرس',
  'توثيق', 'تحقق', 'المصدر', 'أرشيف', 'مرجع', '2025',
  '2026', 'مسودة', 'تدقيق', 'خبر', 'تحليل', 'حقيقة',
];

function paintEditorialBase(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  isDark: boolean,
  mouseX: number,
  mouseY: number,
) {
  const grad = ctx.createRadialGradient(
    width * (0.28 + mouseX * 0.44),
    height * (0.22 + mouseY * 0.36),
    0,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.85,
  );
  if (isDark) {
    grad.addColorStop(0, '#1B1C22');
    grad.addColorStop(0.55, '#121317');
    grad.addColorStop(1, '#0C0D10');
  } else {
    grad.addColorStop(0, '#FFFFFF');
    grad.addColorStop(0.58, '#F5F4F0');
    grad.addColorStop(1, '#EAE8E2');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
}

// 1) Slow Drifting Arabic Editorial Glyphs & Punctuation
export function createEditorialGlyphsEngine(
  initialW: number,
  initialH: number,
): CanvasEngineInstance {
  interface GlyphItem {
    x: number;
    y: number;
    vy: number;
    vx: number;
    size: number;
    char: string;
    depth: number;
    phase: number;
    crimson: boolean;
  }

  let glyphs: GlyphItem[] = [];

  const seed = (w: number, h: number) => {
    const count = Math.min(82, Math.max(38, Math.round((w * h) / 17500)));
    glyphs = Array.from({ length: count }, (_, i) => {
      const depth = 0.25 + Math.random() * 0.75;
      return {
        x: Math.random() * w,
        y: Math.random() * h,
        vy: -(0.09 + depth * 0.2),
        vx: (Math.random() - 0.5) * 0.08 * depth,
        size: Math.round(13 + depth * 32),
        char: ARABIC_GLYPHS[i % ARABIC_GLYPHS.length],
        depth,
        phase: Math.random() * Math.PI * 2,
        crimson: i % 13 === 0,
      };
    });
  };

  seed(Math.max(1, initialW), Math.max(1, initialH));

  return {
    resize: (w, h) => {
      if (glyphs.length === 0 || Math.abs(w - initialW) > 160) {
        seed(w, h);
      }
      initialW = w;
      initialH = h;
    },
    step: (ctx, { width, height, mouseX, mouseY, isDark, time }) => {
      paintEditorialBase(ctx, width, height, isDark, mouseX, mouseY);

      // Subtle vertical manuscript gutter hairlines
      ctx.strokeStyle = isDark
        ? 'rgba(255,255,255,0.025)'
        : 'rgba(24,24,27,0.032)';
      ctx.lineWidth = 1;
      const cols = Math.max(4, Math.round(width / 220));
      ctx.beginPath();
      for (let c = 1; c < cols; c++) {
        const x = (width / cols) * c;
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
      }
      ctx.stroke();

      const mx = mouseX * width;
      const my = mouseY * height;

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (const g of glyphs) {
        g.y += g.vy;
        g.x += g.vx + Math.sin(time * 0.22 + g.phase) * 0.05;

        if (g.y < -50) {
          g.y = height + 40;
          g.x = Math.random() * width;
        }
        if (g.x < -50) g.x = width + 40;
        if (g.x > width + 50) g.x = -40;

        const d = Math.hypot(g.x - mx, g.y - my);
        const focus = d < 210 ? (1 - d / 210) : 0;

        const ox = focus > 0 ? ((g.x - mx) / Math.max(d, 1)) * focus * 14 : 0;
        const oy = focus > 0 ? ((g.y - my) / Math.max(d, 1)) * focus * 14 : 0;

        const baseAlpha = 0.055 + g.depth * 0.135 + Math.sin(time * 0.55 + g.phase) * 0.02;
        const alpha = Math.min(0.62, baseAlpha + focus * 0.3);

        ctx.font = `${g.depth > 0.68 ? 700 : 400} ${g.size}px "Cairo", sans-serif`;
        if (g.crimson || focus > 0.55) {
          ctx.fillStyle = isDark
            ? `rgba(244, 48, 56, ${(alpha * (g.crimson ? 1.05 : 0.72)).toFixed(3)})`
            : `rgba(216, 18, 28, ${(alpha * (g.crimson ? 0.95 : 0.6)).toFixed(3)})`;
        } else {
          ctx.fillStyle = isDark
            ? `rgba(236, 236, 240, ${alpha.toFixed(3)})`
            : `rgba(24, 24, 27, ${(alpha * 0.9).toFixed(3)})`;
        }
        ctx.fillText(g.char, g.x + ox, g.y + oy);
      }
    },
  };
}

// 2) Precision Breathing Newsroom Dot Matrix & Editorial Crosshairs
export function createDotMatrixEngine(): CanvasEngineInstance {
  return {
    resize: () => {},
    step: (ctx, { width, height, mouseX, mouseY, isDark, time }) => {
      paintEditorialBase(ctx, width, height, isDark, mouseX, mouseY);

      const step = Math.max(28, Math.min(42, Math.round(width / 38)));
      const mx = mouseX * width;
      const my = mouseY * height;

      // Subtle slow reading scan line sweeping gently vertically
      const scanY = ((time * 26) % (height + 240)) - 120;
      const scanGrad = ctx.createLinearGradient(0, scanY - 70, 0, scanY + 70);
      if (isDark) {
        scanGrad.addColorStop(0, 'rgba(244, 0, 9, 0)');
        scanGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.032)');
        scanGrad.addColorStop(1, 'rgba(244, 0, 9, 0)');
      } else {
        scanGrad.addColorStop(0, 'rgba(24, 24, 27, 0)');
        scanGrad.addColorStop(0.5, 'rgba(24, 24, 27, 0.028)');
        scanGrad.addColorStop(1, 'rgba(24, 24, 27, 0)');
      }
      ctx.fillStyle = scanGrad;
      ctx.fillRect(0, scanY - 70, width, 140);

      const cols = Math.ceil(width / step) + 1;
      const rows = Math.ceil(height / step) + 1;
      const offsetX = (width - (cols - 1) * step) * 0.5;
      const offsetY = (height - (rows - 1) * step) * 0.5;

      for (let r = 0; r < rows; r++) {
        const y = offsetY + r * step;
        const scanDist = Math.abs(y - scanY);
        const scanBoost = scanDist < 68 ? (1 - scanDist / 68) * 0.55 : 0;

        for (let c = 0; c < cols; c++) {
          const x = offsetX + c * step;
          const wave =
            Math.sin(c * 0.28 + time * 0.65) * Math.cos(r * 0.24 - time * 0.45);
          const d = Math.hypot(x - mx, y - my);
          const prox = d < 180 ? 1 - d / 180 : 0;
          const isAnchor = r % 4 === 0 && c % 4 === 0;

          if (isAnchor) {
            const half = 3.2 + prox * 2.4;
            const alpha = Math.min(0.68, 0.14 + prox * 0.46 + scanBoost * 0.28);
            ctx.strokeStyle =
              prox > 0.35
                ? `rgba(244, 0, 9, ${alpha.toFixed(3)})`
                : isDark
                  ? `rgba(232, 232, 238, ${alpha.toFixed(3)})`
                  : `rgba(24, 24, 27, ${alpha.toFixed(3)})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(x - half, y);
            ctx.lineTo(x + half, y);
            ctx.moveTo(x, y - half);
            ctx.lineTo(x, y + half);
            ctx.stroke();
          } else {
            const radius = Math.max(0.85, 1.15 + wave * 0.45 + prox * 1.9 + scanBoost * 0.65);
            const alpha = Math.min(
              0.78,
              0.12 + (wave + 1) * 0.08 + prox * 0.48 + scanBoost * 0.25,
            );
            ctx.fillStyle =
              prox > 0.45
                ? `rgba(244, 0, 9, ${alpha.toFixed(3)})`
                : isDark
                  ? `rgba(224, 224, 232, ${alpha.toFixed(3)})`
                  : `rgba(24, 24, 27, ${(alpha * 0.85).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(x, y, radius, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    },
  };
}

// 3) Slow Research Citations, Footnotes & Verification Index Map
export function createResearchCitationsEngine(
  initialW: number,
  initialH: number,
): CanvasEngineInstance {
  interface CitationTag {
    x: number;
    y: number;
    vx: number;
    vy: number;
    label: string;
    isCode: boolean;
    crimson: boolean;
    phase: number;
  }

  let tags: CitationTag[] = [];

  const seed = (w: number, h: number) => {
    const count = Math.min(34, Math.max(18, Math.round((w * h) / 42000)));
    tags = Array.from({ length: count }, (_, i) => {
      const label = CITATION_TOKENS[i % CITATION_TOKENS.length];
      return {
        x: 60 + Math.random() * Math.max(100, w - 120),
        y: 60 + Math.random() * Math.max(100, h - 120),
        vx: (Math.random() - 0.5) * 0.14,
        vy: (Math.random() - 0.5) * 0.11,
        label,
        isCode: label.startsWith('[') || label.startsWith('§') || /^\d+$/.test(label),
        crimson: i % 6 === 0,
        phase: Math.random() * Math.PI * 2,
      };
    });
  };

  seed(Math.max(1, initialW), Math.max(1, initialH));

  return {
    resize: (w, h) => {
      if (tags.length === 0 || Math.abs(w - initialW) > 180) {
        seed(w, h);
      }
      initialW = w;
      initialH = h;
    },
    step: (ctx, { width, height, mouseX, mouseY, isDark, time }) => {
      paintEditorialBase(ctx, width, height, isDark, mouseX, mouseY);

      // Faint archival index rule grid
      ctx.strokeStyle = isDark
        ? 'rgba(255,255,255,0.03)'
        : 'rgba(24,24,27,0.038)';
      ctx.lineWidth = 1;
      const gStep = 96;
      ctx.beginPath();
      for (let x = 0; x < width; x += gStep) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
      }
      for (let y = 0; y < height; y += gStep) {
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
      }
      ctx.stroke();

      const mx = mouseX * width;
      const my = mouseY * height;

      for (const t of tags) {
        t.x += t.vx;
        t.y += t.vy;
        if (t.x < 30 || t.x > width - 30) t.vx *= -1;
        if (t.y < 30 || t.y > height - 30) t.vy *= -1;
      }

      // Draw calm leader hairlines between nearby citation nodes
      const maxLink = Math.min(230, Math.max(150, width * 0.19));
      for (let i = 0; i < tags.length; i++) {
        const a = tags[i];
        for (let j = i + 1; j < tags.length; j++) {
          const b = tags[j];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d < maxLink) {
            const alpha = (1 - d / maxLink) * 0.18;
            ctx.strokeStyle =
              a.crimson || b.crimson
                ? `rgba(244, 0, 9, ${(alpha * 0.95).toFixed(3)})`
                : isDark
                  ? `rgba(220, 220, 228, ${alpha.toFixed(3)})`
                  : `rgba(24, 24, 27, ${alpha.toFixed(3)})`;
            ctx.lineWidth = 0.85;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            // Crisp architectural orthogonal elbow
            ctx.lineTo(b.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }

      // Subtle dashed pointer verification guides
      ctx.save();
      ctx.setLineDash([4, 8]);
      ctx.strokeStyle = isDark
        ? 'rgba(244, 0, 9, 0.12)'
        : 'rgba(244, 0, 9, 0.11)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(mx, 0);
      ctx.lineTo(mx, height);
      ctx.moveTo(0, my);
      ctx.lineTo(width, my);
      ctx.stroke();
      ctx.restore();

      // Draw crisp editorial citation labels with tiny square index anchor
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      for (const t of tags) {
        const d = Math.hypot(t.x - mx, t.y - my);
        const focus = d < 185 ? 1 - d / 185 : 0;
        const breathe = 0.04 * Math.sin(time * 0.8 + t.phase);
        const alpha = Math.min(0.82, 0.24 + focus * 0.5 + breathe);

        // Sharp square bullet marker (matches POST Swiss geometry)
        const sq = t.crimson || focus > 0.45 ? 4.5 : 3.2;
        ctx.fillStyle =
          t.crimson || focus > 0.45
            ? `rgba(244, 0, 9, ${alpha.toFixed(3)})`
            : isDark
              ? `rgba(228, 228, 234, ${alpha.toFixed(3)})`
              : `rgba(24, 24, 27, ${alpha.toFixed(3)})`;
        ctx.fillRect(t.x - sq / 2, t.y - sq / 2, sq, sq);

        ctx.font = t.isCode
          ? '500 11px "JetBrains Mono", monospace'
          : '600 11.5px "Cairo", sans-serif';
        ctx.fillStyle = isDark
          ? `rgba(232, 232, 238, ${(alpha * 0.92).toFixed(3)})`
          : `rgba(24, 24, 27, ${(alpha * 0.88).toFixed(3)})`;
        ctx.fillText(t.label, t.x + 8, t.y + 0.5);
      }
    },
  };
}

// 4) Living Manuscript / Proofreader Lines & Quiet Carets
export function createTypesetterLinesEngine(
  initialW: number,
  initialH: number,
): CanvasEngineInstance {
  interface ColumnLine {
    col: number;
    yOffset: number;
    widthFrac: number;
    isHeading: boolean;
    hasRedTick: boolean;
    caretPhase: number;
    hasCaret: boolean;
  }

  let lines: ColumnLine[] = [];
  let numCols = 3;

  const seed = (w: number) => {
    numCols = w >= 1100 ? 4 : w >= 720 ? 3 : 2;
    lines = [];
    for (let c = 0; c < numCols; c++) {
      let y = 0;
      let idx = 0;
      while (y < 1400) {
        const isHeading = idx % 11 === 0;
        lines.push({
          col: c,
          yOffset: y,
          widthFrac: isHeading
            ? 0.42 + Math.random() * 0.25
            : 0.56 + Math.random() * 0.34,
          isHeading,
          hasRedTick: idx % 9 === 3 || isHeading,
          caretPhase: Math.random() * Math.PI * 2,
          hasCaret: idx % 14 === 5,
        });
        y += isHeading ? 30 : idx % 5 === 4 ? 32 : 17;
        idx += 1;
      }
    }
  };

  seed(Math.max(1, initialW));

  return {
    resize: (w) => {
      const targetCols = w >= 1100 ? 4 : w >= 720 ? 3 : 2;
      if (targetCols !== numCols) {
        seed(w);
      }
      initialW = w;
    },
    step: (ctx, { width, height, mouseX, mouseY, isDark, time }) => {
      paintEditorialBase(ctx, width, height, isDark, mouseX, mouseY);

      const gutter = width >= 720 ? 44 : 20;
      const sidePad = width >= 720 ? Math.max(40, width * 0.06) : 18;
      const usableW = Math.max(100, width - sidePad * 2 - gutter * (numCols - 1));
      const colW = usableW / numCols;
      const wrapH = 1400;
      const mx = mouseX * width;
      const my = mouseY * height;

      // Subtle vertical column border guides
      ctx.strokeStyle = isDark
        ? 'rgba(255,255,255,0.045)'
        : 'rgba(24,24,27,0.055)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let c = 0; c < numCols; c++) {
        const cx = sidePad + c * (colW + gutter);
        ctx.moveTo(cx + colW, 0);
        ctx.lineTo(cx + colW, height);
      }
      ctx.stroke();

      for (const line of lines) {
        const speed = line.col % 2 === 0 ? 11 : -8;
        let y = (line.yOffset - time * speed) % wrapH;
        if (y < -40) y += wrapH;
        if (y > height + 40) continue;

        const colStart = sidePad + line.col * (colW + gutter);
        const colEnd = colStart + colW - 14;
        const barW = colW * 0.88 * line.widthFrac;
        const barX = colEnd - barW; // RTL aligned manuscript bars!

        const dist = Math.hypot((barX + barW * 0.5) - mx, y - my);
        const prox = dist < 200 ? 1 - dist / 200 : 0;

        const alpha = line.isHeading
          ? 0.14 + prox * 0.22
          : 0.065 + prox * 0.14;
        const barH = line.isHeading ? 5 : 2.5;

        ctx.fillStyle = isDark
          ? `rgba(232, 232, 238, ${alpha.toFixed(3)})`
          : `rgba(24, 24, 27, ${alpha.toFixed(3)})`;
        ctx.fillRect(barX, y - barH / 2, barW, barH);

        // Subtle proofreader crimson margin tick
        if (line.hasRedTick) {
          ctx.fillStyle = `rgba(244, 0, 9, ${(0.22 + prox * 0.55).toFixed(3)})`;
          ctx.fillRect(colEnd + 6, y - barH / 2, 2.5, line.isHeading ? 7 : 4);
        }

        // Occasional calm blinking editorial caret
        if (line.hasCaret) {
          const blink = Math.sin(time * 2.4 + line.caretPhase);
          if (blink > 0.1) {
            ctx.fillStyle = `rgba(244, 0, 9, ${(0.4 + prox * 0.45).toFixed(3)})`;
            ctx.fillRect(barX - 6, y - 6, 2, 12);
          }
        }
      }
    },
  };
}

// 5) Slow Optical Research Crosshair & Archival Letterpress Rings
export function createLetterpressRadarEngine(): CanvasEngineInstance {
  return {
    resize: () => {},
    step: (ctx, { width, height, mouseX, mouseY, isDark, time }) => {
      paintEditorialBase(ctx, width, height, isDark, mouseX, mouseY);

      const cx = width * 0.5 + (mouseX - 0.5) * 28;
      const cy = height * 0.5 + (mouseY - 0.5) * 22;
      const maxR = Math.min(width, height) * 0.58;

      // Subtle architectural cross-axis hairlines
      ctx.strokeStyle = isDark
        ? 'rgba(255,255,255,0.055)'
        : 'rgba(24,24,27,0.065)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, cy);
      ctx.lineTo(width, cy);
      ctx.moveTo(cx, 0);
      ctx.lineTo(cx, height);
      ctx.stroke();

      // Concentric calibrated rings
      const rings = [0.28, 0.48, 0.68, 0.88, 1.08];
      for (let i = 0; i < rings.length; i++) {
        const r = maxR * rings[i];
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate((i % 2 === 0 ? 1 : -1) * time * (0.018 + i * 0.004));
        if (i === 1 || i === 3) {
          ctx.setLineDash([5, 11]);
        }
        ctx.strokeStyle =
          i === 2
            ? isDark
              ? 'rgba(244, 0, 9, 0.22)'
              : 'rgba(244, 0, 9, 0.18)'
            : isDark
              ? `rgba(232, 232, 238, ${(0.065 + i * 0.012).toFixed(3)})`
              : `rgba(24, 24, 27, ${(0.07 + i * 0.012).toFixed(3)})`;
        ctx.lineWidth = i === 2 ? 1.15 : 0.9;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Precision degree ticks on primary dial ring
        if (i === 2 || i === 3) {
          const tickCount = i === 2 ? 36 : 48;
          ctx.strokeStyle = isDark
            ? 'rgba(232, 232, 238, 0.16)'
            : 'rgba(24, 24, 27, 0.16)';
          ctx.beginPath();
          for (let t = 0; t < tickCount; t++) {
            const ang = (t / tickCount) * Math.PI * 2;
            const len = t % 6 === 0 ? 10 : 4;
            ctx.moveTo(Math.cos(ang) * (r - len), Math.sin(ang) * (r - len));
            ctx.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
          }
          ctx.stroke();
        }
        ctx.restore();
      }

      // Very slow rotating verification index arm
      const armAng = time * 0.095 - Math.PI * 0.25;
      ctx.strokeStyle = isDark
        ? 'rgba(244, 0, 9, 0.34)'
        : 'rgba(244, 0, 9, 0.26)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(armAng) * maxR * 0.88, cy + Math.sin(armAng) * maxR * 0.88);
      ctx.stroke();

      // Tiny calm archival index dots on compass cardinal ticks
      const markers = [
        { ang: 0, label: '00' },
        { ang: Math.PI * 0.5, label: '90' },
        { ang: Math.PI, label: '180' },
        { ang: Math.PI * 1.5, label: '270' },
      ];
      ctx.font = '500 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isDark
        ? 'rgba(232, 232, 238, 0.28)'
        : 'rgba(24, 24, 27, 0.3)';
      for (const m of markers) {
        const rr = maxR * 0.74;
        ctx.fillText(
          m.label,
          cx + Math.cos(m.ang) * rr,
          cy + Math.sin(m.ang) * rr,
        );
      }

      // Quiet slow red beacon dot riding on the middle ring
      const bx = cx + Math.cos(armAng) * maxR * 0.68;
      const by = cy + Math.sin(armAng) * maxR * 0.68;
      ctx.fillStyle = '#F40009';
      ctx.fillRect(bx - 2.5, by - 2.5, 5, 5);
    },
  };
}

// 6) Minimal Slow Floating Ink Dots & Punctuation Constellation
export function createInkConstellationEngine(
  initialW: number,
  initialH: number,
): CanvasEngineInstance {
  interface Speck {
    x: number;
    y: number;
    vx: number;
    vy: number;
    r: number;
    glyph?: string;
    crimson: boolean;
    phase: number;
  }

  let specks: Speck[] = [];
  const marks = ['·', '•', '،', '؛', '§', '—'];

  const seed = (w: number, h: number) => {
    const count = Math.min(88, Math.max(40, Math.round((w * h) / 15500)));
    specks = Array.from({ length: count }, (_, i) => ({
      x: Math.random() * w,
      y: Math.random() * h,
      vx: (Math.random() - 0.5) * 0.16,
      vy: (Math.random() - 0.5) * 0.13,
      r: 1.2 + Math.random() * 2.1,
      glyph: i % 5 === 0 ? marks[i % marks.length] : undefined,
      crimson: i % 11 === 0,
      phase: Math.random() * Math.PI * 2,
    }));
  };

  seed(Math.max(1, initialW), Math.max(1, initialH));

  return {
    resize: (w, h) => {
      if (specks.length === 0 || Math.abs(w - initialW) > 180) {
        seed(w, h);
      }
      initialW = w;
      initialH = h;
    },
    step: (ctx, { width, height, mouseX, mouseY, isDark, time }) => {
      paintEditorialBase(ctx, width, height, isDark, mouseX, mouseY);

      const mx = mouseX * width;
      const my = mouseY * height;
      const linkDist = Math.min(150, Math.max(105, Math.min(width, height) * 0.19));
      const linkSq = linkDist * linkDist;

      for (const s of specks) {
        s.x += s.vx + Math.sin(time * 0.25 + s.phase) * 0.04;
        s.y += s.vy + Math.cos(time * 0.2 + s.phase) * 0.03;

        if (s.x < -20) s.x = width + 20;
        if (s.x > width + 20) s.x = -20;
        if (s.y < -20) s.y = height + 20;
        if (s.y > height + 20) s.y = -20;

        // Soft gentle repulsion around cursor (no frantic shaking)
        const dx = s.x - mx;
        const dy = s.y - my;
        const d = Math.hypot(dx, dy);
        if (d < 120 && d > 1) {
          const push = (1 - d / 120) * 0.22;
          s.x += (dx / d) * push;
          s.y += (dy / d) * push;
        }
      }

      // Gossamer hairline links
      for (let i = 0; i < specks.length; i++) {
        const a = specks[i];
        for (let j = i + 1; j < specks.length; j++) {
          const b = specks[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const dSq = dx * dx + dy * dy;
          if (dSq < linkSq) {
            const alpha = (1 - Math.sqrt(dSq) / linkDist) * 0.18;
            ctx.strokeStyle =
              a.crimson || b.crimson
                ? `rgba(244, 0, 9, ${(alpha * 0.95).toFixed(3)})`
                : isDark
                  ? `rgba(228, 228, 234, ${alpha.toFixed(3)})`
                  : `rgba(24, 24, 27, ${alpha.toFixed(3)})`;
            ctx.lineWidth = 0.75;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }

      // Crisp dots & quiet punctuation marks
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '500 13px "Cairo", sans-serif';

      for (const s of specks) {
        const alpha = 0.24 + 0.16 * Math.sin(time * 0.75 + s.phase);
        const color = s.crimson
          ? `rgba(244, 0, 9, ${(alpha + 0.26).toFixed(3)})`
          : isDark
            ? `rgba(232, 232, 238, ${alpha.toFixed(3)})`
            : `rgba(24, 24, 27, ${(alpha * 0.92).toFixed(3)})`;
        ctx.fillStyle = color;

        if (s.glyph) {
          ctx.fillText(s.glyph, s.x, s.y);
        } else {
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    },
  };
}

export function createCanvasEngine(
  variant: CanvasEngineVariant,
  w: number,
  h: number,
): CanvasEngineInstance {
  switch (variant) {
    case 'editorial_glyphs':
      return createEditorialGlyphsEngine(w, h);
    case 'dot_matrix':
      return createDotMatrixEngine();
    case 'research_citations':
      return createResearchCitationsEngine(w, h);
    case 'typesetter_lines':
      return createTypesetterLinesEngine(w, h);
    case 'letterpress_radar':
      return createLetterpressRadarEngine();
    case 'ink_constellation':
      return createInkConstellationEngine(w, h);
  }
}
