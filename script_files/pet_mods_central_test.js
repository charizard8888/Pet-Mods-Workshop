// ==UserScript==
// @name         Pet Mods Central Testing
// @namespace    https://pokemonshowdown.com/
// @version      1.0.3
// @description  Loads custom Pet Mods / DH2 mods into Pokémon Showdown teambuilder, search, tooltips, and /dt cards
// @match        https://play.pokemonshowdown.com/*
// @match        http://play.pokemonshowdown.com/*
// @match        https://*.psim.us/*
// @match        https://petmodsdh.com/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(function () {
	'use strict';

	const presetMods = [
		{
			name: 'gen9touhoumons',
			label: 'Touhoumons',
			base: 'https://raw.githubusercontent.com/smogon/pokemon-showdown/master/data/mods/gen9touhoumons',
			spr: 'https://raw.githubusercontent.com/scoopapa/DH2/main/data/mods/toho/sprites/front',
			ico: 'https://raw.githubusercontent.com/scoopapa/DH2/main/data/mods/toho/sprites/icons',
		},
		{
			name: 'gen9halloween',
			label: 'Halloween Calendar',
			base: 'https://raw.githubusercontent.com/smogon/pokemon-showdown/master/data/mods/gen9halloween',
			spr: null,
			ico: null,
		},
	];

	const fallbackDh2Mods = [
		'toho', 'deltamon', 'megasforallyou', 'roulettemons', 'gen9crossoverchaos',
		'gen9fe', 'gen9dlc1', 'gen9dlc2', 'gen9prevo', 'stereotypes', 'feuu',
		'clover', 'vgc', 'cap',
	];

	const toId = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
	const unquote = s => String(s || '').trim().replace(/^["'`]|["'`]$/g, '').replace(/\\(["'`n])/g, (_, c) => (c === 'n' ? ' ' : c));
	const esc = s => String(s || '').replace(/[&<>"']/g, c => ({
		'&': '&amp;',
		'<': '&lt;',
		'>': '&gt;',
		'"': '&quot;',
		"'": '&#39;',
	}[c]));

	const normUrl = u => {
		const s = String(u || '').trim().replace(/\/+$/, '');
		if (!s) return null;
		const m = s.match(/^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/(?:tree|blob)\/([^/]+)\/(.+)$/);
		if (m) return `https://raw.githubusercontent.com/${m[1]}/${m[2]}/${m[3]}/${m[4]}`;
		return s;
	};

	const resolveSprIco = (rawSpr, rawBase) => {
		const u = normUrl(rawSpr);
		if (u) {
			if (/\/front$/i.test(u)) return { spr: u, ico: u.replace(/\/front$/i, '/icons') };
			if (/\/icons$/i.test(u)) return { spr: u.replace(/\/icons$/i, '/front'), ico: u };
			if (/\/sprites$/i.test(u)) return { spr: u + '/front', ico: u + '/icons' };
			return { spr: u + '/front', ico: u + '/sprites/icons' };
		}
		const b = normUrl(rawBase);
		if (b) return { spr: null, ico: b + '/sprites/icons' };
		return { spr: null, ico: null };
	};

	const weightBp = w => {
		const n = Number(w);
		if (!Number.isFinite(n) || n <= 0) return 20;
		if (n >= 200) return 120;
		if (n >= 100) return 100;
		if (n >= 50) return 80;
		if (n >= 25) return 60;
		if (n >= 10) return 40;
		return 20;
	};

	const idbGet = k => new Promise(res => {
		try {
			const req = indexedDB.open('thm_mod_cache', 1);
			req.onupgradeneeded = e => e.target.result.createObjectStore('kv');
			req.onsuccess = e => {
				const db = e.target.result;
				const tx = db.transaction('kv', 'readonly');
				const g = tx.objectStore('kv').get(k);
				g.onsuccess = () => res(g.result || null);
				g.onerror = () => res(null);
			};
			req.onerror = () => res(null);
		} catch (_) {
			res(null);
		}
	});

	const idbSet = (k, v) => new Promise(res => {
		try {
			const req = indexedDB.open('thm_mod_cache', 1);
			req.onupgradeneeded = e => e.target.result.createObjectStore('kv');
			req.onsuccess = e => {
				const db = e.target.result;
				const tx = db.transaction('kv', 'readwrite');
				tx.objectStore('kv').put(v, k);
				tx.oncomplete = () => res(true);
				tx.onerror = () => res(false);
			};
			req.onerror = () => res(false);
		} catch (_) {
			res(false);
		}
	});

	const idbDel = k => new Promise(res => {
		try {
			const req = indexedDB.open('thm_mod_cache', 1);
			req.onupgradeneeded = e => e.target.result.createObjectStore('kv');
			req.onsuccess = e => {
				const db = e.target.result;
				const tx = db.transaction('kv', 'readwrite');
				const d = tx.objectStore('kv').delete(k);
				d.onsuccess = () => res(true);
				d.onerror = () => res(false);
			};
			req.onerror = () => res(false);
		} catch (_) {
			res(false);
		}
	});

	const fetchDh2ModList = async (force = false) => {
		if (!force) {
			const cached = await idbGet('dh2_mods_list_v1');
			if (Array.isArray(cached) && cached.length) return cached;
		}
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
		} catch (_) {}
		return fallbackDh2Mods;
	};

	const parseBlocks = txt => {
		const lines = txt.split('\n');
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

	const parseMoveFlags = body => {
		const fm = body.match(/\bflags\s*:\s*\{([\s\S]*?)\}/);
		if (!fm) return [];
		const out = [];
		for (const m of fm[1].matchAll(/([a-zA-Z0-9_]+)\s*:\s*1\b/g)) out.push(m[1]);
		return out;
	};

	const formatTargetLabel = t => {
		const k = toId(t || '');
		const map = {
			normal: 'One adjacent Pokémon',
			alladjacentfoes: 'All adjacent foes',
			alladjacent: 'All adjacent Pokémon',
			foe: 'One foe',
			self: 'Self',
			allyside: 'Ally side',
			foeside: 'Foeside',
			all: 'All Pokémon',
			randomnormal: 'One random foe',
			scripted: 'Scripted',
		};
		return map[k] || (t || '');
	};

	const fetchOptional = async url => {
		try {
			const r = await fetch(url);
			return r.ok ? await r.text() : '';
		} catch (_) {
			return '';
		}
	};

	const makePiconHtml = icoUrl => {
		if (icoUrl) {
			const safeUrl = esc(icoUrl).replace(/'/g, '&#39;');
			return `<span class="picon" style="background:transparent url('${safeUrl}') center / contain no-repeat"></span>`;
		}
		return `<span class="picon" style="background:transparent url('https://play.pokemonshowdown.com/sprites/pokemonicons-sheet.png?v22') no-repeat scroll 0px 0px"></span>`;
	};

	if (typeof window._thmAvEnabled !== 'boolean') {
		window._thmAvEnabled = true;
	}

	const revertCustomAvatars = () => {
		document.querySelectorAll('[data-thm-av]').forEach(el => {
			if (el.tagName === 'IMG' && el.dataset.thmOrigSrc !== undefined) {
				el.src = el.dataset.thmOrigSrc;
				delete el.dataset.thmOrigSrc;
			} else if (el.dataset.thmOrigBg !== undefined) {
				el.style.backgroundImage = el.dataset.thmOrigBg;
				delete el.dataset.thmOrigBg;
			}
			delete el.dataset.thmAv;
		});
	};

	const setupCustomAvatars = () => {
		const CUSTOM_AVATARS = {
			'fluxrays': 'https://cdn.wallpapersafari.com/93/32/u6oZqA.jpg',
			'toxicariados': 'https://iili.io/ox18faf.jpg',
			'icejaw': 'https://cdn.wallpapersafari.com/93/32/u6oZqA.jpg',
			'pechanerd': 'https://cdn.wallpapersafari.com/93/32/u6oZqA.jpg',
		};

		const toAvKey = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
		const normAvUrl = u => {
			const s = String(u || '').trim();
			if (!s) return '';
			const m = s.match(/^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/([^/]+)\/(.+)$/);
			return m ? `https://raw.githubusercontent.com/${m[1]}/${m[2]}/${m[3]}/${m[4]}` : s;
		};

		const avMap = new Map();
		for (const [k, v] of Object.entries(CUSTOM_AVATARS)) {
			const key = toAvKey(k);
			const url = normAvUrl(v);
			if (key && url) avMap.set(key, url);
		}
		if (!avMap.size) return;

		const getMatchedUrl = el => {
			const trainerCard = el.closest('.trainer');
			if (trainerCard) {
				const nameTxt = trainerCard.querySelector('strong') ? trainerCard.querySelector('strong').textContent : '';
				const key = toAvKey(nameTxt);
				if (key && avMap.has(key)) return avMap.get(key);
			}
			const box = el.closest('.userdetails');
			if (box) {
				const nm = box.querySelector('strong') ? box.querySelector('strong').textContent : '';
				const key = toAvKey(nm);
				if (key && avMap.has(key)) return avMap.get(key);
			}
			return '';
		};

		const applyAv = el => {
			if (!el || el.nodeType !== 1 || !window._thmAvEnabled) return;
			const avUrl = getMatchedUrl(el);
			if (!avUrl) return;
			if (el.matches && el.matches('.userdetails img.trainersprite')) {
				if (el.dataset.thmAv !== avUrl) {
					if (el.dataset.thmOrigSrc === undefined) el.dataset.thmOrigSrc = el.src;
					el.dataset.thmAv = avUrl;
					el.src = avUrl;
					el.style.objectFit = 'contain';
				}
			} else if (el.matches && el.matches('.innerbattle .trainersprite, .trainer .trainersprite')) {
				if (el.dataset.thmAv !== avUrl) {
					if (el.dataset.thmOrigBg === undefined) el.dataset.thmOrigBg = el.style.backgroundImage || '';
					el.dataset.thmAv = avUrl;
					const safeUrl = avUrl.replace(/'/g, '&#39;');
					el.style.backgroundImage = `url('${safeUrl}')`;
					el.style.backgroundSize = 'contain';
					el.style.backgroundPosition = 'center';
					el.style.backgroundRepeat = 'no-repeat';
				}
			}
		};

		const scanAv = root => {
			if (!root || root.nodeType !== 1 || !window._thmAvEnabled) return;
			applyAv(root);
			if (root.querySelectorAll) {
				root.querySelectorAll('.userdetails img.trainersprite, .innerbattle .trainersprite, .trainer .trainersprite').forEach(applyAv);
			}
		};

		window._thmScanAv = scanAv;
		if (window._thmAvObs) window._thmAvObs.disconnect();
		if (window._thmAvEnabled) scanAv(document.body);

		const avObs = new MutationObserver(muts => {
			if (!window._thmAvEnabled) return;
			for (const m of muts) {
				if (m.type === 'childList') {
					m.addedNodes.forEach(n => {
						if (n.nodeType === 1) scanAv(n);
					});
				} else if (m.type === 'attributes') {
					applyAv(m.target);
				}
			}
		});
		avObs.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'style'] });
		window._thmAvObs = avObs;
	};

	const initModLoader = async () => {
		if (!window._thmVanillaDex && window.BattlePokedex) {
			window._thmVanillaDex = Object.assign({}, window.BattlePokedex);
		}
		const vanillaDex = window._thmVanillaDex || {};
		setupCustomAvatars();
		let customMods = (await idbGet('custom_mods_v1')) || [];
		let dh2Mods = await fetchDh2ModList(false);

		if (!window._thmCheckedSet) {
			window._thmCheckedSet = new Set();
		}
		const checkedSet = window._thmCheckedSet;

		const loadMods = async (mods, forceFetch = false) => {
			let cache = (!forceFetch && await idbGet('multi_mods_v2')) || {};
			const fromCache = !forceFetch && mods.every(m => !!cache[m.name]);

			for (const mod of mods) {
				if (!cache[mod.name] || forceFetch) {
					const [dexTxt, abilTxt, movTxt, lrnTxt, itmTxt] = await Promise.all([
						fetchOptional(`${mod.base}/pokedex.ts`),
						fetchOptional(`${mod.base}/abilities.ts`),
						fetchOptional(`${mod.base}/moves.ts`),
						fetchOptional(`${mod.base}/learnsets.ts`),
						fetchOptional(`${mod.base}/items.ts`),
					]);

					const dex = [];
					for (const [rawKey, body] of parseBlocks(dexTxt)) {
						const id = toId(rawKey);
						if (!id) continue;
						const nameM = body.match(/name\s*:\s*["']([^"']+)["']/);
						const baseSpM = body.match(/baseSpecies\s*:\s*["']([^"']+)["']/);
						const formeM = body.match(/forme\s*:\s*["']([^"']+)["']/);
						const inheritM = body.match(/inherit\s*:\s*(true|false)/);
						const typesM = body.match(/types\s*:\s*\[([^\]]+)\]/);
						const statsM = body.match(/baseStats\s*:\s*\{([\s\S]*?)\}/);
						const abilM = body.match(/abilities\s*:\s*\{([\s\S]*?)\}/);
						const wtM = body.match(/\bweightkg\s*:\s*([0-9.]+)/);
						const inheritVal = inheritM ? inheritM[1] === 'true' : false;
						if (!statsM && !typesM && !nameM && !baseSpM && !inheritVal && !wtM) continue;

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
						dex.push({
							id,
							rawKey,
							name: nameM ? nameM[1] : null,
							baseSpecies: baseSpM ? toId(baseSpM[1]) : null,
							forme: formeM ? formeM[1] : null,
							inherit: inheritVal,
							types: typesM ? typesM[1].split(',').map(x => x.trim().replace(/["']/g, '')).filter(Boolean) : null,
							statVals,
							abils,
							weightkg: wtM ? Number(wtM[1]) : null,
						});
					}

					const abils = [];
					for (const [rawKey, body] of parseBlocks(abilTxt)) {
						const id = toId(rawKey);
						if (!id) continue;
						const nameVal = getStr(body, 'name');
						const descVal = getStr(body, 'desc');
						const shortDescVal = getStr(body, 'shortDesc');
						const ratingM = body.match(/\brating\s*:\s*([0-9.-]+)/);
						if (!nameVal && !descVal && !shortDescVal && !ratingM) continue;
						abils.push({ id, rawKey, nameVal, descVal, shortDescVal, rating: ratingM ? Number(ratingM[1]) : null });
					}

					const moves = [];
					for (const [rawKey, body] of parseBlocks(movTxt)) {
						const id = toId(rawKey);
						if (!id) continue;
						const nameVal = getStr(body, 'name');
						const typeVal = getStr(body, 'type');
						const catVal = getStr(body, 'category');
						const bpM = body.match(/\bbasePower\s*:\s*(\d+)/);
						const accM = body.match(/\baccuracy\s*:\s*(true|\d+)/);
						const ppM = body.match(/\bpp\s*:\s*(\d+)/);
						const prioM = body.match(/\bpriority\s*:\s*(-?\d+)/);
						const targetVal = getStr(body, 'target');
						const descVal = getStr(body, 'desc');
						const shortDescVal = getStr(body, 'shortDesc');
						const flagsList = parseMoveFlags(body);
						if (!nameVal && !typeVal && !catVal && !bpM && !accM && !ppM && !descVal && !shortDescVal && !flagsList.length) continue;
						moves.push({
							id,
							rawKey,
							nameVal,
							typeVal,
							catVal,
							bp: bpM ? Number(bpM[1]) : null,
							acc: accM ? (accM[1] === 'true' ? true : Number(accM[1])) : null,
							pp: ppM ? Number(ppM[1]) : null,
							prio: prioM ? Number(prioM[1]) : null,
							targetVal,
							descVal,
							shortDescVal,
							flagsList,
						});
					}

					const learnsets = [];
					for (const [rawKey, body] of parseBlocks(lrnTxt)) {
						const id = toId(rawKey);
						if (!id) continue;
						const lm = body.match(/learnset\s*:\s*\{([\s\S]*?)\}/);
						if (!lm) continue;
						const lset = {};
						for (const mm of lm[1].matchAll(/["']?([a-zA-Z0-9_-]+)["']?\s*:\s*\[([^\]]*)\]/g)) {
							const mid = toId(mm[1]);
							if (!mid) continue;
							const srcs = mm[2].split(',').map(x => x.trim().replace(/["']/g, '')).filter(Boolean);
							lset[mid] = srcs.length ? srcs : ['9M'];
						}
						if (Object.keys(lset).length) learnsets.push({ id, lset });
					}

					const items = [];
					for (const [rawKey, body] of parseBlocks(itmTxt)) {
						const id = toId(rawKey);
						if (!id) continue;
						const nameVal = getStr(body, 'name');
						const descVal = getStr(body, 'desc');
						const shortDescVal = getStr(body, 'shortDesc');
						const sprNumM = body.match(/\bspritenum\s*:\s*(\d+)/);
						const flingM = body.match(/\bfling\s*:\s*\{([\s\S]*?)\}/);
						const flingPowM = flingM ? flingM[1].match(/\bbasePower\s*:\s*(\d+)/) : null;
						if (!nameVal && !descVal && !shortDescVal && !sprNumM && !flingM) continue;
						items.push({
							id,
							rawKey,
							nameVal,
							descVal,
							shortDescVal,
							spritenum: sprNumM ? Number(sprNumM[1]) : null,
							flingPow: flingPowM ? Number(flingPowM[1]) : null,
						});
					}

					cache[mod.name] = { dex, abils, moves, learnsets, items };
				}
			}

			await idbSet('multi_mods_v2', cache);

			const ids = new Set();
			const alteredBaseIds = new Set();
			const sprMap = new Map();
			const icoMap = new Map();
			const baseSpeciesMap = new Map();
			const customMoveIds = new Set();
			const customMoveMetaMap = new Map();
			const customAbilIds = new Set();
			const customAbilMetaMap = new Map();
			const customItemIds = new Set();
			const customItemMetaMap = new Map();
			const moveDescMap = new Map();
			const abilDescMap = new Map();
			const itemDescMap = new Map();
			const customLearnsets = new Map();
			let totAbils = 0, totMoves = 0, totLrns = 0, totItems = 0;

			const applyPetmodTier = id => {
				if (window.BattleFormatsData) {
					window.BattleFormatsData[id] = Object.assign({}, window.BattleFormatsData[id] || {}, {
						tier: 'Illegal',
						doublesTier: 'Illegal',
						natDexTier: 'Illegal',
						isNonstandard: 'Custom',
					});
					window.BattleFormatsData[id].tier = 'Illegal';
					window.BattleFormatsData[id].isNonstandard = 'Custom';
				}
				const tbl = window.BattleTeambuilderTable;
				if (tbl) {
					if (tbl.tiers) tbl.tiers[id] = 'Illegal';
					for (const k of Object.keys(tbl)) {
						const sub = tbl[k];
						if (sub && typeof sub === 'object' && sub.tiers) sub.tiers[id] = 'Illegal';
					}
				}
			};

			for (const mod of mods) {
				const data = cache[mod.name];
				if (!data) continue;
				totAbils += data.abils.length;
				totMoves += data.moves.length;
				totLrns += data.learnsets.length;
				totItems += data.items.length;

				const resolved = resolveSprIco(mod.spr, mod.base);
				const modSpr = resolved.spr;
				const modIco = resolved.ico || (modSpr ? modSpr + '/icons' : null);

				for (const item of data.dex) {
					const { id, rawKey, name, baseSpecies, forme, inherit, types, statVals, abils, weightkg } = item;
					if (baseSpecies) baseSpeciesMap.set(id, baseSpecies);
					const origParent = vanillaDex[id] || vanillaDex[baseSpecies] || null;
					if (origParent) alteredBaseIds.add(id);
					const parent = (window.BattlePokedex && (window.BattlePokedex[baseSpecies] || window.BattlePokedex[id])) || origParent || {};
					const shouldInherit = inherit || !!baseSpecies;
					const baseStats = Object.assign(
						{ hp: 80, atk: 80, def: 80, spa: 80, spd: 80, spe: 80 },
						shouldInherit && parent.baseStats ? parent.baseStats : {},
						statVals
					);
					const finalTypes = (types && types.length ? types : (shouldInherit && parent.types ? parent.types : ['Normal']));
					const finalAbils = (Object.keys(abils).length ? abils : (shouldInherit && parent.abilities ? parent.abilities : { 0: 'No Ability' }));
					const finalWeight = (weightkg !== null && weightkg !== undefined)
						? weightkg
						: ((shouldInherit && parent.weightkg !== undefined) ? parent.weightkg : null);

					const entry = Object.assign({}, shouldInherit ? parent : {}, parent, {
						name: name || (shouldInherit && parent.name) || rawKey,
						num: parent.num || 9999,
						gen: 9,
						isNonstandard: 'Custom',
						tier: 'Illegal',
						types: finalTypes,
						baseStats,
						abilities: finalAbils,
						weightkg: finalWeight,
					});
					if (baseSpecies && parent.name) entry.baseSpecies = parent.name;
					if (forme) entry.forme = forme;

					ids.add(id);
					if (modSpr) sprMap.set(id, `${modSpr}/${id}.png`);
					if (modIco) icoMap.set(id, `${modIco}/${id}.png`);
					if (window.BattlePokedex) window.BattlePokedex[id] = Object.assign({}, window.BattlePokedex[id] || {}, entry);
					applyPetmodTier(id);
				}

				for (const ab of data.abils) {
					const { id, rawKey, nameVal, descVal, shortDescVal, rating } = ab;
					customAbilIds.add(id);
					const existing = (window.BattleAbilities && window.BattleAbilities[id]) || {};
					const existingTxt = (window.BattleAbilityText && window.BattleAbilityText[id]) || {};
					const finalName = nameVal || existing.name || existingTxt.name || rawKey;
					const desc = descVal || shortDescVal || existingTxt.desc || existing.desc || '';
					const shortDesc = shortDescVal || existingTxt.shortDesc || existing.shortDesc || descVal || '';
					if (shortDesc || desc) abilDescMap.set(id, shortDesc || desc);
					customAbilMetaMap.set(id, { name: finalName, desc: desc || shortDesc, shortDesc: shortDesc || desc });
					if (window.BattleAbilities) {
						window.BattleAbilities[id] = Object.assign({}, existing, {
							name: finalName, desc, shortDesc,
							rating: rating !== null ? rating : (existing.rating !== undefined ? existing.rating : 2),
						});
					}
					if (window.BattleAbilityText) window.BattleAbilityText[id] = Object.assign({}, existingTxt, { name: finalName, desc, shortDesc });
					if (Array.isArray(window.BattleSearchIndex) && !window.BattleSearchIndex.some(x => x[0] === id && x[1] === 'ability')) {
						window.BattleSearchIndex.push([id, 'ability']);
					}
				}

				for (const mv of data.moves) {
					const { id, rawKey, nameVal, typeVal, catVal, bp, acc, pp, prio, targetVal, descVal, shortDescVal, flagsList } = mv;
					customMoveIds.add(id);
					const existing = (window.BattleMovedex && window.BattleMovedex[id]) || {};
					const existingTxt = (window.BattleMoveText && window.BattleMoveText[id]) || {};
					const finalName = nameVal || existing.name || existingTxt.name || rawKey;
					const desc = descVal || shortDescVal || existingTxt.desc || existing.desc || '';
					const shortDesc = shortDescVal || existingTxt.shortDesc || existing.shortDesc || descVal || '';
					if (shortDesc || desc) moveDescMap.set(id, shortDesc || desc);
					const cat = catVal || existing.category || (bp && bp > 0 ? 'Physical' : 'Status');
					const movEntry = Object.assign({}, existing, {
						name: finalName,
						num: existing.num || 9999,
						gen: 9,
						isNonstandard: null,
						type: typeVal || existing.type || 'Normal',
						category: cat,
						basePower: bp !== null ? bp : (existing.basePower !== undefined ? existing.basePower : 0),
						accuracy: acc !== null ? acc : (existing.accuracy !== undefined ? existing.accuracy : true),
						pp: pp !== null ? pp : (existing.pp || 15),
						priority: prio !== null ? prio : (existing.priority || 0),
						target: targetVal || existing.target || 'normal',
						desc,
						shortDesc,
					});
					customMoveMetaMap.set(id, {
						name: finalName,
						type: movEntry.type,
						category: movEntry.category,
						bp: movEntry.basePower,
						acc: movEntry.accuracy,
						pp: movEntry.pp,
						priority: movEntry.priority,
						target: movEntry.target,
						desc: desc || shortDesc,
						shortDesc: shortDesc || desc,
						flagsList: flagsList && flagsList.length ? flagsList : Object.keys(movEntry.flags || {}).filter(k => movEntry.flags[k]),
					});
					if (window.BattleMovedex) window.BattleMovedex[id] = movEntry;
					if (window.BattleMoveText) window.BattleMoveText[id] = Object.assign({}, existingTxt, { name: finalName, desc, shortDesc });
					if (Array.isArray(window.BattleSearchIndex) && !window.BattleSearchIndex.some(x => x[0] === id && x[1] === 'move')) {
						window.BattleSearchIndex.push([id, 'move']);
					}
				}

				for (const lr of data.learnsets) {
					const exLrn = (window.BattleLearnsets && window.BattleLearnsets[lr.id] && window.BattleLearnsets[lr.id].learnset) || {};
					const merged = Object.assign({}, exLrn, lr.lset);
					if (window.BattleLearnsets) window.BattleLearnsets[lr.id] = Object.assign({}, window.BattleLearnsets[lr.id] || {}, { learnset: merged });
					customLearnsets.set(lr.id, merged);
				}

				for (const it of data.items) {
					const { id, rawKey, nameVal, descVal, shortDescVal, spritenum, flingPow } = it;
					customItemIds.add(id);
					const existing = (window.BattleItems && window.BattleItems[id]) || {};
					const existingTxt = (window.BattleItemText && window.BattleItemText[id]) || {};
					const finalName = nameVal || existing.name || existingTxt.name || rawKey;
					const desc = descVal || shortDescVal || existingTxt.desc || existing.desc || '';
					const shortDesc = shortDescVal || existingTxt.shortDesc || existing.shortDesc || descVal || '';
					if (desc || shortDesc) itemDescMap.set(id, desc || shortDesc);
					customItemMetaMap.set(id, {
						name: finalName,
						desc: desc || shortDesc,
						shortDesc: shortDesc || desc,
						flingPow: flingPow !== null ? flingPow : (existing.fling && existing.fling.basePower || null),
					});
					if (window.BattleItems) {
						window.BattleItems[id] = Object.assign({}, existing, {
							name: finalName,
							num: existing.num || 9999,
							spritenum: spritenum !== null ? spritenum : (existing.spritenum || 0),
							desc,
							shortDesc,
							fling: flingPow !== null ? { basePower: flingPow } : (existing.fling || null),
						});
					}
					if (window.BattleItemText) window.BattleItemText[id] = Object.assign({}, existingTxt, { name: finalName, desc, shortDesc });
					if (Array.isArray(window.BattleSearchIndex) && !window.BattleSearchIndex.some(x => x[0] === id && x[1] === 'item')) {
						window.BattleSearchIndex.push([id, 'item']);
					}
				}
			}

			for (const id of ids) {
				const baseId = baseSpeciesMap.get(id);
				const baseLrn = (baseId && window.BattleLearnsets && window.BattleLearnsets[baseId] && window.BattleLearnsets[baseId].learnset) || {};
				const curLrn = (window.BattleLearnsets && window.BattleLearnsets[id] && window.BattleLearnsets[id].learnset) || {};
				const merged = Object.assign({}, baseLrn, curLrn);
				if (Object.keys(merged).length) {
					if (window.BattleLearnsets) window.BattleLearnsets[id] = Object.assign({}, window.BattleLearnsets[id] || {}, { learnset: merged });
					customLearnsets.set(id, merged);
					const tbl = window.BattleTeambuilderTable;
					if (tbl) {
						if (tbl.learnsets) tbl.learnsets[id] = Object.assign({}, tbl.learnsets[id] || {}, merged);
						for (const k of Object.keys(tbl)) {
							const sub = tbl[k];
							if (sub && typeof sub === 'object' && sub.learnsets) sub.learnsets[id] = Object.assign({}, sub.learnsets[id] || {}, merged);
						}
					}
				}
			}

			if (Array.isArray(window.BattleSearchIndex)) {
				for (const id of ids) {
					if (!window.BattleSearchIndex.some(x => x[0] === id && x[1] === 'pokemon')) {
						window.BattleSearchIndex.push([id, 'pokemon']);
					}
				}
				window.BattleSearchIndex.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
				if (Array.isArray(window.BattleSearchIndexOffset)) {
					window.BattleSearchIndexOffset.length = 0;
					for (let i = 0; i < window.BattleSearchIndex.length; i++) window.BattleSearchIndexOffset.push([]);
				}
			}

			if (window.Dex) {
				if (window.Dex.species && window.Dex.species.learnsets) {
					for (const [k, v] of customLearnsets) window.Dex.species.learnsets[k] = { learnset: v };
				}
				if (window.Dex.species && typeof window.Dex.species.getLearnsetData === 'function' && !window.Dex.species._thmLrnHook) {
					const origGetLrn = window.Dex.species.getLearnsetData.bind(window.Dex.species);
					window.Dex.species.getLearnsetData = function (id) {
						const sid = toId(id);
						if (customLearnsets.has(sid)) return { id: sid, learnset: customLearnsets.get(sid) };
						return origGetLrn.apply(this, arguments);
					};
					window.Dex.species._thmLrnHook = true;
				}
				if (window.Dex.species && window.Dex.species.cache && window.Dex.species.cache.clear) window.Dex.species.cache.clear();
				if (window.Dex.moves && window.Dex.moves.cache && window.Dex.moves.cache.clear) window.Dex.moves.cache.clear();
			}

			window._thmModIds = ids;
			window._thmAlteredBaseIds = alteredBaseIds;
			window._thmBaseSpeciesMap = baseSpeciesMap;
			window._thmCustomMoveIds = customMoveIds;
			window._thmCustomMoveMetaMap = customMoveMetaMap;
			window._thmCustomAbilIds = customAbilIds;
			window._thmCustomAbilMetaMap = customAbilMetaMap;
			window._thmCustomItemIds = customItemIds;
			window._thmCustomItemMetaMap = customItemMetaMap;
			window._thmSprMap = sprMap;
			window._thmIcoMap = icoMap;
			window._thmMoveDescMap = moveDescMap;
			window._thmAbilDescMap = abilDescMap;
			window._thmItemDescMap = itemDescMap;

			const flagLabels = {
				contact: 'Contact', protect: 'Protect', mirror: 'Mirror', defrost: 'Defrost',
				sound: 'Sound', punch: 'Punch', bite: 'Bite', bullet: 'Bullet',
				pulse: 'Pulse', powder: 'Powder', snatch: 'Snatch', charge: 'Charge',
				dance: 'Dance', heal: 'Heal', gravity: 'Gravity', bypasssub: 'Bypass Substitute',
				reflectable: 'Reflectable',
			};

			const buildAbilDtHtml = rawQuery => {
				const id = toId(rawQuery);
				if (!id || !(window._thmCustomAbilIds && window._thmCustomAbilIds.has(id))) return null;
				const meta = (window._thmCustomAbilMetaMap && window._thmCustomAbilMetaMap.get(id)) || {};
				const dexAb = (window.BattleAbilities && window.BattleAbilities[id]) || {};
				const txtAb = (window.BattleAbilityText && window.BattleAbilityText[id]) || {};
				const abName = meta.name || txtAb.name || dexAb.name || rawQuery;
				const descText = meta.desc || meta.shortDesc || txtAb.desc || txtAb.shortDesc || dexAb.desc || dexAb.shortDesc || '';
				const descLine = descText ? `<div class="chat">${esc(descText)}</div>` : '';
				return `<div class="message"><ul class="utilichart"><li class="result"><a href="https://dex.pokemonshowdown.com/abilities/${esc(id)}" target="_blank" rel="noopener"><span class="col namecol">${esc(abName)}</span> <span class="col abilitydesccol">${esc(meta.shortDesc || txtAb.shortDesc || dexAb.shortDesc || descText)}</span></a></li><li style="clear: both"></li></ul></div>${descLine}`;
			};

			const buildItemDtHtml = rawQuery => {
				const id = toId(rawQuery);
				if (!id || !(window._thmCustomItemIds && window._thmCustomItemIds.has(id))) return null;
				const meta = (window._thmCustomItemMetaMap && window._thmCustomItemMetaMap.get(id)) || {};
				const dexIt = (window.BattleItems && window.BattleItems[id]) || {};
				const txtIt = (window.BattleItemText && window.BattleItemText[id]) || {};
				const itName = meta.name || txtIt.name || dexIt.name || rawQuery;
				const descText = meta.desc || meta.shortDesc || txtIt.desc || txtIt.shortDesc || dexIt.desc || dexIt.shortDesc || '';
				const flingPow = meta.flingPow !== null && meta.flingPow !== undefined ? meta.flingPow : (dexIt.fling && dexIt.fling.basePower || null);
				const flingHtml = flingPow !== null ? `<div class="chat"><font size="1"><span class="gray">Fling Base Power:</span> ${esc(flingPow)}</font></div>` : '';
				const descLine = descText ? `<div class="chat">${esc(descText)}</div>` : '';
				return `<div class="message"><ul class="utilichart"><li class="result"><a href="https://dex.pokemonshowdown.com/items/${esc(id)}" target="_blank" rel="noopener"><span class="col namecol">${esc(itName)}</span> <span class="col itemdesccol">${esc(meta.shortDesc || txtIt.shortDesc || dexIt.shortDesc || descText)}</span></a></li><li style="clear: both"></li></ul></div>${descLine}${flingHtml}`;
			};

			const buildMoveDtHtml = rawQuery => {
				const id = toId(rawQuery);
				if (!id || !(window._thmCustomMoveIds && window._thmCustomMoveIds.has(id))) return null;
				const meta = (window._thmCustomMoveMetaMap && window._thmCustomMoveMetaMap.get(id)) || {};
				const dexMv = (window.BattleMovedex && window.BattleMovedex[id]) || {};
				const mvName = meta.name || dexMv.name || rawQuery;
				const mvType = meta.type || dexMv.type || 'Normal';
				const mvCat = meta.category || dexMv.category || (meta.bp > 0 ? 'Physical' : 'Status');
				const bpVal = meta.bp !== undefined ? meta.bp : (dexMv.basePower !== undefined ? dexMv.basePower : 0);
				const accVal = meta.acc !== undefined ? meta.acc : (dexMv.accuracy !== undefined ? dexMv.accuracy : true);
				const ppVal = meta.pp !== undefined ? meta.pp : (dexMv.pp || 15);
				const prioVal = meta.priority !== undefined && meta.priority !== null ? meta.priority : (dexMv.priority !== undefined && dexMv.priority !== null ? dexMv.priority : 0);
				const targetVal = meta.target || dexMv.target || 'normal';
				const descText = meta.desc || meta.shortDesc || (window.BattleMoveText && window.BattleMoveText[id] && (window.BattleMoveText[id].desc || window.BattleMoveText[id].shortDesc)) || dexMv.desc || dexMv.shortDesc || '';
				const accHtml = accVal === true ? '—' : `${esc(accVal)}%`;
				const bpHtml = bpVal > 0 ? `<span class="col labelcol"><em>Power</em><br>${esc(bpVal)}</span> ` : '';
				const flags = Array.isArray(meta.flagsList) ? meta.flagsList : [];
				const flagHtml = flags.map(f => `&nbsp;|  ✓ ${esc(flagLabels[f] || f)}`).join('');
				const tgtLbl = formatTargetLabel(targetVal);
				const metaParts = [`<span class="gray">Priority:</span> ${esc(prioVal)}`, `<span class="gray">Generation:</span> 9`];
				if (flagHtml) metaParts.push(flagHtml.replace(/^&nbsp;\|  /, ''));
				if (tgtLbl) metaParts.push(`<span class="gray">Target:</span> ${esc(tgtLbl)}`);
				const metaLine = `<div class="chat"><font size="1">${metaParts.join('&nbsp;|  ')}</font></div>`;
				const descLine = descText ? `<div class="chat">${esc(descText)}</div>` : '';
				return `<div class="message"><ul class="utilichart"><li class="result"><span class="col movenamecol"><a href="https://dex.pokemonshowdown.com/moves/${esc(id)}" target="_blank" rel="noopener">${esc(mvName)}</a></span> <span class="col typecol"><img src="//play.pokemonshowdown.com/sprites/types/${esc(mvType)}.png" alt="${esc(mvType)}" width="32" height="14"><img src="//play.pokemonshowdown.com/sprites/categories/${esc(mvCat)}.png" alt="${esc(mvCat)}" width="32" height="14"></span> ${bpHtml}<span class="col widelabelcol"><em>Accuracy</em><br>${accHtml}</span> <span class="col pplabelcol"><em>PP</em><br>${esc(ppVal)}</span> </li><li style="clear: both"></li></ul></div>${descLine}${metaLine}`;
			};

			const renderSinglePokemonCard = (id, dexEntry, rawQuery, opts = {}) => {
				if (!dexEntry) return '';
				const spName = dexEntry.name || rawQuery;
				const tierLbl = esc(opts.tierOverride || (window.BattleFormatsData && window.BattleFormatsData[id] && window.BattleFormatsData[id].tier) || dexEntry.tier || 'Custom');
				const icoUrl = opts.useModIcon === false ? null : ((window._thmIcoMap && window._thmIcoMap.get(id)) || null);
				const iconHtml = makePiconHtml(icoUrl);
				const types = Array.isArray(dexEntry.types) && dexEntry.types.length ? dexEntry.types : ['Normal'];
				const typeHtml = types.map(t => `<img src="https://play.pokemonshowdown.com/sprites/types/${esc(t)}.png" alt="${esc(t)}" height="14" width="32" class="pixelated">`).join('');
				const ab = dexEntry.abilities || {};
				const abCols = [];
				if (ab['0']) abCols.push(`<span class="col abilitycol">${esc(ab['0'])}</span>`);
				if (ab['1']) abCols.push(`<span class="col abilitycol">${esc(ab['1'])}</span>`);
				if (ab['H']) abCols.push(`<span class="col abilitycol"><em>${esc(ab['H'])}</em></span>`);
				const abHtml = abCols.length ? `<span style="float: left ; min-height: 26px">${abCols.join('')}</span>` : '';
				const s = dexEntry.baseStats || {};
				const hp = Number(s.hp || 0), atk = Number(s.atk || 0), def = Number(s.def || 0), spa = Number(s.spa || 0), spd = Number(s.spd || 0), spe = Number(s.spe || 0);
				const bst = hp + atk + def + spa + spd + spe;
				const statHtml = `<span style="float: left ; min-height: 26px"><span class="col statcol"><em>HP</em><br>${hp}</span> <span class="col statcol"><em>Atk</em><br>${atk}</span> <span class="col statcol"><em>Def</em><br>${def}</span> <span class="col statcol"><em>SpA</em><br>${spa}</span> <span class="col statcol"><em>SpD</em><br>${spd}</span> <span class="col statcol"><em>Spe</em><br>${spe}</span> <span class="col bstcol"><em>BST<br>${bst}</em></span> </span>`;
				const wKg = dexEntry.weightkg !== null && dexEntry.weightkg !== undefined ? Number(dexEntry.weightkg) : null;
				const wtLine = opts.showWeight && wKg !== null && Number.isFinite(wKg) ? `<div class="chat"><font size="1"><span class="gray">Weight:</span> ${esc(wKg)} kg <em>(${esc(weightBp(wKg))} BP)</em></font></div>` : '';
				return `<div class="message"><ul class="utilichart"><li class="result"><span class="col numcol">${tierLbl}</span> <span class="col iconcol">${iconHtml}</span> <span class="col pokemonnamecol" style="white-space: nowrap"><a href="https://dex.pokemonshowdown.com/pokemon/${esc(id)}" target="_blank" rel="noopener">${esc(spName)}</a></span> <span class="col typecol">${typeHtml}</span> ${abHtml}${statHtml}</li><li style="clear: both"></li></ul></div>${wtLine}`;
			};

			const buildDtCardHtml = rawQuery => {
				const id = toId(rawQuery);
				if (!id) return null;
				if (window._thmModIds && window._thmModIds.has(id)) {
					const dexEntry = (window.BattlePokedex && window.BattlePokedex[id]) || (window.Dex && window.Dex.species && window.Dex.species.get && window.Dex.species.get(id));
					if (!dexEntry) return null;
					let html = renderSinglePokemonCard(id, dexEntry, rawQuery, { showWeight: true, useModIcon: true });
					const baseId = (window._thmBaseSpeciesMap && window._thmBaseSpeciesMap.get(id)) || id;
					const origEntry = vanillaDex[id] || vanillaDex[baseId] || null;
					if (origEntry && ((window._thmAlteredBaseIds && window._thmAlteredBaseIds.has(id)) || baseId !== id)) {
						const origId = vanillaDex[id] ? id : baseId;
						html += renderSinglePokemonCard(origId, origEntry, origEntry.name || rawQuery, { showWeight: false, useModIcon: false, tierOverride: origEntry.tier || 'Base' });
					}
					return html;
				}
				return buildMoveDtHtml(rawQuery) || buildAbilDtHtml(rawQuery) || buildItemDtHtml(rawQuery);
			};

			const injectAfterErrorNotice = el => {
				if (!el || el.nodeType !== 1) return;
				const notices = el.matches && el.matches('.notice,.message-error') ? [el] : (el.querySelectorAll ? [...el.querySelectorAll('.notice,.message-error')] : []);
				for (const n of notices) {
					if (n.dataset.thmDtDone === '1') continue;
					const txt = (n.textContent || '').trim();
					const mNotFound = txt.match(/^'([^']+)'\s+doesn't match any Pokémon/i);
					const mApprox = txt.match(/^'([^']+)'\s+has no exact match\.\s*Approximate match:/i);
					const m = mNotFound || mApprox;
					if (!m) continue;
					const cardHtml = buildDtCardHtml(m[1]);
					if (!cardHtml) continue;
					n.dataset.thmDtDone = '1';
					const box = document.createElement('div');
					box.className = 'chat thmDtFallbackCard';
					box.innerHTML = cardHtml;
					n.insertAdjacentElement('afterend', box);
					if (mNotFound) {
						n.style.display = 'none';
						n.remove();
					}
				}
			};

			const renderDtCard = rawQuery => {
				const cardHtml = buildDtCardHtml(rawQuery);
				if (!cardHtml) return false;
				const logs = [...document.querySelectorAll('.chatlog')].filter(el => el.offsetParent !== null);
				const targetLog = logs[logs.length - 1] || document.querySelector('.chatlog');
				if (!targetLog) return false;
				const wrap = document.createElement('div');
				wrap.className = 'chat thmDtCard';
				wrap.innerHTML = cardHtml;
				targetLog.appendChild(wrap);
				targetLog.scrollTop = targetLog.scrollHeight;
				return true;
			};

			if (!window._thmDtHook) {
				document.addEventListener('keydown', e => {
					if (e.key !== 'Enter') return;
					const inp = e.target && e.target.closest && e.target.closest('textarea.textbox, input.textbox, [name="message"]');
					if (!inp) return;
					const m = String(inp.value || '').trim().match(/^\/(?:dt|data)\s+(.+)$/i);
					if (!m) return;
					const q = m[1].trim();
					if (renderDtCard(q)) {
						e.preventDefault();
						e.stopImmediatePropagation();
						inp.value = '';
					}
				}, true);
				window._thmDtHook = true;
			}

			const getMoveMetaObj = moveName => {
				const id = toId(moveName);
				if (!id) return null;
				const customMeta = customMoveMetaMap.get(id) || null;
				const dexMv = (window.BattleMovedex && window.BattleMovedex[id]) || null;
				const txtMv = (window.BattleMoveText && window.BattleMoveText[id]) || null;
				const dexApiMv = (window.Dex && window.Dex.moves && window.Dex.moves.get && window.Dex.moves.get(id)) || null;
				const desc = moveDescMap.get(id)
					|| (customMeta && (customMeta.desc || customMeta.shortDesc))
					|| (txtMv && (txtMv.shortDesc || txtMv.desc))
					|| (dexMv && (dexMv.shortDesc || dexMv.desc))
					|| (dexApiMv && (dexApiMv.shortDesc || dexApiMv.desc))
					|| '';
				const type = (customMeta && customMeta.type) || (dexMv && dexMv.type) || (dexApiMv && dexApiMv.type) || '';
				const name = (customMeta && customMeta.name) || (dexMv && dexMv.name) || (dexApiMv && dexApiMv.name) || '';
				const flagsList = (customMeta && Array.isArray(customMeta.flagsList) && customMeta.flagsList.length)
					? customMeta.flagsList
					: Object.keys((dexMv && dexMv.flags) || (dexApiMv && dexApiMv.flags) || {}).filter(k => (dexMv && dexMv.flags && dexMv.flags[k]) || (dexApiMv && dexApiMv.flags && dexApiMv.flags[k]));
				if (!desc && !type && !name && !flagsList.length) return null;
				return { id, name, type, desc, flagsList };
			};

			const syncBattleMoveButtons = root => {
				const scope = root && root.querySelectorAll ? root : document;
				const btns = scope.matches && scope.matches('.movebutton') ? [scope] : [...scope.querySelectorAll('.movebutton')];
				for (const btn of btns) {
					const rawName = btn.getAttribute('data-move') || ((btn.getAttribute('data-tooltip') || '').split('|')[1]) || '';
					const info = getMoveMetaObj(rawName);
					if (!info) continue;
					if (info.type) {
						for (const cls of [...btn.classList]) {
							if (cls.startsWith('type-')) btn.classList.remove(cls);
						}
						btn.classList.add('type-' + info.type);
					}
					if (info.name) {
						const firstNode = btn.firstChild;
						if (firstNode && firstNode.nodeType === 3) {
							firstNode.nodeValue = info.name;
						}
					}
					const smallType = btn.querySelector('small.type');
					if (smallType && info.type) {
						const effIcon = smallType.querySelector('.effectiveness-icon');
						const effHtml = effIcon ? effIcon.outerHTML : '<span class="effectiveness-icon"></span>';
						smallType.innerHTML = `${esc(info.type)} ${effHtml}`;
					}
				}
			};

			const resolveSwitchSpeciesId = slotVal => {
				const idx = Number(slotVal);
				const switchBtns = [...document.querySelectorAll('button[name="chooseSwitch"]')];
				let matchedBtn = switchBtns.find(b => Number(b.value) === idx);
				if (!matchedBtn && Number.isFinite(idx) && switchBtns[idx]) matchedBtn = switchBtns[idx];
				if (!matchedBtn) {
					matchedBtn = document.querySelector('button[name="chooseSwitch"]:hover');
				}
				if (matchedBtn) {
					const labelText = (matchedBtn.textContent || '').replace(/\s+/g, ' ').trim();
					const cleaned = labelText.replace(/\s*\d+\/\d+.*$/, '').trim();
					const idFromLabel = toId(cleaned);
					if (idFromLabel && window.BattlePokedex && window.BattlePokedex[idFromLabel]) return idFromLabel;
					for (const mid of ids) {
						const p = window.BattlePokedex && window.BattlePokedex[mid];
						if (p && p.name && labelText.toLowerCase().includes(p.name.toLowerCase())) return mid;
					}
				}
				return null;
			};

			const injectBattleTooltipDesc = rawTrigger => {
				const tipRoot = document.getElementById('tooltipwrapper') || document.querySelector('.tooltip');
				if (!tipRoot) return;
				const boxEl = tipRoot.querySelector('.tooltip') || tipRoot;

				const rawStr = String(rawTrigger || '');
				if (rawStr.startsWith('switchpokemon')) {
					const slotPart = rawStr.split('|')[1];
					const sid = resolveSwitchSpeciesId(slotPart);
					const dexEntry = sid && ((window.BattlePokedex && window.BattlePokedex[sid]) || (window.Dex && window.Dex.species && window.Dex.species.get && window.Dex.species.get(sid)));
					if (dexEntry && Array.isArray(dexEntry.types) && dexEntry.types.length) {
						const typeBadges = dexEntry.types.map(t => `<img src="https://play.pokemonshowdown.com/sprites/types/${esc(t)}.png" alt="${esc(t)}" height="14" width="32" class="pixelated">`).join(' ');
						const key = 'switch|' + sid + '|' + dexEntry.types.join(',');
						if (boxEl.dataset.thmSwitchTip !== key || !boxEl.querySelector('.thmBattleSwitchTypes')) {
							boxEl.dataset.thmSwitchTip = key;
							let swEl = boxEl.querySelector('.thmBattleSwitchTypes');
							if (!swEl) {
								swEl = document.createElement('div');
								swEl.className = 'thmBattleSwitchTypes';
								swEl.style.cssText = 'margin:4px 0 0 0;padding:0;background:none;border:none;color:inherit;font:inherit;';
								boxEl.appendChild(swEl);
							}
							swEl.innerHTML = `${typeBadges} <span style="font-size:0.9em;">${esc(dexEntry.types.join(' / '))}</span>`;
						}
					}
					return;
				}

				const info = getMoveMetaObj(rawStr);
				if (!info) return;
				const flagsText = (info.flagsList && info.flagsList.length)
					? `Flags: ${info.flagsList.map(f => flagLabels[f] || f).join(', ')}`
					: '';
				const combinedText = [info.desc, flagsText].filter(Boolean).join(' • ');
				if (!combinedText) return;

				const key = info.id + '|' + combinedText;
				if (boxEl.dataset.thmMoveTip === key && boxEl.querySelector('.thmBattleMoveDesc')) return;
				boxEl.dataset.thmMoveTip = key;

				let descEl = boxEl.querySelector('.thmBattleMoveDesc');
				if (!descEl) {
					descEl = document.createElement('p');
					descEl.className = 'thmBattleMoveDesc';
					descEl.style.cssText = 'margin:4px 0 0 0;padding:0;background:none;border:none;color:inherit;font:inherit;';
					boxEl.appendChild(descEl);
				}
				descEl.textContent = combinedText;
			};

			if (!window._thmBattleTipHook) {
				const attachTipTrigger = el => {
					if (!el || el.nodeType !== 1) return;
					syncBattleMoveButtons(el.parentElement || document);
					const tipAttr = el.getAttribute && el.getAttribute('data-tooltip');
					const mvAttr = el.getAttribute && el.getAttribute('data-move');
					if (tipAttr && tipAttr.startsWith('switchpokemon')) {
						injectBattleTooltipDesc(tipAttr);
						setTimeout(() => injectBattleTooltipDesc(tipAttr), 25);
						return;
					}
					let mvName = '';
					if (tipAttr && tipAttr.startsWith('move|')) mvName = tipAttr.split('|')[1] || '';
					else if (mvAttr) mvName = mvAttr;
					if (!mvName) return;
					injectBattleTooltipDesc(mvName);
					setTimeout(() => injectBattleTooltipDesc(mvName), 25);
				};

				document.addEventListener('mouseover', e => {
					const t = e.target && e.target.closest && e.target.closest('[data-tooltip^="move|"],[data-move],[data-tooltip^="switchpokemon"]');
					if (t) attachTipTrigger(t);
				}, true);

				document.addEventListener('focusin', e => {
					const t = e.target && e.target.closest && e.target.closest('[data-tooltip^="move|"],[data-move],[data-tooltip^="switchpokemon"]');
					if (t) attachTipTrigger(t);
				}, true);

				if (window.BattleTooltips && typeof window.BattleTooltips.show === 'function' && !window.BattleTooltips._thmShowHook) {
					const origShow = window.BattleTooltips.show.bind(window.BattleTooltips);
					window.BattleTooltips.show = function (type, data) {
						const out = origShow.apply(this, arguments);
						if (type === 'move' || (typeof data === 'string' && data.startsWith('move|'))) {
							const nm = typeof data === 'string' ? data.split('|')[1] : (data && (data.name || data.id) || '');
							setTimeout(() => injectBattleTooltipDesc(nm), 10);
						} else if (type === 'switchpokemon' || (typeof data === 'string' && data.startsWith('switchpokemon'))) {
							const trig = typeof data === 'string' ? data : 'switchpokemon|' + (data && data.slot !== undefined ? data.slot : '');
							setTimeout(() => injectBattleTooltipDesc(trig), 10);
						}
						return out;
					};
					window.BattleTooltips._thmShowHook = true;
				}
				window._thmBattleTipHook = true;
			}

			const blockedTiers = new Set(['ou', 'uu', 'ubers', 'nu']);
			const isBlockedTier = t => blockedTiers.has(toId(t));
			const getRowTier = sid => {
				const fmt = window.BattleFormatsData && window.BattleFormatsData[sid];
				const tblT = window.BattleTeambuilderTable && window.BattleTeambuilderTable.tiers && window.BattleTeambuilderTable.tiers[sid];
				const dexE = window.BattlePokedex && window.BattlePokedex[sid];
				return (fmt && (fmt.tier || fmt.natDexTier || fmt.doublesTier)) || tblT || (dexE && dexE.tier) || '';
			};

			if (window.BattlePokemonSearch && window.BattlePokemonSearch.prototype && typeof window.BattlePokemonSearch.prototype.getResults === 'function' && !window.BattlePokemonSearch.prototype._thmPokeHook) {
				const origPokeGet = window.BattlePokemonSearch.prototype.getResults;
				window.BattlePokemonSearch.prototype.getResults = function () {
					const res = origPokeGet.apply(this, arguments);
					const modIds = window._thmModIds || new Set();
					const q = toId(this.query || '');
					const topRows = [];
					const seen = new Set();
					const addTop = item => {
						const rawId = typeof item === 'string' ? item : (item && (item[1] || item[0] || item.id || item.name) || '');
						const sid = toId(rawId);
						if (!sid || seen.has(sid)) return;
						seen.add(sid);
						topRows.push(Array.isArray(item) ? item : ['pokemon', sid]);
					};
					if (Array.isArray(this.illegalResults) && this.illegalResults.length) {
						for (const item of this.illegalResults) addTop(item);
						this.illegalResults = [];
					}
					if (!this.query) {
						for (const mid of [...modIds].sort()) addTop(['pokemon', mid]);
					} else {
						for (const mid of [...modIds].sort()) {
							const dexE = window.BattlePokedex && window.BattlePokedex[mid];
							const nm = toId(dexE && dexE.name || mid);
							if (mid.includes(q) || nm.includes(q)) addTop(['pokemon', mid]);
						}
					}
					const srcRows = Array.isArray(this.results) ? this.results : (Array.isArray(res) ? res : []);
					const kept = [];
					let skipSection = false;
					for (const item of srcRows) {
						if (Array.isArray(item) && item[0] === 'header') {
							const hdrName = String(item[1] || '');
							if (isBlockedTier(hdrName)) {
								skipSection = true;
								continue;
							}
							skipSection = false;
							kept.push(item);
							continue;
						}
						if (skipSection) continue;
						const rawId = typeof item === 'string' ? item : (item && (item[1] || item[0] || item.id || item.name) || '');
						const sid = toId(rawId);
						if (!sid) continue;
						if (modIds.has(sid)) {
							addTop(item);
							continue;
						}
						if (seen.has(sid)) continue;
						const rowTier = typeof item === 'object' && !Array.isArray(item) && item.tier ? item.tier : getRowTier(sid);
						if (isBlockedTier(rowTier)) continue;
						kept.push(item);
					}
					const finalRows = topRows.length ? [['header', 'Illegal'], ...topRows, ...kept] : kept;
					this.results = finalRows;
					return finalRows;
				};
				window.BattlePokemonSearch.prototype._thmPokeHook = true;
			}

			if (window.BattleMoveSearch && window.BattleMoveSearch.prototype && typeof window.BattleMoveSearch.prototype.getResults === 'function' && !window.BattleMoveSearch.prototype._thmHook) {
				const origMovGet = window.BattleMoveSearch.prototype.getResults;
				window.BattleMoveSearch.prototype.getResults = function () {
					const spId = toId(this.species || '');
					if (spId && customLearnsets.has(spId) && !this.query) {
						const lset = customLearnsets.get(spId);
						const rows = [];
						for (const mid of Object.keys(lset).sort()) rows.push(['move', mid]);
						this.results = rows;
						return rows;
					}
					const res = origMovGet.apply(this, arguments);
					if (Array.isArray(this.illegalResults) && this.illegalResults.length) {
						const keepIll = [];
						for (const item of this.illegalResults) {
							const rawId = typeof item === 'string' ? item : (item && (item[0] || item.id || item.name) || '');
							const mid = toId(rawId);
							if (customMoveIds.has(mid)) {
								if (Array.isArray(this.results) && !this.results.includes(item)) this.results.unshift(item);
							} else keepIll.push(item);
						}
						this.illegalResults = keepIll;
					}
					return res;
				};
				window.BattleMoveSearch.prototype._thmHook = true;
			}

			const injectAbilityDesc = el => {
				if (!el || el.nodeType !== 1) return;
				const target = el.matches && el.matches('[data-entry^="ability|"]') ? el : (el.querySelector && el.querySelector('[data-entry^="ability|"]'));
				if (!target) return;
				const entryAttr = target.getAttribute('data-entry') || '';
				const nameCol = target.querySelector('.namecol');
				const id = toId(entryAttr.slice(8) || (nameCol && nameCol.textContent) || '');
				if (!id) return;
				let descCol = target.querySelector('.abilitydesccol');
				if (!descCol) {
					descCol = document.createElement('span');
					descCol.className = 'col abilitydesccol';
					target.appendChild(descCol);
				}
				const sd = abilDescMap.get(id) || (window.BattleAbilityText && window.BattleAbilityText[id] && (window.BattleAbilityText[id].shortDesc || window.BattleAbilityText[id].desc)) || (window.BattleAbilities && window.BattleAbilities[id] && (window.BattleAbilities[id].shortDesc || window.BattleAbilities[id].desc)) || '';
				if (!sd) return;
				if (target.dataset.thmAbilDesc !== sd) {
					target.dataset.thmAbilDesc = sd;
					descCol.innerHTML = esc(sd);
				}
			};

			const injectMoveDesc = row => {
				if (!row || row.nodeType !== 1) return;
				const entryAttr = row.getAttribute && row.getAttribute('data-entry');
				if (!entryAttr || !entryAttr.startsWith('move|')) return;
				const id = toId(entryAttr.slice(5));
				if (!id) return;
				let descCol = row.querySelector('.movedesccol');
				if (!descCol) {
					const anchor = row.querySelector('a') || row;
					descCol = document.createElement('span');
					descCol.className = 'col movedesccol';
					anchor.appendChild(descCol);
				}
				const sd = moveDescMap.get(id) || (window.BattleMoveText && window.BattleMoveText[id] && (window.BattleMoveText[id].shortDesc || window.BattleMoveText[id].desc)) || (window.BattleMovedex && window.BattleMovedex[id] && (window.BattleMovedex[id].shortDesc || window.BattleMovedex[id].desc)) || '';
				if (!sd) return;
				if (row.dataset.thmMoveDesc !== sd) {
					row.dataset.thmMoveDesc = sd;
					descCol.innerHTML = esc(sd);
				}
			};

			const injectRowStats = row => {
				if (!row || row.nodeType !== 1) return;
				const entryAttr = row.getAttribute && row.getAttribute('data-entry');
				if (!entryAttr || !entryAttr.startsWith('pokemon|')) return;
				const rawName = entryAttr.slice(8);
				const id = toId(rawName);
				if (!ids.has(id)) return;
				const ill = row.querySelector('.illegalcol');
				if (ill) {
					if (ill.nextSibling && ill.nextSibling.nodeType === 3 && !ill.nextSibling.nodeValue.trim()) ill.nextSibling.remove();
					ill.remove();
				}
				if (row.dataset.thmStatsDone === '1' || row.querySelector('.statcol')) return;
				const dexEntry = (window.BattlePokedex && window.BattlePokedex[id]) || (window.Dex && window.Dex.species && window.Dex.species.get && window.Dex.species.get(id));
				if (!dexEntry || !dexEntry.baseStats) return;
				applyPetmodTier(id);
				row.dataset.thmStatsDone = '1';
				const types = Array.isArray(dexEntry.types) && dexEntry.types.length ? dexEntry.types : ['Normal'];
				const typeHtml = types.map(t => `<img src="https://play.pokemonshowdown.com/sprites/types/${esc(t)}.png" alt="${esc(t)}" height="14" width="32" class="pixelated">`).join('');
				const ab = dexEntry.abilities || {};
				const mainAbils = [ab['0'], ab['1']].filter(Boolean);
				const ha = ab['H'];
				const abilHtml = `<span class="col ${mainAbils.length > 1 ? 'twoabilitycol' : 'abilitycol'}">${mainAbils.map(esc).join('<br>')}</span><span class="col abilitycol">${ha ? esc(ha) : ''}</span>`;
				const s = dexEntry.baseStats;
				const hp = Number(s.hp || 0), atk = Number(s.atk || 0), def = Number(s.def || 0), spa = Number(s.spa || 0), spd = Number(s.spd || 0), spe = Number(s.spe || 0);
				const bst = hp + atk + def + spa + spd + spe;
				const statHtml = `<span class="col statcol"><em>HP</em><br>${hp}</span> <span class="col statcol"><em>Atk</em><br>${atk}</span> <span class="col statcol"><em>Def</em><br>${def}</span> <span class="col statcol"><em>SpA</em><br>${spa}</span> <span class="col statcol"><em>SpD</em><br>${spd}</span> <span class="col statcol"><em>Spe</em><br>${spe}</span> <span class="col bstcol"><em>BST<br>${bst}</em></span>`;
				const frag = document.createElement('span');
				frag.innerHTML = ` <span class="col typecol">${typeHtml}</span> ${abilHtml}${statHtml}`;
				while (frag.firstChild) row.appendChild(frag.firstChild);
			};

			const resolveRowId = el => {
				const row = el.closest && el.closest('[data-entry^="pokemon|"]');
				if (row) {
					const raw = row.getAttribute('data-entry').split('|')[1] || '';
					const id = toId(raw);
					if (ids.has(id)) return id;
				}
				const parentRow = el.closest && el.closest('.result, button, a, li, .tabbar, .team-pokemon, .setmenu, .battle, .statbar');
				if (parentRow) {
					const nameEl = parentRow.querySelector && parentRow.querySelector('.pokemonnamecol, strong');
					if (nameEl) {
						const id = toId(nameEl.textContent);
						if (ids.has(id)) return id;
					}
					const txtId = toId(parentRow.textContent || '');
					if (ids.has(txtId)) return txtId;
				}
				const activeInput = document.querySelector && document.querySelector('input[name="pokemon"]');
				if (activeInput && activeInput.value) {
					const id = toId(activeInput.value);
					if (ids.has(id)) return id;
				}
				return null;
			};

			const rewriteEl = el => {
				if (!el || el.nodeType !== 1) return;
				injectAfterErrorNotice(el);
				if (el.matches && (el.matches('.movebutton') || (el.querySelector && el.querySelector('.movebutton')))) {
					syncBattleMoveButtons(el);
				}
				if (el.matches && el.matches('[data-entry^="pokemon|"]')) injectRowStats(el);
				if (el.matches && el.matches('[data-entry^="move|"]')) injectMoveDesc(el);
				if (el.matches && el.matches('[data-entry^="ability|"]')) injectAbilityDesc(el);
				if (el.querySelectorAll) el.querySelectorAll('[data-entry^="ability|"]').forEach(injectAbilityDesc);

				if (el.id === 'tooltipwrapper' || (el.closest && el.closest('#tooltipwrapper'))) {
					const activeBtn = document.querySelector('.movebutton:hover,[data-tooltip^="move|"]:hover,[data-move]:hover,[data-tooltip^="switchpokemon"]:hover');
					if (activeBtn) {
						const tipAttr = activeBtn.getAttribute('data-tooltip') || '';
						const trig = tipAttr.startsWith('switchpokemon')
							? tipAttr
							: (activeBtn.getAttribute('data-move') || (tipAttr.split('|')[1]) || '');
						if (trig) injectBattleTooltipDesc(trig);
					}
				}

				if (el.tagName === 'IMG' && el.src && el.src.includes('play.pokemonshowdown.com/sprites/')) {
					const m = el.src.match(/\/sprites\/[^/]+\/([a-z0-9-]+)\.(?:png|gif)/i);
					if (m) {
						const id = toId(m[1]);
						const u = sprMap.get(id);
						if (u && el.dataset.thmSpr !== u) {
							el.dataset.thmSpr = u;
							el.src = u;
						}
					}
					return;
				}

				const bg = el.style && (el.style.backgroundImage || el.style.background || '');
				if (bg && bg.includes('pokemonicons-sheet.png')) {
					const id = resolveRowId(el);
					const u = id && icoMap.get(id);
					if (u && el.dataset.thmSpr !== u) {
						el.dataset.thmSpr = u;
						el.style.background = `transparent url('${u}') center / contain no-repeat`;
						el.style.backgroundPosition = 'center';
						el.style.backgroundSize = 'contain';
					}
					return;
				}

				if (bg && bg.includes('play.pokemonshowdown.com/sprites/')) {
					const m = bg.match(/\/sprites\/[^/]+\/([a-z0-9-]+)\.(?:png|gif)/i);
					if (m) {
						const id = toId(m[1]);
						const u = sprMap.get(id);
						if (u && el.dataset.thmSpr !== u) {
							el.dataset.thmSpr = u;
							el.style.backgroundImage = `url('${u}')`;
						}
					}
				}
			};

			const scanTree = root => {
				if (!root || root.nodeType !== 1) return;
				rewriteEl(root);
				if (root.querySelectorAll) {
					root.querySelectorAll('[data-entry^="pokemon|"],[data-entry^="move|"],[data-entry^="ability|"],.movebutton,.notice,.message-error,[style],.picon,img').forEach(rewriteEl);
				}
			};

			if (window._thmObs) window._thmObs.disconnect();
			scanTree(document.body);
			const obs = new MutationObserver(muts => {
				for (const mut of muts) {
					if (mut.type === 'attributes') rewriteEl(mut.target);
					else if (mut.type === 'childList') {
						mut.addedNodes.forEach(n => {
							if (n.nodeType === 1) scanTree(n);
						});
					}
				}
			});
			obs.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['style', 'src'] });
			window._thmObs = obs;

			if (window.Dex && typeof window.Dex.getSpriteData === 'function' && !window.Dex._thmMin) {
				const orig = window.Dex.getSpriteData.bind(window.Dex);
				window.Dex.getSpriteData = function (p, f, o) {
					const out = orig(p, f, o);
					const raw = typeof p === 'string' ? p : (p && (p.speciesid || p.id || p.name) || '');
					const id = toId(raw);
					const u = sprMap.get(id);
					if (u && out) out.url = u;
					return out;
				};
				window.Dex._thmMin = true;
			}

			if (window.BattleTeambuilderTable) {
				delete window.BattleTeambuilderTable.allPokemon;
				delete window.BattleTeambuilderTable.pokemonByFormat;
			}

			return `Loaded ${ids.size} mod mons (${mods.map(m => m.name).join(' + ') || 'none'}, ${fromCache ? 'IndexedDB' : 'GitHub'}) + ${totAbils} abilities + ${totMoves} moves + ${totLrns} learnsets + ${totItems} items!`;
		};

		const renderCheckboxes = () => {
			const wrap = document.getElementById('thmModChecks');
			if (!wrap) return;
			const presetHtml = presetMods.map((m, i) => `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;"><label style="display:flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" class="thmModChk" data-kind="preset" data-idx="${i}"${checkedSet.has(m.name) ? ' checked' : ''}> ${esc(m.label || m.name)}</label></div>`).join('');
			const customHtml = customMods.map((m, i) => `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;"><label style="display:flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" class="thmModChk" data-kind="custom" data-idx="${i}"${checkedSet.has(m.name) ? ' checked' : ''}> ${esc(m.label || m.name)}</label><button type="button" class="thmDelCustom" data-idx="${i}" title="Remove mod" style="background:#382022;color:#ff9e9e;border:1px solid #753f44;border-radius:3px;padding:1px 6px;cursor:pointer;font-family:monospace;font-size:0.75rem;line-height:1.2;">✕</button></div>`).join('');
			wrap.innerHTML = presetHtml + customHtml;

			wrap.querySelectorAll('.thmModChk').forEach(chk => {
				chk.onchange = () => {
					const idx = Number(chk.dataset.idx);
					const mod = chk.dataset.kind === 'custom' ? customMods[idx] : presetMods[idx];
					if (!mod) return;
					if (chk.checked) checkedSet.add(mod.name);
					else checkedSet.delete(mod.name);
				};
			});

			wrap.querySelectorAll('.thmDelCustom').forEach(btn => {
				btn.onclick = async () => {
					const idx = Number(btn.dataset.idx);
					const removed = customMods.splice(idx, 1)[0];
					if (removed) checkedSet.delete(removed.name);
					await idbSet('custom_mods_v1', customMods);
					renderCheckboxes();
					await runSel(false);
				};
			});
		};

		const getSel = () => {
			const selected = [];
			document.querySelectorAll('.thmModChk').forEach(c => {
				if (!c.checked) return;
				const idx = Number(c.dataset.idx);
				const mod = c.dataset.kind === 'custom' ? customMods[idx] : presetMods[idx];
				if (mod) selected.push(mod);
			});
			return selected;
		};

		const runSel = async (force = false) => {
			const st = document.getElementById('thmStatus');
			const sel = getSel();
			if (!sel.length && !force) {
				if (st) st.textContent = 'No mods selected. Check a mod and click Load Selected.';
				return;
			}
			if (st) st.textContent = force ? 'Clearing & refreshing...' : 'Loading...';
			try {
				const msg = await loadMods(sel, force);
				if (st) st.textContent = msg;
			} catch (e) {
				if (st) st.textContent = 'Error: ' + e.message;
			}
		};

		const selectDh2Mod = modFolder => {
			document.getElementById('thmModSearch').value = modFolder;
			document.getElementById('thmModName').value = modFolder;
			document.getElementById('thmModBase').value = 'https://raw.githubusercontent.com/scoopapa/DH2/main/data/mods/' + modFolder;
			document.getElementById('thmModSpr').value = 'https://raw.githubusercontent.com/scoopapa/DH2/main/data/mods/' + modFolder + '/sprites';
			document.getElementById('thmModDropdown').style.display = 'none';
		};

		const renderDropdown = q => {
			const dd = document.getElementById('thmModDropdown');
			if (!dd) return;
			const term = String(q || '').trim().toLowerCase();
			const matches = dh2Mods.filter(m => !term || m.toLowerCase().includes(term));
			if (!matches.length) {
				dd.innerHTML = '<div style="padding:5px 7px;color:#888;">No matching mod</div>';
				dd.style.display = 'block';
				return;
			}
			dd.innerHTML = matches.map(m => `<div class="thmDdItem" data-mod="${esc(m)}" style="padding:5px 7px;cursor:pointer;border-bottom:1px solid #262b34;">${esc(m)}</div>`).join('');
			dd.style.display = 'block';
			dd.querySelectorAll('.thmDdItem').forEach(el => {
				el.onmousedown = e => {
					e.preventDefault();
					selectDh2Mod(el.dataset.mod);
				};
				el.onmouseover = () => { el.style.background = '#283140'; };
				el.onmouseout = () => { el.style.background = 'transparent'; };
			});
		};

		const syncAvatarToggleBtn = () => {
			const btn = document.getElementById('thmAvToggleBtn');
			if (!btn) return;
			const on = !!window._thmAvEnabled;
			btn.textContent = `Avatars: ${on ? 'ON' : 'OFF'}`;
			btn.style.background = on ? '#223347' : '#2d2426';
			btn.style.color = on ? '#9fd2ff' : '#ffb3b3';
			btn.style.borderColor = on ? '#537399' : '#7a474c';
		};

		const ensureOverlay = (opts = {}) => {
			if (!opts.keepChecks) checkedSet.clear();
			let box = document.getElementById('thmOverlayBox');
			if (!box) {
				box = document.createElement('div');
				box.id = 'thmOverlayBox';
				box.style.cssText = 'position:fixed;top:14px;right:14px;width:350px;background:#181a1f;color:#e6e8ec;border:1px solid #485060;border-radius:6px;padding:12px;z-index:999999;font-family:monospace;box-shadow:0 8px 24px rgba(0,0,0,0.7);';
				box.innerHTML = `
					<div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #2e333d;padding-bottom:6px;margin-bottom:8px;">
						<strong style="color:#ffcc66;">Mod Loader</strong>
						<button id="thmCloseBtn" type="button" style="background:#2a2e37;color:#fff;border:1px solid #555;border-radius:3px;padding:2px 7px;cursor:pointer;font-family:monospace;">X</button>
					</div>
					<div id="thmModChecks" style="margin-bottom:10px;"></div>
					<div style="border-top:1px solid #2e333d;padding-top:8px;margin-bottom:10px;display:grid;gap:6px;position:relative;">
						<input id="thmModSearch" type="text" placeholder="Type DH2 mod name to search..." autocomplete="off" style="width:100%;background:#1e222a;color:#fff;border:1px solid #537399;border-radius:3px;padding:5px 7px;font-family:monospace;font-size:0.8rem;">
						<div id="thmModDropdown" style="display:none;max-height:140px;overflow-y:auto;background:#13161c;border:1px solid #444;border-radius:3px;font-size:0.78rem;"></div>
						<input id="thmModName" type="text" placeholder="Mod name (optional)" style="width:100%;background:#1e222a;color:#fff;border:1px solid #444;border-radius:3px;padding:5px 7px;font-family:monospace;font-size:0.8rem;">
						<input id="thmModBase" type="text" placeholder="Mod folder URL (GitHub tree/raw)" style="width:100%;background:#1e222a;color:#fff;border:1px solid #444;border-radius:3px;padding:5px 7px;font-family:monospace;font-size:0.8rem;">
						<input id="thmModSpr" type="text" placeholder="Sprites folder URL (e.g. .../sprites)" style="width:100%;background:#1e222a;color:#fff;border:1px solid #444;border-radius:3px;padding:5px 7px;font-family:monospace;font-size:0.8rem;">
						<button id="thmAddBtn" type="button" style="background:#263342;color:#cfe7ff;border:1px solid #537399;border-radius:4px;padding:5px 9px;cursor:pointer;font-family:monospace;font-size:0.8rem;">Add &amp; Load Mod</button>
					</div>
					<div style="display:flex;gap:6px;flex-wrap:wrap;">
						<button id="thmLoadBtn" type="button" style="background:#253d2b;color:#9cf0b2;border:1px solid #6fcf8b;border-radius:4px;padding:5px 10px;cursor:pointer;font-family:monospace;font-weight:bold;">Load Selected</button>
						<button id="thmRefreshBtn" type="button" style="background:#2b2e37;color:#ffcc66;border:1px solid #665c3b;border-radius:4px;padding:5px 10px;cursor:pointer;font-family:monospace;">Clear &amp; Refresh</button>
						<button id="thmAvToggleBtn" type="button" style="background:#223347;color:#9fd2ff;border:1px solid #537399;border-radius:4px;padding:5px 10px;cursor:pointer;font-family:monospace;font-weight:bold;">Avatars: ON</button>
					</div>
					<div id="thmStatus" style="margin-top:8px;font-size:0.78rem;color:#ffcc66;">No mods selected. Check a mod and click Load Selected.</div>
				`;
				document.body.appendChild(box);
				renderCheckboxes();
				syncAvatarToggleBtn();

				const srch = document.getElementById('thmModSearch');
				srch.onfocus = () => renderDropdown(srch.value);
				srch.oninput = () => renderDropdown(srch.value);
				srch.onblur = () => {
					setTimeout(() => {
						const dd = document.getElementById('thmModDropdown');
						if (dd) dd.style.display = 'none';
					}, 140);
				};
				srch.onkeydown = e => {
					if (e.key === 'Enter') {
						const first = document.querySelector('#thmModDropdown .thmDdItem');
						if (first) {
							e.preventDefault();
							selectDh2Mod(first.dataset.mod);
						}
					}
				};

				document.getElementById('thmCloseBtn').onclick = () => { box.style.display = 'none'; };
				document.getElementById('thmLoadBtn').onclick = () => runSel(false);
				document.getElementById('thmRefreshBtn').onclick = async () => {
					await idbDel('multi_mods_v2');
					await idbDel('dh2_mods_list_v1');
					dh2Mods = await fetchDh2ModList(true);
					await runSel(true);
				};
				document.getElementById('thmAvToggleBtn').onclick = () => {
					window._thmAvEnabled = !window._thmAvEnabled;
					syncAvatarToggleBtn();
					if (window._thmAvEnabled) {
						setupCustomAvatars();
						if (typeof window._thmScanAv === 'function') window._thmScanAv(document.body);
					} else {
						revertCustomAvatars();
					}
				};
				document.getElementById('thmAddBtn').onclick = async () => {
					const base = normUrl(document.getElementById('thmModBase').value);
					const st = document.getElementById('thmStatus');
					if (!base) {
						st.textContent = 'Paste or select a mod folder URL first.';
						return;
					}
					const rawNm = document.getElementById('thmModName').value.trim();
					const name = toId(rawNm || base.split('/').filter(Boolean).pop() || 'custommod') || 'custommod';
					const { spr, ico } = resolveSprIco(document.getElementById('thmModSpr').value, base);
					customMods = customMods.filter(m => m.name !== name);
					customMods.push({ name, label: rawNm || name, base, spr, ico });
					await idbSet('custom_mods_v1', customMods);
					renderCheckboxes();
					document.getElementById('thmModSearch').value = '';
					document.getElementById('thmModName').value = '';
					document.getElementById('thmModBase').value = '';
					document.getElementById('thmModSpr').value = '';
					await runSel(false);
				};
			} else {
				box.style.display = 'block';
				renderCheckboxes();
				syncAvatarToggleBtn();
			}
		};

		const toggleOverlayWithoutRefresh = () => {
			const box = document.getElementById('thmOverlayBox');
			if (box && box.style.display !== 'none') {
				box.style.display = 'none';
			} else {
				ensureOverlay({ keepChecks: true });
			}
		};

		window._thmOpenMenu = () => ensureOverlay({ keepChecks: true });
		window._thmToggleMenu = toggleOverlayWithoutRefresh;

	/*	if (!document.getElementById('thmSpawnBtn')) {
			const spawnBtn = document.createElement('button');
			spawnBtn.id = 'thmSpawnBtn';
			spawnBtn.type = 'button';
			spawnBtn.textContent = 'Mod Menu';
			spawnBtn.title = 'Open/Toggle Mod Loader (Alt+M)';
			spawnBtn.style.cssText = 'position:fixed;bottom:14px;right:14px;background:#181a1f;color:#ffcc66;border:1px solid #485060;border-radius:5px;padding:6px 10px;z-index:999998;font-family:monospace;font-size:12px;font-weight:bold;cursor:pointer;box-shadow:0 4px 12px rgba(0,0,0,0.5);';
			spawnBtn.onclick = toggleOverlayWithoutRefresh;
			document.body.appendChild(spawnBtn);
		}*/

		if (!window._thmMenuShortcutBound) {
			document.addEventListener('keydown', e => {
				if (e.altKey && !e.ctrlKey && !e.metaKey && String(e.key || '').toLowerCase() === 'm') {
					e.preventDefault();
					e.stopPropagation();
					toggleOverlayWithoutRefresh();
				}
			}, true);
			window._thmMenuShortcutBound = true;
		}

		ensureOverlay();
	};

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', initModLoader, { once: true });
	} else {
		initModLoader();
	}
})();
