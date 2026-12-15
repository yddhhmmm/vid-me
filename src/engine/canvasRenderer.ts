import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  CROSSFADE_DURATION,
  SceneRange,
  SubtitleEntry,
  SubtitleToken,
  computeSceneMix,
  getActiveSubtitle,
  tokenizeSubtitleLine,
} from './timeline';

export interface RenderSlotVisual {
  index: number;
  videoEl: HTMLVideoElement | null;
  hasVideo: boolean;
  isDemo: boolean;
  callout: string;
}

export interface FrameRenderContext {
  currentTime: number;
  totalDuration: number;
  sceneRanges: SceneRange[];
  slots: RenderSlotVisual[];
  subtitles: SubtitleEntry[];
  keywords: string[];
}

/**
 * Draw an HTMLVideoElement covering the full 1080x1920 frame while maintaining
 * original aspect ratio (center-cropped cover fit).
 */
function drawVideoCover(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement
): boolean {
  if (!video || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
    return false;
  }

  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const targetRatio = CANVAS_WIDTH / CANVAS_HEIGHT;
  const videoRatio = vw / vh;

  let sx = 0;
  let sy = 0;
  let sw = vw;
  let sh = vh;

  if (videoRatio > targetRatio) {
    // Video is wider than 9:16 -> crop left/right
    sw = vh * targetRatio;
    sx = (vw - sw) / 2;
  } else {
    // Video is taller -> crop top/bottom
    sh = vw / targetRatio;
    sy = (vh - sh) / 2;
  }

  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  return true;
}

/**
 * High-resolution animated procedural canvas scenes for Demo Mode (Petrichor science story),
 * rendered natively at 1080x1920 so Preview & MediaRecorder export look crisp without needing external files.
 */
function drawDemoScene(
  ctx: CanvasRenderingContext2D,
  sceneIndex: number,
  localTime: number
): void {
  const w = CANVAS_WIDTH;
  const h = CANVAS_HEIGHT;

  if (sceneIndex === 0) {
    // Adegan 1: Hujan Pertama — deep twilight sky + diagonal falling rain streaks + soil splash rings
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#0B1320');
    sky.addColorStop(0.55, '#16253A');
    sky.addColorStop(0.8, '#1B2A30');
    sky.addColorStop(1, '#121512');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Soft atmospheric moonlight disc (flat alpha rings for instant CPU draw)
    ctx.fillStyle = 'rgba(186, 215, 255, 0.08)';
    ctx.beginPath();
    ctx.arc(w * 0.72, h * 0.22, 320, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(186, 215, 255, 0.12)';
    ctx.beginPath();
    ctx.arc(w * 0.72, h * 0.22, 160, 0, Math.PI * 2);
    ctx.fill();

    // Animated rainfall streaks batched into single path
    ctx.strokeStyle = 'rgba(203, 224, 255, 0.45)';
    ctx.lineCap = 'round';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i < 42; i++) {
      const seed = (i * 197.3) % 1;
      const speed = 780 + (i % 5) * 140;
      const xBase = ((i * 83) % (w + 180)) - 90;
      const yPos = ((localTime * speed + seed * h * 1.4) % (h + 240)) - 120;
      const len = 70 + (i % 4) * 24;
      ctx.moveTo(xBase, yPos);
      ctx.lineTo(xBase - len * 0.16, yPos + len);
    }
    ctx.stroke();

    // Wet ground ripples
    ctx.lineWidth = 3;
    for (let r = 0; r < 5; r++) {
      const cycle = (localTime * 0.9 + r * 0.37) % 1;
      const rx = 180 + r * 170;
      const ry = 1320 + (r % 3) * 75;
      ctx.strokeStyle = `rgba(250, 204, 21, ${(1 - cycle) * 0.45})`;
      ctx.beginPath();
      ctx.ellipse(rx, ry, 24 + cycle * 110, 8 + cycle * 32, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (sceneIndex === 1) {
    // Adegan 2: Bakteri Tanah & Geosmin — rich organic macro soil cross-section & amber molecule nodes
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#171412');
    bg.addColorStop(0.5, '#251D17');
    bg.addColorStop(1, '#120F0D');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle organic cellular rings (lightweight layered alpha fills)
    for (let i = 0; i < 14; i++) {
      const cx = ((i * 211) % (w - 140)) + 70;
      const cy = ((i * 337) % (h - 520)) + 180;
      const driftX = Math.sin(localTime * 1.1 + i) * 24;
      const driftY = Math.cos(localTime * 0.9 + i * 1.3) * 20;
      const radius = 36 + (i % 4) * 24;

      ctx.fillStyle = 'rgba(250, 204, 21, 0.08)';
      ctx.beginPath();
      ctx.arc(cx + driftX, cy + driftY, radius * 1.35, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(250, 204, 21, 0.45)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx + driftX, cy + driftY, radius * 0.55, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Central schematic Geosmin molecular ring diagram
    const centerX = w / 2;
    const centerY = h * 0.43;
    const rot = localTime * 0.35;
    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.rotate(rot);
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
    ctx.lineWidth = 5;
    for (let ring = 0; ring < 2; ring++) {
      const offsetX = ring === 0 ? -78 : 78;
      ctx.beginPath();
      for (let v = 0; v < 6; v++) {
        const ang = (Math.PI / 3) * v;
        const px = offsetX + Math.cos(ang) * 90;
        const py = Math.sin(ang) * 90;
        if (v === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
    ctx.restore();
  } else if (sceneIndex === 2) {
    // Adegan 3: Proses Aerosol — rising glowing micro-bubbles bursting upward from porous surface
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#0D1E26');
    bg.addColorStop(0.55, '#13313B');
    bg.addColorStop(1, '#1A241E');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Rising aerosol droplets
    for (let i = 0; i < 34; i++) {
      const x = ((i * 139) % (w - 120)) + 60 + Math.sin(localTime * 2 + i) * 32;
      const travel = (localTime * (160 + (i % 5) * 45) + i * 95) % (h * 0.82);
      const y = h * 0.88 - travel;
      const rad = 8 + (i % 5) * 7;
      const alpha = Math.sin((travel / (h * 0.82)) * Math.PI) * 0.78;

      ctx.fillStyle =
        i % 3 === 0
          ? `rgba(250, 204, 21, ${alpha})`
          : `rgba(186, 230, 253, ${alpha * 0.72})`;
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    // Expanding air-wave arcs
    ctx.lineWidth = 4;
    for (let a = 0; a < 4; a++) {
      const phase = (localTime * 0.6 + a * 0.25) % 1;
      ctx.strokeStyle = `rgba(250, 204, 21, ${(1 - phase) * 0.38})`;
      ctx.beginPath();
      ctx.arc(w / 2, h * 0.56, 80 + phase * 360, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    }
  } else {
    // Adegan 4: Fakta Sains — serene emerald forest mist clearing after rainfall
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#10211B');
    bg.addColorStop(0.5, '#18342A');
    bg.addColorStop(1, '#0D1714');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Soft sunbeam rays sweeping gently
    ctx.fillStyle = 'rgba(250, 204, 21, 0.08)';
    for (let r = 0; r < 4; r++) {
      const sway = Math.sin(localTime * 0.8 + r) * 45;
      ctx.beginPath();
      ctx.moveTo(w * 0.14 + r * 210, 0);
      ctx.lineTo(w * 0.24 + r * 210, 0);
      ctx.lineTo(w * 0.44 + r * 210 + sway, h * 0.82);
      ctx.lineTo(w * 0.12 + r * 210 + sway, h * 0.82);
      ctx.closePath();
      ctx.fill();
    }

    // Floating atmospheric mist particles
    ctx.fillStyle = 'rgba(236, 253, 245, 0.24)';
    for (let i = 0; i < 24; i++) {
      const px = ((i * 173 + localTime * 45) % (w + 80)) - 40;
      const py = 260 + ((i * 223) % 980) + Math.sin(localTime * 1.4 + i) * 18;
      ctx.beginPath();
      ctx.arc(px, py, 6 + (i % 4) * 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/**
 * Draw a placeholder scene when a slot has no uploaded MP4 and isn't in Demo Mode.
 */
function drawEmptySlotScene(ctx: CanvasRenderingContext2D, sceneIndex: number): void {
  const grad = ctx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT);
  grad.addColorStop(0, '#141923');
  grad.addColorStop(1, '#0B0D12');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  // Subtle architectural safe-zone grid lines
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 2;
  ctx.strokeRect(56, 72, CANVAS_WIDTH - 112, CANVAS_HEIGHT - 144);

  ctx.fillStyle = 'rgba(244, 245, 247, 0.72)';
  ctx.font = '700 48px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`Adegan ${sceneIndex + 1}`, CANVAS_WIDTH / 2, CANVAS_HEIGHT * 0.45);

  ctx.fillStyle = 'rgba(148, 160, 180, 0.72)';
  ctx.font = '500 30px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Unggah video MP4 atau Muat Contoh Demo', CANVAS_WIDTH / 2, CANVAS_HEIGHT * 0.495);
}

/**
 * Draw rounded rectangle helper for crisp Canvas 2D badges & subtitle boxes.
 */
function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

/**
 * Draw Callout Badge at top-left safe area of the 9:16 frame.
 */
function drawCalloutBadge(
  ctx: CanvasRenderingContext2D,
  label: string,
  alpha: number
): void {
  const text = label.trim();
  if (!text || alpha <= 0.01) return;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = '700 34px "Plus Jakarta Sans", sans-serif';
  const metrics = ctx.measureText(text);
  const padX = 28;
  const padY = 18;
  const barWidth = 8;
  const gap = 18;
  const boxW = Math.min(CANVAS_WIDTH - 112, metrics.width + padX * 2 + barWidth + gap);
  const boxH = 74;
  const x = 56;
  const y = 78;

  // Semi-transparent dark container
  drawRoundedRect(ctx, x, y, boxW, boxH, 16);
  ctx.fillStyle = 'rgba(13, 15, 18, 0.78)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Warm amber marker inside the badge
  drawRoundedRect(ctx, x + padX - 4, y + 18, barWidth, boxH - 36, 4);
  ctx.fillStyle = '#FACC15';
  ctx.fill();

  // Badge label text
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + padX + barWidth + gap - 4, y + boxH / 2 + 1, boxW - padX * 2 - barWidth - gap);
  ctx.restore();
}

interface WrappedToken {
  text: string;
  isKeyword: boolean;
  width: number;
}

/**
 * Wrap tokenized subtitle text cleanly across multiple centered lines,
 * preserving #FACC15 keyword highlights and #FFFFFF standard text.
 */
function layoutSubtitleLines(
  ctx: CanvasRenderingContext2D,
  tokens: SubtitleToken[],
  maxWidth: number
): WrappedToken[][] {
  // Break tokens into atomic word + space chunks so wrapping never cuts inside a word
  const chunks: Array<{ text: string; isKeyword: boolean }> = [];
  for (const token of tokens) {
    const parts = token.text.split(/(\s+)/);
    for (const part of parts) {
      if (part.length > 0) {
        chunks.push({ text: part, isKeyword: token.isKeyword });
      }
    }
  }

  const lines: WrappedToken[][] = [];
  let currentLine: WrappedToken[] = [];
  let currentWidth = 0;

  for (const chunk of chunks) {
    const isWhitespace = /^\s+$/.test(chunk.text);
    if (isWhitespace && currentLine.length === 0) continue;

    ctx.font = chunk.isKeyword
      ? '800 46px "Plus Jakarta Sans", sans-serif'
      : '600 46px "Plus Jakarta Sans", sans-serif';
    const chunkWidth = ctx.measureText(chunk.text).width;

    if (currentLine.length > 0 && currentWidth + chunkWidth > maxWidth && !isWhitespace) {
      // Trim trailing whitespace on finished line
      while (
        currentLine.length > 0 &&
        /^\s+$/.test(currentLine[currentLine.length - 1].text)
      ) {
        currentLine.pop();
      }
      lines.push(currentLine);
      currentLine = [{ ...chunk, width: chunkWidth }];
      currentWidth = chunkWidth;
    } else {
      currentLine.push({ ...chunk, width: chunkWidth });
      currentWidth += chunkWidth;
    }
  }

  if (currentLine.length > 0) {
    while (
      currentLine.length > 0 &&
      /^\s+$/.test(currentLine[currentLine.length - 1].text)
    ) {
      currentLine.pop();
    }
    if (currentLine.length > 0) {
      lines.push(currentLine);
    }
  }

  return lines;
}

/**
 * Draw lower-third semi-transparent dark subtitle box with #FACC15 keywords & #FFFFFF words.
 */
function drawSubtitleBox(
  ctx: CanvasRenderingContext2D,
  text: string,
  keywords: string[]
): void {
  const clean = text.trim();
  if (!clean) return;

  const tokens = tokenizeSubtitleLine(clean, keywords);
  const maxTextWidth = CANVAS_WIDTH - 192; // generous 96px side margins
  const lines = layoutSubtitleLines(ctx, tokens, maxTextWidth);
  if (lines.length === 0) return;

  const lineHeight = 64;
  const padX = 44;
  const padY = 32;

  let widestLine = 0;
  for (const line of lines) {
    const w = line.reduce((sum, item) => sum + item.width, 0);
    if (w > widestLine) widestLine = w;
  }

  const boxW = Math.min(CANVAS_WIDTH - 96, widestLine + padX * 2);
  const boxH = lines.length * lineHeight + padY * 2 - 8;
  const boxX = (CANVAS_WIDTH - boxW) / 2;
  // Lower third center around y = 1520
  const boxY = Math.min(CANVAS_HEIGHT - 160 - boxH, Math.max(1260, 1510 - boxH / 2));

  ctx.save();
  drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 24);
  ctx.fillStyle = 'rgba(10, 12, 16, 0.80)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  lines.forEach((line, rowIdx) => {
    const lineW = line.reduce((sum, item) => sum + item.width, 0);
    let cursorX = (CANVAS_WIDTH - lineW) / 2;
    const baselineY = boxY + padY + rowIdx * lineHeight + lineHeight * 0.44;

    for (const chunk of line) {
      ctx.font = chunk.isKeyword
        ? '800 46px "Plus Jakarta Sans", sans-serif'
        : '600 46px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = chunk.isKeyword ? '#FACC15' : '#FFFFFF';
      ctx.fillText(chunk.text, cursorX, baselineY);
      cursorX += chunk.width;
    }
  });

  ctx.restore();
}

/**
 * Draw the thin top-edge progress bar from 0% to 100% matching audio duration.
 */
function drawTopProgressBar(
  ctx: CanvasRenderingContext2D,
  progress: number
): void {
  const clamped = Math.max(0, Math.min(1, progress));
  const barHeight = 12;

  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.fillRect(0, 0, CANVAS_WIDTH, barHeight);

  ctx.fillStyle = '#FACC15';
  ctx.fillRect(0, 0, CANVAS_WIDTH * clamped, barHeight);
  ctx.restore();
}

/**
 * Render a single video slot layer (uploaded MP4, demo procedural visual, or empty canvas).
 */
function drawSceneLayer(
  ctx: CanvasRenderingContext2D,
  slot: RenderSlotVisual | undefined,
  sceneIndex: number,
  localTime: number,
  alpha: number
): void {
  if (alpha <= 0.005) return;
  ctx.save();
  ctx.globalAlpha = alpha;

  if (slot?.hasVideo && slot.videoEl) {
    const drawn = drawVideoCover(ctx, slot.videoEl);
    if (!drawn) {
      drawEmptySlotScene(ctx, sceneIndex);
    }
  } else if (slot?.isDemo) {
    drawDemoScene(ctx, sceneIndex, localTime);
  } else {
    drawEmptySlotScene(ctx, sceneIndex);
  }

  ctx.restore();
}

/**
 * Master 1080x1920 frame compositor:
 * 1. Active video scene(s) with smooth 0.4s cross-fade
 * 2. Measured bottom contrast scrim for readable lower-third subtitles
 * 3. Top-left Callout Badge (cross-faded with scene)
 * 4. Lower-third subtitle box (#FACC15 keywords + #FFFFFF text)
 * 5. Thin top-edge progress bar (0% -> 100%)
 */
export function renderCompositionFrame(
  ctx: CanvasRenderingContext2D,
  frame: FrameRenderContext
): void {
  ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  ctx.fillStyle = '#0B0D12';
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  const mix = computeSceneMix(frame.currentTime, frame.sceneRanges, CROSSFADE_DURATION);
  const primarySlot = frame.slots[mix.primaryIndex];
  const secondarySlot = mix.secondaryIndex !== null ? frame.slots[mix.secondaryIndex] : undefined;

  // Draw base outgoing scene at full opacity when transitioning, then blend incoming on top
  // so there is zero dark dip during the 0.4s cross-fade!
  if (mix.isTransitioning && secondarySlot !== undefined && mix.secondaryIndex !== null) {
    drawSceneLayer(ctx, primarySlot, mix.primaryIndex, mix.primaryLocalTime, 1);
    drawSceneLayer(
      ctx,
      secondarySlot,
      mix.secondaryIndex,
      mix.secondaryLocalTime,
      mix.secondaryAlpha
    );
  } else {
    drawSceneLayer(ctx, primarySlot, mix.primaryIndex, mix.primaryLocalTime, 1);
  }

  // Subtle top and lower-third scrim for consistent text legibility over bright footage
  const bottomScrim = ctx.createLinearGradient(0, CANVAS_HEIGHT * 0.58, 0, CANVAS_HEIGHT);
  bottomScrim.addColorStop(0, 'rgba(0, 0, 0, 0)');
  bottomScrim.addColorStop(0.5, 'rgba(0, 0, 0, 0.28)');
  bottomScrim.addColorStop(1, 'rgba(0, 0, 0, 0.65)');
  ctx.fillStyle = bottomScrim;
  ctx.fillRect(0, CANVAS_HEIGHT * 0.58, CANVAS_WIDTH, CANVAS_HEIGHT * 0.42);

  // Top-left Callout Badge (smoothly cross-faded between scenes)
  if (mix.isTransitioning && secondarySlot !== undefined) {
    if (primarySlot?.callout) {
      drawCalloutBadge(ctx, primarySlot.callout, mix.primaryAlpha);
    }
    if (secondarySlot?.callout) {
      drawCalloutBadge(ctx, secondarySlot.callout, mix.secondaryAlpha);
    }
  } else if (primarySlot?.callout) {
    drawCalloutBadge(ctx, primarySlot.callout, 1);
  }

  // Lower-third subtitle box
  const activeSubtitle = getActiveSubtitle(frame.subtitles, frame.currentTime);
  if (activeSubtitle) {
    drawSubtitleBox(ctx, activeSubtitle.text, frame.keywords);
  }

  // Top thin progress bar (0% -> 100%)
  const progress =
    frame.totalDuration > 0 ? frame.currentTime / frame.totalDuration : 0;
  drawTopProgressBar(ctx, progress);
}
