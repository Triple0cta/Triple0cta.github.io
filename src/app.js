import { profile, rooms, skills, experience, cvUrl } from './data.js';
import { allProjects as projects } from './projects.js';
import { readProgress, discover, percentage, saveProgress } from './progress.js';
import { canRenderWorld, mountWorld } from './world3d.js';
import { mountComputer } from './computer.js';
import { mountChess } from './chess.js';
import { mountGlass } from './glass.js';
import { articles, stories } from './content.js';
import { renderBinders, renderDrawers, renderArticle, draftTag } from './articles.js';

const $ = selector => document.querySelector(selector);
let storage;
try { storage = window.localStorage; } catch { storage = null; }
let progress = readProgress(storage);
let toastTimeout;
let position = { x: 29, y: 78 };
let lastTrigger;
// Set once the Three.js studio is on screen, so the illustrated map stands down.
let worldMode = false;
const dialog = $('#detail-dialog');
const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const mobile = () => window.matchMedia('(max-width: 540px)').matches;
const roomPosition = room => mobile() ? ({ about: [20, 78], skills: [21, 30], work: [50, 18], experience: [78, 73], library: [80, 35], contact: [48, 65] }[room.id]) : [room.x, room.y];

function notification(title, message) {
  clearTimeout(toastTimeout);
  $('#toast').innerHTML = `<b>✳ ${esc(title)}</b> ${esc(message)}`;
  const toast = $('#toast');
  toast.hidden = false;
  // Re-show as a popover so it lands in the top layer, above an open modal dialog.
  if (toast.showPopover) { if (toast.matches(':popover-open')) toast.hidePopover(); toast.showPopover(); }
  toastTimeout = setTimeout(() => { toast.hidden = true; toast.hidePopover?.(); }, 3800);
}
function unlock(id, title, message = 'A new piece of the story, discovered.') {
  if (progress.includes(id)) return;
  progress = discover(progress, id);
  const saved = saveProgress(storage, progress);
  renderProgress();
  notification(title, saved ? message : `${message} Progress is available for this visit; browser storage is unavailable.`);
}
function renderProgress() {
  const percent = percentage(progress);
  document.querySelectorAll('[data-room]').forEach(button => {
    const visited = progress.includes(button.dataset.room);
    button.classList.toggle('visited', visited);
    const number = button.querySelector('.number, .room-index');
    const room = rooms.find(r => r.id === button.dataset.room);
    if (number && room) number.textContent = visited ? '✓' : room.number;
  });
  renderHUD();
}

// Optional finds, which earn XP and achievements but never gate the main journey.
const ROOM_XP = 50;
const BONUS_XP = 25;
const XP_PER_LEVEL = 100;
const bonusFinds = () => [
  { done: progress.includes('cv'), title: 'Download the CV' },
  { done: progress.includes('cat'), title: 'Pet the cat' },
  { done: progress.includes('secret'), title: 'Water the plant' },
  { done: progress.includes('fish'), title: 'Feed the fish' },
  ...projects.map(project => ({ done: progress.includes(`case-${project.id}`), title: `Read project note ${project.number}` })),
];

function renderHUD() {
  const percent = percentage(progress);
  const discoveredCount = rooms.filter(r => progress.includes(r.id)).length;
  const finds = bonusFinds();
  const found = finds.filter(find => find.done).length;
  const xp = discoveredCount * ROOM_XP + found * BONUS_XP;
  const level = Math.floor(xp / XP_PER_LEVEL) + 1;
  const xpInLevel = xp % XP_PER_LEVEL;

  $('#hud-level-value').textContent = String(level).padStart(2, '0');
  $('#hud-xp-value').textContent = `${xpInLevel} / ${XP_PER_LEVEL}`;
  $('#hud-xp-fill').style.width = `${xpInLevel / XP_PER_LEVEL * 100}%`;
  $('#hud-exploration-value').textContent = `${percent}%`;
  $('#hud-exploration-fill').style.width = `${percent}%`;
  $('#hud-discovered-value').textContent = `${discoveredCount} / ${rooms.length}`;
  $('#hud-achievements-value').textContent = `${found} / ${finds.length}`;
  $('#hud-bonus-list').innerHTML = finds.map(find => `<li class="${find.done ? 'done' : ''}"><span class="hud-check" aria-hidden="true">${find.done ? '✓' : ''}</span><span>${esc(find.title)}<span class="visually-hidden">${find.done ? ' (found)' : ' (not found yet)'}</span></span><b>+${BONUS_XP} XP</b></li>`).join('');
}
function renderRooms() {
  const depthMap = {
    about: '0px',
    skills: '20px',
    work: '40px',
    experience: '60px',
    library: '80px',
    contact: '100px'
  };
  $('#hotspots').innerHTML = rooms.map(room => {
    const [x, y] = roomPosition(room);
    const depth = depthMap[room.id] || '0px';
    return `<button class="hotspot" data-room="${room.id}" style="left:${x}%;top:${y}%;--depth:${depth}" aria-label="Explore ${room.name}"><span class="number">${room.number}</span><span>${room.name}</span><span class="arrow">↗</span></button>`;
  }).join('');
  $('#direct-links').innerHTML = rooms.slice(1).map(room => `<button data-room="${room.id}"><span>${room.icon}</span><strong>${room.name}</strong><small>${room.subtitle} ↗</small></button>`).join('') + `<button data-action="cv"><span>↓</span><strong>The CV</strong><small>The complete career record ↗</small></button><button data-action="chess"><span>♞</span><strong>A chess puzzle</strong><small>From the coffee table ↗</small></button>`;
  renderProgress();
}
$('#direct-bio').textContent = profile.bio;

function showPanel(kicker, title, content) {
  if (!dialog.open) lastTrigger = document.activeElement;
  $('#dialog-kicker').textContent = kicker;
  $('#dialog-content').innerHTML = `<h2 id="dialog-title" tabindex="-1">${title}</h2>${content}`;
  if (!dialog.open) dialog.showModal();
  $('#dialog-content').scrollTop = 0;
  $('#dialog-title').focus({ preventScroll: true });
}
function cvLink() { return `<a class="button primary cv-download" href="${cvUrl}" download>Download my CV ↓</a>`; }
/**
 * The personnel file panel. Shared by the experience room and the CV
 * marker in the 3D studio, so the copy lives in exactly one place.
 */
function showCvPanel() {
  showPanel('THE PERSONNEL FILE', 'The full picture.', `<p class="dialog-lead">Khalil Al Zumot — Head of Operations. Read the complete career record, experience, education, and skills in the original two-page CV.</p><div class="dialog-actions">${cvLink()}<a class="button" href="${cvUrl}" target="_blank" rel="noopener">Open CV ↗</a></div>`);
}

/** The coffee-table chess puzzles, in the shared panel. */
function showChessPanel() {
  showPanel('THE COFFEE TABLE / A QUICK GAME', 'Your move.', '<p class="dialog-lead">A few short checkmate puzzles. Click or tap a piece and then a square, drag it, or use the arrow keys with Enter.</p><div id="chess-root"></div>');
  mountChess($('#chess-root'), { onSolved: () => notification('Checkmate', 'Nicely played.') });
}

function openRoom(id) {
  const room = rooms.find(r => r.id === id);
  if (!room) return;
  const [x, y] = roomPosition(room);
  moveTo(x, Math.min(87, y + 10));
  // The computer's apps award this place themselves.
  if (id === 'library') { if (dialog.open) dialog.close(); openComputer(); return; }
  unlock(id, room.badge);
  const headings = { about: 'A little order.<br>A lot of curiosity.', skills: 'Making the moving<br>parts work together.', work: 'Ideas, put<br>into practice.', experience: 'Every chapter<br>adds something.', library: 'Always a little<br>more to learn.', contact: 'Good things start<br>with a hello.' };
  let content = '';
  if (id === 'about') content = `<p class="dialog-lead">${profile.bio}</p><div class="dialog-meta">KHALIL AL ZUMOT · AMMAN, JORDAN</div><p class="dialog-lead">My work brings together strategic planning, automation, financial forecasting, and team leadership. The aim is simple: practical solutions that make a real difference.</p><div class="tags"><span class="tag">14+ years in operations</span><span class="tag">English · Fluent</span><span class="tag">Arabic · Native</span></div><div class="case-section"><h3>LEARNING & EDUCATION</h3><p>Avionics Maintenance Engineering — Royal Jordanian Air Academy, 2009.<br>BrightEdge certified in search engine optimization, 2015.</p></div><div class="dialog-actions">${cvLink()}<button class="button" data-room="experience">Explore my experience ↗</button></div>`;
  if (id === 'skills') content = `<p class="dialog-lead">From a clearer workflow to a connected dashboard, these are the tools and disciplines I bring to the table.</p><div class="skill-grid">${skills.map(s => `<section class="skill-group"><h3>${s.title}</h3><div class="tags">${s.items.map(t => `<span class="tag">${t}</span>`).join('')}</div></section>`).join('')}</div><div class="dialog-actions"><button class="button primary" data-room="work">See them in practice ↗</button></div>${renderBinders(articles)}`;
  if (id === 'work') content = `<p class="dialog-lead">Chapters in building better operations. Explore the objective, approach, and reported results.</p>${projects.map(p => `<button class="panel-project" data-project="${p.id}"><div><span class="project-label">${draftTag(stories[p.id])}MISSION ${p.number} / ${esc(p.company)}</span><h3>${esc(p.name)}</h3><span class="muted">${stories[p.id] ? `Read the full story · ${stories[p.id].minutes} min ↗` : 'Open the summary ↗ · full story coming soon'}</span></div>${p.metric ? `<span class="metric">${esc(p.metric)}</span>` : ''}</button>`).join('')}${projects.every(p => stories[p.id]) ? '' : '<p class="source-note">Summaries come from the CV until the full story is ready.</p>'}`;
  if (id === 'experience') content = `<p class="dialog-lead">A journey through technology, commerce, and the systems that help teams do their best work.</p><ol class="timeline">${experience.map(job => `<li><span class="project-label">${job.dates}</span><h3>${job.company}</h3><p class="role">${job.role}</p><p>${job.text}</p>${job.metric ? `<span class="metric-pill">${job.metric}</span>` : ''}</li>`).join('')}</ol>${cvLink()}${renderDrawers(articles)}`;
  if (id === 'contact') content = `<p class="dialog-lead">Have an operational puzzle, a team to connect, or an idea worth exploring? Let's talk about what comes next.</p><div class="contact-links"><a href="mailto:${profile.email}"><span><small>DROP ME A NOTE</small>${profile.email}</span><span>↗</span></a><a href="tel:${profile.phone}"><span><small>GIVE ME A CALL</small>+962 796 936 353</span><span>↗</span></a></div><div class="dialog-meta">AMMAN, JORDAN · ENGLISH & ARABIC</div><div class="dialog-actions">${cvLink()}</div>`;
  showPanel(`${room.number} / ${room.name.toUpperCase()} · DISCOVERED`, headings[id], content);
}
function openProject(id) {
  const p = projects.find(p => p.id === id);
  if (!p) return;
  const story = stories[id];
  const related = articles.filter(article => article.caseId === id);
  unlock('work', 'The deep diver');
  unlock(`case-${id}`, 'Case closed', 'One more idea explored.');
  showPanel(`MISSION ${p.number} / ${p.company}`, esc(p.name), `<div class="dialog-meta">${draftTag(story)}${esc(p.role)}</div>${p.metric ? `<div class="case-metric"><strong>${esc(p.metric)}</strong><span>${esc(p.metricLabel)}${p.objective ? '<br><small>As reported in the CV</small>' : ''}</span></div>` : ''}${story ? `<article class="article-body">${story.html}</article>` : `${[['OBJECTIVE', p.objective], ['APPROACH & EXECUTION', p.process], ['REPORTED OUTCOME', p.outcome], ['TAKEAWAY FROM THIS WORK', p.lesson]].map(([heading, text]) => `<section class="case-section"><h3>${heading}</h3><p>${text}</p></section>`).join('')}<div class="library-card"><span class="coming-soon">COMING SOON · FULL STORY</span><h3>The rest of the mission.</h3><p>The problem at the start, what Khalil did himself, pictures and proof will appear here. For now this is a summary drawn from his CV, and the takeaway is an editorial summary.</p></div>`}${related.length ? `<h3 class="archive-title">Related articles</h3>${related.map(a => `<button class="button" data-article="${a.slug}">${esc(a.title)} ↗</button>`).join('')}` : ''}<div class="dialog-actions">${story ? `<a class="button" href="work/${id}/" target="_blank">Open as a page ↗</a>` : ''}<button class="button primary" data-room="work">← All project notes</button><button class="button" data-room="contact">Let's talk ↗</button></div>`);
}
/** An article from the bookshelf, the filing cabinet or a case study. */
function openArticle(slug, hand) {
  const article = articles.find(item => item.slug === slug);
  if (!article) return;
  unlock('library', rooms.find(room => room.id === 'library').badge);
  showPanel(hand ? 'FROM THE ARCHIVE / HANDWRITTEN' : 'ARTICLE', esc(article.title), renderArticle(article, { hand, caseName: projects.find(p => p.id === article.caseId)?.name }));
}
function showBadges() {
  const badge = (id, icon, title, description) => `<div class="badge ${progress.includes(id) ? 'unlocked' : ''}"><span>${progress.includes(id) ? icon : '◇'}</span><strong>${title}</strong><small>${progress.includes(id) ? 'UNLOCKED' : description}</small></div>`;
  showPanel('YOUR DISCOVERIES / COLLECT A LITTLE PERSPECTIVE', 'Curiosity looks<br>good on you.', `<p class="dialog-lead">${percentage(progress)}% of the studio explored. Discover all six places to complete the main journey. Bonus finds are just for fun.</p><div class="badge-grid">${rooms.map(r => badge(r.id, r.icon, r.badge, `Visit ${r.name.toLowerCase()}`)).join('')}${badge('cv', '↓', 'File downloaded', 'Take the CV with you')}${badge('secret', '✦', progress.includes('secret') ? 'Room to grow' : '???', 'A little something hidden')}${projects.map(p => badge(`case-${p.id}`, '↗', `Case closed ${p.number}`, 'Read the project note')).join('')}${percentage(progress) === 100 ? '<div class="badge unlocked"><span>✹</span><strong>Completionist</strong><small>THE WHOLE STORY, DISCOVERED</small></div>' : ''}</div><p class="source-note">Discoveries are saved in this browser when storage is available. No account needed.</p>`);
}
function moveTo(x, y) {
  const prevPosition = { ...position };
  position = { x: Math.max(8, Math.min(92, x)), y: Math.max(18, Math.min(89, y)) };
  $('#avatar').style.left = `${position.x}%`;
  $('#avatar').style.top = `${position.y}%`;

  // Add 3D tilt based on movement direction
  const deltaX = position.x - prevPosition.x;
  const deltaY = position.y - prevPosition.y;
  const tiltX = clamp(deltaY * 2, -5, 5); // Tilt X based on vertical movement
  const tiltY = clamp(deltaX * -2, -5, 5); // Tilt Y based on horizontal movement
  $('#avatar').style.transform = `translate(-50%,-85%) rotateX(${tiltX}deg) rotateY(${tiltY}deg)`;

  document.querySelectorAll('.hotspot').forEach(button => button.classList.remove('near'));
  const nearest = nearestRoom();
  if (nearest.distance < 20) $(`.hotspot[data-room="${nearest.room.id}"]`).classList.add('near');
}

// Helper function for clamping values
function clamp(num, min, max) {
  return Math.min(Math.max(num, min), max);
}
function nearestRoom() {
  return rooms.map(room => { const [x, y] = roomPosition(room); return { room, distance: Math.hypot(x - position.x, y - position.y) }; }).sort((a, b) => a.distance - b.distance)[0];
}
document.addEventListener('click', event => {
  const roomButton = event.target.closest('[data-room]');
  const projectButton = event.target.closest('[data-project]');
  // The computer opens its own articles on its own screen.
  const articleButton = dialog.contains(event.target) && event.target.closest('[data-article]');
  if (articleButton) openArticle(articleButton.dataset.article, 'hand' in articleButton.dataset);
  if (roomButton) openRoom(roomButton.dataset.room);
  if (projectButton) openProject(projectButton.dataset.project);
  if (event.target.closest('.cv-download')) unlock('cv', 'File downloaded', 'A little more of the story to take with you.');
  if (event.target.closest('[data-action="cv"]')) showCvPanel();
  if (event.target.closest('[data-action="chess"]')) showChessPanel();
});
mountGlass([dialog, $('#toast')]);
const computer = mountComputer({
  dialog: $('#computer'),
  screen: $('#computer-screen'),
  onAward: id => id === 'cv' ? unlock('cv', 'The personnel file', 'The full CV, ready when you are.') : unlock(id, rooms.find(room => room.id === id).badge),
  onView: appOpen => zoomComputer(appOpen ? 2 : deskLevel),
  notify: notification,
});
// In the 3D studio the camera flies into the laptop and the desktop sits on
// its screen; phones (540 px or less) keep the desktop full size instead.
// Three zoom positions: 0 the monitor on the desk, 1 the monitor filling the
// view, 2 the desktop filling the window. Apps always open in 2.
const ZOOM_MS = 450;
const computerDialog = $('#computer');
const zoomButton = $('#computer-zoom');
let deskLevel = 0; // where the visitor left the desktop
let zoomLevel = 0; // where it is now, in between while it moves
let zoomTurn = 0;
let zooming = false;
function pinComputer() {
  const pinned = window.portfolioStudio?.atScreen?.() && window.innerWidth > 540;
  if (pinned) window.portfolioStudio.screenNear(Math.min(zoomLevel, 1));
  const rect = pinned ? window.portfolioStudio.screenRect() : null;
  const style = computerDialog.style;
  computerDialog.classList.toggle('is-pinned', Boolean(rect));
  computerDialog.classList.toggle('is-full', Boolean(rect) && zoomLevel > 1);
  if (!rect) { style.cssText = ''; return; }
  const full = Math.max(zoomLevel - 1, 0);
  const grow = (from, to) => `${from + (to - from) * full}px`;
  Object.assign(style, { position: 'fixed', margin: '0', left: grow(rect.left, 0), top: grow(rect.top, 0), width: grow(rect.width, window.innerWidth), height: grow(rect.height, window.innerHeight), maxWidth: 'none' });
  // Until it leaves the monitor, the real screen shows through behind the icons.
  style.setProperty('--lip', `${rect.lip}px`);
  style.setProperty('--wallpaper', Math.min(full * 4, 1));
}
function zoomComputer(to) {
  const turn = ++zoomTurn;
  zoomButton.textContent = to < 2 ? '+' : '−';
  zoomButton.setAttribute('aria-label', to < 2 ? 'Zoom in' : 'Zoom out to the desk');
  zooming = computerDialog.classList.contains('is-pinned');
  if (!zooming) { zoomLevel = to; return; }
  const from = zoomLevel;
  const start = performance.now();
  const step = now => {
    if (turn !== zoomTurn) return;
    const share = Math.min(Math.max((now - start) / ZOOM_MS, 0), 1);
    zoomLevel = from + (to - from) * share * share * (3 - 2 * share);
    pinComputer();
    if (share < 1) requestAnimationFrame(step);
    else zooming = false;
  };
  requestAnimationFrame(step);
}
const zoomDesk = level => { deskLevel = Math.min(Math.max(level, 0), 2); zoomComputer(deskLevel); };
zoomButton.addEventListener('click', () => zoomDesk(deskLevel < 2 ? deskLevel + 1 : 0));
// One scroll moves one position: the rest of the same scroll is ignored.
let wheelSum = 0;
let wheelAt = 0;
let wheelUsed = false;
computerDialog.addEventListener('wheel', event => {
  if (!computerDialog.classList.contains('is-pinned') || computerDialog.querySelector('.computer-window')) return;
  event.preventDefault();
  if (event.timeStamp - wheelAt > 150) { wheelSum = 0; wheelUsed = false; }
  wheelAt = event.timeStamp;
  if (wheelUsed || zooming) return;
  wheelSum += event.deltaY * (event.deltaMode ? 16 : 1);
  if (Math.abs(wheelSum) < 40) return;
  wheelUsed = true;
  const level = deskLevel + (wheelSum < 0 ? 1 : -1);
  if (level >= 0 && level <= 2) zoomDesk(level);
}, { passive: false });
async function openComputer() {
  if (computerDialog.open) return;
  // From the Portfolio view the room is hidden, so there is no screen to fly to: it opens as a plain window.
  if (!$('#exploration-view').hidden) await window.portfolioStudio?.flyToScreen?.();
  computer.open();
  pinComputer();
}
computerDialog.addEventListener('close', () => { zoomTurn += 1; deskLevel = zoomLevel = 0; computerDialog.style.cssText = ''; computerDialog.classList.remove('is-pinned', 'is-full'); window.portfolioStudio?.flyBack?.(); });
window.addEventListener('resize', () => { if (computerDialog.open) requestAnimationFrame(pinComputer); });
function closeDialog() { dialog.close(); if (lastTrigger?.isConnected) lastTrigger.focus({ preventScroll: true }); }
$('#close-dialog').addEventListener('click', closeDialog);
dialog.addEventListener('click', event => { if (event.target === dialog) { const rect = dialog.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) closeDialog(); } });
dialog.addEventListener('cancel', event => { event.preventDefault(); closeDialog(); });
$('#secret').addEventListener('click', () => { unlock('secret', 'Room to grow', "You found the studio's quiet optimist."); showPanel('A SMALL SECRET / JUST FOR THE CURIOUS', 'Leave a little<br>room to grow.', '<p class="dialog-lead">Even the most carefully planned studio needs something that grows at its own pace.</p><div class="case-metric"><strong>✦</strong><span>BONUS DISCOVERY<br>Room to grow — unlocked.</span></div><p class="source-note">This little easter egg is optional. It doesn\'t count toward the main exploration progress.</p>'); });
$('#map-help').addEventListener('click', () => showPanel('A QUICK FIELD GUIDE', 'Make yourself<br>at home.', '<ul class="help-list"><li>Click or tap a numbered place to open its story.</li><li>Focus the map, then use WASD or arrow keys to wander.</li><li>Press E near a place to inspect it.</li><li>Click an empty spot to move your character there.</li><li>When your device supports it, the studio is a real 3D room: the numbered places are physical objects you can walk up to.</li><li>Use the map button for a quick, direct route.</li><li>Your six room discoveries are saved in this browser.</li><li>Press Escape to close any panel.</li></ul><p class="source-note">Essential information is always available. No levels or achievements required. Your device\'s reduced-motion preference is respected.</p><div class="dialog-actions"><button class="button" data-action="entrance">↺ Back to entrance</button><button class="button" data-action="reset">Reset discoveries ↺</button></div>'));
$('#show-places').addEventListener('click', () => showPanel('ALL PLACES / GO STRAIGHT THERE', 'Pick a place.', `<ol class="places-list">${rooms.map(room => `<li><button data-room="${room.id}" class="${progress.includes(room.id) ? 'visited' : ''}"><span class="room-index">${progress.includes(room.id) ? '✓' : room.number}</span><span><span class="room-link-title">${room.name}</span><span class="room-link-subtitle">${room.subtitle}</span></span><span class="room-arrow">↗</span></button></li>`).join('')}</ol>`));
dialog.addEventListener('click', event => {
  const action = event.target.closest('[data-action]')?.dataset.action;
  if (action === 'entrance') { moveTo(29, 78); closeDialog(); }
  if (action === 'reset') confirmReset();
});
$('#studio-map').addEventListener('click', event => {
  if (event.target.closest('button')) return;
  const rect = event.currentTarget.getBoundingClientRect();
  moveTo((event.clientX - rect.left) / rect.width * 100, (event.clientY - rect.top) / rect.height * 100);
});
// Parallax effect on mouse move
let timeoutId;
$('#studio-map').addEventListener('mousemove', event => {
  // The 3D camera owns the viewport while the studio is on screen.
  if (worldMode) return;
  clearTimeout(timeoutId);
  const rect = event.currentTarget.getBoundingClientRect();
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;
  const deltaX = (event.clientX - centerX) / rect.width;
  const deltaY = (event.clientY - centerY) / rect.height;

  // Apply subtle parallax to the map
  const parallaxX = deltaX * 10; // 10px max shift
  const parallaxY = deltaY * 10;
  $('#studio-map').style.transform = `perspective(1000px) translate3d(${parallaxX}px, ${parallaxY}px, 0)`;

  // Apply different parallax to hotspots based on their depth for layered effect
  document.querySelectorAll('.hotspot').forEach(hotspot => {
    const depth = parseFloat(getComputedStyle(hotspot).getPropertyValue('--depth')) || 0;
    const depthFactor = 1 + (depth / 200); // Deeper elements move less
    hotspot.style.transform = `translate(-50%,-50%) translateZ(${depth}px) translate3d(${-parallaxX * depthFactor}px, ${-parallaxY * depthFactor}px, 0)`;
  });

  timeoutId = setTimeout(() => {
    $('#studio-map').style.transform = 'perspective(1000px) translate3d(0, 0, 0)';
    document.querySelectorAll('.hotspot').forEach(hotspot => {
      const depth = parseFloat(getComputedStyle(hotspot).getPropertyValue('--depth')) || 0;
      hotspot.style.transform = `translate(-50%,-50%) translateZ(${depth}px)`;
    });
  }, 100);
});

// Reset parallax when leaving the map
$('#studio-map').addEventListener('mouseleave', () => {
  clearTimeout(timeoutId);
  $('#studio-map').style.transform = 'perspective(1000px) translate3d(0, 0, 0)';
  document.querySelectorAll('.hotspot').forEach(hotspot => {
    const depth = parseFloat(getComputedStyle(hotspot).getPropertyValue('--depth')) || 0;
    hotspot.style.transform = `translate(-50%,-50%) translateZ(${depth}px)`;
  });
});

$('#studio-map').addEventListener('keydown', event => {
  // The 3D canvas handles its own keys while it is on screen.
  if (worldMode || dialog.open || event.target.closest('button')) return;
  const key = event.key.toLowerCase();
  const directions = { w: [0, -3], arrowup: [0, -3], s: [0, 3], arrowdown: [0, 3], a: [-3, 0], arrowleft: [-3, 0], d: [3, 0], arrowright: [3, 0] };
  if (directions[key]) { event.preventDefault(); moveTo(position.x + directions[key][0], position.y + directions[key][1]); }
  if (key === 'e') { event.preventDefault(); const closest = nearestRoom(); if (closest.distance < 20) openRoom(closest.room.id); else notification('Keep wandering', 'Move closer to a numbered place, or select it directly.'); }
});
function setMode(mode) {
  const explore = mode === 'explore';
  $('#exploration-view').hidden = !explore;
  $('#direct-view').hidden = explore;
  // The button just used is hidden now, so the keyboard moves to its counterpart.
  $(explore ? '#hud-toggle-2d3d' : '#back-to-room')?.focus({ preventScroll: true });
}

// HUD bottom row buttons
$('#hud-toggle-2d3d').addEventListener('click', () => setMode('portfolio'));
// Optional: for some minutes after an update a browser can hold the older page with this newer script.
$('#back-to-room')?.addEventListener('click', () => setMode('explore'));
$('#hud-hidden-discoveries').addEventListener('click', event => {
  const card = $('#hud-hidden-card');
  card.hidden = !card.hidden;
  event.currentTarget.setAttribute('aria-expanded', String(!card.hidden));
});
$('#show-badges-dock').addEventListener('click', () => showBadges());
// Small screens have no room for the card over the studio, so it starts folded away.
if (window.matchMedia('(max-width: 780px)').matches) {
  $('#hud-hidden-card').hidden = true;
  $('#hud-hidden-discoveries').setAttribute('aria-expanded', 'false');
}

function confirmReset() {
  showPanel('A FRESH START', 'Explore it<br>all over again?', '<p class="dialog-lead">This clears your discoveries and badges in this browser. You can still access every part of the portfolio.</p><div class="dialog-actions"><button class="button danger-button" id="confirm-reset">Reset my discoveries</button><button class="button" id="cancel-reset">Keep my progress</button></div>');
  $('#cancel-reset').addEventListener('click', closeDialog);
  $('#confirm-reset').addEventListener('click', () => { progress = []; saveProgress(storage, progress); renderProgress(); moveTo(29, 78); closeDialog(); notification('A fresh start', 'The studio is yours to rediscover.'); });
}
window.matchMedia('(max-width: 540px)').addEventListener('change', renderRooms);
renderRooms();

/**
 * Routes a discovery made in the 3D studio into the same code the illustrated
 * map uses, so badges, panels, and saved progress behave identically.
 */
// The room's little hidden moments: XP and a toast, no panel.
const SMALL_FINDS = {
  water_plant: ['Room to grow', 'The plant perks right up.'],
  pet_cat: ['A happy cat', 'Purr. You made a friend.'],
  feed_fish: ['Dinner time', 'The fish swim up to say thanks.'],
};
function handleDiscovery(discovery) {
  const project = projects.find(item => `case-${item.id}` === discovery.id);
  if (project) {
    openProject(project.id);
    return;
  }
  if (discovery.interactionType === 'chess') { showChessPanel(); return; }
  const small = SMALL_FINDS[discovery.interactionType];
  if (small) { unlock(discovery.id, ...small); return; }
  if (discovery.interactionType === 'download_cv') {
    unlock('cv', 'The personnel file', 'The full CV, ready when you are.');
    showCvPanel();
    return;
  }
  if (rooms.some(room => room.id === discovery.id)) openRoom(discovery.id);
}

/**
 * Swaps the illustrated map for the explorable Three.js studio. Anything that
 * would make 3D a poor choice (no WebGL, reduced motion, ?mode=2d) or that
 * fails while loading simply leaves the illustrated map in place.
 */
async function startStudio() {
  const map = $('#studio-map');
  if (!canRenderWorld()) return;
  try {
    const studio = await mountWorld({
      container: map,
      onDiscover: handleDiscovery,
      onHint: message => notification('Keep wandering', message),
      // The hidden-plant sparkle follows the big plant in the 3D room.
      anchors: { PlantSparkle: $('#secret') },
      safeTop: () => $('.hud-stats').getBoundingClientRect().bottom - map.getBoundingClientRect().top,
    });
    worldMode = true;
    map.classList.add('mode-3d');
    map.setAttribute('aria-label', 'Interactive studio. Move with the arrow keys or W A S D, press E to inspect what is nearby, or choose a room from the list.');
    // Kept on window on purpose: the smoke test and the browser console drive
    // the studio through it, so a real session can be checked end to end.
    window.portfolioStudio = studio;
  } catch (error) {
    console.warn('3D studio unavailable, keeping the illustrated map.', error);
  }
}
startStudio();

