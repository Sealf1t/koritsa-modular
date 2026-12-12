const { SHOP } = require('../config/shop');
const { formatRubles } = require('../lib/money');
const STATUS_LABELS = {
  pending_payment: 'Ожидает оплаты', paid: 'Оплачен', payment_failed: 'Оплата не прошла',
  cancelled: 'Отменён', preparing: 'Готовится', ready: 'Готов к выдаче', completed: 'Выдан'
};
module.exports = (req, res, next) => {
  res.locals.statusLabel = (s) => STATUS_LABELS[s] || s;
  res.locals.shop = SHOP;
  res.locals.currentUser = req.session.user || null;
  res.locals.formatRubles = formatRubles;
  res.locals.cartCount = Object.values(req.session.cart || {}).reduce((a, b) => a + b, 0);
  next();
};
