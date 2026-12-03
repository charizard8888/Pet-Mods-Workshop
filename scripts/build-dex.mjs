/*import fs from 'node:fs/promises';
import path from 'node:path';

const GH_API_MODS = 'https://api.github.com/repos/scoopapa/DH2/contents/data/mods';
const RAW_BRANCHES = [
  'https://raw.githubusercontent.com/scoopapa/DH2/main/data/mods/',
  'https://raw.githubusercontent.com/scoopapa/DH2/master/data/mods/'
];
const SD_MOVES_JSON = 'https://play.pokemonshowdown.com/data/moves.json';
const OUT_FILE = path.resolve('dist/dex.min.json');
const CONCURRENCY = 6;

function normKey(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function extractBraceBlock(text, openIdx) {
  let depth = 1, i = openIdx + 1, inStr = '', escCh = false;
  while (i < text.length && depth > 0) {
    const ch = text[i];
    if (escCh) { escCh = false; i++; continue; }
    if (ch === '\\') { escCh = true; i++; continue; }
    if (inStr) {
      if (ch === inStr) inStr = '';
    } else {
      if (ch === "'" || ch === '"' || ch === '`') inStr = ch;
      else if (ch === '{') depth++;
      else if (ch === '}') depth--;
    }
    i++;
  }
  return depth === 0 ? { block: text.slice(openIdx, i), end: i } : null;
}

function splitTopEntries(tsText) {
  const clean = String(tsText || '')
    .replace(/^\s*export\s+(?:const|let|var)\s+\w+(?::[^=]+)?=\s*/m, '')
    .replace(/;\s*$/, '')
    .trim();
  const entries = new Map();
  const braceStart = clean.indexOf('{');
  const scope = braceStart >= 0 ? clean.slice(braceStart + 1) : clean;
  const keyRe = /(?:^|[,\n{])\s*["']?([a-z0-9_-]+)["']?\s*:\s*\{/gi;
  let m;
  while ((m = keyRe.exec(scope)) !== null) {
    const k = normKey(m[1]);
    const openPos = m.index + m[0].length - 1;
    const ex = extractBraceBlock(scope, openPos);
    if (ex && k) {
      entries.set(k, ex.block);
      keyRe.lastIndex = ex.end;
    }
  }
  return entries;
}

function extractStrField(block, field) {
  const re = new RegExp('(?:^|[,\n])\\s*' + field + '\\s*:\\s*(?:(["\'])([\\s\\S]*?)\\1|([^,}\n]+))', 'i');
  const m = block.match(re);
  if (!m) return '';
  return (m[2] !== undefined ? m[2] : (m[3] || '')).trim();
}

function extractNumField(block, field) {
  const v = extractStrField(block, field);
  if (!v) return null;
  if (/^true$/i.test(v)) return true;
  if (/^false$/i.test(v)) return false;
  const n = parseFloat(v);
  return Number.isNaN(n) ? v : n;
}

function extractStats(block) {
  const m = block.match(/baseStats\s*:\s*\{([^}]+)\}/i);
  if (!m) return null;
  const s = {};
  for (const k of ['hp', 'atk', 'def', 'spa', 'spd', 'spe']) {
    const fm = m[1].match(new RegExp('\\b' + k + '\\s*:\\s*(\\d+)', 'i'));
    if (fm) s[k] = parseInt(fm[1], 10);
  }
  return Object.keys(s).length === 6 ? s : null;
}

function extractTypes(block) {
  const m = block.match(/types\s*:\s*\[([^\]]+)\]/i);
  if (!m) return [];
  return m[1].split(',').map(x => x.replace(/['"\s]/g, '').trim()).filter(Boolean);
}

function extractAbilitiesList(block) {
  const m = block.match(/abilities\s*:\s*\{([^}]+)\}/i);
  if (!m) return [];
  const list = [];
  const re = /["']?(?:0|1|H|S)["']?\s*:\s*["']([^"']+)["']/gi;
  let fm;
  while ((fm = re.exec(m[1])) !== null) {
    const ab = fm[1].trim();
    if (ab && !list.includes(ab)) list.push(ab);
  }
  return list;
}

function compactDesc(block, maxLen = 125) {
  const raw = extractStrField(block, 'shortDesc') || extractStrField(block, 'desc') || '';
  const clean = raw.replace(/\s+/g, ' ').trim();
  return clean.length > maxLen ? `${clean.slice(0, maxLen - 3)}...` : clean;
}

function extractMoveSlugsFromObjectLiteral(objText) {
  const slugs = [];
  const seen = new Set();
  const re = /["']?([a-z0-9_]+)["']?\s*:/gi;
  let m;
  while ((m = re.exec(String(objText || ''))) !== null) {
    const mk = normKey(m[1]);
    if (mk && mk !== 'learnset' && !seen.has(mk)) {
      seen.add(mk);
      slugs.push(mk);
    }
  }
  return slugs;
}

function extractMoveSlugsFromArrayLiteral(arrText) {
  const slugs = [];
  const seen = new Set();
  const re = /["'`]([a-z0-9_ -]+)["'`]/gi;
  let m;
  while ((m = re.exec(String(arrText || ''))) !== null) {
    const mk = normKey(m[1]);
    if (mk && !seen.has(mk)) {
      seen.add(mk);
      slugs.push(mk);
    }
  }
  return slugs;
}

/**
 * Extracts learnset additions and removals from a mod's scripts.ts file.
 * Supports common Showdown mod patterns:
 * - addLearnset(this, 'mon', 'move') / removeLearnset(this, 'mon', 'move')
 * - this.modData('learnsets', 'mon').learnset.move = ...
 * - delete this.modData('learnsets', 'mon').learnset.move
 * - learnsets.mon.learnset = { ... } / delete learnsets.mon.learnset.move
 */
function parseScriptsLearnsetChanges(scriptsText) {
  const src = String(scriptsText || '');
  const addedMap = new Map();
  const removedMap = new Map();

  function addMove(monRaw, moveRaw) {
    const monKey = normKey(monRaw);
    const moveKey = normKey(moveRaw);
    if (!monKey || !moveKey) return;
    if (!addedMap.has(monKey)) addedMap.set(monKey, new Set());
    addedMap.get(monKey).add(moveKey);
    if (removedMap.has(monKey)) removedMap.get(monKey).delete(moveKey);
  }

  function removeMove(monRaw, moveRaw) {
    const monKey = normKey(monRaw);
    const moveKey = normKey(moveRaw);
    if (!monKey || !moveKey) return;
    if (!removedMap.has(monKey)) removedMap.set(monKey, new Set());
    removedMap.get(monKey).add(moveKey);
    if (addedMap.has(monKey)) addedMap.get(monKey).delete(moveKey);
  }

  if (!src.trim()) {
    return { addedMap, removedMap, overrides: {} };
  }

  // 1. Helper calls: addLearnset(..., 'mon', 'move') / removeLearnset(..., 'mon', 'move')
  const addCallRe = /\baddLearnset\s*\(\s*[^,)]+,\s*["'`]([^"'`]+)["'`]\s*,\s*["'`]([^"'`]+)["'`]/gi;
  let m;
  while ((m = addCallRe.exec(src)) !== null) {
    addMove(m[1], m[2]);
  }

  const remCallRe = /\b(?:removeLearnset|deleteLearnset)\s*\(\s*[^,)]+,\s*["'`]([^"'`]+)["'`]\s*,\s*["'`]([^"'`]+)["'`]/gi;
  while ((m = remCallRe.exec(src)) !== null) {
    removeMove(m[1], m[2]);
  }

  // 2. Direct property assignment on a learnset: ...learnsets['mon'].learnset['move'] = ...
  const propAssignRe = /(?:learnsets|this\.modData\s*\(\s*['"]learnsets['"]\s*,\s*)["'`]?([a-z0-9_-]+)["'`]?\)?\s*\.learnset(?:\.|\[["'`]?)([a-z0-9_-]+)["'`]?\]?\s*=\s*([^;\n]+)/gi;
  while ((m = propAssignRe.exec(src)) !== null) {
    const monKey = m[1];
    const moveKey = m[2];
    const rhs = String(m[3] || '').trim();
    if (/^(?:undefined|null|false)$/i.test(rhs)) {
      removeMove(monKey, moveKey);
    } else {
      addMove(monKey, moveKey);
    }
  }

  // 3. Explicit delete on a learnset move: delete ...learnsets['mon'].learnset['move']
  const propDeleteRe = /\bdelete\s+(?:learnsets|this\.modData\s*\(\s*['"]learnsets['"]\s*,\s*)["'`]?([a-z0-9_-]+)["'`]?\)?\s*\.learnset(?:\.|\[["'`]?)([a-z0-9_-]+)["'`]?\]?/gi;
  while ((m = propDeleteRe.exec(src)) !== null) {
    removeMove(m[1], m[2]);
  }

  // 4. Object literal assignment to .learnset: ...learnsets['mon'].learnset = { move1: [...], move2: [...] }
  const objAssignRe = /(?:learnsets|this\.modData\s*\(\s*['"]learnsets['"]\s*,\s*)["'`]?([a-z0-9_-]+)["'`]?\)?\s*\.learnset\s*=\s*\{/gi;
  while ((m = objAssignRe.exec(src)) !== null) {
    const monKey = m[1];
    const openPos = m.index + m[0].length - 1;
    const ex = extractBraceBlock(src, openPos);
    if (ex) {
      for (const mv of extractMoveSlugsFromObjectLiteral(ex.block)) {
        addMove(monKey, mv);
      }
    }
  }

  // 5. Array literal assignment to .learnset: ...learnsets['mon'].learnset = ['move1', 'move2']
  const arrAssignRe = /(?:learnsets|this\.modData\s*\(\s*['"]learnsets['"]\s*,\s*)["'`]?([a-z0-9_-]+)["'`]?\)?\s*\.learnset\s*=\s*\[([^\]]+)\]/gi;
  while ((m = arrAssignRe.exec(src)) !== null) {
    const monKey = m[1];
    for (const mv of extractMoveSlugsFromArrayLiteral(m[2])) {
      addMove(monKey, mv);
    }
  }

  const overrides = {};
  const allMons = new Set([...addedMap.keys(), ...removedMap.keys()]);
  for (const monKey of allMons) {
    const added = Array.from(addedMap.get(monKey) || []);
    const removed = Array.from(removedMap.get(monKey) || []);
    if (added.length || removed.length) {
      overrides[monKey] = { added, removed };
    }
  }

  return { addedMap, removedMap, overrides };
}

async function fetchTextSafe(url) {
  try {
    const headers = { 'User-Agent': 'pet-mods-dex-builder' };
    if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    const res = await fetch(url, { headers });
    if (!res.ok) return '';
    return await res.text();
  } catch {
    return '';
  }
}

async function fetchFirstAvailableText(urls) {
  for (const u of urls) {
    const txt = await fetchTextSafe(u);
    if (txt && txt.trim().length > 3) return txt;
  }
  return '';
}

function buildSpriteUrls(modName, slug) {
  const clean = normKey(slug);
  if (!clean) return [];
  const mSeg = encodeURIComponent(modName);
  return [
    `https://raw.githubusercontent.com/scoopapa/DH2/main/data/mods/${mSeg}/sprites/front/${clean}.png`,
    `https://raw.githubusercontent.com/scoopapa/DH2/master/data/mods/${mSeg}/sprites/front/${clean}.png`,
    `https://raw.githubusercontent.com/scoopapa/DH2/main/data/mods/deltamon/sprites/front/${clean}.png`,
    `https://play.pokemonshowdown.com/sprites/dex/${clean}.png`
  ];
}

async function getModFolders() {
  const apiTxt = await fetchTextSafe(GH_API_MODS);
  if (apiTxt) {
    const parsed = JSON.parse(apiTxt);
    if (Array.isArray(parsed)) {
      const dirs = parsed
        .filter(item => item && item.type === 'dir' && item.name)
        .map(item => String(item.name).trim());
      if (dirs.length) return dirs;
    }
  }
  return ['deltamon'];
}

async function getShowdownMoves() {
  const catMap = {};
  const nameMap = {};
  const validCats = new Set(['physical', 'special', 'status']);
  const txt = await fetchTextSafe(SD_MOVES_JSON);
  if (txt) {
    const json = JSON.parse(txt);
    for (const [k, entry] of Object.entries(json || {})) {
      const nk = normKey(k);
      if (!nk || !entry) continue;
      const cat = String(entry.category || '').toLowerCase();
      if (validCats.has(cat)) catMap[nk] = cat;
      if (entry.name) nameMap[nk] = String(entry.name).trim();
    }
  }
  return { catMap, nameMap };
}

async function compileMod(modName) {
  const baseUrls = RAW_BRANCHES.map(b => `${b}${encodeURIComponent(modName)}/`);
  const [dexTxt, lsTxt, mvTxt, itTxt, abTxt, scriptsTxt] = await Promise.all([
    fetchFirstAvailableText(baseUrls.map(u => `${u}pokedex.ts`)),
    fetchFirstAvailableText(baseUrls.map(u => `${u}learnsets.ts`)),
    fetchFirstAvailableText(baseUrls.map(u => `${u}moves.ts`)),
    fetchFirstAvailableText(baseUrls.map(u => `${u}items.ts`)),
    fetchFirstAvailableText(baseUrls.map(u => `${u}abilities.ts`)),
    fetchFirstAvailableText(baseUrls.map(u => `${u}scripts.ts`))
  ]);

  const mons = {};
  const spritesFront = {};
  for (const [k, blk] of splitTopEntries(dexTxt).entries()) {
    const obj = { n: extractStrField(blk, 'name') || k };
    const types = extractTypes(blk);
    const stats = extractStats(blk);
    const abils = extractAbilitiesList(blk);
    const desc = compactDesc(blk, 120);
    const baseSpecies = extractStrField(blk, 'baseSpecies');
    const prevo = extractStrField(blk, 'prevo');
    if (types.length) obj.t = types;
    if (stats) obj.s = stats;
    if (abils.length) obj.a = abils;
    if (desc) obj.d = desc;
    if (baseSpecies) obj.bs = baseSpecies;
    if (prevo) obj.pv = prevo;
    mons[k] = obj;
    spritesFront[k] = buildSpriteUrls(modName, k);
  }

  const learnsets = {};
  for (const [k, blk] of splitTopEntries(lsTxt).entries()) {
    const lsMatch = blk.match(/learnset\s*:\s*\{([\s\S]*?)\}/i);
    const src = lsMatch ? lsMatch[1] : blk;
    const list = [];
    const seen = new Set();
    const mRe = /["']?([a-z0-9_]+)["']?\s*:/gi;
    let mm;
    while ((mm = mRe.exec(src)) !== null) {
      const mk = normKey(mm[1]);
      if (mk && mk !== 'learnset' && !seen.has(mk)) {
        seen.add(mk);
        list.push(mk);
      }
    }
    if (list.length) learnsets[k] = list;
  }

  // Apply scripts.ts movepool additions & removals
  const { addedMap, removedMap, overrides: learnsetOverrides } = parseScriptsLearnsetChanges(scriptsTxt);
  for (const [monKey, addedMoves] of addedMap.entries()) {
    const cur = new Set(learnsets[monKey] || []);
    for (const mv of addedMoves) cur.add(mv);
    if (cur.size) learnsets[monKey] = Array.from(cur);
  }
  for (const [monKey, removedMoves] of removedMap.entries()) {
    if (!learnsets[monKey]) continue;
    learnsets[monKey] = learnsets[monKey].filter(mv => !removedMoves.has(mv));
  }

  const dmMoves = {};
  for (const [k, blk] of splitTopEntries(mvTxt).entries()) {
    const obj = { n: extractStrField(blk, 'name') || k };
    const t = extractStrField(blk, 'type');
    const c = extractStrField(blk, 'category').toLowerCase();
    const bp = extractNumField(blk, 'basePower');
    const acc = extractNumField(blk, 'accuracy');
    const pp = extractNumField(blk, 'pp');
    const d = compactDesc(blk, 120);
    if (t) obj.t = t;
    if (c) obj.c = c;
    if (bp !== null) obj.bp = bp;
    if (acc !== null) obj.acc = acc;
    if (pp !== null) obj.pp = pp;
    if (d) obj.d = d;
    dmMoves[k] = obj;
  }

  const items = {};
  for (const [k, blk] of splitTopEntries(itTxt).entries()) {
    const obj = { n: extractStrField(blk, 'name') || k };
    const d = compactDesc(blk, 120);
    if (d) obj.d = d;
    items[k] = obj;
  }

  const abilities = {};
  for (const [k, blk] of splitTopEntries(abTxt).entries()) {
    const obj = { n: extractStrField(blk, 'name') || k };
    const d = compactDesc(blk, 130);
    if (d) obj.d = d;
    abilities[k] = obj;
  }

  return {
    modName,
    modFolderSpriteDir: `https://raw.githubusercontent.com/scoopapa/DH2/main/data/mods/${encodeURIComponent(modName)}/sprites/front/`,
    mons,
    spritesFront,
    learnsets,
    learnsetOverrides,
    dmMoves,
    items,
    abilities
  };
}

async function runPool(items, limit, fn) {
  let idx = 0;
  const results = new Array(items.length);
  async function worker() {
    while (idx < items.length) {
      const i = idx++;
      results[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

async function main() {
  const modNames = await getModFolders();
  const sdMoves = await getShowdownMoves();
  const mods = {};

  await runPool(modNames, CONCURRENCY, async (modName) => {
    mods[modName] = await compileMod(modName);
  });

  const payload = {
    generatedAt: new Date().toISOString(),
    sourceRepo: 'scoopapa/DH2',
    modNames,
    sdMoves,
    mods
  };

  await fs.mkdir(path.dirname(OUT_FILE), { recursive: true });
  await fs.writeFile(OUT_FILE, JSON.stringify(payload));
  console.log(`Wrote ${OUT_FILE} with ${modNames.length} mods.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
