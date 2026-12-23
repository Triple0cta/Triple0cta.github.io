/**
 * The computer on the desk: a small desktop whose apps show the CV, ways to
 * reach Khalil, the blog and his profiles. Render functions return HTML
 * strings so they can be tested in Node; mountComputer wires them to the page.
 */
import { profile, experience, skills, cvUrl, links, techStack } from './data.js';
import { allProjects } from './projects.js';
import { articles } from './content.js';
import { esc, renderBlog, renderArticle } from './articles.js';

export const APPS = [
  { id: 'cv', label: 'My CV', icon: '▤' },
  { id: 'mail', label: 'Mail', icon: '✉' },
  { id: 'blog', label: 'Blog', icon: '✎' },
  { id: 'github', label: 'GitHub', icon: '⌥' },
  { id: 'linkedin', label: 'LinkedIn', icon: 'in' },
  { id: 'stack', label: 'Tech stack', icon: '▦' },
  { id: 'games', label: 'Games', icon: '♞' },
];

/** The discovery each app awards when it is opened. */
export const APP_AWARDS = { cv: 'cv', mail: 'contact', blog: 'library', github: 'library', linkedin: 'library', stack: 'library', games: 'library' };

export function renderDesktop() {
  const icons = APPS.map(app => `<button class="computer-icon" data-app="${app.id}" aria-label="Open ${esc(app.label)}"><span aria-hidden="true">${esc(app.icon)}</span><span class="computer-icon-label">${esc(app.label)}</span></button>`).join('');
  return `<div class="computer-desktop"><div class="computer-icons">${icons}</div><div class="computer-taskbar"><span>KHALIL OS</span><time class="computer-clock"></time></div></div>`;
}

function cvBody(pdfInline) {
  const actions = `<div class="dialog-actions"><a class="button primary" href="${cvUrl}" download>Download ↓</a><button class="button" data-print>Print ⎙</button><a class="button" href="${cvUrl}" target="_blank" rel="noopener">Open PDF ↗</a></div>`;
  if (pdfInline) return `${actions}<iframe src="${cvUrl}" class="computer-pdf" title="Khalil Al Zumot CV"></iframe>`;
  const jobs = experience.map(job => `<li><span class="project-label">${esc(job.dates)}</span><h4>${esc(job.company)}</h4><p class="role">${esc(job.role)}</p><p>${esc(job.text)}</p></li>`).join('');
  const groups = skills.map(group => `<section><h4>${esc(group.title)}</h4><p>${group.items.map(esc).join(' · ')}</p></section>`).join('');
  return `${actions}<article class="computer-cv"><h3>${esc(profile.name)}</h3><p class="dialog-meta">${esc(profile.role)} · ${esc(profile.location)}</p><p>${esc(profile.bio)}</p><h3>Experience</h3><ol class="timeline">${jobs}</ol><h3>Skills</h3>${groups}</article>`;
}

function mailBody() {
  const row = (href, label, value) => `<div class="computer-contact"><a href="${href}"><small>${label}</small>${esc(value)}</a><button class="button" data-copy="${esc(value)}">Copy</button></div>`;
  return `<p class="dialog-lead">Have an operational puzzle or an idea worth exploring? Let's talk.</p>${row(`mailto:${esc(profile.email)}`, 'EMAIL', profile.email)}${row(`tel:${esc(profile.phone)}`, 'PHONE', profile.phone)}<p class="dialog-meta">${esc(profile.location)}</p><p class="computer-status" role="status" aria-live="polite"></p>`;
}

const urlBar = url => `<div class="computer-urlbar"><span class="computer-url">${esc(url.replace(/^https:\/\//, ''))}</span><a class="button primary" href="${esc(url)}" target="_blank" rel="noopener">Open in new tab ↗</a></div>`;

/** Khalil's public Notion page, live in a frame. */
const stackBody = () => `${urlBar(techStack.url)}<iframe src="${esc(techStack.frame)}" class="computer-pdf computer-notion" title="Khalil's tech stack, a Notion page"></iframe>`;

// Both sites refuse to be framed, so the laptop shows its own preview: GitHub's
// public profile and repositories (filled in by mountComputer), LinkedIn as a card.
function linkBody(link, id) {
  const note = link.demo ? '<p class="computer-demo">demo link — the real one is coming</p>' : '';
  const preview = id === 'github'
    ? `<div class="computer-preview" data-github="${esc(link.url.split('/').pop())}"><p class="dialog-meta">Loading the profile…</p></div>`
    : `<div class="computer-preview computer-linkedin"><span class="computer-avatar" aria-hidden="true">KZ</span><div><h3>${esc(profile.name)}</h3><p class="role">${esc(profile.role)}</p><p class="dialog-meta">${esc(profile.location)}</p></div></div>`;
  return `${urlBar(link.url)}${note}${preview}`;
}

/** GitHub's public profile and latest repositories, as HTML; '' when the API is unreachable. */
export async function githubPreview(user, fetcher = globalThis.fetch) {
  try {
    const get = async path => { const reply = await fetcher(`https://api.github.com/${path}`); if (!reply.ok) throw new Error(reply.status); return reply.json(); };
    const [who, repos] = await Promise.all([get(`users/${user}`), get(`users/${user}/repos?sort=updated&per_page=6`)]);
    const items = repos.map(repo => `<li><a href="${esc(repo.html_url)}" target="_blank" rel="noopener">${esc(repo.name)}</a>${repo.description ? `<p>${esc(repo.description)}</p>` : ''}<small>${esc(repo.language || '')}${repo.stargazers_count ? ` · ★ ${repo.stargazers_count}` : ''}</small></li>`).join('');
    return `<div class="computer-github-head"><img src="${esc(who.avatar_url)}" alt="" width="56" height="56"><div><h3>${esc(who.name || who.login)}</h3><p class="dialog-meta">@${esc(who.login)} · ${Number(who.public_repos) || 0} public repositories</p></div></div><ul class="computer-repos">${items}</ul>`;
  } catch {
    return '';
  }
}

// Noughts and crosses against the laptop: the visitor is X, the laptop plays O.
const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
export function winner(board) {
  const line = LINES.find(([a, b, c]) => board[a] && board[a] === board[b] && board[a] === board[c]);
  return line ? board[line[0]] : null;
}
/** The laptop's move: win, else block, else centre, else the first free square. */
export function laptopMove(board) {
  const free = board.map((cell, index) => (cell ? null : index)).filter(index => index !== null);
  const finishing = mark => free.find(index => { const next = [...board]; next[index] = mark; return winner(next) === mark; });
  return finishing('O') ?? finishing('X') ?? (free.includes(4) ? 4 : free[0]);
}
function gamesBody(board = Array(9).fill(''), status = 'Your move: you are X.') {
  const cells = board.map((cell, index) => `<button class="game-cell" data-cell="${index}" aria-label="Square ${index + 1}${cell ? `, ${cell}` : ''}" ${cell ? 'disabled' : ''}>${cell}</button>`).join('');
  return `<p class="dialog-lead">Noughts and crosses against the laptop.</p><div class="game-board">${cells}</div><p class="computer-status" role="status" aria-live="polite">${esc(status)}</p><button class="button" data-game-reset>New game</button>`;
}

export function renderApp(id, { pdfInline = false } = {}) {
  const app = APPS.find(item => item.id === id);
  if (!app) return '';
  const body = { cv: () => cvBody(pdfInline), mail: mailBody, blog: () => renderBlog(articles), github: () => linkBody(links.github, 'github'), linkedin: () => linkBody(links.linkedin, 'linkedin'), stack: stackBody, games: () => gamesBody() }[id]();
  return `<section class="computer-window" aria-labelledby="computer-app-title"><div class="computer-titlebar"><button class="computer-back" data-computer-back aria-label="Back to desktop" aria-describedby="computer-app-title">←</button><h3 id="computer-app-title">${esc(app.label)}</h3></div><div class="computer-body">${body}</div></section>`;
}

/** Phones get the readable HTML CV: a PDF frame there shows one page, or nothing. */
export function canShowPdf({ pdfViewerEnabled, narrow }) {
  return pdfViewerEnabled === true && !narrow;
}
const pdfHere = () => canShowPdf({ pdfViewerEnabled: globalThis.navigator?.pdfViewerEnabled, narrow: globalThis.matchMedia?.('(max-width: 540px)').matches });

/** Copies text to the clipboard; false when the clipboard is missing or refuses. */
export async function copyText(text, clipboard = globalThis.navigator?.clipboard) {
  try { await clipboard.writeText(text); return true; } catch { return false; }
}

/**
 * Wires the desktop into a <dialog>: icons open apps, Back or Esc returns to
 * the desktop, Esc on the desktop closes, and focus goes back to the opener.
 * onView(true) says an app has opened, onView(false) that the desktop is back.
 */
export function mountComputer({ dialog, screen, onAward, onView, notify }) {
  let opener;
  let clock;
  let openApp = null;
  let reading = false;
  // The app's window grows out of its icon, and shrinks back into it. In shares of
  // the screen, because the whole screen may be flying closer at the same time.
  const iconPlace = id => {
    const icon = screen.querySelector(`[data-app="${id}"] > span`);
    if (!icon || matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
    const from = icon.getBoundingClientRect();
    const to = screen.getBoundingClientRect();
    const x = ((from.x + from.width / 2 - to.x) / to.width - 0.5) * 100;
    const y = ((from.y + from.height / 2 - to.y) / to.height - 0.5) * 100;
    return { tile: getComputedStyle(icon).backgroundColor, transform: `translate(${x}%, ${y}%) scale(${from.width / to.width}, ${from.height / to.height})` };
  };
  const grow = (view, { tile, transform }, leaving = false) => {
    view.style.setProperty('--tile', tile);
    const timing = { duration: leaving ? 320 : 480, easing: 'cubic-bezier(.25,.9,.3,1)', ...(leaving && { direction: 'reverse', fill: 'forwards' }) };
    view.animate([{ opacity: 1 }, { opacity: 0 }], { ...timing, pseudoElement: '::after' });
    return view.animate([{ transform }, { transform: 'none' }], timing);
  };
  const tick = () => { const time = screen.querySelector('.computer-clock'); if (time) time.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); };
  const showDesktop = focusApp => {
    openApp = null;
    reading = false;
    const left = focusApp && screen.querySelector('.computer-window');
    screen.innerHTML = renderDesktop();
    const place = left && iconPlace(focusApp);
    if (place) {
      left.querySelector('iframe')?.remove(); // it would load again
      left.inert = true;
      left.classList.add('is-leaving');
      screen.append(left);
      grow(left, place, true).onfinish = () => left.remove();
    }
    onView(false);
    tick();
    (screen.querySelector(`[data-app="${focusApp}"]`) || screen.querySelector('[data-app]')).focus();
  };
  const showApp = id => {
    openApp = id;
    reading = false;
    const place = iconPlace(id); // null when it comes back from an article: nothing grows then
    screen.innerHTML = renderApp(id, { pdfInline: pdfHere() });
    if (place) grow(screen.querySelector('.computer-window'), place);
    onView(true);
    onAward(APP_AWARDS[id]);
    screen.querySelector('[data-computer-back]').focus({ preventScroll: true });
    const github = screen.querySelector('[data-github]');
    if (github) githubPreview(github.dataset.github).then(html => { if (github.isConnected) github.innerHTML = html || '<p class="dialog-meta">The preview could not load. Use Open in new tab above.</p>'; });
    board = Array(9).fill('');
  };
  const showArticle = (slug, hand) => {
    const article = articles.find(item => item.slug === slug);
    if (!article) return;
    reading = true;
    const body = screen.querySelector('.computer-body');
    body.innerHTML = `<h3 class="article-title" tabindex="-1">${esc(article.title)}</h3>${renderArticle(article, { hand, caseName: allProjects.find(project => project.id === article.caseId)?.name })}`;
    body.scrollTop = 0;
    body.querySelector('.article-title').focus({ preventScroll: true });
  };
  // Back steps out one level: article, then the blog list, then the desktop.
  const back = () => (reading ? showApp('blog') : showDesktop(openApp));
  let board = Array(9).fill('');
  const play = index => {
    if (board[index] || winner(board)) return;
    board[index] = 'X';
    if (!winner(board) && board.includes('')) board[laptopMove(board)] = 'O';
    const won = winner(board);
    const status = won === 'X' ? 'You win!' : won === 'O' ? 'The laptop wins. Try again?' : board.includes('') ? 'Your move.' : 'A draw.';
    screen.querySelector('.computer-body').innerHTML = gamesBody(board, status);
    (screen.querySelector('.game-cell:not([disabled])') || screen.querySelector('[data-game-reset]')).focus();
  };
  const print = () => {
    // Without an inline PDF viewer the frame would download the file, so open it while the click still counts as a user gesture.
    if (!pdfHere()) return window.open(cvUrl, '_blank', 'noopener');
    const frame = document.createElement('iframe');
    // Not display:none, which stops Chrome's PDF viewer from loading.
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden';
    frame.src = cvUrl;
    frame.onload = () => { try { frame.contentWindow.print(); } catch { window.open(cvUrl, '_blank', 'noopener'); } };
    document.body.append(frame);
    setTimeout(() => frame.remove(), 60000);
  };
  const close = () => dialog.close();
  // Runs on every close, including the browser's own (Android back gesture), not just ours.
  dialog.addEventListener('close', () => {
    clearInterval(clock);
    if (opener?.isConnected) opener.focus({ preventScroll: true });
  });
  function open() {
    opener = document.activeElement;
    if (!dialog.open) dialog.showModal();
    showDesktop();
    clearInterval(clock);
    clock = setInterval(tick, 30000);
  }
  screen.addEventListener('click', async event => {
    const app = event.target.closest('[data-app]');
    if (app) return showApp(app.dataset.app);
    if (event.target.closest('[data-computer-back]')) return back();
    const article = event.target.closest('[data-article]');
    if (article) return showArticle(article.dataset.article, 'hand' in article.dataset);
    const topic = event.target.closest('[data-topic]');
    if (topic) {
      const body = screen.querySelector('.computer-body');
      body.innerHTML = renderBlog(articles, topic.dataset.topic);
      return [...body.querySelectorAll('[data-topic]')].find(button => button.dataset.topic === topic.dataset.topic).focus();
    }
    if (event.target.closest('[data-print]')) return print();
    const cell = event.target.closest('[data-cell]');
    if (cell) return play(Number(cell.dataset.cell));
    if (event.target.closest('[data-game-reset]')) { board = Array(9).fill(''); screen.querySelector('.computer-body').innerHTML = gamesBody(); return screen.querySelector('.game-cell').focus(); }
    const copy = event.target.closest('[data-copy]');
    if (copy) {
      const value = copy.dataset.copy;
      const status = screen.querySelector('.computer-status');
      if (await copyText(value)) {
        status.textContent = `Copied ${value}`;
        notify('Copied', value);
      } else {
        // Shown in a plain field: text inside a link is hard to select by hand.
        status.innerHTML = `Copy didn't work here. Select it and copy by hand: <input class="computer-copy-field" readonly aria-label="Text to copy" value="${esc(value)}">`;
        status.querySelector('input').select();
      }
    }
  });
  dialog.querySelector('.computer-close').addEventListener('click', close);
  dialog.addEventListener('cancel', event => { event.preventDefault(); if (openApp) back(); else close(); });
  return { open, close };
}
