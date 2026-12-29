(() => {
  const cfg = window.ADVENT_CONFIG;
  const STORAGE_KEY = "advent_9_cells_state_v1";
  const MAX_ATTEMPTS = cfg.MAX_ATTEMPTS || 3;

  // Support ?reset=1 for easy testing
  const params = new URLSearchParams(window.location.search);
  if (params.get("reset") === "1") {
    localStorage.removeItem(STORAGE_KEY);
    params.delete("reset");
    const cleanUrl = window.location.pathname + (params.toString() ? "?" + params.toString() : "");
    window.history.replaceState({}, "", cleanUrl);
  }

  let state = loadState();
  let activeCellId = null;

  const gridEl = document.getElementById("grid");
  const modalBackdrop = document.getElementById("modal-backdrop");
  const modalEl = document.getElementById("modal");
  const modalBody = document.getElementById("modal-body");
  const modalClose = document.getElementById("modal-close");
  const toastEl = document.getElementById("toast");

  // Title/subtitle/demo badge removed for compact view

  function loadState() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    } catch {
      return {};
    }
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function getCellState(id) {
    if (!state[id]) {
      // status: "unopened" | "opened" | "claimed" | "risking" | "bonus_won" | "burned"
      state[id] = { status: "unopened", attemptsUsed: 0 };
    }
    return state[id];
  }

  function isUnlocked(cell) {
    if (cfg.DEMO_MODE) return true;
    return Date.now() >= new Date(cell.openAt).getTime();
  }

  function formatCountdown(ms) {
    if (ms <= 0) return "Открыть!";
    const totalSec = Math.floor(ms / 1000);
    const d = Math.floor(totalSec / 86400);
    const h = Math.floor((totalSec % 86400) / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    const pad = (n) => String(n).padStart(2, "0");
    if (d > 0) return `${d}д ${pad(h)}:${pad(m)}`;
    return `${pad(h)}:${pad(m)}:${pad(s)}`;
  }

  function normalize(str) {
    return (str || "").trim().toLowerCase().replace(/ё/g, "е");
  }

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => {
      toastEl.hidden = true;
    }, 2600);
  }

  function updateStats() {
    let won = 0;
    let bonus = 0;
    let burned = 0;
    for (const cell of cfg.cells) {
      const st = getCellState(cell.id).status;
      if (st === "claimed" || st === "bonus_won") won++;
      if (st === "bonus_won") bonus++;
      if (st === "burned") burned++;
    }
    document.getElementById("stat-won").textContent = won;
    document.getElementById("stat-bonus").textContent = bonus;
    document.getElementById("stat-burned").textContent = burned;
  }

  function renderGrid() {
    gridEl.innerHTML = "";
    const now = Date.now();

    for (const cell of cfg.cells) {
      const cs = getCellState(cell.id);
      const unlocked = isUnlocked(cell);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cell";
      btn.dataset.id = cell.id;

      let icon = "🔒";
      let statusText = cell.displayDate;

      if (cs.status === "bonus_won") {
        btn.classList.add("bonus-won");
        icon = "👑";
        statusText = "Оба твои!";
      } else if (cs.status === "claimed") {
        btn.classList.add("claimed");
        icon = cell.mainGift.emoji;
        statusText = "Забрано";
      } else if (cs.status === "burned") {
        btn.classList.add("burned");
        icon = "💨";
        statusText = "Сгорело";
      } else if (cs.status === "opened" || cs.status === "risking") {
        btn.classList.add("opened");
        icon = cell.mainGift.emoji;
        statusText = cs.status === "risking"
          ? `Попыток: ${MAX_ATTEMPTS - cs.attemptsUsed}`
          : "Реши судьбу";
      } else if (unlocked) {
        btn.classList.add("ready");
        icon = "🎁";
        statusText = "Открыть!";
      } else {
        btn.classList.add("locked");
        const left = new Date(cell.openAt).getTime() - now;
        statusText = formatCountdown(left);
      }

      btn.innerHTML = `
        <span class="cell-day">${cell.label}</span>
        <span class="cell-icon">${icon}</span>
        <span class="cell-status" data-countdown-for="${cell.id}">${statusText}</span>
      `;

      btn.addEventListener("click", () => onCellClick(cell, btn));
      gridEl.appendChild(btn);
    }

    updateStats();
  }

  function tickCountdowns() {
    const now = Date.now();
    let needFullRender = false;
    for (const cell of cfg.cells) {
      const cs = getCellState(cell.id);
      if (cs.status !== "unopened") continue;
      const el = document.querySelector(`[data-countdown-for="${cell.id}"]`);
      if (!el) continue;
      if (isUnlocked(cell)) {
        if (el.closest(".cell")?.classList.contains("locked")) {
          needFullRender = true;
        }
      } else {
        const left = new Date(cell.openAt).getTime() - now;
        el.textContent = formatCountdown(left);
      }
    }
    if (needFullRender) renderGrid();
  }

  function onCellClick(cell, btnEl) {
    if (!isUnlocked(cell)) {
      btnEl.classList.remove("shake");
      void btnEl.offsetWidth;
      btnEl.classList.add("shake");
      showToast(`Откроется ${cell.displayDate} ⏳`);
      return;
    }

    const cs = getCellState(cell.id);
    if (cs.status === "unopened") {
      cs.status = "opened";
      saveState();
      renderGrid();
      launchConfetti(45);
    }
    openModal(cell);
  }

  function openModal(cell) {
    activeCellId = cell.id;
    renderModalContent(cell);
    modalBackdrop.hidden = false;
  }

  function closeModal() {
    activeCellId = null;
    modalBackdrop.hidden = true;
  }

  function heartsHtml(used) {
    const left = Math.max(0, MAX_ATTEMPTS - used);
    return "❤️".repeat(left) + "🖤".repeat(MAX_ATTEMPTS - left);
  }

  function renderModalContent(cell, feedback = "") {
    const cs = getCellState(cell.id);

    if (cs.status === "opened") {
      modalBody.innerHTML = `
        <div class="modal-eyebrow">${cell.label} · Открыто!</div>
        <div class="modal-emoji">${cell.mainGift.emoji}</div>
        <h2 id="modal-title">${cell.mainGift.title}</h2>
        <p>${cell.mainGift.description}</p>
        <div class="risk-card">
          🎰 <b>Хочешь доп. подарок? Жми ДОДЕП!</b><br/>
          Ответь на вопрос — заберёшь ещё и <b>«${cell.bonus.gift.title}»</b>.<br/>
          Но если ошибёшься <b>${MAX_ATTEMPTS} раза</b> — <b>сгорят ОБА подарка!</b>
        </div>
        <div class="actions">
          <button class="btn btn-dodep" id="btn-risk">ДОДЕП 🎰</button>
          <button class="btn btn-gold" id="btn-claim">Забрать безопасно ✅</button>
        </div>
      `;
      document.getElementById("btn-risk").onclick = () => {
        cs.status = "risking";
        saveState();
        renderGrid();
        renderModalContent(cell);
      };
      document.getElementById("btn-claim").onclick = () => {
        cs.status = "claimed";
        saveState();
        renderGrid();
        launchConfetti(60);
        renderModalContent(cell);
      };
      return;
    }

    if (cs.status === "risking") {
      modalBody.innerHTML = `
        <div class="modal-eyebrow">${cell.label} · Бонус-игра</div>
        <div class="hearts">${heartsHtml(cs.attemptsUsed)}</div>
        <div class="question">${cell.bonus.question}</div>
        ${cell.bonus.hint ? `<div class="hint">${cell.bonus.hint}</div>` : ""}
        <input id="answer-input" class="answer-input" type="text" placeholder="Введи ответ..." autocomplete="off" />
        <div class="feedback" id="feedback">${feedback}</div>
        <div class="actions">
          <button class="btn btn-dodep" id="btn-submit">Крутить / Проверить ответ 🎰</button>
        </div>
      `;
      const input = document.getElementById("answer-input");
      const submitBtn = document.getElementById("btn-submit");
      setTimeout(() => input.focus(), 60);

      const submit = () => {
        const val = normalize(input.value);
        if (!val) {
          document.getElementById("feedback").textContent = "Сначала введи ответ!";
          return;
        }
        const accepted = (cell.bonus.answers || []).map(normalize);
        if (accepted.includes(val)) {
          cs.status = "bonus_won";
          saveState();
          renderGrid();
          launchConfetti(140);
          renderModalContent(cell);
        } else {
          cs.attemptsUsed += 1;
          saveState();
          renderGrid();
          if (cs.attemptsUsed >= MAX_ATTEMPTS) {
            cs.status = "burned";
            saveState();
            renderGrid();
            renderModalContent(cell);
          } else {
            const left = MAX_ATTEMPTS - cs.attemptsUsed;
            modalEl.classList.remove("shake");
            void modalEl.offsetWidth;
            modalEl.classList.add("shake");
            renderModalContent(cell, `Неправильно! Осталось попыток: ${left}`);
          }
        }
      };

      submitBtn.onclick = submit;
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") submit();
      });
      return;
    }

    if (cs.status === "claimed") {
      modalBody.innerHTML = `
        <div class="modal-eyebrow">${cell.label} · Твой подарок</div>
        <div class="modal-emoji">${cell.mainGift.emoji}</div>
        <h2 id="modal-title">Подарок сохранён!</h2>
        <div class="gift-box">
          <div class="gift-box-title">${cell.mainGift.emoji} ${cell.mainGift.title}</div>
          <p class="gift-box-desc">${cell.mainGift.description}</p>
        </div>
        <div class="actions">
          <button class="btn btn-gold" id="btn-ok">Супер ❤️</button>
        </div>
      `;
      document.getElementById("btn-ok").onclick = closeModal;
      return;
    }

    if (cs.status === "bonus_won") {
      modalBody.innerHTML = `
        <div class="modal-eyebrow">${cell.label} · Джекпот!</div>
        <div class="modal-emoji">👑</div>
        <h2 id="modal-title">Ты угадала!</h2>
        <p>Оба подарка — твои!</p>
        <div class="gift-box">
          <div class="gift-box-title">${cell.mainGift.emoji} ${cell.mainGift.title}</div>
          <p class="gift-box-desc">${cell.mainGift.description}</p>
        </div>
        <div class="gift-box bonus">
          <div class="gift-box-title">${cell.bonus.gift.emoji} ${cell.bonus.gift.title}</div>
          <p class="gift-box-desc">${cell.bonus.gift.description}</p>
        </div>
        <div class="actions">
          <button class="btn btn-gold" id="btn-ok">Забрать оба 🎉</button>
        </div>
      `;
      document.getElementById("btn-ok").onclick = closeModal;
      return;
    }

    if (cs.status === "burned") {
      modalBody.innerHTML = `
        <div class="modal-eyebrow">${cell.label} · Не повезло</div>
        <div class="modal-emoji">💨</div>
        <h2 id="modal-title">Оба подарка сгорели</h2>
        <div class="hearts">${heartsHtml(MAX_ATTEMPTS)}</div>
        <div class="gift-box burned">
          <div class="gift-box-title">3 ошибки подряд</div>
          <p class="gift-box-desc">Таковы правила лудки! Основной и дополнительный подарки этой ячейки аннулированы.</p>
        </div>
        <div class="actions">
          <button class="btn btn-ghost" id="btn-ok">Эх, ладно</button>
        </div>
      `;
      document.getElementById("btn-ok").onclick = closeModal;
    }
  }

  modalClose.addEventListener("click", closeModal);
  modalBackdrop.addEventListener("click", (e) => {
    if (e.target === modalBackdrop) closeModal();
  });

  // --- Sparkly hearts & stars background ---
  const snowCanvas = document.getElementById("snow");
  const sCtx = snowCanvas.getContext("2d");
  let flakes = [];
  const glyphs = ["💖", "✨", "🎀", "🩷", "⭐️"];
  function resizeSnow() {
    snowCanvas.width = window.innerWidth;
    snowCanvas.height = window.innerHeight;
    flakes = Array.from({ length: 24 }, () => ({
      x: Math.random() * snowCanvas.width,
      y: Math.random() * snowCanvas.height,
      size: Math.random() * 10 + 12,
      s: Math.random() * 0.55 + 0.25,
      d: Math.random() * 0.45 - 0.22,
      g: glyphs[Math.floor(Math.random() * glyphs.length)],
      a: Math.random() * 0.35 + 0.22,
    }));
  }
  function drawSnow() {
    sCtx.clearRect(0, 0, snowCanvas.width, snowCanvas.height);
    for (const f of flakes) {
      sCtx.globalAlpha = f.a;
      sCtx.font = `${f.size}px sans-serif`;
      sCtx.fillText(f.g, f.x, f.y);
      f.y += f.s;
      f.x += f.d;
      if (f.y > snowCanvas.height + 24) {
        f.y = -20;
        f.x = Math.random() * snowCanvas.width;
      }
    }
    sCtx.globalAlpha = 1;
    requestAnimationFrame(drawSnow);
  }
  window.addEventListener("resize", resizeSnow);
  resizeSnow();
  drawSnow();

  // --- Confetti burst ---
  const confCanvas = document.getElementById("confetti");
  const cCtx = confCanvas.getContext("2d");
  let particles = [];
  function launchConfetti(count = 80) {
    confCanvas.width = window.innerWidth;
    confCanvas.height = window.innerHeight;
    const colors = ["#ff4fa3", "#ff9bc9", "#c084fc", "#ffe066", "#5eead4", "#ffffff"];
    for (let i = 0; i < count; i++) {
      particles.push({
        x: confCanvas.width / 2,
        y: confCanvas.height * 0.45,
        vx: (Math.random() - 0.5) * 12,
        vy: Math.random() * -11 - 4,
        g: 0.28,
        size: Math.random() * 6 + 4,
        color: colors[Math.floor(Math.random() * colors.length)],
        life: 1,
      });
    }
    if (!launchConfetti._running) {
      launchConfetti._running = true;
      requestAnimationFrame(stepConfetti);
    }
  }
  function stepConfetti() {
    cCtx.clearRect(0, 0, confCanvas.width, confCanvas.height);
    particles = particles.filter((p) => p.life > 0.02);
    for (const p of particles) {
      p.vy += p.g;
      p.x += p.vx;
      p.y += p.vy;
      p.life -= 0.015;
      cCtx.globalAlpha = Math.max(0, p.life);
      cCtx.fillStyle = p.color;
      cCtx.fillRect(p.x, p.y, p.size, p.size * 0.65);
    }
    cCtx.globalAlpha = 1;
    if (particles.length > 0) {
      requestAnimationFrame(stepConfetti);
    } else {
      launchConfetti._running = false;
    }
  }

  renderGrid();
  setInterval(tickCountdowns, 1000);
})();
