const crypto = require('crypto');
const pool = require('../config/database');

function csrfToken(req, res, next) {
  if (!req.session.csrf) req.session.csrf = crypto.randomBytes(32).toString('hex');
  res.locals.csrf = req.session.csrf;
  next();
}
function verifyCsrf(req, res, next) {
  const sent = Buffer.from(String(req.body._csrf || ''));
  const actual = Buffer.from(String(req.session.csrf || ''));
  if (!sent.length || sent.length !== actual.length || !crypto.timingSafeEqual(sent, actual)) {
    return res.status(403).send('Неверный CSRF-токен');
  }
  next();
}
function requireAuth(req, res, next) {
  if (!req.session.user) return res.redirect('/login');
  next();
}
// Роль берём из БД, а не из сессии: если админа лишили прав или заблокировали, доступ пропадает сразу.
// Всем остальным отвечаем 404, чтобы не показывать, что раздел существует.
async function requireAdmin(req, res, next) {
  try {
    if (!req.session.user) return res.redirect('/login');
    const r = await pool.query('SELECT role, is_blocked FROM users WHERE id=$1', [req.session.user.id]);
    const u = r.rows[0];
    if (!u || u.role !== 'admin' || u.is_blocked) return res.status(404).render('errors/404');
    next();
  } catch (err) { next(err); }
}
module.exports = { csrfToken, verifyCsrf, requireAuth, requireAdmin };
