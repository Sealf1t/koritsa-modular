const { SHOP } = require('../config/shop');
const { formatRubles } = require('../lib/money');
module.exports = (req, res, next) => {
  res.locals.shop = SHOP;
  res.locals.currentUser = req.session.user || null;
  res.locals.formatRubles = formatRubles;
  res.locals.cartCount = Object.values(req.session.cart || {}).reduce((a, b) => a + b, 0);
  next();
};
