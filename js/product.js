/* ============================================================
   VOLT — страница товара
   Галерея (режимы просмотра), вкладки, характеристики,
   отзывы, похожие товары.
   ============================================================ */

(function () {
  'use strict';

  const VOLT = (window.VOLT = window.VOLT || {});
  const { qs, qsa } = VOLT.ui;
  const { escapeHtml, formatPrice, formatDate, stars, plural } = VOLT.utils;

  const VIEWS = [
    { id: 'main', label: 'Общий вид', transform: '' },
    { id: 'detail', label: 'Динамик крупно', transform: 'scale(1.75) translate(-6%, -8%)' },
    { id: 'side', label: 'Профиль', transform: 'scale(1.28) translate(9%, 5%)' },
  ];

  function init() {
    const root = qs('[data-product]');
    if (!root) return;

    const id = new URLSearchParams(window.location.search).get('id');
    const product = id ? VOLT.data.getProduct(id) : null;

    if (!product) {
      showMissing();
      return;
    }

    fill(product);
    initGallery(product);
    initTabs();
    initQty(product);
  }

  function showMissing() {
    const content = qs('[data-product-content]');
    const missing = qs('[data-product-missing]');
    if (content) content.hidden = true;
    if (missing) missing.hidden = false;
    const crumb = qs('[data-crumb-current]');
    if (crumb) crumb.textContent = 'Товар не найден';
  }

  function fill(product) {
    document.title = product.name + ' — купить в VOLT';

    const meta = document.querySelector('meta[name="description"]');
    if (meta) {
      meta.content = product.brand + ' ' + product.name + ': ' + product.short + ' Цена ' + formatPrice(product.price) + '.';
    }

    const setText = (selector, value) => {
      const node = qs(selector);
      if (node) node.textContent = value;
    };

    setText('[data-p-brand]', product.brand);
    setText('[data-p-brand-meta]', product.brand);
    setText('[data-p-title]', product.name);
    setText('[data-p-short]', product.short);
    setText('[data-p-price]', formatPrice(product.price));
    setText('[data-p-category]', VOLT.data.categoryTitle(product.category));
    setText('[data-p-sku]', 'VLT-' + product.id.toUpperCase());
    setText('[data-crumb-current]', product.name);
    setText('[data-crumb-category]', VOLT.data.categoryTitle(product.category));

    const crumbCategory = qs('[data-crumb-category]');
    if (crumbCategory) crumbCategory.setAttribute('href', 'catalog.html?category=' + product.category);

    const old = qs('[data-p-old]');
    if (old) {
      old.hidden = !product.oldPrice;
      if (product.oldPrice) old.textContent = formatPrice(product.oldPrice);
    }

    const save = qs('[data-p-save]');
    if (save) {
      save.hidden = !product.oldPrice;
      if (product.oldPrice) {
        const percent = Math.round((1 - product.price / product.oldPrice) * 100);
        save.textContent = '−' + percent + '%';
      }
    }

    const badge = qs('[data-p-badge]');
    if (badge) {
      badge.hidden = !product.badge;
      if (product.badge) badge.innerHTML = VOLT.ui.badgeHtml(product);
    }

    const rating = qs('[data-p-rating]');
    if (rating) {
      rating.innerHTML = stars(product.rating) + '<span>' + product.rating.toFixed(1) + ' · ' +
        product.reviewsCount + ' ' + plural(product.reviewsCount, 'отзыв', 'отзыва', 'отзывов') + '</span>';
    }

    const stock = qs('[data-p-stock]');
    if (stock) {
      stock.classList.toggle('stock--out', product.stock === 'out');
      stock.innerHTML = '<span class="stock__dot"></span>' + VOLT.ui.stockLabel(product);
    }

    const galleryHolder = qs('[data-gallery-ph]');
    if (galleryHolder) {
      if (VOLT.ui.showImages()) {
        galleryHolder.outerHTML =
          '<img data-gallery-main src="' + product.image.src + '" alt="' + escapeHtml(product.image.alt) + '" ' +
          'width="800" height="600">';
      } else {
        galleryHolder.innerHTML = '<svg><use href="#i-' + VOLT.ui.categoryIcon(product) + '"/></svg>';
      }
    }

    const features = qs('[data-p-features]');
    if (features) {
      features.innerHTML = product.features.map((feature) => '<li>' + escapeHtml(feature) + '</li>').join('');
    }

    const description = qs('[data-p-description]');
    if (description) {
      description.innerHTML = product.description
        .split(/\n{2,}/)
        .map((paragraph) => '<p>' + escapeHtml(paragraph) + '</p>')
        .join('');
    }

    renderSpecs(product);
    renderReviews(product);
    renderRelated(product);

    const favButton = qs('[data-product-fav]');
    if (favButton) {
      favButton.dataset.fav = product.id;
      favButton.setAttribute('aria-pressed', String(VOLT.cart ? VOLT.cart.isFavorite(product.id) : false));
    }

    const buyButton = qs('[data-product-buy]');
    if (buyButton && product.stock === 'out') {
      buyButton.disabled = true;
      buyButton.textContent = 'Нет в наличии';
    }
  }

  function renderSpecs(product) {
    const container = qs('[data-p-specs]');
    if (!container) return;

    const groups = new Map();
    product.specs.forEach((spec) => {
      if (!groups.has(spec.group)) groups.set(spec.group, []);
      groups.get(spec.group).push(spec);
    });

    container.innerHTML = [...groups.entries()]
      .map(
        ([group, specs]) =>
          '<div class="specs__group"><p class="specs__group-title">' + escapeHtml(group) + '</p><dl>' +
          specs
            .map(
              (spec) =>
                '<div class="specs__row"><dt>' + escapeHtml(spec.name) + '</dt><dd>' +
                escapeHtml(spec.value) + '</dd></div>',
            )
            .join('') +
          '</dl></div>',
      )
      .join('');
  }

  function renderReviews(product) {
    const list = qs('[data-p-reviews]');
    const counter = qs('[data-p-reviews-count]');
    if (counter) counter.textContent = String(product.reviewsCount);

    if (!list) return;

    if (!product.reviews.length) {
      list.innerHTML = '<p class="text-muted">Пока нет отзывов на этот товар. Станьте первым.</p>';
      return;
    }

    list.innerHTML = product.reviews
      .map(
        (review) =>
          '<article class="review-item">' +
          '<div class="review-item__head">' +
          '<div class="review-item__author">' + escapeHtml(review.author) + '</div>' +
          '<div class="review" aria-label="Оценка ' + review.rating + ' из 5">' + stars(review.rating) + '</div>' +
          '</div>' +
          '<p class="review-item__text">' + escapeHtml(review.text) + '</p>' +
          '<p class="mono" style="margin-top:10px">' + formatDate(review.date) + '</p>' +
          '</article>',
      )
      .join('');
  }

  function renderRelated(product) {
    const grid = qs('[data-related]');
    if (!grid) return;

    const related = VOLT.data
      .byCategory(product.category)
      .filter((item) => item.id !== product.id)
      .slice(0, 4);

    grid.innerHTML = related.map((item) => VOLT.ui.card(item)).join('');
  }

  function initGallery(product) {
    const main = qs('[data-gallery-main]');
    const thumbs = qs('[data-gallery-thumbs]');
    if (!thumbs) return;

    /* Без изображений ракурсы не нужны */
    if (!main || !VOLT.ui.showImages()) {
      thumbs.hidden = true;
      return;
    }

    thumbs.innerHTML = VIEWS.map(
      (view, index) =>
        '<button class="chip' + (index === 0 ? ' is-active' : '') + '" type="button" ' +
        'data-view="' + view.id + '" aria-pressed="' + (index === 0) + '">' +
        view.label + '</button>',
    ).join('');

    thumbs.addEventListener('click', (event) => {
      const button = event.target.closest('[data-view]');
      if (!button) return;
      const view = VIEWS.find((item) => item.id === button.dataset.view);
      qsa('[data-view]', thumbs).forEach((chip) => {
        const active = chip === button;
        chip.classList.toggle('is-active', active);
        chip.setAttribute('aria-pressed', String(active));
      });
      main.style.transform = view ? view.transform : '';
    });
  }

  function initTabs() {
    const tabs = qsa('[data-tab]');
    if (!tabs.length) return;

    tabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        tabs.forEach((item) => {
          const selected = item === tab;
          item.setAttribute('aria-selected', String(selected));
          item.tabIndex = selected ? 0 : -1;
          const panel = document.getElementById(item.getAttribute('aria-controls'));
          if (panel) panel.hidden = !selected;
        });
      });

      tab.addEventListener('keydown', (event) => {
        if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
        event.preventDefault();
        const index = tabs.indexOf(tab);
        const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length : (index - 1 + tabs.length) % tabs.length;
        tabs[next].focus();
        tabs[next].click();
      });
    });
  }

  function initQty(product) {
    const qty = qs('[data-product-qty]');
    if (!qty) return;

    const input = qty.querySelector('input');

    qty.addEventListener('click', (event) => {
      if (event.target.closest('[data-qty-inc]')) input.value = Math.min(99, Number(input.value) + 1);
      if (event.target.closest('[data-qty-dec]')) input.value = Math.max(1, Number(input.value) - 1);
    });

    input.addEventListener('change', () => {
      input.value = String(Math.min(99, Math.max(1, Number(input.value) || 1)));
    });

    const buy = qs('[data-product-buy]');
    if (buy && product.stock !== 'out') {
      buy.addEventListener('click', () => {
        VOLT.cart.add(product.id, Number(input.value) || 1);
      });
    }
  }

  VOLT.product = { init };
})();
