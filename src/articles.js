/**
 * How articles look on the computer, the bookshelf and in the filing cabinet.
 * Functions return HTML strings, so Node can test them. Article HTML comes from
 * scripts/content.mjs, which escapes it.
 */
export const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Drawers that show, empty and labelled, before there is anything to file.
const TOPICS = ['Operations', 'Automation', 'Growth'];
export const topicsOf = articles => [...new Set(articles.map(article => article.topic))];
export const longDate = date => new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Marks a piece that is not published yet. Only the local dev server ever has one. */
export const draftTag = piece => (piece?.draft ? '<span class="draft-tag">Draft</span> ' : '');

const comingSoon = '<div class="library-card"><span class="coming-soon">COMING SOON · ARTICLE PLACEHOLDER</span><h3>Notes from the operating room.</h3><p>Khalil\'s articles and how-to guides will appear here. None have been published yet.</p></div>';
const card = (article, hand) => `<button class="library-card article-card" data-article="${article.slug}"${hand ? ' data-hand' : ''}><span class="project-label">${draftTag(article)}${esc(article.topic)} · ${longDate(article.date)} · ${article.minutes} MIN READ</span><strong>${esc(article.title)}</strong><span>${esc(article.summary)}</span></button>`;

/** The Blog app: newest first, with a topic filter once there is a choice. */
export function renderBlog(articles, topic = '') {
  if (!articles.length) return comingSoon;
  const topics = topicsOf(articles);
  const filter = topics.length > 1 ? `<div class="article-topics" role="group" aria-label="Topics">${['', ...topics].map(name => `<button class="tag" data-topic="${esc(name)}" aria-pressed="${name === topic}">${esc(name || 'All')}</button>`).join('')}</div>` : '';
  return filter + articles.filter(article => !topic || article.topic === topic).map(article => card(article)).join('');
}

/** The bookshelf: handwritten copies in one row, newest first. */
export const renderBinders = articles => `<h3 class="archive-title">Article binders</h3>${articles.length ? articles.map(article => card(article, true)).join('') : comingSoon}`;

/** The filing cabinet: the same handwritten copies, one drawer per topic. */
export function renderDrawers(articles) {
  const drawer = topic => {
    const files = articles.filter(article => article.topic === topic);
    return `<details class="drawer"${files.length ? '' : ' data-empty'}><summary>${esc(topic)} <small>${files.length ? `${files.length} ${files.length === 1 ? 'article' : 'articles'}` : 'COMING SOON'}</small></summary>${files.map(article => card(article, true)).join('') || '<p>An empty folder, waiting for its first article.</p>'}</details>`;
  };
  return `<h3 class="archive-title">Article drawers</h3>${[...new Set([...TOPICS, ...topicsOf(articles)])].map(drawer).join('')}`;
}

/** One article, typed or handwritten: the same real text in both. */
export function renderArticle(article, { hand = false, caseName = '' } = {}) {
  return `<div class="dialog-meta">${draftTag(article)}${esc(article.topic)} · ${longDate(article.date)}${article.updated ? ` · Updated ${longDate(article.updated)}` : ''} · ${article.minutes} min read</div><article class="article-body${hand ? ' handwritten' : ''}">${article.html}</article><div class="dialog-actions"><button class="button" data-article="${article.slug}"${hand ? '' : ' data-hand'}>${hand ? 'Read it typed' : 'See the handwritten copy'}</button>${caseName ? `<button class="button" data-project="${article.caseId}">Case study: ${esc(caseName)} ↗</button>` : ''}<a class="button" href="blog/${article.slug}/" target="_blank">Open as a page ↗</a></div>`;
}
