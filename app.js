/* ===== SpaceNews: агрегатор новостей и блогов =====
   API: Spaceflight News API v4 (без ключа) https://api.spaceflightnewsapi.net/v4/docs/ */

const API = 'https://api.spaceflightnewsapi.net/v4';
const LIMIT = 12;

// Состояние приложения
const state = {
  type: 'articles',          // articles | blogs | saved
  search: '',
  source: '',
  ordering: '-published_at',
  offset: 0,
  total: 0,
  loading: false,
  items: [],                 // загруженные карточки
  current: null              // открытая в модалке
};

// Избранное хранится в localStorage
let saved = JSON.parse(localStorage.getItem('saved') || '[]');

// Короткие ссылки на элементы
const $ = id => document.getElementById(id);
const grid = $('grid'), stateBox = $('state'), moreBtn = $('loadMoreBtn');

/* ---------- Утилиты ---------- */
const debounce = (fn, ms = 500) => {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
};

const formatDate = iso =>
  new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });

const escapeHtml = s => String(s ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('is-show');
  setTimeout(() => t.classList.remove('is-show'), 2000);
}

/* ---------- Работа с API ---------- */
async function fetchItems(reset = false) {
  if (state.loading) return;
  state.loading = true;
  if (reset) { state.offset = 0; state.items = []; grid.innerHTML = ''; showSkeleton(); }
  moreBtn.hidden = true;
  stateBox.hidden = true;

  const params = new URLSearchParams({
    limit: LIMIT,
    offset: state.offset,
    ordering: state.ordering
  });
  if (state.search) params.set('search', state.search);
  if (state.source) params.set('news_site', state.source);

  try {
    const res = await fetch(`${API}/${state.type}/?${params}`);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    state.total = data.count;
    const fresh = data.results.map(r => ({ ...r, kind: state.type }));
    state.items.push(...fresh);
    state.offset += LIMIT;
    if (reset) grid.innerHTML = '';
    renderCards(fresh);
    updateInfo();
  } catch (err) {
    grid.innerHTML = '';
    showState('😕', 'Не удалось загрузить данные', 'Проверьте интернет и попробуйте снова.', true);
  } finally {
    state.loading = false;
  }
}

// Список источников для фильтра
async function loadSources() {
  try {
    const res = await fetch(`${API}/info/`);
    const data = await res.json();
    const select = $('sourceSelect');
    data.news_sites.sort().forEach(name => {
      const o = document.createElement('option');
      o.value = name; o.textContent = name;
      select.appendChild(o);
    });
  } catch { /* фильтр останется только с "Все источники" */ }
}

/* ---------- Отрисовка ---------- */
function showSkeleton() {
  grid.innerHTML = Array(6).fill('<div class="skeleton"></div>').join('');
}

function showState(emoji, title, text, retry = false) {
  stateBox.hidden = false;
  stateBox.innerHTML = `
    <div class="state__emoji">${emoji}</div>
    <h3>${title}</h3><p>${text}</p>
    ${retry ? '<button class="btn" id="retryBtn">Повторить</button>' : ''}`;
  if (retry) $('retryBtn').onclick = () => fetchItems(true);
}

function cardHtml(item, i) {
  const savedNow = saved.some(s => s.id === item.id && s.kind === item.kind);
  return `
    <article class="card" data-id="${item.id}" data-kind="${item.kind}" style="animation-delay:${(i % LIMIT) * 40}ms">
      <div class="card__img">
        <img src="${escapeHtml(item.image_url)}" alt="" loading="lazy"
             onerror="this.src='https://placehold.co/640x400?text=SpaceNews'">
        <span class="card__src">${escapeHtml(item.news_site)}</span>
        <button class="card__save ${savedNow ? 'is-saved' : ''}" aria-label="В избранное">${savedNow ? '★' : '☆'}</button>
      </div>
      <div class="card__body">
        <h3 class="card__title">${escapeHtml(item.title)}</h3>
        <p class="card__text">${escapeHtml(item.summary)}</p>
        <div class="meta"><span>📅 ${formatDate(item.published_at)}</span></div>
      </div>
    </article>`;
}

function renderCards(list) {
  grid.insertAdjacentHTML('beforeend', list.map(cardHtml).join(''));
}

function updateInfo() {
  const title = { articles: 'Последние новости', blogs: 'Космические блоги', saved: 'Избранное' }[state.type];
  $('feedTitle').textContent = state.search ? `Поиск: «${state.search}»` : title;

  if (state.type === 'saved') {
    $('feedCount').textContent = `${saved.length} шт.`;
    return;
  }
  $('feedCount').textContent = `Показано ${state.items.length} из ${state.total}`;
  moreBtn.hidden = state.items.length >= state.total;
  if (!state.items.length) {
    showState('🔭', 'Ничего не найдено', 'Попробуйте изменить запрос или фильтры.');
  }
}

function renderSaved() {
  grid.innerHTML = '';
  stateBox.hidden = true;
  moreBtn.hidden = true;
  state.items = saved.slice();
  if (!saved.length) {
    showState('⭐', 'Пока пусто', 'Нажмите ☆ на карточке, чтобы сохранить статью.');
  } else {
    renderCards(saved);
  }
  updateInfo();
}

/* ---------- Избранное ---------- */
function toggleSave(item) {
  const idx = saved.findIndex(s => s.id === item.id && s.kind === item.kind);
  if (idx >= 0) { saved.splice(idx, 1); toast('Удалено из избранного'); }
  else { saved.unshift(item); toast('Добавлено в избранное ⭐'); }
  localStorage.setItem('saved', JSON.stringify(saved));
  $('savedCount').textContent = saved.length;
}

function refreshSaveButtons() {
  if (state.type === 'saved') return renderSaved();
  document.querySelectorAll('.card').forEach(card => {
    const on = saved.some(s => s.id == card.dataset.id && s.kind === card.dataset.kind);
    const b = card.querySelector('.card__save');
    b.classList.toggle('is-saved', on);
    b.textContent = on ? '★' : '☆';
  });
}

/* ---------- Модальное окно ---------- */
function openModal(item) {
  state.current = item;
  $('modalImg').src = item.image_url;
  $('modalTitle').textContent = item.title;
  $('modalText').textContent = item.summary;
  $('modalMeta').innerHTML = `<span>📰 ${escapeHtml(item.news_site)}</span><span>📅 ${formatDate(item.published_at)}</span>`;
  $('modalLink').href = item.url;
  updateModalSave();
  $('modal').hidden = false;
  $('overlay').classList.add('is-open');
  document.body.style.overflow = 'hidden';
}

function closeModal() {
  $('modal').hidden = true;
  closeSidebar(true);
  $('overlay').classList.remove('is-open');
  document.body.style.overflow = '';
}

function updateModalSave() {
  const on = saved.some(s => s.id === state.current.id && s.kind === state.current.kind);
  $('modalSave').textContent = on ? '★ В избранном' : '☆ В избранное';
}

/* ---------- Сайдбар (мобильная версия) ---------- */
function openSidebar() {
  $('sidebar').classList.add('is-open');
  $('overlay').classList.add('is-open');
}
function closeSidebar(keepOverlay) {
  $('sidebar').classList.remove('is-open');
  if (!keepOverlay) $('overlay').classList.remove('is-open');
}

/* ---------- Переключение режимов ---------- */
function setType(type) {
  state.type = type;
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('is-active', t.dataset.type === type));
  if (type === 'saved') renderSaved();
  else fetchItems(true);
}

function applyFilters() {
  if (state.type === 'saved') setType('articles');
  else fetchItems(true);
}

/* ---------- Тема ---------- */
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  $('themeBtn').textContent = theme === 'dark' ? '☀️' : '🌙';
  localStorage.setItem('theme', theme);
}

/* ---------- События ---------- */
document.querySelectorAll('.tab').forEach(t => t.onclick = () => setType(t.dataset.type));

$('searchInput').addEventListener('input', debounce(e => {
  state.search = e.target.value.trim();
  document.querySelectorAll('.chip').forEach(c => c.classList.toggle('is-active', c.dataset.q === state.search));
  applyFilters();
}));

$('sourceSelect').onchange = e => { state.source = e.target.value; applyFilters(); };
$('sortSelect').onchange = e => { state.ordering = e.target.value; applyFilters(); };

$('chips').onclick = e => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  const active = chip.classList.contains('is-active');
  state.search = active ? '' : chip.dataset.q;
  $('searchInput').value = state.search;
  document.querySelectorAll('.chip').forEach(c => c.classList.toggle('is-active', !active && c === chip));
  applyFilters();
  closeSidebar();
};

$('resetBtn').onclick = () => {
  Object.assign(state, { search: '', source: '', ordering: '-published_at' });
  $('searchInput').value = '';
  $('sourceSelect').value = '';
  $('sortSelect').value = '-published_at';
  document.querySelectorAll('.chip').forEach(c => c.classList.remove('is-active'));
  applyFilters();
  closeSidebar();
};

moreBtn.onclick = () => fetchItems();

// Клики по карточкам (делегирование)
grid.onclick = e => {
  const card = e.target.closest('.card');
  if (!card) return;
  const item = state.items.find(i => i.id == card.dataset.id && i.kind === card.dataset.kind);
  if (!item) return;
  if (e.target.closest('.card__save')) { toggleSave(item); refreshSaveButtons(); }
  else openModal(item);
};

$('modalClose').onclick = closeModal;
$('overlay').onclick = () => { if (!$('modal').hidden) closeModal(); else closeSidebar(); };
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

$('modalSave').onclick = () => { toggleSave(state.current); updateModalSave(); refreshSaveButtons(); };
$('modalCopy').onclick = async () => {
  try { await navigator.clipboard.writeText(state.current.url); toast('Ссылка скопирована 🔗'); }
  catch { toast('Не удалось скопировать'); }
};

$('burgerBtn').onclick = openSidebar;
$('closeSidebar').onclick = () => closeSidebar();
$('themeBtn').onclick = () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');

/* ---------- Старт ---------- */
setTheme(localStorage.getItem('theme') ||
  (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
$('savedCount').textContent = saved.length;
loadSources();
fetchItems(true);