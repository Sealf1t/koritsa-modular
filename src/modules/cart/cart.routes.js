const router = require('express').Router();
const { MENU } = require('../../config/shop');
const { verifyCsrf } = require('../../middleware/security');

const catalog = new Map(MENU.flatMap(c => c.items.map(([name, desc, price]) => [name, { name, desc, price }])));

router.get('/cart', (req, res) => {
  const cart = req.session.cart || {};
  const items = Object.entries(cart).map(([name, quantity]) => ({ ...catalog.get(name), quantity })).filter(x => x.name);
  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  res.render('cart/index', { items, subtotal });
});
router.post('/cart/add', verifyCsrf, (req, res) => {
  const name = String(req.body.name || '');
  if (!catalog.has(name)) return res.status(400).send('Товар не найден');
  req.session.cart ||= {};
  req.session.cart[name] = Math.min(50, (req.session.cart[name] || 0) + 1);
  res.redirect('/cart');
});
router.post('/cart/update', verifyCsrf, (req, res) => {
  const name = String(req.body.name || '');
  const quantity = Number.parseInt(req.body.quantity, 10);
  if (!catalog.has(name) || !Number.isInteger(quantity) || quantity < 0 || quantity > 50) return res.status(400).send('Некорректное количество');
  req.session.cart ||= {};
  if (quantity === 0) delete req.session.cart[name]; else req.session.cart[name] = quantity;
  res.redirect('/cart');
});
module.exports = { router, catalog };
