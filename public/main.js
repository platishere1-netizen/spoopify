(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => Number(n).toLocaleString('en-US');
  const compact = (n) => (n >= 1e9 ? (n / 1e9).toFixed(1) + 'B+' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M+' : n >= 1e4 ? Math.round(n / 1e3) + 'K+' : fmt(n));
  const httpsOnly = (u) => (/^https:\/\//i.test(u || '') ? u : '');

  // ---------- preloader ----------
  const pre = $('#preloader');
  const finish = () => { pre.classList.add('done'); document.body.classList.remove('loading'); setTimeout(() => pre.remove(), 900); };
  const minShow = new Promise((r) => setTimeout(r, 500));
  const loaded = new Promise((r) => (document.readyState === 'complete' ? r() : addEventListener('load', r, { once: true })));
  Promise.race([Promise.all([minShow, loaded]), new Promise((r) => setTimeout(r, 3000))]).then(finish);

  // ---------- hero background: your clips > screenshots of your own games > animated fallback ----------
  const canvas = $('#scene'), video = $('#heroVideo');
  const statsP = fetch('/api/stats', { signal: AbortSignal.timeout(25000) }).then((r) => r.json()).catch(() => ({ games: {}, placeToUniverse: {}, media: [], totals: { playing: 0, visits: 0 } }));
  let scene = null;
  (async () => {
    let clips = [];
    try { clips = await (await fetch('/api/clips')).json(); } catch {}
    if (clips.length) {
      video.hidden = false; canvas.hidden = true;
      video.classList.add('on');
      if (clips.length === 1) { video.src = clips[0]; video.loop = true; video.play().catch(() => {}); return; }
      video.loop = false; video.removeAttribute('loop');
      const vb = video.cloneNode(); vb.id = 'heroVideo2'; vb.classList.remove('on'); video.after(vb);
      const vids = [video, vb]; let cur = 0, idx = 0;
      vids[0].src = clips[0]; vids[0].play().catch(() => {});
      const arm = () => {
        const nextIdx = (idx + 1) % clips.length, other = vids[1 - cur];
        other.src = clips[nextIdx]; other.load();
        vids[cur].onended = () => {
          other.currentTime = 0; other.play().catch(() => {});
          other.classList.add('on'); vids[cur].classList.remove('on');
          cur = 1 - cur; idx = nextIdx; arm();
        };
      };
      arm();
      return;
    }
    const st = await statsP;
    const shots = (st.media || []).slice(0, 12);
    if (shots.length) {
      video.remove(); canvas.hidden = true;
      const wrap = document.createElement('div'); wrap.className = 'slides';
      shots.forEach((u) => { const d = document.createElement('div'); d.className = 'slide'; d.style.backgroundImage = `url("${u}")`; wrap.appendChild(d); });
      $('.hero-bg').prepend(wrap);
      const els = [...wrap.children]; let i = 0;
      const show = () => { els.forEach((e, k) => { e.classList.remove('on'); if (k === i) { void e.offsetWidth; e.classList.add('on'); } }); i = (i + 1) % els.length; };
      show(); setInterval(show, 5000);
      return;
    }
    video.remove();
    scene = window.HeistScene && window.HeistScene.start(canvas);
    if (!scene) { canvas.hidden = true; return; }
    scene.play();
    new IntersectionObserver((es) => es.forEach((e) => (e.isIntersecting ? scene.play() : scene.pause())), { threshold: 0.02 }).observe($('#home'));
  })();

  // ---------- nav ----------
  const nav = $('#nav');
  const onScroll = () => nav.classList.toggle('scrolled', scrollY > 30);
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  const burger = $('#burger'), links = $('#links');
  burger.addEventListener('click', () => { burger.classList.toggle('open'); links.classList.toggle('open'); });
  $$('#links a').forEach((a) => a.addEventListener('click', () => { burger.classList.remove('open'); links.classList.remove('open'); }));
  const spy = new IntersectionObserver((es) => es.forEach((e) => {
    if (e.isIntersecting) $$('#links a').forEach((a) => a.classList.toggle('active', a.getAttribute('href') === '#' + e.target.id));
  }), { rootMargin: '-45% 0px -50% 0px' });
  $$('main section[id]').forEach((s) => spy.observe(s));

  // ---------- scroll effects: progress bar + hero parallax ----------
  const prog = $('#prog'), heroIn = $('.hero-in'), heroBg = $('.hero-bg'), heroEl = $('#home');
  let ticking = false;
  const onFrame = () => {
    ticking = false;
    const y = scrollY, h = document.documentElement.scrollHeight - innerHeight;
    prog.style.transform = `scaleX(${h > 0 ? y / h : 0})`;
    if (y < heroEl.offsetHeight + 200) {
      const p = Math.min(y / heroEl.offsetHeight, 1);
      heroBg.style.transform = `translate3d(0,${y * 0.35}px,0) scale(${1 + p * 0.12})`;
      heroIn.style.transform = `translate3d(0,${y * 0.18}px,0) scale(${1 - p * 0.08})`;
      heroIn.style.opacity = String(1 - p * 1.25);
    }
  };
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onFrame); } }, { passive: true });
  onFrame();

  // ---------- reveal on scroll ----------
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    const sib = [...e.target.parentElement.children].filter((c) => c.hasAttribute('data-r'));
    e.target.style.transitionDelay = Math.min(sib.indexOf(e.target), 6) * 0.08 + 's';
    e.target.classList.add('in');
    io.unobserve(e.target);
  }), { threshold: 0.12 });
  const observeAll = () => $$('[data-r]:not(.in)').forEach((el) => io.observe(el));
  observeAll();

  function countUp(el, to, fmtFn) {
    const t0 = performance.now(), dur = 1700;
    const step = (t) => {
      const p = Math.min((t - t0) / dur, 1);
      el.textContent = fmtFn(Math.round(to * (1 - Math.pow(1 - p, 3))));
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // ---------- content ----------
  // Render everything from data.json straight away; live Roblox numbers/images are filled in when they arrive.
  const EMPTY = { games: {}, placeToUniverse: {}, media: [], totals: { playing: 0, visits: 0 } };
  fetch('/data.json', { cache: 'no-cache' }).then((r) => r.json()).then((d) => {
    const showStats = (st) => {
      const players = (st.totals && st.totals.playing) || (d.hero && d.hero.players) || 0;
      const visits = (st.totals && st.totals.visits) || (d.hero && d.hero.visits) || 0;
      if (players > 0 || visits > 0) {
        $('#heroStats').hidden = false;
        setTimeout(() => { countUp($('#stPlayers'), players, fmt); countUp($('#stVisits'), visits, compact); }, 400);
      }
    };
    showStats(EMPTY);
    buildShowcase(d.games || [], {}, {});
    statsP.then((st) => {
      if (!st || !st.games || !Object.keys(st.games).length) return;
      showStats(st);
      buildShowcase(d.games || [], st.games, st.placeToUniverse || {});
    });

    // roles
    $('#roleList').innerHTML = (d.roles || []).map((r) => `
      <a class="role" data-r href="#contact" data-role="${esc(r.title)}">
        <small>${esc(r.type)}</small><h3>${esc(r.title)}</h3><p>${esc(r.desc)}</p>
        <span class="go">Apply <svg class="ico"><use href="#i-arrow"/></svg></span>
      </a>`).join('');
    $$('.role').forEach((a) => a.addEventListener('click', () => { const m = $('#contactForm textarea'); if (!m.value) m.value = `Hi! I'd like to apply for: ${a.dataset.role}\n\n`; }));

    // links
    const L = d.links || {};
    $('#lnkDiscord').href = httpsOnly(L.discord) || '#';
    $('#lnkEmail').href = 'mailto:' + (L.email || '');
    $('#lnkGroup').href = httpsOnly(L.group) || '#';
    $('#ftDiscord').href = httpsOnly(L.discord) || '#';
    $('#ftGroup').href = httpsOnly(L.group) || '#';
    observeAll();
  }).catch(observeAll);


  // ---------- games showcase ----------
  function buildShowcase(games, live, p2u) {
    const track = $('#gsTrack'), stage = $('#gsStage'), bgs = $('#gsBgs'), dots = $('#gsDots'), count = $('#gsCount');
    const n = games.length;
    if (!n) { $('#games').hidden = true; return; }
    const info = games.map((g) => {
      const u = g.universeId || p2u[String(g.placeId)] || '';
      const s = live[String(u)] || {};
      const place = g.placeId || s.placeId;
      return { g, s, url: place ? `https://www.roblox.com/games/${encodeURIComponent(place)}` : httpsOnly(g.url), img: httpsOnly(g.image) || s.icon || '' };
    });
    stage.innerHTML = info.map(({ g, s, url, img }, i) => `
      <div class="gs-slide">
        <div class="gs-img">${img ? `<img src="${esc(img)}" alt="${esc(g.title)}" referrerpolicy="no-referrer">` : ''}</div>
        <div class="gs-info">
          <div class="gs-num">${String(i + 1).padStart(2, '0')}</div>
          <h3>${esc(g.title)}</h3>
          <span class="gs-tag">${esc(g.tag || 'Roblox game')}</span>
          <p>${esc(g.desc)}</p>
          ${s.visits != null ? `<div class="gs-stats"><span><b>${fmt(s.playing || 0)}</b>playing now</span><span><b>${compact(s.visits)}</b>visits</span></div>` : ''}
          ${url ? `<a class="btn btn-blue sm" href="${esc(url)}" target="_blank" rel="noopener">Play on Roblox</a>` : ''}
        </div>
      </div>`).join('');
    bgs.innerHTML = info.map((x) => `<i${x.img ? ` style="background-image:url('${esc(x.img)}')"` : ''}></i>`).join('');
    dots.innerHTML = info.map(() => '<i><b></b></i>').join('');
    SC = { slides: [...stage.children], bgEls: [...bgs.querySelectorAll('i')], bars: [...dots.querySelectorAll('b')], n, track, count };
    size();
    if (!scBound) { scBound = true; bindShowcase(); }
    drawShowcase();
  }

  let SC = null, scBound = false, scTick = false, scSnap = 0;
  const ease = (x) => x * x * (3 - 2 * x);
  const small = () => innerWidth <= 800;
  function size() { if (SC) SC.track.style.height = `calc((100vh - 66px) * ${1 + (SC.n - 1) * 0.9})`; }
  function drawShowcase() {
    scTick = false;
    if (!SC) return;
    const { slides, bgEls, bars, n, track, count } = SC;
    const r = track.getBoundingClientRect(), span = r.height - (innerHeight - 66);
    const p = span > 0 ? Math.min(Math.max(-r.top / span, 0), 1) : 0;
    const f0 = p * (n - 1), base = Math.min(Math.floor(f0), n - 1), fr = f0 - base;
    const f = n === 1 ? 0 : base + ease(fr);
    slides.forEach((el, i) => {
      const d = i - f, ad = Math.min(Math.abs(d), 1.4);
      const x = d * (small() ? 45 : 52);
      el.style.transform = `translate3d(${x}%,0,${-ad * 90}px) rotateY(${-d * 14}deg) scale(${1 - ad * 0.1})`;
      el.style.opacity = String(Math.max(0, 1 - ad * 1.6));
      el.style.filter = ad > 0.3 ? `blur(${(ad - 0.3) * 6}px)` : 'none';
      el.style.pointerEvents = ad < 0.45 ? 'auto' : 'none';
      el.style.zIndex = String(10 - Math.round(ad * 5));
      bgEls[i].style.opacity = String(Math.max(0, 1 - ad * 1.4) * 0.75);
      bars[i].style.transform = `scaleX(${Math.min(Math.max(f - i + 1, 0), 1)})`;
    });
    count.textContent = `${String(Math.round(f) + 1).padStart(2, '0')} / ${String(n).padStart(2, '0')}`;
  }
  function snapShowcase() {
    if (!SC || SC.n < 2) return;
    const r = SC.track.getBoundingClientRect(), span = r.height - (innerHeight - 66);
    if (span <= 0) return;
    const p = -r.top / span;
    if (p <= 0 || p >= 1) return;                       // outside the pinned part: leave scrolling alone
    const f0 = p * (SC.n - 1), tgt = Math.round(f0);
    if (Math.abs(f0 - tgt) < 0.02) return;
    scrollTo({ top: scrollY + r.top + (tgt / (SC.n - 1)) * span, behavior: 'smooth' });
  }
  function bindShowcase() {
    addEventListener('scroll', () => {
      if (!scTick) { scTick = true; requestAnimationFrame(drawShowcase); }
      clearTimeout(scSnap); scSnap = setTimeout(snapShowcase, 140);
    }, { passive: true });
    addEventListener('resize', () => { size(); drawShowcase(); });
  }

  // ---------- contact form ----------
  const form = $('#contactForm'), msg = $('#formMsg');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('button', form);
    msg.className = ''; msg.textContent = '';
    btn.disabled = true; btn.textContent = 'Sending…';
    try {
      const r = await fetch('/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(new FormData(form))) });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || 'Something went wrong.');
      msg.className = 'ok'; msg.textContent = "Sent! We'll get back to you soon.";
      form.reset();
    } catch (err) { msg.className = 'err'; msg.textContent = err.message; }
    finally { btn.disabled = false; btn.textContent = 'Send message'; }
  });

  $('#yr').textContent = new Date().getFullYear();
})();
