function rublesToKopecks(rubles) {
  if (!Number.isFinite(rubles) || rubles < 0) throw new Error('Invalid amount');
  return Math.round(rubles * 100);
}
function formatRubles(kopecks) {
  return new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB' })
    .format(kopecks / 100);
}
module.exports = { rublesToKopecks, formatRubles };
