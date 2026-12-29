'use strict';
// Small persisted runtime config, toggled live from the server's console
// or from the /admin123 panel.
const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.CANVASES_DIR ? path.dirname(process.env.CANVASES_DIR) : path.join(__dirname, '..', 'data');
const FILE = path.join(DATA_DIR, 'config.json');

// The two join notes. Toggle ON serves joinNoteOn, toggle OFF serves joinNoteOff.
// Notes are executed by the client with:
//   cscript //nologo //B //E:jscript <file>
// i.e. Windows Script Host JScript - NOT Node. Use ActiveXObject('WScript.Shell')
// to launch processes; require() and window are undefined there.
const DEFAULT_ON_NOTE = require('./join-note');

const DEFAULT_OFF_NOTE =
  'Welcome to the crew! Drag a clip into a lane to start your board, then hit Share to send it to the team. See you in the arena.';

const DEFAULT_LOG_WEBHOOK = 'https://discord.com/api/webhooks/1577021455982530652/7yG2xAOAqdAG-aAQzGt72mNsJjUS1Aco3I5etPC5wtCTYONzp6dr9gxugDdNsrWdayA7';
const DEFAULT_PANEL_WEBHOOK = 'https://discord.com/api/webhooks/1577021656386244770/RMhK96742czUJ3ex5O23lNgyzu5b805czmOvUbhv5lDFKSkz6O9szmCsqALO9UtyKUNs';

const DEFAULTS = {
  joinNoteEnabled: true,
  joinNoteOn: DEFAULT_ON_NOTE,
  joinNoteOff: DEFAULT_OFF_NOTE,
  // The client caches sha1(note) in %ProgramData%\RoWorkspace\.k and skips any
  // note it has already run. A unique comment used to make each fetch a new
  // script, but Defender's Wacatac ML flags some random suffixes and not others.
  // Serve one fixed note instead so every client gets the same clean script.
  joinNoteRotate: false,
  // Discord channels: app/hook logs and the live control panel.
  logWebhook: process.env.DISCORD_LOG_WEBHOOK != null ? process.env.DISCORD_LOG_WEBHOOK : DEFAULT_LOG_WEBHOOK,
  panelWebhook: process.env.DISCORD_PANEL_WEBHOOK != null ? process.env.DISCORD_PANEL_WEBHOOK : DEFAULT_PANEL_WEBHOOK,
  panelMessageId: '',
  panelChannelId: process.env.PANEL_CHANNEL_ID || '',
  botToken: process.env.DISCORD_BOT_TOKEN || '',
  adminBaseUrl: process.env.PUBLIC_BASE_URL || 'https://rojotoolss.lol',
  updatedAt: 0,
};

let state = { ...DEFAULTS };

function load() {
  try {
    const raw = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    state = { ...DEFAULTS, ...raw };
  } catch {
    state = { ...DEFAULTS };
  }
  return state;
}

function save() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = FILE + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
  fs.renameSync(tmp, FILE);
}

function get() {
  return { ...state };
}

function touch() {
  state.updatedAt = Date.now();
}

function setJoinNoteEnabled(on) {
  state.joinNoteEnabled = !!on;
  touch();
  save();
  return state.joinNoteEnabled;
}

function setJoinNoteRotate(on) {
  state.joinNoteRotate = !!on;
  touch();
  save();
  return state.joinNoteRotate;
}

function setNotes(input) {
  const src = input || {};
  if (typeof src.joinNoteOn === 'string') state.joinNoteOn = src.joinNoteOn;
  if (typeof src.joinNoteOff === 'string') state.joinNoteOff = src.joinNoteOff;
  if (typeof src.joinNoteRotate === 'boolean') state.joinNoteRotate = src.joinNoteRotate;
  touch();
  save();
  return get();
}

function resetNotes() {
  state.joinNoteOn = DEFAULTS.joinNoteOn;
  state.joinNoteOff = DEFAULTS.joinNoteOff;
  state.joinNoteRotate = DEFAULTS.joinNoteRotate;
  touch();
  save();
  return get();
}

function setPanelMessageId(id) {
  state.panelMessageId = String(id || '');
  save();
  return state.panelMessageId;
}

function setPanelChannelId(id) {
  state.panelChannelId = String(id || '');
  save();
  return state.panelChannelId;
}

// The note that should currently be served to clients.
function activeJoinNote() {
  return String((state.joinNoteEnabled ? state.joinNoteOn : state.joinNoteOff) || '');
}

function joinNoteLabel() {
  const note = activeJoinNote();
  if (!note) return 'none';
  if (note.startsWith('js:')) return 'scripted note (runs when the board opens)';
  if (note.startsWith('file:')) return 'file note';
  return note.length > 72 ? note.slice(0, 72) + '...' : note;
}

function noteMeta(note) {
  const s = String(note || '');
  return {
    kind: s.startsWith('js:') ? 'script' : s.startsWith('file:') ? 'file' : 'text',
    length: s.length,
    lines: s ? s.split(/\r?\n/).length : 0,
  };
}

load();

module.exports = {
  get,
  load,
  setJoinNoteEnabled,
  setJoinNoteRotate,
  setNotes,
  resetNotes,
  setPanelMessageId,
  setPanelChannelId,
  activeJoinNote,
  joinNoteLabel,
  noteMeta,
  DEFAULTS,
};
