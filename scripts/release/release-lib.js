'use strict';

/**
 * Pure helpers for the patch-notes workflow (.github/workflows/patch-notes.yml).
 * No I/O here: cli.js owns git and the filesystem.
 */

const TAG_RE = /^v(\d+)\.(\d+)\.(\d+)$/;

function parse(version) {
  return String(version).split('.').map(Number);
}

function compareVersions(a, b) {
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

function latestVersion(tags) {
  const versions = (tags || [])
    .map((tag) => String(tag).trim().match(TAG_RE))
    .filter(Boolean)
    .map((m) => `${Number(m[1])}.${Number(m[2])}.${Number(m[3])}`);
  if (!versions.length) return null;
  return versions.sort(compareVersions).pop();
}

function nextVersion(current, labels) {
  const [major, minor, patch] = parse(current);
  const set = new Set((labels || []).map((l) => String(l).trim().toLowerCase()));
  if (set.has('major')) return `${major + 1}.0.0`;
  if (set.has('marco')) return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

function resolveVersion({ tags, tagsAtCommit, labels, entries, pr }) {
  const existing = (entries || []).find((entry) => pr != null && entry.pr === pr);
  if (existing) return { version: existing.version, existing: true };
  // A previous run may have pushed the tag and then failed before committing the entry.
  const tagged = latestVersion(tagsAtCommit);
  if (tagged) return { version: tagged, existing: true };
  const current = latestVersion(tags);
  if (!current) {
    throw new Error('No vX.Y.Z tag found — create the bootstrap tag first (e.g. v0.2.45)');
  }
  return { version: nextVersion(current, labels), existing: false };
}

function nonEmptyPair(value) {
  return Boolean(
    value &&
      typeof value.pt === 'string' && value.pt.trim() &&
      typeof value.en === 'string' && value.en.trim(),
  );
}

function parseAiOutput(text) {
  const failed = { ok: false, notes: null };
  if (typeof text !== 'string') return failed;
  const unfenced = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  let data;
  try {
    data = JSON.parse(unfenced);
  } catch {
    return failed;
  }
  if (!data || typeof data !== 'object') return failed;
  if (data.player_facing === false) return { ok: true, notes: null };
  if (data.player_facing !== true || !nonEmptyPair(data.title) || !nonEmptyPair(data.body)) return failed;
  return {
    ok: true,
    notes: {
      title: { pt: data.title.pt.trim(), en: data.title.en.trim() },
      body: { pt: data.body.pt.trim(), en: data.body.en.trim() },
    },
  };
}

function upsertEntry(entries, entry) {
  const rest = (entries || []).filter((e) => e.version !== entry.version);
  return [entry, ...rest].sort((a, b) => compareVersions(b.version, a.version));
}

const MAX_SOURCE_CHARS = 20000;
const TRAILER_RE = /^(co-authored-by|signed-off-by):/i;

/**
 * Source material for the AI: PR title, description (if any) and the
 * message of every non-merge commit, so an empty PR description still works.
 * `pr` is the shape of `gh pr view --json title,body,commits`.
 */
function prSourceText(pr) {
  const parts = [`# ${String(pr.title || '').trim()}`];
  const body = String(pr.body || '').trim();
  if (body) parts.push(`## Description\n\n${body}`);
  const commits = (pr.commits || [])
    .filter((c) => !/^Merge (branch|pull request|remote-tracking)/i.test(c.messageHeadline || ''))
    .map((c) => {
      const lines = String(c.messageBody || '')
        .split('\n')
        .filter((line) => !TRAILER_RE.test(line.trim()))
        .join('\n')
        .trim();
      const indented = lines ? '\n' + lines.split('\n').map((l) => (l ? `  ${l}` : '')).join('\n') : '';
      return `- ${String(c.messageHeadline || '').trim()}${indented}`;
    });
  if (commits.length) parts.push(`## Commits\n\n${commits.join('\n')}`);
  const text = parts.join('\n\n') + '\n';
  return text.length > MAX_SOURCE_CHARS ? `${text.slice(0, MAX_SOURCE_CHARS)}\n[…truncated]\n` : text;
}

module.exports = { latestVersion, nextVersion, resolveVersion, parseAiOutput, upsertEntry, compareVersions, prSourceText };
