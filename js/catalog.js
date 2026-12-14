/* ============================================================
   VOLT — страница каталога
   Фильтры, поиск, сортировка, «показать ещё» и синхронизация
   состояния с адресной строкой.
   ============================================================ */

(function () {
  'use strict';

  const VOLT = (window.VOLT = window.VOLT || {});
  const { qs, qsa } = VOLT.ui;
  const { formatPrice, debounce, plural, escapeHtml } = VOLT.utils;

  const PAGE_SIZE = 8;

  const state = {
    categories: new Set(),
    brands: new Set(),
    min: 0,
    max: 0,
    stockOnly: false,
    sort: 'popular',
    query: '',
    visible: PAGE_SIZE,
  };

  const bounds = { min: 0, max: 0 };

  function init() {
    if (!qs('[data-catalog-grid]')) return;

    bounds.min = VOLT.data.priceRange().min;
    bounds.max = VOLT.data.priceRange().max;
    state.min = bounds.min;
    state.max = bounds.max;

    buildFilters();
    readUrl();
    bindEvents();
    syncControls();
    render();
  }

  /* ---------- Построение фильтров ---------- */

  function countBy(predicate) {
    return VOLT.data.state.products.filter(predicate).length;
  }

  function buildFilters() {
    const categoriesNode = qs('[data-filter-categories]');
    if (categoriesNode) {
      categoriesNode.innerHTML = VOLT.data.state.categories
        .map(
          (category) =>
            '<label class="checkbox"><input type="checkbox" value="' + category.id + '" data-filter-category>' +
            '<span class="checkbox__box"><svg aria-hidden="true"><use href="#i-check"/></svg></span>' +
            '<span>' + escapeHtml(category.title) +
            ' <span class="text-muted">(' + countBy((p) => p.category === category.id) + ')</span></span></label>',
        )
        .join('');
    }

    const brandsNode = qs('[data-filter-brands]');
    if (brandsNode) {
      brandsNode.innerHTML = VOLT.data
        .brands()
        .map(
          (brand) =>
            '<label class="checkbox"><input type="checkbox" value="' + escapeHtml(brand) + '" data-filter-brand>' +
            '<span class="checkbox__box"><svg aria-hidden="true"><use href="#i-check"/></svg></span>' +
            '<span>' + escapeHtml(brand) +
            ' <span class="text-muted">(' + countBy((p) => p.brand === brand) + ')</span></span></label>',
        )
        .join('');
    }

    qsa('[data-price-min], [data-price-max], [data-price-min-input], [data-price-max-input]').forEach((node) => {
      node.min = bounds.min;
      node.max = bounds.max;
    });

    const minRange = qs('[data-price-min]');
    const maxRange = qs('[data-price-max]');
    if (minRange) minRange.value = bounds.min;
    if (maxRange) maxRange.value = bounds.max;
  }

  /* ---------- Адресная строка ---------- */

  function readUrl() {
    const params = new URLSearchParams(window.location.search);

    const categories = params.get('category');
    if (categories) categories.split(',').filter(Boolean).forEach((id) => state.categories.add(id));

    const brands = params.get('brand');
    if (brands) brands.split(',').filter(Boolean).forEach((brand) => state.brands.add(brand));

    if (params.has('min')) state.min = Math.max(bounds.min, Number(params.get('min')) || bounds.min);
    if (params.has('max')) state.max = Math.min(bounds.max, Number(params.get('max')) || bounds.max);

    state.stockOnly = params.get('stock') === 'in';
    state.sort = params.get('sort') || 'popular';
    state.query = params.get('q') || '';

    const searchInput = qs('[data-catalog-search]');
    if (searchInput && state.query) searchInput.value = state.query;
  }

  function writeUrl() {
    const params = new URLSearchParams();
    if (state.categories.size) params.set('category', [...state.categories].join(','));
    if (state.brands.size) params.set('brand', [...state.brands].join(','));
    if (state.min > bounds.min) params.set('min', String(state.min));
    if (state.max < bounds.max) params.set('max', String(state.max));
    if (state.stockOnly) params.set('stock', 'in');
    if (state.sort !== 'popular') params.set('sort', state.sort);
    if (state.query) params.set('q', state.query);

    const query = params.toString();
    const url = window.location.pathname + (query ? '?' + query : '');
    window.history.replaceState(null, '', url);
  }

  /* ---------- События ---------- */

  function bindEvents() {
    const filters = qs('[data-catalog-filters]');
    if (filters) {
      filters.addEventListener('change', (event) => {
        const target = event.target;
        if (target.matches('[data-filter-category]')) {
          target.checked ? state.categories.add(target.value) : state.categories.delete(target.value);
        }
        if (target.matches('[data-filter-brand]')) {
          target.checked ? state.brands.add(target.value) : state.brands.delete(target.value);
        }
        if (target.matches('[data-filter-stock]')) {
          state.stockOnly = target.checked;
        }
        state.visible = PAGE_SIZE;
        apply();
      });
    }

    const minRange = qs('[data-price-min]');
    const maxRange = qs('[data-price-max]');
    const minInput = qs('[data-price-min-input]');
    const maxInput = qs('[data-price-max-input]');

    function setPrice(from, to, applyNow) {
      const min = Math.max(bounds.min, Math.min(Number(from), bounds.max));
      const max = Math.min(bounds.max, Math.max(Number(to), bounds.min));
      state.min = Math.min(min, max);
      state.max = Math.max(min, max);
      if (minRange) minRange.value = state.min;
      if (maxRange) maxRange.value = state.max;
      if (minInput) minInput.value = state.min;
      if (maxInput) maxInput.value = state.max;
      updatePriceFill();
      if (applyNow) apply();
    }

    if (minRange) {
      minRange.addEventListener('input', () => setPrice(minRange.value, state.max, false));
      minRange.addEventListener('change', () => apply());
    }
    if (maxRange) {
      maxRange.addEventListener('input', () => setPrice(state.min, maxRange.value, false));
      maxRange.addEventListener('change', () => apply());
    }
    [minInput, maxInput].forEach((input) => {
      if (!input) return;
      input.addEventListener('change', () => setPrice(minInput.value, maxInput.value, true));
    });

    const searchInput = qs('[data-catalog-search]');
    if (searchInput) {
      searchInput.addEventListener(
        'input',
        debounce(() => {
          state.query = searchInput.value.trim();
          state.visible = PAGE_SIZE;
          apply();
        }, 220),
      );
    }

    const sort = qs('[data-sort]');
    if (sort) {
      sort.addEventListener('change', () => {
        state.sort = sort.value;
        apply();
      });
    }

    qsa('[data-filter-reset]').forEach((button) => {
      button.addEventListener('click', reset);
    });

    const toggle = qs('[data-filters-toggle]');
    if (toggle) {
      toggle.addEventListener('click', () => {
        const filtersNode = qs('[data-catalog-filters]');
        const isOpen = filtersNode.classList.toggle('is-open');
        toggle.setAttribute('aria-expanded', String(isOpen));
      });
    }

    const activeFilters = qs('[data-active-filters]');
    if (activeFilters) {
      activeFilters.addEventListener('click', (event) => {
        const chip = event.target.closest('[data-chip]');
        if (!chip) return;
        const [kind, value] = chip.dataset.chip.split(':');
        if (kind === 'category') state.categories.delete(value);
        if (kind === 'brand') state.brands.delete(value);
        if (kind === 'query') {
          state.query = '';
          if (searchInput) searchInput.value = '';
        }
        if (kind === 'stock') {
          state.stockOnly = false;
          const stock = qs('[data-filter-stock]');
          if (stock) stock.checked = false;
        }
        if (kind === 'price') {
          state.min = bounds.min;
          state.max = bounds.max;
          setPrice(bounds.min, bounds.max, false);
        }
        state.visible = PAGE_SIZE;
        syncControls();
        apply();
      });
    }

    const loadMore = qs('[data-load-more]');
    if (loadMore) {
      loadMore.addEventListener('click', () => {
        state.visible += PAGE_SIZE;
        render();
      });
    }
  }

  function syncControls() {
    qsa('[data-filter-category]').forEach((input) => {
      input.checked = state.categories.has(input.value);
    });
    qsa('[data-filter-brand]').forEach((input) => {
      input.checked = state.brands.has(input.value);
    });
    const stock = qs('[data-filter-stock]');
    if (stock) stock.checked = state.stockOnly;

    const minRange = qs('[data-price-min]');
    const maxRange = qs('[data-price-max]');
    const minInput = qs('[data-price-min-input]');
    const maxInput = qs('[data-price-max-input]');
    if (minRange) minRange.value = state.min;
    if (maxRange) maxRange.value = state.max;
    if (minInput) minInput.value = state.min;
    if (maxInput) maxInput.value = state.max;

    const sort = qs('[data-sort]');
    if (sort) sort.value = state.sort;

    updatePriceFill();
  }

  function updatePriceFill() {
    const fill = qs('[data-price-fill]');
    if (!fill) return;
    const span = bounds.max - bounds.min || 1;
    const left = ((state.min - bounds.min) / span) * 100;
    const right = 100 - ((state.max - bounds.min) / span) * 100;
    fill.style.left = left + '%';
    fill.style.right = right + '%';
  }

  function reset() {
    state.categories.clear();
    state.brands.clear();
    state.stockOnly = false;
    state.query = '';
    state.sort = 'popular';
    state.min = bounds.min;
    state.max = bounds.max;
    state.visible = PAGE_SIZE;

    const searchInput = qs('[data-catalog-search]');
    if (searchInput) searchInput.value = '';
    const sort = qs('[data-sort]');
    if (sort) sort.value = 'popular';

    syncControls();
    apply();
  }

  /* ---------- Фильтрация и отрисовка ---------- */

  function filteredProducts() {
    const query = state.query.toLowerCase();
    const byPopularity = (a, b) => b.reviewsCount - a.reviewsCount;

    const list = VOLT.data.state.products.filter((product) => {
      if (state.categories.size && !state.categories.has(product.category)) return false;
      if (state.brands.size && !state.brands.has(product.brand)) return false;
      if (product.price < state.min || product.price > state.max) return false;
      if (state.stockOnly && product.stock === 'out') return false;
      if (query) {
        const haystack = (product.name + ' ' + product.brand + ' ' + product.short + ' ' +
          VOLT.data.categoryTitle(product.category)).toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });

    const sorters = {
      popular: byPopularity,
      'price-asc': (a, b) => a.price - b.price,
      'price-desc': (a, b) => b.price - a.price,
      rating: (a, b) => b.rating - a.rating || byPopularity(a, b),
      new: (a, b) => Number(b.isNew) - Number(a.isNew) || b.reviewsCount - a.reviewsCount,
    };

    return list.sort(sorters[state.sort] || byPopularity);
  }

  function chipsHtml(products) {
    const chips = [];

    state.categories.forEach((id) => {
      chips.push({ kind: 'category', value: id, label: VOLT.data.categoryTitle(id) });
    });
    state.brands.forEach((brand) => chips.push({ kind: 'brand', value: brand, label: brand }));
    if (state.min > bounds.min || state.max < bounds.max) {
      chips.push({ kind: 'price', value: 'range', label: formatPrice(state.min) + ' – ' + formatPrice(state.max) });
    }
    if (state.stockOnly) chips.push({ kind: 'stock', value: 'in', label: 'В наличии' });
    if (state.query) chips.push({ kind: 'query', value: state.query, label: '«' + state.query + '»' });

    return chips
      .map(
        (chip) =>
          '<button class="chip is-active" type="button" data-chip="' + chip.kind + ':' + escapeHtml(chip.value) + '">' +
          escapeHtml(chip.label) +
          '<span class="chip__close" aria-hidden="true"><svg><use href="#i-close"/></svg></span></button>',
      )
      .join('');
  }

  function render() {
    const grid = qs('[data-catalog-grid]');
    if (!grid) return;

    const products = filteredProducts();
    const visible = products.slice(0, state.visible);

    grid.innerHTML = visible.map((product) => VOLT.ui.card(product)).join('');

    const empty = qs('[data-catalog-empty]');
    if (empty) empty.hidden = products.length > 0;

    const countNode = qs('[data-catalog-count]');
    if (countNode) {
      countNode.innerHTML = products.length
        ? 'Найдено <b>' + products.length + '</b> ' + plural(products.length, 'товар', 'товара', 'товаров')
        : 'Ничего не найдено';
    }

    const activeFilters = qs('[data-active-filters]');
    if (activeFilters) activeFilters.innerHTML = chipsHtml(products);

    const loadMore = qs('[data-load-more]');
    if (loadMore) {
      const left = products.length - visible.length;
      loadMore.hidden = left <= 0;
      loadMore.querySelector('span').textContent =
        'Показать ещё ' + Math.min(PAGE_SIZE, left) + ' из ' + left;
    }

    updatePriceFill();
  }

  function apply() {
    writeUrl();
    render();
  }

  VOLT.catalog = { init };
})();
