// ==UserScript==
// @name         Pet Mods Central
// @namespace    https://pokemonshowdown.com/
// @version      1.0.19
// @description  Loads custom Pet Mods / DH2 mods into Pokémon Showdown teambuilder, search, tooltips, /dt cards, and Showdown Tools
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

		const CODING_TOOL_LINKS = [
		{
			label: 'Universal Code Finder',
			url: 'https://charizard8888.github.io/Pet-Mods-Workshop/codefinder.html',
		},
		{
			label: 'Spreadsheet to Code',
			url: 'https://www.smogon.com/forums/threads/solomods-megathread.3711007/post-11206840',
		},
	];

	const PET_MODS_TOOL_LINKS = [
		{
			label: 'Universal Damage Calc',
			url: 'https://charizard8888.github.io/universal-damage-calc/',
		},
		{
			label: 'Fusion Evolution',
			url: 'https://charizard8888.github.io/Pet-Mods-Workshop/fusionevoworkshopdarkmode.html',
		},
		{
			label: 'Cheat Codes',
			url: 'https://charizard8888.github.io/Pet-Mods-Workshop/cheat_codes.html',
		},
	];

	const renderToolLinkBtn = (item, bg, border, color) =>
		`<a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer" style="display:block;width:100%;box-sizing:border-box;text-decoration:none;background:${bg};color:${color};border:1px solid ${border};border-radius:4px;padding:8px 10px;font-family:monospace;font-size:0.85rem;font-weight:bold;">${esc(item.label)} <span style="float:right;opacity:0.7;">↗</span></a>`;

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
			if (/\/front$/i.test(u)) {
				const root = u.replace(/\/front$/i, '');
				return { spr: u, backSpr: root + '/back', ico: root + '/icons' };
			}
			if (/\/back$/i.test(u)) {
				const root = u.replace(/\/back$/i, '');
				return { spr: root + '/front', backSpr: u, ico: root + '/icons' };
			}
			if (/\/icons$/i.test(u)) {
				const root = u.replace(/\/icons$/i, '');
				return { spr: root + '/front', backSpr: root + '/back', ico: u };
			}
			if (/\/sprites$/i.test(u)) {
				return { spr: u + '/front', backSpr: u + '/back', ico: u + '/icons' };
			}
			return { spr: u + '/front', backSpr: u + '/back', ico: u + '/sprites/icons' };
		}
		const b = normUrl(rawBase);
		if (b) return { spr: null, backSpr: b + '/sprites/back', ico: b + '/sprites/icons' };
		return { spr: null, backSpr: null, ico: null };
	};

	const isBackSpriteUrl = url => /\/sprites\/[^/?#]*back[^/?#]*\//i.test(String(url || ''));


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
            'iforgetwhyimhere': 'https://raw.githubusercontent.com/Pet-Mods/ps-dragon-heaven/refs/heads/prep/config/avatars/iforgetwhyimhere.png',
            'anaconja': 'https://i.postimg.cc/RVsYk5Gy/image.webp',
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

	const initRandomTandemNativeTooltip = () => {
		window.__rtNativeCleanup?.();
		window.__rtNativeInitialized = true;

		const SETS_URL = 'https://raw.githubusercontent.com/scoopapa/DH2/refs/heads/main/data/mods/randomtandem/pokedex.ts';

		const getPrettyName = (kind, raw) => {
			const id = toId(raw);
			if (!id) return String(raw || '').trim();
			const dex = window.Dex || window.BattleDex;
			try {
				if (kind === 'ability') {
					const e = dex?.abilities?.get?.(id) || window.BattleAbilities?.[id];
					if (e?.name) return e.name;
				} else if (kind === 'item') {
					const e = dex?.items?.get?.(id) || window.BattleItems?.[id];
					if (e?.name) return e.name;
				} else if (kind === 'move') {
					const e = dex?.moves?.get?.(id) || window.BattleMovedex?.[id];
					if (e?.name) return e.name;
				} else if (kind === 'species') {
					const e = dex?.species?.get?.(id) || window.BattlePokedex?.[id];
					if (e?.name) return e.name;
				}
			} catch (_) {}
			return String(raw || '').trim().replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
		};

		const NAT_MOD = {
			adamant: ['atk', 'spa'], modest: ['spa', 'atk'], jolly: ['spe', 'spa'], timid: ['spe', 'atk'],
			bold: ['def', 'atk'], impish: ['def', 'spa'], calm: ['spd', 'atk'], careful: ['spd', 'spa'],
			brave: ['atk', 'spe'], relaxed: ['def', 'spe'], quiet: ['spa', 'spe'], sassy: ['spd', 'spe'],
			lonely: ['atk', 'def'], naughty: ['atk', 'spd'], mild: ['spa', 'def'], rash: ['spa', 'spd'],
			gentle: ['spd', 'def'], hasty: ['spe', 'def'], naive: ['spe', 'spd'],
		};

		const calcStatsLine = (sid, naturesArr, itemsArr) => {
			const sp = window.Dex?.species?.get?.(sid) || window.BattlePokedex?.[sid];
			const bs = sp?.baseStats;
			if (!bs) return '';
			const hp = sid === 'shedinja' ? 1 : Math.floor((2 * bs.hp + 31 + Math.floor(84 / 4)) * 100 / 100) + 110;
			const calcStat = (k, base) => {
				const baseVal = Math.floor((2 * base + 31 + Math.floor(84 / 4)) * 100 / 100) + 5;
				const mods = naturesArr.map(n => {
					const m = NAT_MOD[toId(n)];
					return !m ? 1 : m[0] === k ? 1.1 : m[1] === k ? 0.9 : 1;
				});
				const lo = Math.floor(baseVal * Math.min(...mods));
				const hi = Math.floor(baseVal * Math.max(...mods));
				return lo === hi ? `${lo}` : `${lo}-${hi}`;
			};
			const atk = calcStat('atk', bs.atk);
			const def = calcStat('def', bs.def);
			const spa = calcStat('spa', bs.spa);
			const spd = calcStat('spd', bs.spd);
			const speRaw = calcStat('spe', bs.spe);
			const hasScarf = itemsArr.some(it => toId(it) === 'choicescarf');
			const speHi = Math.floor(
				(Math.floor((2 * bs.spe + 31 + Math.floor(84 / 4)) * 100 / 100) + 5) *
				Math.max(...naturesArr.map(n => {
					const m = NAT_MOD[toId(n)];
					return !m ? 1 : m[0] === 'spe' ? 1.1 : m[1] === 'spe' ? 0.9 : 1;
				}))
			);
			const speStr = hasScarf ? `${speRaw} (${Math.floor(speHi * 1.5)} Scarf)` : speRaw;
			return `${hp} HP / ${atk} Atk / ${def} Def / ${spa} SpA / ${spd} SpD / ${speStr} Spe`;
		};

		const extractStringList = (block, key) => {
			const out = [];
			const arrRe = new RegExp(`\\b${key}\\s*:\\s*\\[([\\s\\S]*?)\\]`, 'i');
			const arrMatch = block.match(arrRe);
			if (arrMatch) {
				const strRe = /['"`]([^'"`]+)['"`]/g;
				let m;
				while ((m = strRe.exec(arrMatch[1])) !== null) out.push(m[1].trim());
				return out;
			}
			const strMatch = block.match(new RegExp(`\\b${key}\\s*:\\s*['"\`]([^'"\`]+)['"\`]`, 'i'));
			if (strMatch) out.push(strMatch[1].trim());
			return out;
		};

		const findMatching = (text, openIdx, openCh, closeCh) => {
			let depth = 0, quote = '';
			for (let i = openIdx; i < text.length; i++) {
				const ch = text[i];
				if (quote) {
					if (ch === '\\') { i++; continue; }
					if (ch === quote) quote = '';
					continue;
				}
				if (ch === "'" || ch === '"' || ch === '`') { quote = ch; continue; }
				if (ch === openCh) depth++;
				else if (ch === closeCh && --depth === 0) return i;
			}
			return -1;
		};

		const parsePokedexTs = text => {
			const byHead = Object.create(null);
			const byTandem = Object.create(null);
			const keyRe = /(?:^|[\s,{])["']?([a-z0-9_-]+)["']?\s*:\s*\{/gi;
			let km;
			while ((km = keyRe.exec(text)) !== null) {
				const headId = toId(km[1]);
				if (!headId) continue;
				const objStart = text.indexOf('{', km.index);
				if (objStart === -1) continue;
				const objEnd = findMatching(text, objStart, '{', '}');
				if (objEnd === -1) continue;
				const headBody = text.slice(objStart + 1, objEnd);
				const monsMatch = headBody.match(/\bmons\s*:\s*\[/);
				if (!monsMatch) continue;
				const arrStart = headBody.indexOf('[', monsMatch.index);
				const arrEnd = findMatching(headBody, arrStart, '[', ']');
				if (arrEnd === -1) continue;
				const monsBody = headBody.slice(arrStart + 1, arrEnd);
				const headBucket = byHead[headId] || (byHead[headId] = Object.create(null));

				let i = 0;
				while (i < monsBody.length) {
					const tStart = monsBody.indexOf('[', i);
					if (tStart === -1) break;
					const tEnd = findMatching(monsBody, tStart, '[', ']');
					if (tEnd === -1) break;
					const tBody = monsBody.slice(tStart + 1, tEnd);
					const oStart = tBody.indexOf('{');
					if (oStart !== -1) {
						const oEnd = findMatching(tBody, oStart, '{', '}');
						if (oEnd !== -1) {
							const oText = tBody.slice(oStart + 1, oEnd);
							const sid = toId(extractStringList(oText, 'species')[0] || '');
							if (sid) {
								const bucket = headBucket[sid] || (headBucket[sid] = {
									abilities: new Set(), items: new Set(), moves: new Set(), tera: new Set(), natures: new Set(),
								});
								extractStringList(oText, 'ability').forEach(a => bucket.abilities.add(getPrettyName('ability', a)));
								extractStringList(oText, 'item').forEach(it => bucket.items.add(getPrettyName('item', it)));
								extractStringList(oText, 'teraType').forEach(t => bucket.tera.add(getPrettyName('tera', t)));
								extractStringList(oText, 'nature').forEach(n => bucket.natures.add(getPrettyName('nature', n)));
								const afterObj = tBody.slice(oEnd + 1);
								const moveArrRe = /\[([\s\S]*?)\]/g;
								let mm;
								while ((mm = moveArrRe.exec(afterObj)) !== null) {
									const strRe = /['"`]([^'"`]+)['"`]/g;
									let sm;
									while ((sm = strRe.exec(mm[1])) !== null) bucket.moves.add(getPrettyName('move', sm[1].trim()));
								}
							}
						}
					}
					i = tEnd + 1;
				}
			}

			const finalize = (sid, b) => {
				const natArr = [...b.natures];
				const itemArr = [...b.items];
				return {
					stats: calcStatsLine(sid, natArr, itemArr),
					abilities: [...b.abilities].join(', '),
					items: itemArr.join(', '),
					moves: [...b.moves].join(', '),
					tera: [...b.tera],
					natures: natArr.map(n => (/\bnature$/i.test(n) ? n : `${n} Nature`)).join(', '),
				};
			};

			for (const [headId, tMap] of Object.entries(byHead)) {
				for (const [sid, b] of Object.entries(tMap)) {
					(byTandem[sid] || (byTandem[sid] = [])).push({ headId, data: finalize(sid, b) });
				}
			}
			return { byHead, byTandem };
		};

		let dexIndex = { byHead: Object.create(null), byTandem: Object.create(null) };
		let setsLoaded = false;
		let hoveredSid = '', hoveredTarget = null, hoveredIsHead = false, hoveredSide = '1', altExpanded = false, rafId = 0, isAppending = false;

		const getHeadIdsForSide = side => {
			const ids = new Set();
			for (let slot = 0; slot < 3; slot++) {
				const icon = document.querySelector(`.teamicons [data-tooltip="pokemon|${side}|${slot}"]`);
				const lbl = icon?.getAttribute('aria-label') || '';
				if (lbl) ids.add(toId(lbl.replace(/\s*\(active\)\s*/i, '')));
			}
			return ids;
		};

		const isHeadTarget = (el, sid) => {
			if (!el) return false;
			const tip = el.getAttribute?.('data-tooltip') || '';
			const pm = tip.match(/^pokemon\|(\d)\|(\d+)$/);
			if (pm) return Number(pm[2]) < 3;
			const am = tip.match(/^activepokemon\|(\d)\|(\d+)$/);
			if (am) {
				const side = am[1];
				const activeIcons = document.querySelectorAll(`.teamicons [data-tooltip^="pokemon|${side}|"][aria-label*="(active)"]`);
				const activeIcon = activeIcons[Number(am[2])] || activeIcons[0];
				const activeTip = activeIcon?.getAttribute('data-tooltip') || '';
				const slotMatch = activeTip.match(/^pokemon\|\d\|(\d+)$/);
				if (slotMatch && Number(slotMatch[1]) < 3) return true;
				if (sid && getHeadIdsForSide(side).has(sid)) return true;
			}
			return false;
		};

		const getSideFromTarget = el => {
			const tip = el?.getAttribute?.('data-tooltip') || '';
			const m = tip.match(/^(?:pokemon|activepokemon)\|(\d)\|/);
			return m ? m[1] : '1';
		};

		const getSpeciesFromTarget = el => {
			if (!el) return '';
			const tip = el.getAttribute?.('data-tooltip') || '';
			const pm = tip.match(/^pokemon\|(\d)\|(\d+)$/);
			if (pm) {
				const icon = document.querySelector(`.teamicons [data-tooltip="pokemon|${pm[1]}|${pm[2]}"]`);
				const lbl = icon?.getAttribute('aria-label') || '';
				if (lbl) return toId(lbl.replace(/\s*\(active\)\s*/i, ''));
			}
			const am = tip.match(/^activepokemon\|(\d)\|(\d+)$/);
			if (am) {
				const side = am[1];
				const activeIcons = document.querySelectorAll(`.teamicons [data-tooltip^="pokemon|${side}|"][aria-label*="(active)"]`);
				const activeIcon = activeIcons[Number(am[2])] || activeIcons[0];
				if (activeIcon) return toId(activeIcon.getAttribute('aria-label').replace(/\s*\(active\)\s*/i, ''));
			}
			const aria = el.getAttribute?.('aria-label') || '';
			if (aria) return toId(aria.replace(/\s*\(active\)\s*/i, ''));
			return toId((el.textContent || '').replace(/\s*\d+\/\d+.*$/, ''));
		};

		const getCardSpecies = card => {
			const h2 = card.querySelector('h2, strong');
			if (!h2?.textContent) return '';
			return toId(h2.textContent.replace(/[♀♂].*$/, '').trim());
		};

		const isAnyFoeIcon = el => /^pokemon\|1\|\d+$/.test(el?.getAttribute?.('data-tooltip') || '');
		const isActiveMonTarget = el => /^activepokemon\|/.test(el?.getAttribute?.('data-tooltip') || '');

		const getBottomStartPx = target => {
			if (!target?.isConnected) return null;
			if (isAnyFoeIcon(target)) {
				const rightbar = target.closest('.rightbar');
				const icons = rightbar ? [...rightbar.querySelectorAll('.picon')] : [];
				const bottom = icons.reduce((max, el) => Math.max(max, el.getBoundingClientRect().bottom), 0);
				return (bottom || target.getBoundingClientRect().bottom) + 90;
			}
			if (isActiveMonTarget(target)) {
				const side = (target.getAttribute('data-tooltip') || '').split('|')[1];
				const statbar = document.querySelector(side === '1' ? '.statbar.lstatbar, .statbar.rstatbar' : '.statbar');
				const tRect = target.getBoundingClientRect();
				const sBottom = statbar ? statbar.getBoundingClientRect().bottom : 0;
				return Math.max(tRect.bottom, sBottom) + 90;
			}
			return null;
		};

		const placeFromBottom = (wrap, target) => {
			const startY = getBottomStartPx(target);
			if (startY == null) return;
			const pad = 8;
			const wRect = wrap.getBoundingClientRect();
			const maxTop = Math.max(pad, window.innerHeight - Math.min(wRect.height || 220, 380) - pad);
			const desiredTop = Math.min(startY, maxTop);
			const iconRightOffset = isAnyFoeIcon(target) ? target.getBoundingClientRect().right + 24 : parseFloat(wrap.style.left);
			let desiredLeft = Number.isFinite(iconRightOffset) ? iconRightOffset : wRect.left;
			desiredLeft = Math.max(pad, Math.min(window.innerWidth - (wRect.width || 240) - pad, desiredLeft));
			wrap.style.top = `${Math.round(desiredTop)}px`;
			wrap.style.left = `${Math.round(desiredLeft)}px`;
		};

		const renderTeraIcons = teraArr =>
			(teraArr || []).map(t => {
				const clean = String(t || '').trim().replace(/\s+/g, '');
				const url = `https://play.pokemonshowdown.com/sprites/types/${encodeURIComponent(clean)}.png`;
				return `<img src="${url}" alt="${esc(t)}" width="32" height="14" style="vertical-align:middle;margin-right:2px;">`;
			}).join('');

		const renderSetBlock = (headId, d) => {
			const teraIcons = renderTeraIcons(d.tera);
			const teraLine = (teraIcons || d.natures)
				? `<div>${teraIcons ? `Tera: ${teraIcons}` : ''}${d.natures ? `<span style="${teraIcons ? 'margin-left:6px;' : ''}vertical-align:middle;">${esc(d.natures)}</span>` : ''}</div>`
				: '';
			const rows = [
				`<div><b>Head: ${esc(getPrettyName('species', headId))}</b></div>`,
				d.stats && `<div>${esc(d.stats)}</div>`,
				d.abilities && `<div>Abilities: ${esc(d.abilities)}</div>`,
				d.items && `<div>Items: ${esc(d.items)}</div>`,
				d.moves && `<div>Moves: ${esc(d.moves)}</div>`,
				teraLine,
			].filter(Boolean);
			return `<div>${rows.join('')}</div>`;
		};

		const clearNative = card => {
			card.querySelectorAll('.rt-native').forEach(n => n.remove());
			delete card.dataset.rtSig;
		};

		const appendNative = () => {
			if (isAppending) return;
			isAppending = true;
			try {
				const wrap = document.getElementById('tooltipwrapper');
				if (!wrap) return;
				const card = wrap.querySelector('.tooltipinner .tooltip, .tooltip');
				if (!card || !card.textContent?.trim()) return;
				const sid = getCardSpecies(card) || hoveredSid;
				if (!setsLoaded) return;
				const headOnSide = hoveredIsHead || getHeadIdsForSide('0').has(sid) || getHeadIdsForSide('1').has(sid);
				if (headOnSide) { clearNative(card); return; }
				const pools = dexIndex.byTandem[sid] || [];
				if (!pools.length) { clearNative(card); return; }
				const sideHeads = getHeadIdsForSide(hoveredSide);
				const otherHeads = getHeadIdsForSide(hoveredSide === '1' ? '0' : '1');
				const primary = pools.find(p => sideHeads.has(p.headId)) || pools.find(p => otherHeads.has(p.headId)) || pools[0];
				const others = pools.filter(p => p.headId !== primary.headId);
				const sig = `${sid}|${primary.headId}|${others.map(o => o.headId).join(',')}|${altExpanded ? 1 : 0}`;
				if (card.dataset.rtSig !== sig || !card.querySelector('.rt-native')) {
					card.dataset.rtSig = sig;
					card.querySelectorAll('.rt-native').forEach(n => n.remove());
					const section = document.createElement('div');
					section.className = 'rt-native';
					section.style.cssText = 'border-top:1px solid #888;margin-top:4px;padding-top:3px;font-size:11px;line-height:1.35;max-width:340px;';
					let html = renderSetBlock(primary.headId, primary.data);
					if (others.length) {
						const altNames = others.map(o => esc(getPrettyName('species', o.headId))).join(', ');
						const altBody = others.map(o => `<div style="border-top:1px solid #888;margin-top:4px;padding-top:3px;">${renderSetBlock(o.headId, o.data)}</div>`).join('');
						html += `<details class="rt-other-pools" style="margin-top:4px;"${altExpanded ? ' open' : ''}><summary style="cursor:pointer;">Other Heads (${altNames})</summary>${altBody}</details>`;
					}
					section.innerHTML = html;
					card.appendChild(section);
				}
				requestAnimationFrame(() => {
					placeFromBottom(wrap, hoveredTarget);
					setTimeout(() => placeFromBottom(wrap, hoveredTarget), 30);
				});
			} finally {
				isAppending = false;
			}
		};

		const scheduleAppend = () => {
			cancelAnimationFrame(rafId);
			rafId = requestAnimationFrame(() => {
				appendNative();
				setTimeout(appendNative, 15);
			});
		};

		const onPointerOver = e => {
			const t = e.target?.closest?.('.picon[data-tooltip^="pokemon|"], [data-tooltip^="activepokemon|"], button[name="chooseSwitch"]');
			if (!t) {
				if (!e.target?.closest?.('#tooltipwrapper')) {
					hoveredSid = ''; hoveredTarget = null; hoveredIsHead = false; altExpanded = false;
				}
				return;
			}
			if (t !== hoveredTarget) altExpanded = false;
			hoveredTarget = t;
			hoveredSide = getSideFromTarget(t);
			hoveredSid = getSpeciesFromTarget(t);
			hoveredIsHead = isHeadTarget(t, hoveredSid);
			scheduleAppend();
		};

		const onPointerDown = e => {
			if (e.button !== 0) return;
			const wrap = document.getElementById('tooltipwrapper');
			const det = wrap?.querySelector?.('details.rt-other-pools');
			if (!det || !hoveredTarget) return;
			if (e.target?.closest?.('button[name="chooseSwitch"], button[name="chooseMove"]')) return;
			e.preventDefault();
			e.stopPropagation();
			altExpanded = !altExpanded;
			det.open = altExpanded;
			requestAnimationFrame(() => placeFromBottom(wrap, hoveredTarget));
		};

		document.addEventListener('pointerover', onPointerOver, true);
		document.addEventListener('pointerdown', onPointerDown, true);

		const tipWrap = document.getElementById('tooltipwrapper') || document.body;
		const obs = new MutationObserver(mutations => {
			const onlyOurs = mutations.every(m => [...m.addedNodes, ...m.removedNodes].every(n => n.nodeType === 1 && n.classList?.contains('rt-native')));
			if (onlyOurs) return;
			scheduleAppend();
		});
		obs.observe(tipWrap, { childList: true, subtree: true });

		fetch(SETS_URL, { cache: 'no-store' })
			.then(r => r.text())
			.then(text => {
				dexIndex = parsePokedexTs(text);
				window.__rtDexIndex = dexIndex;
				setsLoaded = true;
				scheduleAppend();
			})
			.catch(() => {});

		window.__rtNativeCleanup = () => {
			cancelAnimationFrame(rafId);
			obs.disconnect();
			document.removeEventListener('pointerover', onPointerOver, true);
			document.removeEventListener('pointerdown', onPointerDown, true);
			document.querySelectorAll('.rt-native').forEach(n => n.remove());
			window.__rtNativeInitialized = false;
		};
	};



	const initIdeaVisualiser = () => {

		if (window.__pmCodeDtV19) return;
		window.__pmCodeDtV19 = true;

		const STATE_KEY = 'thm_idea_vis_enabled_v1';
		let enabled = true;
		try {
			const saved = localStorage.getItem(STATE_KEY);
			if (saved === '0') enabled = false;
		} catch (_) {}

		const DEX_SOURCES = [
			'https://raw.githubusercontent.com/charizard8888/Testing/main/data/pokedex-main.json',
			'https://raw.githubusercontent.com/charizard8888/Testing/main/data/moves-main.json',
			'https://raw.githubusercontent.com/charizard8888/Testing/main/dist/dex.min.json'
		];

		const ALL_TYPES = ['Normal', 'Fire', 'Water', 'Electric', 'Grass', 'Ice', 'Fighting', 'Poison', 'Ground', 'Flying', 'Psychic', 'Bug', 'Rock', 'Ghost', 'Dragon', 'Dark', 'Steel', 'Fairy'];

		const TYPE_MAP = {
			normal: 'Normal', fire: 'Fire', water: 'Water', electric: 'Electric', grass: 'Grass', ice: 'Ice',
			fighting: 'Fighting', fighitng: 'Fighting', poison: 'Poison', ground: 'Ground', flying: 'Flying',
			psychic: 'Psychic', bug: 'Bug', rock: 'Rock', ghost: 'Ghost', dragon: 'Dragon', dark: 'Dark',
			steel: 'Steel', fairy: 'Fairy'
		};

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
			Fairy: { Fire: 0.5, Fighting: 2, Poison: 0.5, Dragon: 2, Dark: 2, Steel: 0.5 }
		};

		const CAT_MAP = {
			physical: 'Physical', phys: 'Physical',
			special: 'Special', spec: 'Special',
			status: 'Status', stat: 'Status'
		};

		const KNOWN_ABILITIES = new Map([
			['speedboost', 'Speed Boost'], ['soundproof', 'Soundproof'], ['drizzle', 'Drizzle'],
			['drought', 'Drought'], ['sandstream', 'Sand Stream'], ['snowwarning', 'Snow Warning'],
			['intimidate', 'Intimidate'], ['levitate', 'Levitate'], ['suctioncups', 'Suction Cups'],
			['suctiomcaps', 'Suction Cups'], ['megalauncher', 'Mega Launcher'], ['unaware', 'Unaware'],
			['magicguard', 'Magic Guard'], ['magicbounce', 'Magic Bounce'], ['regenerator', 'Regenerator'],
			['prankster', 'Prankster'], ['sheerforce', 'Sheer Force'], ['technician', 'Technician'],
			['multiscale', 'Multiscale'], ['shadowtag', 'Shadow Tag'], ['arenatrap', 'Arena Trap'],
			['sturdy', 'Sturdy'], ['filter', 'Filter'], ['solidrock', 'Solid Rock'], ['prismarmor', 'Prism Armor'],
			['download', 'Download'], ['cursedbody', 'Cursed Body'], ['flashfire', 'Flash Fire'],
			['blaze', 'Blaze'], ['innerfocus', 'Inner Focus'], ['pixilate', 'Pixilate'], ['slushrush', 'Slush Rush'],
			['swiftswim', 'Swift Swim'], ['windrider', 'Wind Rider'], ['stormcycle', 'Storm Cycle'],
			['arcticarmor', 'Arctic Armor'], ['fissureinthefog', 'Fissure in the Fog']
		]);

		const MOVE_OVERRIDES = new Map([
			['liqiudation', 'Liquidation'], ['universalmoves', 'Universal Moves'], ['uturn', 'U-Turn'],
			['u-turn', 'U-Turn'], ['willowisp', 'Will-O-Wisp'], ['doubleedge', 'Double-Edge'],
			['trickortreat', 'Trick-or-Treat'], ['knockoff', 'Knock Off'], ['bulkup', 'Bulk Up'],
			['brickbreak', 'Brick Break'], ['closecombat', 'Close Combat'], ['drainpunch', 'Drain Punch'],
			['gunkshot', 'Gunk Shot'], ['jetpunch', 'Jet Punch'], ['raindance', 'Rain Dance'],
			['skyuppercut', 'Sky Uppercut'], ['sludgewave', 'Sludge Wave'], ['sparklyrush', 'Sparkly Rush']
		]);

		const SMALL_WORDS = new Set(['of', 'the', 'and', 'in', 'on', 'to', 'a', 'an', 'for', 'with']);

		const cache = window.__pmDexCacheV19 = window.__pmDexCacheV19 || {
			loaded: false, loading: null, pokedex: null, moves: null, dexMin: null,
			monMap: new Map(), moveMap: new Map(), moveDataMap: new Map(), abilMap: new Map()
		};

		function cleanKey(s) {
			return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
		}

		function escIv(s) {
			return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
		}

		function smartTitleCase(raw) {
			const s = String(raw || '').trim();
			if (!s) return '';
			const ck = cleanKey(s);
			if (MOVE_OVERRIDES.has(ck)) return MOVE_OVERRIDES.get(ck);
			if (KNOWN_ABILITIES.has(ck)) return KNOWN_ABILITIES.get(ck);

			const hasUpper = /[A-Z]/.test(s);
			const hasLower = /[a-z]/.test(s);
			if (hasUpper && hasLower && /[\s-]/.test(s)) return s;

			const spaced = s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
			return spaced.split(' ').map((w, idx) => {
				const lw = w.toLowerCase();
				if (idx > 0 && SMALL_WORDS.has(lw)) return lw;
				if (lw === 'uturn') return 'U-Turn';
				return lw.charAt(0).toUpperCase() + lw.slice(1);
			}).join(' ');
		}

		function looksProperName(val, key) {
			if (typeof val !== 'string' || !val.trim()) return false;
			const t = val.trim();
			if (t.length > 40) return false;
			if (cleanKey(t) !== cleanKey(key) && t.includes(' ')) return true;
			return /[A-Z]/.test(t) && !/^[A-Z0-9_]+$/.test(t);
		}

		function indexEntries(obj, targetMap, isMoveObj) {
			if (!obj || typeof obj !== 'object') return;
			for (const [k, v] of Object.entries(obj)) {
				const ck = cleanKey(k);
				if (!ck) continue;
				if (v && typeof v === 'object') {
					const cand = v.name || v.n;
					if (looksProperName(cand, k)) {
						targetMap.set(ck, cand.trim());
					} else if (!targetMap.has(ck)) {
						targetMap.set(ck, smartTitleCase(cand || k));
					}
					if (isMoveObj) {
						const mType = TYPE_MAP[cleanKey(v.type || v.t || '')] || null;
						const mCat = CAT_MAP[cleanKey(v.category || v.cat || v.c || '')] || null;
						const mBp = typeof v.basePower === 'number' ? v.basePower : (typeof v.bp === 'number' ? v.bp : null);
						const mPp = typeof v.pp === 'number' ? v.pp : null;
						let mAcc = null;
						if (v.accuracy === true || v.acc === true) mAcc = '—';
						else if (typeof v.accuracy === 'number') mAcc = `${v.accuracy}%`;
						else if (typeof v.acc === 'number') mAcc = `${v.acc}%`;
						if (mType || mCat || mBp !== null || mPp !== null || mAcc !== null) {
							cache.moveDataMap.set(ck, { type: mType, cat: mCat, bp: mBp, pp: mPp, acc: mAcc });
						}
					}
				} else if (!targetMap.has(ck)) {
					targetMap.set(ck, smartTitleCase(k));
				}
			}
		}

		function buildIndexes() {
			cache.monMap.clear();
			cache.moveMap.clear();
			cache.moveDataMap.clear();
			cache.abilMap.clear();

			for (const [k, v] of KNOWN_ABILITIES.entries()) cache.abilMap.set(k, v);
			for (const [k, v] of MOVE_OVERRIDES.entries()) cache.moveMap.set(k, v);

			indexEntries(cache.pokedex, cache.monMap, false);
			indexEntries(cache.moves, cache.moveMap, true);

			if (cache.dexMin && typeof cache.dexMin === 'object') {
				indexEntries(cache.dexMin.sdMons, cache.monMap, false);
				for (const mod of Object.values(cache.dexMin.mods || {})) {
					if (!mod || typeof mod !== 'object') continue;
					indexEntries(mod.mons, cache.monMap, false);
					indexEntries(mod.dmMoves, cache.moveMap, true);
					indexEntries(mod.abilities, cache.abilMap, false);
				}
			}
		}

		function ensureDex() {
			if (cache.loaded || cache.loading) return;
			cache.loading = (async () => {
				try {
					const saved = localStorage.getItem('pm_dex_cache_v19');
					if (saved) {
						const parsed = JSON.parse(saved);
						if (parsed && parsed.ts && (Date.now() - parsed.ts) < 86400000) {
							cache.pokedex = parsed.pokedex || null;
							cache.moves = parsed.moves || null;
							cache.dexMin = parsed.dexMin || null;
							buildIndexes();
							cache.loaded = true;
							return;
						}
					}
				} catch (_) {}
				const [rPoke, rMoves, rMin] = await Promise.allSettled(
					DEX_SOURCES.map(u => fetch(u, { cache: 'force-cache' }).then(r => r.ok ? r.json() : null))
				);
				cache.pokedex = rPoke.status === 'fulfilled' ? rPoke.value : null;
				cache.moves = rMoves.status === 'fulfilled' ? rMoves.value : null;
				cache.dexMin = rMin.status === 'fulfilled' ? rMin.value : null;
				buildIndexes();
				cache.loaded = true;
				try {
					localStorage.setItem('pm_dex_cache_v19', JSON.stringify({
						ts: Date.now(), pokedex: cache.pokedex, moves: cache.moves, dexMin: cache.dexMin
					}));
				} catch (_) {}
			})();
		}

		function withinEditDist2(a, b) {
			const la = a.length, lb = b.length;
			if (Math.abs(la - lb) > 2) return false;
			if (a === b) return true;
			const dp = Array.from({ length: la + 1 }, () => new Array(lb + 1).fill(0));
			for (let i = 0; i <= la; i++) dp[i][0] = i;
			for (let j = 0; j <= lb; j++) dp[0][j] = j;
			for (let i = 1; i <= la; i++) {
				let rowMin = 99;
				for (let j = 1; j <= lb; j++) {
					const cost = a[i - 1] === b[j - 1] ? 0 : 1;
					let v = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
					if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
						v = Math.min(v, dp[i - 2][j - 2] + cost);
					}
					dp[i][j] = v;
					if (v < rowMin) rowMin = v;
				}
				if (rowMin > 2) return false;
			}
			return dp[la][lb] <= 2;
		}

		function fuzzyLookup(ck, map) {
			if (map.has(ck)) return map.get(ck);
			if (ck.length < 6) return null;
			for (const [k, label] of map.entries()) {
				if (k[0] === ck[0] && withinEditDist2(ck, k)) return label;
			}
			return null;
		}

		function extractTypes(str) {
			const raw = String(str || '').replace(/\(.*?\)/g, '').trim();
			if (!raw) return [];
			const tokens = raw
				.split(/[\s\t\/|\-,&]+/)
				.map(s => s.trim().toLowerCase().replace(/[^a-z]/g, ''))
				.filter(w => w && w !== 'type' && w !== 'types' && w !== 'typing' && w !== 'and');
			if (!tokens.length || tokens.length > 3) return [];
			const out = [];
			for (const t of tokens) {
				if (!TYPE_MAP[t]) return [];
				if (!out.includes(TYPE_MAP[t])) out.push(TYPE_MAP[t]);
			}
			return out;
		}

		function extractStats(str) {
			const s = String(str || '').replace(/\(bst\s*[:=]?\s*\d+\)/gi, '').trim();
			const delim = s.match(/(?:^|[^\d])(\d{1,3})\s*(?:[\/|,\t]+|\s+)\s*(\d{1,3})\s*(?:[\/|,\t]+|\s+)\s*(\d{1,3})\s*(?:[\/|,\t]+|\s+)\s*(\d{1,3})\s*(?:[\/|,\t]+|\s+)\s*(\d{1,3})\s*(?:[\/|,\t]+|\s+)\s*(\d{1,3})(?:$|[^\d])/);
			if (delim) {
				const nums = [delim[1], delim[2], delim[3], delim[4], delim[5], delim[6]].map(Number);
				if (nums.every(n => n >= 0 && n <= 255)) {
					return { hp: nums[0], atk: nums[1], def: nums[2], spa: nums[3], spd: nums[4], spe: nums[5] };
				}
			}
			const hp = s.match(/\b(?:hp|health)\s*[:=\-]?\s*(\d{1,3})\b/i);
			const atk = s.match(/\b(?:atk|attack)\s*[:=\-]?\s*(\d{1,3})\b/i);
			const def = s.match(/\b(?:def|defense)\s*[:=\-]?\s*(\d{1,3})\b/i);
			const spa = s.match(/\b(?:spa|sp\.?\s*atk|special\s*attack)\s*[:=\-]?\s*(\d{1,3})\b/i);
			const spd = s.match(/\b(?:spd|sp\.?\s*def|special\s*defense)\s*[:=\-]?\s*(\d{1,3})\b/i);
			const spe = s.match(/\b(?:spe|spd_stat|speed)\s*[:=\-]?\s*(\d{1,3})\b/i);
			const hits = [hp, atk, def, spa, spd, spe].filter(Boolean).length;
			if (hits >= 5) {
				return {
					hp: hp ? Number(hp[1]) : 0, atk: atk ? Number(atk[1]) : 0, def: def ? Number(def[1]) : 0,
					spa: spa ? Number(spa[1]) : 0, spd: spd ? Number(spd[1]) : 0, spe: spe ? Number(spe[1]) : 0
				};
			}
			return null;
		}

		function splitAbilityOrMoveList(raw) {
			return String(raw || '')
				.split(/(?:,|\t+)/)
				.map(s => s.trim())
				.filter(Boolean);
		}

		function resolveAbility(raw) {
			const s = String(raw || '').trim();
			if (!s) return '';
			const ck = cleanKey(s);
			const hit = fuzzyLookup(ck, cache.abilMap);
			return hit || smartTitleCase(s);
		}

		function resolveMoveName(raw) {
			const s = String(raw || '').trim();
			if (!s) return '';
			const ck = cleanKey(s);
			if (MOVE_OVERRIDES.has(ck)) return MOVE_OVERRIDES.get(ck);
			const hit = fuzzyLookup(ck, cache.moveMap);
			return hit ? smartTitleCase(hit) : smartTitleCase(s);
		}

		function looksLikeMoveListLine(line) {
			const items = splitAbilityOrMoveList(line);
			if (items.length < 2) return false;
			let hits = 0;
			for (const it of items) {
				const ck = cleanKey(it);
				if (MOVE_OVERRIDES.has(ck) || fuzzyLookup(ck, cache.moveMap)) hits++;
			}
			return hits >= 2 || (items.length >= 3 && hits >= 1);
		}

		function looksLikeAbilityListLine(line) {
			if (/^(?:ability|abilities)\s*[:\-]/i.test(line) || /\babilit(?:y|ies)\b/i.test(line)) return true;
			const items = splitAbilityOrMoveList(line);
			if (!items.length || items.length > 4) return false;
			let abHits = 0;
			let moveHits = 0;
			for (const it of items) {
				const ck = cleanKey(it);
				if (fuzzyLookup(ck, cache.abilMap)) abHits++;
				if (MOVE_OVERRIDES.has(ck) || cache.moveMap.has(ck)) moveHits++;
			}
			return abHits >= 1 && (abHits >= moveHits);
		}

		function hasExplicitMoveMetric(text) {
			return /\b\d{1,3}\s*bp\b|\b(?:bp|base\s*power)\s*[:=]?\s*\d{1,3}\b|\b\d{1,2}\s*pp\b|\bpp\s*[:=]?\s*\d{1,2}\b|\b\d{1,3}\s*%\s*(?:acc|accuracy)\b|\b\d{1,3}\s*(?:acc|accuracy)\b|\b(?:acc|accuracy)\s*[:=]?\s*\d{1,3}\b|\b(?:never\s*miss(?:es)?|always\s*hit(?:s)?)\b|\b(?:physical|special|status)\s+move\b/i.test(text);
		}

		function hasExplicitCategory(text) {
			return /\b(?:physical|phys|special|spec|status|stat)\b/i.test(text);
		}

		function parseMoveSpec(title, desc, declaredAbilities) {
			const cleanTitle = String(title || '').trim();
			const cleanDesc = String(desc || '').trim();
			const combined = `${cleanTitle} ${cleanDesc}`;
			const titleKey = cleanKey(cleanTitle);

			const isDeclaredAbility = (declaredAbilities || []).some(a => cleanKey(a) === titleKey);
			const isDexAbility = Boolean(fuzzyLookup(titleKey, cache.abilMap));
			const isDexMove = cache.moveMap.has(titleKey) || MOVE_OVERRIDES.has(titleKey);

			const hasMetric = hasExplicitMoveMetric(combined);
			const hasCat = hasExplicitCategory(combined);
			const wordCount = cleanDesc.split(/\s+/).filter(Boolean).length;
			const numberCount = (cleanDesc.match(/\b\d+(?:\.\d+)?%?\b/g) || []).length;

			if (isDeclaredAbility) {
				return { isMove: false, type: null, cat: null, bp: null, pp: null, acc: null };
			}
			if (!hasMetric && !hasCat && !isDexMove && (isDexAbility || (wordCount >= 14 && numberCount <= 3) || /\b(?:ability|abilities|held\s*item|item\s*to\s*be\s*held|reversion|status\s*changes|boosts\s+evasion|immune\s+to\s+\w+\s+damage)\b/i.test(combined))) {
				return { isMove: false, type: null, cat: null, bp: null, pp: null, acc: null };
			}

			const dexSpec = cache.moveDataMap.get(titleKey) || { type: null, cat: null, bp: null, pp: null, acc: null };
			let bp = dexSpec.bp;
			let pp = dexSpec.pp;
			let acc = dexSpec.acc;
			let type = dexSpec.type;
			let cat = dexSpec.cat;

			const bpMatch = combined.match(/\b(\d{1,3})\s*bp\b/i) || combined.match(/\b(?:bp|base\s*power)\s*[:=]?\s*(\d{1,3})\b/i);
			if (bpMatch) bp = Number(bpMatch[1]);

			const ppMatch = combined.match(/\b(\d{1,2})\s*pp\b/i) || combined.match(/\bpp\s*[:=]?\s*(\d{1,2})\b/i);
			if (ppMatch) pp = Number(ppMatch[1]);

			const accMatch =
				combined.match(/\b(\d{1,3})\s*%\s*(?:acc|accuracy)?\b/i) ||
				combined.match(/\b(\d{1,3})\s*(?:acc|accuracy)\b/i) ||
				combined.match(/\b(?:acc|accuracy)\s*[:=]?\s*(\d{1,3})\s*%?\b/i);
			if (accMatch) acc = `${accMatch[1]}%`;
			else if (/\b(?:never\s*miss(?:es)?|always\s*hit(?:s)?)\b/i.test(combined)) acc = '—';

			for (const t of Object.keys(TYPE_MAP)) {
				const rx = new RegExp(`\\b${t}\\b`, 'i');
				if (rx.test(combined) && !/^type$/i.test(t)) {
					type = TYPE_MAP[t];
					break;
				}
			}
			for (const [k, v] of Object.entries(CAT_MAP)) {
				const rx = new RegExp(`\\b${k}\\b`, 'i');
				if (rx.test(combined)) {
					cat = v;
					break;
				}
			}
			return { isMove: Boolean(hasMetric || hasCat || isDexMove), type, cat, bp, pp, acc };
		}

		function formatMoveBadgesHtml(spec) {
			const badges = [];
			if (spec.type) {
				badges.push(`<img src="https://play.pokemonshowdown.com/sprites/types/${escIv(spec.type)}.png" alt="${escIv(spec.type)}" height="14" width="32" style="vertical-align:middle;margin-right:2px;">`);
			}
			if (spec.cat) {
				badges.push(`<img src="https://play.pokemonshowdown.com/sprites/categories/${escIv(spec.cat)}.png" alt="${escIv(spec.cat)}" height="14" width="32" style="vertical-align:middle;margin-right:3px;">`);
			}
			const meta = [];
			if (spec.bp !== null && spec.bp > 0) meta.push(`${spec.bp} BP`);
			if (spec.pp !== null) meta.push(`${spec.pp} PP`);
			if (spec.acc !== null) meta.push(`${spec.acc}`);
			const compactTag = meta.length ? ` <span style="color:#9fb0c7;font-size:11px;">(${escIv(meta.join(' · '))})</span>` : '';
			return `${badges.join('')}${compactTag}`;
		}

		function chunkMovesSix(moves) {
			const out = [];
			for (let i = 0; i < moves.length; i += 6) {
				out.push(moves.slice(i, i + 6).map(m => escIv(m)).join(', '));
			}
			return out;
		}

		function formatExtraRichHtml(rawExtra, declaredAbilities) {
			const lines = String(rawExtra || '').split('\n').map(l => l.trim()).filter(Boolean);
			if (!lines.length) return { html: '', count: 0 };

			const chunks = [];
			let looseMoves = [];
			let entryCount = 0;

			const flushLooseMoves = () => {
				if (!looseMoves.length) return;
				entryCount += looseMoves.length;
				chunks.push(`<b>Moves:</b><br>${chunkMovesSix(looseMoves).join('<br>')}`);
				looseMoves = [];
			};

			for (let i = 0; i < lines.length; i++) {
				const line = lines[i];
				if (/^(?:important|flavor|moves|unique moves|learnset)\s*[:\-]/i.test(line)) {
					flushLooseMoves();
					const m = line.match(/^(Important|Flavor|Moves|Unique Moves|Learnset)\s*[:\-]\s*(.*)$/i);
					const label = m ? m[1] : 'Moves';
					const list = splitAbilityOrMoveList(m ? m[2] : line);
					entryCount += list.length || 1;
					chunks.push(`<b>${escIv(label)}:</b>` + (list.length ? `<br>${chunkMovesSix(list).join('<br>')}` : ''));
					continue;
				}

				const customItem = line.match(/^([A-Za-z0-9'(). -]{2,45})\s*(?::|—|–|-)\s*(.+)$/);
				if (customItem) {
					flushLooseMoves();
					entryCount++;
					const title = customItem[1].trim();
					let desc = customItem[2].trim();
					while (
						i + 1 < lines.length &&
						!/^(?:important|flavor|moves|unique moves|learnset)\s*[:\-]/i.test(lines[i + 1]) &&
						!/^([A-Za-z0-9'(). -]{2,45})\s*(?::|—|–|-)\s*(.+)$/.test(lines[i + 1]) &&
						!looksLikeMoveListLine(lines[i + 1]) &&
						lines[i + 1].split(/\s+/).length >= 4
					) {
						i++;
						desc += ` ${lines[i]}`;
					}
					const lowerT = title.toLowerCase();
					if (!['stats', 'stat', 'ability', 'abilities', 'type', 'types', 'name', 'pokemon', 'pokémon', 'mon'].includes(lowerT)) {
						const spec = parseMoveSpec(title, desc, declaredAbilities);
						const metaHtml = spec.isMove ? ` ${formatMoveBadgesHtml(spec)}` : '';
						chunks.push(`<b>${escIv(title)}</b>${metaHtml}: ${escIv(desc)}`);
						continue;
					}
				}

				if (looksLikeMoveListLine(line)) {
					looseMoves.push(...splitAbilityOrMoveList(line));
					continue;
				}

				flushLooseMoves();
				entryCount++;
				chunks.push(escIv(line));
			}

			flushLooseMoves();
			return { html: chunks.join('<br><br>'), count: entryCount };
		}

		function buildWeaknessResistanceHtml(types) {
			if (!types || !types.length) return '';
			const weak4 = [], weak2 = [], resist05 = [], resist025 = [], immune0 = [];

			for (const atkType of ALL_TYPES) {
				let mult = 1;
				for (const defType of types) {
					const row = CHART[atkType] || {};
					const m = row[defType] !== undefined ? row[defType] : 1;
					mult *= m;
				}
				if (mult === 0) immune0.push(atkType);
				else if (mult >= 4) weak4.push(atkType);
				else if (mult > 1) weak2.push(atkType);
				else if (mult > 0 && mult <= 0.25) resist025.push(atkType);
				else if (mult > 0 && mult < 1) resist05.push(atkType);
			}

			const typeIcon = t => `<img src="https://play.pokemonshowdown.com/sprites/types/${escIv(t)}.png" alt="${escIv(t)}" height="14" width="32" style="vertical-align:middle;margin-right:2px;">`;
			const rows = [];
			if (weak4.length) rows.push(`<b>4x Weak:</b> ${weak4.map(typeIcon).join('')}`);
			if (weak2.length) rows.push(`<b>2x Weak:</b> ${weak2.map(typeIcon).join('')}`);
			if (resist05.length) rows.push(`<b>0.5x Resist:</b> ${resist05.map(typeIcon).join('')}`);
			if (resist025.length) rows.push(`<b>0.25x Resist:</b> ${resist025.map(typeIcon).join('')}`);
			if (immune0.length) rows.push(`<b>0x Immune:</b> ${immune0.map(typeIcon).join('')}`);
			if (!rows.length) return '';

			return (
				`<details style="margin-top:3px;">` +
				`<summary style="cursor:pointer;font-size:11.5px;"><b>Weakness / Resistance</b></summary>` +
				`<div style="line-height:1.45;margin-top:3px;padding-left:6px;border-left:2px solid #666;display:flex;flex-wrap:wrap;gap:8px;align-items:center;">` +
				`${rows.map(r => `<span style="display:inline-flex;align-items:center;gap:2px;">${r}</span>`).join('')}` +
				`</div>` +
				`</details>`
			);
		}

		function normalizePairedLines(rawLines) {
			const merged = [];
			for (let i = 0; i < rawLines.length; i++) {
				const cur = rawLines[i].trim();
				const nxt = (rawLines[i + 1] || '').trim();
				if (/^(?:ability|abilities|type|types|stats?|name|pokemon|pokémon|mon)\s*[:\-]?\s*$/i.test(cur) && nxt) {
					merged.push(`${cur.replace(/[:\-]+$/, '').trim()}: ${nxt}`);
					i++;
				} else {
					merged.push(cur);
				}
			}
			return merged;
		}

		function expandCompactInlineLines(lines) {
			const out = [];
			for (const line of lines) {
				const st = extractStats(line);
				if (st) {
					const matchedStr = line.match(/(?:^|[^\d])(\d{1,3})\s*(?:[\/|,\t]+|\s+)\s*(\d{1,3})\s*(?:[\/|,\t]+|\s+)\s*(\d{1,3})\s*(?:[\/|,\t]+|\s+)\s*(\d{1,3})\s*(?:[\/|,\t]+|\s+)\s*(\d{1,3})\s*(?:[\/|,\t]+|\s+)\s*(\d{1,3})(?:$|[^\d])/);
					if (matchedStr) {
						const fullMatch = matchedStr[0];
						const statOnly = matchedStr[0].replace(/^[^\d]+|[^\d]+$/g, '').trim();
						const idx = line.indexOf(fullMatch);
						const before = line.slice(0, idx + (fullMatch.startsWith(statOnly) ? 0 : 1)).trim();
						const after = line.slice(idx + fullMatch.length).trim();

						if (before) {
							const parts = before.split(/[\s\t]+/);
							const foundTypes = [];
							const nameTokens = [];
							for (const p of parts) {
								const pt = extractTypes(p);
								if (pt.length && !foundTypes.length) {
									foundTypes.push(...pt);
								} else if (foundTypes.length) {
									const lt = extractTypes(p);
									if (lt.length) foundTypes.push(...lt);
									else nameTokens.push(p);
								} else {
									nameTokens.push(p);
								}
							}
							if (nameTokens.length) out.push(nameTokens.join(' '));
							if (foundTypes.length) out.push(foundTypes.join('/'));
						}
						out.push(statOnly);
						if (after) {
							const commaIdx = after.indexOf(',');
							const tabIdx = after.indexOf('\t');
							const sepIdx = (commaIdx !== -1 && tabIdx !== -1) ? Math.min(commaIdx, tabIdx) : Math.max(commaIdx, tabIdx);
							if (sepIdx !== -1) {
								const headPart = after.slice(0, sepIdx).trim();
								const tailPart = after.slice(sepIdx + 1).trim();
								const headWords = headPart.split(/\s+/).filter(Boolean);
								let abilEndIdx = 0;
								for (let w = 0; w < headWords.length; w++) {
									const cand = headWords.slice(0, w + 1).join(' ');
									if (fuzzyLookup(cleanKey(cand), cache.abilMap)) {
										abilEndIdx = w + 1;
									}
								}
								if (abilEndIdx === 0 && headWords.length >= 2 && !cache.moveMap.has(cleanKey(headWords[0]))) {
									abilEndIdx = 1;
								}
								if (abilEndIdx > 0) {
									const abilName = headWords.slice(0, abilEndIdx).join(' ');
									const remHead = headWords.slice(abilEndIdx).join(' ');
									out.push(`Ability: ${abilName}`);
									const combinedMoves = [remHead, tailPart].filter(Boolean).join(', ');
									if (combinedMoves) out.push(`Moves: ${combinedMoves}`);
									continue;
								}
							}
							out.push(after);
						}
						continue;
					}
				}
				out.push(line);
			}
			return out;
		}

		function isNewMonOrSpreadStart(line, nextLine) {
			if (/^([A-Za-z0-9'(). -]{2,45})\s*:\s*$/.test(line)) {
				const h = line.replace(/:\s*$/, '').trim().toLowerCase();
				if (!['moveset', 'learnset', 'important', 'flavor', 'stats', 'stat', 'ability', 'abilities', 'type', 'types', 'moves', 'unique moves', 'notes'].includes(h)) {
					return true;
				}
			}
			const dash = line.match(/^([A-Za-z0-9'(). -]{2,40})\s*(?:-|\||—|–)\s*(.+)$/);
			if (dash) {
				if (extractTypes(dash[2]).length > 0) return true;
				if (nextLine && /^types?\s*[:\-]/i.test(nextLine.trim())) return true;
			}
			return false;
		}

		function parseSpreadChunk(lines) {
			let name = '';
			let formTag = '';
			let types = [];
			let abilities = [];
			let stats = null;
			const extra = [];

			const remaining = [];
			for (const rawLine of lines) {
				const line = rawLine.trim();
				if (!line) continue;

				const st = extractStats(line);
				if (st && !stats) { stats = st; continue; }

				const natName = line.match(/^(?:this\s+(?:mon|pokemon|pokémon)\s+is|name|pokemon|pokémon|mon)\s*[:\-]?\s*(.+)$/i);
				if (natName && !name) {
					const n = natName[1].trim().replace(/[.!]+$/, '');
					name = n.charAt(0).toUpperCase() + n.slice(1);
					continue;
				}

				const inlineTypeAbil = line.match(/^([A-Za-z\/|\-&\t ]+?)\s+abilit(?:y|ies)\s*[:\-]\s*(.+)$/i);
				if (inlineTypeAbil) {
					const pt = extractTypes(inlineTypeAbil[1]);
					if (pt.length && !types.length) types = pt;
					if (!abilities.length) abilities = splitAbilityOrMoveList(inlineTypeAbil[2]).map(resolveAbility).filter(Boolean);
					continue;
				}

				const abPre = line.match(/^(?:ability|abilities)\s*[:\-]\s*(.+)$/i);
				if (abPre && !abilities.length) {
					abilities = splitAbilityOrMoveList(abPre[1]).map(resolveAbility).filter(Boolean);
					continue;
				}
				const abSuf = line.match(/^(.+?)\s+abilit(?:y|ies)\s*$/i);
				if (abSuf && !abilities.length) {
					abilities = splitAbilityOrMoveList(abSuf[1]).map(resolveAbility).filter(Boolean);
					continue;
				}

				const tyPre = line.match(/^(?:type|types)\s*[:\-]\s*(.+)$/i);
				if (tyPre && !types.length) {
					const pt = extractTypes(tyPre[1]);
					if (pt.length) { types = pt; continue; }
				}
				if (/\btypes?\s*$/i.test(line) && !types.length) {
					const pt = extractTypes(line);
					if (pt.length) { types = pt; continue; }
				}

				const dsh = line.match(/^([A-Za-z0-9'(). -]{2,40})\s*(?:-|\||—|–)\s*(.+)$/);
				if (dsh && !name) {
					const pt = extractTypes(dsh[2]);
					if (pt.length) {
						name = dsh[1].trim();
						if (!types.length) types = pt;
						continue;
					}
				}

				remaining.push(line);
			}

			for (const line of remaining) {
				const lt = extractTypes(line);
				if (lt.length) {
					if (!types.length) types = lt;
					continue;
				}

				if (!name) {
					const col = line.match(/^([A-Za-z0-9'(). -]{2,45})\s*:\s*$/);
					if (col) { name = col[1].trim(); continue; }
				}

				if (!abilities.length && looksLikeAbilityListLine(line)) {
					abilities = splitAbilityOrMoveList(line).map(resolveAbility).filter(Boolean);
					continue;
				}

				if (!name && !/[,\t]/.test(line) && !/^(?:moveset|learnset|important|flavor|stats?|ability|abilities|type|types|hp\b)\b/i.test(line)) {
					const ck = cleanKey(line);
					if (cache.monMap.has(ck)) {
						name = cache.monMap.get(ck);
						continue;
					}
					if (line.split(/\s+/).length <= 5 && line.length <= 42) {
						name = line.replace(/[:\-]+$/, '').trim();
						continue;
					}
				}

				extra.push(line);
			}

			const parenForm = name.match(/^(.+?)\s*\(([^)]+)\)$/);
			if (parenForm) {
				name = parenForm[1].trim();
				formTag = parenForm[2].trim();
			} else {
				const dashForm = name.match(/^(.+?)\s+-\s+([A-Za-z0-9' -]{2,24})$/);
				if (dashForm) {
					name = dashForm[1].trim();
					formTag = dashForm[2].trim();
				}
			}

			return { name: name || 'Unknown Mon', formTag, types, stats, abilities, extraText: extra.join('\n') };
		}

		function parseSpreads(raw) {
			const clean = String(raw || '').replace(/\r\n?/g, '\n').trim();
			const rawLines = clean.split('\n').map(l => l.trim()).filter(Boolean);
			const lines = expandCompactInlineLines(normalizePairedLines(rawLines));
			if (!lines.length) return [];

			const chunks = [];
			let cur = [];
			for (let i = 0; i < lines.length; i++) {
				if (i > 0 && isNewMonOrSpreadStart(lines[i], lines[i + 1] || '') && cur.length) {
					chunks.push(cur);
					cur = [lines[i]];
				} else {
					cur.push(lines[i]);
				}
			}
			if (cur.length) chunks.push(cur);

			const spreads = [];
			for (let c = 0; c < chunks.length; c++) {
				const p = parseSpreadChunk(chunks[c]);
				if (c > 0 && !p.stats && !p.types.length && !p.abilities.length && spreads.length) {
					const prev = spreads[spreads.length - 1].extraText;
					spreads[spreads.length - 1].extraText = (prev ? prev + '\n' : '') + chunks[c].join('\n');
				} else {
					spreads.push(p);
				}
			}
			return spreads;
		}

		function sableyeStyleCard(f) {
			const typeImgs = f.types.length
				? f.types.map(t => `<img src="https://play.pokemonshowdown.com/sprites/types/${escIv(t)}.png" alt="${escIv(t)}" height="14" width="32" style="vertical-align:middle;margin-right:2px;">`).join('')
				: '';

			const a0 = f.abilities[0] ? escIv(f.abilities[0]) : '';
			const a1 = f.abilities[1] ? escIv(f.abilities[1]) : '';
			const a2 = f.abilities[2] ? escIv(f.abilities[2]) : '';
			const twoAbilHtml = (a0 || a1)
				? `<span class="col twoabilitycol" style="width:auto;min-width:78px;padding-right:6px;white-space:nowrap;line-height:1.25;">${a0}${a1 ? '<br>' + a1 : ''}</span>`
				: '';
			const hiddenAbilHtml = a2
				? `<span class="col abilitycol" style="width:auto;min-width:78px;padding-right:6px;white-space:nowrap;line-height:1.25;"><em>${a2}</em></span>`
				: '';

			const s = f.stats || { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
			const bst = s.hp + s.atk + s.def + s.spa + s.spd + s.spe;
			const formBadge = f.formTag
				? ` <span style="font-size:10.5px;padding:0 4px;border-radius:3px;border:1px solid #555;color:inherit;">${escIv(f.formTag)}</span>`
				: '';

			return (
				`<ul class="utilichart" style="margin:0;">` +
				`<li class="result" style="display:flex;flex-wrap:wrap;align-items:center;gap:5px;padding:2px 0;">` +
				`<span class="col pokemonnamecol" style="width:auto;min-width:100px;padding-right:4px;white-space:nowrap;color:inherit;text-decoration:none;"><span style="color:inherit;text-decoration:none;font-weight:600;">${escIv(f.name)}</span>${formBadge}</span>` +
				`<span class="col typecol" style="width:auto;min-width:60px;padding-right:4px;white-space:nowrap;">${typeImgs}</span>` +
				`<span style="display:inline-flex;align-items:center;min-height:24px;">${twoAbilHtml}${hiddenAbilHtml}</span>` +
				`<span style="display:inline-flex;align-items:center;min-height:24px;">` +
				`<span class="col statcol"><em>HP</em><br>${s.hp}</span> ` +
				`<span class="col statcol"><em>Atk</em><br>${s.atk}</span> ` +
				`<span class="col statcol"><em>Def</em><br>${s.def}</span> ` +
				`<span class="col statcol"><em>SpA</em><br>${s.spa}</span> ` +
				`<span class="col statcol"><em>SpD</em><br>${s.spd}</span> ` +
				`<span class="col statcol"><em>Spe</em><br>${s.spe}</span> ` +
				`<span class="col bstcol"><em>BST<br>${bst}</em></span>` +
				`</span>` +
				`</li>` +
				`<li style="clear: both"></li>` +
				`</ul>`
			);
		}

		function buildSpreadsHtml(spreads) {
			if (!spreads.length) return sableyeStyleCard(parseSpreadChunk([]));

			return spreads.map((sp, idx) => {
				const card = sableyeStyleCard(sp);
				const extra = formatExtraRichHtml(sp.extraText, sp.abilities);
				const learnsetBlock = extra.html
					? `<details style="margin-top:3px;"><summary style="cursor:pointer;font-size:11.5px;"><b>Details &amp; Learnset (${extra.count})</b></summary><div style="font-size:11.5px;line-height:1.35;margin-top:3px;padding-left:6px;border-left:2px solid #666;">${extra.html}</div></details>`
					: '';
				const weaknessBlock = buildWeaknessResistanceHtml(sp.types);
				const sep = idx > 0 ? '<div style="margin-top:8px;padding-top:6px;border-top:1px solid #555;">' : '<div>';
				return `${sep}${card}${learnsetBlock}${weaknessBlock}</div>`;
			}).join('');
		}

		function extractNodeTextPreservingNewlines(el) {
			if (!el) return '';
			el.querySelectorAll('details.readmore').forEach(d => { d.open = true; });

			const clone = el.cloneNode(true);
			clone.querySelectorAll('.pm-dt-trigger-btn,.pm-dt-inline-box').forEach(n => n.remove());
			clone.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
			clone.querySelectorAll('summary').forEach(sum => {
				sum.insertAdjacentText('afterend', '\n');
			});
			clone.querySelectorAll('div,p,li,tr,pre,blockquote').forEach(blk => {
				blk.insertAdjacentText('afterend', '\n');
			});
			return (clone.textContent || '').replace(/\r\n?/g, '\n').replace(/\n{2,}/g, '\n').trim();
		}

		function getMessageRowAnchor(triggerEl) {
			return triggerEl.closest('.chat,.chat-message,.message') || triggerEl;
		}

		function extractFullCodeBlock(triggerEl) {
			const parts = [];
			const ownText = extractNodeTextPreservingNewlines(triggerEl);
			const codeMatch = ownText.match(/!code\b[:\s]*([\s\S]*)/i);
			if (codeMatch && codeMatch[1] && codeMatch[1].trim()) {
				parts.push(codeMatch[1].trim());
			}

			const row = getMessageRowAnchor(triggerEl);
			let sib = row.nextElementSibling;
			for (let i = 0; i < 7 && sib; i++) {
				if (sib.classList && sib.classList.contains('pm-dt-inline-box')) {
					sib = sib.nextElementSibling;
					continue;
				}
				const readmoreDetails = sib.querySelector('details.readmore');
				if (readmoreDetails) {
					const dtTxt = extractNodeTextPreservingNewlines(readmoreDetails);
					if (dtTxt) parts.push(dtTxt);
					break;
				}
				const pre = sib.querySelector('pre,code,.infobox,blockquote');
				if (pre) {
					const pt = extractNodeTextPreservingNewlines(pre);
					if (pt) parts.push(pt);
					break;
				}
				const st = extractNodeTextPreservingNewlines(sib);
				if (!st) { sib = sib.nextElementSibling; continue; }
				if (/!code\b/i.test(st)) break;
				if (/^[+%@*#&~]?[A-Za-z0-9 _.-]{1,22}:\s*!/.test(st)) break;
				parts.push(st);
				sib = sib.nextElementSibling;
			}

			return parts.join('\n').trim();
		}

		function renderBoxContent(box, triggerEl) {
			const payload = extractFullCodeBlock(triggerEl);
			const spreads = parseSpreads(payload);
			const htmlOut = buildSpreadsHtml(spreads);

			box.innerHTML = '';

			const toolbar = document.createElement('div');
			toolbar.style.cssText = 'display:flex;justify-content:flex-end;align-items:center;margin-bottom:2px;';

			const copyBtn = document.createElement('button');
			copyBtn.type = 'button';
			copyBtn.textContent = 'Copy HTML';
			copyBtn.style.cssText = 'padding:1px 6px;font-size:10.5px;line-height:1.25;border-radius:3px;border:1px solid #666;background:rgba(128,128,128,0.14);color:inherit;cursor:pointer;';
			copyBtn.onclick = async e => {
				e.stopPropagation();
				try { await navigator.clipboard.writeText(htmlOut); } catch (_) {}
				copyBtn.textContent = 'Copied!';
				setTimeout(() => { copyBtn.textContent = 'Copy HTML'; }, 1200);
			};

			toolbar.appendChild(copyBtn);

			const body = document.createElement('div');
			body.innerHTML = htmlOut;

			box.appendChild(toolbar);
			box.appendChild(body);
		}

		function toggleInlineBelow(triggerEl) {
			const anchor = getMessageRowAnchor(triggerEl);
			const next = anchor.nextElementSibling;
			if (next && next.classList && next.classList.contains('pm-dt-inline-box')) {
				next.remove();
				return;
			}
			ensureDex();
			const box = document.createElement('div');
			box.className = 'message pm-dt-inline-box';
			box.style.cssText = 'margin:3px 0;padding:4px 6px;border-radius:4px;border:1px solid #555;font-size:12px;';
			renderBoxContent(box, triggerEl);
			anchor.insertAdjacentElement('afterend', box);
		}

		let scanScheduled = false;
		function attachButtons() {
			if (!enabled) return;
			const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null, false);
			const hits = [];
			let n;
			while ((n = walker.nextNode())) {
				if (/!code\b/i.test(n.nodeValue)) {
					const parent = n.parentElement;
					if (!parent || parent.closest('.pm-dt-inline-box') || parent.querySelector('.pm-dt-trigger-btn')) continue;
					hits.push(parent);
				}
			}
			hits.forEach(el => {
				const btn = document.createElement('button');
				btn.type = 'button';
				btn.className = 'pm-dt-trigger-btn';
				btn.textContent = 'HTML';
				btn.style.cssText = 'margin-left:5px;padding:0 5px;font-size:10.5px;line-height:1.25;border-radius:3px;border:1px solid #666;background:rgba(128,128,128,0.14);color:inherit;cursor:pointer;vertical-align:middle;';
				btn.addEventListener('click', e => {
					e.stopPropagation();
					toggleInlineBelow(el);
				});
				el.appendChild(btn);
			});
		}

		function clearButtonsAndBoxes() {
			document.querySelectorAll('.pm-dt-trigger-btn, .pm-dt-inline-box').forEach(el => el.remove());
		}

		function scheduleAttach() {
			if (!enabled || scanScheduled) return;
			scanScheduled = true;
			requestAnimationFrame(() => {
				scanScheduled = false;
				attachButtons();
			});
		}

		window.__thmIdeaVisSet = val => {
			enabled = !!val;
			try { localStorage.setItem(STATE_KEY, enabled ? '1' : '0'); } catch (_) {}
			if (enabled) {
				ensureDex();
				attachButtons();
			} else {
				clearButtonsAndBoxes();
			}
		};
		window.__thmIdeaVisGet = () => enabled;
		window.__thmIdeaVisToggle = () => {
			window.__thmIdeaVisSet(!enabled);
			return enabled;
		};

		if (enabled) {
			ensureDex();
			attachButtons();
		}
		const obs = new MutationObserver(() => scheduleAttach());
		obs.observe(document.body, { childList: true, subtree: true });
	};

    const initSlateCompiler = () => {
		if (window.__smgScInitialized) return;
		window.__smgScInitialized = true;

		const ID = 'smg-sc-box';

		const SC_OPEN_KEY = 'smg_sc_open_v1';
		const setScOpenState = open => {
			try { localStorage.setItem(SC_OPEN_KEY, open ? '1' : '0'); } catch (e) {}
		};
		const getScOpenState = () => {
			try { return localStorage.getItem(SC_OPEN_KEY) === '1'; } catch (e) { return false; }
		};

		function closeSlateCompiler() {
			setScOpenState(false);
			if (typeof window.__smgScClean === 'function') {
				try { window.__smgScClean(); } catch (e) {}
				window.__smgScClean = null;
			}
			const existing = document.getElementById(ID);
			if (existing) existing.remove();
			if (typeof window._thmSyncToggle === 'function') window._thmSyncToggle();
		}


		function openSlateCompiler() {
			if (!document.body) return;
			if (document.getElementById(ID)) {
				if (typeof window._thmSyncToggle === 'function') window._thmSyncToggle();
				return;
			}
			setScOpenState(true);

			const MOD_TYPES = ['Normal Slate', 'Open Slate', 'Random Tandem'];
			const threadKey = 'smg-sc:' + (location.pathname.replace(/\/page-\d+\/?$/i, '') || location.href);

			function readSaved() {
				try { return JSON.parse(sessionStorage.getItem(threadKey) || '{}'); } catch (e) { return {}; }
			}

			function writeSaved(patch) {
				try { sessionStorage.setItem(threadKey, JSON.stringify(Object.assign({}, readSaved(), patch))); } catch (e) {}
			}

			const saved = readSaved();
			const initModType = (typeof saved.modType === 'string' && MOD_TYPES.includes(saved.modType.trim()))
				? saved.modType.trim()
				: ((typeof saved.modKind === 'string' && MOD_TYPES.includes(saved.modKind.trim())) ? saved.modKind.trim() : 'Normal Slate');
			let loadedSnapshot = null;

			const box = document.createElement('div');
			box.id = ID;
			box.style.cssText = 'position:fixed;top:72px;right:20px;width:320px;z-index:999999;background:#181b20;color:#f0f2f5;border:1px solid #454d59;border-radius:6px;padding:12px;font-family:monospace;font-size:12px;box-shadow:0 8px 24px rgba(0,0,0,0.45);';
			box.innerHTML =
				'<div id="smg-sc-hdr" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;font-weight:bold;color:#ffcc66;cursor:move;user-select:none;">' +
					'<span>Slate Compiler &amp; Ballot</span>' +
					'<button id="smg-sc-close" type="button" style="background:#2b303a;color:#fff;border:1px solid #555;border-radius:3px;padding:1px 6px;cursor:pointer;">&#10005;</button>' +
				'</div>' +
				'<div style="font-size:11px;color:#a8b2c0;margin-bottom:3px;">Mod Type:</div>' +
				'<select id="smg-sc-kind" style="width:100%;box-sizing:border-box;background:#0f1216;color:#fff;border:1px solid #4f5968;border-radius:3px;padding:5px 8px;font-family:monospace;font-size:12px;margin-bottom:6px;">' +
					MOD_TYPES.map(function (k) {
						return '<option value="' + k.replace(/"/g, '&quot;') + '">' + k.replace(/</g, '&lt;') + '</option>';
					}).join('') +
				'</select>' +
				'<div id="smg-sc-monwrap">' +
					'<div style="font-size:11px;color:#a8b2c0;margin-bottom:3px;">Slate Mons / Entities (comma-separated):</div>' +
					'<div style="display:flex;gap:5px;margin-bottom:6px;">' +
						'<input id="smg-sc-mons" type="text" placeholder="e.g. Crobat, Bewear, Chesnaught" style="flex:1;min-width:0;box-sizing:border-box;background:#0f1216;color:#fff;border:1px solid #4f5968;border-radius:3px;padding:5px 8px;font-family:monospace;font-size:12px;">' +
						'<button id="smg-sc-load" type="button" style="background:#243247;color:#a9d1ff;border:1px solid #5c85bd;border-radius:3px;padding:5px 9px;font-family:monospace;font-weight:bold;cursor:pointer;">Load</button>' +
					'</div>' +
				'</div>' +
				'<div style="font-size:11px;color:#a8b2c0;margin-bottom:3px;">Selected Users (comma-separated):</div>' +
				'<textarea id="smg-sc-users" rows="2" placeholder="e.g. UserA, UserB, UserC" style="width:100%;box-sizing:border-box;background:#0f1216;color:#fff;border:1px solid #4f5968;border-radius:3px;padding:5px 8px;font-family:monospace;font-size:11px;resize:vertical;margin-bottom:6px;"></textarea>' +
				'<div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;color:#a8b2c0;margin-bottom:3px;">' +
					'<span>Submission Post #s (click post body or #):</span>' +
					'<button id="smg-sc-clr" type="button" style="background:#252a33;color:#cbd5e1;border:1px solid #454d59;border-radius:3px;padding:0 5px;font-size:10px;cursor:pointer;">Clear</button>' +
				'</div>' +
				'<input id="smg-sc-posts" type="text" placeholder="Click post body or type #s" style="width:100%;box-sizing:border-box;background:#0f1216;color:#fff;border:1px solid #4f5968;border-radius:3px;padding:5px 8px;font-family:monospace;font-size:12px;margin-bottom:8px;">' +
				'<div style="display:flex;gap:6px;">' +
					'<button id="smg-sc-go" type="button" style="flex:1;background:#1f3b2c;color:#9ff2b5;border:1px solid #6fcf8b;border-radius:3px;padding:6px 8px;font-family:monospace;font-weight:bold;cursor:pointer;">Compile &amp; Copy</button>' +
					'<button id="smg-sc-cur" type="button" style="background:#2b303a;color:#e0e6ed;border:1px solid #555;border-radius:3px;padding:6px 8px;font-family:monospace;cursor:pointer;">This Page</button>' +
				'</div>' +
				'<div id="smg-sc-st" style="margin-top:8px;font-size:11px;color:#9bbce0;line-height:1.35;">Normal Slate: enter entities &amp; click Load. Open Slate / Random Tandem: click submission posts.</div>';
			document.body.appendChild(box);

			const kindSel = document.getElementById('smg-sc-kind');
			const monWrap = document.getElementById('smg-sc-monwrap');
			const monsInp = document.getElementById('smg-sc-mons');
			const usersInp = document.getElementById('smg-sc-users');
			const postsInp = document.getElementById('smg-sc-posts');

			kindSel.value = initModType;
			monsInp.value = saved.mons || '';
			usersInp.value = Array.isArray(saved.users) ? saved.users.join(', ') : (saved.users || '');
			postsInp.value = Array.isArray(saved.posts) ? saved.posts.join(', ') : (saved.posts || '');

			function isOpenSlate() {
				return /^open\s*slate$/i.test(String(kindSel.value || '').trim());
			}
			function isRandomTandem() {
				return /^random\s*tandem$/i.test(String(kindSel.value || '').trim());
			}
			function isSingleEntryMode() {
				return isOpenSlate() || isRandomTandem();
			}
			function syncModeUi() {
				monWrap.style.display = (isOpenSlate() || isRandomTandem()) ? 'none' : 'block';
			}
			syncModeUi();

			const hdr = document.getElementById('smg-sc-hdr');
			let dr = false, dx = 0, dy = 0;
			function onDown(e) {
				if (e.target.id === 'smg-sc-close') return;
				dr = true;
				const r = box.getBoundingClientRect();
				dx = e.clientX - r.left;
				dy = e.clientY - r.top;
				box.style.right = 'auto';
				box.style.left = r.left + 'px';
				box.style.top = r.top + 'px';
				e.preventDefault();
			}
			function onMove(e) {
				if (!dr) return;
				box.style.left = Math.max(0, Math.min(window.innerWidth - box.offsetWidth, e.clientX - dx)) + 'px';
				box.style.top = Math.max(0, Math.min(window.innerHeight - box.offsetHeight, e.clientY - dy)) + 'px';
			}
			function onUp() {
				dr = false;
			}
			hdr.addEventListener('mousedown', onDown);
			document.addEventListener('mousemove', onMove);
			document.addEventListener('mouseup', onUp);

			const selected = new Set();
			const selectedUsers = new Map();
			const postArts = new Map();

			function normUserKey(s) {
				return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
			}
			function getPostAuthor(art) {
				if (!art) return '';
				const el = art.querySelector('.message-name [itemprop="name"]') || art.querySelector('.message-name a');
				return el ? (el.textContent || '').trim() : '';
			}
			function getPostNum(el) {
				if (!el) return '';
				const a = el.closest('article.message.js-post,article.js-post,article[id^="js-post-"]');
				if (!a) return '';
				const links = a.querySelectorAll('.message-attribution-opposite a,.message-attribution a');
				for (let i = 0; i < links.length; i++) {
					const m = (links[i].textContent || '').trim().match(/^#(\d+)$/);
					if (m) return m[1];
				}
				return '';
			}
			function getUserKeysSet() {
				const s = new Set();
				selectedUsers.forEach(function (_, k) {
					if (k) s.add(k);
				});
				return s;
			}
			function isArtHighlighted(num, art) {
				if (selected.has(num)) return true;
				if (selected.size === 0) {
					const uKeys = getUserKeysSet();
					if (uKeys.size > 0) {
						const uk = normUserKey(getPostAuthor(art));
						if (uk && uKeys.has(uk)) return true;
					}
				}
				return false;
			}
			function getPostBodyEl(art) {
				return art ? (art.querySelector('.message-body,.bbWrapper,.message-content') || art) : null;
			}
			function paint() {
				postArts.forEach(function (art, num) {
					const hi = isArtHighlighted(num, art);
					art.style.outline = hi ? '2px solid #ffcc66' : '';
					art.style.outlineOffset = hi ? '2px' : '';
					const body = getPostBodyEl(art);
					if (body) body.style.backgroundColor = hi ? 'rgba(255,204,102,0.08)' : '';
				});
			}
			function syncUsersTextarea() {
				const arr = Array.from(selectedUsers.values());
				usersInp.value = arr.join(', ');
				writeSaved({ users: arr });
			}
			function syncUsersFromInput() {
				const parts = String(usersInp.value || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
				selectedUsers.clear();
				parts.forEach(function (u) {
					const k = normUserKey(u);
					if (k && !selectedUsers.has(k)) selectedUsers.set(k, u);
				});
				paint();
				writeSaved({ users: Array.from(selectedUsers.values()) });
			}
			function addUserName(name) {
				const clean = String(name || '').trim();
				const k = normUserKey(clean);
				if (!k) return;
				if (!selectedUsers.has(k)) {
					selectedUsers.set(k, clean);
					syncUsersTextarea();
				}
			}
			function removeUserByKey(k) {
				if (k && selectedUsers.has(k)) {
					selectedUsers.delete(k);
					syncUsersTextarea();
				}
			}
			function savePosts() {
				const arr = Array.from(selected).sort(function (a, b) {
					return (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0);
				});
				postsInp.value = arr.join(', ');
				writeSaved({ posts: arr });
			}
			function syncFromInput() {
				const parts = String(postsInp.value || '').split(/[\s,]+/).map(function (s) {
					return s.replace(/^#/, '').trim();
				}).filter(Boolean);
				selected.clear();
				parts.forEach(function (p) {
					selected.add(p.toLowerCase());
				});
				paint();
				writeSaved({ posts: Array.from(selected) });
			}
			function togglePost(num) {
				if (!num) return;
				const k = String(num).toLowerCase();
				const art = postArts.get(num);
				const author = getPostAuthor(art);
				const uk = normUserKey(author);
				if (selected.has(k)) {
					selected.delete(k);
					if (loadedSnapshot) loadedSnapshot.delete(k);
					if (uk) removeUserByKey(uk);
				} else {
					selected.add(k);
					if (author) addUserName(author);
				}
				paint();
				savePosts();
			}

			document.querySelectorAll('article.message.js-post,article.js-post,article[id^="js-post-"]').forEach(function (art) {
				const num = getPostNum(art);
				if (num) postArts.set(num, art);
			});
			syncUsersFromInput();
			syncFromInput();

			function onDocClick(e) {
				if (box.contains(e.target)) return;
				const sel = window.getSelection();
				if (sel && !sel.isCollapsed && String(sel.toString() || '').trim()) return;
				const link = e.target.closest('a');
				if (link) {
					const txt = (link.textContent || '').trim();
					if (/^#\d+$/.test(txt)) {
						const num = txt.slice(1);
						if (postArts.has(num)) {
							e.preventDefault();
							e.stopPropagation();
							togglePost(num);
						}
					}
					return;
				}
				if (e.target.closest('button,input,textarea,select,expand-link,collapse-link,.bbCodeSpoiler-button')) return;
				const bodyEl = e.target.closest('.message-body,.bbWrapper,.message-content');
				if (!bodyEl) return;
				const num = getPostNum(bodyEl);
				if (num && postArts.has(num)) togglePost(num);
			}
			document.addEventListener('click', onDocClick, true);

			function cleanup() {
				dr = false;
				hdr.removeEventListener('mousedown', onDown);
				document.removeEventListener('mousemove', onMove);
				document.removeEventListener('mouseup', onUp);
				document.removeEventListener('click', onDocClick, true);
				postArts.forEach(function (art) {
					art.style.outline = '';
					art.style.outlineOffset = '';
					const body = getPostBodyEl(art);
					if (body) body.style.backgroundColor = '';
				});
			}

			window.__smgScClean = cleanup;
			document.getElementById('smg-sc-close').onclick = function () {
				closeSlateCompiler();
			};
			document.getElementById('smg-sc-clr').onclick = function () {
				loadedSnapshot = null;
				selected.clear();
				selectedUsers.clear();
				syncUsersTextarea();
				paint();
				savePosts();
				setStatus('Selection cleared.');
			};
			kindSel.addEventListener('change', function () {
				loadedSnapshot = null;
				syncModeUi();
				writeSaved({ modType: kindSel.value, modKind: kindSel.value });
			});
			monsInp.addEventListener('input', function () {
				writeSaved({ mons: monsInp.value });
			});
			usersInp.addEventListener('input', syncUsersFromInput);
			postsInp.addEventListener('input', syncFromInput);

			function setStatus(msg) {
				const el = document.getElementById('smg-sc-st');
				if (el) el.textContent = msg;
			}
			function normKey(s) {
				return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
			}
			function stripB(s) {
				return String(s || '')
					.replace(/\[(?:B|I|U|S|CODE|QUOTE|SPOILER|CENTER|LEFT|RIGHT|COLOR=[^\]]*|SIZE=[^\]]*|FONT=[^\]]*|URL=[^\]]*|HIDE(?:=[^\]]*)?)\]/gi, '')
					.replace(/\[\/(?:B|I|U|S|CODE|QUOTE|SPOILER|CENTER|LEFT|RIGHT|COLOR|SIZE|FONT|URL|HIDE)\]/gi, '')
					.trim();
			}
			function cleanLabel(s) {
				return stripB(s)
					.replace(/:[a-z0-9/_-]+:/gi, ' ')
					.replace(/\[img\b[^\]]*\][\s\S]*?(?:\[\/img\])?/gi, ' ')
					.replace(/\s+/g, ' ')
					.replace(/^[-:|,.;\s]+|[-:|,.;\s]+$/g, '')
					.trim();
			}
			function normLines(s) {
				return String(s || '')
					.replace(/\r\n/g, '\n')
					.replace(/[ \t]+\n/g, '\n')
					.replace(/\n{2,}/g, '\n')
					.trim();
			}
			function balanceHides(s) {
				let out = String(s || '');
				const opens = (out.match(/\[HIDE\b[^\]]*\]/gi) || []).length;
				const closes = (out.match(/\[\/HIDE\]/gi) || []).length;
				if (opens > closes) {
					for (let i = 0; i < opens - closes; i++) out += '\n[/HIDE]';
				} else if (closes > opens) {
					let diff = closes - opens;
					out = out.replace(/\[\/HIDE\]/gi, function (m) {
						if (diff > 0) {
							diff--;
							return '';
						}
						return m;
					});
				}
				return normLines(out);
			}
			function toBb(el) {
				if (!el) return '';
				const c = el.cloneNode(true);
				c.querySelectorAll('blockquote,expand-link,collapse-link').forEach(function (x) { x.remove(); });
				function walk(n) {
					if (n.nodeType === 3) return n.nodeValue.replace(/\u200b/g, '');
					if (n.nodeType !== 1) return '';
					const t = n.tagName.toLowerCase();
					if (t === 'script' || t === 'style') return '';
					if (t === 'br') return '\n';
					if (t === 'mini-sprite') {
						const tok = (n.getAttribute('sprite-token') || '').trim();
						if (tok) return tok;
						const fb = (n.textContent || '').trim();
						return fb ? ':' + fb.toLowerCase().replace(/[^a-z0-9-]+/g, '-') + ':' : '';
					}
					if (t === 'lightbox-image') {
						const u = (n.getAttribute('image-url') || '').trim();
						if (u) return '[IMG]' + u + '[/IMG]';
					}
					if (t === 'img') {
						const alt = (n.getAttribute('alt') || '').trim();
						const u = (n.getAttribute('data-url') || n.getAttribute('src') || '').trim();
						if (/^:[a-z0-9/_-]+:$/i.test(alt)) return alt;
						if (u && u.indexOf('data:') !== 0 && u.indexOf('/__assets/') !== 0) return '[IMG]' + u + '[/IMG]';
						return '';
					}
					if (t === 'span' && n.classList.contains('smilie--sprite')) {
						const tx = (n.textContent || '').trim();
						if (/^:[a-z0-9/_-]+:$/i.test(tx)) return tx;
					}
					if (t === 'details') {
						const sum = n.querySelector(':scope > summary');
						const title = sum ? (sum.textContent || '').replace(/^Click to reveal or hide spoiler\s*/i, '').trim() : '';
						const bodyNodes = Array.prototype.slice.call(n.childNodes).filter(function (ch) { return ch !== sum; });
						const inner = normLines(bodyNodes.map(walk).join(''));
						if (!inner) return '';
						return '\n' + (title ? '[HIDE="' + title + '"]' : '[HIDE]') + '\n' + inner + '\n[/HIDE]\n';
					}
					if (t === 'summary') return '';
					if (n.classList && (n.classList.contains('bbCodeBlock--spoiler') || n.classList.contains('bbCodeSpoiler'))) {
						const btn = n.querySelector('.bbCodeSpoiler-button .button-text');
						const title = btn ? (btn.textContent || '').replace(/^Spoiler:\s*/i, '').trim() : '';
						const contentEl = n.querySelector('.bbCodeBlock-content');
						const inner = normLines(contentEl ? walk(contentEl) : Array.prototype.slice.call(n.childNodes).map(walk).join(''));
						if (!inner) return '';
						return '\n' + (title ? '[HIDE="' + title + '"]' : '[HIDE]') + '\n' + inner + '\n[/HIDE]\n';
					}
					const inn = Array.prototype.slice.call(n.childNodes).map(walk).join('');
					if (t === 'b' || t === 'strong') return inn.trim() ? '[B]' + inn + '[/B]' : '';
					if (t === 'i' || t === 'em') return inn.trim() ? '[I]' + inn + '[/I]' : '';
					if (t === 'u') return inn.trim() ? '[U]' + inn + '[/U]' : '';
					if (t === 's' || t === 'strike' || t === 'del') return inn.trim() ? '[S]' + inn + '[/S]' : '';
					if (t === 'a') {
						const h = (n.getAttribute('href') || '').trim();
						if (!h || h.charAt(0) === '#' || h.indexOf('javascript:') === 0) return inn;
						const full = h.charAt(0) === '/' ? 'https://www.smogon.com' + h : h;
						return (!inn.trim() || inn.trim() === full) ? '[URL]' + full + '[/URL]' : '[URL="' + full + '"]' + inn + '[/URL]';
					}
					if (t === 'li') return '- ' + inn.trim() + '\n';
					if (t === 'ul' || t === 'ol') return inn.trim() + '\n';
					if (t === 'div' && /text-align\s*:\s*center/i.test(n.getAttribute('style') || '')) {
						return '[CENTER]\n' + inn.trim() + '\n[/CENTER]\n';
					}
					return inn;
				}
				return normLines(walk(c));
			}

			const subHeaderRe = /^(?:(?:mega|mon|pok[eé]mon|species|character|slot|entry|item|move|ability|concept|idea|new\s+pok[eé]mon\s+name)\s+(?:being\s+)?revolved|base\s*(?:pok[eé]mon|species|form(?:e)?|mon)?|revolving|target|subject|pok[eé]mon|species|mon|character|fighter|item|move|ability|new\s+pok[eé]mon\s+name|name)\s*:\s*(.+)$/i;
			const namePriorityRe = /^(?:new\s+pok[eé]mon\s+name|pok[eé]mon|pokemon|species|mon|character|fighter|item|move|ability|name)\s*:\s*(.+)$/i;
			const subDetailRe = /^(?:new\s+(?:ability|move|stats?|type|typing)|type\s+of\s+pok[eé]mon|buff\s*type|change|abilities|ability|moves?|items?|natures?|tera\s*types?|evs?|ivs?|type|typing|stats?|base\s*stats|hp|atk|def|spa|spd|spe|description|effect|role|reasoning|competitive)\s*:/i;

			function formatDisplayEntity(raw) {
				const s = cleanLabel(raw).replace(/:[a-z0-9/_-]+:/gi, '').replace(/\s*\([^()]*\)\s*$/, '').trim();
				if (!s) return '';
				return s.split(/\s+/).map(function (word) {
					if (!word) return '';
					return word.split('-').map(function (part) {
						if (!part) return '';
						if (/^(?:xy|hp|atk|def|spa|spd|spe)$/i.test(part)) return part.toUpperCase();
						return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
					}).join('-');
				}).join(' ');
			}

			function extractLineSpriteOrName(line) {
				const cl = stripB(line);
				if (!cl) return '';
				const sp = cl.match(/:([a-z0-9/_-]+):/i);
				if (sp) {
					const segs = sp[1].split('/').filter(Boolean);
					const last = (segs[segs.length - 1] || '').replace(/_/g, '-');
					const disp = formatDisplayEntity(last);
					if (disp) return disp;
				}
				const hm = cl.match(subHeaderRe);
				if (hm) {
					const cand = formatDisplayEntity(hm[1].split('|')[0]);
					if (cand) return cand;
				}
				if (cl.length <= 35 && !/[.!?]$/.test(cl) && !subDetailRe.test(cl) && !/^(?:edit\d*|p\.?s\.?)\b/i.test(cl) && !/['\u2019]s\s+/i.test(cl)) {
					const cand = formatDisplayEntity(cl.split('|')[0]);
					if (cand && cand.split(/\s+/).length <= 3) return cand;
				}
				return '';
			}

			function isSpriteOrImgLine(line) {
				const st = stripB(line);
				return /^:[a-z0-9/_-]+:$/i.test(st) || /^\[img\b[^\]]*\][\s\S]*?(?:\[\/img\])?$/i.test(String(line || '').trim());
			}

			function extractRandomTandemSubmission(bb, author) {
				const lines = bb.split('\n');
				let depth = 0;
				let firstHideIdx = -1;
				let topEntity = '';
				let detailCount = 0;
				let hasHide = false;
				for (let i = 0; i < lines.length; i++) {
					const ln = lines[i];
					const opens = (ln.match(/\[HIDE\b[^\]]*\]/gi) || []).length;
					const closes = (ln.match(/\[\/HIDE\]/gi) || []).length;
					const cl = stripB(ln);
					if (opens > 0 && firstHideIdx === -1) firstHideIdx = i;
					if (opens > 0 || closes > 0) hasHide = true;
					if (subDetailRe.test(cl) || /^\[B\]:?[A-Za-z0-9_-]+:?\s*:/i.test(ln.trim())) detailCount++;
					depth = Math.max(0, depth + opens - closes);
				}
				if (firstHideIdx > 0) {
					for (let j = firstHideIdx - 1; j >= 0; j--) {
						const ln = lines[j].trim();
						if (!ln) continue;
						const found = extractLineSpriteOrName(ln);
						if (found) {
							topEntity = found;
							break;
						}
					}
				}
				if (!topEntity) {
					let d2 = 0;
					for (let i = 0; i < lines.length; i++) {
						const ln = lines[i];
						const opens = (ln.match(/\[HIDE\b[^\]]*\]/gi) || []).length;
						const closes = (ln.match(/\[\/HIDE\]/gi) || []).length;
						if (d2 === 0 && !topEntity) {
							const found = extractLineSpriteOrName(ln);
							if (found) topEntity = found;
						}
						d2 = Math.max(0, d2 + opens - closes);
					}
				}
				if (!topEntity || (!hasHide && detailCount < 2)) return null;
				const cleanBlk = balanceHides(bb);
				if (!cleanBlk) return null;
				const voteLabel = (author || 'User') + "'s " + topEntity;
				return { entity: topEntity, voteLabel: voteLabel, block: cleanBlk };
			}

			function extractOpenSlatePostEntities(bb, author) {
				const lines = bb.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
				if (!lines.length) return null;
				let detailCount = 0;
				let hasMedia = false;
				const namedEntities = [];
				const seenEnt = new Set();
				function pushEntity(raw) {
					const disp = formatDisplayEntity(raw);
					if (!disp) return;
					const k = normKey(disp);
					if (!k || seenEnt.has(k)) return;
					if (/^(?:alt\s*forme|base\s*forme|mega|evo|evolution|submission|entry)$/i.test(disp)) return;
					seenEnt.add(k);
					namedEntities.push(disp);
				}
				for (let i = 0; i < lines.length; i++) {
					const ln = lines[i];
					const cl = stripB(ln);
					if (isSpriteOrImgLine(ln)) hasMedia = true;
					const pm = cl.match(namePriorityRe);
					if (pm) {
						pushEntity(pm[1].split('|')[0]);
						detailCount++;
						continue;
					}
					if (subDetailRe.test(cl)) {
						detailCount++;
						continue;
					}
				}
				if (!namedEntities.length) {
					for (let i = 0; i < lines.length; i++) {
						const ln = lines[i];
						const cl = stripB(ln);
						if (!cl || subDetailRe.test(cl)) continue;
						const sp = cl.match(/^:([a-z0-9/_-]+):$/i);
						if (sp) {
							const segs = sp[1].split('/').filter(Boolean);
							pushEntity((segs[segs.length - 1] || '').replace(/_/g, '-'));
						}
					}
				}
				const looksLikeSub = (namedEntities.length > 0) || (detailCount >= 2) || (hasMedia && detailCount >= 1);
				if (!looksLikeSub) return null;
				const cleanBlk = balanceHides(bb);
				if (!cleanBlk) return null;
				const voteLabels = namedEntities.map(function (ent) {
					return (author || 'User') + "'s " + ent;
				});
				return { block: cleanBlk, voteLabels: voteLabels };
			}

			function getSlateMons() {
				return String(monsInp.value || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean).map(function (label) {
					return { label: label, key: normKey(label) };
				});
			}

			function matchSlateMon(line, slateMons) {
				const cl = stripB(line);
				if (!cl) return null;
				const fieldM = cl.match(/^(?:(?:mega|mon|pok[eé]mon|species|character|slot|entry|item|move|ability|new\s+pok[eé]mon\s+name)\s+(?:being\s+)?revolved|base\s*(?:pok[eé]mon|species|form(?:e)?|mon)?|revolving|target|subject|pok[eé]mon|species|mon|character|item|move|ability|new\s+pok[eé]mon\s+name|name)\s*:\s*(.+)$/i);
				if (fieldM) {
					const k = normKey(cleanLabel(fieldM[1].split('|')[0]));
					for (let i = 0; i < slateMons.length; i++) {
						if (slateMons[i].key === k) return slateMons[i];
					}
				}
				const spM = cl.match(/^:([a-z0-9/_-]+):$/i);
				if (spM) {
					const parts = spM[1].split('/');
					const k = normKey(parts[parts.length - 1].replace(/_/g, '-'));
					for (let i = 0; i < slateMons.length; i++) {
						if (slateMons[i].key === k) return slateMons[i];
					}
				}
				const exactK = normKey(cleanLabel(cl));
				if (exactK) {
					for (let i = 0; i < slateMons.length; i++) {
						if (slateMons[i].key === exactK) return slateMons[i];
					}
				}
				return null;
			}

			function isSpriteOnly(line) {
				const st = stripB(line);
				return /^:[a-z0-9/_-]+:$/i.test(st) || /^\[img\b[^\]]*\][\s\S]*?(?:\[\/img\])?$/i.test(String(line || '').trim());
			}

			function splitPostBySlateMons(bb, slateMons) {
				const lines = bb.split('\n');
				const hits = [];
				let depth = 0;
				for (let i = 0; i < lines.length; i++) {
					const ln = lines[i];
					const opens = (ln.match(/\[HIDE\b[^\]]*\]/gi) || []).length;
					const closes = (ln.match(/\[\/HIDE\]/gi) || []).length;
					if (depth === 0) {
						const m = matchSlateMon(ln, slateMons);
						if (m) hits.push({ idx: i, mon: m });
					}
					depth = Math.max(0, depth + opens - closes);
				}
				const merged = [];
				for (let i = 0; i < hits.length; i++) {
					const cur = hits[i];
					const prev = merged[merged.length - 1];
					if (prev && prev.mon.key === cur.mon.key && cur.idx - prev.idx <= 2) continue;
					merged.push(cur);
				}
				if (!merged.length) return [];
				const starts = [0];
				for (let k = 1; k < merged.length; k++) {
					let st = merged[k].idx;
					let lb = st - 1;
					while (lb > starts[starts.length - 1]) {
						if (isSpriteOnly(lines[lb])) {
							st = lb;
							lb--;
						} else if (!lines[lb].trim() && lb - 1 > starts[starts.length - 1] && isSpriteOnly(lines[lb - 1])) {
							lb--;
						} else break;
					}
					starts.push(st);
				}
				const out = [];
				for (let s = 0; s < starts.length; s++) {
					const b = starts[s];
					let e = s + 1 < starts.length ? starts[s + 1] : lines.length;
					while (e > b && !lines[e - 1].trim()) e--;
					const chunk = balanceHides(lines.slice(b, e).join('\n'));
					if (chunk) out.push({ mon: merged[s].mon, block: chunk });
				}
				return out;
			}

			function extractPostRecordsFromDocs(docs, wanted, wantedUsers) {
				const singleMode = isSingleEntryMode();
				const tandemMode = isRandomTandem();
				const slateMons = !singleMode ? getSlateMons() : [];
				const seen = new Set();
				const recordsById = new Map();
				const orderedIds = [];
				const hasPostFilter = wanted && wanted.size > 0;
				const hasUserFilter = !hasPostFilter && (wantedUsers && wantedUsers.size > 0);
				for (let d = 0; d < docs.length; d++) {
					const doc = docs[d];
					const arts = doc.querySelectorAll('article.message.js-post,article.js-post,article[id^="js-post-"]');
					for (let i = 0; i < arts.length; i++) {
						const a = arts[i];
						let num = '', href = '';
						const links = a.querySelectorAll('.message-attribution-opposite a,.message-attribution a');
						for (let j = 0; j < links.length; j++) {
							const l = links[j];
							const m = (l.textContent || '').trim().match(/^#(\d+)$/);
							if (m) {
								num = m[1];
								href = (l.getAttribute('href') || '').trim();
								break;
							}
						}
						const anc = a.querySelector('span.u-anchorTarget[id^="post-"]');
						const pid = anc ? (anc.id.match(/^post-(\d+)$/) || [])[1] : ((a.id.match(/(\d+)$/) || [])[1] || '');
						const id = num || pid;
						const key = pid ? ('id:' + pid) : (num + '_' + (a.querySelector('.message-name')?.textContent || '').trim());
						if (seen.has(key)) continue;
						seen.add(key);
						const author = getPostAuthor(a) || 'User';
						const uk = normUserKey(author);
						if (hasPostFilter) {
							const byPost = (num && wanted.has(num.toLowerCase())) || (pid && wanted.has(pid.toLowerCase()));
							if (!byPost) continue;
						} else if (hasUserFilter) {
							if (!uk || !wantedUsers.has(uk)) continue;
						}
						const url = href ? (href.charAt(0) === '/' ? 'https://www.smogon.com' + href : href) : (pid ? 'https://www.smogon.com/forums/goto/post?id=' + pid : '');
						const body = toBb(a.querySelector('.message-content .message-body .bbWrapper') || a.querySelector('.message-content .bbWrapper'));
						if (!body) continue;
						let postEntry = null;
						if (singleMode) {
							if (tandemMode) {
								const parsed = extractRandomTandemSubmission(body, author);
								if (parsed) postEntry = { mode: 'tandem', author: author, uk: uk || author.toLowerCase(), url: url, num: num, voteLabel: parsed.voteLabel, block: parsed.block };
							} else {
								const parsed = extractOpenSlatePostEntities(body, author);
								if (parsed) postEntry = { mode: 'open', author: author, uk: uk || author.toLowerCase(), url: url, num: num, voteLabels: parsed.voteLabels, block: parsed.block };
							}
						} else {
							if (!slateMons.length) continue;
							const subs = splitPostBySlateMons(body, slateMons).map(function (sub) {
								return { monKey: sub.mon.key, monLabel: sub.mon.label, author: author, url: url, num: num, block: sub.block };
							});
							if (subs.length > 0) postEntry = { mode: 'normal', subs: subs };
						}
						if (postEntry && id) {
							const idKey = String(id).toLowerCase();
							if (!recordsById.has(idKey)) {
								recordsById.set(idKey, postEntry);
								orderedIds.push(String(id));
							}
						}
					}
				}
				return { orderedIds: orderedIds, recordsById: recordsById };
			}

			function fetchNeighborDocs(extraTokens, cb) {
				const canonEl = document.querySelector('link[rel="canonical"]');
				const canon = ((canonEl ? canonEl.getAttribute('href') : location.href) || location.href).split('#')[0].replace(/\/page-\d+\/?$/i, '').replace(/\/+$/, '');
				const curMatch = location.pathname.match(/\/page-(\d+)\/?$/i);
				const curPage = curMatch ? parseInt(curMatch[1], 10) : 1;
				const pageSet = new Set();
				const pages = [];
				function addPage(p) {
					if (Number.isInteger(p) && p >= 1 && !pageSet.has(p)) {
						pageSet.add(p);
						pages.push(p);
					}
				}
				if (curPage > 1) addPage(curPage - 1);
				addPage(curPage);
				addPage(curPage + 1);
				(extraTokens || []).forEach(function (t) {
					const n = parseInt(t, 10);
					if (Number.isInteger(n) && n >= 1) addPage(Math.ceil(n / 25));
				});
				pages.sort(function (a, b) { return a - b; });
				setStatus('Scanning page(s): ' + pages.join(', ') + '...');
				const docs = [];
				let idx = 0;
				function next() {
					if (idx >= pages.length) {
						cb(docs, pages);
						return;
					}
					const p = pages[idx++];
					if (p === curPage) {
						docs.push(document);
						next();
						return;
					}
					const url = p === 1 ? (canon + '/') : (canon + '/page-' + p);
					fetch(url, { credentials: 'include' })
						.then(function (r) {
							if (!r.ok) throw new Error('HTTP ' + r.status);
							return r.text();
						})
						.then(function (h) {
							const parsed = new DOMParser().parseFromString(h, 'text/html');
							if (parsed.querySelector('article.message.js-post,article.js-post,article[id^="js-post-"]')) docs.push(parsed);
							setTimeout(next, 200);
						})
						.catch(function () {
							setTimeout(next, 150);
						});
				}
				next();
			}

			function loadMatchingPosts() {
				if (!isSingleEntryMode() && !getSlateMons().length) {
					setStatus('Enter slate mons/entities first.');
					return;
				}
				fetchNeighborDocs([], function (docs, pages) {
					const extracted = extractPostRecordsFromDocs(docs, null, null);
					const found = extracted.orderedIds;
					const authorsFound = [];
					loadedSnapshot = new Map();
					found.forEach(function (id) {
						const rec = extracted.recordsById.get(String(id).toLowerCase());
						if (rec) {
							loadedSnapshot.set(String(id).toLowerCase(), rec);
							const auth = rec.author || (rec.subs && rec.subs[0] && rec.subs[0].author) || '';
							if (auth) authorsFound.push(auth);
						}
					});
					selected.clear();
					found.forEach(function (id) {
						selected.add(id.toLowerCase());
					});
					authorsFound.forEach(function (auth) {
						const k = normUserKey(auth);
						if (k && !selectedUsers.has(k)) selectedUsers.set(k, auth);
					});
					syncUsersTextarea();
					paint();
					savePosts();
					const onPage = found.filter(function (id) { return postArts.has(id); }).length;
					setStatus(found.length
						? ('Loaded ' + found.length + ' post(s) (' + onPage + ' highlighted here). Select/deselect posts and compile.')
						: ('No matching posts found on page(s) ' + pages.join(', ') + '.'));
				});
			}

			document.getElementById('smg-sc-load').onclick = loadMatchingPosts;
			monsInp.addEventListener('keydown', function (e) {
				if (e.key === 'Enter') {
					e.preventDefault();
					loadMatchingPosts();
				}
			});

			function copyText(txt, msg) {
				const ta = document.createElement('textarea');
				ta.value = txt;
				ta.style.position = 'fixed';
				ta.style.left = '-9999px';
				document.body.appendChild(ta);
				ta.select();
				let ok = false;
				try { ok = document.execCommand('copy'); } catch (e) {}
				ta.remove();
				if (ok) {
					setStatus(msg);
					return;
				}
				if (navigator.clipboard && navigator.clipboard.writeText) {
					navigator.clipboard.writeText(txt).then(function () { setStatus(msg); }, function () { prompt('Copy BBCode below:', txt); });
				} else {
					prompt('Copy BBCode below:', txt);
				}
			}

			function compileFromEntries(entries) {
				const singleMode = isSingleEntryMode();
				const tandemMode = isRandomTandem();
				if (!entries.length) {
					setStatus('No valid ' + kindSel.value + ' submissions found in selected posts.');
					return;
				}
				if (singleMode) {
					const singleItems = entries.filter(function (e) { return e && (e.mode === 'tandem' || e.mode === 'open'); });
					if (!singleItems.length) {
						setStatus('No valid ' + kindSel.value + ' submissions found in selected posts.');
						return;
					}
					if (tandemMode) {
						const hideBlocks = singleItems.map(function (it) {
							const linkPart = it.url ? (' ([URL="' + it.url + '"]Post Link' + (it.num ? ' #' + it.num : '') + '[/URL])') : '';
							return '[HIDE="' + it.voteLabel + '"]\n[B]' + it.author + '[/B]' + linkPart + '\n' + it.block + '\n[/HIDE]';
						});
						const voteLines = ['[B]Voting Options[/B]'].concat(singleItems.map(function (it) { return it.voteLabel; }));
						copyText(hideBlocks.join('\n') + '\n\n' + voteLines.join('\n'), 'Compiled ' + singleItems.length + ' Random Tandem submission(s) from ' + singleItems.length + ' post(s).');
						return;
					}
					const byAuthor = new Map();
					const allVoteLabels = [];
					const seenVoteKey = new Set();
					for (let i = 0; i < singleItems.length; i++) {
						const it = singleItems[i];
						if (!byAuthor.has(it.uk)) byAuthor.set(it.uk, { author: it.author, posts: [] });
						byAuthor.get(it.uk).posts.push(it);
						for (let v = 0; v < it.voteLabels.length; v++) {
							const lbl = it.voteLabels[v];
							const vk = lbl.toLowerCase().replace(/[^a-z0-9]/g, '');
							if (vk && !seenVoteKey.has(vk)) {
								seenVoteKey.add(vk);
								allVoteLabels.push(lbl);
							}
						}
					}
					const openHideBlocks = [];
					byAuthor.forEach(function (grp) {
						const bodyParts = grp.posts.map(function (p) {
							const lp = p.url ? (' ([URL="' + p.url + '"]Post Link' + (p.num ? ' #' + p.num : '') + '[/URL])') : '';
							return '[B]' + grp.author + '[/B]' + lp + '\n' + p.block;
						});
						openHideBlocks.push('[HIDE="' + grp.author + '\'s subs"]\n' + bodyParts.join('\n\n') + '\n[/HIDE]');
					});
					const voteLines = ['[B]Voting Options[/B]', allVoteLabels.join(', ')];
					copyText(openHideBlocks.join('\n') + '\n\n' + voteLines.join('\n'), 'Compiled ' + singleItems.length + ' Open Slate post(s) across ' + byAuthor.size + ' user(s).');
					return;
				}
				const slateMons = getSlateMons();
				if (!slateMons.length) {
					setStatus('Enter the slate mons first (e.g. Crobat, Bewear).');
					return;
				}
				const groups = new Map();
				slateMons.forEach(function (m) {
					groups.set(m.key, { label: m.label, items: [] });
				});
				let totalSubs = 0;
				for (let i = 0; i < entries.length; i++) {
					const rec = entries[i];
					if (!rec || !Array.isArray(rec.subs)) continue;
					for (let s = 0; s < rec.subs.length; s++) {
						const sub = rec.subs[s];
						const g = groups.get(sub.monKey);
						if (g) {
							g.items.push({ author: sub.author, url: sub.url, num: sub.num, block: sub.block });
							totalSubs++;
						}
					}
				}
				if (!totalSubs) {
					setStatus('No submissions matched your slate mons.');
					return;
				}
				function fmt(e) {
					return '[B]' + e.author + '[/B]' + (e.url ? ' ([URL="' + e.url + '"]Post Link' + (e.num ? ' #' + e.num : '') + '[/URL])' : '') + '\n' + e.block + '\n';
				}
				const hideBlocks = [];
				const voteLines = ['[B]Voting Options[/B]'];
				groups.forEach(function (g) {
					if (!g.items.length) return;
					hideBlocks.push('[HIDE="' + g.label + ' (' + g.items.length + ')"]\n' + g.items.map(fmt).join('\n---\n\n') + '\n[/HIDE]');
					const authors = Array.from(new Set(g.items.map(function (it) { return it.author; })));
					voteLines.push('[B]' + g.label + ':[/B] ' + authors.join(', '));
				});
				const finalTxt = hideBlocks.join('\n') + '\n\n' + voteLines.join('\n');
				copyText(finalTxt, 'Compiled ' + totalSubs + ' submission(s) across ' + hideBlocks.length + ' slate mon(s).');
			}

			function run(curOnly) {
				const raw = (postsInp.value || '').trim();
				const tokens = raw.split(/[\s,]+/).map(function (s) {
					return s.replace(/^#/, '').trim().toLowerCase();
				}).filter(Boolean);
				if (loadedSnapshot) {
					const chosen = [];
					for (let i = 0; i < tokens.length; i++) {
						const tok = tokens[i];
						if (loadedSnapshot.has(tok)) {
							chosen.push(loadedSnapshot.get(tok));
						} else {
							const domRec = extractPostRecordsFromDocs([document], new Set([tok]), null);
							const hit = domRec.recordsById.get(tok);
							if (hit) {
								loadedSnapshot.set(tok, hit);
								chosen.push(hit);
							}
						}
					}
					compileFromEntries(chosen);
					return;
				}
				const wanted = new Set(tokens);
				const wantedUsers = tokens.length === 0 ? getUserKeysSet() : new Set();
				if (curOnly) {
					const curRes = extractPostRecordsFromDocs([document], wanted, wantedUsers);
					const entries = curRes.orderedIds.map(function (id) { return curRes.recordsById.get(String(id).toLowerCase()); }).filter(Boolean);
					compileFromEntries(entries);
					return;
				}
				if (!tokens.length && !wantedUsers.size) {
					const curRes = extractPostRecordsFromDocs([document], null, null);
					const entries = curRes.orderedIds.map(function (id) { return curRes.recordsById.get(String(id).toLowerCase()); }).filter(Boolean);
					compileFromEntries(entries);
					return;
				}
				fetchNeighborDocs(tokens, function (docs) {
					const res = extractPostRecordsFromDocs(docs, wanted, wantedUsers);
					const entries = res.orderedIds.map(function (id) { return res.recordsById.get(String(id).toLowerCase()); }).filter(Boolean);
					compileFromEntries(entries);
				});
			}

			document.getElementById('smg-sc-go').onclick = function () { run(false); };
			document.getElementById('smg-sc-cur').onclick = function () { run(true); };

			if (typeof window._thmSyncToggle === 'function') window._thmSyncToggle();
		}

		window.__smgScOpen = openSlateCompiler;
		window.__smgScClose = closeSlateCompiler;
		window.__smgScToggle = function () {
			if (document.getElementById(ID)) {
				closeSlateCompiler();
			} else {
				openSlateCompiler();
			}
		};
		if (getScOpenState()) setTimeout(openSlateCompiler, 0);
	};


    const initVoteCounter = () => {
		if (window.__smgVtInitialized) return;
		window.__smgVtInitialized = true;

		const ID = 'smg-vt-box';

		const VT_OPEN_KEY = 'smg_vt_open_v1';
		const setVtOpenState = open => {
			try { localStorage.setItem(VT_OPEN_KEY, open ? '1' : '0'); } catch (e) {}
		};
		const getVtOpenState = () => {
			try { return localStorage.getItem(VT_OPEN_KEY) === '1'; } catch (e) { return false; }
		};

		function closeVoteCounter() {
			setVtOpenState(false);
			if (window.__smgVtClickCleanup) {
				try { window.__smgVtClickCleanup(); } catch (e) {}
				window.__smgVtClickCleanup = null;
			}
			const existing = document.getElementById(ID);
			if (existing) existing.remove();
			if (typeof window._thmSyncToggle === 'function') window._thmSyncToggle();
		}


				function openVoteCounter() {
			if (!document.body) return;
			if (document.getElementById(ID)) {
				if (typeof window._thmSyncToggle === 'function') window._thmSyncToggle();
				return;
			}
			setVtOpenState(true);


			const MOD_TYPES = ['Normal Slate', 'Open Slate', 'Random Tandem'];
			const threadKey = 'smg-vt-p:' + (location.pathname.replace(/\/page-\d+\/?$/i, '') || location.href);

			function readSaved() {
				try {
					const raw = sessionStorage.getItem(threadKey);
					return raw ? JSON.parse(raw) : {};
				} catch (e) {
					return {};
				}
			}

			function writeSaved(patch) {
				try {
					const cur = readSaved();
					sessionStorage.setItem(threadKey, JSON.stringify(Object.assign({}, cur, patch)));
				} catch (e) {}
			}

			const saved = readSaved();
			const initModType = (typeof saved.modType === 'string' && MOD_TYPES.includes(saved.modType.trim())) ? saved.modType.trim() : 'Normal Slate';
			const initMons = typeof saved.mons === 'string' ? saved.mons : '';
			const initPosts = Array.isArray(saved.posts) ? saved.posts.join(', ') : (typeof saved.posts === 'string' ? saved.posts : '');
			const initWeights = typeof saved.weights === 'string' ? saved.weights : '3, 2, 1';
			let loadedSnapshot = null;

			const box = document.createElement('div');
			box.id = ID;
			box.style.cssText = 'position:fixed;bottom:24px;right:24px;width:320px;z-index:999999;background:#181b20;color:#f0f2f5;border:1px solid #454d59;border-radius:6px;padding:12px;font-family:monospace;font-size:12px;box-shadow:0 8px 24px rgba(0,0,0,0.45);';
			box.innerHTML = '<div id="smg-vt-hdr" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;font-weight:bold;color:#ffcc66;cursor:move;user-select:none;"><span>Smogon Vote Counter</span><button id="smg-vt-close" type="button" style="background:#2b303a;color:#fff;border:1px solid #555;border-radius:3px;padding:1px 6px;cursor:pointer;">&#10005;</button></div><div style="font-size:11px;color:#a8b2c0;margin-bottom:3px;">Mod Type:</div><select id="smg-vt-kind" style="width:100%;box-sizing:border-box;background:#0f1216;color:#fff;border:1px solid #4f5968;border-radius:3px;padding:5px 8px;font-family:monospace;font-size:12px;margin-bottom:6px;">' + MOD_TYPES.map(function (k) { return '<option value="' + k.replace(/"/g, '&quot;') + '">' + k.replace(/</g, '&lt;') + '</option>'; }).join('') + '</select><div id="smg-vt-monwrap"><div style="font-size:11px;color:#a8b2c0;margin-bottom:3px;">Slate Mons / Entities (optional, comma-separated):</div><div style="display:flex;gap:5px;margin-bottom:6px;"><input id="smg-vt-mons" type="text" placeholder="e.g. Crobat, Bewear, Chesnaught" style="flex:1;min-width:0;box-sizing:border-box;background:#0f1216;color:#fff;border:1px solid #4f5968;border-radius:3px;padding:5px 8px;font-family:monospace;font-size:12px;"><button id="smg-vt-load" type="button" style="background:#243247;color:#a9d1ff;border:1px solid #5c85bd;border-radius:3px;padding:5px 9px;font-family:monospace;font-weight:bold;cursor:pointer;">Load</button></div></div><div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;color:#a8b2c0;margin-bottom:3px;"><span>Post #s (click post body or #):</span><button id="smg-vt-clr" type="button" style="background:#252a33;color:#cbd5e1;border:1px solid #454d59;border-radius:3px;padding:0 5px;font-size:10px;cursor:pointer;">Clear</button></div><input id="smg-vt-posts" type="text" placeholder="Click post body or e.g. 433, 434" style="width:100%;box-sizing:border-box;background:#0f1216;color:#fff;border:1px solid #4f5968;border-radius:3px;padding:5px 8px;font-family:monospace;font-size:12px;margin-bottom:6px;"><div style="font-size:11px;color:#a8b2c0;margin-bottom:3px;">Weights (blank or 1 = 1 for all):</div><input id="smg-vt-w" type="text" placeholder="blank or 1 = 1 for all" style="width:100%;box-sizing:border-box;background:#0f1216;color:#fff;border:1px solid #4f5968;border-radius:3px;padding:5px 8px;font-family:monospace;font-size:12px;margin-bottom:8px;"><div style="display:flex;gap:6px;"><button id="smg-vt-go" type="button" style="flex:1;background:#1f3b2c;color:#9ff2b5;border:1px solid #6fcf8b;border-radius:3px;padding:6px 8px;font-family:monospace;font-weight:bold;cursor:pointer;">Count &amp; Copy</button><button id="smg-vt-tsv" type="button" style="background:#243247;color:#a9d1ff;border:1px solid #5c85bd;border-radius:3px;padding:6px 8px;font-family:monospace;cursor:pointer;">Copy TSV</button></div><div id="smg-vt-st" style="margin-top:8px;font-size:11px;color:#9bbce0;line-height:1.35;">Click any post body to pick &bull; 25/page.</div><pre id="smg-vt-out" style="display:none;max-height:240px;overflow:auto;margin-top:8px;padding:8px;background:#0b0d10;color:#e6edf3;border:1px solid #363d49;border-radius:4px;font-size:11px;white-space:pre-wrap;"></pre>';
			document.body.appendChild(box);

			const kindSel = document.getElementById('smg-vt-kind');
			const monWrap = document.getElementById('smg-vt-monwrap');
			const monsInp = document.getElementById('smg-vt-mons');
			const postsInp = document.getElementById('smg-vt-posts');
			const wInp = document.getElementById('smg-vt-w');

			kindSel.value = initModType;
			monsInp.value = initMons;
			postsInp.value = initPosts;
			wInp.value = initWeights;

			function isNormalSlate() {
				return /^normal\s*slate$/i.test(String(kindSel.value || '').trim());
			}
			function isRandomTandem() {
				return /^random\s*tandem$/i.test(String(kindSel.value || '').trim());
			}
			function syncModeUi() {
				monWrap.style.display = isNormalSlate() ? 'block' : 'none';
			}
			syncModeUi();

			const hdr = document.getElementById('smg-vt-hdr');
			const closeBtn = document.getElementById('smg-vt-close');
			let dragging = false, dx = 0, dy = 0, rafId = 0;

			function onMouseDown(e) {
				if (e.target === closeBtn || e.target.closest('#smg-vt-close')) return;
				dragging = true;
				const r = box.getBoundingClientRect();
				dx = e.clientX - r.left;
				dy = e.clientY - r.top;
				box.style.right = 'auto';
				box.style.bottom = 'auto';
				box.style.left = r.left + 'px';
				box.style.top = r.top + 'px';
				e.preventDefault();
			}
			function onMouseMove(e) {
				if (!dragging) return;
				if (rafId) cancelAnimationFrame(rafId);
				const cx = e.clientX, cy = e.clientY;
				rafId = requestAnimationFrame(function () {
					if (!dragging) return;
					const maxX = Math.max(0, window.innerWidth - box.offsetWidth);
					const maxY = Math.max(0, window.innerHeight - box.offsetHeight);
					box.style.left = Math.min(maxX, Math.max(0, cx - dx)) + 'px';
					box.style.top = Math.min(maxY, Math.max(0, cy - dy)) + 'px';
				});
			}
			function onMouseUp() {
				dragging = false;
				if (rafId) {
					cancelAnimationFrame(rafId);
					rafId = 0;
				}
			}

			hdr.addEventListener('mousedown', onMouseDown);
			document.addEventListener('mousemove', onMouseMove);
			document.addEventListener('mouseup', onMouseUp);

			const selected = new Set();
			const postArticles = new Map();
			const lastPainted = new Set();

			function getPostNumFromEl(el) {
				if (!el) return '';
				const a = el.closest('article.message.js-post,article.js-post,article[id^="js-post-"]');
				if (!a) return '';
				const links = a.querySelectorAll('.message-attribution-opposite a,.message-attribution a');
				for (let j = 0; j < links.length; j++) {
					const m = (links[j].textContent || '').trim().match(/^#(\d+)$/);
					if (m) return m[1];
				}
				return '';
			}
			function setArtOutline(num, on) {
				const art = postArticles.get(num);
				if (!art) return;
				art.style.outline = on ? '2px solid #ffcc66' : '';
				art.style.outlineOffset = on ? '2px' : '';
			}
			function paintArticles() {
				lastPainted.forEach(function (num) {
					if (!selected.has(num)) {
						setArtOutline(num, false);
						lastPainted.delete(num);
					}
				});
				selected.forEach(function (num) {
					if (!lastPainted.has(num)) {
						setArtOutline(num, true);
						lastPainted.add(num);
					}
				});
			}
			function savePosts() {
				const arr = Array.from(selected).sort(function (a, b) {
					return (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0);
				});
				postsInp.value = arr.join(', ');
				writeSaved({ posts: arr });
			}
			function syncSetFromInput() {
				const parts = String(postsInp.value || '').split(/[\s,]+/).map(function (s) {
					return s.replace(/^#/, '').trim().toLowerCase();
				}).filter(Boolean);
				selected.clear();
				for (let i = 0; i < parts.length; i++) selected.add(parts[i]);
				paintArticles();
				writeSaved({ posts: Array.from(selected) });
			}
			function togglePost(num) {
				if (!num) return;
				const k = String(num).toLowerCase();
				if (selected.has(k)) {
					selected.delete(k);
					if (loadedSnapshot) loadedSnapshot.delete(k);
				} else {
					selected.add(k);
				}
				paintArticles();
				savePosts();
			}

			document.querySelectorAll('article.message.js-post,article.js-post,article[id^="js-post-"]').forEach(function (art) {
				const num = getPostNumFromEl(art);
				if (num) postArticles.set(num.toLowerCase(), art);
			});
			syncSetFromInput();

			function onDocClick(e) {
				if (!document.getElementById(ID) || box.contains(e.target)) return;
				const sel = window.getSelection();
				if (sel && !sel.isCollapsed && String(sel.toString() || '').trim().length > 0) return;
				const link = e.target.closest('a');
				if (link) {
					const txt = (link.textContent || '').trim();
					if (/^#\d+$/.test(txt)) {
						const num = txt.slice(1).toLowerCase();
						if (postArticles.has(num)) {
							e.preventDefault();
							e.stopPropagation();
							togglePost(num);
						}
					}
					return;
				}
				if (e.target.closest('button,input,textarea,select,expand-link,collapse-link,.bbCodeSpoiler-button')) return;
				const bodyEl = e.target.closest('.message-body,.bbWrapper,.message-content');
				if (!bodyEl) return;
				const num = getPostNumFromEl(bodyEl);
				if (num && postArticles.has(num.toLowerCase())) {
					togglePost(num.toLowerCase());
				}
			}
			document.addEventListener('click', onDocClick, true);

			function cleanup() {
				dragging = false;
				if (rafId) {
					cancelAnimationFrame(rafId);
					rafId = 0;
				}
				hdr.removeEventListener('mousedown', onMouseDown);
				document.removeEventListener('mousemove', onMouseMove);
				document.removeEventListener('mouseup', onMouseUp);
				document.removeEventListener('click', onDocClick, true);
				lastPainted.forEach(function (num) {
					setArtOutline(num, false);
				});
				lastPainted.clear();
			}

			window.__smgVtClickCleanup = cleanup;
			closeBtn.addEventListener('click', function (e) {
				e.preventDefault();
				e.stopPropagation();
				closeVoteCounter();
			});
			document.getElementById('smg-vt-clr').onclick = function () {
				loadedSnapshot = null;
				selected.clear();
				paintArticles();
				savePosts();
				setStatus('Selection cleared.');
			};
			kindSel.addEventListener('change', function () {
				loadedSnapshot = null;
				syncModeUi();
				writeSaved({ modType: kindSel.value });
			});
			monsInp.addEventListener('input', function () {
				writeSaved({ mons: monsInp.value });
			});
			postsInp.addEventListener('input', syncSetFromInput);
			wInp.addEventListener('input', function () {
				writeSaved({ weights: wInp.value });
			});

			function setStatus(msg) {
				const el = document.getElementById('smg-vt-st');
				if (el) el.textContent = msg;
			}
			function cleanSprite(s) {
				const v = String(s || '').replace(/^:+|:+$/g, '').trim();
				const p = v.split('/');
				return (p[p.length - 1] || '').trim();
			}
			function extractTextWithSprites(el) {
				if (!el) return '';
				const c = el.cloneNode(true);
				c.querySelectorAll('blockquote,.bbCodeBlock--quote,.bbCodeBlock--spoiler,.bbCodeSpoiler,.bbCodeSpoiler-content,expand-link,collapse-link').forEach(function (x) { x.remove(); });
				function walk(n) {
					if (n.nodeType === 3) return n.nodeValue.replace(/\u200b/g, '');
					if (n.nodeType !== 1) return '';
					const t = n.tagName.toLowerCase();
					if (t === 'script' || t === 'style') return '';
					if (t === 'br') return '\n';
					if (t === 'mini-sprite') {
						const tok = cleanSprite(n.getAttribute('sprite-token') || n.textContent || '');
						return tok ? ' :' + tok + ': ' : '';
					}
					if (t === 'img') {
						const alt = (n.getAttribute('alt') || '').trim();
						const src = (n.getAttribute('src') || '').trim();
						if (src.indexOf('/__assets/') === 0 && !alt) return '';
						if (alt.charAt(0) === ':' && alt.charAt(alt.length - 1) === ':') return ' :' + cleanSprite(alt) + ': ';
						return alt ? ' ' + alt + ' ' : '';
					}
					if (t === 'span' && n.classList && n.classList.contains('smilie--sprite')) {
						const tx = cleanSprite(n.textContent || '');
						return tx ? ' :' + tx + ': ' : '';
					}
					if (t === 'div' || t === 'p' || t === 'li') return Array.prototype.slice.call(n.childNodes).map(walk).join('') + '\n';
					return Array.prototype.slice.call(n.childNodes).map(walk).join('');
				}
				return walk(c).replace(/\r\n/g, '\n').replace(/\[\/?b\]/gi, '').replace(/[ \t]+/g, ' ').replace(/\n[ \t]+/g, '\n').replace(/\n{2,}/g, '\n').trim();
			}
			function stripQuotes(s) {
				return String(s || '').replace(/[\u2018\u2019\u201C\u201D\u2032\u2033\u00AB\u00BB'"`]/g, '');
			}
			function hasSelfVoteTag(raw) {
				return /\(\s*sv\s*\)|\bself[\s-]*vote\b|\bsv\b/i.test(String(raw || ''));
			}
			function cleanVoteToken(raw) {
				let s = String(raw || '').replace(/^:+|:+$/g, '').trim();
				s = s.replace(/^:[a-z0-9_\s/-]+:\s*(?=[a-z0-9_.-]+[\u2019']s\s+)/i, '');
				s = s.replace(/^[a-z0-9_.-]+[\u2019']s\s+/i, '');
				s = s.replace(/:([a-z0-9_\s/-]+):/gi, function (_, g) { return ' ' + cleanSprite(g) + ' '; });
				return stripQuotes(s).replace(/^:+|:+$/g, '').replace(/\(\s*sv\s*\)|\bself[\s-]*vote\b|\bsv\b/gi, '').replace(/^\d+[\).\s-]+/, '').replace(/\s+/g, ' ').trim();
			}
			function splitVoteEntries(raw) {
				let s = String(raw || '').replace(/^:+/, '').trim();
				if (/^:[a-z0-9_\s/-]+:\s*[a-z0-9_.-]+[\u2019']s\s+.+$/i.test(s)) {
					const t = cleanVoteToken(s);
					return t ? [{ name: t, isSv: hasSelfVoteTag(s) }] : [];
				}
				s = s.replace(/:([a-z0-9_\s/-]+):/gi, function (_, g) { return ', ' + cleanSprite(g) + ', '; });
				return s.split(/[,|>]+|\s+\/\s+|\//).flatMap(function (part) {
					const t = part.replace(/^:+|:+$/g, '').trim();
					if (!t) return [];
					if (t.indexOf(',') === -1 && !t.includes(' - ')) {
						const words = t.split(/\s+/).filter(Boolean);
						if (words.length > 1 && words.every(function (w) { return /^[a-z0-9_-]+(?:\(\s*sv\s*\))?$/i.test(w); })) return words;
					}
					return [t];
				}).map(function (tok) {
					return { name: cleanVoteToken(tok), isSv: hasSelfVoteTag(tok) };
				}).filter(function (item) { return !!item.name; });
			}
			function parseSpriteCategoryLine(line) {
				const m = String(line || '').trim().match(/^:([a-z0-9_\s/-]+):+:+\s*(.+)$/i) || String(line || '').trim().match(/^:([a-z0-9_\s/-]+):\s*(.+)$/i);
				if (!m) return null;
				const catRaw = cleanSprite(m[1]);
				const rest = String(m[2] || '').replace(/^:+/, '').trim();
				if (!catRaw || !rest) return null;
				return { catRaw, rest };
			}
			function parseUncolonedMonLine(line) {
				const s = String(line || '').trim();
				if (!s || s.indexOf(':') !== -1) return null;
				const glued = s.match(/^([A-Za-z0-9_]+-(?:Mega(?:-[XY])?|Alola|Galar|Hisui|Paldea|Primal|Origin|Therian|Therion|Crowned))([A-Z][A-Za-z0-9_-]*.*)$/);
				if (glued) return { catRaw: glued[1], rest: glued[2] };
				const sp = s.match(/^([A-Za-z0-9_]+(?:-(?:Mega(?:-[XY])?|Alola|Galar|Hisui|Paldea|Primal|Origin|Therian|Therion|Crowned))?)\s+(.+)$/);
				if (sp) {
					const rest = sp[2].trim();
					if (rest && !/^(?:hours?|hrs?|days?|minutes?|mins?)\s+to\s+vote\.?$/i.test(rest)) return { catRaw: sp[1], rest };
				}
				return null;
			}
			function isTandemSlateHeaderPost(text) {
				return /\b(?:voting\s+rules|remains?\s+veto(?:'?d)?|top\s+\d+\s+submissions?\s+will\s+win)\b/i.test(String(text || ''));
			}
			function isCountdownLine(line) {
				const t = String(line || '').trim();
				return /^(?:\d+\s*)?(?:hours?|hrs?|days?|minutes?|mins?)\s+(?:left\s+)?to\s+vote\.?$/i.test(t) || /^(?:12|24|48|72)\s*(?:h|hr|hrs|hour|hours)?(?:\s+warning)?$/i.test(t);
			}
			function extractRandomTandemPicks(text) {
				if (!text || isTandemSlateHeaderPost(text)) return [];
				const rawLines = text.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
				if (!rawLines.length) return [];
				const startIdx = isCountdownLine(rawLines[0]) ? 1 : 0;
				const lines = rawLines.slice(startIdx).filter(function (l) { return l && !isCountdownLine(l) && !isNoise(l.replace(/:+$/, '')); });
				if (!lines.length) return [];
				const ordered = [];
				for (let i = 0; i < lines.length; i++) {
					const ln = lines[i];
					const spMatches = [];
					const spRe = /:([a-z0-9_/-]+):/gi;
					let sm;
					while ((sm = spRe.exec(ln)) !== null) {
						const tok = cleanSprite(sm[1]);
						if (tok) spMatches.push(tok);
					}
					if (spMatches.length > 0) {
						for (let s = 0; s < spMatches.length; s++) ordered.push({ name: spMatches[s], isSv: hasSelfVoteTag(ln) });
						continue;
					}
					const entries = splitVoteEntries(ln);
					for (let e = 0; e < entries.length; e++) {
						if (entries[e].name) ordered.push(entries[e]);
					}
				}
				return ordered;
			}
			function escapeFormulaCell(val) {
				const s = String(val === undefined || val === null ? '' : val);
				const trimmed = s.trim();
				if (/^[=+\-@]/.test(trimmed)) {
					return '="' + s.replace(/"/g, '""') + '"';
				}
				return s;
			}
			function escTsv(v) {
				return escapeFormulaCell(v).replace(/\t/g, ' ').replace(/\r?\n/g, ' ');
			}
			function getWeights() {
				const raw = String(wInp.value || '').trim();
				if (!raw) return [1];
				const nums = raw.split(/[\s,]+/).map(function (x) { return parseFloat(x); }).filter(function (n) { return !isNaN(n); });
				return nums.length ? nums : [1];
			}
			function slotWeight(weights, idx) {
				if (weights.length === 1) return weights[0];
				return weights[idx] !== undefined ? weights[idx] : 0;
			}
			function editDist(a, b) {
				if (a === b) return 0;
				const al = a.length, bl = b.length;
				if (Math.abs(al - bl) > 1) return 2;
				const dp = new Array(bl + 1);
				for (let j = 0; j <= bl; j++) dp[j] = j;
				for (let i = 1; i <= al; i++) {
					let prev = dp[0];
					dp[0] = i;
					for (let j = 1; j <= bl; j++) {
						const tmp = dp[j];
						dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1]);
						prev = tmp;
					}
				}
				return dp[bl];
			}
			const NOISE_KEYS = ['submission', '24', '48', '72', 'submissions', 'vote', 'votes', 'myvote', 'myvotes', 'myfinalvote', 'finalvote', 'herearemyvotes', 'hereitgoes', 'heresmyvotes', 'adjustment', 'adjustement', 'adjustments', 'adjustements', 'noadjustmentneeded', 'noadjustment', 'none', 'na', 'abstain'];
			function isNoise(raw) {
				const plain = String(raw || '').replace(/:[a-z0-9_\s/-]+:/gi, '').trim();
				if (/^(?:\d+\s*)?(?:hours?|hrs?|days?|minutes?|mins?)\s+(?:left\s+)?to\s+vote\.?$/i.test(plain)) return true;
				if (/^(?:12|24|48|72)\s*(?:h|hr|hrs|hour|hours)?(?:\s+warning)?$/i.test(plain)) return true;
				const k = stripQuotes(raw).toLowerCase().replace(/[^a-z0-9]/g, '');
				if (!k) return true;
				for (let i = 0; i < NOISE_KEYS.length; i++) {
					const nk = NOISE_KEYS[i];
					if (k === nk) return true;
					if (k.length >= 6 && nk.length >= 6 && editDist(k, nk) <= 1) return true;
				}
				return false;
			}
			function baseKey(s, isMon) {
				let x = stripQuotes(s).toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').replace(/\s+/g, ' ').trim();
				if (isMon) {
					const toks = x.split(/[\s-]+/).filter(function (t) { return t && t !== 'mega'; });
					toks.sort();
					return toks.join('');
				}
				return x.replace(/[^a-z0-9]/g, '');
			}
			function makeResolver(isMon) {
				const entries = [];
				return function (raw) {
					const disp = cleanVoteToken(raw);
					if (!disp || isNoise(disp)) return '';
					const k = baseKey(disp, isMon);
					if (!k) return disp;
					for (let i = 0; i < entries.length; i++) {
						if (entries[i].key === k) return entries[i].label;
					}
					if (k.length >= 5) {
						for (let i = 0; i < entries.length; i++) {
							const ek = entries[i].key;
							if (ek.length >= 5 && editDist(k, ek) <= 1) return entries[i].label;
						}
					}
					entries.push({ key: k, label: disp });
					return disp;
				};
			}
			function normNameKey(name) {
				return String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
			}
			function stemNameKey(name) {
				return normNameKey(name).replace(/\d+$/, '');
			}
			function findSimilarNames(names) {
				const list = Array.from(new Set((names || []).map(function (n) { return String(n || '').trim(); }).filter(Boolean)));
				const similar = new Set();
				if (list.length > 120) return similar;
				const meta = list.map(function (n) { return { n: n, k: normNameKey(n), s: stemNameKey(n) }; });
				for (let i = 0; i < meta.length; i++) {
					const a = meta[i];
					if (a.k.length < 3) continue;
					for (let j = i + 1; j < meta.length; j++) {
						const b = meta[j];
						if (b.k.length < 3 || a.k === b.k) continue;
						if (Math.abs(a.k.length - b.k.length) > 2) continue;
						const prefixMatch = (a.k.length >= 4 && b.k.startsWith(a.k)) || (b.k.length >= 4 && a.k.startsWith(b.k));
						const stemMatch = (a.s.length >= 3 && b.s.length >= 3 && (a.s === b.s || a.s.startsWith(b.s) || b.s.startsWith(a.s)));
						const closeEdit = Math.min(a.k.length, b.k.length) >= 4 && editDist(a.k, b.k) <= 1;
						if (prefixMatch || stemMatch || closeEdit) {
							similar.add(a.n);
							similar.add(b.n);
						}
					}
				}
				return similar;
			}
			function formatBoldName(name, simSet) {
				return simSet && simSet.has(name) ? ('[B]' + name + '[/B]') : name;
			}
			function getSlateEntities() {
				return String(monsInp.value || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean).map(function (label) {
					return { label: label, key: baseKey(label, true) };
				}).filter(function (item) { return !!item.key; });
			}
			function parsePostVoteLines(bodyEl) {
				const text = extractTextWithSprites(bodyEl);
				if (!text) return [];
				if (isRandomTandem()) {
					const tandemEntries = extractRandomTandemPicks(text);
					if (!tandemEntries.length) return [];
					return [{ catRaw: 'General', entries: tandemEntries, isFlat: true, tandemOrdered: true }];
				}
				const lines = text.split('\n').map(function (l) { return l.trim(); }).filter(function (l) { return l && !isNoise(l.replace(/:+$/, '')); });
				if (!lines.length) return [];
				const spriteCatLines = lines.filter(function (l) { return !!parseSpriteCategoryLine(l); });
				const validColonLines = lines.filter(function (l) {
					if (parseSpriteCategoryLine(l)) return false;
					const plain = l.replace(/:[a-z0-9_\s/-]+:/gi, ' ').trim();
					const ci = plain.indexOf(':');
					if (ci <= 0 || ci > 60) return false;
					const left = plain.slice(0, ci).trim();
					const right = plain.slice(ci + 1).trim();
					return right.length > 0 && !isNoise(left) && !isNoise(right);
				});
				const uncolonedMonLines = lines.filter(function (l) { return !!parseUncolonedMonLine(l); });
				const parsed = [];
				if (spriteCatLines.length > 0) {
					for (let l = 0; l < spriteCatLines.length; l++) {
						const spLine = parseSpriteCategoryLine(spriteCatLines[l]);
						if (!spLine) continue;
						const entries = splitVoteEntries(spLine.rest);
						if (entries.length) parsed.push({ catRaw: spLine.catRaw, entries: entries, isFlat: false });
					}
				} else if (validColonLines.length > 0) {
					for (let l = 0; l < validColonLines.length; l++) {
						const line = validColonLines[l];
						const ci = line.indexOf(':');
						const catRaw = line.slice(0, ci).trim();
						const entries = splitVoteEntries(line.slice(ci + 1));
						if (catRaw && entries.length) parsed.push({ catRaw: catRaw, entries: entries, isFlat: false });
					}
				} else if (uncolonedMonLines.length > 0) {
					for (let l = 0; l < uncolonedMonLines.length; l++) {
						const mLine = parseUncolonedMonLine(uncolonedMonLines[l]);
						if (!mLine) continue;
						const entries = splitVoteEntries(mLine.rest);
						if (entries.length) parsed.push({ catRaw: mLine.catRaw, entries: entries, isFlat: false });
					}
				} else {
					for (let l = 0; l < lines.length; l++) {
						const cleanLine = lines[l].replace(/^[a-z0-9\s'-]{1,40}:\s*/i, function (m) { return isNoise(m.replace(/:+$/, '')) ? '' : m; });
						const entries = splitVoteEntries(cleanLine);
						if (entries.length) parsed.push({ catRaw: 'General', entries: entries, isFlat: true, singleLine: (lines.length === 1 && entries.length > 1) });
					}
				}
				return parsed;
			}
			function extractRowsFromDocs(docs, wanted) {
				const normalMode = isNormalSlate();
				const tandemMode = isRandomTandem();
				const slateEntities = normalMode ? getSlateEntities() : [];
				const entityLookup = new Map();
				slateEntities.forEach(function (e) { entityLookup.set(e.key, e.label); });
				const seen = new Set();
				const rawRows = [];
				const postRowsMap = new Map();
				const resolveMon = makeResolver(true);
				const resolveUser = makeResolver(false);
				for (let d = 0; d < docs.length; d++) {
					const doc = docs[d];
					const arts = doc.querySelectorAll('article.message.js-post,article.js-post,article[id^="js-post-"]');
					for (let i = 0; i < arts.length; i++) {
						const a = arts[i];
						let num = '';
						const links = a.querySelectorAll('.message-attribution-opposite a,.message-attribution a');
						for (let j = 0; j < links.length; j++) {
							const m = (links[j].textContent || '').trim().match(/^#(\d+)$/);
							if (m) {
								num = m[1];
								break;
							}
						}
						const anc = a.querySelector('span.u-anchorTarget[id^="post-"]');
						const pid = anc ? (anc.id.match(/^post-(\d+)$/) || [])[1] : ((a.id.match(/(\d+)$/) || [])[1] || '');
						const id = num || pid;
						const dedupe = pid ? ('id:' + pid) : (num + '_' + (a.querySelector('.message-name')?.textContent || '').trim());
						if (seen.has(dedupe)) continue;
						seen.add(dedupe);
						if (wanted && wanted.size > 0) {
							const ok = (num && wanted.has(num.toLowerCase())) || (pid && wanted.has(pid.toLowerCase()));
							if (!ok) continue;
						}
						const voter = resolveUser(((a.querySelector('.message-name [itemprop="name"]') || a.querySelector('.message-name a'))?.textContent || '').trim() || 'Voter');
						const bodyEl = a.querySelector('.message-content .message-body .bbWrapper') || a.querySelector('.message-content .bbWrapper');
						if (!bodyEl) continue;
						const parsedLines = parsePostVoteLines(bodyEl);
						if (!parsedLines.length) continue;
						let matched = false;
						const rowsForPost = [];
						if (normalMode) {
							const hasStructured = parsedLines.some(function (item) { return !item.isFlat; });
							function matchNormalCat(rawCat) {
								const resolved = resolveMon(rawCat);
								if (!resolved) return '';
								if (!entityLookup.size) return resolved;
								const ck = baseKey(resolved, true);
								if (entityLookup.has(ck)) return entityLookup.get(ck);
								for (const pair of entityLookup.entries()) {
									if (ck.length >= 5 && pair[0].length >= 5 && editDist(ck, pair[0]) <= 1) return pair[1];
								}
								return '';
							}
							if (hasStructured) {
								for (let l = 0; l < parsedLines.length; l++) {
									const item = parsedLines[l];
									if (item.isFlat) continue;
									const cat = matchNormalCat(item.catRaw);
									if (!cat) continue;
									const picks = item.entries.map(function (e) { return resolveMon(e.name); }).filter(Boolean);
									if (!picks.length) continue;
									const svFlags = item.entries.map(function (e) { return !!e.isSv; });
									rowsForPost.push({ num: num, id: id, voter: voter, cat: cat, picks: picks, pickWeights: null, svFlags: svFlags });
									matched = true;
								}
							}
						}
						if (!matched && (!normalMode || !entityLookup.size)) {
							for (let l = 0; l < parsedLines.length; l++) {
								const item = parsedLines[l];
								const picks = item.entries.map(function (e) { return resolveMon(e.name); }).filter(Boolean);
								if (!picks.length) continue;
								const svFlags = item.entries.map(function (e) { return !!e.isSv; });
								rowsForPost.push({ num: num, id: id, voter: voter, cat: 'General', picks: picks, pickWeights: null, svFlags: svFlags, singleLine: !!item.singleLine, tandemOrdered: !!(tandemMode || item.tandemOrdered) });
								matched = true;
							}
						}
						if (matched) {
							for (let r = 0; r < rowsForPost.length; r++) rawRows.push(rowsForPost[r]);
							if (id) {
								const keyId = String(id).toLowerCase();
								if (!postRowsMap.has(keyId)) postRowsMap.set(keyId, rowsForPost);
							}
						}
					}
				}
				return { rawRows: rawRows, postRowsMap: postRowsMap };
			}
			function fetchNeighborDocs(extraTokens, cb) {
				const canonEl = document.querySelector('link[rel="canonical"]');
				const canon = ((canonEl ? canonEl.getAttribute('href') : location.href) || location.href).split('#')[0].replace(/\/page-\d+\/?$/i, '').replace(/\/+$/, '');
				const curMatch = location.pathname.match(/\/page-(\d+)\/?$/i);
				const curPage = curMatch ? parseInt(curMatch[1], 10) : 1;
				const pageSet = new Set();
				const pages = [];
				function addPage(p) {
					if (Number.isInteger(p) && p >= 1 && !pageSet.has(p)) {
						pageSet.add(p);
						pages.push(p);
					}
				}
				if (curPage > 1) addPage(curPage - 1);
				addPage(curPage);
				addPage(curPage + 1);
				(extraTokens || []).forEach(function (t) {
					const n = parseInt(t, 10);
					if (Number.isInteger(n) && n >= 1) addPage(Math.ceil(n / 25));
				});
				pages.sort(function (a, b) { return a - b; });
				setStatus('Scanning page(s): ' + pages.join(', ') + '...');
				const docs = [];
				let idx = 0;
				function next() {
					if (idx >= pages.length) {
						cb(docs, pages);
						return;
					}
					const p = pages[idx++];
					if (p === curPage) {
						docs.push(document);
						next();
						return;
					}
					const url = p === 1 ? (canon + '/') : (canon + '/page-' + p);
					fetch(url, { credentials: 'include' }).then(function (r) {
						if (!r.ok) throw new Error('HTTP ' + r.status);
						return r.text();
					}).then(function (h) {
						const parsed = new DOMParser().parseFromString(h, 'text/html');
						if (parsed.querySelector('article.message.js-post,article.js-post,article[id^="js-post-"]')) docs.push(parsed);
						setTimeout(next, 150);
					}).catch(function () {
						setTimeout(next, 120);
					});
				}
				next();
			}
			function loadMatchingVotePosts() {
				const normalMode = isNormalSlate();
				const slateEntities = normalMode ? getSlateEntities() : [];
				const wantedKeys = new Set(slateEntities.map(function (e) { return e.key; }));
				fetchNeighborDocs([], function (docs, pages) {
					const found = [];
					const seen = new Set();
					const snapshotRows = new Map();
					for (let d = 0; d < docs.length; d++) {
						const extracted = extractRowsFromDocs([docs[d]], null);
						extracted.postRowsMap.forEach(function (rows, k) {
							if (seen.has(k)) return;
							if (normalMode) {
								if (wantedKeys.size > 0) {
									const hasEntity = rows.some(function (r) {
										const ck = baseKey(r.cat, true);
										if (wantedKeys.has(ck)) return true;
										for (const wk of wantedKeys) {
											if (wk.length >= 5 && ck.length >= 5 && editDist(wk, ck) <= 1) return true;
										}
										return false;
									});
									if (!hasEntity) return;
								} else {
									const hasNonGeneral = rows.some(function (r) { return r.cat !== 'General'; });
									if (!hasNonGeneral) return;
								}
							}
							seen.add(k);
							found.push(rows[0].id || k);
							snapshotRows.set(k, rows);
						});
					}
					loadedSnapshot = snapshotRows;
					selected.clear();
					found.forEach(function (id) {
						selected.add(String(id).toLowerCase());
					});
					paintArticles();
					savePosts();
					const onPage = found.filter(function (id) { return postArticles.has(String(id).toLowerCase()); }).length;
					setStatus(found.length ? ('Loaded ' + found.length + ' post(s) (' + onPage + ' highlighted here). Select/deselect posts in box and click Count & Copy.') : ('No matching vote posts found on page(s) ' + pages.join(', ') + '.'));
				});
			}
			document.getElementById('smg-vt-load').onclick = loadMatchingVotePosts;
			monsInp.addEventListener('keydown', function (e) {
				if (e.key === 'Enter') {
					e.preventDefault();
					loadMatchingVotePosts();
				}
			});
			function copyText(txt, msg) {
				const ta = document.createElement('textarea');
				ta.value = txt;
				ta.style.position = 'fixed';
				ta.style.left = '-9999px';
				document.body.appendChild(ta);
				ta.select();
				let ok = false;
				try { ok = document.execCommand('copy'); } catch (e) {}
				ta.remove();
				if (ok) {
					setStatus(msg);
					return;
				}
				if (navigator.clipboard && navigator.clipboard.writeText) {
					navigator.clipboard.writeText(txt).then(function () { setStatus(msg); }, function () { setStatus(msg + ' (Copy from box below)'); });
				} else {
					setStatus(msg + ' (Copy from box below)');
				}
			}
			function copyRichTsv(tsvStr, simSet, msg) {
				const rows = tsvStr.split('\n');
				let html = '<table>';
				for (let r = 0; r < rows.length; r++) {
					const cols = rows[r].split('\t');
					const isHdr = cols[0] === 'Category' || cols[0] === 'Post #' || cols[0] === 'Weights';
					html += '<tr>';
					for (let c = 0; c < cols.length; c++) {
						const rawCell = String(cols[c] || '');
						const isSimCell = simSet && simSet.size > 0 && Array.from(simSet).some(function (n) { return rawCell === '[B]' + n + '[/B]'; });
						const cleanCell = escapeFormulaCell(rawCell.replace(/^\[B\]|\[\/B\]$/g, ''));
						const val = cleanCell.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
						const cellBody = isSimCell ? ('<b>' + val + '</b>') : val;
						html += isHdr ? ('<th><b>' + cellBody + '</b></th>') : ('<td>' + cellBody + '</td>');
					}
					html += '</tr>';
				}
				html += '</table>';
				if (navigator.clipboard && window.ClipboardItem) {
					const item = new ClipboardItem({ 'text/plain': new Blob([tsvStr], { type: 'text/plain' }), 'text/html': new Blob([html], { type: 'text/html' }) });
					navigator.clipboard.write([item]).then(function () { setStatus(msg); }, function () { copyText(tsvStr, msg); });
					return;
				}
				copyText(tsvStr, msg);
			}
			function buildVoterMatrixRowsForSubset(subsetRows, simSet, includeCatLabel) {
				const voters = [];
				const voterIdxMap = new Map();
				const candOrder = [];
				const candMap = new Map();
				for (let r = 0; r < subsetRows.length; r++) {
					const item = subsetRows[r];
					const voterName = String(item.cells[1] || 'Voter').trim() || 'Voter';
					if (!voterIdxMap.has(voterName)) {
						voterIdxMap.set(voterName, voters.length);
						voters.push(voterName);
					}
					const vIdx = voterIdxMap.get(voterName);
					for (let s = 0; s < item.picks.length; s++) {
						const cand = String(item.picks[s] || '').trim();
						if (!cand) continue;
						const w = item.pickWeights ? item.pickWeights[s] : slotWeight(getWeights(), s);
						if (!candMap.has(cand)) {
							const arr = new Array(voters.length).fill('');
							candMap.set(cand, { pts: 0, votes: 0, byVoter: arr });
							candOrder.push(cand);
						}
						const cRec = candMap.get(cand);
						while (cRec.byVoter.length < voters.length) cRec.byVoter.push('');
						const prevW = cRec.byVoter[vIdx];
						cRec.byVoter[vIdx] = (prevW === '' ? w : (Number(prevW) + w));
						cRec.pts += w;
						cRec.votes += 1;
					}
				}
				candMap.forEach(function (cRec) {
					while (cRec.byVoter.length < voters.length) cRec.byVoter.push('');
				});
				const sortedCands = candOrder.slice().sort(function (a, b) {
					const da = candMap.get(a);
					const db = candMap.get(b);
					if (db.pts !== da.pts) return db.pts - da.pts;
					return db.votes - da.votes;
				});
				const lines = [];
				const firstCell = includeCatLabel ? (String(subsetRows[0]?.cells[2] || '').trim()) : '';
				lines.push([firstCell].concat(voters).map(escTsv).join('\t'));
				for (let i = 0; i < sortedCands.length; i++) {
					const cand = sortedCands[i];
					const d = candMap.get(cand);
					const dispName = formatBoldName(cand, simSet);
					lines.push([dispName].concat(d.byVoter, d.pts).map(escTsv).join('\t'));
				}
				return lines.join('\n');
			}
			function buildTandemVoterMatrixTsv(rows, simSet) {
				return buildVoterMatrixRowsForSubset(rows, simSet, false);
			}
			function buildNormalVoterMatrixTsv(rows, simSet) {
				const byCat = new Map();
				for (let r = 0; r < rows.length; r++) {
					const item = rows[r];
					const cat = String(item.cells[2] || 'General').trim() || 'General';
					if (!byCat.has(cat)) byCat.set(cat, []);
					byCat.get(cat).push(item);
				}
				const subMatrices = [];
				byCat.forEach(function (catRows) {
					subMatrices.push(buildVoterMatrixRowsForSubset(catRows, simSet, true));
				});
				return subMatrices.join('\n\n');
			}
			function buildRowsFromPostList(rawRows) {
				const weights = getWeights();
				const tandemMode = isRandomTandem();
				const built = [];
				let maxPicks = Math.max(3, weights.length);
				const countedPosts = new Set();
				for (let i = 0; i < rawRows.length; i++) {
					const r = rawRows[i];
					const picks = r.picks || [];
					if (!picks.length) continue;
					let lineItems = [];
					let lineWeights = [];
					if (tandemMode || r.tandemOrdered) {
						for (let k = 0; k < picks.length; k++) {
							lineItems.push(picks[k]);
							lineWeights.push(slotWeight(weights, k));
						}
					} else if (r.singleLine && picks.length > 1) {
						for (let k = 0; k < picks.length; k++) {
							lineItems.push(picks[k]);
							lineWeights.push(slotWeight(weights, k));
						}
					} else if (r.pickWeights) {
						lineItems = picks.slice();
						lineWeights = r.pickWeights.slice();
					} else {
						const lw = slotWeight(weights, 0);
						for (let k = 0; k < picks.length; k++) {
							lineItems.push(picks[k]);
							lineWeights.push(lw);
						}
					}
					if (lineItems.length > maxPicks) maxPicks = lineItems.length;
					built.push({ cells: [r.num, r.voter, r.cat || 'General'].concat(lineItems), picks: lineItems, pickWeights: lineWeights, svFlags: r.svFlags || [] });
					if (r.id) countedPosts.add(r.id);
					else if (r.num) countedPosts.add(r.num);
				}
				return { rows: built, maxPicks: maxPicks, postCount: countedPosts.size };
			}
			function renderTally(rawRows, asTsv) {
				const weights = getWeights();
				const built = buildRowsFromPostList(rawRows);
				const rows = built.rows;
				const maxPicks = built.maxPicks;
				const postCount = built.postCount;
				if (!rows.length) {
					setStatus('No vote lines found in selected posts.');
					return;
				}
				const allCandidateNames = [];
				const catMap = new Map();
				for (let r = 0; r < rows.length; r++) {
					const item = rows[r];
					const row = item.cells;
					const cat = row[2] || 'General';
					if (!catMap.has(cat)) catMap.set(cat, new Map());
					const uMap = catMap.get(cat);
					for (let s = 0; s < item.picks.length; s++) {
						const u = item.picks[s];
						if (!u) continue;
						allCandidateNames.push(u);
						const w = item.pickWeights ? item.pickWeights[s] : slotWeight(weights, s);
						if (!uMap.has(u)) uMap.set(u, { pts: 0, votes: 0, wList: [] });
						const rec = uMap.get(u);
						rec.pts += w;
						rec.votes += 1;
						rec.wList.push(w);
					}
				}
				const simSet = findSimilarNames(allCandidateNames);
				const bbBlocks = [];
				const tsvBlocks = [];
				const topHeader = ['Category', 'Rank', 'Candidate', 'Weighted Points', 'Total Votes', 'Points Breakdown'].map(escTsv).join('\t');
				catMap.forEach(function (uMap, cat) {
					const sorted = Array.from(uMap.entries()).sort(function (a, b) {
						if (b[1].pts !== a[1].pts) return b[1].pts - a[1].pts;
						return b[1].votes - a[1].votes;
					});
					const bLines = ['[B]' + cat + '[/B]'];
					const tLines = [];
					sorted.forEach(function (pair, idx) {
						const u = pair[0];
						const d = pair[1];
						const ptsStr = '[' + d.wList.slice().sort(function (a, b) { return b - a; }).join(' + ') + ']';
						const dispName = formatBoldName(u, simSet);
						bLines.push((idx + 1) + '. ' + dispName + ' - ' + d.pts + ' pts (' + d.votes + ' votes) ' + ptsStr);
						tLines.push([cat, '#' + (idx + 1), dispName, d.pts, d.votes, ptsStr].map(escTsv).join('\t'));
					});
					bbBlocks.push(bLines.join('\n'));
					tsvBlocks.push(tLines.join('\n'));
				});
				const summary = bbBlocks.join('\n\n').trim();
				const outBox = document.getElementById('smg-vt-out');
				outBox.style.display = 'block';
				outBox.textContent = summary;
				if (asTsv) {
					const catFirst = new Map();
					rows.forEach(function (item, idx) {
						const k = String(item.cells[2] || '').toLowerCase().trim();
						if (!catFirst.has(k)) catFirst.set(k, idx);
					});
					const sortedVotes = rows.slice().sort(function (a, b) {
						const ka = String(a.cells[2] || '').toLowerCase().trim();
						const kb = String(b.cells[2] || '').toLowerCase().trim();
						if (ka === kb) return 0;
						return (catFirst.get(ka) || 0) - (catFirst.get(kb) || 0);
					});
					const voteHeaders = [];
					const weightRow = [];
					for (let s = 0; s < maxPicks; s++) {
						voteHeaders.push('Vote ' + (s + 1));
						weightRow.push(String(slotWeight(weights, s)));
					}
					const rawVotesBlock = [['Post #', 'Voter', 'Category'].concat(voteHeaders, ['Self Vote Points']).map(escTsv).join('\t'), ['Weights', '', ''].concat(weightRow, ['Self Vote']).map(escTsv).join('\t')];
					for (let r = 0; r < sortedVotes.length; r++) {
						const item = sortedVotes[r];
						const vr = item.cells.slice(0, 3);
						for (let s = 0; s < maxPicks; s++) {
							const pk = item.picks[s] || '';
							vr.push(pk ? formatBoldName(pk, simSet) : '');
						}
						let svPts = 0;
						for (let s = 0; s < item.picks.length; s++) {
							if (item.svFlags && item.svFlags[s]) {
								svPts += (item.pickWeights ? item.pickWeights[s] : slotWeight(weights, s));
							}
						}
						vr.push(svPts);
						rawVotesBlock.push(vr.map(escTsv).join('\t'));
					}
					const sections = [];
					if (isRandomTandem()) {
						sections.push(buildTandemVoterMatrixTsv(rows, simSet));
						sections.push(topHeader + '\n' + tsvBlocks.join('\n\n'));
						sections.push(rawVotesBlock.join('\n'));
					} else if (isNormalSlate()) {
						sections.push(topHeader + '\n' + tsvBlocks.join('\n\n'));
						sections.push(buildNormalVoterMatrixTsv(rows, simSet));
						sections.push(rawVotesBlock.join('\n'));
					} else {
						sections.push(topHeader + '\n' + tsvBlocks.join('\n\n'));
						sections.push(rawVotesBlock.join('\n'));
					}
					copyRichTsv(sections.join('\n\n\n'), simSet, 'Copied TSV' + (isRandomTandem() ? ' (Random Tandem matrix on top + 2 blank rows between sections)' : (isNormalSlate() ? ' (Normal Slate matrix between summary & breakdown + 2 blank rows)' : ' (top headers + 1 break between categories + [B] similar names)')) + '.');
				} else {
					copyText(summary, 'Tallied & copied ' + catMap.size + ' categories from ' + postCount + ' post(s).');
				}
			}
			function runTally(asTsv) {
				const raw = (postsInp.value || '').trim();
				const tokens = raw.split(/[\s,]+/).map(function (s) {
					return s.replace(/^#/, '').trim().toLowerCase();
				}).filter(Boolean);
				if (loadedSnapshot) {
					const collected = [];
					for (let i = 0; i < tokens.length; i++) {
						const tok = tokens[i];
						if (loadedSnapshot.has(tok)) {
							const rows = loadedSnapshot.get(tok);
							for (let r = 0; r < rows.length; r++) collected.push(rows[r]);
						} else {
							const domMatch = extractRowsFromDocs([document], new Set([tok]));
							if (domMatch.postRowsMap.has(tok)) {
								const rows = domMatch.postRowsMap.get(tok);
								loadedSnapshot.set(tok, rows);
								for (let r = 0; r < rows.length; r++) collected.push(rows[r]);
							}
						}
					}
					renderTally(collected, asTsv);
					return;
				}
				if (tokens.length === 0) {
					const curRes = extractRowsFromDocs([document], null);
					renderTally(curRes.rawRows, asTsv);
					return;
				}
				const wanted = new Set(tokens);
				const neededPages = [];
				const pageSet = new Set();
				for (let i = 0; i < tokens.length; i++) {
					const n = parseInt(tokens[i], 10);
					if (Number.isInteger(n) && n >= 1) {
						const pg = Math.ceil(n / 25);
						if (!pageSet.has(pg)) {
							pageSet.add(pg);
							neededPages.push(pg);
						}
					}
				}
				const canonEl = document.querySelector('link[rel="canonical"]');
				const canon = ((canonEl ? canonEl.getAttribute('href') : location.href) || location.href).split('#')[0].replace(/\/page-\d+\/?$/i, '').replace(/\/+$/, '');
				const curMatch = location.pathname.match(/\/page-(\d+)\/?$/i);
				const curPage = curMatch ? parseInt(curMatch[1], 10) : 1;
				if (!neededPages.length) {
					const domRes = extractRowsFromDocs([document], wanted);
					renderTally(domRes.rawRows, asTsv);
					return;
				}
				setStatus('Fetching page(s): ' + neededPages.join(', ') + '...');
				const docs = [];
				let idx = 0;
				function fetchNext() {
					if (idx >= neededPages.length) {
						const res = extractRowsFromDocs(docs, wanted);
						renderTally(res.rawRows, asTsv);
						return;
					}
					const p = neededPages[idx++];
					if (p === curPage) {
						docs.push(document);
						fetchNext();
						return;
					}
					const pageUrl = p === 1 ? (canon + '/') : (canon + '/page-' + p);
					fetch(pageUrl, { credentials: 'include' }).then(function (res) {
						if (!res.ok) throw new Error('HTTP ' + res.status);
						return res.text();
					}).then(function (h) {
						docs.push(new DOMParser().parseFromString(h, 'text/html'));
						setTimeout(fetchNext, 150);
					}).catch(function (err) {
						setStatus('Page ' + p + ' error: ' + err.message);
						setTimeout(fetchNext, 120);
					});
				}
				fetchNext();
			}
			document.getElementById('smg-vt-go').onclick = function () { runTally(false); };
			document.getElementById('smg-vt-tsv').onclick = function () { runTally(true); };
			postsInp.addEventListener('keydown', function (e) {
				if (e.key === 'Enter') runTally(false);
			});

			if (typeof window._thmSyncToggle === 'function') window._thmSyncToggle();
		}

		window.__smgVtOpen = openVoteCounter;
		window.__smgVtClose = closeVoteCounter;
		window.__smgVtToggle = function () {
			if (document.getElementById(ID)) {
				closeVoteCounter();
			} else {
				openVoteCounter();
			}
		};
		if (getVtOpenState()) setTimeout(openVoteCounter, 0);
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
		initRandomTandemNativeTooltip();
		initIdeaVisualiser();

		initModsDex();
		initSlateCompiler();
		initVoteCounter();
		let customMods = (await idbGet('custom_mods_v1')) || [];
		let dh2Mods = await fetchDh2ModList(false);

		if (!window._thmCheckedSet) {
			window._thmCheckedSet = new Set();
		}
		const checkedSet = window._thmCheckedSet;
		let activeView = 'home'; // 'home' | 'client' | 'smogon' | 'tools'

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
			const backSprMap = new Map();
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
				const modBackSpr = resolved.backSpr;
				const modIco = resolved.ico || (modSpr ? modSpr.replace(/\/front$/i, '/icons') : null);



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
					if (modBackSpr) backSprMap.set(id, `${modBackSpr}/${id}.png`);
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

								if (!el.classList?.contains('rt-native') && (el.id === 'tooltipwrapper' || (el.closest && el.closest('#tooltipwrapper')))) {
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
						const useBack = isBackSpriteUrl(el.src);
						const u = useBack ? (backSprMap.get(id) || sprMap.get(id)) : sprMap.get(id);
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
						const useBack = isBackSpriteUrl(bg);
						const u = useBack ? (backSprMap.get(id) || sprMap.get(id)) : sprMap.get(id);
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
					const useBack = f === false || (typeof f === 'string' && /back/i.test(f));
					const u = useBack ? (backSprMap.get(id) || sprMap.get(id)) : sprMap.get(id);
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

		const syncIdeaVisualiserToggleBtn = () => {
			const btn = document.getElementById('thmToggleIdeaVisBtn');
			if (!btn) return;
			const isOn = typeof window.__thmIdeaVisGet === 'function' ? window.__thmIdeaVisGet() : true;
			btn.innerHTML = `<span>Idea Visualiser</span><span style="padding:1px 7px;border-radius:3px;font-size:0.75rem;background:${isOn ? '#253d2b' : '#382022'};color:${isOn ? '#9cf0b2' : '#ff9e9e'};border:1px solid ${isOn ? '#6fcf8b' : '#753f44'};">${isOn ? 'ON' : 'OFF'}</span>`;
		};

		const syncMainToggleState = () => {
			const pill = document.getElementById('thmHeaderPetMods');
			const box = document.getElementById('thmOverlayBox');
			const dex = document.getElementById('smg-dm-box');
			const sc = document.getElementById('smg-sc-box');
			const vt = document.getElementById('smg-vt-box');
			const isOn = (box && box.style.display !== 'none') || !!dex || !!sc || !!vt;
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

				window._thmSyncToggle = () => {
			syncMainToggleState();
			mountMobileToggle();
		};


		const applyOverlayView = view => {
			activeView = view;
			const homeEl = document.getElementById('thmHomeView');
			const clientEl = document.getElementById('thmClientView');
			const smogonEl = document.getElementById('thmSmogonView');
			const toolsEl = document.getElementById('thmToolsView');
			const codingEl = document.getElementById('thmCodingView');
			const pmToolsEl = document.getElementById('thmPmToolsView');
			const backBtn = document.getElementById('thmBackHomeBtn');
			const titleEl = document.getElementById('thmOverlayTitle');
			if (homeEl) homeEl.style.display = view === 'home' ? 'grid' : 'none';
			if (clientEl) clientEl.style.display = view === 'client' ? 'block' : 'none';
			if (smogonEl) smogonEl.style.display = view === 'smogon' ? 'grid' : 'none';
			if (toolsEl) toolsEl.style.display = view === 'tools' ? 'grid' : 'none';
			if (codingEl) codingEl.style.display = view === 'coding' ? 'grid' : 'none';
			if (pmToolsEl) pmToolsEl.style.display = view === 'pmtools' ? 'grid' : 'none';
			if (backBtn) backBtn.style.display = (view === 'client' || view === 'smogon' || view === 'tools' || view === 'coding' || view === 'pmtools') ? 'inline-block' : 'none';
			if (titleEl) {
				if (view === 'client') titleEl.textContent = 'Custom Client Support';
				else if (view === 'smogon') titleEl.textContent = 'Smogon Section';
				else if (view === 'tools') titleEl.textContent = 'Showdown Tools';
				else if (view === 'coding') titleEl.textContent = 'Coding Tools';
				else if (view === 'pmtools') titleEl.textContent = 'Pet Mods Tools';
				else titleEl.textContent = 'Pet Mods Central';
			}

			if (view === 'client') {
				renderCheckboxes();
			} else if (view === 'tools') {
				syncIdeaVisualiserToggleBtn();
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
						<button id="thmOpenSmogonBtn" type="button" style="width:100%;background:#23332a;color:#9ff2b5;border:1px solid #4e7d62;border-radius:4px;padding:8px 10px;cursor:pointer;font-family:monospace;font-size:0.85rem;font-weight:bold;text-align:left;">Smogon Section</button>
												<button id="thmOpenToolsBtn" type="button" style="width:100%;background:#2a2638;color:#d6c2ff;border:1px solid #63538c;border-radius:4px;padding:8px 10px;cursor:pointer;font-family:monospace;font-size:0.85rem;font-weight:bold;text-align:left;">Showdown Tools</button>
						<button id="thmOpenCodingBtn" type="button" style="width:100%;background:#1e3236;color:#9ee8f0;border:1px solid #3f7c85;border-radius:4px;padding:8px 10px;cursor:pointer;font-family:monospace;font-size:0.85rem;font-weight:bold;text-align:left;">Coding Tools</button>
						<button id="thmOpenPmToolsBtn" type="button" style="width:100%;background:#35291e;color:#ffd09e;border:1px solid #8c643b;border-radius:4px;padding:8px 10px;cursor:pointer;font-family:monospace;font-size:0.85rem;font-weight:bold;text-align:left;">Pet Mods Tools</button>
					</div>
					<div id="thmCodingView" style="display:none;gap:8px;">
						${CODING_TOOL_LINKS.map(item => renderToolLinkBtn(item, '#1e3236', '#3f7c85', '#9ee8f0')).join('')}
					</div>
					<div id="thmPmToolsView" style="display:none;gap:8px;">
						${PET_MODS_TOOL_LINKS.map(item => renderToolLinkBtn(item, '#35291e', '#8c643b', '#ffd09e')).join('')}
					</div>
					<div id="thmToolsView" style="display:none;gap:8px;">

						<button id="thmToggleIdeaVisBtn" type="button" style="width:100%;display:flex;justify-content:space-between;align-items:center;background:#222834;color:#e6e8ec;border:1px solid #525b6b;border-radius:4px;padding:8px 10px;cursor:pointer;font-family:monospace;font-size:0.85rem;font-weight:bold;text-align:left;"></button>
					</div>
					<div id="thmSmogonView" style="display:none;gap:8px;">
						<button id="thmOpenSlateCompilerBtn" type="button" style="width:100%;background:#1f3b2c;color:#9ff2b5;border:1px solid #6fcf8b;border-radius:4px;padding:8px 10px;cursor:pointer;font-family:monospace;font-size:0.85rem;font-weight:bold;text-align:left;">Slate Subs Compiler</button>
						<button id="thmOpenVotesCalcBtn" type="button" style="width:100%;background:#223247;color:#a9d1ff;border:1px solid #5c85bd;border-radius:4px;padding:8px 10px;cursor:pointer;font-family:monospace;font-size:0.85rem;font-weight:bold;text-align:left;">Votes Calculator</button>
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
				document.getElementById('thmOpenSmogonBtn').onclick = () => {
					applyOverlayView('smogon');
				};
								document.getElementById('thmOpenToolsBtn').onclick = () => {
					applyOverlayView('tools');
				};
				document.getElementById('thmOpenCodingBtn').onclick = () => {
					applyOverlayView('coding');
				};
				document.getElementById('thmOpenPmToolsBtn').onclick = () => {
					applyOverlayView('pmtools');
				};

				document.getElementById('thmToggleIdeaVisBtn').onclick = () => {
					if (typeof window.__thmIdeaVisToggle === 'function') {
						window.__thmIdeaVisToggle();
					}
					syncIdeaVisualiserToggleBtn();
				};
				document.getElementById('thmOpenSlateCompilerBtn').onclick = () => {
					box.style.display = 'none';
					if (typeof window.__smgScOpen === 'function') {
						window.__smgScOpen();
					} else if (typeof window.__smgScToggle === 'function' && !document.getElementById('smg-sc-box')) {
						window.__smgScToggle();
					}
					syncMainToggleState();
				};
				document.getElementById('thmOpenVotesCalcBtn').onclick = () => {
					box.style.display = 'none';
					if (typeof window.__smgVtOpen === 'function') {
						window.__smgVtOpen();
					} else if (typeof window.__smgVtToggle === 'function' && !document.getElementById('smg-vt-box')) {
						window.__smgVtToggle();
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
			const sc = document.getElementById('smg-sc-box');
			const vt = document.getElementById('smg-vt-box');
			if (dex || sc || vt) {
				if (dex && typeof window.__smgDmToggle === 'function') window.__smgDmToggle();
				if (sc && typeof window.__smgScClose === 'function') window.__smgScClose();
				if (vt && typeof window.__smgVtClose === 'function') window.__smgVtClose();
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

			const posKey = 'thm_toggle_btn_pos_v1';
			let savedPos = null;
			try {
				savedPos = JSON.parse(localStorage.getItem(posKey) || 'null');
			} catch (_) {}

			const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
			const homeEl = [...document.querySelectorAll('.header .button, .tabbar .button, .header a, .tabbar a, button, a')].find(el => {
				const txt = String(el.textContent || '').trim().toLowerCase();
				const href = String(el.getAttribute && el.getAttribute('href') || '').toLowerCase();
				return txt === 'home' || href === '/' || href === '#home';
			});
			const homeRect = homeEl && homeEl.getBoundingClientRect ? homeEl.getBoundingClientRect() : null;
			const defLeft = homeRect && homeRect.width ? Math.round(homeRect.right + 14) : 230;
			const defTop = homeRect && homeRect.height ? Math.round(homeRect.top + (homeRect.height - 22) / 2) : 6;
			const hasPos = savedPos && typeof savedPos.left === 'number' && typeof savedPos.top === 'number';

			const btn = document.createElement('button');
			btn.id = 'thmHeaderPetMods';
			btn.type = 'button';
			btn.className = 'thm-header-petmods';
			btn.title = 'Drag to move • Click to toggle Pet Mods (Alt+M)';
			btn.style.cssText =
				'position:fixed;' +
				`left:${clamp(hasPos ? savedPos.left : defLeft, 4, window.innerWidth - 96)}px;` +
				`top:${clamp(hasPos ? savedPos.top : defTop, 4, window.innerHeight - 30)}px;` +
				'z-index:999998;display:inline-flex;align-items:center;gap:5px;padding:3px 7px;' +
				'background:rgba(32,36,44,0.78);color:#e6e8ec;border:1px solid rgba(110,120,138,0.45);' +
				'border-radius:999px;font-family:Verdana,Helvetica,Arial,sans-serif;font-size:10px;font-weight:600;' +
				'cursor:grab;user-select:none;backdrop-filter:blur(3px);opacity:0.78;line-height:1.2;' +
				'box-shadow:0 2px 8px rgba(0,0,0,0.3);transition:opacity 0.15s ease,background 0.15s ease;';
			btn.innerHTML = '<span class="thmSwTrack" style="display:inline-flex;align-items:center;width:22px;height:11px;border-radius:11px;background:#4a505c;padding:1px;transition:background 0.15s ease;"><span class="thmSwThumb" style="display:block;width:9px;height:9px;border-radius:50%;background:#d0d5dd;transform:translateX(0px);transition:transform 0.15s ease,background 0.15s ease;"></span></span><span>Pet Mods</span>';

			btn.addEventListener('mouseenter', () => { btn.style.opacity = '1'; });
			btn.addEventListener('mouseleave', () => { btn.style.opacity = '0.78'; });

			let dragging = false;
			let moved = false;
			let startX = 0;
			let startY = 0;
			let dx = 0;
			let dy = 0;

			btn.addEventListener('mousedown', e => {
				if (e.button !== 0) return;
				dragging = true;
				moved = false;
				const r = btn.getBoundingClientRect();
				startX = e.clientX;
				startY = e.clientY;
				dx = e.clientX - r.left;
				dy = e.clientY - r.top;
				btn.style.cursor = 'grabbing';
				btn.style.right = 'auto';
				btn.style.left = r.left + 'px';
				btn.style.top = r.top + 'px';
				e.preventDefault();
			});

			document.addEventListener('mousemove', e => {
				if (!dragging) return;
				if (Math.abs(e.clientX - startX) > 3 || Math.abs(e.clientY - startY) > 3) {
					moved = true;
				}
				const maxX = Math.max(4, window.innerWidth - btn.offsetWidth - 4);
				const maxY = Math.max(4, window.innerHeight - btn.offsetHeight - 4);
				btn.style.left = clamp(e.clientX - dx, 4, maxX) + 'px';
				btn.style.top = clamp(e.clientY - dy, 4, maxY) + 'px';
			});

			document.addEventListener('mouseup', () => {
				if (!dragging) return;
				dragging = false;
				btn.style.cursor = 'grab';
				if (moved) {
					const r = btn.getBoundingClientRect();
					try {
						localStorage.setItem(posKey, JSON.stringify({
							left: Math.round(r.left),
							top: Math.round(r.top),
						}));
					} catch (_) {}
				}
			});

			btn.onclick = e => {
				e.preventDefault();
				e.stopPropagation();
				if (moved) {
					moved = false;
					return;
				}
				toggleOverlayWithoutRefresh();
			};

			document.body.appendChild(btn);
			syncMainToggleState();
		};


		const mountMobileToggle = () => {
			const isMobile = window.matchMedia('(max-width: 768px)').matches || ('ontouchstart' in window);
			let mob = document.getElementById('thmMobilePetModsBtn');
			if (!isMobile) {
				if (mob) mob.remove();
				return;
			}
			if (!mob) {
				mob = document.createElement('button');
				mob.id = 'thmMobilePetModsBtn';
				mob.type = 'button';
				mob.textContent = 'PM';
				mob.title = 'Toggle Pet Mods';
				mob.style.cssText = 'position:fixed;bottom:14px;left:14px;z-index:2147483647;width:44px;height:44px;border-radius:999px;background:#2d323b;color:#ffcc66;border:1px solid #7cb342;font-family:monospace;font-size:12px;font-weight:bold;box-shadow:0 4px 14px rgba(0,0,0,0.55);cursor:pointer;touch-action:manipulation;';
				mob.onclick = e => {
					e.preventDefault();
					e.stopPropagation();
					toggleOverlayWithoutRefresh();
				};
				document.body.appendChild(mob);
			}
			const box = document.getElementById('thmOverlayBox');
			const active = (box && box.style.display !== 'none') || !!document.getElementById('smg-dm-box') || !!document.getElementById('smg-sc-box') || !!document.getElementById('smg-vt-box');
			mob.style.background = active ? '#3b4a2e' : '#2d323b';
			mob.style.color = active ? '#e8ffcf' : '#ffcc66';
		};

		window._thmOpenMenu = () => ensureOverlay({ keepChecks: true, view: 'home' });
		window._thmToggleMenu = toggleOverlayWithoutRefresh;

		mountNextToHome();
		mountMobileToggle();
		window.addEventListener('resize', mountMobileToggle);
		const hdrObs = new MutationObserver(() => {
			mountNextToHome();
			mountMobileToggle();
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

