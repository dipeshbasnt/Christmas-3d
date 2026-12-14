// Builds the five card pages (public/gift.html, envelope.html, globe.html, tree.html, doors.html)
// from ONE shared page, templates/card-page.html, plus each style's own parts in templates/styles/<style>.html.
//
// The card itself (its layout, words, countdown, buttons, music, snow) lives only in templates/card-page.html:
// change it there once, run `npm run build:cards`, and all five styles get the change.
// A style file holds only what is different about that style: its opening object, colours and timings.
//
// Usage: node scripts/build-cards.mjs          writes the five pages
//        node scripts/build-cards.mjs --check  fails if a page is out of date (used by the tests)
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const STYLES = ['gift', 'envelope', 'globe', 'tree', 'doors'];
const root = new URL('../', import.meta.url);
const read = p => readFileSync(new URL(p, root), 'utf8');

// A style file: "<!--slot name-->" lines, each followed by that slot's text (none, one line, or many).
export function readSlots(text) {
  const slots = {};
  let name = null;
  for (const line of text.replace(/\n$/, '').split('\n')) {
    const m = /^<!--slot (\w+)-->$/.exec(line);
    if (m) { name = m[1]; slots[name] = []; continue; }
    if (name === null) throw new Error('Text before the first slot: ' + line);
    slots[name].push(line);
  }
  return slots;
}

// A line that is only {{name}} takes the slot's lines (or disappears if the slot is empty);
// {{name}} inside a line takes the slot's single line.
export function buildPage(template, slots, style) {
  const used = new Set();
  const get = name => {
    if (!(name in slots)) throw new Error(style + ': missing slot ' + name);
    used.add(name);
    return slots[name];
  };
  const out = [];
  for (const line of template.split('\n')) {
    const whole = /^\{\{(\w+)\}\}$/.exec(line);
    if (whole) { out.push(...get(whole[1])); continue; }
    out.push(line.replace(/\{\{(\w+)\}\}/g, (_, name) => {
      const v = get(name);
      if (v.length !== 1) throw new Error(style + ': slot ' + name + ' is used inside a line, so it must be one line');
      return v[0];
    }));
  }
  const unused = Object.keys(slots).filter(n => !used.has(n));
  if (unused.length) throw new Error(style + ': slots not in the template: ' + unused.join(', '));
  return out.join('\n');
}

export function buildAll() {
  const template = read('templates/card-page.html');
  return Object.fromEntries(STYLES.map(s => [s, buildPage(template, readSlots(read('templates/styles/' + s + '.html')), s)]));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check');
  let stale = 0;
  for (const [style, html] of Object.entries(buildAll())) {
    const file = 'public/' + style + '.html';
    if (read(file) === html) continue;
    if (check) { stale++; console.error(file + ' is out of date: run npm run build:cards'); }
    else { writeFileSync(new URL(file, root), html); console.log('built ' + file); }
  }
  if (stale) process.exit(1);
  if (check) console.log('All five card pages match the template.');
}
