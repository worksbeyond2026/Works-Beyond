"use client";

import { useEffect, useRef } from "react";

const HYD: [number, number] = [78.47, 17.38]; // Hyderabad lon, lat
const TILT = (-18 * Math.PI) / 180; // lean the north pole towards the viewer

/**
 * A realistic dotted Earth (Natural Earth land, see scripts/build-globe-dots.mjs),
 * drawn on canvas and slowly rotating, with Hyderabad pulsing in orange.
 * Pauses off-screen; holds still facing India for reduced motion.
 */
export function Globe({ className = "", speed = 6 }: { className?: string; speed?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let dots: Float32Array | null = null; // packed lon/lat radians
    let raf = 0;
    let visible = false;
    let size = 0;
    let dpr = 1;
    let rot = (-HYD[0] * Math.PI) / 180 + 0.35; // start with India just right of centre
    let last = performance.now();

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      size = canvas.clientWidth;
      canvas.width = Math.round(size * dpr);
      canvas.height = Math.round(size * dpr);
    };

    const project = (lon: number, lat: number) => {
      const cl = Math.cos(lat);
      const x = cl * Math.sin(lon + rot);
      const y0 = Math.sin(lat);
      const z0 = cl * Math.cos(lon + rot);
      const y = y0 * Math.cos(TILT) - z0 * Math.sin(TILT);
      const z = y0 * Math.sin(TILT) + z0 * Math.cos(TILT);
      return [x, y, z] as const;
    };

    const draw = (t: number) => {
      const R = size / 2;
      if (R < 4) return; // not laid out yet (hidden or zero-width): nothing to draw
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);

      // sphere body
      const body = ctx.createRadialGradient(R * 0.7, R * 0.5, R * 0.1, R, R, R);
      body.addColorStop(0, "#2a2a30");
      body.addColorStop(1, "#0a0a0c");
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.arc(R, R, R - 1, 0, Math.PI * 2);
      ctx.fill();

      // land dots
      if (dots) {
        const r = Math.max(0.9, size / 520);
        for (let i = 0; i < dots.length; i += 2) {
          const [x, y, z] = project(dots[i], dots[i + 1]);
          if (z <= 0) continue;
          ctx.globalAlpha = 0.15 + z * 0.85;
          ctx.fillStyle = "#ececf0";
          ctx.fillRect(R + x * R - r, R - y * R - r, r * 2, r * 2);
        }
        ctx.globalAlpha = 1;
      }

      // rim light
      const rim = ctx.createRadialGradient(R, R, R * 0.86, R, R, R);
      rim.addColorStop(0, "rgba(255,255,255,0)");
      rim.addColorStop(0.92, "rgba(255,255,255,0.10)");
      rim.addColorStop(1, "rgba(255,255,255,0.28)");
      ctx.fillStyle = rim;
      ctx.beginPath();
      ctx.arc(R, R, R, 0, Math.PI * 2);
      ctx.fill();

      // Hyderabad
      const [hx, hy, hz] = project((HYD[0] * Math.PI) / 180, (HYD[1] * Math.PI) / 180);
      if (hz > 0) {
        const px = R + hx * R, py = R - hy * R;
        const pulse = (t / 2200) % 1;
        ctx.globalAlpha = (1 - pulse) * hz;
        ctx.strokeStyle = "#ff5a24";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(px, py, 4 + pulse * size * 0.05, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = hz;
        ctx.fillStyle = "#ff5a24";
        ctx.shadowColor = "#ff5a24";
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.arc(px, py, Math.max(3, size / 120), 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.globalAlpha = 1;
      }
    };

    const loop = (t: number) => {
      const dt = Math.min(64, t - last);
      last = t;
      rot += (dt / 1000) * ((speed * Math.PI) / 180);
      draw(t);
      if (visible) raf = requestAnimationFrame(loop);
    };

    const start = () => {
      cancelAnimationFrame(raf);
      last = performance.now();
      if (reduce) draw(0);
      else raf = requestAnimationFrame(loop);
    };

    resize();
    draw(0);
    const ro = new ResizeObserver(() => { resize(); draw(performance.now()); });
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) {
        if (!dots) {
          fetch("/media/globe-dots.json")
            .then((r) => r.json())
            .then((d: [number, number][]) => {
              const f = new Float32Array(d.length * 2);
              d.forEach(([lon, lat], i) => { f[i * 2] = (lon * Math.PI) / 180; f[i * 2 + 1] = (lat * Math.PI) / 180; });
              dots = f;
              start();
            })
            .catch(() => {});
        } else start();
      } else cancelAnimationFrame(raf);
    }, { rootMargin: "100px" });
    io.observe(canvas);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); };
  }, [speed]);

  return <canvas ref={ref} aria-hidden className={`block aspect-square w-full ${className}`} />;
}
