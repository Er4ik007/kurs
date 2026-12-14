/* ============================================================
   VOLT — инициализация страницы
   Загружает каталог, затем запускает модули, присутствующие
   на текущей странице.
   ============================================================ */

(function () {
  'use strict';

  const VOLT = window.VOLT;

  function showLoadError(error) {
    console.error('[VOLT] Каталог не загружен:', error);
    if (VOLT.ui && VOLT.ui.toast) {
      VOLT.ui.toast('Каталог не загружен', 'Откройте сайт через веб-сервер или проверьте data/products.xml.', 'error');
    }
  }

  async function boot() {
    try {
      await VOLT.data.load();
    } catch (error) {
      showLoadError(error);
      return;
    }

    VOLT.ui.initHeader();
    VOLT.ui.initSearch();
    VOLT.ui.initModals();
    VOLT.ui.initReveal();
    VOLT.ui.initToTop();
    VOLT.ui.initAccordions();
    VOLT.cart.init();
    VOLT.catalog.init();
    VOLT.product.init();
    VOLT.home.init();
    VOLT.forms.init();

    document.documentElement.classList.add('is-ready');
    console.info('[VOLT] Каталог загружен, источник:', VOLT.data.state.source);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
