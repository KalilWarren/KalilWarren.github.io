/* ── Paper of the day: data tool ──
 *
 * The reading page (reading.html) shows whatever is in public/reading/data.json.
 * This script is the only thing that should write that file.
 *
 *   node tools/reading.mjs check              validate the data file
 *   node tools/reading.mjs list               print every paper already picked
 *   node tools/reading.mjs add entry.json     add one day's pick (validated first)
 *   node tools/reading.mjs add entry.json --replace
 *                                             overwrite the pick for that date
 *
 * `npm test` runs the check, so a malformed data file stops the deploy.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const DATA = join(here, '..', 'public', 'reading', 'data.json');

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const BASES = ['abstract', 'full text'];
const MAX_WHY = 5;
const MAX_ALSO = 6;

const isText = (v) => typeof v === 'string' && v.trim().length > 0;
const isUrl = (v) => isText(v) && /^https?:\/\/\S+$/.test(v);
const isDate = (v) => isText(v) && DATE.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const normUrl = (s) => s.toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/v\d+$/, '').replace(/\/+$/, '');

/** Problems with one pick, given the valid question ids. */
function pickProblems(pick, ids, where) {
  const out = [];
  if (pick === null || typeof pick !== 'object' || Array.isArray(pick)) return [`${where}: not an object`];

  if (!isDate(pick.date)) out.push(`${where}: "date" must be YYYY-MM-DD`);
  for (const key of ['title', 'authors', 'venue', 'summary', 'check']) {
    if (!isText(pick[key])) out.push(`${where}: "${key}" is missing or empty`);
  }
  if (!isUrl(pick.url)) out.push(`${where}: "url" must start with http:// or https://`);
  if (!ids.has(pick.question)) out.push(`${where}: "question" must be one of ${[...ids].join(', ')}`);
  if (!BASES.includes(pick.basis)) out.push(`${where}: "basis" must be one of ${BASES.join(', ')}`);

  if (!Array.isArray(pick.why) || pick.why.length < 1 || pick.why.length > MAX_WHY || !pick.why.every(isText)) {
    out.push(`${where}: "why" must be 1 to ${MAX_WHY} non-empty paragraphs`);
  }

  const also = pick.also ?? [];
  if (!Array.isArray(also) || also.length > MAX_ALSO) {
    out.push(`${where}: "also" must be a list of at most ${MAX_ALSO} papers`);
  } else {
    also.forEach((a, i) => {
      const at = `${where} also[${i}]`;
      if (a === null || typeof a !== 'object') { out.push(`${at}: not an object`); return; }
      for (const key of ['title', 'authors', 'venue', 'note']) {
        if (!isText(a[key])) out.push(`${at}: "${key}" is missing or empty`);
      }
      if (!isUrl(a.url)) out.push(`${at}: "url" must start with http:// or https://`);
      if (!ids.has(a.question)) out.push(`${at}: "question" must be one of ${[...ids].join(', ')}`);
    });
  }
  return out;
}

/** Problems with the whole data file. */
function dataProblems(data) {
  const out = [];
  if (data === null || typeof data !== 'object') return ['data file is not an object'];
  if (!isDate(data.updated)) out.push('"updated" must be YYYY-MM-DD');
  if (!isText(data.umbrella)) out.push('"umbrella" is missing or empty');

  const ids = new Set();
  if (!Array.isArray(data.questions) || data.questions.length === 0) {
    out.push('"questions" must be a non-empty list');
  } else {
    for (const q of data.questions) {
      if (!q || !isText(q.id) || !isText(q.label) || !isText(q.question)) {
        out.push('every question needs "id", "label" and "question"');
      } else if (ids.has(q.id)) {
        out.push(`question id "${q.id}" is used twice`);
      } else {
        ids.add(q.id);
      }
    }
  }

  if (!Array.isArray(data.picks) || data.picks.length === 0) {
    out.push('"picks" must be a non-empty list');
    return out;
  }

  const dates = new Set(), titles = new Set(), urls = new Set();
  data.picks.forEach((pick, i) => {
    const where = `picks[${i}]${pick && isText(pick.date) ? ` (${pick.date})` : ''}`;
    out.push(...pickProblems(pick, ids, where));
    if (!pick || typeof pick !== 'object') return;
    if (isText(pick.date)) {
      if (dates.has(pick.date)) out.push(`${where}: there is already a pick for this date`);
      dates.add(pick.date);
      if (i > 0 && isText(data.picks[i - 1]?.date) && data.picks[i - 1].date < pick.date) {
        out.push(`${where}: picks must be in order, newest first`);
      }
    }
    if (isText(pick.title)) {
      if (titles.has(norm(pick.title))) out.push(`${where}: this title has been picked before`);
      titles.add(norm(pick.title));
    }
    if (isText(pick.url)) {
      if (urls.has(normUrl(pick.url))) out.push(`${where}: this link has been picked before`);
      urls.add(normUrl(pick.url));
    }
  });
  return out;
}

function load() {
  return JSON.parse(readFileSync(DATA, 'utf8'));
}

function fail(problems) {
  for (const p of problems) console.error(`  ✗ ${p}`);
  console.error(`\nReading data: ${problems.length} problem${problems.length === 1 ? '' : 's'}.`);
  process.exit(1);
}

const [command, file, flag] = process.argv.slice(2);

if (command === 'check') {
  let data;
  try { data = load(); } catch (e) { fail([`could not read ${DATA}: ${e.message}`]); }
  const problems = dataProblems(data);
  if (problems.length) fail(problems);
  console.log(`Reading data OK: ${data.picks.length} pick${data.picks.length === 1 ? '' : 's'}, newest ${data.picks[0].date}.`);

} else if (command === 'list') {
  for (const p of load().picks) console.log(`${p.date}\t${p.question}\t${p.title}\t${p.url}`);

} else if (command === 'add' && file) {
  const data = load();
  let entry;
  try { entry = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { fail([`could not read ${file}: ${e.message}`]); }

  const replace = flag === '--replace';
  const others = replace ? data.picks.filter((p) => p.date !== entry?.date) : data.picks;
  if (!replace && data.picks.some((p) => p.date === entry?.date)) {
    fail([`there is already a pick for ${entry.date}; pass --replace to overwrite it`]);
  }

  const next = { ...data, picks: [entry, ...others].sort((a, b) => String(b?.date).localeCompare(String(a?.date))) };
  next.updated = next.picks[0]?.date ?? data.updated;
  const problems = dataProblems(next);
  if (problems.length) fail(problems);

  writeFileSync(DATA, `${JSON.stringify(next, null, 2)}\n`);
  console.log(`Added the pick for ${entry.date}: ${entry.title}`);

} else {
  console.error('Usage: node tools/reading.mjs check | list | add <entry.json> [--replace]');
  process.exit(1);
}
