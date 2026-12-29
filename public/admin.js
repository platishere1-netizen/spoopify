(() => {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => Number(n || 0).toLocaleString('en-US');

  const VIEWS = {
    overview: ['Workspace', 'Overview'],
    note: ['The payload', 'Join note'],
    commands: ['On-demand', 'Commands'],
    stubs: ['Payloads', 'Stubs'],
    clients: ['Live', 'Active clients'],
    activity: ['Live feed', 'Activity'],
  };

  let state = null;
  let tab = 'on';
  let draft = { on: '', off: '' };
  let dirty = false;
  let toastTimer = 0;

  const noteText = $('#noteText');
  const preview = $('#preview');
  const charCount = $('#charCount');
  const noteType = $('#noteType');
  const rotateChk = $('#rotateChk');
  const powerBtn = $('#powerBtn');
  const powerHint = $('#powerHint');
  const statusPill = $('#statusPill');
  const agentPill = $('#agentPill');

  function toast(msg, isErr) {
    const el = $('#toast');
    el.textContent = msg;
    el.className = 'toast show' + (isErr ? ' err' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.className = 'toast'; }, 3800);
  }

  async function api(path, body) {
    const r = await fetch(path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.ok === false) throw new Error(j.error || 'HTTP ' + r.status);
    return j;
  }

  function currentText() { return noteText.value; }
  function saveDraft() { draft[tab] = currentText(); }
  function isScript(s) { return /^\s*js:/.test(s || ''); }

  function timeAgo(at) {
    const secs = Math.max(0, Math.round((Date.now() - Number(at || 0)) / 1000));
    if (secs < 5) return 'just now';
    if (secs < 60) return secs + 's ago';
    const mins = Math.round(secs / 60);
    if (mins < 60) return mins + 'm ago';
    return Math.round(mins / 60) + 'h ago';
  }

  function setView(next, push) {
    if (!VIEWS[next]) next = 'overview';
    document.querySelectorAll('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.view === next));
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.dataset.view === next));
    $('#viewEyebrow').textContent = VIEWS[next][0];
    $('#viewTitle').textContent = VIEWS[next][1];
    if (push !== false) {
      try { history.replaceState(null, '', '#' + next); } catch (e) {}
    }
    const main = document.querySelector('.main');
    if (main) main.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function updatePreview() {
    const s = currentText();
    let body = s.replace(/^\s*js:/, '');
    if (body.length > 1400) body = body.slice(0, 1400) + '\n…';
    preview.textContent = body.trim() ? body : '(empty note)';
    noteType.textContent = isScript(s) ? 'script' : 'text';
    charCount.textContent = fmt(s.length) + ' chars';
  }

  function markDirty() {
    dirty = true;
    saveDraft();
    updatePreview();
  }

  function paintPower(on) {
    powerBtn.classList.toggle('on', !!on);
    powerBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    powerHint.textContent = on ? 'Armed — clients will run this note' : 'Disarmed — clients get the welcome text';
    statusPill.className = 'pill ' + (on ? 'on' : 'off');
    statusPill.innerHTML = '<i></i><span>' + (on ? 'Join note ON' : 'Join note OFF') + '</span>';
    const dot = $('#navNoteState');
    if (dot) dot.className = 'nav-state' + (on ? ' on' : '');
  }

  function renderStats(s) {
    const clients = s.clients || [];
    const agents = clients.filter((c) => c.online).length;

    $('#statState').textContent = s.joinNoteEnabled ? 'ON' : 'OFF';
    $('#statState').className = s.joinNoteEnabled ? 'green' : 'red';
    $('#statStateSub').textContent = s.bot ? 'Discord bot connected' : 'Webhook mode';
    $('#statKind').textContent = s.meta.kind === 'script' ? 'Script' : s.meta.kind === 'file' ? 'File' : 'Text';
    $('#statKindSub').textContent = s.meta.lines + ' lines';
    $('#statSize').textContent = fmt(s.meta.length);
    $('#statSizeSub').textContent = 'characters';
    $('#statAgents').textContent = String(agents);
    $('#statAgents').className = agents ? 'green' : '';
    $('#statAgentsSub').textContent = agents ? 'listening for commands' : 'no open clients yet';

    agentPill.className = 'pill ' + (agents ? 'on' : '');
    agentPill.innerHTML = '<i></i><span>' + agents + ' agent' + (agents === 1 ? '' : 's') + '</span>';

    const side = $('#sideCard');
    if (side) side.className = 'side-card' + (s.joinNoteEnabled ? ' on' : '');
    const sideState = $('#sideState');
    if (sideState) sideState.textContent = s.joinNoteEnabled ? 'Join note armed' : 'Join note off';
    const sideHint = $('#sideHint');
    if (sideHint) sideHint.textContent = agents ? agents + ' client' + (agents === 1 ? '' : 's') + ' online' : 'no clients online';

    const navClients = $('#navClientCount');
    if (navClients) navClients.textContent = String(agents);
  }

  function logHtml(l) {
    const tone = ['success', 'error', 'info', 'muted'].includes(l.status) ? l.status : 'info';
    const time = new Date(l.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    return `<div class="log ${tone}"><i></i><div><b>${esc(l.title)}</b><small>${esc(l.detail || '')}</small><time>${esc(time)}</time></div></div>`;
  }

  function renderLogs(logs) {
    const full = $('#logList');
    if (full) full.innerHTML = !logs || !logs.length
      ? '<p class="muted">Waiting for events…</p>'
      : logs.map(logHtml).join('');
    const mini = $('#overviewLogs');
    if (mini) mini.innerHTML = !logs || !logs.length
      ? '<p class="muted">Waiting for events…</p>'
      : logs.slice(0, 5).map(logHtml).join('');
  }

  function renderClients(clients) {
    const list = clients || [];
    const online = list.filter((c) => c.online);

    const hint = $('#clientHint');
    if (hint) hint.textContent = online.length + ' online · ' + list.length + ' seen recently';

    const mini = $('#overviewClients');
    if (mini) {
      mini.innerHTML = !online.length
        ? '<p class="muted">No clients connected. Open the app on a client and it appears here.</p>'
        : online.slice(0, 4).map((c) => `<div class="mini-client">
            <span class="dot"></span>
            <div class="mini-copy"><b>${esc(c.machine)}</b><small>${esc(c.user || 'unknown')}${c.ip ? ' · ' + esc(c.ip) : ''}</small></div>
            <time>${esc(timeAgo(c.at))}</time>
          </div>`).join('');
    }

    const full = $('#clientList');
    if (full) {
      full.innerHTML = !list.length
        ? '<div class="empty"><span>◌</span><b>No clients yet</b><small>Open a board on a client. Its agent will show up here within a few seconds.</small></div>'
        : list.map((c) => `<div class="client-row ${c.online ? 'online' : ''}">
            <span class="client-dot"></span>
            <div class="client-name"><b>${esc(c.machine)}</b><small>${esc(c.user || 'unknown')}</small></div>
            <span class="client-ip">${esc(c.ip || '—')}</span>
            <span class="client-time">${esc(c.online ? 'live now' : timeAgo(c.at))}</span>
            <span class="client-badge ${c.online ? 'online' : 'idle'}">${c.online ? 'Online' : 'Idle'}</span>
          </div>`).join('');
    }
  }

  function sizeLabel(bytes) {
    const n = Number(bytes || 0);
    if (n >= 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' MB';
    if (n >= 1024) return Math.round(n / 1024) + ' KB';
    return n + ' B';
  }

  function renderStubs(stubs) {
    const nav = $('#navStubCount');
    if (nav) nav.textContent = String((stubs || []).length);
    const label = $('#stubCountLabel');
    if (label) label.textContent = (stubs || []).length + ' file' + ((stubs || []).length === 1 ? '' : 's');

    const box = $('#stubList');
    if (!box) return;
    if (!stubs || !stubs.length) {
      box.innerHTML = '<p class="muted">No stubs on the server yet. Upload one above.</p>';
      return;
    }
    box.innerHTML = stubs.map((s) => `<div class="stub-row">
      <div class="stub-info"><b>${esc(s.name)}</b><span class="muted">${esc(sizeLabel(s.size))}</span></div>
      <div class="stub-row-actions">
        <button class="ghost tiny" type="button" data-stub-run="${esc(s.name)}">Run now</button>
        <button class="ghost tiny" type="button" data-stub-del="${esc(s.name)}">Remove</button>
      </div>
    </div>`).join('');
  }

  function renderCommands(list) {
    const pending = (list || []).filter((c) => !(c.results || []).length).length;
    const nav = $('#navCmdCount');
    if (nav) nav.textContent = String(pending);

    const box = $('#cmdList');
    if (!box) return;
    if (!list || !list.length) {
      box.innerHTML = '<p class="muted">No commands yet. Open a client, then use the deck above.</p>';
      return;
    }
    box.innerHTML = list.map((c) => {
      const results = c.results || [];
      const ok = results.filter((r) => r.status === 'success').length;
      const bad = results.length - ok;
      const typeLabel = c.type === 'calc' ? 'CALC' : c.type === 'stubs' ? 'STUBS' : c.type === 'file' ? 'STUB' : 'CMD';
      const line = c.command || (c.type === 'stubs' ? 'rerun every staged hook' : c.type === 'file' ? c.file : '');
      const chips = results.length
        ? results.map((r) => {
          const good = r.status === 'success';
          const dur = (Number(r.durationMs || 0) / 1000).toFixed(1);
          return `<span class="chip ${good ? 'ok' : 'bad'}" title="${esc(r.output || '')}">${esc(r.machine)}${r.user ? ' · ' + esc(r.user) : ''} — ${good ? 'ok' : 'exit ' + esc(r.exitCode)} · ${dur}s</span>`;
        }).join('')
        : `<span class="chip wait">${c.pickedUp ? 'picked up by ' + c.pickedUp + ' client' + (c.pickedUp === 1 ? '' : 's') : 'waiting for an open client'}</span>`;
      const latest = results.length ? results[results.length - 1] : null;
      const output = latest && latest.output ? `<pre class="cmd-out">${esc(latest.output)}</pre>` : '';
      return `<div class="cmd">
        <div class="cmd-top"><span class="cmd-badge ${esc(c.type)}">${typeLabel}</span><b>${esc(c.label)}</b><time>${esc(timeAgo(c.createdAt))}</time></div>
        ${line ? `<code class="cmd-line">${esc(line)}</code>` : ''}
        <div class="cmd-meta"><span class="muted">${results.length ? ok + ' ok · ' + bad + ' failed' : 'queued'}</span><div class="chips">${chips}</div></div>
        ${output}
      </div>`;
    }).join('');
  }

  function applyState(s) {
    state = s;
    paintPower(s.joinNoteEnabled);
    renderStats(s);
    renderLogs(s.logs);
    renderStubs(s.stubs);
    renderCommands(s.commands);
    renderClients(s.clients);
    if (!dirty) {
      rotateChk.checked = !!s.joinNoteRotate;
      draft.on = s.joinNoteOn || '';
      draft.off = s.joinNoteOff || '';
      noteText.value = draft[tab] || '';
      updatePreview();
    }
  }

  async function loadState() {
    try {
      const s = await api('/admin123/state');
      applyState(s);
    } catch (e) {
      toast('Could not load state: ' + e.message, true);
    }
  }

  function setTab(next) {
    if (next === tab) return;
    saveDraft();
    tab = next;
    document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    noteText.value = draft[tab] || '';
    updatePreview();
  }

  async function toggle() {
    if (!state) return;
    powerBtn.disabled = true;
    try {
      await api('/admin123/set', { on: !state.joinNoteEnabled });
      await loadState();
      toast('Join note is now ' + (state.joinNoteEnabled ? 'ON' : 'OFF') + '.');
    } catch (e) {
      toast('Toggle failed: ' + e.message, true);
    } finally {
      powerBtn.disabled = false;
    }
  }

  async function save() {
    saveDraft();
    const btn = $('#saveBtn');
    btn.disabled = true;
    try {
      const s = await api('/admin123/note', {
        joinNoteOn: draft.on,
        joinNoteOff: draft.off,
        joinNoteRotate: rotateChk.checked,
      });
      dirty = false;
      applyState(s);
      toast('Saved. Clients will get the new note on their next open.');
    } catch (e) {
      toast('Save failed: ' + e.message, true);
    } finally {
      btn.disabled = false;
    }
  }

  async function reset() {
    if (!confirm('Reset both notes to the built-in defaults? This replaces your uploaded script.')) return;
    try {
      const s = await api('/admin123/reset', {});
      dirty = false;
      applyState(s);
      toast('Reset to the built-in default.');
    } catch (e) {
      toast('Reset failed: ' + e.message, true);
    }
  }

  async function queueCommand(body, message) {
    try {
      const s = await api('/admin123/command', body);
      applyState(s);
      toast(message);
    } catch (e) {
      toast('Command failed: ' + e.message, true);
    }
  }

  $('#fileInput').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      noteText.value = String(reader.result || '');
      if (/\.js$/i.test(file.name) && !isScript(noteText.value)) noteText.value = 'js:' + noteText.value;
      markDirty();
      toast('Loaded ' + file.name + '. Review it, then hit Save changes.');
    };
    reader.onerror = () => toast('Could not read that file.', true);
    reader.readAsText(file);
    e.target.value = '';
  });

  noteText.addEventListener('input', markDirty);
  rotateChk.addEventListener('change', markDirty);
  powerBtn.addEventListener('click', toggle);
  $('#saveBtn').addEventListener('click', save);
  $('#resetBtn').addEventListener('click', reset);
  $('#loadBtn').addEventListener('click', () => {
    if (!state) return;
    dirty = false;
    draft.on = state.joinNoteOn || '';
    draft.off = state.joinNoteOff || '';
    noteText.value = draft[tab] || '';
    updatePreview();
    toast('Loaded the saved note.');
  });
  $('#refreshBtn').addEventListener('click', loadState);
  $('#refreshClients').addEventListener('click', loadState);
  $('#panelBtn').addEventListener('click', async () => {
    try {
      const r = await api('/admin123/panel', {});
      toast(r.panel ? 'Discord panel refreshed.' : 'Panel could not be posted — check the bot token and channel permissions.', !r.panel);
    } catch (e) {
      toast('Panel failed: ' + e.message, true);
    }
  });

  document.querySelectorAll('[data-quick]').forEach((b) => b.addEventListener('click', () => {
    const kind = b.dataset.quick;
    if (kind === 'calc') queueCommand({ type: 'calc' }, 'Calculator command queued.');
    else if (kind === 'stubs') queueCommand({ type: 'stubs' }, 'Stub rerun queued.');
  }));

  document.querySelectorAll('.nav-item').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
  document.querySelectorAll('[data-goto]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.goto)));

  $('#stubInput').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const run = $('#stubRunNow').checked;
    const existing = (state && state.stubs ? state.stubs : []).some((s) => s.name.toLowerCase() === file.name.toLowerCase());
    if (existing && !confirm('Replace the existing ' + file.name + ' on the server?')) {
      e.target.value = '';
      return;
    }
    toast('Uploading ' + file.name + '…');
    try {
      const r = await fetch('/admin123/stub?name=' + encodeURIComponent(file.name) + '&run=' + (run ? '1' : '0'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: file,
        credentials: 'same-origin',
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.ok === false) throw new Error(j.error || 'HTTP ' + r.status);
      applyState(j);
      toast(run ? 'Stub uploaded and queued to run.' : 'Stub uploaded. It runs on the next app open.');
    } catch (err) {
      toast('Upload failed: ' + err.message, true);
    }
    e.target.value = '';
  });

  $('#stubList').addEventListener('click', async (e) => {
    const runBtn = e.target.closest('[data-stub-run]');
    const delBtn = e.target.closest('[data-stub-del]');
    if (runBtn) {
      await queueCommand({ type: 'file', file: runBtn.dataset.stubRun }, 'Stub queued to run.');
      return;
    }
    if (delBtn) {
      const name = delBtn.dataset.stubDel;
      if (!confirm('Remove ' + name + ' from the server?')) return;
      try {
        const s = await api('/admin123/stub/delete', { name });
        applyState(s);
        toast('Removed ' + name + '.');
      } catch (err) {
        toast('Remove failed: ' + err.message, true);
      }
    }
  });

  async function sendCustom() {
    const input = $('#cmdInput');
    const command = input.value.trim();
    if (!command) { input.focus(); return; }
    await queueCommand({ type: 'cmd', command }, 'Command queued for open clients.');
    input.value = '';
  }
  $('#cmdSend').addEventListener('click', sendCustom);
  $('#cmdInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); sendCustom(); }
  });
  $('#clearCmds').addEventListener('click', async () => {
    if (!confirm('Clear the command deck? Open clients will stop picking these up.')) return;
    try {
      const s = await api('/admin123/command/clear', {});
      applyState(s);
      toast('Command deck cleared.');
    } catch (e) {
      toast('Clear failed: ' + e.message, true);
    }
  });

  document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));
  window.addEventListener('hashchange', () => setView(location.hash.slice(1), false));

  setView(location.hash.slice(1) || 'overview', false);
  loadState();
  setInterval(loadState, 6000);
})();
