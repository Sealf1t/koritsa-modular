const crypto = require('crypto');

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
module.exports = { csrfToken, verifyCsrf, requireAuth };
