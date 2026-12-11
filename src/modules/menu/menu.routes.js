const router = require('express').Router();
const { MENU, ALT_MILK_PRICE } = require('../../config/shop');
router.get('/menu', (req, res) => res.render('menu/index', { categories: MENU, altMilkPrice: ALT_MILK_PRICE }));
module.exports = router;
