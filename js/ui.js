/* ============================================================
   VOLT — общий интерфейс
   Шапка, мобильное меню, панель поиска, карточка товара,
   уведомления, модальные окна, появление секций, кнопка «наверх».
   ============================================================ */

(function () {
  'use strict';

  const VOLT = (window.VOLT = window.VOLT || {});
  const { escapeHtml, debounce } = VOLT.utils;

  function qs(selector, root = document) {
    return root.querySelector(selector);
  }

  function qsa(selector, root = document) {
    return Array.from(root.querySelectorAll(selector));
  }

  const BADGE_LABELS = { hit: 'Хит', new: 'Новинка', sale: 'Скидка' };

  function discountPercent(product) {
    if (!product.oldPrice || product.oldPrice <= product.price) return 0;
    return Math.round((1 - product.price / product.oldPrice) * 100);
  }

  function badgeHtml(product) {
    if (!product.badge) return '';
    const label = product.badge === 'sale' ? '−' + discountPercent(product) + ' %' : BADGE_LABELS[product.badge];
    return '<span class="badge badge--' + product.badge + '">' + label + '</span>';
  }

  function stockLabel(product) {
    if (product.stock === 'out') return 'Нет в наличии';
    if (product.stock === 'preorder') return 'Под заказ, 3–5 дней';
    return 'В наличии';
  }

  /* Ключевые характеристики для карточки в сетке */
  const KEY_SPECS = ['Диагональ', 'Разрешение', 'Автономность', 'Мощность', 'Bluetooth', 'Тип', 'Сенсор', 'Привод', 'Вес'];

  function keySpecs(product) {
    const values = [];
    KEY_SPECS.forEach((name) => {
      const spec = product.specs.find((item) => item.name === name);
      if (spec && values.length < 2 && !values.includes(spec.value)) values.push(spec.value);
    });
    return values.join(' · ');
  }

  /* ---------- Изображения товаров ---------- */

  function showImages() {
    const config = window.VOLT_CONFIG;
    return !config || config.showProductImages !== false;
  }

  /* Иконка категории — для заглушки вместо фото */
  function categoryIcon(product) {
    const category = VOLT.data.state.categories.find((item) => item.id === product.category);
    return category && category.icon ? category.icon : 'speaker';
  }

  function imageHtml(product) {
    if (!showImages()) {
      return (
        '<div class="p-card__ph" aria-hidden="true">' +
        '<svg><use href="#i-' + categoryIcon(product) + '"/></svg>' +
        '</div>'
      );
    }
    return (
      '<img class="p-card__img" src="' + product.image.src + '" alt="' + escapeHtml(product.image.alt) + '" ' +
      'loading="lazy" width="600" height="450">'
    );
  }

  function thumb(product) {
    if (!showImages()) {
      return '<span class="thumb-ph" aria-hidden="true"><svg><use href="#i-' + categoryIcon(product) + '"/></svg></span>';
    }
    return '<img src="' + product.image.src + '" alt="' + escapeHtml(product.image.alt) + '" loading="lazy">';
  }

  /* ---------- Карточка товара ---------- */

  function card(product) {
    const isFav = VOLT.cart ? VOLT.cart.isFavorite(product.id) : false;
    const out = product.stock === 'out';
    const old = product.oldPrice ? '<span class="price__old">' + VOLT.utils.formatPrice(product.oldPrice) + '</span>' : '';
    const stockClass = out ? ' p-card__stock--out' : product.stock === 'preorder' ? ' p-card__stock--preorder' : '';
    const specs = keySpecs(product);

    return (
      '<article class="p-card' + (out ? ' is-out' : '') + '" data-product-id="' + product.id + '">' +
      '<div class="p-card__media">' +
      (product.badge ? '<span class="p-card__badge">' + badgeHtml(product) + '</span>' : '') +
      '<button class="p-fav" type="button" data-fav="' + product.id + '" aria-pressed="' + isFav + '" ' +
      'aria-label="Добавить в избранное: ' + escapeHtml(product.name) + '">' +
      '<svg aria-hidden="true"><use href="#i-heart"/></svg></button>' +
      imageHtml(product) +
      '</div>' +
      '<div class="p-card__body">' +
      '<span class="p-card__brand">' + escapeHtml(product.brand) + '</span>' +
      '<h3 class="p-card__name"><a href="product.html?id=' + encodeURIComponent(product.id) + '">' +
      escapeHtml(product.name) + '</a></h3>' +
      (specs ? '<p class="p-card__specs">' + escapeHtml(specs) + '</p>' : '') +
      '<div class="p-card__meta">' +
      '<span class="rating" aria-label="Рейтинг ' + product.rating.toFixed(1) + ' из 5, отзывов: ' + product.reviewsCount + '">' +
      VOLT.utils.stars(product.rating, product.reviewsCount) + '</span>' +
      '</div>' +
      '<div class="p-card__foot">' +
      '<div class="price"><span class="price__value">' + VOLT.utils.formatPrice(product.price) + '</span>' + old + '</div>' +
      '</div>' +
      '<p class="p-card__stock' + stockClass + '">' + stockLabel(product) + '</p>' +
      '<button class="btn btn--primary btn--sm btn--block p-card__buy" type="button" data-add-to-cart="' + product.id + '" ' +
      (out ? 'disabled ' : '') + '>' + (out ? 'Нет в наличии' : 'В корзину') + '</button>' +
      '</div>' +
      '</article>'
    );
  }

  function renderProducts(container, products, options) {
    if (!container) return;
    container.innerHTML = products.map((product) => card(product, options)).join('');
  }

  /* ---------- Уведомления ---------- */

  function toast(title, text, type = 'success') {
    let stack = qs('.toast-stack');
    if (!stack) {
      stack = document.createElement('div');
      stack.className = 'toast-stack';
      stack.setAttribute('aria-live', 'polite');
      document.body.append(stack);
    }

    const icon = type === 'error' ? 'alert' : 'check';
    const node = document.createElement('div');
    node.className = 'toast' + (type === 'error' ? ' toast--error' : '');
    node.innerHTML =
      '<span class="toast__icon"><svg aria-hidden="true"><use href="#i-' + icon + '"/></svg></span>' +
      '<div><div class="toast__title">' + escapeHtml(title) + '</div>' +
      (text ? '<div class="toast__text">' + escapeHtml(text) + '</div>' : '') +
      '</div>';
    stack.append(node);

    window.requestAnimationFrame(() => node.classList.add('is-visible'));
    window.setTimeout(() => {
      node.classList.add('is-leaving');
      window.setTimeout(() => node.remove(), 260);
    }, 3600);
  }

  /* ---------- Модальные окна ---------- */

  function openModal(modal) {
    if (!modal) return;
    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('is-locked');
    const focusable = modal.querySelector('button, [href], input, select, textarea');
    if (focusable) window.setTimeout(() => focusable.focus(), 60);
  }

  function closeModal(modal) {
    if (!modal) return;
    modal.classList.remove('is-open');
    modal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('is-locked');
  }

  /* ---------- Шапка, меню, поиск ---------- */

  function initHeader() {
    const menu = qs('#mobile-menu');
    const toggle = qs('[data-menu-toggle]');

    function setMenu(open) {
      if (!menu || !toggle) return;
      menu.classList.toggle('is-open', open);
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
      const use = toggle.querySelector('use');
      if (use) use.setAttribute('href', open ? '#i-close' : '#i-menu');
      document.body.classList.toggle('is-locked', open);
    }

    if (toggle && menu) {
      toggle.addEventListener('click', () => setMenu(!menu.classList.contains('is-open')));
      menu.addEventListener('click', (event) => {
        if (event.target.closest('a') || event.target.closest('[data-menu-close]')) setMenu(false);
      });
    }

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && menu && menu.classList.contains('is-open')) setMenu(false);
    });

    /* Активный пункт меню */
    const page = window.location.pathname.split('/').pop() || 'index.html';
    const category = new URLSearchParams(window.location.search).get('category');

    qsa('.catalog-nav__link, .mobile-menu__link').forEach((link) => {
      const href = link.getAttribute('href');
      if (!href) return;
      const [file, query] = href.split('?');
      const linkCategory = query ? new URLSearchParams(query).get('category') : null;
      const samePage = file === page;
      const sameCategory = (linkCategory || null) === (category || null);
      if (samePage && sameCategory && (category || !query)) link.setAttribute('aria-current', 'page');
    });

    const year = qs('[data-year]');
    if (year) year.textContent = String(new Date().getFullYear());
  }

  function initSearch() {
    const panel = qs('#search-panel');
    if (!panel) return;

    const input = qs('[data-search-input]', panel);
    const results = qs('[data-search-results]', panel);
    const openers = qsa('[data-search-open]');
    const closers = qsa('[data-search-close]', panel);

    function open() {
      panel.classList.add('is-open');
      panel.setAttribute('aria-hidden', 'false');
      document.body.classList.add('is-locked');
      window.setTimeout(() => input.focus(), 80);
      renderResults(input.value.trim());
    }

    function close() {
      panel.classList.remove('is-open');
      panel.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('is-locked');
    }

    function renderResults(query) {
      if (!VOLT.data.state.products.length) return;

      const normalized = query.toLowerCase();
      let matches = VOLT.data.state.products;
      if (normalized) {
        matches = matches.filter((product) =>
          (product.name + ' ' + product.brand + ' ' + VOLT.data.categoryTitle(product.category))
            .toLowerCase()
            .includes(normalized),
        );
      } else {
        matches = matches.filter((product) => product.badge === 'hit').slice(0, 4);
      }

      if (!matches.length) {
        results.innerHTML = '<p class="search-empty">Ничего не найдено. Попробуйте «наушники» или «Sony».</p>';
        return;
      }

      results.innerHTML = matches
        .slice(0, 6)
        .map(
          (product) =>
            '<a class="search-result" href="product.html?id=' + encodeURIComponent(product.id) + '">' +
            '<span class="search-result__thumb">' + thumb(product) + '</span>' +
            '<span><span class="search-result__name">' + escapeHtml(product.name) + '</span><br>' +
            '<span class="search-result__meta">' + escapeHtml(product.brand) + '</span></span>' +
            '<span class="search-result__price">' + VOLT.utils.formatPrice(product.price) + '</span>' +
            '</a>',
        )
        .join('');
    }

    openers.forEach((button) => button.addEventListener('click', open));
    closers.forEach((button) => button.addEventListener('click', close));

    panel.addEventListener('click', (event) => {
      if (event.target === panel) close();
    });

    input.addEventListener(
      'input',
      debounce(() => renderResults(input.value.trim()), 120),
    );

    document.addEventListener('keydown', (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        panel.classList.contains('is-open') ? close() : open();
      }
      if (event.key === 'Escape' && panel.classList.contains('is-open')) close();
    });
  }

  /* ---------- Появление при прокрутке ---------- */

  function initReveal() {
    const items = qsa('.reveal');
    if (!items.length) return;

    if (!('IntersectionObserver' in window)) {
      items.forEach((item) => item.classList.add('is-visible'));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
    );

    items.forEach((item) => observer.observe(item));
  }

  /* ---------- Кнопка «наверх» и плавная прокрутка (jQuery) ---------- */

  function initToTop() {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'to-top';
    button.setAttribute('aria-label', 'Наверх');
    button.innerHTML = '<svg aria-hidden="true"><use href="#i-arrow-up"/></svg>';
    document.body.append(button);

    const $ = window.jQuery;

    /* Ветка с подключённой библиотекой jQuery: анимация прокрутки,
       постепенное появление кнопки и плавные переходы по якорям. */
    if ($) {
      const $button = $(button);

      $button.on('click', () => {
        $('html, body').animate({ scrollTop: 0 }, 400);
      });

      $(window).on('scroll', () => {
        $button.toggleClass('is-visible', $(window).scrollTop() > 700);
      });
      $button.toggleClass('is-visible', $(window).scrollTop() > 700);

      $(document).on('click', 'a[href^="#"]:not([href="#"])', function (event) {
        const target = $($(this).attr('href'));
        if (!target.length) return;
        event.preventDefault();
        $('html, body').animate({ scrollTop: target.offset().top - 90 }, 350);
      });

      return;
    }

    /* Ветка без библиотеки: тот же сценарий на нативном API. */
    button.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));

    const onScroll = () => button.classList.toggle('is-visible', window.scrollY > 700);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  /* ---------- Аккордеоны ---------- */

  function initAccordions() {
    qsa('.accordion__trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion__item');
        const isOpen = item.classList.toggle('is-open');
        trigger.setAttribute('aria-expanded', String(isOpen));
      });
    });
  }

  /* ---------- Модалки: общие обработчики ---------- */

  function initModals() {
    qsa('.modal').forEach((modal) => modal.setAttribute('aria-hidden', 'true'));

    document.addEventListener('click', (event) => {
      const opener = event.target.closest('[data-modal-open]');
      if (opener) {
        openModal(document.getElementById(opener.dataset.modalOpen));
      }
      const closer = event.target.closest('[data-modal-close]');
      if (closer) {
        closeModal(closer.closest('.modal'));
      }
      if (event.target.classList && event.target.classList.contains('modal')) {
        closeModal(event.target);
      }
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        qsa('.modal.is-open').forEach((modal) => closeModal(modal));
      }
    });
  }

  VOLT.ui = {
    qs,
    qsa,
    card,
    renderProducts,
    badgeHtml,
    stockLabel,
    discountPercent,
    showImages,
    categoryIcon,
    thumb,
    toast,
    openModal,
    closeModal,
    initHeader,
    initSearch,
    initReveal,
    initToTop,
    initAccordions,
    initModals,
  };
})();
