/* ============================================================
   VOLT — проверка форм
   Подписка, обратная связь и общие правила валидации.
   ============================================================ */

(function () {
  'use strict';

  const VOLT = (window.VOLT = window.VOLT || {});
  const { qs } = VOLT.ui;

  const EMAIL = /^[^@\s]+@[^@\s]+\.[a-zа-я]{2,}$/i;
  const PHONE_DIGITS = 9;

  function fieldOf(input) {
    return input.closest('.field') || input.parentElement;
  }

  function setError(input, message) {
    const field = fieldOf(input);
    if (!field) return;
    field.classList.toggle('has-error', Boolean(message));
    const box = field.querySelector('.field__error');
    if (box) {
      box.innerHTML = message
        ? '<svg aria-hidden="true"><use href="#i-alert"/></svg><span>' + message + '</span>'
        : '';
    }
    input.setAttribute('aria-invalid', message ? 'true' : 'false');
  }

  function clearError(input) {
    setError(input, '');
  }

  function isEmail(value) {
    return EMAIL.test(value.trim());
  }

  function isPhone(value) {
    return value.replace(/\D/g, '').length >= PHONE_DIGITS;
  }

  function validateInput(input) {
    const value = input.value.trim();

    if (input.type === 'checkbox') {
      if (input.required && !input.checked) return 'Подтвердите согласие';
      return '';
    }

    if (input.required && !value) {
      if (input.type === 'email') return 'Укажите e-mail';
      if (input.type === 'tel') return 'Укажите телефон';
      return 'Заполните поле';
    }

    if (!value) return '';

    if (input.type === 'email' && !isEmail(value)) return 'Проверьте формат e-mail: name@example.com';
    if (input.type === 'tel' && !isPhone(value)) return 'Телефон должен содержать не менее 9 цифр';
    if (input.dataset.minlength && value.length < Number(input.dataset.minlength)) {
      return 'Минимум ' + input.dataset.minlength + ' символов';
    }

    return '';
  }

  function validateForm(form) {
    let valid = true;
    let firstInvalid = null;

    Array.from(form.elements).forEach((input) => {
      if (!input.name || input.disabled) return;
      if (!['INPUT', 'TEXTAREA', 'SELECT'].includes(input.tagName)) return;

      const message = validateInput(input);
      setError(input, message);
      if (message) {
        valid = false;
        if (!firstInvalid) firstInvalid = input;
      }
    });

    if (firstInvalid) firstInvalid.focus();
    return valid;
  }

  function bindForm(form) {
    Array.from(form.elements).forEach((input) => {
      if (!input.name || !['INPUT', 'TEXTAREA', 'SELECT'].includes(input.tagName)) return;

      input.addEventListener('blur', () => {
        if (input.value || input.required) setError(input, validateInput(input));
      });

      input.addEventListener('input', () => {
        if (fieldOf(input).classList.contains('has-error')) setError(input, validateInput(input));
      });

      if (input.type === 'tel') {
        input.addEventListener('input', () => {
          input.value = input.value.replace(/[^\d+\s()-]/g, '');
        });
      }
    });

    form.addEventListener('submit', (event) => {
      event.preventDefault();

      if (!validateForm(form)) {
        VOLT.ui.toast('Проверьте форму', 'Часть полей заполнена неверно.', 'error');
        return;
      }

      const kind = form.dataset.form;

      if (kind === 'subscribe') {
        VOLT.ui.toast('Подписка оформлена', 'Промокод AV10 уже ждёт вас на почте.');
        form.reset();
      } else if (kind === 'contact') {
        VOLT.ui.toast('Сообщение отправлено', 'Ответим в течение рабочего дня по указанным контактам.');
        form.reset();
      } else {
        VOLT.ui.toast('Готово', 'Форма успешно отправлена.');
        form.reset();
      }
    });
  }

  function init() {
    VOLT.ui.qsa('[data-form]').forEach(bindForm);

    const newsletter = qs('[data-subscribe]');
    if (newsletter && !newsletter.dataset.form) bindForm(newsletter);
  }

  VOLT.forms = { init, isEmail, isPhone };
})();
