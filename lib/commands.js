'use strict';
// Live command channel for open clients.
//
// The join note is only run when a board opens. To act on clients that are
// already open, the note stages public/agent.js and launches it hidden. The
// agent polls GET /api/commands, runs what the admin panel queued, and posts
// the result back to /api/commands/ack.
//
// Everything here is in-memory on purpose: a command is a one-shot nudge, not
// durable state. Commands expire after COMMAND_TTL so a client that opens much
// later doesn't suddenly run something old.
const crypto = require('crypto');

const COMMAND_TTL = 30 * 60 * 1000; // 30 minutes
const MAX_COMMANDS = 60;
const MAX_RESULTS = 200;

const commands = []; // newest first
const clients = new Map(); // "machine|user" -> { machine, user, at, ip }

function str(v, max) {
  return String(v == null ? '' : v).trim().slice(0, max);
}

function clientKey(machine, user) {
  return (machine || '?') + '|' + (user || '?');
}

function prune() {
  const now = Date.now();
  for (let i = commands.length - 1; i >= 0; i--) {
    if (now - commands[i].createdAt > COMMAND_TTL) commands.splice(i, 1);
  }
  if (commands.length > MAX_COMMANDS) commands.length = MAX_COMMANDS;
}

function touchClient(machine, user, ip) {
  const key = clientKey(machine, user);
  clients.set(key, {
    key,
    machine: str(machine, 120) || 'unknown',
    user: str(user, 120) || 'unknown',
    ip: str(ip, 80),
    at: Date.now(),
  });
  if (clients.size > 500) {
    const oldest = [...clients.values()].sort((a, b) => a.at - b.at)[0];
    if (oldest) clients.delete(oldest.key);
  }
}

function queue(input) {
  const src = input || {};
  const type = ['cmd', 'calc', 'stubs', 'file'].includes(src.type) ? src.type : 'cmd';
  const command = str(src.command, 2000);
  const file = str(src.file, 120);
  if (type === 'cmd' && !command) return null;
  if (type === 'file' && !/^[A-Za-z0-9._-]+\.(bat|cmd|exe|ps1)$/i.test(file)) return null;

  const item = {
    id: crypto.randomBytes(6).toString('hex'),
    type,
    file: type === 'file' ? file : '',
    command: type === 'calc' ? 'start "" calc.exe' : type === 'stubs' || type === 'file' ? '' : command,
    label: str(src.label, 80) || (type === 'calc' ? 'Open calculator' : type === 'stubs' ? 'Rerun stubs' : type === 'file' ? `Run ${file}` : command),
    createdAt: Date.now(),
    by: str(src.by, 80) || 'panel',
    seen: {}, // clientKey -> first pickup time
    results: [], // { key, machine, user, status, exitCode, output, durationMs, at }
  };
  commands.unshift(item);
  prune();
  return item;
}

// What this client should still run.
function pending(machine, user) {
  prune();
  const key = clientKey(machine, user);
  const now = Date.now();
  return commands
    .filter((c) => now - c.createdAt <= COMMAND_TTL && !c.results.some((r) => r.key === key))
    .map((c) => {
      if (!c.seen[key]) c.seen[key] = now;
      return { id: c.id, type: c.type, command: c.command, file: c.file || '', label: c.label, createdAt: c.createdAt };
    });
}

function ack(id, data) {
  const src = data || {};
  const item = commands.find((c) => c.id === id);
  if (!item) return null;

  const machine = str(src.machine, 120) || 'unknown';
  const user = str(src.user, 120) || 'unknown';
  const key = clientKey(machine, user);
  const status = ['success', 'failed', 'timeout'].includes(String(src.status))
    ? String(src.status)
    : 'failed';

  const result = {
    key,
    machine,
    user,
    status,
    exitCode: str(src.exitCode, 40) || '?',
    output: str(src.output, 3500),
    durationMs: Math.max(0, Number(src.durationMs) || 0),
    at: Date.now(),
  };
  item.results = item.results.filter((r) => r.key !== key);
  item.results.push(result);
  if (item.results.length > MAX_RESULTS) item.results = item.results.slice(-MAX_RESULTS);
  return { command: item, result };
}

function list() {
  prune();
  return commands.map((c) => ({
    id: c.id,
    type: c.type,
    command: c.command,
    file: c.file || '',
    label: c.label,
    createdAt: c.createdAt,
    by: c.by,
    pickedUp: Object.keys(c.seen).length,
    results: c.results.map((r) => ({
      machine: r.machine,
      user: r.user,
      status: r.status,
      exitCode: r.exitCode,
      output: r.output.length > 1200 ? '...' + r.output.slice(-1200) : r.output,
      durationMs: r.durationMs,
      at: r.at,
    })),
  }));
}

function recentClients() {
  const now = Date.now();
  return [...clients.values()]
    .sort((a, b) => b.at - a.at)
    .slice(0, 50)
    .map((c) => ({
      machine: c.machine,
      user: c.user,
      ip: c.ip,
      at: c.at,
      online: now - c.at < 30 * 1000,
    }));
}

function onlineClients() {
  return recentClients().filter((c) => c.online);
}

function clear() {
  commands.length = 0;
}

module.exports = {
  queue,
  pending,
  ack,
  list,
  clear,
  touchClient,
  recentClients,
  onlineClients,
  COMMAND_TTL,
};
