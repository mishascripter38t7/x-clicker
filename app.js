(() => {
  const STORAGE_KEY = 'x_clicker_save_v1';

  const UPGRADES = [
    // Click Power
    { id: 'neon_pulse', category: 'click', name: 'Neon Pulse', desc: '+1 энергии за клик', baseCost: 15, costMult: 1.5, power: 1 },
    { id: 'cyber_core', category: 'click', name: 'Cyber Core', desc: '+5 энергии за клик', baseCost: 120, costMult: 1.55, power: 5 },
    { id: 'quantum_trigger', category: 'click', name: 'Quantum Trigger', desc: '+25 энергии за клик', baseCost: 900, costMult: 1.6, power: 25 },
    { id: 'overdrive_matrix', category: 'click', name: 'Overdrive Matrix', desc: '+120 энергии за клик', baseCost: 6500, costMult: 1.65, power: 120 },

    // Auto Clickers
    { id: 'micro_bot', category: 'auto', name: 'Micro Bot', desc: '+1 энергии / сек', baseCost: 50, costMult: 1.45, pps: 1 },
    { id: 'neural_node', category: 'auto', name: 'Neural Node', desc: '+8 энергии / сек', baseCost: 420, costMult: 1.5, pps: 8 },
    { id: 'orbital_reactor', category: 'auto', name: 'Orbital Reactor', desc: '+45 энергии / сек', baseCost: 3200, costMult: 1.55, pps: 45 },
    { id: 'singularity_engine', category: 'auto', name: 'Singularity Engine', desc: '+260 энергии / сек', baseCost: 22000, costMult: 1.6, pps: 260 },

    // Special
    { id: 'crit_amp', category: 'special', name: 'Crit Amplifier', desc: '+3% к шансу крита (x3 урон)', baseCost: 350, costMult: 1.9, maxLevel: 15, critBonus: 0.03 }
  ];

  const ACHIEVEMENTS = [
    { id: 'first_click', icon: '⚡', title: 'Первый импульс', desc: 'Сделайте 1 клик по X-Core', check: (s) => s.totalClicks >= 1 },
    { id: 'hundred_clicks', icon: '🔥', title: 'Быстрые пальцы', desc: 'Сделайте 100 кликов', check: (s) => s.totalClicks >= 100 },
    { id: 'energy_1k', icon: '💎', title: 'Кибер-заряд', desc: 'Накопите 1 000 энергии за всё время', check: (s) => s.lifetimeScore >= 1000 },
    { id: 'energy_50k', icon: '🚀', title: 'Орбитальный прорыв', desc: 'Накопите 50 000 энергии за всё время', check: (s) => s.lifetimeScore >= 50000 },
    { id: 'combo_max', icon: '🌀', title: 'Overdrive x3', desc: 'Разгоните комбо до максимума (x3.0)', check: (s) => s.maxComboReached >= 3 },
    { id: 'first_prestige', icon: '👑', title: 'System Reboot', desc: 'Выполните 1-й престиж', check: (s) => s.prestigeCount >= 1 }
  ];

  const defaultState = () => ({
    score: 0,
    lifetimeScore: 0,
    totalClicks: 0,
    prestigeCount: 0,
    maxComboReached: 1,
    soundEnabled: true,
    levels: {},
    unlockedAchievements: []
  });

  let state = loadState();
  let combo = 1.0;
  let lastClickTime = 0;
  let audioCtx = null;

  // DOM Elements
  const scoreDisplay = document.getElementById('scoreDisplay');
  const perClickDisplay = document.getElementById('perClickDisplay');
  const perSecDisplay = document.getElementById('perSecDisplay');
  const totalClicksDisplay = document.getElementById('totalClicksDisplay');
  const critChanceDisplay = document.getElementById('critChanceDisplay');
  const prestigeCountDisplay = document.getElementById('prestigeCountDisplay');
  const prestigeMult = document.getElementById('prestigeMult');
  const prestigeReqDisplay = document.getElementById('prestigeReqDisplay');
  const prestigeBtn = document.getElementById('prestigeBtn');
  const comboText = document.getElementById('comboText');
  const comboFill = document.getElementById('comboFill');
  const clickCore = document.getElementById('clickCore');
  const coreStage = document.getElementById('coreStage');
  const soundToggle = document.getElementById('soundToggle');
  const soundIcon = document.getElementById('soundIcon');
  const resetBtn = document.getElementById('resetBtn');

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      return { ...defaultState(), ...JSON.parse(raw) };
    } catch {
      return defaultState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }

  function formatNum(num) {
    if (num >= 1e9) return (num / 1e9).toFixed(2) + 'B';
    if (num >= 1e6) return (num / 1e6).toFixed(2) + 'M';
    if (num >= 1e4) return (num / 1e3).toFixed(1) + 'K';
    return Math.floor(num).toLocaleString('ru-RU');
  }

  function getLevel(id) {
    return state.levels[id] || 0;
  }

  function getUpgradeCost(upg) {
    const lvl = getLevel(upg.id);
    return Math.floor(upg.baseCost * Math.pow(upg.costMult, lvl));
  }

  function getPrestigeMultiplier() {
    return 1 + state.prestigeCount * 0.25;
  }

  function getPrestigeRequirement() {
    return 25000 * Math.pow(2.5, state.prestigeCount);
  }

  function getBaseClickPower() {
    let power = 1;
    for (const u of UPGRADES) {
      if (u.category === 'click') {
        power += getLevel(u.id) * u.power;
      }
    }
    return power;
  }

  function getBasePerSec() {
    let pps = 0;
    for (const u of UPGRADES) {
      if (u.category === 'auto') {
        pps += getLevel(u.id) * u.pps;
      }
    }
    return pps;
  }

  function getCritChance() {
    return 0.05 + getLevel('crit_amp') * 0.03;
  }

  function playClickSound(isCrit) {
    if (!state.soundEnabled) return;
    try {
      if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      }
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = isCrit ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(isCrit ? 760 : 520, audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(isCrit ? 1180 : 220, audioCtx.currentTime + 0.07);
      gain.gain.setValueAtTime(isCrit ? 0.14 : 0.09, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.08);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.085);
    } catch {
      // Audio blocked or unsupported
    }
  }

  function spawnFloatingNumber(x, y, amount, isCrit) {
    const el = document.createElement('div');
    el.className = 'float-num' + (isCrit ? ' crit' : '');
    el.textContent = (isCrit ? 'CRIT +' : '+') + formatNum(amount);
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 750);
  }

  function spawnPulseWave() {
    const wave = document.createElement('div');
    wave.className = 'pulse-wave';
    coreStage.appendChild(wave);
    setTimeout(() => wave.remove(), 450);
  }

  function handleCoreClick(clientX, clientY) {
    const now = performance.now();
    if (now - lastClickTime < 450) {
      combo = Math.min(3.0, +(combo + 0.1).toFixed(2));
    } else {
      combo = Math.max(1.0, +(combo - 0.1).toFixed(2));
    }
    lastClickTime = now;
    if (combo > state.maxComboReached) state.maxComboReached = combo;

    const isCrit = Math.random() < getCritChance();
    const critMult = isCrit ? 3 : 1;
    const gain = getBaseClickPower() * getPrestigeMultiplier() * combo * critMult;

    state.score += gain;
    state.lifetimeScore += gain;
    state.totalClicks += 1;

    playClickSound(isCrit);
    spawnPulseWave();
    spawnFloatingNumber(clientX, clientY, gain, isCrit);
    checkAchievements();
    render();
  }

  function buyUpgrade(id) {
    const upg = UPGRADES.find((u) => u.id === id);
    if (!upg) return;
    const lvl = getLevel(id);
    if (upg.maxLevel && lvl >= upg.maxLevel) return;

    const cost = getUpgradeCost(upg);
    if (state.score < cost) return;

    state.score -= cost;
    state.levels[id] = lvl + 1;
    saveState();
    render();
  }

  function checkAchievements() {
    let changed = false;
    for (const ach of ACHIEVEMENTS) {
      if (!state.unlockedAchievements.includes(ach.id) && ach.check(state)) {
        state.unlockedAchievements.push(ach.id);
        changed = true;
      }
    }
    if (changed) renderAchievements();
  }

  function renderShop() {
    const containers = {
      click: document.getElementById('clickUpgradesList'),
      auto: document.getElementById('autoUpgradesList'),
      special: document.getElementById('specialUpgradesList')
    };

    Object.values(containers).forEach((el) => (el.innerHTML = ''));

    for (const upg of UPGRADES) {
      const lvl = getLevel(upg.id);
      const isMax = upg.maxLevel && lvl >= upg.maxLevel;
      const cost = getUpgradeCost(upg);
      const canAfford = !isMax && state.score >= cost;

      const card = document.createElement('div');
      card.className = 'upgrade-card ' + (canAfford ? 'affordable' : 'locked');
      card.innerHTML = `
        <div class="upgrade-meta">
          <div class="upgrade-title-row">
            <span class="upgrade-name">${upg.name}</span>
            <span class="upgrade-lvl">LVL ${lvl}${upg.maxLevel ? '/' + upg.maxLevel : ''}</span>
          </div>
          <span class="upgrade-desc">${upg.desc}</span>
        </div>
        <button class="upgrade-buy-btn" type="button" ${canAfford ? '' : 'disabled'}>
          ${isMax ? 'MAX' : formatNum(cost)}
        </button>
      `;

      const buyAction = () => buyUpgrade(upg.id);
      card.querySelector('.upgrade-buy-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        buyAction();
      });
      if (canAfford) {
        card.addEventListener('click', buyAction);
      }

      containers[upg.category].appendChild(card);
    }
  }

  function renderAchievements() {
    const list = document.getElementById('achievementsList');
    list.innerHTML = '';
    for (const ach of ACHIEVEMENTS) {
      const unlocked = state.unlockedAchievements.includes(ach.id);
      const card = document.createElement('div');
      card.className = 'ach-card' + (unlocked ? ' unlocked' : '');
      card.innerHTML = `
        <div class="ach-icon">${ach.icon}</div>
        <div>
          <div class="ach-title">${ach.title}</div>
          <div class="ach-desc">${ach.desc}</div>
        </div>
      `;
      list.appendChild(card);
    }
  }

  function render() {
    const mult = getPrestigeMultiplier();
    const perClick = getBaseClickPower() * mult * combo;
    const perSec = getBasePerSec() * mult;
    const req = getPrestigeRequirement();

    scoreDisplay.textContent = formatNum(state.score);
    perClickDisplay.textContent = formatNum(perClick);
    perSecDisplay.textContent = formatNum(perSec);
    totalClicksDisplay.textContent = formatNum(state.totalClicks);
    critChanceDisplay.textContent = `${Math.round(getCritChance() * 100)}%`;
    prestigeCountDisplay.textContent = state.prestigeCount;
    prestigeMult.textContent = `x${mult.toFixed(2)}`;
    prestigeReqDisplay.textContent = formatNum(req);
    prestigeBtn.disabled = state.score < req;

    comboText.textContent = `x${combo.toFixed(1)}`;
    comboFill.style.width = `${((combo - 1) / 2) * 100}%`;
    soundIcon.textContent = state.soundEnabled ? '🔊' : '🔇';

    renderShop();
  }

  // Event Listeners
  clickCore.addEventListener('pointerdown', (e) => {
    handleCoreClick(e.clientX, e.clientY);
  });

  document.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && !e.repeat && document.activeElement?.tagName !== 'BUTTON') {
      e.preventDefault();
      const rect = clickCore.getBoundingClientRect();
      clickCore.classList.add('pressed');
      handleCoreClick(rect.left + rect.width / 2, rect.top + rect.height / 2);
      setTimeout(() => clickCore.classList.remove('pressed'), 90);
    }
  });

  soundToggle.addEventListener('click', () => {
    state.soundEnabled = !state.soundEnabled;
    saveState();
    render();
  });

  prestigeBtn.addEventListener('click', () => {
    const req = getPrestigeRequirement();
    if (state.score < req) return;
    state.prestigeCount += 1;
    state.score = 0;
    state.levels = {};
    combo = 1.0;
    checkAchievements();
    saveState();
    render();
  });

  resetBtn.addEventListener('click', () => {
    if (confirm('Точно сбросить весь прогресс X-CLICKER?')) {
      state = defaultState();
      combo = 1.0;
      saveState();
      renderAchievements();
      render();
    }
  });

  // Tabs
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach((c) => c.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(btn.dataset.tab + 'Tab').classList.add('active');
    });
  });

  // Passive Income & Combo Decay Loop (10 ticks/sec)
  setInterval(() => {
    const perTick = (getBasePerSec() * getPrestigeMultiplier()) / 10;
    if (perTick > 0) {
      state.score += perTick;
      state.lifetimeScore += perTick;
      checkAchievements();
    }

    if (performance.now() - lastClickTime > 900 && combo > 1.0) {
      combo = Math.max(1.0, +(combo - 0.05).toFixed(2));
    }

    render();
  }, 100);

  // Auto-save every 3 seconds
  setInterval(saveState, 3000);

  renderAchievements();
  render();
})();
