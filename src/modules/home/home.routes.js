const router = require('express').Router();
const { MENU, FEATURED } = require('../../config/shop');
router.get('/', (req, res) => {
  const all = MENU.flatMap(c => c.items.map(i => ({ item: i, icon: c.icon })));
  const featured = FEATURED.map(name => all.find(x => x.item[0] === name)).filter(Boolean);
  res.render('home/index', { featured });
});
module.exports = router;
