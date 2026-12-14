/* ============================================================
   VOLT — офлайн-валидация проекта
   Проверяет HTML (структура, id, ссылки, доступность),
   CSS (скобки, переменные), XML (корректность и ссылочная
   целостность), наличие всех ресурсов.
   Запуск: node tools/validate.mjs
   Отчёт: docs/validation-report.md
   ============================================================ */

import { readFile, writeFile, readdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const rel = (p) => path.relative(root, p).replaceAll('\\', '/');

const errors = [];
const warnings = [];
const stats = {};
const err = (file, msg) => errors.push(`${file}: ${msg}`);
const warn = (file, msg) => warnings.push(`${file}: ${msg}`);

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);

/* ---------- Разбор HTML ---------- */

function stripComments(html) {
  return html.replace(/<!--[\s\S]*?-->/g, (m) => ' '.repeat(m.length));
}

function parseTags(html) {
  const tags = [];
  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g;
  let m;
  while ((m = re.exec(html))) {
    const raw = m[0];
    if (raw.startsWith('<!')) continue;
    tags.push({
      close: m[1] === '/',
      name: m[2].toLowerCase(),
      attrsRaw: m[3] || '',
      selfClose: m[4] === '/',
      index: m.index,
      text: raw,
    });
  }
  return tags;
}

function attrsOf(raw) {
  const attrs = {};
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)')/g;
  let m;
  while ((m = re.exec(raw))) attrs[m[1].toLowerCase()] = m[3] ?? m[4];
  return attrs;
}

/* ---------- Проверка одной страницы ---------- */

async function checkHtml(file) {
  const html = await readFile(file, 'utf8');
  const clean = stripComments(html);
  const page = rel(file);
  const tags = parseTags(clean);

  /* 1. Баланс тегов */
  const stack = [];
  for (const tag of tags) {
    if (VOID.has(tag.name) || tag.selfClose) continue;
    if (!tag.close) stack.push(tag.name);
    else {
      const top = stack.pop();
      if (top !== tag.name) {
        err(page, `нарушен порядок тегов: ожидался </${top}>, встретился </${tag.name}> (позиция ${tag.index})`);
        break;
      }
    }
  }
  if (stack.length) err(page, `не закрыты теги: ${stack.join(', ')}`);

  /* 2. Уникальность id */
  const ids = new Map();
  for (const tag of tags) {
    if (tag.close) continue;
    const attrs = attrsOf(tag.attrsRaw);
    if (attrs.id) {
      if (ids.has(attrs.id)) err(page, `повторяющийся id="${attrs.id}"`);
      ids.set(attrs.id, tag.name);
    }
  }

  /* 3. alt у изображений */
  for (const tag of tags) {
    if (tag.close || tag.name !== 'img') continue;
    const attrs = attrsOf(tag.attrsRaw);
    if (attrs.alt === undefined) err(page, `<img> без alt: ${attrs.src || '(без src)'}`);
  }

  /* 4. Локальные ссылки и ресурсы существуют */
  const linkAttrs = ['href', 'src'];
  for (const tag of tags) {
    if (tag.close) continue;
    const attrs = attrsOf(tag.attrsRaw);
    for (const key of linkAttrs) {
      const value = attrs[key];
      if (!value) continue;
      if (/^(https?:|mailto:|tel:|#|data:|javascript:)/i.test(value)) continue;
      const target = value.split('#')[0].split('?')[0];
      if (!target) continue;
      const resolved = path.resolve(path.dirname(file), target);
      if (!existsSync(resolved)) err(page, `${key}="${value}" — файл не найден`);
    }
  }

  /* 5. Якоря #id внутри страницы */
  for (const tag of tags) {
    if (tag.close) continue;
    const attrs = attrsOf(tag.attrsRaw);
    for (const key of ['href', 'aria-controls', 'aria-labelledby', 'for']) {
      const value = attrs[key];
      if (!value) continue;
      const anchors = key === 'for' ? [value] : value.split(/\s+/);
      if (key === 'href' && !value.startsWith('#')) continue;
      for (const anchor of anchors) {
        const id = anchor.replace(/^#/, '');
        if (!id) continue;
        if (!ids.has(id)) err(page, `${key}="${value}" — нет элемента с id="${id}"`);
      }
    }
  }

  /* 6. Символы спрайта <use href="#i-..."> */
  const symbols = new Set();
  for (const tag of tags) {
    if (tag.close || tag.name !== 'symbol') continue;
    const attrs = attrsOf(tag.attrsRaw);
    if (attrs.id) symbols.add(attrs.id);
  }
  for (const tag of tags) {
    if (tag.close || tag.name !== 'use') continue;
    const attrs = attrsOf(tag.attrsRaw);
    const ref = (attrs.href || attrs['xlink:href'] || '').replace(/^#/, '');
    if (ref && !symbols.has(ref)) err(page, `<use> ссылается на отсутствующий символ #${ref}`);
  }
  stats.symbols = symbols.size;

  /* 7. Заголовки */
  const headings = tags
    .filter((t) => !t.close && /^h[1-6]$/.test(t.name))
    .map((t) => Number(t.name[1]));
  const h1 = headings.filter((h) => h === 1).length;
  if (h1 !== 1) err(page, `должен быть ровно один <h1>, найдено ${h1}`);
  for (let i = 1; i < headings.length; i += 1) {
    if (headings[i] - headings[i - 1] > 1) {
      warn(page, `скачок уровней заголовков: h${headings[i - 1]} → h${headings[i]}`);
    }
  }

  /* 8. Вложенные ссылки и кнопки */
  let openA = 0;
  for (const tag of tags) {
    if (tag.name === 'a') {
      if (tag.close) openA = Math.max(0, openA - 1);
      else {
        if (openA > 0) err(page, 'ссылка <a> вложена в другую <a>');
        openA += 1;
      }
    }
    if (tag.name === 'button' && openA > 0 && !tag.close) {
      err(page, '<button> вложен в <a>');
    }
  }

  /* 9. Доступное имя у кнопок и ссылок-иконок */
  const buttons = tags.filter((t) => !t.close && t.name === 'button');
  for (const button of buttons) {
    const attrs = attrsOf(button.attrsRaw);
    if (attrs['aria-label'] || attrs['aria-labelledby'] || attrs.title) continue;
    const after = clean.slice(button.index, button.index + 400);
    const inner = after.slice(after.indexOf('>') + 1, after.indexOf('</button>'));
    if (inner !== undefined && inner !== '' && inner.replace(/<[^>]*>/g, '').trim() === '') {
      err(page, '<button> без доступного имени (иконка без aria-label)');
    }
  }

  /* 10. Обязательные элементы страницы */
  for (const required of ['<main', 'class="header"', 'class="footer"']) {
    if (!html.includes(required)) err(page, `отсутствует обязательный блок ${required}`);
  }
  if (!/<html lang="ru"/.test(html)) err(page, 'у <html> не указан lang="ru"');
  if (!/<meta name="viewport"/.test(html)) err(page, 'нет meta viewport');
  if (!/<meta charset="utf-8"/i.test(html)) err(page, 'нет meta charset');
  if (!/<title>[^<]+<\/title>/.test(html)) err(page, 'пустой <title>');

  stats.headings = (stats.headings || 0) + headings.length;
  return html;
}

/* ---------- Проверка CSS ---------- */

async function checkCss() {
  const dir = path.join(root, 'css');
  const files = (await readdir(dir)).filter((f) => f.endsWith('.css'));
  const defined = new Set();
  const used = new Map();
  let rules = 0;

  for (const name of files) {
    const file = path.join(dir, name);
    const css = (await readFile(file, 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
    const page = rel(file);

    const open = (css.match(/\{/g) || []).length;
    const close = (css.match(/\}/g) || []).length;
    if (open !== close) err(page, `несбалансированные скобки: { ${open} } ${close}`);
    rules += open;

    for (const m of css.matchAll(/(--[a-z0-9-]+)\s*:/g)) defined.add(m[1]);
    for (const m of css.matchAll(/var\((--[a-z0-9-]+)/g)) {
      if (!used.has(m[1])) used.set(m[1], page);
    }

    if (/!important/.test(css)) {
      const count = (css.match(/!important/g) || []).length;
      warn(page, `используется !important (${count})`);
    }
  }

  for (const [name, page] of used) {
    if (!defined.has(name)) err(page, `переменная ${name} используется, но не объявлена`);
  }
  stats.cssFiles = files.length;
  stats.cssRules = rules;
  stats.cssVars = defined.size;
}

/* ---------- Проверка XML ---------- */

async function checkXml() {
  const file = path.join(root, 'data', 'products.xml');
  const xml = await readFile(file, 'utf8');
  const page = rel(file);

  /* Простейший контроль корректности: баланс тегов, кавычки, один корень */
  const clean = xml.replace(/<!--[\s\S]*?-->/g, '').replace(/<\?[\s\S]*?\?>/g, '');
  const stack = [];
  let roots = 0;
  for (const m of clean.matchAll(/<(\/?)([A-Za-z_][\w.-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g)) {
    if (m[1] === '/') {
      const top = stack.pop();
      if (top !== m[2]) err(page, `некорректная вложенность: ожидался </${top}>, встретился </${m[2]}>`);
    } else if (m[4] !== '/') {
      if (!stack.length) roots += 1;
      stack.push(m[2]);
    } else if (!stack.length) roots += 1;
  }
  if (stack.length) err(page, `не закрыты теги: ${stack.join(', ')}`);
  if (roots !== 1) err(page, `ожидался один корневой элемент, найдено ${roots}`);

  /* Атрибуты и ссылочная целостность */
  const blocks = [...xml.matchAll(/<product\b([^>]*)>([\s\S]*?)<\/product>/g)];
  const products = blocks.map((m) => {
    const attrs = {};
    for (const a of m[1].matchAll(/([\w-]+)="([^"]*)"/g)) attrs[a[1]] = a[2];
    const name = /<name>([^<]+)<\/name>/.exec(m[2]);
    attrs.name = name ? name[1].trim() : '';
    attrs.body = m[2];
    return attrs;
  });
  const categories = [...xml.matchAll(/<category\b([^>]*)>/g)].map((m) => {
    const attrs = {};
    for (const a of m[1].matchAll(/([\w-]+)="([^"]*)"/g)) attrs[a[1]] = a[2];
    return attrs;
  });

  if (products.length < 20) err(page, `товаров меньше ожидаемого: ${products.length}`);
  const ids = new Set();
  const categoryIds = new Set(categories.map((c) => c.id));
  const prices = [];

  for (const product of products) {
    const id = product.id || '(без id)';
    if (!product.id) err(page, 'товар без id');
    if (ids.has(product.id)) err(page, `повторяющийся id товара: ${product.id}`);
    ids.add(product.id);

    if (!categoryIds.has(product.category)) err(page, `товар ${id}: неизвестная категория "${product.category}"`);
    if (!product.brand) err(page, `товар ${id}: не указан бренд`);
    if (!product.name) err(page, `товар ${id}: не указано название`);

    const price = Number(product.price);
    if (!Number.isFinite(price) || price <= 0) err(page, `товар ${id}: некорректная цена "${product.price}"`);
    else prices.push(price);

    if (product.oldPrice) {
      const old = Number(product.oldPrice);
      if (!Number.isFinite(old)) err(page, `товар ${id}: некорректная старая цена`);
      else if (old <= price) err(page, `товар ${id}: старая цена не больше текущей`);
    }

    const rating = Number(product.rating);
    if (!(rating >= 0 && rating <= 5)) err(page, `товар ${id}: рейтинг вне диапазона 0–5`);

    if (!['in', 'out', 'preorder'].includes(product.stock)) {
      err(page, `товар ${id}: недопустимый stock="${product.stock}"`);
    }

    const image = /<image src="([^"]+)"/.exec(product.body);
    if (!image) err(page, `товар ${id}: нет изображения`);
    else if (!existsSync(path.join(root, image[1]))) err(page, `товар ${id}: файл изображения не найден (${image[1]})`);

    if (!/<specs>[\s\S]*?<\/specs>/.test(product.body)) err(page, `товар ${id}: нет блока характеристик`);
    if (!/<short>[^<]+<\/short>/.test(product.body)) err(page, `товар ${id}: нет краткого описания`);

    /* Каждая характеристика должна иметь непустое значение */
    const specs = [...product.body.matchAll(/<spec\b([^>]*)\/?>/g)];
    if (!specs.length) err(page, `товар ${id}: нет ни одной характеристики`);
    for (const spec of specs) {
      const attrs = {};
      for (const a of spec[1].matchAll(/([\w-]+)="([^"]*)"/g)) attrs[a[1]] = a[2];
      if (!attrs.name) err(page, `товар ${id}: характеристика без name`);
      if (!attrs.value) err(page, `товар ${id}: у характеристики «${attrs.name}» пустое значение`);
    }
  }

  /* Сквозные ссылки на товары из HTML */
  stats.products = products.length;
  stats.categories = categories.length;
  stats.priceMin = Math.min(...prices);
  stats.priceMax = Math.max(...prices);

  return { ids, categoryIds };
}

/* ---------- Проверка ссылок между страницами ---------- */

async function checkCrossLinks(productIds, categoryIds) {
  const pages = (await readdir(root)).filter((f) => f.endsWith('.html'));
  for (const page of pages) {
    const html = await readFile(path.join(root, page), 'utf8');
    for (const m of html.matchAll(/product\.html\?id=([\w-]+)/g)) {
      if (!productIds.has(m[1])) err(page, `ссылка на несуществующий товар: ${m[1]}`);
    }
    for (const m of html.matchAll(/catalog\.html\?category=([\w-]+)/g)) {
      if (!categoryIds.has(m[1])) err(page, `ссылка на несуществующую категорию: ${m[1]}`);
    }
  }
}

/* ---------- Проверка ресурсов ---------- */

async function checkAssets() {
  const dir = path.join(root, 'assets', 'products');
  const files = (await readdir(dir)).filter((f) => f.endsWith('.svg'));
  for (const name of files) {
    const content = await readFile(path.join(dir, name), 'utf8');
    if (!/^<svg[\s\S]*<\/svg>\s*$/.test(content.trim())) err(`assets/products/${name}`, 'файл не является корректным SVG-документом');
    if (!/viewBox="/.test(content)) err(`assets/products/${name}`, 'нет viewBox');
    if (!/role="img"|aria-hidden="true"/.test(content)) warn(`assets/products/${name}`, 'нет role="img" или aria-hidden');
  }
  stats.productImages = files.length;

  for (const required of ['assets/svg/favicon.svg', 'data/products.xml', 'data/fallback-catalog.js']) {
    if (!existsSync(path.join(root, required))) err(required, 'обязательный файл отсутствует');
  }
}

/* ---------- Запуск ---------- */

const pages = (await readdir(root)).filter((f) => f.endsWith('.html')).sort();
for (const page of pages) await checkHtml(path.join(root, page));
await checkCss();
const { ids, categoryIds } = await checkXml();
await checkCrossLinks(ids, categoryIds);
await checkAssets();

const now = new Date().toISOString().slice(0, 19).replace('T', ' ');

const report = `# Отчёт о валидации проекта VOLT

Дата запуска: ${now} (локально, офлайн-валидатор \`tools/validate.mjs\`)

## Сводка

| Проверка | Значение |
|---|---|
| HTML-страниц | ${pages.length} |
| Ошибок | **${errors.length}** |
| Предупреждений | ${warnings.length} |
| CSS-файлов | ${stats.cssFiles} |
| CSS-правил | ${stats.cssRules} |
| CSS-переменных | ${stats.cssVars} |
| SVG-символов в спрайте | ${stats.symbols} |
| Товаров в XML | ${stats.products} |
| Категорий в XML | ${stats.categories} |
| Диапазон цен, Br | ${stats.priceMin} – ${stats.priceMax} |
| SVG-иллюстраций товаров | ${stats.productImages} |

## Что проверялось

1. **HTML**: баланс тегов, уникальность \`id\`, наличие \`alt\` у изображений, существование локальных
   файлов из \`href\`/\`src\`, якоря \`#id\` и \`aria-controls\`/\`aria-labelledby\`/\`label for\`,
   ссылки \`<use>\` на символы спрайта, один \`<h1>\` и порядок заголовков, отсутствие вложенных ссылок,
   доступные имена кнопок, обязательные блоки страницы (\`header\`, \`main\`, \`footer\`, \`lang\`, \`viewport\`, \`title\`).
2. **CSS**: баланс фигурных скобок, все \`var(--x)\` объявлены, подсчёт \`!important\`.
3. **XML**: корректная вложенность и один корень, уникальные \`id\` товаров, ссылки на существующие категории,
   числовые цены, \`oldPrice > price\`, рейтинг 0–5, допустимый \`stock\`, наличие файла изображения.
4. **Сквозные ссылки**: \`product.html?id=…\` и \`catalog.html?category=…\` во всех страницах.
5. **SVG**: корректный документ, \`viewBox\`, доступность.

## Ошибки

${errors.length ? errors.map((e) => `- ${e}`).join('\n') : 'Ошибок не найдено.'}

## Предупреждения

${warnings.length ? warnings.map((w) => `- ${w}`).join('\n') : 'Предупреждений нет.'}

## Ограничения офлайн-проверки

Полные валидаторы W3C (Nu Html Checker, CSS Validator) требуют доступа к сети и загрузки файлов.
В среде разработки сеть недоступна, поэтому используется собственный валидатор, покрывающий
структурные и ссылочные требования. Перед сдачей рекомендуется дополнительно прогнать страницы через
<https://validator.w3.org/nu/> и <https://jigsaw.w3.org/css-validator/> и приложить скриншоты.
`;

await writeFile(path.join(root, 'docs', 'validation-report.md'), report, 'utf8');

console.log(`Страниц: ${pages.length}, ошибок: ${errors.length}, предупреждений: ${warnings.length}`);
if (errors.length) {
  for (const e of errors) console.log('  ✗ ' + e);
}
if (warnings.length) {
  for (const w of warnings) console.log('  ! ' + w);
}
console.log('Отчёт: docs/validation-report.md');
process.exit(errors.length ? 1 : 0);
