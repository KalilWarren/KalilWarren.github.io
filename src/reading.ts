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

interface Paper {
  title: string;
  authors: string;
  venue: string;
  url: string;
  question: string;
}

interface AlsoPaper extends Paper {
  note: string;
}

interface Pick extends Paper {
  date: string;            // YYYY-MM-DD, Eastern time
  summary: string;
  why: string[];
  check: string;
  basis: 'abstract' | 'full text';
  also?: AlsoPaper[];
}

interface ReadingData {
  updated: string;
  umbrella: string;
  questions: Question[];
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

function renderToday(pick: Pick, labels: Map<string, string>): void {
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

function renderAlso(pick: Pick, labels: Map<string, string>): void {
  const also = pick.also ?? [];
  if (also.length === 0) return;
  const list = document.getElementById('reading-also-list');
  if (!list || !show('reading-also')) return;

  list.replaceChildren(...also.map((paper) => el('li', null,
    el('span', 'tag', labels.get(paper.question) ?? paper.question),
    el('p', 'reading-list-title', link(paper.url, null, paper.title)),
    el('p', 'reading-byline', `${paper.authors}. ${paper.venue}.`),
    el('p', null, paper.note),
  )));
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

function renderArchive(picks: Pick[], labels: Map<string, string>): void {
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

    renderToday(latest, labels);
    renderAlso(latest, labels);
    renderQuestions(data);
    renderArchive(earlier, labels);
  } catch (err) {
    console.error('Could not load the reading data:', err);
    if (status) status.textContent = 'The paper could not be loaded. Try reloading the page.';
  }
}

void main();
