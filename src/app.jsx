import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createRoot } from 'react-dom/client';

/* ================= yardımcılar ================= */
const S = { sound: true, lang: 'tr', sfxOn: true, sfxVol: 0.8, voiceOn: true, voiceVol: 1, musicOn: true, musicVol: 0.35 };
const rnd = (a, b) => a + Math.random() * (b - a);
const ri = (a, b) => Math.floor(rnd(a, b + 1));
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const sample = (a, n) => shuffle(a).slice(0, n);
const pickOne = (a) => a[Math.floor(Math.random() * a.length)];
const cap = (s, l) => s.charAt(0).toLocaleUpperCase(l === 'tr' ? 'tr-TR' : 'en-US') + s.slice(1);
const load = (k, d) => { try { const v = localStorage.getItem('oyunBahcesi.' + k); return v == null ? d : v; } catch (e) { return d; } };
const save = (k, v) => { try { localStorage.setItem('oyunBahcesi.' + k, String(v)); } catch (e) {} };

/* ================= ses efektleri (Web Audio) ================= */
let AC = null, MG = null;
/* iPad sessiz moddayken de ses çalsın: oturumu "oynatma" türüne al */
let KEEPALIVE = null;
function playbackSession() {
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
  try {
    if (!KEEPALIVE) {
      const rate = 8000, n = rate / 2, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
      const w = (o, str) => { for (let i = 0; i < str.length; i++) v.setUint8(o + i, str.charCodeAt(i)); };
      w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
      v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
      v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
      w(36, 'data'); v.setUint32(40, n * 2, true);
      KEEPALIVE = new Audio(URL.createObjectURL(new Blob([buf], { type: 'audio/wav' })));
      KEEPALIVE.loop = true; KEEPALIVE.setAttribute('playsinline', '');
    }
    const p = KEEPALIVE.play(); if (p && p.catch) p.catch(() => {});
  } catch (e) {}
}
function ac() {
  try {
    if (!AC) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      AC = new C(); MG = AC.createGain(); MG.gain.value = 0.7 * S.sfxVol; MG.connect(AC.destination);
    }
    if (AC.state !== 'running') { const p = AC.resume(); if (p && p.catch) p.catch(() => {}); }
    return AC;
  } catch (e) { return null; }
}
function tone(f, { type = 'sine', t = 0, d = 0.2, v = 0.25, to = null, a = 0.006 } = {}) {
  const c = ac(); if (!c) return;
  const n = c.currentTime + t + 0.01;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f, n);
  if (to) o.frequency.exponentialRampToValueAtTime(to, n + d);
  g.gain.setValueAtTime(0.0001, n);
  g.gain.exponentialRampToValueAtTime(v, n + a);
  g.gain.exponentialRampToValueAtTime(0.0001, n + d);
  o.connect(g); g.connect(MG); o.start(n); o.stop(n + d + 0.05);
}
function noise(d = 0.1, v = 0.4, freq = 1600) {
  const c = ac(); if (!c) return;
  const n = c.currentTime + 0.01, len = Math.floor(c.sampleRate * d);
  const b = c.createBuffer(1, len, c.sampleRate), ch = b.getChannelData(0);
  for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  const s = c.createBufferSource(); s.buffer = b;
  const fl = c.createBiquadFilter(); fl.type = 'bandpass'; fl.frequency.value = freq; fl.Q.value = 0.8;
  const g = c.createGain(); g.gain.value = v;
  s.connect(fl); fl.connect(g); g.connect(MG); s.start(n);
}
const SFX = {
  click() { tone(520, { to: 880, d: 0.09, v: 0.18 }); },
  pop() { noise(0.1, 0.5, 1600); tone(700, { type: 'triangle', to: 140, d: 0.12, v: 0.22 }); },
  good() { [880, 1175, 1568].forEach((f, i) => tone(f, { type: 'triangle', t: i * 0.08, d: 0.25, v: 0.16 })); },
  win() { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, { type: 'triangle', t: i * 0.12, d: i === 5 ? 0.6 : 0.22, v: 0.18 })); },
  soft() { tone(392, { to: 300, d: 0.28, v: 0.13 }); tone(330, { t: 0.14, to: 262, d: 0.3, v: 0.11 }); },
  blip(i = 0) { tone(480 + i * 55, { to: 700 + i * 55, d: 0.1, v: 0.12 }); },
  whoosh() { tone(300, { to: 900, d: 0.25, v: 0.1 }); },
  piano(f) { playPiano(f); },
};

/* piyano: notalar bir kez hazırlanır, basınca hazır ses anında çalar */
const PIANO_BUF = {};
let PG = null;
function pianoBuffer(f) {
  const c = ac(); if (!c) return null;
  const key = Math.round(f);
  if (PIANO_BUF[key]) return PIANO_BUF[key];
  const sr = c.sampleRate, n = Math.floor(sr * 1.9), b = c.createBuffer(1, n, sr), d = b.getChannelData(0);
  const parts = [[1, 1, 1.1], [2, 0.42, 1.7], [3, 0.2, 2.5], [4, 0.1, 3.3], [5, 0.05, 4.1], [6, 0.025, 5]];
  const br = 1 + f / 1200;
  for (const [m, a, k] of parts) {
    const w = (2 * Math.PI * f * m * (1 + 0.0004 * m * m)) / sr, dec = Math.exp(-(k * br) / sr);
    let amp = a, ph = m > 1 ? 0.3 * m : 0;
    for (let i = 0; i < n; i++) { d[i] += amp * Math.sin(ph + w * i); amp *= dec; }
  }
  const atk = Math.floor(sr * 0.003), ham = Math.floor(sr * 0.012), rel = Math.floor(sr * 0.08);
  for (let i = 0; i < n; i++) {
    let v = d[i] * 0.3;
    if (i < atk) v *= i / atk;
    if (i > n - rel) v *= (n - i) / rel;
    if (i < ham) v += (Math.random() * 2 - 1) * 0.05 * (1 - i / ham);
    d[i] = v;
  }
  PIANO_BUF[key] = b;
  return b;
}
function playPiano(f) {
  if (!S.sound) return;
  const c = ac(); if (!c) return;
  if (!PG) { PG = c.createGain(); PG.gain.value = 0.9; PG.connect(c.destination); }
  const b = pianoBuffer(f); if (!b) return;
  const src = c.createBufferSource(); src.buffer = b; src.connect(PG); src.start(0);
}
const play = (k, ...a) => { if (S.sound && S.sfxOn && S.sfxVol > 0) SFX[k](...a); };
const setSfxVol = (v) => { S.sfxVol = v; if (MG && AC) MG.gain.setTargetAtTime(0.7 * v, AC.currentTime, 0.05); };

/* ================= arka plan müziği (dosyasız, Web Audio ile) ================= */
const MUSIC = (() => {
  let gain = null, timer = null, next = 0, step = 0, on = false, duck = 1, mute = 1;
  const SPB = 60 / 92 / 2; // sekizlik nota süresi
  const N = { C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196, A2: 110, G2: 98, F2: 87.31, A3: 220, C4: 261.63, C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880 };
  const mel = ('E5 - G5 - A5 G5 E5 - D5 - E5 G5 E5 - - - C5 - D5 - E5 G5 A5 - G5 - E5 D5 C5 - - - ' +
    'A5 - G5 - E5 - G5 - F5 - E5 D5 E5 - - - C5 - E5 - D5 - C5 D5 E5 - D5 - C5 - - -').trim().split(' ');
  const bass = ['C3', 'G2', 'A2', 'E3', 'F2', 'C3', 'G2', 'G3', 'A2', 'E3', 'F2', 'C3', 'C3', 'G2', 'C3', 'C3'];
  const note = (f, t, d, v, type) => {
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g); g.connect(gain); o.start(t); o.stop(t + d + 0.05);
  };
  const sched = () => {
    if (!AC || AC.state !== 'running') return;
    if (next < AC.currentTime) next = AC.currentTime + 0.05;
    while (next < AC.currentTime + 0.3) {
      const m = mel[step % mel.length];
      if (m !== '-') note(N[m], next, SPB * 2.2, 0.08, 'triangle');
      if (step % 4 === 0) { const b = N[bass[(step / 4) % bass.length]]; note(b, next, SPB * 4.2, 0.06, 'sine'); note(b * 2, next, SPB * 3, 0.025, 'sine'); }
      next += SPB; step++;
    }
  };
  const level = () => { if (gain && AC) gain.gain.setTargetAtTime(S.musicVol * 0.9 * duck * mute, AC.currentTime, 0.25); };
  return {
    start() { if (on) return; const c = ac(); if (!c) return; if (!gain) { gain = c.createGain(); gain.gain.value = 0; gain.connect(c.destination); } on = true; next = c.currentTime + 0.1; level(); timer = setInterval(sched, 100); },
    stop() { on = false; clearInterval(timer); if (gain && AC) gain.gain.setTargetAtTime(0, AC.currentTime, 0.1); },
    level, duck(d) { duck = d; level(); }, mute(m) { mute = m ? 0 : 1; level(); },
  };
})();

/* ================= seslendirme (Web Speech) ================= */
let VOICES = [];
const hasTTS = typeof window !== 'undefined' && 'speechSynthesis' in window;
function loadVoices() { try { VOICES = window.speechSynthesis.getVoices() || []; } catch (e) {} }
if (hasTTS) { loadVoices(); try { window.speechSynthesis.onvoiceschanged = loadVoices; } catch (e) {} }
function voiceFor(l) {
  const want = l === 'tr' ? 'tr-tr' : 'en-us', pre = l === 'tr' ? 'tr' : 'en';
  const norm = (v) => (v.lang || '').toLowerCase().replace('_', '-');
  const list = VOICES.filter((v) => norm(v).startsWith(pre));
  if (!list.length) return null;
  const exact = list.filter((v) => norm(v) === want);
  const pool = exact.length ? exact : list;
  return pool.find((v) => /samantha|yelda|enhanced|premium|natural|google/i.test(v.name)) || pool[0];
}
const KEEP = [];
function speak(text, { queue = false } = {}) {
  if (!S.sound || !S.voiceOn || S.voiceVol <= 0 || !text || !hasTTS) return;
  try {
    const s = window.speechSynthesis;
    if (!queue) s.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = S.lang === 'tr' ? 'tr-TR' : 'en-US';
    const v = voiceFor(S.lang); if (v) u.voice = v;
    u.rate = 0.9; u.pitch = 1.1; u.volume = S.voiceVol;
    u.onstart = () => MUSIC.duck(0.3);
    KEEP.push(u);
    u.onend = u.onerror = () => { const i = KEEP.indexOf(u); if (i > -1) KEEP.splice(i, 1); if (!KEEP.length) MUSIC.duck(1); };
    s.speak(u);
  } catch (e) {}
}
const hush = () => { try { hasTTS && window.speechSynthesis.cancel(); } catch (e) {} KEEP.length = 0; MUSIC.duck(1); };
function unlock() { playbackSession(); ac(); try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; window.speechSynthesis.speak(u); } catch (e) {} }

/* ================= metinler ve veriler ================= */
const T = {
  tr: {
    title: 'Minik Dünya', sub: 'Oyna, öğren, eğlen!', start: 'Başla',
    welcome: 'Hoş geldin! Hadi oynayalım!', choose: 'Bir oyun seç!',
    games: { balloon: 'Balon Patlatma', animals: 'Hayvan Dostlar', count: 'Sayı Sayma', shapes: 'Şekil Eşleştir', piano: 'Gökkuşağı Piyanosu', puzzle: 'Yapboz', memory: 'Hafıza Kartları', paint: 'Boyama', pattern: 'Sıradaki Ne?', peek: 'Ce-ee Yakala', size: 'Büyük Küçük' },
    praise: ['Aferin!', 'Harika!', 'Süper!', 'Bravo!', 'Çok güzel!'],
    retry: ['Tekrar dene!', 'Bir daha dene, yapabilirsin!', 'Hadi, bir daha!'],
    song: 'Şarkı', colors: 'Renkleri söyle',
  },
  en: {
    title: 'Tiny World', sub: 'Play, learn, have fun!', start: 'Start',
    welcome: "Welcome! Let's play!", choose: 'Pick a game!',
    games: { balloon: 'Bubble Pop', animals: 'Animal Friends', count: 'Count with Me', shapes: 'Shape Match', piano: 'Rainbow Piano', puzzle: 'Puzzle', memory: 'Memory Match', paint: 'Coloring', pattern: "What's Next?", peek: 'Peekaboo Catch', size: 'Big & Small' },
    praise: ['Great job!', 'Awesome!', 'Super!', 'Well done!', 'Yay!'],
    retry: ['Try again!', 'Almost! Try again!', 'You can do it, try again!'],
    song: 'Song', colors: 'Say colors',
  },
};

const COLORS = [
  { id: 'red', hex: '#ff4d6d', tr: 'kırmızı', en: 'red' },
  { id: 'orange', hex: '#ff9f1c', tr: 'turuncu', en: 'orange' },
  { id: 'yellow', hex: '#ffd23f', tr: 'sarı', en: 'yellow' },
  { id: 'green', hex: '#2ec27e', tr: 'yeşil', en: 'green' },
  { id: 'blue', hex: '#3a86ff', tr: 'mavi', en: 'blue' },
  { id: 'purple', hex: '#9b5de5', tr: 'mor', en: 'purple' },
  { id: 'pink', hex: '#ff70c3', tr: 'pembe', en: 'pink' },
];

const PIANO = [
  { hex: '#ff4d6d', tr: 'kırmızı', en: 'red', f: 523.25, n: ['Do', 'C'] },
  { hex: '#ff9f1c', tr: 'turuncu', en: 'orange', f: 587.33, n: ['Re', 'D'] },
  { hex: '#ffd23f', tr: 'sarı', en: 'yellow', f: 659.25, n: ['Mi', 'E'] },
  { hex: '#2ec27e', tr: 'yeşil', en: 'green', f: 698.46, n: ['Fa', 'F'] },
  { hex: '#3a86ff', tr: 'mavi', en: 'blue', f: 783.99, n: ['Sol', 'G'] },
  { hex: '#5a4fcf', tr: 'lacivert', en: 'indigo', f: 880.0, n: ['La', 'A'] },
  { hex: '#b15de5', tr: 'mor', en: 'purple', f: 987.77, n: ['Si', 'B'] },
];
const TWINKLE = [0, 0, 4, 4, 5, 5, 4, -1, 3, 3, 2, 2, 1, 1, 0];

const ANIMALS = [
  ['lion', '🦁', 'aslan', 'lion'], ['elephant', '🐘', 'fil', 'elephant'], ['cat', '🐱', 'kedi', 'cat'],
  ['dog', '🐶', 'köpek', 'dog'], ['cow', '🐮', 'inek', 'cow'], ['monkey', '🐵', 'maymun', 'monkey'],
  ['frog', '🐸', 'kurbağa', 'frog'], ['rabbit', '🐰', 'tavşan', 'rabbit'], ['bear', '🐻', 'ayı', 'bear'],
  ['duck', '🦆', 'ördek', 'duck'], ['horse', '🐴', 'at', 'horse'], ['giraffe', '🦒', 'zürafa', 'giraffe'],
  ['penguin', '🐧', 'penguen', 'penguin'], ['tiger', '🐯', 'kaplan', 'tiger'], ['chick', '🐥', 'civciv', 'chick'],
  ['fish', '🐟', 'balık', 'fish'],
].map(([id, e, tr, en]) => ({ id, e, tr, en }));
const ANIMAL_IMG = { lion: 'animals_01', elephant: 'animals_02', giraffe: 'animals_03', tiger: 'animals_04', bear: 'animals_05', monkey: 'animals_10', cow: 'animals_11', horse: 'animals_12', dog: 'animals_15', cat: 'animals_16', rabbit: 'animals_17', fish: 'sea_02', penguin: 'sea_16', duck: 'birds_11', chick: 'birds_14' };
ANIMALS.forEach((a) => { const n = ANIMAL_IMG[a.id]; if (n) a.img = `img/${n}.jpg`; });

const ITEMS = [
  ['🍎', 'elma', 'apple', 'apples'], ['🍌', 'muz', 'banana', 'bananas'], ['🍓', 'çilek', 'strawberry', 'strawberries'],
  ['⭐', 'yıldız', 'star', 'stars'], ['🍊', 'portakal', 'orange', 'oranges'], ['🍉', 'karpuz', 'watermelon', 'watermelons'],
  ['🧁', 'kek', 'cupcake', 'cupcakes'], ['🐞', 'uğur böceği', 'ladybug', 'ladybugs'],
].map(([e, tr, s, p]) => ({ e, tr, s, p }));

const STAR5 = (() => { const p = []; for (let i = 0; i < 10; i++) { const r = i % 2 ? 19 : 45, a = -Math.PI / 2 + (i * Math.PI) / 5; p.push((50 + r * Math.cos(a)).toFixed(1) + ',' + (54 + r * Math.sin(a)).toFixed(1)); } return p.join(' '); })();
const SHAPES = [
  { id: 'circle', tr: 'daire', en: 'circle', el: (p) => <circle cx="50" cy="50" r="42" {...p} /> },
  { id: 'square', tr: 'kare', en: 'square', el: (p) => <rect x="10" y="10" width="80" height="80" rx="12" {...p} /> },
  { id: 'triangle', tr: 'üçgen', en: 'triangle', el: (p) => <polygon points="50,8 94,88 6,88" strokeLinejoin="round" {...p} /> },
  { id: 'star', tr: 'yıldız', en: 'star', el: (p) => <polygon points={STAR5} strokeLinejoin="round" {...p} /> },
  { id: 'heart', tr: 'kalp', en: 'heart', el: (p) => <path d="M50 88 C20 66 6 50 6 32 C6 18 17 8 30 8 C39 8 46 13 50 21 C54 13 61 8 70 8 C83 8 94 18 94 32 C94 50 80 66 50 88 Z" {...p} /> },
  { id: 'hexagon', tr: 'altıgen', en: 'hexagon', el: (p) => <polygon points="27,10 73,10 96,50 73,90 27,90 4,50" strokeLinejoin="round" {...p} /> },
];

const TOY = 'select-none touch-manipulation transition-all duration-200 active:scale-95';
const BTN3D = 'shadow-[0_6px_0_rgba(0,0,0,0.18)] active:shadow-[0_2px_0_rgba(0,0,0,0.18)] active:translate-y-1';

/* ================= ortak parçalar ================= */
function useAsk(fx, text, key, delay = 250) {
  useEffect(() => {
    fx.setPrompt(text);
    const t = setTimeout(() => fx.ask(text), delay);
    return () => clearTimeout(t);
  }, [text, key]);
}

function Pill({ text, children }) {
  return (
    <button onClick={() => { play('click'); speak(text); }}
      className={`${TOY} mx-auto mt-1 mb-2 flex items-center gap-3 bg-white/90 rounded-full pl-3 pr-6 py-2 shadow-[0_5px_0_rgba(0,0,0,0.12)] active:shadow-none text-[clamp(1.05rem,2.5vw,1.7rem)] font-extrabold text-[#2b2d42] max-w-[92vw]`}>
      <span className="text-[1.3em] leading-none">🔊</span>
      <span className="truncate">{children || text}</span>
    </button>
  );
}

function Burst({ x, y, big }) {
  const [ps] = useState(() => Array.from({ length: big ? 42 : 24 }, () => {
    const a = rnd(0, Math.PI * 2), r = rnd(110, big ? 440 : 260);
    return { e: pickOne(['⭐', '✨', '🌟', '🎉', '💖', '🎈', '🍬']), dx: Math.cos(a) * r, dy: Math.sin(a) * r - 70, rot: rnd(-360, 360), s: rnd(1.4, big ? 3 : 2.2), dl: rnd(0, 0.15) };
  }));
  return (
    <div className="absolute" style={{ left: x ?? '50%', top: y ?? '45%' }}>
      {ps.map((p, i) => (
        <span key={i} className="cf" style={{ '--dx': p.dx + 'px', '--dy': p.dy + 'px', '--r': p.rot + 'deg', fontSize: p.s + 'rem', animationDelay: p.dl + 's' }}>{p.e}</span>
      ))}
    </div>
  );
}

function ShapeSvg({ s, fill, stroke, sw = 0, dash }) {
  return (
    <svg viewBox="0 0 100 100" className="w-full h-full overflow-visible drop">
      {s.el({ fill, stroke, strokeWidth: sw, strokeDasharray: dash })}
    </svg>
  );
}

/* ================= 1. BALON PATLATMA ================= */
function Balloons({ lang, fx }) {
  const [list, setList] = useState([]);
  const [parts, setParts] = useState([]);
  const [target, setTarget] = useState(() => pickOne(COLORS));
  const [got, setGot] = useState(0);
  const [round, setRound] = useState(0);
  const box = useRef(null);
  const tRef = useRef(target); tRef.current = target;
  const lock = useRef(false);
  const prompt = lang === 'tr' ? `${cap(target.tr, 'tr')} balonu patlat!` : `Pop the ${target.en} balloon!`;
  useAsk(fx, prompt, round);

  useEffect(() => {
    const spawn = () => setList((l) => {
      if (l.length >= 8) return l;
      const c = Math.random() < 0.4 ? tRef.current : pickOne(COLORS);
      return [...l, { id: Math.random(), c, x: rnd(3, 80), d: rnd(7, 10.5), s: rnd(0.85, 1.15), w: rnd(2.4, 3.8) }];
    });
    spawn();
    const a = setTimeout(spawn, 450);
    const iv = setInterval(spawn, 1100);
    return () => { clearInterval(iv); clearTimeout(a); };
  }, []);

  const pop = (b, e) => {
    const r = e.currentTarget.getBoundingClientRect(), br = box.current.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height * 0.36;
    setList((l) => l.filter((q) => q.id !== b.id));
    const pid = Math.random();
    setParts((p) => [...p, { id: pid, x: cx - br.left, y: cy - br.top, c: b.c.hex }]);
    setTimeout(() => setParts((p) => p.filter((q) => q.id !== pid)), 750);
    play('pop');
    const name = cap(b.c[lang], lang);
    if (b.c.id === target.id && !lock.current) {
      const n = got + 1;
      fx.star(); play('good'); fx.celebrate(cx, cy, false);
      if (n >= 3) {
        lock.current = true; setGot(3);
        setTimeout(() => play('win'), 250);
        fx.celebrate(null, null, true);
        fx.say(`${name}! ${pickOne(T[lang].praise)}`);
        setTimeout(() => {
          setTarget((t) => pickOne(COLORS.filter((c) => c.id !== t.id)));
          setGot(0); setRound((x) => x + 1); lock.current = false;
        }, 1900);
      } else { setGot(n); fx.say(`${name}! ${pickOne(T[lang].praise)}`); }
    } else fx.say(name);
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="flex items-center justify-center gap-3 px-3">
        <Pill text={prompt}>
          <span className="inline-flex items-center gap-2">
            <span className="mini-bal" style={{ '--c': target.hex }} />
            {prompt}
          </span>
        </Pill>
      </div>
      <div className="flex justify-center gap-2 text-[clamp(1.4rem,3.5vw,2.4rem)] leading-none">
        {[0, 1, 2].map((i) => <span key={i} className={i < got ? 'pulse' : 'opacity-30 grayscale'}>⭐</span>)}
      </div>
      <div ref={box} className="relative flex-1 overflow-hidden">
        {list.map((b) => (
          <div key={b.id} className="balloon" style={{ left: b.x + '%', '--d': b.d + 's', width: `calc(var(--bs) * ${b.s})` }}
            onAnimationEnd={(e) => { if (e.target === e.currentTarget) setList((l) => l.filter((q) => q.id !== b.id)); }}
            onPointerDown={(e) => pop(b, e)}>
            <div className="sway" style={{ '--w': b.w + 's' }}>
              <div className="bal" style={{ '--c': b.c.hex }} />
              <svg viewBox="0 0 20 60" className="block mx-auto" style={{ width: '18%', height: 'calc(var(--bs) * .45)' }}>
                <path d="M10 0 C2 12 18 22 10 34 C4 44 14 52 10 60" stroke="rgba(60,60,80,.45)" strokeWidth="1.6" fill="none" />
              </svg>
            </div>
          </div>
        ))}
        {parts.map((p) => (
          <div key={p.id} className="absolute pointer-events-none" style={{ left: p.x, top: p.y }}>
            {Array.from({ length: 12 }, (_, i) => {
              const a = (i / 12) * Math.PI * 2, r = 60 + (i % 3) * 22;
              return <span key={i} className="pt" style={{ background: p.c, '--dx': Math.cos(a) * r + 'px', '--dy': Math.sin(a) * r + 'px' }} />;
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ================= 2. HAYVAN DOSTLAR ================= */
function Animals({ lang, fx }) {
  const make = (prev) => {
    const all = ANIMALS.filter((a) => a.img);
    const pool = all.filter((a) => !prev || a.id !== prev.target.id);
    const target = pickOne(pool);
    const opts = shuffle([target, ...sample(all.filter((a) => a.id !== target.id), 3)]);
    return { opts, target, id: Math.random() };
  };
  const [r, setR] = useState(() => make());
  const [jump, setJump] = useState(null);
  const [shake, setShake] = useState(null);
  const lock = useRef(false);
  const prompt = lang === 'tr' ? `${cap(r.target.tr, 'tr')} nerede?` : `Where is the ${r.target.en}?`;
  useAsk(fx, prompt, r.id);

  const tap = (a) => {
    if (lock.current) return;
    if (a.id === r.target.id) {
      lock.current = true; setJump(a.id);
      play('good'); setTimeout(() => play('win'), 200);
      fx.star(); fx.celebrate();
      fx.say(lang === 'tr' ? `${pickOne(T.tr.praise)} Bu bir ${a.tr}!` : `${pickOne(T.en.praise)} That's the ${a.en}!`);
      setTimeout(() => { setJump(null); setR((p) => make(p)); lock.current = false; }, 2100);
    } else {
      setShake(a.id); setTimeout(() => setShake(null), 520);
      play('soft');
      fx.say(lang === 'tr' ? `Bu bir ${a.tr}. ${pickOne(T.tr.retry)}` : `That's the ${a.en}. ${pickOne(T.en.retry)}`);
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <Pill text={prompt}>{prompt}</Pill>
      <div className="flex-1 min-h-0 flex items-center justify-center px-4 pb-[max(16px,env(safe-area-inset-bottom))]">
        <div key={r.id} className="grid grid-cols-2 landscape:grid-cols-4 gap-4 sm:gap-6 w-full max-w-5xl justify-items-center">
          {r.opts.map((a, i) => (
            <div key={a.id} className={`acard appear ${jump === a.id ? 'jump' : ''} ${shake === a.id ? 'shake' : ''}`} style={{ animationDelay: jump || shake ? '0s' : i * 0.08 + 's' }}>
              <button onPointerDown={() => tap(a)}
                className={`${TOY} ${BTN3D} w-full h-full rounded-[32px] bg-white flex flex-col items-center justify-center ${jump === a.id ? 'ring-8 ring-[#ffd23f]' : ''}`}>
                {a.img
                  ? <img src={a.img} alt="" draggable="false" className="w-[86%] rounded-[22px] object-cover pointer-events-none" style={{ height: '70%' }} />
                  : <span className="leading-none" style={{ fontSize: 'calc(var(--ac) * .55)' }}>{a.e}</span>}
                <span className="font-extrabold text-[#5c5f7a] mt-1" style={{ fontSize: 'calc(var(--ac) * .1)' }}>{cap(a[lang], lang)}</span>
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ================= 3. SAYI SAYMA ================= */
const CH = ['#ff4d6d', '#3a86ff', '#2ec27e', '#ff9f1c'];
function Count({ lang, fx }) {
  const make = (prev) => {
    let n; do { n = ri(1, 10); } while (prev && n === prev.n);
    const set = new Set([n]);
    while (set.size < 3) { const c = n + ri(-3, 3); if (c >= 1 && c <= 10) set.add(c); }
    return { n, item: pickOne(ITEMS), ch: shuffle([...set]), id: Math.random() };
  };
  const [r, setR] = useState(() => make());
  const [counted, setCounted] = useState([]);
  const [shake, setShake] = useState(null);
  const [ok, setOk] = useState(null);
  const lock = useRef(false);
  const prompt = lang === 'tr' ? `Kaç tane ${r.item.tr} var?` : `How many ${r.item.p}?`;
  useAsk(fx, prompt, r.id, 450 + r.n * 280);

  useEffect(() => {
    const ts = [];
    for (let i = 0; i < r.n; i++) ts.push(setTimeout(() => play('blip', i), 300 + i * 280));
    return () => ts.forEach(clearTimeout);
  }, [r.id]);

  const tapItem = (i) => {
    const k = counted.indexOf(i);
    if (k >= 0) { play('blip', k); fx.say(String(k + 1)); return; }
    play('blip', counted.length);
    fx.say(String(counted.length + 1));
    setCounted((c) => [...c, i]);
  };
  const choose = (c) => {
    if (lock.current) return;
    if (c === r.n) {
      lock.current = true; setOk(c);
      play('good'); setTimeout(() => play('win'), 200);
      fx.star(); fx.celebrate();
      fx.say(lang === 'tr' ? `Doğru! ${r.n} ${r.item.tr}!` : `Yes! ${r.n} ${r.n === 1 ? r.item.s : r.item.p}!`);
      setTimeout(() => { setR((p) => make(p)); setCounted([]); setOk(null); lock.current = false; }, 2400);
    } else {
      setShake(c); setTimeout(() => setShake(null), 520);
      play('soft');
      fx.say(lang === 'tr' ? `${pickOne(T.tr.retry)} Dokunarak sayabilirsin.` : `${pickOne(T.en.retry)} Tap them to count.`);
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <Pill text={prompt}>{prompt}</Pill>
      <div className="flex-1 min-h-0 flex flex-col items-center justify-evenly px-4 pb-[max(16px,env(safe-area-inset-bottom))] gap-3">
        <div key={r.id} className="bg-white/75 rounded-[36px] p-4 sm:p-6 shadow-[0_10px_30px_rgba(40,60,120,0.15)] flex flex-wrap justify-center gap-3"
          style={{ maxWidth: 'calc(var(--it) * 5 + 12px * 4 + 48px)' }}>
          {Array.from({ length: r.n }, (_, i) => {
            const k = counted.indexOf(i);
            return (
              <button key={i} onPointerDown={() => tapItem(i)} className="relative appear touch-manipulation select-none"
                style={{ width: 'var(--it)', height: 'var(--it)', fontSize: 'calc(var(--it) * .78)', lineHeight: 1, animationDelay: 0.3 + i * 0.28 + 's' }}>
                <span className={k >= 0 ? 'inline-block pulse' : 'inline-block'}>{r.item.e}</span>
                {k >= 0 && (
                  <span className="absolute -top-1 -right-1 bg-[#ff4d6d] text-white font-extrabold rounded-full flex items-center justify-center shadow"
                    style={{ width: 'calc(var(--it) * .42)', height: 'calc(var(--it) * .42)', fontSize: 'calc(var(--it) * .26)' }}>{k + 1}</span>
                )}
              </button>
            );
          })}
        </div>
        <div className="flex gap-4 sm:gap-8">
          {r.ch.map((c, i) => (
            <div key={r.id + '-' + c} className={`${shake === c ? 'shake' : ''} ${ok === c ? 'jump' : ''}`}>
              <button onPointerDown={() => choose(c)}
                className={`${TOY} ${BTN3D} rounded-[30px] text-white font-extrabold flex items-center justify-center ${ok === c ? 'ring-8 ring-[#ffd23f]' : ''}`}
                style={{ background: CH[i], width: 'var(--nb)', height: 'var(--nb)', fontSize: 'calc(var(--nb) * .58)', textShadow: '0 3px 0 rgba(0,0,0,.15)' }}>{c}</button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ================= 4. ŞEKİL EŞLEŞTİR (tut-kaydır + dokun-dokun) ================= */
function Shapes({ lang, fx }) {
  const make = () => {
    const sh = sample(SHAPES, 4), cols = sample(COLORS, 4);
    return { items: sh.map((s, i) => ({ ...s, c: cols[i].hex })), slots: shuffle(sh.map((s) => s.id)), id: Math.random() };
  };
  const [r, setR] = useState(make);
  const [sel, setSel] = useState(null);
  const [filled, setFilled] = useState([]);
  const [fly, setFly] = useState(null);
  const [bad, setBad] = useState(null);
  const [drag, setDrag] = useState(null);
  const [hover, setHover] = useState(null);
  const pRef = useRef({}), sRef = useRef({}), busy = useRef(false);
  const prompt = lang === 'tr' ? 'Şekli tut, gölgesine kaydır!' : 'Drag each shape to its shadow!';
  useAsk(fx, prompt, r.id);
  const nm = (id) => cap(SHAPES.find((x) => x.id === id)[lang], lang);

  const slotAt = (x, y) => {
    for (const id of r.slots) {
      const el = sRef.current[id];
      if (!el || filled.includes(id)) continue;
      const b = el.getBoundingClientRect(), pad = b.width * 0.22;
      if (x > b.left - pad && x < b.right + pad && y > b.top - pad && y < b.bottom + pad) return id;
    }
    return null;
  };
  const place = (id) => {
    const a = pRef.current[id].getBoundingClientRect(), b = sRef.current[id].getBoundingClientRect();
    busy.current = true; play('whoosh'); setSel(id);
    setFly({ id, dx: b.left + b.width / 2 - (a.left + a.width / 2), dy: b.top + b.height / 2 - (a.top + a.height / 2), s: b.width / a.width });
    setTimeout(() => {
      const nf = [...filled, id];
      setFilled(nf); setFly(null); setSel(null); busy.current = false;
      play('good'); fx.star();
      if (nf.length === r.items.length) {
        busy.current = true;
        setTimeout(() => play('win'), 200);
        fx.celebrate(null, null, true);
        fx.say(lang === 'tr' ? 'Hepsini eşleştirdin! Süpersin!' : 'You matched them all! You are super!');
        setTimeout(() => { setR(make()); setFilled([]); busy.current = false; }, 2700);
      } else fx.say(`${pickOne(T[lang].praise)} ${nm(id)}!`);
    }, 460);
  };
  const wrong = (id) => { setBad(id); setTimeout(() => setBad(null), 520); play('soft'); fx.say(pickOne(T[lang].retry)); };

  const down = (e, it) => {
    if (busy.current || filled.includes(it.id) || drag) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {}
    setDrag({ id: it.id, pid: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0, moved: false });
    if (sel !== it.id) { setSel(it.id); play('click'); fx.say(nm(it.id)); }
  };
  const move = (e) => {
    if (!drag || e.pointerId !== drag.pid) return;
    const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
    const moved = drag.moved || Math.hypot(dx, dy) > 10;
    setDrag({ ...drag, dx, dy, moved });
    setHover(moved ? slotAt(e.clientX, e.clientY) : null);
  };
  const up = (e) => {
    if (!drag || e.pointerId !== drag.pid) return;
    const d = drag; setDrag(null); setHover(null);
    if (!d.moved) return;
    const s = slotAt(e.clientX, e.clientY);
    if (s === d.id) place(d.id);
    else if (s) wrong(s);
  };
  const cancel = () => { setDrag(null); setHover(null); };
  const tapSlot = (id) => {
    if (busy.current || filled.includes(id) || drag) return;
    if (!sel) { play('soft'); fx.say(prompt); return; }
    if (sel === id) place(id); else wrong(id);
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <Pill text={prompt}>✋ {prompt}</Pill>
      <div key={r.id} className="flex-1 min-h-0 flex flex-col items-center justify-evenly px-4 pb-[max(16px,env(safe-area-inset-bottom))]">
        <div className="bg-white/55 rounded-[40px] p-4 sm:p-6 flex flex-wrap justify-center gap-[clamp(12px,3vw,36px)] shadow-[inset_0_4px_14px_rgba(40,60,120,0.12)]">
          {r.slots.map((id) => {
            const s = SHAPES.find((x) => x.id === id), it = r.items.find((x) => x.id === id), done = filled.includes(id), hv = hover === id;
            return (
              <button key={id} ref={(el) => (sRef.current[id] = el)} onPointerDown={() => tapSlot(id)}
                className={`relative touch-manipulation select-none transition-transform duration-200 ${bad === id ? 'shake' : ''}`}
                style={{ width: 'var(--sh)', height: 'var(--sh)', transform: hv ? 'scale(1.12)' : 'none' }}>
                {done
                  ? <div className="appear w-full h-full"><ShapeSvg s={s} fill={it.c} stroke="#fff" sw={4} /></div>
                  : <ShapeSvg s={s} fill={hv ? 'rgba(255,255,255,.75)' : 'rgba(70,80,120,.22)'} stroke={hv ? '#3a86ff' : 'rgba(70,80,120,.45)'} sw={hv ? 5 : 3} dash="7 6" />}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap justify-center gap-[clamp(12px,3vw,36px)]">
          {r.items.map((it, i) => {
            const done = filled.includes(it.id), f = fly && fly.id === it.id;
            const dragging = drag && drag.id === it.id && drag.moved, on = sel === it.id && !f && !dragging;
            const st = f
              ? { transform: `translate(${fly.dx}px,${fly.dy}px) scale(${fly.s})`, transition: 'transform .45s cubic-bezier(.45,1.35,.6,1)' }
              : dragging
                ? { transform: `translate(${drag.dx}px,${drag.dy}px) scale(1.15)`, transition: 'none', filter: 'drop-shadow(0 18px 14px rgba(30,40,90,.3))' }
                : { transition: 'transform .3s cubic-bezier(.3,1.4,.5,1)' };
            return (
              <div key={it.id} ref={(el) => (pRef.current[it.id] = el)} className="appear"
                style={{ width: 'var(--sh)', height: 'var(--sh)', animationDelay: i * 0.1 + 's', visibility: done ? 'hidden' : 'visible', zIndex: f || dragging ? 40 : 1, position: 'relative' }}>
                <button onPointerDown={(e) => down(e, it)} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel}
                  className={`w-full h-full select-none ${on ? 'wiggle' : ''}`} style={{ ...st, touchAction: 'none' }}>
                  <ShapeSvg s={it} fill={it.c} stroke={on || dragging ? '#fff' : 'rgba(255,255,255,.7)'} sw={on || dragging ? 7 : 3} />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ================= 5. GÖKKUŞAĞI PİYANOSU ================= */
function Piano({ lang, fx }) {
  const [down, setDown] = useState({});
  const [notes, setNotes] = useState([]);
  const [sayC, setSayC] = useState(() => load('pianoSay', '0') === '1');
  const lastSay = useRef(0);
  useEffect(() => save('pianoSay', sayC ? '1' : '0'), [sayC]);
  useEffect(() => { PIANO.forEach((k, i) => setTimeout(() => pianoBuffer(k.f), 20 + i * 40)); }, []);
  const [song, setSong] = useState(false);
  const timers = useRef([]);
  const sayRef = useRef(sayC); sayRef.current = sayC;
  const prompt = lang === 'tr' ? 'Tuşlara bas, müzik yap!' : 'Press the keys and make music!';
  useAsk(fx, prompt, 0);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const hit = (i, talk = true) => {
    const k = PIANO[i];
    playPiano(k.f);
    setDown((d) => ({ ...d, [i]: true }));
    setTimeout(() => setDown((d) => ({ ...d, [i]: false })), 190);
    const id = Math.random();
    setNotes((n) => [...n, { id, i, e: pickOne(['🎵', '🎶', '♪', '♫']), dx: rnd(-40, 40), r: rnd(-30, 30) }]);
    setTimeout(() => setNotes((n) => n.filter((q) => q.id !== id)), 1300);
    // renk adı: sadece tuşlara yavaş basılıyorsa ve konuşma bitmişse (notaları bölmesin)
    const now = Date.now(), quiet = now - lastSay.current > 1200;
    lastSay.current = now;
    if (talk && sayRef.current && quiet && !(hasTTS && window.speechSynthesis.speaking)) fx.say(cap(k[lang], lang));
  };
  /* parmak/kalem takibi: basınca çal, tuşlar üzerinde kayınca sıradaki notayı çal */
  const fingers = useRef(new Map());
  const keyAt = (e) => { const el = document.elementFromPoint(e.clientX, e.clientY); const b = el && el.closest && el.closest('[data-k]'); return b ? +b.dataset.k : -1; };
  const kDown = (e) => {
    e.preventDefault();
    try { e.currentTarget.releasePointerCapture && e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) {}
    const k = keyAt(e); fingers.current.set(e.pointerId, k);
    if (k >= 0) hit(k);
  };
  const kMove = (e) => {
    if (!fingers.current.has(e.pointerId)) return;
    const k = keyAt(e);
    if (k >= 0 && k !== fingers.current.get(e.pointerId)) { fingers.current.set(e.pointerId, k); hit(k, false); }
  };
  const kUp = (e) => { fingers.current.delete(e.pointerId); };
  const playSong = () => {
    if (song) return;
    play('click'); hush(); setSong(true);
    timers.current.forEach(clearTimeout); timers.current = [];
    TWINKLE.forEach((n, j) => { if (n >= 0) timers.current.push(setTimeout(() => hit(n, false), 300 + j * 430)); });
    timers.current.push(setTimeout(() => { setSong(false); fx.celebrate(); fx.say(pickOne(T[lang].praise)); }, 300 + TWINKLE.length * 430 + 300));
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <Pill text={prompt}>{prompt}</Pill>
      <div className="flex justify-center gap-3 mb-3 px-3">
        <button onClick={() => { play('click'); setSayC((v) => !v); }}
          className={`${TOY} ${BTN3D} rounded-full px-5 py-2 font-extrabold text-[clamp(1rem,2.2vw,1.4rem)] ${sayC ? 'bg-[#2ec27e] text-white' : 'bg-white text-[#5c5f7a]'}`}>
          🗣️ {T[lang].colors} {sayC ? '✓' : ''}
        </button>
        <button onClick={playSong}
          className={`${TOY} ${BTN3D} rounded-full px-5 py-2 font-extrabold text-[clamp(1rem,2.2vw,1.4rem)] bg-[#ffd23f] text-[#5a3d00] ${song ? 'opacity-60' : ''}`}>
          ⭐ {T[lang].song}
        </button>
      </div>
      <div className="flex-1 min-h-0 flex gap-[clamp(6px,1.4vw,16px)] px-[max(12px,env(safe-area-inset-left))] pb-[max(18px,env(safe-area-inset-bottom))]"
        style={{ touchAction: 'none' }} onPointerDown={kDown} onPointerMove={kMove} onPointerUp={kUp} onPointerCancel={kUp} onPointerLeave={kUp}>
        {PIANO.map((k, i) => (
          <div key={i} className="relative flex-1 h-full">
            {notes.filter((n) => n.i === i).map((n) => (
              <span key={n.id} className="note" style={{ '--dx': n.dx + 'px', '--r': n.r + 'deg', color: k.hex }}>{n.e}</span>
            ))}
            <button data-k={i} tabIndex={-1} aria-label={k.n[lang === 'tr' ? 0 : 1]}
              className="key touch-manipulation select-none w-full h-full rounded-t-2xl rounded-b-[30px] flex flex-col items-center justify-end pb-[6%]"
              style={{
                background: `linear-gradient(180deg, color-mix(in srgb, ${k.hex} 55%, #fff) 0%, ${k.hex} 55%, color-mix(in srgb, ${k.hex} 80%, #000) 100%)`,
                transform: down[i] ? 'translateY(8px)' : 'none',
                boxShadow: down[i] ? `0 2px 0 color-mix(in srgb, ${k.hex} 60%, #000)` : `0 10px 0 color-mix(in srgb, ${k.hex} 60%, #000), 0 14px 22px rgba(0,0,0,.18)`,
                filter: down[i] ? 'brightness(1.12)' : 'none',
              }}>
              <span className="bg-white/90 rounded-full font-extrabold text-[#2b2d42] flex items-center justify-center"
                style={{ width: 'min(70%, 72px)', aspectRatio: '1', fontSize: 'clamp(.9rem, 2.4vw, 1.6rem)' }}>{k.n[lang === 'tr' ? 0 : 1]}</span>
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ================= ortak: yön kancası ================= */
function useLand() {
  const q = () => window.innerWidth > window.innerHeight;
  const [l, setL] = useState(q);
  useEffect(() => { const f = () => setL(q()); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, []);
  return l;
}

/* ================= 6. YAPBOZ (PUZZLE) ================= */
const PZ_RAW = [
  ['animals', '🦁', 'Hayvanlar', 'Animals', 'sky', 'linear-gradient(150deg,#ffd23f,#ff9f1c)',
    '🦁|aslan|lion;🐘|fil|elephant;🦒|zürafa|giraffe;🐯|kaplan|tiger;🐻|ayı|bear;🐼|panda|panda;🐨|koala|koala;🦓|zebra|zebra;🦘|kanguru|kangaroo;🐒|maymun|monkey;🐄|inek|cow;🐎|at|horse;🐑|koyun|sheep;🐐|keçi|goat;🐕|köpek|dog;🐈|kedi|cat;🐇|tavşan|rabbit;🦊|tilki|fox;🦌|geyik|deer;🐿️|sincap|squirrel;🦔|kirpi|hedgehog;🐪|deve|camel;🦛|su aygırı|hippo;🦏|gergedan|rhino'],
  ['plants', '🌻', 'Bitkiler', 'Plants', 'garden', 'linear-gradient(150deg,#9be15d,#2ec27e)',
    '🌻|ayçiçeği|sunflower;🌷|lale|tulip;🌹|gül|rose;🌸|kiraz çiçeği|cherry blossom;🌼|papatya|daisy;🌺|hibiskus|hibiscus;💐|çiçek buketi|bouquet;🌵|kaktüs|cactus;🌴|palmiye|palm tree;🌳|ağaç|tree;🌲|çam ağacı|pine tree;🍀|yonca|clover;🌿|yeşil yapraklar|green leaves;🍁|akçaağaç yaprağı|maple leaf;🍂|sonbahar yaprakları|autumn leaves;🌾|başak|wheat;🪴|saksı çiçeği|potted plant;🍄|mantar|mushroom;🌱|fide|sprout;🪻|sümbül|hyacinth;🪷|nilüfer|lotus;🎋|bambu|bamboo'],
  ['fruits', '🍓', 'Meyveler', 'Fruits', 'table', 'linear-gradient(150deg,#ff8db4,#ff4d6d)',
    '🍎|elma|apple;🍐|armut|pear;🍊|portakal|orange;🍋|limon|lemon;🍌|muz|banana;🍉|karpuz|watermelon;🍇|üzüm|grapes;🍓|çilek|strawberry;🫐|yaban mersini|blueberries;🍈|kavun|melon;🍒|kiraz|cherries;🍑|şeftali|peach;🥭|mango|mango;🍍|ananas|pineapple;🥥|hindistan cevizi|coconut;🥝|kivi|kiwi;🍏|yeşil elma|green apple;🥑|avokado|avocado;🫒|zeytin|olives;🌰|kestane|chestnut'],
  ['veggies', '🥕', 'Sebzeler', 'Vegetables', 'table', 'linear-gradient(150deg,#ffb86b,#ff7a3d)',
    '🍅|domates|tomato;🥕|havuç|carrot;🌽|mısır|corn;🥦|brokoli|broccoli;🥒|salatalık|cucumber;🫑|dolmalık biber|bell pepper;🌶️|acı biber|chili pepper;🍆|patlıcan|eggplant;🥔|patates|potato;🧅|soğan|onion;🧄|sarımsak|garlic;🥬|marul|lettuce;🫛|bezelye|peas;🍠|tatlı patates|sweet potato;🥜|yer fıstığı|peanuts;🫘|fasulye|beans;🫚|zencefil|ginger;🎃|bal kabağı|pumpkin;🥗|salata|salad;🍲|sebze çorbası|vegetable soup'],
  ['vehicles', '🚗', 'Taşıtlar', 'Vehicles', 'road', 'linear-gradient(150deg,#7ab6ff,#4c6fff)',
    '🚗|araba|car;🚕|taksi|taxi;🚌|otobüs|bus;🚓|polis arabası|police car;🚑|ambulans|ambulance;🚒|itfaiye|fire truck;🚚|kamyon|truck;🚜|traktör|tractor;🏎️|yarış arabası|race car;🏍️|motosiklet|motorcycle;🚲|bisiklet|bicycle;🛴|scooter|scooter;🚂|tren|train;✈️|uçak|airplane;🚁|helikopter|helicopter;⛵|yelkenli|sailboat;🚢|gemi|ship;🚐|minibüs|minibus;🚙|cip|jeep;🛻|kamyonet|pickup truck;🚛|tır|big truck'],
  ['sea', '🐬', 'Deniz', 'Sea', 'sea', 'linear-gradient(150deg,#4fe0e6,#1484c9)',
    '🐠|tropik balık|tropical fish;🐟|balık|fish;🐡|balon balığı|pufferfish;🦈|köpek balığı|shark;🐬|yunus|dolphin;🐳|balina|whale;🐋|mavi balina|blue whale;🐙|ahtapot|octopus;🦑|kalamar|squid;🦀|yengeç|crab;🦞|ıstakoz|lobster;🦐|karides|shrimp;🐚|deniz kabuğu|seashell;🐢|kaplumbağa|turtle;🦭|fok|seal;🐧|penguen|penguin;🪼|denizanası|jellyfish;🪸|mercan|coral;🦦|su samuru|otter;🐊|timsah|crocodile'],
  ['birds', '🦋', 'Kuşlar ve Böcekler', 'Birds & Bugs', 'garden', 'linear-gradient(150deg,#c38bff,#ff70c3)',
    '🦋|kelebek|butterfly;🐝|arı|bee;🐞|uğur böceği|ladybug;🐛|tırtıl|caterpillar;🐌|salyangoz|snail;🐜|karınca|ant;🦗|çekirge|cricket;🐦|kuş|bird;🦜|papağan|parrot;🦉|baykuş|owl;🦆|ördek|duck;🐔|tavuk|chicken;🐓|horoz|rooster;🐥|civciv|chick;🦢|kuğu|swan;🦩|flamingo|flamingo;🦚|tavus kuşu|peacock;🕊️|güvercin|dove;🦅|kartal|eagle;🪿|kaz|goose;🐣|yumurtadan çıkan civciv|hatching chick'],
  ['food', '🍕', 'Yiyecekler', 'Food', 'table', 'linear-gradient(150deg,#ffa07a,#ff5e5e)',
    '🍕|pizza|pizza;🍔|hamburger|hamburger;🌭|sosisli|hot dog;🍟|patates kızartması|french fries;🥪|sandviç|sandwich;🌮|tako|taco;🍝|makarna|spaghetti;🍰|pasta|cake;🎂|doğum günü pastası|birthday cake;🧁|kek|cupcake;🍩|donut|donut;🍪|kurabiye|cookie;🍫|çikolata|chocolate;🍭|lolipop|lollipop;🍦|dondurma|ice cream;🥞|pankek|pancakes;🧇|waffle|waffle;🥐|kruvasan|croissant;🍞|ekmek|bread;🧀|peynir|cheese;🥚|yumurta|egg;🥛|süt|milk'],
  ['space', '🚀', 'Uzay ve Hava', 'Space & Sky', 'space', 'linear-gradient(150deg,#6a5cff,#2b1d7a)',
    '🚀|roket|rocket;🌙|hilal|crescent moon;⭐|yıldız|star;🌟|parlayan yıldız|shining star;☀️|güneş|sun;🪐|gezegen|planet;🌍|dünya|earth;☄️|kuyruklu yıldız|comet;🛸|uçan daire|flying saucer;🧑‍🚀|astronot|astronaut;🛰️|uydu|satellite;🌈|gökkuşağı|rainbow;☁️|bulut|cloud;🌧️|yağmur|rain;❄️|kar tanesi|snowflake;⛄|kardan adam|snowman;⚡|şimşek|lightning;🌕|dolunay|full moon;🔭|teleskop|telescope;🌠|kayan yıldız|shooting star'],
  ['toys', '🧸', 'Oyuncaklar', 'Toys', 'playroom', 'linear-gradient(150deg,#ffcf5a,#f59e0b)',
    '⚽|futbol topu|soccer ball;🏀|basketbol topu|basketball;🎾|tenis topu|tennis ball;🏐|voleybol topu|volleyball;🧸|oyuncak ayı|teddy bear;🪀|yoyo|yo-yo;🪁|uçurtma|kite;🎈|balon|balloon;🎁|hediye|gift;🧩|yapboz|puzzle;🎲|zar|dice;🪃|bumerang|boomerang;🛝|kaydırak|slide;🎨|boya paleti|paint palette;🥁|davul|drum;🎸|gitar|guitar;🎺|trompet|trumpet;🎹|piyano|piano;🛼|paten|roller skate;🏓|masa tenisi|ping pong;🎯|hedef tahtası|dartboard;🪅|pinyata|piñata'],
];
const PZ_CATS = PZ_RAW.map(([id, e, tr, en, scene, g, list], k) => ({
  id, e, tr, en, scene, g, seed: k * 1013 + 7,
  items: list.split(';').map((s) => { const [e2, t2, n2] = s.split('|'); return { e: e2, tr: t2, en: n2 }; }),
}));
const PZ_IMG = { animals: 24, plants: 22, fruits: 20, veggies: 20, vehicles: 21, sea: 20, birds: 21, food: 22, space: 20, toys: 22 };
PZ_CATS.forEach((c) => { const n = PZ_IMG[c.id]; if (n) c.img = (i) => (i < n ? `img/${c.id}_${String(i + 1).padStart(2, '0')}.jpg` : null); });
const PZ_N = { 4: 8, 5: 10, 6: 12 };
const PZ_GRID = { 8: [4, 2], 10: [5, 2], 12: [4, 3] };
const PZ_S = 0.8;

/* resim üretimi (tuval) */
const EF = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
function seeded(s) { s = s % 2147483647; if (s <= 0) s += 2147483646; const f = () => (s = (s * 16807) % 2147483647) / 2147483647; f(); f(); return f; }
const PK = (a, R) => a[Math.floor(R() * a.length)];
function vgrad(x, top, bot, y0 = 0, y1 = 600) { const g = x.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, top); g.addColorStop(1, bot); x.fillStyle = g; x.fillRect(0, y0, 800, y1 - y0); }
function ell(x, cx, cy, rx, ry, c) { x.fillStyle = c; x.beginPath(); x.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); x.fill(); }
function emo(x, e, cx, cy, size) { x.font = `${size}px ${EF}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(e, cx, cy); }
function clouds(x, R, n) {
  for (let i = 0; i < n; i++) {
    const cx = 60 + R() * 680, cy = 50 + R() * 110, s = 0.7 + R() * 0.6;
    x.globalAlpha = 0.92; ell(x, cx, cy, 55 * s, 24 * s, '#fff'); ell(x, cx - 28 * s, cy + 4 * s, 30 * s, 20 * s, '#fff'); ell(x, cx + 22 * s, cy - 14 * s, 32 * s, 26 * s, '#fff'); x.globalAlpha = 1;
  }
}
function sunAt(x, cx, cy) { x.globalAlpha = 0.25; ell(x, cx, cy, 85, 85, '#ffe066'); x.globalAlpha = 1; ell(x, cx, cy, 55, 55, '#ffd23f'); }
const WALLS = ['#ffe5ec', '#e0f4ff', '#fff3c4', '#e8ffe0', '#f1e5ff'];
const SCENES = {
  sky(x, R) {
    vgrad(x, PK(['#5ec2ff', '#7fd0ff', '#8db8ff', '#ffb38a'], R), '#eaf8ff');
    sunAt(x, R() < 0.5 ? 110 : 690, 95); clouds(x, R, 4);
    ell(x, 180 + R() * 80, 610, 460, 190, '#86dc5c'); ell(x, 620 - R() * 80, 640, 440, 210, '#5cc84a');
    for (let i = 0; i < 7; i++) emo(x, PK(['🌼', '🌷', '🌸'], R), 40 + R() * 720, 480 + R() * 100, 30);
  },
  garden(x, R) {
    vgrad(x, PK(['#9be3ff', '#c7ecff', '#ffe3b8'], R), '#f5fbff', 0, 440); vgrad(x, '#8be06b', '#4fb847', 430, 600);
    x.strokeStyle = '#3f9c3a'; x.lineWidth = 3;
    for (let i = 0; i < 60; i++) { const gx = R() * 800, gy = 440 + R() * 160; x.beginPath(); x.moveTo(gx, gy); x.lineTo(gx + (R() - 0.5) * 10, gy - 14 - R() * 10); x.stroke(); }
    clouds(x, R, 2); sunAt(x, R() < 0.5 ? 100 : 700, 80);
    for (let i = 0; i < 6; i++) emo(x, PK(['🌼', '🌷', '🍀'], R), 30 + R() * 740, 470 + R() * 110, 30);
  },
  table(x, R) {
    x.fillStyle = PK(WALLS, R); x.fillRect(0, 0, 800, 600);
    x.globalAlpha = 0.6; for (let yy = 30; yy < 430; yy += 60) for (let xx = ((yy - 30) / 60 % 2) * 30 + 20; xx < 800; xx += 60) ell(x, xx, yy, 9, 9, '#fff'); x.globalAlpha = 1;
    vgrad(x, '#d9a066', '#b97a43', 430, 600); x.fillStyle = '#c48a50'; x.fillRect(0, 430, 800, 14);
    ell(x, 400, 470, 240, 58, '#dcdce6'); ell(x, 400, 464, 236, 54, '#fff'); ell(x, 400, 466, 180, 38, '#f2f2f7');
  },
  road(x, R) {
    vgrad(x, PK(['#6ec6ff', '#a0d8ff', '#ffc49b'], R), '#eaf7ff', 0, 440); clouds(x, R, 2);
    let bx = -20;
    while (bx < 820) {
      const w = 80 + R() * 70, h = 110 + R() * 170;
      x.fillStyle = PK(['#ffadad', '#ffd6a5', '#caffbf', '#9bf6ff', '#bdb2ff', '#ffc6ff'], R); x.fillRect(bx, 430 - h, w - 6, h);
      x.fillStyle = 'rgba(255,255,255,.7)';
      for (let wy = 430 - h + 14; wy < 410; wy += 30) for (let wx = bx + 12; wx < bx + w - 26; wx += 26) x.fillRect(wx, wy, 13, 16);
      bx += w;
    }
    x.fillStyle = '#7ed957'; x.fillRect(0, 425, 800, 25); x.fillStyle = '#4a4e69'; x.fillRect(0, 450, 800, 150);
    x.fillStyle = '#fff'; for (let d = 10; d < 800; d += 90) x.fillRect(d, 545, 50, 10);
  },
  sea(x, R) {
    vgrad(x, PK(['#7ae0ff', '#5fd0f5', '#8eecf5'], R), '#1a6fb0');
    x.fillStyle = 'rgba(255,255,255,.08)';
    for (let i = 0; i < 4; i++) { const sx = R() * 800; x.beginPath(); x.moveTo(sx, 0); x.lineTo(sx + 60, 0); x.lineTo(sx + 200, 600); x.lineTo(sx + 100, 600); x.fill(); }
    x.fillStyle = '#f6d58e'; x.beginPath(); x.moveTo(0, 540);
    for (let i = 0; i < 8; i++) x.quadraticCurveTo(i * 100 + 50, 515 + R() * 20, (i + 1) * 100, 540);
    x.lineTo(800, 600); x.lineTo(0, 600); x.fill();
    x.lineWidth = 12; x.lineCap = 'round';
    for (let i = 0; i < 5; i++) { const sx = 30 + R() * 740; x.strokeStyle = PK(['#2ec27e', '#38b000', '#70e000'], R); x.beginPath(); x.moveTo(sx, 560); x.quadraticCurveTo(sx - 30, 500, sx + 10, 460 - R() * 60); x.stroke(); }
    x.strokeStyle = 'rgba(255,255,255,.7)'; x.lineWidth = 3;
    for (let i = 0; i < 12; i++) { x.beginPath(); x.arc(R() * 800, R() * 420, 5 + R() * 12, 0, Math.PI * 2); x.stroke(); }
  },
  space(x, R) {
    vgrad(x, '#0d0b3a', PK(['#3b1d7a', '#1d3b7a', '#4a1d6a'], R));
    for (let i = 0; i < 110; i++) ell(x, R() * 800, R() * 600, 0.8 + R() * 2, 0.8 + R() * 2, `rgba(255,255,255,${0.4 + R() * 0.6})`);
    const px = R() < 0.5 ? 110 : 690, py = 110 + R() * 380;
    ell(x, px, py, 58, 58, PK(['#ff9f1c', '#ff70c3', '#2ec27e', '#3a86ff'], R));
    x.strokeStyle = 'rgba(255,255,255,.7)'; x.lineWidth = 6; x.beginPath(); x.ellipse(px, py, 95, 22, -0.3, 0, Math.PI * 2); x.stroke();
    for (let i = 0; i < 4; i++) emo(x, '✨', R() * 800, R() * 600, 26);
  },
  playroom(x, R) {
    x.fillStyle = PK(WALLS, R); x.fillRect(0, 0, 800, 600);
    x.fillStyle = 'rgba(255,255,255,.5)'; for (let sx = 0; sx < 800; sx += 70) x.fillRect(sx, 0, 32, 440);
    vgrad(x, '#e6b77e', '#c99257', 440, 600);
    x.strokeStyle = 'rgba(120,70,30,.25)'; x.lineWidth = 2;
    for (let yy = 470; yy < 600; yy += 32) { x.beginPath(); x.moveTo(0, yy); x.lineTo(800, yy); x.stroke(); }
    const rc = PK(['#ff70c3', '#3a86ff', '#2ec27e', '#ff9f1c', '#9b5de5'], R);
    ell(x, 400, 505, 290, 62, rc); x.globalAlpha = 0.5; ell(x, 400, 505, 220, 44, '#fff'); x.globalAlpha = 1; ell(x, 400, 505, 160, 30, rc);
  },
};
const PIC_CACHE = new Map();
function picFor(cat, idx) {
  const file = cat.img && cat.img(idx);
  if (file) return file;
  const key = cat.id + idx;
  if (PIC_CACHE.has(key)) return PIC_CACHE.get(key);
  const cv = document.createElement('canvas'); cv.width = 800; cv.height = 600;
  const x = cv.getContext('2d'), R = seeded(cat.seed + idx * 7919 + 1);
  SCENES[cat.scene](x, R);
  const g = x.createRadialGradient(400, 290, 30, 400, 290, 260);
  g.addColorStop(0, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 800, 600);
  if (!['table', 'space', 'sea'].includes(cat.scene)) { x.globalAlpha = 0.18; ell(x, 400, 505, 175, 22, '#000'); x.globalAlpha = 1; }
  emo(x, cat.items[idx].e, 400, 296, 400);
  const url = cv.toDataURL('image/jpeg', 0.88);
  PIC_CACHE.set(key, url);
  return url;
}

function Puzzle({ lang, fx }) {
  const [cat, setCat] = useState(null);
  const [idx, setIdx] = useState(0);
  const [age, setAge] = useState(() => { const a = parseInt(load('pzAge', '4'), 10); return PZ_N[a] ? a : 4; });
  const [done, setDone] = useState(() => { try { return JSON.parse(load('pzDone', '{}')) || {}; } catch (e) { return {}; } });
  useEffect(() => save('pzAge', age), [age]);
  useEffect(() => save('pzDone', JSON.stringify(done)), [done]);
  const open = (c) => {
    play('click'); fx.say(cap(c[lang], lang));
    const d = done[c.id] || [];
    let i = c.items.findIndex((_, k) => !d.includes(k)); if (i < 0) i = 0;
    setIdx(i); setCat(c);
  };
  const solved = () => setDone((d) => { const a = d[cat.id] || []; return a.includes(idx) ? d : { ...d, [cat.id]: [...a, idx] }; });
  const step = (k) => { play('click'); hush(); setIdx((i) => (i + k + cat.items.length) % cat.items.length); };
  if (!cat) return <PzCats lang={lang} fx={fx} age={age} setAge={setAge} done={done} open={open} />;
  return <PzBoard key={cat.id + '-' + idx + '-' + age} lang={lang} fx={fx} cat={cat} idx={idx} age={age}
    onSolved={solved} onNext={() => step(1)} onPrev={() => step(-1)} onBack={() => { play('click'); hush(); setCat(null); }} />;
}

function PzCats({ lang, fx, age, setAge, done, open }) {
  const prompt = lang === 'tr' ? 'Bir yapboz seç!' : 'Pick a puzzle!';
  useAsk(fx, prompt, 'pz');
  const pickAge = (a) => { play('click'); setAge(a); fx.say(lang === 'tr' ? `${a} yaş, ${PZ_N[a]} parça` : `Age ${a}, ${PZ_N[a]} pieces`); };
  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <Pill text={prompt}>{prompt}</Pill>
      <div className="flex justify-center gap-2 sm:gap-3 px-3 mb-2">
        {[4, 5, 6].map((a) => (
          <button key={a} onClick={() => pickAge(a)}
            className={`${TOY} ${BTN3D} rounded-2xl px-3 sm:px-4 py-1.5 font-extrabold text-[clamp(1rem,2.3vw,1.4rem)] flex items-center gap-2 ${age === a ? 'bg-[#ff70c3] text-white ring-4 ring-white' : 'bg-white text-[#5c5f7a]'}`}>
            <span>{a} {lang === 'tr' ? 'yaş' : 'yrs'}</span><span className="opacity-90">🧩{PZ_N[a]}</span>
          </button>
        ))}
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto px-3 pb-[max(16px,env(safe-area-inset-bottom))]">
        <div className="flex flex-wrap justify-center content-center gap-[clamp(10px,2vw,20px)] min-h-full py-2">
          {PZ_CATS.map((c, i) => {
            const n = (done[c.id] || []).length;
            return (
              <div key={c.id} className="appear" style={{ animationDelay: i * 0.04 + 's' }}>
                <button onClick={() => open(c)}
                  className={`${TOY} shadow-[0_8px_0_rgba(0,0,0,0.14)] active:shadow-[0_2px_0_rgba(0,0,0,0.14)] active:translate-y-1.5 rounded-[28px] flex flex-col items-center justify-center text-white relative overflow-hidden`}
                  style={{ width: 'var(--pz)', height: 'calc(var(--pz) * 1.08)', background: c.g }}>
                  <span className="absolute -top-5 -right-5 w-20 h-20 rounded-full bg-white/20" />
                  {c.img
                    ? <img src={c.img(0)} alt="" draggable="false" className="rounded-[16px] object-cover pointer-events-none shadow-md" style={{ width: '78%', height: '44%', border: '3px solid #fff' }} />
                    : <span className="leading-none drop" style={{ fontSize: 'calc(var(--pz) * .4)' }}>{c.e}</span>}
                  <span className="font-extrabold leading-tight text-center px-1" style={{ fontSize: 'calc(var(--pz) * .11)', textShadow: '0 2px 0 rgba(0,0,0,.2)' }}>{c[lang]}</span>
                  <span className="font-bold bg-white/30 rounded-full px-2 mt-1" style={{ fontSize: 'calc(var(--pz) * .09)' }}>⭐ {n}/{c.items.length}</span>
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function pzLayout(w, h) {
  if (!w || !h) return null;
  const land = w > h * 1.05, ar = 4 / 3;
  let bw, bh, bx, by, tray;
  if (land) {
    bw = Math.min(w * 0.6, (h - 28) * ar); bh = bw / ar; bx = 14; by = (h - bh) / 2;
    const tx = bx + bw + 18; tray = { x: tx, y: 8, w: w - tx - 8, h: h - 16 };
  } else {
    bw = Math.min(w - 28, h * 0.5 * ar); bh = bw / ar; bx = (w - bw) / 2; by = 10;
    const ty = by + bh + 20; tray = { x: 8, y: ty, w: w - 16, h: h - ty - 8 };
  }
  return { bw, bh, bx, by, tray, land };
}

function PzBoard({ lang, fx, cat, idx, age, onSolved, onNext, onPrev, onBack }) {
  const item = cat.items[idx], N = PZ_N[age], [cols, rows] = PZ_GRID[N];
  const img = useMemo(() => picFor(cat, idx), [cat, idx]);
  const boxRef = useRef(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = boxRef.current, f = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    f(); const ro = new ResizeObserver(f); ro.observe(el); return () => ro.disconnect();
  }, []);
  const L = pzLayout(box.w, box.h);
  const LRef = useRef(L); LRef.current = L;
  const boxR = useRef(box); boxR.current = box;
  const [phase, setPhase] = useState('show');
  const [scat, setScat] = useState(false);
  const [ps, setPs] = useState(() => Array.from({ length: N }, (_, i) => ({ i, c: i % cols, r: Math.floor(i / cols), tc: i % cols, tr: Math.floor(i / cols), placed: false, cx: 0.5, cy: 0.5, rot: 0, z: i })));
  const [drag, setDrag] = useState(null);
  const zTop = useRef(N);
  const name = cap(item[lang], lang);
  const look = lang === 'tr' ? `Bak! ${name}!` : `Look! The ${item.en}!`;
  const how = lang === 'tr' ? 'Parçaları tut, yerine kaydır!' : 'Drag the pieces into place!';

  useEffect(() => {
    fx.setPrompt(look);
    const t0 = setTimeout(() => fx.ask(look), 250);
    let t2, t3;
    const go = () => {
      const l = LRef.current, b = boxR.current;
      if (!l) { t2 = setTimeout(go, 200); return; }
      const cw = (l.bw / cols) * PZ_S, ch = (l.bh / rows) * PZ_S, t = l.tray;
      const tc = Math.max(1, Math.min(N, Math.round(Math.sqrt(N * (t.w / t.h) * (ch / cw))))), tr = Math.ceil(N / tc);
      const slots = shuffle(Array.from({ length: tc * tr }, (_, k) => k)).slice(0, N);
      setPs((p) => p.map((q, k) => {
        const a = slots[k] % tc, r = Math.floor(slots[k] / tc);
        let x = t.x + ((a + 0.5) / tc) * t.w + rnd(-0.15, 0.15) * (t.w / tc);
        let y = t.y + ((r + 0.5) / tr) * t.h + rnd(-0.15, 0.15) * (t.h / tr);
        x = t.w > cw ? Math.min(Math.max(x, t.x + cw / 2), t.x + t.w - cw / 2) : t.x + t.w / 2;
        y = t.h > ch ? Math.min(Math.max(y, t.y + ch / 2), t.y + t.h - ch / 2) : t.y + t.h / 2;
        return { ...q, cx: x / b.w, cy: y / b.h, rot: rnd(-12, 12) };
      }));
      setPhase('play'); setScat(true); play('whoosh');
      fx.setPrompt(how); fx.ask(how);
      t3 = setTimeout(() => setScat(false), 1400);
    };
    let t1, started = false;
    const begin = () => { if (started) return; started = true; t1 = setTimeout(go, 2400); };
    const im = new Image(); im.onload = begin; im.onerror = begin; im.src = img;
    const t4 = setTimeout(begin, 4000);
    return () => { clearTimeout(t0); clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); clearTimeout(t4); };
  }, []);

  const rel = (e) => { const r = boxRef.current.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const down = (e, p) => {
    if (phase !== 'play' || p.placed || drag) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {}
    const [px, py] = rel(e), cx = p.cx * box.w, cy = p.cy * box.h, z = ++zTop.current;
    setPs((a) => a.map((q) => (q.i === p.i ? { ...q, z } : q)));
    setDrag({ i: p.i, pid: e.pointerId, ox: px - cx, oy: py - cy, x: cx, y: cy });
    play('click');
  };
  const move = (e) => {
    if (!drag || e.pointerId !== drag.pid) return;
    const [px, py] = rel(e);
    setDrag({ ...drag, x: px - drag.ox, y: py - drag.oy });
  };
  const sigRef = useRef(null);
  useEffect(() => {
    const im = new Image();
    im.onload = () => {
      try {
        const W = cols * 6, H = rows * 6, cv = document.createElement('canvas');
        cv.width = W; cv.height = H;
        const x = cv.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, W, H);
        sigRef.current = x.getImageData(0, 0, W, H).data;
      } catch (_) {}
    };
    im.src = img;
  }, [img]);
  /* iki hücre görsel olarak neredeyse aynı mı? (düz gökyüzü / deniz parçaları) */
  const same = (c1, r1, c2, r2) => {
    const D = sigRef.current; if (!D) return false;
    const W = cols * 6, px = (c, r, x, y) => ((r * 6 + y) * W + c * 6 + x) * 4;
    let fine = 0, coarse = 0;
    for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) {
      const a = px(c1, r1, x, y), b = px(c2, r2, x, y);
      fine += Math.abs(D[a] - D[b]) + Math.abs(D[a + 1] - D[b + 1]) + Math.abs(D[a + 2] - D[b + 2]);
    }
    for (let qy = 0; qy < 2; qy++) for (let qx = 0; qx < 2; qx++) for (let k = 0; k < 3; k++) {
      let sa = 0, sb = 0;
      for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) { sa += D[px(c1, r1, qx * 3 + x, qy * 3 + y) + k]; sb += D[px(c2, r2, qx * 3 + x, qy * 3 + y) + k]; }
      coarse += Math.abs(sa - sb) / 9;
    }
    return coarse / 12 < 10 && fine / 108 < 22;
  };
  const up = (e) => {
    if (!drag || e.pointerId !== drag.pid || !L) return;
    const d = drag; setDrag(null);
    const p = ps.find((q) => q.i === d.i), cw = L.bw / cols, ch = L.bh / rows;
    const col = Math.floor((d.x - L.bx) / cw), row = Math.floor((d.y - L.by) / ch);
    const onBoard = col >= 0 && col < cols && row >= 0 && row < rows;
    const near = onBoard && Math.hypot(d.x - (L.bx + (col + 0.5) * cw), d.y - (L.by + (row + 0.5) * ch)) < Math.min(cw, ch) * 0.45;
    const taken = onBoard && ps.some((q) => q.placed && q.tc === col && q.tr === row);
    let np = null;
    if (near && !taken && col === p.tc && row === p.tr) {
      np = ps.map((q) => (q.i === d.i ? { ...q, placed: true } : q));
    } else if (near && !taken && same(p.tc, p.tr, col, row)) {
      np = ps.map((q) => (q.i === d.i ? { ...q, placed: true, tc: col, tr: row } : q.tc === col && q.tr === row ? { ...q, tc: p.tc, tr: p.tr } : q));
    }
    if (np) {
      setPs(np);
      const cnt = np.filter((q) => q.placed).length;
      if (cnt === N) {
        setPhase('done'); onSolved(); fx.star(); fx.celebrate(null, null, true);
        play('good'); setTimeout(() => play('win'), 250);
        fx.setPrompt(look);
        fx.say(lang === 'tr' ? `${name}! ${pickOne(T.tr.praise)} Yapbozu bitirdin!` : `The ${item.en}! ${pickOne(T.en.praise)} You finished the puzzle!`);
      } else play('blip', cnt);
    } else if (onBoard) {
      play('soft');
    } else {
      const hw = (cw * PZ_S) / 2, hh = (ch * PZ_S) / 2;
      const cx = Math.min(Math.max(d.x, hw), box.w - hw), cy = Math.min(Math.max(d.y, hh), box.h - hh);
      setPs((a) => a.map((q) => (q.i === d.i ? { ...q, cx: cx / box.w, cy: cy / box.h } : q)));
    }
  };

  const ghost = { 4: 0.34, 5: 0.22, 6: 0.12 }[age];
  const sb = `${TOY} ${BTN3D} bg-white rounded-2xl flex items-center justify-center text-[clamp(1.3rem,3vw,1.9rem)] leading-none`;
  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="flex items-center justify-center gap-2 sm:gap-3 px-3 mb-2 mt-1">
        <button onClick={onBack} aria-label="Kategoriler" className={sb} style={{ width: 'var(--tb)', height: 'var(--tb)' }}>🗂️</button>
        <button onClick={onPrev} aria-label="Önceki" className={sb} style={{ width: 'var(--tb)', height: 'var(--tb)' }}>◀️</button>
        <button onClick={() => { play('click'); speak(phase === 'play' ? how : look); }}
          className={`${TOY} bg-white/90 rounded-full px-4 font-extrabold text-[clamp(1rem,2.4vw,1.5rem)] shadow-[0_5px_0_rgba(0,0,0,0.12)] flex items-center gap-2`} style={{ height: 'var(--tb)' }}>
          <span className="text-[1.3em] leading-none">{cat.e}</span><span className="tabular-nums">{idx + 1}/{cat.items.length}</span><span className="opacity-70">· 🧩{N}</span>
        </button>
        <button onClick={onNext} aria-label="Sonraki" className={sb} style={{ width: 'var(--tb)', height: 'var(--tb)' }}>▶️</button>
      </div>
      <div ref={boxRef} className="relative flex-1 min-h-0 mx-2 mb-[max(10px,env(safe-area-inset-bottom))]">
        {L && (
          <>
            <div className={`absolute rounded-[22px] bg-white shadow-[0_10px_0_rgba(0,0,0,0.12)] ${phase === 'done' ? 'ring-8 ring-[#ffd23f]' : ''}`}
              style={{ left: L.bx - 10, top: L.by - 10, width: L.bw + 20, height: L.bh + 20, transition: 'box-shadow .3s' }} />
            <div className="absolute overflow-hidden" style={{ left: L.bx, top: L.by, width: L.bw, height: L.bh, background: '#eef3fb' }}>
              <div className="absolute inset-0" style={{ backgroundImage: `url(${img})`, backgroundSize: '100% 100%', opacity: ghost, filter: 'grayscale(.35)' }} />
              {Array.from({ length: N }, (_, k) => (
                <div key={k} className="absolute border-2 border-dashed" style={{ borderColor: 'rgba(120,135,180,.55)', left: ((k % cols) * L.bw) / cols, top: (Math.floor(k / cols) * L.bh) / rows, width: L.bw / cols, height: L.bh / rows }} />
              ))}
            </div>
            {phase !== 'show' && (
              <div className="absolute rounded-[26px] bg-white/30 border-4 border-dashed border-white/70"
                style={{ left: L.tray.x, top: L.tray.y, width: L.tray.w, height: L.tray.h }} />
            )}
            {ps.map((p) => {
              const cw = L.bw / cols, ch = L.bh / rows, d = drag && drag.i === p.i, fixed = p.placed || phase === 'show';
              let x, y, s = 1, rot = 0;
              if (fixed) { x = L.bx + p.tc * cw; y = L.by + p.tr * ch; }
              else if (d) { x = drag.x - cw / 2; y = drag.y - ch / 2; s = 1.06; }
              else { x = p.cx * box.w - cw / 2; y = p.cy * box.h - ch / 2; s = PZ_S; rot = p.rot; }
              return (
                <div key={p.i} onPointerDown={(e) => down(e, p)} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)}
                  className="absolute left-0 top-0 select-none"
                  style={{
                    width: cw, height: ch, touchAction: 'none',
                    transform: `translate(${x}px,${y}px) rotate(${rot}deg) scale(${s})`,
                    transition: d ? 'none' : 'transform .55s cubic-bezier(.3,1.2,.5,1), box-shadow .3s, border-radius .3s',
                    transitionDelay: scat ? p.i * 0.05 + 's' : '0s',
                    backgroundImage: `url(${img})`, backgroundSize: `${L.bw}px ${L.bh}px`, backgroundPosition: `${-p.c * cw}px ${-p.r * ch}px`,
                    zIndex: d ? 999 : fixed ? 2 : 10 + p.z, borderRadius: fixed ? 0 : 12,
                    boxShadow: fixed ? 'none' : d ? '0 18px 26px rgba(0,0,0,.3), 0 0 0 4px #fff' : '0 6px 12px rgba(0,0,0,.25), 0 0 0 4px #fff',
                  }} />
              );
            })}
            {phase === 'done' && (
              <div className="absolute flex items-center justify-center z-[1000]"
                style={L.land ? { left: L.tray.x, top: 0, width: L.tray.w, height: box.h } : { left: 0, top: L.tray.y, width: box.w, height: L.tray.h }}>
                <div className="breathe">
                  <button onClick={onNext} aria-label="Sonraki yapboz"
                    className={`${TOY} rounded-full bg-[#2ec27e] text-white shadow-[0_10px_0_#1b8f5a] active:shadow-[0_3px_0_#1b8f5a] active:translate-y-2 flex items-center justify-center`}
                    style={{ width: 'clamp(110px,20vmin,180px)', height: 'clamp(110px,20vmin,180px)' }}>
                    <svg viewBox="0 0 100 100" style={{ width: '44%', marginLeft: '8%' }}><path d="M25 12 L88 50 L25 88 Z" fill="#fff" stroke="#fff" strokeWidth="10" strokeLinejoin="round" /></svg>
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/* ================= 7. HAFIZA KARTLARI ================= */
function Memory({ lang, fx }) {
  const land = useLand();
  const make = (lvl) => { const pairs = [3, 4, 6][Math.min(lvl, 2)]; const pick = sample(ANIMALS.filter((a) => a.img), pairs); return { cards: shuffle([...pick, ...pick]), lvl, id: Math.random() }; };
  const [r, setR] = useState(() => make(0));
  const [open, setOpen] = useState([]);
  const [done, setDone] = useState([]);
  const lock = useRef(false);
  const prompt = lang === 'tr' ? 'Aynı resimleri bul!' : 'Find the matching pairs!';
  useAsk(fx, prompt, r.id);
  const n = r.cards.length;
  const cols = n === 6 ? (land ? 3 : 2) : n === 8 ? (land ? 4 : 2) : (land ? 4 : 3);
  const rows = n / cols;
  const size = `min(210px, calc((100vw - 48px) / ${cols} - 14px), calc((100dvh - 190px) / ${rows} - 14px))`;

  const tap = (i) => {
    const c = r.cards[i];
    if (lock.current || open.includes(i) || done.includes(c.id)) return;
    play('click'); fx.say(cap(c[lang], lang));
    const o = [...open, i]; setOpen(o);
    if (o.length < 2) return;
    lock.current = true;
    const [a, b] = o.map((j) => r.cards[j]);
    if (a.id === b.id) {
      setTimeout(() => {
        const nd = [...done, a.id]; setDone(nd); setOpen([]);
        play('good'); fx.star();
        if (nd.length === n / 2) {
          setTimeout(() => play('win'), 200); fx.celebrate(null, null, true);
          fx.ask(lang === 'tr' ? 'Hepsini buldun! Harika hafıza!' : 'You found them all! Great memory!');
          setTimeout(() => { setR(make(r.lvl + 1)); setDone([]); lock.current = false; }, 2800);
        } else { fx.ask(pickOne(T[lang].praise)); lock.current = false; }
      }, 650);
    } else setTimeout(() => { play('soft'); setOpen([]); lock.current = false; }, 1250);
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <Pill text={prompt}>{prompt}</Pill>
      <div className="flex-1 min-h-0 flex items-center justify-center p-3 pb-[max(14px,env(safe-area-inset-bottom))]">
        <div key={r.id} className="grid gap-[14px]" style={{ gridTemplateColumns: `repeat(${cols}, ${size})` }}>
          {r.cards.map((c, i) => {
            const up = open.includes(i) || done.includes(c.id), m = done.includes(c.id);
            return (
              <button key={i} onPointerDown={() => tap(i)} className="flip appear touch-manipulation select-none" style={{ width: size, height: size, animationDelay: i * 0.05 + 's' }}>
                <div className={`fi ${up ? 'on' : ''}`}>
                  <div className="face back"><span style={{ fontSize: `calc(${size} * .38)` }}>⭐</span></div>
                  <div className={`face front overflow-hidden ${m ? 'matched' : ''}`}>{c.img
                    ? <img src={c.img} alt="" draggable="false" className={`w-full h-full object-cover pointer-events-none ${m ? 'pulse' : ''}`} style={{ borderRadius: 20 }} />
                    : <span className={m ? 'pulse' : ''} style={{ fontSize: `calc(${size} * .6)` }}>{c.e}</span>}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ================= 8. BOYAMA (Apple Pencil / kalem hissi) ================= */
const pad2 = (n) => String(n).padStart(2, '0');
const PAINT_COLORS = [
  { hex: '#e63946', tr: 'kırmızı', en: 'red' },
  { hex: '#ff8c1a', tr: 'turuncu', en: 'orange' },
  { hex: '#ffd23f', tr: 'sarı', en: 'yellow' },
  { hex: '#8bd346', tr: 'açık yeşil', en: 'light green' },
  { hex: '#2a9d4b', tr: 'yeşil', en: 'green' },
  { hex: '#5ec8f2', tr: 'açık mavi', en: 'light blue' },
  { hex: '#2f6fe4', tr: 'mavi', en: 'blue' },
  { hex: '#8e5ce6', tr: 'mor', en: 'purple' },
  { hex: '#ff7eb6', tr: 'pembe', en: 'pink' },
  { hex: '#9c6644', tr: 'kahverengi', en: 'brown' },
  { hex: '#f2c6a0', tr: 'ten rengi', en: 'peach' },
  { hex: '#7d8597', tr: 'gri', en: 'gray' },
  { hex: '#222222', tr: 'siyah', en: 'black' },
];
const TOOLS = [
  { id: 'crayon', e: '🖍️', tr: 'Pastel boya', en: 'Crayon' },
  { id: 'marker', e: '🖊️', tr: 'Keçeli kalem', en: 'Marker' },
  { id: 'rainbow', e: '🌈', tr: 'Gökkuşağı kalemi', en: 'Rainbow pen' },
  { id: 'eraser', e: '🧽', tr: 'Silgi', en: 'Eraser' },
];
const SIZES = [{ w: 12, d: 10 }, { w: 26, d: 18 }, { w: 46, d: 28 }];
const PW = 1400, PH = 1050;

/* çizimleri cihazda saklama (IndexedDB) */
const IDB = (() => {
  let p = null;
  const open = () => p || (p = new Promise((res, rej) => {
    try {
      const r = indexedDB.open('oyunBahcesi', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('paint');
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    } catch (e) { rej(e); }
  }));
  const run = (mode, fn) => open().then((db) => new Promise((res, rej) => {
    const t = db.transaction('paint', mode), q = fn(t.objectStore('paint'));
    t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error);
  }));
  return {
    get: (k) => run('readonly', (s) => s.get(k)).catch(() => null),
    put: (k, v) => run('readwrite', (s) => s.put(v, k)).catch(() => {}),
    del: (k) => run('readwrite', (s) => s.delete(k)).catch(() => {}),
    keys: () => run('readonly', (s) => s.getAllKeys()).catch(() => []),
  };
})();

/* pastel boya dokusu: renkli, taneli fırça damgaları */
const STAMPS = new Map();
function stampFor(hex, k) {
  const key = hex + k;
  if (STAMPS.has(key)) return STAMPS.get(key);
  const n = 64, c = document.createElement('canvas'); c.width = c.height = n;
  const x = c.getContext('2d'), im = x.createImageData(n, n);
  for (let y = 0; y < n; y++) for (let i = 0; i < n; i++) {
    const dx = (i - n / 2 + 0.5) / (n / 2), dy = (y - n / 2 + 0.5) / (n / 2), r = Math.hypot(dx, dy);
    if (r > 1) continue;
    const edge = Math.min(1, (1 - r) * 3);
    const a = Math.random() < 0.6 ? (0.35 + Math.random() * 0.65) * edge : 0;
    im.data[(y * n + i) * 4 + 3] = a * 255;
  }
  x.putImageData(im, 0, 0);
  x.globalCompositeOperation = 'source-in'; x.fillStyle = hex; x.fillRect(0, 0, n, n);
  STAMPS.set(key, c);
  return c;
}

function Paint({ lang, fx }) {
  const [cat, setCat] = useState(() => { const c = load('paintCat', 'animals'); return PZ_CATS.some((k) => k.id === c) ? c : 'animals'; });
  const [page, setPage] = useState(null);
  const [saved, setSaved] = useState({});
  useEffect(() => { IDB.keys().then((ks) => { const o = {}; (ks || []).forEach((k) => (o[k] = true)); setSaved(o); }); }, []);
  useEffect(() => save('paintCat', cat), [cat]);
  const c = PZ_CATS.find((k) => k.id === cat);
  const onSaved = (id, v) => setSaved((s) => ({ ...s, [id]: v }));
  if (page == null) return <PaintPick lang={lang} fx={fx} cat={c} setCat={setCat} saved={saved} open={(i) => { play('click'); setPage(i); }} />;
  return <PaintBoard key={c.id + page} lang={lang} fx={fx} cat={c} idx={page} onSaved={onSaved}
    onBack={() => { play('click'); hush(); setPage(null); }}
    onStep={(k) => { play('click'); hush(); setPage((p) => (p + k + c.items.length) % c.items.length); }} />;
}

function PaintPick({ lang, fx, cat, setCat, saved, open }) {
  const prompt = lang === 'tr' ? 'Boyamak için bir resim seç!' : 'Pick a picture to color!';
  useAsk(fx, prompt, 'paint');
  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <Pill text={prompt}>🖍️ {prompt}</Pill>
      <div className="flex gap-2 px-3 pb-3 pt-1 overflow-x-auto no-sb">
        {PZ_CATS.map((k) => (
          <button key={k.id} onClick={() => { play('click'); setCat(k.id); fx.say(cap(k[lang], lang)); }}
            className={`${TOY} shrink-0 rounded-2xl px-3 py-1.5 font-extrabold text-[clamp(.95rem,2vw,1.2rem)] flex items-center gap-1.5 shadow-[0_4px_0_rgba(0,0,0,0.12)] ${cat.id === k.id ? 'text-white ring-4 ring-white' : 'bg-white text-[#5c5f7a]'}`}
            style={cat.id === k.id ? { background: k.g } : {}}>
            <span className="text-[1.4em] leading-none">{k.e}</span>{k[lang]}
          </button>
        ))}
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto px-3 pb-[max(16px,env(safe-area-inset-bottom))]">
        <div key={cat.id} className="grid gap-3 sm:gap-4" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(clamp(130px,19vw,220px), 1fr))' }}>
          {cat.items.map((it, i) => {
            const id = `${cat.id}_${pad2(i + 1)}`;
            return (
              <button key={id} onClick={() => open(i)} className={`${TOY} ${BTN3D} appear relative bg-white rounded-[20px] p-1.5 text-center`} style={{ animationDelay: Math.min(i, 12) * 0.03 + 's' }}>
                <div className="w-full rounded-[14px] pointer-events-none" style={{ aspectRatio: '4/3', backgroundImage: `url(img/cts/${cat.id}.jpg)`, backgroundSize: `600% ${Math.ceil(cat.items.length / 6) * 100}%`, backgroundPosition: `${((i % 6) / 5) * 100}% ${Math.ceil(cat.items.length / 6) > 1 ? (Math.floor(i / 6) / (Math.ceil(cat.items.length / 6) - 1)) * 100 : 0}%` }} />
                {saved[id] && <span className="absolute -top-2 -right-2 bg-[#ff70c3] rounded-full w-9 h-9 flex items-center justify-center text-lg shadow">🎨</span>}
                <span className="block font-extrabold text-[#5c5f7a] text-[clamp(.85rem,1.6vw,1.05rem)] leading-tight mt-1 truncate">{cap(it[lang], lang)}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function PaintBoard({ lang, fx, cat, idx, onBack, onStep, onSaved }) {
  const land = useLand();
  const id = `${cat.id}_${pad2(idx + 1)}`, item = cat.items[idx], name = cap(item[lang], lang);
  const cvRef = useRef(null), areaRef = useRef(null), saveT = useRef(0);
  const [fit, setFit] = useState({ w: 0, h: 0 });
  const [col, setCol] = useState(PAINT_COLORS[0]);
  const [tool, setTool] = useState('crayon');
  const [size, setSize] = useState(1);
  const [undoN, setUndoN] = useState(0);
  const st = useRef({ active: null, last: null, penAt: 0, hue: 0, undo: [], dirty: false, blank: true, starred: false });
  const toolRef = useRef(tool); toolRef.current = tool;
  const colRef = useRef(col); colRef.current = col;
  const sizeRef = useRef(size); sizeRef.current = size;
  const prompt = lang === 'tr' ? `${name}! Kalemini al, boyamaya başla!` : `The ${item.en}! Grab your pencil and start coloring!`;
  useAsk(fx, prompt, id);

  useEffect(() => {
    const el = areaRef.current;
    const f = () => { const W = el.clientWidth, H = el.clientHeight, w = Math.min(W, (H * 4) / 3); setFit({ w, h: (w * 3) / 4 }); };
    f(); const ro = new ResizeObserver(f); ro.observe(el); return () => ro.disconnect();
  }, []);

  const persist = (cv) => {
    const s = st.current;
    if (!s.dirty || !cv) return;
    s.dirty = false;
    if (s.blank) { IDB.del(id); onSaved(id, false); return; }
    try { cv.toBlob((b) => { if (b) { IDB.put(id, b); onSaved(id, true); } }, 'image/png'); } catch (_) {}
  };
  const persistSoon = () => { clearTimeout(saveT.current); saveT.current = setTimeout(() => persist(cvRef.current), 1200); };

  useEffect(() => {
    const cv = cvRef.current;
    let alive = true;
    IDB.get(id).then((b) => {
      if (!alive || !b) return;
      const u = URL.createObjectURL(b), im = new Image();
      im.onload = () => { if (alive) { cv.getContext('2d').drawImage(im, 0, 0); st.current.blank = false; } URL.revokeObjectURL(u); };
      im.src = u;
    });
    return () => { alive = false; clearTimeout(saveT.current); persist(cv); };
  }, []);

  const ctx = () => cvRef.current.getContext('2d');
  const pt = (ev) => {
    const r = cvRef.current.getBoundingClientRect(), pen = ev.pointerType === 'pen';
    return {
      x: ((ev.clientX - r.left) * PW) / r.width, y: ((ev.clientY - r.top) * PH) / r.height,
      p: pen ? (ev.pressure > 0 ? ev.pressure : 0.5) : 0.55,
      t: pen ? Math.min(90, Math.hypot(ev.tiltX || 0, ev.tiltY || 0)) : 0, pen,
    };
  };
  const widthOf = (q) => {
    const base = SIZES[sizeRef.current].w;
    let w = q.pen ? base * (0.35 + q.p * 1.15) : base;
    if (toolRef.current === 'crayon' && q.t > 45) w *= 1 + (q.t - 45) / 25;
    return w;
  };
  const seg = (a, b) => {
    const x = ctx(), tl = toolRef.current;
    if (tl === 'crayon') {
      const w0 = widthOf(a), w1 = widthOf(b), d = Math.hypot(b.x - a.x, b.y - a.y);
      const step = Math.max(1.2, Math.min(w0, w1) * 0.16), n = Math.max(1, Math.ceil(d / step));
      const alpha = (b.t > 45 ? 0.14 : 0.34) * (b.pen ? 0.6 + b.p * 0.6 : 1);
      x.globalCompositeOperation = 'source-over'; x.globalAlpha = alpha;
      for (let i = 1; i <= n; i++) {
        const t = i / n, w = w0 + (w1 - w0) * t;
        x.drawImage(stampFor(colRef.current.hex, (Math.random() * 4) | 0), a.x + (b.x - a.x) * t - w / 2, a.y + (b.y - a.y) * t - w / 2, w, w);
      }
      x.globalAlpha = 1;
    } else {
      x.globalCompositeOperation = tl === 'eraser' ? 'destination-out' : 'source-over';
      x.lineCap = 'round'; x.lineJoin = 'round';
      x.lineWidth = ((widthOf(a) + widthOf(b)) / 2) * (tl === 'eraser' ? 1.6 : 1);
      if (tl === 'rainbow') { st.current.hue = (st.current.hue + Math.hypot(b.x - a.x, b.y - a.y) * 0.4) % 360; x.strokeStyle = `hsl(${st.current.hue},90%,55%)`; }
      else x.strokeStyle = colRef.current.hex;
      x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(b.x, b.y); x.stroke();
      x.globalCompositeOperation = 'source-over';
    }
  };
  const pushUndo = () => {
    const s = st.current, c = document.createElement('canvas');
    c.width = PW; c.height = PH; c.getContext('2d').drawImage(cvRef.current, 0, 0);
    s.undo.push(c); if (s.undo.length > 12) s.undo.shift();
    setUndoN(s.undo.length);
  };
  const down = (e) => {
    const s = st.current, now = performance.now();
    if (e.pointerType === 'touch' && now - s.penAt < 1500) return; // avuç içi koruması
    if (e.pointerType === 'pen') s.penAt = now;
    if (s.active != null) return;
    e.preventDefault();
    s.active = e.pointerId;
    try { cvRef.current.setPointerCapture(e.pointerId); } catch (_) {}
    pushUndo();
    const p = pt(e); s.last = p; seg(p, { ...p, x: p.x + 0.1 });
  };
  const move = (e) => {
    const s = st.current;
    if (e.pointerType === 'pen') s.penAt = performance.now();
    if (e.pointerId !== s.active) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
    for (const ev of evs && evs.length ? evs : [e]) { const p = pt(ev); seg(s.last, p); s.last = p; }
  };
  const up = (e) => {
    const s = st.current;
    if (e.pointerType === 'pen') s.penAt = performance.now();
    if (e.pointerId !== s.active) return;
    s.active = null; s.dirty = true; s.blank = false;
    persistSoon();
  };
  const undo = () => {
    const s = st.current, c = s.undo.pop();
    if (!c) return;
    const x = ctx(); x.clearRect(0, 0, PW, PH); x.drawImage(c, 0, 0);
    setUndoN(s.undo.length); s.dirty = true; s.blank = false; play('whoosh'); persistSoon();
  };
  const clearAll = () => { pushUndo(); ctx().clearRect(0, 0, PW, PH); st.current.dirty = true; st.current.blank = true; play('soft'); persistSoon(); };
  const done = () => {
    play('good'); setTimeout(() => play('win'), 200); fx.celebrate(null, null, true);
    if (!st.current.starred) { st.current.starred = true; fx.star(); }
    fx.say(lang === 'tr' ? 'Ne güzel bir resim! Bravo!' : 'What a beautiful picture! Bravo!');
    clearTimeout(saveT.current); persist(cvRef.current);
  };

  const tb = `${TOY} ${BTN3D} bg-white rounded-2xl flex items-center justify-center leading-none shrink-0`;
  const B = { width: 'var(--pb)', height: 'var(--pb)', fontSize: 'calc(var(--pb) * .52)' };
  const dot = tool === 'eraser' ? '#c4c8d4' : tool === 'rainbow' ? 'conic-gradient(#ff4d6d,#ffd23f,#2ec27e,#3a86ff,#9b5de5,#ff4d6d)' : col.hex;
  const toolsUI = (
    <>
      {TOOLS.map((t) => (
        <button key={t.id} aria-label={t[lang]} onClick={() => { play('click'); setTool(t.id); fx.say(t[lang]); }}
          className={`${tb} ${tool === t.id ? 'ring-4 ring-[#3a86ff] !bg-[#eaf2ff]' : ''}`} style={B}>{t.e}</button>
      ))}
      {SIZES.map((z, i) => (
        <button key={i} aria-label={'size ' + (i + 1)} onClick={() => { play('click'); setSize(i); }}
          className={`${tb} ${size === i ? 'ring-4 ring-[#3a86ff]' : ''}`} style={B}>
          <span className="rounded-full block" style={{ width: z.d, height: z.d, background: dot }} />
        </button>
      ))}
      <button aria-label="Geri al" onClick={undo} className={`${tb} ${undoN ? '' : 'opacity-40'}`} style={B}>↩️</button>
      <button aria-label="Temizle" onClick={clearAll} className={tb} style={B}>🗑️</button>
    </>
  );
  const colorsUI = PAINT_COLORS.map((c) => {
    const on = col.hex === c.hex && tool !== 'eraser' && tool !== 'rainbow';
    return (
      <button key={c.hex} aria-label={c[lang]}
        onPointerDown={() => { setCol(c); if (tool === 'eraser' || tool === 'rainbow') setTool('crayon'); play('click'); fx.say(cap(c[lang], lang)); }}
        className="crayon rounded-full transition-transform duration-200 touch-manipulation shrink-0"
        style={{ width: 'var(--sw)', height: 'var(--sw)', background: c.hex, transform: on ? 'scale(1.18)' : 'none', boxShadow: on ? `0 0 0 4px #fff, 0 0 0 7px ${c.hex}` : '0 4px 0 rgba(0,0,0,.18)' }} />
    );
  });

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="flex items-center justify-center gap-2 sm:gap-3 px-3 mb-2 mt-1">
        <button onClick={onBack} aria-label="Resimler" className={tb} style={B}>🗂️</button>
        <button onClick={() => onStep(-1)} aria-label="Önceki" className={tb} style={B}>◀️</button>
        <button onClick={() => { play('click'); speak(prompt); }}
          className={`${TOY} bg-white/90 rounded-full px-4 font-extrabold text-[clamp(1rem,2.4vw,1.5rem)] shadow-[0_5px_0_rgba(0,0,0,0.12)] flex items-center gap-2 min-w-0`} style={{ height: 'var(--pb)' }}>
          <span className="text-[1.2em] leading-none">🔊</span><span className="truncate">{name}</span>
        </button>
        <button onClick={() => onStep(1)} aria-label="Sonraki" className={tb} style={B}>▶️</button>
        <button onClick={done} aria-label="Bitti" className={`${TOY} rounded-2xl bg-[#2ec27e] text-white shadow-[0_6px_0_#1b8f5a] active:shadow-[0_2px_0_#1b8f5a] active:translate-y-1 flex items-center justify-center shrink-0`} style={B}>✔️</button>
      </div>
      <div className={`flex-1 min-h-0 flex ${land ? 'flex-row' : 'flex-col'} gap-3 px-3 pb-[max(10px,env(safe-area-inset-bottom))]`}>
        {land && <div className="flex flex-col items-center justify-center gap-2 py-1">{toolsUI}</div>}
        <div ref={areaRef} className="flex-1 min-h-0 min-w-0 flex items-center justify-center">
          <div className="relative bg-white rounded-[18px] shadow-[0_8px_0_rgba(0,0,0,0.12)] overflow-hidden" style={{ width: fit.w, height: fit.h }}>
            <canvas ref={cvRef} width={PW} height={PH} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
              className="absolute inset-0 w-full h-full" style={{ touchAction: 'none' }} />
            <img src={`img/color/${id}.jpg`} alt="" draggable="false" className="absolute inset-0 w-full h-full pointer-events-none select-none" style={{ mixBlendMode: 'multiply' }} />
          </div>
        </div>
        {land
          ? <div className="h-full flex flex-col flex-wrap content-center items-center justify-center gap-[10px] py-1">{colorsUI}</div>
          : (
            <>
              <div className="flex flex-wrap justify-center gap-[10px] pt-1">{colorsUI}</div>
              <div className="flex flex-wrap justify-center gap-2">{toolsUI}</div>
            </>
          )}
      </div>
    </div>
  );
}

/* ================= 9. SIRADAKİ NE? ================= */
const PAT_POOL = ['🍎', '🍌', '🍇', '⭐', '🌙', '🐶', '🐱', '🐸', '🚗', '🎈', '🌸', '🍓', '🔵', '🟥', '🟡', '🐟'];
const UNITS = [[0, 1], [0, 0, 1], [0, 1, 1], [0, 1, 2]];
function Pattern({ lang, fx }) {
  const make = (k) => {
    const u = k < 3 ? UNITS[0] : pickOne(UNITS), m = Math.max(...u) + 1, els = sample(PAT_POOL, m);
    const seq = Array.from({ length: 6 }, (_, i) => els[u[i % u.length]]), ans = seq[5];
    const ch = new Set([ans, ...els]);
    while (ch.size < 3) ch.add(pickOne(PAT_POOL));
    return { seq, u, ans, ch: shuffle([...ch].slice(0, 3)), id: Math.random(), k };
  };
  const [r, setR] = useState(() => make(0));
  const [ok, setOk] = useState(false);
  const [shake, setShake] = useState(null);
  const lock = useRef(false);
  const prompt = lang === 'tr' ? 'Sırada hangisi var?' : 'What comes next?';
  useAsk(fx, prompt, r.id, 300 + 5 * 350);
  useEffect(() => {
    const ts = [];
    for (let i = 0; i < 5; i++) ts.push(setTimeout(() => play('blip', r.u[i % r.u.length] * 4), 300 + i * 350));
    return () => ts.forEach(clearTimeout);
  }, [r.id]);
  const choose = (e) => {
    if (lock.current) return;
    if (e === r.ans) {
      lock.current = true; setOk(true); play('good'); setTimeout(() => play('win'), 200);
      fx.star(); fx.celebrate(); fx.say(pickOne(T[lang].praise));
      setTimeout(() => { setR((p) => make(p.k + 1)); setOk(false); lock.current = false; }, 2200);
    } else {
      setShake(e); setTimeout(() => setShake(null), 520); play('soft'); fx.say(pickOne(T[lang].retry));
    }
  };
  const cell = { width: 'var(--pt)', height: 'var(--pt)', fontSize: 'calc(var(--pt) * .78)', lineHeight: 1 };
  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <Pill text={prompt}>{prompt}</Pill>
      <div className="flex-1 min-h-0 flex flex-col items-center justify-evenly px-3 pb-[max(16px,env(safe-area-inset-bottom))]">
        <div key={r.id} className="flex flex-wrap items-center justify-center gap-[clamp(6px,1.5vw,16px)] bg-white/75 rounded-[32px] p-[clamp(10px,2vw,22px)] shadow-[0_10px_30px_rgba(40,60,120,0.15)]">
          {r.seq.slice(0, 5).map((e, i) => (
            <span key={i} className="appear flex items-center justify-center" style={{ ...cell, animationDelay: 0.3 + i * 0.35 + 's' }}>{e}</span>
          ))}
          <span className={`flex items-center justify-center rounded-[22px] ${ok ? 'bg-[#e6fff1]' : 'qbox'}`} style={cell}>
            {ok ? <span className="appear">{r.ans}</span> : <span className="text-[#3a86ff] font-extrabold" style={{ fontSize: 'calc(var(--pt) * .6)' }}>?</span>}
          </span>
        </div>
        <div className="flex gap-4 sm:gap-8">
          {r.ch.map((e) => (
            <div key={r.id + e} className={`${shake === e ? 'shake' : ''} ${ok && e === r.ans ? 'jump' : ''}`}>
              <button onPointerDown={() => choose(e)} className={`${TOY} ${BTN3D} bg-white rounded-[28px] flex items-center justify-center`}
                style={{ width: 'var(--nb)', height: 'var(--nb)', fontSize: 'calc(var(--nb) * .6)', lineHeight: 1 }}>{e}</button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ================= 10. CE-EE YAKALA ================= */
const PEEKERS = ['🐰', '🐹', '🐿️', '🦔', '🐭', '🐻', '🐸', '🐥'];
function Peek({ lang, fx }) {
  const land = useLand();
  const [holes, setHoles] = useState(() => Array(6).fill(null));
  const [n, setN] = useState(0);
  const prompt = lang === 'tr' ? 'Saklanan hayvanları yakala!' : 'Catch the peeking animals!';
  useAsk(fx, prompt, 0);
  useEffect(() => {
    const iv = setInterval(() => setHoles((hs) => {
      if (hs.filter(Boolean).length >= 2) return hs;
      const empty = hs.map((x, j) => (x ? -1 : j)).filter((j) => j >= 0);
      if (!empty.length) return hs;
      const j = pickOne(empty);
      return hs.map((x, k) => (k === j ? { id: Math.random(), e: pickOne(PEEKERS), c: false } : x));
    }), 1000);
    return () => clearInterval(iv);
  }, []);
  const remove = (i, id) => setHoles((hs) => hs.map((x, j) => (j === i && x && x.id === id ? null : x)));
  const catchIt = (i, h) => {
    if (h.c) return;
    setHoles((hs) => hs.map((x, j) => (j === i && x && x.id === h.id ? { ...x, c: true } : x)));
    play('pop'); play('good');
    const n1 = n + 1;
    fx.say(String(n1));
    if (n1 % 5 === 0) fx.star();
    if (n1 >= 10) {
      fx.celebrate(null, null, true); setTimeout(() => play('win'), 200);
      fx.ask(lang === 'tr' ? 'On tane yakaladın! Süpersin!' : 'You caught ten! Super!');
      setN(0);
    } else setN(n1);
  };
  const cols = land ? 3 : 2, rows = 6 / cols;
  const sz = `min(230px, calc((100vw - 60px) / ${cols} - 16px), calc((100dvh - 230px) / ${rows} - 16px))`;
  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <Pill text={prompt}>{prompt}</Pill>
      <div className="flex justify-center gap-1.5 mb-1">
        {Array.from({ length: 10 }, (_, i) => (
          <span key={i} className={`rounded-full transition-all duration-300 ${i < n ? 'bg-[#ff70c3] scale-110' : 'bg-white/70'}`} style={{ width: 'clamp(12px,2vw,20px)', height: 'clamp(12px,2vw,20px)' }} />
        ))}
      </div>
      <div className="flex-1 min-h-0 flex items-center justify-center p-3 pb-[max(14px,env(safe-area-inset-bottom))]">
        <div className="grid gap-4 bg-[#7fd36b]/70 rounded-[40px] p-[clamp(12px,2.5vw,28px)] shadow-[inset_0_-10px_0_rgba(0,0,0,0.08)]" style={{ gridTemplateColumns: `repeat(${cols}, ${sz})` }}>
          {holes.map((h, i) => (
            <div key={i} className="hole-cell" style={{ width: sz, height: sz }}>
              <div className="hole-back" />
              <div className="hole-clip">
                {h && (
                  <button key={h.id} className={`peek ${h.c ? 'caught' : ''}`} style={{ fontSize: `calc(${sz} * .55)` }}
                    onAnimationEnd={() => remove(i, h.id)} onPointerDown={() => catchIt(i, h)}>{h.e}</button>
                )}
              </div>
              <div className="hole-front" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ================= 11. BÜYÜK KÜÇÜK ================= */
const BS_POOL = ['🐘', '🐶', '🍎', '🚗', '⭐', '🐱', '🎈', '🐟', '🌸', '🐻', '🦒', '🍉', '🐢', '🧸'];
function BigSmall({ lang, fx }) {
  const make = () => ({ e: pickOne(BS_POOL), want: Math.random() < 0.5 ? 'big' : 'small', sizes: shuffle([0.42, 0.7, 1]), id: Math.random() });
  const [r, setR] = useState(make);
  const [shake, setShake] = useState(null);
  const [ok, setOk] = useState(null);
  const lock = useRef(false);
  const big = r.want === 'big';
  const prompt = lang === 'tr' ? (big ? 'En büyük hangisi?' : 'En küçük hangisi?') : (big ? 'Which one is the biggest?' : 'Which one is the smallest?');
  useAsk(fx, prompt, r.id);
  const tap = (i) => {
    if (lock.current) return;
    if (r.sizes[i] === (big ? 1 : 0.42)) {
      lock.current = true; setOk(i); play('good'); setTimeout(() => play('win'), 200);
      fx.star(); fx.celebrate();
      fx.say(lang === 'tr' ? `${pickOne(T.tr.praise)} Bu en ${big ? 'büyük' : 'küçük'}!` : `${pickOne(T.en.praise)} That's the ${big ? 'biggest' : 'smallest'}!`);
      setTimeout(() => { setR(make()); setOk(null); lock.current = false; }, 2100);
    } else {
      setShake(i); setTimeout(() => setShake(null), 520); play('soft'); fx.say(pickOne(T[lang].retry));
    }
  };
  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <Pill text={prompt}>{big ? '⬆️' : '⬇️'} {prompt}</Pill>
      <div className="flex-1 min-h-0 flex items-center justify-center px-3 pb-[max(16px,env(safe-area-inset-bottom))]">
        <div key={r.id} className="flex items-end justify-center gap-[clamp(10px,3vw,32px)]">
          {r.sizes.map((s, i) => (
            <div key={i} className={`appear ${shake === i ? 'shake' : ''} ${ok === i ? 'jump' : ''}`} style={{ animationDelay: shake === i || ok === i ? '0s' : i * 0.1 + 's' }}>
              <button onPointerDown={() => tap(i)}
                className={`${TOY} ${BTN3D} bg-white/85 rounded-[32px] flex items-end justify-center pb-[6%] ${ok === i ? 'ring-8 ring-[#ffd23f]' : ''}`}
                style={{ width: 'var(--bx)', height: 'var(--bx)' }}>
                <span style={{ fontSize: `calc(var(--bx) * ${s * 0.72})`, lineHeight: 1 }}>{r.e}</span>
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ================= TARZLAR (TEMALAR) ================= */
const THEMES = [
  { id: 'sky', tr: 'Gökyüzü', en: 'Sky', body: '#8fd6ff', meta: '#5ec2ff' },
  { id: 'forest', tr: 'Orman', en: 'Forest', body: '#1f6338', meta: '#2f8a4e' },
  { id: 'space', tr: 'Gece Uzayı', en: 'Night Space', body: '#110f33', meta: '#14123a' },
  { id: 'book', tr: 'Masal Kitabı', en: 'Storybook', body: '#fff6e6', meta: '#fff6e6' },
];
const STARS = (() => {
  let s = 7;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: 46 }, () => ({ l: r() * 100, t: r() * 100, z: 2 + r() * 3, o: 0.4 + r() * 0.6, d: r() * 4 }));
})();

function Deco({ theme }) {
  if (theme === 'forest') return (
    <div className="absolute inset-0 pointer-events-none z-0 overflow-hidden">
      <div className="absolute rounded-full" style={{ left: -120, top: '30%', width: 520, height: 520, background: '#3f9e5c', opacity: 0.55 }} />
      <div className="absolute rounded-full" style={{ right: -160, top: '24%', width: 600, height: 600, background: '#3a9656', opacity: 0.5 }} />
      <div className="cloud" style={{ top: '9%', width: 150, height: 44, animationDuration: '90s', animationDelay: '-30s', opacity: 0.8 }} />
      <div className="absolute left-0 right-0 bottom-0" style={{ height: '14%', background: '#1a5530' }} />
    </div>
  );
  if (theme === 'space') return (
    <div className="absolute inset-0 pointer-events-none z-0 overflow-hidden">
      {STARS.map((s, i) => (
        <span key={i} className="twinkle absolute rounded-full bg-white" style={{ left: s.l + '%', top: s.t + '%', width: s.z, height: s.z, opacity: s.o, animationDelay: s.d + 's' }} />
      ))}
      <div className="absolute rounded-full" style={{ right: '8%', top: '11%', width: 'clamp(60px,9vmin,100px)', aspectRatio: '1', background: 'radial-gradient(circle at 38% 36%, #fff8d6, #f6dc8a 70%)', boxShadow: '0 0 40px 10px rgba(255,230,150,.25)' }} />
      <div className="absolute" style={{ left: '5%', top: '20%', width: 'clamp(50px,7vmin,72px)', aspectRatio: '1' }}>
        <div className="absolute inset-0 rounded-full" style={{ background: '#ff8fb8' }} />
        <div className="absolute rounded-[50%]" style={{ left: '-30%', right: '-30%', top: '38%', height: '24%', border: '4px solid #ffd23f', transform: 'rotate(-18deg)' }} />
      </div>
    </div>
  );
  if (theme === 'book') return (
    <div className="absolute inset-0 pointer-events-none z-0 overflow-hidden">
      <div className="absolute rounded-full" style={{ left: -80, bottom: -120, width: 380, height: 380, background: '#ffd9e2' }} />
      <div className="absolute rounded-full" style={{ right: -60, top: -90, width: 300, height: 300, background: '#d9efff' }} />
    </div>
  );
  return (
    <div className="absolute inset-0 pointer-events-none z-0">
      <div className="sun" />
      <div className="cloud" style={{ top: '14%', width: 160, height: 48, animationDuration: '70s', animationDelay: '-20s' }} />
      <div className="cloud" style={{ top: '34%', width: 110, height: 34, animationDuration: '90s', animationDelay: '-60s', opacity: 0.7 }} />
      <div className="cloud" style={{ top: '58%', width: 200, height: 56, animationDuration: '110s', animationDelay: '-35s', opacity: 0.6 }} />
      <div className="hill" />
    </div>
  );
}

/* çevrimdışı: tüm resimlerin listesi */
function allAssets() {
  const u = [];
  PZ_CATS.forEach((c) => {
    c.items.forEach((_, i) => { const n = `${c.id}_${pad2(i + 1)}.jpg`; u.push('img/' + n, 'img/color/' + n); });
    u.push(`img/cts/${c.id}.jpg`);
  });
  GAMES.forEach((g) => u.push(`img/menu/${g.id}.jpg`));
  return u;
}
const CACHE = 'ob-runtime-v1';

function ThemeSheet({ lang, theme, setTheme, onClose }) {
  const [prog, setProg] = useState(null);
  const [info, setInfo] = useState('');
  const canCache = typeof caches !== 'undefined' && 'serviceWorker' in navigator && !!navigator.serviceWorker.controller;
  const download = async () => {
    if (prog != null) return;
    const list = allAssets();
    setProg(0); setInfo('');
    try {
      const c = await caches.open(CACHE);
      let done = 0, fail = 0;
      for (let i = 0; i < list.length; i += 6) {
        await Promise.all(list.slice(i, i + 6).map(async (p) => {
          try { if (!(await c.match(p))) { const r = await fetch(p); if (r.ok) await c.put(p, r); else fail++; } } catch (e) { fail++; }
          done++;
        }));
        setProg(Math.round((done / list.length) * 100));
      }
      setInfo(fail ? (lang === 'tr' ? `${fail} resim indirilemedi, tekrar dene.` : `${fail} pictures failed, try again.`) : (lang === 'tr' ? 'Tamam! Artık internetsiz çalışır.' : 'Done! Works offline now.'));
    } catch (e) { setInfo(lang === 'tr' ? 'İndirme başarısız oldu.' : 'Download failed.'); }
    setProg(null);
  };
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" style={{ background: 'rgba(20,20,40,.45)' }} onClick={onClose}>
      <div className="appear bg-white rounded-[32px] p-5 sm:p-7 w-full max-w-[760px] shadow-2xl text-[#2b2d42]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center mb-4">
          <h2 className="flex-1 m-0 font-extrabold text-[clamp(1.4rem,3vw,2rem)]">🎨 {lang === 'tr' ? 'Görünüm seç' : 'Choose a look'}</h2>
          <button onClick={onClose} aria-label="Kapat" className={`${TOY} w-12 h-12 rounded-full bg-[#f0f2f8] text-2xl font-extrabold`}>✕</button>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          {THEMES.map((t) => (
            <button key={t.id} onClick={() => { setTheme(t.id); play('click'); speak(t[lang]); }}
              className={`${TOY} th-${t.id} scene relative rounded-[22px] overflow-hidden text-left`}
              style={{ height: 'clamp(96px,16vmin,150px)', boxShadow: theme === t.id ? '0 0 0 5px #fff, 0 0 0 9px #3a86ff' : '0 4px 0 rgba(0,0,0,.15)' }}>
              <span className="absolute left-3 bottom-3 rounded-full px-3 py-1 font-extrabold text-[clamp(1rem,2.2vw,1.3rem)] bg-white/90 text-[#2b2d42]">{theme === t.id ? '✓ ' : ''}{t[lang]}</span>
              <span className="mc-mini absolute right-4 top-1/2 -translate-y-1/2" />
            </button>
          ))}
        </div>
        {canCache && (
          <div className="mt-5 pt-4 border-t-2 border-dashed border-[#e2e6f0]">
            <button onClick={download} className={`${TOY} ${BTN3D} w-full rounded-2xl bg-[#2ec27e] text-white font-extrabold py-3 text-[clamp(1rem,2.2vw,1.25rem)]`}>
              {prog == null ? (lang === 'tr' ? '⬇️ Tüm resimleri indir (internetsiz oynamak için)' : '⬇️ Download all pictures (play offline)') : `⏳ %${prog}`}
            </button>
            {info && <p className="mt-2 mb-0 text-center font-bold text-[#5c5f7a]">{info}</p>}
          </div>
        )}
      </div>
    </div>
  );
}

function SoundSheet({ lang, sound, setSound, snd, setSnd, onClose }) {
  const tr = lang === 'tr';
  const rows = [
    { k: 'sfx', e: '🔔', name: tr ? 'Tuş sesleri' : 'Button sounds', test: () => { S.sfxOn = true; play('pop'); setTimeout(() => play('good'), 180); } },
    { k: 'voice', e: '🗣️', name: tr ? 'Konuşma' : 'Voice', test: () => speak(tr ? 'Merhaba!' : 'Hello!') },
    { k: 'music', e: '🎶', name: tr ? 'Arka plan müziği' : 'Background music', test: () => {} },
  ];
  const set = (k, patch) => setSnd((p) => ({ ...p, [k]: { ...p[k], ...patch } }));
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" style={{ background: 'rgba(20,20,40,.45)' }} onClick={onClose}>
      <div className="appear bg-white rounded-[32px] p-5 sm:p-7 w-full max-w-[640px] shadow-2xl text-[#2b2d42]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center mb-4">
          <h2 className="flex-1 m-0 font-extrabold text-[clamp(1.4rem,3vw,2rem)]">🔊 {tr ? 'Ses ayarları' : 'Sound settings'}</h2>
          <button onClick={onClose} aria-label="Kapat" className={`${TOY} w-12 h-12 rounded-full bg-[#f0f2f8] text-2xl font-extrabold`}>✕</button>
        </div>
        <button onClick={() => setSound(!sound)}
          className={`${TOY} ${BTN3D} w-full rounded-2xl py-3 mb-4 font-extrabold text-[clamp(1.05rem,2.4vw,1.35rem)] ${sound ? 'bg-[#2ec27e] text-white' : 'bg-[#e9ecf3] text-[#5c5f7a]'}`}>
          {sound ? '🔊 ' + (tr ? 'Tüm sesler açık' : 'All sounds on') : '🔇 ' + (tr ? 'Tüm sesler kapalı' : 'All sounds off')}
        </button>
        <div className={`flex flex-col gap-3 ${sound ? '' : 'opacity-40 pointer-events-none'}`}>
          {rows.map((r) => {
            const v = snd[r.k];
            return (
              <div key={r.k} className="flex items-center gap-3 bg-[#f6f7fb] rounded-2xl p-3">
                <button onClick={() => { set(r.k, { on: !v.on }); if (!v.on) setTimeout(r.test, 60); }} aria-label={r.name}
                  className={`${TOY} shrink-0 w-14 h-14 rounded-2xl text-[1.8rem] leading-none ${v.on ? 'bg-white shadow-[0_4px_0_rgba(0,0,0,0.12)]' : 'bg-[#e2e5ee] grayscale opacity-60'}`}>{r.e}</button>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center font-extrabold text-[clamp(1rem,2.2vw,1.2rem)]">
                    <span className="flex-1 truncate">{r.name}</span>
                    <span className="tabular-nums text-[#5c5f7a]">{v.on ? Math.round(v.vol * 100) + '%' : (tr ? 'Kapalı' : 'Off')}</span>
                  </div>
                  <input type="range" min="0" max="100" step="5" value={Math.round(v.vol * 100)} disabled={!v.on} aria-label={r.name}
                    onChange={(e) => set(r.k, { vol: e.target.value / 100 })}
                    onPointerUp={r.test} className="vol w-full" />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ================= MENÜ ve AÇILIŞ ================= */
const GAMES = [
  { id: 'balloon', c: '#ff4d6d' }, { id: 'animals', c: '#ff9f1c' }, { id: 'count', c: '#2ec27e' },
  { id: 'shapes', c: '#3a86ff' }, { id: 'piano', c: '#9b5de5' }, { id: 'puzzle', c: '#f8602e' },
  { id: 'memory', c: '#14a7c9' }, { id: 'paint', c: '#ff70c3' }, { id: 'pattern', c: '#5fb83a' },
  { id: 'peek', c: '#9c6644' }, { id: 'size', c: '#5a4fcf' },
];
const TILT = [-2, 1.5, -1, 2, -1.5, 1, -2, 1.5, -1, 2, -1.5];

function Menu({ lang, fx, go }) {
  const t = T[lang];
  useAsk(fx, t.choose, 'menu', 350);
  return (
    <div className="flex-1 min-h-0 overflow-y-auto flex flex-col items-center px-4 pb-[max(16px,env(safe-area-inset-bottom))]">
      <h1 className="th-title m-0 mt-1">{t.title}</h1>
      <p className="byline m-0 mt-1 font-bold tracking-wide">from Neomario</p>
      <div className="flex flex-wrap justify-center gap-[clamp(14px,2vw,22px)] max-w-[1240px] pt-4 pb-3 my-auto">
        {GAMES.map((g, i) => (
          <div key={g.id} className="breathe" style={{ animationDelay: i * 0.4 + 's' }}>
            <button onClick={() => go(g.id)} className="mc touch-manipulation select-none" style={{ '--c': g.c, '--r': TILT[i] + 'deg' }}>
              <img src={`img/menu/${g.id}.jpg`} alt="" draggable="false" />
              <span>{t.games[g.id]}</span>
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

function Splash({ lang, onStart }) {
  const t = T[lang];
  const deco = [['🎈', '8%', '18%', 0], ['🦁', '84%', '20%', 0.6], ['🍎', '12%', '72%', 1.2], ['⭐', '86%', '70%', 0.3], ['🎹', '50%', '84%', 0.9], ['🔷', '70%', '8%', 1.5], ['🐥', '28%', '6%', 1.1]];
  return (
    <div className="flex-1 min-h-0 relative flex flex-col items-center justify-center gap-[3vh] px-4">
      {deco.map(([e, x, y, d], i) => (
        <span key={i} className="absolute breathe pointer-events-none leading-none" style={{ left: x, top: y, fontSize: 'clamp(2.4rem,7vmin,5rem)', animationDelay: d + 's' }}>{e}</span>
      ))}
      <h1 className="text-center font-extrabold leading-none m-0" style={{ fontSize: 'clamp(3rem,10vmin,7rem)' }}>
        {[...t.title].map((ch, i) => (
          <span key={i} className="inline-block title-ch" style={{ color: ch === ' ' ? 'transparent' : COLORS[i % COLORS.length].hex, animationDelay: i * 0.08 + 's' }}>{ch === ' ' ? ' ' : ch}</span>
        ))}
      </h1>
      <p className="font-bold m-0 -mt-[1.5vh] tracking-wide opacity-80" style={{ color: 'var(--sub)', fontSize: 'clamp(1rem,2.4vmin,1.5rem)' }}>from Neomario</p>
      <p className="font-bold text-[clamp(1.2rem,3vmin,2rem)] m-0" style={{ color: 'var(--sub)' }}>{t.sub}</p>
      <button onClick={onStart} aria-label={t.start}
        className={`${TOY} play-btn rounded-full bg-[#ffd23f] shadow-[0_12px_0_#e0a800] active:shadow-[0_4px_0_#e0a800] active:translate-y-2 flex items-center justify-center`}
        style={{ width: 'clamp(130px,26vmin,220px)', height: 'clamp(130px,26vmin,220px)' }}>
        <svg viewBox="0 0 100 100" style={{ width: '46%', marginLeft: '8%' }}><path d="M25 12 L88 50 L25 88 Z" fill="#fff" stroke="#fff" strokeWidth="10" strokeLinejoin="round" /></svg>
      </button>
    </div>
  );
}

/* ================= UYGULAMA ================= */
function App() {
  const [lang, setLang] = useState(() => (load('lang', 'tr') === 'en' ? 'en' : 'tr'));
  const [sound, setSound] = useState(() => load('sound', '1') !== '0');
  const [stars, setStars] = useState(() => parseInt(load('stars', '0'), 10) || 0);
  const [theme, setTheme] = useState(() => { const t = load('theme', 'sky'); return THEMES.some((x) => x.id === t) ? t : 'sky'; });
  const [sheet, setSheet] = useState(false);
  const [sndSheet, setSndSheet] = useState(false);
  const [snd, setSnd] = useState(() => {
    const d = { sfx: { on: true, vol: 0.8 }, voice: { on: true, vol: 1 }, music: { on: true, vol: 0.35 } };
    try { const v = JSON.parse(load('snd', 'null')); return v && v.sfx && v.voice && v.music ? v : d; } catch (e) { return d; }
  });
  const [screen, setScreen] = useState('splash');
  const [bursts, setBursts] = useState([]);
  const [pulse, setPulse] = useState(0);
  const promptRef = useRef('');
  S.lang = lang; S.sound = sound;
  S.sfxOn = snd.sfx.on; S.voiceOn = snd.voice.on; S.musicOn = snd.music.on; S.voiceVol = snd.voice.vol; S.musicVol = snd.music.vol;

  useEffect(() => { save('snd', JSON.stringify(snd)); setSfxVol(snd.sfx.vol); MUSIC.level(); if (!snd.voice.on) hush(); }, [snd]);
  useEffect(() => {
    if (sound && snd.music.on && snd.music.vol > 0 && screen !== 'splash') MUSIC.start(); else MUSIC.stop();
  }, [sound, snd.music.on, snd.music.vol > 0, screen]);
  useEffect(() => { MUSIC.mute(screen === 'piano'); }, [screen]);
  useEffect(() => save('lang', lang), [lang]);
  useEffect(() => save('sound', sound ? '1' : '0'), [sound]);
  useEffect(() => save('stars', stars), [stars]);
  useEffect(() => {
    save('theme', theme);
    const t = THEMES.find((x) => x.id === theme);
    document.documentElement.style.background = t.body; document.body.style.background = t.body;
    const m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute('content', t.meta);
  }, [theme]);
  useEffect(() => { document.documentElement.lang = lang; document.title = T[lang].title; }, [lang]);
  useEffect(() => {
    const stop = (e) => e.preventDefault();
    document.addEventListener('gesturestart', stop);
    return () => document.removeEventListener('gesturestart', stop);
  }, []);

  const fx = useMemo(() => ({
    setPrompt: (t) => { promptRef.current = t; },
    ask: (t) => speak(t, { queue: true }),
    say: (t) => speak(t),
    star: () => { setStars((s) => s + 1); setPulse((p) => p + 1); },
    celebrate: (x, y, big) => {
      const id = Math.random();
      setBursts((b) => [...b, { id, x, y, big }]);
      setTimeout(() => setBursts((b) => b.filter((q) => q.id !== id)), 1700);
    },
  }), []);

  const changeLang = (l) => { if (l === lang) return; hush(); S.lang = l; setLang(l); play('click'); };
  const setSoundAll = (n) => { S.sound = n; if (!n) hush(); setSound(n); if (n) play('click'); };
  const goHome = () => { hush(); play('click'); setScreen('menu'); };
  const go = (id) => { unlock(); play('click'); speak(T[lang].games[id]); setScreen(id); };
  const start = () => { unlock(); S.sound && SFX.win(); speak(T[lang].welcome); setScreen('menu'); };
  const inGame = screen !== 'splash' && screen !== 'menu';

  const G = { balloon: Balloons, animals: Animals, count: Count, shapes: Shapes, piano: Piano, puzzle: Puzzle, memory: Memory, paint: Paint, pattern: Pattern, peek: Peek, size: BigSmall }[screen];
  const tb = `${TOY} tbtn flex items-center justify-center text-[clamp(1.5rem,3.4vw,2.1rem)] leading-none`;
  const B = { width: 'var(--tb)', height: 'var(--tb)' };

  return (
    <div className={`th-${theme} scene relative h-[100dvh] w-full flex flex-col overflow-hidden select-none touch-manipulation`} style={{ fontFamily: 'var(--font)' }}>
      <Deco theme={theme} />

      <header className="relative z-20 flex items-center gap-2 sm:gap-3 px-[max(12px,env(safe-area-inset-left))] pt-[max(10px,env(safe-area-inset-top))] pb-1">
        {inGame && <button onClick={goHome} aria-label="Ana menü" className={tb} style={B}>🏠</button>}
        <div className="tbtn flex items-center gap-2 pl-3 pr-4 font-extrabold text-[clamp(1.3rem,3vw,2rem)]" style={{ height: 'var(--tb)', borderRadius: 999 }}>
          <span key={'s' + pulse} className="pulse leading-none">⭐</span>
          <span className="tabular-nums">{stars}</span>
        </div>
        <div className="flex-1" />
        {!inGame && <button onClick={() => { play('click'); setSheet(true); }} aria-label="Görünüm" className={tb} style={B}>🎨</button>}
        {inGame && <button onClick={() => { play('click'); speak(promptRef.current); }} aria-label="Tekrar dinle" className={tb} style={B}>🔊</button>}
        <div className="tbtn flex p-1" style={{ height: 'var(--tb)' }}>
          {['tr', 'en'].map((l) => (
            <button key={l} onClick={() => changeLang(l)}
              className={`${TOY} rounded-[calc(var(--brad)*.75)] px-2 sm:px-3 font-extrabold text-[clamp(.95rem,2.2vw,1.3rem)] flex items-center gap-1`}
              style={lang === l ? { background: 'var(--acc)', color: 'var(--accfg)' } : { color: 'var(--bfg)' }}>
              <span className="leading-none">{l === 'tr' ? '🇹🇷' : '🇬🇧'}</span>{l.toUpperCase()}
            </button>
          ))}
        </div>
        <button onClick={() => { play('click'); setSndSheet(true); }} aria-label="Ses" className={tb} style={B}>{sound ? '🔊' : '🔇'}</button>
      </header>

      <main key={screen} className="screen-in relative z-10 flex-1 min-h-0 flex flex-col">
        {screen === 'splash' && <Splash lang={lang} onStart={start} />}
        {screen === 'menu' && <Menu lang={lang} fx={fx} go={go} />}
        {G && <G lang={lang} fx={fx} />}
      </main>

      {sndSheet && <SoundSheet lang={lang} sound={sound} setSound={setSoundAll} snd={snd} setSnd={setSnd} onClose={() => { play('click'); setSndSheet(false); }} />}
      {sheet && <ThemeSheet lang={lang} theme={theme} setTheme={setTheme} onClose={() => { play('click'); setSheet(false); }} />}

      <div className="fixed inset-0 pointer-events-none z-50 overflow-hidden">
        {bursts.map((b) => <Burst key={b.id} {...b} />)}
      </div>
    </div>
  );
}

/* uygulama olarak kurulunca çevrimdışı çalışma */
if ('serviceWorker' in navigator && location.protocol === 'https:' && window.top === window.self) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
}

document.addEventListener('pointerdown', () => { if (AC && AC.state !== 'running') { playbackSession(); ac(); } }, true);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && AC) { playbackSession(); ac(); } });

createRoot(document.getElementById('root')).render(<App />);
