/* ============================================================
   VOLT — корзина, избранное, промокоды и оформление заказа
   Данные хранятся в localStorage, заказ эмулируется на клиенте.
   ============================================================ */

(function () {
  'use strict';

  const VOLT = (window.VOLT = window.VOLT || {});
  const { formatPrice, plural } = VOLT.utils;

  const KEYS = {
    cart: 'volt:cart',
    favorites: 'volt:favorites',
    promo: 'volt:promo',
  };

  const FREE_SHIPPING_FROM = 250; // BYN, доставка бесплатно
  const DELIVERY_PRICE = 12;

  const PROMOCODES = {
    AV10: { type: 'percent', value: 10, title: '−10 % на заказ' },
    VOLT5: { type: 'percent', value: 5, title: '−5 % на заказ' },
    FREESHIP: { type: 'shipping', value: 0, title: 'Бесплатная доставка' },
  };

  const state = {
    cart: [],
    favorites: [],
    promo: null,
  };

  let ready = false;

  /* ---------- Хранилище ---------- */

  function read(key, fallback) {
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (error) {
      return fallback;
    }
  }

  function write(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
      /* приватный режим — просто живём без сохранения */
    }
  }

  function sanitizeCart(raw) {
    if (!Array.isArray(raw)) return [];
    const merged = new Map();
    raw.forEach((item) => {
      if (!item || !VOLT.data.getProduct(item.id)) return;
      const qty = Math.min(99, Math.max(1, Number(item.qty) || 1));
      merged.set(item.id, (merged.get(item.id) || 0) + qty);
    });
    return [...merged.entries()].map(([id, qty]) => ({ id, qty: Math.min(99, qty) }));
  }

  function save() {
    write(KEYS.cart, state.cart);
    write(KEYS.favorites, state.favorites);
    write(KEYS.promo, state.promo);
  }

  /* ---------- Расчёты ---------- */

  function detailed() {
    return state.cart
      .map((item) => {
        const product = VOLT.data.getProduct(item.id);
        if (!product) return null;
        return { product, qty: item.qty, sum: product.price * item.qty };
      })
      .filter(Boolean);
  }

  function count() {
    return state.cart.reduce((total, item) => total + item.qty, 0);
  }

  function subtotal() {
    return detailed().reduce((total, item) => total + item.sum, 0);
  }

  function discount() {
    if (!state.promo || state.promo.type !== 'percent') return 0;
    return Math.round((subtotal() * state.promo.value) / 100);
  }

  function deliveryPrice() {
    if (!state.cart.length) return 0;
    if (state.promo && state.promo.type === 'shipping') return 0;
    if (subtotal() - discount() >= FREE_SHIPPING_FROM) return 0;

    const method = document.querySelector('input[name="delivery"]:checked');
    const value = method ? method.value : 'courier';
    if (value === 'pickup') return 0;
    if (value === 'post') return 8;
    return DELIVERY_PRICE;
  }

  function total() {
    return Math.max(0, subtotal() - discount() + deliveryPrice());
  }

  /* ---------- Действия ---------- */

  function add(id, qty = 1) {
    const product = VOLT.data.getProduct(id);
    if (!product || product.stock === 'out') {
      VOLT.ui.toast('Нет в наличии', 'Этот товар временно недоступен для заказа.', 'error');
      return;
    }
    const existing = state.cart.find((item) => item.id === id);
    if (existing) {
      existing.qty = Math.min(99, existing.qty + qty);
    } else {
      state.cart.push({ id, qty: Math.min(99, Math.max(1, qty)) });
    }
    save();
    refreshBadges();
    VOLT.ui.toast('Товар добавлен', product.name + ' — ' + formatPrice(product.price));
  }

  function setQty(id, qty) {
    const item = state.cart.find((entry) => entry.id === id);
    if (!item) return;
    if (qty <= 0) {
      remove(id);
      return;
    }
    item.qty = Math.min(99, qty);
    save();
    refreshBadges();
    renderCart();
  }

  function remove(id) {
    state.cart = state.cart.filter((item) => item.id !== id);
    save();
    refreshBadges();
    renderCart();
  }

  function clear() {
    state.cart = [];
    state.promo = null;
    save();
    refreshBadges();
    renderCart();
  }

  function isFavorite(id) {
    return state.favorites.includes(id);
  }

  function toggleFavorite(id) {
    const product = VOLT.data.getProduct(id);
    if (!product) return;
    if (isFavorite(id)) {
      state.favorites = state.favorites.filter((favoriteId) => favoriteId !== id);
      VOLT.ui.toast('Удалено из избранного', product.name);
    } else {
      state.favorites.push(id);
      VOLT.ui.toast('Добавлено в избранное', product.name);
    }
    save();
    refreshBadges();
    renderFavorites();
  }

  /* ---------- Счётчики в шапке ---------- */

  function refreshBadges() {
    const cartCount = count();
    const favCount = state.favorites.length;

    VOLT.ui.qsa('[data-cart-count]').forEach((node) => {
      node.textContent = String(cartCount);
      node.hidden = cartCount === 0;
    });

    VOLT.ui.qsa('[data-cart-total]').forEach((node) => {
      node.textContent = cartCount ? formatPrice(subtotal()) : '';
      node.hidden = cartCount === 0;
    });

    VOLT.ui.qsa('[data-fav-count]').forEach((node) => {
      node.textContent = String(favCount);
      node.hidden = favCount === 0;
    });
  }

  /* ---------- Страница корзины ---------- */

  function cartRow(item) {
    const { product, qty, sum } = item;
    return (
      '<article class="cart-item" data-cart-item="' + product.id + '">' +
      '<div class="cart-item__media">' + VOLT.ui.thumb(product) + '</div>' +
      '<div class="cart-item__info">' +
      '<div class="cart-item__brand">' + VOLT.utils.escapeHtml(product.brand) + '</div>' +
      '<div class="cart-item__name"><a href="product.html?id=' + encodeURIComponent(product.id) + '">' +
      VOLT.utils.escapeHtml(product.name) + '</a></div>' +
      '<div class="cart-item__meta">' + VOLT.ui.stockLabel(product) + '</div>' +
      '</div>' +
      '<div class="cart-item__qty"><div class="qty qty--sm">' +
      '<button class="qty__btn" type="button" data-qty-dec aria-label="Уменьшить количество">' +
      '<svg aria-hidden="true"><use href="#i-minus"/></svg></button>' +
      '<input class="qty__input" type="number" inputmode="numeric" min="1" max="99" value="' + qty +
      '" data-qty-input aria-label="Количество: ' + VOLT.utils.escapeHtml(product.name) + '">' +
      '<button class="qty__btn" type="button" data-qty-inc aria-label="Увеличить количество">' +
      '<svg aria-hidden="true"><use href="#i-plus"/></svg></button>' +
      '</div></div>' +
      '<div class="cart-item__price">' + formatPrice(sum) + '<small>' + formatPrice(product.price) + ' × ' + qty + '</small></div>' +
      '<button class="icon-btn cart-item__remove" type="button" data-qty-remove aria-label="Удалить из корзины">' +
      '<svg aria-hidden="true"><use href="#i-trash"/></svg></button>' +
      '</article>'
    );
  }

  function renderSummary() {
    const sumSubtotal = VOLT.ui.qs('[data-sum-subtotal]');
    const sumDiscount = VOLT.ui.qs('[data-sum-discount]');
    const sumDelivery = VOLT.ui.qs('[data-sum-delivery]');
    const sumTotal = VOLT.ui.qs('[data-sum-total]');
    const discountRow = VOLT.ui.qs('[data-discount-row]');
    const freeNote = VOLT.ui.qs('[data-free-note]');
    const countNote = VOLT.ui.qs('[data-summary-count]');

    if (sumSubtotal) sumSubtotal.textContent = formatPrice(subtotal());
    if (sumDiscount) sumDiscount.textContent = '−' + formatPrice(discount());
    if (sumDelivery) sumDelivery.textContent = deliveryPrice() ? formatPrice(deliveryPrice()) : 'Бесплатно';
    if (sumTotal) sumTotal.textContent = formatPrice(total());
    if (discountRow) discountRow.hidden = discount() === 0;
    if (countNote) {
      countNote.textContent = count() + ' ' + plural(count(), 'товар', 'товара', 'товаров');
    }
    if (freeNote) {
      const left = FREE_SHIPPING_FROM - (subtotal() - discount());
      freeNote.textContent = left > 0
        ? 'До бесплатной доставки: ' + formatPrice(left)
        : 'Доставка бесплатная';
    }
  }

  function renderCart() {
    const list = VOLT.ui.qs('[data-cart-list]');
    if (!list) return;

    const items = detailed();
    const body = VOLT.ui.qs('[data-cart-body]');
    const empty = VOLT.ui.qs('[data-cart-empty]');
    const summary = VOLT.ui.qs('[data-cart-summary]');

    if (body) body.hidden = items.length === 0;
    if (summary) summary.hidden = items.length === 0;
    if (empty) empty.hidden = items.length > 0;

    list.innerHTML = items.map(cartRow).join('');
    renderSummary();
    updatePromoHint();
  }

  function updatePromoHint() {
    const hint = VOLT.ui.qs('[data-promo-hint]');
    if (!hint) return;
    hint.classList.remove('is-error', 'is-ok');
    if (state.promo) {
      hint.textContent = 'Промокод применён: ' + state.promo.title;
      hint.classList.add('is-ok');
    } else {
      hint.textContent = 'Демо-промокоды: AV10, VOLT5, FREESHIP';
    }
  }

  function initCartPage() {
    const list = VOLT.ui.qs('[data-cart-list]');
    if (!list) return;

    list.addEventListener('click', (event) => {
      const row = event.target.closest('[data-cart-item]');
      if (!row) return;
      const id = row.dataset.cartItem;
      const item = state.cart.find((entry) => entry.id === id);
      if (!item) return;

      if (event.target.closest('[data-qty-inc]')) setQty(id, item.qty + 1);
      if (event.target.closest('[data-qty-dec]')) setQty(id, item.qty - 1);
      if (event.target.closest('[data-qty-remove]')) {
        remove(id);
        VOLT.ui.toast('Товар удалён', VOLT.data.getProduct(id).name);
      }
    });

    list.addEventListener('change', (event) => {
      const input = event.target.closest('[data-qty-input]');
      if (!input) return;
      const row = input.closest('[data-cart-item]');
      setQty(row.dataset.cartItem, Number(input.value) || 1);
    });

    const clearButton = VOLT.ui.qs('[data-cart-clear]');
    if (clearButton) {
      clearButton.addEventListener('click', () => {
        if (!state.cart.length) return;
        clear();
        VOLT.ui.toast('Корзина очищена', 'Все товары удалены из заказа.');
      });
    }

    const promoForm = VOLT.ui.qs('[data-promo-form]');
    if (promoForm) {
      promoForm.addEventListener('submit', (event) => {
        event.preventDefault();
        const input = VOLT.ui.qs('[data-promo-input]');
        const hint = VOLT.ui.qs('[data-promo-hint]');
        const code = input.value.trim().toUpperCase();

        hint.classList.remove('is-error', 'is-ok');
        if (!code) {
          hint.textContent = 'Введите промокод.';
          hint.classList.add('is-error');
          return;
        }
        if (!PROMOCODES[code]) {
          hint.textContent = 'Промокод «' + code + '» не найден.';
          hint.classList.add('is-error');
          return;
        }
        state.promo = { code, ...PROMOCODES[code] };
        save();
        input.value = '';
        renderSummary();
        updatePromoHint();
        VOLT.ui.toast('Промокод применён', PROMOCODES[code].title);
      });
    }

    initCheckout();
    renderCart();
  }

  /* ---------- Оформление заказа ---------- */

  const checkoutState = { step: 1, delivery: 'courier' };

  function initCheckout() {
    const started = VOLT.ui.qs('[data-checkout-start]');
    const section = VOLT.ui.qs('#checkout');
    if (!started || !section) return;

    started.addEventListener('click', (event) => {
      event.preventDefault();
      if (!state.cart.length) {
        VOLT.ui.toast('Корзина пуста', 'Добавьте товары перед оформлением.', 'error');
        return;
      }
      section.hidden = false;
      showStep(1);
      renderConfirm();
      section.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    VOLT.ui.qsa('[data-step-next]').forEach((button) => {
      button.addEventListener('click', () => {
        if (validateStep(checkoutState.step)) showStep(checkoutState.step + 1);
      });
    });

    VOLT.ui.qsa('[data-step-prev]').forEach((button) => {
      button.addEventListener('click', () => showStep(checkoutState.step - 1));
    });

    VOLT.ui.qsa('input[name="delivery"]').forEach((radio) => {
      radio.addEventListener('change', () => {
        checkoutState.delivery = radio.value;
        const addressBlock = VOLT.ui.qs('[data-address-block]');
        if (addressBlock) addressBlock.hidden = checkoutState.delivery === 'pickup';
        renderSummary();
        renderConfirm();
      });
    });

    const form = VOLT.ui.qs('[data-order-form]');
    if (form) {
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        if (!validateStep(3)) return;
        finishOrder();
      });
    }
  }

  function showStep(step) {
    checkoutState.step = Math.min(3, Math.max(1, step));

    VOLT.ui.qsa('[data-step]').forEach((node) => {
      const number = Number(node.dataset.step);
      node.classList.toggle('is-active', number === checkoutState.step);
      node.classList.toggle('is-done', number < checkoutState.step);
    });

    VOLT.ui.qsa('[data-step-panel]').forEach((panel) => {
      panel.hidden = Number(panel.dataset.stepPanel) !== checkoutState.step;
    });

    if (checkoutState.step === 3) renderConfirm();
    if (checkoutState.step === 2) updateDeliveryCosts();
  }

  function updateDeliveryCosts() {
    const courierNote = VOLT.ui.qs('[data-courier-cost]');
    if (courierNote) {
      courierNote.textContent = deliveryPrice() ? formatPrice(deliveryPrice()) : 'Бесплатно';
    }
  }

  function renderConfirm() {
    const list = VOLT.ui.qs('[data-confirm-list]');
    if (!list) return;

    const items = detailed();
    list.innerHTML =
      items
        .map(
          (item) =>
            '<div class="summary__row"><span>' + VOLT.utils.escapeHtml(item.product.name) + ' × ' + item.qty +
            '</span><b>' + formatPrice(item.sum) + '</b></div>',
        )
        .join('') +
      '<div class="summary__row"><span>Доставка</span><b>' +
      (deliveryPrice() ? formatPrice(deliveryPrice()) : 'Бесплатно') + '</b></div>' +
      (discount() ? '<div class="summary__row summary__row--accent"><span>Скидка по промокоду</span><b>−' +
        formatPrice(discount()) + '</b></div>' : '') +
      '<div class="summary__row summary__row--total"><span>Итого</span><b>' + formatPrice(total()) + '</b></div>';
  }

  function fieldValue(name) {
    const input = VOLT.ui.qs('[data-order-form] [name="' + name + '"]');
    return input ? input.value.trim() : '';
  }

  function setFieldError(name, message) {
    const input = VOLT.ui.qs('[data-order-form] [name="' + name + '"]');
    if (!input) return false;
    const field = input.closest('.field');
    if (!field) return false;
    field.classList.toggle('has-error', Boolean(message));
    const error = field.querySelector('.field__error');
    if (error) error.textContent = message || '';
    return true;
  }

  function validateStep(step) {
    let valid = true;

    if (step === 1) {
      const name = fieldValue('name');
      const phone = fieldValue('phone');
      const email = fieldValue('email');

      [['name', name.length < 2 ? 'Укажите имя (минимум 2 символа)' : ''],
        ['phone', phone.replace(/\D/g, '').length < 9 ? 'Укажите телефон в формате +375 (29) 000-00-00' : ''],
        ['email', !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(email) ? 'Укажите корректный e-mail' : '']]
        .forEach(([field, message]) => {
          setFieldError(field, message);
          if (message) valid = false;
        });
    }

    if (step === 2) {
      const city = fieldValue('city');
      const address = fieldValue('address');
      const needsAddress = checkoutState.delivery !== 'pickup';
      setFieldError('city', needsAddress && !city ? 'Укажите город' : '');
      setFieldError('address', needsAddress && !address ? 'Укажите улицу, дом и квартиру' : '');
      if (needsAddress && (!city || !address)) valid = false;
    }

    if (step === 3) {
      const consent = VOLT.ui.qs('[data-order-form] [name="consent"]');
      const message = consent && !consent.checked ? 'Подтвердите согласие на обработку данных' : '';
      setFieldError('consent', message);
      if (message) valid = false;
    }

    if (!valid && step === 1) {
      VOLT.ui.toast('Проверьте данные', 'Некоторые поля заполнены неверно.', 'error');
    }

    return valid;
  }

  function finishOrder() {
    const number = 'V-' + String(Date.now()).slice(-6);
    const success = VOLT.ui.qs('[data-order-success]');
    const wrapper = VOLT.ui.qs('[data-checkout-flow]');
    const numNode = VOLT.ui.qs('[data-order-number]');
    const sumNode = VOLT.ui.qs('[data-order-total]');

    if (numNode) numNode.textContent = 'Заказ № ' + number;
    if (sumNode) sumNode.textContent = 'Сумма заказа: ' + formatPrice(total());
    if (wrapper) wrapper.hidden = true;
    if (success) {
      success.hidden = false;
      success.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    clear();
    VOLT.ui.toast('Заказ оформлен', 'Демонстрационный заказ ' + number + ' создан на клиенте.');
  }

  /* ---------- Избранное ---------- */

  function renderFavorites() {
    const grid = VOLT.ui.qs('[data-fav-grid]');
    if (!grid) return;

    const empty = VOLT.ui.qs('[data-fav-empty]');
    const body = VOLT.ui.qs('[data-fav-body]');
    const products = state.favorites.map((id) => VOLT.data.getProduct(id)).filter(Boolean);

    if (empty) empty.hidden = products.length > 0;
    if (body) body.hidden = products.length === 0;

    grid.innerHTML = products.map((product) => VOLT.ui.card(product)).join('');

    const note = VOLT.ui.qs('[data-fav-note]');
    if (note) {
      note.textContent = products.length
        ? products.length + ' ' + plural(products.length, 'товар', 'товара', 'товаров') + ' в избранном'
        : '';
    }
  }

  function initFavoritesPage() {
    const addAll = VOLT.ui.qs('[data-fav-add-all]');
    if (addAll) {
      addAll.addEventListener('click', () => {
        if (!state.favorites.length) return;
        state.favorites.forEach((id) => add(id));
        VOLT.ui.toast('Готово', 'Все товары из избранного добавлены в корзину.');
      });
    }
    renderFavorites();
  }

  /* ---------- Общие обработчики ---------- */

  function initGlobalActions() {
    document.addEventListener('click', (event) => {
      const addButton = event.target.closest('[data-add-to-cart]');
      if (addButton) {
        event.preventDefault();
        add(addButton.dataset.addToCart, 1);
        return;
      }

      const favButton = event.target.closest('[data-fav]');
      if (favButton) {
        event.preventDefault();
        toggleFavorite(favButton.dataset.fav);
        favButton.setAttribute('aria-pressed', String(isFavorite(favButton.dataset.fav)));
      }
    });
  }

  function init() {
    if (ready) return;
    ready = true;

    state.cart = sanitizeCart(read(KEYS.cart, []));
    state.favorites = (read(KEYS.favorites, []) || []).filter((id) => VOLT.data.getProduct(id));

    const promo = read(KEYS.promo, null);
    if (promo && PROMOCODES[promo.code]) {
      state.promo = { code: promo.code, ...PROMOCODES[promo.code] };
    }

    initGlobalActions();
    refreshBadges();
    initCartPage();
    initFavoritesPage();
    save();
  }

  VOLT.cart = {
    init,
    add,
    remove,
    setQty,
    clear,
    isFavorite,
    toggleFavorite,
    refreshBadges,
    renderCart,
    renderFavorites,
    subtotal,
    discount,
    delivery: deliveryPrice,
    total,
    count,
    items: detailed,
  };
})();
