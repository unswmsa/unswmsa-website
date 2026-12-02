import { useEffect, useRef, useState } from 'react';
import { Icon } from '@iconify/react';
import { MAROON } from '../about/AboutComponents';
import './Magazine.css';

// PDF.js (iused modzaillas's free PDF reader), loaded once from a CDN
const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/';
let pdfjsPromise;
export const loadPdfjs = () =>
  (pdfjsPromise ??= import(/* @vite-ignore */ PDFJS + 'pdf.min.mjs').then((m) => {
    m.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.mjs';
    return m;
  }));

export default function Magazine({ src, flipMs = 750 }) {
  const rootRef = useRef(), stageRef = useRef(), bookRef = useRef(), api = useRef({});
  const [ui, setUi] = useState({ status: 'Loading magazine…', atStart: true, atEnd: true, sound: true });

  useEffect(() => {
    const root = rootRef.current, stage = stageRef.current, book = bookRef.current;
    const ac = new AbortController();
    const on = (el, ev, fn) => el.addEventListener(ev, fn, { signal: ac.signal });
    let dead = false, task, doc, ro, timer, actx, noise, drag = null;
    let total = 0, ratio = 0.707, single = null, order = [], leaves = [], current = 0, z = 1, targetH = 0;
    let queue = Promise.resolve(), sound = true;
    try { sound = localStorage.getItem('mag-sound') !== 'off'; } catch {}

    (async () => {
      try {
        const pdfjs = await loadPdfjs();
        if (dead) return;
        task = pdfjs.getDocument({ url: src });
        doc = await task.promise;
        const vp = (await doc.getPage(1)).getViewport({ scale: 1 });
        if (dead) return;
        ratio = vp.width / vp.height;
        total = doc.numPages;
      } catch (e) {
        if (!dead) { console.error(e); setUi((u) => ({ ...u, status: "Couldn't load the magazine." })); }
        return;
      }
      setUi((u) => ({ ...u, status: null }));
      api.current = { next, prev, toggleSound, toggleFs };
      ro = new ResizeObserver(fit);
      ro.observe(stage);
    })();

    function fit() {
      const pad = parseFloat(getComputedStyle(stage).paddingLeft) * 2;
      const aw = stage.clientWidth - pad, ah = stage.clientHeight - pad;
      const spreadH = Math.min(ah, aw / (2 * ratio)), singleH = Math.min(ah, aw / ratio);
      const s = spreadH < 0.7 * singleH;
      const h = Math.max(50, s ? singleH : spreadH);
      Object.assign(book.style, { width: 2 * h * ratio + 'px', height: h + 'px' });
      targetH = Math.min(2400, Math.round(h * Math.min(devicePixelRatio || 1, 2)));
      if (s !== single) build(s);
      else { clearTimeout(timer); timer = setTimeout(renderNear, 150); }
    }

    function build(s) {
      const keep = visible()[0] ?? 1;
      single = s;
      leaves.forEach((l) => cancelAnimationFrame(l.raf));
      book.replaceChildren();
      order = Array.from({ length: total }, (_, i) => i + 1);
      if (!s && total > 1 && total % 2) order.splice(total - 1, 0, null);
      const pairs = s ? order.map((n) => [n, null]) : order.flatMap((n, i) => (i % 2 ? [] : [[n, order[i + 1]]]));
      leaves = pairs.map(([a, b]) => {
        const el = book.appendChild(document.createElement('div'));
        el.className = 'mag-leaf';
        const faces = [face(el, a, 'front'), face(el, b, 'back')];
        return { el, faces, angle: 0, raf: 0 };
      });
      const i = order.indexOf(keep);
      current = s ? i : Math.floor((i + 1) / 2);
      z = leaves.length + 1;
      leaves.forEach((l, j) => setAngle(l, j < current ? -180 : 0));
      book.classList.toggle('single', s);
      update();
    }

    function face(parent, num, side) {
      const el = parent.appendChild(document.createElement('div'));
      el.className = 'mag-face ' + side;
      const canvas = num ? el.appendChild(document.createElement('canvas')) : null;
      const shade = el.appendChild(document.createElement('div'));
      shade.className = 'mag-shade';
      return { canvas, shade, num, h: 0 };
    }

    const visible = () => (single ? [order[current]] : [order[2 * current - 1], order[2 * current]]).filter(Boolean);
    const maxC = () => leaves.length - (single ? 1 : 0);

    function update() {
      book.classList.toggle('at-front', !single && current === 0);
      book.classList.toggle('at-back', !single && current === leaves.length);
      setUi((u) => ({
        ...u, label: `${visible().join('–')} / ${total}`, atStart: current === 0, atEnd: current >= maxC(),
        sound, fs: !!document.fullscreenElement,
      }));
      restack();
      renderNear();
    }

    function renderNear() {
      if (dead) return;
      [0, -1, 1, -2, 2].forEach((o) => leaves[current + o]?.faces.forEach(render));
      leaves.forEach((l, i) => Math.abs(i - current) > 4 && l.faces.forEach((f) => {
        if (f.h && !f.busy) { f.canvas.width = 0; f.h = 0; }
      }));
    }

    function render(f) {
      if (!f.canvas || f.busy || f.h >= targetH * 0.9) return;
      f.busy = true;
      queue = queue.then(async () => {
        try {
          if (dead || !f.canvas.isConnected) return;
          const h = targetH, page = await doc.getPage(f.num);
          const vp = page.getViewport({ scale: h / page.getViewport({ scale: 1 }).height });
          const off = document.createElement('canvas');
          Object.assign(off, { width: Math.ceil(vp.width), height: Math.ceil(vp.height) });
          await page.render({ canvasContext: off.getContext('2d'), viewport: vp }).promise;
          if (dead) return;
          Object.assign(f.canvas, { width: off.width, height: off.height });
          f.canvas.getContext('2d').drawImage(off, 0, 0);
          f.h = h;
          off.width = off.height = 0; // free memory right away (Safari is slow to)
          page.cleanup();
        } catch (e) { if (!dead) console.error(e); } finally { f.busy = false; }
      });
    }

    function setAngle(l, a) {
      l.angle = a;
      l.el.style.transform = `rotateY(${a}deg)`;
      const lift = Math.sin((-a * Math.PI) / 180) * 0.7;
      l.faces[0].shade.style.opacity = a > -90 ? lift : 0;
      l.faces[1].shade.style.opacity = a > -90 ? 0 : lift;
    }

    // only pages near the reader stay in the layout, or iPhones run out of memory
    const restack = () => leaves.forEach((l, i) => {
      const busy = l.raf || drag?.leaf === l;
      l.el.style.display = busy || Math.abs(i - current) <= 2 ? '' : 'none';
      if (!busy) l.el.style.zIndex = i < current ? i + 1 : leaves.length - i;
    });

    function animate(l, to) {
      cancelAnimationFrame(l.raf);
      l.el.style.display = '';
      l.el.style.zIndex = ++z;
      const from = l.angle, t0 = performance.now(), dur = Math.max(180, (flipMs * Math.abs(to - from)) / 180);
      const step = (now) => {
        const p = Math.min(1, (now - t0) / dur);
        setAngle(l, from + (to - from) * (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2));
        l.raf = p < 1 ? requestAnimationFrame(step) : 0;
        if (p === 1) restack();
      };
      l.raf = requestAnimationFrame(step);
    }

    function turn(l, to) { playFlip(); update(); animate(l, to); }
    function next() { if (current < maxC()) turn(leaves[current++], -180); }
    function prev() { if (current > 0) turn(leaves[--current], 0); }

    on(book, 'pointerdown', (e) => {
      if (e.button || !leaves.length) return;
      const r = book.getBoundingClientRect(), spine = r.left + r.width / 2, pw = r.width / 2;
      drag = { spine, pw, px0: (e.clientX - spine) / pw, x0: e.clientX, lastX: e.clientX, lastT: e.timeStamp, vx: 0 };
      book.setPointerCapture(e.pointerId);
    });

    on(book, 'pointermove', (e) => {
      if (!drag) return;
      if (!drag.leaf) {
        const dx = e.clientX - drag.x0;
        if (Math.abs(dx) < 6) return;
        const fwd = single ? dx < 0 : drag.px0 > 0;
        const leaf = fwd ? current < maxC() && leaves[current] : current > 0 && leaves[current - 1];
        if (!leaf) { drag = null; return; }
        Object.assign(drag, { leaf, fwd });
        cancelAnimationFrame(leaf.raf);
        leaf.raf = 0;
        leaf.el.style.display = '';
        leaf.el.style.zIndex = ++z;
      }
      drag.vx = drag.vx * 0.6 + ((e.clientX - drag.lastX) / Math.max(1, e.timeStamp - drag.lastT)) * 0.4;
      drag.lastX = e.clientX;
      drag.lastT = e.timeStamp;
      const px = Math.max(-1, Math.min(1, (e.clientX - drag.spine) / drag.pw)), p0 = drag.px0;
      const prog = drag.fwd ? (p0 - px) / Math.max(0.1, single ? p0 : p0 + 1) : (px - p0) / Math.max(0.1, 1 - p0);
      const t = Math.max(0, Math.min(1, prog));
      setAngle(drag.leaf, (-Math.acos(drag.fwd ? 1 - 2 * t : 2 * t - 1) * 180) / Math.PI);
    });

    const end = () => {
      if (!drag) return;
      const { leaf, fwd, vx, px0 } = drag;
      drag = null;
      if (!leaf) return (single ? px0 > 0.3 : px0 > 0) ? next() : prev();
      const done = Math.abs(vx) > 0.4 ? vx < 0 : leaf.angle < -90;
      if (fwd === done) { current += fwd ? 1 : -1; playFlip(); update(); }
      animate(leaf, done ? -180 : 0);
    };
    on(book, 'pointerup', end);
    on(book, 'pointercancel', end);

    on(document, 'keydown', (e) => {
      const fn = { ArrowRight: next, ArrowLeft: prev, m: toggleSound, f: toggleFs }[e.key];
      if (fn && leaves.length && !drag && !e.target.closest?.('input, textarea')) { e.preventDefault(); fn(); }
    });
    on(document, 'fullscreenchange', () => leaves.length && update());

    function toggleSound() {
      sound = !sound;
      try { localStorage.setItem('mag-sound', sound ? 'on' : 'off'); } catch {}
      update();
    }
    function toggleFs() {
      if (document.fullscreenElement) document.exitFullscreen();
      else root.requestFullscreen?.().catch(() => {});
    }

    function playFlip() {
      if (!sound) return;
      try {
        actx ??= new (window.AudioContext || window.webkitAudioContext)();
        actx.resume();
        if (!noise) {
          noise = actx.createBuffer(1, (actx.sampleRate * 0.7) | 0, actx.sampleRate);
          let b = 0;
          noise.getChannelData(0).forEach((_, i, d) => { const w = Math.random() * 2 - 1; b = (b + 0.02 * w) / 1.02; d[i] = w * 0.5 + b * 3.5; });
        }
        const out = actx.createDynamicsCompressor(), vol = actx.createGain();
        out.threshold.value = -10;
        out.ratio.value = 4;
        vol.gain.value = 0.8;
        out.connect(vol).connect(actx.destination);
        const burst = (start, type, f0, f1, peak, len) => {
          const s = actx.createBufferSource(), f = actx.createBiquadFilter(), g = actx.createGain();
          s.buffer = noise;
          f.type = type;
          f.Q.value = 0.6;
          f.frequency.setValueAtTime(f0, start);
          f.frequency.exponentialRampToValueAtTime(f1, start + len);
          g.gain.setValueAtTime(1e-4, start);
          g.gain.exponentialRampToValueAtTime(peak, start + Math.min(0.05, len * 0.1));
          g.gain.exponentialRampToValueAtTime(peak * 0.3, start + len * 0.6);
          g.gain.exponentialRampToValueAtTime(1e-4, start + len);
          s.connect(f).connect(g).connect(out);
          s.start(start, Math.random() * 0.2);
          s.stop(start + len);
        };
        const t = actx.currentTime;
        burst(t, 'bandpass', 3800, 1100, 1.8, 0.5);
        burst(t + (flipMs / 1000) * 0.8, 'lowpass', 1400, 1400, 2.2, 0.14);
      } catch {}
    }

    return () => {
      dead = true;
      ac.abort();
      ro?.disconnect();
      clearTimeout(timer);
      leaves.forEach((l) => cancelAnimationFrame(l.raf));
      book.replaceChildren();
      book.className = 'mag-book';
      task?.destroy();
      actx?.close();
    };
  }, [src, flipMs]);

  const act = (k) => () => api.current[k]?.();
  const btn = 'w-10 h-10 grid place-items-center rounded-lg hover:bg-white/10 disabled:opacity-30 disabled:hover:bg-transparent';

  return (
    <div ref={rootRef} className="flex flex-col h-full bg-inherit text-white">
      <div ref={stageRef} className="relative flex-1 min-h-0 overflow-hidden flex items-center justify-center p-4 sm:p-7">
        <div ref={bookRef} className="mag-book" />
        {ui.status && <p className="absolute inset-0 grid place-items-center p-8 text-center opacity-80">{ui.status}</p>}
      </div>

      <div className="flex items-center justify-center gap-2 pt-2.5 pb-[max(10px,env(safe-area-inset-bottom))]" style={{ backgroundColor: MAROON }}>
        <button className={btn} onClick={act('prev')} disabled={ui.atStart} aria-label="Previous page">
          <Icon icon="ph:caret-left-bold" className="w-5 h-5" />
        </button>
        <span className="min-w-[96px] text-center text-sm tabular-nums">{ui.label}</span>
        <button className={btn} onClick={act('next')} disabled={ui.atEnd} aria-label="Next page">
          <Icon icon="ph:caret-right-bold" className="w-5 h-5" />
        </button>
        <button className={btn} onClick={act('toggleSound')} aria-label={ui.sound ? 'Mute' : 'Unmute'}>
          <Icon icon={ui.sound ? 'ph:speaker-high-bold' : 'ph:speaker-x-bold'} className="w-5 h-5" />
        </button>
        {document.fullscreenEnabled && (
          <button className={btn} onClick={act('toggleFs')} aria-label={ui.fs ? 'Exit fullscreen' : 'Fullscreen'}>
            <Icon icon={ui.fs ? 'ph:corners-in-bold' : 'ph:corners-out-bold'} className="w-5 h-5" />
          </button>
        )}
      </div>
    </div>
  );
}