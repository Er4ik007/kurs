/* ============================================================
   Генерация резервной копии каталога для работы без веб-сервера.
   Запуск: node tools/sync-data.mjs
   Результат: data/fallback-catalog.js — та же разметка XML
   в виде строки JavaScript. Скрипт не участвует в работе сайта
   через сервер, нужен только для открытия страниц двойным щелчком.
   ============================================================ */

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('../data/products.xml', import.meta.url));
const target = fileURLToPath(new URL('../data/fallback-catalog.js', import.meta.url));

const xml = await readFile(source, 'utf8');
const header =
  '/* Сгенерировано tools/sync-data.mjs. Не редактировать вручную: запустите npm run sync-data. */\n';

const content = header + 'window.__VOLT_XML__ = ' + JSON.stringify(xml) + ';\n';
await writeFile(target, content, 'utf8');

console.log('fallback-catalog.js обновлён, XML: ' + xml.length + ' символов');
