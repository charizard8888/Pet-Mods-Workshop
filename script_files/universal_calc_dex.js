// ==UserScript==
// @name         Universal Calc Unleash Z Yo!
// @namespace    https://charizard8888.github.io/universal-damage-calc/
// @version      3.5.1
// @description  PC dock for Universal Calc still a WIP as of now
// @match        *://play.pokemonshowdown.com/*
// @match        *://*.psim.us/*
// @match        *://petmodsdh.com/*
// @match        *://*.petmodsdh.com/*
// @match        *://charizard8888.github.io/universal-damage-calc/*
// @grant        unsafeWindow
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  const CALC_ORIGIN = 'https://charizard8888.github.io';
  const CALC_URL = 'https://charizard8888.github.io/universal-damage-calc/';
  const MOD_STORAGE_KEY = 'u2_calc_mod_folder';
  const HEIGHT_STORAGE_KEY = 'u2_pc_dock_height_vh';
  const MODE_STORAGE_KEY = 'u2_pc_dock_mode';
  const CROP_STORAGE_KEY = 'u2_pc_dock_crop_top';
  const SIDE_WIDTH_STORAGE_KEY = 'u2_pc_side_width_vw';
  const DEBOUNCE_MS = 220;
  const IS_CALC_FRAME =
    location.origin === CALC_ORIGIN && location.pathname.includes('universal-damage-calc');

  // =========================================================================
  // PART 1: DEBOUNCED, FOCUS-SAFE DRIVER INSIDE UNIVERSAL CALC
  // =========================================================================
  if (IS_CALC_FRAME) {
    const calcWin = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
    let lastMyHash = '';
    let lastOppSpecies = '';
    let modFolder = (localStorage.getItem(MOD_STORAGE_KEY) || '').trim();
    let pendingPayload = null;
    let debounceTimer = null;
    let rafId = null;

    try {
      const style = document.createElement('style');
      style.textContent = `
        html, body {
          max-width: 100% !important;
          overflow-x: auto !important;
        }
        [data-u2-stat-fit="1"] {
          background: rgba(234, 179, 8, 0.07) !important;
          border-bottom: 1px solid rgba(234, 179, 8, 0.55) !important;
          color: #f5e59b !important;
        }
        [data-u2-stat-fit="approx"] {
          background: rgba(234, 179, 8, 0.035) !important;
          border-bottom: 1px dashed rgba(234, 179, 8, 0.28) !important;
          color: #dfd59e !important;
        }
        .u2-live-col-head {
          display: inline-block;
          margin-left: 6px;
          padding-left: 6px;
          border-left: 1px solid #2b2b34;
          color: #9ca3af;
          font-size: 11px;
          font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
          text-align: right;
          min-width: 44px;
        }
        .u2-live-stat {
          display: inline-block;
          margin-left: 6px;
          padding: 1px 5px;
          border-left: 1px solid #2b2b34;
          border-radius: 2px;
          color: #9ca3af;
          font-size: 12px;
          font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
          font-variant-numeric: tabular-nums;
          text-align: right;
          min-width: 44px;
          vertical-align: middle;
        }
        .u2-live-stat[data-diff="1"] {
          color: #fde047;
          background: rgba(234, 179, 8, 0.07);
        }
      `;
      (document.head || document.documentElement).appendChild(style);
    } catch {}

    const origAlert = calcWin.alert ? calcWin.alert.bind(calcWin) : window.alert.bind(window);
    const silentAlert = msg => {
      if (typeof msg === 'string' && /import|set/i.test(msg)) return;
      origAlert(msg);
    };
    try {
      calcWin.alert = silentAlert;
      window.alert = silentAlert;
    } catch {}

    function normId(s) {
      return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    }

    function toTitleCaseWords(s) {
      return String(s || '')
        .trim()
        .replace(/\s+/g, ' ')
        .replace(/\b\w/g, c => c.toUpperCase());
    }

    function stripModTokens(s) {
      let out = String(s || '').trim();
      if (modFolder) {
        const esc = modFolder.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        out = out.replace(new RegExp(`^${esc}\\s+|\\s+${esc}$`, 'gi'), '').trim();
      }
      return out.replace(/\s*\([^)]*\)\s*$/g, '').trim();
    }

    function notifyChangeQuiet(el) {
      if (!el) return;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      try {
        const $ = calcWin.jQuery || calcWin.$;
        if ($) $(el).trigger('change');
      } catch {}
    }

    function setSelectValueQuiet(selectEl, val, displayLabel) {
      if (!selectEl) return false;
      if (document.activeElement === selectEl) return false;
      const changed = selectEl.value !== val;
      selectEl.value = val;
      try {
        const $ = calcWin.jQuery || calcWin.$;
        if ($) {
          const $el = $(selectEl);
          if (typeof $el.select2 === 'function' && $el.data('select2')) {
            try {
              $el.select2('val', val, true);
            } catch {
              $el.val(val).trigger('change');
            }
          } else if (changed) {
            $el.val(val).trigger('change');
          }
        }
      } catch {}
      if (changed) notifyChangeQuiet(selectEl);

      if (displayLabel) {
        const parent = selectEl.parentElement || document;
        const rendered =
          parent.querySelector('.select2-chosen, .select2-selection__rendered') ||
          selectEl.nextElementSibling?.querySelector('.select2-chosen, .select2-selection__rendered');
        if (rendered && rendered.textContent.trim() !== displayLabel) {
          rendered.textContent = displayLabel;
          rendered.title = displayLabel;
        }
      }
      return true;
    }

    function setSelectByTextQuiet(selectEl, targetText) {
      if (!selectEl || !targetText) return false;
      const needle = targetText.trim().toLowerCase();
      const needleNorm = normId(targetText);
      const opts = Array.from(selectEl.options || []);

      let match = opts.find(
        o => o.text.trim().toLowerCase() === needle || o.value.trim().toLowerCase() === needle
      );

      if (!match) {
        match =
          opts.find(o => o.text.trim().toLowerCase().startsWith(needle + ' (')) ||
          opts.find(o => o.value.trim().toLowerCase().startsWith(needle + ' ('));
      }

      if (!match) {
        match = opts.find(o => normId(o.text) === needleNorm || normId(o.value) === needleNorm);
      }

      if (!match) {
        match = opts.find(o => o.text.trim().toLowerCase().startsWith(needle));
      }

      if (!match) return false;
      return setSelectValueQuiet(selectEl, match.value, match.text.trim());
    }

    function setInputValQuiet(el, val) {
      if (!el || val === undefined || val === null) return;
      if (document.activeElement === el) return;
      const str = String(val);
      if (el.value !== str) {
        el.value = str;
        notifyChangeQuiet(el);
      }
    }

    function getSpeciesCandidates(speciesName) {
      const clean = String(speciesName || '').trim();
      if (!clean) return [];
      const base = toTitleCaseWords(stripModTokens(clean));
      const suffix = (modFolder || '').trim().toLowerCase();
      const titledClean = toTitleCaseWords(clean);
      if (!suffix) return [...new Set([titledClean, base, clean].filter(Boolean))];
      return [
        ...new Set([`${base} ${suffix}`, `${base} ${toTitleCaseWords(suffix)}`, titledClean, base, clean].filter(Boolean))
      ];
    }

    function syncFormeSelectQuiet(panel, speciesName, candidates) {
      if (!panel) return false;
      const formeSel = panel.querySelector('select.forme, .forme select');
      if (!formeSel) return false;
      for (const cand of candidates) {
        if (setSelectByTextQuiet(formeSel, cand)) return true;
      }
      const base = toTitleCaseWords(stripModTokens(speciesName));
      return setSelectByTextQuiet(formeSel, base);
    }

    function selectMonInPanelQuiet(panelId, speciesName) {
      if (!speciesName) return false;
      const panel = document.getElementById(panelId);
      if (!panel) return false;

      const candidates = getSpeciesCandidates(speciesName);
      const chosenLabel = candidates[0] || toTitleCaseWords(speciesName);
      let matched = false;

      const primarySel =
        panel.querySelector('select.set-selector') ||
        panel.querySelector('.set-selector select') ||
        Array.from(panel.querySelectorAll('select')).find(
          s =>
            !s.matches(
              '.forme, .gender, .nature, .ability, .item, .status, .type1, .type2, .teraType, .boost, .move-selector'
            ) && s.options.length > 25
        );

      let matchedOpt = null;
      if (primarySel) {
        const opts = Array.from(primarySel.options || []);
        for (const cand of candidates) {
          const needle = cand.trim().toLowerCase();
          const nId = normId(cand);
          matchedOpt =
            opts.find(o => o.text.trim().toLowerCase() === needle || o.value.trim().toLowerCase() === needle) ||
            opts.find(o => o.text.trim().toLowerCase().startsWith(needle + ' (')) ||
            opts.find(o => normId(stripModTokens(o.text)) === nId || normId(stripModTokens(o.value)) === nId) ||
            opts.find(o => normId(o.text).startsWith(nId) || normId(o.value).startsWith(nId));
          if (matchedOpt) break;
        }
      }

      if (primarySel && matchedOpt) {
        const changed = primarySel.value !== matchedOpt.value;
        primarySel.value = matchedOpt.value;
        try {
          const $ = calcWin.jQuery || calcWin.$;
          if ($) {
            const $el = $(primarySel);
            if (typeof $el.select2 === 'function') {
              if ($el.data('select2')) {
                try { $el.val(matchedOpt.value).trigger('change.select2'); } catch {}
                try { $el.select2('val', matchedOpt.value, true); } catch {}
              }
              $el.trigger({
                type: 'select2:select',
                params: { data: { id: matchedOpt.value, text: matchedOpt.text } }
              });
            }
            if (changed) $el.trigger('change');
          }
        } catch {}
        if (changed) notifyChangeQuiet(primarySel);
        matched = true;
      }

      const hiddenInput = panel.querySelector('input.set-selector');
      if (hiddenInput && document.activeElement !== hiddenInput) {
        const finalVal = `${chosenLabel} (Blank Set)`;
        if (hiddenInput.value !== finalVal) {
          hiddenInput.value = finalVal;
          try {
            const $ = calcWin.jQuery || calcWin.$;
            if ($) {
              const $h = $(hiddenInput);
              if (typeof $h.select2 === 'function' && $h.data('select2')) {
                $h.select2('data', { id: finalVal, text: finalVal }, true);
              }
              $h.trigger('change');
            }
          } catch {}
          notifyChangeQuiet(hiddenInput);
        }
        matched = true;

        const visibleDisplay = panel.querySelector(
          '.select2-choice .select2-chosen, .select2-selection__rendered'
        );
        if (visibleDisplay && visibleDisplay.textContent.trim() !== finalVal) {
          visibleDisplay.textContent = finalVal;
        }
      }

      const formeMatched = syncFormeSelectQuiet(panel, speciesName, candidates);
      return matched || formeMatched;
    }

    function applyBaseStatsQuiet(panelId, baseStats) {
      if (!baseStats) return;
      const statMap = { hp: 'hp', atk: 'at', def: 'df', spa: 'sa', spd: 'sd', spe: 'sp' };
      for (const [k, cls] of Object.entries(statMap)) {
        if (baseStats[k] === undefined || baseStats[k] === null || Number(baseStats[k]) <= 0) continue;
        const baseInput =
          document.querySelector(`#${panelId} .${cls} .base`) ||
          document.querySelector(`#${panelId} input.base[data-stat="${k}"]`);
        if (baseInput) setInputValQuiet(baseInput, baseStats[k]);
      }
    }

    function applyNatureQuiet(panelId, nature) {
      if (!nature) return;
      const panel = document.getElementById(panelId);
      if (!panel) return;
      const natSel =
        panel.querySelector('select.nature') ||
        panel.querySelector('.nature select') ||
        panel.querySelector('select[name="nature"]');
      if (natSel) {
        setSelectByTextQuiet(natSel, nature);
      }
    }

    function applyEvsAndIvsQuiet(panelId, evs, ivs) {
      const statMap = { hp: 'hp', atk: 'at', def: 'df', spa: 'sa', spd: 'sd', spe: 'sp' };
      for (const [k, cls] of Object.entries(statMap)) {
        if (ivs && ivs[k] !== undefined && ivs[k] !== null) {
          const ivInput =
            document.querySelector(`#${panelId} .${cls} .ivs`) ||
            document.querySelector(`#${panelId} input.ivs[data-stat="${k}"]`);
          setInputValQuiet(ivInput, ivs[k]);
        }
        if (evs && evs[k] !== undefined && evs[k] !== null) {
          const evInput =
            document.querySelector(`#${panelId} .${cls} .evs`) ||
            document.querySelector(`#${panelId} input.evs[data-stat="${k}"]`);
          setInputValQuiet(evInput, evs[k]);
        }
      }
    }

    function applyTypesQuiet(panelId, types) {
      if (!Array.isArray(types) || !types.length) return;
      const t1 = document.querySelector(`#${panelId} select.type1, #${panelId} .type1`);
      if (t1 && t1.tagName === 'SELECT') setSelectByTextQuiet(t1, types[0]);
      const t2 = document.querySelector(`#${panelId} select.type2, #${panelId} .type2`);
      if (t2 && t2.tagName === 'SELECT') {
        setSelectByTextQuiet(t2, types[1] || '(None)');
      }
    }

    function applyMovesQuiet(panelId, moves, monChanged) {
      if (!Array.isArray(moves) || !moves.length) return;
      moves.forEach((mv, idx) => {
        if (!mv) return;
        const slot = document.querySelector(`#${panelId} .move${idx + 1}`);
        const mvSel =
          (slot && (slot.querySelector('select.move-selector') || slot.querySelector('select'))) ||
          document.querySelector(`#${panelId} .move${idx + 1} select.move-selector, #${panelId} .move${idx + 1} select`);
        if (mvSel) {
          const ok = setSelectByTextQuiet(mvSel, mv);
          if (!ok && slot) {
            const mvInput = slot.querySelector('input.move-selector, input[type="text"]');
            if (mvInput) setInputValQuiet(mvInput, mv);
          }
        }
      });
      if (monChanged) {
        const radio = document.querySelector(
          `#${panelId} .move1 input.move-radio, #${panelId} .move1 input[type="radio"]`
        );
        if (radio && !radio.checked) {
          radio.checked = true;
          notifyChangeQuiet(radio);
        }
      }
    }

    function applyBoostsQuiet(panelId, boosts) {
      if (!boosts) return;
      const map = { atk: 'at', def: 'df', spa: 'sa', spd: 'sd', spe: 'sp' };
      for (const [stat, shortKey] of Object.entries(map)) {
        const val = boosts[stat] ?? 0;
        const sel =
          document.querySelector(`#${panelId} .${shortKey} .boost`) ||
          document.querySelector(`#${panelId} select.boost[data-stat="${shortKey}"]`) ||
          document.querySelector(`#${panelId} .${stat} select.boost`);
        if (sel) setSelectByTextQuiet(sel, String(val));
      }
    }

    function applyHpAndStatusQuiet(panelId, hpPct, status, teraType, isTerastallized) {
      if (typeof hpPct === 'number' && hpPct >= 0) {
        const pctInput = document.querySelector(`#${panelId} .percent-hp`);
        if (pctInput) setInputValQuiet(pctInput, Math.max(1, Math.round(hpPct)));
      }
      const statusSel = document.querySelector(`#${panelId} .status`);
      if (statusSel) {
        const statusMap = {
          brn: 'Burned',
          par: 'Paralyzed',
          psn: 'Poisoned',
          tox: 'Badly Poisoned',
          slp: 'Asleep',
          frz: 'Frozen'
        };
        setSelectByTextQuiet(statusSel, statusMap[status] || 'Healthy');
      }
      if (teraType) {
        const teraSel = document.querySelector(`#${panelId} .teraType`);
        if (teraSel) setSelectByTextQuiet(teraSel, teraType);
      }
      const teraChk = document.querySelector(`#${panelId} .teraToggle`);
      if (teraChk && typeof isTerastallized === 'boolean' && teraChk.checked !== isTerastallized) {
        teraChk.checked = isTerastallized;
        notifyChangeQuiet(teraChk);
      }
    }

    function setCheckboxQuiet(selectors, checked) {
      if (typeof checked !== 'boolean') return;
      for (const sel of selectors) {
        const el = document.querySelector(sel);
        if (el && el.type === 'checkbox' && el.checked !== checked) {
          el.checked = checked;
          notifyChangeQuiet(el);
        }
      }
    }

    function applySideConditionsQuiet(sideId, conds) {
      if (!conds) return;
      const prefix = `#${sideId}`;
      setCheckboxQuiet([`${prefix} .reflect`, `#reflect`], Boolean(conds.reflect));
      setCheckboxQuiet([`${prefix} .lightScreen`, `#lightScreen`], Boolean(conds.lightScreen));
      setCheckboxQuiet([`${prefix} .auroraVeil`, `#auroraVeil`], Boolean(conds.auroraVeil));
      setCheckboxQuiet([`${prefix} .tailwind`, `#tailwind`], Boolean(conds.tailwind));
      setCheckboxQuiet([`${prefix} .stealthRock`, `#stealthRock`], Boolean(conds.stealthRock));
      setCheckboxQuiet([`${prefix} .helpingHand`, `#helpingHand`], Boolean(conds.helpingHand));
      setCheckboxQuiet([`${prefix} .leechSeed`, `#leechSeed`], Boolean(conds.leechSeed));
      setCheckboxQuiet([`${prefix} .friendGuard`, `#friendGuard`], Boolean(conds.friendGuard));
      setCheckboxQuiet([`${prefix} .battery`, `#battery`], Boolean(conds.battery));
      setCheckboxQuiet([`${prefix} .powerSpot`, `#powerSpot`], Boolean(conds.powerSpot));
      setCheckboxQuiet([`${prefix} .steelySpirit`, `#steelySpirit`], Boolean(conds.steelySpirit));

      const spikesVal = Number(conds.spikes || 0);
      const spikesRadio = document.querySelector(`input[name="spikes"][value="${spikesVal}"]`);
      if (spikesRadio && !spikesRadio.checked) {
        spikesRadio.checked = true;
        notifyChangeQuiet(spikesRadio);
      }
      const spikesSel = document.querySelector(`${prefix} select.spikes`);
      if (spikesSel) setSelectByTextQuiet(spikesSel, String(spikesVal));
    }

    function applyFieldQuiet(field) {
      if (!field) return;
      const weatherMap = {
        SunnyDay: 'Sun',
        DesolateLand: 'Harsh Sunshine',
        RainDance: 'Rain',
        PrimordialSea: 'Heavy Rain',
        Sandstorm: 'Sand',
        Hail: 'Hail',
        Snow: 'Snow',
        Snowscape: 'Snow'
      };
      const wLabel = weatherMap[field.weather] || 'None';
      const wRadio = [...document.querySelectorAll('input[name="weather"]')].find(
        r => (r.value || '').toLowerCase() === wLabel.toLowerCase()
      );
      if (wRadio && !wRadio.checked) {
        wRadio.checked = true;
        notifyChangeQuiet(wRadio);
      }

      const terrainMap = {
        ElectricTerrain: 'Electric',
        GrassyTerrain: 'Grassy',
        MistyTerrain: 'Misty',
        PsychicTerrain: 'Psychic'
      };
      const tLabel = terrainMap[field.terrain] || 'None';
      const tRadio = [...document.querySelectorAll('input[name="terrain"]')].find(
        r => (r.value || '').toLowerCase() === tLabel.toLowerCase()
      );
      if (tRadio && !tRadio.checked) {
        tRadio.checked = true;
        notifyChangeQuiet(tRadio);
      }

      setCheckboxQuiet(['#trickRoom', 'input[name="trickRoom"]'], Boolean(field.trickRoom));
      setCheckboxQuiet(['#gravity', 'input[name="gravity"]'], Boolean(field.gravity));
      setCheckboxQuiet(['#magicRoom', 'input[name="magicRoom"]'], Boolean(field.magicRoom));
      setCheckboxQuiet(['#wonderRoom', 'input[name="wonderRoom"]'], Boolean(field.wonderRoom));
      setCheckboxQuiet(['#fairyAura', 'input[name="fairyAura"]'], Boolean(field.fairyAura));
      setCheckboxQuiet(['#darkAura', 'input[name="darkAura"]'], Boolean(field.darkAura));
      setCheckboxQuiet(['#auraBreak', 'input[name="auraBreak"]'], Boolean(field.auraBreak));
      setCheckboxQuiet(['#ruinSword', 'input[name="ruinSword"]'], Boolean(field.ruinSword));
      setCheckboxQuiet(['#ruinTablets', 'input[name="ruinTablets"]'], Boolean(field.ruinTablets));
      setCheckboxQuiet(['#ruinVessel', 'input[name="ruinVessel"]'], Boolean(field.ruinVessel));
      setCheckboxQuiet(['#ruinBeads', 'input[name="ruinBeads"]'], Boolean(field.ruinBeads));

      applySideConditionsQuiet('p1', field.mySide);
      applySideConditionsQuiet('p2', field.oppSide);
    }

    function clearStatHighlights(panelId) {
      const panel = document.getElementById(panelId);
      if (!panel) return;
      panel.querySelectorAll('[data-u2-stat-fit]').forEach(el => {
        el.removeAttribute('data-u2-stat-fit');
      });
      panel.querySelectorAll('.u2-live-stat').forEach(el => {
        el.textContent = '—';
        el.removeAttribute('data-diff');
      });
    }

    function findRowReadout(panel, cls, targetVal) {
      const row = panel.querySelector(`.${cls}`);
      if (!row) return null;
      const candidates = Array.from(
        row.querySelectorAll('.total, .stat-total, .num, span, div')
      ).filter(el => {
        if (el.matches('input, select, textarea')) return false;
        if (el.classList.contains('u2-live-stat') || el.classList.contains('u2-live-col-head')) return false;
        if (el.closest('.evs, .ivs, .base, .boost, .select2-container')) return false;
        const txt = (el.textContent || '').trim();
        return /^\d+$/.test(txt);
      });
      return (
        (Number.isFinite(targetVal) && candidates.find(el => Number(el.textContent.trim()) === targetVal)) ||
        candidates[candidates.length - 1] ||
        null
      );
    }

    function ensureLiveColumn(panelId, mon) {
      const panel = document.getElementById(panelId);
      if (!panel) return;

      const headerRow = panel.querySelector('.stats-header, thead tr, .evs-header');
      if (headerRow && !headerRow.querySelector('.u2-live-col-head')) {
        const th = document.createElement('span');
        th.className = 'u2-live-col-head';
        th.textContent = 'Live';
        headerRow.appendChild(th);
      }

      const rawStats = (mon && mon.rawStats) || {};
      const maxHp = mon && Number(mon.maxHp) > 0 ? Number(mon.maxHp) : null;
      const statEntries = [
        { key: 'hp', cls: 'hp', liveVal: maxHp },
        { key: 'atk', cls: 'at', liveVal: Number.isFinite(Number(rawStats.atk)) && Number(rawStats.atk) > 0 ? Number(rawStats.atk) : null },
        { key: 'def', cls: 'df', liveVal: Number.isFinite(Number(rawStats.def)) && Number(rawStats.def) > 0 ? Number(rawStats.def) : null },
        { key: 'spa', cls: 'sa', liveVal: Number.isFinite(Number(rawStats.spa)) && Number(rawStats.spa) > 0 ? Number(rawStats.spa) : null },
        { key: 'spd', cls: 'sd', liveVal: Number.isFinite(Number(rawStats.spd)) && Number(rawStats.spd) > 0 ? Number(rawStats.spd) : null },
        { key: 'spe', cls: 'sp', liveVal: Number.isFinite(Number(rawStats.spe)) && Number(rawStats.spe) > 0 ? Number(rawStats.spe) : null }
      ];

      for (const item of statEntries) {
        const row = panel.querySelector(`.${item.cls}`);
        if (!row) continue;

        const existingCells = Array.from(row.querySelectorAll('.u2-live-stat'));
        let liveCell = existingCells[0] || null;
        for (let i = 1; i < existingCells.length; i++) existingCells[i].remove();

        if (!liveCell) {
          liveCell = document.createElement('span');
          liveCell.className = 'u2-live-stat';
          const boostEl = row.querySelector('.boost, select.boost');
          const anchor = (boostEl && boostEl.parentElement && boostEl.parentElement !== row ? boostEl.parentElement : boostEl) || row.lastElementChild;
          if (anchor && anchor.parentElement === row) {
            anchor.insertAdjacentElement('afterend', liveCell);
          } else {
            row.appendChild(liveCell);
          }
        }

        if (item.liveVal === null) {
          liveCell.textContent = '—';
          liveCell.removeAttribute('data-diff');
          continue;
        }

        liveCell.textContent = String(item.liveVal);
        const readout = findRowReadout(panel, item.cls, item.liveVal);
        const calcVal = readout ? Number((readout.textContent || '').trim()) : NaN;
        if (Number.isFinite(calcVal) && calcVal !== item.liveVal) {
          liveCell.setAttribute('data-diff', '1');
        } else {
          liveCell.removeAttribute('data-diff');
        }
      }
    }

    function applyRawStatFitHighlights(panelId, mon) {
      const panel = document.getElementById(panelId);
      if (!panel) return;

      panel.querySelectorAll('[data-u2-stat-fit]').forEach(el => {
        el.removeAttribute('data-u2-stat-fit');
      });

      ensureLiveColumn(panelId, mon);

      if (!mon || mon.spreadSource === 'request') return;

      const rawStats = mon.rawStats || {};
      const hpReadout = findRowReadout(panel, 'hp', Number(mon.maxHp));
      if (hpReadout && document.activeElement !== hpReadout) {
        const hpMode = Number(mon.maxHp) > 0 && mon.spreadSource === 'solved' ? '1' : 'approx';
        hpReadout.setAttribute('data-u2-stat-fit', hpMode);
      }

      const statKeys = ['atk', 'def', 'spa', 'spd', 'spe'];
      const clsMap = { atk: 'at', def: 'df', spa: 'sa', spd: 'sd', spe: 'sp' };
      for (const k of statKeys) {
        const target = Number(rawStats[k]);
        const readout = findRowReadout(panel, clsMap[k], target);
        if (readout && document.activeElement !== readout) {
          readout.setAttribute('data-u2-stat-fit', Number.isFinite(target) && target > 0 ? '1' : 'approx');
        }
      }
    }

    function applyPriorityFields(panelId, mon) {
      if (!mon) return;
      setInputValQuiet(document.querySelector(`#${panelId} .level`), mon.level || 100);
      applyEvsAndIvsQuiet(panelId, mon.evs, mon.ivs);
      applyNatureQuiet(panelId, mon.nature);
      if (mon.ability) setSelectByTextQuiet(document.querySelector(`#${panelId} .ability`), mon.ability);
      if (mon.item) setSelectByTextQuiet(document.querySelector(`#${panelId} .item`), mon.item);
      if (Array.isArray(mon.types)) applyTypesQuiet(panelId, mon.types);
    }

    function applyPayloadSinglePass(payload) {
      if (!payload) return;

      if (payload.me) {
        const me = payload.me;
        const monChanged = Boolean(me.setHash && me.setHash !== lastMyHash);
        let matched = true;
        if (monChanged) {
          lastMyHash = me.setHash;
          matched = selectMonInPanelQuiet('p1', me.species);
        }
        if (!matched && me.baseStats) {
          applyBaseStatsQuiet('p1', me.baseStats);
        }
        applyPriorityFields('p1', me);
        applyMovesQuiet('p1', me.moves, monChanged);
        applyBoostsQuiet('p1', me.boosts);
        applyHpAndStatusQuiet('p1', me.hpPct, me.status, me.teraType, me.terastallized);
        applyRawStatFitHighlights('p1', me);
      }

      if (payload.opp) {
        const opp = payload.opp;
        const oppChanged = Boolean(opp.species && opp.species !== lastOppSpecies);
        let matched = true;
        if (oppChanged) {
          lastOppSpecies = opp.species;
          matched = selectMonInPanelQuiet('p2', opp.species);
        }
        if (!matched && opp.baseStats) {
          applyBaseStatsQuiet('p2', opp.baseStats);
        }
        applyPriorityFields('p2', opp);
        applyMovesQuiet('p2', opp.moves, oppChanged);
        applyBoostsQuiet('p2', opp.boosts);
        applyHpAndStatusQuiet('p2', opp.hpPct, opp.status, opp.teraType, opp.terastallized);
        applyRawStatFitHighlights('p2', opp);
      }

      applyFieldQuiet(payload.field);
    }

    function scheduleDebouncedSync(payload) {
      pendingPayload = payload;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        if (rafId) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(() => {
          rafId = null;
          const next = pendingPayload;
          pendingPayload = null;
          applyPayloadSinglePass(next);
        });
      }, DEBOUNCE_MS);
    }

    window.addEventListener('message', event => {
      if (!event.data) return;
      if (event.data.type === 'UNIVERSAL2_SET_MOD') {
        modFolder = String(event.data.modFolder || '').trim();
        try {
          localStorage.setItem(MOD_STORAGE_KEY, modFolder);
        } catch {}
        lastMyHash = '';
        lastOppSpecies = '';
        if (event.data.payload) scheduleDebouncedSync(event.data.payload);
      } else if (event.data.type === 'UNIVERSAL2_FORCE_RESET') {
        lastMyHash = '';
        lastOppSpecies = '';
        clearStatHighlights('p1');
        clearStatHighlights('p2');
        scheduleDebouncedSync(event.data.payload);
      } else if (event.data.type === 'UNIVERSAL2_CALC_SYNC') {
        scheduleDebouncedSync(event.data.payload);
      }
    });

    return;
  }

  // =========================================================================
  // PART 2: SHOWDOWN / DRAGON HEAVEN BATTLE HOOK + MULTI-MODE DOCK UI
  // =========================================================================
  const pageWin = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
  let calcIframe = null;
  let popupWin = null;
  let lastBroadcastStr = '';
  let collapsed = false;
  let dockMode = localStorage.getItem(MODE_STORAGE_KEY) || 'bottom';
  if (dockMode === 'crop') dockMode = 'top';
  let cropTopOnly = localStorage.getItem(CROP_STORAGE_KEY) === '1';
  let dockHeightVh = clampHeightVh(Number(localStorage.getItem(HEIGHT_STORAGE_KEY)) || 46);
  let sideWidthVw = clampSideWidthVw(Number(localStorage.getItem(SIDE_WIDTH_STORAGE_KEY)) || 44);
  let modFolder = (localStorage.getItem(MOD_STORAGE_KEY) || '').trim();
  let sendDebounce = null;
  let isResizing = false;
  let resizeAxis = 'y';
  let resizeStartCoord = 0;
  let resizeStartSizePx = 0;
  let resizeOverlay = null;

  const NATURES_TABLE = [
    { name: 'Hardy', plus: null, minus: null },
    { name: 'Lonely', plus: 'atk', minus: 'def' },
    { name: 'Brave', plus: 'atk', minus: 'spe' },
    { name: 'Adamant', plus: 'atk', minus: 'spa' },
    { name: 'Naughty', plus: 'atk', minus: 'spd' },
    { name: 'Bold', plus: 'def', minus: 'atk' },
    { name: 'Relaxed', plus: 'def', minus: 'spe' },
    { name: 'Impish', plus: 'def', minus: 'spa' },
    { name: 'Lax', plus: 'def', minus: 'spd' },
    { name: 'Timid', plus: 'spe', minus: 'atk' },
    { name: 'Hasty', plus: 'spe', minus: 'def' },
    { name: 'Jolly', plus: 'spe', minus: 'spa' },
    { name: 'Naive', plus: 'spe', minus: 'spd' },
    { name: 'Modest', plus: 'spa', minus: 'atk' },
    { name: 'Mild', plus: 'spa', minus: 'def' },
    { name: 'Quiet', plus: 'spa', minus: 'spe' },
    { name: 'Rash', plus: 'spa', minus: 'spd' },
    { name: 'Calm', plus: 'spd', minus: 'atk' },
    { name: 'Gentle', plus: 'spd', minus: 'def' },
    { name: 'Sassy', plus: 'spd', minus: 'spe' },
    { name: 'Careful', plus: 'spd', minus: 'spa' }
  ];

  function clampHeightVh(vh) {
    if (!Number.isFinite(vh)) return 46;
    return Math.max(18, Math.min(82, Math.round(vh)));
  }

  function clampSideWidthVw(vw) {
    if (!Number.isFinite(vw)) return 44;
    return Math.max(24, Math.min(72, Math.round(vw)));
  }

  function toTitle(s) {
    return String(s || '')
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/[-_]+/g, ' ')
      .replace(/\b\w/g, c => c.toUpperCase())
      .trim();
  }

  function resolveName(dexBucket, id) {
    if (!id) return '';
    try {
      if (pageWin.Dex && pageWin.Dex[dexBucket]) {
        const entry = pageWin.Dex[dexBucket].get(id);
        if (entry && entry.name) return entry.name;
      }
    } catch {}
    return toTitle(id);
  }

  function getSpeciesData(speciesName, battle) {
    const dexSources = [];
    if (battle && battle.dex && battle.dex.species) dexSources.push(battle.dex.species);
    if (pageWin.Dex && pageWin.Dex.species) dexSources.push(pageWin.Dex.species);

    for (const spDex of dexSources) {
      try {
        const entry = spDex.get(speciesName);
        if (entry && entry.exists !== false && entry.baseStats) {
          const sum = Object.values(entry.baseStats).reduce((a, b) => a + (Number(b) || 0), 0);
          if (sum > 0) return entry;
        }
      } catch {}
    }
    return null;
  }

  function calcHpStat(base, iv, ev, level) {
    if (base === 1) return 1;
    return Math.floor(((2 * base + iv + Math.floor(ev / 4)) * level) / 100) + level + 10;
  }

  function calcOtherStat(base, iv, ev, level, natureMult) {
    const raw = Math.floor(((2 * base + iv + Math.floor(ev / 4)) * level) / 100) + 5;
    return Math.floor(raw * natureMult);
  }

  function solveSpreadFromVisibleStats(speciesName, level, maxHp, visibleStats, battle) {
    const sp = getSpeciesData(speciesName, battle);
    const bs = sp && sp.baseStats;
    if (!bs || !visibleStats) {
      return {
        evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
        ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
        nature: 'Hardy',
        spreadSource: 'fallback'
      };
    }

    const evs = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
    const ivs = { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 };

    if (maxHp > 0 && bs.hp) {
      let foundHp = false;
      for (let ev = 0; ev <= 252; ev += 4) {
        if (calcHpStat(bs.hp, 31, ev, level) === maxHp) {
          evs.hp = ev;
          foundHp = true;
          break;
        }
      }
      if (!foundHp) {
        for (let iv = 31; iv >= 0; iv--) {
          if (calcHpStat(bs.hp, iv, 0, level) === maxHp) {
            ivs.hp = iv;
            break;
          }
        }
      }
    }

    const statKeys = ['atk', 'def', 'spa', 'spd', 'spe'];
    const isSpecialHeavy =
      Number(visibleStats.spa || 0) > Number(visibleStats.atk || 0) + 60 ||
      Number(bs.spa || 0) > Number(bs.atk || 0) + 30;
    const atkIvCandidates = isSpecialHeavy ? [0, 31] : [31, 0];

    let bestSolution = null;
    let bestScore = Infinity;

    for (const atkIv of atkIvCandidates) {
      for (const nat of NATURES_TABLE) {
        let score = 0;
        let exactMatches = 0;
        let totalEvUsed = evs.hp;
        const candEvs = { ...evs };
        const candIvs = { ...ivs, atk: atkIv };

        for (const k of statKeys) {
          const target = Number(visibleStats[k]);
          if (!Number.isFinite(target) || !bs[k]) continue;
          const mult = nat.plus === k ? 1.1 : nat.minus === k ? 0.9 : 1.0;
          const iv = k === 'atk' ? atkIv : 31;

          let bestEv = 0;
          let bestDiff = Infinity;
          for (let ev = 0; ev <= 252; ev += 4) {
            const diff = Math.abs(calcOtherStat(bs[k], iv, ev, level, mult) - target);
            if (diff < bestDiff) {
              bestDiff = diff;
              bestEv = ev;
              if (diff === 0) break;
            }
          }
          candEvs[k] = bestEv;
          totalEvUsed += bestEv;
          score += bestDiff * 100 + bestEv * 0.01;
          if (bestDiff === 0) exactMatches++;
        }

        if (totalEvUsed > 510) score += (totalEvUsed - 510) * 50;
        if (atkIv === 0 && isSpecialHeavy) score -= 2;
        if (exactMatches === statKeys.length && totalEvUsed <= 510) score -= 500;

        if (score < bestScore) {
          bestScore = score;
          bestSolution = {
            evs: candEvs,
            ivs: candIvs,
            nature: nat.name,
            spreadSource: exactMatches >= 4 ? 'solved' : 'approx'
          };
        }
      }
    }

    return (
      bestSolution || {
        evs,
        ivs,
        nature: 'Hardy',
        spreadSource: 'fallback'
      }
    );
  }

  function normalizeStatBlock(rawObj, defaultVal) {
    const keys = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
    const out = {};
    for (const k of keys) {
      const v = rawObj && rawObj[k] !== undefined ? Number(rawObj[k]) : defaultVal;
      out[k] = Number.isFinite(v) ? v : defaultVal;
    }
    return out;
  }

  function parseCondition(cond) {
    if (!cond) return { hpPct: 100, status: '', maxHp: 0 };
    const parts = String(cond).trim().split(/\s+/);
    const hpPart = parts[0] || '100/100';
    const status = parts[1] || '';
    if (hpPart === '0' || hpPart.startsWith('0/')) return { hpPct: 0, status: 'fnt', maxHp: 0 };
    const [cur, max] = hpPart.split('/').map(Number);
    const hpPct = max > 0 ? (cur / max) * 100 : 100;
    return { hpPct, status, maxHp: max || 0 };
  }

  function extractSideConditions(sideObj) {
    const sw = (sideObj && sideObj.sideConditions) || {};
    const hasKey = k => Boolean(sw[k] || sw[k.toLowerCase()]);
    return {
      reflect: hasKey('reflect'),
      lightScreen: hasKey('lightscreen'),
      auroraVeil: hasKey('auroraveil'),
      tailwind: hasKey('tailwind'),
      stealthRock: hasKey('stealthrock'),
      spikes: Number(sw.spikes || 0)
    };
  }

  function extractBattleSnapshot() {
    const app = pageWin.app;
    const room = app && app.curRoom;
    const battle = room && room.battle;
    if (!battle) return null;

    const req = (battle.mySide && battle.mySide.request) || room.request;
    const reqSide = req && req.side;
    const myReqMon =
      reqSide && reqSide.pokemon && (reqSide.pokemon.find(p => p.active) || reqSide.pokemon[0]);
    const myActive = battle.nearSide && battle.nearSide.active && battle.nearSide.active[0];
    const oppActive = battle.farSide && battle.farSide.active && battle.farSide.active[0];

    let me = null;
    if (myReqMon || myActive) {
      const details = (myReqMon && myReqMon.details) || (myActive && myActive.details) || '';
      const rawSpecies =
        details.split(',')[0].trim() || (myActive && (myActive.speciesForme || myActive.name)) || '';
      const species = resolveName('species', rawSpecies) || rawSpecies;
      const lvlMatch = details.match(/,\s*L(\d+)/);
      const level = lvlMatch ? Number(lvlMatch[1]) : 100;
      const item = resolveName('items', (myReqMon && myReqMon.item) || (myActive && myActive.item));
      const ability = resolveName(
        'abilities',
        (myReqMon && (myReqMon.ability || myReqMon.baseAbility)) || (myActive && myActive.ability)
      );
      const teraType = resolveName(
        'types',
        (myActive && myActive.terastallized) || (myReqMon && myReqMon.teraType)
      );
      const cond = parseCondition((myActive && myActive.condition) || (myReqMon && myReqMon.condition));
      const spData = getSpeciesData(species, battle);
      const types = (spData && Array.isArray(spData.types) && spData.types) || [];
      const baseStats = (spData && spData.baseStats) || null;
      const rawStats = (myReqMon && myReqMon.stats) || null;

      let evs, ivs, nature, spreadSource;
      if (myReqMon && myReqMon.evs && myReqMon.nature) {
        evs = normalizeStatBlock(myReqMon.evs, 0);
        ivs = normalizeStatBlock(myReqMon.ivs, 31);
        nature = toTitle(myReqMon.nature);
        spreadSource = 'request';
      } else {
        const solved = solveSpreadFromVisibleStats(species, level, cond.maxHp, rawStats, battle);
        evs = myReqMon && myReqMon.evs ? normalizeStatBlock(myReqMon.evs, 0) : solved.evs;
        ivs = myReqMon && myReqMon.ivs ? normalizeStatBlock(myReqMon.ivs, 31) : solved.ivs;
        nature = myReqMon && myReqMon.nature ? toTitle(myReqMon.nature) : solved.nature;
        spreadSource = solved.spreadSource;
      }

      const moves = ((myReqMon && myReqMon.moves) || []).map(m => resolveName('moves', m));
      const setHash = JSON.stringify({
        species,
        level,
        item,
        ability,
        evs,
        ivs,
        nature,
        spreadSource,
        maxHp: cond.maxHp,
        moves,
        modFolder
      });

      me = {
        species,
        types,
        baseStats,
        rawStats,
        maxHp: cond.maxHp,
        spreadSource,
        level,
        item,
        ability,
        teraType,
        terastallized: !!(myActive && myActive.terastallized),
        evs,
        ivs,
        nature,
        moves,
        boosts: (myActive && myActive.boosts) || {},
        hpPct: cond.hpPct,
        status: cond.status,
        setHash
      };
    }

    let opp = null;
    if (oppActive) {
      const rawOpp = oppActive.speciesForme || oppActive.name || '';
      const species = resolveName('species', rawOpp) || rawOpp;
      const lvlMatch = (oppActive.details || '').match(/,\s*L(\d+)/);
      const level = lvlMatch ? Number(lvlMatch[1]) : oppActive.level || 100;
      const item = resolveName('items', oppActive.item);
      const ability = resolveName('abilities', oppActive.ability);
      const teraType = resolveName('types', oppActive.terastallized);
      const moves = (oppActive.moveTrack || []).map(m =>
        resolveName('moves', Array.isArray(m) ? m[0] : m)
      );
      const cond = parseCondition(oppActive.condition);
      const spData = getSpeciesData(species, battle);
      const types = (spData && Array.isArray(spData.types) && spData.types) || [];
      const baseStats = (spData && spData.baseStats) || null;

      opp = {
        species,
        types,
        baseStats,
        rawStats: oppActive.stats || null,
        maxHp: cond.maxHp,
        spreadSource: 'fallback',
        level,
        item,
        ability,
        teraType,
        terastallized: !!oppActive.terastallized,
        moves,
        boosts: oppActive.boosts || {},
        hpPct: cond.hpPct,
        status: cond.status
      };
    }

    const pseudo = battle.pseudoWeather || [];
    const hasPseudo = kw =>
      Array.isArray(pseudo)
        ? pseudo.some(pw => String(pw[0] || pw).toLowerCase().includes(kw))
        : Boolean(pseudo[kw]);

    const activeAbilities = [me?.ability, opp?.ability].map(a => String(a || '').toLowerCase());

    const field = {
      weather: battle.weather || '',
      terrain:
        (battle.farSide && battle.farSide.terrain) ||
        (battle.nearSide && battle.nearSide.terrain) ||
        '',
      trickRoom: hasPseudo('trickroom'),
      gravity: hasPseudo('gravity'),
      magicRoom: hasPseudo('magicroom'),
      wonderRoom: hasPseudo('wonderroom'),
      fairyAura: activeAbilities.includes('fairy aura'),
      darkAura: activeAbilities.includes('dark aura'),
      auraBreak: activeAbilities.includes('aura break'),
      ruinSword: activeAbilities.includes('sword of ruin'),
      ruinTablets: activeAbilities.includes('tablets of ruin'),
      ruinVessel: activeAbilities.includes('vessel of ruin'),
      ruinBeads: activeAbilities.includes('beads of ruin'),
      mySide: extractSideConditions(battle.nearSide),
      oppSide: extractSideConditions(battle.farSide)
    };

    return { me, opp, field };
  }

  function getTargets() {
    const targets = [];
    if (calcIframe && calcIframe.contentWindow) targets.push(calcIframe.contentWindow);
    if (popupWin && !popupWin.closed) targets.push(popupWin);
    return targets;
  }

  function postMessageDebounced(msgType, payload) {
    if (sendDebounce) clearTimeout(sendDebounce);
    sendDebounce = setTimeout(() => {
      sendDebounce = null;
      for (const win of getTargets()) {
        try {
          win.postMessage({ type: msgType, payload }, CALC_ORIGIN);
        } catch {}
      }
    }, DEBOUNCE_MS);
  }

  function sendModFolder(payload) {
    const data = payload || extractBattleSnapshot();
    for (const win of getTargets()) {
      try {
        win.postMessage({ type: 'UNIVERSAL2_SET_MOD', modFolder, payload: data }, CALC_ORIGIN);
      } catch {}
    }
  }

  function pushStateToCalc(force = false) {
    const targets = getTargets();
    if (!targets.length) return;
    const snap = extractBattleSnapshot();
    if (!snap) return;
    const serialized = JSON.stringify({ modFolder, snap });
    if (!force && serialized === lastBroadcastStr) return;
    lastBroadcastStr = serialized;
    postMessageDebounced(force ? 'UNIVERSAL2_FORCE_RESET' : 'UNIVERSAL2_CALC_SYNC', snap);
  }

  function clearPageInsets() {
    document.body.style.paddingBottom = '';
    document.body.style.paddingRight = '';
  }

  function findChatroomSlotRect() {
    const el =
      document.querySelector('.ps-room-opaque .roomlist') ||
      document.querySelector('.ps-room.ps-room-light') ||
      document.querySelector('.roomlist') ||
      document.querySelector('.ps-room-right');
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width < 180 || rect.height < 200) return null;
    return rect;
  }

  function applyCropState(stage, iframe, cropBtn) {
    try {
      localStorage.setItem(CROP_STORAGE_KEY, cropTopOnly ? '1' : '0');
    } catch {}
    if (!stage || !iframe) return;
    if (cropTopOnly) {
      stage.style.overflow = 'auto';
      iframe.style.height = '340px';
      iframe.style.minHeight = '340px';
      if (cropBtn) cropBtn.textContent = 'Full View';
    } else {
      stage.style.overflow = 'auto';
      iframe.style.height = '100%';
      iframe.style.minHeight = '0';
      if (cropBtn) cropBtn.textContent = 'Top';
    }
  }

  function applyDockLayout(dock, resizeHandle, stage, iframe, minBtn, cropBtn) {
    if (!dock) return;
    clearPageInsets();
    dock.style.top = '';
    dock.style.left = '';
    dock.style.right = '';
    dock.style.bottom = '';
    dock.style.width = '';
    dock.style.height = '';
    dock.style.borderTop = '1px solid #ffffff';
    dock.style.borderLeft = 'none';
    dock.style.borderRight = 'none';

    if (dockMode === 'chatroom') {
      const slot = findChatroomSlotRect();
      resizeAxis = 'x';
      resizeHandle.style.width = '5px';
      resizeHandle.style.height = '100%';
      resizeHandle.style.cursor = 'ew-resize';
      resizeHandle.style.borderBottom = 'none';
      resizeHandle.style.borderRight = '1px solid #333333';
      dock.style.flexDirection = 'row';
      dock.style.borderLeft = '1px solid #ffffff';
      dock.style.borderTop = '1px solid #666666';

      if (slot) {
        dock.style.top = `${Math.max(0, Math.round(slot.top))}px`;
        dock.style.right = `${Math.max(0, Math.round(window.innerWidth - slot.right))}px`;
        dock.style.height = `${Math.round(slot.height)}px`;
        if (collapsed) {
          iframe.style.display = 'none';
          dock.style.width = '150px';
          minBtn.textContent = 'Show';
        } else {
          iframe.style.display = 'block';
          dock.style.width = `${Math.round(slot.width)}px`;
          minBtn.textContent = 'Hide';
        }
      } else {
        dock.style.top = '40px';
        dock.style.right = '0';
        dock.style.bottom = '0';
        if (collapsed) {
          iframe.style.display = 'none';
          dock.style.width = '150px';
          minBtn.textContent = 'Show';
        } else {
          iframe.style.display = 'block';
          dock.style.width = `${sideWidthVw}vw`;
          minBtn.textContent = 'Hide';
        }
      }
    } else if (dockMode === 'side') {
      resizeAxis = 'x';
      resizeHandle.style.width = '5px';
      resizeHandle.style.height = '100%';
      resizeHandle.style.cursor = 'ew-resize';
      resizeHandle.style.borderBottom = 'none';
      resizeHandle.style.borderRight = '1px solid #333333';
      dock.style.flexDirection = 'row';
      dock.style.top = '0';
      dock.style.right = '0';
      dock.style.bottom = '0';
      dock.style.borderLeft = '1px solid #ffffff';
      if (collapsed) {
        iframe.style.display = 'none';
        dock.style.width = '150px';
        minBtn.textContent = 'Show';
        document.body.style.paddingRight = '158px';
      } else {
        iframe.style.display = 'block';
        dock.style.width = `${sideWidthVw}vw`;
        minBtn.textContent = 'Hide';
        document.body.style.paddingRight = `${Math.round((window.innerWidth * sideWidthVw) / 100) + 8}px`;
      }
    } else {
      resizeAxis = 'y';
      resizeHandle.style.width = '100%';
      resizeHandle.style.height = '5px';
      resizeHandle.style.cursor = 'ns-resize';
      resizeHandle.style.borderRight = 'none';
      resizeHandle.style.borderBottom = '1px solid #333333';
      dock.style.flexDirection = 'column';
      dock.style.left = '0';
      dock.style.bottom = '0';
      dock.style.right = '12px';
      dock.style.width = 'auto';
      if (collapsed) {
        iframe.style.display = 'none';
        dock.style.height = '38px';
        minBtn.textContent = 'Show';
        document.body.style.paddingBottom = '46px';
      } else {
        iframe.style.display = 'block';
        dock.style.height = `${dockHeightVh}vh`;
        minBtn.textContent = 'Hide';
        document.body.style.paddingBottom = `${Math.round((window.innerHeight * dockHeightVh) / 100) + 12}px`;
      }
    }

    applyCropState(stage, iframe, cropBtn);
  }

  function startDockResize(e, dock, resizeHandle, stage, iframe, minBtn, cropBtn) {
    if (collapsed) {
      collapsed = false;
      applyDockLayout(dock, resizeHandle, stage, iframe, minBtn, cropBtn);
    }
    isResizing = true;
    resizeStartCoord = resizeAxis === 'x' ? e.clientX : e.clientY;
    const rect = dock.getBoundingClientRect();
    resizeStartSizePx = resizeAxis === 'x' ? rect.width : rect.height;

    resizeOverlay = document.createElement('div');
    Object.assign(resizeOverlay.style, {
      position: 'fixed',
      inset: '0',
      zIndex: '1000000',
      cursor: resizeAxis === 'x' ? 'ew-resize' : 'ns-resize',
      background: 'transparent'
    });
    document.body.appendChild(resizeOverlay);

    const onMove = moveEvt => {
      if (!isResizing) return;
      if (resizeAxis === 'x') {
        const deltaX = resizeStartCoord - moveEvt.clientX;
        const nextPx = Math.max(
          window.innerWidth * 0.24,
          Math.min(window.innerWidth * 0.72, resizeStartSizePx + deltaX)
        );
        sideWidthVw = clampSideWidthVw((nextPx / window.innerWidth) * 100);
        dock.style.width = `${sideWidthVw}vw`;
        if (dockMode === 'side') {
          document.body.style.paddingRight = `${Math.round(nextPx) + 8}px`;
        }
      } else {
        const deltaY = resizeStartCoord - moveEvt.clientY;
        const nextPx = Math.max(
          window.innerHeight * 0.18,
          Math.min(window.innerHeight * 0.82, resizeStartSizePx + deltaY)
        );
        dockHeightVh = clampHeightVh((nextPx / window.innerHeight) * 100);
        dock.style.height = `${dockHeightVh}vh`;
        document.body.style.paddingBottom = `${Math.round(nextPx) + 12}px`;
      }
    };

    const onUp = () => {
      if (!isResizing) return;
      isResizing = false;
      try {
        localStorage.setItem(HEIGHT_STORAGE_KEY, String(dockHeightVh));
        localStorage.setItem(SIDE_WIDTH_STORAGE_KEY, String(sideWidthVw));
      } catch {}
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      if (resizeOverlay) {
        resizeOverlay.remove();
        resizeOverlay = null;
      }
    };

    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  }

  function openPopupCalc() {
    popupWin = window.open(
      CALC_URL,
      'UniversalCalcPopup',
      'width=1120,height=520,menubar=no,toolbar=no,location=no,status=no,resizable=yes'
    );
    if (popupWin) {
      setTimeout(() => {
        lastBroadcastStr = '';
        sendModFolder(extractBattleSnapshot());
        pushStateToCalc(true);
      }, 600);
    }
  }

  function togglePcDock() {
    let dock = document.getElementById('u2-pc-bottom-dock');
    if (dock) {
      dock.remove();
      calcIframe = null;
      clearPageInsets();
      return;
    }

    collapsed = false;
    dock = document.createElement('div');
    dock.id = 'u2-pc-bottom-dock';
    Object.assign(dock.style, {
      position: 'fixed',
      zIndex: '999999',
      background: '#000000',
      borderTop: '1px solid #ffffff',
      display: 'flex',
      overflow: 'hidden',
      fontFamily: 'system-ui, -apple-system, sans-serif'
    });

    const resizeHandle = document.createElement('div');
    resizeHandle.title = 'Drag to resize';
    resizeHandle.style.background = '#111111';
    resizeHandle.style.flexShrink = '0';

    const bodyCol = document.createElement('div');
    Object.assign(bodyCol.style, {
      display: 'flex',
      flexDirection: 'column',
      flex: '1',
      minWidth: '0',
      minHeight: '0'
    });

    const bar = document.createElement('div');
    Object.assign(bar.style, {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: '6px',
      padding: '4px 10px',
      minHeight: '32px',
      background: '#000000',
      borderBottom: '1px solid #333333',
      color: '#ffffff',
      flexShrink: '0',
      flexWrap: 'wrap'
    });

    bar.innerHTML = `
      <div style="display:flex;align-items:center;gap:6px;">
        <strong style="color:#ffffff;font-size:12px;font-weight:600;white-space:nowrap;">Universal Calc</strong>
        <input id="u2-mod-input" type="text" placeholder="mod (e.g. deltamon)" value="${modFolder.replace(/"/g, '&quot;')}" style="background:#000000;color:#ffffff;border:1px solid #666666;border-radius:2px;padding:2px 7px;font-size:12px;height:22px;width:140px;" />
      </div>
      <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
        <select id="u2-mode-select" style="background:#000000;color:#ffffff;border:1px solid #666666;border-radius:2px;padding:1px 5px;font-size:11px;height:22px;cursor:pointer;">
          <option value="bottom"${dockMode === 'bottom' ? ' selected' : ''}>Bottom</option>
          <option value="side"${dockMode === 'side' ? ' selected' : ''}>Side Panel</option>
          <option value="top"${dockMode === 'top' ? ' selected' : ''}>Top</option>
          <option value="chatroom"${dockMode === 'chatroom' ? ' selected' : ''}>Chatroom</option>
        </select>
        <button id="u2-pc-crop" style="background:#000000;color:#ffffff;border:1px solid #666666;border-radius:2px;padding:2px 7px;font-size:11px;height:22px;cursor:pointer;">Top</button>
        <button id="u2-pc-pop" style="background:#000000;color:#ffffff;border:1px solid #666666;border-radius:2px;padding:2px 7px;font-size:11px;height:22px;cursor:pointer;">Pop Out</button>
        <button id="u2-pc-sync" style="background:#000000;color:#ffffff;border:1px solid #ffffff;border-radius:2px;padding:2px 8px;font-weight:600;font-size:11px;height:22px;cursor:pointer;">Sync</button>
        <button id="u2-pc-min" style="background:#000000;color:#ffffff;border:1px solid #666666;border-radius:2px;padding:2px 8px;font-weight:600;font-size:11px;height:22px;cursor:pointer;">Hide</button>
        <button id="u2-pc-close" style="background:#000000;color:#ffffff;border:1px solid #666666;border-radius:2px;padding:2px 7px;font-weight:600;font-size:11px;height:22px;cursor:pointer;">✕</button>
      </div>
    `;

    const stage = document.createElement('div');
    Object.assign(stage.style, {
      flex: '1',
      minHeight: '0',
      overflow: 'auto',
      background: '#000000'
    });

    const iframe = document.createElement('iframe');
    iframe.src = CALC_URL;
    Object.assign(iframe.style, {
      width: '100%',
      height: '100%',
      border: 'none',
      background: '#000000',
      display: 'block'
    });

    stage.appendChild(iframe);
    bodyCol.appendChild(bar);
    bodyCol.appendChild(stage);
    dock.appendChild(resizeHandle);
    dock.appendChild(bodyCol);
    document.body.appendChild(dock);
    calcIframe = iframe;

    const minBtn = document.getElementById('u2-pc-min');
    const cropBtn = document.getElementById('u2-pc-crop');
    const modeSel = document.getElementById('u2-mode-select');

    applyDockLayout(dock, resizeHandle, stage, iframe, minBtn, cropBtn);

    resizeHandle.addEventListener('mousedown', e =>
      startDockResize(e, dock, resizeHandle, stage, iframe, minBtn, cropBtn)
    );

    modeSel.onchange = () => {
      dockMode = modeSel.value;
      try {
        localStorage.setItem(MODE_STORAGE_KEY, dockMode);
      } catch {}
      if (dockMode === 'top') cropTopOnly = true;
      applyDockLayout(dock, resizeHandle, stage, iframe, minBtn, cropBtn);
    };

    cropBtn.onclick = () => {
      cropTopOnly = !cropTopOnly;
      applyCropState(stage, iframe, cropBtn);
    };

    document.getElementById('u2-pc-pop').onclick = openPopupCalc;

    const modInput = document.getElementById('u2-mod-input');
    const onModChange = () => {
      modFolder = modInput.value.trim();
      try {
        localStorage.setItem(MOD_STORAGE_KEY, modFolder);
      } catch {}
      lastBroadcastStr = '';
      sendModFolder(extractBattleSnapshot());
    };
    modInput.addEventListener('change', onModChange);
    modInput.addEventListener('input', onModChange);

    document.getElementById('u2-pc-sync').onclick = () => {
      lastBroadcastStr = '';
      sendModFolder(extractBattleSnapshot());
      pushStateToCalc(true);
    };

    minBtn.onclick = () => {
      collapsed = !collapsed;
      applyDockLayout(dock, resizeHandle, stage, iframe, minBtn, cropBtn);
    };

    document.getElementById('u2-pc-close').onclick = () => {
      dock.remove();
      calcIframe = null;
      clearPageInsets();
    };

    iframe.onload = () => {
      lastBroadcastStr = '';
      setTimeout(() => {
        sendModFolder(extractBattleSnapshot());
        pushStateToCalc(true);
      }, 500);
    };
  }

   function injectPcLauncher() {
    if (document.getElementById('u2-pc-launch')) return;
    const LAUNCH_POS_KEY = 'u2_pc_launch_pos';
    let savedPos = null;
    try { savedPos = JSON.parse(localStorage.getItem(LAUNCH_POS_KEY) || 'null'); } catch {}

    const btn = document.createElement('button');
    btn.id = 'u2-pc-launch';
    btn.textContent = 'Universal Calc';
    btn.title = 'Click to toggle · Drag to move';
    Object.assign(btn.style, {
      position: 'fixed',
      top: savedPos && Number.isFinite(savedPos.top) ? `${savedPos.top}px` : '44px',
      left: savedPos && Number.isFinite(savedPos.left) ? `${savedPos.left}px` : 'auto',
      right: savedPos && Number.isFinite(savedPos.left) ? 'auto' : '8px',
      zIndex: '99998',
      background: '#000000',
      color: '#ffffff',
      border: '1px solid #ffffff',
      borderRadius: '2px',
      padding: '5px 11px',
      fontSize: '12px',
      fontWeight: '600',
      cursor: 'grab',
      userSelect: 'none'
    });

    let dragging = false, moved = false, startX = 0, startY = 0, origLeft = 0, origTop = 0;
    btn.addEventListener('mousedown', e => {
      if (e.button !== 0) return;
      dragging = true;
      moved = false;
      const r = btn.getBoundingClientRect();
      startX = e.clientX; startY = e.clientY; origLeft = r.left; origTop = r.top;
      btn.style.cursor = 'grabbing';

      const onMove = mv => {
        if (!dragging) return;
        const dx = mv.clientX - startX, dy = mv.clientY - startY;
        if (Math.hypot(dx, dy) > 4) moved = true;
        if (!moved) return;
        const maxX = Math.max(0, window.innerWidth - btn.offsetWidth - 4);
        const maxY = Math.max(0, window.innerHeight - btn.offsetHeight - 4);
        btn.style.left = `${Math.max(0, Math.min(maxX, origLeft + dx))}px`;
        btn.style.top = `${Math.max(0, Math.min(maxY, origTop + dy))}px`;
        btn.style.right = 'auto';
      };

      const onUp = () => {
        dragging = false;
        btn.style.cursor = 'grab';
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        if (moved) {
          try {
            localStorage.setItem(LAUNCH_POS_KEY, JSON.stringify({
              left: parseInt(btn.style.left, 10),
              top: parseInt(btn.style.top, 10)
            }));
          } catch {}
        }
      };

      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });

    btn.onclick = () => {
      if (moved) { moved = false; return; }
      togglePcDock();
    };
    document.body.appendChild(btn);
  }


  setInterval(() => {
    injectPcLauncher();
    if (getTargets().length && !collapsed) pushStateToCalc(false);
  }, 850);
})();
