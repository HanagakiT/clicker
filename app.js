const SUPABASE_URL = 'https://gsznugjqimoncascpczt.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_SJd7YxlBOY5K2SxnnWchwA_33mCcaIx';

const statusEl = document.getElementById('status');

if (!window.supabase) {
  statusEl.textContent = 'Не загрузился Supabase CDN';
  throw new Error('Supabase CDN not loaded');
}

if (
  SUPABASE_URL.includes('YOUR_PROJECT') ||
  SUPABASE_ANON_KEY.includes('YOUR_ANON_KEY')
) {
  statusEl.textContent = 'Вставь SUPABASE_URL и SUPABASE_ANON_KEY в app.js';
  throw new Error('Supabase config is empty');
}

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const scoreEl = document.getElementById('score');
const clickBtn = document.getElementById('clickBtn');
const saveBtn = document.getElementById('saveBtn');
const nameForm = document.getElementById('nameForm');
const nameInput = document.getElementById('nameInput');
const topEl = document.getElementById('top');

let user = null;
let serverClicks = 0;
let pending = 0;
let flushing = false;
let flushTimer = null;

function pendingKey(userId) {
  return `github_clicker_pending:${userId}`;
}

function setStatus(text, isError = false) {
  statusEl.textContent = text;
  statusEl.className = isError ? 'status error' : 'status';
}

function render() {
  scoreEl.textContent = serverClicks + pending;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function readStoredPending(userId) {
  const raw = localStorage.getItem(pendingKey(userId));
  const value = Number(raw || '0');
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function writeStoredPending(value) {
  if (!user) return;

  pending = Math.max(0, value);
  localStorage.setItem(pendingKey(user.id), String(pending));
}

async function ensureAuth() {
  const { data, error } = await db.auth.getSession();

  if (error) {
    throw new Error(`Не удалось получить сессию: ${error.message}`);
  }

  if (data.session?.user) {
    user = data.session.user;
    return;
  }

  const { data: anonData, error: anonError } = await db.auth.signInAnonymously();

  if (anonError) {
    throw new Error(
      `Не получилось войти анонимно. Включи Anonymous в Supabase. ${anonError.message}`
    );
  }

  user = anonData.user;
}

async function loadProfile() {
  const { data, error } = await db
    .from('clicker_profiles')
    .select('name, clicks')
    .eq('id', user.id)
    .maybeSingle();

  if (error) {
    throw new Error(`Не удалось загрузить профиль: ${error.message}`);
  }

  serverClicks = Number(data?.clicks || 0);

  if (data?.name) {
    nameInput.value = data.name;
  } else {
    nameInput.value = 'Игрок';
  }

  pending = readStoredPending(user.id);
  render();

  if (pending > 0) {
    scheduleFlush();
  }
}

async function loadTop() {
  try {
    const { data, error } = await db
      .from('clicker_profiles')
      .select('name, clicks')
      .gt('clicks', 0)
      .order('clicks', { ascending: false })
      .limit(10);

    if (error) {
      throw error;
    }

    topEl.innerHTML = '';

    if (!data || data.length === 0) {
      topEl.innerHTML = '<div class="empty">Пока пусто. Кликни первым.</div>';
      return;
    }

    data.forEach((row, index) => {
      const item = document.createElement('div');
      item.className = 'top-item';
      item.innerHTML = `
        <span>${index + 1}. ${escapeHtml(row.name || 'Игрок')}</span>
        <b>${Number(row.clicks || 0)}</b>
      `;
      topEl.appendChild(item);
    });
  } catch (error) {
    console.error('Top error:', error.message);
  }
}

function scheduleFlush() {
  if (flushTimer) return;
  flushTimer = setTimeout(flush, 700);
}

async function flush() {
  if (flushing || !user) return;

  if (pending <= 0) {
    flushTimer = null;
    return;
  }

  flushing = true;
  setStatus('Сохраняю...');

  try {
    while (pending > 0) {
      const amount = Math.min(pending, 100000);

      writeStoredPending(pending - amount);
      render();

      const { data, error } = await db.rpc('increment_clicks', {
        p_amount: amount,
      });

      if (error) {
        throw { error, amount };
      }

      if (data != null) {
        serverClicks = Number(data);
      } else {
        serverClicks += amount;
      }
    }

    setStatus('Сохранено');
    await loadTop();
  } catch (e) {
    const failedAmount = e.amount || 0;
    writeStoredPending(pending + failedAmount);
    setStatus(e.error?.message || e.message || 'Не удалось сохранить клики', true);
  } finally {
    flushing = false;
    flushTimer = null;
    render();

    if (pending > 0) {
      scheduleFlush();
    }
  }
}

clickBtn.addEventListener('click', () => {
  if (!user) return;

  writeStoredPending(pending + 1);
  render();
  scheduleFlush();
});

saveBtn.addEventListener('click', flush);

nameForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  if (!user) return;

  try {
    const { error } = await db.rpc('set_name', {
      p_name: nameInput.value,
    });

    if (error) {
      throw error;
    }

    setStatus('Имя сохранено');
    await loadTop();
  } catch (error) {
    setStatus(error.message || 'Не удалось сохранить имя', true);
  }
});

window.addEventListener('pagehide', () => {
  if (pending > 0) {
    flush();
  }
});

async function init() {
  try {
    setStatus('Вхожу...');
    await ensureAuth();

    setStatus('Загружаю профиль...');
    await loadProfile();

    await loadTop();
    setInterval(loadTop, 10000);
  } catch (error) {
    setStatus(error.message || 'Ошибка загрузки', true);
  }
}

init();