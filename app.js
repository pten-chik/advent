(() => {
  const API_BASE = "https://138-124-53-60.sslip.io";
  const BOT_USERNAME = "adventosBot";
  const SESSION_KEY = "advent_auth_token_v1";

  // Sync colors dynamically with user's exact Telegram theme (supports custom themes!)
  function applyTelegramTheme() {
    try {
      const tg = window.Telegram && window.Telegram.WebApp;
      if (!tg) return;
      const rootStyle = document.documentElement.style;
      const tp = tg.themeParams || {};
      if (tg.colorScheme === "dark" || tg.colorScheme === "light") {
        document.documentElement.setAttribute("data-theme", tg.colorScheme);
      }
      if (tp.secondary_bg_color) rootStyle.setProperty("--tg-bg", tp.secondary_bg_color);
      else if (tp.bg_color) rootStyle.setProperty("--tg-bg", tp.bg_color);
      if (tp.bg_color) rootStyle.setProperty("--tg-card", tp.bg_color);
      if (tp.section_bg_color) rootStyle.setProperty("--tg-card", tp.section_bg_color);
      if (tp.secondary_bg_color) rootStyle.setProperty("--tg-card-soft", tp.secondary_bg_color);
      if (tp.text_color) rootStyle.setProperty("--tg-text", tp.text_color);
      if (tp.hint_color) rootStyle.setProperty("--tg-hint", tp.hint_color);
      if (tp.button_color) {
        rootStyle.setProperty("--tg-accent", tp.button_color);
        rootStyle.setProperty("--tg-accent-tint", `${tp.button_color}22`);
      }
      if (tp.button_text_color) rootStyle.setProperty("--tg-accent-text", tp.button_text_color);
      if (tp.section_separator_color) rootStyle.setProperty("--tg-sep", tp.section_separator_color);
      if (tp.destructive_text_color) rootStyle.setProperty("--tg-danger", tp.destructive_text_color);
      if (tg.setHeaderColor && tp.secondary_bg_color) tg.setHeaderColor(tp.secondary_bg_color);
      if (tg.setBackgroundColor && tp.secondary_bg_color) tg.setBackgroundColor(tp.secondary_bg_color);
    } catch {}
  }
  applyTelegramTheme();
  try {
    const tg = window.Telegram && window.Telegram.WebApp;
    if (tg && tg.onEvent) tg.onEvent("themeChanged", applyTelegramTheme);
  } catch {}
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

  const apiFetch = async (path, opts = {}) => {
    const headers = Object.assign({}, opts.headers || {});
    const tok = localStorage.getItem(SESSION_KEY);
    if (tok) headers["Authorization"] = `Bearer ${tok}`;
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 12000);
    try {
      return await fetch(`${API_BASE}${path}`, Object.assign({}, opts, { headers, credentials: "include", signal: ctrl.signal }));
    } finally {
      clearTimeout(t);
    }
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

  // Confetti disabled
  const launchConfetti = () => {};

  const preloadImage = (url) => {
    if (!url) return Promise.resolve();
    return new Promise((resolve) => {
      const img = new Image();
      const done = () => resolve();
      img.onload = done;
      img.onerror = done;
      setTimeout(done, 1200);
      img.src = url;
    });
  };

  const preloadCellPhotos = (c) => {
    const urls = [];
    if (c && c.main_gift && c.main_gift.photo) urls.push(`${API_BASE}${c.main_gift.photo}`);
    if (c && c.bonus_gift && c.bonus_gift.photo) urls.push(`${API_BASE}${c.bonus_gift.photo}`);
    return Promise.all(urls.map(preloadImage));
  };

  const eyebrowHtml = (left, right) =>
    `<div class="modal-eyebrow"><span class="l">${esc(left)}</span><span class="r">${esc(right)}</span></div>`;

  const giftCardHtml = (title, desc, photoUrl = "") => {
    const safeUrl = photoUrl ? esc(photoUrl) : "";
    const fullUrl = photoUrl ? esc(photoUrl.replace("/api/uploads/", "/api/uploads-full/")) : "";
    const bgLayers = safeUrl
      ? `<div class="gift-box-bg" style="background-image:url('${safeUrl}')"></div><div class="gift-box-veil"></div>`
      : "";
    const imgHtml = safeUrl ? `<img class="gift-photo" src="${safeUrl}" data-full="${fullUrl}" alt="" />` : "";
    return `
      <div class="gift-box${safeUrl ? "" : " no-photo"}">
        ${bgLayers}
        <div class="gift-box-inner">
          ${imgHtml}
          <div class="gift-box-text">
            <div class="gift-box-title">${esc(title)}</div>
            <p class="gift-box-desc">${esc(desc)}</p>
          </div>
        </div>
      </div>`;
  };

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
      const giftedList = data.gifted || [];
      const giftedHtml = giftedList.length ? `
        <div style="font-size:12px; font-weight:600; text-transform:uppercase; letter-spacing:0.04em; color:var(--tg-hint); margin:16px 4px 8px;">Доступные мне</div>
        ${giftedList.map((g) => `
          <div class="panel">
            <div class="row-between">
              <div>
                <div style="font-size:17px; font-weight:600;">${esc(g.title)}</div>
                <div style="font-size:12px; color:var(--tg-hint); margin-top:3px;">Получено: <b>${g.won}</b> из ${g.total_cells}</div>
              </div>
              <a class="btn btn-dodep btn-sm" href="${cleanBase}?id=${g.slug}">Открыть</a>
            </div>
          </div>
        `).join("")}
        <div style="font-size:12px; font-weight:600; text-transform:uppercase; letter-spacing:0.04em; color:var(--tg-hint); margin:16px 4px 8px;">Созданные мной</div>
      ` : "";
      const list = document.getElementById("adv-list");
      if (!data.advents.length) {
        list.innerHTML = `${giftedHtml}<div class="panel" style="text-align:center;font-weight:700;">Пока нет своих адвентов. Нажми «Новый».</div>`;
        return;
      }
      list.innerHTML = giftedHtml + data.advents.map((a) => {
        const tgInvite = `https://t.me/${BOT_USERNAME}?start=gift_${a.slug}`;
        const previewUrl = `${cleanBase}?id=${a.slug}&from=admin`;
        return `
          <div class="panel">
            <div class="row-between">
              <div>
                <div style="font-family:'Fredoka',sans-serif; font-size:19px; font-weight:700;">${esc(a.title)}</div>
                <div style="font-size:12px; color:var(--muted); margin-top:4px;">
                  Получено: <b>${a.won}</b> · Удвоено: <b>${a.bonus_won}</b> · Сгорело: <b>${a.burned}</b>
                  ${a.demo_mode ? " · <b>ТЕСТ</b>" : ""}
                </div>
              </div>
              <div class="row">
                <button class="btn btn-dodep btn-sm" data-edit="${a.slug}">Править</button>
                <a class="btn btn-ghost btn-sm" href="${previewUrl}">Превью</a>
                <button class="btn btn-tg btn-sm" data-copy="${tgInvite}">Поделиться</button>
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

      const modalBackdrop = document.getElementById("modal-backdrop");
      const modalBody = document.getElementById("modal-body");
      const closeModal = () => { const m = document.getElementById("modal"); if (m) m.classList.remove("shake"); modalBackdrop.hidden = true; };
      document.getElementById("modal-close").onclick = closeModal;
      modalBackdrop.onclick = (e) => { if (e.target === modalBackdrop) closeModal(); };

      async function saveAdventToServer(silent = false) {
        const payload = {
          title: adv.title || "Адвент",
          subtitle: adv.subtitle || "",
          max_attempts: Number(adv.max_attempts) || 3,
          demo_mode: !!adv.demo_mode,
          cells: adv.cells.map((c, idx) => ({
            position: idx + 1,
            label: c.label || `День ${idx + 1}`,
            open_at: c.open_at,
            main_emoji: "",
            main_title: c.main_title || "",
            main_desc: c.main_desc || "",
            main_photo: c.main_photo || "",
            bonus_question: c.bonus_question || "",
            bonus_hint: c.bonus_hint || "",
            bonus_answers: c.bonus_answers || [],
            bonus_emoji: "",
            bonus_title: c.bonus_title || "",
            bonus_desc: c.bonus_desc || "",
            bonus_photo: c.bonus_photo || "",
          })),
        };
        const sr = await apiFetch(`/api/my/advents/${slug}`, {
          method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
        });
        if (sr.ok) {
          if (!silent) showToast("Сохранено");
          return true;
        }
        let errMsg = `Ошибка сохранения (${sr.status})`;
        try {
          const ed = await sr.json();
          if (Array.isArray(ed.detail) && ed.detail.length) {
            const first = ed.detail[0];
            const field = Array.isArray(first.loc) ? first.loc.slice(1).join(".") : "";
            errMsg = `${sr.status}: ${field ? field + " — " : ""}${first.msg || "неверные данные"}`;
          } else if (typeof ed.detail === "string" && ed.detail) {
            errMsg = `${sr.status}: ${ed.detail}`;
          }
        } catch (_) {}
        showToast(errMsg);
        return false;
      }

      function shortDate(iso) {
        const d = new Date(iso);
        if (isNaN(d)) return "дата";
        const p = (n) => String(n).padStart(2, "0");
        return `${p(d.getDate())}.${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
      }

      function openSettingsModal() {
        modalBody.innerHTML = `
          <div class="modal-left">
            ${eyebrowHtml("Настройки", "Адвент")}
            <label class="lbl">Название</label>
            <input id="s-title" class="input" value="${esc(adv.title)}" />
            <label class="lbl">Описание</label>
            <textarea id="s-sub" class="textarea">${esc(adv.subtitle)}</textarea>
            <label class="lbl">Попыток на удвоение</label>
            <input id="s-att" type="number" min="1" max="5" class="input" value="${adv.max_attempts}" />
            <label class="toggle-row">
              <input id="s-demo" type="checkbox" ${adv.demo_mode ? "checked" : ""} />
              Режим теста (все ячейки открыты)
            </label>
            ${adv.has_recipient ? `<div class="gift-box no-photo" style="margin-top:10px;"><div class="gift-box-title">Получатель: ${esc(adv.recipient_name || "привязан")}</div><div class="gift-box-desc">Приватная ссылка привязана к этому аккаунту Telegram.</div></div>` : ""}
            <div class="actions" style="margin-top:14px;">
              <button id="s-save" class="btn btn-dodep">Сохранить</button>
              ${adv.has_recipient ? `<button id="s-unlink" class="btn btn-ghost">Отвязать получателя</button>` : ""}
              <button id="s-reset" class="btn btn-danger">Сбросить прогресс</button>
            </div>
          </div>
        `;
        modalBackdrop.hidden = false;
        document.getElementById("s-save").onclick = async () => {
          adv.title = document.getElementById("s-title").value.trim() || "Адвент";
          adv.subtitle = document.getElementById("s-sub").value.trim();
          adv.max_attempts = Number(document.getElementById("s-att").value) || 3;
          adv.demo_mode = document.getElementById("s-demo").checked;
          if (await saveAdventToServer()) { closeModal(); drawEditor(); }
        };
        const unlinkBtn = document.getElementById("s-unlink");
        if (unlinkBtn) {
          unlinkBtn.onclick = async () => {
            if (!confirm("Отвязать текущего получателя? После этого ссылку сможет активировать другой аккаунт.")) return;
            await apiFetch(`/api/my/advents/${slug}/unlink`, { method: "POST" });
            adv.has_recipient = false;
            adv.recipient_name = null;
            showToast("Получатель отвязан");
            openSettingsModal();
          };
        }
        document.getElementById("s-reset").onclick = async () => {
          if (!confirm("Сбросить весь прогресс?")) return;
          await apiFetch(`/api/my/advents/${slug}/reset`, { method: "POST" });
          showToast("Прогресс сброшен");
          closeModal();
        };
      }

      function openCellModal(idx) {
        const c = adv.cells[idx];
        const hasBonus = !!((c.bonus_question || "").trim() || (c.bonus_title || "").trim());
        modalBody.innerHTML = `
          <div class="modal-left">
            ${eyebrowHtml(`Ячейка ${idx + 1}`, "Редактор")}
            <div class="row-between" style="margin-bottom:8px;">
              <div style="display:flex; align-items:center; gap:6px;">
                <span id="e-label-view" style="font-size:17px; font-weight:600; color:var(--tg-text);">${esc(c.label)}</span>
                <button id="e-label-edit" type="button" title="Переименовать" style="border:none; background:var(--tg-accent-tint); color:var(--tg-accent); width:26px; height:26px; border-radius:8px; display:inline-flex; align-items:center; justify-content:center; cursor:pointer; padding:0;">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
                </button>
              </div>
              <div class="row" style="gap:6px;">
                ${idx > 0 ? `<button id="e-left" type="button" class="btn btn-ghost btn-sm" style="height:28px; padding:0 9px;" title="Сдвинуть левее">←</button>` : ""}
                ${idx < adv.cells.length - 1 ? `<button id="e-right" type="button" class="btn btn-ghost btn-sm" style="height:28px; padding:0 9px;" title="Сдвинуть правее">→</button>` : ""}
              </div>
            </div>
            <input id="e-label" class="input" value="${esc(c.label)}" hidden style="margin-bottom:8px;" />
            <label class="lbl">Когда откроется</label>
            <input id="e-open" type="datetime-local" class="input" value="${isoToLocal(c.open_at)}" />
            <label class="lbl">Содержимое ячейки</label>
            <input id="e-mt" class="input" value="${esc(c.main_title)}" placeholder="Название" />
            <label class="lbl">Описание</label>
            <textarea id="e-md" class="textarea" placeholder="Пара слов о содержимом">${esc(c.main_desc)}</textarea>
            <label class="lbl">Фото (необязательно)</label>
            <div class="upload-row">
              <label class="btn btn-ghost btn-sm" style="cursor:pointer;">
                Загрузить фото
                <input id="e-mfile" type="file" accept="image/*" hidden />
              </label>
              <button id="e-mclear" type="button" class="btn btn-danger btn-sm" ${c.main_photo ? "" : "hidden"}>Убрать</button>
            </div>
            <img id="e-mprev" class="upload-preview" src="${c.main_photo ? `${API_BASE}${c.main_photo}` : ""}" ${c.main_photo ? "" : "hidden"} alt="" />

            <label class="toggle-row">
              <input id="e-has-bonus" type="checkbox" ${hasBonus ? "checked" : ""} />
              Добавить доп. содержимое (рискнуть и удвоить)
            </label>

            <div id="e-bonus-box" ${hasBonus ? "" : "hidden"}>
              <label class="lbl">Вопрос</label>
              <input id="e-bq" class="input" value="${esc(c.bonus_question)}" placeholder="Где мы впервые гуляли?" />
              <div class="grid-2">
                <div><label class="lbl">Подсказка</label><input id="e-bh" class="input" value="${esc(c.bonus_hint)}" /></div>
                <div><label class="lbl">Ответы (через запятую)</label><input id="e-ba" class="input" value="${esc((c.bonus_answers || []).join(", "))}" /></div>
              </div>
              <label class="lbl">Доп. содержимое</label>
              <input id="e-bt" class="input" value="${esc(c.bonus_title)}" placeholder="Название" />
              <label class="lbl">Описание доп. содержимого</label>
              <textarea id="e-bd" class="textarea">${esc(c.bonus_desc)}</textarea>
              <label class="lbl">Фото доп. содержимого (необязательно)</label>
              <div class="upload-row">
                <label class="btn btn-ghost btn-sm" style="cursor:pointer;">
                  Загрузить фото
                  <input id="e-bfile" type="file" accept="image/*" hidden />
                </label>
                <button id="e-bclear" type="button" class="btn btn-danger btn-sm" ${c.bonus_photo ? "" : "hidden"}>Убрать</button>
              </div>
              <img id="e-bprev" class="upload-preview" src="${c.bonus_photo ? `${API_BASE}${c.bonus_photo}` : ""}" ${c.bonus_photo ? "" : "hidden"} alt="" />
            </div>

            <div class="actions" style="margin-top:14px;">
              <button id="e-save" class="btn btn-dodep">Сохранить ячейку</button>
              ${adv.cells.length > 1 ? `<button id="e-del" class="btn btn-danger">Удалить ячейку</button>` : ""}
            </div>
          </div>
        `;
        modalBackdrop.hidden = false;
        const cb = document.getElementById("e-has-bonus");
        const box = document.getElementById("e-bonus-box");
        cb.onchange = () => { box.hidden = !cb.checked; };

        // Optional inline label rename via pencil button
        const lblView = document.getElementById("e-label-view");
        const lblInp = document.getElementById("e-label");
        const lblBtn = document.getElementById("e-label-edit");
        lblBtn.onclick = () => {
          lblInp.hidden = false;
          lblView.hidden = true;
          lblBtn.hidden = true;
          lblInp.focus();
          lblInp.select();
        };

        // Reorder left / right
        const moveLeft = document.getElementById("e-left");
        if (moveLeft) {
          moveLeft.onclick = async () => {
            [adv.cells[idx - 1], adv.cells[idx]] = [adv.cells[idx], adv.cells[idx - 1]];
            if (await saveAdventToServer()) { drawEditor(); openCellModal(idx - 1); }
          };
        }
        const moveRight = document.getElementById("e-right");
        if (moveRight) {
          moveRight.onclick = async () => {
            [adv.cells[idx], adv.cells[idx + 1]] = [adv.cells[idx + 1], adv.cells[idx]];
            if (await saveAdventToServer()) { drawEditor(); openCellModal(idx + 1); }
          };
        }

        let mainPhoto = c.main_photo || "";
        let bonusPhoto = c.bonus_photo || "";
        const wireUpload = (fileId, prevId, clearId, setter) => {
          const inp = document.getElementById(fileId);
          const prev = document.getElementById(prevId);
          const clr = document.getElementById(clearId);
          inp.onchange = async () => {
            const f = inp.files && inp.files[0];
            if (!f) return;
            const fd = new FormData();
            fd.append("file", f);
            showToast("Загружаю фото...");
            const ur = await apiFetch("/api/upload", { method: "POST", body: fd });
            if (!ur.ok) { showToast("Не удалось загрузить (макс. 5 МБ)"); return; }
            const ud = await ur.json();
            setter(ud.url);
            prev.src = `${API_BASE}${ud.url}`;
            prev.hidden = false;
            clr.hidden = false;
            showToast("Фото загружено");
          };
          clr.onclick = () => { setter(""); prev.hidden = true; prev.src = ""; clr.hidden = true; inp.value = ""; };
        };
        wireUpload("e-mfile", "e-mprev", "e-mclear", (u) => { mainPhoto = u; });
        wireUpload("e-bfile", "e-bprev", "e-bclear", (u) => { bonusPhoto = u; });

        document.getElementById("e-save").onclick = async () => {
          const lv = document.getElementById("e-open").value;
          c.label = document.getElementById("e-label").value.trim() || `День ${idx + 1}`;
          c.open_at = lv ? new Date(lv).toISOString() : c.open_at;
          c.main_title = document.getElementById("e-mt").value.trim();
          c.main_desc = document.getElementById("e-md").value.trim();
          c.main_photo = mainPhoto;
          if (cb.checked) {
            const qVal = document.getElementById("e-bq").value.trim();
            const ansArr = document.getElementById("e-ba").value.split(",").map((s) => s.trim()).filter(Boolean);
            if (!qVal || !ansArr.length) {
              showToast("Для удвоения укажи вопрос и хотя бы один ответ");
              return;
            }
            c.bonus_question = qVal;
            c.bonus_hint = document.getElementById("e-bh").value.trim();
            c.bonus_answers = ansArr;
            c.bonus_title = document.getElementById("e-bt").value.trim();
            c.bonus_desc = document.getElementById("e-bd").value.trim();
            c.bonus_photo = bonusPhoto;
          } else {
            c.bonus_question = ""; c.bonus_hint = ""; c.bonus_answers = []; c.bonus_title = ""; c.bonus_desc = ""; c.bonus_photo = "";
          }
          if (await saveAdventToServer()) { closeModal(); drawEditor(); }
        };

        const delBtn = document.getElementById("e-del");
        if (delBtn) {
          delBtn.onclick = async () => {
            if (!confirm("Удалить эту ячейку?")) return;
            adv.cells.splice(idx, 1);
            if (await saveAdventToServer()) { closeModal(); drawEditor(); }
          };
        }
      }

      function drawEditor() {
        root.innerHTML = `
          <div class="row-between" style="margin-bottom:16px;">
            <button id="btn-back" class="btn btn-ghost btn-sm">Назад</button>
            <div class="row">
              <button id="btn-settings" class="btn btn-ghost btn-sm">Настройки</button>
              <a class="btn btn-ghost btn-sm" href="${previewUrl}">Превью</a>
              <button id="btn-copy" class="btn btn-tg btn-sm">Поделиться</button>
            </div>
          </div>
          <div style="text-align:center; margin-bottom:18px;">
            <div style="font-family:'Fredoka',sans-serif; font-size:24px; font-weight:700; color:var(--text);">${esc(adv.title)}</div>
            <div style="font-size:12.5px; color:var(--muted); margin-top:4px;">Нажми на ячейку, чтобы изменить содержимое</div>
          </div>
          <section class="grid" id="ed-grid"></section>
        `;
        document.getElementById("btn-back").onclick = () => renderDashboard(user);
        document.getElementById("btn-settings").onclick = openSettingsModal;
        document.getElementById("btn-copy").onclick = () => {
          navigator.clipboard.writeText(tgInvite);
          showToast("TG-ссылка скопирована");
        };

        const eg = document.getElementById("ed-grid");
        adv.cells.forEach((c, idx) => {
          const hasB = !!((c.bonus_question || "").trim() && (c.bonus_title || "").trim());
          const b = document.createElement("button");
          b.type = "button";
          b.className = `cell ${hasB ? "bonus-won" : "ready"}`;
          b.innerHTML = `
            <span class="cell-day">${esc(c.label)}</span>
            <span class="cell-mark">${idx + 1}</span>
            <span class="cell-status">${shortDate(c.open_at)}</span>
          `;
          b.onclick = () => openCellModal(idx);
          eg.appendChild(b);
        });

        if (adv.cells.length < 31) {
          const addBtn = document.createElement("button");
          addBtn.type = "button";
          addBtn.className = "cell cell-add";
          addBtn.innerHTML = `<span class="plus">+</span><span class="cell-status">Добавить</span>`;
          addBtn.onclick = async () => {
            const last = adv.cells[adv.cells.length - 1];
            const nextDt = last ? new Date(new Date(last.open_at).getTime() + 86400000) : new Date(Date.now() + 86400000);
            const n = adv.cells.length + 1;
            adv.cells.push({
              position: n,
              label: `День ${n}`,
              open_at: nextDt.toISOString(),
              main_emoji: "",
              main_title: "Новая ячейка",
              main_desc: "",
              bonus_question: "",
              bonus_hint: "",
              bonus_answers: [],
              bonus_emoji: "",
              bonus_title: "",
              bonus_desc: "",
            });
            if (await saveAdventToServer(true)) {
              drawEditor();
              openCellModal(n - 1);
            }
          };
          eg.appendChild(addBtn);
        }
      }

      drawEditor();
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
  const closeModal = () => { const m = document.getElementById("modal"); if (m) m.classList.remove("shake"); modalBackdrop.hidden = true; };
  document.getElementById("modal-close").onclick = closeModal;
  modalBackdrop.onclick = (e) => { if (e.target === modalBackdrop) closeModal(); };

  // Fullscreen photo lightbox
  const lightbox = document.getElementById("lightbox");
  const lightboxImg = document.getElementById("lightbox-img");
  lightbox.onclick = () => { lightbox.hidden = true; lightboxImg.src = ""; };
  modalBody.addEventListener("click", (e) => {
    const img = e.target.closest(".gift-photo");
    if (img && img.src) {
      // Show fast preview instantly, then swap seamlessly to full original if available
      lightboxImg.src = img.src;
      lightbox.hidden = false;
      const fullUrl = img.dataset.full;
      if (fullUrl && fullUrl !== img.src) {
        const hi = new Image();
        hi.onload = () => { if (!lightbox.hidden) lightboxImg.src = fullUrl; };
        hi.src = fullUrl;
      }
    }
  });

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
    if (status === "bonus_won") return { cls: "done", mark: String(pos), text: "Получено" };
    if (status === "claimed") return { cls: "done", mark: String(pos), text: "Получено" };
    if (status === "burned") return { cls: "done-muted", mark: String(pos), text: "Сгорело" };
    if (status === "opened" || status === "risking") return { cls: "opened", mark: String(pos), text: "Открыто" };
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
          if (btn.classList.contains("busy")) return;
          let cellObj = c;
          const isNowUnlocked = adv.demo_mode || nowMs() >= cellObj.open_ts_ms;
          if (!isNowUnlocked) {
            btn.classList.remove("shake"); void btn.offsetWidth; btn.classList.add("shake");
            showToast(`Откроется через ${fmt(cellObj.open_ts_ms - nowMs())}`);
            return;
          }
          const isFirstOpen = cellObj.status === "unopened";
          if (isFirstOpen) {
            btn.classList.add("busy", "opening");
            try {
              let r = await apiFetch(`/api/advent/${slugParam}/cell/${cellObj.position}/open`, { method: "POST" });
              if (r.status === 403 && nowMs() >= cellObj.open_ts_ms) {
                await new Promise((res) => setTimeout(res, 1500));
                r = await apiFetch(`/api/advent/${slugParam}/cell/${cellObj.position}/open`, { method: "POST" });
              }
              if (!r.ok) { showToast("Подожди секунду и нажми ещё раз"); return; }
              cellObj = await r.json();
              const hasB = !!(cellObj.has_bonus && cellObj.bonus_meta && cellObj.bonus_meta.question);
              if (!hasB && cellObj.status === "opened") {
                // Optimistically show as claimed immediately; sync to server in background
                cellObj.status = "claimed";
                apiFetch(`/api/advent/${slugParam}/cell/${cellObj.position}/claim`, { method: "POST" }).catch(() => {});
              }
              updCell(cellObj);
              renderRemoteGrid();
              renderRemoteModal(cellObj);
              modalBackdrop.hidden = false;
            } catch {
              showToast("Слабый интернет, попробуй ещё раз");
            } finally {
              btn.classList.remove("busy", "opening");
            }
          } else {
            // Instant 0ms open for already-opened cells
            renderRemoteModal(cellObj);
            modalBackdrop.hidden = false;
          }
        };
        gridEl.appendChild(btn);
      }
      const elW = document.getElementById("stat-won");
      const elB = document.getElementById("stat-bonus");
      const elR = document.getElementById("stat-burned");
      if (elW) elW.textContent = won;
      if (elB) elB.textContent = bonus;
      if (elR) elR.textContent = burned;
    }

    function renderSandboxGrid(normPrev) {
      gridEl.innerHTML = "";
      for (const c of adv.cells) {
        const v = cellVisual(c.status, true, c.position);
        const st = c.status === "risking" ? `Попыток: ${adv.max_attempts - c.attempts_used}` : v.text;
        const btn = document.createElement("button");
        btn.className = `cell ${v.cls}`;
        btn.innerHTML = `<span class="cell-day">${esc(c.label)}</span><span class="cell-mark">${v.mark}</span><span class="cell-status">${st}</span>`;
        btn.onclick = () => {
          if (c.status === "unopened") {
            c.status = c.has_bonus ? "opened" : "claimed";
            renderSandboxGrid(normPrev);
          }
          renderSandboxModal(c, "", normPrev);
          modalBackdrop.hidden = false;
        };
        gridEl.appendChild(btn);
      }
    }

    function renderSandboxModal(c, fb, normPrev) {
      const max = adv.max_attempts;
      if (c.status === "opened") {
        const mUrl = c.main_gift.photo ? `${API_BASE}${c.main_gift.photo}` : "";
        modalBody.innerHTML = `${eyebrowHtml(c.label, "Открыто")}
          ${giftCardHtml(c.main_gift.title, c.main_gift.description, mUrl)}
          <div class="actions">
            <button class="btn btn-dodep" id="b-risk">Рискнуть и удвоить</button>
            <button class="btn btn-gold" id="b-claim">Забрать безопасно</button>
          </div>`;
        document.getElementById("b-risk").onclick = () => { c.status = "risking"; renderSandboxGrid(normPrev); renderSandboxModal(c, "", normPrev); };
        document.getElementById("b-claim").onclick = () => { c.status = "claimed"; renderSandboxGrid(normPrev); renderSandboxModal(c, "", normPrev); };
      } else if (c.status === "risking") {
        modalBody.innerHTML = `${eyebrowHtml(c.label, "Удвоение")}${livesHtml(c.attempts_used, max)}
          <div class="question">${esc(c.bonus_meta.question)}</div>${c.bonus_meta.hint ? `<div class="hint">${esc(c.bonus_meta.hint)}</div>` : ""}
          <input id="ans" class="answer-input" placeholder="Введи ответ..." autocomplete="off" />
          <div class="feedback">${esc(fb)}</div><div class="actions"><button class="btn btn-dodep" id="b-sub">Проверить ответ</button></div>`;
        const inp = document.getElementById("ans"); setTimeout(() => inp.focus(), 50);
        const submit = () => {
          const val = normPrev(inp.value);
          if (!val) return;
          if (c._answers.includes(val)) { c.status = "bonus_won"; renderSandboxGrid(normPrev); renderSandboxModal(c, "", normPrev); }
          else {
            c.attempts_used += 1;
            if (c.attempts_used >= max) { c.status = "burned"; renderSandboxGrid(normPrev); renderSandboxModal(c, "", normPrev); }
            else { modalEl.classList.remove("shake"); void modalEl.offsetWidth; modalEl.classList.add("shake"); renderSandboxGrid(normPrev); renderSandboxModal(c, `Неправильно. Осталось попыток: ${max - c.attempts_used}`, normPrev); }
          }
        };
        document.getElementById("b-sub").onclick = submit;
        inp.addEventListener("keydown", (e) => { if (e.key === "Enter") submit(); });
      } else {
        renderRemoteModal(c, fb);
      }
    }

    function renderRemoteModal(c, fb = "") {
      const max = adv.max_attempts;
      if (c.status === "opened") {
        const hasB = !!(c.has_bonus && c.bonus_meta && c.bonus_meta.question);
        const mUrl = c.main_gift.photo ? `${API_BASE}${c.main_gift.photo}` : "";
        modalBody.innerHTML = `${eyebrowHtml(c.label, "Открыто")}
          ${giftCardHtml(c.main_gift.title, c.main_gift.description, mUrl)}
          <div class="actions">
            ${hasB ? `<button class="btn btn-dodep" id="b-risk">Рискнуть и удвоить</button>` : ""}
            <button class="btn ${hasB ? "btn-gold" : "btn-ghost"}" id="b-claim">${hasB ? "Забрать безопасно" : "Закрыть"}</button>
          </div>`;
        const bRisk = document.getElementById("b-risk");
        const bClaim = document.getElementById("b-claim");
        if (bRisk) bRisk.onclick = async () => {
          bRisk.disabled = true; bClaim.disabled = true;
          try {
            const r = await apiFetch(`/api/advent/${slugParam}/cell/${c.position}/risk`, { method: "POST" });
            if (!r.ok) throw new Error();
            c = await r.json(); updCell(c); renderRemoteGrid(); renderRemoteModal(c);
          } catch { bRisk.disabled = false; bClaim.disabled = false; showToast("Слабый интернет, попробуй ещё раз"); }
        };
        bClaim.onclick = async () => {
          if (bRisk) bRisk.disabled = true; bClaim.disabled = true;
          try {
            const r = await apiFetch(`/api/advent/${slugParam}/cell/${c.position}/claim`, { method: "POST" });
            if (!r.ok) throw new Error();
            c = await r.json(); updCell(c); renderRemoteGrid();
            if (hasB) renderRemoteModal(c); else closeModal();
          } catch { if (bRisk) bRisk.disabled = false; bClaim.disabled = false; showToast("Слабый интернет, попробуй ещё раз"); }
        };
      } else if (c.status === "risking") {
        modalBody.innerHTML = `${eyebrowHtml(c.label, "Удвоение")}${livesHtml(c.attempts_used, max)}
          <div class="question">${esc(c.bonus_meta.question)}</div>${c.bonus_meta.hint ? `<div class="hint">${esc(c.bonus_meta.hint)}</div>` : ""}
          <input id="ans" class="answer-input" placeholder="Введи ответ..." autocomplete="off" />
          <div class="feedback">${esc(fb)}</div><div class="actions"><button class="btn btn-dodep" id="b-sub">Проверить ответ</button></div>`;
        const inp = document.getElementById("ans");
        const subBtn = document.getElementById("b-sub");
        setTimeout(() => inp.focus(), 50);
        const submit = async () => {
          if (!inp.value.trim() || subBtn.disabled) return;
          subBtn.disabled = true;
          const oldTxt = subBtn.textContent;
          subBtn.textContent = "Проверяем...";
          try {
            const r = await apiFetch(`/api/advent/${slugParam}/cell/${c.position}/answer`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ answer: inp.value }) });
            if (!r.ok) throw new Error();
            const d = await r.json(); c = d.cell; updCell(c); renderRemoteGrid();
            if (d.correct) { renderRemoteModal(c); }
            else if (c.status === "burned") renderRemoteModal(c);
            else { modalEl.classList.remove("shake"); void modalEl.offsetWidth; modalEl.classList.add("shake"); renderRemoteModal(c, `Неправильно. Осталось попыток: ${max - c.attempts_used}`); }
          } catch {
            subBtn.disabled = false;
            subBtn.textContent = oldTxt;
            showToast("Слабый интернет, попробуй ещё раз");
          }
        };
        subBtn.onclick = submit;
        inp.addEventListener("keydown", (e) => { if (e.key === "Enter") submit(); });
      } else if (c.status === "claimed") {
        const mUrl = c.main_gift.photo ? `${API_BASE}${c.main_gift.photo}` : "";
        modalBody.innerHTML = `${eyebrowHtml(c.label, "Сохранено")}<h2>Содержимое сохранено</h2>
          ${giftCardHtml(c.main_gift.title, c.main_gift.description, mUrl)}
          <div class="actions"><button class="btn btn-ghost" id="b-ok">Закрыть</button></div>`;
        document.getElementById("b-ok").onclick = closeModal;
      } else if (c.status === "bonus_won") {
        const mUrl = c.main_gift.photo ? `${API_BASE}${c.main_gift.photo}` : "";
        const bUrl = c.bonus_gift && c.bonus_gift.photo ? `${API_BASE}${c.bonus_gift.photo}` : "";
        modalBody.innerHTML = `${eyebrowHtml(c.label, "Удвоено")}<h2>Верный ответ</h2><p>Открыты обе части ячейки.</p>
          ${giftCardHtml(c.main_gift.title, c.main_gift.description, mUrl)}
          ${giftCardHtml(c.bonus_gift.title, c.bonus_gift.description, bUrl)}
          <div class="actions"><button class="btn btn-ghost" id="b-ok">Закрыть</button></div>`;
        document.getElementById("b-ok").onclick = closeModal;
      } else if (c.status === "burned") {
        const errWord = max === 1 ? "ошибка" : (max >= 2 && max <= 4 ? "ошибки" : "ошибок");
        modalBody.innerHTML = `${eyebrowHtml(c.label, "Не повезло")}<h2>Содержимое сгорело</h2>
          ${livesHtml(max, max)}
          <div class="gift-box burned"><div class="gift-box-title">${max} ${errWord} подряд</div><p class="gift-box-desc">Основное и дополнительное содержимое этой ячейки аннулировано.</p></div>
          <div class="actions"><button class="btn btn-ghost" id="b-ok">Закрыть</button></div>`;
        document.getElementById("b-ok").onclick = closeModal;
      }
    }

    (async () => {
      await tryTelegramAutoAuth();
      if (fromAdmin) {
        // Pure sandbox preview: never writes to live progress or sends TG notifications
        const pr = await apiFetch(`/api/my/advents/${slugParam}`);
        if (pr.ok) {
          const raw = await pr.json();
          const normPrev = (s) => (s || "").trim().toLowerCase().replace(/ё/g, "е").replace(/[^\w\s]/g, "").replace(/\s+/g, " ").trim();
          adv = {
            slug: raw.slug,
            title: raw.title,
            subtitle: raw.subtitle,
            demo_mode: true,
            max_attempts: raw.max_attempts || 3,
            cells: raw.cells.map((c) => {
              const hasB = !!(c.bonus_question && c.bonus_question.trim() && (c.bonus_answers || []).length && ((c.bonus_title || "").trim() || (c.bonus_photo || "").trim()));
              return {
                position: c.position,
                label: c.label,
                open_at: c.open_at,
                open_ts_ms: new Date(c.open_at).getTime(),
                unlocked: true,
                status: "unopened",
                attempts_used: 0,
                main_gift: { title: c.main_title, description: c.main_desc, photo: c.main_photo || "" },
                has_bonus: hasB,
                bonus_meta: hasB ? { question: c.bonus_question, hint: c.bonus_hint } : null,
                bonus_gift: { title: c.bonus_title, description: c.bonus_desc, photo: c.bonus_photo || "" },
                _answers: (c.bonus_answers || []).map(normPrev),
              };
            }),
          };
          const tag = document.querySelector(".preview-tag");
          if (tag) tag.textContent = "Песочница · не сохраняется";
          document.title = adv.title;
          renderSandboxGrid(normPrev);
          return;
        }
      }

      const r = await apiFetch(`/api/advent/${slugParam}`);
      if (r.status === 403) { gridEl.innerHTML = `<div class="panel" style="grid-column:1/-1;text-align:center;font-weight:700;">Этот адвент приватный. Открой его через @${BOT_USERNAME}.</div>`; return; }
      if (!r.ok) { gridEl.innerHTML = `<div class="panel" style="grid-column:1/-1;text-align:center;font-weight:700;">Адвент не найден</div>`; return; }
      adv = await r.json();
      timeOffset = adv.server_time_ms - Date.now();
      document.title = adv.title;
      renderRemoteGrid();
      // Silently warm browser cache for already-opened cell photos (zero flash on tap)
      adv.cells.forEach((c) => { if (c.status !== "unopened") preloadCellPhotos(c); });
      // Subtle, unobtrusive link to author dashboard / gifted list
      if (!document.getElementById("subtle-admin-link")) {
        const nav = document.createElement("div");
        nav.id = "subtle-admin-link";
        nav.style.cssText = "text-align:center; margin-top:26px;";
        nav.innerHTML = `<a href="${cleanBase}?view=admin" style="font-size:12.5px; font-weight:500; color:var(--tg-hint); text-decoration:none; opacity:0.78;">Создать свой адвент</a>`;
        document.getElementById("advent-root").appendChild(nav);
      }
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
  // MODE 3: CLEAN LANDING (auto-opens dashboard if logged in)
  // =========================================================
  (async () => {
    const goSmart = async () => {
      try {
        const mr = await apiFetch("/api/my/advents");
        if (mr.ok) {
          const md = await mr.json();
          if (md.gifted && md.gifted.length > 0) {
            window.location.replace(`${cleanBase}?id=${md.gifted[0].slug}`);
            return true;
          }
          window.location.replace(`${cleanBase}?view=admin`);
          return true;
        }
      } catch {}
      return false;
    };

    const tgUser = await tryTelegramAutoAuth();
    if (tgUser && (await goSmart())) return;
    try {
      const r = await apiFetch("/api/me");
      if (r.ok) {
        const d = await r.json();
        if (d.user && (await goSmart())) return;
      }
    } catch {}

    document.getElementById("advent-root").hidden = true;
    const landRoot = document.getElementById("admin-root");
    landRoot.hidden = false;
    landRoot.innerHTML = `
      <div style="min-height: 76vh; display: flex; align-items: center; justify-content: center;">
        <div class="panel" style="width: 100%; text-align: center; padding: 28px 20px;">
          <h1 style="margin: 0 0 8px;">Адвент</h1>
          <p style="margin: 0 0 22px; font-size: 15px; line-height: 1.45; color: var(--tg-hint);">
            Создай приватный адвент с таймером,<br/>фото и шансом удвоить содержимое ячейки.
          </p>
          <div class="actions">
            <a class="btn btn-dodep" href="${cleanBase}?view=admin">Создать свой адвент</a>
            <a class="btn btn-ghost" href="https://t.me/${BOT_USERNAME}" target="_blank" rel="noopener">Открыть в @${BOT_USERNAME}</a>
          </div>
        </div>
      </div>
    `;
  })();
})();
