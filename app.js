(function () {
  const cfg = window.AI_OFFICE_CONFIG || {};
  const BASE = (cfg.RELAY_BASE_URL || "").replace(/\/$/, "");
  const SESSION_KEY = "ai_office_session_token";
  const USER_KEY = "ai_office_user_email";
  const MODE_KEY = "ai_office_room_mode";
  const TURNS_KEY = "ai_office_meeting_turns";
  const HIDDEN_BEFORE_KEY = "ai_office_hidden_before";

  const loginView = document.getElementById("login-view");
  const appView = document.getElementById("app-view");
  const loginError = document.getElementById("login-error");
  const userEmailBadge = document.getElementById("user-email-badge");

  const directiveInput = document.getElementById("directive-input");
  const directiveList = document.getElementById("directive-list");
  const directiveStatus = document.getElementById("directive-status");

  const roomFeed = document.getElementById("room-feed");
  const roomInput = document.getElementById("room-input");
  const roomStatus = document.getElementById("room-status");
  const modeSingle = document.getElementById("mode-single");
  const modeMeeting = document.getElementById("mode-meeting");
  const turnPills = document.getElementById("turn-pills");
  const composerHint = document.getElementById("composer-hint");

  let directiveTimer = null;
  let roomTimer = null;

  function getToken() {
    return sessionStorage.getItem(SESSION_KEY) || "";
  }

  function setSession(token, email) {
    sessionStorage.setItem(SESSION_KEY, token);
    sessionStorage.setItem(USER_KEY, email || "");
  }

  function clearSession() {
    sessionStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(USER_KEY);
  }

  function logoutToGate(msg) {
    clearSession();
    stopPolling();
    appView.hidden = true;
    loginView.hidden = false;
    if (msg) {
      loginError.textContent = msg;
      loginError.hidden = false;
    } else {
      loginError.hidden = true;
    }
  }

  async function api(path, options) {
    const token = getToken();
    const res = await fetch(`${BASE}${path}`, {
      ...(options || {}),
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...((options && options.headers) || {}),
      },
    });
    if (res.status === 401) {
      logoutToGate("세션이 만료되었습니다. 다시 로그인해 주세요.");
      throw new Error("Unauthorized");
    }
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || `HTTP ${res.status}`);
    }
    return res.json();
  }

  function getMode() {
    return sessionStorage.getItem(MODE_KEY) === "meeting" ? "meeting" : "single";
  }

  function getTurns() {
    const n = parseInt(sessionStorage.getItem(TURNS_KEY) || "4", 10);
    return [4, 6, 8].includes(n) ? n : 4;
  }

  function syncComposerUI() {
    const mode = getMode();
    const turns = getTurns();
    const isMeeting = mode === "meeting";
    modeSingle.classList.toggle("active", !isMeeting);
    modeMeeting.classList.toggle("active", isMeeting);
    turnPills.hidden = !isMeeting;

    document.querySelectorAll(".pill-btn").forEach((btn) => {
      btn.classList.toggle("active", Number(btn.dataset.turns) === turns);
    });

    if (isMeeting) {
      composerHint.textContent = `피클 AI ↔ 메타 뮤즈 ${turns}턴 자동 회의를 시작합니다.`;
      roomInput.placeholder = `${turns}턴 자동 회의 주제를 입력하세요.`;
    } else {
      composerHint.textContent = "뮤즈에게 1회 질문을 보냅니다.";
      roomInput.placeholder = "채팅방에 보낼 1회 질문을 입력하세요.";
    }
  }

  function stripFirstTurnPrefix(text) {
    return String(text || "").replace(/^\[자동 회의\s+\d+\/\d+\]\s*주제:\s*/, "");
  }

  function renderDirectives(items) {
    const singles = items.filter((it) => (it.max_turns || 1) === 1).slice().reverse();
    directiveList.innerHTML = "";
    if (!singles.length) {
      directiveList.innerHTML = `<div class="status-text">아직 보낸 지시가 없습니다.</div>`;
      return;
    }

    const toAck = [];
    for (const it of singles) {
      if (it.status === "done" && !it.acked) {
        toAck.push(it.id);
      }
      const el = document.createElement("div");
      el.className = "directive-item";
      const targetName = it.source === "pickle" ? "피클 AI" : "메타 뮤즈";
      const badge = it.status === "done" ? "완료" : "대기 중";
      el.innerHTML = `
        <div class="directive-meta">
          <span>${targetName} · ${badge}</span>
          <span>${new Date(it.created_at).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" })}</span>
        </div>
        <div class="directive-q"></div>
        ${it.reply ? `<div class="directive-a"></div>` : `<div class="status-text">답변 대기 중...</div>`}
      `;
      el.querySelector(".directive-q").textContent = it.message;
      if (it.reply) {
        el.querySelector(".directive-a").textContent = it.reply;
      }
      directiveList.appendChild(el);
    }

    if (toAck.length) {
      api("/api/muse-chat/ack", {
        method: "POST",
        body: JSON.stringify({ ids: toAck }),
      }).catch(() => {});
    }
  }

  function renderRoom(items) {
    const hiddenBefore = sessionStorage.getItem(HIDDEN_BEFORE_KEY) || "";
    const visible = hiddenBefore ? items.filter((it) => it.created_at > hiddenBefore) : items;
    roomFeed.innerHTML = "";

    let hasPending = false;
    for (const it of visible) {
      if (it.status === "pending") hasPending = true;
      const turnIdx = it.turn_index || 1;
      const maxTurns = it.max_turns || 1;
      const isMeeting = maxTurns >= 2;
      const aiType = it.source === "pickle" ? "pickle" : "muse";
      const aiLabel = aiType === "pickle" ? "피클 AI" : "메타 뮤즈";
      const aiShort = aiType === "pickle" ? "ㅍ" : "M";

      if (turnIdx === 1) {
        const meRow = document.createElement("div");
        meRow.className = "msg-row me";
        meRow.innerHTML = `
          <div class="msg-sender">
            <span>민재</span>
            ${isMeeting ? `<span class="turn-badge">회의 ${turnIdx}/${maxTurns}</span>` : ""}
          </div>
          <div class="bubble me"></div>
        `;
        meRow.querySelector(".bubble").textContent = stripFirstTurnPrefix(it.message);
        roomFeed.appendChild(meRow);
      } else {
        const div = document.createElement("div");
        div.className = "relay-divider";
        div.textContent = `🤝 회의 ${turnIdx}/${maxTurns} · ${aiLabel}에게 전달 중`;
        roomFeed.appendChild(div);
      }

      if (it.reply) {
        const aiRow = document.createElement("div");
        aiRow.className = "msg-row ai";
        aiRow.innerHTML = `
          <div class="msg-sender">
            <span class="avatar ${aiType}">${aiShort}</span>
            <span>${aiLabel}</span>
            ${isMeeting ? `<span class="turn-badge">${turnIdx}/${maxTurns}</span>` : ""}
          </div>
          <div class="bubble ${aiType}"></div>
        `;
        aiRow.querySelector(".bubble").textContent = it.reply;
        roomFeed.appendChild(aiRow);
      }
    }

    roomStatus.textContent = hasPending
      ? "28초마다 피드 동기화 · 다음 답변을 기다려요"
      : "28초마다 피드 동기화 · 최신 상태";
    roomFeed.scrollTop = roomFeed.scrollHeight;
  }

  async function refreshAll() {
    try {
      const data = await api("/api/agent-chat/feed");
      const items = data.items || [];
      renderDirectives(items);
      renderRoom(items);
      directiveStatus.textContent = `동기화 완료 (${new Date().toLocaleTimeString("ko-KR")})`;
    } catch (_) {}
  }

  function startPolling() {
    stopPolling();
    directiveTimer = setInterval(refreshAll, 25000);
    roomTimer = setInterval(refreshAll, 28000);
  }

  function stopPolling() {
    if (directiveTimer) clearInterval(directiveTimer);
    if (roomTimer) clearInterval(roomTimer);
    directiveTimer = null;
    roomTimer = null;
  }

  function enterApp() {
    loginView.hidden = true;
    appView.hidden = false;
    userEmailBadge.textContent = sessionStorage.getItem(USER_KEY) || "";
    syncComposerUI();
    refreshAll();
    startPolling();
  }

  window.handleGoogleCredential = async function (response) {
    try {
      loginError.hidden = true;
      const res = await fetch(`${BASE}/api/auth/google`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ credential: response.credential }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || "로그인에 실패했습니다.");
      }
      setSession(data.token, data.user && data.user.email);
      enterApp();
    } catch (err) {
      loginError.textContent = err.message;
      loginError.hidden = false;
    }
  };

  function initGoogleButton() {
    if (!window.google || !window.google.accounts || !cfg.GOOGLE_CLIENT_ID) {
      setTimeout(initGoogleButton, 200);
      return;
    }
    window.google.accounts.id.initialize({
      client_id: cfg.GOOGLE_CLIENT_ID,
      callback: window.handleGoogleCredential,
    });
    window.google.accounts.id.renderButton(document.getElementById("google-btn-wrap"), {
      theme: "outline",
      size: "large",
      width: 280,
    });
  }

  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.tab;
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b === btn));
      document.getElementById("tab-directive").hidden = target !== "directive";
      document.getElementById("tab-room").hidden = target !== "room";
    });
  });

  modeSingle.addEventListener("click", () => {
    sessionStorage.setItem(MODE_KEY, "single");
    syncComposerUI();
  });

  modeMeeting.addEventListener("click", () => {
    sessionStorage.setItem(MODE_KEY, "meeting");
    syncComposerUI();
  });

  document.querySelectorAll(".pill-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      sessionStorage.setItem(TURNS_KEY, btn.dataset.turns);
      syncComposerUI();
    });
  });

  document.getElementById("btn-send-directive").addEventListener("click", async () => {
    const text = directiveInput.value.trim();
    if (!text) return;
    const source = document.querySelector("input[name='directive-target']:checked").value;
    await api("/api/muse-chat/send", {
      method: "POST",
      body: JSON.stringify({ message: text, source, meeting_turns: 1 }),
    });
    directiveInput.value = "";
    refreshAll();
  });

  document.getElementById("btn-send-room").addEventListener("click", async () => {
    const text = roomInput.value.trim();
    if (!text) return;
    const isMeeting = getMode() === "meeting";
    const turns = isMeeting ? getTurns() : 1;
    await api("/api/muse-chat/send", {
      method: "POST",
      body: JSON.stringify({ message: text, source: "agent-room", meeting_turns: turns }),
    });
    roomInput.value = "";
    refreshAll();
  });

  document.getElementById("btn-room-reset").addEventListener("click", () => {
    sessionStorage.setItem(HIDDEN_BEFORE_KEY, new Date().toISOString());
    refreshAll();
  });

  document.getElementById("btn-sync").addEventListener("click", refreshAll);
  document.getElementById("btn-logout").addEventListener("click", () => logoutToGate(""));

  if (getToken()) {
    enterApp();
  } else {
    initGoogleButton();
  }
})();
