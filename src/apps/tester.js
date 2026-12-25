// "Test": pick one gesture, do it, and see step by step what the app sees and
// why an attempt is discarded. The last seconds can be copied for support.

import { CURLED, EXTENDED, POINT_SIDE } from '../core/classifier.js';
import { DEFAULT_OPTIONS } from '../core/engine.js';
import { describeGesture, describePose } from '../core/gestures.js';

const Z = DEFAULT_OPTIONS.zoom;
const P = DEFAULT_OPTIONS.pinch;
const S = DEFAULT_OPTIONS.swipe;
const MAX_ANGLE = Math.round((Math.atan(POINT_SIDE.enter) * 180) / Math.PI);

const TESTS = [
  {
    key: 'point_right', id: 'point_right', emoji: '👉', name: 'Indica a destra', meter: 'point',
    how: ['Indice teso, medio, anulare e mignolo chiusi (il pollice non conta).', 'Punta l\'indice verso la tua destra, orizzontale.', 'Resta così: dopo ~0,3 s il gesto parte, se continui si ripete.'],
  },
  {
    key: 'point_left', id: 'point_left', emoji: '👈', name: 'Indica a sinistra', meter: 'point',
    how: ['Indice teso, medio, anulare e mignolo chiusi (il pollice non conta).', 'Punta l\'indice verso la tua sinistra, orizzontale.', 'Resta così: dopo ~0,3 s il gesto parte, se continui si ripete.'],
  },
  {
    key: 'zoom_out_1', id: 'zoom_out', hands: 1, zoom: true, emoji: '👌', name: 'Zoom indietro (una mano)', meter: 'zoom1',
    how: ['Mano ferma, pollice e indice ben aperti.', `Tienili aperti e fermi per almeno ${Z.armOpenMs / 1000} s.`, `Avvicinali fino a toccarli (a cerchio) in meno di ${Z.strokeMs / 1000} s.`],
  },
  {
    key: 'zoom_in_1', id: 'zoom_in', hands: 1, zoom: true, emoji: '🤏', name: 'Zoom avanti (una mano)', meter: 'zoom1',
    how: ['Mano ferma, punte di pollice e indice unite.', `Tienile unite per almeno ${Z.armClosedMs / 1000} s.`, `Allontanale in meno di ${Z.strokeMs / 1000} s.`],
  },
  {
    key: 'zoom_in_2', id: 'zoom_in', hands: 2, zoom: true, emoji: '🙌', name: 'Zoom avanti (due mani)', meter: 'zoom2',
    how: ['Mostra le due mani accostate di lato (pollici vicini), aperte verso la fotocamera.', 'Aspetta che "Mani viste" diventi 2, poi tienile unite un attimo.', `Allontanale in meno di ${Z.twoStrokeMs / 1000} s.`],
  },
  {
    key: 'zoom_out_2', id: 'zoom_out', hands: 2, zoom: true, emoji: '🙌', name: 'Zoom indietro (due mani)', meter: 'zoom2',
    how: ['Mostra le due mani lontane tra loro, aperte verso la fotocamera.', 'Aspetta che "Mani viste" diventi 2, tienile ferme un attimo.', `Avvicinale fino a toccarle in meno di ${Z.twoStrokeMs / 1000} s.`],
  },
  {
    key: 'swipe_right', id: 'swipe_right', emoji: '🖐️➡️', name: 'Scorri a destra', meter: 'swipe',
    how: ['Mano aperta, palmo verso la fotocamera.', 'Muovila rapidamente verso la tua destra per circa un quarto dell\'inquadratura.'],
  },
  {
    key: 'swipe_left', id: 'swipe_left', emoji: '⬅️🖐️', name: 'Scorri a sinistra', meter: 'swipe',
    how: ['Mano aperta, palmo verso la fotocamera.', 'Muovila rapidamente verso la tua sinistra per circa un quarto dell\'inquadratura.'],
  },
  {
    key: 'tap', id: 'tap', emoji: '🤏', name: 'Clic (pizzico rapido)', meter: 'pinch',
    how: ['Mano aperta.', `Unisci le punte di pollice e indice e riaprile entro ${P.tapMaxMs / 1000} s, senza spostare la mano.`],
  },
  {
    key: 'hold_open_palm', id: 'hold_open_palm', pose: 'open_palm', emoji: '🖐️', name: 'Mano aperta ferma', meter: 'hold',
    how: ['Mano aperta, dita distese.', `Tienila ferma per ${DEFAULT_OPTIONS.hold.ms / 1000} s.`],
  },
  {
    key: 'hold_thumb_up', id: 'hold_thumb_up', pose: 'thumb_up', emoji: '👍', name: 'Pollice su fermo', meter: 'hold',
    how: ['Pugno chiuso con il pollice verso l\'alto.', `Tienilo fermo per ${DEFAULT_OPTIONS.hold.ms / 1000} s.`],
  },
];

const DIR = { in: 'zoom avanti', out: 'zoom indietro' };
const fmt = (v, d = 2) => (v === null || v === undefined || Number.isNaN(v) ? '—' : Number(v).toFixed(d).replace('.', ','));
const sec = (ms) => `${fmt(ms / 1000, 2)} s`;
const row = (ok, label, value) => ({ ok, label, value });

/** Plain-language explanation of the last event of a zoom detector. */
function explain(info, wanted) {
  if (!info) return '';
  const what = DIR[info.direction] ?? '';
  const other = wanted && info.direction && info.direction !== wanted ? ` (era un ${what})` : '';
  switch (info.type) {
    case 'short':
      return `⏱️ Posizione di partenza tenuta solo ${sec(info.heldMs)}: ne servono ${sec(info.needMs)}. Fermati un attimo prima di muovere.${other}`;
    case 'return':
      return `↩️ Movimento di ritorno subito dopo uno zoom: ignorato. Per cambiare direzione tieni ferma la posizione ancora ${sec(info.waitMs)}.`;
    case 'start':
      return `▶️ Movimento iniziato (${what})…`;
    case 'zoom':
      return `✅ ${what} riconosciuto: movimento in ${sec(info.ms)}.`;
    case 'moved':
      return '✋ La mano si è spostata: tienila ferma e muovi solo le dita.';
    case 'cancel':
      return {
        slow: `🐢 Troppo lento: ${sec(info.ms)} (massimo ${sec(info.maxMs)}).${other}`,
        back: `↩️ Sei tornato alla posizione di partenza prima di finire: annullato.${other}`,
        moved: `✋ La mano si è spostata durante il movimento: annullato.${other}`,
        lost: `👻 Mano persa durante il movimento.${other}`,
      }[info.reason] ?? '';
    default:
      return '';
  }
}

export default {
  id: 'test',
  name: 'Test',
  icon: '🎯',
  hints: [],

  /** The engine zooms only when a zoom gesture is being tested. */
  get zoom() {
    return !!this.test?.zoom;
  },

  mount(view, ctx) {
    this.ctx = ctx;
    this.test = TESTS[0];
    this.trace = [];
    this.history = [];
    this.loggedInfo = new WeakSet();
    view.innerHTML = `
      <h2>Test dei gesti</h2>
      <p class="sub">Scegli un gesto, fallo davanti alla fotocamera e guarda passo per passo cosa vede l'app.</p>
      <label class="ts-picker">Gesto da provare
        <select data-ref="picker">
          ${TESTS.map((t) => `<option value="${t.key}">${t.emoji} ${t.name}</option>`).join('')}
        </select>
      </label>
      <section class="card ts-panel">
        <div class="ts-head"><div class="ts-emoji" data-ref="emoji"></div><div><h3 data-ref="name"></h3><p class="muted" data-ref="score"></p></div></div>
        <div class="ts-result" data-ref="result">Fai il gesto…</div>
        <p class="ts-why" data-ref="why"></p>
        <ul class="ts-meters" data-ref="meters"><li class="muted">Avvia la fotocamera e mostra la mano.</li></ul>
        <h4>Come si fa</h4>
        <ol class="ts-how" data-ref="how"></ol>
        <div class="ts-actions">
          <button class="btn btn-small" data-act="copy">📋 Copia registro</button>
          <button class="btn btn-small" data-act="reset">Azzera</button>
        </div>
        <p class="muted ts-note">Se il gesto non viene riconosciuto, prova qualche volta, poi premi <b>Copia registro</b> e incolla il testo a chi ti assiste: contiene ciò che l'app ha visto negli ultimi secondi.</p>
      </section>`;
    this.ref = (n) => view.querySelector(`[data-ref="${n}"]`);
    this.ref('picker').addEventListener('change', (e) => this.select(e.target.value));
    view.querySelector('[data-act="copy"]').addEventListener('click', () => this.copy());
    view.querySelector('[data-act="reset"]').addEventListener('click', () => this.resetScore());

    ctx.on(this, 'frame', (f) => this.onFrame(f));
    ctx.on(this, 'holdprogress', ({ progress }) => (this.holdProgress = progress));
    ctx.on(this, 'pinchend', (p) => {
      this.lastPinch = p;
      this.log(`pizzico finito: ${Math.round(p.duration)} ms, spostamento ${fmt(p.moved)}`);
    });
    ctx.on(this, 'zoomprogress', ({ direction, progress }) => (this.zoomProgress = { direction, progress }));
    ctx.on(this, 'stats', ({ diagnostics }) => (this.diag = diagnostics));
    this.select(this.test.key);
  },

  select(key) {
    this.test = TESTS.find((t) => t.key === key) ?? TESTS[0];
    this.ref('picker').value = this.test.key;
    this.ref('emoji').textContent = this.test.emoji;
    this.ref('name').textContent = this.test.name;
    this.ref('how').innerHTML = this.test.how.map((h) => `<li>${h}</li>`).join('');
    this.resetScore();
    this.log(`— test: ${this.test.name}`);
    // Zoom on/off and one/two hands depend on the gesture under test.
    this.ctx.refreshEngine();
  },

  resetScore() {
    this.ok = 0;
    this.others = 0;
    this.minAperture = null;
    this.maxDx = 0;
    this.ref('score').textContent = 'Riusciti: 0';
    this.setResult('wait', 'Fai il gesto…');
    this.ref('why').textContent = '';
  },

  setResult(kind, text) {
    const el = this.ref('result');
    el.dataset.kind = kind;
    el.textContent = text;
  },

  matches(g) {
    return g.id === this.test.id && (!this.test.hands || (g.hands ?? 1) === this.test.hands);
  },

  onGesture(g) {
    const label = `${describeGesture(g.id).label}${g.hands === 2 ? ' (due mani)' : ''}${g.repeat ? ' (ripetuto)' : ''}`;
    this.log(`>> GESTO ${g.id}${g.hands ? ` mani=${g.hands}` : ''}${g.repeat ? ' ripetuto' : ''}`);
    if (this.matches(g)) {
      this.ok++;
      this.ref('score').textContent = `Riusciti: ${this.ok}${this.others ? ` · altri gesti: ${this.others}` : ''}`;
      this.setResult('ok', `✅ Riconosciuto! (${this.ok})`);
      return '✅ Riconosciuto';
    }
    // Horns held still keep switching app, as everywhere (see the hint below).
    if (g.id === 'hold_rock') return false;
    this.others++;
    this.ref('score').textContent = `Riusciti: ${this.ok} · altri gesti: ${this.others}`;
    this.setResult('other', `Riconosciuto un altro gesto: ${describeGesture(g.id).emoji} ${label}`);
    return label;
  },

  log(text) {
    const t = performance.now();
    this.trace.push(`${(t / 1000).toFixed(2)} ${text}`);
    if (this.trace.length > 400) this.trace.splice(0, this.trace.length - 400);
  },

  onFrame(f) {
    const now = performance.now();
    if (f.present && f.features) {
      this.history.push({ t: f.timestamp, x: f.center[0], y: f.center[1], pose: f.raw });
      while (this.history.length && f.timestamp - this.history[0].t > S.windowMs) this.history.shift();
    }
    const z = f.zoom;
    const z1 = z?.one;
    const z2 = z?.two;
    if (z1?.stroke) this.minAperture = Math.min(this.minAperture ?? Infinity, f.features?.pinchRatio ?? Infinity);
    // Compact trace line, ~30 per second (one line for a stretch without hands).
    if (!f.features && this.noHandLogged) return this.maybeRender(f, now);
    this.noHandLogged = !f.features;
    const parts = [`mani=${f.handsCount ?? 0}`];
    if (f.features) {
      parts.push(`posa=${f.pose}/${f.raw}`, `apert=${fmt(f.features.pinchRatio)}`, `dita=${Object.values(f.features.fingers).map((v) => fmt(v, 1)).join('/')}`);
      parts.push(`indice=${Math.round(f.point.angle)}°${f.point.side ? `→${f.point.side}` : ''} lung=${fmt(f.point.length)}`);
    }
    if (z?.enabled) {
      parts.push(`z1=${z1.state ?? '-'}:${z1.heldMs}${z1.stroke ? `>${z1.stroke.direction}${z1.stroke.ms}` : ''}`);
      parts.push(`z2=${z2.state ?? '-'}:${z2.heldMs}${z2.stroke ? `>${z2.stroke.direction}${z2.stroke.ms}` : ''} gap=${fmt(z.gap)}`);
    }
    this.log(parts.join(' '));
    for (const info of [z1?.info, z2?.info]) {
      if (info && !this.loggedInfo.has(info)) {
        this.loggedInfo.add(info);
        this.log(`   ${info === z1?.info ? 'zoom1' : 'zoom2'}: ${JSON.stringify(info)}`);
      }
    }
    this.maybeRender(f, now);
  },

  maybeRender(f, now) {
    if (now - (this.lastRender ?? 0) < 120) return;
    this.lastRender = now;
    this.render(f);
  },

  render(f) {
    const rows = [row(f.present ? true : false, 'Mani viste', `${f.handsCount ?? 0}${this.diag ? ` · ${this.diag.fps} fps` : ''}`)];
    let why = '';
    const feats = f.features;
    if (feats) rows.push(row(null, 'Posa', `${describePose(f.pose).emoji} ${describePose(f.pose).label}`));
    const m = this.test.meter;

    if (m === 'point' && feats) {
      const s = feats.fingers;
      const open = ['middle', 'ring', 'pinky'].filter((k) => s[k] >= CURLED);
      const names = { middle: 'medio', ring: 'anulare', pinky: 'mignolo' };
      const want = this.test.id === 'point_right' ? 'right' : 'left';
      rows.push(row(s.index > EXTENDED, 'Indice teso', `${Math.round(s.index * 100)}%`));
      rows.push(row(open.length === 0, 'Altre dita chiuse', open.length ? `aperte: ${open.map((k) => names[k]).join(', ')}` : 'sì'));
      rows.push(row(f.point.angle <= MAX_ANGLE, 'Inclinazione', `${Math.round(f.point.angle)}° (max ${MAX_ANGLE}°)`));
      rows.push(row(f.point.length >= POINT_SIDE.minLength, 'Dito di lato', fmt(f.point.length)));
      const side = f.point.side;
      rows.push(row(side === want, 'Direzione', side ? (side === 'right' ? 'destra' : 'sinistra') : '—'));
      if (open.length) why = `Chiudi ${open.map((k) => names[k]).join(', ')}: con quelle dita aperte non è un "indice".`;
      else if (side && side !== want) why = 'Stai indicando dall\'altra parte (destra e sinistra sono le tue, come in uno specchio).';
      else if (f.point.angle > MAX_ANGLE) why = 'Il dito è troppo inclinato: tienilo più orizzontale.';
    }

    if (m === 'zoom1' && feats) {
      const z1 = f.zoom.one;
      const dir = this.test.id === 'zoom_in' ? 'in' : 'out';
      const start = dir === 'in' ? 'closed' : 'open';
      const need = dir === 'in' ? Z.armClosedMs : Z.armOpenMs;
      const stateName = { open: 'aperte', closed: 'unite (pizzico)', mid: 'a metà' }[z1.state] ?? '—';
      rows.push(row(null, 'Distanza pollice–indice', `${fmt(feats.pinchRatio)} → ${stateName} (aperte ≥ ${fmt(Z.open)}, unite ≤ ${fmt(P.start)})`));
      rows.push(row(z1.state === start && z1.heldMs >= need, 'Posizione di partenza tenuta', z1.state === start ? `${sec(z1.heldMs)} / ${sec(need)}` : `fai prima: ${dir === 'in' ? 'dita unite' : 'dita aperte'}`));
      if (z1.stroke) rows.push(row(null, 'Movimento in corso', `${sec(z1.stroke.ms)} / ${sec(Z.strokeMs)}${this.zoomProgress ? ` · ${Math.round(this.zoomProgress.progress * 100)}%` : ''}`));
      if (dir === 'out' && this.minAperture !== null) rows.push(row(this.minAperture <= P.start, 'Distanza minima raggiunta', `${fmt(this.minAperture)} (serve ≤ ${fmt(P.start)})`));
      if (dir === 'out' && feats.pinchRatio <= P.start && !f.pinching && feats.indexReach < P.minReach) {
        why = 'Le dita si toccano, ma l\'indice è troppo piegato verso il palmo: tienilo più disteso (a cerchio).';
      }
      why ||= explain(z1.info, dir);
    }

    if (m === 'zoom2') {
      const z2 = f.zoom?.two;
      const dir = this.test.id === 'zoom_in' ? 'in' : 'out';
      const start = dir === 'in' ? 'closed' : 'open';
      rows[0].ok = (f.handsCount ?? 0) >= 2;
      const stateName = { open: 'lontane', closed: 'unite', mid: 'a metà' }[z2?.state] ?? '—';
      rows.push(row(null, 'Distanza tra le mani', f.zoom?.gap == null ? 'serve vedere 2 mani' : `${fmt(f.zoom.gap, 1)} palmi → ${stateName} (unite ≤ ${fmt(Z.joined, 1)}, lontane ≥ ${fmt(Z.apart, 1)})`));
      if (z2) rows.push(row(z2.state === start && z2.heldMs >= Z.twoArmMs, 'Posizione di partenza tenuta', z2.state === start ? `${sec(z2.heldMs)} / ${sec(Z.twoArmMs)}` : `fai prima: mani ${dir === 'in' ? 'unite' : 'lontane'}`));
      if (z2?.stroke) rows.push(row(null, 'Movimento in corso', `${sec(z2.stroke.ms)} / ${sec(Z.twoStrokeMs)}`));
      if ((f.handsCount ?? 0) < 2) why = 'Vedo una mano sola: mostrale entrambe, ben aperte, e tienile ferme un attimo (la seconda mano viene cercata ogni 0,4 s).';
      else why = explain(z2?.info, dir);
    }

    if (m === 'swipe' && feats) {
      const h = this.history;
      const allowed = h.length ? h.filter((s) => S.poses.includes(s.pose)).length / h.length : 0;
      const dx = h.length > 1 ? h.at(-1).x - h[0].x : 0;
      const dt = h.length > 1 ? (h.at(-1).t - h[0].t) / 1000 : 0;
      this.maxDx = Math.max(this.maxDx ?? 0, Math.abs(dx));
      rows.push(row(allowed >= 0.6, 'Mano aperta durante il movimento', `${Math.round(allowed * 100)}%`));
      rows.push(row(Math.abs(dx) >= S.minDistance, `Spostamento negli ultimi ${sec(S.windowMs)}`, `${fmt(Math.abs(dx))} (serve ≥ ${fmt(S.minDistance)}) · massimo ${fmt(this.maxDx)}`));
      rows.push(row(dt > 0 && Math.abs(dx) / dt >= S.minSpeed, 'Velocità', dt > 0 ? `${fmt(Math.abs(dx) / dt, 1)} (serve ≥ ${fmt(S.minSpeed, 1)})` : '—'));
      if (allowed < 0.6) why = 'Tieni la mano aperta mentre la muovi.';
    }

    if (m === 'pinch' && feats) {
      rows.push(row(null, 'Distanza pollice–indice', `${fmt(feats.pinchRatio)} (pizzico ≤ ${fmt(P.start)})`));
      rows.push(row(f.pinching, 'Pizzico', f.pinching ? 'sì' : 'no'));
      if (feats.pinchRatio <= P.start && !f.pinching && feats.indexReach < P.minReach) why = 'Le dita si toccano ma l\'indice è troppo piegato verso il palmo: tienilo più disteso.';
      const p = this.lastPinch;
      if (p) {
        rows.push(row(p.duration <= P.tapMaxMs, 'Durata dell\'ultimo pizzico', `${sec(p.duration)} (massimo ${sec(P.tapMaxMs)})`));
        rows.push(row(p.moved <= P.tapMaxMove, 'Spostamento durante il pizzico', `${fmt(p.moved)} (massimo ${fmt(P.tapMaxMove)})`));
      }
    }

    if (m === 'hold' && feats) {
      rows.push(row(f.pose === this.test.pose, 'Posa giusta', f.pose === this.test.pose ? 'sì' : `vedo: ${describePose(f.pose).label}`));
      rows.push(row(null, 'Tenuta ferma', `${Math.round((this.holdProgress ?? 0) * 100)}%`));
    }

    this.ref('meters').innerHTML = rows
      .map((r) => `<li data-ok="${r.ok === null ? '' : r.ok}"><span>${r.ok === null ? '•' : r.ok ? '✅' : '❌'} ${r.label}</span><b>${r.value}</b></li>`)
      .join('');
    if (why) this.ref('why').textContent = why;
  },

  async copy() {
    const d = this.diag;
    const head = [
      `Gesto: test "${this.test.name}" · riusciti ${this.ok} · altri gesti ${this.others}`,
      d ? `${d.delegato} · ${d.fps} fps · ${d.msInferenza} ms · mani ${d.mani} · video ${d.video}` : '',
      `browser: ${navigator.userAgent}`,
      'tempo(s) mani posa/grezza apertura dita(P/I/M/A/m) indice zoom1 zoom2',
    ];
    const text = [...head, ...this.trace.slice(-180)].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      this.ctx.toast('📋', 'Registro copiato: incollalo nella chat');
    } catch {
      // No clipboard permission: show the text so it can be selected by hand.
      this.ref('why').textContent = text;
      this.ctx.toast('📋', 'Seleziona il testo qui sotto e copialo');
    }
  },
};
