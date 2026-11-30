// Shared pieces: icons, the rotating panorama, the 3D figure, flat skin previews, toggle, modal.
import { useEffect, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { SkinViewer, IdleAnimation, WalkingAnimation } from 'skinview3d';

// ---------- icons (24px stroke set, drawn for this app) ----------
const P = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
export const Icon = {
  play: <svg viewBox="0 0 24 24" {...P}><path d="M7 4.5v15l12-7.5z" /></svg>,
  worlds: <svg viewBox="0 0 24 24" {...P}><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.5 2.6 3.6 5.4 3.6 8.5s-1.1 5.9-3.6 8.5M12 3.5C9.5 6.1 8.4 8.9 8.4 12s1.1 5.9 3.6 8.5" /></svg>,
  mods: <svg viewBox="0 0 24 24" {...P}><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" /><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" /></svg>,
  skins: <svg viewBox="0 0 24 24" {...P}><rect x="8" y="2.5" width="8" height="7" rx="1" /><path d="M7 11h10v7H7zM7 11l-3 1v5M17 11l3 1v5M9 18v3.5M15 18v3.5" /></svg>,
  settings: <svg viewBox="0 0 24 24" {...P}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>,
  min: <svg viewBox="0 0 24 24" width="14" height="14" {...P}><path d="M5 12h14" /></svg>,
  close: <svg viewBox="0 0 24 24" width="14" height="14" {...P}><path d="M6 6l12 12M18 6L6 18" /></svg>,
  chevron: <svg viewBox="0 0 24 24" width="16" height="16" {...P}><path d="M6 9l6 6 6-6" /></svg>,
  folder: <svg viewBox="0 0 24 24" {...P}><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>,
  plus: <svg viewBox="0 0 24 24" {...P}><path d="M12 5v14M5 12h14" /></svg>,
  trash: <svg viewBox="0 0 24 24" {...P}><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></svg>,
  save: <svg viewBox="0 0 24 24" {...P}><path d="M12 3v12M7 10l5 5 5-5M5 21h14" /></svg>,
  restore: <svg viewBox="0 0 24 24" {...P}><path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5" /></svg>,
  update: <svg viewBox="0 0 24 24" {...P}><path d="M21 12a9 9 0 0 1-15.5 6.2M3 12A9 9 0 0 1 18.5 5.8M18 2v4h-4M6 22v-4h4" /></svg>,
  warn: <svg viewBox="0 0 24 24" width="14" height="14" {...P}><path d="M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /></svg>,
  cube: <svg viewBox="0 0 24 24" width="18" height="18" {...P}><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" /></svg>,
  search: <svg viewBox="0 0 24 24" {...P}><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>,
  check: <svg viewBox="0 0 24 24" {...P}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>,
  clock: <svg viewBox="0 0 24 24" {...P}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg>,
  sun: <svg viewBox="0 0 24 24" {...P}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>,
};

// ---------- the title screen panorama: six faces on a cube, slowly turning, as in the game ----------
export function Panorama({ faces }: { faces: string[] }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(85, 1, 0.1, 10);
    // Minecraft: 0 front, 1 right, 2 back, 3 left, 4 up, 5 down. three.js order: +x, -x, +y, -y, +z, -z (camera starts facing -z).
    const tex = new THREE.CubeTextureLoader().load([faces[1], faces[3], faces[4], faces[5], faces[2], faces[0]]);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.LinearFilter;
    scene.background = tex;
    const resize = () => { const w = el.clientWidth, h = el.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
    const ro = new ResizeObserver(resize); ro.observe(el); resize();
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    const t0 = performance.now();
    const frame = (t: number) => {
      const s = (t - t0) / 1000;
      camera.rotation.order = 'YXZ';
      camera.rotation.y = still ? 0.6 : 0.6 - s * 0.035;   // slow turn, like the game's menu
      camera.rotation.x = -0.04 + Math.sin(s * 0.05) * 0.03; // just under the horizon
      renderer.render(scene, camera);
      if (!still) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); tex.dispose(); renderer.dispose(); el.removeChild(renderer.domElement); };
  }, [faces]);
  return <div className="pano" ref={host} />;
}

// ---------- the 3D player ----------
export function Figure({ skin, model, width, height, walk = false, rotate = true }: { skin: string; model: 'classic' | 'slim'; width: number; height: number; walk?: boolean; rotate?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const viewer = useRef<SkinViewer | null>(null);
  useEffect(() => {
    const v = new SkinViewer({ canvas: ref.current!, width, height, enableControls: true, zoom: 0.7, fov: 40 });
    v.controls.enableZoom = false;
    v.controls.enablePan = false;
    v.globalLight.intensity = 3;
    v.cameraLight.intensity = 0.6;
    v.playerObject.rotation.y = 0.4; // three-quarter view, face towards the room
    viewer.current = v;
    return () => { v.dispose(); viewer.current = null; };
  }, [width, height]);
  useEffect(() => {
    const v = viewer.current;
    if (!v) return;
    void v.loadSkin(skin, { model: model === 'slim' ? 'slim' : 'default' });
  }, [skin, model, width, height]);
  useEffect(() => {
    const v = viewer.current;
    if (!v) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    v.animation = still ? null : walk ? new WalkingAnimation() : new IdleAnimation();
    if (v.animation) v.animation.speed = walk ? 0.6 : 1;
    v.autoRotate = rotate && !still;
    v.autoRotateSpeed = 0.35; // rad/s: one turn in ~18 s
  }, [walk, rotate, width, height]);
  return <canvas ref={ref} />;
}

// ---------- flat front view of a skin (cheap: many fit on one page, no WebGL) ----------
export function FlatSkin({ src, model, scale = 4 }: { src: string; model: 'classic' | 'slim'; scale?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      const c = ref.current;
      if (!c) return;
      const g = c.getContext('2d')!;
      g.imageSmoothingEnabled = false;
      g.clearRect(0, 0, c.width, c.height);
      const old = img.height === 32; // 64x32: no separate left limbs, no overlays on body/limbs
      const aw = model === 'slim' ? 3 : 4;
      const S = scale;
      const d = (sx: number, sy: number, w: number, h: number, dx: number, dy: number, flip = false) => {
        if (flip) { g.save(); g.translate((dx + w) * S, dy * S); g.scale(-1, 1); g.drawImage(img, sx, sy, w, h, 0, 0, w * S, h * S); g.restore(); }
        else g.drawImage(img, sx, sy, w, h, dx * S, dy * S, w * S, h * S);
      };
      const ox = 4 - aw; // keep the body centred whatever the arm width
      // base layer: head, body, right arm (viewer's left), left arm, right leg, left leg
      d(8, 8, 8, 8, 4 + ox, 0);
      d(20, 20, 8, 12, 4 + ox, 8);
      d(44, 20, aw, 12, ox + (4 - aw) + 0, 8);
      if (old) d(44, 20, aw, 12, 12 + ox, 8, true); else d(36, 52, aw, 12, 12 + ox, 8);
      d(4, 20, 4, 12, 4 + ox, 20);
      if (old) d(4, 20, 4, 12, 8 + ox, 20, true); else d(20, 52, 4, 12, 8 + ox, 20);
      // overlay layer: hat, jacket, sleeves, trousers
      d(40, 8, 8, 8, 4 + ox, 0);
      if (!old) {
        d(20, 36, 8, 12, 4 + ox, 8);
        d(44, 36, aw, 12, ox, 8);
        d(52, 52, aw, 12, 12 + ox, 8);
        d(4, 36, 4, 12, 4 + ox, 20);
        d(4, 52, 4, 12, 8 + ox, 20);
      }
    };
    img.src = src;
  }, [src, model, scale]);
  return <canvas ref={ref} width={16 * scale} height={32 * scale} />;
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button className={`toggle${on ? ' on' : ''}`} role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />;
}

export function Modal({ children, onClose }: { children: ReactNode; onClose?: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return <div className="modal-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}><div className="modal" role="dialog">{children}</div></div>;
}

// ---------- the face of a skin (with the hat layer), for small places ----------
export function FlatHead({ src, size = 32 }: { src: string; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      const g = ref.current?.getContext('2d');
      if (!g) return;
      g.imageSmoothingEnabled = false;
      g.clearRect(0, 0, size, size);
      g.drawImage(img, 8, 8, 8, 8, 0, 0, size, size);
      g.drawImage(img, 40, 8, 8, 8, 0, 0, size, size);
    };
    img.src = src;
  }, [src, size]);
  return <canvas ref={ref} width={size} height={size} className="head" />;
}

// ---------- background before the game's panorama exists: slow drifting blocks in warm light ----------
export function BlockField() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const g = c.getContext('2d')!;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const colors = ['#e8a33d', '#c9772b', '#7d9b4a', '#5b7f3a', '#8a6a48', '#4b5563'];
    type B = { x: number; y: number; s: number; v: number; r: number; vr: number; c: string; a: number };
    let blocks: B[] = [];
    const seed = () => {
      const { width: w, height: h } = c;
      blocks = Array.from({ length: Math.round((w * h) / 26000) }, () => ({
        x: Math.random() * w, y: Math.random() * h, s: 10 + Math.random() * 34, v: 6 + Math.random() * 16,
        r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.25, c: colors[(Math.random() * colors.length) | 0], a: 0.08 + Math.random() * 0.22,
      }));
    };
    const resize = () => { c.width = c.clientWidth; c.height = c.clientHeight; seed(); };
    const ro = new ResizeObserver(resize); ro.observe(c); resize();
    let raf = 0;
    let last = performance.now();
    const frame = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000); last = t;
      const { width: w, height: h } = c;
      const grad = g.createRadialGradient(w * 0.7, h * 0.35, 40, w * 0.6, h * 0.5, Math.max(w, h));
      grad.addColorStop(0, '#3b2913'); grad.addColorStop(0.45, '#17130e'); grad.addColorStop(1, '#0c0e12');
      g.fillStyle = grad; g.fillRect(0, 0, w, h);
      for (const b of blocks) {
        if (!still) { b.y -= b.v * dt; b.r += b.vr * dt; if (b.y < -b.s) { b.y = h + b.s; b.x = Math.random() * w; } }
        g.save(); g.translate(b.x, b.y); g.rotate(b.r); g.globalAlpha = b.a;
        g.fillStyle = b.c; g.fillRect(-b.s / 2, -b.s / 2, b.s, b.s);
        g.globalAlpha = b.a * 0.6; g.fillStyle = '#000'; g.fillRect(-b.s / 2, b.s / 6, b.s, b.s / 3); // a shaded lower face
        g.restore();
      }
      g.globalAlpha = 1;
      if (!still) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, []);
  return <canvas ref={ref} className="pano blockfield" />;
}
