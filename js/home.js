/* ============================================================
   VOLT — главная страница
   Хиты недели и счётчики категорий из загруженного каталога.
   ============================================================ */

(function () {
  'use strict';

  const VOLT = (window.VOLT = window.VOLT || {});

  function init() {
    const featured = VOLT.ui.qs('[data-featured]');
    if (featured) {
      const products = [...VOLT.data.state.products];
      const hits = products.filter((product) => product.badge === 'hit');
      const rest = products
        .filter((product) => !hits.includes(product))
        .sort((a, b) => b.rating - a.rating || b.reviewsCount - a.reviewsCount);
      VOLT.ui.renderProducts(featured, hits.concat(rest).slice(0, 8));
    }

    VOLT.ui.qsa('[data-count]').forEach((node) => {
      const id = node.dataset.count;
      node.textContent = String(VOLT.data.state.products.filter((product) => product.category === id).length);
    });
  }

  VOLT.home = { init };
})();
