"use strict";

// 백층검로 — 외부 라이브러리 없이 동작하는 Canvas 액션 RPG

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const lerp = (a, b, t) => a + (b - a) * t;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const rand = (min, max) => min + Math.random() * (max - min);
const pick = (items) => items[Math.floor(Math.random() * items.length)];
const format = (value) => Math.round(value).toLocaleString("ko-KR");
const angleDelta = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

const SAVE_KEY = "hundred-floor-iron-tomb-v1";
const SETTINGS_KEY = "hundred-floor-settings-v1";
const SCHEMA_VERSION = 1;

const BOSS_NAMES = [
  "거대 뿔 멧돼지", "늪의 히드라", "용암 골렘", "서리 와이번", "망령 기사단장",
  "폭풍의 가고일", "타락한 정령왕", "쌍도끼 오우거 왕", "심연의 마도사", "거대검의 지배자"
];
const BOSS_HP = [4500, 7600, 13000, 21700, 36300, 60400, 100000, 165100, 271400, 585500];
const BOSS_ATK = [50, 74, 108, 159, 233, 342, 502, 737, 1078, 1734];
const BOSS_DEF = [24, 43, 64, 86, 109, 133, 158, 185, 213, 248];
const ROLE_NAMES = ["근접형", "원거리형", "방어형", "돌진형", "지원형", "암살형", "비행형", "소환형"];
const ROLE_HP = [1, .75, 1.8, .85, .7, .65, .72, 1.2];
const ROLE_ATK = [1, 1.2, .8, 1.5, .6, 1.8, 1.15, .8];
const ROLE_DEF = [1, .7, 2, .8, .7, .6, .7, 1];
const REGION_NAMES = ["초록빛 평원", "독안개 늪", "불타는 광산", "얼어붙은 협곡", "망자의 성",
  "천공의 유적", "마계의 숲", "붉은 황무지", "심연의 균열", "검은 왕의 성채"];
const REGION_COLORS = [
  ["#78b84a", "#18251b"], ["#59406f", "#101b16"], ["#f26a2e", "#24110c"], ["#aee7f2", "#132334"],
  ["#59406f", "#17131d"], ["#75cbe8", "#192532"], ["#713d72", "#10251f"], ["#a44732", "#281510"],
  ["#5750b8", "#100d1b"], ["#8e1e2d", "#111217"]
];
const STAT_KEYS = ["hp", "attack", "defense", "crit", "attackSpeed", "moveSpeed", "resist"];
const STAT_LABELS = {
  hp: "최대 체력", attack: "공격력", defense: "방어력", crit: "치명타 확률",
  attackSpeed: "공격 속도", moveSpeed: "이동 속도", resist: "상태 저항"
};
const STAT_EFFECTS = { hp: 30, attack: 4, defense: 3, crit: .005, attackSpeed: .005, moveSpeed: .0025, resist: .005 };
const REBIRTH_EFFECTS = { hp: 15, attack: 2, defense: 1.5, crit: .0025, attackSpeed: .0025, moveSpeed: .00125, resist: .0025 };
const MAGE_CAPS = { hp: 80, attack: 100, defense: 60, crit: 40, attackSpeed: 40, moveSpeed: 20, resist: 40 };
const SWORD_CAPS = { hp: Infinity, attack: Infinity, defense: Infinity, crit: Infinity, attackSpeed: 40, moveSpeed: 20, resist: 40 };
const REBIRTH_CAPS = { hp: Infinity, attack: Infinity, defense: Infinity, crit: Infinity, attackSpeed: 120, moveSpeed: 80, resist: 160 };

const canvas = $("#game-canvas");
const ctx = canvas.getContext("2d", { alpha: false });
const images = {
  players: new Image(), monsters: new Image(), bosses: new Image(), iron: new Image()
};
images.players.src = "assets/concepts/players.png";
images.monsters.src = "assets/concepts/monsters.png";
images.bosses.src = "assets/concepts/bosses.png";
images.iron.src = "assets/concepts/iron-tomb.png";

let slots = loadSlots();
let settings = Object.assign({ sound: true, shake: true, numbers: true, lowQuality: false }, loadJSON(SETTINGS_KEY, {}));
let selectedSlot = 0;
let activeSlot = null;
let selectedStage = 1;
let combat = null;
let raf = 0;
let previousTime = 0;
let audioContext = null;
const keys = new Set();
const mouse = { down: false };

function emptyInvestments() {
  return Object.fromEntries(STAT_KEYS.map((key) => [key, 0]));
}

function createSlot(index, classId) {
  return {
    schemaVersion: SCHEMA_VERSION,
    slotId: index,
    classId,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    playTimeSeconds: 0,
    level: 1,
    experience: 0,
    statPoints: 0,
    stats: emptyInvestments(),
    highestStage: 1,
    currentStage: 1,
    rebirthCount: 0,
    rebirthPoints: 0,
    rebirthStats: emptyInvestments(),
    tutorialSeen: false,
    ironTomb: {
      unlocked: false,
      attempts: 0,
      bestSurvival: 0,
      bestDamage: 0,
      bestDodges: 0,
      lowestPercent: 100
    }
  };
}

function loadJSON(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value ?? fallback;
  } catch {
    return fallback;
  }
}

function loadSlots() {
  const loaded = loadJSON(SAVE_KEY, [null, null, null]);
  if (!Array.isArray(loaded)) return [null, null, null];
  return [0, 1, 2].map((i) => loaded[i] ? migrateSlot(loaded[i], i) : null);
}

function migrateSlot(slot, index) {
  const fresh = createSlot(index, slot.classId || "swordsman");
  const merged = Object.assign(fresh, slot);
  merged.stats = Object.assign(emptyInvestments(), slot.stats || {});
  merged.rebirthStats = Object.assign(emptyInvestments(), slot.rebirthStats || {});
  merged.ironTomb = Object.assign(fresh.ironTomb, slot.ironTomb || {});
  return merged;
}

function saveSlots() {
  if (activeSlot) activeSlot.updatedAt = Date.now();
  localStorage.setItem(SAVE_KEY, JSON.stringify(slots));
}

function saveSettings() {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

function showScreen(id) {
  $$(".screen").forEach((screen) => screen.classList.toggle("active", screen.id === id));
}

function openDialog(id) {
  const dialog = document.getElementById(id);
  if (!dialog.open) dialog.showModal();
}

function closeDialog(id) {
  const dialog = document.getElementById(id);
  if (dialog.open) dialog.close();
}

function playTone(frequency = 220, duration = .06, type = "sine", volume = .035) {
  if (!settings.sound) return;
  try {
    audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, audioContext.currentTime);
    gain.gain.setValueAtTime(volume, audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(.0001, audioContext.currentTime + duration);
    oscillator.connect(gain).connect(audioContext.destination);
    oscillator.start();
    oscillator.stop(audioContext.currentTime + duration);
  } catch {}
}

function renderSlots() {
  const host = $("#slot-list");
  host.innerHTML = "";
  slots.forEach((slot, index) => {
    const card = document.createElement("article");
    card.className = `slot glass ${slot ? "" : "empty"}`;
    if (!slot) {
      card.innerHTML = `
        <div class="slot-icon"></div>
        <div><p class="eyebrow">SLOT ${index + 1}</p><h3>새 게임</h3><p>비어 있는 저장 슬롯</p></div>
        <button class="primary slot-open" data-slot="${index}">시작</button>`;
    } else {
      const className = slot.classId === "swordsman" ? "검사" : "마법사";
      card.innerHTML = `
        <div class="slot-icon ${slot.classId}"></div>
        <div><p class="eyebrow">SLOT ${index + 1} · ${className}</p><h3>Lv.${slot.level} · STAGE ${slot.highestStage}</h3>
        <p>${slot.classId === "swordsman" ? `환생 ${slot.rebirthCount}회 · ` : ""}플레이 ${formatTime(slot.playTimeSeconds)}</p></div>
        <div class="slot-actions"><button class="primary slot-open" data-slot="${index}">계속</button>
        <button class="ghost delete-slot" data-slot="${index}">삭제</button></div>`;
    }
    host.appendChild(card);
  });
  $$(".slot-open").forEach((button) => button.onclick = () => chooseSlot(Number(button.dataset.slot)));
  $$(".delete-slot").forEach((button) => button.onclick = () => deleteSlot(Number(button.dataset.slot)));
}

function chooseSlot(index) {
  selectedSlot = index;
  if (!slots[index]) {
    showScreen("class-screen");
    return;
  }
  activeSlot = slots[index];
  selectedStage = clamp(activeSlot.currentStage || activeSlot.highestStage, 1, activeSlot.highestStage);
  enterHub();
}

function deleteSlot(index) {
  if (!confirm(`슬롯 ${index + 1}을 삭제할까요?\n이 작업은 되돌릴 수 없습니다.`)) return;
  slots[index] = null;
  saveSlots();
  renderSlots();
}

function chooseClass(classId) {
  activeSlot = createSlot(selectedSlot, classId);
  slots[selectedSlot] = activeSlot;
  saveSlots();
  selectedStage = 1;
  enterHub();
  setTimeout(() => openDialog("how-dialog"), 250);
}

function formatTime(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function getPlayerStats(transformed = false) {
  const isSword = activeSlot.classId === "swordsman";
  const base = isSword
    ? { maxHp: 500, attack: 50, defense: 30, crit: .05, attackSpeed: 1, moveSpeed: 6, resist: 0, maxMana: 0, manaRegen: 0 }
    : { maxHp: 450, attack: 70, defense: 20, crit: .05, attackSpeed: .9, moveSpeed: 6, resist: 0, maxMana: 200, manaRegen: 10 };
  const s = activeSlot.stats;
  const r = activeSlot.rebirthStats;
  base.maxHp += s.hp * 30 + r.hp * 15;
  base.attack += s.attack * 4 + r.attack * 2;
  base.defense += s.defense * 3 + r.defense * 1.5;
  base.crit = Math.min(1, base.crit + s.crit * .005 + r.crit * .0025);
  const asBonus = Math.min(.5, s.attackSpeed * .005 + r.attackSpeed * .0025);
  const moveBonus = Math.min(.15, s.moveSpeed * .0025 + r.moveSpeed * .00125);
  base.resist = Math.min(.6, s.resist * .005 + r.resist * .0025);
  base.attackSpeed *= 1 + asBonus;
  base.moveSpeed *= 1 + moveBonus;
  if (transformed) {
    base.maxHp *= 1.5;
    base.defense *= 1.3;
    base.attackSpeed *= 1.2;
    base.moveSpeed *= 1.2;
  }
  return base;
}

function xpNeeded(level) {
  return level * 100;
}

function addExperience(amount) {
  activeSlot.experience += amount;
  let levels = 0;
  while (activeSlot.experience >= xpNeeded(activeSlot.level)) {
    activeSlot.experience -= xpNeeded(activeSlot.level);
    activeSlot.level++;
    activeSlot.statPoints++;
    levels++;
  }
  if (levels) showCombatMessage(`LEVEL UP · ${activeSlot.level}`);
}

function enterHub() {
  if (!activeSlot) return;
  combat = null;
  cancelAnimationFrame(raf);
  document.exitPointerLock?.();
  showScreen("hub-screen");
  selectedStage = clamp(selectedStage, 1, activeSlot.highestStage);
  renderHub();
}

function renderHub() {
  const stats = getPlayerStats(false);
  const isSword = activeSlot.classId === "swordsman";
  $("#hub-portrait").className = `portrait mini ${isSword ? "swordsman" : "mage"}`;
  $("#hub-class").textContent = isSword ? "SWORDSMAN" : "MAGE";
  $("#hub-level").textContent = `${isSword ? "검사" : "마법사"} · Lv.${activeSlot.level}`;
  $("#hub-xp").textContent = `경험치 ${format(activeSlot.experience)} / ${format(xpNeeded(activeSlot.level))}`;
  $("#hub-xp-bar").style.width = `${activeSlot.experience / xpNeeded(activeSlot.level) * 100}%`;
  $("#hub-stats").innerHTML = `
    <div><dt>최대 체력</dt><dd>${format(stats.maxHp)}</dd></div>
    <div><dt>공격력</dt><dd>${format(stats.attack)}</dd></div>
    <div><dt>방어력</dt><dd>${format(stats.defense)}</dd></div>
    <div><dt>치명타</dt><dd>${Math.round(stats.crit * 1000) / 10}%</dd></div>
    <div><dt>스탯 포인트</dt><dd>${activeSlot.statPoints}</dd></div>`;
  $("#hub-records").innerHTML = `
    <div><dt>최고 스테이지</dt><dd>${activeSlot.highestStage}</dd></div>
    <div><dt>보스 격파</dt><dd>${Math.floor((activeSlot.highestStage - 1) / 10)} / 10</dd></div>
    ${isSword ? `<div><dt>환생 횟수</dt><dd>${activeSlot.rebirthCount}</dd></div>` : ""}
    <div><dt>묵철거신 도전</dt><dd>${activeSlot.ironTomb.attempts}</dd></div>`;
  $("#stage-slider").max = activeSlot.highestStage;
  $("#stage-slider").value = selectedStage;
  $("#iron-tomb-button").classList.toggle("hidden", !activeSlot.ironTomb.unlocked);
  renderStageSelection();
}

function renderStageSelection() {
  $("#stage-number").textContent = selectedStage;
  const boss = selectedStage % 10 === 0;
  const region = Math.min(9, Math.floor((selectedStage - 1) / 10));
  const count = boss ? 1 : stageMonsterCount(selectedStage);
  $("#stage-info").innerHTML = `<b>${REGION_NAMES[region]}</b><br>${boss ? `${BOSS_NAMES[selectedStage / 10 - 1]} · 보스전` : `일반 몬스터 ${count}마리 · 무작위 공격`}`;
}

function stageMonsterCount(stage) {
  return 10 + ((stage * 7 + 3) % 21);
}

function renderCharacter() {
  const stats = getPlayerStats(false);
  const caps = activeSlot.classId === "mage" ? MAGE_CAPS : SWORD_CAPS;
  $("#char-title").textContent = `${activeSlot.classId === "swordsman" ? "검사" : "마법사"} Lv.${activeSlot.level}`;
  $("#stat-points").textContent = `일반 스탯 포인트 ${activeSlot.statPoints}`;
  const host = $("#stat-investments");
  host.innerHTML = "";
  STAT_KEYS.forEach((key) => {
    const value = activeSlot.stats[key];
    const cap = caps[key];
    const displayValue = key === "hp" ? format(stats.maxHp)
      : key === "attack" ? format(stats.attack)
      : key === "defense" ? format(stats.defense)
      : key === "crit" ? `${(stats.crit * 100).toFixed(1)}%`
      : key === "attackSpeed" ? `${stats.attackSpeed.toFixed(2)}/초`
      : key === "moveSpeed" ? `${stats.moveSpeed.toFixed(2)}m/초`
      : `${(stats.resist * 100).toFixed(1)}%`;
    const row = document.createElement("div");
    row.className = "investment";
    row.innerHTML = `<b>${STAT_LABELS[key]}</b><span class="value">${displayValue}<br>${value} / ${Number.isFinite(cap) ? cap : "∞"}</span>
      <button data-stat="${key}" ${activeSlot.statPoints <= 0 || value >= cap ? "disabled" : ""}>+</button>`;
    host.appendChild(row);
  });
  host.querySelectorAll("button").forEach((button) => button.onclick = () => investStat(button.dataset.stat, false));
  const sword = activeSlot.classId === "swordsman";
  $("#rebirth-button").classList.toggle("hidden", !sword);
  $("#rebirth-panel").classList.add("hidden");
  if (sword) renderRebirth();
}

function investStat(key, rebirth) {
  const target = rebirth ? activeSlot.rebirthStats : activeSlot.stats;
  const pointsKey = rebirth ? "rebirthPoints" : "statPoints";
  const cap = rebirth ? REBIRTH_CAPS[key] : (activeSlot.classId === "mage" ? MAGE_CAPS[key] : SWORD_CAPS[key]);
  if (activeSlot[pointsKey] <= 0 || target[key] >= cap) return;
  target[key]++;
  activeSlot[pointsKey]--;
  saveSlots();
  renderCharacter();
  if (rebirth) {
    $("#rebirth-panel").classList.remove("hidden");
    renderRebirth();
  }
  playTone(520, .05, "triangle");
}

function renderRebirth() {
  const gain = Math.floor(activeSlot.level / 10);
  $("#rebirth-summary").innerHTML = `환생 ${activeSlot.rebirthCount}회 · 보유 포인트 <b>${activeSlot.rebirthPoints}</b><br>
    현재 환생 시 <b>${gain}</b>포인트 획득 · 레벨, 일반 스탯, 스테이지 진행도 초기화`;
  const host = $("#rebirth-investments");
  host.innerHTML = "";
  STAT_KEYS.forEach((key) => {
    const value = activeSlot.rebirthStats[key];
    const cap = REBIRTH_CAPS[key];
    const row = document.createElement("div");
    row.className = "investment";
    row.innerHTML = `<b>${STAT_LABELS[key]}</b><span class="value">${value} / ${Number.isFinite(cap) ? cap : "∞"}</span>
      <button data-rebirth-stat="${key}" ${activeSlot.rebirthPoints <= 0 || value >= cap ? "disabled" : ""}>+</button>`;
    host.appendChild(row);
  });
  host.querySelectorAll("button").forEach((button) => button.onclick = () => investStat(button.dataset.rebirthStat, true));
  $("#do-rebirth").disabled = gain <= 0;
}

function performRebirth() {
  const gain = Math.floor(activeSlot.level / 10);
  if (gain <= 0) return;
  if (!confirm(`환생하여 ${gain}포인트를 얻을까요?\n레벨, 일반 스탯, 스테이지 진행도가 초기화됩니다.`)) return;
  activeSlot.rebirthCount++;
  activeSlot.rebirthPoints += gain;
  activeSlot.level = 1;
  activeSlot.experience = 0;
  activeSlot.statPoints = 0;
  activeSlot.stats = emptyInvestments();
  activeSlot.highestStage = 1;
  activeSlot.currentStage = 1;
  selectedStage = 1;
  saveSlots();
  closeDialog("character-dialog");
  renderHub();
}

function resetStats() {
  const total = Object.values(activeSlot.stats).reduce((a, b) => a + b, 0);
  if (!total) return;
  if (!confirm(`${total}개의 일반 스탯 포인트를 모두 돌려받을까요?`)) return;
  activeSlot.statPoints += total;
  activeSlot.stats = emptyInvestments();
  saveSlots();
  renderCharacter();
}

// ─────────────────────────────────────────────────────────────────────────────
// Combat

function createCombat(stage, iron = false) {
  const boss = iron || stage % 10 === 0;
  const arenaDiameter = iron ? 48 : stage === 100 ? 38 : boss ? 34 : 28;
  const stats = getPlayerStats(false);
  const total = iron ? 1 : boss ? 1 : stageMonsterCount(stage);
  const waveCount = boss ? 1 : total > 20 ? 3 : 2;
  return {
    stage, iron, boss, arenaRadius: arenaDiameter / 2,
    total, waveCount, wave: 0, spawned: 0, killed: 0,
    startedAt: performance.now(), activeTime: 0, paused: false, finished: false,
    cameraYaw: 0, shake: 0, messageTimer: 0, lastHud: 0,
    player: {
      x: 0, z: -arenaDiameter * .18, y: 0, vy: 0, angle: 0,
      hp: stats.maxHp, maxHp: stats.maxHp, mana: stats.maxMana, maxMana: stats.maxMana,
      basicCd: 0, combo: 0, comboTimer: 0, dodgeCd: 0, dodgeTimer: 0, invuln: 0,
      dodgeX: 0, dodgeZ: 0, stun: 0, counter: 0, shield: 0,
      transformed: false, transformTimer: 0, transformCd: 0, endingUsed: false,
      cooldowns: [0, 0, 0, 0], locked: null, dodges: 0
    },
    enemies: [], projectiles: [], telegraphs: [], particles: [], texts: [], effects: [],
    heldAttack: false, ironEndTriggered: false, damageToIron: 0
  };
}

function startStage(stage, iron = false) {
  if (!activeSlot) return;
  closeDialog("pause-dialog");
  combat = createCombat(stage, iron);
  activeSlot.currentStage = stage;
  if (iron) activeSlot.ironTomb.attempts++;
  saveSlots();
  showScreen("game-screen");
  resizeCanvas();
  spawnNextWave();
  updateHud(true);
  previousTime = performance.now();
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(gameLoop);
  canvas.focus();
  showCombatMessage(iron ? "MUKCHEOL COLOSSUS" : `STAGE ${stage}`);
}

function retryStage() {
  if (!combat) return;
  const stage = combat.stage;
  const iron = combat.iron;
  startStage(stage, iron);
}

function spawnNextWave() {
  if (!combat || combat.finished) return;
  combat.wave++;
  const remaining = combat.total - combat.spawned;
  const wavesLeft = combat.waveCount - combat.wave + 1;
  const count = combat.boss ? 1 : Math.ceil(remaining / wavesLeft);
  for (let i = 0; i < count; i++) {
    spawnEnemy(combat.spawned + i);
  }
  combat.spawned += count;
  showCombatMessage(combat.boss ? "BOSS BATTLE" : `WAVE ${combat.wave} / ${combat.waveCount}`);
}

function spawnEnemy(index) {
  const { stage, iron, boss, arenaRadius, player } = combat;
  const angle = rand(-1.2, 1.2) + combat.cameraYaw;
  const radius = boss ? arenaRadius * .55 : rand(arenaRadius * .56, arenaRadius * .84);
  const x = clamp(player.x + Math.sin(angle) * radius, -arenaRadius * .86, arenaRadius * .86);
  const z = clamp(player.z + Math.cos(angle) * radius, -arenaRadius * .86, arenaRadius * .86);
  if (iron) {
    combat.enemies.push(makeEnemy({
      x: 0, z: arenaRadius * .34, role: 0, hp: 10_000_000_000, attack: 1_000_000, defense: 5000,
      name: "묵철거신", boss: true, iron: true, atlas: 0, height: 7, speed: .85
    }));
    return;
  }
  if (boss) {
    const bossIndex = stage / 10 - 1;
    combat.enemies.push(makeEnemy({
      x, z, role: 0, hp: BOSS_HP[bossIndex], attack: BOSS_ATK[bossIndex], defense: BOSS_DEF[bossIndex],
      name: BOSS_NAMES[bossIndex], boss: true, atlas: bossIndex, height: bossIndex === 9 ? 4.8 : 4, speed: 1.8 + bossIndex * .08
    }));
    return;
  }
  const maxRole = Math.min(7, 2 + Math.floor((stage - 1) / 14));
  const role = Math.floor(Math.random() * (maxRole + 1));
  const baseHp = 300 * Math.pow(1.045, stage - 1);
  const baseAtk = 18 * Math.pow(1.035, stage - 1);
  const baseDef = 5 + 1.2 * (stage - 1);
  combat.enemies.push(makeEnemy({
    x, z, role,
    hp: Math.round(baseHp * ROLE_HP[role] / 10) * 10,
    attack: Math.round(baseAtk * ROLE_ATK[role]),
    defense: Math.round(baseDef * ROLE_DEF[role]),
    name: ROLE_NAMES[role], boss: false, atlas: role, height: role === 6 ? 2.5 : 2.1,
    speed: [2.6, 2.1, 1.55, 3.4, 2, 3.7, 2.8, 1.8][role]
  }));
}

function makeEnemy(data) {
  return Object.assign({
    id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
    maxHp: data.hp, dead: false, alpha: 1, aiTimer: rand(.5, 1.5), attackCd: rand(.6, 1.8),
    hitFlash: 0, stagger: 0, angle: 0, phase: 1
  }, data);
}

function gameLoop(time) {
  if (!combat) return;
  const dt = Math.min(.033, (time - previousTime) / 1000 || 0);
  previousTime = time;
  if (!combat.paused && !combat.finished) updateCombat(dt);
  renderCombat(time / 1000);
  if (time - combat.lastHud > 80) {
    updateHud();
    combat.lastHud = time;
  }
  raf = requestAnimationFrame(gameLoop);
}

function updateCombat(dt) {
  combat.activeTime += dt;
  activeSlot.playTimeSeconds += dt;
  const p = combat.player;
  const stats = getPlayerStats(p.transformed);
  p.maxHp = stats.maxHp;
  p.maxMana = stats.maxMana;
  p.hp = Math.min(p.hp, p.maxHp);
  p.mana = Math.min(p.maxMana, p.mana + stats.manaRegen * dt);
  p.basicCd = Math.max(0, p.basicCd - dt);
  p.comboTimer = Math.max(0, p.comboTimer - dt);
  p.dodgeCd = Math.max(0, p.dodgeCd - dt);
  p.dodgeTimer = Math.max(0, p.dodgeTimer - dt);
  p.invuln = Math.max(0, p.invuln - dt);
  p.stun = Math.max(0, p.stun - dt);
  p.counter = Math.max(0, p.counter - dt);
  p.shield = Math.max(0, p.shield - dt);
  p.transformCd = Math.max(0, p.transformCd - dt);
  p.cooldowns = p.cooldowns.map((value) => Math.max(0, value - dt));
  if (p.transformed) {
    p.transformTimer -= dt;
    if (p.transformTimer <= 0) endTransform();
  }
  if (p.comboTimer <= 0) p.combo = 0;
  updatePlayerMovement(dt, stats);
  if (combat.heldAttack && p.basicCd <= 0 && p.stun <= 0 && p.dodgeTimer <= 0) basicAttack(stats);
  updateEnemies(dt);
  updateProjectiles(dt);
  updateTelegraphs(dt);
  updateEffects(dt);
  combat.shake = Math.max(0, combat.shake - dt * 10);
  if (!combat.boss && combat.enemies.every((enemy) => enemy.dead) && !combat.telegraphs.length) {
    if (combat.spawned < combat.total) spawnNextWave();
    else finishCombat(true);
  }
  if (combat.boss && combat.enemies.length && combat.enemies.every((enemy) => enemy.dead)) finishCombat(true);
}

function updatePlayerMovement(dt, stats) {
  const p = combat.player;
  if (p.dodgeTimer > 0) {
    p.x += p.dodgeX * 13 * dt;
    p.z += p.dodgeZ * 13 * dt;
  } else if (p.stun <= 0) {
    let side = (keys.has("KeyD") ? 1 : 0) - (keys.has("KeyA") ? 1 : 0);
    let forward = (keys.has("KeyW") ? 1 : 0) - (keys.has("KeyS") ? 1 : 0);
    const length = Math.hypot(side, forward);
    if (length) {
      side /= length; forward /= length;
      const f = { x: Math.sin(combat.cameraYaw), z: Math.cos(combat.cameraYaw) };
      const r = { x: Math.cos(combat.cameraYaw), z: -Math.sin(combat.cameraYaw) };
      let moveMultiplier = combat.heldAttack ? .6 : 1;
      p.x += (r.x * side + f.x * forward) * stats.moveSpeed * moveMultiplier * dt;
      p.z += (r.z * side + f.z * forward) * stats.moveSpeed * moveMultiplier * dt;
      p.angle = Math.atan2(r.x * side + f.x * forward, r.z * side + f.z * forward);
    }
  }
  if (p.locked && !p.locked.dead) {
    const desired = Math.atan2(p.locked.x - p.x, p.locked.z - p.z);
    combat.cameraYaw += angleDelta(desired, combat.cameraYaw) * Math.min(1, dt * 7);
    p.angle = desired;
  }
  const limit = combat.arenaRadius - 1.2;
  const radius = Math.hypot(p.x, p.z);
  if (radius > limit) {
    p.x *= limit / radius;
    p.z *= limit / radius;
  }
  p.vy -= 18 * dt;
  p.y += p.vy * dt;
  if (p.y <= 0) { p.y = 0; p.vy = 0; }
}

function doJump() {
  if (!combat || combat.paused) return;
  const p = combat.player;
  if (p.y === 0 && p.stun <= 0 && p.dodgeTimer <= 0) {
    p.vy = 7.4;
    playTone(180, .05, "triangle");
  }
}

function doDodge() {
  if (!combat || combat.paused) return;
  const p = combat.player;
  if (p.dodgeCd > 0 || p.stun > 0 || p.dodgeTimer > 0) return;
  let side = (keys.has("KeyD") ? 1 : 0) - (keys.has("KeyA") ? 1 : 0);
  let forward = (keys.has("KeyW") ? 1 : 0) - (keys.has("KeyS") ? 1 : 0);
  if (!side && !forward) forward = -1;
  const length = Math.hypot(side, forward);
  side /= length; forward /= length;
  const f = { x: Math.sin(combat.cameraYaw), z: Math.cos(combat.cameraYaw) };
  const r = { x: Math.cos(combat.cameraYaw), z: -Math.sin(combat.cameraYaw) };
  p.dodgeX = r.x * side + f.x * forward;
  p.dodgeZ = r.z * side + f.z * forward;
  p.dodgeTimer = .55;
  p.invuln = .5;
  p.dodgeCd = 2;
  p.dodges++;
  p.counter = 0;
  spawnBurst(p.x, p.z, "#65d8e4", 8);
  playTone(280, .08, "sawtooth", .025);
}

function basicAttack(stats) {
  const p = combat.player;
  p.angle = combat.cameraYaw;
  if (activeSlot.classId === "swordsman") {
    if (p.transformed) {
      damageCone(p.x, p.z, p.angle, 3.2, 1.5, Math.PI * .75);
      damageLine(p.x, p.z, p.angle, 10, 1.4, .7);
      spawnSlash(p.x, p.z, p.angle, "#e03a52", 5);
    } else {
      p.combo = (p.combo % 3) + 1;
      p.comboTimer = .8;
      const coefficients = [1, 1.1, 1.4];
      damageCone(p.x, p.z, p.angle, 2.3 + p.combo * .25, coefficients[p.combo - 1], Math.PI * .72);
      spawnSlash(p.x, p.z, p.angle, p.combo === 3 ? "#d8b56a" : "#c7ced8", 3 + p.combo);
    }
    p.basicCd = 1 / stats.attackSpeed;
    playTone(150 + p.combo * 35, .08, "sawtooth", .025);
  } else {
    spawnPlayerProjectile(1.2, 18, "#65d8e4", .25, false);
    p.basicCd = 1 / stats.attackSpeed;
    playTone(460, .07, "sine", .025);
  }
}

function skillUnlocked(index) {
  return activeSlot.highestStage > [1, 3, 5, 8][index];
}

function useSkill(index) {
  if (!combat || combat.paused || combat.finished) return;
  const p = combat.player;
  if (p.stun > 0 || p.dodgeTimer > 0 || p.y > .05 || p.cooldowns[index] > 0 || !skillUnlocked(index)) {
    playTone(110, .06, "square", .018);
    return;
  }
  if (activeSlot.classId === "swordsman") useSwordsmanSkill(index);
  else useMageSkill(index);
}

function useSwordsmanSkill(index) {
  const p = combat.player;
  p.angle = combat.cameraYaw;
  if (p.transformed) {
    if (index === 0) {
      damageLine(p.x, p.z, p.angle, 12, 2, 3.8);
      p.x += Math.sin(p.angle) * 2; p.z += Math.cos(p.angle) * 2;
      p.cooldowns[0] = 2;
      spawnSlash(p.x, p.z, p.angle, "#ff3657", 12);
    } else if (index === 1) {
      damageLine(p.x, p.z, p.angle, 20, 4, 5);
      p.cooldowns[1] = 5;
      combat.effects.push({ kind: "rift", x: p.x, z: p.z, angle: p.angle, life: .55, maxLife: .55, length: 20 });
      shake(5);
    } else if (index === 2) {
      const target = aimPoint(14);
      p.cooldowns[2] = 30;
      delayedPlayerArea(target.x, target.z, 15, 8.5, 1.1, "#ff4a39");
    } else if (index === 3 && !p.endingUsed) {
      p.endingUsed = true;
      damageArea(p.x, p.z, 18, 13);
      spawnBurst(p.x, p.z, "#ff294c", 46);
      shake(12);
      endTransform();
    }
  } else {
    if (index === 0) {
      damageLine(p.x, p.z, p.angle, 8, 2.2, 2.2);
      p.x += Math.sin(p.angle) * 5; p.z += Math.cos(p.angle) * 5;
      p.cooldowns[0] = 3;
      spawnSlash(p.x, p.z, p.angle, "#e7e7ee", 8);
    } else if (index === 1) {
      damageArea(p.x, p.z, 4, 2);
      p.cooldowns[1] = 6;
      combat.effects.push({ kind: "ring", x: p.x, z: p.z, radius: 4, life: .5, maxLife: .5, color: "#c7ced8" });
    } else if (index === 2) {
      p.counter = .8;
      p.cooldowns[2] = 8;
      showCombatMessage("반격 태세");
    } else if (index === 3 && p.transformCd <= 0) {
      startTransform();
    }
  }
  playTone(180 + index * 50, .12, "sawtooth", .035);
}

function startTransform() {
  const p = combat.player;
  const oldMax = p.maxHp;
  const ratio = p.hp / oldMax;
  p.transformed = true;
  p.transformTimer = 300;
  p.transformCd = 180;
  p.endingUsed = false;
  p.cooldowns = [0, 0, 0, 0];
  const stats = getPlayerStats(true);
  p.maxHp = stats.maxHp;
  p.hp = p.maxHp * ratio;
  spawnBurst(p.x, p.z, "#db2946", 32);
  shake(8);
  showCombatMessage("변신");
}

function endTransform() {
  const p = combat.player;
  if (!p.transformed) return;
  const ratio = p.hp / p.maxHp;
  p.transformed = false;
  p.transformTimer = 0;
  p.cooldowns = [0, 0, 0, Math.max(p.transformCd, 0)];
  const stats = getPlayerStats(false);
  p.maxHp = stats.maxHp;
  p.hp = Math.max(1, p.maxHp * ratio);
}

function useMageSkill(index) {
  const p = combat.player;
  const manaCosts = [20, 35, 40, 80];
  const cooldowns = [4, 8, 10, 35];
  if (p.mana < manaCosts[index]) {
    showCombatMessage("마나 부족");
    playTone(90, .08, "square", .02);
    return;
  }
  p.mana -= manaCosts[index];
  p.cooldowns[index] = cooldowns[index];
  if (index === 0) {
    spawnPlayerProjectile(2.5, 20, "#ff5b27", .38, true);
  } else if (index === 1) {
    damageCone(p.x, p.z, combat.cameraYaw, 9, 3.6, Math.PI / 2);
    for (let i = 0; i < 24; i++) {
      const a = combat.cameraYaw + rand(-Math.PI / 4, Math.PI / 4);
      combat.particles.push({ x: p.x, z: p.z, y: .8, vx: Math.sin(a) * rand(4, 10), vz: Math.cos(a) * rand(4, 10), vy: rand(-.2, 1), life: rand(.3, .7), color: "#ff7438", size: rand(.08, .22) });
    }
  } else if (index === 2) {
    p.shield = 3;
    damageArea(p.x, p.z, 4, 1.5);
    combat.effects.push({ kind: "shield", target: p, life: 3, maxLife: 3, color: "#ff7838" });
  } else {
    const target = aimPoint(18);
    delayedPlayerArea(target.x, target.z, 12, 9, 1.5, "#ff3e28");
  }
  playTone(420 + index * 100, .14, "triangle", .035);
}

function aimPoint(range) {
  return {
    x: clamp(combat.player.x + Math.sin(combat.cameraYaw) * range, -combat.arenaRadius + 1, combat.arenaRadius - 1),
    z: clamp(combat.player.z + Math.cos(combat.cameraYaw) * range, -combat.arenaRadius + 1, combat.arenaRadius - 1)
  };
}

function spawnPlayerProjectile(coef, range, color, radius, explode) {
  const p = combat.player;
  combat.projectiles.push({
    team: "player", x: p.x, z: p.z, y: 1.2 + p.y, vx: Math.sin(combat.cameraYaw) * 15, vz: Math.cos(combat.cameraYaw) * 15,
    life: range / 15, coef, color, radius, explode, hit: new Set()
  });
}

function delayedPlayerArea(x, z, radius, coef, delay, color) {
  combat.telegraphs.push({ team: "player", kind: "area", x, z, radius, coef, timer: delay, maxTimer: delay, color });
}

function damageEnemy(enemy, coefficient) {
  if (!enemy || enemy.dead) return 0;
  const stats = getPlayerStats(combat.player.transformed);
  let damage = stats.attack * coefficient * 100 / (100 + enemy.defense);
  const critical = Math.random() < stats.crit;
  if (critical) damage *= 1.5;
  if (combat.player.transformed) damage *= 1.5;
  damage = Math.max(1, Math.round(damage));
  enemy.hp -= damage;
  enemy.hitFlash = .1;
  if (!enemy.boss) enemy.stagger = Math.max(enemy.stagger, .15);
  spawnDamageText(enemy.x, enemy.z, damage, critical ? "#ffd66b" : "#ffffff", critical);
  if (enemy.iron) combat.damageToIron += damage;
  if (enemy.hp <= 0) killEnemy(enemy);
  return damage;
}

function damageArea(x, z, radius, coefficient) {
  combat.enemies.forEach((enemy) => {
    if (!enemy.dead && Math.hypot(enemy.x - x, enemy.z - z) <= radius) damageEnemy(enemy, coefficient);
  });
  combat.effects.push({ kind: "ring", x, z, radius, life: .55, maxLife: .55, color: "#ff5a42" });
}

function damageLine(x, z, angle, length, width, coefficient) {
  const fx = Math.sin(angle), fz = Math.cos(angle), rx = Math.cos(angle), rz = -Math.sin(angle);
  combat.enemies.forEach((enemy) => {
    if (enemy.dead) return;
    const dx = enemy.x - x, dz = enemy.z - z;
    const forward = dx * fx + dz * fz;
    const side = Math.abs(dx * rx + dz * rz);
    if (forward >= 0 && forward <= length && side <= width / 2 + .7) damageEnemy(enemy, coefficient);
  });
}

function damageCone(x, z, angle, range, coefficient, arc) {
  combat.enemies.forEach((enemy) => {
    if (enemy.dead) return;
    const d = Math.hypot(enemy.x - x, enemy.z - z);
    const a = Math.atan2(enemy.x - x, enemy.z - z);
    if (d <= range + .7 && Math.abs(angleDelta(a, angle)) <= arc / 2) damageEnemy(enemy, coefficient);
  });
}

function killEnemy(enemy) {
  if (enemy.dead) return;
  enemy.dead = true;
  enemy.alpha = 1;
  combat.killed++;
  combat.telegraphs = combat.telegraphs.filter((t) => t.source !== enemy);
  if (!enemy.boss) {
    const xp = Math.max(5, Math.round(20 * Math.pow(1.04, combat.stage - 1) * ROLE_HP[enemy.role]));
    addExperience(xp);
  } else if (!enemy.iron) {
    addExperience(100 + combat.stage * 10);
  }
  spawnBurst(enemy.x, enemy.z, enemy.iron ? "#bd1630" : "#e7cf95", enemy.boss ? 30 : 10);
  playTone(enemy.boss ? 70 : 120, enemy.boss ? .45 : .1, "sawtooth", enemy.boss ? .06 : .022);
}

function updateEnemies(dt) {
  const p = combat.player;
  const maxAttacks = combat.stage >= 81 && !combat.boss ? 8 : 6;
  let activeEnemyTelegraphs = combat.telegraphs.filter((t) => t.team === "enemy").length;
  for (const enemy of combat.enemies) {
    if (enemy.dead) {
      enemy.alpha -= dt * 2.8;
      continue;
    }
    enemy.hitFlash = Math.max(0, enemy.hitFlash - dt);
    enemy.stagger = Math.max(0, enemy.stagger - dt);
    enemy.attackCd -= dt;
    enemy.aiTimer -= dt;
    const dx = p.x - enemy.x, dz = p.z - enemy.z;
    const d = Math.hypot(dx, dz) || 1;
    enemy.angle = Math.atan2(dx, dz);
    if (enemy.iron && enemy.hp / enemy.maxHp <= .3 && !combat.ironEndTriggered) {
      combat.ironEndTriggered = true;
      combat.telegraphs = combat.telegraphs.filter((t) => t.team !== "enemy");
      combat.telegraphs.push({ team: "enemy", kind: "end", source: enemy, x: 0, z: 0, radius: combat.arenaRadius * 2, timer: 3.4, maxTimer: 3.4, coef: 0, color: "#ffffff" });
      showCombatMessage("끝");
      continue;
    }
    if (enemy.stagger > 0 || combat.ironEndTriggered && enemy.iron) continue;
    const preferred = enemy.boss ? 7 : [2.2, 10, 2.8, 6, 9, 2.3, 8, 10][enemy.role];
    if (d > preferred * .85) {
      enemy.x += dx / d * enemy.speed * dt;
      enemy.z += dz / d * enemy.speed * dt;
    } else if (!enemy.boss && (enemy.role === 1 || enemy.role === 4 || enemy.role === 7) && d < preferred * .55) {
      enemy.x -= dx / d * enemy.speed * .6 * dt;
      enemy.z -= dz / d * enemy.speed * .6 * dt;
    } else {
      enemy.x += -dz / d * Math.sin(combat.activeTime + indexSeed(enemy)) * enemy.speed * .25 * dt;
      enemy.z += dx / d * Math.sin(combat.activeTime + indexSeed(enemy)) * enemy.speed * .25 * dt;
    }
    const limit = combat.arenaRadius - 1;
    const er = Math.hypot(enemy.x, enemy.z);
    if (er > limit) { enemy.x *= limit / er; enemy.z *= limit / er; }
    if (enemy.attackCd <= 0 && enemy.aiTimer <= 0 && activeEnemyTelegraphs < maxAttacks) {
      scheduleEnemyAttack(enemy, d);
      activeEnemyTelegraphs++;
      enemy.aiTimer = rand(.6, 2);
    }
  }
  combat.enemies = combat.enemies.filter((enemy) => !enemy.dead || enemy.alpha > 0);
  if (p.locked && (p.locked.dead || dist(p, p.locked) > 30)) p.locked = null;
}

function indexSeed(enemy) {
  let value = 0;
  for (let i = 0; i < enemy.id.length; i++) value += enemy.id.charCodeAt(i);
  return value % 17;
}

function scheduleEnemyAttack(enemy, d) {
  const p = combat.player;
  if (enemy.iron) {
    const kind = pick(["attraction", "repulsion", "collapse"]);
    const delays = { attraction: 1.35, repulsion: 1.1, collapse: 1.6 };
    combat.telegraphs.push({ team: "enemy", kind, source: enemy, x: p.x, z: p.z, radius: kind === "collapse" ? 5.5 : combat.arenaRadius, timer: delays[kind], maxTimer: delays[kind], coef: kind === "collapse" ? 2.4 : 1.2, color: kind === "repulsion" ? "#e6edf7" : "#a8192e" });
    enemy.attackCd = rand(2.4, 4.2);
    return;
  }
  if (enemy.boss) {
    const options = ["bossArea", "bossLine", "bossSweep"];
    if ([40, 50, 90].includes(combat.stage) && Math.random() < .28) options.push("disable");
    if (combat.stage === 100 && Math.random() < .2) options.push("doom");
    const kind = pick(options);
    const delay = kind === "doom" ? 2.4 : kind === "disable" ? 1.5 : rand(.85, 1.45);
    combat.telegraphs.push({
      team: "enemy", kind, source: enemy, x: p.x, z: p.z, angle: enemy.angle,
      radius: kind === "bossArea" ? rand(4, 7) : kind === "doom" ? combat.arenaRadius - 3 : 3,
      width: kind === "bossLine" || kind === "disable" ? 3 : 5,
      length: kind === "bossLine" || kind === "disable" ? combat.arenaRadius * 1.6 : 8,
      timer: delay, maxTimer: delay, coef: kind === "doom" ? 3 : kind === "bossArea" ? 1.4 : kind === "bossSweep" ? 1 : 2,
      color: kind === "disable" ? "#e9f7ff" : "#e03b50"
    });
    enemy.attackCd = rand(1.5, 3.1);
    return;
  }
  let kind;
  if (enemy.role === 1 || enemy.role === 6 || enemy.role === 7) kind = "projectile";
  else if (enemy.role === 3) kind = "charge";
  else if (enemy.role === 4 && Math.random() < .5) kind = "heal";
  else kind = Math.random() < .25 ? "area" : "melee";
  if ((kind === "melee" || kind === "charge") && d > 6) {
    enemy.attackCd = .4;
    return;
  }
  const delay = kind === "charge" ? .9 : kind === "area" ? 1.05 : rand(.45, .8);
  combat.telegraphs.push({
    team: "enemy", kind, source: enemy, x: p.x, z: p.z, angle: enemy.angle,
    radius: kind === "area" ? 3.2 : 1.5, width: kind === "charge" ? 2 : 1.5,
    length: kind === "charge" ? 8 : 3, timer: delay, maxTimer: delay,
    coef: kind === "charge" ? 1.8 : kind === "area" ? 1.6 : 1, color: "#ef4355"
  });
  enemy.attackCd = rand(1.3, 3);
}

function updateTelegraphs(dt) {
  for (let i = combat.telegraphs.length - 1; i >= 0; i--) {
    const t = combat.telegraphs[i];
    if (t.source?.dead) { combat.telegraphs.splice(i, 1); continue; }
    t.timer -= dt;
    if (t.kind === "attraction" && t.timer > 0) {
      pullPlayerToward(t.source.x, t.source.z, 5 * dt);
    } else if (t.kind === "repulsion" && t.timer > 0) {
      pushPlayerFrom(t.source.x, t.source.z, 4 * dt);
    }
    if (t.timer <= 0) {
      resolveTelegraph(t);
      combat.telegraphs.splice(i, 1);
    }
  }
}

function resolveTelegraph(t) {
  if (t.team === "player") {
    damageArea(t.x, t.z, t.radius, t.coef);
    spawnBurst(t.x, t.z, t.color, 26);
    shake(7);
    return;
  }
  const source = t.source;
  if (!source || source.dead) return;
  if (t.kind === "projectile") {
    combat.projectiles.push({ team: "enemy", source, x: source.x, z: source.z, y: 1.2, vx: Math.sin(t.angle) * 8, vz: Math.cos(t.angle) * 8, life: 3, coef: 1, color: "#f05866", radius: .28 });
  } else if (t.kind === "heal") {
    const targets = combat.enemies.filter((e) => !e.dead && !e.boss).sort((a, b) => dist(source, a) - dist(source, b)).slice(0, 4);
    targets.forEach((enemy) => { enemy.hp = Math.min(enemy.maxHp, enemy.hp + enemy.maxHp * .16); spawnDamageText(enemy.x, enemy.z, Math.round(enemy.maxHp * .16), "#70e197", false, "+"); });
  } else if (t.kind === "melee" || t.kind === "charge" || t.kind === "bossLine" || t.kind === "disable") {
    if (t.kind === "charge") {
      source.x += Math.sin(t.angle) * t.length;
      source.z += Math.cos(t.angle) * t.length;
    }
    if (playerInLine(source.x, source.z, t.angle, t.length, t.width)) hitPlayer(source.attack, t.coef, t.kind === "disable" ? rand(1, 1.5) : 0);
    combat.effects.push({ kind: "rift", x: source.x, z: source.z, angle: t.angle, length: t.length, life: .35, maxLife: .35 });
  } else if (t.kind === "area" || t.kind === "bossArea" || t.kind === "collapse") {
    if (Math.hypot(combat.player.x - t.x, combat.player.z - t.z) <= t.radius) hitPlayer(source.attack, t.coef);
    spawnBurst(t.x, t.z, t.color, 18);
    shake(5);
  } else if (t.kind === "bossSweep") {
    if (dist(combat.player, source) <= 8) hitPlayer(source.attack, t.coef);
    combat.effects.push({ kind: "ring", x: source.x, z: source.z, radius: 8, life: .45, maxLife: .45, color: "#d83547" });
  } else if (t.kind === "doom") {
    const safeRadius = 3.2;
    const safeX = -Math.sin(t.angle) * (combat.arenaRadius - 5);
    const safeZ = -Math.cos(t.angle) * (combat.arenaRadius - 5);
    if (Math.hypot(combat.player.x - safeX, combat.player.z - safeZ) > safeRadius) hitPlayer(source.attack, 3);
    shake(12);
  } else if (t.kind === "attraction") {
    if (dist(combat.player, source) < 4) hitPlayer(source.attack, 1.2);
    spawnBurst(source.x, source.z, "#a8192e", 30);
  } else if (t.kind === "repulsion") {
    hitPlayer(source.attack, 1.2);
    pushPlayerFrom(source.x, source.z, 8);
    shake(8);
  } else if (t.kind === "end") {
    showCombatMessage("끝");
    shake(20);
    hitPlayer(9_999_999_999, 1, 0, true);
  }
}

function playerInLine(x, z, angle, length, width) {
  const dx = combat.player.x - x, dz = combat.player.z - z;
  const forward = dx * Math.sin(angle) + dz * Math.cos(angle);
  const side = Math.abs(dx * Math.cos(angle) - dz * Math.sin(angle));
  return forward >= 0 && forward <= length && side <= width / 2 + .5;
}

function pullPlayerToward(x, z, amount) {
  const p = combat.player;
  const dx = x - p.x, dz = z - p.z, length = Math.hypot(dx, dz) || 1;
  p.x += dx / length * amount;
  p.z += dz / length * amount;
}

function pushPlayerFrom(x, z, amount) {
  const p = combat.player;
  const dx = p.x - x, dz = p.z - z, length = Math.hypot(dx, dz) || 1;
  p.x += dx / length * amount;
  p.z += dz / length * amount;
}

function hitPlayer(attack, coefficient, stun = 0, unavoidable = false) {
  const p = combat.player;
  if (!unavoidable && p.invuln > 0) {
    spawnDamageText(p.x, p.z, "회피", "#65d8e4");
    return;
  }
  if (p.counter > 0 && !unavoidable) {
    p.counter = 0;
    const nearest = combat.enemies.filter((e) => !e.dead).sort((a, b) => dist(p, a) - dist(p, b))[0];
    if (nearest) {
      damageEnemy(nearest, 3.5);
      spawnBurst(p.x, p.z, "#e7d7a0", 16);
      showCombatMessage("반격 성공");
    }
    return;
  }
  const stats = getPlayerStats(p.transformed);
  let damage = unavoidable ? attack : attack * coefficient * 100 / (100 + stats.defense);
  if (p.shield > 0 && !unavoidable) damage *= .6;
  damage = Math.max(1, Math.round(damage));
  p.hp -= damage;
  if (stun > 0 && !unavoidable) p.stun = stun * (1 - stats.resist);
  spawnDamageText(p.x, p.z, damage, "#ff6d7d");
  $("#damage-vignette").classList.add("hit");
  setTimeout(() => $("#damage-vignette").classList.remove("hit"), 90);
  shake(unavoidable ? 25 : 4);
  playTone(85, .12, "square", .04);
  if (p.hp <= 0) {
    p.hp = 0;
    finishCombat(false);
  }
}

function updateProjectiles(dt) {
  for (let i = combat.projectiles.length - 1; i >= 0; i--) {
    const projectile = combat.projectiles[i];
    projectile.x += projectile.vx * dt;
    projectile.z += projectile.vz * dt;
    projectile.life -= dt;
    let remove = projectile.life <= 0 || Math.hypot(projectile.x, projectile.z) > combat.arenaRadius + 2;
    if (projectile.team === "player") {
      for (const enemy of combat.enemies) {
        if (enemy.dead || projectile.hit.has(enemy.id)) continue;
        if (Math.hypot(projectile.x - enemy.x, projectile.z - enemy.z) < projectile.radius + (enemy.boss ? 1.1 : .65)) {
          projectile.hit.add(enemy.id);
          damageEnemy(enemy, projectile.coef);
          if (projectile.explode) damageArea(projectile.x, projectile.z, 3, projectile.coef * .45);
          remove = true;
          break;
        }
      }
    } else if (Math.hypot(projectile.x - combat.player.x, projectile.z - combat.player.z) < projectile.radius + .6) {
      hitPlayer(projectile.source.attack, projectile.coef);
      remove = true;
    }
    combat.particles.push({ x: projectile.x, z: projectile.z, y: projectile.y, vx: rand(-.3, .3), vz: rand(-.3, .3), vy: 0, life: .18, color: projectile.color, size: projectile.radius });
    if (remove) combat.projectiles.splice(i, 1);
  }
}

function updateEffects(dt) {
  for (const particle of combat.particles) {
    particle.x += particle.vx * dt; particle.z += particle.vz * dt; particle.y += particle.vy * dt;
    particle.life -= dt;
  }
  combat.particles = combat.particles.filter((p) => p.life > 0).slice(-(settings.lowQuality ? 100 : 260));
  combat.texts.forEach((text) => { text.life -= dt; text.y += dt * .8; });
  combat.texts = combat.texts.filter((text) => text.life > 0);
  combat.effects.forEach((effect) => { effect.life -= dt; });
  combat.effects = combat.effects.filter((effect) => effect.life > 0);
}

function spawnBurst(x, z, color, count) {
  const amount = settings.lowQuality ? Math.ceil(count * .45) : count;
  for (let i = 0; i < amount; i++) {
    const a = rand(0, Math.PI * 2), speed = rand(1, 6);
    combat.particles.push({ x, z, y: rand(.2, 1.8), vx: Math.sin(a) * speed, vz: Math.cos(a) * speed, vy: rand(-.5, 2), life: rand(.3, .8), color, size: rand(.05, .18) });
  }
}

function spawnSlash(x, z, angle, color, length) {
  combat.effects.push({ kind: "slash", x, z, angle, length, life: .18, maxLife: .18, color });
}

function spawnDamageText(x, z, value, color, critical = false, prefix = "") {
  if (!settings.numbers) return;
  combat.texts.push({ x, z, y: 2, value: `${prefix}${typeof value === "number" ? format(value) : value}`, color, critical, life: .8 });
}

function shake(amount) {
  if (settings.shake) combat.shake = Math.max(combat.shake, amount);
}

function finishCombat(victory) {
  if (!combat || combat.finished) return;
  combat.finished = true;
  document.exitPointerLock?.();
  const wasIron = combat.iron;
  const stage = combat.stage;
  const elapsed = combat.activeTime;
  if (victory && !wasIron) {
    if (stage >= activeSlot.highestStage && stage < 100) activeSlot.highestStage = stage + 1;
    if (stage === 100) {
      activeSlot.highestStage = 100;
      activeSlot.ironTomb.unlocked = true;
    }
    activeSlot.currentStage = Math.min(100, stage + 1);
  }
  if (wasIron) {
    activeSlot.ironTomb.bestSurvival = Math.max(activeSlot.ironTomb.bestSurvival, elapsed);
    activeSlot.ironTomb.bestDamage = Math.max(activeSlot.ironTomb.bestDamage, combat.damageToIron);
    activeSlot.ironTomb.bestDodges = Math.max(activeSlot.ironTomb.bestDodges, combat.player.dodges);
    const iron = combat.enemies.find((enemy) => enemy.iron);
    const percent = iron ? Math.max(0, iron.hp / iron.maxHp * 100) : 0;
    activeSlot.ironTomb.lowestPercent = Math.min(activeSlot.ironTomb.lowestPercent, percent);
  }
  saveSlots();
  setTimeout(() => showResult(victory), victory ? 700 : 350);
}

function showResult(victory) {
  const wasIron = combat.iron;
  const stage = combat.stage;
  showScreen("result-screen");
  $("#result-kicker").textContent = wasIron ? "MUKCHEOL COLOSSUS RECORD" : victory ? "STAGE COMPLETE" : "DEFEATED";
  $("#result-title").textContent = wasIron ? "도전 기록" : victory ? `${stage} 스테이지 클리어` : "쓰러졌습니다";
  $("#result-details").innerHTML = wasIron
    ? `생존 시간 <b>${combat.activeTime.toFixed(1)}초</b><br>누적 피해 <b>${format(combat.damageToIron)}</b><br>회피 횟수 <b>${combat.player.dodges}</b>`
    : `처치 ${combat.killed} / ${combat.total}<br>전투 시간 ${combat.activeTime.toFixed(1)}초<br>현재 레벨 ${activeSlot.level}`;
  const actions = $("#result-actions");
  actions.innerHTML = "";
  const add = (text, className, handler) => {
    const button = document.createElement("button");
    button.textContent = text; button.className = className; button.onclick = handler; actions.appendChild(button);
  };
  if (!victory || wasIron) add("다시 도전", "primary", retryStage);
  if (victory && !wasIron && stage < 100) add("다음 스테이지", "primary", () => startStage(stage + 1));
  if (victory && stage === 100) add("묵철거신 도전", "danger", () => startStage(100, true));
  add("탑의 문으로", "ghost", enterHub);
}

// ─────────────────────────────────────────────────────────────────────────────
// Rendering

function resizeCanvas() {
  const dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = Math.floor(innerWidth * dpr);
  canvas.height = Math.floor(innerHeight * dpr);
  canvas.style.width = `${innerWidth}px`;
  canvas.style.height = `${innerHeight}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  canvas._width = innerWidth;
  canvas._height = innerHeight;
}

function project(x, y, z) {
  const p = combat.player;
  const yaw = combat.cameraYaw;
  const camX = p.x - Math.sin(yaw) * 8.5;
  const camZ = p.z - Math.cos(yaw) * 8.5;
  const camY = 5.2 + p.y * .16;
  const dx = x - camX, dz = z - camZ;
  const depth = dx * Math.sin(yaw) + dz * Math.cos(yaw);
  if (depth < .6) return null;
  const side = dx * Math.cos(yaw) - dz * Math.sin(yaw);
  const scale = 610 / depth;
  return {
    x: canvas._width / 2 + side * scale,
    y: canvas._height * .47 - (y - camY) * scale,
    scale, depth
  };
}

function renderCombat(time) {
  const w = canvas._width || innerWidth, h = canvas._height || innerHeight;
  const region = combat.iron ? 9 : Math.min(9, Math.floor((combat.stage - 1) / 10));
  const [accent, dark] = REGION_COLORS[region];
  const gradient = ctx.createLinearGradient(0, 0, 0, h);
  gradient.addColorStop(0, dark);
  gradient.addColorStop(.46, "#11141b");
  gradient.addColorStop(1, "#05060a");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  if (combat.shake > 0) ctx.translate(rand(-combat.shake, combat.shake), rand(-combat.shake, combat.shake));
  drawHorizon(accent, dark);
  drawArena(accent);
  drawTelegraphs();
  drawEffects(false);
  drawEntities(time);
  drawProjectiles();
  drawEffects(true);
  drawTexts();
  ctx.restore();
  drawIronEndOverlay();
  updateLockMarker();
}

function drawHorizon(accent, dark) {
  const w = canvas._width, h = canvas._height;
  ctx.save();
  ctx.globalAlpha = .23;
  ctx.fillStyle = accent;
  for (let i = 0; i < 7; i++) {
    const x = i / 6 * w;
    const towerH = 70 + ((i * 47 + combat.stage * 13) % 150);
    ctx.fillRect(x - 26, h * .47 - towerH, 52, towerH);
  }
  ctx.globalAlpha = .12;
  ctx.beginPath();
  ctx.arc(w * .78, h * .2, 90, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawArena(accent) {
  const radius = combat.arenaRadius;
  ctx.save();
  ctx.lineWidth = 1;
  ctx.globalAlpha = .18;
  ctx.strokeStyle = accent;
  const step = settings.lowQuality ? 6 : 3;
  for (let x = -radius; x <= radius; x += step) drawWorldLine(x, -Math.sqrt(Math.max(0, radius * radius - x * x)), x, Math.sqrt(Math.max(0, radius * radius - x * x)));
  for (let z = -radius; z <= radius; z += step) drawWorldLine(-Math.sqrt(Math.max(0, radius * radius - z * z)), z, Math.sqrt(Math.max(0, radius * radius - z * z)), z);
  ctx.globalAlpha = .75;
  ctx.lineWidth = 3;
  ctx.strokeStyle = combat.iron ? "#a8192e" : accent;
  ctx.beginPath();
  for (let i = 0; i <= 64; i++) {
    const a = i / 64 * Math.PI * 2;
    const point = project(Math.sin(a) * radius, .02, Math.cos(a) * radius);
    if (!point) continue;
    if (i === 0) ctx.moveTo(point.x, point.y); else ctx.lineTo(point.x, point.y);
  }
  ctx.stroke();
  ctx.restore();
}

function drawWorldLine(x1, z1, x2, z2) {
  const a = project(x1, 0, z1), b = project(x2, 0, z2);
  if (!a || !b) return;
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
}

function drawGroundCircle(x, z, radius, color, alpha = .25, line = 2) {
  ctx.save();
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = line; ctx.globalAlpha = alpha;
  ctx.beginPath();
  let started = false;
  for (let i = 0; i <= 40; i++) {
    const a = i / 40 * Math.PI * 2;
    const p = project(x + Math.sin(a) * radius, .03, z + Math.cos(a) * radius);
    if (!p) continue;
    if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
  }
  ctx.closePath(); ctx.fill(); ctx.globalAlpha = Math.min(1, alpha * 3); ctx.stroke(); ctx.restore();
}

function drawGroundLine(x, z, angle, length, width, color, alpha) {
  const fx = Math.sin(angle), fz = Math.cos(angle), rx = Math.cos(angle), rz = -Math.sin(angle);
  const points = [
    project(x + rx * width / 2, .04, z + rz * width / 2),
    project(x + fx * length + rx * width / 2, .04, z + fz * length + rz * width / 2),
    project(x + fx * length - rx * width / 2, .04, z + fz * length - rz * width / 2),
    project(x - rx * width / 2, .04, z - rz * width / 2)
  ];
  if (points.some((p) => !p)) return;
  ctx.save(); ctx.fillStyle = color; ctx.strokeStyle = color; ctx.globalAlpha = alpha;
  ctx.beginPath(); ctx.moveTo(points[0].x, points[0].y); points.slice(1).forEach((p) => ctx.lineTo(p.x, p.y)); ctx.closePath(); ctx.fill(); ctx.globalAlpha = Math.min(1, alpha * 3); ctx.stroke(); ctx.restore();
}

function drawTelegraphs() {
  const pulse = .17 + Math.sin(combat.activeTime * 12) * .05;
  for (const t of combat.telegraphs) {
    const progress = 1 - t.timer / t.maxTimer;
    if (t.kind === "melee" || t.kind === "charge" || t.kind === "bossLine" || t.kind === "disable") {
      drawGroundLine(t.source.x, t.source.z, t.angle, t.length, t.width, t.color, pulse + progress * .18);
    } else if (t.kind === "doom") {
      const safeX = -Math.sin(t.angle) * (combat.arenaRadius - 5);
      const safeZ = -Math.cos(t.angle) * (combat.arenaRadius - 5);
      drawGroundCircle(0, 0, combat.arenaRadius - 1, "#c41632", .14 + progress * .16);
      drawGroundCircle(safeX, safeZ, 3.2, "#ffffff", .16, 3);
    } else {
      drawGroundCircle(t.x, t.z, t.radius, t.color, pulse + progress * .16);
    }
  }
}

function drawEntities(time) {
  const entities = combat.enemies.filter((e) => e.alpha > 0).map((enemy) => ({ type: "enemy", entity: enemy, point: project(enemy.x, 0, enemy.z) }));
  entities.push({ type: "player", entity: combat.player, point: project(combat.player.x, combat.player.y, combat.player.z) });
  entities.filter((e) => e.point).sort((a, b) => b.point.depth - a.point.depth).forEach((item) => {
    if (item.type === "player") drawPlayer(item.entity, item.point, time);
    else drawEnemy(item.entity, item.point, time);
  });
}

function drawSprite(img, sx, sy, sw, sh, point, worldHeight, aspect = 1, alpha = 1, flash = false) {
  const height = clamp(worldHeight * point.scale, 36, canvas._height * .72);
  const width = height * aspect;
  ctx.save();
  ctx.globalAlpha = alpha;
  if (flash) {
    ctx.shadowColor = "#ffffff"; ctx.shadowBlur = 22;
  }
  ctx.drawImage(img, sx, sy, sw, sh, point.x - width / 2, point.y - height, width, height);
  ctx.restore();
}

function drawShadow(x, z, size, alpha = .35) {
  const p = project(x, .03, z);
  if (!p) return;
  ctx.save(); ctx.fillStyle = "#000"; ctx.globalAlpha = alpha; ctx.beginPath();
  ctx.ellipse(p.x, p.y, size * p.scale, size * p.scale * .22, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
}

function drawPlayer(p, point, time) {
  drawShadow(p.x, p.z, .62);
  const classIndex = activeSlot.classId === "swordsman" ? 0 : 1;
  const sw = images.players.width / 2 || 627;
  const spriteAspect = sw / (images.players.height || 1254);
  const bob = p.y === 0 ? Math.sin(time * 8) * 2 : 0;
  const adjusted = Object.assign({}, point, { y: point.y + bob });
  if (p.invuln > 0) {
    ctx.save(); ctx.globalAlpha = .18;
    drawSprite(images.players, classIndex * sw, 0, sw, images.players.height, { ...adjusted, x: adjusted.x - 18 }, 2.45, spriteAspect, .35);
    drawSprite(images.players, classIndex * sw, 0, sw, images.players.height, { ...adjusted, x: adjusted.x + 18 }, 2.45, spriteAspect, .35);
    ctx.restore();
  }
  if (p.transformed) {
    ctx.save(); ctx.shadowColor = "#db2946"; ctx.shadowBlur = 30;
    drawGroundCircle(p.x, p.z, 1.2, "#db2946", .12);
    ctx.restore();
  }
  drawSprite(images.players, classIndex * sw, 0, sw, images.players.height, adjusted, 2.45, spriteAspect, 1);
  if (p.shield > 0) drawGroundCircle(p.x, p.z, 1.25, "#ff8a42", .08, 3);
}

function drawEnemy(enemy, point, time) {
  drawShadow(enemy.x, enemy.z, enemy.boss ? 1.2 : .6, enemy.alpha * .38);
  if (enemy.iron) {
    drawSprite(images.iron, 0, 0, images.iron.width, images.iron.height, point, enemy.height, 1, enemy.alpha, enemy.hitFlash > 0);
  } else if (enemy.boss) {
    const cols = 5, rows = 2;
    const sw = images.bosses.width / cols, sh = images.bosses.height / rows;
    const sx = (enemy.atlas % cols) * sw, sy = Math.floor(enemy.atlas / cols) * sh;
    drawSprite(images.bosses, sx, sy, sw, sh, point, enemy.height, sw / sh, enemy.alpha, enemy.hitFlash > 0);
  } else {
    const cols = 4, rows = 2;
    const sw = images.monsters.width / cols, sh = images.monsters.height / rows;
    const sx = (enemy.atlas % cols) * sw, sy = Math.floor(enemy.atlas / cols) * sh;
    const fly = enemy.role === 6 ? Math.sin(time * 5 + indexSeed(enemy)) * .25 + .65 : 0;
    const adjusted = fly ? project(enemy.x, fly, enemy.z) : point;
    drawSprite(images.monsters, sx, sy, sw, sh, adjusted, enemy.height, sw / sh, enemy.alpha, enemy.hitFlash > 0);
  }
  if (!enemy.dead && !enemy.boss) {
    const w = clamp(1.15 * point.scale, 28, 80);
    ctx.fillStyle = "rgba(0,0,0,.7)"; ctx.fillRect(point.x - w / 2, point.y - enemy.height * point.scale - 9, w, 4);
    ctx.fillStyle = "#d33749"; ctx.fillRect(point.x - w / 2, point.y - enemy.height * point.scale - 9, w * clamp(enemy.hp / enemy.maxHp, 0, 1), 4);
  }
}

function drawProjectiles() {
  combat.projectiles.forEach((projectile) => {
    const p = project(projectile.x, projectile.y, projectile.z);
    if (!p) return;
    ctx.save(); ctx.fillStyle = projectile.color; ctx.shadowColor = projectile.color; ctx.shadowBlur = 18; ctx.beginPath();
    ctx.arc(p.x, p.y, clamp(projectile.radius * p.scale, 3, 22), 0, Math.PI * 2); ctx.fill(); ctx.restore();
  });
  combat.particles.forEach((particle) => {
    const p = project(particle.x, particle.y, particle.z);
    if (!p) return;
    ctx.save(); ctx.globalAlpha = clamp(particle.life * 2, 0, 1); ctx.fillStyle = particle.color; ctx.beginPath();
    ctx.arc(p.x, p.y, clamp(particle.size * p.scale, 1, 10), 0, Math.PI * 2); ctx.fill(); ctx.restore();
  });
}

function drawEffects(overEntities) {
  combat.effects.forEach((effect) => {
    const progress = 1 - effect.life / effect.maxLife;
    if ((effect.kind === "shield") !== overEntities && effect.kind === "shield") return;
    if (effect.kind === "ring") {
      drawGroundCircle(effect.x, effect.z, effect.radius * (.25 + progress * .75), effect.color, (1 - progress) * .18, 4);
    } else if (effect.kind === "rift") {
      drawGroundLine(effect.x, effect.z, effect.angle, effect.length, .35 + progress * 1.4, "#a968ff", (1 - progress) * .5);
    } else if (effect.kind === "slash" && overEntities) {
      const p = project(effect.x + Math.sin(effect.angle) * effect.length * .5, 1.2, effect.z + Math.cos(effect.angle) * effect.length * .5);
      if (!p) return;
      ctx.save(); ctx.strokeStyle = effect.color; ctx.lineWidth = 10 * (1 - progress); ctx.globalAlpha = 1 - progress;
      ctx.beginPath(); ctx.arc(p.x, p.y, effect.length * p.scale * .45, -.8, .8); ctx.stroke(); ctx.restore();
    }
  });
}

function drawTexts() {
  combat.texts.forEach((text) => {
    const p = project(text.x, text.y, text.z);
    if (!p) return;
    ctx.save(); ctx.globalAlpha = clamp(text.life * 1.5, 0, 1); ctx.fillStyle = text.color;
    ctx.font = `${text.critical ? 900 : 750} ${text.critical ? 24 : 17}px system-ui`; ctx.textAlign = "center";
    ctx.shadowColor = "#000"; ctx.shadowBlur = 4; ctx.fillText(text.value, p.x, p.y); ctx.restore();
  });
}

function drawIronEndOverlay() {
  const end = combat.telegraphs.find((t) => t.kind === "end");
  if (!end) return;
  const progress = 1 - end.timer / end.maxTimer;
  ctx.save();
  ctx.globalAlpha = progress * .65;
  const g = ctx.createLinearGradient(0, 0, 0, canvas._height);
  g.addColorStop(0, "#ffffff"); g.addColorStop(.4, "#8e1e2d"); g.addColorStop(1, "#050509");
  ctx.fillStyle = g;
  const swordW = lerp(20, canvas._width * .23, progress);
  ctx.beginPath();
  ctx.moveTo(canvas._width / 2 - swordW * .18, -20);
  ctx.lineTo(canvas._width / 2 + swordW * .18, -20);
  ctx.lineTo(canvas._width / 2 + swordW * .28, canvas._height * .65);
  ctx.lineTo(canvas._width / 2, canvas._height * .93);
  ctx.lineTo(canvas._width / 2 - swordW * .28, canvas._height * .65);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

function updateHud(force = false) {
  if (!combat) return;
  const p = combat.player;
  $("#hud-stage").textContent = combat.iron ? "MUKCHEOL COLOSSUS" : `STAGE ${combat.stage}`;
  $("#hud-wave").textContent = combat.boss ? "BOSS" : `WAVE ${combat.wave}/${combat.waveCount}`;
  $("#kill-counter").textContent = `${combat.killed} / ${combat.total}`;
  $("#hp-bar").style.width = `${clamp(p.hp / p.maxHp * 100, 0, 100)}%`;
  $("#hp-text").textContent = `${format(p.hp)} / ${format(p.maxHp)}`;
  $("#mana-row").classList.toggle("hidden", activeSlot.classId === "swordsman");
  $("#mana-bar").style.width = `${p.maxMana ? p.mana / p.maxMana * 100 : 0}%`;
  $("#mana-text").textContent = `${format(p.mana)} / ${format(p.maxMana)}`;
  $("#xp-bar").style.width = `${activeSlot.experience / xpNeeded(activeSlot.level) * 100}%`;
  $("#level-text").textContent = `Lv.${activeSlot.level}`;
  $("#dodge-state").textContent = p.dodgeCd > 0 ? `${p.dodgeCd.toFixed(1)}초` : "회피 준비";
  const boss = combat.enemies.find((enemy) => enemy.boss && !enemy.dead);
  $("#boss-hud").classList.toggle("hidden", !boss);
  if (boss) {
    $("#boss-name").textContent = boss.name;
    $("#boss-hp-bar").style.width = `${clamp(boss.hp / boss.maxHp * 100, 0, 100)}%`;
    $("#boss-hp-text").textContent = `${format(Math.max(0, boss.hp))} / ${format(boss.maxHp)}`;
  }
  renderSkillBar();
}

function renderSkillBar() {
  const p = combat.player;
  const sword = activeSlot.classId === "swordsman";
  const names = sword
    ? p.transformed ? ["찌르기", "반격", "메테오", "종결"] : ["돌진 베기", "회전 베기", "반격 태세", "변신"]
    : ["파이어볼", "파이어브레스", "화염 보호막", "메테오"];
  const mana = [20, 35, 40, 80];
  const host = $("#skill-bar");
  if (host.children.length !== 4 || [...host.children].some((el, i) => el.dataset.name !== names[i])) {
    host.innerHTML = names.map((name, i) => `<button class="skill" data-skill="${i}" data-name="${name}"><span class="key">${i + 1}</span><span class="skill-name">${name}</span><span class="cooldown hidden"></span></button>`).join("");
    host.querySelectorAll(".skill").forEach((button) => button.onclick = () => useSkill(Number(button.dataset.skill)));
  }
  [...host.children].forEach((button, i) => {
    const locked = !skillUnlocked(i);
    const extraCd = sword && !p.transformed && i === 3 ? p.transformCd : 0;
    const cd = Math.max(p.cooldowns[i], extraCd);
    const noMana = !sword && p.mana < mana[i];
    const disabled = locked || noMana || p.stun > 0;
    button.classList.toggle("disabled", disabled);
    button.classList.toggle("ready", !disabled && cd <= 0);
    const overlay = button.querySelector(".cooldown");
    overlay.classList.toggle("hidden", cd <= 0 && !locked);
    overlay.textContent = locked ? `ST.${[1,3,5,8][i]}` : cd > 0 ? cd.toFixed(cd < 10 ? 1 : 0) : "";
  });
}

function updateLockMarker() {
  const marker = $("#lock-marker");
  const target = combat.player.locked;
  if (!target || target.dead) {
    marker.style.display = "none";
    return;
  }
  const p = project(target.x, target.height + .35, target.z);
  if (!p) { marker.style.display = "none"; return; }
  marker.style.display = "block";
  marker.style.left = `${p.x}px`;
  marker.style.top = `${p.y}px`;
}

function showCombatMessage(message) {
  const el = $("#combat-message");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(showCombatMessage.timer);
  showCombatMessage.timer = setTimeout(() => el.classList.remove("show"), 1200);
}

function toggleLock() {
  if (!combat) return;
  const p = combat.player;
  if (p.locked) { p.locked = null; playTone(180, .05); return; }
  p.locked = combat.enemies.filter((enemy) => !enemy.dead && dist(p, enemy) <= 30)
    .sort((a, b) => dist(p, a) - dist(p, b))[0] || null;
  if (p.locked) playTone(620, .05, "sine");
}

function togglePause(force) {
  if (!combat || combat.finished) return;
  combat.paused = force ?? !combat.paused;
  if (combat.paused) {
    document.exitPointerLock?.();
    openDialog("pause-dialog");
  } else {
    closeDialog("pause-dialog");
    previousTime = performance.now();
    canvas.focus();
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// UI and input wiring

$("#start-button").onclick = () => { renderSlots(); showScreen("slots-screen"); };
$("#how-button").onclick = () => openDialog("how-dialog");
$$("[data-back]").forEach((button) => button.onclick = () => showScreen(button.dataset.back));
$$("[data-close]").forEach((button) => button.onclick = () => closeDialog(button.dataset.close));
$("#class-back").onclick = () => { renderSlots(); showScreen("slots-screen"); };
$$(".class-card").forEach((card) => card.querySelector(".choose-class").onclick = () => chooseClass(card.dataset.class));
$("#stage-slider").oninput = (event) => { selectedStage = Number(event.target.value); renderStageSelection(); };
$("#stage-down").onclick = () => { selectedStage = Math.max(1, selectedStage - 1); $("#stage-slider").value = selectedStage; renderStageSelection(); };
$("#stage-up").onclick = () => { selectedStage = Math.min(activeSlot.highestStage, selectedStage + 1); $("#stage-slider").value = selectedStage; renderStageSelection(); };
$("#enter-stage").onclick = () => startStage(selectedStage);
$("#iron-tomb-button").onclick = () => startStage(100, true);
$("#character-button").onclick = () => { renderCharacter(); openDialog("character-dialog"); };
$("#settings-button").onclick = () => openDialog("settings-dialog");
$("#save-exit-button").onclick = () => { saveSlots(); renderSlots(); showScreen("slots-screen"); activeSlot = null; };
$("#reset-stats").onclick = resetStats;
$("#rebirth-button").onclick = () => { $("#rebirth-panel").classList.toggle("hidden"); renderRebirth(); };
$("#do-rebirth").onclick = performRebirth;
$("#pause-button").onclick = () => togglePause(true);
$("#resume-button").onclick = () => togglePause(false);
$("#retry-button").onclick = retryStage;
$("#leave-button").onclick = () => { closeDialog("pause-dialog"); enterHub(); };

$("#sound-setting").checked = settings.sound;
$("#shake-setting").checked = settings.shake;
$("#numbers-setting").checked = settings.numbers;
$("#quality-setting").checked = settings.lowQuality;
$("#sound-setting").onchange = (e) => { settings.sound = e.target.checked; saveSettings(); };
$("#shake-setting").onchange = (e) => { settings.shake = e.target.checked; saveSettings(); };
$("#numbers-setting").onchange = (e) => { settings.numbers = e.target.checked; saveSettings(); };
$("#quality-setting").onchange = (e) => { settings.lowQuality = e.target.checked; saveSettings(); };

window.addEventListener("resize", resizeCanvas);
window.addEventListener("keydown", (event) => {
  keys.add(event.code);
  if (["Space", "ShiftLeft", "ShiftRight", "Digit1", "Digit2", "Digit3", "Digit4"].includes(event.code)) event.preventDefault();
  if (!combat) return;
  if (event.code === "Escape") { event.preventDefault(); togglePause(); }
  if (combat.paused || event.repeat) return;
  if (event.code === "ShiftLeft" || event.code === "ShiftRight") doDodge();
  else if (event.code === "Space") doJump();
  else if (/^Digit[1-4]$/.test(event.code)) useSkill(Number(event.code.at(-1)) - 1);
});
window.addEventListener("keyup", (event) => keys.delete(event.code));
canvas.addEventListener("mousedown", (event) => {
  if (!combat || combat.paused) return;
  if (event.button === 0) {
    combat.heldAttack = true;
    if (document.pointerLockElement !== canvas) canvas.requestPointerLock?.();
  } else if (event.button === 2) toggleLock();
});
window.addEventListener("mouseup", (event) => {
  if (event.button === 0 && combat) combat.heldAttack = false;
});
canvas.addEventListener("contextmenu", (event) => event.preventDefault());
document.addEventListener("mousemove", (event) => {
  if (!combat || combat.paused || combat.player.locked) return;
  if (document.pointerLockElement === canvas) {
    combat.cameraYaw += event.movementX * .0026;
    combat.player.angle = combat.cameraYaw;
  }
});
window.addEventListener("blur", () => {
  keys.clear();
  if (combat) combat.heldAttack = false;
});
window.addEventListener("beforeunload", saveSlots);
setInterval(() => { if (activeSlot) saveSlots(); }, 5000);

renderSlots();
