console.log('Clicker build: v2 (auth + shop)');

const SUPABASE_URL = 'https://YOUR_PROJECT.supabase.co';
const SUPABASE_ANON_KEY = 'YOUR_ANON_KEY';

function requireEl(id) {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(
      'В index.html нет элемента #' + id + '. Обнови index.html полностью и сбрось кеш (Ctrl+F5).'
    );
  }
  return el;
}

if (!window.supabase) {
  throw new Error('Supabase CDN не загрузился');
}

if (
  SUPABASE_URL.includes('YOUR_PROJECT') ||
  SUPABASE_ANON_KEY.includes('YOUR_ANON_KEY')
) {
  throw new Error('Вставь SUPABASE_URL и SUPABASE_ANON_KEY в app.js');
}

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const authScreen = requireEl('authScreen');
const gameScreen = requireEl('gameScreen');
const authForm = requireEl('authForm');
const authTitle = requireEl('authTitle');
const authSubmit = requireEl('authSubmit');
const authToggle = requireEl('authToggle');
const authStatusEl = requireEl('authStatus');
const emailInput = requireEl('emailInput');
const passwordInput = requireEl('passwordInput');

const scoreEl = requireEl('score');
const playerNameEl = requireEl('playerName');
const statPower = requireEl('statPower');
const statAuto = requireEl('statAuto');
const statCrit = requireEl('statCrit');
const statTotal = requireEl('statTotal');
const clickBtn = requireEl('clickBtn');
const floatLayer = requireEl('floatLayer');
const saveBtn = requireEl('saveBtn');
const nameForm = requireEl('nameForm');
const nameInput = requireEl('nameInput');
const resetBtn = requireEl('resetBtn');
const logoutBtn = requireEl('logoutBtn');
const shopList = requireEl('shopList');
const achList = requireEl('achList');
const topList = requireEl('topList');
const toasts = requireEl('toasts');

const UPGRADES = [
  {
    id: 'click',
    field: 'upg_click',
    name: 'Сила клика',
    desc: '+1 к силе клика',
    base: 15,
    growth: 1.6,
    max: null,
  },
  {
    id: 'auto',
    field: 'upg_auto',
    name: 'Автокликер',
    desc: '+1 клик в секунду автоматически',
    base: 50,
    growth: 1.7,
    max: null,
  },
  {
    id: 'crit',
    field: 'upg_crit',
    name: 'Критический шанс',
    desc: '+2% шанс крита x10 (макс 50%)',
    base: 200,
    growth: 1.9,
    max: 25,
  },
];

const ACHIEVEMENTS = [
  { id: 'click_1', name: 'Первый клик', desc: 'Сделай первый клик', test: (s) => s.total >= 1 },
  { id: 'click_100', name: 'Сотка', desc: '100 кликов всего', test: (s) => s.total >= 100 },
  { id: 'click_1000', name: 'Тысяча', desc: '1000 кликов всего', test: (s) => s.total >= 1000 },
  { id: 'click_10000', name: 'Маньяк кликов', desc: '10 000 кликов всего', test: (s) => s.total >= 10000 },
  { id: 'balance_1000', name: 'Тысячник', desc: 'Накопи 1000 на балансе', test: (s) => s.clicks >= 1000 },
  { id: 'balance_100000', name: 'Магнат', desc: 'Накопи 100 000 на балансе', test: (s) => s.clicks >= 100000 },
  { id: 'auto_10', name: 'Армия ботов', desc: '10 автокликов в секунду', test: (s) => s.auto >= 10 },
  { id: 'crit_first', name: 'Крит!', desc: 'Купи критический шанс', test: (s) => s.upg_crit >= 1 },
  { id: 'shop_5', name: 'Шопоголик', desc: 'Купи 5 улучшений', test: (s) => s.upg_click + s.upg_auto + s.upg_crit >= 5 },
];

let user = null;
let game = null;
let authMode = 'login';
let autoAcc = 0;
let saving = false;
let tickTimer = null;
let saveTimer = null;
let topTimer = null;

function fmt(n) {
  return Math.floor(n).toLocaleString('ru-RU');
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function cost(u, count) {
  return Math.floor(u.base * Math.pow(u.growth, count));
}

function derived() {
  return {
    clickPower: 1 + game.upg_click,
    autoPower: game.upg_auto,
    critPercent: Math.min(50, game.upg_crit * 2),
  };
}

function toast(text, isError = false) {
  const el = document.createElement('div');
  el.className = 'toast' + (isError ? ' error' : '');
  el.textContent = text;
  toasts.appendChild(el);
  setTimeout(() => el.remove(), 4000);
}

function setAuthStatus(text, isError = false) {
  authStatusEl.textContent = text;
  authStatusEl.className = isError ? 'status error' : 'status';
}

function showAuth() {
  authScreen.hidden = false;
  gameScreen.hidden = true;
}

function showGame() {
  authScreen.hidden = true;
  gameScreen.hidden = false;
}

function setAuthMode(mode) {
  authMode = mode;
  authTitle.textContent = mode === 'login' ? 'Вход в игру' : 'Регистрация';
  authSubmit.textContent = mode === 'login' ? 'Войти' : 'Создать аккаунт';
  authToggle.textContent =
    mode === 'login' ? 'Нет аккаунта? Регистрация' : 'Уже есть аккаунт? Вход';
  setAuthStatus('');
}

/* ---------- AUTH ---------- */

authToggle.addEventListener('click', () => {
  setAuthMode(authMode === 'login' ? 'register' : 'login');
});

authForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  const email = emailInput.value.trim();
  const password = passwordInput.value;

  setAuthStatus('Подожди...');

  try {
    if (authMode === 'login') {
      const { error } = await db.auth.signInWithPassword({ email, password });
      if (error) throw error;
      setAuthStatus('');
    } else {
      const { data, error } = await db.auth.signUp({ email, password });
      if (error) throw error;

      if (!data.session) {
        setAuthStatus('Аккаунт создан. Подтверди почту и войди.');
        setAuthMode('login');
      }
    }
  } catch (error) {
    setAuthStatus(error.message || 'Ошибка входа', true);
  }
});

logoutBtn.addEventListener('click', async () => {
  await saveGame();
  await db.auth.signOut();
});

/* ---------- РЕНДЕР ---------- */

function renderScore() {
  const d = derived();
  scoreEl.textContent = fmt(game.clicks);
  statPower.textContent = '+' + fmt(d.clickPower);
  statAuto.textContent = fmt(d.autoPower) + '/сек';
  statCrit.textContent = d.critPercent + '%';
  statTotal.textContent = fmt(game.total);
  playerNameEl.textContent = game.name;
}

function buildShop() {
  shopList.innerHTML = '';

  for (const u of UPGRADES) {
    const item = document.createElement('div');
    item.className = 'shop-item';
    item.innerHTML = `
      <div class="shop-info">
        <b>${u.name}</b>
        <small>${u.desc}</small>
        <small id="count-${u.id}">Куплено: 0</small>
      </div>
      <button id="buy-${u.id}">Купить</button>
    `;
    shopList.appendChild(item);
    item.querySelector('button').addEventListener('click', () => buy(u.id));
  }
}

function renderShop() {
  for (const u of UPGRADES) {
    const count = game[u.field];
    const btn = document.getElementById('buy-' + u.id);
    const cnt = document.getElementById('count-' + u.id);

    cnt.textContent = 'Куплено: ' + count + (u.max ? ' / ' + u.max : '');

    if (u.max && count >= u.max) {
      btn.textContent = 'Максимум';
      btn.disabled = true;
    } else {
      const price = cost(u, count);
      btn.textContent = fmt(price) + ' кликов';
      btn.disabled = Math.floor(game.clicks) < price;
    }
  }
}

function renderAchievements() {
  achList.innerHTML = '';

  for (const a of ACHIEVEMENTS) {
    const unlocked = game.achievements.includes(a.id);
    const el = document.createElement('div');
    el.className = 'ach' + (unlocked ? ' unlocked' : '');
    el.innerHTML = `
      <b>${unlocked ? '🏆' : '🔒'} ${escapeHtml(a.name)}</b>
      <small>${escapeHtml(a.desc)}</small>
    `;
    achList.appendChild(el);
  }
}

function renderAll() {
  renderScore();
  renderShop();
  renderAchievements();
}

async function loadTop() {
  try {
    const { data, error } = await db
      .from('game_profiles')
      .select('name, total_clicks')
      .gt('total_clicks', 0)
      .order('total_clicks', { ascending: false })
      .limit(10);

    if (error) throw error;

    topList.innerHTML = '';

    if (!data || data.length === 0) {
      topList.innerHTML = '<div class="empty">Пока пусто. Кликни первым.</div>';
      return;
    }

    data.forEach((row, index) => {
      const item = document.createElement('div');
      item.className = 'top-item';
      item.innerHTML = `
        <span>${index + 1}. ${escapeHtml(row.name || 'Игрок')}</span>
        <b>${fmt(Number(row.total_clicks || 0))}</b>
      `;
      topList.appendChild(item);
    });
  } catch (error) {
    console.error('Top error:', error.message);
  }
}

/* ---------- ИГРА ---------- */

function spawnFloat(text, crit) {
  const el = document.createElement('div');
  el.className = 'float-num' + (crit ? ' crit' : '');
  el.textContent = crit ? text + ' КРИТ!' : text;
  el.style.left = 15 + Math.random() * 70 + '%';
  floatLayer.appendChild(el);
  setTimeout(() => el.remove(), 900);
}

function doClick() {
  if (!game) return;

  const d = derived();
  let gain = d.clickPower;
  const crit = Math.random() * 100 < d.critPercent;

  if (crit) gain *= 10;

  game.clicks += gain;
  game.total += gain;

  spawnFloat('+' + fmt(gain), crit);
  renderScore();
  renderShop();
  checkAchievements();
}

clickBtn.addEventListener('click', doClick);

document.addEventListener('keydown', (event) => {
  if (event.code !== 'Space') return;

  const tag = (event.target.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'button' || tag === 'textarea') return;
  if (!game || gameScreen.hidden) return;

  event.preventDefault();
  doClick();
});

function buy(id) {
  if (!game) return;

  const u = UPGRADES.find((x) => x.id === id);
  if (!u) return;

  const count = game[u.field];

  if (u.max && count >= u.max) return;

  const price = cost(u, count);

  if (Math.floor(game.clicks) < price) {
    toast('Не хватает кликов', true);
    return;
  }

  game.clicks -= price;
  game[u.field] = count + 1;

  renderAll();
  checkAchievements();
  saveGame();
}

function checkAchievements(notify = true) {
  if (!game) return;

  const stats = {
    clicks: game.clicks,
    total: game.total,
    auto: game.upg_auto,
    upg_click: game.upg_click,
    upg_auto: game.upg_auto,
    upg_crit: game.upg_crit,
  };

  let changed = false;

  for (const a of ACHIEVEMENTS) {
    if (!game.achievements.includes(a.id) && a.test(stats)) {
      game.achievements.push(a.id);
      changed = true;
      if (notify) toast('🏆 Ачивка: ' + a.name);
    }
  }

  if (changed) renderAchievements();
}

/* ---------- СОХРАНЕНИЕ ---------- */

async function saveGame(silent = true) {
  if (!user || !game || saving) return;

  saving = true;

  const d = derived();

  const payload = {
    clicks: Math.floor(game.clicks),
    total_clicks: Math.floor(game.total),
    click_power: d.clickPower,
    auto_power: d.autoPower,
    crit_percent: d.critPercent,
    upg_click: game.upg_click,
    upg_auto: game.upg_auto,
    upg_crit: game.upg_crit,
    achievements: game.achievements,
    last_seen: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const { error } = await db
    .from('game_profiles')
    .update(payload)
    .eq('id', user.id);

  saving = false;

  if (error) {
    if (!silent) toast('Ошибка сохранения: ' + error.message, true);
  } else if (!silent) {
    toast('Сохранено');
  }
}

saveBtn.addEventListener('click', () => saveGame(false));

nameForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!game || !user) return;

  const name = nameInput.value.trim();

  if (name.length < 2 || name.length > 24) {
    toast('Имя должно быть от 2 до 24 символов', true);
    return;
  }

  const { error } = await db
    .from('game_profiles')
    .update({ name, updated_at: new Date().toISOString() })
    .eq('id', user.id);

  if (error) {
    toast(error.message, true);
    return;
  }

  game.name = name;
  renderScore();
  toast('Имя сохранено');
  loadTop();
});

resetBtn.addEventListener('click', async () => {
  if (!user) return;
  if (!confirm('Точно сбросить весь прогресс?')) return;

  const { error } = await db.from('game_profiles').delete().eq('id', user.id);

  if (error) {
    toast(error.message, true);
    return;
  }

  await startGame();
  toast('Прогресс сброшен');
});

window.addEventListener('pagehide', () => saveGame());

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') saveGame();
});

/* ---------- ЦИКЛЫ ---------- */

function startLoops() {
  stopLoops();

  tickTimer = setInterval(() => {
    if (!game) return;

    const d = derived();
    if (d.autoPower <= 0) return;

    autoAcc += d.autoPower / 4;
    const whole = Math.floor(autoAcc);

    if (whole > 0) {
      autoAcc -= whole;
      game.clicks += whole;
      game.total += whole;
      renderScore();
      renderShop();
      checkAchievements();
    }
  }, 250);

  saveTimer = setInterval(() => saveGame(), 5000);
  topTimer = setInterval(loadTop, 10000);
}

function stopLoops() {
  clearInterval(tickTimer);
  clearInterval(saveTimer);
  clearInterval(topTimer);
  tickTimer = saveTimer = topTimer = null;
}

/* ---------- СТАРТ ИГРЫ ---------- */

async function startGame() {
  if (!user) return;

  showGame();

  const { error: upsertError } = await db
    .from('game_profiles')
    .upsert({ id: user.id }, { onConflict: 'id', ignoreDuplicates: true });

  if (upsertError) {
    toast('Ошибка создания профиля: ' + upsertError.message, true);
    return;
  }

  const { data, error } = await db
    .from('game_profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  if (error) {
    toast('Ошибка загрузки профиля: ' + error.message, true);
    return;
  }

  game = {
    name: data?.name || 'Игрок',
    clicks: Number(data?.clicks || 0),
    total: Number(data?.total_clicks || 0),
    upg_click: Number(data?.upg_click || 0),
    upg_auto: Number(data?.upg_auto || 0),
    upg_crit: Number(data?.upg_crit || 0),
    achievements: Array.isArray(data?.achievements) ? data.achievements : [],
  };

  autoAcc = 0;

  const lastSeen = data?.last_seen ? Date.parse(data.last_seen) : Date.now();
  const elapsedSec = Math.min(Math.max(0, (Date.now() - lastSeen) / 1000), 7200);
  const offline = Math.floor(elapsedSec * derived().autoPower);

  if (offline > 0) {
    game.clicks += offline;
    game.total += offline;
    toast(
      `Пока тебя не было (${Math.round(elapsedSec / 60)} мин), автокликер принёс ${fmt(offline)} кликов`
    );
  }

  nameInput.value = game.name;

  renderAll();
  checkAchievements(false);
  startLoops();
  loadTop();
}

function stopGame() {
  stopLoops();
  game = null;
  showAuth();
}

/* ---------- ИНИЦИАЛИЗАЦИЯ ---------- */

buildShop();

db.auth.onAuthStateChange((_event, session) => {
  setTimeout(() => {
    if (session?.user) {
      user = session.user;
      if (!game) startGame();
    } else {
      user = null;
      stopGame();
    }
  }, 0);
});

(async () => {
  const { data } = await db.auth.getSession();

  if (data.session?.user) {
    user = data.session.user;
    await startGame();
  } else {
    showAuth();
  }
})();