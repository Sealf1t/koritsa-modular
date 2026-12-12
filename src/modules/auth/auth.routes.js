const router = require('express').Router();
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const pool = require('../../config/database');
const { verifyCsrf, requireAuth } = require('../../middleware/security');

const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false });
const DUMMY_HASH = bcrypt.hashSync('dummy-password-not-used', 12);

router.get('/register', (req, res) => req.session.user ? res.redirect('/dashboard') : res.render('auth/register'));
router.post('/register', limiter, verifyCsrf, async (req, res, next) => {
  try {
    const username = String(req.body.username || '').trim();
    const password = String(req.body.password || '');
    if (!/^[A-Za-z0-9_]{3,32}$/.test(username) || password.length < 8 || password.length > 72) {
      return res.status(400).render('auth/register', { error: 'Логин: 3–32 символа (латиница, цифры, _); пароль: 8–72 символа.' });
    }
    const hash = await bcrypt.hash(password, 12);
    await pool.query(
      'INSERT INTO users(username, username_key, password_hash) VALUES($1,$2,$3)',
      [username, username.toLowerCase(), hash]
    );
    res.redirect('/login?registered=1');
  } catch (err) {
    if (err.code === '23505') return res.status(400).render('auth/register', { error: 'Этот логин уже занят.' });
    next(err);
  }
});
router.get('/login', (req, res) => req.session.user ? res.redirect('/dashboard') : res.render('auth/login', { registered: req.query.registered === '1' }));
router.post('/login', limiter, verifyCsrf, async (req, res, next) => {
  try {
    const username = String(req.body.username || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const result = await pool.query('SELECT id, username, password_hash, role, is_blocked FROM users WHERE username_key=$1', [username]);
    const user = result.rows[0];
    const valid = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
    if (!user || !valid) return res.status(401).render('auth/login', { error: 'Неверный логин или пароль.' });
    if (user.is_blocked) return res.status(403).render('auth/login', { error: 'Аккаунт заблокирован. Свяжитесь с кофейней.' });
    req.session.regenerate((err) => {
      if (err) return next(err);
      req.session.user = { id: user.id, username: user.username, role: user.role };
      req.session.csrf = require('crypto').randomBytes(32).toString('hex');
      req.session.save((saveErr) => saveErr ? next(saveErr) : res.redirect('/dashboard'));
    });
  } catch (err) { next(err); }
});
router.post('/logout', verifyCsrf, requireAuth, (req, res, next) => {
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie('koritsa.sid');
    res.redirect('/');
  });
});
module.exports = router;
