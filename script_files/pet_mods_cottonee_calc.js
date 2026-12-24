// ==UserScript==
// @name         Pet Mods Cottonee Calc
// @namespace    https://cottonee-calc.vercel.app/
// @version      3.7.5
// @description  Pet Mods Cottonee Calc, Credits to CorruptedUsername for Cottonee Calc, click Load after every turn, scroll down for Pokemon 2, Use Side Panel, its resizable woohoo!
// @match        *://play.pokemonshowdown.com/*
// @match        *://*.psim.us/*
// @match        *://petmodsdh.com/*
// @match        *://*.petmodsdh.com/*
// @match        *://cottonee-calc.vercel.app/*
// @grant        unsafeWindow
// @run-at       document-idle
// ==/UserScript==

(() => {
  'use strict';
// This was made starting from Monster Hunter so all variables are named like that 
  const MH_GEN = '13';
  const CALC_ORIGIN = 'https://cottonee-calc.vercel.app';
  const CALC_MH_URL = `${CALC_ORIGIN}/?gen=${MH_GEN}`;
  const MSG_STAGE = 'MH_CALC_STAGE_V37';
  const MSG_READY = 'MH_CALC_READY_V37';
  const MSG_RESULTS = 'MH_CALC_RESULTS_V37';
  const STORAGE_KEY = 'mh_cottonee_overlay_v37';

  const ALLOWED_ORIGINS = [
    'https://play.pokemonshowdown.com',
    'https://petmodsdh.com',
    'https://cottonee-calc.vercel.app',
  ];

  const isTrustedOrigin = origin =>
    ALLOWED_ORIGINS.includes(origin) ||
    /^https?:\/\/([a-z0-9-]+\.)?(psim\.us|petmodsdh\.com)$/i.test(origin);

  const pageWin = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;

  // =========================================================================
  // CALC FRAME: FOCUS-TYPING SPECIES (P2 -> P1), UNTOUCHED ABILITY/MOVES
  // =========================================================================
  if (location.origin === CALC_ORIGIN) {
    const params = new URLSearchParams(location.search);
    if (params.get('gen') !== MH_GEN) {
      params.set('gen', MH_GEN);
      location.replace(`${location.pathname}?${params.toString()}${location.hash}`);
      return;
    }

    let staged = { me: null, opp: null };
    let loading = false;
    let lastResultsSig = '';

    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const cleanSpecies = s => String(s || '').replace(/\s*\([^)]*\)\s*$/g, '').trim();

    function setNativeValue(el, val) {
      if (!el) return;
      const proto =
        el.tagName === 'SELECT'
          ? pageWin.HTMLSelectElement?.prototype
          : pageWin.HTMLInputElement?.prototype;
      const setter = proto && Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) setter.call(el, String(val));
      else el.value = String(val);
    }

    function fireEnter(el) {
      if (!el) return;
      const opts = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true };
      el.dispatchEvent(new KeyboardEvent('keydown', opts));
      el.dispatchEvent(new KeyboardEvent('keypress', opts));
      el.dispatchEvent(new KeyboardEvent('keyup', opts));
    }

    function focusQuiet(el) {
      if (!el || typeof el.focus !== 'function') return;
      try {
        el.focus({ preventScroll: true });
      } catch {
        el.focus();
      }
    }

    function getActiveSelect2Input() {
      const drops = Array.from(document.querySelectorAll('.select2-drop-active, .select2-drop'));
      for (let i = drops.length - 1; i >= 0; i--) {
        const d = drops[i];
        const r = d.getBoundingClientRect();
        if (r.width > 0 || r.height > 0) {
          const inp = d.querySelector('input.select2-input');
          if (inp) return { drop: d, input: inp };
        }
      }
      const fallback = document.querySelector('input.select2-input');
      return fallback ? { drop: fallback.closest('.select2-drop'), input: fallback } : null;
    }

    function closeSelect2Quiet() {
      const active = getActiveSelect2Input();
      if (active?.input) {
        active.input.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true })
        );
      }
      const $ = pageWin.jQuery || pageWin.$;
      try {
        if ($) $('.select2-container.set-selector, .select2-container').select2('close');
      } catch {}
    }

    async function typeSpeciesWithFocus(panelId, species) {
      const panel = document.getElementById(panelId);
      const clean = cleanSpecies(species);
      if (!panel || !clean) return;

      const hidden = panel.querySelector(
        'input.set-selector.select2-offscreen, input.select2-offscreen.set-selector, input.set-selector'
      );
      const $ = pageWin.jQuery || pageWin.$;

      let opened = false;
      if ($ && hidden) {
        try {
          $(hidden).select2('open');
          opened = Boolean(getActiveSelect2Input()?.input);
        } catch {}
      }

      if (!opened) {
        const opener = panel.querySelector(
          '.select2-container.set-selector .select2-choice, .select2-container.set-selector .select2-default'
        );
        if (!opener) return;
        opener.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
        opener.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
        await sleep(70);
      }

      const active = getActiveSelect2Input();
      const inputEl = active?.input;
      if (!inputEl) {
        closeSelect2Quiet();
        return;
      }

      focusQuiet(inputEl);
      setNativeValue(inputEl, clean);
      inputEl.dispatchEvent(new Event('input', { bubbles: true }));
      inputEl.dispatchEvent(new KeyboardEvent('keyup', { key: clean.slice(-1), bubbles: true }));
      await sleep(110);
      fireEnter(inputEl);
      await sleep(75);

      const post = getActiveSelect2Input();
      const targetNorm = norm(clean);
      const rows = Array.from(post?.drop?.querySelectorAll('.select2-results .select2-result-selectable') || []);
      const row = rows.find(r => norm(r.textContent).startsWith(targetNorm)) || rows[0];
      if (row) {
        row.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
        row.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
        row.click();
        await sleep(50);
      }
      closeSelect2Quiet();
    }

    function syncContainerLabel(el, text) {
      if (!el || !text) return;
      const container = el.nextElementSibling?.classList?.contains('select2-container')
        ? el.nextElementSibling
        : el.parentElement?.querySelector('.select2-container');
      const label = container?.querySelector('.select2-chosen, .select2-selection__rendered');
      if (label) {
        label.textContent = text;
        label.title = text;
      }
      const $ = pageWin.jQuery || pageWin.$;
      if ($) {
        try {
          const $el = $(el);
          if ($el.data('select2')) $el.select2('val', text, false);
        } catch {}
      }
    }

    function setAbilityInPlace(panelId, ability) {
      const panel = document.getElementById(panelId);
      const sel = panel?.querySelector('select.ability');
      if (!sel || !ability) return;
      const target = norm(ability);
      const hit = Array.from(sel.options || []).find(
        o => norm(o.text) === target || norm(o.value) === target || norm(o.text).startsWith(target)
      );
      if (!hit) return;
      setNativeValue(sel, hit.value);
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    }

    function setMovesInPlace(panelId, moves) {
      const panel = document.getElementById(panelId);
      if (!panel || !Array.isArray(moves)) return;
      moves.forEach((mv, idx) => {
        if (!mv) return;
        const slot = panel.querySelector(`.move${idx + 1}`);
        const sel = slot?.querySelector('select.move-selector, select');
        if (sel) {
          const target = norm(mv);
          const hit = Array.from(sel.options || []).find(
            o => norm(o.text) === target || norm(o.value) === target || norm(o.text).startsWith(target)
          );
          if (hit) {
            setNativeValue(sel, hit.value);
            sel.dispatchEvent(new Event('change', { bubbles: true }));
            syncContainerLabel(sel, hit.text || mv);
            return;
          }
        }
        const inp = slot?.querySelector('input.move-selector, input[type="text"]');
        if (inp) {
          setNativeValue(inp, mv);
          inp.dispatchEvent(new Event('change', { bubbles: true }));
          syncContainerLabel(inp, mv);
        }
      });
    }

     function scrapeCalcResults() {
      const txt = id => (document.getElementById(id)?.textContent || '').trim();
      const readGroup = (headerId, prefix) => {
        const title = txt(headerId);
        const moves = [];
        for (let i = 1; i <= 4; i++) {
          const labelEl = document.querySelector(`label[for="${prefix}${i}"]`);
          const radio = document.getElementById(`${prefix}${i}`);
          const name = (labelEl?.textContent || '').trim();
           const sideChar = prefix.endsWith('L') ? 'L' : 'R';
          const resEl =
            document.getElementById(`${prefix}${i}-result`) ||
            document.getElementById(`resultDamage${sideChar}${i}`) ||
            document.querySelector(`[for="${prefix}${i}"] ~ .result-move-result, [for="${prefix}${i}"] ~ [id*="result"], [for="${prefix}${i}"] ~ [id*="Damage"]`) ||
            labelEl?.parentElement?.querySelector('[id*="result"], [id*="Result"], [id*="damage"], [id*="Damage"]') ||
            null;
          const rawDmg = (resEl?.textContent || '').trim();
          const dmgMatch = rawDmg.match(/\d+(?:\.\d+)?\s*-\s*\d+(?:\.\d+)?%/);
          const dmg = dmgMatch ? dmgMatch[0].replace(/\s+/g, ' ') : (rawDmg || '0 - 0%');

          if (name || dmg) {
            moves.push({
              name: name || '(No Move)',
              dmg: dmg || '0 - 0%',
              selected: Boolean(radio?.checked),
            });
          }
        }
        return { title, moves };
      };

      const mainResult = txt('mainResult');
      const damageValues = txt('damageValues');
      const left = readGroup('resultHeaderL', 'resultMoveL');
      const right = readGroup('resultHeaderR', 'resultMoveR');

      if (!mainResult && !damageValues && !left.moves.length && !right.moves.length) return null;
      return { mainResult, damageValues, left, right };
    }

    function pushResultsToHost(force = false) {
      const host = pageWin.opener || pageWin.parent;
      if (!host || host === pageWin) return;
      const results = scrapeCalcResults();
      if (!results) return;
      const sig = JSON.stringify(results);
      if (!force && sig === lastResultsSig) return;
      lastResultsSig = sig;
      try {
        host.postMessage({ type: MSG_RESULTS, results }, '*');
      } catch {}
    }

    function captureScrolls() {
      const items = [];
      document.querySelectorAll('*').forEach(el => {
        if (el.scrollTop || el.scrollLeft) {
          items.push({ el, top: el.scrollTop, left: el.scrollLeft });
        }
      });
      return {
        winX: window.scrollX,
        winY: window.scrollY,
        docTop: document.documentElement.scrollTop,
        docLeft: document.documentElement.scrollLeft,
        bodyTop: document.body.scrollTop,
        bodyLeft: document.body.scrollLeft,
        items,
      };
    }

    function restoreScrolls(snap) {
      if (!snap) return;
      for (const it of snap.items) {
        it.el.scrollTop = it.top;
        it.el.scrollLeft = it.left;
      }
      document.documentElement.scrollTop = snap.docTop;
      document.documentElement.scrollLeft = snap.docLeft;
      document.body.scrollTop = snap.bodyTop;
      document.body.scrollLeft = snap.bodyLeft;
      try {
        window.scrollTo({ left: snap.winX, top: snap.winY, behavior: 'instant' });
      } catch {
        window.scrollTo(snap.winX, snap.winY);
      }
    }

       const MH_STAT_KEYS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
    const MH_NATURES = [
      ['Serious', null, null],
      ['Lonely', 'atk', 'def'], ['Brave', 'atk', 'spe'], ['Adamant', 'atk', 'spa'], ['Naughty', 'atk', 'spd'],
      ['Bold', 'def', 'atk'], ['Relaxed', 'def', 'spe'], ['Impish', 'def', 'spa'], ['Lax', 'def', 'spd'],
      ['Timid', 'spe', 'atk'], ['Hasty', 'spe', 'def'], ['Jolly', 'spe', 'spa'], ['Naive', 'spe', 'spd'],
      ['Modest', 'spa', 'atk'], ['Mild', 'spa', 'def'], ['Quiet', 'spa', 'spe'], ['Rash', 'spa', 'spd'],
      ['Calm', 'spd', 'atk'], ['Gentle', 'spd', 'def'], ['Sassy', 'spd', 'spe'], ['Careful', 'spd', 'spa'],
    ];

    function calcMhStat(stat, base, iv, ev, level, mult = 1.0) {
      if (stat === 'hp') {
        if (base === 1) return 1;
        return Math.floor(((2 * base + iv + Math.floor(ev / 4)) * level) / 100) + level + 10;
      }
      const core = Math.floor(((2 * base + iv + Math.floor(ev / 4)) * level) / 100) + 5;
      return Math.floor(core * mult);
    }

       function solveMhStat(stat, base, target, level, maxEv = 252) {
      const evStep = 4;
      const tryIvEv = (iv, mults) => {
        let best = null;
        for (const mult of mults) {
          for (let ev = 0; ev <= maxEv; ev += evStep) {
            const val = calcMhStat(stat, base, iv, ev, level, stat === 'hp' ? 1.0 : mult);
            const diff = Math.abs(val - target);
            if (diff === 0) return { ev, iv, mult: stat === 'hp' ? 1.0 : mult, val, diff: 0, exact: true };
            if (!best || diff < best.diff || (diff === best.diff && ev < best.ev)) {
              best = { ev, iv, mult: stat === 'hp' ? 1.0 : mult, val, diff, exact: false };
            }
          }
        }
        return best;
      };

      if (stat === 'hp') return tryIvEv(31, [1.0]);

      const c31 = tryIvEv(31, [1.0, 1.1, 0.9]);
      if (c31.exact) return c31;

      const c0 = tryIvEv(0, [1.0, 0.9, 1.1]);
      if (c0.exact) return c0;

      for (const mult of [1.0, 0.9, 1.1]) {
        for (let iv = 30; iv >= 1; iv--) {
          const val = calcMhStat(stat, base, iv, 0, level, mult);
          if (val === target) return { ev: 0, iv, mult, val, diff: 0, exact: true };
        }
      }
      return c31.diff <= c0.diff ? c31 : c0;
    }


    function pickNatureFromMults(solved) {
      const plus = MH_STAT_KEYS.filter(k => k !== 'hp' && solved[k]?.mult === 1.1);
      const minus = MH_STAT_KEYS.filter(k => k !== 'hp' && solved[k]?.mult === 0.9);
      if (plus.length === 1 && minus.length === 1) {
        const hit = MH_NATURES.find(n => n[1] === plus[0] && n[2] === minus[0]);
        if (hit) return hit[0];
      }
      return 'Serious';
    }
      function commitStatInput(el, value) {
      if (!el) return;
      setNativeValue(el, value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      const $ = pageWin.jQuery || pageWin.$;
      try {
        if ($) $(el).trigger('change');
      } catch {}
    }

        function renderRawStatEndTag(row, fetchedVal) {
      if (!row) return;
      if (row.style.display === 'flex') row.style.display = '';
      row.style.alignItems = '';

      let tag = row.querySelector('.mh-raw-end');
      if (fetchedVal == null) {
        if (tag) tag.remove();
        return;
      }

      const panel = row.closest('#p1, #p2, .stat-table, table') || row.parentElement;
      if (panel) panel.style.paddingRight = panel.style.paddingRight || '64px';

      if (getComputedStyle(row).position === 'static') {
        row.style.position = 'relative';
      }

      if (!tag) {
        tag = document.createElement('span');
        tag.className = 'mh-raw-end';
        Object.assign(tag.style, {
          position: 'absolute',
          left: 'calc(100% + 8px)',
          top: '50%',
          transform: 'translateY(-50%)',
          display: 'inline-block',
          padding: '1px 5px',
          borderRadius: '3px',
          fontSize: '10px',
          lineHeight: '1.2',
          fontWeight: '600',
          fontVariantNumeric: 'tabular-nums',
          background: 'rgba(59,130,246,0.18)',
          border: '1px solid rgba(96,165,250,0.45)',
          color: '#bfdbfe',
          whiteSpace: 'nowrap',
          pointerEvents: 'none',
        });
        row.appendChild(tag);
      }
      tag.textContent = `raw ${fetchedVal}`;
      tag.title = `Fetched battle stat: ${fetchedVal}`;
    }



     const STAT_ROW_SEL = {
      hp: '.hp',
      atk: '.at, .atk',
      def: '.df, .def',
      spa: '.sa, .spa',
      spd: '.sd, .spd',
      spe: '.sp, .spe',
    };

    function readPanelStatInputs(panelId, fetchedRaw = {}) {
      const panel = document.getElementById(panelId);
      if (!panel) return null;
      const out = {};
      for (const k of MH_STAT_KEYS) {
        const row = panel.querySelector(STAT_ROW_SEL[k] || `.${k}`);
        const base = Number(row?.querySelector('.base')?.value);
        const rawText = row?.querySelector('.total')?.textContent?.trim();
        const calcTotal = Number(rawText);
        const fetched = Number(fetchedRaw?.[k]);
        const targetRaw = Number.isFinite(fetched) && fetched > 0
          ? fetched
          : Number.isFinite(calcTotal) && calcTotal > 0
            ? calcTotal
            : null;
        out[k] = {
          row,
          base: Number.isFinite(base) && base > 0 ? base : null,
          raw: targetRaw,
          fetched: Number.isFinite(fetched) && fetched > 0 ? fetched : null,
          ivEl: row?.querySelector('.ivs'),
          evEl: row?.querySelector('.evs'),
        };
      }
      return out;
    }


    function markStatHighlight(row, exact, diffText) {
      if (!row) return;
      let badge = row.querySelector('.mh-stat-warn');
      if (exact) {
        row.style.outline = '';
        if (badge) badge.remove();
        return;
      }
      row.style.outline = '1px solid #f97316';
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'mh-stat-warn';
        Object.assign(badge.style, {
          marginLeft: '4px',
          padding: '0 4px',
          borderRadius: '3px',
          fontSize: '10px',
          background: 'rgba(249,115,22,0.22)',
          border: '1px solid #f97316',
          color: '#fed7aa',
        });
        row.appendChild(badge);
      }
      badge.textContent = diffText || '!';
    }

    function applySolvedEvsForP1(mon) {
      try {
        const p1 = document.getElementById('p1');
        const fetchedRaw = {
          ...(mon?.rawStats || {}),
          ...(mon?.maxHp ? { hp: mon.maxHp } : {}),
        };
        const info = readPanelStatInputs('p1', fetchedRaw);
        if (!p1 || !info) return;

        const level = Math.max(1, Math.min(100, Number(mon?.level || p1.querySelector('.level')?.value || 100)));
        const hasAnyNonZeroBase = MH_STAT_KEYS.some(k => Boolean(info[k].base));

        for (const k of MH_STAT_KEYS) {
          renderRawStatEndTag(info[k].row, info[k].fetched);
        }

        if (!hasAnyNonZeroBase) {
          for (const k of MH_STAT_KEYS) {
            if (info[k].raw) markStatHighlight(info[k].row, false, 'stub');
          }
          return;
        }

              const solved = {};
        for (const k of MH_STAT_KEYS) {
          const { base, raw, row } = info[k];
          if (!base || !raw) {
            if (k === 'hp') markStatHighlight(row, false, 'no HP');
            continue;
          }
          solved[k] = solveMhStat(k, base, raw, level, 252);
        }

        const natureSel = p1.querySelector('select.nature');
        if (natureSel) {
          const natureName = pickNatureFromMults(solved);
          const hit = Array.from(natureSel.options || []).find(o => norm(o.value || o.text) === norm(natureName));
          if (hit) commitStatInput(natureSel, hit.value);
        }

        for (const k of MH_STAT_KEYS) {
          const res = solved[k];
          const { ivEl, evEl, row, raw } = info[k];
          if (!res) continue;
          commitStatInput(ivEl, res.iv);
          commitStatInput(evEl, res.ev);
          const delta = res.val - raw;
          markStatHighlight(row, res.exact, delta ? `${delta > 0 ? '+' : ''}${delta}` : '!');
        }
        setTimeout(() => pushResultsToHost(true), 140);

      } catch (err) {
        console.warn('[MH Calc] P1 EV solve skipped safely:', err);
      }
    }

    function setLoadStatus(text) {
      const el = document.getElementById('mh-load-note');
      if (el) el.textContent = text;
    }

    async function applyMon(panelId, mon) {
      if (!mon) return;
      if (mon.species) {
        await typeSpeciesWithFocus(panelId, mon.species);
        await sleep(80);
      }
      if (mon.ability) setAbilityInPlace(panelId, mon.ability);
      if (mon.moves) setMovesInPlace(panelId, mon.moves);
      if (panelId === 'p1') {
        await sleep(60);
        applySolvedEvsForP1(mon);
      }
    }


    async function loadBothP2ThenP1(btn) {
      if (loading) return;
      loading = true;
      if (btn) btn.disabled = true;

      const prevHtmlOv = document.documentElement.style.overflow;
      const prevBodyOv = document.body.style.overflow;
      const scrollSnap = captureScrolls();

      document.documentElement.style.overflow = 'hidden';
      document.body.style.overflow = 'hidden';

      try {
        if (staged.opp) {
          if (btn) btn.textContent = 'Loading P2...';
          setLoadStatus('Setting P2');
          await applyMon('p2', staged.opp);
          restoreScrolls(scrollSnap);
          await sleep(100);
        }
        if (staged.me) {
          if (btn) btn.textContent = 'Loading P1...';
          setLoadStatus('Setting P1');
          await applyMon('p1', staged.me);
          restoreScrolls(scrollSnap);
        }
        setLoadStatus('Ready');
      } finally {
        closeSelect2Quiet();
        document.documentElement.style.overflow = prevHtmlOv;
        document.body.style.overflow = prevBodyOv;
        restoreScrolls(scrollSnap);
        requestAnimationFrame(() => restoreScrolls(scrollSnap));
        loading = false;
        if (btn) {
          btn.disabled = !(staged.me || staged.opp);
          btn.textContent = 'Load';
        }
        setTimeout(() => pushResultsToHost(true), 120);
      }
    }

      const MH_STAT_LABELS = {
        hp: 'HP',
        atk: 'Atk',
        def: 'Def',
        spa: 'SpA',
        spd: 'SpD',
        spe: 'Spe',
      };

      function formatNatureOption([name, plus, minus]) {
        if (!plus || !minus) return name;
        return `${name} (+${MH_STAT_LABELS[plus]}, -${MH_STAT_LABELS[minus]})`;
      }

      function applyEvsToPanel(panelId, evMap) {
        const panel = document.getElementById(panelId);
        if (!panel || !evMap) return;
        for (const k of MH_STAT_KEYS) {
          if (evMap[k] == null || evMap[k] === '') continue;
          const clamped = Math.max(0, Math.min(252, Number(evMap[k]) || 0));
          const evEl = panel.querySelector(STAT_ROW_SEL[k] || `.${k}`)?.querySelector('.evs');
          if (evEl) commitStatInput(evEl, clamped);
        }
      }

      function applyNatureToPanel(panelId, natureName) {
        const panel = document.getElementById(panelId);
        const natSel = panel?.querySelector('select.nature');
        if (!natSel || !natureName) return;
        const hit = Array.from(natSel.options || []).find(
          o => norm(o.value || o.text) === norm(natureName)
        );
        if (hit) commitStatInput(natSel, hit.value);
      }

    function ensureStackPkmn2BelowPkmn1() {
      const p1 = document.getElementById('p1');
      const p2 = document.getElementById('p2');
      if (!p1 || !p2) return;

      if (!document.getElementById('mh-stack-pkmn-style')) {
        const style = document.createElement('style');
        style.id = 'mh-stack-pkmn-style';
        style.textContent = `
          #p1, #p2 { float: none !important; width: auto !important; max-width: 100% !important; display: block !important; margin-bottom: 14px !important; }
          #p1 > br, #p2 > br { display: none; }
          #p1 + br ~ br { display: none; }
          .panel-group, .poke-import, .poke-info { clear: both !important; min-height: 0 !important; height: auto !important; }
        `;
        document.head.appendChild(style);
      }

      const parent = p1.parentElement;
      if (parent && p2.parentElement === parent && p1.nextElementSibling !== p2) {
        p1.insertAdjacentElement('afterend', p2);
      }
    }

    function renderLoadButton() {
      const p1 = document.getElementById('p1');
      if (!p1) return;

      ensureStackPkmn2BelowPkmn1();

      let wrap = document.getElementById('mh-load-wrap');
      if (!wrap) {
        wrap = document.createElement('div');
        wrap.id = 'mh-load-wrap';
        Object.assign(wrap.style, {
          display: 'inline-flex',
          alignItems: 'center',
          gap: '8px',
          margin: '4px 0 8px 0',
          verticalAlign: 'middle',
        });

        const btn = document.createElement('button');
        btn.id = 'mh-load-btn';
        btn.type = 'button';
        btn.textContent = 'Load';
        btn.className = 'btn';
        Object.assign(btn.style, {
          padding: '4px 12px',
          fontSize: '12px',
          fontWeight: '600',
          borderRadius: '4px',
          border: '1px solid rgba(255,255,255,0.28)',
          background: '#1f2937',
          color: '#f9fafb',
          cursor: 'pointer',
          transition: 'opacity 0.15s ease, background 0.15s ease',
        });
        btn.onclick = () => loadBothP2ThenP1(btn);

        const note = document.createElement('span');
        note.id = 'mh-load-note';
        note.textContent = 'Idle';
        Object.assign(note.style, {
          fontSize: '11px',
          color: '#9ca3af',
        });

        wrap.appendChild(btn);
        wrap.appendChild(note);

        const setSelector = p1.querySelector('.set-selector');
        if (setSelector && setSelector.parentElement === p1) {
          setSelector.insertAdjacentElement('afterend', wrap);
        } else {
          p1.prepend(wrap);
        }
      }

      const btn = document.getElementById('mh-load-btn');
      const hasData = Boolean(staged.me || staged.opp);
      if (btn && !loading) {
        btn.disabled = !hasData;
        btn.style.opacity = hasData ? '1' : '0.55';
      }
      if (!loading) setLoadStatus(hasData ? 'Staged' : 'Waiting');
    }


    window.addEventListener('message', event => {
      if (!event.data || !isTrustedOrigin(event.origin)) return;
      if (event.data.type === MSG_STAGE && event.data.snap) {
        staged = event.data.snap;
        renderLoadButton();
      }
    });

    const hashMatch = location.hash.match(/mhStage=([^&]+)/);
    if (hashMatch) {
      try {
        staged = JSON.parse(decodeURIComponent(hashMatch[1]));
      } catch {}
    }

    function tightenCalcResultHeaders() {
      for (const id of ['resultHeaderL', 'resultHeaderR']) {
        const el = document.getElementById(id);
        if (!el) continue;
        const cleaned = (el.textContent || '').replace(/\s*\([^)]*\)\s*/g, '').trim();
        if (cleaned && el.textContent !== cleaned) el.textContent = cleaned;
      }

      if (!document.getElementById('mh-results-gap-style')) {
        const style = document.createElement('style');
        style.id = 'mh-results-gap-style';
        style.textContent = `
          .move-result-group {
            display: flex !important;
            justify-content: flex-start !important;
            align-items: flex-start !important;
            gap: 50px !important;
            min-width: 0 !important;
            width: fit-content !important;
            flex-wrap: nowrap !important;
          }
          .move-result-subgroup {
            float: none !important;
            flex: 0 0 auto !important;
            width: auto !important;
            margin: 0 !important;
          }
        `;
        document.head.appendChild(style);
      }
    }


     function applyCompactCalcLayout() {
      document.getElementById('mh-p2-scroll-note')?.remove();

      if (!document.getElementById('mh-compact-calc-style')) {
        const style = document.createElement('style');
        style.id = 'mh-compact-calc-style';
        style.textContent = `
          html, body {
            overflow-x: auto !important;
            box-sizing: border-box !important;
          }
          .wrapper, .main, .calc-container, fieldset, .field-group {
            min-width: 0 !important;
            box-sizing: border-box !important;
          }
          #mainResult, #damageValues, .result-summary, .move-result-group + div {
            max-width: 100% !important;
            min-width: 0 !important;
            white-space: normal !important;
            overflow-wrap: anywhere !important;
            word-break: break-word !important;
            display: -webkit-box !important;
            -webkit-line-clamp: 2 !important;
            -webkit-box-orient: vertical !important;
            overflow: hidden !important;
          }
        `;
        document.head.appendChild(style);
      }
    }


    renderLoadButton();
    tightenCalcResultHeaders();
    applyCompactCalcLayout();

    const resultRoot = document.querySelector('.move-result-group') || document.body;


    const mo = new MutationObserver(() => {
      tightenCalcResultHeaders();
      applyCompactCalcLayout();
      pushResultsToHost(false);
    });

    mo.observe(resultRoot, { childList: true, subtree: true, characterData: true });
    document.addEventListener('click', () => setTimeout(() => pushResultsToHost(false), 60));
    document.addEventListener('change', () => setTimeout(() => pushResultsToHost(false), 80));
    setInterval(() => pushResultsToHost(false), 600);

    const host = pageWin.opener || pageWin.parent;
    if (host && host !== pageWin) {
      try {
        host.postMessage({ type: MSG_READY, gen: MH_GEN }, '*');
      } catch {}
    }
    setTimeout(() => pushResultsToHost(true), 400);

    return;
  }

  // =========================================================================
  // HOST FRAME: STAGE FETCHED BATTLE VALUES + INLINE BATTLE RESULTS STRIP
  // =========================================================================
  const pref = (() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    } catch {
      return {};
    }
  })();

  let mode = pref.mode || 'bottom';
  let sideWidthVw = Math.min(75, Math.max(20, Number(pref.sideWidthVw) || 42));
  let collapsed = false;
  let calcFrame = null;
  let popupRef = null;
  let lastSig = '';
  let lastResults = null;
  let showRolls = false;

  const savePref = patch => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ mode, sideWidthVw, ...patch }));
    } catch {}
  };

  const titleize = s =>
    String(s || '')
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/[-_]+/g, ' ')
      .replace(/\b\w/g, c => c.toUpperCase())
      .trim();

  const dexName = (bucket, id) => {
    if (!id) return '';
    try {
      return pageWin.Dex?.[bucket]?.get(id)?.name || titleize(id);
    } catch {
      return titleize(id);
    }
  };

  const esc = s =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  function renderInlineResults(results) {
    const controls = document.querySelector('.ps-room.ps-room-opaque .battle-controls');
    const oldStrip = document.getElementById('mh-inline-results');
    if (!controls) {
      if (oldStrip) oldStrip.remove();
      return;
    }

    if (!results) return;

    let strip = oldStrip;
    if (!strip || strip.parentElement !== controls) {
      if (strip) strip.remove();
      strip = document.createElement('div');
      strip.id = 'mh-inline-results';
      Object.assign(strip.style, {
        marginTop: '4px',
        padding: '6px 8px',
        background: '#11141c',
        border: '1px solid rgba(255,255,255,0.16)',
        borderRadius: '6px',
        color: '#f3f4f6',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '11px',
        lineHeight: '1.25',
        boxSizing: 'border-box',
        overflowY: 'auto',
        maxHeight: '140px',
      });
      controls.appendChild(strip);
      controls.style.paddingBottom = '4px';
    }

    const pctOnly = s => {
      const str = String(s || '');
      const matches = [...str.matchAll(/\d+(?:\.\d+)?\s*-\s*\d+(?:\.\d+)?%/g)];
      if (matches.length) return matches[matches.length - 1][0].replace(/\s+/g, ' ');
      const single = str.match(/\d+(?:\.\d+)?%/);
      return single ? single[0] : (str.trim() || '0 - 0%');
    };

    const colHtml = group => {
      const rows = (group?.moves || [])
        .map(m => `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:2px 6px;border:1px solid rgba(255,255,255,0.12);border-radius:4px;background:#1c212b;color:#e5e7eb;">
            <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(m.name)}</span>
            <span style="font-variant-numeric:tabular-nums;white-space:nowrap;">${esc(pctOnly(m.dmg))}</span>
          </div>
        `)
        .join('');
      return `
        <div style="min-width:0;display:flex;flex-direction:column;gap:3px;">
          <div style="font-size:10px;font-weight:600;color:#9ca3af;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(group?.title || '')}</div>
          ${rows}
        </div>
      `;
    };

    strip.innerHTML = `
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
        ${colHtml(results.left)}
        ${colHtml(results.right)}
      </div>
      <div style="margin-top:5px;padding-top:4px;border-top:1px solid rgba(255,255,255,0.1);font-weight:600;color:#f9fafb;font-variant-numeric:tabular-nums;">${esc(results.mainResult || '')}</div>
      <div style="margin-top:3px;color:#9ca3af;font-size:10px;font-variant-numeric:tabular-nums;">${esc(results.damageValues || '')}</div>
    `;





    const toggleBtn = document.getElementById('mh-toggle-rolls');
    if (toggleBtn) {
      toggleBtn.onclick = () => {
        showRolls = !showRolls;
        renderInlineResults(lastResults);
      };
    }
  }

  function readBattle() {
    const room = pageWin.app?.curRoom;
    const battle = room?.battle;
    if (!battle) return null;

    const req = battle.mySide?.request || room.request;
    const myMon = req?.side?.pokemon?.find(p => p.active) || req?.side?.pokemon?.[0];
    const myActive = battle.nearSide?.active?.[0];
    const oppActive = battle.farSide?.active?.[0];

    const meDetails = myMon?.details || myActive?.details || '';
    const meLvlMatch = meDetails.match(/\bL(\d{1,3})\b/i);
    const condParts = String(myMon?.condition || '').split('/');
    const parsedMaxHp = Number((condParts[1] || '').split(/\s+/)[0]) || null;
    const rawStats = myMon?.stats
      ? {
          hp: parsedMaxHp,
          atk: Number(myMon.stats.atk) || null,
          def: Number(myMon.stats.def) || null,
          spa: Number(myMon.stats.spa) || null,
          spd: Number(myMon.stats.spd) || null,
          spe: Number(myMon.stats.spe) || null,
        }
      : parsedMaxHp
        ? { hp: parsedMaxHp }
        : null;

    const rawAll = myMon?.stats
      ? {
          hp: parsedMaxHp,
          atk: Number(myMon.stats.atk) || null,
          def: Number(myMon.stats.def) || null,
          spa: Number(myMon.stats.spa) || null,
          spd: Number(myMon.stats.spd) || null,
          spe: Number(myMon.stats.spe) || null,
        }
      : rawStats;

    const me = myMon || myActive
      ? {
          species: dexName('species', meDetails.split(',')[0].trim()),
          level: Number(myActive?.level || (meLvlMatch && meLvlMatch[1]) || 100),
          ability: dexName('abilities', myMon?.ability || myMon?.baseAbility || myActive?.ability),
          moves: (myMon?.moves || []).map(m => dexName('moves', m)),
          rawStats: rawAll,
          maxHp: parsedMaxHp,
        }
      : null;




    const opp = oppActive
      ? {
          species: dexName('species', oppActive.speciesForme || oppActive.name || ''),
          ability: dexName('abilities', oppActive.ability),
          moves: (oppActive.moveTrack || []).map(m => dexName('moves', Array.isArray(m) ? m[0] : m)),
        }
      : null;

    return { me, opp };
  }

  function buildUrl(snap) {
    if (!snap) return CALC_MH_URL;
    try {
      return `${CALC_MH_URL}#mhStage=${encodeURIComponent(JSON.stringify(snap))}`;
    } catch {
      return CALC_MH_URL;
    }
  }

  function targets() {
    const out = [];
    if (calcFrame?.contentWindow) out.push(calcFrame.contentWindow);
    if (popupRef && !popupRef.closed) out.push(popupRef);
    return out;
  }

  function setStatus(text) {
    const el = document.getElementById('mh-stage-status');
    if (el) el.textContent = text;
  }

  function stageSnapshot(force = false) {
    const list = targets();
    if (!list.length) return;
    const snap = readBattle();
    if (!snap) {
      setStatus('No battle');
      return;
    }
    const sig = JSON.stringify(snap);
    if (!force && sig === lastSig) return;
    lastSig = sig;

    for (const win of list) {
      try {
        win.postMessage({ type: MSG_STAGE, snap }, CALC_ORIGIN);
        setStatus('Staged');
      } catch {
        setStatus('Err');
      }
    }
  }

  window.addEventListener('message', event => {
    if (!event.data) return;
    const fromCalc = event.origin === CALC_ORIGIN || isTrustedOrigin(event.origin);
    if (!fromCalc) return;
    if (event.data.type === MSG_READY) stageSnapshot(true);
    if (event.data.type === MSG_RESULTS && event.data.results) {
      lastResults = event.data.results;
      renderInlineResults(lastResults);
    }
  });


  function clearInsets() {
    document.body.style.paddingBottom = '';
    document.body.style.paddingRight = '';
  }

  function findChatroomBox() {
    const el =
      document.querySelector('.ps-room-opaque .roomlist') ||
      document.querySelector('.ps-room.ps-room-light') ||
      document.querySelector('.roomlist') ||
      document.querySelector('.ps-room-right');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return r.width >= 180 && r.height >= 200 ? r : null;
  }

  function layoutOverlay(box, iframe, hideBtn) {
    if (!box) return;
    clearInsets();
    Object.assign(box.style, {
      top: '',
      left: '',
      right: '',
      bottom: '',
      width: '',
      height: '',
      border: '1px solid rgba(255,255,255,0.22)',
      borderRadius: '6px',
    });
    if (collapsed && (mode === 'side' || mode === 'chatroom')) {
      box.style.top = '44px';
      box.style.right = '8px';
      box.style.width = '280px';
      box.style.height = '38px';
    } else if (mode === 'side' || mode === 'chatroom') {
      const slot = mode === 'chatroom' ? findChatroomBox() : null;
      box.style.top = slot ? `${Math.max(0, Math.round(slot.top))}px` : mode === 'chatroom' ? '40px' : '0';
      box.style.right = slot ? `${Math.max(0, Math.round(window.innerWidth - slot.right))}px` : '0';
      box.style.bottom = slot ? '' : '0';
      box.style.width = slot ? `${Math.round(slot.width)}px` : `${sideWidthVw}vw`;
      if (slot) box.style.height = `${Math.round(slot.height)}px`;
      if (mode === 'side') document.body.style.paddingRight = `${sideWidthVw + 1}vw`;
    } else {
      box.style.left = '0';
      box.style.right = '0';
      box.style.bottom = '0';
      box.style.height = collapsed ? '38px' : '44vh';
      if (!collapsed) document.body.style.paddingBottom = '45vh';
    }

    iframe.style.display = collapsed ? 'none' : 'block';
    hideBtn.textContent = collapsed ? 'Show' : 'Hide';
    hideBtn.style.flexShrink = '0';

  }

  function toggleOverlay() {
    const existing = document.getElementById('mh-cottonee-overlay');
    if (existing) {
      document.getElementById('mh-side-resizer')?.remove();
      existing.remove();
      calcFrame = null;
      clearInsets();
      return;
    }

    collapsed = false;
    lastSig = '';

    const box = document.createElement('div');
    box.id = 'mh-cottonee-overlay';
    Object.assign(box.style, {
      position: 'fixed',
      zIndex: '999999',
      display: 'flex',
      flexDirection: 'column',
      background: '#0b0d12',
      color: '#f3f4f6',
      fontFamily: 'system-ui, -apple-system, sans-serif',
      boxShadow: '0 8px 28px rgba(0,0,0,0.55)',
    });

    const bar = document.createElement('div');
    Object.assign(bar.style, {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '6px 12px',
      borderBottom: '1px solid rgba(255,255,255,0.12)',
      background: '#11141c',
      gap: '8px',
    });
    bar.innerHTML = `
      <div style="display:flex;align-items:center;gap:8px;font-size:12px;">
        <strong style="letter-spacing:0.01em;">Pet Mods Cottonee Calc</strong>
        <span style="padding:1px 6px;border-radius:999px;background:rgba(255,255,255,0.08);color:#cbd5e1;font-size:10px;">gen=13</span>
        <span id="mh-stage-status" style="color:#9ca3af;font-size:11px;">Idle</span>
      </div>
      <div style="display:flex;align-items:center;gap:6px;">
        <select id="mh-mode" style="background:#181c26;color:#f3f4f6;border:1px solid rgba(255,255,255,0.18);border-radius:4px;font-size:11px;height:24px;padding:0 6px;">
          <option value="bottom"${mode === 'bottom' ? ' selected' : ''}>Bottom</option>
          <option value="side"${mode === 'side' ? ' selected' : ''}>Side Panel</option>
          <option value="chatroom"${mode === 'chatroom' ? ' selected' : ''}>Chatroom</option>
        </select>
        <button id="mh-pop" style="background:#181c26;color:#f3f4f6;border:1px solid rgba(255,255,255,0.18);border-radius:4px;font-size:11px;height:24px;padding:0 8px;cursor:pointer;">Popup</button>
        <button id="mh-stage-btn" style="background:#000;color:#fff;border:1px solid rgba(255,255,255,0.28);border-radius:4px;font-size:11px;font-weight:600;height:24px;padding:0 10px;cursor:pointer;">Fetch</button>
        <button id="mh-hide" style="background:#181c26;color:#f3f4f6;border:1px solid rgba(255,255,255,0.18);border-radius:4px;font-size:11px;height:24px;padding:0 8px;cursor:pointer;">Hide</button>
        <button id="mh-close" style="background:#181c26;color:#f3f4f6;border:1px solid rgba(255,255,255,0.18);border-radius:4px;font-size:11px;height:24px;padding:0 8px;cursor:pointer;">✕</button>
      </div>
    `;

    const iframe = document.createElement('iframe');
    iframe.src = buildUrl(readBattle());
    Object.assign(iframe.style, { width: '100%', flex: '1', border: 'none', background: '#000' });

    const resizer = document.createElement('div');
    resizer.id = 'mh-side-resizer';
    Object.assign(resizer.style, {
      position: 'fixed',
      top: '0',
      bottom: '0',
      width: '6px',
      cursor: 'ew-resize',
      zIndex: '1000000',
      display: 'none',
      background: 'transparent',
    });

    const syncResizer = () => {
      const active = mode === 'side' && !collapsed && document.body.contains(box);
      resizer.style.display = active ? 'block' : 'none';
      if (active) resizer.style.right = `calc(${sideWidthVw}vw - 3px)`;
    };

    let dragging = false;
    resizer.onmousedown = e => {
      e.preventDefault();
      dragging = true;
      iframe.style.pointerEvents = 'none';
    };
    const onMouseMove = e => {
      if (!dragging) return;
      const pct = ((window.innerWidth - e.clientX) / window.innerWidth) * 100;
      sideWidthVw = Math.min(75, Math.max(20, Math.round(pct * 10) / 10));
      layoutOverlay(box, iframe, hideBtn);
      syncResizer();
    };
    const onMouseUp = () => {
      if (!dragging) return;
      dragging = false;
      iframe.style.pointerEvents = 'auto';
      savePref({ sideWidthVw });
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);

    box.appendChild(bar);
    box.appendChild(iframe);
    document.body.appendChild(box);
    document.body.appendChild(resizer);
    calcFrame = iframe;

    const modeSel = document.getElementById('mh-mode');
    const hideBtn = document.getElementById('mh-hide');
    layoutOverlay(box, iframe, hideBtn);
    syncResizer();

    modeSel.onchange = () => {
      mode = modeSel.value;
      savePref({ mode });
      layoutOverlay(box, iframe, hideBtn);
      syncResizer();
    };

    document.getElementById('mh-pop').onclick = () => {
      popupRef = window.open(
        buildUrl(readBattle()),
        'CottoneeMHPopup',
        'width=1140,height=560,menubar=no,toolbar=no,location=no,status=no,resizable=yes'
      );
      lastSig = '';
      setTimeout(() => stageSnapshot(true), 800);
    };

    document.getElementById('mh-stage-btn').onclick = () => stageSnapshot(true);

    hideBtn.onclick = () => {
      collapsed = !collapsed;
      layoutOverlay(box, iframe, hideBtn);
      syncResizer();
    };

    document.getElementById('mh-close').onclick = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      resizer.remove();
      box.remove();
      calcFrame = null;
      clearInsets();
    };

    iframe.onload = () => setTimeout(() => stageSnapshot(true), 500);
  }

    function ensureButton() {
    if (document.getElementById('mh-overlay-btn')) return;
    const btn = document.createElement('button');
    btn.id = 'mh-overlay-btn';
    btn.textContent = 'Pet Mods Cottonee Calc';
    const pos = pref.btnPos || {};
    const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
    Object.assign(btn.style, {
      position: 'fixed',
      top: `${clamp(Number(pos.top) || 44, 4, window.innerHeight - 36)}px`,
      left: pos.left != null ? `${clamp(Number(pos.left), 4, window.innerWidth - 150)}px` : '',
      right: pos.left == null ? '8px' : '',
      zIndex: '99998',
      background: '#11141c',
      color: '#f3f4f6',
      border: '1px solid rgba(255,255,255,0.28)',
      borderRadius: '5px',
      padding: '5px 11px',
      fontSize: '12px',
      fontWeight: '600',
      cursor: 'grab',
      boxShadow: '0 4px 14px rgba(0,0,0,0.4)',
      userSelect: 'none',
    });

    let moved = false;
    btn.onmousedown = e => {
      if (e.button !== 0) return;
      moved = false;
      const rect = btn.getBoundingClientRect();
      const dx = e.clientX - rect.left;
      const dy = e.clientY - rect.top;
      btn.style.cursor = 'grabbing';

      const onMove = ev => {
        moved = true;
        const left = clamp(ev.clientX - dx, 4, window.innerWidth - rect.width - 4);
        const top = clamp(ev.clientY - dy, 4, window.innerHeight - rect.height - 4);
        btn.style.left = `${Math.round(left)}px`;
        btn.style.top = `${Math.round(top)}px`;
        btn.style.right = 'auto';
      };
      const onUp = () => {
        btn.style.cursor = 'grab';
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        if (moved) {
          const r = btn.getBoundingClientRect();
          pref.btnPos = { left: Math.round(r.left), top: Math.round(r.top) };
          savePref({ btnPos: pref.btnPos });
        }
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    };

    btn.onclick = () => {
      if (!moved) toggleOverlay();
      moved = false;
    };
    document.body.appendChild(btn);
  }

  document.addEventListener('keydown', e => {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.key.toLowerCase() !== 'z') return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    e.preventDefault();
    toggleOverlay();
  });

  setInterval(() => {
    ensureButton();
    if (lastResults) renderInlineResults(lastResults);
    if (targets().length && !collapsed) stageSnapshot(false);
  }, 2500);
})();
