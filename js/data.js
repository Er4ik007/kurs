/* ============================================================
   Загрузка и разбор каталога из XML
   products.xml читается через fetch и разбирается DOMParser.
   Если сайт открыт без сервера (file://), используется
   резервная копия data/fallback-catalog.js (генерируется скриптом
   tools/sync-data.mjs).
   ============================================================ */

(function () {
  'use strict';

  const CURRENCY_SIGNS = { BYN: 'р.', RUB: '₽', USD: '$', EUR: '€' };
  const state = {
    products: [],
    categories: [],
    meta: { updated: '', currency: 'BYN' },
    source: '',
  };

  let loadPromise = null;

  /* ---------- Разбор XML ---------- */

  function text(node, selector, fallback) {
    const el = node.querySelector(selector);
    return el && el.textContent ? el.textContent.trim() : fallback;
  }

  function number(node, name, fallback) {
    const raw = node.getAttribute(name);
    if (raw === null || raw === '') return fallback;
    const value = Number(raw);
    if (Number.isNaN(value)) throw new Error('Атрибут "' + name + '" не является числом у товара ' + node.getAttribute('id'));
    return value;
  }

  function parseSpecs(productEl) {
    return Array.from(productEl.querySelectorAll('specs > spec')).map((spec) => ({
      group: spec.getAttribute('group') || 'Прочее',
      name: spec.getAttribute('name') || '',
      value: (spec.getAttribute('value') || spec.textContent || '').trim(),
    }));
  }

  function parseReviews(productEl) {
    return Array.from(productEl.querySelectorAll('reviews > review')).map((review) => ({
      author: review.getAttribute('author') || 'Покупатель',
      rating: Number(review.getAttribute('rating') || 5),
      date: review.getAttribute('date') || '',
      text: review.textContent.trim(),
    }));
  }

  function parseProduct(el) {
    const id = el.getAttribute('id');
    const imageEl = el.querySelector('images > image');
    return {
      id,
      category: el.getAttribute('category'),
      brand: el.getAttribute('brand'),
      badge: el.getAttribute('badge') || '',
      price: number(el, 'price', 0),
      oldPrice: number(el, 'oldPrice', null),
      rating: number(el, 'rating', 0),
      reviewsCount: number(el, 'reviews', 0),
      stock: el.getAttribute('stock') || 'in',
      isNew: el.getAttribute('isNew') === 'true',
      name: text(el, 'name', id),
      short: text(el, 'short', ''),
      description: text(el, 'description', ''),
      image: {
        src: imageEl ? imageEl.getAttribute('src') : '',
        alt: imageEl ? imageEl.getAttribute('alt') || text(el, 'name', '') : text(el, 'name', ''),
      },
      features: Array.from(el.querySelectorAll('features > feature')).map((f) => f.textContent.trim()),
      specs: parseSpecs(el),
      reviews: parseReviews(el),
    };
  }

  function parseDocument(doc) {
    if (doc.querySelector('parsererror')) {
      throw new Error('Не удалось разобрать XML: документ повреждён.');
    }

    const root = doc.documentElement;
    if (!root || root.nodeName !== 'catalog') {
      throw new Error('Неожиданный корневой элемент XML: ' + (root ? root.nodeName : 'нет'));
    }

    const categories = Array.from(root.querySelectorAll('categories > category')).map((el) => ({
      id: el.getAttribute('id'),
      title: el.getAttribute('title'),
      icon: el.getAttribute('icon') || 'speaker',
      description: text(el, 'description', ''),
    }));

    const products = Array.from(root.querySelectorAll('products > product')).map(parseProduct);

    if (!products.length) {
      throw new Error('В каталоге нет товаров.');
    }

    return {
      products,
      categories,
      meta: {
        updated: root.getAttribute('updated') || '',
        currency: root.getAttribute('currency') || 'BYN',
      },
    };
  }

  /* ---------- Источники данных ---------- */

  async function fetchXml() {
    const response = await fetch('data/products.xml', { cache: 'no-cache' });
    if (!response.ok) {
      throw new Error('HTTP ' + response.status);
    }
    const xmlText = await response.text();
    return new DOMParser().parseFromString(xmlText, 'application/xml');
  }

  function loadFallbackScript() {
    if (window.__VOLT_XML__) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'data/fallback-catalog.js';
      script.onload = resolve;
      script.onerror = () => reject(new Error('Резервная копия каталога не найдена.'));
      document.head.append(script);
    });
  }

  async function fallbackXml() {
    await loadFallbackScript();
    return new DOMParser().parseFromString(window.__VOLT_XML__, 'application/xml');
  }

  async function load() {
    if (loadPromise) return loadPromise;

    loadPromise = (async () => {
      let doc;
      let source;
      try {
        doc = await fetchXml();
        source = 'network';
      } catch (error) {
        doc = await fallbackXml();
        source = 'fallback';
      }

      const parsed = parseDocument(doc);
      state.products = parsed.products;
      state.categories = parsed.categories;
      state.meta = parsed.meta;
      state.source = source;

      /* Проверка ссылочной целостности данных */
      const categoryIds = new Set(state.categories.map((c) => c.id));
      state.products.forEach((product) => {
        if (!categoryIds.has(product.category)) {
          throw new Error('Товар ' + product.id + ' ссылается на неизвестную категорию');
        }
      });

      return state;
    })();

    return loadPromise;
  }

  /* ---------- Утилиты ---------- */

  const priceFormatter = new Intl.NumberFormat('ru-RU', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  function formatPrice(value) {
    const sign = CURRENCY_SIGNS[state.meta.currency] || state.meta.currency;
    return priceFormatter.format(value) + ' ' + sign;
  }

  function formatDate(iso) {
    if (!iso) return '';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso;
    return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
  }

  function plural(number, one, few, many) {
    const n = Math.abs(number) % 100;
    const n1 = n % 10;
    if (n > 10 && n < 20) return many;
    if (n1 > 1 && n1 < 5) return few;
    if (n1 === 1) return one;
    return many;
  }

  const starPath = 'M12 3.6l2.5 5.1 5.6.8-4 4 1 5.6-5.1-2.7-5.1 2.7 1-5.6-4-4 5.6-.8z';

  function stars(rating, count) {
    const filled = Math.round(Math.max(0, Math.min(5, rating)));
    let html = '<span class="rating__stars" aria-hidden="true">';
    for (let i = 0; i < 5; i += 1) {
      html +=
        '<svg class="' + (i < filled ? '' : 'is-empty') + '" viewBox="0 0 24 24" fill="currentColor"><path d="' +
        starPath + '"/></svg>';
    }
    html += '</span>';
    if (count !== undefined) {
      html += '<span>' + rating.toFixed(1) + ' · ' + count + '</span>';
    }
    return html;
  }

  function debounce(fn, delay) {
    let timer = 0;
    return function debounced() {
      const args = arguments;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => fn.apply(null, args), delay);
    };
  }

  function escapeHtml(value) {
    return String(value)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  function categoryTitle(id) {
    const category = state.categories.find((c) => c.id === id);
    return category ? category.title : id;
  }

  function getProduct(id) {
    return state.products.find((product) => product.id === id) || null;
  }

  function byCategory(categoryId) {
    return state.products.filter((product) => product.category === categoryId);
  }

  function brands() {
    return [...new Set(state.products.map((p) => p.brand))].sort((a, b) => a.localeCompare(b, 'ru'));
  }

  function priceRange() {
    const prices = state.products.map((p) => p.price);
    return { min: Math.min(...prices), max: Math.max(...prices) };
  }

  window.VOLT = window.VOLT || {};
  window.VOLT.data = {
    load,
    state,
    getProduct,
    byCategory,
    categoryTitle,
    brands,
    priceRange,
  };

  window.VOLT.utils = {
    formatPrice,
    formatDate,
    plural,
    stars,
    debounce,
    escapeHtml,
  };
})();
