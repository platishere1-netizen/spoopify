// Heist hero background: soft blue glow + drifting glassy cubes on a faint grid. 2D canvas, no libraries, no video file.
(function () {
  function start(canvas) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    let W = 0, H = 0, dpr = 1, raf = 0, running = false, last = 0;
    const cubes = [];
    const rnd = (a, b) => a + Math.random() * (b - a);

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = canvas.clientWidth; H = canvas.clientHeight;
      canvas.width = W * dpr; canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.max(10, Math.min(26, Math.round(W / 70)));
      cubes.length = 0;
      for (let i = 0; i < n; i++) cubes.push(spawn(true));
    }
    function spawn(init) {
      const s = rnd(18, 70);
      return { x: rnd(0, W), y: init ? rnd(0, H) : H + s * 2, s, vy: rnd(10, 34) * (s / 40), rot: rnd(0, Math.PI), vr: rnd(-.25, .25), a: rnd(.12, .4), hue: rnd(200, 270) };
    }
    function cube(c) {
      // isometric cube: top, left, right faces
      const s = c.s, h = s * .5;
      ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(Math.sin(c.rot) * .25);
      const g = (l, a) => `hsla(${c.hue},85%,${l}%,${a * c.a * 2.2})`;
      ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(s, -h); ctx.lineTo(0, 0); ctx.lineTo(-s, -h); ctx.closePath(); ctx.fillStyle = g(68, 1); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-s, -h); ctx.lineTo(0, 0); ctx.lineTo(0, s); ctx.lineTo(-s, h); ctx.closePath(); ctx.fillStyle = g(42, 1); ctx.fill();
      ctx.beginPath(); ctx.moveTo(s, -h); ctx.lineTo(0, 0); ctx.lineTo(0, s); ctx.lineTo(s, h); ctx.closePath(); ctx.fillStyle = g(28, 1); ctx.fill();
      ctx.restore();
    }
    function grid(t) {
      ctx.strokeStyle = 'rgba(96,165,250,.07)'; ctx.lineWidth = 1;
      const gap = 56, off = (t * 8) % gap;
      ctx.beginPath();
      for (let x = -gap + off; x < W + gap; x += gap) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
      for (let y = -gap + off; y < H + gap; y += gap) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
      ctx.stroke();
    }
    function frame(now) {
      if (!running) return;
      const dt = Math.min((now - last) / 1000 || 0, .05); last = now;
      ctx.clearRect(0, 0, W, H);
      const g = ctx.createRadialGradient(W * .5, H * 1.05, 0, W * .5, H * 1.05, Math.max(W, H) * .8);
      g.addColorStop(0, 'rgba(37,99,235,.55)'); g.addColorStop(.5, 'rgba(30,58,138,.2)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      const g2 = ctx.createRadialGradient(W * .85, H * .1, 0, W * .85, H * .1, W * .4);
      g2.addColorStop(0, 'rgba(168,85,247,.22)'); g2.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g2; ctx.fillRect(0, 0, W, H);
      grid(now / 1000);
      for (let i = 0; i < cubes.length; i++) {
        const c = cubes[i]; c.y -= c.vy * dt; c.rot += c.vr * dt;
        if (c.y < -c.s * 2) cubes[i] = spawn(false);
        cube(c);
      }
      raf = requestAnimationFrame(frame);
    }
    addEventListener('resize', resize);
    resize();
    return {
      play() { if (running) return; running = true; last = performance.now(); raf = requestAnimationFrame(frame); },
      pause() { running = false; cancelAnimationFrame(raf); },
    };
  }
  window.HeistScene = { start };
})();
