(() => {
  const API_BASE = "https://138-124-53-60.sslip.io";
  const BOT_USERNAME = "adventosBot";
  const SESSION_KEY = "advent_auth_token_v1";
  const params = new URLSearchParams(window.location.search);
  const viewMode = params.get("view");
  const slugParam = params.get("id");
  const fromAdmin = params.get("from") === "admin";
  const cleanBase = `${window.location.origin}${window.location.pathname}`;

  const toastEl = document.getElementById("toast");
  const esc = (s) => String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const showToast = (msg) => {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => { toastEl.hidden = true; }, 2600);
  };

  const apiFetch = (path, opts = {}) => {
    const headers = Object.assign({}, opts.headers || {});
    const tok = localStorage.getItem(SESSION_KEY);
    if (tok) headers["Authorization"] = `Bearer ${tok}`;
    return fetch(`${API_BASE}${path}`, Object.assign({}, opts, { headers, credentials: "include" }));
  };

  async function tryTelegramAutoAuth() {
    try {
      const tg = window.Telegram && window.Telegram.WebApp;
      if (tg && tg.initData) {
        tg.ready();
        tg.expand();
        const wr = await apiFetch("/api/auth/webapp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ init_data: tg.initData }),
        });
        if (wr.ok) {
          const wd = await wr.json();
          if (wd.session_token) localStorage.setItem(SESSION_KEY, wd.session_token);
          return wd.user;
        }
      }
    } catch {}
    return null;
  }

  // --- Confetti (geometric shapes, no emojis) ---
  const confCanvas = document.getElementById("confetti");
  const cCtx = confCanvas.getContext("2d");
  let particles = [];
  function launchConfetti(count = 80) {
    confCanvas.width = window.innerWidth;
    confCanvas.height = window.innerHeight;
    const colors = ["#ff4fa3", "#ff9bc9", "#c084fc", "#ffe066", "#5eead4", "#ffffff"];
    for (let i = 0; i < count; i++) {
      particles.push({
        x: confCanvas.width / 2, y: confCanvas.height * 0.45,
        vx: (Math.random() - 0.5) * 12, vy: Math.random() * -11 - 4,
        g: 0.28, size: Math.random() * 6 + 4,
        color: colors[i % colors.length], life: 1,
      });
    }
    if (!launchConfetti._running) { launchConfetti._running = true; requestAnimationFrame(stepConfetti); }
  }
  function stepConfetti() {
    cCtx.clearRect(0, 0, confCanvas.width, confCanvas.height);
    particles = particles.filter((p) => p.life > 0.02);
    for (const p of particles) {
      p.vy += p.g; p.x += p.vx; p.y += p.vy; p.life -= 0.015;
      cCtx.globalAlpha = Math.max(0, p.life);
      cCtx.fillStyle = p.color;
      cCtx.fillRect(p.x, p.y, p.size, p.size * 0.65);
    }
    cCtx.globalAlpha = 1;
    if (particles.length) requestAnimationFrame(stepConfetti);
    else launchConfetti._running = false;
  }

  const livesHtml = (used, max) => {
    const left = Math.max(0, max - used);
    return `<div class="lives">${'<span class="life on"></span>'.repeat(left)}${'<span class="life"></span>'.repeat(Math.max(0, max - left))}</div>`;
  };

  // =========================================================
  // MODE 1: AUTHOR PANEL (?view=admin)
  // =========================================================
  if (viewMode === "admin") {
    document.getElementById("advent-root").hidden = true;
    const root = document.getElementById("admin-root");
    root.hidden = false;
    let pollTimer = null;

    function isoToLocal(iso) {
      if (!iso) return "";
      const d = new Date(iso);
      if (isNaN(d)) return "";
      const p = (n) => String(n).padStart(2, "0");
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
    }

    async function renderLogin() {
      root.innerHTML = `
        <header class="hero">
          <h1>Панель автора</h1>
        </header>
        <div class="panel" style="text-align:center;">
          <p style="font-weight:700; margin-top:0;">Войди через Telegram, чтобы создать или изменить свои адвенты</p>
          <button id="btn-login" class="btn btn-tg">Войти через Telegram</button>
          <div id="login-wait" hidden style="margin-top:14px;">
            <p style="font-size:13.5px; margin:0 0 10px;">Нажми <b>Start</b> в открывшемся боте — панель откроется автоматически.</p>
            <a id="login-link" class="btn btn-dodep btn-sm" target="_blank" rel="noopener">Открыть бота</a>
          </div>
        </div>
      `;
      document.getElementById("btn-login").onclick = async () => {
        const r = await apiFetch("/api/auth/start", { method: "POST" });
        if (!r.ok) { showToast("Ошибка подключения к серверу"); return; }
        const d = await r.json();
        document.getElementById("login-link").href = d.url;
        document.getElementById("login-wait").hidden = false;
        window.open(d.url, "_blank");
        clearInterval(pollTimer);
        pollTimer = setInterval(async () => {
          const cr = await apiFetch(`/api/auth/check?token=${encodeURIComponent(d.token)}`);
          const cd = await cr.json();
          if (cd.status === "ok") {
            clearInterval(pollTimer);
            if (cd.session_token) localStorage.setItem(SESSION_KEY, cd.session_token);
            showToast("Вход выполнен");
            renderDashboard(cd.user);
          } else if (cd.status === "expired") {
            clearInterval(pollTimer);
            showToast("Ссылка истекла, попробуй ещё раз");
          }
        }, 1500);
      };
    }

    async function renderDashboard(user) {
      const r = await apiFetch("/api/my/advents");
      if (!r.ok) return renderLogin();
      const data = await r.json();
      const uname = user.username ? ` (@${user.username})` : "";
      root.innerHTML = `
        <div class="panel row-between">
          <div>
            <div style="font-weight:800; font-size:16px;">${esc(user.first_name || "Автор")}${esc(uname)}</div>
            <div style="font-size:12px; color:var(--muted);">Только ты видишь свои адвенты</div>
          </div>
          <div class="row">
            <button id="btn-create" class="btn btn-dodep btn-sm">Новый</button>
            <button id="btn-logout" class="btn btn-ghost btn-sm">Выйти</button>
          </div>
        </div>
        <div id="adv-list"></div>
      `;
      document.getElementById("btn-create").onclick = async () => {
        const cr = await apiFetch("/api/my/advents", { method: "POST" });
        const cd = await cr.json();
        if (cd.slug) renderEditor(user, cd.slug);
      };
      document.getElementById("btn-logout").onclick = async () => {
        localStorage.removeItem(SESSION_KEY);
        await apiFetch("/api/auth/logout", { method: "POST" });
        renderLogin();
      };
      const list = document.getElementById("adv-list");
      if (!data.advents.length) {
        list.innerHTML = `<div class="panel" style="text-align:center;font-weight:700;">Пока нет адвентов. Нажми «Новый».</div>`;
        return;
      }
      list.innerHTML = data.advents.map((a) => {
        const tgInvite = `https://t.me/${BOT_USERNAME}?start=gift_${a.slug}`;
        const previewUrl = `${cleanBase}?id=${a.slug}&from=admin`;
        return `
          <div class="panel">
            <div class="row-between">
              <div>
                <div style="font-family:'Fredoka',sans-serif; font-size:19px; font-weight:700;">${esc(a.title)}</div>
                <div style="font-size:12px; color:var(--muted); margin-top:4px;">
                  Получено: <b>${a.won}</b> · Додеп вин: <b>${a.bonus_won}</b> · Сгорело: <b>${a.burned}</b>
                  ${a.demo_mode ? " · <b>ТЕСТ</b>" : ""}
                </div>
              </div>
              <div class="row">
                <button class="btn btn-dodep btn-sm" data-edit="${a.slug}">Править</button>
                <a class="btn btn-ghost btn-sm" href="${previewUrl}">Превью</a>
                <button class="btn btn-tg btn-sm" data-copy="${tgInvite}">Подарить</button>
                <button class="btn btn-danger btn-sm" data-del="${a.slug}">Удалить</button>
              </div>
            </div>
          </div>
        `;
      }).join("");
      list.querySelectorAll("[data-edit]").forEach((b) => b.onclick = () => renderEditor(user, b.dataset.edit));
      list.querySelectorAll("[data-copy]").forEach((b) => b.onclick = () => { navigator.clipboard.writeText(b.dataset.copy); showToast("TG-ссылка скопирована"); });
      list.querySelectorAll("[data-del]").forEach((b) => b.onclick = async () => {
        if (!confirm("Удалить этот адвент?")) return;
        await apiFetch(`/api/my/advents/${b.dataset.del}`, { method: "DELETE" });
        showToast("Удалено");
        renderDashboard(user);
      });
    }

    async function renderEditor(user, slug) {
      const r = await apiFetch(`/api/my/advents/${slug}`);
      if (!r.ok) return renderDashboard(user);
      const adv = await r.json();
      const tgInvite = `https://t.me/${BOT_USERNAME}?start=gift_${slug}`;
      const previewUrl = `${cleanBase}?id=${slug}&from=admin`;
      root.innerHTML = `
        <div class="row-between" style="margin-bottom:12px;">
          <button id="btn-back" class="btn btn-ghost btn-sm">Назад</button>
          <div class="row">
            <button id="btn-copy" class="btn btn-tg btn-sm">Ссылка TG</button>
            <a class="btn btn-ghost btn-sm" href="${previewUrl}">Превью</a>
            <button id="btn-reset" class="btn btn-danger btn-sm">Сброс</button>
          </div>
        </div>
        <div class="panel">
          <div style="font-family:'Fredoka',sans-serif; font-size:20px; font-weight:700; margin-bottom:8px;">Настройки</div>
          <label class="lbl">Название</label>
          <input id="f-title" class="input" value="${esc(adv.title)}" />
          <label class="lbl">Описание</label>
          <textarea id="f-sub" class="textarea">${esc(adv.subtitle)}</textarea>
          <div class="grid-2" style="margin-top:6px;">
            <div><label class="lbl">Попыток на ДОДЕП</label><input id="f-att" type="number" min="1" max="5" class="input" value="${adv.max_attempts}" /></div>
            <div style="display:flex;align-items:flex-end;padding-bottom:10px;">
              <label style="display:flex;align-items:center;gap:8px;font-weight:800;font-size:13px;cursor:pointer;">
                <input id="f-demo" type="checkbox" ${adv.demo_mode ? "checked" : ""} style="width:18px;height:18px;" />
                Режим теста (все открыты)
              </label>
            </div>
          </div>
        </div>
        <div id="cells-ed">
          ${adv.cells.map((c) => `
            <div class="panel" data-pos="${c.position}">
              <div class="row-between">
                <div style="font-family:'Fredoka',sans-serif; font-size:18px; font-weight:700;">Ячейка ${c.position}</div>
                <span class="badge">${esc(c.progress.status)}</span>
              </div>
              <div class="grid-2">
                <div><label class="lbl">Подпись дня</label><input class="input c-label" value="${esc(c.label)}" /></div>
                <div><label class="lbl">Дата и время открытия</label><input type="datetime-local" class="input c-open" value="${isoToLocal(c.open_at)}" /></div>
              </div>
              <label class="lbl">Название подарка</label>
              <input class="input c-mt" value="${esc(c.main_title)}" />
              <label class="lbl">Описание подарка</label>
              <textarea class="textarea c-md">${esc(c.main_desc)}</textarea>
              <div class="section-sep">Бонус (ДОДЕП)</div>
              <label class="lbl">Вопрос</label>
              <input class="input c-bq" value="${esc(c.bonus_question)}" />
              <div class="grid-2">
                <div><label class="lbl">Подсказка</label><input class="input c-bh" value="${esc(c.bonus_hint)}" /></div>
                <div><label class="lbl">Ответы (через запятую)</label><input class="input c-ba" value="${esc((c.bonus_answers || []).join(", "))}" /></div>
              </div>
              <label class="lbl">Название бонуса</label>
              <input class="input c-bt" value="${esc(c.bonus_title)}" />
              <label class="lbl">Описание бонуса</label>
              <textarea class="textarea c-bd">${esc(c.bonus_desc)}</textarea>
            </div>
          `).join("")}
        </div>
        <div class="panel" style="position:sticky; bottom:12px; z-index:20;">
          <button id="btn-save" class="btn btn-dodep">Сохранить изменения</button>
        </div>
      `;
      document.getElementById("btn-back").onclick = () => renderDashboard(user);
      document.getElementById("btn-copy").onclick = () => { navigator.clipboard.writeText(tgInvite); showToast("TG-ссылка скопирована"); };
      document.getElementById("btn-reset").onclick = async () => {
        if (!confirm("Сбросить весь прогресс?")) return;
        await apiFetch(`/api/my/advents/${slug}/reset`, { method: "POST" });
        showToast("Прогресс сброшен");
        renderEditor(user, slug);
      };
      document.getElementById("btn-save").onclick = async () => {
        const cells = Array.from(root.querySelectorAll("#cells-ed [data-pos]")).map((el) => {
          const lv = el.querySelector(".c-open").value;
          return {
            position: Number(el.dataset.pos),
            label: el.querySelector(".c-label").value.trim() || `День ${el.dataset.pos}`,
            open_at: lv ? new Date(lv).toISOString() : new Date().toISOString(),
            main_emoji: "",
            main_title: el.querySelector(".c-mt").value.trim(),
            main_desc: el.querySelector(".c-md").value.trim(),
            bonus_question: el.querySelector(".c-bq").value.trim(),
            bonus_hint: el.querySelector(".c-bh").value.trim(),
            bonus_answers: el.querySelector(".c-ba").value.split(",").map((s) => s.trim()).filter(Boolean),
            bonus_emoji: "",
            bonus_title: el.querySelector(".c-bt").value.trim(),
            bonus_desc: el.querySelector(".c-bd").value.trim(),
          };
        });
        const payload = {
          title: document.getElementById("f-title").value.trim() || "Адвент",
          subtitle: document.getElementById("f-sub").value.trim(),
          max_attempts: Number(document.getElementById("f-att").value) || 3,
          demo_mode: document.getElementById("f-demo").checked,
          cells,
        };
        const sr = await apiFetch(`/api/my/advents/${slug}`, {
          method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
        });
        if (sr.ok) showToast("Сохранено");
        else showToast("Ошибка сохранения");
      };
    }

    (async () => {
      const tgUser = await tryTelegramAutoAuth();
      if (tgUser) return renderDashboard(tgUser);
      const r = await apiFetch("/api/me");
      const d = await r.json();
      if (d.user) renderDashboard(d.user);
      else renderLogin();
    })();
    return;
  }

  // =========================================================
  // MODE 2: RECIPIENT / PREVIEW VIEW (?id=<slug>)
  // =========================================================
  const gridEl = document.getElementById("grid");
  const modalBackdrop = document.getElementById("modal-backdrop");
  const modalEl = document.getElementById("modal");
  const modalBody = document.getElementById("modal-body");
  const closeModal = () => { modalBackdrop.hidden = true; };
  document.getElementById("modal-close").onclick = closeModal;
  modalBackdrop.onclick = (e) => { if (e.target === modalBackdrop) closeModal(); };

  if (fromAdmin) {
    document.getElementById("preview-bar").hidden = false;
    document.getElementById("btn-back-admin").onclick = () => {
      window.location.href = `${cleanBase}?view=admin`;
    };
  }

  const fmt = (ms) => {
    if (ms <= 0) return "Открыть";
    const t = Math.floor(ms / 1000);
    const d = Math.floor(t / 86400), h = Math.floor((t % 86400) / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
    const p = (n) => String(n).padStart(2, "0");
    return d > 0 ? `${d}д ${p(h)}:${p(m)}` : `${p(h)}:${p(m)}:${p(s)}`;
  };

  function cellVisual(status, unlocked, pos) {
    if (status === "bonus_won") return { cls: "bonus-won", mark: "WIN", text: "Оба твои" };
    if (status === "claimed") return { cls: "claimed", mark: "OK", text: "Забрано" };
    if (status === "burned") return { cls: "burned", mark: "×", text: "Сгорело" };
    if (status === "opened" || status === "risking") return { cls: "opened", mark: String(pos), text: "ДОДЕП?" };
    if (unlocked) return { cls: "ready", mark: String(pos), text: "Открыть" };
    return { cls: "locked", mark: String(pos), text: "" };
  }

  if (slugParam) {
    let adv = null;
    let timeOffset = 0;
    const nowMs = () => Date.now() + timeOffset;
    const updCell = (u) => { const i = adv.cells.findIndex((x) => x.position === u.position); if (i >= 0) adv.cells[i] = u; };

    function renderRemoteGrid() {
      gridEl.innerHTML = "";
      let won = 0, bonus = 0, burned = 0;
      for (const c of adv.cells) {
        if (c.status === "claimed" || c.status === "bonus_won") won++;
        if (c.status === "bonus_won") bonus++;
        if (c.status === "burned") burned++;
        const unlocked = adv.demo_mode || nowMs() >= c.open_ts_ms;
        const v = cellVisual(c.status, unlocked, c.position);
        const st = v.cls === "locked" ? fmt(c.open_ts_ms - nowMs())
          : (c.status === "risking" ? `Попыток: ${adv.max_attempts - c.attempts_used}` : v.text);
        const btn = document.createElement("button");
        btn.className = `cell ${v.cls}`;
        btn.innerHTML = `<span class="cell-day">${esc(c.label)}</span><span class="cell-mark">${v.mark}</span><span class="cell-status" data-cd="${c.position}">${st}</span>`;
        btn.onclick = async () => {
          if (!unlocked) {
            btn.classList.remove("shake"); void btn.offsetWidth; btn.classList.add("shake");
            showToast(`Откроется через ${fmt(c.open_ts_ms - nowMs())}`);
            return;
          }
          if (c.status === "unopened") {
            const r = await apiFetch(`/api/advent/${slugParam}/cell/${c.position}/open`, { method: "POST" });
            if (!r.ok) { showToast("Ещё рано"); return; }
            c = await r.json(); updCell(c); renderRemoteGrid(); launchConfetti(45);
          }
          renderRemoteModal(c); modalBackdrop.hidden = false;
        };
        gridEl.appendChild(btn);
      }
      document.getElementById("stat-won").textContent = won;
      document.getElementById("stat-bonus").textContent = bonus;
      document.getElementById("stat-burned").textContent = burned;
    }

    function renderRemoteModal(c, fb = "") {
      const max = adv.max_attempts;
      if (c.status === "opened") {
        modalBody.innerHTML = `<div class="modal-eyebrow">${esc(c.label)} · Открыто</div>
          <h2>${esc(c.main_gift.title)}</h2><p>${esc(c.main_gift.description)}</p>
          <div class="risk-card"><b>Хочешь доп. подарок? Жми ДОДЕП.</b><br/>Угадаешь ответ — заберёшь ещё и <b>«${esc(c.bonus_meta.title)}»</b>.<br/>Но <b>${max} ошибки</b> — и <b>сгорят оба подарка.</b></div>
          <div class="actions"><button class="btn btn-dodep" id="b-risk">ДОДЕП</button><button class="btn btn-gold" id="b-claim">Забрать безопасно</button></div>`;
        document.getElementById("b-risk").onclick = async () => { const r = await apiFetch(`/api/advent/${slugParam}/cell/${c.position}/risk`, { method: "POST" }); c = await r.json(); updCell(c); renderRemoteGrid(); renderRemoteModal(c); };
        document.getElementById("b-claim").onclick = async () => { const r = await apiFetch(`/api/advent/${slugParam}/cell/${c.position}/claim`, { method: "POST" }); c = await r.json(); updCell(c); renderRemoteGrid(); launchConfetti(60); renderRemoteModal(c); };
      } else if (c.status === "risking") {
        modalBody.innerHTML = `<div class="modal-eyebrow">${esc(c.label)} · ДОДЕП</div>${livesHtml(c.attempts_used, max)}
          <div class="question">${esc(c.bonus_meta.question)}</div>${c.bonus_meta.hint ? `<div class="hint">${esc(c.bonus_meta.hint)}</div>` : ""}
          <input id="ans" class="answer-input" placeholder="Введи ответ..." autocomplete="off" />
          <div class="feedback">${esc(fb)}</div><div class="actions"><button class="btn btn-dodep" id="b-sub">Проверить ответ</button></div>`;
        const inp = document.getElementById("ans"); setTimeout(() => inp.focus(), 50);
        const submit = async () => {
          if (!inp.value.trim()) return;
          const r = await apiFetch(`/api/advent/${slugParam}/cell/${c.position}/answer`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ answer: inp.value }) });
          const d = await r.json(); c = d.cell; updCell(c); renderRemoteGrid();
          if (d.correct) { launchConfetti(140); renderRemoteModal(c); }
          else if (c.status === "burned") renderRemoteModal(c);
          else { modalEl.classList.remove("shake"); void modalEl.offsetWidth; modalEl.classList.add("shake"); renderRemoteModal(c, `Неправильно. Осталось попыток: ${max - c.attempts_used}`); }
        };
        document.getElementById("b-sub").onclick = submit;
        inp.addEventListener("keydown", (e) => { if (e.key === "Enter") submit(); });
      } else if (c.status === "claimed") {
        modalBody.innerHTML = `<div class="modal-eyebrow">${esc(c.label)}</div><h2>Подарок сохранён</h2>
          <div class="gift-box"><div class="gift-box-title">${esc(c.main_gift.title)}</div><p class="gift-box-desc">${esc(c.main_gift.description)}</p></div>
          <div class="actions"><button class="btn btn-gold" id="b-ok">Готово</button></div>`;
        document.getElementById("b-ok").onclick = closeModal;
      } else if (c.status === "bonus_won") {
        modalBody.innerHTML = `<div class="modal-eyebrow">${esc(c.label)} · Джекпот</div><h2>Ты угадала</h2><p>Оба подарка твои.</p>
          <div class="gift-box"><div class="gift-box-title">${esc(c.main_gift.title)}</div><p class="gift-box-desc">${esc(c.main_gift.description)}</p></div>
          <div class="gift-box bonus"><div class="gift-box-title">${esc(c.bonus_gift.title)}</div><p class="gift-box-desc">${esc(c.bonus_gift.description)}</p></div>
          <div class="actions"><button class="btn btn-gold" id="b-ok">Забрать оба</button></div>`;
        document.getElementById("b-ok").onclick = closeModal;
      } else if (c.status === "burned") {
        modalBody.innerHTML = `<div class="modal-eyebrow">${esc(c.label)} · Не повезло</div><h2>Оба подарка сгорели</h2>
          ${livesHtml(max, max)}
          <div class="gift-box burned"><div class="gift-box-title">3 ошибки подряд</div><p class="gift-box-desc">Таковы правила додепа. Оба подарка этой ячейки аннулированы.</p></div>
          <div class="actions"><button class="btn btn-ghost" id="b-ok">Понятно</button></div>`;
        document.getElementById("b-ok").onclick = closeModal;
      }
    }

    (async () => {
      await tryTelegramAutoAuth();
      const r = await apiFetch(`/api/advent/${slugParam}`);
      if (r.status === 403) { gridEl.innerHTML = `<div class="panel" style="grid-column:1/-1;text-align:center;font-weight:700;">Этот адвент приватный. Открой его через @${BOT_USERNAME}.</div>`; return; }
      if (!r.ok) { gridEl.innerHTML = `<div class="panel" style="grid-column:1/-1;text-align:center;font-weight:700;">Адвент не найден</div>`; return; }
      adv = await r.json();
      timeOffset = adv.server_time_ms - Date.now();
      document.title = adv.title;
      renderRemoteGrid();
      setInterval(() => {
        let need = false;
        for (const c of adv.cells) {
          if (c.status !== "unopened") continue;
          const el = document.querySelector(`[data-cd="${c.position}"]`);
          if (!el) continue;
          if (adv.demo_mode || nowMs() >= c.open_ts_ms) { if (el.closest(".cell")?.classList.contains("locked")) need = true; }
          else el.textContent = fmt(c.open_ts_ms - nowMs());
        }
        if (need) renderRemoteGrid();
      }, 1000);
    })();
    return;
  }

  // =========================================================
  // MODE 3: STATIC DEMO FROM config.js
  // =========================================================
  const cfg = window.ADVENT_CONFIG;
  const STORAGE_KEY = "advent_9_cells_state_v1";
  const MAX_ATTEMPTS = cfg.MAX_ATTEMPTS || 3;
  if (params.get("reset") === "1") {
    localStorage.removeItem(STORAGE_KEY);
    params.delete("reset");
    window.history.replaceState({}, "", window.location.pathname + (params.toString() ? "?" + params.toString() : ""));
  }
  let state = (() => { try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}"); } catch { return {}; } })();
  const saveState = () => localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  const getCS = (id) => (state[id] ||= { status: "unopened", attemptsUsed: 0 });
  const isUnl = (c) => cfg.DEMO_MODE || Date.now() >= new Date(c.openAt).getTime();
  const norm = (s) => (s || "").trim().toLowerCase().replace(/ё/g, "е");

  function renderLocalGrid() {
    gridEl.innerHTML = "";
    let won = 0, bonus = 0, burned = 0;
    for (const c of cfg.cells) {
      const cs = getCS(c.id);
      if (cs.status === "claimed" || cs.status === "bonus_won") won++;
      if (cs.status === "bonus_won") bonus++;
      if (cs.status === "burned") burned++;
      const unlocked = isUnl(c);
      const v = cellVisual(cs.status, unlocked, c.id);
      const st = v.cls === "locked" ? fmt(new Date(c.openAt).getTime() - Date.now())
        : (cs.status === "risking" ? `Попыток: ${MAX_ATTEMPTS - cs.attemptsUsed}` : v.text);
      const btn = document.createElement("button");
      btn.className = `cell ${v.cls}`;
      btn.innerHTML = `<span class="cell-day">${esc(c.label)}</span><span class="cell-mark">${v.mark}</span><span class="cell-status" data-cd="${c.id}">${st}</span>`;
      btn.onclick = () => {
        if (!unlocked) { btn.classList.remove("shake"); void btn.offsetWidth; btn.classList.add("shake"); showToast(`Откроется ${c.displayDate}`); return; }
        if (cs.status === "unopened") { cs.status = "opened"; saveState(); renderLocalGrid(); launchConfetti(45); }
        renderLocalModal(c); modalBackdrop.hidden = false;
      };
      gridEl.appendChild(btn);
    }
    document.getElementById("stat-won").textContent = won;
    document.getElementById("stat-bonus").textContent = bonus;
    document.getElementById("stat-burned").textContent = burned;
  }

  function renderLocalModal(c, fb = "") {
    const cs = getCS(c.id);
    if (cs.status === "opened") {
      modalBody.innerHTML = `<div class="modal-eyebrow">${esc(c.label)} · Открыто</div>
        <h2>${esc(c.mainGift.title)}</h2><p>${esc(c.mainGift.description)}</p>
        <div class="risk-card"><b>Хочешь доп. подарок? Жми ДОДЕП.</b><br/>Угадаешь ответ — заберёшь ещё и <b>«${esc(c.bonus.gift.title)}»</b>.<br/>Но <b>${MAX_ATTEMPTS} ошибки</b> — и <b>сгорят оба подарка.</b></div>
        <div class="actions"><button class="btn btn-dodep" id="b-risk">ДОДЕП</button><button class="btn btn-gold" id="b-claim">Забрать безопасно</button></div>`;
      document.getElementById("b-risk").onclick = () => { cs.status = "risking"; saveState(); renderLocalGrid(); renderLocalModal(c); };
      document.getElementById("b-claim").onclick = () => { cs.status = "claimed"; saveState(); renderLocalGrid(); launchConfetti(60); renderLocalModal(c); };
    } else if (cs.status === "risking") {
      modalBody.innerHTML = `<div class="modal-eyebrow">${esc(c.label)} · ДОДЕП</div>${livesHtml(cs.attemptsUsed, MAX_ATTEMPTS)}
        <div class="question">${esc(c.bonus.question)}</div>${c.bonus.hint ? `<div class="hint">${esc(c.bonus.hint)}</div>` : ""}
        <input id="ans" class="answer-input" placeholder="Введи ответ..." autocomplete="off" />
        <div class="feedback">${esc(fb)}</div><div class="actions"><button class="btn btn-dodep" id="b-sub">Проверить ответ</button></div>`;
      const inp = document.getElementById("ans"); setTimeout(() => inp.focus(), 50);
      const submit = () => {
        if (!norm(inp.value)) return;
        if (c.bonus.answers.map(norm).includes(norm(inp.value))) { cs.status = "bonus_won"; saveState(); renderLocalGrid(); launchConfetti(140); renderLocalModal(c); }
        else { cs.attemptsUsed++; saveState(); renderLocalGrid(); if (cs.attemptsUsed >= MAX_ATTEMPTS) { cs.status = "burned"; saveState(); renderLocalGrid(); renderLocalModal(c); } else { modalEl.classList.remove("shake"); void modalEl.offsetWidth; modalEl.classList.add("shake"); renderLocalModal(c, `Неправильно. Осталось попыток: ${MAX_ATTEMPTS - cs.attemptsUsed}`); } }
      };
      document.getElementById("b-sub").onclick = submit;
      inp.addEventListener("keydown", (e) => { if (e.key === "Enter") submit(); });
    } else if (cs.status === "claimed") {
      modalBody.innerHTML = `<div class="modal-eyebrow">${esc(c.label)}</div><h2>Подарок сохранён</h2>
        <div class="gift-box"><div class="gift-box-title">${esc(c.mainGift.title)}</div><p class="gift-box-desc">${esc(c.mainGift.description)}</p></div>
        <div class="actions"><button class="btn btn-gold" id="b-ok">Готово</button></div>`;
      document.getElementById("b-ok").onclick = closeModal;
    } else if (cs.status === "bonus_won") {
      modalBody.innerHTML = `<div class="modal-eyebrow">${esc(c.label)} · Джекпот</div><h2>Ты угадала</h2><p>Оба подарка твои.</p>
        <div class="gift-box"><div class="gift-box-title">${esc(c.mainGift.title)}</div><p class="gift-box-desc">${esc(c.mainGift.description)}</p></div>
        <div class="gift-box bonus"><div class="gift-box-title">${esc(c.bonus.gift.title)}</div><p class="gift-box-desc">${esc(c.bonus.gift.description)}</p></div>
        <div class="actions"><button class="btn btn-gold" id="b-ok">Забрать оба</button></div>`;
      document.getElementById("b-ok").onclick = closeModal;
    } else if (cs.status === "burned") {
      modalBody.innerHTML = `<div class="modal-eyebrow">${esc(c.label)} · Не повезло</div><h2>Оба подарка сгорели</h2>
        ${livesHtml(MAX_ATTEMPTS, MAX_ATTEMPTS)}
        <div class="gift-box burned"><div class="gift-box-title">3 ошибки подряд</div><p class="gift-box-desc">Таковы правила додепа. Оба подарка этой ячейки аннулированы.</p></div>
        <div class="actions"><button class="btn btn-ghost" id="b-ok">Понятно</button></div>`;
      document.getElementById("b-ok").onclick = closeModal;
    }
  }

  renderLocalGrid();
  setInterval(() => {
    let need = false;
    for (const c of cfg.cells) {
      if (getCS(c.id).status !== "unopened") continue;
      const el = document.querySelector(`[data-cd="${c.id}"]`);
      if (!el) continue;
      if (isUnl(c)) { if (el.closest(".cell")?.classList.contains("locked")) need = true; }
      else el.textContent = fmt(new Date(c.openAt).getTime() - Date.now());
    }
    if (need) renderLocalGrid();
  }, 1000);
})();
