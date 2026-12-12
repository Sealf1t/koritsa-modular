require('dotenv').config();
// Render сам сообщает публичный адрес сайта — подставляем его, если APP_URL не задан
if (!process.env.APP_URL && process.env.RENDER_EXTERNAL_URL) process.env.APP_URL = process.env.RENDER_EXTERNAL_URL;
const express = require('express');
const path = require('path');
const helmet = require('helmet');
const session = require('express-session');
const PgSession = require('connect-pg-simple')(session);
const rateLimit = require('express-rate-limit');
const pool = require('./config/database');
const { csrfToken } = require('./middleware/security');
const locals = require('./middleware/locals');

const app = express();
const isProd = process.env.NODE_ENV === 'production';
if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
  throw new Error('SESSION_SECRET must be set and contain at least 32 characters');
}
if (isProd && (!process.env.APP_URL || !process.env.APP_URL.startsWith('https://'))) {
  throw new Error('APP_URL must use HTTPS in production');
}
// На Render сайт работает за прокси: без этого cookie сессии с флагом secure и лимиты по IP не работают
if (process.env.TRUST_PROXY === 'true' || process.env.RENDER) app.set('trust proxy', 1);

app.disable('x-powered-by');
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:'], scriptSrc: ["'self'"],
      formAction: ["'self'", 'https:'], upgradeInsecureRequests: isProd ? [] : null
    }
  }
}));
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use('/public', express.static(path.join(__dirname, '..', 'public'), { maxAge: isProd ? '1d' : 0 }));

app.get('/healthz', (req, res) => res.send('ok')); // проверка «сайт жив» для хостинга (до сессий)

// Webhook must receive raw bytes for signature validation; mount before JSON/urlencoded parsers.
app.use(require('./modules/payments/webhook.routes'));
app.use(express.urlencoded({ extended: false, limit: '10kb' }));
app.use(express.json({ limit: '10kb' }));
app.use(session({
  store: new PgSession({ pool, tableName: 'user_sessions', createTableIfMissing: true }),
  name: 'koritsa.sid',
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: isProd, maxAge: 1000 * 60 * 60 * 2 }
}));
app.use(csrfToken);
app.use(locals);
app.use(rateLimit({ windowMs: 60 * 1000, limit: 120, standardHeaders: true, legacyHeaders: false }));

app.use(require('./modules/home/home.routes'));
app.use(require('./modules/menu/menu.routes'));
app.use(require('./modules/about/about.routes'));
app.use(require('./modules/contacts/contacts.routes'));
app.use(require('./modules/auth/auth.routes'));
app.use(require('./modules/cart/cart.routes').router);
app.use(require('./modules/payments/payments.routes'));
app.use(require('./modules/dashboard/dashboard.routes'));
app.use('/admin', require('./modules/admin/admin.routes'));

app.use((req, res) => res.status(404).render('errors/404'));
app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  res.status(500).render('errors/500');
});

const port = Number(process.env.PORT || 3000);
app.listen(port, () => console.log(`Корица запущена: ${process.env.APP_URL || `http://localhost:${port}`}`));
