/* ── Paper of the day ──
 *
 * Renders reading.html from /reading/data.json. The data file is written by
 * tools/reading.mjs (one pick a day), so nothing here needs a rebuild when a
 * new paper is added.
 *
 * Everything from the data file is inserted as text, never as HTML.
 */

interface Question {
  id: string;
  label: string;
  question: string;
}

interface Criterion {
  id: string;
  label: string;
  weight: number;          // relevance counts double, and so on
  description: string;
}

interface Rubric {
  scale: number;           // each criterion is scored 0..scale
  criteria: Criterion[];
  rules: string[];
}

type Scores = Record<string, number>;

interface Paper {
  title: string;
  authors: string;
  venue: string;
  url: string;
  question: string;
  scores: Scores;
}

interface AlsoPaper extends Paper {
  note: string;
  lower: string;           // why it ranked below the pick
}

interface Pick extends Paper {
  date: string;            // YYYY-MM-DD, Eastern time
  summary: string;
  why: string[];
  check: string;
  basis: 'abstract' | 'full text';
  score_notes: Record<string, string>;   // one sentence per criterion
  searches: string[];      // the searches run that morning
  rank_note?: string;      // set when the pick is not the top scorer
  also?: AlsoPaper[];      // highest score first
}

interface ReadingData {
  updated: string;
  umbrella: string;
  questions: Question[];
  rubric: Rubric;
  picks: Pick[];           // newest first
}

type Child = Node | string | null | undefined;

/** Create an element with a class and children. Strings become text nodes. */
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K, className: string | null, ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  for (const child of children) {
    if (child !== null && child !== undefined) node.append(child);
  }
  return node;
}

/** A link that only ever points at an http(s) address. */
function link(href: string, className: string | null, ...children: Child[]): HTMLElement {
  if (!/^https?:\/\//i.test(href)) return el('span', className, ...children);
  const a = el('a', className, ...children);
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener';
  return a;
}

/** Today's date in Eastern time, as YYYY-MM-DD. */
function todayEastern(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
}

function longDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

function shortDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric',
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

function show(id: string): HTMLElement | null {
  const node = document.getElementById(id);
  if (node) node.hidden = false;
  return node;
}

function basisNote(pick: Pick): string {
  const read = pick.basis === 'full text' ? 'the full paper' : 'the abstract only';
  return `Chosen and written by an AI model (Claude) after reading ${read}. Check the paper before relying on any detail here.`;
}

/** The reasons, and what to look out for. Shared by today's pick and the archive. */
function reasons(pick: Pick): HTMLElement {
  const box = el('div', 'reading-reasons');
  box.append(el('h3', 'reading-sub', 'Why this paper'));
  for (const paragraph of pick.why) box.append(el('p', null, paragraph));
  box.append(el('h3', 'reading-sub', 'While you read'));
  box.append(el('p', null, pick.check));
  return box;
}

function total(scores: Scores, rubric: Rubric): number {
  return rubric.criteria.reduce((sum, c) => sum + c.weight * (scores[c.id] ?? 0), 0);
}

function maxTotal(rubric: Rubric): number {
  return rubric.criteria.reduce((sum, c) => sum + c.weight * rubric.scale, 0);
}

/** A row of filled and empty pips, e.g. four of five. */
function pips(value: number, scale: number): HTMLElement {
  const row = el('span', 'reading-pips');
  row.setAttribute('role', 'img');
  row.setAttribute('aria-label', `${value} out of ${scale}`);
  for (let i = 1; i <= scale; i++) row.append(el('span', i <= value ? 'on' : null));
  return row;
}

/** Where the pick placed among the shortlisted papers (1 = top score). */
function placeOf(pick: Pick, rubric: Rubric): number {
  const mine = total(pick.scores, rubric);
  return 1 + (pick.also ?? []).filter((a) => total(a.scores, rubric) > mine).length;
}

/** The score card for a pick: the total, each criterion with its reason, and any override. */
function ranking(pick: Pick, rubric: Rubric): HTMLElement {
  const shortlisted = 1 + (pick.also ?? []).length;
  const box = el('div', 'reading-rank',
    el('h3', 'reading-sub', 'How it ranked'),
    el('p', 'reading-rank-total',
      el('strong', null, `${total(pick.scores, rubric)}`),
      ` out of ${maxTotal(rubric)} · ranked ${placeOf(pick, rubric)} of ${shortlisted} shortlisted papers`),
  );

  const table = el('dl', 'reading-scores');
  for (const c of rubric.criteria) {
    const value = pick.scores[c.id] ?? 0;
    table.append(
      el('dt', null,
        el('span', 'reading-score-label', c.label, c.weight > 1 ? el('span', 'reading-weight', ` ×${c.weight}`) : null),
        pips(value, rubric.scale),
        el('span', 'reading-score-value', `${value} / ${rubric.scale}`)),
      el('dd', null, pick.score_notes?.[c.id] ?? ''),
    );
  }
  box.append(table);

  if (pick.rank_note) box.append(el('p', 'reading-rank-note', pick.rank_note));
  return box;
}

/** One line of scores for a runner-up: "Relevance 5 · Rigor 3 · ...". */
function scoreLine(scores: Scores, rubric: Rubric): string {
  return rubric.criteria.map((c) => `${c.label} ${scores[c.id] ?? 0}`).join(' · ');
}

function renderToday(pick: Pick, labels: Map<string, string>, rubric: Rubric): void {
  const section = document.getElementById('reading-today');
  if (!section) return;

  const isToday = pick.date === todayEastern();
  const status = isToday
    ? `Today · ${longDate(pick.date)}`
    : `Most recent pick · ${longDate(pick.date)}`;

  const article = el('article', 'reading-pick',
    el('p', 'reading-status', status),
    el('p', 'tags', el('span', 'tag', labels.get(pick.question) ?? pick.question)),
    el('h2', 'reading-title', link(pick.url, null, pick.title)),
    el('p', 'reading-byline', `${pick.authors}. ${pick.venue}.`),
    el('p', 'reading-summary', pick.summary),
    reasons(pick),
    ranking(pick, rubric),
    el('p', 'reading-actions', link(pick.url, 'btn btn-solid', 'Read the paper →')),
    el('p', 'reading-note', basisNote(pick)),
  );

  if (!isToday) {
    article.insertBefore(
      el('p', 'reading-note', 'Today’s paper has not been posted yet. It usually arrives by about 6 a.m. Eastern.'),
      article.children[1],
    );
  }

  section.replaceChildren(article);
}

function renderAlso(pick: Pick, labels: Map<string, string>, rubric: Rubric): void {
  const also = pick.also ?? [];
  if (also.length === 0) return;
  const list = document.getElementById('reading-also-list');
  if (!list || !show('reading-also')) return;

  // Place every shortlisted paper by total score, the pick included.
  const totals = [pick, ...also].map((p) => total(p.scores, rubric));
  const place = (score: number): number => 1 + totals.filter((t) => t > score).length;

  list.replaceChildren(...also.map((paper) => {
    const score = total(paper.scores, rubric);
    return el('li', null,
      el('p', 'reading-list-rank',
        el('span', 'reading-place', `No. ${place(score)}`),
        el('span', null, `${score} out of ${maxTotal(rubric)}`),
        el('span', 'tag', labels.get(paper.question) ?? paper.question)),
      el('p', 'reading-list-title', link(paper.url, null, paper.title)),
      el('p', 'reading-byline', `${paper.authors}. ${paper.venue}.`),
      el('p', null, paper.note),
      el('p', 'reading-lower', el('strong', null, 'Why it ranked lower. '), paper.lower),
      el('p', 'reading-score-line', scoreLine(paper.scores, rubric)),
    );
  }));
}

/** The method section: the rubric, the rules, and the searches behind the latest pick. */
function renderMethod(pick: Pick, rubric: Rubric): void {
  const box = document.getElementById('reading-method-body');
  if (!box || !show('reading-method')) return;

  const criteria = el('dl', 'reading-questions');
  for (const c of rubric.criteria) {
    const weight = c.weight > 1 ? ` · counts ${c.weight} times` : '';
    criteria.append(el('dt', null, `${c.label} · 0 to ${rubric.scale}${weight}`), el('dd', null, c.description));
  }

  box.replaceChildren(
    el('p', null, `Every shortlisted paper gets a score on each of the criteria below. The scores are added up, `
      + `with the weights shown, to a total out of ${maxTotal(rubric)}, and the paper with the highest total becomes the paper of the day.`),
    criteria,
    el('h3', 'reading-sub', 'Rules applied before and after scoring'),
    el('ul', 'reading-plain-list', ...rubric.rules.map((rule) => el('li', null, rule))),
    el('h3', 'reading-sub', `Searches behind the ${shortDate(pick.date)} shortlist`),
    el('ul', 'reading-plain-list reading-searches', ...pick.searches.map((q) => el('li', null, q))),
    el('p', 'reading-note', `The ${1 + (pick.also ?? []).length} papers shown on this page are the shortlist from those searches. `
      + 'Papers the searches did not surface were never scored, so a missing paper was not necessarily judged and rejected.'),
  );
}

function renderQuestions(data: ReadingData): void {
  const list = document.getElementById('reading-question-list');
  const umbrella = document.getElementById('reading-umbrella');
  if (!list || !umbrella || !show('reading-questions')) return;

  umbrella.textContent = data.umbrella;
  list.replaceChildren(...data.questions.flatMap((q) => [
    el('dt', null, q.label),
    el('dd', null, q.question),
  ]));
}

function renderArchive(picks: Pick[], labels: Map<string, string>, rubric: Rubric): void {
  if (picks.length === 0) return;
  const list = document.getElementById('reading-archive-list');
  if (!list || !show('reading-archive')) return;

  list.replaceChildren(...picks.map((pick) => el('details', 'reading-earlier',
    el('summary', null,
      el('time', null, shortDate(pick.date)),
      el('span', 'reading-earlier-title', pick.title),
      el('span', 'tag', labels.get(pick.question) ?? pick.question),
    ),
    el('div', 'reading-earlier-body',
      el('p', 'reading-byline', `${pick.authors}. ${pick.venue}.`),
      el('p', null, pick.summary),
      reasons(pick),
      ranking(pick, rubric),
      el('p', 'more-link', link(pick.url, null, 'Read the paper →')),
    ),
  )));
}

async function main(): Promise<void> {
  const status = document.getElementById('reading-status');
  try {
    // no-store: the file changes every morning and should never be served stale.
    const res = await fetch('/reading/data.json', { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as ReadingData;
    if (!Array.isArray(data.picks) || data.picks.length === 0) throw new Error('no picks');

    const labels = new Map(data.questions.map((q) => [q.id, q.label]));
    const [latest, ...earlier] = data.picks;

    renderToday(latest, labels, data.rubric);
    renderAlso(latest, labels, data.rubric);
    renderQuestions(data);
    renderMethod(latest, data.rubric);
    renderArchive(earlier, labels, data.rubric);
  } catch (err) {
    console.error('Could not load the reading data:', err);
    if (status) status.textContent = 'The paper could not be loaded. Try reloading the page.';
  }
}

void main();
