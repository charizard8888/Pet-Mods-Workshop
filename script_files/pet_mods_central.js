// ==UserScript==
// @name         Pet Mods Central
// @namespace    https://pokemonshowdown.com/
// @version      1.0.8
// @description  Loads custom Pet Mods / DH2 mods into Pokémon Showdown teambuilder, search, tooltips, and /dt cards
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

	const makeBoxDraggable = (box, handle, ignoreSelector, onMoveCallback) => {
		if (!box || !handle || handle.dataset.thmDragBound === '1') return;
		handle.dataset.thmDragBound = '1';
		let dragging = false;
		let offsetX = 0;
		let offsetY = 0;
		let rafId = 0;

		const onMouseDown = e => {
			if (e.button !== 0) return;
			if (ignoreSelector && e.target && e.target.closest && e.target.closest(ignoreSelector)) return;
			dragging = true;
			const rect = box.getBoundingClientRect();
			offsetX = e.clientX - rect.left;
			offsetY = e.clientY - rect.top;
			box.style.right = 'auto';
			box.style.bottom = 'auto';
			box.style.left = rect.left + 'px';
			box.style.top = rect.top + 'px';
			e.preventDefault();
		};

		const onMouseMove = e => {
			if (!dragging) return;
			const cx = e.clientX;
			const cy = e.clientY;
			if (rafId) cancelAnimationFrame(rafId);
			rafId = requestAnimationFrame(() => {
				if (!dragging) return;
				const maxX = Math.max(0, window.innerWidth - box.offsetWidth);
				const maxY = Math.max(0, window.innerHeight - box.offsetHeight);
				const nl = Math.min(maxX, Math.max(0, cx - offsetX));
				const nt = Math.min(maxY, Math.max(0, cy - offsetY));
				box.style.left = nl + 'px';
				box.style.top = nt + 'px';
				if (typeof onMoveCallback === 'function') onMoveCallback(nl, nt);
			});
		};

		const onMouseUp = () => {
			dragging = false;
			if (rafId) {
				cancelAnimationFrame(rafId);
				rafId = 0;
			}
		};

		handle.addEventListener('mousedown', onMouseDown);
		document.addEventListener('mousemove', onMouseMove);
		document.addEventListener('mouseup', onMouseUp);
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
			if (!el || el.nodeType !== 1) return;
			const avUrl = getMatchedUrl(el);
			if (!avUrl) return;
			if (el.matches && el.matches('.userdetails img.trainersprite')) {
				if (el.dataset.thmAv !== avUrl) {
					el.dataset.thmAv = avUrl;
					el.src = avUrl;
					el.style.objectFit = 'contain';
				}
			} else if (el.matches && el.matches('.innerbattle .trainersprite, .trainer .trainersprite')) {
				if (el.dataset.thmAv !== avUrl) {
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
			if (!root || root.nodeType !== 1) return;
			applyAv(root);
			if (root.querySelectorAll) {
				root.querySelectorAll('.userdetails img.trainersprite, .innerbattle .trainersprite, .trainer .trainersprite').forEach(applyAv);
			}
		};

		if (window._thmAvObs) window._thmAvObs.disconnect();
		scanAv(document.body);

		const avObs = new MutationObserver(muts => {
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

	const initModsDex = () => {
		if (window.__smgDmInitialized) return;
		window.__smgDmInitialized = true;

		const ID = 'smg-dm-box';
		const DEX_JSON_URL = 'https://raw.githubusercontent.com/charizard8888/Testing/refs/heads/main/dist/dex.min.json';
		const GM_UI_KEY = 'smg_dm_ui_v12';
		const MAX_VISIBLE_ENTITIES = 3;

		const TYPES = new Set([
			'bug', 'dark', 'dragon', 'electric', 'fairy', 'fighting', 'fire', 'flying',
			'ghost', 'grass', 'ground', 'ice', 'normal', 'poison', 'psychic', 'rock',
			'steel', 'stellar', 'water',
		]);

		const CATS = new Map([
			['physical', 'Physical'],
			['special', 'Special'],
			['status', 'Status'],
		]);

		const STD_CAT = {
			airslash: 'special', aerialace: 'physical', uturn: 'physical', voltswitch: 'special',
			flipturn: 'physical', knockoff: 'physical', closecombat: 'physical', earthquake: 'physical',
			dracometeor: 'special', moonblast: 'special', icebeam: 'special', thunderbolt: 'special',
			flamethrower: 'special', fireblast: 'special', hydropump: 'special', scald: 'special',
			shadowball: 'special', darkpulse: 'special', sludgebomb: 'special', sludgewave: 'special',
			psychic: 'special', psyshock: 'special', earthpower: 'special', flashcannon: 'special',
			dazzlinggleam: 'special', hurricane: 'special', leafstorm: 'special', gigadrain: 'special',
			energyball: 'special', powerwhip: 'physical', ironhead: 'physical', bulletpunch: 'physical',
			machpunch: 'physical', suckerpunch: 'physical', aquajet: 'physical', iceshard: 'physical',
			extremespeed: 'physical', flareblitz: 'physical', wavecrash: 'physical', stoneedge: 'physical',
			rockslide: 'physical', poisonjab: 'physical', crunch: 'physical', nightslash: 'physical',
			leafblade: 'physical', sacredsword: 'physical', rapidspin: 'physical', diamondstorm: 'physical',
			swordsdance: 'status', nastyplot: 'status', calmmind: 'status', dragondance: 'status',
			bulkup: 'status', willowisp: 'status', thunderwave: 'status', toxic: 'status',
			stealthrock: 'status', spikes: 'status', toxicspikes: 'status', defog: 'status',
			roost: 'status', recover: 'status', slackoff: 'status', synthesis: 'status',
			protect: 'status', substitute: 'status', taunt: 'status', encore: 'status',
			trick: 'status', partingshot: 'status', yawn: 'status', wish: 'status',
		};

		function safeGmGet(key, fallback) {
			try {
				const v = localStorage.getItem(key);
				return v !== null ? v : fallback;
			} catch (e) {}
			return fallback;
		}

		function safeGmSet(key, val) {
			try {
				localStorage.setItem(key, val);
				return true;
			} catch (e) {}
			return false;
		}

		function loadUiState() {
			const def = { isOpen: false, query: '', modFilter: '', left: null, top: null };
			try {
				const raw = safeGmGet(GM_UI_KEY, '');
				if (raw) {
					const p = typeof raw === 'string' ? JSON.parse(raw) : raw;
					if (p && typeof p === 'object') {
						return {
							isOpen: false,
							query: typeof p.query === 'string' ? p.query : '',
							modFilter: typeof p.modFilter === 'string' ? p.modFilter : '',
							left: typeof p.left === 'number' ? p.left : null,
							top: typeof p.top === 'number' ? p.top : null,
						};
					}
				}
			} catch (e) {}
			return def;
		}

		let uiState = loadUiState();

		function saveUiState(patch) {
			uiState = Object.assign({}, uiState, patch || {});
			safeGmSet(GM_UI_KEY, JSON.stringify(uiState));
		}

		function normKey(s) {
			return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
		}

		function escDm(s) {
			return String(s || '')
				.replace(/&/g, '&amp;')
				.replace(/</g, '&lt;')
				.replace(/>/g, '&gt;')
				.replace(/"/g, '&quot;');
		}

		function humanizeMove(slug) {
			const raw = String(slug || '').trim();
			if (!raw) return '';
			const spaced = raw
				.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
				.replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
				.replace(/[-_]+/g, ' ')
				.replace(/\s+/g, ' ')
				.trim();
			return spaced.replace(/\b\w/g, function (c) { return c.toUpperCase(); });
		}

		const dexState = {
			modNames: [],
			mods: new Map(),
			sdCat: new Map(),
			sdName: new Map(),
			loaded: false,
		};

		function toMap(obj, valFn) {
			const m = new Map();
			if (!obj || typeof obj !== 'object') return m;
			Object.keys(obj).forEach(function (k) {
				const nk = normKey(k);
				const v = valFn ? valFn(obj[k]) : obj[k];
				if (nk && v !== undefined && v !== null) m.set(nk, v);
			});
			return m;
		}

		function hydrateFromDexJson(data, onProgress) {
			if (!data || typeof data !== 'object') throw new Error('Invalid dex.min.json payload');
			const rawMods = data.mods || {};
			const names = Array.isArray(data.modNames) && data.modNames.length
				? data.modNames.slice()
				: Object.keys(rawMods);

			dexState.modNames = names;
			dexState.mods = new Map();

			names.forEach(function (mName, idx) {
				const mData = rawMods[mName] || rawMods[normKey(mName)];
				if (!mData) return;
				dexState.mods.set(normKey(mName), {
					modName: mData.modName || mName,
					mons: toMap(mData.mons),
					learnsets: toMap(mData.learnsets, function (arr) {
						return Array.isArray(arr) ? arr.map(normKey) : null;
					}),
					dmMoves: toMap(mData.dmMoves),
					items: toMap(mData.items),
					abilities: toMap(mData.abilities),
					spritesFront: toMap(mData.spritesFront, function (u) {
						return Array.isArray(u) && u.length ? u : null;
					}),
				});
				if (typeof onProgress === 'function' && (idx % 25 === 0 || idx === names.length - 1)) {
					const pct = 45 + Math.round(((idx + 1) / Math.max(1, names.length)) * 50);
					onProgress('Indexing ' + (idx + 1) + ' of ' + names.length + ' mods...', pct);
				}
			});

			const sd = data.sdMoves || {};
			dexState.sdCat = toMap(sd.catMap, function (c) { return String(c || '').toLowerCase(); });
			dexState.sdName = toMap(sd.nameMap, function (n) { return String(n || ''); });
			dexState.loaded = true;
		}

		function fetchDexJson(onProgress) {
			return new Promise(function (resolve, reject) {
				const url = DEX_JSON_URL + '?t=' + Date.now();
				fetch(url)
					.then(function (r) {
						if (!r.ok) throw new Error('HTTP ' + r.status);
						if (typeof onProgress === 'function') onProgress('Parsing dex.min.json...', 42);
						return r.json();
					})
					.then(resolve)
					.catch(reject);
			});
		}

		function closeDex(explicitUserClose) {
			if (explicitUserClose) saveUiState({ isOpen: false });
			if (typeof window.__smgDmClean === 'function') {
				try { window.__smgDmClean(); } catch (e) {}
				window.__smgDmClean = null;
			}
			const existing = document.getElementById(ID);
			if (existing) existing.remove();
			const strayDrop = document.getElementById('smg-dm-mod-drop');
			if (strayDrop) strayDrop.remove();
			if (typeof window._thmSyncToggle === 'function') window._thmSyncToggle();
		}

		function openDex(fromUserToggle) {
			if (!document.body) return;
			if (document.getElementById(ID)) return;
			if (fromUserToggle) saveUiState({ isOpen: true });

			const box = document.createElement('div');
			box.id = ID;
			const posCss = (typeof uiState.left === 'number' && typeof uiState.top === 'number')
				? ('left:' + Math.max(0, uiState.left) + 'px;top:' + Math.max(0, uiState.top) + 'px;right:auto;')
				: 'top:56px;right:16px;';

			box.style.cssText =
				'position:fixed;' + posCss +
				'width:360px;max-width:95vw;max-height:84vh;display:flex;flex-direction:column;' +
				'z-index:2147483647;background:#22262e;color:#e2e6ed;border:1px solid #383f4d;' +
				'border-radius:4px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;' +
				'font-size:12px;line-height:1.35;box-shadow:0 8px 24px rgba(0,0,0,0.55);pointer-events:auto;';

			box.innerHTML =
				'<div id="smg-dm-hdr" style="background:#2b303a;border-bottom:1px solid #383f4d;padding:5px 9px;display:flex;justify-content:space-between;align-items:center;font-weight:700;color:#e6b85c;cursor:move;user-select:none;border-radius:4px 4px 0 0;font-size:12px;">' +
					'<span>Universal Pet Mods Dex</span>' +
					'<div style="display:flex;gap:4px;align-items:center;">' +
						'<button id="smg-dm-ref" type="button" title="Reload dex.min.json" style="background:#22262e;color:#9aa3b2;border:1px solid #464f60;border-radius:3px;padding:0 5px;font-family:monospace;font-size:11px;line-height:1.25;cursor:pointer;">↻</button>' +
						'<button id="smg-dm-close" type="button" title="Close (stays closed until toggled)" style="background:#22262e;color:#e2e6ed;border:1px solid #464f60;border-radius:3px;padding:0 6px;font-family:monospace;font-size:12px;font-weight:700;cursor:pointer;">&#10005;</button>' +
					'</div>' +
				'</div>' +
				'<div style="padding:5px 9px;background:#1e2127;border-bottom:1px solid #383f4d;display:flex;gap:5px;align-items:center;">' +
					'<input id="smg-dm-q" type="text" placeholder="Mon, Move, Item, Ability or Mon + Mod..." style="flex:1;min-width:0;background:#171a1f;color:#e2e6ed;border:1px solid #464f60;border-radius:3px;padding:4px 6px;font-family:monospace;font-size:12px;">' +
					'<button id="smg-dm-go" type="button" style="background:#2b303a;color:#e2e6ed;border:1px solid #464f60;border-radius:3px;padding:4px 8px;font-size:12px;font-weight:600;cursor:pointer;">Find</button>' +
				'</div>' +
				'<div style="padding:5px 9px;background:#1b1f26;border-bottom:1px solid #383f4d;position:relative;font-size:12px;">' +
					'<div style="display:flex;gap:5px;align-items:center;">' +
						'<label for="smg-dm-mod" style="color:#9aa3b2;white-space:nowrap;">mod:</label>' +
						'<input id="smg-dm-mod" type="text" autocomplete="off" placeholder="All mods (type mod name)..." style="flex:1;min-width:0;background:#171a1f;color:#e2e6ed;border:1px solid #464f60;border-radius:3px;padding:3px 6px;font-family:monospace;font-size:12px;">' +
					'</div>' +
					'<div id="smg-dm-mod-drop" style="display:none;position:fixed;z-index:2147483647;background:#171a1f;border:1px solid #464f60;border-radius:3px;max-height:150px;overflow-y:auto;box-shadow:0 6px 18px rgba(0,0,0,0.6);"></div>' +
				'</div>' +
				'<div id="smg-dm-st-wrap" style="background:#1b1f26;border-bottom:1px solid #383f4d;position:relative;overflow:hidden;">' +
					'<div id="smg-dm-st-bar" style="position:absolute;left:0;top:0;bottom:0;width:0%;background:rgba(230,184,92,0.18);transition:width 0.15s ease;pointer-events:none;"></div>' +
					'<div id="smg-dm-st" style="position:relative;padding:3px 9px;font-size:12px;color:#9aa3b2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Loading dex.min.json...</div>' +
				'</div>' +
				'<div id="smg-dm-body" style="padding:7px 9px;max-height:300px;overflow-y:auto;overflow-x:hidden;font-size:12px;">' +
					'<div style="color:#788292;font-size:12px;">Select text on page or search above.</div>' +
				'</div>';

			document.body.appendChild(box);

			const hdr = document.getElementById('smg-dm-hdr');
			const closeBtn = document.getElementById('smg-dm-close');
			const refBtn = document.getElementById('smg-dm-ref');
			const qInp = document.getElementById('smg-dm-q');
			const goBtn = document.getElementById('smg-dm-go');
			const modInp = document.getElementById('smg-dm-mod');
			const modDrop = document.getElementById('smg-dm-mod-drop');
			const stEl = document.getElementById('smg-dm-st');
			const stBar = document.getElementById('smg-dm-st-bar');
			const bodyEl = document.getElementById('smg-dm-body');

			modInp.value = uiState.modFilter || '';
			if (uiState.query) qInp.value = uiState.query;

			[qInp, modInp].forEach(function (inp) {
				['keydown', 'keypress', 'keyup'].forEach(function (evName) {
					inp.addEventListener(evName, function (e) {
						if (evName === 'keydown' && inp === qInp && (e.key === 'Enter' || e.keyCode === 13)) {
							e.preventDefault();
							runLookup(qInp.value);
						}
						e.stopPropagation();
						if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
					}, true);
				});
				['mousedown', 'pointerdown', 'click', 'focus'].forEach(function (evName) {
					inp.addEventListener(evName, function (e) { e.stopPropagation(); }, true);
				});
			});

			function setSt(msg, pct) {
				if (stEl) stEl.textContent = msg;
				if (stBar && typeof pct === 'number') {
					stBar.style.width = Math.max(0, Math.min(100, pct)) + '%';
				}
			}

			function bindImageFallbacks() {
				if (!bodyEl) return;
				bodyEl.querySelectorAll('img[data-urls]').forEach(function (img) {
					if (img.dataset.smgBound === '1') return;
					img.dataset.smgBound = '1';
					let urls = [];
					try { urls = JSON.parse(img.getAttribute('data-urls') || '[]'); } catch (e) {}
					let idx = 0;
					function nextUrl() {
						if (idx >= urls.length) {
							if (img.dataset.fallbackText === '1') {
								const sp = document.createElement('span');
								sp.textContent = img.alt || '';
								img.replaceWith(sp);
							} else {
								img.style.display = 'none';
							}
							return;
						}
						img.src = urls[idx++];
					}
					img.addEventListener('error', nextUrl);
				});
			}

			function positionModDrop() {
				if (!modDrop || modDrop.style.display === 'none') return;
				const r = modInp.getBoundingClientRect();
				modDrop.style.left = r.left + 'px';
				modDrop.style.top = (r.bottom + 2) + 'px';
				modDrop.style.width = r.width + 'px';
			}

			makeBoxDraggable(box, hdr, '#smg-dm-close, #smg-dm-ref', function (nl, nt) {
				saveUiState({ left: nl, top: nt });
				positionModDrop();
			});

			function renderModDrop() {
				const ft = normKey(modInp.value);
				const candidates = dexState.modNames.filter(function (n) {
					return !ft || normKey(n).includes(ft);
				});
				if (!candidates.length) { modDrop.style.display = 'none'; return; }
				modDrop.innerHTML = '';
				candidates.slice(0, 25).forEach(function (n) {
					const opt = document.createElement('div');
					opt.textContent = n;
					opt.style.cssText = 'padding:4px 7px;cursor:pointer;font-family:monospace;font-size:12px;color:#e2e6ed;border-bottom:1px solid #252b36;';
					opt.onmouseenter = function () { opt.style.background = '#2b303a'; opt.style.color = '#e6b85c'; };
					opt.onmouseleave = function () { opt.style.background = 'transparent'; opt.style.color = '#e2e6ed'; };
					opt.onmousedown = function (e) {
						e.preventDefault();
						e.stopPropagation();
						modInp.value = n;
						saveUiState({ modFilter: n });
						modDrop.style.display = 'none';
						if (qInp.value.trim()) runLookup(qInp.value.trim());
					};
					modDrop.appendChild(opt);
				});
				modDrop.style.display = 'block';
				positionModDrop();
			}

			function findModByNormalized(rawToken) {
				const tk = normKey(rawToken);
				if (!tk || tk.length < 2) return null;
				if (dexState.mods.has(tk)) return dexState.mods.get(tk);
				const all = Array.from(dexState.mods.values());
				for (let i = 0; i < all.length; i++) {
					if (normKey(all[i].modName) === tk) return all[i];
				}
				for (let i = 0; i < all.length; i++) {
					if (normKey(all[i].modName).startsWith(tk)) return all[i];
				}
				for (let i = 0; i < all.length; i++) {
					if (normKey(all[i].modName).includes(tk)) return all[i];
				}
				return null;
			}

			function parseQueryAndMod(rawQ) {
				const trimmed = String(rawQ || '').trim().replace(/^:+|:+$/g, '');
				if (!trimmed) return { query: '', forcedMod: null };
				const singleMod = findModByNormalized(trimmed);
				if (singleMod && normKey(trimmed) === normKey(singleMod.modName)) {
					return { query: '', forcedMod: singleMod };
				}
				const parts = trimmed.split(/\s+/).filter(Boolean);
				if (parts.length >= 2) {
					for (let splitIdx = parts.length - 1; splitIdx >= 1; splitIdx--) {
						const tailMod = findModByNormalized(parts.slice(splitIdx).join(''));
						if (tailMod && normKey(parts.slice(splitIdx).join('')) === normKey(tailMod.modName)) {
							return { query: parts.slice(0, splitIdx).join(' ').trim(), forcedMod: tailMod };
						}
					}
					for (let endIdx = 1; endIdx < parts.length; endIdx++) {
						const headMod = findModByNormalized(parts.slice(0, endIdx).join(''));
						if (headMod && normKey(parts.slice(0, endIdx).join('')) === normKey(headMod.modName)) {
							return { query: parts.slice(endIdx).join(' ').trim(), forcedMod: headMod };
						}
					}
					const lastFuzzy = findModByNormalized(parts[parts.length - 1]);
					if (lastFuzzy) return { query: parts.slice(0, -1).join(' ').trim(), forcedMod: lastFuzzy };
					const firstFuzzy = findModByNormalized(parts[0]);
					if (firstFuzzy) return { query: parts.slice(1).join(' ').trim(), forcedMod: firstFuzzy };
				}
				return { query: trimmed, forcedMod: null };
			}

			function getTargetModBundles(forcedMod) {
				if (forcedMod) return [forcedMod];
				const qMod = normKey(modInp.value);
				if (!qMod) return Array.from(dexState.mods.values());
				const hit = findModByNormalized(modInp.value);
				return hit ? [hit] : Array.from(dexState.mods.values());
			}

			function typeImgHtml(t) {
				const low = String(t || '').toLowerCase().trim();
				if (!TYPES.has(low)) return '<span>' + escDm(t) + '</span>';
				const cap = low.charAt(0).toUpperCase() + low.slice(1);
				const u = 'https://play.pokemonshowdown.com/sprites/types/' + cap + '.png';
				return '<img src="' + escDm(u) + '" data-urls=\'' + escDm(JSON.stringify([u])) + '\' data-fallback-text="1" alt="' + cap + '" title="' + cap + '" style="width:32px;height:14px;vertical-align:middle;margin-right:3px;image-rendering:pixelated;" />';
			}

			function catImgHtml(catKey) {
				const cap = CATS.get(catKey) || catKey;
				const u = 'https://play.pokemonshowdown.com/sprites/categories/' + cap + '.png';
				return '<img src="' + escDm(u) + '" data-urls=\'' + escDm(JSON.stringify([u])) + '\' data-fallback-text="1" alt="' + cap + '" title="' + cap + '" style="width:32px;height:14px;vertical-align:middle;margin-right:4px;image-rendering:pixelated;" />';
			}

			function frontSpriteHtml(modBundle, slug, displayName) {
				const clean = normKey(slug);
				if (!clean) return '';
				const fromJson = modBundle && modBundle.spritesFront && modBundle.spritesFront.get(clean);
				const mSeg = encodeURIComponent((modBundle && modBundle.modName) || 'deltamon');
				const list = (Array.isArray(fromJson) && fromJson.length)
					? fromJson.slice()
					: [
						'https://raw.githubusercontent.com/scoopapa/DH2/main/data/mods/' + mSeg + '/sprites/front/' + clean + '.png',
						'https://raw.githubusercontent.com/scoopapa/DH2/master/data/mods/' + mSeg + '/sprites/front/' + clean + '.png',
						'https://raw.githubusercontent.com/scoopapa/DH2/main/data/mods/deltamon/sprites/front/' + clean + '.png',
						'https://play.pokemonshowdown.com/sprites/dex/' + clean + '.png',
					];
				return '<img src="' + escDm(list[0]) + '" data-urls=\'' + escDm(JSON.stringify(list.slice(1))) + '\' alt="' + escDm(displayName || slug) + '" title="' + escDm(displayName || slug) + '" style="max-width:92px;height:auto;image-rendering:pixelated;display:block;" />';
			}

			function findInMap(map, query) {
				const k = normKey(query);
				if (!k || !map || !map.size) return null;
				if (map.has(k)) return { key: k, item: map.get(k) };
				for (const [ek, it] of map.entries()) {
					if (ek.startsWith(k)) return { key: ek, item: it };
				}
				for (const [ek, it] of map.entries()) {
					const nm = normKey(it && it.n);
					if ((nm && (nm === k || nm.startsWith(k) || nm.includes(k))) || ek.includes(k)) {
						return { key: ek, item: it };
					}
				}
				return null;
			}

			function formatStatLine(bp, acc, pp) {
				const bpStr = (typeof bp === 'number' && bp > 0) ? (bp + ' BP') : '— BP';
				const accStr = (acc === true) ? '∞ Acc' : ((typeof acc === 'number') ? (acc + '% Acc') : (acc ? String(acc) + ' Acc' : '— Acc'));
				const ppStr = (typeof pp === 'number') ? (pp + ' PP') : '— PP';
				return bpStr + ' / ' + accStr + ' / ' + ppStr;
			}

			function resolveProperMoveName(moveKey, modBundle) {
				const dmMv = modBundle.dmMoves.get(moveKey) || null;
				if (dmMv && dmMv.n) return String(dmMv.n).trim();
				if (dexState.sdName.has(moveKey)) return dexState.sdName.get(moveKey);
				return humanizeMove(moveKey);
			}

			function getMoveCategory(moveKey, dmMv) {
				if (dmMv && dmMv.c) {
					const c = String(dmMv.c).toLowerCase();
					if (CATS.has(c)) return c;
				}
				if (dexState.sdCat.has(moveKey)) return dexState.sdCat.get(moveKey);
				if (STD_CAT[moveKey]) return STD_CAT[moveKey];
				return 'status';
			}

			function collectMonMoveKeys(hit, modBundle) {
				const mon = hit.item || {};
				const keys = [];
				const seen = new Set();
				function addKey(k) {
					const nk = normKey(k);
					if (!nk || seen.has(nk)) return;
					seen.add(nk);
					keys.push(nk);
				}
				function pullFromLs(k) {
					const list = modBundle.learnsets.get(normKey(k));
					if (Array.isArray(list)) {
						for (let i = 0; i < list.length; i++) addKey(list[i]);
					}
				}
				pullFromLs(hit.key);
				if (mon.bs) pullFromLs(mon.bs);
				if (mon.pv) pullFromLs(mon.pv);
				const stripped = hit.key.replace(/(mega|alola|galar|hisui|paldea|therian|origin|primal)$/, '');
				if (stripped && stripped !== hit.key) pullFromLs(stripped);
				return keys;
			}

			function statsTableHtml(s) {
				if (!s) return '';
				const bst = s.hp + s.atk + s.def + s.spa + s.spd + s.spe;
				return '<table style="border-collapse:collapse;font-family:monospace;font-size:12px;margin-top:2px;"><tr style="color:#9aa3b2;font-size:12px;"><td style="padding:0 5px 0 0;">HP</td><td style="padding:0 5px;">Atk</td><td style="padding:0 5px;">Def</td><td style="padding:0 5px;">SpA</td><td style="padding:0 5px;">SpD</td><td style="padding:0 5px;">Spe</td><td style="padding:0 0 0 6px;color:#e6b85c;">BST</td></tr><tr style="font-weight:700;color:#e2e6ed;"><td style="padding:0 5px 0 0;">' + s.hp + '</td><td style="padding:0 5px;">' + s.atk + '</td><td style="padding:0 5px;">' + s.def + '</td><td style="padding:0 5px;">' + s.spa + '</td><td style="padding:0 5px;">' + s.spd + '</td><td style="padding:0 5px;">' + s.spe + '</td><td style="padding:0 0 0 6px;font-weight:400;color:#9aa3b2;">' + bst + '</td></tr></table>';
			}

			function abilityNotesHtml(abils, modBundle) {
				const notes = [];
				const seen = new Set();
				for (let i = 0; i < abils.length; i++) {
					const abHit = findInMap(modBundle.abilities, abils[i]);
					if (!abHit || seen.has(abHit.key)) continue;
					seen.add(abHit.key);
					const d = (abHit.item && abHit.item.d) || '';
					const abName = (abHit.item && abHit.item.n) || abils[i];
					if (d) notes.push('<div style="margin-top:2px;color:#cfd6e0;"><b>' + escDm(abName) + ':</b> ' + escDm(d) + '</div>');
				}
				return notes.join('');
			}

			function renderCustomMoveMiniCard(moveName, dmMv) {
				const typeVal = dmMv.t || '';
				const catVal = String(dmMv.c || '').toLowerCase();
				const bp = (dmMv.bp !== undefined) ? dmMv.bp : null;
				const acc = (dmMv.acc !== undefined) ? dmMv.acc : null;
				const pp = (dmMv.pp !== undefined) ? dmMv.pp : null;
				const sd = dmMv.d || '';
				return '<div style="background:#1e2127;border:1px solid #383f4d;border-radius:3px;padding:5px 7px;margin-top:4px;font-size:12px;"><div style="color:#9aa3b2;">Move</div><div style="font-weight:700;color:#e6b85c;">' + escDm(moveName) + '</div><div style="margin-top:2px;display:flex;align-items:center;gap:5px;flex-wrap:wrap;">' + (catVal && CATS.has(catVal) ? catImgHtml(catVal) : '') + (typeVal ? typeImgHtml(typeVal) : '') + '<span style="font-family:monospace;color:#cfd6e0;">' + escDm(formatStatLine(bp, acc, pp)) + '</span></div>' + (sd ? '<div style="margin-top:3px;color:#cfd6e0;">' + escDm(sd) + '</div>' : '') + '</div>';
			}

			function wrapEntity(innerHtml) {
				return '<div class="dm-ent" style="margin-bottom:6px;">' + innerHtml + '</div>';
			}

			function renderMonCard(hit, modBundle, showModTag) {
				const mon = hit.item || {};
				const name = mon.n || hit.key;
				const types = Array.isArray(mon.t) ? mon.t : [];
				const stats = mon.s || null;
				const abils = Array.isArray(mon.a) ? mon.a : [];
				const desc = mon.d || '';
				const abNotes = abilityNotesHtml(abils, modBundle);
				const moveKeys = collectMonMoveKeys(hit, modBundle);
				const byCat = { physical: [], special: [], status: [] };
				const seenNames = new Set();
				const customMoveCards = [];
				const seenCustom = new Set();

				for (let i = 0; i < moveKeys.length; i++) {
					const mk = moveKeys[i];
					const dmMv = modBundle.dmMoves.get(mk) || null;
					const moveName = resolveProperMoveName(mk, modBundle);
					const cat = getMoveCategory(mk, dmMv);
					const ded = cat + '|' + moveName.toLowerCase();
					if (!seenNames.has(ded)) { seenNames.add(ded); byCat[cat].push(escDm(moveName)); }
					if (dmMv && !seenCustom.has(mk)) { seenCustom.add(mk); customMoveCards.push(renderCustomMoveMiniCard(moveName, dmMv)); }
				}

				let html = '<table style="width:100%;border-collapse:collapse;margin-bottom:4px;font-size:12px;"><tr><td style="width:98px;vertical-align:top;padding:2px 8px 2px 0;">' + frontSpriteHtml(modBundle, hit.key, name) + '</td><td style="vertical-align:top;padding:2px 0;"><div style="font-weight:700;color:#e6b85c;margin-bottom:2px;">' + escDm(name) + (showModTag ? ' <span style="color:#9aa3b2;font-weight:400;">(' + escDm(modBundle.modName) + ')</span>' : '') + '</div>' + (types.length ? '<div style="margin-bottom:2px;">' + types.map(typeImgHtml).join(' ') + '</div>' : '') + (abils.length ? '<div style="margin-bottom:2px;">' + escDm(abils.join(', ')) + '</div>' : '') + statsTableHtml(stats) + '</td></tr></table>';
				if (desc) html += '<div style="margin-bottom:4px;color:#b8c2d1;">' + escDm(desc) + '</div>';
				if (abNotes) html += '<div style="margin-bottom:6px;">' + abNotes + '</div>';

				const catSections = [];
				['physical', 'special', 'status'].forEach(function (catKey) {
					const list = byCat[catKey];
					if (!list.length) return;
					catSections.push('<div style="margin-bottom:5px;"><div style="font-weight:600;margin-bottom:2px;display:flex;align-items:center;">' + catImgHtml(catKey) + '<span>(' + list.length + ')</span></div><div style="color:#cfd6e0;">' + list.join(', ') + '</div></div>');
				});
				if (customMoveCards.length) {
					catSections.push('<details open style="margin-top:6px;background:#111419;border:1px solid #383f4d;border-radius:3px;"><summary style="cursor:pointer;padding:3px 7px;background:#2b303a;font-size:12px;font-weight:700;color:#e6b85c;">Custom Moves (' + customMoveCards.length + ')</summary><div style="padding:4px 7px 6px;">' + customMoveCards.join('') + '</div></details>');
				}
				if (catSections.length) {
					html += '<details style="background:#171a1f;border:1px solid #383f4d;border-radius:3px;"><summary style="cursor:pointer;padding:4px 8px;background:#2b303a;font-size:12px;font-weight:700;color:#e6b85c;">Moves (' + moveKeys.length + ')</summary><div style="padding:6px 8px;font-size:12px;">' + catSections.join('') + '</div></details>';
				}
				return wrapEntity(html);
			}

			function renderEntryCard(kindLabel, hit, modBundle, showModTag) {
				const it = hit.item || {};
				const name = it.n || humanizeMove(hit.key);
				const typeVal = it.t || '';
				const catVal = String(it.c || '').toLowerCase();
				const bpVal = (it.bp !== undefined) ? it.bp : null;
				const accVal = (it.acc !== undefined) ? it.acc : null;
				const ppVal = (it.pp !== undefined) ? it.pp : null;
				const descVal = it.d || '';
				const hasMoveStats = (kindLabel === 'Move') && (bpVal !== null || accVal !== null || ppVal !== null);
				let html = '<div style="background:#171a1f;border:1px solid #383f4d;border-radius:3px;padding:6px 8px;font-size:12px;"><div style="color:#9aa3b2;">' + escDm(kindLabel) + (showModTag ? ' &bull; ' + escDm(modBundle.modName) : '') + '</div><div style="font-weight:700;color:#e6b85c;">' + escDm(name) + '</div>';
				if ((catVal && CATS.has(catVal)) || typeVal || hasMoveStats) {
					html += '<div style="margin-top:2px;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' + (catVal && CATS.has(catVal) ? catImgHtml(catVal) : '') + (typeVal ? typeImgHtml(typeVal) : '') + (hasMoveStats ? '<span style="font-family:monospace;color:#b8c2d1;">' + escDm(formatStatLine(bpVal, accVal, ppVal)) + '</span>' : '') + '</div>';
				}
				if (descVal) html += '<div style="margin-top:3px;color:#cfd6e0;">' + escDm(descVal) + '</div>';
				html += '</div>';
				return wrapEntity(html);
			}

			function applyEntityScrollCap() {
				const ents = bodyEl.querySelectorAll('.dm-ent');
				const over = ents.length > MAX_VISIBLE_ENTITIES;
				bodyEl.style.maxHeight = over ? '300px' : 'none';
				bodyEl.style.overflowY = over ? 'auto' : 'visible';
			}

			function runLookup(rawQ) {
				const trimmed = String(rawQ || '').trim().replace(/^:+|:+$/g, '');
				saveUiState({ query: trimmed });
				if (!trimmed) return;
				qInp.value = trimmed;

				if (!dexState.loaded) {
					setSt('Loading dex.min.json...', 25);
					return;
				}

				const parsed = parseQueryAndMod(trimmed);
				const cleanQ = parsed.query;
				if (!cleanQ) {
					if (parsed.forcedMod) {
						modInp.value = parsed.forcedMod.modName;
						saveUiState({ modFilter: parsed.forcedMod.modName });
						setSt('Filtered to ' + parsed.forcedMod.modName, 100);
					}
					return;
				}

				const targets = getTargetModBundles(parsed.forcedMod);
				const multi = !parsed.forcedMod && targets.length > 1;
				const entities = [];

				for (let i = 0; i < targets.length; i++) {
					const mObj = targets[i];
					const monHit = findInMap(mObj.mons, cleanQ);
					const mvHit = findInMap(mObj.dmMoves, cleanQ);
					const itHit = findInMap(mObj.items, cleanQ);
					const abHit = findInMap(mObj.abilities, cleanQ);
					if (monHit) entities.push(renderMonCard(monHit, mObj, multi));
					if (mvHit) entities.push(renderEntryCard('Move', mvHit, mObj, multi));
					if (itHit) entities.push(renderEntryCard('Item', itHit, mObj, multi));
					if (abHit) entities.push(renderEntryCard('Ability', abHit, mObj, multi));
				}

				if (!entities.length) {
					bodyEl.innerHTML = '<div style="color:#9aa3b2;font-size:12px;">No match for "<b>' + escDm(trimmed) + '</b>".</div>';
					applyEntityScrollCap();
					setSt('No match (' + dexState.modNames.length + ' mods)', 100);
					return;
				}

				bodyEl.scrollTop = 0;
				bodyEl.innerHTML = entities.join('');
				bindImageFallbacks();
				applyEntityScrollCap();
				setSt('Ready (' + entities.length + ' match' + (entities.length === 1 ? '' : 'es') + ')', 100);
			}

			function initDex(forceRefresh) {
				if (!forceRefresh && window.__smgDmDexMem) {
					hydrateFromDexJson(window.__smgDmDexMem, setSt);
					setSt('Ready (' + dexState.modNames.length + ' mods)', 100);
					if (qInp.value.trim()) runLookup(qInp.value.trim());
					return;
				}
				setSt('Fetching dex.min.json...', 5);
				fetchDexJson(setSt)
					.then(function (json) {
						window.__smgDmDexMem = json;
						hydrateFromDexJson(json, setSt);
						setSt('Ready (' + dexState.modNames.length + ' mods)', 100);
						if (qInp.value.trim()) runLookup(qInp.value.trim());
					})
					.catch(function (err) {
						setSt('Error: ' + err.message, 0);
					});
			}

			function onSelChange() {
				try {
					const s = window.getSelection();
					if (!s || s.isCollapsed || box.contains(s.anchorNode)) return;
					const txt = String(s.toString() || '').trim();
					if (txt && txt.length <= 45) runLookup(txt);
				} catch (e) {}
			}

			document.addEventListener('selectionchange', onSelChange);
			goBtn.addEventListener('click', function (e) {
				e.preventDefault();
				e.stopPropagation();
				runLookup(qInp.value);
			});
			qInp.addEventListener('input', function () {
				saveUiState({ query: qInp.value });
			});
			modInp.addEventListener('focus', renderModDrop);
			modInp.addEventListener('click', renderModDrop);
			modInp.addEventListener('input', function () {
				saveUiState({ modFilter: String(modInp.value || '').trim() });
				renderModDrop();
				if (qInp.value.trim()) runLookup(qInp.value.trim());
			});
			modInp.addEventListener('blur', function () {
				setTimeout(function () { if (modDrop) modDrop.style.display = 'none'; }, 120);
			});
			window.addEventListener('resize', positionModDrop);
			refBtn.addEventListener('click', function (e) {
				e.preventDefault();
				e.stopPropagation();
				window.__smgDmDexMem = null;
				initDex(true);
			});

			function cleanup() {
				document.removeEventListener('selectionchange', onSelChange);
				window.removeEventListener('resize', positionModDrop);
				if (modDrop && modDrop.parentNode) modDrop.remove();
			}

			window.__smgDmClean = cleanup;
			closeBtn.addEventListener('click', function (e) {
				e.preventDefault();
				e.stopPropagation();
				closeDex(true);
			});

			initDex(false);
		}

		function toggleDex() {
			if (document.getElementById(ID)) {
				closeDex(true);
			} else {
				openDex(true);
				setTimeout(function () {
					const qi = document.getElementById('smg-dm-q');
					if (qi) qi.focus();
				}, 30);
			}
		}

		window.__smgDmOpen = function () {
			openDex(true);
			setTimeout(function () {
				const qi = document.getElementById('smg-dm-q');
				if (qi) qi.focus();
			}, 30);
		};
		window.__smgDmToggle = toggleDex;

		if (!window.__smgDmHotkeyBound) {
			window.__smgDmHotkeyBound = true;
			window.addEventListener('keydown', function (e) {
				const k = String(e.key || '').toLowerCase();
				if (e.altKey && e.shiftKey && (k === 'd' || e.code === 'KeyD')) {
					e.preventDefault();
					e.stopPropagation();
					if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
					toggleDex();
				}
			}, true);
		}
	};

	const initModLoader = async () => {
		if (!window._thmVanillaDex && window.BattlePokedex) {
			window._thmVanillaDex = Object.assign({}, window.BattlePokedex);
		}
		const vanillaDex = window._thmVanillaDex || {};
		setupCustomAvatars();
		initModsDex();
		let customMods = (await idbGet('custom_mods_v1')) || [];
		let dh2Mods = await fetchDh2ModList(false);

		if (!window._thmCheckedSet) {
			window._thmCheckedSet = new Set();
		}
		const checkedSet = window._thmCheckedSet;
		let activeView = 'home'; // 'home' | 'client'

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

		const syncMainToggleState = () => {
			const pill = document.getElementById('thmHeaderPetMods');
			const box = document.getElementById('thmOverlayBox');
			const dex = document.getElementById('smg-dm-box');
			const isOn = (box && box.style.display !== 'none') || !!dex;
			if (!pill) return;
			pill.dataset.active = isOn ? '1' : '0';
			const switchTrack = pill.querySelector('.thmSwTrack');
			const switchThumb = pill.querySelector('.thmSwThumb');
			if (switchTrack) {
				switchTrack.style.background = isOn ? '#5e8c3a' : '#4a505c';
			}
			if (switchThumb) {
				switchThumb.style.transform = isOn ? 'translateX(12px)' : 'translateX(0px)';
				switchThumb.style.background = isOn ? '#e8ffcf' : '#d0d5dd';
			}
			pill.style.background = isOn ? '#3b4a2e' : '#2d323b';
			pill.style.borderColor = isOn ? '#7cb342' : '#525b6b';
		};

		window._thmSyncToggle = syncMainToggleState;

		const applyOverlayView = view => {
			activeView = view;
			const homeEl = document.getElementById('thmHomeView');
			const clientEl = document.getElementById('thmClientView');
			const backBtn = document.getElementById('thmBackHomeBtn');
			const titleEl = document.getElementById('thmOverlayTitle');
			if (homeEl) homeEl.style.display = view === 'home' ? 'grid' : 'none';
			if (clientEl) clientEl.style.display = view === 'client' ? 'block' : 'none';
			if (backBtn) backBtn.style.display = view === 'client' ? 'inline-block' : 'none';
			if (titleEl) {
				titleEl.textContent = view === 'client' ? 'Custom Client Support' : 'Pet Mods Central';
			}
			if (view === 'client') {
				renderCheckboxes();
			}
		};

		const ensureOverlay = (opts = {}) => {
			if (!opts.keepChecks) checkedSet.clear();
			let box = document.getElementById('thmOverlayBox');
			if (!box) {
				box = document.createElement('div');
				box.id = 'thmOverlayBox';
				box.style.cssText = 'position:fixed;top:54px;right:16px;width:350px;background:#181a1f;color:#e6e8ec;border:1px solid #485060;border-radius:6px;padding:12px;z-index:999999;font-family:monospace;box-shadow:0 8px 24px rgba(0,0,0,0.7);';
				box.innerHTML = `
					<div id="thmOverlayHdr" style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #2e333d;padding-bottom:6px;margin-bottom:8px;cursor:move;user-select:none;">
						<strong id="thmOverlayTitle" style="color:#ffcc66;">Pet Mods Central</strong>
						<div style="display:flex;gap:5px;align-items:center;">
							<button id="thmBackHomeBtn" type="button" style="display:none;background:#222834;color:#cfe7ff;border:1px solid #485060;border-radius:3px;padding:2px 7px;cursor:pointer;font-family:monospace;font-size:0.75rem;">← Menu</button>
							<button id="thmCloseBtn" type="button" style="background:#2a2e37;color:#fff;border:1px solid #555;border-radius:3px;padding:2px 7px;cursor:pointer;font-family:monospace;">X</button>
						</div>
					</div>
					<div id="thmHomeView" style="display:grid;gap:8px;">
						<button id="thmOpenClientBtn" type="button" style="width:100%;background:#223347;color:#cfe7ff;border:1px solid #537399;border-radius:4px;padding:8px 10px;cursor:pointer;font-family:monospace;font-size:0.85rem;font-weight:bold;text-align:left;">Custom Client Support</button>
						<button id="thmOpenDexBtn" type="button" style="width:100%;background:#2b303a;color:#e6b85c;border:1px solid #665c3b;border-radius:4px;padding:8px 10px;cursor:pointer;font-family:monospace;font-size:0.85rem;font-weight:bold;text-align:left;">Pet Mods Dex</button>
					</div>
					<div id="thmClientView" style="display:none;">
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
						</div>
						<div id="thmStatus" style="margin-top:8px;font-size:0.78rem;color:#ffcc66;">No mods selected. Check a mod and click Load Selected.</div>
					</div>
				`;
				document.body.appendChild(box);
				makeBoxDraggable(box, document.getElementById('thmOverlayHdr'), '#thmBackHomeBtn, #thmCloseBtn');
				renderCheckboxes();
				applyOverlayView(opts.view || activeView || 'home');

				document.getElementById('thmOpenClientBtn').onclick = () => {
					applyOverlayView('client');
				};
				document.getElementById('thmOpenDexBtn').onclick = () => {
					box.style.display = 'none';
					if (typeof window.__smgDmOpen === 'function') {
						window.__smgDmOpen();
					} else if (typeof window.__smgDmToggle === 'function' && !document.getElementById('smg-dm-box')) {
						window.__smgDmToggle();
					}
					syncMainToggleState();
				};
				document.getElementById('thmBackHomeBtn').onclick = () => {
					applyOverlayView('home');
				};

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

				document.getElementById('thmCloseBtn').onclick = () => {
					box.style.display = 'none';
					syncMainToggleState();
				};
				document.getElementById('thmLoadBtn').onclick = () => runSel(false);
				document.getElementById('thmRefreshBtn').onclick = async () => {
					await idbDel('multi_mods_v2');
					await idbDel('dh2_mods_list_v1');
					dh2Mods = await fetchDh2ModList(true);
					await runSel(true);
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
				applyOverlayView(opts.view || activeView || 'home');
			}
			syncMainToggleState();
		};

		const toggleOverlayWithoutRefresh = () => {
			const box = document.getElementById('thmOverlayBox');
			const dex = document.getElementById('smg-dm-box');
			if (dex) {
				if (typeof window.__smgDmToggle === 'function') window.__smgDmToggle();
				if (box) box.style.display = 'none';
			} else if (box && box.style.display !== 'none') {
				box.style.display = 'none';
			} else {
				ensureOverlay({ keepChecks: true, view: 'home' });
			}
			syncMainToggleState();
		};

		const mountNextToHome = () => {
			if (document.getElementById('thmHeaderPetMods')) {
				syncMainToggleState();
				return;
			}
			const candidates = [...document.querySelectorAll('.header .button, .tabbar .button, .header a, .tabbar a, button, a')];
			const homeEl = candidates.find(el => {
				const txt = String(el.textContent || '').trim().toLowerCase();
				const href = String(el.getAttribute && el.getAttribute('href') || '').toLowerCase();
				return txt === 'home' || href === '/' || href === '#home';
			});

			const btn = document.createElement('button');
			btn.id = 'thmHeaderPetMods';
			btn.type = 'button';
			btn.className = 'button thm-header-petmods';
			btn.title = 'Toggle Pet Mods (Alt+M)';
			btn.style.cssText = 'display:inline-flex;align-items:center;gap:6px;margin-left:6px;padding:3px 8px;background:#2d323b;color:#f0f2f5;border:1px solid #525b6b;border-radius:4px;font-family:Verdana,Helvetica,Arial,sans-serif;font-size:11px;font-weight:bold;cursor:pointer;vertical-align:middle;line-height:1.2;';
			btn.innerHTML = '<span class="thmSwTrack" style="display:inline-flex;align-items:center;width:24px;height:12px;border-radius:12px;background:#4a505c;padding:1px;transition:background 0.15s ease;"><span class="thmSwThumb" style="display:block;width:10px;height:10px;border-radius:50%;background:#d0d5dd;transform:translateX(0px);transition:transform 0.15s ease,background 0.15s ease;"></span></span><span>Pet Mods</span>';
			btn.onclick = e => {
				e.preventDefault();
				e.stopPropagation();
				toggleOverlayWithoutRefresh();
			};

			if (homeEl && homeEl.parentNode) {
				homeEl.insertAdjacentElement('afterend', btn);
			} else {
				const bar = document.querySelector('.header, .tabbar');
				if (bar) {
					bar.appendChild(btn);
				} else {
					btn.style.position = 'fixed';
					btn.style.top = '10px';
					btn.style.left = '80px';
					btn.style.zIndex = '999998';
					document.body.appendChild(btn);
				}
			}
			syncMainToggleState();
		};

		window._thmOpenMenu = () => ensureOverlay({ keepChecks: true, view: 'home' });
		window._thmToggleMenu = toggleOverlayWithoutRefresh;

		mountNextToHome();
		const hdrObs = new MutationObserver(() => {
			mountNextToHome();
		});
		hdrObs.observe(document.body, { childList: true, subtree: true });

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
	};

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', initModLoader, { once: true });
	} else {
		initModLoader();
	}
})();
