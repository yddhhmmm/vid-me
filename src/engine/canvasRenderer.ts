import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  CROSSFADE_DURATION,
  CalloutPosition,
  END_BUFFER_SECONDS,
  KenBurnsTransform,
  SceneRange,
  SubtitleEntry,
  SubtitleStyle,
  SubtitleToken,
  computeBadgeSlideIn,
  computeKenBurnsTransform,
  computePunchInTriggerLocalTime,
  computeSceneMix,
  computeSubtitlePopIn,
  getActiveSubtitle,
  tokenizeSubtitleLine,
} from './timeline';

export interface RenderSlotVisual {
  index: number;
  videoEl: HTMLVideoElement | null;
  hasVideo: boolean;
  isDemo: boolean;
  callout: string;
  lastFrameCache?: HTMLCanvasElement | null;
}

export interface FrameRenderContext {
  currentTime: number;
  totalDuration: number;
  sceneRanges: SceneRange[];
  slots: RenderSlotVisual[];
  subtitles: SubtitleEntry[];
  keywords: string[];
  subtitleStyle: SubtitleStyle;
  calloutPosition: CalloutPosition;
  enableAmbientParticles: boolean;
  enablePunchInZoom: boolean;
}

/**
 * Draw an HTMLVideoElement (or cached valid frame) covering 1080x1920 with smooth
 * Ken Burns zoom (1.00 -> 1.06) and gentle pan. Never flashes a black frame if a
 * video temporarily buffers mid-seek by falling back to the slot's last decoded frame.
 */
function drawVideoCoverWithKenBurns(
  ctx: CanvasRenderingContext2D,
  slot: RenderSlotVisual,
  kb: KenBurnsTransform
): boolean {
  const video = slot.videoEl;
  const videoReady =
    Boolean(video) &&
    video!.readyState >= 2 &&
    video!.videoWidth > 0 &&
    video!.videoHeight > 0;

  let source: CanvasImageSource | null = null;
  let swSource = 0;
  let shSource = 0;

  if (videoReady && video) {
    source = video;
    swSource = video.videoWidth;
    shSource = video.videoHeight;

    // Cache valid decoded frame so transient mid-video seeks never flash black
    if (slot.lastFrameCache) {
      if (
        slot.lastFrameCache.width !== video.videoWidth ||
        slot.lastFrameCache.height !== video.videoHeight
      ) {
        slot.lastFrameCache.width = video.videoWidth;
        slot.lastFrameCache.height = video.videoHeight;
      }
      const cacheCtx = slot.lastFrameCache.getContext('2d');
      if (cacheCtx) {
        cacheCtx.drawImage(video, 0, 0);
      }
    }
  } else if (
    slot.lastFrameCache &&
    slot.lastFrameCache.width > 0 &&
    slot.lastFrameCache.height > 0
  ) {
    source = slot.lastFrameCache;
    swSource = slot.lastFrameCache.width;
    shSource = slot.lastFrameCache.height;
  }

  if (!source || swSource === 0 || shSource === 0) {
    return false;
  }

  const targetRatio = CANVAS_WIDTH / CANVAS_HEIGHT;
  const sourceRatio = swSource / shSource;

  let sx = 0;
  let sy = 0;
  let sw = swSource;
  let sh = shSource;

  if (sourceRatio > targetRatio) {
    sw = shSource * targetRatio;
    sx = (swSource - sw) / 2;
  } else {
    sh = swSource / targetRatio;
    sy = (shSource - sh) / 2;
  }

  ctx.save();
  ctx.translate(CANVAS_WIDTH / 2 + kb.panX, CANVAS_HEIGHT / 2 + kb.panY);
  ctx.scale(kb.scale, kb.scale);
  ctx.drawImage(
    source,
    sx,
    sy,
    sw,
    sh,
    -CANVAS_WIDTH / 2,
    -CANVAS_HEIGHT / 2,
    CANVAS_WIDTH,
    CANVAS_HEIGHT
  );
  ctx.restore();
  return true;
}

/**
 * High-resolution animated procedural canvas scenes for Demo Mode (Petrichor science story),
 * rendered with Ken Burns camera zoom so motion feels continuous and organic.
 */
function drawDemoScene(
  ctx: CanvasRenderingContext2D,
  sceneIndex: number,
  localTime: number,
  kb: KenBurnsTransform
): void {
  const w = CANVAS_WIDTH;
  const h = CANVAS_HEIGHT;

  ctx.save();
  ctx.translate(w / 2 + kb.panX, h / 2 + kb.panY);
  ctx.scale(kb.scale, kb.scale);
  ctx.translate(-w / 2, -h / 2);

  if (sceneIndex === 0) {
    // Adegan 1: Minyak Tanaman & Geosmin — twilight rainfall & wet soil ripples
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#0B1320');
    sky.addColorStop(0.55, '#16253A');
    sky.addColorStop(0.8, '#1B2A30');
    sky.addColorStop(1, '#121512');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(186, 215, 255, 0.08)';
    ctx.beginPath();
    ctx.arc(w * 0.72, h * 0.22, 320, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(186, 215, 255, 0.12)';
    ctx.beginPath();
    ctx.arc(w * 0.72, h * 0.22, 160, 0, Math.PI * 2);
    ctx.fill();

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
    // Adegan 2: Gelembung Udara Mikro — rich macro soil & molecular amber rings
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#171412');
    bg.addColorStop(0.5, '#251D17');
    bg.addColorStop(1, '#120F0D');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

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

    const centerX = w / 2;
    const centerY = h * 0.44;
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
    // Adegan 3: Semprotan Aerosol — rising micro-droplets bursting into air
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#0D1E26');
    bg.addColorStop(0.55, '#13313B');
    bg.addColorStop(1, '#1A241E');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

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

    ctx.lineWidth = 4;
    for (let a = 0; a < 4; a++) {
      const phase = (localTime * 0.6 + a * 0.25) % 1;
      ctx.strokeStyle = `rgba(250, 204, 21, ${(1 - phase) * 0.38})`;
      ctx.beginPath();
      ctx.arc(w / 2, h * 0.56, 80 + phase * 360, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    }
  } else {
    // Adegan 4: Indra Penciuman — sunlit forest breeze after rainfall
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#10211B');
    bg.addColorStop(0.5, '#18342A');
    bg.addColorStop(1, '#0D1714');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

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

    ctx.fillStyle = 'rgba(236, 253, 245, 0.24)';
    for (let i = 0; i < 24; i++) {
      const px = ((i * 173 + localTime * 45) % (w + 80)) - 40;
      const py = 260 + ((i * 223) % 980) + Math.sin(localTime * 1.4 + i) * 18;
      ctx.beginPath();
      ctx.arc(px, py, 6 + (i % 4) * 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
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
 * Continuous floating ambient dust & subtle soft bokeh overlay rendered across
 * the full video timeline above all 4 clips so scenes feel unified in one space.
 */
function drawAmbientParticles(ctx: CanvasRenderingContext2D, globalTime: number): void {
  ctx.save();
  // Soft large bokeh orbs (slow upward organic drift)
  for (let i = 0; i < 12; i++) {
    const seedX = (i * 193.7 + 70) % CANVAS_WIDTH;
    const speedY = 26 + (i % 4) * 12;
    const driftX = Math.sin(globalTime * (0.45 + (i % 3) * 0.15) + i * 1.7) * 42;
    const x = (seedX + driftX + CANVAS_WIDTH) % CANVAS_WIDTH;
    const y = CANVAS_HEIGHT - ((globalTime * speedY + i * 175) % (CANVAS_HEIGHT + 200)) + 100;
    const radius = 18 + (i % 4) * 14;
    const pulse = 0.55 + 0.45 * Math.sin(globalTime * 1.3 + i * 2.1);

    // Outer soft halo
    ctx.fillStyle =
      i % 3 === 0
        ? `rgba(250, 204, 21, ${0.045 * pulse})`
        : `rgba(255, 255, 255, ${0.04 * pulse})`;
    ctx.beginPath();
    ctx.arc(x, y, radius * 1.8, 0, Math.PI * 2);
    ctx.fill();

    // Inner bright core
    ctx.fillStyle =
      i % 3 === 0
        ? `rgba(254, 240, 138, ${0.09 * pulse})`
        : `rgba(255, 255, 255, ${0.08 * pulse})`;
    ctx.beginPath();
    ctx.arc(x, y, radius * 0.62, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine shimmering micro-dust motes
  for (let m = 0; m < 22; m++) {
    const baseX = (m * 97.3 + 40) % CANVAS_WIDTH;
    const x = baseX + Math.cos(globalTime * 0.7 + m) * 28;
    const y = CANVAS_HEIGHT - ((globalTime * (42 + (m % 5) * 14) + m * 113) % (CANVAS_HEIGHT + 80)) + 40;
    const twinkle = 0.35 + 0.65 * Math.sin(globalTime * 2.2 + m * 1.4) ** 2;
    const rad = 2.5 + (m % 3) * 1.8;

    ctx.fillStyle =
      m % 4 === 0
        ? `rgba(250, 204, 21, ${0.22 * twinkle})`
        : `rgba(244, 248, 255, ${0.20 * twinkle})`;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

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
 * Draw an elegant frosted glassmorphism Callout Badge pill with smooth
 * slide-in animation at the start of every scene.
 */
function drawGlassCalloutBadge(
  ctx: CanvasRenderingContext2D,
  label: string,
  localTime: number,
  transitionAlpha: number,
  position: CalloutPosition
): void {
  const text = label.trim();
  if (!text || transitionAlpha <= 0.01) return;

  const slide = computeBadgeSlideIn(localTime);
  const finalAlpha = Math.max(0, Math.min(1, slide.opacity * transitionAlpha));
  if (finalAlpha <= 0.01) return;

  ctx.save();
  ctx.globalAlpha = finalAlpha;
  ctx.font = '700 32px "Plus Jakarta Sans", sans-serif';
  const metrics = ctx.measureText(text);

  const padLeft = 26;
  const padRight = 32;
  const dotSize = 14;
  const dotGap = 16;
  const boxH = 74;
  const boxW = Math.min(
    CANVAS_WIDTH - 104,
    metrics.width + padLeft + padRight + dotSize + dotGap
  );

  const baseX = position === 'near-subject' ? 68 : 52;
  const baseY = position === 'near-subject' ? 320 : 82;
  const x = baseX + slide.offsetX;
  const y = baseY;
  const pillRadius = boxH / 2;

  // Soft ambient shadow beneath glass pill
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.42)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 10;
  drawRoundedRect(ctx, x, y, boxW, boxH, pillRadius);
  // Frosted dark-glass gradient base
  const glassGrad = ctx.createLinearGradient(x, y, x, y + boxH);
  glassGrad.addColorStop(0, 'rgba(255, 255, 255, 0.20)');
  glassGrad.addColorStop(0.45, 'rgba(18, 24, 36, 0.56)');
  glassGrad.addColorStop(1, 'rgba(10, 14, 22, 0.68)');
  ctx.fillStyle = glassGrad;
  ctx.fill();
  ctx.restore();

  // Luminous glass border stroke
  drawRoundedRect(ctx, x, y, boxW, boxH, pillRadius);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.30)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Subtle top inner specular highlight arc
  ctx.save();
  drawRoundedRect(ctx, x + 2, y + 2, boxW - 4, boxH / 2 - 2, pillRadius);
  const sheen = ctx.createLinearGradient(x, y, x, y + boxH / 2);
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
  sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = sheen;
  ctx.fill();
  ctx.restore();

  // Amber glowing indicator dot inside glass pill
  const dotCx = x + padLeft + dotSize / 2;
  const dotCy = y + boxH / 2;
  ctx.fillStyle = 'rgba(250, 204, 21, 0.28)';
  ctx.beginPath();
  ctx.arc(dotCx, dotCy, dotSize * 0.9, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FACC15';
  ctx.beginPath();
  ctx.arc(dotCx, dotCy, dotSize * 0.48, 0, Math.PI * 2);
  ctx.fill();

  // Crisp white badge typography
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    text,
    x + padLeft + dotSize + dotGap,
    y + boxH / 2 + 1,
    boxW - padLeft - padRight - dotSize - dotGap
  );

  ctx.restore();
}

interface WrappedToken {
  text: string;
  isKeyword: boolean;
  width: number;
}

/**
 * Wrap tokenized short subtitle chunk cleanly across at most 2 compact centered lines.
 */
function layoutSubtitleLines(
  ctx: CanvasRenderingContext2D,
  tokens: SubtitleToken[],
  maxWidth: number,
  fontSize: number
): WrappedToken[][] {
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
      ? `800 ${fontSize}px "Plus Jakarta Sans", sans-serif`
      : `700 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
    const chunkWidth = ctx.measureText(chunk.text).width;

    if (currentLine.length > 0 && currentWidth + chunkWidth > maxWidth && !isWhitespace) {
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

  return lines.slice(0, 2);
}

/**
 * Draw dynamic short-chunk subtitles (max 2 lines / 4-6 words) with smooth
 * 0.15s pop-in / fade-up animation, #FACC15 keywords, and either clean modern
 * stroked text (no big black box) or an ultra-slim tight pill.
 */
function drawDynamicSubtitle(
  ctx: CanvasRenderingContext2D,
  entry: SubtitleEntry,
  currentTime: number,
  keywords: string[],
  style: SubtitleStyle
): void {
  const clean = entry.text.trim();
  if (!clean) return;

  const elapsed = Math.max(0, currentTime - entry.start);
  const pop = computeSubtitlePopIn(elapsed);
  if (pop.opacity <= 0.01) return;

  const fontSize = style === 'clean' ? 56 : 50;
  const lineHeight = style === 'clean' ? 74 : 66;
  const tokens = tokenizeSubtitleLine(clean, keywords);
  const maxTextWidth = CANVAS_WIDTH - 160;
  const lines = layoutSubtitleLines(ctx, tokens, maxTextWidth, fontSize);
  if (lines.length === 0) return;

  const anchorCenterY = 1490;
  const totalTextHeight = lines.length * lineHeight;

  ctx.save();
  ctx.globalAlpha = pop.opacity;
  ctx.translate(CANVAS_WIDTH / 2, anchorCenterY + pop.offsetY);
  ctx.scale(pop.scale, pop.scale);
  ctx.translate(-CANVAS_WIDTH / 2, -anchorCenterY);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  if (style === 'slim-pill') {
    // Tight slim frosted pill wrapping each line's exact width (never a large bottom box)
    lines.forEach((line, rowIdx) => {
      const lineW = line.reduce((sum, item) => sum + item.width, 0);
      const pillPadX = 30;
      const pillH = lineHeight - 6;
      const pillW = Math.min(CANVAS_WIDTH - 96, lineW + pillPadX * 2);
      const pillX = (CANVAS_WIDTH - pillW) / 2;
      const centerY =
        anchorCenterY - totalTextHeight / 2 + rowIdx * (lineHeight + 8) + lineHeight / 2;
      const pillY = centerY - pillH / 2;

      drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 18);
      ctx.fillStyle = 'rgba(10, 12, 16, 0.54)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      let cursorX = (CANVAS_WIDTH - lineW) / 2;
      for (const chunk of line) {
        ctx.font = chunk.isKeyword
          ? `800 ${fontSize}px "Plus Jakarta Sans", sans-serif`
          : `700 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillStyle = chunk.isKeyword ? '#FACC15' : '#FFFFFF';
        ctx.fillText(chunk.text, cursorX, centerY + 1);
        cursorX += chunk.width;
      }
    });
  } else {
    // Clean modern borderless text with crisp dark stroke + soft cinematic drop shadow
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;

    lines.forEach((line, rowIdx) => {
      const lineW = line.reduce((sum, item) => sum + item.width, 0);
      let cursorX = (CANVAS_WIDTH - lineW) / 2;
      const centerY = anchorCenterY - totalTextHeight / 2 + rowIdx * lineHeight + lineHeight / 2;

      for (const chunk of line) {
        ctx.font = chunk.isKeyword
          ? `800 ${fontSize}px "Plus Jakarta Sans", sans-serif`
          : `700 ${fontSize}px "Plus Jakarta Sans", sans-serif`;

        // Soft drop shadow + crisp dark edge stroke for 100% legibility on any video
        ctx.save();
        ctx.shadowColor = 'rgba(0, 0, 0, 0.78)';
        ctx.shadowBlur = 18;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 6;
        ctx.strokeStyle = 'rgba(8, 10, 14, 0.92)';
        ctx.lineWidth = 11;
        ctx.strokeText(chunk.text, cursorX, centerY);
        ctx.restore();

        ctx.fillStyle = chunk.isKeyword ? '#FACC15' : '#FFFFFF';
        ctx.fillText(chunk.text, cursorX, centerY);
        cursorX += chunk.width;
      }
    });
  }

  ctx.restore();
}

function drawTopProgressBar(ctx: CanvasRenderingContext2D, progress: number): void {
  const clamped = Math.max(0, Math.min(1, progress));
  const barHeight = 12;

  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.fillRect(0, 0, CANVAS_WIDTH, barHeight);

  ctx.fillStyle = '#FACC15';
  ctx.fillRect(0, 0, CANVAS_WIDTH * clamped, barHeight);
  ctx.restore();
}

function drawSceneLayer(
  ctx: CanvasRenderingContext2D,
  slot: RenderSlotVisual | undefined,
  sceneIndex: number,
  localTime: number,
  sceneDuration: number,
  alpha: number,
  punchInEnabled: boolean,
  punchInTriggerLocalTime: number | null
): void {
  if (alpha <= 0.005) return;
  const kb = computeKenBurnsTransform(localTime, sceneDuration, sceneIndex, {
    punchInEnabled,
    punchInTriggerLocalTime,
  });

  ctx.save();
  ctx.globalAlpha = alpha;

  if (slot?.hasVideo && slot.videoEl) {
    const drawn = drawVideoCoverWithKenBurns(ctx, slot, kb);
    if (!drawn) {
      drawEmptySlotScene(ctx, sceneIndex);
    }
  } else if (slot?.isDemo) {
    drawDemoScene(ctx, sceneIndex, localTime, kb);
  } else {
    drawEmptySlotScene(ctx, sceneIndex);
  }

  ctx.restore();
}

/**
 * Master 1080x1920 frame compositor:
 * 1. Active video scene(s) with Ken Burns zoom (1.00 -> 1.06), optional Punch-in Zoom (1.08x on >10s scenes), & smooth 0.5s cross-dissolve
 * 2. Optional continuous floating ambient dust / bokeh particles unifying all 4 clips
 * 3. Subtle edge scrim for typography legibility
 * 4. Glassmorphism Callout Badge with smooth slide-in animation per scene
 * 5. Dynamic 4-6 word chunked subtitles with 0.15s pop-in / fade-up & #FACC15 keywords
 * 6. Thin top-edge progress bar (0% -> 100%)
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

  const primaryRange = frame.sceneRanges[mix.primaryIndex];
  const primaryPunchTrigger =
    frame.enablePunchInZoom && primaryRange
      ? computePunchInTriggerLocalTime(primaryRange, frame.subtitles)
      : null;

  const secondaryRange =
    mix.secondaryIndex !== null ? frame.sceneRanges[mix.secondaryIndex] : undefined;
  const secondaryPunchTrigger =
    frame.enablePunchInZoom && secondaryRange
      ? computePunchInTriggerLocalTime(secondaryRange, frame.subtitles)
      : null;

  if (mix.isTransitioning && secondarySlot !== undefined && mix.secondaryIndex !== null) {
    drawSceneLayer(
      ctx,
      primarySlot,
      mix.primaryIndex,
      mix.primaryLocalTime,
      mix.primarySceneDuration,
      1,
      frame.enablePunchInZoom,
      primaryPunchTrigger
    );
    drawSceneLayer(
      ctx,
      secondarySlot,
      mix.secondaryIndex,
      mix.secondaryLocalTime,
      mix.secondarySceneDuration,
      mix.secondaryAlpha,
      frame.enablePunchInZoom,
      secondaryPunchTrigger
    );
  } else {
    drawSceneLayer(
      ctx,
      primarySlot,
      mix.primaryIndex,
      mix.primaryLocalTime,
      mix.primarySceneDuration,
      1,
      frame.enablePunchInZoom,
      primaryPunchTrigger
    );
  }

  // Continuous ambient dust / bokeh particles across the full timeline
  if (frame.enableAmbientParticles) {
    drawAmbientParticles(ctx, frame.currentTime);
  }

  // Soft lower vignette scrim so borderless typography remains crisp over bright highlights
  const bottomScrim = ctx.createLinearGradient(0, CANVAS_HEIGHT * 0.64, 0, CANVAS_HEIGHT);
  bottomScrim.addColorStop(0, 'rgba(0, 0, 0, 0)');
  bottomScrim.addColorStop(0.55, 'rgba(0, 0, 0, 0.24)');
  bottomScrim.addColorStop(1, 'rgba(0, 0, 0, 0.56)');
  ctx.fillStyle = bottomScrim;
  ctx.fillRect(0, CANVAS_HEIGHT * 0.64, CANVAS_WIDTH, CANVAS_HEIGHT * 0.36);

  // Glassmorphism Callout Badge with smooth slide-in per scene
  if (mix.isTransitioning && secondarySlot !== undefined) {
    if (primarySlot?.callout) {
      drawGlassCalloutBadge(
        ctx,
        primarySlot.callout,
        mix.primaryLocalTime,
        mix.primaryAlpha,
        frame.calloutPosition
      );
    }
    if (secondarySlot?.callout) {
      drawGlassCalloutBadge(
        ctx,
        secondarySlot.callout,
        mix.secondaryLocalTime,
        mix.secondaryAlpha,
        frame.calloutPosition
      );
    }
  } else if (primarySlot?.callout) {
    drawGlassCalloutBadge(
      ctx,
      primarySlot.callout,
      mix.primaryLocalTime,
      1,
      frame.calloutPosition
    );
  }

  // Dynamic short-chunk subtitle with 0.15s pop-in / fade-up
  const activeSubtitle = getActiveSubtitle(
    frame.subtitles,
    frame.currentTime,
    END_BUFFER_SECONDS
  );
  if (activeSubtitle) {
    drawDynamicSubtitle(
      ctx,
      activeSubtitle,
      frame.currentTime,
      frame.keywords,
      frame.subtitleStyle
    );
  }

  // Thin top progress bar (0% -> 100%)
  const progress =
    frame.totalDuration > 0 ? frame.currentTime / frame.totalDuration : 0;
  drawTopProgressBar(ctx, progress);
}
