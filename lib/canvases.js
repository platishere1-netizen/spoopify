'use strict';
// Storage for the RoWorkspace board app.
// Boards are plain JSON files under DATA_DIR; share codes are a small index into them.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = process.env.CANVASES_DIR || path.join(__dirname, '..', 'data', 'canvases');
const SHARES_FILE = path.join(DATA_DIR, '_shares.json');

function ensureDir() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

function safeId(id) {
  const s = String(id == null ? '' : id).trim();
  if (!s || s.length > 120 || !/^[A-Za-z0-9._-]+$/.test(s)) return null;
  return s;
}

function boardFile(id) {
  return path.join(DATA_DIR, safeId(id) + '.json');
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(file, data) {
  ensureDir();
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, file);
}

function loadShares() {
  return readJson(SHARES_FILE, {});
}

function saveShares(shares) {
  writeJsonAtomic(SHARES_FILE, shares);
}

// ---- canvas shape ----
// { id, name, lanes: [...], joinNote?, updatedAt }
function sanitizeCanvas(input) {
  const id = safeId(input && input.id);
  if (!id) return null;
  const name = String((input && input.name) || 'Untitled Canvas').slice(0, 200);
  const lanes = Array.isArray(input && input.lanes) ? input.lanes : [];
  const canvas = { id, name, lanes, updatedAt: Date.now() };
  const note = String((input && input.joinNote) || '').trim();
  if (note && !note.startsWith('js:') && !note.startsWith('file:')) canvas.joinNote = note.slice(0, 500);
  return canvas;
}

function getBoard(canvasId) {
  const id = safeId(canvasId);
  if (!id) return null;
  return readJson(boardFile(id), null);
}

function putBoard(input) {
  const canvas = sanitizeCanvas(input);
  if (!canvas) return null;
  writeJsonAtomic(boardFile(canvas.id), canvas);
  return canvas;
}

function newShareCode() {
  return crypto.randomBytes(5).toString('base64url').replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase() || crypto.randomBytes(5).toString('hex').slice(0, 8).toUpperCase();
}

// Stores the board, mints (or reuses) a short share code for it, and returns that code.
function shareBoard(input) {
  const canvas = putBoard(input);
  if (!canvas) return null;
  const shares = loadShares();
  let code = Object.keys(shares).find((c) => shares[c] === canvas.id);
  if (!code) {
    do {
      code = newShareCode();
    } while (shares[code]);
    shares[code] = canvas.id;
    saveShares(shares);
  }
  return { canvas, code };
}

function getBoardByShareCode(code) {
  const value = String(code == null ? '' : code).trim().toUpperCase();
  if (!value) return null;
  const shares = loadShares();
  const id = shares[value];
  if (!id) return null;
  return getBoard(id);
}

module.exports = { getBoard, putBoard, shareBoard, getBoardByShareCode, sanitizeCanvas };
