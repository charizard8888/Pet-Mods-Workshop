// ==UserScript==
// @name         Universal Damage Calc
// @namespace    https://pokemonshowdown.com/
// @version      3.2.0
// @description  Resizable draggable Universal Damage Calc overlay for Pokémon Showdown & Pet Mods (DH2)
// @match        https://play.pokemonshowdown.com/*
// @match        http://play.pokemonshowdown.com/*
// @match        https://*.psim.us/*
// @match        https://petmodsdh.com/*
// @match        https://smogon.com/*
// @match        https://www.smogon.com/*
// @match        https://replay.pokemonshowdown.com/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(function () {
	'use strict';

	const ID = 'pm-calc-ov';
	const STYLE_ID = ID + '-css';
	const STATE_KEY = 'pm_calc_ov_tm_v3_2';
	const OPEN_KEY = 'pm_calc_ov_tm_open_v3_2';
	const DEX_BASE = 'https://raw.githubusercontent.com/charizard8888/Testing/main/data/';
	const DH2_BASE = 'https://raw.githubusercontent.com/scoopapa/DH2/main/data/mods/';
	const MAIN_BASE = 'https://raw.githubusercontent.com/smogon/pokemon-showdown/master/data/mods/';
	const BOX_SPR_BASE = 'https://raw.githubusercontent.com/Autumnchi/coloured-box-sprites/refs/heads/main';
	const PS_ICON_BASE = 'https://play.pokemonshowdown.com/sprites/dex/';
	const PS_TYPE_ICON_BASE = 'https://play.pokemonshowdown.com/sprites/types';
	const PS_CAT_ICON_BASE = 'https://play.pokemonshowdown.com/sprites/categories';
	const MOD_ALIASES = { dgwg: 'dontgamblewithgiratina' };
	const MULTIPLIERS = [0.25, 0.5, 0.67, 1, 1.1, 1.2, 1.3, 1.33, 1.4, 1.5, 2];

	const fallbackDh2Mods = [
		'toho', 'deltamon', 'megasforallyou', 'roulettemons', 'gen9crossoverchaos',
		'gen9fe', 'gen9dlc1', 'gen9dlc2', 'gen9prevo', 'stereotypes', 'feuu',
		'clover', 'vgc', 'cap',
	];

	const CHART = {
		Normal: { Rock: 0.5, Ghost: 0, Steel: 0.5 },
		Fire: { Fire: 0.5, Water: 0.5, Grass: 2, Ice: 2, Bug: 2, Rock: 0.5, Dragon: 0.5, Steel: 2 },
		Water: { Fire: 2, Water: 0.5, Grass: 0.5, Ground: 2, Rock: 2, Dragon: 0.5 },
		Electric: { Water: 2, Electric: 0.5, Grass: 0.5, Ground: 0, Flying: 2, Dragon: 0.5 },
		Grass: { Fire: 0.5, Water: 2, Grass: 0.5, Poison: 0.5, Ground: 2, Flying: 0.5, Bug: 0.5, Rock: 2, Dragon: 0.5, Steel: 0.5 },
		Ice: { Fire: 0.5, Water: 0.5, Grass: 2, Ice: 0.5, Ground: 2, Flying: 2, Dragon: 2, Steel: 0.5 },
		Fighting: { Normal: 2, Ice: 2, Poison: 0.5, Flying: 0.5, Psychic: 0.5, Bug: 0.5, Rock: 2, Ghost: 0, Dark: 2, Steel: 2, Fairy: 0.5 },
		Poison: { Grass: 2, Poison: 0.5, Ground: 0.5, Rock: 0.5, Ghost: 0.5, Steel: 0, Fairy: 2 },
		Ground: { Fire: 2, Electric: 2, Grass: 0.5, Poison: 2, Flying: 0, Bug: 0.5, Rock: 2, Steel: 2 },
		Flying: { Electric: 0.5, Grass: 2, Fighting: 2, Bug: 2, Rock: 0.5, Steel: 0.5 },
		Psychic: { Fighting: 2, Poison: 2, Psychic: 0.5, Dark: 0, Steel: 0.5 },
		Bug: { Fire: 0.5, Grass: 2, Fighting: 0.5, Poison: 0.5, Flying: 0.5, Psychic: 2, Ghost: 0.5, Dark: 2, Steel: 0.5, Fairy: 0.5 },
		Rock: { Fire: 2, Ice: 2, Fighting: 0.5, Ground: 0.5, Flying: 2, Bug: 2, Steel: 0.5 },
		Ghost: { Normal: 0, Psychic: 2, Ghost: 2, Dark: 0.5 },
		Dragon: { Dragon: 2, Steel: 0.5, Fairy: 0 },
		Dark: { Fighting: 0.5, Psychic: 2, Ghost: 2, Dark: 0.5, Fairy: 0.5 },
		Steel: { Fire: 0.5, Water: 0.5, Electric: 0.5, Ice: 2, Rock: 2, Steel: 0.5, Fairy: 2 },
		Fairy: { Fire: 0.5, Fighting: 2, Poison: 0.5, Dragon: 2, Dark: 2, Steel: 0.5 },
	};

	const toId = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
	const esc = s => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
	const unquote = s => String(s || '').trim().replace(/^["'`]|["'`]$/g, '').replace(/\\(["'`n])/g, (_, c) => (c === 'n' ? ' ' : c));
	const toModSlug = s => {
		const cleaned = String(s || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
		return MOD_ALIASES[cleaned] || MOD_ALIASES[toId(cleaned)] || cleaned;
	};
	const trunc14 = s => {
		const str = String(s || '');
		return str.length > 14 ? str.slice(0, 14) + '…' : str;
	};
	const toBoxSlug = name =>
		String(name || '')
			.trim()
			.toLowerCase()
			.replace(/\s*\(([^)]+)\)\s*/g, '-$1')
			.replace(/[^a-z0-9-]+/g, '-')
			.replace(/-+/g, '-')
			.replace(/^-|-$/g, '');

	const loadState = () => {
		try { return JSON.parse(localStorage.getItem(STATE_KEY) || '{}') || {}; } catch { return {}; }
	};
	const saveState = obj => {
		try { localStorage.setItem(STATE_KEY, JSON.stringify(obj)); } catch {}
	};
	const isOpenSaved = () => {
		try { return localStorage.getItem(OPEN_KEY) === '1'; } catch { return false; }
	};
	const setOpenSaved = open => {
		try { localStorage.setItem(OPEN_KEY, open ? '1' : '0'); } catch {}
	};

	const idbGet = k => new Promise(res => {
		try {
			const req = indexedDB.open('thm_mod_cache', 1);
			req.onupgradeneeded = e => e.target.result.createObjectStore('kv');
			req.onsuccess = e => {
				const tx = e.target.result.transaction('kv', 'readonly');
				const g = tx.objectStore('kv').get(k);
				g.onsuccess = () => res(g.result || null);
				g.onerror = () => res(null);
			};
			req.onerror = () => res(null);
		} catch { res(null); }
	});

	const idbSet = (k, v) => new Promise(res => {
		try {
			const req = indexedDB.open('thm_mod_cache', 1);
			req.onupgradeneeded = e => e.target.result.createObjectStore('kv');
			req.onsuccess = e => {
				const tx = e.target.result.transaction('kv', 'readwrite');
				tx.objectStore('kv').put(v, k);
				tx.oncomplete = () => res(true);
				tx.onerror = () => res(false);
			};
			req.onerror = () => res(false);
		} catch { res(false); }
	});

	const fetchDh2ModList = async () => {
		const cached = await idbGet('dh2_mods_list_v1');
		if (Array.isArray(cached) && cached.length) return cached;
		try {
			const r = await fetch('https://api.github.com/repos/scoopapa/DH2/contents/data/mods');
			if (r.ok) {
				const arr = await r.json();
				if (Array.isArray(arr)) {
					const dirs = arr.filter(x => x && x.type === 'dir' && x.name).map(x => x.name);
					if (dirs.length) {
						await idbSet('dh2_mods_list_v1', dirs);
						return dirs;
					}
				}
			}
		} catch {}
		return fallbackDh2Mods;
	};

	const parseBlocks = txt => {
		const lines = String(txt || '').split('\n');
		const blocks = [];
		let curKey = null, curLines = [], depth = 0, inObj = false;
		for (const line of lines) {
			if (!inObj) {
				const m = line.match(/^\s*["']?([a-zA-Z0-9_-]+)["']?\s*:\s*\{(.*)$/);
				if (m) {
					curKey = m[1];
					curLines = [m[2]];
					depth = 1 + (m[2].match(/\{/g) || []).length - (m[2].match(/\}/g) || []).length;
					if (depth <= 0) {
						blocks.push([curKey, curLines.join('\n')]);
						curKey = null; curLines = []; depth = 0; inObj = false;
					} else inObj = true;
				}
			} else {
				curLines.push(line);
				depth += (line.match(/\{/g) || []).length - (line.match(/\}/g) || []).length;
				if (depth <= 0) {
					blocks.push([curKey, curLines.join('\n')]);
					curKey = null; curLines = []; depth = 0; inObj = false;
				}
			}
		}
		return blocks;
	};

	const getStr = (body, prop) => {
		const rx = new RegExp('\\b' + prop + '\\s*:\\s*(["\'`])((?:\\\\.|(?!\\1)[\\s\\S])*)\\1');
		const m = body.match(rx);
		return m ? unquote(m[1] + m[2] + m[1]) : '';
	};

	const fetchOptional = async url => {
		try {
			const r = await fetch(url);
			return r.ok ? await r.text() : '';
		} catch { return ''; }
	};

	const parseLearnsetsTxt = txt => {
		const map = new Map();
		for (const [rawKey, body] of parseBlocks(txt)) {
			const monId = toId(rawKey);
			if (!monId) continue;
			const lm = body.match(/learnset\s*:\s*\{([\s\S]*?)\}/);
			const pool = lm ? lm[1] : body;
			const set = new Set();
			for (const mm of pool.matchAll(/["']?([a-zA-Z0-9_-]+)["']?\s*:/g)) {
				const mid = toId(mm[1]);
				if (mid && mid !== 'learnset') set.add(mid);
			}
			if (set.size) map.set(monId, set);
		}
		return map;
	};

	const parseScriptsLearnMap = txt => {
		const map = new Map();
		if (!txt) return map;
		const lines = txt.split('\n');
		let curMon = null;
		for (const line of lines) {
			const monMatch = line.match(/\b(?:pokemon|species|mon)(?:Id)?\s*===?\s*['"]([a-z0-9-]+)['"]/i);
			if (monMatch) curMon = toId(monMatch[1]);
			if (!curMon) continue;
			for (const m of line.matchAll(/\b(?:moves|learnset|addMove|customMoves)\b[^[\n]*\[([^\]]+)\]/gi)) {
				const set = map.get(curMon) || new Set();
				for (const tok of m[1].split(',')) {
					const mid = toId(tok.replace(/['"]/g, ''));
					if (mid) set.add(mid);
				}
				map.set(curMon, set);
			}
		}
		return map;
	};

	const calcStat = (base, ev, natMult, isHp) => {
		const b = Math.max(1, Number(base) || 80);
		if (isHp) return b === 1 ? 1 : Math.floor(((2 * b + 31 + Math.floor(ev / 4)) * 100) / 100) + 110;
		return Math.floor((Math.floor(((2 * b + 31 + Math.floor(ev / 4)) * 100) / 100) + 5) * natMult);
	};

	const getEff = (moveType, defTypes) =>
		(defTypes || []).reduce((acc, t) => acc * (CHART[moveType]?.[t] ?? 1), 1);

	const mapStatKey = raw => {
		const kl = String(raw || '').toLowerCase();
		if (kl === 'atk' || kl === 'attack') return 'atk';
		if (kl === 'def' || kl === 'defense') return 'def';
		if (kl === 'spa' || kl === 'spatk') return 'spa';
		if (kl === 'spd' || kl === 'spdef') return 'spd';
		if (kl === 'spe' || kl === 'speed') return 'spe';
		return 'hp';
	};

	const parseStatBox = (raw, fallbackKey) => {
		const s = String(raw || '').trim();
		if (!s) return { ev: 0, mult: 1, boost: 0, label: '' };
		const boostMatch = s.match(/(?:^|\s)([+-][1-6])(?=\s|$)/);
		const boost = boostMatch ? Number(boostMatch[1]) : 0;
		const cleaned = s.replace(/(?:^|\s)[+-][1-6](?=\s|$)/g, ' ').trim();
		const m = cleaned.match(/^(\d{1,3})\s*([+-])?\s*(hp|atk|attack|def|defense|spa|spatk|spd|spdef|spe|speed)?([+-])?$/i);
		const key = (m && m[3]) ? mapStatKey(m[3]) : fallbackKey;
		const ev = m ? Math.min(252, Number(m[1]) || 0) : Math.min(252, Number(cleaned.match(/\d{1,3}/)?.[0]) || 0);
		const sign = (m && (m[2] || m[4])) || (/\+$/.test(cleaned) ? '+' : /-$/.test(cleaned) ? '-' : '');
		const mult = key === 'hp' ? 1 : (sign === '+' ? 1.1 : sign === '-' ? 0.9 : 1);
		const statLbl = key === 'hp' ? 'HP' : key === 'atk' ? 'Atk' : key === 'def' ? 'Def' : key === 'spa' ? 'SpA' : key === 'spd' ? 'SpD' : 'Spe';
		const label = `${ev}${mult > 1 ? '+' : mult < 1 ? '-' : ''} ${statLbl}`;
		return { ev, mult, boost, label };
	};

	const parseSide = (raw, item) => {
		let s = String(raw || '').trim();
		const evs = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
		const nat = { hp: 1, atk: 1, def: 1, spa: 1, spd: 1, spe: 1 };
		const boosts = {};
		const evList = [];
		let ab = '';

		s = s
			.replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
			.replace(/(?:^|\s)([+-][1-6])\s*(hp|atk|def|spa|spd|spe)?(?=\s|$)/gi, (_, sg, sk) => {
				const k = mapStatKey(sk || 'atk');
				boosts[k] = Number(sg);
				return ' ';
			})
			.replace(/(\d{1,3})\s*([+-])?\s*(hp|atk|attack|def|defense|spa|spatk|spd|spdef|spe|speed)([+-])?/gi, (_, n, p1, k, p2) => {
				const sk = mapStatKey(k);
				const ev = Math.min(252, Number(n) || 0);
				const gSign = p1 || p2;
				const nm = sk !== 'hp' ? (gSign === '+' ? 1.1 : gSign === '-' ? 0.9 : 1) : 1;
				evs[sk] = ev;
				nat[sk] = nm;
				const lbl = sk === 'hp' ? 'HP' : sk === 'atk' ? 'Atk' : sk === 'def' ? 'Def' : sk === 'spa' ? 'SpA' : sk === 'spd' ? 'SpD' : 'Spe';
				evList.push(`${ev}${nm > 1 ? '+' : nm < 1 ? '-' : ''} ${lbl}`);
				return ' ';
			});

		for (const ak of ['Huge Power', 'Pure Power', 'Adaptability', 'Technician', 'Multiscale', 'Shadow Shield', 'Filter', 'Solid Rock', 'Prism Armor']) {
			if (new RegExp('\\b' + ak + '\\b', 'i').test(s)) {
				ab = ak;
				s = s.replace(new RegExp('\\b' + ak + '\\b', 'gi'), ' ');
			}
		}

		return { evs, nat, boosts, evList, item, ab, mon: s.replace(/\s+/g, ' ').trim() };
	};

	const ensureVanilla = async () => {
		if (!window.__pmDex) window.__pmDex = await (await fetch(DEX_BASE + 'pokedex-main.json')).json();
		if (!window.__pmMoves) window.__pmMoves = await (await fetch(DEX_BASE + 'moves-main.json')).json();
		return {
			mons: window.__pmDex,
			moves: window.__pmMoves,
			modMonIds: new Set(),
			learnsets: new Map(),
			label: 'Base',
			modSlug: '',
		};
	};

	const loadPool = async rawMod => {
		const base = await ensureVanilla();
		const ms = toModSlug(rawMod);
		if (!ms || ms === 'base' || ms === 'vanilla') return base;

		window.__pmModCacheV3 = window.__pmModCacheV3 || {};
		if (window.__pmModCacheV3[ms]) return window.__pmModCacheV3[ms];

		let modSlug = ms;
		let [dexTxt, movTxt, lrnTxt, scrTxt] = await Promise.all([
			fetchOptional(`${DH2_BASE}${ms}/pokedex.ts`),
			fetchOptional(`${DH2_BASE}${ms}/moves.ts`),
			fetchOptional(`${DH2_BASE}${ms}/learnsets.ts`),
			fetchOptional(`${DH2_BASE}${ms}/scripts.ts`),
		]);
		if (!dexTxt && !movTxt) {
			[dexTxt, movTxt, lrnTxt, scrTxt] = await Promise.all([
				fetchOptional(`${MAIN_BASE}${ms}/pokedex.ts`),
				fetchOptional(`${MAIN_BASE}${ms}/moves.ts`),
				fetchOptional(`${MAIN_BASE}${ms}/learnsets.ts`),
				fetchOptional(`${MAIN_BASE}${ms}/scripts.ts`),
			]);
			modSlug = '';
		}
		if (!dexTxt && !movTxt) throw new Error(`Mod not found: ${ms}`);

		const modMonIds = new Set();
		const mons = Object.assign({}, base.mons);
		for (const [rawKey, body] of parseBlocks(dexTxt)) {
			const id = toId(rawKey);
			if (!id) continue;
			const nameM = body.match(/name\s*:\s*["']([^"']+)["']/);
			const baseSpM = body.match(/baseSpecies\s*:\s*["']([^"']+)["']/);
			const inheritM = body.match(/inherit\s*:\s*(true|false)/);
			const typesM = body.match(/types\s*:\s*\[([^\]]+)\]/);
			const statsM = body.match(/baseStats\s*:\s*\{([\s\S]*?)\}/);
			const abilM = body.match(/abilities\s*:\s*\{([\s\S]*?)\}/);
			const shouldInherit = (inheritM && inheritM[1] === 'true') || !!baseSpM;
			const parentId = baseSpM ? toId(baseSpM[1]) : id;
			const parent = mons[parentId] || mons[id] || base.mons[parentId] || base.mons[id] || {};

			const statVals = {};
			if (statsM) {
				for (const k of ['hp', 'atk', 'def', 'spa', 'spd', 'spe']) {
					const mm = statsM[1].match(new RegExp(`["']?${k}["']?\\s*:\\s*(\\d+)`));
					if (mm) statVals[k] = Number(mm[1]);
				}
			}
			const abils = {};
			if (abilM) {
				for (const am of abilM[1].matchAll(/["']?([0-9HS])["']?\s*:\s*["']([^"']+)["']/g)) {
					abils[am[1]] = am[2];
				}
			}
			const types = typesM
				? typesM[1].split(',').map(x => x.trim().replace(/["']/g, '')).filter(Boolean)
				: (shouldInherit && parent.types ? parent.types : ['Normal']);

			const entry = {
				id,
				name: (nameM && nameM[1]) || (shouldInherit && parent.name) || rawKey,
				types,
				baseStats: Object.assign({ hp: 80, atk: 80, def: 80, spa: 80, spd: 80, spe: 80 }, shouldInherit && parent.baseStats ? parent.baseStats : {}, statVals),
				abilities: Object.keys(abils).length ? abils : (shouldInherit && parent.abilities ? parent.abilities : {}),
			};
			mons[id] = entry;
			modMonIds.add(id);
			const nid = toId(entry.name);
			if (nid && !mons[nid]) mons[nid] = entry;
		}

		const moves = Object.assign({}, base.moves);
		for (const [rawKey, body] of parseBlocks(movTxt)) {
			const id = toId(rawKey);
			if (!id) continue;
			const prev = moves[id] || base.moves[id] || {};
			const nameVal = getStr(body, 'name');
			const typeVal = getStr(body, 'type');
			const catVal = getStr(body, 'category');
			const bpM = body.match(/\bbasePower\s*:\s*(\d+)/);
			const entry = {
				id,
				name: nameVal || prev.name || rawKey,
				type: typeVal || prev.type || 'Normal',
				category: catVal || prev.category || (bpM && Number(bpM[1]) > 0 ? 'Physical' : 'Status'),
				basePower: bpM ? Number(bpM[1]) : (prev.basePower ?? 0),
			};
			moves[id] = entry;
			const nid = toId(entry.name);
			if (nid && !moves[nid]) moves[nid] = entry;
		}

		const learnsets = parseLearnsetsTxt(lrnTxt);
		const scriptMoves = parseScriptsLearnMap(scrTxt);
		for (const [k, s] of scriptMoves.entries()) {
			const cur = learnsets.get(k) || new Set();
			for (const m of s) cur.add(m);
			learnsets.set(k, cur);
		}

		const result = { mons, moves, modMonIds, learnsets, label: ms, modSlug };
		window.__pmModCacheV3[ms] = result;
		return result;
	};

	const findMon = (pool, q) => {
		const k = toId(q);
		if (!k) return null;
		if (pool[k]) return pool[k];
		for (const [ek, v] of Object.entries(pool)) {
			if (v && typeof v === 'object' && (toId(v.name) === k || ek.startsWith(k))) return v;
		}
		return null;
	};

	const buildSpriteUrls = (monObj, pool, fallbackQuery) => {
		const slug = toId((monObj && (monObj.id || monObj.name)) || fallbackQuery);
		if (!slug) return [];
		const urls = [];
		const isModMon = !!(pool && pool.modMonIds && pool.modMonIds.has(slug));
		if (pool && pool.modSlug && isModMon) {
			urls.push(`${DH2_BASE}${encodeURIComponent(pool.modSlug)}/sprites/icons/${slug}.png`);
			urls.push(`${DH2_BASE}${encodeURIComponent(pool.modSlug)}/sprites/front/${slug}.png`);
		}
		const boxSlug = toBoxSlug((monObj && monObj.name) || fallbackQuery);
		if (boxSlug) urls.push(`${BOX_SPR_BASE}/${boxSlug}.png`);
		urls.push(`${PS_ICON_BASE}${slug}.png`);
		return urls;
	};

	const setSpriteImg = (img, monObj, pool, fallbackQuery) => {
		if (!img) return;
		const urls = buildSpriteUrls(monObj, pool, fallbackQuery);
		if (!urls.length) {
			img.removeAttribute('src');
			img.style.visibility = 'hidden';
			return;
		}
		let idx = 0;
		img.style.visibility = 'visible';
		img.onerror = () => {
			idx += 1;
			if (idx < urls.length) img.src = urls[idx];
			else img.style.visibility = 'hidden';
		};
		img.src = urls[0];
	};

	const attachTypeableDropdown = (input, getItems, onSelect, opts = {}) => {
		const menu = document.createElement('div');
		menu.className = 'pm-co-menu';
		menu.setAttribute('role', 'listbox');
		document.body.appendChild(menu);

		let items = [];
		let activeIdx = -1;
		let isOpen = false;

		const positionMenu = () => {
			const anchor = (opts.anchorEl && opts.anchorEl()) || input;
			const r = anchor.getBoundingClientRect();
			const inputRect = input.getBoundingClientRect();
			const maxH = 250;
			const spaceBelow = window.innerHeight - r.bottom - 8;
			const h = Math.min(maxH, Math.max(96, spaceBelow));
			const w = opts.fullBoxWidth ? Math.max(240, r.width) : Math.max(130, inputRect.width);
			const left = opts.fullBoxWidth ? r.left : inputRect.left;
			const top = opts.belowInput ? inputRect.bottom + 2 : r.bottom + 2;
			menu.style.left = Math.max(6, Math.min(window.innerWidth - w - 6, left)) + 'px';
			menu.style.width = w + 'px';
			menu.style.maxHeight = h + 'px';
			if (!opts.belowInput && spaceBelow < 120 && r.top > h + 8) {
				menu.style.top = (r.top - h - 2) + 'px';
			} else {
				menu.style.top = top + 'px';
			}
		};

		const highlight = idx => {
			const rows = menu.querySelectorAll('.pm-co-opt');
			rows.forEach(row => row.classList.remove('is-active'));
			if (idx < 0 || idx >= rows.length) {
				activeIdx = -1;
				return;
			}
			activeIdx = idx;
			const el = rows[idx];
			el.classList.add('is-active');
			el.scrollIntoView({ block: 'nearest' });
		};

		const pickItem = item => {
			if (!item) return;
			input.value = item.value;
			closeMenu();
			input.dispatchEvent(new Event('input', { bubbles: true }));
			input.dispatchEvent(new Event('change', { bubbles: true }));
			if (typeof onSelect === 'function') onSelect(item);
		};

		const focusNextField = () => {
			const box = document.getElementById(ID);
			if (!box) return;
			const focusables = [...box.querySelectorAll('input:not([type="checkbox"]),select,button')].filter(
				el => el.offsetParent !== null && !el.disabled
			);
			const idx = focusables.indexOf(input);
			if (idx !== -1 && idx + 1 < focusables.length) {
				focusables[idx + 1].focus();
			}
		};

		const render = (forceAll = false) => {
			const q = String(input.value || '').trim().toLowerCase();
			const all = getItems() || [];
			const filtered = forceAll || !q
				? all
				: all.filter(it => {
					const v = String(it.value || '').toLowerCase();
					const search = String(it.search || it.sub || '').toLowerCase();
					return v.includes(q) || toId(v).includes(toId(q)) || search.includes(q);
				});
			items = filtered.slice(0, opts.maxItems || 160);
			if (!items.length) {
				menu.innerHTML = '<div class="pm-co-empty">No matches</div>';
				menu.style.display = 'block';
				positionMenu();
				activeIdx = -1;
				return;
			}
			menu.innerHTML = items.map((it, i) => {
				if (opts.customRow) {
					return `<div class="pm-co-opt${i === 0 ? ' is-active' : ''}" role="option" data-i="${i}">${opts.customRow(it)}</div>`;
				}
				const iconHtml = it.iconUrl
					? `<img class="pm-co-ico" src="${esc(it.iconUrl)}" alt="" onerror="this.style.display='none'">`
					: '';
				const subHtml = it.sub ? `<span class="pm-co-sub">${esc(it.sub)}</span>` : '';
				return `<div class="pm-co-opt${i === 0 ? ' is-active' : ''}" role="option" data-i="${i}">${iconHtml}<span>${esc(it.label || it.value)}</span>${subHtml}</div>`;
			}).join('');
			menu.style.display = 'block';
			positionMenu();
			activeIdx = 0;

			menu.querySelectorAll('.pm-co-opt').forEach(el => {
				el.onmousedown = e => {
					e.preventDefault();
					e.stopPropagation();
					pickItem(items[Number(el.dataset.i)]);
				};
				el.onmousemove = () => highlight(Number(el.dataset.i));
			});
		};

		const openMenu = (forceAll = false) => {
			isOpen = true;
			render(forceAll);
		};

		const closeMenu = () => {
			isOpen = false;
			activeIdx = -1;
			menu.style.display = 'none';
		};

		input.addEventListener('focus', () => openMenu(true));
		input.addEventListener('click', () => openMenu(true));
		input.addEventListener('input', () => openMenu(false));
		input.addEventListener('blur', () => setTimeout(closeMenu, 130));
		input.addEventListener('keydown', e => {
			if (e.key === 'ArrowDown') {
				e.preventDefault();
				e.stopPropagation();
				if (!isOpen) openMenu(false);
				else if (items.length) highlight((activeIdx + 1) % items.length);
			} else if (e.key === 'ArrowUp') {
				e.preventDefault();
				e.stopPropagation();
				if (!isOpen) openMenu(false);
				else if (items.length) highlight((activeIdx - 1 + items.length) % items.length);
			} else if (e.key === 'Tab' && isOpen && activeIdx >= 0 && items[activeIdx]) {
				e.preventDefault();
				e.stopPropagation();
				pickItem(items[activeIdx]);
				focusNextField();
			} else if (e.key === 'Enter' && isOpen && activeIdx >= 0 && items[activeIdx]) {
				e.preventDefault();
				e.stopPropagation();
				pickItem(items[activeIdx]);
			} else if (e.key === 'Escape' && isOpen) {
				e.preventDefault();
				e.stopPropagation();
				closeMenu();
			}
		});

		const onViewportChange = () => { if (isOpen) positionMenu(); };
		window.addEventListener('resize', onViewportChange);
		window.addEventListener('scroll', onViewportChange, true);

		return {
			refresh: () => { if (isOpen) render(false); },
			close: closeMenu,
			destroy: () => {
				window.removeEventListener('resize', onViewportChange);
				window.removeEventListener('scroll', onViewportChange, true);
				menu.remove();
			},
		};
	};

	const closeOverlay = () => {
		setOpenSaved(false);
		if (window.__pmCalcOvClean) {
			try { window.__pmCalcOvClean(); } catch {}
			window.__pmCalcOvClean = null;
		}
		document.getElementById(STYLE_ID)?.remove();
		document.getElementById(ID)?.remove();
	};

	const openOverlay = async () => {
		if (!document.body) return;
		if (document.getElementById(ID)) {
			document.getElementById(ID).style.display = 'flex';
			setOpenSaved(true);
			return;
		}
		setOpenSaved(true);
		let st = loadState();
		const dh2List = await fetchDh2ModList();

		let atkPoolData = { mons: {}, moves: {}, modMonIds: new Set(), learnsets: new Map(), label: 'Base', modSlug: '' };
		let defPoolData = { mons: {}, moves: {}, modMonIds: new Set(), learnsets: new Map(), label: 'Base', modSlug: '' };

		const styleTag = document.createElement('style');
		styleTag.id = STYLE_ID;
		styleTag.textContent =
			`#${ID},#${ID} *{box-sizing:border-box;min-width:0}` +
			`#${ID} input,#${ID} button{font-family:inherit;font-size:11.5px}` +
			`#${ID} .pm-co-rsz{position:absolute;width:12px;height:12px;z-index:2}` +
			`#${ID} .pm-co-rsz-se{right:0;bottom:0;cursor:nwse-resize}` +
			`#${ID} .pm-co-rsz-sw{left:0;bottom:0;cursor:nesw-resize}` +
			`#${ID} .pm-co-rsz-ne{right:0;top:0;cursor:nesw-resize}` +
			`#${ID} .pm-co-rsz-nw{left:0;top:0;cursor:nwse-resize}` +
			`.pm-co-menu{display:none;position:fixed;z-index:2147483647;background:#12151a;border:1px solid #525d70;border-radius:4px;overflow-y:auto;box-shadow:0 8px 22px rgba(0,0,0,.65);font-family:monospace;font-size:11px}` +
			`.pm-co-opt{display:flex;align-items:center;gap:5px;padding:4px 7px;cursor:pointer;color:#e6edf3;border-bottom:1px solid #1e232c;white-space:nowrap}` +
			`.pm-co-opt img.pm-co-ico{width:20px;height:20px;object-fit:contain;flex:0 0 auto;image-rendering:pixelated}` +
			`.pm-co-opt img.pm-co-tico{width:22px;height:9.6px;object-fit:contain;flex:0 0 auto;image-rendering:pixelated}` +
			`.pm-co-opt img.pm-co-badge{width:24px;height:10.5px;object-fit:contain;flex:0 0 auto;image-rendering:pixelated}` +
			`.pm-co-opt .pm-co-mon{width:11ch;max-width:14ch;flex:0 0 11ch;overflow:hidden;text-overflow:ellipsis}` +
			`.pm-co-opt .pm-co-types{display:inline-flex;align-items:center;gap:2px;flex:0 0 auto}` +
			`.pm-co-opt .pm-co-abis{flex:1 1 auto;color:#b8c4d4;overflow:hidden;text-overflow:ellipsis}` +
			`.pm-co-opt .pm-co-stats{flex:0 0 auto;color:#ffcc66;font-size:10px}` +
			`.pm-co-opt .pm-co-sub{margin-left:auto;color:#8c98aa;font-size:10px}` +
			`.pm-co-opt.is-active{background:#253449;color:#ffcc66}` +
			`.pm-co-empty{padding:6px 8px;color:#8c98aa}`;
		document.head.appendChild(styleTag);

		const box = document.createElement('div');
		box.id = ID;
		const initW = Math.max(360, Math.min(window.innerWidth - 24, Number(st.width) || 560));
		const initH = Math.max(260, Math.min(window.innerHeight - 24, Number(st.height) || 0));
		const posCss = typeof st.left === 'number' && typeof st.top === 'number'
			? `left:${Math.max(0, st.left)}px;top:${Math.max(0, st.top)}px;right:auto;`
			: 'top:64px;right:18px;';
		const hCss = initH ? `height:${initH}px;` : '';
		box.style.cssText =
			`position:fixed;${posCss}width:${initW}px;${hCss}min-width:360px;min-height:260px;` +
			`max-width:calc(100vw - 12px);max-height:calc(100vh - 12px);z-index:2147483647;` +
			`background:#181b20;color:#e6edf3;border:1px solid #454d59;border-radius:6px;padding:10px;` +
			`font-family:monospace;font-size:12px;box-shadow:0 8px 24px rgba(0,0,0,.6);overflow:auto;display:flex;flex-direction:column`;

		box.innerHTML =
			`<div class="pm-co-rsz pm-co-rsz-nw" data-dir="nw"></div>` +
			`<div class="pm-co-rsz pm-co-rsz-ne" data-dir="ne"></div>` +
			`<div class="pm-co-rsz pm-co-rsz-sw" data-dir="sw"></div>` +
			`<div class="pm-co-rsz pm-co-rsz-se" data-dir="se"></div>` +
			`<div id="pm-co-h" style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;color:#ffcc66;font-weight:bold;cursor:move;user-select:none">` +
				`<span>Universal Damage Calc</span>` +
				`<button id="pm-co-x" type="button" style="background:#2b303a;color:#fff;border:1px solid #555;border-radius:3px;padding:1px 7px;cursor:pointer;flex:0 0 auto">&#10005;</button>` +
			`</div>` +
			`<div id="pm-co-body" style="display:grid;gap:6px;width:100%;flex:1 1 auto;align-content:start">` +
				`<div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) auto;gap:5px">` +
					`<input id="pm-co-mod" placeholder="Mod (base, deltamon, dgwg...)" autocomplete="off" style="width:100%;background:#0f1216;color:#fff;border:1px solid #454d59;border-radius:3px;padding:4px 6px">` +
					`<input id="pm-co-dmod" placeholder="Def Mod (same)" autocomplete="off" style="width:100%;background:#0f1216;color:#fff;border:1px solid #454d59;border-radius:3px;padding:4px 6px">` +
					`<button id="pm-co-ld" type="button" style="background:#243247;color:#a9d1ff;border:1px solid #5c85bd;border-radius:3px;padding:4px 8px;cursor:pointer;font-weight:bold">Load</button>` +
				`</div>` +
				`<div id="pm-co-mon-row" style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:5px;align-items:center">` +
					`<div id="pm-co-atk-wrap" style="display:flex;align-items:center;gap:5px;background:#0f1216;border:1px solid #454d59;border-radius:3px;padding:2px 5px">` +
						`<img id="pm-co-atk-spr" alt="" style="width:28px;height:28px;object-fit:contain;image-rendering:pixelated;flex:0 0 auto;visibility:hidden">` +
						`<input id="pm-co-atk" placeholder="Attacker" autocomplete="off" style="width:100%;background:transparent;color:#fff;border:0;outline:none;padding:2px 0">` +
					`</div>` +
					`<div id="pm-co-def-wrap" style="display:flex;align-items:center;gap:5px;background:#0f1216;border:1px solid #454d59;border-radius:3px;padding:2px 5px">` +
						`<img id="pm-co-def-spr" alt="" style="width:28px;height:28px;object-fit:contain;image-rendering:pixelated;flex:0 0 auto;visibility:hidden">` +
						`<input id="pm-co-def" placeholder="Defender" autocomplete="off" style="width:100%;background:transparent;color:#fff;border:0;outline:none;padding:2px 0">` +
					`</div>` +
				`</div>` +
				`<div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:5px">` +
					`<div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:4px">` +
						`<input id="pm-co-ev-atk" placeholder="Atk (252+)" style="width:100%;background:#0f1216;color:#fff;border:1px solid #454d59;border-radius:3px;padding:4px 6px">` +
						`<input id="pm-co-ev-spa" placeholder="SpA (252+)" style="width:100%;background:#0f1216;color:#fff;border:1px solid #454d59;border-radius:3px;padding:4px 6px">` +
					`</div>` +
					`<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px">` +
						`<input id="pm-co-ev-hp" placeholder="HP (252)" style="width:100%;background:#0f1216;color:#fff;border:1px solid #454d59;border-radius:3px;padding:4px 5px">` +
						`<input id="pm-co-ev-def" placeholder="Def" style="width:100%;background:#0f1216;color:#fff;border:1px solid #454d59;border-radius:3px;padding:4px 5px">` +
						`<input id="pm-co-ev-spd" placeholder="SpD" style="width:100%;background:#0f1216;color:#fff;border:1px solid #454d59;border-radius:3px;padding:4px 5px">` +
					`</div>` +
				`</div>` +
				`<input id="pm-co-mv" placeholder="Move (learnset filtered)" autocomplete="off" style="width:100%;background:#0f1216;color:#fff;border:1px solid #454d59;border-radius:3px;padding:4px 6px">` +
				`<div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:5px">` +
					`<input id="pm-co-mult" placeholder="1" autocomplete="off" style="width:100%;background:#0f1216;color:#fff;border:1px solid #454d59;border-radius:3px;padding:4px 6px">` +
					`<input id="pm-co-ab" placeholder="Ability (optional)" style="width:100%;background:#0f1216;color:#fff;border:1px solid #454d59;border-radius:3px;padding:4px 6px">` +
				`</div>` +
				`<div style="display:flex;flex-wrap:wrap;gap:8px;font-size:11px;color:#a8b2c0">` +
					`<label style="display:inline-flex;align-items:center;gap:3px"><input id="pm-co-rf" type="checkbox">Reflect</label>` +
					`<label style="display:inline-flex;align-items:center;gap:3px"><input id="pm-co-ls" type="checkbox">Light Screen</label>` +
					`<label style="display:inline-flex;align-items:center;gap:3px"><input id="pm-co-av" type="checkbox">Aurora Veil</label>` +
				`</div>` +
				`<div style="display:flex;gap:6px;width:100%">` +
					`<button id="pm-co-go" type="button" style="flex:1 1 auto;background:#1f3b2c;color:#9ff2b5;border:1px solid #6fcf8b;border-radius:3px;padding:5px;font-weight:bold;cursor:pointer">Calc</button>` +
					`<button id="pm-co-cp" type="button" style="flex:0 0 auto;background:#243247;color:#a9d1ff;border:1px solid #5c85bd;border-radius:3px;padding:5px 10px;cursor:pointer">Copy</button>` +
				`</div>` +
				`<div id="pm-co-range" style="text-align:center;padding:6px 4px;font-size:14px;font-weight:bold;color:#ffcc66;letter-spacing:0.5px">-</div>` +
				`<div id="pm-co-out" style="width:100%;background:#0b0d10;border:1px solid #363d49;border-radius:3px;padding:6px;min-height:42px;flex:1 1 auto;white-space:pre-wrap;word-break:break-word;font-size:11px;color:#9bbce0">Ready. Select a mod and click Load (Alt+C to toggle).</div>` +
			`</div>`;
		document.body.appendChild(box);

		const g = idName => document.getElementById(idName);
		const fields = ['mod', 'dmod', 'atk', 'def', 'ev-atk', 'ev-spa', 'ev-hp', 'ev-def', 'ev-spd', 'mv', 'mult', 'ab'];
		fields.forEach(k => { if (st[k] !== undefined) g('pm-co-' + k).value = st[k]; });
		if (!g('pm-co-mult').value) g('pm-co-mult').value = '1';
		['rf', 'ls', 'av'].forEach(k => { if (st[k]) g('pm-co-' + k).checked = true; });

		let calcTimer = null;
		const scheduleCalc = (delay = 120) => {
			clearTimeout(calcTimer);
			calcTimer = setTimeout(() => runCalc(true), delay);
		};

		const syncSprites = () => {
			const atkMon = findMon(atkPoolData.mons, g('pm-co-atk').value);
			const defMon = findMon(defPoolData.mons, g('pm-co-def').value);
			setSpriteImg(g('pm-co-atk-spr'), atkMon, atkPoolData, g('pm-co-atk').value);
			setSpriteImg(g('pm-co-def-spr'), defMon, defPoolData, g('pm-co-def').value);
		};

		const sync = e => {
			const patch = {};
			fields.forEach(k => { patch[k] = g('pm-co-' + k).value; });
			['rf', 'ls', 'av'].forEach(k => { patch[k] = g('pm-co-' + k).checked; });
			st = Object.assign({}, st, patch);
			saveState(st);
			syncSprites();
			const targetId = e && e.target && e.target.id;
			if (targetId === 'pm-co-mv' || targetId === 'pm-co-mult') {
				scheduleCalc(targetId === 'pm-co-mult' ? 40 : 120);
			}
		};
		box.addEventListener('input', sync);
		box.addEventListener('change', sync);

		const modItems = () => [
			{ value: 'base', label: 'base', sub: 'Vanilla' },
			...dh2List.map(m => ({ value: m, label: m, sub: 'DH2' })),
		];

		const buildMonItems = pool => {
			const seen = new Set();
			const modEntries = [];
			const vanillaEntries = [];
			for (const [k, v] of Object.entries(pool.mons || {})) {
				if (!v || !v.name || seen.has(v.name)) continue;
				seen.add(v.name);
				const slug = toId(v.id || k);
				const isMod = !!(pool.modMonIds && pool.modMonIds.has(slug));
				const bs = v.baseStats || {};
				const statsStr = `${bs.hp ?? 80}/${bs.atk ?? 80}/${bs.def ?? 80}/${bs.spa ?? 80}/${bs.spd ?? 80}/${bs.spe ?? 80}`;
				const abList = Object.values(v.abilities || {}).filter(Boolean).slice(0, 3).join('/');
				const types = Array.isArray(v.types) && v.types.length ? v.types : ['Normal'];
				const item = {
					value: v.name,
					monShort: trunc14(v.name),
					types,
					typesSearch: types.join(' '),
					abList,
					statsStr,
					iconUrl: isMod && pool.modSlug
						? `${DH2_BASE}${encodeURIComponent(pool.modSlug)}/sprites/icons/${slug}.png`
						: `${BOX_SPR_BASE}/${toBoxSlug(v.name)}.png`,
					search: `${v.name} ${types.join(' ')} ${abList}`,
				};
				if (isMod) modEntries.push(item);
				else vanillaEntries.push(item);
			}
			modEntries.sort((a, b) => a.value.localeCompare(b.value));
			vanillaEntries.sort((a, b) => a.value.localeCompare(b.value));
			return modEntries.concat(vanillaEntries);
		};

		const buildMoveItems = pool => {
			const monObj = findMon(pool.mons, g('pm-co-atk').value);
			const monId = toId((monObj && (monObj.id || monObj.name)) || g('pm-co-atk').value);
			const learnSet = pool.learnsets && monId ? pool.learnsets.get(monId) : null;
			const seen = new Set();
			const out = [];
			for (const v of Object.values(pool.moves || {})) {
				if (!v || !v.name || seen.has(v.name)) continue;
				seen.add(v.name);
				const mid = toId(v.id || v.name);
				if (learnSet && learnSet.size && !learnSet.has(mid)) continue;
				const type = v.type || 'Normal';
				const cat = v.category || 'Physical';
				out.push({
					value: v.name,
					label: v.name,
					type,
					cat,
					bp: v.basePower || 0,
					sub: v.basePower ? `${type} · ${cat} · ${v.basePower} BP` : `${type} · ${cat}`,
				});
			}
			out.sort((a, b) => a.value.localeCompare(b.value));
			return out;
		};

		const multItems = () => MULTIPLIERS.map(m => ({ value: String(m), label: String(m), sub: `${m}x` }));

		const monRow = it => {
			const tIcons = (it.types || [])
				.map(t => `<img class="pm-co-tico" src="${PS_TYPE_ICON_BASE}/${esc(t)}.png" alt="${esc(t)}" onerror="this.style.display='none'">`)
				.join('');
			return (
				`${it.iconUrl ? `<img class="pm-co-ico" src="${esc(it.iconUrl)}" alt="" onerror="this.style.display='none'">` : ''}` +
				`<span class="pm-co-mon">${esc(it.monShort)}</span>` +
				`<span class="pm-co-types">${tIcons}</span>` +
				`<span class="pm-co-abis">${esc(it.abList)}</span>` +
				`<span class="pm-co-stats">${esc(it.statsStr)}</span>`
			);
		};

		const moveRow = it =>
			`<img class="pm-co-badge" src="${PS_TYPE_ICON_BASE}/${esc(it.type)}.png" alt="${esc(it.type)}" onerror="this.style.display='none'">` +
			`<img class="pm-co-badge" src="${PS_CAT_ICON_BASE}/${esc(it.cat)}.png" alt="${esc(it.cat)}" onerror="this.style.display='none'">` +
			`<span>${esc(it.label)}</span>` +
			`<span class="pm-co-sub">${it.bp ? `${esc(it.bp)} BP` : esc(it.cat)}</span>`;

		const ddMod = attachTypeableDropdown(g('pm-co-mod'), modItems);
		const ddDMod = attachTypeableDropdown(g('pm-co-dmod'), modItems);
		const ddAtk = attachTypeableDropdown(g('pm-co-atk'), () => buildMonItems(atkPoolData), () => {
			syncSprites();
			ddMv.refresh();
		}, { anchorEl: () => g('pm-co-mon-row'), fullBoxWidth: true, customRow: monRow });

		const ddDef = attachTypeableDropdown(g('pm-co-def'), () => buildMonItems(defPoolData), syncSprites, {
			anchorEl: () => g('pm-co-mon-row'),
			fullBoxWidth: true,
			customRow: monRow,
		});

		const ddMv = attachTypeableDropdown(g('pm-co-mv'), () => buildMoveItems(atkPoolData), () => {
			runCalc(true);
		}, { anchorEl: () => g('pm-co-mv'), belowInput: true, customRow: moveRow });

		const ddMult = attachTypeableDropdown(g('pm-co-mult'), multItems, () => {
			runCalc(true);
		});

		let dragMode = null;
		let startX = 0, startY = 0, startRect = null;

		const onMove = e => {
			if (!dragMode || !startRect) return;
			const dx = e.clientX - startX;
			const dy = e.clientY - startY;
			if (dragMode === 'move') {
				const left = Math.max(0, Math.min(window.innerWidth - box.offsetWidth, startRect.left + dx));
				const top = Math.max(0, Math.min(window.innerHeight - box.offsetHeight, startRect.top + dy));
				box.style.right = 'auto';
				box.style.left = left + 'px';
				box.style.top = top + 'px';
				st = Object.assign({}, st, { left, top });
				saveState(st);
				return;
			}
			const minW = 360, minH = 260;
			let left = startRect.left, top = startRect.top, width = startRect.width, height = startRect.height;
			if (dragMode.includes('e')) width = Math.max(minW, Math.min(window.innerWidth - left - 6, startRect.width + dx));
			if (dragMode.includes('s')) height = Math.max(minH, Math.min(window.innerHeight - top - 6, startRect.height + dy));
			if (dragMode.includes('w')) {
				const nextW = Math.max(minW, startRect.width - dx);
				left = Math.max(6, startRect.right - nextW);
				width = startRect.right - left;
			}
			if (dragMode.includes('n')) {
				const nextH = Math.max(minH, startRect.height - dy);
				top = Math.max(6, startRect.bottom - nextH);
				height = startRect.bottom - top;
			}
			box.style.right = 'auto';
			box.style.left = left + 'px';
			box.style.top = top + 'px';
			box.style.width = width + 'px';
			box.style.height = height + 'px';
			st = Object.assign({}, st, { left, top, width, height });
			saveState(st);
		};

		const onUp = () => { dragMode = null; startRect = null; };

		g('pm-co-h').onmousedown = e => {
			if (e.target.id === 'pm-co-x') return;
			dragMode = 'move';
			startX = e.clientX;
			startY = e.clientY;
			startRect = box.getBoundingClientRect();
			e.preventDefault();
		};
		box.querySelectorAll('.pm-co-rsz').forEach(handle => {
			handle.onmousedown = e => {
				if (e.button !== 0) return;
				dragMode = handle.dataset.dir;
				startX = e.clientX;
				startY = e.clientY;
				startRect = box.getBoundingClientRect();
				e.preventDefault();
				e.stopPropagation();
			};
		});

		document.addEventListener('mousemove', onMove);
		document.addEventListener('mouseup', onUp);
		window.__pmCalcOvClean = () => {
			clearTimeout(calcTimer);
			document.removeEventListener('mousemove', onMove);
			document.removeEventListener('mouseup', onUp);
			ddMod.destroy();
			ddDMod.destroy();
			ddAtk.destroy();
			ddDef.destroy();
			ddMv.destroy();
			ddMult.destroy();
		};
		g('pm-co-x').onclick = closeOverlay;

		const loadSelectedMods = async () => {
			const out = g('pm-co-out');
			out.textContent = 'Loading mod data...';
			try {
				atkPoolData = await loadPool(g('pm-co-mod').value);
				defPoolData = g('pm-co-dmod').value.trim() ? await loadPool(g('pm-co-dmod').value) : atkPoolData;
				ddAtk.refresh();
				ddDef.refresh();
				ddMv.refresh();
				syncSprites();
				out.textContent = `Loaded ${atkPoolData.label}${defPoolData.label !== atkPoolData.label ? ' vs. ' + defPoolData.label : ''}.`;
			} catch (err) {
				out.textContent = 'Error: ' + err.message;
			}
		};

		g('pm-co-ld').onclick = loadSelectedMods;

		const runCalc = async (silentMissing = false) => {
			const out = g('pm-co-out');
			const rangeEl = g('pm-co-range');
			if (!silentMissing) out.textContent = 'Calculating...';
			try {
				atkPoolData = await loadPool(g('pm-co-mod').value);
				defPoolData = g('pm-co-dmod').value.trim() ? await loadPool(g('pm-co-dmod').value) : atkPoolData;
				const a = parseSide(g('pm-co-atk').value + ' ' + g('pm-co-ab').value, '');
				const d = parseSide(g('pm-co-def').value, '');

				const evAtk = parseStatBox(g('pm-co-ev-atk').value, 'atk');
				const evSpa = parseStatBox(g('pm-co-ev-spa').value, 'spa');
				const evHp = parseStatBox(g('pm-co-ev-hp').value, 'hp');
				const evDef = parseStatBox(g('pm-co-ev-def').value, 'def');
				const evSpd = parseStatBox(g('pm-co-ev-spd').value, 'spd');

				a.evs.atk = evAtk.ev; a.nat.atk = evAtk.mult; if (evAtk.boost) a.boosts.atk = evAtk.boost;
				a.evs.spa = evSpa.ev; a.nat.spa = evSpa.mult; if (evSpa.boost) a.boosts.spa = evSpa.boost;
				d.evs.hp = evHp.ev; d.nat.hp = evHp.mult;
				d.evs.def = evDef.ev; d.nat.def = evDef.mult; if (evDef.boost) d.boosts.def = evDef.boost;
				d.evs.spd = evSpd.ev; d.nat.spd = evSpd.mult; if (evSpd.boost) d.boosts.spd = evSpd.boost;

				const am = findMon(atkPoolData.mons, a.mon);
				const dm = findMon(defPoolData.mons, d.mon);
				syncSprites();
				if (!am || !dm) {
					if (!silentMissing) out.textContent = 'Mon not found. Click Load after setting Mod.';
					return;
				}
				const mvNameRaw = g('pm-co-mv').value.trim();
				const mvKey = toId(mvNameRaw);
				const mv = atkPoolData.moves[mvKey] || defPoolData.moves[mvKey] || {
					name: mvNameRaw || 'Move',
					type: (am.types || ['Normal'])[0],
					category: 'Physical',
					basePower: 80,
				};
				const isSpec = mv.category === 'Special';
				const ak = isSpec ? 'spa' : 'atk';
				const dk = isSpec ? 'spd' : 'def';

				let aStat = calcStat(am.baseStats?.[ak] ?? 80, a.evs[ak], a.nat[ak], false);
				const dHp = calcStat(dm.baseStats?.hp ?? 80, d.evs.hp, d.nat.hp, true);
				let dStat = calcStat(dm.baseStats?.[dk] ?? 80, d.evs[dk], d.nat[dk], false);

				if (a.boosts[ak]) aStat = a.boosts[ak] > 0 ? Math.floor((aStat * (2 + a.boosts[ak])) / 2) : Math.floor((aStat * 2) / (2 - a.boosts[ak]));
				if (d.boosts[dk]) dStat = d.boosts[dk] > 0 ? Math.floor((dStat * (2 + d.boosts[dk])) / 2) : Math.floor((dStat * 2) / (2 - d.boosts[dk]));

				const abA = a.ab || Object.values(am.abilities || {})[0] || '';
				const abD = d.ab || Object.values(dm.abilities || {})[0] || '';

				if (!isSpec && /huge power|pure power/i.test(abA)) aStat *= 2;
				let bp = mv.basePower || 80;
				if (/technician/i.test(abA) && bp <= 60) bp = Math.floor(bp * 1.5);

				const userMult = Number(String(g('pm-co-mult').value || '1').replace(/x$/i, '')) || 1;
				const eff = getEff(mv.type, dm.types || ['Normal']);
				let mult = (am.types || []).includes(mv.type) ? (/adaptability/i.test(abA) ? 2 : 1.5) : 1;
				mult *= eff * userMult;
				if (/multiscale|shadow shield/i.test(abD) && !d.evs.hp) mult *= 0.5;
				if (/filter|solid rock|prism armor/i.test(abD) && eff > 1) mult *= 0.75;
				if (!isSpec && (g('pm-co-rf').checked || g('pm-co-av').checked)) mult *= 0.5;
				if (isSpec && (g('pm-co-ls').checked || g('pm-co-av').checked)) mult *= 0.5;

				const base = eff && mv.category !== 'Status'
					? Math.floor(Math.floor((42 * bp * aStat) / Math.max(1, dStat)) / 50) + 2
					: 0;
				const minDmg = base ? Math.max(1, Math.floor(base * 0.85 * mult)) : 0;
				const maxDmg = base ? Math.max(1, Math.floor(base * mult)) : 0;

				const fmtSide = (s, mObj, pLbl, evParts) => {
					const parts = [];
					for (const [k, v] of Object.entries(s.boosts)) {
						if (v) parts.push(`${v > 0 ? '+' + v : v} ${k.toUpperCase()}`);
					}
					if (evParts.length) parts.push(evParts.join(' / '));
					if (s.ab) parts.push(s.ab);
					parts.push(mObj.name || s.mon);
					if (pLbl && pLbl !== 'Base') parts.push(`[${pLbl}]`);
					return parts.join(' ');
				};

				const atkEvParts = [g('pm-co-ev-atk').value.trim() ? evAtk.label : '', g('pm-co-ev-spa').value.trim() ? evSpa.label : ''].filter(Boolean);
				const defEvParts = [g('pm-co-ev-hp').value.trim() ? evHp.label : '', g('pm-co-ev-def').value.trim() ? evDef.label : '', g('pm-co-ev-spd').value.trim() ? evSpd.label : ''].filter(Boolean);

				const minPct = ((minDmg / dHp) * 100).toFixed(1);
				const maxPct = ((maxDmg / dHp) * 100).toFixed(1);
				if (rangeEl) rangeEl.textContent = `${minPct}% - ${maxPct}%`;

				const multTag = userMult !== 1 ? `, ${userMult}x mult` : '';
				out.textContent =
					`${fmtSide(a, am, atkPoolData.label, atkEvParts)} ${mv.name} vs. ${fmtSide(d, dm, defPoolData.label !== atkPoolData.label ? defPoolData.label : '', defEvParts)}: ` +
					`${minPct}% - ${maxPct}% (${minDmg}-${maxDmg}/${dHp} HP) [${mv.type}/${mv.category}, ${eff}x${multTag}]`;
			} catch (err) {
				if (!silentMissing) out.textContent = 'Error: ' + err.message;
			}
		};

		g('pm-co-go').onclick = () => runCalc(false);
		g('pm-co-cp').onclick = async () => {
			try { await navigator.clipboard?.writeText(g('pm-co-out').textContent); } catch {}
		};

		loadSelectedMods();
	};

	const toggleOverlay = () => {
		if (document.getElementById(ID)) closeOverlay();
		else openOverlay();
	};

	window.__pmCalcOvOpen = openOverlay;
	window.__pmCalcOvClose = closeOverlay;
	window.__pmCalcOvToggle = toggleOverlay;

	document.addEventListener('keydown', e => {
		if (e.altKey && !e.ctrlKey && !e.metaKey && String(e.key || '').toLowerCase() === 'c') {
			e.preventDefault();
			e.stopPropagation();
			toggleOverlay();
		}
	}, true);

	if (isOpenSaved()) openOverlay();
})();
