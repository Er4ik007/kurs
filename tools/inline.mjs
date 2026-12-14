/* ============================================================
   Сборка страниц: подстановка общих блоков (спрайт, шапка,
   подвал, скрипты) из index.html в остальные страницы.
   Запуск: node tools/inline.mjs
   Работает и по маркерам <!--@HEADER-->, и по уже собранным
   страницам (заменяет существующие блоки), поэтому запуск
   можно повторять после правок шапки или подвала.
   ============================================================ */

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const indexPath = fileURLToPath(new URL('index.html', root));
const indexHtml = await readFile(indexPath, 'utf8');

function slice(text, startMarker, endMarker) {
  const start = text.indexOf(startMarker);
  if (start === -1) throw new Error('Не найден маркер: ' + startMarker);
  const end = text.indexOf(endMarker, start);
  if (end === -1) throw new Error('Не найден маркер: ' + endMarker);
  return text.slice(start, end).trimEnd();
}

const header = slice(indexHtml, '<a class="skip-link"', '<main id="main">');
const footer = slice(indexHtml, '<footer class="footer">', '</footer>') + '</footer>';
const scripts = slice(indexHtml, '<script src="js/config.js"', '</body>');

const pages = [
  'catalog.html',
  'product.html',
  'cart.html',
  'favorites.html',
  'about.html',
  'delivery.html',
  'contacts.html',
  '404.html',
];

for (const page of pages) {
  const path = fileURLToPath(new URL(page, root));
  let html = await readFile(path, 'utf8');

  html = html.replace(/<a class="skip-link"[\s\S]*?(?=<main id="main">)/, () => header + '\n\n');
  html = html.replace(/<footer class="footer">[\s\S]*?<\/footer>/, () => footer);
  html = html.replace(/<script src="js\/(?:config|data)\.js"[\s\S]*?(?=<\/body>)/, () => scripts + '\n');

  /* Маркеры на случай, если страница ещё не собрана */
  html = html.replace('<!--@HEADER-->', header).replace('<!--@FOOTER-->', footer).replace('<!--@SCRIPTS-->', scripts);

  await writeFile(path, html, 'utf8');
  console.log('собрана страница:', page);
}
