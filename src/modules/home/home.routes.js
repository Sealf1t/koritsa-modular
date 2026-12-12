const router = require('express').Router();
const { MENU, FEATURED } = require('../../config/shop');
const { getPopularProducts } = require('../stats/stats.service');

router.get('/', async (req, res, next) => {
  try {
    const all = new Map(MENU.flatMap((c) => c.items.map((i) => [i[0], { item: i, icon: c.icon }])));
    const picked = [];
    // 1) самые покупаемые позиции из базы (только те, что ещё есть в меню)
    for (const p of await getPopularProducts(30)) {
      const x = all.get(p.name);
      if (x && picked.length < 3) picked.push({ ...x, sold: p.total });
    }
    // 2) если заказов ещё мало — добираем вручную выбранными позициями
    for (const name of FEATURED) {
      const x = all.get(name);
      if (x && picked.length < 3 && !picked.some((p) => p.item[0] === name)) picked.push({ ...x, sold: 0 });
    }
    res.render('home/index', { featured: picked });
  } catch (err) { next(err); }
});
module.exports = router;
