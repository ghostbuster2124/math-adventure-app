'use strict';
/* =========================================================
   Reken Avontuur / Math Adventure — for children aged 5–6
   Works fully offline (service worker + localStorage).
   Every text exists in Dutch (nl-BE) and English.
   Every game has a 📖 lesson that explains the idea first,
   and a 💡 help button that shows how to work it out.
   ========================================================= */

// ---------- helpers ----------
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
const $ = (sel) => document.querySelector(sel);
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const sum = (arr) => arr.reduce((x, y) => x + y, 0);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const times = (n, fn) => Array.from({ length: Math.max(0, n) }, (_, i) => fn(i));

// ---------- storage ----------
const KEY = 'reken-avontuur';
function loadState() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
}
const loaded = loadState();
const state = Object.assign({
  best: {}, stars: 0, stickers: [], sound: true,
  learned: {},     // lessons the child has finished
  display: 'both', // text on screen: 'nl' | 'en' | 'both'
  speech: 'nl',    // read aloud: 'off' | 'nl' | 'en' | 'both'
}, loaded);
if (loaded.voice === false && !loaded.speech) state.speech = 'off'; // older version
delete state.voice;
if (!state.learned || typeof state.learned !== 'object') state.learned = {};
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* ok */ }
}

// ---------- languages ----------
const L = (nl, en) => ({ nl, en });
const isL = (x) => x != null && typeof x === 'object' && !(x instanceof Node) && 'nl' in x;
const pv = (x, lang) => (isL(x) ? x[lang] : x == null ? '' : String(x));
function cat(...ps) {
  const f = (lang) => ps.map((p) => pv(p, lang)).filter(Boolean).join(' ');
  return L(f('nl'), f('en'));
}
// fill {b} style placeholders in a bilingual text
const fill = (x, vars) => L(x.nl.replace(/\{(\w)\}/g, (_, k) => vars[k]), x.en.replace(/\{(\w)\}/g, (_, k) => vars[k]));
function tx(x, inline) {
  if (!isL(x)) return x;
  if (state.display === 'nl') return x.nl;
  if (state.display === 'en') return x.en;
  const pre = (x.nl.match(/^[^\p{L}\p{N}]+/u) || [''])[0];
  const en = pre.trim() && x.en.startsWith(pre) ? x.en.slice(pre.length) : x.en;
  if (en === x.nl) return x.nl;
  if (inline) return h('span', null, x.nl, h('span', { class: 'bi-en inline' }, ' · ' + en.trim()));
  return h('span', { class: 'bi' }, h('span', { class: 'bi-nl' }, x.nl), h('span', { class: 'bi-en' }, en));
}
function eqSay(eq) {
  const clean = (s) => s.replace(/\s+/g, ' ').trim();
  return L(
    clean(eq.replace(/\+/g, ' plus ').replace(/−/g, ' min ').replace(/×/g, ' keer ')
      .replace(/:/g, ' gedeeld door ').replace(/=/g, ' is ').replace(/\?/g, ' hoeveel ')),
    clean(eq.replace(/\+/g, ' plus ').replace(/−/g, ' minus ').replace(/×/g, ' times ')
      .replace(/:/g, ' divided by ').replace(/=/g, ' equals ').replace(/\?/g, ' what ')));
}
function placeWords(n) {
  const H = Math.floor(n / 100), T = Math.floor((n % 100) / 10), E = n % 10;
  const join = (parts, and) => (parts.length > 1 ? parts.slice(0, -1).join(', ') + ` ${and} ` + parts[parts.length - 1] : parts[0]);
  const nl = [], en = [];
  if (H) { nl.push(H === 1 ? '1 honderdtal' : `${H} honderdtallen`); en.push(H === 1 ? '1 hundred' : `${H} hundreds`); }
  if (T || H) { nl.push(T === 1 ? '1 tiental' : `${T} tientallen`); en.push(T === 1 ? '1 ten' : `${T} tens`); }
  nl.push(E === 1 ? '1 eenheid' : `${E} eenheden`);
  en.push(E === 1 ? '1 one' : `${E} ones`);
  return L(join(nl, 'en'), join(en, 'and'));
}

function numChoices(ans, { min = 0, max = 999, near = [], n = 3, spread = 3 } = {}) {
  const set = new Set([ans]);
  for (const c of shuffle(near)) {
    if (set.size >= n) break;
    if (Number.isInteger(c) && c >= min && c <= max) set.add(c);
  }
  let guard = 0;
  while (set.size < n && guard++ < 300) {
    const c = ans + rnd(-spread, spread);
    if (c >= min && c <= max) set.add(c);
  }
  let c = min;
  while (set.size < n) set.add(c++);
  return shuffle([...set]);
}
// 34 -> 43, 134 -> 143 (Dutch says the ones first: "vierendertig")
function swapDigits(n) {
  if (n < 10) return null;
  const s = String(n);
  const t = s[s.length - 2], e = s[s.length - 1];
  if (t === e) return null;
  return Number(s.slice(0, -2) + e + t);
}

// ---------- reading aloud ----------
const hasTTS = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
const voices = { nl: null, en: null };
function pickVoice() {
  if (!hasTTS) return;
  const vs = speechSynthesis.getVoices();
  voices.nl = vs.find((v) => /^nl[-_]BE/i.test(v.lang)) || vs.find((v) => /^nl/i.test(v.lang)) || null;
  voices.en = vs.find((v) => /^en[-_]GB/i.test(v.lang)) || vs.find((v) => /^en[-_]US/i.test(v.lang))
    || vs.find((v) => /^en/i.test(v.lang)) || null;
}
if (hasTTS) {
  pickVoice();
  speechSynthesis.onvoiceschanged = pickVoice;
}
const voiceOn = () => hasTTS && state.speech !== 'off';
// never read emoji names aloud, and say math signs as words
const EMOJI_RE = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{20E3}\u{1F3FB}-\u{1F3FF}]/gu;
function speakable(s, lang) {
  const W = lang === 'en'
    ? { plus: 'plus', min: 'minus', keer: 'times', deel: 'divided by', is: 'equals', gt: 'is bigger than', lt: 'is smaller than' }
    : { plus: 'plus', min: 'min', keer: 'keer', deel: 'gedeeld door', is: 'is', gt: 'is groter dan', lt: 'is kleiner dan' };
  return String(s).replace(EMOJI_RE, ' ')
    .replace(/\s\+\s/g, ` ${W.plus} `).replace(/\s[−-]\s/g, ` ${W.min} `).replace(/\s×\s/g, ` ${W.keer} `)
    .replace(/(\d)\s*:\s*(\d)/g, `$1 ${W.deel} $2`).replace(/\s=\s/g, ` ${W.is} `)
    .replace(/\s>\s/g, ` ${W.gt} `).replace(/\s<\s/g, ` ${W.lt} `)
    .replace(/[·→]/g, ' ').replace(/\s+/g, ' ').trim();
}
function speak(text, only) {
  return new Promise((resolve) => {
    const t = isL(text) ? text : L(String(text == null ? '' : text), String(text == null ? '' : text));
    let parts = [];
    if (only && hasTTS) parts.push([only, t[only]]);
    else if (voiceOn()) {
      if (state.speech !== 'en' && t.nl) parts.push(['nl', t.nl]);
      if (state.speech !== 'nl' && t.en) parts.push(['en', t.en]);
    }
    parts = parts.map(([lang, s]) => [lang, speakable(s, lang)]).filter((p) => p[1]);
    if (!parts.length) { setTimeout(resolve, 900); return; }
    const est = Math.min(16000, 900 + sum(parts.map((p) => p[1].length)) * 70);
    let finished = false;
    const done = () => { if (!finished) { finished = true; clearTimeout(timer); resolve(); } };
    const timer = setTimeout(done, est + 1500);
    try {
      speechSynthesis.cancel();
      parts.forEach(([lang, s], i) => {
        const u = new SpeechSynthesisUtterance(s);
        const v = voices[lang];
        u.lang = v ? v.lang : (lang === 'nl' ? 'nl-BE' : 'en-GB');
        if (v) u.voice = v;
        u.rate = 0.88;
        u.pitch = 1.1;
        if (i === parts.length - 1) { u.onend = done; u.onerror = done; }
        speechSynthesis.speak(u);
      });
    } catch (e) { done(); }
  });
}
function stopSpeech() {
  if (hasTTS) { try { speechSynthesis.cancel(); } catch (e) { /* ok */ } }
}
// say one number (in the school language when both are on)
function sayNumber(n) {
  if (!voiceOn()) return;
  speak(String(n), state.speech === 'en' ? 'en' : 'nl');
}

// ---------- sound effects (no files needed) ----------
let actx = null;
function tone(freq, dur, type = 'sine', when = 0, vol = 0.15) {
  if (!state.sound) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    const t = actx.currentTime + when;
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    g.connect(actx.destination);
    o.start(t);
    o.stop(t + dur + 0.05);
  } catch (e) { /* ok */ }
}
const sfx = {
  tap: () => tone(880, 0.06, 'sine', 0, 0.08),
  good: () => [523, 659, 784].forEach((f, i) => tone(f, 0.18, 'triangle', i * 0.09)),
  bad: () => tone(200, 0.25, 'square', 0, 0.04),
  win: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.22, 'triangle', i * 0.13)),
};

// ---------- content ----------
// Single, clear, easy-to-count pictures (no pairs like 🍒 or 👟, which confuse counting)
const THINGS = [
  ['🍎', L('appels', 'apples')], ['🍓', L('aardbeien', 'strawberries')], ['🍐', L('peren', 'pears')],
  ['🥕', L('wortels', 'carrots')], ['🍪', L('koekjes', 'cookies')], ['🐟', L('visjes', 'fish')],
  ['⭐', L('sterren', 'stars')], ['🎈', L('ballonnen', 'balloons')], ['🌻', L('bloemen', 'flowers')],
  ['🚗', L('autootjes', 'cars')], ['🦆', L('eendjes', 'ducks')], ['🐞', L('lieveheersbeestjes', 'ladybirds')],
  ['⚽', L('ballen', 'balls')], ['🧁', L('cupcakes', 'cupcakes')], ['🐥', L('kuikentjes', 'chicks')],
  ['🦋', L('vlinders', 'butterflies')], ['🐸', L('kikkers', 'frogs')], ['🐝', L('bijtjes', 'bees')],
  ['🐌', L('slakjes', 'snails')], ['🐢', L('schildpadjes', 'turtles')],
];
// little stories so plus and min mean something
const PLUS_STORY = [
  ['🐸', L('kikkers', 'frogs'), L('Er springen er {b} bij.', '{b} more jump in.')],
  ['🐦', L('vogeltjes', 'birds'), L('Er vliegen er {b} bij.', '{b} more fly in.')],
  ['🦆', L('eendjes', 'ducks'), L('Er zwemmen er {b} bij.', '{b} more swim over.')],
  ['🍎', L('appels', 'apples'), L('Mama legt er {b} bij.', 'Mum puts {b} more in.')],
  ['🚗', L('autootjes', 'cars'), L('Er rijden er {b} bij.', '{b} more drive up.')],
  ['🐞', L('lieveheersbeestjes', 'ladybirds'), L('Er vliegen er {b} bij.', '{b} more fly in.')],
  ['⭐', L('sterren', 'stars'), L('Je krijgt er {b} bij.', 'You get {b} more.')],
  ['🐥', L('kuikentjes', 'chicks'), L('Er lopen er {b} bij.', '{b} more walk over.')],
];
const MIN_STORY = [
  ['🎈', L('ballonnen', 'balloons'), L('Er knallen er {b}.', '{b} go pop.')],
  ['🐦', L('vogeltjes', 'birds'), L('Er vliegen er {b} weg.', '{b} fly away.')],
  ['🍪', L('koekjes', 'cookies'), L('Er worden er {b} opgegeten.', '{b} get eaten.')],
  ['🐸', L('kikkers', 'frogs'), L('Er springen er {b} in het water.', '{b} jump into the water.')],
  ['🦆', L('eendjes', 'ducks'), L('Er zwemmen er {b} weg.', '{b} swim away.')],
  ['🧁', L('cupcakes', 'cupcakes'), L('Er worden er {b} opgegeten.', '{b} get eaten.')],
  ['🐟', L('visjes', 'fish'), L('Er zwemmen er {b} weg.', '{b} swim away.')],
  ['🚗', L('autootjes', 'cars'), L('Er rijden er {b} weg.', '{b} drive away.')],
];
// groups for "keer": [thing, name, containers, one container, container emoji]
const KEER_SET = [
  ['🍎', L('appels', 'apples'), L('mandjes', 'baskets'), L('mandje', 'basket'), '🧺'],
  ['🥚', L('eitjes', 'eggs'), L('doosjes', 'boxes'), L('doosje', 'box'), '📦'],
  ['🐟', L('visjes', 'fish'), L('kommen', 'bowls'), L('kom', 'bowl'), '🥣'],
  ['🍪', L('koekjes', 'cookies'), L('bordjes', 'plates'), L('bordje', 'plate'), '🍽️'],
  ['🐞', L('lieveheersbeestjes', 'ladybirds'), L('blaadjes', 'leaves'), L('blaadje', 'leaf'), '🍃'],
  ['⭐', L('sterren', 'stars'), L('wolkjes', 'clouds'), L('wolkje', 'cloud'), '☁️'],
];
const FOODS = [
  ['🍪', L('koekjes', 'cookies')], ['🍎', L('appels', 'apples')], ['🍓', L('aardbeien', 'strawberries')],
  ['🍐', L('peren', 'pears')], ['🥕', L('wortels', 'carrots')], ['🍩', L('donuts', 'donuts')],
  ['🧁', L('cupcakes', 'cupcakes')],
];
const ANIMALS = ['🐻', '🐰', '🐵', '🦊', '🐱', '🐶', '🐼', '🐸', '🐷', '🐯', '🐨', '🦁'];
const STICKERS = ['🦁', '🐯', '🐼', '🐨', '🦒', '🦓', '🐘', '🦛', '🦘', '🐧', '🦉', '🦜', '🐢', '🐙', '🦀', '🐬',
  '🐳', '🦄', '🐲', '🦖', '🐝', '🦋', '🐞', '🐌', '🦔', '🦦', '🐿️', '🦩', '🐊', '🦭', '🐺', '🦚'];
const PRAISE = [L('Goed zo!', 'Well done!'), L('Super!', 'Super!'), L('Knap!', 'Clever!'), L('Straf!', 'Awesome!'),
  L('Heel goed!', 'Very good!'), L('Joepie!', 'Hooray!'), L('Prima!', 'Great!'), L('Bravo!', 'Bravo!'),
  L('Fantastisch!', 'Fantastic!')];
const OOPS = [L('Probeer nog eens.', 'Try again.'), L('Bijna! Nog een keer.', 'Almost! One more time.'),
  L('Kijk nog eens goed.', 'Look again carefully.'), L('Hmm, nog eens proberen.', 'Hmm, try again.')];
const LEVELS = [
  { emoji: '🐣', name: L('Makkelijk', 'Easy') },
  { emoji: '🐥', name: L('Gewoon', 'Normal') },
  { emoji: '🦁', name: L('Moeilijk', 'Hard') },
];
const ROUND = 8; // questions per round

// ---------- counting along (used by the 💡 help and the lessons) ----------
let helpToken = 0; // changes on every new screen, so old animations stop
async function countAlong(root) {
  if (!root) return;
  const els = [...root.querySelectorAll('[data-count]')];
  if (!els.length) return;
  const tok = helpToken;
  root.querySelectorAll('.counted').forEach((e) => { e.classList.remove('counted', 'last'); delete e.dataset.n; });
  let total = 0;
  const wait = els.length > 12 ? 520 : 720;
  for (const el of els) {
    if (tok !== helpToken) return;
    total += Number(el.dataset.count) || 1;
    el.dataset.n = total;
    root.querySelectorAll('.last').forEach((e) => e.classList.remove('last'));
    el.classList.add('counted', 'last');
    if (voiceOn()) sayNumber(total); else sfx.tap();
    await sleep(total >= 100 ? 950 : wait);
  }
}
// tap a picture: it gets the next number and the number is said aloud
function tapCount(el) {
  const root = el.closest('.visual') || el.parentNode;
  if (!el.classList.contains('counted')) {
    el.dataset.n = root.querySelectorAll('.obj.counted').length + 1;
    el.classList.add('counted');
  }
  sfx.tap();
  sayNumber(Number(el.dataset.n));
}

// ---------- visual building blocks ----------
// objects in rows of 5 (easier to count). Tap them to count.
function objects(n, emoji, { gone = 0, small = false, tap = true, count = true } = {}) {
  const wrap = h('div', { class: 'objs' + (small ? ' small' : '') });
  let five = null;
  for (let i = 0; i < n; i++) {
    if (i % 5 === 0) { five = h('div', { class: 'five' }); wrap.append(five); }
    const isGone = i >= n - gone;
    const o = h('span', {
      class: 'obj' + (isGone ? ' gone' : ''), style: `animation-delay:${i * 0.03}s`,
      'data-count': !isGone && count ? 1 : null,
    }, isGone ? h('span', { class: 'ghost' }, emoji) : emoji);
    if (tap && !isGone) o.addEventListener('click', () => tapCount(o));
    five.append(o);
  }
  return wrap;
}
const sumvis = (a, b, e, op = '+') => h('div', { class: 'sumvis' }, objects(a, e), h('div', { class: 'op' }, op), objects(b, e));
const eqText = (s) => h('div', { class: 'eqtext' }, s);
// ten frames with dots: {c:'a'|'b', x: crossed out, nc: not counted by the helper}
function tenFrames(dots) {
  const frames = Math.max(1, Math.ceil(dots.length / 10));
  return h('div', { class: 'frames' }, times(frames, (f) =>
    h('div', { class: 'frame' }, times(10, (i) => {
      const d = dots[f * 10 + i];
      return h('div', { class: 'cell' }, d ? h('span', { class: 'dot ' + d.c + (d.x ? ' x' : ''), 'data-count': d.x || d.nc ? null : 1 }) : null);
    }))));
}
const frameDots = (a, b, opt = {}) => tenFrames([...times(a, () => ({ c: 'a', nc: opt.skipA })), ...times(b, () => ({ c: 'b' }))]);
const minFrame = (a, b) => tenFrames(times(a, (i) => ({ c: 'a', x: i >= a - b })));
function groupsVis(k, n, emoji, cont) {
  return h('div', { class: 'groups' }, times(k, () => h('div', { class: 'group', 'data-count': n },
    objects(n, emoji, { small: true, tap: false, count: false }),
    cont ? h('div', { class: 'group-c' }, cont) : null)));
}
// base-ten blocks: H green, T red, E blue (Flemish colour code)
function base10(n) {
  const H = Math.floor(n / 100), T = Math.floor((n % 100) / 10), E = n % 10;
  const wrap = h('div', { class: 'b10' });
  if (H) wrap.append(h('div', { class: 'b10-part' }, times(H, () => h('div', { class: 'flat', 'data-count': 100 }, times(100, () => h('i'))))));
  if (T) wrap.append(h('div', { class: 'b10-part' }, times(T, () => h('div', { class: 'rod', 'data-count': 10 }, times(10, () => h('i'))))));
  if (E) wrap.append(h('div', { class: 'b10-part ones' }, times(E, () => h('div', { class: 'cube', 'data-count': 1 }))));
  return wrap;
}
const cubes = (n) => h('div', { class: 'b10-part ones' }, times(n, () => h('div', { class: 'cube' })));
// a number with its digits in the school colours (H green, T red, E blue)
function placeColored(n) {
  const s = String(n);
  const names = ['E', 'T', 'H'];
  return h('div', { class: 'pcol' }, [...s].map((d, i) => {
    const p = names[s.length - 1 - i];
    return h('span', { class: 'pc-' + p }, d, h('small', null, placeLabel(p)));
  }));
}
function numRow(items) {
  return h('div', { class: 'numrow' }, items.map((x) =>
    h('div', { class: 'numbox' + (x === '?' ? ' q' : '') }, String(x))));
}
// number line with a frog that can hop
function numLine(from, to, { mark = [], frog = null, q = null } = {}) {
  const el = h('div', { class: 'numline' });
  const cells = {};
  for (let i = from; i <= to; i++) {
    const c = h('div', { class: 'nl-cell' + (mark.includes(i) ? ' mark' : '') + (i === q ? ' q' : '') },
      h('span', { class: 'nl-frog' }), h('span', { class: 'nl-num' }, i === q ? '?' : String(i)));
    if (i !== q) c.addEventListener('click', () => { sfx.tap(); sayNumber(i); });
    cells[i] = c;
    el.append(c);
  }
  const setFrog = (i) => {
    Object.values(cells).forEach((c) => c.classList.remove('frog'));
    if (cells[i]) {
      cells[i].classList.add('frog');
      if (cells[i].scrollIntoView) { try { cells[i].scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) { /* ok */ } }
    }
  };
  if (frog != null) setFrog(frog);
  el.hop = async (a, b) => {
    const tok = helpToken;
    Object.values(cells).forEach((c) => c.classList.remove('trail'));
    setFrog(a);
    sayNumber(a);
    await sleep(850);
    const d = b > a ? 1 : -1;
    for (let i = a + d; d > 0 ? i <= b : i >= b; i += d) {
      if (tok !== helpToken) return;
      if (cells[i]) cells[i].classList.add('trail');
      setFrog(i);
      if (voiceOn()) sayNumber(i); else sfx.tap();
      await sleep(850);
    }
  };
  return el;
}
const hopAuto = (a, b) => (v) => { const l = v.querySelector('.numline'); return l && l.hop(a, b); };
// dice faces 1–6
const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
function dice(n) {
  return h('div', { class: 'dice' }, times(9, (i) => (PIPS[n].includes(i) ? h('span', { class: 'pip', 'data-count': 1 }) : h('span'))));
}
// two rows side by side: the leftovers show which row has more
function pairRows(a, b, e) {
  const n = Math.max(a, b, 1), m = Math.min(a, b);
  const row = (k) => h('div', { class: 'pair-row', style: `grid-template-columns:repeat(${n}, 2.3rem)` },
    times(n, (i) => h('span', { class: 'pair-cell' + (i < k && i >= m ? ' extra' : '') }, i < k ? e : '')));
  return h('div', { class: 'pairs' }, row(a), row(b));
}
function cmpOpt(n, e) {
  return h('div', { class: 'cmp-opt' }, h('div', { class: 'cmp-num' }, String(n)), e ? objects(n, e, { tap: false, count: false, small: true }) : null);
}
const cmpBlock = (n) => h('div', { class: 'cmp-b' }, h('div', { class: 'cmp-num' }, String(n)), base10(n));
const twoNums = (a, b) => h('div', { class: 'cmp-hint' }, cmpOpt(a, '🔵'), cmpOpt(b, '🔵'));
function crocVis(a, b) {
  return h('div', { class: 'croc' }, h('span', null, String(a)),
    h('span', { class: 'croc-sign' }, a > b ? '>' : a < b ? '<' : '=', h('span', { class: 'croc-emo' }, '🐊')),
    h('span', null, String(b)));
}
// splitshuis (number house): roof = the whole, two rooms = the parts
function splitHouse(top, a, b) {
  return h('div', { class: 'house' }, h('div', { class: 'roof' }, String(top)),
    h('div', { class: 'rooms' }, h('span', null, String(a)), h('span', { class: b === '?' ? 'q' : '' }, String(b))));
}
function heartsList() {
  return h('div', { class: 'hearts' }, times(5, (i) => h('div', null, `${i + 1} ❤️ ${9 - i}`)));
}
function miniRekenrek() {
  return h('div', { class: 'mini-rr' }, times(2, () => h('div', { class: 'mini-row' }, times(10, (i) => h('i', { class: i < 5 ? 'r' : 'w' })))));
}
// a number from 0 to 10: tap it to see it as stars and on a dice
function numberExplorer(max = 10) {
  const show = h('div', { class: 'nx-show' });
  const btns = times(max + 1, (i) => h('button', { class: 'nx-btn', onclick: () => choose(i) }, String(i)));
  function choose(n) {
    sfx.tap();
    btns.forEach((b, i) => b.classList.toggle('on', i === n));
    show.replaceChildren(h('div', { class: 'nx-big' }, String(n)),
      n ? objects(n, '⭐', { small: true }) : h('div', { class: 'nx-zero' }, tx(L('niets', 'nothing'))),
      n >= 1 && n <= 6 ? dice(n) : null);
    sayNumber(n);
  }
  return h('div', { class: 'nx' }, h('div', { class: 'nx-btns' }, btns), show);
}
// share food between animals, one at a time (lesson demo)
function shareDemo(total, animals, e, { plates: start } = {}) {
  const plates = start ? [...start] : Array(animals.length).fill(0);
  let pile = total - sum(plates);
  const pileEl = h('div', { class: 'pile' });
  const cards = animals.map((a) => {
    const plate = h('div', { class: 'plate' });
    const c = h('div', { class: 'friend' }, h('div', { class: 'animal' }, a), plate);
    c.plate = plate;
    return c;
  });
  const draw = () => {
    pileEl.replaceChildren(...(pile ? times(pile, () => h('span', { class: 'obj' }, e)) : [h('span', { class: 'pile-empty' }, '✔')]));
    cards.forEach((c, j) => c.plate.replaceChildren(...times(plates[j], () => h('span', { class: 'obj' }, e))));
  };
  const el = h('div', { class: 'share' }, pileEl, h('div', { class: 'friends' }, cards));
  el.run = async () => {
    const tok = helpToken;
    pile = total; plates.fill(0); draw();
    let j = 0;
    while (pile > 0) {
      await sleep(700);
      if (tok !== helpToken) return;
      pile--; plates[j]++;
      sfx.tap();
      draw();
      j = (j + 1) % animals.length;
    }
  };
  draw();
  return el;
}

// Rekenrek (bead rack): rows of 10 beads (5 red, 5 white). Tap a bead to slide it.
function Rekenrek({ rows = 2, values, interactive = true, onChange } = {}) {
  const vals = values ? [...values] : Array(rows).fill(0);
  const el = h('div', { class: 'rekenrek' + (interactive ? ' interactive' : '') });
  const beads = [];
  for (let r = 0; r < rows; r++) {
    const row = h('div', { class: 'rr-row' }, h('div', { class: 'rr-wire' }));
    beads[r] = [];
    for (let i = 0; i < 10; i++) {
      const b = h('div', { class: 'bead ' + (i < 5 ? 'red' : 'white'), style: `--i:${i}`, 'data-count': !interactive && i < vals[r] ? 1 : null });
      if (interactive) {
        b.addEventListener('click', () => {
          vals[r] = i < vals[r] ? i : i + 1;
          sfx.tap();
          layout();
          if (onChange) onChange([...vals]);
        });
      }
      beads[r].push(b);
      row.append(b);
    }
    el.append(row);
  }
  function layout() {
    beads.forEach((list, r) => list.forEach((b, i) => b.classList.toggle('left', i < vals[r])));
  }
  layout();
  el.getValues = () => [...vals];
  el.reset = () => { vals.fill(0); layout(); };
  return el;
}
function liveRekenrek(onReset) {
  const num = h('div', { class: 'live-num' }, '0');
  let t;
  const rr = Rekenrek({
    rows: 2, onChange: (v) => {
      const n = sum(v);
      num.textContent = v[1] ? `${v[0]} + ${v[1]} = ${n}` : String(n);
      clearTimeout(t);
      t = setTimeout(() => sayNumber(n), 450);
    },
  });
  const reset = h('button', { class: 'big-btn reset', onclick: () => { rr.reset(); num.textContent = '0'; if (onReset) onReset(); } },
    tx(L('🔄 Alles terug', '🔄 Reset'), true));
  return h('div', { class: 'stack' }, num, rr, reset);
}

// Telraam (abacus) with H, T, E rods. 10 beads are exchanged automatically.
const PLACE_VALUE = { H: 100, T: 10, E: 1 };
const UP = { E: 'T', T: 'H' };
const placeLabel = (p) => (p === 'E' && state.display === 'en' ? 'O' : p); // English: Hundreds, Tens, Ones
function Telraam({ places = ['T', 'E'], values = {}, interactive = true, maxTotal = 200, onChange } = {}) {
  const vals = Object.assign({ H: 0, T: 0, E: 0 }, values);
  const el = h('div', { class: 'telraam' });
  const rods = {};
  const total = () => vals.H * 100 + vals.T * 10 + vals.E;
  for (const p of places) {
    rods[p] = h('div', { class: 'tr-rod' });
    const col = h('div', { class: 'tr-col' }, rods[p], h('div', { class: 'tr-label ' + p }, placeLabel(p)));
    if (interactive) {
      col.append(h('div', { class: 'tr-btns' },
        h('button', { class: 'tr-btn plus', 'aria-label': '+', onclick: () => add(p, 1) }, '+'),
        h('button', { class: 'tr-btn min', 'aria-label': '−', onclick: () => add(p, -1) }, '−')));
    }
    el.append(col);
  }
  function draw() {
    for (const p of places) {
      rods[p].replaceChildren(...times(vals[p], () => h('div', { class: 'tr-bead ' + p, 'data-count': interactive ? null : PLACE_VALUE[p] })));
    }
  }
  function inc(p) {
    if (vals[p] < 9) { vals[p]++; return true; }
    const up = UP[p];
    if (!up || !places.includes(up) || !inc(up)) return false;
    vals[p] = 0;
    return true;
  }
  function add(p, d) {
    let exchanged = false;
    if (d < 0) {
      if (vals[p] === 0) { sfx.bad(); return; }
      vals[p]--;
      sfx.tap();
    } else {
      if (total() + PLACE_VALUE[p] > maxTotal) { sfx.bad(); speak(L('Hoger gaat niet.', 'It can not go higher.')); return; }
      const wasFull = vals[p] === 9;
      if (!inc(p)) { sfx.bad(); speak(L('Er passen maar 9 kralen op een staaf.', 'Only 9 beads fit on a rod.')); return; }
      if (wasFull) {
        exchanged = true;
        sfx.good();
        speak(p === 'E' ? L('10 eenheden worden 1 tiental!', '10 ones become 1 ten!')
          : L('10 tientallen worden 1 honderdtal!', '10 tens become 1 hundred!'));
      } else sfx.tap();
    }
    draw();
    if (onChange) onChange(total(), exchanged);
  }
  draw();
  el.getValue = total;
  el.reset = () => { vals.H = vals.T = vals.E = 0; draw(); };
  return el;
}
function liveTelraam(places = ['H', 'T', 'E']) {
  const num = h('div', { class: 'live-num' }, '0');
  const parts = h('div', { class: 'live-small' }, tx(placeWords(0)));
  let t;
  const tr = Telraam({
    places, maxTotal: places.includes('H') ? 200 : 99, onChange: (n, exchanged) => {
      num.textContent = n;
      parts.replaceChildren(tx(placeWords(n)));
      clearTimeout(t);
      if (!exchanged) t = setTimeout(() => sayNumber(n), 450);
    },
  });
  const reset = h('button', {
    class: 'big-btn reset', onclick: () => { tr.reset(); num.textContent = '0'; parts.replaceChildren(tx(placeWords(0))); },
  }, tx(L('🔄 Alles terug', '🔄 Reset'), true));
  return h('div', { class: 'stack' }, num, parts, tr, reset);
}

function checkBtn(onclick) {
  return h('button', { class: 'check-btn', onclick }, tx(L('✔ Klaar', '✔ Done'), true));
}
const hearPrompt = (n) => ({
  prompt: L('👂 Welk getal hoor je?', '👂 Which number do you hear?'),
  promptNoVoice: L(`Tik op ${n}.`, `Tap ${n}.`),
  say: L(`Tik op het getal ${n}.`, `Tap the number ${n}.`),
  hintSay: L(`Luister goed: ${n}. Nog eens: ${n}.`, `Listen carefully: ${n}. Once more: ${n}.`),
  after: L(`Dat is ${n}.`, `That is ${n}.`),
});

// ---------- question generators ----------
// A question can have:
//   prompt/say (text + spoken), eq (sum shown big), visual, choices + answer, or custom(vis, api, ans)
//   after (spoken when right), hint() (extra picture for 💡), hintSay, hop [from,to] (frog on the number line), noCount

function genTellen(level) {
  const max = [5, 10, 20][level - 1], min = [1, 3, 8][level - 1];
  const t = pick(level === 3 ? ['tel', 'tel', 'tel', 'hoor', 'maak'] : ['tel', 'tel', 'hoor', 'dobbel', 'maak']);
  const [e, name] = pick(THINGS);
  if (t === 'hoor') {
    const n = rnd(min, max);
    return { ...hearPrompt(n), choices: numChoices(n, { min: 1, max: max + 3, near: [swapDigits(n), n + 1, n - 1] }), answer: n };
  }
  if (t === 'dobbel') {
    if (level === 1) {
      const n = rnd(1, 6);
      return {
        prompt: L('🎲 Hoeveel stippen?', '🎲 How many dots?'),
        say: L('Hoeveel stippen zie je op de dobbelsteen?', 'How many dots do you see on the dice?'),
        visual: dice(n), choices: numChoices(n, { min: 1, max: 6, spread: 2 }), answer: n,
        after: L(`${n} stippen.`, `${n} dots.`), hintSay: L('We tellen de stippen samen.', "Let's count the dots together."),
      };
    }
    const a = rnd(1, 6), b = rnd(1, 6), n = a + b;
    return {
      prompt: L('🎲🎲 Hoeveel stippen samen?', '🎲🎲 How many dots altogether?'),
      say: L('Twee dobbelstenen. Hoeveel stippen zijn het samen?', 'Two dice. How many dots altogether?'),
      visual: h('div', { class: 'dice-row' }, dice(a), dice(b)),
      choices: numChoices(n, { min: 2, max: 12, spread: 2 }), answer: n,
      after: L(`${a} en ${b}: samen ${n}.`, `${a} and ${b}: ${n} altogether.`),
      hintSay: L(`Begin bij ${Math.max(a, b)} en tel verder.`, `Start at ${Math.max(a, b)} and count on.`),
    };
  }
  if (t === 'maak') {
    const n = level === 1 ? rnd(1, 5) : level === 2 ? rnd(3, 8) : rnd(6, 12);
    const total = Math.min(n + rnd(2, 4), level === 1 ? 8 : 15);
    return {
      key: 'maak' + n + e,
      prompt: L(`Tik op ${n} ${name.nl}. ${e}`, `Tap ${n} ${name.en}. ${e}`),
      say: L(`Tik op ${n} ${name.nl}. Tel hardop mee. Tik dan op klaar.`, `Tap ${n} ${name.en}. Count out loud. Then tap done.`),
      after: L(`Ja, ${n} ${name.nl}!`, `Yes, ${n} ${name.en}!`),
      hintSay: L(`Tik er één en zeg 1. Dan de volgende: 2. Stop bij ${n}. Tik nog eens om er één weg te doen.`,
        `Tap one and say 1. Then the next one: 2. Stop at ${n}. Tap again to take one away.`),
      custom(vis, api, ans) {
        const pool = objects(total, e, { tap: false, count: false, small: total > 10 });
        const objs = [...pool.querySelectorAll('.obj')];
        const order = [];
        const mark = () => objs.forEach((o) => {
          const i = order.indexOf(o);
          o.classList.toggle('counted', i >= 0);
          if (i >= 0) o.dataset.n = i + 1; else delete o.dataset.n;
        });
        objs.forEach((o) => o.addEventListener('click', () => {
          if (api.isLocked()) return;
          const i = order.indexOf(o);
          if (i >= 0) order.splice(i, 1); else { order.push(o); sayNumber(order.length); }
          sfx.tap();
          mark();
        }));
        vis.append(pool);
        ans.append(checkBtn(() => {
          if (api.isLocked()) return;
          if (order.length === n) api.correct();
          else api.wrong(L(`Je hebt er ${order.length}. We zoeken ${n}.`, `You have ${order.length}. We need ${n}.`));
        }));
      },
    };
  }
  const n = rnd(min, max);
  return {
    prompt: L(`Hoeveel ${name.nl} zie je? ${e}`, `How many ${name.en} do you see? ${e}`),
    say: L(`Hoeveel ${name.nl} zie je? Tik erop en tel mee.`, `How many ${name.en} do you see? Tap them and count along.`),
    visual: objects(n, e, { small: n > 10 }),
    choices: numChoices(n, { min: 1, max: max + 2, spread: 2 }), answer: n,
    after: L(`Het zijn er ${n}.`, `There are ${n}.`),
    hintSay: L('We tellen samen. Elk ding één keer.', "Let's count together. Each one once."),
  };
}

function genVergelijk(level) {
  const types = level === 1 ? ['meer', 'meer', 'minder', 'getal', 'erna']
    : level === 2 ? ['meer', 'minder', 'getal', 'erna', 'ervoor', 'teken']
      : ['getal', 'getal', 'erna', 'ervoor', 'teken', 'teken', 'drie'];
  const t = pick(types);
  if (t === 'meer' || t === 'minder') {
    const lim = level === 1 ? 6 : 10;
    const a = rnd(1, lim), b = Math.random() < 0.2 ? a : rnd(1, lim);
    const [e, name] = pick(THINGS);
    const meer = t === 'meer';
    const answer = a === b ? '=' : (meer === (a > b) ? 'L' : 'R');
    const hi = Math.max(a, b), lo = Math.min(a, b);
    return {
      key: `${t}${a}-${b}`,
      prompt: meer ? L(`Waar zijn er meer? ${e}`, `Where are there more? ${e}`) : L(`Waar zijn er minder? ${e}`, `Where are there fewer? ${e}`),
      say: meer ? L(`Waar zijn er meer ${name.nl}? Of zijn het er evenveel?`, `Where are there more ${name.en}? Or is it the same?`)
        : L(`Waar zijn er minder ${name.nl}? Of zijn het er evenveel?`, `Where are there fewer ${name.en}? Or is it the same?`),
      choices: [
        { node: objects(a, e, { tap: false, count: false, small: true }), val: 'L' },
        { node: objects(b, e, { tap: false, count: false, small: true }), val: 'R' },
        { node: L('⚖️ Evenveel', '⚖️ The same'), val: '=' },
      ],
      answer,
      after: a === b ? L(`Allebei ${a}. Evenveel!`, `Both ${a}. The same!`)
        : meer ? L(`${hi} is meer dan ${lo}.`, `${hi} is more than ${lo}.`) : L(`${lo} is minder dan ${hi}.`, `${lo} is fewer than ${hi}.`),
      hint: () => pairRows(a, b, e), noCount: true,
      hintSay: L('Zet ze naast elkaar. Waar blijven er over? Daar zijn er meer.', 'Put them side by side. Where are some left over? That side has more.'),
    };
  }
  if (t === 'getal') {
    const top = level === 1 ? 10 : level === 2 ? 20 : 199;
    let a, b;
    if (level === 1) { a = rnd(1, 10); do { b = rnd(1, 10); } while (b === a); }
    else {
      a = level === 2 ? rnd(1, 20) : (Math.random() < 0.65 ? rnd(10, 99) : rnd(100, 199));
      const sw = swapDigits(a);
      b = sw != null && sw <= top && Math.random() < 0.5 ? sw : a + pick([-1, 1]) * rnd(1, level === 2 ? 6 : 15);
      if (b < 0 || b === a || b > top) b = a > 1 ? a - 1 : a + 1;
    }
    const small = Math.random() < 0.4;
    const ans = small ? Math.min(a, b) : Math.max(a, b);
    return {
      prompt: small ? L('Welk getal is het kleinst? 🐭', 'Which number is the smallest? 🐭') : L('Welk getal is het grootst? 🐘', 'Which number is the biggest? 🐘'),
      say: small ? L(`Wat is het kleinst: ${a} of ${b}?`, `Which is smaller: ${a} or ${b}?`) : L(`Wat is het grootst: ${a} of ${b}?`, `Which is bigger: ${a} or ${b}?`),
      choices: level === 1 ? [{ node: cmpOpt(a, '🔵'), val: a }, { node: cmpOpt(b, '🔵'), val: b }] : shuffle([a, b]),
      answer: ans,
      after: small ? L(`${ans} is kleiner dan ${Math.max(a, b)}.`, `${ans} is smaller than ${Math.max(a, b)}.`)
        : L(`${ans} is groter dan ${Math.min(a, b)}.`, `${ans} is bigger than ${Math.min(a, b)}.`),
      hint: level === 1 ? () => pairRows(a, b, '🔵') : () => h('div', { class: 'cmp-hint' }, cmpBlock(a), cmpBlock(b)), noCount: true,
      hintSay: level === 1 ? L('Meer bolletjes is een groter getal.', 'More dots means a bigger number.')
        : L('Kijk eerst naar de grootste blokken. Wie heeft meer staven, of een plaat van 100?', 'Look at the biggest blocks first. Who has more rods, or a plate of 100?'),
    };
  }
  if (t === 'erna' || t === 'ervoor') {
    const top = level === 1 ? 10 : level === 2 ? 20 : 199;
    const after = t === 'erna';
    const n = after ? rnd(level === 3 ? 20 : 1, top - 1) : rnd(level === 3 ? 21 : 2, top);
    const ans = after ? n + 1 : n - 1;
    return {
      prompt: after ? L(`Welk getal komt na ${n}? ➡️`, `Which number comes after ${n}? ➡️`) : L(`Welk getal komt voor ${n}? ⬅️`, `Which number comes before ${n}? ⬅️`),
      say: after ? L(`Welk getal komt na ${n}? Dat is 1 meer.`, `Which number comes after ${n}? That is 1 more.`)
        : L(`Welk getal komt voor ${n}? Dat is 1 minder.`, `Which number comes before ${n}? That is 1 less.`),
      visual: numRow(after ? [n, '?'] : ['?', n]),
      choices: numChoices(ans, { min: 0, max: top + 1, near: [n, after ? n + 2 : n - 2, swapDigits(ans), ans + 10] }),
      answer: ans,
      after: after ? L(`Na ${n} komt ${ans}.`, `After ${n} comes ${ans}.`) : L(`Voor ${n} komt ${ans}.`, `Before ${n} comes ${ans}.`),
      hint: () => numLine(Math.max(0, n - 3), n + 3, { frog: n, q: ans }), hop: [n, ans],
      hintSay: after ? L('Spring 1 verder op de getallenlijn.', 'Jump 1 forward on the number line.') : L('Spring 1 terug op de getallenlijn.', 'Jump 1 back on the number line.'),
    };
  }
  if (t === 'teken') {
    const top = level === 2 ? 20 : 199;
    const a = rnd(level === 2 ? 1 : 10, top);
    let b;
    const r = Math.random();
    if (r < 0.15) b = a;
    else if (r < 0.5 && swapDigits(a) != null && swapDigits(a) <= top) b = swapDigits(a);
    else b = Math.max(0, Math.min(top, a + pick([-1, 1]) * rnd(1, 12)));
    if (b === a && r >= 0.15) b = a + 1 <= top ? a + 1 : a - 1;
    const ans = a > b ? '>' : a < b ? '<' : '=';
    return {
      key: `t${a}-${b}`,
      prompt: L('🐊 Welk teken past?', '🐊 Which sign fits?'), eq: `${a} ? ${b}`,
      say: L(`${a} en ${b}. Is ${a} groter, kleiner of evenveel? De krokodil hapt naar het grootste getal.`,
        `${a} and ${b}. Is ${a} bigger, smaller or the same? The crocodile bites the bigger number.`),
      choices: ['<', '=', '>'].map((s) => ({ node: h('span', { class: 'sign' }, s), val: s })), answer: ans,
      after: ans === '>' ? L(`${a} is groter dan ${b}.`, `${a} is bigger than ${b}.`)
        : ans === '<' ? L(`${a} is kleiner dan ${b}.`, `${a} is smaller than ${b}.`) : L(`${a} is evenveel als ${b}.`, `${a} is the same as ${b}.`),
      hint: () => (a <= 10 && b <= 10 ? pairRows(a, b, '🔵') : h('div', { class: 'cmp-hint' }, cmpBlock(a), cmpBlock(b))),
      noCount: true,
      hintSay: L('De open bek van de krokodil wijst naar het grootste getal. Het puntje wijst naar het kleinste.',
        'The open mouth of the crocodile faces the bigger number. The point faces the smaller one.'),
    };
  }
  // three numbers: biggest or smallest
  const base = rnd(15, 180);
  const set = new Set([base]);
  if (swapDigits(base) != null && swapDigits(base) <= 199) set.add(swapDigits(base));
  while (set.size < 3) set.add(Math.max(1, Math.min(199, base + rnd(-30, 30))));
  const arr = shuffle([...set].slice(0, 3));
  const big = Math.random() < 0.5;
  const ans = big ? Math.max(...arr) : Math.min(...arr);
  return {
    prompt: big ? L('Welk getal is het grootst? 🐘', 'Which number is the biggest? 🐘') : L('Welk getal is het kleinst? 🐭', 'Which number is the smallest? 🐭'),
    say: big ? L(`Welk getal is het grootst: ${arr.join(', ')}?`, `Which number is the biggest: ${arr.join(', ')}?`)
      : L(`Welk getal is het kleinst: ${arr.join(', ')}?`, `Which number is the smallest: ${arr.join(', ')}?`),
    choices: arr, answer: ans,
    after: big ? L(`${ans} is het grootst.`, `${ans} is the biggest.`) : L(`${ans} is het kleinst.`, `${ans} is the smallest.`),
    hintSay: L('Kijk eerst naar de honderdtallen, dan naar de tientallen, dan naar de eenheden.', 'Look at the hundreds first, then the tens, then the ones.'),
  };
}

function genGetallen(level) {
  const max = [20, 100, 200][level - 1];
  const t = pick(level === 1 ? ['hoor', 'blokken', 'tussen', 'sprong'] : ['hoor', 'blokken', 'tussen', 'sprong', 'tiental']);
  const n = level === 3 ? (Math.random() < 0.75 ? rnd(100, 199) : rnd(20, 99)) : rnd(level === 1 ? 1 : 11, max);
  switch (t) {
    case 'hoor':
      return { ...hearPrompt(n), choices: numChoices(n, { min: 0, max, near: [swapDigits(n), n + 1, n - 1, n + 10, n - 10] }), answer: n };
    case 'blokken': {
      const m = level === 1 ? rnd(10, 20) : n;
      const w = placeWords(m);
      return {
        prompt: L('Welk getal is dit? 🧱', 'What number is this? 🧱'),
        say: L('Welk getal zie je hier? Tel de staven en de blokjes.', 'What number do you see? Count the rods and the cubes.'),
        visual: base10(m),
        choices: numChoices(m, { min: 0, max, near: [swapDigits(m), m + 10, m - 10, m + 1, m - 1] }),
        answer: m, after: L(`Het is ${m}: ${w.nl}.`, `It is ${m}: ${w.en}.`),
        hintSay: L('Een plaat is 100, een staaf is 10, een blokje is 1. We tellen samen.', 'A plate is 100, a rod is 10, a cube is 1. Let\'s count together.'),
      };
    }
    case 'tussen': {
      const m = Math.max(1, Math.min(max - 1, n));
      return {
        prompt: L('Welk getal ontbreekt?', 'Which number is missing?'),
        say: L(`Welk getal komt tussen ${m - 1} en ${m + 1}?`, `Which number comes between ${m - 1} and ${m + 1}?`),
        visual: numRow([m - 1, '?', m + 1]),
        choices: numChoices(m, { min: 0, max, near: [m - 1, m + 1, swapDigits(m), m + 10, m - 10] }),
        answer: m, after: `${m - 1}, ${m}, ${m + 1}.`,
        hint: () => numLine(Math.max(0, m - 3), m + 3, { frog: m - 1, q: m }), hop: [m - 1, m],
        hintSay: L(`Tel verder vanaf ${m - 1}.`, `Count on from ${m - 1}.`),
      };
    }
    case 'tiental': {
      const m = level === 2 ? rnd(11, 99) : rnd(100, 199);
      const T = Math.floor((m % 100) / 10), E = m % 10;
      const askT = Math.random() < 0.6;
      const w = placeWords(m);
      return {
        prompt: askT ? L(`Hoeveel tientallen (T) in ${m}?`, `How many tens (T) in ${m}?`) : L(`Hoeveel eenheden (E) in ${m}?`, `How many ones (O) in ${m}?`),
        say: askT ? L(`Hoeveel tientallen zitten er in ${m}? Tel de rode staven.`, `How many tens are in ${m}? Count the red rods.`)
          : L(`Hoeveel eenheden zitten er in ${m}? Tel de blauwe blokjes.`, `How many ones are in ${m}? Count the blue cubes.`),
        visual: h('div', { class: 'stack' }, placeColored(m), base10(m)),
        choices: numChoices(askT ? T : E, { min: 0, max: 9, near: [askT ? E : T, (askT ? T : E) + 1] }),
        answer: askT ? T : E, after: L(`${m} is ${w.nl}.`, `${m} is ${w.en}.`), noCount: true,
        hintSay: askT ? L('De rode staven zijn de tientallen.', 'The red rods are the tens.') : L('De blauwe blokjes zijn de eenheden.', 'The blue cubes are the ones.'),
      };
    }
    default: { // count on in jumps
      let step, s;
      if (level === 1) { step = pick([1, 1, 2]); s = rnd(0, 20 - 3 * step); }
      else if (level === 2) { step = pick([10, 10, 5, 2]); s = step * rnd(0, Math.floor(max / step) - 4); }
      else { step = pick([10, 10, 1, 5]); s = step === 1 ? rnd(95, 195) : step * rnd(Math.ceil(70 / step), Math.floor(200 / step) - 3); }
      const seq = [s, s + step, s + 2 * step];
      const ans = s + 3 * step;
      const list = seq.join(', ');
      return {
        prompt: L('🦘 Tel verder!', '🦘 Keep counting!'),
        say: L(`Tel verder: ${list}. Wat komt er dan?`, `Keep counting: ${list}. What comes next?`),
        visual: numRow([...seq, '?']),
        choices: numChoices(ans, { min: 0, max, near: [ans + step, ans - step, ans + 1, ans + 10, swapDigits(ans)] }),
        answer: ans, after: L(`${list}, ${ans}. Sprongen van ${step}.`, `${list}, ${ans}. Jumps of ${step}.`),
        hintSay: step === 1 ? L('Er komt telkens 1 bij.', 'Each time it is 1 more.') : L(`Er komt telkens ${step} bij.`, `Each time it is ${step} more.`),
      };
    }
  }
}

function genPlus(level) {
  const kind = level === 1 ? pick(['story', 'story', 'dice']) : level === 2 ? pick(['story', 'line', 'frame']) : pick(['frame', 'frame', 'line', 'mis']);
  let a, b;
  if (level === 1) { a = rnd(1, 4); b = rnd(1, 5 - a); }
  else if (level === 2) { a = rnd(1, 9); b = rnd(1, Math.min(kind === 'line' ? 5 : 9, 10 - a)); }
  else if (kind === 'line') { a = rnd(8, 15); b = rnd(2, Math.min(6, 20 - a)); }
  else { a = rnd(5, 10); b = rnd(Math.max(1, 11 - a), Math.min(10, 20 - a)); }
  const s = a + b;
  const base = {
    eq: `${a} + ${b} = ?`, answer: s,
    choices: numChoices(s, { min: 0, max: 20, near: [s + 1, s - 1, s + 2] }),
    after: L(`${a} plus ${b} is ${s}.`, `${a} plus ${b} equals ${s}.`),
  };
  if (kind === 'story') {
    const [e, name, verb] = pick(PLUS_STORY);
    const v = fill(verb, { b });
    return {
      ...base,
      prompt: L(`Hoeveel ${name.nl} samen? ${e}`, `How many ${name.en} altogether? ${e}`),
      say: L(`Er zijn ${a} ${name.nl}. ${v.nl} Hoeveel zijn het er nu samen? ${a} plus ${b}.`,
        `There are ${a} ${name.en}. ${v.en} How many are there now? ${a} plus ${b}.`),
      visual: sumvis(a, b, e), hintSay: L('Plus is erbij. Tel ze allemaal samen.', 'Plus means adding. Count them all together.'),
    };
  }
  if (kind === 'dice') {
    return {
      ...base,
      prompt: L('🎲 Hoeveel stippen samen?', '🎲 How many dots altogether?'),
      say: L(`${a} stippen plus ${b} stippen. Hoeveel samen?`, `${a} dots plus ${b} dots. How many altogether?`),
      visual: h('div', { class: 'sumvis' }, dice(a), h('div', { class: 'op' }, '+'), dice(b)),
      hintSay: L('Tel alle stippen samen.', 'Count all the dots together.'),
    };
  }
  if (kind === 'line') {
    return {
      ...base,
      prompt: L('🐸 Waar landt de kikker?', '🐸 Where does the frog land?'),
      say: L(`De kikker staat op ${a}. Hij springt ${b} keer verder. Waar landt hij? ${a} plus ${b}.`,
        `The frog is on ${a}. It jumps ${b} times forward. Where does it land? ${a} plus ${b}.`),
      visual: numLine(Math.max(0, a - 1), s + 2, { frog: a }), hop: [a, s],
      hintSay: L(`Begin op ${a} en spring ${b} keer verder.`, `Start on ${a} and jump ${b} times forward.`),
    };
  }
  if (kind === 'frame') {
    return {
      ...base,
      prompt: L('Hoeveel bolletjes samen? 🔴🔵', 'How many dots altogether? 🔴🔵'),
      say: L(`${a} rode bolletjes plus ${b} blauwe. Hoeveel samen?`, `${a} red dots plus ${b} blue ones. How many altogether?`),
      visual: frameDots(a, b),
      hintSay: s > 10 ? L('Een vol tienkader is 10. Tel dan verder.', 'A full ten frame is 10. Then count on.') : L('Tel de bolletjes samen.', 'Count the dots together.'),
    };
  }
  // missing number: 7 + ? = 12
  return {
    eq: `${a} + ? = ${s}`, answer: b,
    choices: numChoices(b, { min: 0, max: 10, near: [b + 1, b - 1, s] }),
    prompt: L('Hoeveel moet er nog bij? 🤔', 'How many more are needed? 🤔'),
    say: L(`${a} plus hoeveel is ${s}?`, `${a} plus what makes ${s}?`),
    visual: tenFrames(times(a, () => ({ c: 'a' }))),
    after: L(`${a} plus ${b} is ${s}.`, `${a} plus ${b} equals ${s}.`),
    hint: () => numLine(a, s + 1, { frog: a }), hop: [a, s],
    hintSay: L(`Tel verder vanaf ${a} tot ${s}. Hoeveel sprongen?`, `Count on from ${a} to ${s}. How many jumps?`),
  };
}

function genMin(level) {
  const kind = level === 1 ? 'story' : level === 2 ? pick(['story', 'story', 'line']) : pick(['frame', 'frame', 'line']);
  let a, b;
  if (level === 1) { a = rnd(2, 5); b = rnd(1, a); }
  else if (level === 2) { a = rnd(4, 10); b = rnd(1, Math.min(kind === 'line' ? 5 : 9, a - 1)); }
  else if (kind === 'line') { a = rnd(11, 20); b = rnd(2, 6); }
  else { a = rnd(11, 20); b = rnd(2, a - 2); }
  const d = a - b;
  const base = {
    eq: `${a} − ${b} = ?`, answer: d,
    choices: numChoices(d, { min: 0, max: 20, near: [d + 1, d - 1, a + b > 20 ? d + 2 : a + b] }),
    after: L(`${a} min ${b} is ${d}.`, `${a} minus ${b} equals ${d}.`),
  };
  if (kind === 'story') {
    const [e, name, verb] = pick(MIN_STORY);
    const v = fill(verb, { b });
    return {
      ...base,
      prompt: L(`Hoeveel blijven er over? ${e}`, `How many are left? ${e}`),
      say: L(`Er zijn ${a} ${name.nl}. ${v.nl} Hoeveel blijven er over? ${a} min ${b}.`,
        `There are ${a} ${name.en}. ${v.en} How many are left? ${a} minus ${b}.`),
      visual: objects(a, e, { gone: b }),
      hintSay: L('Min is weg doen. Tel alleen wat er nog is.', 'Minus means taking away. Count only the ones that are still there.'),
    };
  }
  if (kind === 'line') {
    return {
      ...base,
      prompt: L('🐸 Spring terug! Waar landt de kikker?', '🐸 Jump back! Where does the frog land?'),
      say: L(`De kikker staat op ${a}. Hij springt ${b} keer terug. Waar landt hij? ${a} min ${b}.`,
        `The frog is on ${a}. It jumps ${b} times back. Where does it land? ${a} minus ${b}.`),
      visual: numLine(Math.max(0, d - 1), a + 1, { frog: a }), hop: [a, d],
      hintSay: L(`Begin op ${a} en spring ${b} keer terug.`, `Start on ${a} and jump ${b} times back.`),
    };
  }
  return {
    ...base,
    prompt: L('Hoeveel blijven er over?', 'How many are left?'),
    say: L(`${a} min ${b}. ${b} bolletjes zijn weg. Hoeveel blijven er over?`, `${a} minus ${b}. ${b} dots are gone. How many are left?`),
    visual: minFrame(a, b),
    hintSay: L('Tel de bolletjes die niet doorgestreept zijn.', 'Count the dots that are not crossed out.'),
  };
}

function genKeer(level) {
  let n, k;
  if (level === 1) { n = pick([2, 2, 3]); k = rnd(1, 4); }
  else if (level === 2) { n = pick([2, 5, 10]); k = rnd(1, 5); }
  else { n = pick([2, 3, 4, 5, 10]); k = rnd(2, n === 10 ? 5 : 6); }
  const p = n * k;
  const [e, name, conts, cont1, ce] = pick(KEER_SET);
  const c = k === 1 ? cont1 : conts;
  const plusRow = times(k, () => n).join(' + ');
  return {
    prompt: L(`${k} ${c.nl} met ${n} ${name.nl}. Hoeveel samen? ${e}`, `${k} ${c.en} with ${n} ${name.en}. How many altogether? ${e}`),
    eq: `${k} × ${n} = ?`,
    say: L(`${k} ${c.nl} met elk ${n} ${name.nl}. ${k} keer ${n}. Hoeveel zijn het er samen?`,
      `${k} ${c.en} with ${n} ${name.en} each. ${k} times ${n}. How many altogether?`),
    visual: h('div', { class: 'stack' }, groupsVis(k, n, e, ce), level === 1 && k > 1 ? h('div', { class: 'repeat' }, plusRow) : null),
    choices: numChoices(p, { min: 0, max: 100, near: [p + n, p - n, p + 1, p - 1, k + n] }), answer: p,
    after: L(`${k} keer ${n} is ${p}.`, `${k} times ${n} equals ${p}.`),
    hintSay: k > 1 ? L(`Tel met sprongen van ${n}. ${plusRow}.`, `Count in jumps of ${n}. ${plusRow}.`) : L(`1 groepje van ${n} is ${n}.`, `1 group of ${n} is ${n}.`),
  };
}

function genDelen(level) {
  const k = level === 1 ? 2 : level === 2 ? pick([2, 3]) : rnd(2, 5);
  const per = level === 1 ? rnd(1, 3) : level === 2 ? rnd(1, 4) : rnd(2, Math.min(5, Math.floor(20 / k)));
  const total = k * per;
  const [e, name] = pick(FOODS);
  const animals = shuffle(ANIMALS).slice(0, k);
  return {
    key: `d${total}:${k}`, eq: `${total} : ${k} = ?`, answer: per,
    prompt: L(`Verdeel ${total} ${name.nl} eerlijk. ${e}`, `Share ${total} ${name.en} fairly. ${e}`),
    say: L(`Verdeel ${total} ${name.nl} eerlijk over ${k} dieren. Tik op een dier om het er één te geven.`,
      `Share ${total} ${name.en} fairly between ${k} animals. Tap an animal to give it one.`),
    after: L(`${total} gedeeld door ${k} is ${per}. Iedereen krijgt ${per}.`,
      `${total} divided by ${k} equals ${per}. Everyone gets ${per}.`),
    custom(vis, api, ans) {
      let pile = total, phase = 1;
      const plates = Array(k).fill(0);
      const pileEl = h('div', { class: 'pile' });
      const cards = animals.map((a, j) => {
        const plate = h('div', { class: 'plate' });
        const card = h('button', { class: 'friend', onclick: () => give(j) }, h('div', { class: 'animal' }, a), plate);
        card.plate = plate;
        return card;
      });
      vis.append(h('div', { class: 'share' }, pileEl, h('div', { class: 'friends' }, cards)));
      const again = h('button', {
        class: 'big-btn reset', onclick: () => {
          if (phase !== 1) return;
          pile = total; plates.fill(0); sfx.tap(); draw();
        },
      }, tx(L('🔄 Opnieuw', '🔄 Start over'), true));
      ans.append(again);
      function draw() {
        pileEl.replaceChildren(...(pile ? times(pile, () => h('span', { class: 'obj' }, e))
          : [h('span', { class: 'pile-empty' }, '✔')]));
        cards.forEach((c, j) => c.plate.replaceChildren(...times(plates[j], () =>
          h('span', { class: 'obj', onclick: (ev) => { ev.stopPropagation(); takeBack(j); } }, e))));
      }
      function give(j) {
        if (phase !== 1 || !pile) return;
        pile--; plates[j]++;
        sfx.tap();
        draw();
        if (!pile) check();
      }
      function takeBack(j) {
        if (phase !== 1) return;
        plates[j]--; pile++;
        sfx.tap();
        draw();
      }
      function check() {
        if (plates.every((p) => p === per)) {
          phase = 2;
          again.remove();
          cards.forEach((c) => c.classList.add('done'));
          api.setPrompt(L('Hoeveel krijgt elk dier?', 'How many does each animal get?'),
            L(`Eerlijk verdeeld! Hoeveel ${name.nl} krijgt elk dier?`, `Fair share! How many ${name.en} does each animal get?`));
          renderChoices(numChoices(per, { min: 1, max: Math.max(6, per + 3), near: [per + 1, per - 1, k] }), per, ans, api);
        } else {
          api.wrong(L('Oei, dat is niet eerlijk! Iedereen moet evenveel krijgen.',
            'Oops, that is not fair! Everyone must get the same amount.'));
          cards.forEach((c) => { c.classList.remove('unfair'); void c.offsetWidth; c.classList.add('unfair'); });
        }
      }
      // 💡 help: start again and show one round: one for each animal
      api.setHelp(async () => {
        if (phase !== 1) return;
        pile = total; plates.fill(0); draw();
        await speak(L('Kijk: om de beurt krijgt elk dier er één.', 'Look: taking turns, each animal gets one.'));
        const tok = helpToken;
        for (let j = 0; j < k; j++) {
          await sleep(650);
          if (tok !== helpToken || phase !== 1) return;
          give(j);
        }
        if (phase === 1) speak(L('Doe jij nu verder? Weer één voor elk dier.', 'Now you carry on. Again one for each animal.'));
      });
      draw();
    },
  };
}

function genRekenrek(level) {
  const rows = level === 1 ? 1 : 2;
  const t = level === 3 ? pick(['maak', 'som', 'som']) : pick(['maak', 'lees']);
  if (t === 'maak') {
    const n = level === 1 ? rnd(1, 10) : rnd(level === 2 ? 6 : 11, 20);
    return {
      key: 'maak' + n,
      prompt: L(`Maak ${n} op het rekenrek.`, `Make ${n} on the bead rack.`),
      say: L(`Maak ${n}. Tik op de kralen om ze naar links te schuiven. Tik dan op klaar.`,
        `Make ${n}. Tap the beads to slide them to the left. Then tap done.`),
      after: L(`Je maakte ${n}.`, `You made ${n}.`),
      hintSay: n > 10 ? L(`Tip: een hele rij is 10. Schuif de bovenste rij helemaal, en dan nog ${n - 10} onderaan.`,
        `Tip: a whole row is 10. Slide the whole top row, then ${n - 10} more below.`)
        : n >= 5 ? L(`Tip: alle rode kralen is 5. Dan nog ${n - 5} witte.`, `Tip: all the red beads make 5. Then ${n - 5} white ones.`)
          : L(`Tik op de kralen en tel tot ${n}.`, `Tap the beads and count to ${n}.`),
      custom(vis, api, ans) {
        const live = h('div', { class: 'live-small', hidden: true });
        const show = (v) => { live.textContent = rows > 1 ? `${v[0]} + ${v[1]} = ${sum(v)}` : String(sum(v)); };
        const rr = Rekenrek({ rows, onChange: show });
        vis.append(h('div', { class: 'stack' }, rr, live));
        ans.append(checkBtn(() => {
          if (api.isLocked()) return;
          const got = sum(rr.getValues());
          show(rr.getValues());
          live.hidden = false;
          if (got === n) api.correct();
          else api.wrong(L(`Je hebt er ${got}. We zoeken ${n}.`, `You have ${got}. We need ${n}.`));
        }));
      },
    };
  }
  if (t === 'lees') {
    let a, b;
    if (rows === 1) { a = rnd(1, 10); b = 0; }
    else {
      const n = rnd(6, 20);
      if (Math.random() < 0.6) { a = Math.min(10, n); b = n - a; }
      else { a = rnd(Math.max(1, n - 10), Math.min(10, n - 1)); b = n - a; }
    }
    const n = a + b;
    return {
      prompt: L('Hoeveel kralen staan er links? 👈', 'How many beads are on the left? 👈'),
      say: L('Hoeveel kralen zijn er naar links geschoven?', 'How many beads have been slid to the left?'),
      visual: Rekenrek({ rows, values: rows === 1 ? [a] : [a, b], interactive: false }),
      choices: numChoices(n, { min: 1, max: 20, near: [n + 1, n - 1, n + 5, n - 5] }), answer: n,
      after: rows > 1 && b > 0 ? L(`${a} plus ${b} is ${n}.`, `${a} plus ${b} equals ${n}.`)
        : L(`Het zijn er ${n}.`, `There are ${n}.`),
      hintSay: L('Rood is 5. Een hele rij is 10. We tellen samen.', "Red is 5. A whole row is 10. Let's count together."),
    };
  }
  const a = rnd(4, 10), b = rnd(3, 10), n = a + b;
  return {
    prompt: L('Hoeveel kralen samen?', 'How many beads altogether?'), eq: `${a} + ${b} = ?`,
    say: L(`Bovenaan ${a}, onderaan ${b}. ${a} plus ${b}. Hoeveel is dat samen?`,
      `${a} on top, ${b} below. ${a} plus ${b}. How many altogether?`),
    visual: Rekenrek({ rows: 2, values: [a, b], interactive: false }),
    choices: numChoices(n, { min: 1, max: 20, near: [n + 1, n - 1, n + 10, n - 10] }), answer: n,
    after: L(`${a} plus ${b} is ${n}.`, `${a} plus ${b} equals ${n}.`),
    hintSay: L('We tellen alle kralen links samen.', "Let's count all the beads on the left."),
  };
}

function genTelraam(level) {
  const places = level === 3 ? ['H', 'T', 'E'] : ['T', 'E'];
  const maxTotal = level === 3 ? 200 : 99;
  const n = level === 1 ? rnd(10, 20) : level === 2 ? rnd(21, 99) : rnd(100, 200);
  const w = placeWords(n);
  const after = L(`${n} is ${w.nl}.`, `${n} is ${w.en}.`);
  if (Math.random() < 0.5) {
    return {
      key: 'm' + n, after,
      prompt: L(`Maak ${n} op het telraam. 🧮`, `Make ${n} on the abacus. 🧮`),
      say: L(`Maak ${n} op het telraam. Hoeveel ${level === 3 ? 'honderdtallen, ' : ''}tientallen en eenheden heb je nodig?`,
        `Make ${n} on the abacus. How many ${level === 3 ? 'hundreds, ' : ''}tens and ones do you need?`),
      hint: () => placeColored(n), noCount: true,
      hintSay: L(`${n} is ${w.nl}. Druk zo vaak op plus.`, `${n} is ${w.en}. Press plus that many times.`),
      custom(vis, api, ans) {
        const tr = Telraam({ places, maxTotal });
        vis.append(tr);
        ans.append(checkBtn(() => {
          if (api.isLocked()) return;
          const got = tr.getValue();
          if (got === n) api.correct();
          else api.wrong(L(`Dat is ${got}. We zoeken ${n}.`, `That is ${got}. We need ${n}.`));
        }));
      },
    };
  }
  const vals = { H: Math.floor(n / 100), T: Math.floor((n % 100) / 10), E: n % 10 };
  return {
    prompt: L('Welk getal staat op het telraam? 🧮', 'What number is on the abacus? 🧮'),
    say: L('Welk getal staat op het telraam? Kijk goed naar de kleuren.', 'What number is on the abacus? Look carefully at the colours.'),
    visual: Telraam({ places, values: vals, interactive: false }),
    choices: numChoices(n, { min: 0, max: maxTotal, near: [swapDigits(n), n + 10, n - 10, n + 1, n - 1] }),
    answer: n, after,
    hintSay: level === 3 ? L('Groen is 100, rood is 10, blauw is 1. We tellen samen.', "Green is 100, red is 10, blue is 1. Let's count together.")
      : L('Rood is 10, blauw is 1. We tellen samen.', "Red is 10, blue is 1. Let's count together."),
  };
}

function mental(eq, ans, opts = {}) {
  const q = eqSay(eq), done = eqSay(eq.replace('?', ans));
  return {
    prompt: opts.prompt || L('🧠 Reken in je hoofd!', '🧠 Work it out in your head!'), eq,
    say: opts.say || L(q.nl + '?', q.en + '?'),
    choices: numChoices(ans, { min: 0, max: opts.max || 200, near: opts.near || [ans + 1, ans - 1, ans + 2, ans - 2] }),
    answer: ans, after: opts.after || L(done.nl + '.', done.en + '.'), visual: opts.visual || null,
    hint: opts.hint || null, hintSay: opts.hintSay || null, hop: opts.hop || null, noCount: !!opts.noCount,
  };
}
const HARTEN_HINT = L('Hoeveel vakjes zijn nog leeg? Die tellen we.', 'How many boxes are still empty? We count those.');
function hartenQ(a, short) {
  return mental(`${a} + ? = 10`, 10 - a, {
    prompt: L('❤️ Verliefde harten: samen 10!', '❤️ Love hearts: make 10!'),
    say: short ? L(`${a} plus hoeveel is 10?`, `${a} plus what makes 10?`) : L(`Verliefde harten! ${a} plus hoeveel is 10?`, `Love hearts! ${a} plus what makes 10?`),
    after: L(`${a} en ${10 - a} zijn verliefde harten. Samen 10.`, `${a} and ${10 - a} are love hearts. Together they make 10.`),
    max: 10, near: [11 - a, 9 - a, a],
    visual: tenFrames(times(a, () => ({ c: 'a', nc: true }))),
    hint: () => frameDots(a, 10 - a, { skipA: true }), hintSay: HARTEN_HINT,
  });
}
function splitsQ(top) {
  const a = rnd(1, top - 1);
  return mental(`${top} = ${a} + ?`, top - a, {
    prompt: L('🏠 Splitshuis', '🏠 Number house'),
    say: L(`Het splitshuis van ${top}. ${a} en hoeveel maken samen ${top}?`, `The number house of ${top}. ${a} and what make ${top} together?`),
    after: L(`${top} is ${a} en ${top - a}.`, `${top} is ${a} and ${top - a}.`),
    visual: splitHouse(top, a, '?'), max: 10, near: [top - a + 1, top - a - 1, top],
    hint: () => frameDots(a, top - a, { skipA: true }),
    hintSay: L(`${top} bolletjes. ${a} zijn rood. Tel de blauwe.`, `${top} dots. ${a} are red. Count the blue ones.`),
  });
}
function buurQ(x, max) {
  const up = Math.random() < 0.5 || x === 0;
  const ans = up ? x + 1 : x - 1;
  return mental(`${x} ${up ? '+' : '−'} 1 = ?`, ans, {
    prompt: up ? L('👣 1 meer', '👣 1 more') : L('👣 1 minder', '👣 1 less'),
    max, near: [ans + 1, ans - 1, x, swapDigits(ans)],
    hint: () => numLine(Math.max(0, x - 2), x + 2, { frog: x, q: ans }), hop: [x, ans],
    hintSay: up ? L('Plus 1: het getal erna. Spring 1 verder.', 'Plus 1: the next number. Jump 1 forward.')
      : L('Min 1: het getal ervoor. Spring 1 terug.', 'Minus 1: the number before. Jump 1 back.'),
  });
}
function genHoofd(level) {
  if (level === 1) {
    const t = pick(['harten', 'harten', 'dubbel', 'plus', 'min', 'buur', 'splits']);
    if (t === 'harten') return hartenQ(rnd(1, 9));
    if (t === 'buur') return buurQ(rnd(1, 9), 10);
    if (t === 'splits') return splitsQ(rnd(3, 10));
    if (t === 'dubbel') {
      const a = rnd(1, 5);
      return mental(`${a} + ${a} = ?`, 2 * a, {
        prompt: L('👯 Dubbel!', '👯 Double!'), max: 10,
        hint: () => frameDots(a, a), hintSay: L('Twee keer hetzelfde. We tellen samen.', "Twice the same. Let's count together."),
      });
    }
    if (t === 'plus') {
      const a = rnd(1, 8), b = rnd(1, 10 - a);
      return mental(`${a} + ${b} = ?`, a + b, { max: 10, hint: () => frameDots(a, b), hintSay: L(`Begin bij ${a} en tel ${b} verder.`, `Start at ${a} and count ${b} more.`) });
    }
    const a = rnd(3, 10), b = rnd(1, a - 1);
    return mental(`${a} − ${b} = ?`, a - b, { max: 10, hint: () => minFrame(a, b), hintSay: L(`${b} gaan weg. Tel wat overblijft.`, `${b} go away. Count what is left.`) });
  }
  if (level === 2) {
    const t = pick(['plus', 'min', 'dubbel', 'helft', 'harten', 'splits']);
    if (t === 'plus') {
      const a = rnd(3, 9), b = rnd(11 - a, Math.min(9, 20 - a));
      return mental(`${a} + ${b} = ?`, a + b, {
        max: 20, hint: () => frameDots(a, b),
        hintSay: L(`Maak eerst 10: ${a} plus ${10 - a} is 10. Dan nog ${b - (10 - a)} erbij.`, `First make 10: ${a} plus ${10 - a} is 10. Then ${b - (10 - a)} more.`),
      });
    }
    if (t === 'min') {
      const a = rnd(11, 18), b = rnd(a - 9, 9);
      return mental(`${a} − ${b} = ?`, a - b, {
        max: 20, hint: () => minFrame(a, b),
        hintSay: L(`Haal er eerst ${a - 10} af, dan ben je bij 10. Dan nog ${b - (a - 10)} eraf.`, `First take away ${a - 10} to get to 10. Then take away ${b - (a - 10)} more.`),
      });
    }
    if (t === 'dubbel') {
      const a = rnd(3, 10);
      return mental(`${a} + ${a} = ?`, 2 * a, { prompt: L('👯 Dubbel!', '👯 Double!'), max: 20, hint: () => frameDots(a, a), hintSay: L('Twee keer hetzelfde.', 'Twice the same.') });
    }
    if (t === 'helft') {
      const x = 2 * rnd(2, 10);
      return mental(`${x} : 2 = ?`, x / 2, {
        prompt: L('✂️ De helft!', '✂️ Half!'), max: 20,
        say: L(`Wat is de helft van ${x}?`, `What is half of ${x}?`),
        after: L(`De helft van ${x} is ${x / 2}.`, `Half of ${x} is ${x / 2}.`),
        hint: () => pairRows(x / 2, x / 2, '🔵'), noCount: true,
        hintSay: L(`De helft: verdeel ${x} in 2 gelijke rijen. Hoeveel in één rij?`, `Half: split ${x} into 2 equal rows. How many in one row?`),
      });
    }
    if (t === 'splits') return splitsQ(rnd(5, 10));
    return hartenQ(rnd(1, 9), true);
  }
  const t = pick(['tien+', 'tien-', 'plus10', 'min10', 'honderd', 'buur']);
  const near = (x) => [x + 10, x - 10, x + 1, x - 1, swapDigits(x)];
  if (t === 'tien+') {
    const a = 10 * rnd(1, 10), b = 10 * rnd(1, Math.min(10, (200 - a) / 10));
    return mental(`${a} + ${b} = ?`, a + b, {
      near: near(a + b), hint: () => h('div', { class: 'sumvis' }, base10(a), h('div', { class: 'op' }, '+'), base10(b)),
      hintSay: L(`Denk: ${a / 10} plus ${b / 10}. Dan een nul erachter.`, `Think: ${a / 10} plus ${b / 10}. Then add a zero.`),
    });
  }
  if (t === 'tien-') {
    const a = 10 * rnd(3, 20), b = 10 * rnd(1, a / 10 - 1);
    return mental(`${a} − ${b} = ?`, a - b, {
      near: near(a - b), noCount: true,
      hintSay: L(`Denk: ${a / 10} min ${b / 10}. Dan een nul erachter.`, `Think: ${a / 10} minus ${b / 10}. Then add a zero.`),
    });
  }
  if (t === 'plus10') {
    const x = rnd(10, 190);
    return mental(`${x} + 10 = ?`, x + 10, { near: near(x + 10), hint: () => placeColored(x), noCount: true, hintSay: L('Plus 10: er komt 1 tiental bij. Het rode cijfer wordt 1 meer.', 'Plus 10: one more ten. The red digit goes up by 1.') });
  }
  if (t === 'min10') {
    const x = rnd(20, 200);
    return mental(`${x} − 10 = ?`, x - 10, { near: near(x - 10), hint: () => placeColored(x), noCount: true, hintSay: L('Min 10: er gaat 1 tiental af. Het rode cijfer wordt 1 minder.', 'Minus 10: one ten less. The red digit goes down by 1.') });
  }
  if (t === 'honderd') {
    const x = rnd(1, 99);
    return mental(`100 + ${x} = ?`, 100 + x, { near: near(100 + x), hintSay: L(`1 honderdtal en dan ${x}.`, `1 hundred and then ${x}.`) });
  }
  return buurQ(10 * rnd(10, 19) + pick([9, 0, rnd(1, 8)]), 200);
}

// ---------- lessons ----------
// Each slide: t = text (shown and read aloud), v = picture, auto = animation after reading
const S = (t, v, auto) => ({ t, v, auto });
const countAuto = (v) => countAlong(v);
const shareAuto = (v) => { const s = v.querySelector('.share'); return s && s.run(); };

const LESSONS = {
  tellen: [
    S(L('👋 Tellen is zeggen hoeveel het er zijn.', '👋 Counting means saying how many there are.'), () => objects(3, '🦆')),
    S(L('👉 Wijs elk ding één keer aan. Tik op elke eend en tel mee!', '👉 Point at each thing once. Tap every duck and count along!'), () => objects(5, '🦆')),
    S(L('🔢 Het laatste getal dat je zegt, is hoeveel het er zijn. 1, 2, 3, 4: het zijn er 4!', '🔢 The last number you say tells you how many. 1, 2, 3, 4: there are 4!'), () => objects(4, '⭐'), countAuto),
    S(L('🎲 Tik op een getal en kijk hoeveel het is.', '🎲 Tap a number and see how many it is.'), () => numberExplorer(10)),
    S(L('🖐️ In rijtjes van 5 tel je sneller: 5… en dan 6, 7, 8.', '🖐️ Rows of 5 are quicker to count: 5… then 6, 7, 8.'), () => objects(8, '🍎'), countAuto),
    S(L('🍽️ 0 is nul: niets. Het bord is leeg.', '🍽️ 0 is zero: nothing. The plate is empty.'), () => h('div', { class: 'zero' }, h('div', { class: 'cmp-num' }, '0'), h('div', { class: 'plate big' }))),
  ],
  vergelijk: [
    S(L('⚖️ Meer of minder? Kijk: aan welke kant zijn er meer?', '⚖️ More or fewer? Look: which side has more?'), () => sumvis(5, 2, '🍓', '⚖️')),
    S(L('👉 Links zijn er 5, rechts 2. 5 is meer dan 2. 2 is minder dan 5.', '👉 Left has 5, right has 2. 5 is more than 2. 2 is fewer than 5.'), () => sumvis(5, 2, '🍓', '⚖️')),
    S(L('🤝 Zet ze naast elkaar. Blijven er over? Die rij heeft meer.', '🤝 Put them side by side. Any left over? That row has more.'), () => pairRows(5, 2, '🍓')),
    S(L('⚖️ 3 en 3 is evenveel. Er blijft niets over.', '⚖️ 3 and 3 is the same. Nothing is left over.'), () => pairRows(3, 3, '🍪')),
    S(L('➡️ Op de getallenlijn: hoe verder naar rechts, hoe groter het getal.', '➡️ On the number line: the further right, the bigger the number.'), () => numLine(0, 10, { frog: 0 }), hopAuto(0, 10)),
    S(L('🐘 8 is groter dan 3. 🐭 3 is kleiner dan 8.', '🐘 8 is bigger than 3. 🐭 3 is smaller than 8.'), () => twoNums(8, 3)),
    S(L('🐊 De krokodil heeft honger. Zijn open bek hapt altijd naar het grootste getal: 8 > 3', '🐊 The crocodile is hungry. Its open mouth always bites the bigger number: 8 > 3'), () => crocVis(8, 3)),
    S(L('🐊 Hier hapt hij naar de 6: 2 < 6. Het puntje wijst naar het kleinste.', '🐊 Here it bites the 6: 2 < 6. The point faces the smaller one.'), () => crocVis(2, 6)),
    S(L('🔟 Bij grote getallen kijk je eerst naar de tientallen. 52 heeft 5 staven, 25 maar 2. Dus 52 is groter.', '🔟 With big numbers, look at the tens first. 52 has 5 rods, 25 only 2. So 52 is bigger.'), () => h('div', { class: 'cmp-hint' }, cmpBlock(52), cmpBlock(25))),
  ],
  getallen: [
    S(L('🔢 Getallen staan op een rij. Elk volgend getal is 1 meer.', '🔢 Numbers stand in a row. Each next number is 1 more.'), () => numLine(0, 10, { frog: 0 }), hopAuto(0, 10)),
    S(L('⬅️ Voor 5 komt 4. Na 5 komt 6. 5 staat tussen 4 en 6.', '⬅️ Before 5 comes 4. After 5 comes 6. 5 is between 4 and 6.'), () => numLine(2, 8, { mark: [4, 5, 6], frog: 5 })),
    S(L('🧱 10 blokjes samen maken 1 staaf: 1 tiental.', '🧱 10 little cubes together make 1 rod: 1 ten.'), () => h('div', { class: 'sumvis' }, cubes(10), h('div', { class: 'op' }, '='), base10(10))),
    S(L('🔴 23 is 2 tientallen en 3 eenheden. Tel: 10, 20, 21, 22, 23.', '🔴 23 is 2 tens and 3 ones. Count: 10, 20, 21, 22, 23.'), () => h('div', { class: 'stack' }, placeColored(23), base10(23)), countAuto),
    S(L('👂 Let op! Je zegt drie-en-twintig: je hoort eerst de 3. Maar je schrijft eerst de 2!', '👂 Careful! In Dutch you say "drie-en-twintig" (three-and-twenty): you hear the 3 first. But you write the 2 first!'), () => placeColored(23)),
    S(L('💯 10 staven maken 100: 1 honderdtal. Dat is een plaat.', '💯 10 rods make 100: 1 hundred. That is a plate.'), () => base10(100)),
    S(L('🦘 Tellen met sprongen van 10: 10, 20, 30, 40, 50.', '🦘 Counting in jumps of 10: 10, 20, 30, 40, 50.'), () => base10(50), countAuto),
    S(L('🏁 134 is 1 honderdtal, 3 tientallen en 4 eenheden.', '🏁 134 is 1 hundred, 3 tens and 4 ones.'), () => h('div', { class: 'stack' }, placeColored(134), base10(134)), countAuto),
  ],
  plus: [
    S(L('➕ Plus betekent: er komen er bij.', '➕ Plus means: some more are added.'), () => sumvis(2, 1, '🐸')),
    S(L('🐸 2 kikkers. Er springt er 1 bij. Tel ze allemaal: 1, 2, 3. 2 + 1 = 3', '🐸 2 frogs. 1 more jumps in. Count them all: 1, 2, 3. 2 + 1 = 3'), () => h('div', { class: 'stack' }, sumvis(2, 1, '🐸'), eqText('2 + 1 = 3')), countAuto),
    S(L('🧠 Slim: begin bij het grootste getal en tel verder. 5 + 2: 5… 6, 7!', '🧠 Clever: start at the bigger number and count on. 5 + 2: 5… 6, 7!'), () => numLine(3, 9, { frog: 5 }), hopAuto(5, 7)),
    S(L('🔟 Een tienkader heeft 10 vakjes. Vol is 10!', '🔟 A ten frame has 10 boxes. Full is 10!'), () => tenFrames(times(10, () => ({ c: 'a' }))), countAuto),
    S(L('➕ 10 + 3 = 13: een vol kader en nog 3.', '➕ 10 + 3 = 13: one full frame and 3 more.'), () => frameDots(10, 3)),
    S(L('🔄 Omdraaien mag: 2 + 3 = 5 en 3 + 2 = 5.', '🔄 You can swap them: 2 + 3 = 5 and 3 + 2 = 5.'), () => h('div', { class: 'stack' }, sumvis(2, 3, '🍓'), sumvis(3, 2, '🍓'))),
    S(L('🍪 Plus 0: er komt niets bij. 4 + 0 = 4', '🍪 Plus 0: nothing is added. 4 + 0 = 4'), () => objects(4, '🍪')),
  ],
  min: [
    S(L('➖ Min betekent: er gaan er weg.', '➖ Minus means: some go away.'), () => objects(5, '🎈')),
    S(L('🎈 5 ballonnen. Er knallen er 2. Die strepen we door.', '🎈 5 balloons. 2 go pop. We cross them out.'), () => objects(5, '🎈', { gone: 2 })),
    S(L('👉 Tel wat overblijft: 1, 2, 3. 5 − 2 = 3', '👉 Count what is left: 1, 2, 3. 5 − 2 = 3'), () => h('div', { class: 'stack' }, objects(5, '🎈', { gone: 2 }), eqText('5 − 2 = 3')), countAuto),
    S(L('🐸 Op de getallenlijn spring je terug. 7 − 3: 6, 5, 4!', '🐸 On the number line you jump back. 7 − 3: 6, 5, 4!'), () => numLine(2, 8, { frog: 7 }), hopAuto(7, 4)),
    S(L('🍪 Alles weg: 4 − 4 = 0. Niets weg: 4 − 0 = 4.', '🍪 All gone: 4 − 4 = 0. Nothing gone: 4 − 0 = 4.'), () => objects(4, '🍪', { gone: 4 })),
    S(L('🔁 Plus en min zijn vriendjes: 3 + 2 = 5, dus 5 − 2 = 3.', '🔁 Plus and minus are friends: 3 + 2 = 5, so 5 − 2 = 3.'), () => h('div', { class: 'stack' }, eqText('3 + 2 = 5'), eqText('5 − 2 = 3'))),
  ],
  keer: [
    S(L('✖️ Keer gaat over groepjes die even groot zijn.', '✖️ Times is about groups of the same size.'), () => groupsVis(3, 2, '🥚', '📦')),
    S(L('📦 3 doosjes met elk 2 eitjes. Dat is 3 keer 2.', '📦 3 boxes with 2 eggs each. That is 3 times 2.'), () => h('div', { class: 'stack' }, groupsVis(3, 2, '🥚', '📦'), eqText('3 × 2 = ?'))),
    S(L('🦘 Tel met sprongen van 2: 2, 4, 6. Dus 3 × 2 = 6', '🦘 Count in jumps of 2: 2, 4, 6. So 3 × 2 = 6'), () => groupsVis(3, 2, '🥚', '📦'), countAuto),
    S(L('➕ Keer is snel plus: 2 + 2 + 2 = 6', '➕ Times is quick plus: 2 + 2 + 2 = 6'), () => h('div', { class: 'stack' }, groupsVis(3, 2, '🥚', '📦'), eqText('2 + 2 + 2 = 6'))),
    S(L('🖐️ Tafel van 5: elke hand heeft 5 vingers. 5, 10, 15.', '🖐️ Table of 5: each hand has 5 fingers. 5, 10, 15.'), () => h('div', { class: 'hands' }, times(3, () => h('span', { class: 'hand', 'data-count': 5 }, '🖐️'))), countAuto),
    S(L('🔟 Tafel van 10: elke staaf is 10. 10, 20, 30, 40.', '🔟 Table of 10: each rod is 10. 10, 20, 30, 40.'), () => base10(40), countAuto),
  ],
  delen: [
    S(L('➗ Delen is eerlijk verdelen. Iedereen krijgt evenveel.', '➗ Dividing is sharing fairly. Everyone gets the same.'), () => shareDemo(6, ['🐻', '🐰'], '🍪')),
    S(L('👀 Kijk: om de beurt krijgt elk dier er één.', '👀 Watch: taking turns, each animal gets one.'), () => shareDemo(6, ['🐻', '🐰'], '🍪'), shareAuto),
    S(L('😊 6 koekjes voor 2 dieren: elk krijgt er 3. 6 : 2 = 3', '😊 6 cookies for 2 animals: each gets 3. 6 : 2 = 3'), () => h('div', { class: 'stack' }, shareDemo(6, ['🐻', '🐰'], '🍪', { plates: [3, 3] }), eqText('6 : 2 = 3'))),
    S(L('😢 Niet eerlijk: de beer heeft 4 en het konijn maar 2.', '😢 Not fair: the bear has 4 and the rabbit only 2.'), () => shareDemo(6, ['🐻', '🐰'], '🍪', { plates: [4, 2] })),
    S(L('✂️ De helft is verdelen in 2 gelijke delen. De helft van 8 is 4.', '✂️ Half means sharing into 2 equal parts. Half of 8 is 4.'), () => pairRows(4, 4, '🍓')),
  ],
  rekenrek: [
    S(L('🔴 Het rekenrek heeft 2 rijen. Elke rij heeft 5 rode en 5 witte kralen.', '🔴 The bead rack has 2 rows. Each row has 5 red and 5 white beads.'), () => Rekenrek({ rows: 2, interactive: false })),
    S(L('👈 We schuiven kralen naar links. We tellen alleen de kralen links.', '👈 We slide beads to the left. We only count the beads on the left.'), () => Rekenrek({ rows: 1, values: [3], interactive: false }), countAuto),
    S(L('🖐️ Alle rode kralen is 5. Dat zie je meteen! 5 rode en 2 witte is 7.', '🖐️ All the red beads make 5. You see it at once! 5 red and 2 white is 7.'), () => Rekenrek({ rows: 1, values: [7], interactive: false })),
    S(L('🔟 Een hele rij is 10. 10 en nog 3 is 13.', '🔟 A whole row is 10. 10 and 3 more is 13.'), () => Rekenrek({ rows: 2, values: [10, 3], interactive: false })),
    S(L('✋ Probeer zelf! Tik op de kralen.', '✋ Try it yourself! Tap the beads.'), () => liveRekenrek()),
  ],
  telraam: [
    S(L('🧮 Het telraam heeft staven. E is de staaf van de eenheden. Elke blauwe kraal is 1.', '🧮 The abacus has rods. O is the rod of the ones. Each blue bead is 1.'), () => Telraam({ places: ['T', 'E'], values: { E: 4 }, interactive: false }), countAuto),
    S(L('🔴 T is de staaf van de tientallen. Elke rode kraal is 10!', '🔴 T is the rod of the tens. Each red bead is 10!'), () => Telraam({ places: ['T', 'E'], values: { T: 3 }, interactive: false }), countAuto),
    S(L('🔄 Op een staaf passen maar 9 kralen. Druk op plus bij E en kijk: 10 eenheden worden 1 tiental!', '🔄 Only 9 beads fit on a rod. Press plus under O and watch: 10 ones become 1 ten!'), () => Telraam({ places: ['T', 'E'], values: { E: 8 }, maxTotal: 99 })),
    S(L('🟢 H is de staaf van de honderdtallen. Elke groene kraal is 100!', '🟢 H is the rod of the hundreds. Each green bead is 100!'), () => Telraam({ places: ['H', 'T', 'E'], values: { H: 1 }, interactive: false })),
    S(L('📖 1 groene, 2 rode en 3 blauwe kralen: 123.', '📖 1 green, 2 red and 3 blue beads: 123.'), () => h('div', { class: 'stack' }, Telraam({ places: ['H', 'T', 'E'], values: { H: 1, T: 2, E: 3 }, interactive: false }), placeColored(123)), countAuto),
    S(L('✋ Probeer zelf! Druk op plus en min.', '✋ Try it yourself! Press plus and minus.'), () => liveTelraam(['T', 'E'])),
  ],
  hoofd: [
    S(L('🧠 Hoofdrekenen is rekenen in je hoofd, met slimme trucjes.', '🧠 Mental maths is working it out in your head, with clever tricks.'), () => h('div', { class: 'big-emo' }, '🧠')),
    S(L('👣 Plus 1 is het getal erna: 6 + 1 = 7. Min 1 is het getal ervoor: 6 − 1 = 5.', '👣 Plus 1 is the next number: 6 + 1 = 7. Minus 1 is the number before: 6 − 1 = 5.'), () => numLine(3, 9, { mark: [5, 6, 7], frog: 6 })),
    S(L('❤️ Verliefde harten maken samen 10: 1 en 9, 2 en 8, 3 en 7, 4 en 6, 5 en 5.', '❤️ Love hearts make 10 together: 1 and 9, 2 and 8, 3 and 7, 4 and 6, 5 and 5.'), () => heartsList()),
    S(L('🔟 7 rode en 3 blauwe: samen een vol tienkader. 7 + 3 = 10', '🔟 7 red and 3 blue: together a full ten frame. 7 + 3 = 10'), () => frameDots(7, 3)),
    S(L('👯 Dubbel is twee keer hetzelfde: 3 + 3 = 6', '👯 Double is twice the same: 3 + 3 = 6'), () => h('div', { class: 'dice-row' }, dice(3), dice(3)), countAuto),
    S(L('🏠 Het splitshuis: 7 kan je splitsen in 4 en 3. Samen weer 7.', '🏠 The number house: 7 can be split into 4 and 3. Together they make 7 again.'), () => splitHouse(7, 4, 3)),
    S(L('🔟 Met tientallen gaat het net zo: 3 + 2 = 5, dus 30 + 20 = 50!', '🔟 Tens work the same way: 3 + 2 = 5, so 30 + 20 = 50!'), () => h('div', { class: 'sumvis' }, base10(30), h('div', { class: 'op' }, '+'), base10(20)), countAuto),
  ],
};

// ---------- games ----------
const MODULES = [
  { id: 'tellen', name: L('Tellen', 'Counting'), icon: '🐞', color: '#ff8a65', gen: genTellen,
    desc: L('Tel de dingen en tik op het juiste getal.', 'Count the things and tap the right number.'),
    levels: [L('tot 5', 'up to 5'), L('tot 10', 'up to 10'), L('tot 20', 'up to 20')] },
  { id: 'vergelijk', name: L('Meer of minder', 'More or fewer'), icon: '⚖️', color: '#8d6e63', gen: genVergelijk,
    desc: L('Meer, minder, evenveel. Groter en kleiner. Ervoor en erna.', 'More, fewer, the same. Bigger and smaller. Before and after.'),
    levels: [L('tot 10', 'up to 10'), L('tot 20', 'up to 20'), L('tot 200', 'up to 200')] },
  { id: 'getallen', name: L('Getallen', 'Numbers'), icon: '💯', color: '#ba68c8', gen: genGetallen,
    desc: L('Getallen herkennen, tientallen en eenheden, verder tellen.', 'Recognise numbers, tens and ones, count on.'),
    levels: [L('tot 20', 'up to 20'), L('tot 100', 'up to 100'), L('tot 200', 'up to 200')] },
  { id: 'plus', name: L('Plus', 'Plus'), icon: '➕', color: '#66bb6a', gen: genPlus,
    desc: L('Erbij doen: hoeveel zijn het er samen?', 'Adding: how many altogether?'),
    levels: [L('tot 5', 'up to 5'), L('tot 10', 'up to 10'), L('tot 20', 'up to 20')] },
  { id: 'min', name: L('Min', 'Minus'), icon: '➖', color: '#f06292', gen: genMin,
    desc: L('Weg doen: hoeveel blijven er over?', 'Taking away: how many are left?'),
    levels: [L('tot 5', 'up to 5'), L('tot 10', 'up to 10'), L('tot 20', 'up to 20')] },
  { id: 'keer', name: L('Keer', 'Times'), icon: '✖️', color: '#ffa000', gen: genKeer,
    say: L('Keer. Groepjes maken', 'Times. Making groups'),
    desc: L('Groepjes van hetzelfde: 3 groepjes van 2.', 'Groups of the same: 3 groups of 2.'),
    levels: [L('groepjes van 2 en 3', 'groups of 2 and 3'), L('tafels van 2, 5 en 10', 'tables of 2, 5 and 10'), L('groepjes tot 10', 'groups up to 10')] },
  { id: 'delen', name: L('Delen', 'Sharing'), icon: '➗', color: '#29b6f6', gen: genDelen,
    say: L('Delen. Eerlijk verdelen', 'Sharing. Dividing fairly'),
    desc: L('Eerlijk verdelen: iedereen krijgt evenveel.', 'Share fairly: everyone gets the same.'),
    levels: [L('over 2 dieren', 'between 2 animals'), L('over 2 of 3', 'between 2 or 3'), L('over 2 tot 5', 'between 2 to 5')] },
  { id: 'rekenrek', name: L('Rekenrek', 'Bead rack'), iconNode: miniRekenrek, color: '#e57373', gen: genRekenrek, free: () => freeRekenrek(),
    desc: L('Schuif de kralen. Rood en wit: 5 en 5.', 'Slide the beads. Red and white: 5 and 5.'),
    levels: [L('tot 10', 'up to 10'), L('tot 20', 'up to 20'), L('plus tot 20', 'plus up to 20')] },
  { id: 'telraam', name: L('Telraam', 'Abacus'), icon: '🧮', color: '#7986cb', gen: genTelraam, free: () => freeTelraam(),
    desc: L('Honderdtallen, tientallen en eenheden.', 'Hundreds, tens and ones.'),
    levels: [L('tot 20', 'up to 20'), L('tot 100', 'up to 100'), L('tot 200', 'up to 200')] },
  { id: 'hoofd', name: L('Hoofdrekenen', 'Mental maths'), icon: '🧠', color: '#26a69a', gen: genHoofd,
    desc: L('Slimme trucjes: verliefde harten, dubbel, splitshuis.', 'Clever tricks: love hearts, doubles, number house.'),
    levels: [L('tot 10', 'up to 10'), L('tot 20', 'up to 20'), L('tientallen tot 200', 'tens up to 200')] },
];
MODULES.forEach((m) => { m.lesson = LESSONS[m.id]; });

// ---------- screens ----------
const app = document.getElementById('app');
let current = null; // the round being played
let locked = false; // question already answered correctly
let redraw = null;  // redraws the current screen (after a language change)

function screen(cls) {
  helpToken++;
  app.replaceChildren();
  const s = h('div', { class: 'screen ' + cls });
  app.append(s);
  app.scrollTop = 0;
  return s;
}
function setHeader(title, showHome, suffix) {
  $('#title').replaceChildren(tx(title), suffix ? ' ' + suffix : '');
  $('#homeBtn').hidden = !showHome;
  $('#starCount').textContent = state.stars;
  $('#langBtn').textContent = { both: '🇧🇪 🇬🇧', nl: '🇧🇪 NL', en: '🇬🇧 EN' }[state.display];
}
const starStr = (n) => '★'.repeat(n) + '☆'.repeat(3 - n);

function showHome() {
  current = null;
  redraw = showHome;
  stopSpeech();
  setHeader(L('Reken Avontuur', 'Math Adventure'), false);
  const s = screen('home');
  s.append(h('div', { class: 'hello' },
    h('span', { class: 'mascot', onclick: () => speak(L('Hallo! Ik ben Uil. Kies een spel! Tik eerst op het boek om te leren.', 'Hello! I am Owl. Pick a game! Tap the book first to learn.')) }, '🦉'),
    h('div', { class: 'hello-text' }, tx(L('Hallo! Kies een spel.', 'Hello! Pick a game.')))));
  s.append(h('div', { class: 'tiles' }, MODULES.map((m) => {
    const earned = sum([1, 2, 3].map((l) => state.best[m.id + l] || 0));
    return h('button', { class: 'tile', style: `--c:${m.color}`, onclick: () => { sfx.tap(); showLevels(m); } },
      state.learned[m.id] ? null : h('span', { class: 'tile-new' }, '📖'),
      h('div', { class: 'tile-icon' }, m.iconNode ? m.iconNode() : m.icon),
      h('div', { class: 'tile-name' }, tx(m.name)),
      h('div', { class: 'tile-stars' }, `⭐ ${earned} / 9`));
  })));
  s.append(h('div', { class: 'home-bottom' },
    h('button', { class: 'small-btn', onclick: showAlbum }, `🏅 Stickers (${state.stickers.length})`),
    h('button', { class: 'small-btn', onclick: showSettings }, tx(L('⚙️ Ouders', '⚙️ Parents')))));
}

function showLevels(m, quiet) {
  current = null;
  redraw = () => showLevels(m, true);
  setHeader(m.name, true);
  const s0 = m.say || m.name;
  const learned = state.learned[m.id];
  if (!quiet) {
    speak(learned ? L(`${s0.nl}. Kies hoe moeilijk.`, `${s0.en}. Choose how hard.`)
      : L(`${s0.nl}. Tik eerst op het boek. Dan leer je hoe het werkt.`, `${s0.en}. First tap the book. Then you learn how it works.`));
  }
  const s = screen('levels');
  s.append(h('div', { class: 'lv-head' },
    h('div', { class: 'lv-icon' }, m.iconNode ? m.iconNode() : m.icon),
    h('div', { class: 'lv-desc' }, tx(m.desc))));
  s.append(h('button', { class: 'learn-btn' + (learned ? '' : ' new'), onclick: () => { sfx.tap(); showLesson(m, 0); } },
    h('span', { class: 'learn-emo' }, '📖'), tx(L('Leren: hoe werkt het?', 'Learn: how does it work?'))));
  s.append(h('div', { class: 'lv-row' }, LEVELS.map((lv, i) =>
    h('button', { class: 'lv-btn lv' + (i + 1), onclick: () => { sfx.tap(); startRound(m, i + 1); } },
      h('div', { class: 'lv-emoji' }, lv.emoji),
      h('div', { class: 'lv-name' }, tx(lv.name)),
      h('div', { class: 'lv-sub' }, tx(m.levels[i])),
      h('div', { class: 'lv-stars' }, starStr(state.best[m.id + (i + 1)] || 0))))));
  if (m.free) s.append(h('button', { class: 'free-btn', onclick: () => { sfx.tap(); m.free(); } }, tx(L('🎨 Vrij spelen', '🎨 Free play'))));
}

function showLesson(m, idx, quiet) {
  current = null;
  redraw = () => showLesson(m, idx, true);
  stopSpeech();
  setHeader(m.name, true, '📖');
  const slides = m.lesson, sl = slides[idx], last = idx === slides.length - 1;
  const s = screen('lesson');
  const tok = helpToken;
  s.append(h('div', { class: 'progress' }, times(slides.length, (i) =>
    h('span', { class: 'pdot' + (i < idx ? ' done' : '') + (i === idx ? ' now' : '') }))));
  const v = h('div', { class: 'visual lesson-vis' }, sl.v ? sl.v() : null);
  const play = () => speak(sl.t).then(() => { if (sl.auto && tok === helpToken) sl.auto(v); });
  s.append(h('div', { class: 'bubble' },
    h('button', { class: 'speak-btn', 'aria-label': '🔊', onclick: () => { stopSpeech(); play(); } }, '🔊'),
    h('div', { class: 'prompt-text' }, tx(sl.t))));
  s.append(v);
  const nav = h('div', { class: 'btn-row' });
  if (idx > 0) nav.append(h('button', { class: 'big-btn back', onclick: () => { sfx.tap(); showLesson(m, idx - 1); } }, tx(L('◀ Terug', '◀ Back'), true)));
  if (!last) nav.append(h('button', { class: 'big-btn next', onclick: () => { sfx.tap(); showLesson(m, idx + 1); } }, tx(L('Verder ▶', 'Next ▶'), true)));
  else {
    if (!state.learned[m.id]) { state.learned[m.id] = true; save(); }
    nav.append(h('button', { class: 'big-btn play', onclick: () => { sfx.tap(); startRound(m, 1); } }, tx(L('🎮 Nu oefenen!', "🎮 Let's practise!"), true)));
  }
  s.append(nav);
  if (!quiet) play();
}

function startRound(mod, level) {
  current = { mod, level, i: 0, qid: 0, firstTry: 0, missed: false, keys: new Set() };
  nextQuestion();
}

function nextQuestion() {
  const r = current;
  if (!r) return;
  if (r.i >= ROUND) { endRound(); return; }
  r.missed = false;
  r.qid++;
  let q, tries = 0;
  do {
    q = r.mod.gen(r.level, r.i);
    q.key = q.key || JSON.stringify([q.prompt, q.eq, q.answer, q.say]);
  } while (r.keys.has(q.key) && ++tries < 15);
  r.keys.add(q.key);
  renderQuestion(r, q);
}

function renderQuestion(r, q) {
  locked = false;
  redraw = () => renderQuestion(r, q);
  if (q.say0 === undefined) q.say0 = q.say || null; else q.say = q.say0 || undefined;
  setHeader(r.mod.name, true, LEVELS[r.level - 1].emoji);
  const qid = r.qid;
  const s = screen('question');
  s.append(h('div', { class: 'progress' }, times(ROUND, (i) =>
    h('span', { class: 'pdot' + (i < r.i ? ' done' : '') + (i === r.i ? ' now' : '') }))));
  const promptEl = h('div', { class: 'prompt-text' }, tx((!voiceOn() && q.promptNoVoice) ? q.promptNoVoice : q.prompt));
  const helpBtn = h('button', { class: 'help-btn', 'aria-label': 'Help' }, '💡');
  s.append(h('div', { class: 'bubble' },
    h('button', { class: 'speak-btn', 'aria-label': '🔊', onclick: () => speak(q.say || q.prompt) }, '🔊'),
    promptEl, helpBtn));
  let eqEl = null;
  if (q.eq) {
    const parts = q.eq.split('?');
    eqEl = h('div', { class: 'equation' }, parts[0], parts.length > 1 ? h('span', { class: 'qmark' }, '?') : null, parts[1] || '');
    s.append(eqEl);
  }
  const vis = h('div', { class: 'visual' });
  if (q.visual) vis.append(q.visual);
  const ans = h('div', { class: 'answers' });
  s.append(vis, ans);

  let helpFn = null, hintEl = null, helping = false;
  async function runHelp() {
    if (locked || helping) return;
    helping = true;
    try {
      if (helpFn) { await helpFn(); return; }
      if (q.hint && !hintEl) { hintEl = h('div', { class: 'hint' }, q.hint()); vis.append(hintEl); }
      if (q.hintSay) await speak(q.hintSay);
      if (locked) return;
      const line = vis.querySelector('.numline');
      if (q.hop && line) await line.hop(...q.hop);
      else if (!q.noCount) await countAlong(hintEl || vis);
    } finally { helping = false; }
  }
  helpBtn.addEventListener('click', () => { sfx.tap(); runHelp(); });

  const api = {
    correct: () => markCorrect(r, q, qid, eqEl),
    wrong: (msg) => {
      const first = !r.missed;
      markWrong(r, msg).then(() => {
        // after the first mistake the helper shows how to do it
        if (first && !locked && current === r && r.qid === qid && !helpBtn.hidden) runHelp();
      });
    },
    isLocked: () => locked,
    setPrompt: (text, say) => { promptEl.replaceChildren(tx(text)); q.say = say || text; speak(q.say); },
    setHelp: (fn) => { helpFn = fn; },
  };
  if (q.custom) q.custom(vis, api, ans);
  if (q.choices) renderChoices(q.choices, q.answer, ans, api);
  helpBtn.hidden = !(helpFn || q.hint || q.hintSay || vis.querySelector('[data-count]'));
  speak(q.say || q.prompt);
}

// choices can be numbers, strings, or {node, val} (a picture to tap)
function renderChoices(choices, answer, el, api) {
  el.replaceChildren(...choices.map((c, i) => {
    const isNode = c != null && typeof c === 'object';
    const val = isNode ? c.val : c;
    const label = isNode ? (isL(c.node) ? tx(c.node, true) : c.node) : String(c);
    const b = h('button', { class: 'choice c' + (i % 3) + (isNode ? ' big' : '') }, label);
    b.addEventListener('click', () => {
      if (locked) return;
      if (val === answer) { b.classList.add('right'); api.correct(); }
      else {
        b.classList.add('wrong');
        b.disabled = true;
        api.wrong(typeof val === 'number' ? cat(L(`Dat is ${val}.`, `That is ${val}.`), pick(OOPS)) : null);
      }
    });
    return b;
  }));
}

function markCorrect(r, q, qid, eqEl) {
  if (locked || current !== r) return;
  locked = true;
  helpToken++; // stop any help animation
  if (!r.missed) r.firstTry++;
  sfx.good();
  burst();
  const qm = eqEl && eqEl.querySelector('.qmark');
  if (qm && q.answer != null) { qm.textContent = q.answer; qm.classList.add('filled'); }
  speak(cat(pick(PRAISE), q.after)).then(() => setTimeout(() => {
    if (current === r && r.qid === qid) { r.i++; nextQuestion(); }
  }, 400));
}

function markWrong(r, msg) {
  if (locked || current !== r) return Promise.resolve();
  r.missed = true;
  sfx.bad();
  return speak(msg || pick(OOPS));
}

function endRound() {
  const r = current;
  current = null;
  const stars = r.firstTry >= ROUND - 1 ? 3 : r.firstTry >= ROUND - 3 ? 2 : 1;
  const key = r.mod.id + r.level;
  state.best[key] = Math.max(state.best[key] || 0, stars);
  state.stars += stars;
  const left = STICKERS.filter((x) => !state.stickers.includes(x));
  const sticker = left.length ? pick(left) : null;
  if (sticker) state.stickers.push(sticker);
  save();
  sfx.win();
  burst(); setTimeout(burst, 400);
  showEnd(r, stars, sticker);
  const st = L(stars === 1 ? 'ster' : 'sterren', stars === 1 ? 'star' : 'stars');
  speak(L(`Proficiat! Je hebt ${stars} ${st.nl}!` + (sticker ? ' En een nieuwe sticker!' : ''),
    `Well done! You got ${stars} ${st.en}!` + (sticker ? ' And a new sticker!' : '')));
}
function showEnd(r, stars, sticker) {
  redraw = () => showEnd(r, stars, sticker);
  setHeader(r.mod.name, true);
  const s = screen('end');
  s.append(h('div', { class: 'big-title' }, tx(L('Proficiat! 🎉', 'Well done! 🎉'))));
  s.append(h('div', { class: 'end-stars' }, times(3, (i) =>
    h('span', { class: i < stars ? '' : 'off', style: `animation-delay:${0.2 + i * 0.3}s` }, '⭐'))));
  if (sticker) {
    s.append(h('div', { class: 'sticker-card' },
      h('div', { class: 'st' }, sticker), h('div', null, tx(L('Nieuwe sticker!', 'New sticker!')))));
  }
  const btns = [h('button', { class: 'big-btn again', onclick: () => startRound(r.mod, r.level) }, tx(L('🔁 Nog eens', '🔁 Again')))];
  if (r.level < 3) {
    const e = LEVELS[r.level].emoji;
    btns.push(h('button', { class: 'big-btn harder', onclick: () => startRound(r.mod, r.level + 1) }, tx(L(`${e} Moeilijker`, `${e} Harder`))));
  }
  btns.push(h('button', { class: 'big-btn back', onclick: () => showLesson(r.mod, 0) }, tx(L('📖 Nog eens leren', '📖 Learn again'))));
  btns.push(h('button', { class: 'big-btn home', onclick: showHome }, tx(L('🏠 Ander spel', '🏠 Other game'))));
  s.append(h('div', { class: 'btn-row' }, btns));
}

function burst() {
  const fx = document.getElementById('fx');
  for (let i = 0; i < 14; i++) {
    const sp = h('span', { class: 'spark', style: `--dx:${rnd(-280, 280)}px;--dy:${rnd(-260, 200)}px;--r:${rnd(-200, 200)}deg` },
      pick(['⭐', '✨', '🌟', '🎉']));
    fx.append(sp);
    setTimeout(() => sp.remove(), 1100);
  }
}

// ---------- free play ----------
function freeRekenrek(quiet) {
  current = null;
  redraw = () => freeRekenrek(true);
  setHeader(L('Rekenrek 🎨', 'Bead rack 🎨'), true);
  const s = screen('free');
  s.append(h('div', { class: 'bubble' }, h('div', { class: 'prompt-text' }, tx(L('Schuif de kralen. Hoeveel zijn het er?', 'Slide the beads. How many are there?')))),
    liveRekenrek(() => speak(L('Alles terug.', 'All back.'))));
  if (!quiet) speak(L('Speel met het rekenrek. Tik op de kralen.', 'Play with the bead rack. Tap the beads.'));
}

function freeTelraam(quiet) {
  current = null;
  redraw = () => freeTelraam(true);
  setHeader(L('Telraam 🎨', 'Abacus 🎨'), true);
  const s = screen('free');
  s.append(h('div', { class: 'bubble' }, h('div', { class: 'prompt-text' }, tx(L('Maak een getal. Tot 200!', 'Make a number. Up to 200!')))),
    liveTelraam());
  if (!quiet) speak(L('Speel met het telraam. Druk op plus en min.', 'Play with the abacus. Press plus and minus.'));
}

// ---------- stickers ----------
function showAlbum(quiet) {
  current = null;
  redraw = () => showAlbum(true);
  const n = state.stickers.length;
  setHeader(L('Mijn stickers', 'My stickers'), true);
  if (quiet !== true) speak(L(`Je hebt al ${n} stickers!`, `You already have ${n} stickers!`));
  const s = screen('album-screen');
  s.append(h('div', { class: 'lv-desc' }, tx(L(`Elke ronde = een nieuwe sticker. ${n} van ${STICKERS.length}.`,
    `Every round = a new sticker. ${n} of ${STICKERS.length}.`))));
  s.append(h('div', { class: 'album' }, STICKERS.map((st) => state.stickers.includes(st)
    ? h('div', { class: 'slot' }, st)
    : h('div', { class: 'slot empty' }, '?'))));
}

// ---------- parents ----------
const GLOSSARY = [
  ['tellen', 'counting'],
  ['het getal', 'the number'],
  ['nul · niets', 'zero · nothing'],
  ['de dobbelsteen', 'the dice'],
  ['plus · erbij', 'plus · add'],
  ['min · eraf · weg', 'minus · take away'],
  ['keer (×)', 'times (×)'],
  ['gedeeld door ( : )', 'divided by (÷) — Belgian schools write  :'],
  ['is', 'equals'],
  ['samen', 'altogether'],
  ['blijven er over', 'are left'],
  ['eerlijk verdelen · evenveel', 'share fairly · the same amount'],
  ['een groepje van 3', 'a group of 3'],
  ['meer · minder · evenveel', 'more · fewer · the same'],
  ['groter · kleiner', 'bigger · smaller'],
  ['het grootst · het kleinst', 'the biggest · the smallest'],
  ['groter dan (>) · kleiner dan (<)', 'greater than (>) · less than (<)'],
  ['de krokodil hapt naar het grootste getal', 'the crocodile bites the bigger number (how > and < are taught)'],
  ['ervoor · erna · ertussen', 'before · after · in between'],
  ['de getallenlijn', 'the number line'],
  ['tel verder', 'keep counting / count on'],
  ['sprongen van 10', 'jumps of 10 (counting in tens)'],
  ['eenheid (E) – blauw', 'one / unit (O) – blue'],
  ['tiental (T) – rood', 'ten (T) – red'],
  ['honderdtal (H) – groen', 'hundred (H) – green'],
  ['het rekenrek', 'bead rack (20 beads: 5 red, 5 white per row)'],
  ['het telraam', 'abacus'],
  ['het tienkader', 'ten frame'],
  ['verliefde harten', '"love hearts": two numbers that make 10 (7 + 3)'],
  ['het splitshuis', '"number house": a number split into two parts (7 = 4 + 3)'],
  ['dubbel · de helft', 'double · half'],
  ['hoofdrekenen', 'mental maths'],
  ['Klaar!', 'Done!'],
  ['Goed zo! · Knap! · Straf!', 'Well done! · Clever! · Awesome!'],
  ['Probeer nog eens.', 'Try again.'],
];

function showSettings() {
  current = null;
  redraw = showSettings;
  stopSpeech();
  setHeader(L('Voor ouders', 'For parents'), true);
  const s = screen('settings');
  const seg = (prop, opts) => h('div', { class: 'seg' }, opts.map(([val, label]) =>
    h('button', {
      class: state[prop] === val ? 'on' : '',
      onclick: () => { state[prop] = val; save(); showSettings(); },
    }, label)));
  pickVoice();
  const vInfo = (lang, name) => (voices[lang] ? `✅ ${name}: ${voices[lang].name}` : `⚠️ ${name}: —`);
  let resetArmed = false;
  const resetBtn = h('button', { class: 'small-btn danger' }, tx(L('🗑️ Alles wissen', '🗑️ Erase all')));
  resetBtn.addEventListener('click', () => {
    if (!resetArmed) { resetArmed = true; resetBtn.replaceChildren(tx(L('Zeker? Tik nog eens', 'Sure? Tap again'))); return; }
    state.best = {}; state.stars = 0; state.stickers = []; state.learned = {};
    save();
    showHome();
  });
  s.append(h('div', { class: 'card' },
    h('div', { class: 'set-row' }, h('span', null, tx(L('🌍 Tekst op het scherm', '🌍 Text on screen'))),
      seg('display', [['nl', 'NL'], ['both', 'NL + EN'], ['en', 'EN']])),
    h('div', { class: 'set-row' }, h('span', null, tx(L('🗣️ Voorlezen', '🗣️ Read aloud'))),
      seg('speech', [['off', tx(L('Uit', 'Off'))], ['nl', 'NL'], ['both', 'NL + EN'], ['en', 'EN']])),
    h('div', { class: 'set-row' }, h('span', null, tx(L('🔔 Geluidjes', '🔔 Sounds'))),
      seg('sound', [[false, tx(L('Uit', 'Off'))], [true, tx(L('Aan', 'On'))]])),
    h('div', { class: 'set-row' },
      h('span', { class: 'muted' }, hasTTS ? [vInfo('nl', 'Nederlands'), h('br'), vInfo('en', 'English')]
        : tx(L('Dit toestel kan niet voorlezen.', 'This device cannot read aloud.'))),
      h('button', { class: 'small-btn', onclick: () => speak(L('Hallo! Honderdvierendertig. 134.', 'Hello! One hundred and thirty four. 134.')) },
        tx(L('▶️ Test stem', '▶️ Test voice')))),
    h('div', { class: 'set-row' }, h('span', null, `⭐ ${state.stars} · 🏅 ${state.stickers.length}`), resetBtn)));
  s.append(h('div', { class: 'card info' },
    h('h3', null, tx(L('Tips', 'Tips'))),
    h('ul', null,
      h('li', null, tx(L('Begin elk spel met 📖 Leren. Daar wordt het idee uitgelegd met prentjes, en alles wordt voorgelezen.',
        'Start each game with 📖 Learn. It explains the idea with pictures, and everything is read aloud.'))),
      h('li', null, tx(L('Goede volgorde: Tellen → Meer of minder → Plus → Min → Rekenrek → Hoofdrekenen → Keer → Delen → Getallen → Telraam.',
        'A good order: Counting → More or fewer → Plus → Minus → Bead rack → Mental maths → Times → Sharing → Numbers → Abacus.'))),
      h('li', null, tx(L('💡 = hulp. Het toont hoe je het oplost (samen tellen, de kikker laten springen…). Na een fout komt de hulp vanzelf.',
        '💡 = help. It shows how to solve it (counting together, the frog jumping…). After a mistake the help comes by itself.'))),
      h('li', null, tx(L('Tik op de prentjes: ze krijgen een nummer en het getal wordt gezegd. Zo leert je kind één keer per ding tellen.',
        'Tap the pictures: each gets a number and the number is said aloud. This teaches counting each thing once.'))),
      h('li', null, tx(L('Tik bovenaan op de vlag om de taal van de tekst te wisselen.',
        'Tap the flag at the top to switch the language of the text.'))),
      h('li', null, tx(L('Elke ronde heeft 8 vragen. Juist bij de eerste poging = meer sterren.',
        'Every round has 8 questions. Right on the first try = more stars.'))),
      h('li', null, tx(L('Kleuren zoals op school: H = groen, T = rood, E = blauw.',
        'Colours like at school: H (hundreds) = green, T (tens) = red, E/O (ones) = blue.'))),
      h('li', null, tx(L('Let op: in het Nederlands zeg je eerst de eenheden. 34 = vierendertig ("vier-en-dertig").',
        'Watch out: Dutch says the ones first. 34 = "vierendertig" (four-and-thirty). Children often write 43 by mistake.'))),
      h('li', null, tx(L('Stemmen zonder internet: Android Instellingen → Systeem → Talen → Tekst-naar-spraak → Google → Spraakgegevens installeren → Nederlands (België) en English.',
        'Offline voices: Android Settings → System → Languages → Text-to-speech → Google → Install voice data → Dutch (Belgium) and English.'))))));
  s.append(h('div', { class: 'card info' },
    h('h3', null, '📖 Woordenlijst · Word list'),
    h('table', { class: 'gloss' },
      h('tr', null, h('th', null, '🇧🇪 Nederlands'), h('th', null, '🇬🇧 English')),
      GLOSSARY.map(([nl, en]) => h('tr', { onclick: () => speak(nl.replace(/\(.*?\)|–.*$/g, ''), 'nl') },
        h('td', { class: 'g-nl' }, '🔊 ' + nl), h('td', null, en))))));
}

// ---------- start ----------
$('#homeBtn').addEventListener('click', () => { sfx.tap(); showHome(); });
$('#langBtn').addEventListener('click', () => {
  sfx.tap();
  state.display = { both: 'nl', nl: 'en', en: 'both' }[state.display];
  save();
  if (redraw) redraw();
});
document.addEventListener('contextmenu', (e) => e.preventDefault());
showHome();

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
