const RAW_CHARS = [".", ":", "-", "=", "+", "|", "/", "$"];
const RESOLVED_CHARS = [".", ":", ";", "#", "0", "1", ">", "*"];

export function mountCobaltField(canvas: HTMLCanvasElement): void {
  const maybeCtx = canvas.getContext("2d");
  if (!maybeCtx) return;
  const ctx: CanvasRenderingContext2D = maybeCtx;

  const reduced = globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const styles = getComputedStyle(document.documentElement);
  const glyphColors = [
    styles.getPropertyValue("--color-glyph-1").trim() || "#cfd8e8",
    styles.getPropertyValue("--color-glyph-2").trim() || "#b5c6e3",
    styles.getPropertyValue("--color-glyph-3").trim() || "#8aa9dc",
    styles.getPropertyValue("--color-glyph-4").trim() || "#5e8ad1",
  ];
  const fontMono = styles.getPropertyValue("--font-outlier").trim() || "monospace";

  const cellW = 10;
  const cellH = 18;
  let width = 0;
  let height = 0;
  let cols = 0;
  let rows = 0;
  let visible = true;
  let pointerX = -9999;
  let pointerY = -9999;
  let frame = 0;
  let rafId = 0;
  let lastDraw = 0;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
    width = Math.max(1, Math.floor(rect.width));
    height = Math.max(1, Math.floor(rect.height));
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cols = Math.ceil(width / cellW);
    rows = Math.ceil(height / cellH);
    draw(0);
  }

  function draw(t: number) {
    ctx.clearRect(0, 0, width, height);
    ctx.font = `400 11px ${fontMono}`;
    ctx.textBaseline = "top";

    const splitCol = Math.floor(cols * 0.48);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        // Keep left copy zone quiet so hero typography never fights dense glyphs
        const inCopyZone = c < cols * 0.44 && r > rows * 0.16 && r < rows * 0.84;
        if (inCopyZone && (c + r) % 3 !== 0) continue;

        const wave =
          Math.sin(c * 0.16 - t * 0.015 + r * 0.12) *
          Math.cos(r * 0.21 + c * 0.07);
        const seamDist = Math.abs(c - splitCol);
        const seamBoost = seamDist < 4 ? (4 - seamDist) * 0.18 : 0;

        let pointerBoost = 0;
        if (!reduced && pointerX > 0) {
          const dx = c * cellW - pointerX;
          const dy = r * cellH - pointerY;
          const dist = Math.hypot(dx, dy);
          if (dist < 140) pointerBoost = (1 - dist / 140) * 0.35;
        }

        const energy = (wave + 1) * 0.32 + seamBoost + pointerBoost;
        if (energy < 0.38) continue;

        const level = Math.min(
          glyphColors.length - 1,
          Math.floor((energy - 0.38) * 5.2),
        );
        const charset = c < splitCol ? RAW_CHARS : RESOLVED_CHARS;
        const ch = charset[(c * 7 + r * 13 + Math.floor(t * 0.04)) % charset.length];

        ctx.fillStyle = glyphColors[level];
        ctx.fillText(ch, c * cellW, r * cellH);
      }
    }
  }

  function tick(now: number) {
    if (!visible || reduced) return;
    if (now - lastDraw >= 33) {
      lastDraw = now;
      frame += 1;
      draw(frame);
    }
    rafId = requestAnimationFrame(tick);
  }

  const ro = new ResizeObserver(() => resize());
  ro.observe(canvas);

  const io = new IntersectionObserver(
    ([entry]) => {
      visible = Boolean(entry?.isIntersecting);
      if (visible && !reduced) {
        cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(tick);
      }
    },
    { threshold: 0.01 },
  );
  io.observe(canvas);

  const hero = canvas.closest("section");
  if (hero && !reduced) {
    hero.addEventListener(
      "pointermove",
      (ev) => {
        const rect = canvas.getBoundingClientRect();
        pointerX = ev.clientX - rect.left;
        pointerY = ev.clientY - rect.top;
      },
      { passive: true },
    );
    hero.addEventListener(
      "pointerleave",
      () => {
        pointerX = -9999;
        pointerY = -9999;
      },
      { passive: true },
    );
  }

  resize();
  if (!reduced) {
    rafId = requestAnimationFrame(tick);
  }
}
