import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildAll, buildPage, readSlots, STYLES } from '../scripts/build-cards.mjs';

test('the five card pages are built from the one shared card (run npm run build:cards after editing templates/)', () => {
  for (const [style, html] of Object.entries(buildAll())) {
    assert.equal(readFileSync(new URL('../public/' + style + '.html', import.meta.url), 'utf8'), html, style + '.html is out of date');
  }
});

test('a style fills whole-line and in-line slots, and an empty slot leaves no line', () => {
  const slots = readSlots('<!--slot a-->\nx\ny\n<!--slot b-->\nred\n<!--slot c-->\n');
  assert.equal(buildPage('1\n{{a}}\ncolour: {{b}};\n{{c}}\n2', slots, 't'), '1\nx\ny\ncolour: red;\n2');
  assert.throws(() => buildPage('{{a}} {{b}}', slots, 't'), /one line/);
  assert.throws(() => buildPage('{{zz}}', slots, 't'), /missing slot zz/);
  assert.throws(() => buildPage('{{a}}', slots, 't'), /not in the template: b, c/);
});

test('inside the maker preview, the card never takes the keyboard from the form being typed in', () => {
  for (const style of STYLES) {
    const html = readFileSync(new URL('../public/' + style + '.html', import.meta.url), 'utf8');
    const focus = html.split('\n').filter(l => /#invite'\)\.focus\(/.test(l));
    assert.ok(focus.length, style + ': no card focus found');
    for (const line of focus) assert.match(line, /window\.top === window\.self/, style + ': ' + line.trim());
  }
});
