'use strict';

const express = require('express');
const session = require('express-session');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
// В продакшене ОБЯЗАТЕЛЬНО задайте SESSION_SECRET в переменных окружения
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const USERS_FILE = path.join(__dirname, 'users.json');

/* ================= НАСТРОЙКИ КОФЕЙНИ (редактируйте тут) ================= */
const SHOP = {
  name: 'Корица',
  slogan: 'Кофе, который согревает',
  address: 'ул. Кофейная, д. 12',
  phone: '+7 (926) 380-50-81',
  email: 'max562125@gmail.com',
  hours: [
    ['Пн – Пт', '07:30 – 21:00'],
    ['Сб – Вс', '09:00 – 22:00']
  ]
};

const MENU = [
  { title: 'Кофе', icon: '☕', items: [
    ['Эспрессо', '30 мл, плотный и насыщенный', 150],
    ['Американо', '150 мл', 180],
    ['Капучино', '200 мл, шапка из бархатной пены', 250],
    ['Латте', '300 мл, мягкий и сливочный', 280],
    ['Флэт уайт', '180 мл, двойной эспрессо', 290],
    ['Раф «Корица»', 'Фирменный: сливки, ваниль и корица', 340],
    ['Мокко', 'Эспрессо, шоколад, молоко', 310],
    ['Айс-латте', 'Со льдом, 350 мл', 320]
  ]},
  { title: 'Альтернатива', icon: '🫘', items: [
    ['Фильтр-кофе V60', 'Светлая обжарка, на выбор зерно дня', 270],
    ['Колд брю', 'Настаивается 14 часов', 300]
  ]},
  { title: 'Чай и не только', icon: '🍵', items: [
    ['Облепиховый чай', 'С мёдом и имбирём, 400 мл', 260],
    ['Масала-чай', 'Чёрный чай со специями на молоке', 280],
    ['Горячий шоколад', 'Густой, бельгийский', 270],
    ['Матча-латте', 'Японская матча и овсяное молоко', 330]
  ]},
  { title: 'Десерты', icon: '🥐', items: [
    ['Миндальный круассан', 'Свежая выпечка каждое утро', 210],
    ['Чизкейк «Нью-Йорк»', 'Классический, с ягодным соусом', 320],
    ['Брауни', 'С грецким орехом и солёной карамелью', 230],
    ['Корзинка с ягодами', 'Песочное тесто и крем патисьер', 260],
    ['Синнабон', 'Тёплая булочка с корицей', 240]
  ]},
  { title: 'Завтраки', icon: '🍳', note: 'Подаём до 12:00', items: [
    ['Сырники', 'Со сметаной и вареньем', 360],
    ['Овсяная каша', 'С карамелизированной грушей и орехами', 290],
    ['Тост с авокадо', 'Яйцо пашот, бородинский хлеб', 420]
  ]}
];
const ALT_MILK_PRICE = 60;
const FEATURED = ['Раф «Корица»', 'Флэт уайт', 'Синнабон'];

/* ---------- Платежи ---------- */
// Без ключей работает ТЕСТОВЫЙ режим (деньги не списываются).
// Для реальных платежей задайте переменные окружения YOOKASSA_SHOP_ID и YOOKASSA_SECRET_KEY
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}`;
const YK_SHOP_ID = process.env.YOOKASSA_SHOP_ID;
const YK_SECRET = process.env.YOOKASSA_SECRET_KEY;
const USE_YOOKASSA = Boolean(YK_SHOP_ID && YK_SECRET);
const LOYALTY_DISCOUNT = 0.05; // скидка для вошедших гостей
const MAX_QTY = 20;            // максимум одной позиции в корзине

// id товара = "номерКатегории-номерПозиции". Цены берём ТОЛЬКО отсюда, а не от клиента
const PRODUCTS = {};
MENU.forEach((c, ci) => c.items.forEach(([name, , price], ii) => { PRODUCTS[`${ci}-${ii}`] = { name, price }; }));
/* ======================================================================== */

/* ---------- "База данных" (JSON-файл) ---------- */
function loadUsers() {
  try { 
    return JSON.parse(fs.readFileSync(USERS_FILE, 'utf8')); 
  }
  catch { 
    return {}; 
  }
}

function saveUsers(users) {
  fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2));
}

const ORDERS_FILE = path.join(__dirname, 'orders.json');
function loadOrders() {
  try { 
    return JSON.parse(fs.readFileSync(ORDERS_FILE, 'utf8')); 
  }
  catch { return {}; }
}
function saveOrders(orders) {
  fs.writeFileSync(ORDERS_FILE, JSON.stringify(orders, null, 2));
}

/* ---------- Утилиты ---------- */
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));
const rub = (n) => `${n} ₽`;
const DUMMY_HASH = bcrypt.hashSync('dummy-password', 12);

/* ---------- Шаблон страницы ---------- */
const NAV = [['/', 'Главная'], ['/menu', 'Меню'], ['/about', 'О нас'], ['/contacts', 'Контакты']];

function layout(title, body, user, currentPath, cartCount = 0) {
  const links = NAV.map(([href, label]) =>
    `<a href="${href}" class="${href === currentPath ? 'active' : ''}">${label}</a>`).join('');

  return `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)} — ${esc(SHOP.name)}</title>
  <style>
    :root {
      --espresso: #2b1a12; --roast: #4a2c1d; --caramel: #c68b59;
      --latte: #e8d5bd; --cream: #faf3e8; --milk: #fffdf9; --text: #3a2a20;
    }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: "Segoe UI", system-ui, sans-serif; background: var(--cream); color: var(--text); line-height: 1.6; }
    h1, h2, h3, .brand { font-family: Georgia, "Times New Roman", serif; color: var(--roast); }
    a { color: var(--roast); }
    .container { max-width: 1000px; margin: 0 auto; padding: 0 20px; }

    header { background: var(--espresso); position: sticky; top: 0; z-index: 10; }
    .bar { display: flex; align-items: center; gap: 24px; padding: 14px 20px; max-width: 1000px; margin: 0 auto; flex-wrap: wrap; }
    .brand { color: var(--latte); font-size: 26px; text-decoration: none; font-weight: bold; }
    nav { display: flex; gap: 6px; flex-wrap: wrap; }
    nav a { color: var(--latte); text-decoration: none; padding: 6px 12px; border-radius: 20px; }
    nav a:hover { background: var(--roast); }
    nav a.active { background: var(--caramel); color: var(--espresso); }
    .spacer { flex: 1; }
    .user { color: var(--caramel); font-size: 14px; }
    .linkbtn { background: none; border: 1px solid var(--caramel); color: var(--latte); padding: 6px 14px; border-radius: 20px; cursor: pointer; font: inherit; text-decoration: none; }
    .linkbtn:hover { background: var(--caramel); color: var(--espresso); }
    header form { margin: 0; display: inline; }

    .hero { background: linear-gradient(135deg, var(--espresso), var(--roast)); color: var(--latte); text-align: center; padding: 90px 20px; }
    .hero h1 { color: var(--cream); font-size: clamp(34px, 6vw, 56px); margin: 0 0 10px; }
    .hero p { font-size: 20px; max-width: 560px; margin: 0 auto 28px; }
    .btn { display: inline-block; background: var(--caramel); color: var(--espresso); padding: 12px 28px; border-radius: 30px; text-decoration: none; font-weight: 600; border: 0; font-size: 16px; cursor: pointer; }
    .btn:hover { background: #d99b68; }
    .btn.block { width: 100%; margin-top: 20px; border-radius: 8px; }

    section { padding: 56px 0; }
    section h2 { text-align: center; font-size: 32px; margin: 0 0 32px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 20px; }
    .card { background: var(--milk); border: 1px solid var(--latte); border-radius: 14px; padding: 24px; box-shadow: 0 2px 10px rgba(74,44,29,.07); }
    .card .emoji { font-size: 34px; }
    .card h3 { margin: 8px 0 4px; }
    .price { color: var(--caramel); font-weight: bold; font-size: 20px; }
    .alt { background: var(--latte); }

    .menu-cat { margin-bottom: 40px; }
    .menu-cat h2 { text-align: left; border-bottom: 2px solid var(--caramel); padding-bottom: 8px; }
    .menu-cat .note { color: var(--caramel); font-style: italic; margin-top: -20px; }
    .item { display: flex; align-items: baseline; gap: 10px; padding: 10px 0; }
    .item .dots { flex: 1; border-bottom: 2px dotted var(--latte); transform: translateY(-4px); }
    .item .name { font-weight: 600; }
    .item small { display: block; color: #8a7565; font-weight: normal; }

    .auth-card { max-width: 420px; margin: 48px auto; background: var(--milk); padding: 32px; border-radius: 14px; border: 1px solid var(--latte); box-shadow: 0 4px 16px rgba(74,44,29,.1); }
    .auth-card h2 { text-align: center; margin-top: 0; }
    label { display: block; margin: 14px 0 4px; font-size: 14px; }
    input { width: 100%; padding: 10px; border: 1px solid #cdb9a3; border-radius: 8px; font-size: 15px; background: #fff; }
    input:focus { outline: 2px solid var(--caramel); border-color: var(--caramel); }
    .error { background: #fbe3df; color: #8a2a1c; padding: 10px; border-radius: 8px; margin-bottom: 12px; }
    .ok { background: #e6efdc; color: #3c5a1f; padding: 10px; border-radius: 8px; margin-bottom: 12px; }
    .loyalty { background: linear-gradient(135deg, var(--roast), var(--espresso)); color: var(--latte); border-radius: 16px; padding: 28px; margin: 20px 0; }
    .loyalty b { color: var(--caramel); font-size: 32px; }
    table { border-collapse: collapse; width: 100%; max-width: 360px; }
    td { padding: 8px 0; border-bottom: 1px solid var(--latte); }
    .qtybtn { width: 30px; height: 30px; border-radius: 50%; border: 1px solid var(--caramel); background: var(--milk); color: var(--roast); cursor: pointer; font-size: 16px; }
    .qtybtn:hover { background: var(--caramel); }
    .add { background: var(--caramel); color: var(--espresso); border: 0; border-radius: 20px; padding: 4px 14px; cursor: pointer; font: inherit; font-size: 14px; white-space: nowrap; }
    .add:hover { background: #d99b68; }
    .cart-table { max-width: none; }
    .cart-table th { text-align: left; border-bottom: 2px solid var(--caramel); padding: 8px 0; }
    .right { text-align: right !important; }
    .total-row td { font-weight: bold; font-size: 18px; border-bottom: 0; }
    .badge { display: inline-block; padding: 2px 12px; border-radius: 20px; font-size: 14px; }
    .badge.pending { background: #f6e7c8; color: #7a5410; }
    .badge.paid { background: #e6efdc; color: #3c5a1f; }
    .badge.failed { background: #fbe3df; color: #8a2a1c; }

    footer { background: var(--espresso); color: var(--latte); text-align: center; padding: 28px 20px; margin-top: 40px; font-size: 14px; }
  </style>
</head>
<body>
  <header>
    <div class="bar">
      <a href="/" class="brand">☕ ${esc(SHOP.name)}</a>
      <nav>${links}</nav>
      <span class="spacer"></span>
      <a href="/cart" class="linkbtn">🛒 Корзина${cartCount ? ` (${cartCount})` : ''}</a>
      ${user
        ? `<span class="user">${esc(user)}</span>
           <a href="/dashboard" class="linkbtn">Кабинет</a>
           <form method="post" action="/logout">
             <input type="hidden" name="_csrf" value="__CSRF__">
             <button type="submit" class="linkbtn">Выйти</button>
           </form>`
        : '<a href="/login" class="linkbtn">Войти</a><a href="/register" class="linkbtn">Регистрация</a>'}
    </div>
  </header>
  <main>${body}</main>
  <footer>
    © ${new Date().getFullYear()} Кофейня «${esc(SHOP.name)}» · ${esc(SHOP.address)} · ${esc(SHOP.phone)}
  </footer>
</body>
</html>`;
}

function render(req, res, title, body, status = 200) {
  const html = layout(title, body, req.session.user, req.path, cartCountOf(req)).replaceAll('__CSRF__', req.session.csrf);
  res.status(status).send(html);
}

/* ---------- Блоки страниц ---------- */
const itemCard = ([name, desc, price], icon) => `
  <div class="card">
    <div class="emoji">${icon}</div>
    <h3>${esc(name)}</h3>
    <p>${esc(desc)}</p>
    <div class="price">${rub(price)}</div>
  </div>`;

function homePage() {
  const all = MENU.flatMap((c) => c.items.map((i) => ({ i, icon: c.icon })));
  const featured = FEATURED.map((n) => all.find((x) => x.i[0] === n)).filter(Boolean);
  return `
  <div class="hero">
    <h1>${esc(SHOP.name)}</h1>
    <p>${esc(SHOP.slogan)}. Свежая обжарка, домашняя выпечка и уютная атмосфера.</p>
    <a class="btn" href="/menu">Смотреть меню</a>
  </div>
  <section>
    <div class="container">
      <h2>Любимое гостей</h2>
      <div class="grid">${featured.map((x) => itemCard(x.i, x.icon)).join('')}</div>
    </div>
  </section>
  <section class="alt">
    <div class="container">
      <h2>Почему к нам возвращаются</h2>
      <div class="grid">
        <div class="card"><div class="emoji">🫘</div><h3>Свежая обжарка</h3><p>Зерно обжариваем каждую неделю небольшими партиями.</p></div>
        <div class="card"><div class="emoji">🥐</div><h3>Своя выпечка</h3><p>Круассаны и десерты готовим утром, без заморозки.</p></div>
        <div class="card"><div class="emoji">🛋️</div><h3>Уют</h3><p>Мягкие кресла, тёплый свет и бесплатный Wi-Fi.</p></div>
      </div>
    </div>
  </section>`;
}

function menuPage() {
  const cats = MENU.map((c, ci) => `
    <div class="menu-cat">
      <h2>${c.icon} ${esc(c.title)}</h2>
      ${c.note ? `<p class="note">${esc(c.note)}</p>` : ''}
      ${c.items.map(([name, desc, price], ii) => `
        <div class="item">
          <span class="name">${esc(name)}<small>${esc(desc)}</small></span>
          <span class="dots"></span>
          <span class="price">${rub(price)}</span>
          <form method="post" action="/cart/add" style="margin:0">
            <input type="hidden" name="_csrf" value="__CSRF__">
            <input type="hidden" name="id" value="${ci}-${ii}">
            <button class="add" type="submit">+ В корзину</button>
          </form>
        </div>`).join('')}
    </div>`).join('');
  return `
  <section><div class="container">
    <h1 style="text-align:center;font-size:40px;margin-top:0">Меню</h1>
    ${cats}
    <p style="text-align:center">🥛 Альтернативное молоко (овсяное, миндальное, кокосовое): <b>+${rub(ALT_MILK_PRICE)}</b></p>
  </div></section>`;
}

function aboutPage() {
  return `
  <section><div class="container" style="max-width:760px">
    <h1 style="text-align:center;font-size:40px;margin-top:0">О нас</h1>
    <p>Кофейня «${esc(SHOP.name)}» появилась из любви к тёплым утрам и хорошему кофе. Мы начинали с одной кофемашины и маленькой стойки, а сегодня это место, куда приходят поработать, встретиться с друзьями или просто согреться.</p>
    <p>Мы работаем напрямую с небольшими обжарщиками, поэтому в нашей чашке всегда свежее зерно. Выпечку и десерты готовим сами, каждое утро.</p>
    <div class="grid" style="margin-top:32px">
      <div class="card"><div class="emoji">🌱</div><h3>Честные продукты</h3><p>Фермерское молоко, натуральные сиропы без красителей.</p></div>
      <div class="card"><div class="emoji">🤝</div><h3>Бариста с душой</h3><p>Команда регулярно проходит обучение и конкурсы.</p></div>
      <div class="card"><div class="emoji">🐶</div><h3>Pet-friendly</h3><p>Приходите с питомцами, для них у нас есть миска с водой.</p></div>
    </div>
  </div></section>`;
}

function contactsPage() {
  return `
  <section><div class="container" style="max-width:760px">
    <h1 style="text-align:center;font-size:40px;margin-top:0">Контакты</h1>
    <div class="grid">
      <div class="card">
        <h3>📍 Адрес</h3><p>${esc(SHOP.address)}</p>
        <h3>📞 Телефон</h3><p>${esc(SHOP.phone)}</p>
        <h3>✉️ Почта</h3><p>${esc(SHOP.email)}</p>
      </div>
      <div class="card">
        <h3>🕐 Часы работы</h3>
        <table>${SHOP.hours.map(([d, h]) => `<tr><td>${esc(d)}</td><td><b>${esc(h)}</b></td></tr>`).join('')}</table>
        <p>Без выходных и перерывов.</p>
      </div>
    </div>
  </div></section>`;
}

const authForm = (req, action, title, buttonText, error, footerHtml = '') => `
  <div class="auth-card">
    <h2>${esc(title)}</h2>
    ${error ? `<div class="error">${esc(error)}</div>` : ''}
    <form method="post" action="${action}" autocomplete="on">
      <input type="hidden" name="_csrf" value="${req.session.csrf}">
      <label for="username">Логин</label>
      <input id="username" name="username" required minlength="3" maxlength="32"
             pattern="[A-Za-z0-9_]+" autocomplete="username">
      <label for="password">Пароль</label>
      <input id="password" name="password" type="password" required minlength="8" maxlength="72"
             autocomplete="${action === '/login' ? 'current-password' : 'new-password'}">
      <button class="btn block" type="submit">${esc(buttonText)}</button>
    </form>
    ${footerHtml}
  </div>`;

/* ---------- Middleware ---------- */
app.disable('x-powered-by');
app.use(helmet()); // CSP, X-Frame-Options, HSTS, nosniff и др.
app.use(express.urlencoded({ extended: false, limit: '10kb' }));

if (IS_PROD) app.set('trust proxy', 1); // если сайт за nginx/прокси

app.use(session({
  name: 'sid',
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,                 // JS не видит cookie
    sameSite: 'lax',                // базовая защита от CSRF
    secure: IS_PROD,                // только по HTTPS в продакшене
    maxAge: 1000 * 60 * 60 * 2      // 2 часа
  }
}));

// CSRF-токен в сессии
app.use((req, res, next) => {
  if (!req.session.csrf) req.session.csrf = crypto.randomBytes(24).toString('hex');
  next();
});

function verifyCsrf(req, res, next) {
  const sent = Buffer.from(String(req.body._csrf || ''));
  const real = Buffer.from(req.session.csrf);
  if (sent.length !== real.length || !crypto.timingSafeEqual(sent, real)) {
    return res.status(403).send('Неверный CSRF-токен');
  }
  next();
}

function requireAuth(req, res, next) {
  if (!req.session.user) return res.redirect('/login');
  next();
}

// Ограничение попыток входа/регистрации
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: 'Слишком много попыток. Попробуйте позже.'
});

/* ---------- Публичные страницы ---------- */
app.get('/', (req, res) => render(req, res, 'Главная', homePage()));
app.get('/menu', (req, res) => render(req, res, 'Меню', menuPage()));
app.get('/about', (req, res) => render(req, res, 'О нас', aboutPage()));
app.get('/contacts', (req, res) => render(req, res, 'Контакты', contactsPage()));

/* ---------- Регистрация / вход ---------- */
const REG_FOOTER = '<p style="text-align:center;margin-bottom:0">Уже есть аккаунт? <a href="/login">Войти</a></p>';
const LOGIN_FOOTER = '<p style="text-align:center;margin-bottom:0">Впервые у нас? <a href="/register">Регистрация</a></p>';

app.get('/register', (req, res) => {
  if (req.session.user) return res.redirect('/dashboard');
  render(req, res, 'Регистрация', authForm(req, '/register', 'Станьте гостем нашего заведения', 'Зарегистрироваться', null, REG_FOOTER));
});

app.post('/register', authLimiter, verifyCsrf, async (req, res) => {
  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');
  const fail = (msg) => render(req, res, 'Регистрация',
    authForm(req, '/register', 'Станьте гостем нашего заведения', 'Зарегистрироваться', msg, REG_FOOTER), 400);

  if (!/^[A-Za-z0-9_]{3,32}$/.test(username)) return fail('Логин: 3–32 символа, латиница, цифры, _');
  if (password.length < 8 || password.length > 72) return fail('Пароль: от 8 до 72 символов');

  const users = loadUsers();
  const key = username.toLowerCase();
  if (users[key]) return fail('Этот логин уже занят');

  users[key] = {
    username,
    hash: await bcrypt.hash(password, 12),
    createdAt: new Date().toISOString()
  };
  saveUsers(users);
  res.redirect('/login');
});

app.get('/login', (req, res) => {
  if (req.session.user) return res.redirect('/dashboard');
  render(req, res, 'Вход', authForm(req, '/login', 'Вход для гостей', 'Войти', null, LOGIN_FOOTER));
});

app.post('/login', authLimiter, verifyCsrf, async (req, res) => {
  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');
  const user = loadUsers()[username.toLowerCase()];

  // Всегда выполняем bcrypt.compare — чтобы нельзя было определить существование логина по времени
  const ok = await bcrypt.compare(password, user ? user.hash : DUMMY_HASH);
  if (!user || !ok) {
    return render(req, res, 'Вход',
      authForm(req, '/login', 'Вход для гостей', 'Войти', 'Неверный логин или пароль', LOGIN_FOOTER), 401);
  }

  // Новая сессия после входа — защита от session fixation
  req.session.regenerate((err) => {
    if (err) return res.status(500).send('Ошибка сервера');
    req.session.user = user.username;
    req.session.csrf = crypto.randomBytes(24).toString('hex');
    req.session.save(() => res.redirect('/dashboard'));
  });
});

/* ================= КОРЗИНА И ОПЛАТА ================= */
const isProduct = (id) => typeof id === 'string' && Object.hasOwn(PRODUCTS, id);
const cartCountOf = (req) => Object.values(req.session.cart || {}).reduce((a, b) => a + b, 0);

// Все суммы считаются на сервере (целые рубли)
function priceCart(cart, loggedIn) {
  const lines = [];
  for (const [id, qty] of Object.entries(cart)) {
    if (!isProduct(id)) continue;
    const { name, price } = PRODUCTS[id];
    lines.push({ id, name, price, qty, sum: price * qty });
  }
  const subtotal = lines.reduce((a, l) => a + l.sum, 0);
  const discount = loggedIn ? Math.round(subtotal * LOYALTY_DISCOUNT) : 0;
  return { lines, subtotal, discount, total: subtotal - discount };
}

const STATUS = { pending: 'Ожидает оплаты', paid: 'Оплачен', failed: 'Оплата не прошла' };
const badge = (s) => `<span class="badge ${esc(s)}">${esc(STATUS[s] || s)}</span>`;
const checkoutLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });

/* --- Провайдеры оплаты --- */
async function ykRequest(method, urlPath, body, idemKey) {
  const headers = {
    Authorization: 'Basic ' + Buffer.from(`${YK_SHOP_ID}:${YK_SECRET}`).toString('base64'),
    'Content-Type': 'application/json'
  };
  if (idemKey) headers['Idempotence-Key'] = idemKey;
  const r = await fetch('https://api.yookassa.ru/v3' + urlPath, {
    method, headers, body: body ? JSON.stringify(body) : undefined
  });
  if (!r.ok) throw new Error(`YooKassa ${r.status}: ${await r.text()}`);
  return r.json();
}

// Возвращает ссылку, на которую нужно отправить покупателя для оплаты
async function createPayment(order) {
  if (!USE_YOOKASSA) return `/pay/mock/${order.id}`;
  const pay = await ykRequest('POST', '/payments', {
    amount: { value: order.total.toFixed(2), currency: 'RUB' },
    capture: true,
    confirmation: { type: 'redirect', return_url: `${BASE_URL}/orders/${order.id}` },
    description: `Заказ ${order.id} в кофейне ${SHOP.name}`,
    metadata: { orderId: order.id }
  }, order.id);
  order.paymentId = pay.id;
  return pay.confirmation.confirmation_url;
}

// Обновляет статус заказа; возвращает true, если он изменился
function applyPaymentStatus(order, status) {
  if (order.status !== 'pending') return false;
  if (status === 'succeeded') { order.status = 'paid'; order.paidAt = new Date().toISOString(); return true; }
  if (status === 'canceled') { order.status = 'failed'; return true; }
  return false;
}

function ownedOrder(req) {
  const id = String(req.params.id);
  if (!/^[a-f0-9]{16}$/.test(id)) return null;
  const orders = loadOrders();
  const order = Object.hasOwn(orders, id) ? orders[id] : null;
  return order && order.user === req.session.user ? order : null;
}

/* --- Корзина --- */
app.post('/cart/add', verifyCsrf, (req, res) => {
  const id = String(req.body.id);
  if (!isProduct(id)) return res.status(400).send('Неизвестная позиция');
  const cart = (req.session.cart ||= {});
  cart[id] = Math.min((cart[id] || 0) + 1, MAX_QTY);
  res.redirect('/menu');
});

app.post('/cart/update', verifyCsrf, (req, res) => {
  const id = String(req.body.id);
  const cart = (req.session.cart ||= {});
  if (isProduct(id) && cart[id]) {
    const next = cart[id] + (req.body.action === 'inc' ? 1 : -1);
    if (next <= 0) delete cart[id]; else cart[id] = Math.min(next, MAX_QTY);
  }
  res.redirect('/cart');
});

app.post('/cart/clear', verifyCsrf, (req, res) => { req.session.cart = {}; res.redirect('/cart'); });

const qtyForm = (id, action, label) => `
  <form method="post" action="/cart/update" style="display:inline">
    <input type="hidden" name="_csrf" value="__CSRF__"><input type="hidden" name="id" value="${esc(id)}">
    <button class="qtybtn" name="action" value="${action}" type="submit">${label}</button>
  </form>`;

app.get('/cart', (req, res) => {
  const user = req.session.user;
  const c = priceCart(req.session.cart || {}, Boolean(user));
  if (!c.lines.length) {
    return render(req, res, 'Корзина', `
    <section><div class="container" style="max-width:760px;text-align:center">
      <h1 style="margin-top:0">Корзина</h1>
      <p>Пока пусто. <a href="/menu">Выбрать что-нибудь вкусное →</a></p>
    </div></section>`);
  }
  const rows = c.lines.map((l) => `
    <tr><td>${esc(l.name)}</td><td>${rub(l.price)}</td>
      <td>${qtyForm(l.id, 'dec', '−')} <b>${l.qty}</b> ${qtyForm(l.id, 'inc', '+')}</td>
      <td class="right">${rub(l.sum)}</td></tr>`).join('');
  render(req, res, 'Корзина', `
  <section><div class="container" style="max-width:760px">
    <h1 style="margin-top:0">Корзина</h1>
    <table class="cart-table">
      <tr><th>Позиция</th><th>Цена</th><th>Кол-во</th><th class="right">Сумма</th></tr>
      ${rows}
      <tr><td colspan="3">Сумма</td><td class="right">${rub(c.subtotal)}</td></tr>
      ${user ? `<tr><td colspan="3">Скидка гостя 5%</td><td class="right">−${rub(c.discount)}</td></tr>` : ''}
      <tr class="total-row"><td colspan="3">Итого</td><td class="right">${rub(c.total)}</td></tr>
    </table>
    ${user
      ? `<form method="post" action="/checkout">
           <input type="hidden" name="_csrf" value="__CSRF__">
           <button class="btn block" type="submit">Оплатить ${rub(c.total)}</button>
         </form>`
      : `<p><a href="/login">Войдите</a> или <a href="/register">зарегистрируйтесь</a>, чтобы оформить заказ и получить скидку 5%.</p>`}
    <form method="post" action="/cart/clear" style="margin-top:12px;text-align:center">
      <input type="hidden" name="_csrf" value="__CSRF__">
      <button class="qtybtn" style="width:auto;padding:0 14px;border-radius:20px" type="submit">Очистить корзину</button>
    </form>
  </div></section>`);
});

/* --- Оформление заказа --- */
app.post('/checkout', requireAuth, checkoutLimiter, verifyCsrf, async (req, res) => {
  const c = priceCart(req.session.cart || {}, true);
  if (!c.lines.length) return res.redirect('/cart');

  const order = {
    id: crypto.randomBytes(8).toString('hex'),
    user: req.session.user,
    items: c.lines.map(({ name, price, qty }) => ({ name, price, qty })),
    subtotal: c.subtotal, discount: c.discount, total: c.total,
    status: 'pending',
    provider: USE_YOOKASSA ? 'yookassa' : 'mock',
    paymentId: null, payUrl: null,
    createdAt: new Date().toISOString(), paidAt: null
  };
  try {
    order.payUrl = await createPayment(order);
    const orders = loadOrders();
    orders[order.id] = order;
    saveOrders(orders);
    req.session.cart = {};
    res.redirect(order.payUrl);
  } catch (err) {
    console.error(err);
    render(req, res, 'Ошибка оплаты', `<div class="auth-card"><div class="error">Не удалось создать платёж. Попробуйте позже.</div><a href="/cart">Вернуться в корзину</a></div>`, 502);
  }
});

/* --- Тестовая страница оплаты (имитация платёжной системы) --- */
app.get('/pay/mock/:id', requireAuth, (req, res) => {
  const order = ownedOrder(req);
  if (USE_YOOKASSA || !order) return res.status(404).send('Не найдено');
  if (order.status !== 'pending') return res.redirect(`/orders/${order.id}`);
  render(req, res, 'Оплата', `
  <div class="auth-card">
    <h2>Тестовая оплата</h2>
    <div class="error" style="background:#f6e7c8;color:#7a5410">Демо-режим: деньги не списываются, данные карты не запрашиваются.</div>
    <p>Заказ № ${esc(order.id)}<br>К оплате: <span class="price">${rub(order.total)}</span></p>
    <form method="post" action="/pay/mock/${esc(order.id)}">
      <input type="hidden" name="_csrf" value="__CSRF__">
      <button class="btn block" name="result" value="success" type="submit">Оплатить (успех)</button>
      <button class="btn block" style="background:var(--latte)" name="result" value="fail" type="submit">Имитировать отказ банка</button>
    </form>
  </div>`);
});

app.post('/pay/mock/:id', requireAuth, verifyCsrf, (req, res) => {
  const found = ownedOrder(req);
  if (USE_YOOKASSA || !found) return res.status(404).send('Не найдено');
  const orders = loadOrders();
  if (applyPaymentStatus(orders[found.id], req.body.result === 'success' ? 'succeeded' : 'canceled')) saveOrders(orders);
  res.redirect(`/orders/${found.id}`);
});

/* --- Webhook ЮKassa (в личном кабинете ЮKassa укажите URL: BASE_URL/webhooks/yookassa) --- */
app.post('/webhooks/yookassa', express.json({ limit: '20kb' }), async (req, res) => {
  if (!USE_YOOKASSA) return res.sendStatus(404);
  try {
    const paymentId = req.body && req.body.object && req.body.object.id;
    if (typeof paymentId !== 'string') return res.sendStatus(400);
    // Телу запроса не доверяем: статус всегда перепроверяем напрямую в API ЮKassa
    const pay = await ykRequest('GET', `/payments/${encodeURIComponent(paymentId)}`);
    const orders = loadOrders();
    const order = Object.values(orders).find((o) => o.paymentId === pay.id);
    if (order && applyPaymentStatus(order, pay.status)) saveOrders(orders);
    res.sendStatus(200);
  } catch (err) {
    console.error(err);
    res.sendStatus(500);
  }
});

/* --- Заказы пользователя --- */
app.get('/orders', requireAuth, (req, res) => {
  const mine = Object.values(loadOrders())
    .filter((o) => o.user === req.session.user)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const rows = mine.map((o) => `
    <tr><td><a href="/orders/${esc(o.id)}">${esc(o.id.slice(0, 8))}</a></td>
      <td>${new Date(o.createdAt).toLocaleString('ru-RU')}</td>
      <td>${rub(o.total)}</td><td>${badge(o.status)}</td></tr>`).join('');
  render(req, res, 'Мои заказы', `
  <section><div class="container" style="max-width:760px">
    <h1 style="margin-top:0">Мои заказы</h1>
    ${mine.length
      ? `<table class="cart-table"><tr><th>№</th><th>Дата</th><th>Сумма</th><th>Статус</th></tr>${rows}</table>`
      : '<p>Заказов пока нет. <a href="/menu">Перейти в меню</a></p>'}
  </div></section>`);
});

app.get('/orders/:id', requireAuth, async (req, res) => {
  let order = ownedOrder(req);
  if (!order) return res.status(404).send('Заказ не найден');

  // Возврат с платёжной страницы ЮKassa: уточняем статус платежа
  if (USE_YOOKASSA && order.status === 'pending' && order.paymentId) {
    try {
      const pay = await ykRequest('GET', `/payments/${encodeURIComponent(order.paymentId)}`);
      const orders = loadOrders();
      if (applyPaymentStatus(orders[order.id], pay.status)) saveOrders(orders);
      order = orders[order.id];
    } catch (err) { console.error(err); }
  }

  const rows = order.items.map((i) => `
    <tr><td>${esc(i.name)}</td><td>${i.qty} × ${rub(i.price)}</td><td class="right">${rub(i.qty * i.price)}</td></tr>`).join('');
  render(req, res, `Заказ ${order.id.slice(0, 8)}`, `
  <section><div class="container" style="max-width:760px">
    <h1 style="margin-top:0">Заказ № ${esc(order.id.slice(0, 8))} ${badge(order.status)}</h1>
    ${order.status === 'paid' ? '<div class="ok">Спасибо! Оплата получена, готовим ваш заказ ☕</div>' : ''}
    ${order.status === 'failed' ? '<div class="error">Оплата не прошла. Деньги не списаны. Вы можете оформить заказ заново.</div>' : ''}
    <table class="cart-table">
      <tr><th>Позиция</th><th>Кол-во</th><th class="right">Сумма</th></tr>${rows}
      ${order.discount ? `<tr><td colspan="2">Скидка гостя</td><td class="right">−${rub(order.discount)}</td></tr>` : ''}
      <tr class="total-row"><td colspan="2">Итого</td><td class="right">${rub(order.total)}</td></tr>
    </table>
    ${order.status === 'pending' && order.payUrl ? `<p><a class="btn" href="${esc(order.payUrl)}">Перейти к оплате</a></p>` : ''}
    <p><a href="/orders">← Все заказы</a></p>
  </div></section>`);
});

/* ---------- Защищённая страница ---------- */
app.get('/dashboard', requireAuth, (req, res) => {
  const me = loadUsers()[req.session.user.toLowerCase()];
  const since = me ? new Date(me.createdAt).toLocaleDateString('ru-RU') : '—';
  render(req, res, 'Кабинет', `
  <section><div class="container" style="max-width:640px">
    <h1 style="margin-top:0">Привет, ${esc(req.session.user)}! ☕</h1>
    <div class="ok">Вы вошли в личный кабинет.</div>
    <div class="loyalty">
      <div>Карта гостя «${esc(SHOP.name)}»</div>
      <div><b>−5%</b> на все напитки и десерты</div>
      <div style="margin-top:12px;font-size:14px">Гость с ${esc(since)}</div>
    </div>
    <p><a class="btn" href="/orders">Мои заказы</a></p>
    <p>Покажите свой логин бариста на кассе, чтобы получить скидку. Заглядывайте в <a href="/menu">меню</a>: мы регулярно добавляем сезонные напитки.</p>
  </div></section>`);
});

app.post('/logout', verifyCsrf, (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('sid');
    res.redirect('/');
  });
});

app.use((req, res) => res.status(404).send('Страница не найдена'));

app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  console.error(err);
  res.status(500).send('Внутренняя ошибка сервера');
});

app.listen(PORT, () => console.log(`Сайт запущен: http://localhost:${PORT}`));