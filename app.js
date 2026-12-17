/* 운동 기록장 — 메인 앱 로직 · 홈 화면 추가 안내 → 서비스 워커 등록 */
(function () {
  const SPORTS = [
    { id: "tennis", name: "테니스", emoji: "🎾", color: "var(--tennis)", soft: "var(--tennis-soft)" },
    { id: "badminton", name: "배드민턴", emoji: "🏸", color: "var(--badminton)", soft: "var(--badminton-soft)" },
    { id: "running", name: "러닝", emoji: "🏃", color: "var(--running)", soft: "var(--running-soft)" },
    { id: "fitness", name: "헬스", emoji: "🏋️", color: "var(--fitness)", soft: "var(--fitness-soft)" },
    { id: "yoga", name: "요가", emoji: "🧘", color: "var(--yoga)", soft: "var(--yoga-soft)" },
    { id: "pilates", name: "필라테스", emoji: "🩰", color: "var(--pilates)", soft: "var(--pilates-soft)" },
    { id: "crossfit", name: "크로스핏", emoji: "🔥", color: "var(--crossfit)", soft: "var(--crossfit-soft)" },
    { id: "soccer", name: "축구", emoji: "⚽", color: "var(--soccer)", soft: "var(--soccer-soft)" },
    { id: "other", name: "기타", emoji: "💪", color: "var(--other)", soft: "var(--other-soft)" }
  ];

  const SPORT_SHORT = { tennis: "테니스", badminton: "배드", running: "러닝", fitness: "헬스", yoga: "요가", pilates: "필라", crossfit: "크로스", soccer: "축구", other: "기타" };
  const RES_LABEL = { win: "승", loss: "패", draw: "무" };
  const WEEKDAY_KO = ["일", "월", "화", "수", "목", "금", "토"];

  const sportMap = Object.fromEntries(SPORTS.map((s) => [s.id, s]));

  // 필라테스 아이콘: 이모지 대신 앱 톤에 맞춘 래더·배럴 SVG (1안 · 우드+그레이 가죽)
  const PILATES_ICON_SVG = '<svg class="sport-svg-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="18.5" width="18" height="2.2" rx="1" fill="#8B5E3C"/><path d="M4.5 19V6.5" stroke="#D29D6A" stroke-width="2.2" stroke-linecap="round"/><path d="M4.5 9.5h3.2M4.5 13h3.2M4.5 16.5h3.2" stroke="#D29D6A" stroke-width="1.6" stroke-linecap="round"/><path d="M9 18.8a6.8 6.8 0 0 1 11-5.3v5.3H9z" fill="#64748B" stroke="#CBD5E1" stroke-width="1.3" stroke-linejoin="round"/></svg>';

  // 화면에 그리는 아이콘. 필라테스만 SVG 이고 나머지는 이모지 그대로.
  // (SVG 는 escapeHtml 을 거치면 글자로 보이므로 여기서 완성된 HTML 로 돌려준다)
  function sportIconHtml(sp) {
    if (sp && sp.id === "pilates") return PILATES_ICON_SVG;
    return escapeHtml(sp && sp.emoji ? sp.emoji : "💪");
  }

  function todayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  const now = new Date();
  let state = {
    calYear: now.getFullYear(),
    calMonth: now.getMonth(), // 0-indexed
    selectedDate: todayStr(),
    period: "month",
    filterSport: "all",
    search: "",
    formMode: "plan",
    formSport: "tennis",
    formMatches: [],
    formSets: [],
    formYogaStyle: "",
    formYogaFocus: [],
    formPilatesClass: "",
    formPilatesEquip: [],
    formPilatesEquipCustom: "",
    formPilatesCustomOpen: false,
    formPilatesFocus: [],
    formCrossfitType: "",
    formWod: emptyWod(),
    manualModePicked: false,
    confirmDeleteId: null,
    confirmSheetDelete: false,
    swipeOpenId: null,
    view: "calendar",
    items: [],
    loaded: false,
    syncError: ""
  };

  function fmtDateStr(y, m, d) {
    return `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }

  function loadAllItems() {
    return Array.isArray(state.items) ? state.items : [];
  }

  /* ---------------------------------------------------------------
   * 저장소: 이 브라우저의 localStorage 한 곳에만 저장한다.
   * 처음 열면 빈 기록장으로 시작하고, JSON 파일로 백업/복원한다.
   * ------------------------------------------------------------- */
  const STORAGE_KEY = "sportsLog.workouts.v1";
  let storageOk = true;
  let toastTimer = null;

  function showToast(msg, ms) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), ms || 2200);
  }

  function checkStorage() {
    try {
      const probe = STORAGE_KEY + ".probe";
      localStorage.setItem(probe, "1");
      localStorage.removeItem(probe);
      storageOk = true;
    } catch (err) {
      storageOk = false;
    }
    if (storageOk) return;
    const banner = document.createElement("div");
    banner.className = "storage-warn";
    banner.textContent =
      "이 브라우저에서는 저장 공간을 쓸 수 없어요. 시크릿 모드를 끄거나 다른 브라우저로 열어 주세요. 지금 넣은 기록은 창을 닫으면 사라집니다.";
    const body = document.querySelector(".scroll-body");
    if (body) body.insertBefore(banner, body.firstChild);
  }

  // 어떤 형태의 기록이든 화면이 기대하는 필드로 맞춘다. (구버전·백업 파일 호환)
  function normalizeItem(raw) {
    if (!raw || typeof raw !== "object") return null;
    const id = String(raw.id || "").trim();
    if (!id) return null;
    const sport = SPORTS.some((s) => s.id === raw.sport) ? raw.sport : "other";
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(raw.date || "")) ? String(raw.date) : "";
    const legacyTime = String(raw.time || "");
    const timeFrom = String(raw.timeFrom || legacyTime.split("~")[0] || "");
    const timeTo = String(raw.timeTo || legacyTime.split("~")[1] || "");
    const matches = Array.isArray(raw.matches)
      ? raw.matches
          .filter((m) => m && typeof m === "object")
          .map((m) => ({
            myTeam: String(m.myTeam || ""),
            myScore: String(m.myScore ?? ""),
            oppScore: String(m.oppScore ?? ""),
            opponent: String(m.opponent || ""),
            result: String(m.result || ""),
            score: String(m.score || "")
          }))
      : [];
    const sets = Array.isArray(raw.sets)
      ? raw.sets
          .filter((s) => s && typeof s === "object")
          .map((s) => ({
            exercise: String(s.exercise || ""),
            weight: s.weight === undefined || s.weight === null ? "" : String(s.weight),
            reps: s.reps === undefined || s.reps === null ? "" : String(s.reps),
            // 예전 기록·백업에는 이 값이 없다. 없으면 '중량'으로 읽는다.
            bodyweight: s.bodyweight === true || s.bodyweight === 1 ||
              String(s.bodyweight) === "true" || String(s.bodyweight) === "1",
            // v1.3.2 헬스 세트별 휴식(초). 예전 기록·백업에는 이 필드가 없다 → null.
            restSec: normRestSec(s.restSec)
          }))
      : [];
    const item = {
      id,
      status: raw.status === "plan" ? "plan" : "done",
      sport,
      customSport: String(raw.customSport || "").trim(),
      date,
      timeFrom,
      timeTo,
      time: timeTo ? `${timeFrom}~${timeTo}` : timeFrom,
      duration: Number(raw.duration) || 0,
      distance: Number(raw.distance) || 0,
      pace: String(raw.pace || ""),
      matches,
      sets,
      // 요가: 종류 한 가지 + 집중 부위 여러 개. 예전 기록·백업에는 없으므로 비어 있게 읽는다.
      yogaStyle: String(raw.yogaStyle || "").trim(),
      yogaFocus: Array.isArray(raw.yogaFocus)
        ? raw.yogaFocus.map((v) => String(v == null ? "" : v).trim()).filter(Boolean)
        : [],
      // 필라테스: 수업 형태 한 가지 + 기구 여러 개 + 집중 부위 여러 개. 예전 기록·백업에는 비어 있게 읽는다.
      pilatesClassType: String(raw.pilatesClassType || "").trim(),
      pilatesEquipments: Array.isArray(raw.pilatesEquipments)
        ? raw.pilatesEquipments.map((v) => String(v == null ? "" : v).trim()).filter(Boolean)
        : [],
      pilatesEquipmentCustom: String(raw.pilatesEquipmentCustom || "").trim(),
      pilatesFocus: Array.isArray(raw.pilatesFocus)
        ? raw.pilatesFocus.map((v) => String(v == null ? "" : v).trim()).filter(Boolean)
        : [],
      // 크로스핏: WOD 방식과 방식별 세부 기록. 예전 기록·백업에는 없으므로 비어 있게 읽는다.
      crossfitType: WOD_TYPES.includes(String(raw.crossfitType || "")) ? String(raw.crossfitType) : "",
      wod: (function () {
        const wod = normalizeWod(raw.wod, raw.crossfitType);
        return wod.type ? wod : null;
      })(),
      place: String(raw.place || ""),
      intensity: String(raw.intensity || ""),
      memo: String(raw.memo || ""),
      createdAt: Number(raw.createdAt) || 0,
      // 클라우드와 어느 쪽이 최신인지 비교할 때 쓴다. 예전 기록에는 없으므로 만든 시각으로 읽는다.
      updatedAt: Number(raw.updatedAt) || Number(raw.createdAt) || 0
    };
    // 아주 옛 기록은 matches 대신 result/score 한 쌍만 갖고 있다. 그대로 살려 둔다.
    if (raw.result) item.result = String(raw.result);
    if (raw.score) item.score = String(raw.score);
    return item;
  }

  function readStore() {
    let raw = null;
    try {
      raw = localStorage.getItem(STORAGE_KEY);
    } catch (err) {
      return [];
    }
    if (!raw) return [];
    let parsed = null;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      return [];
    }
    const list = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.items) ? parsed.items : []);
    return list.map(normalizeItem).filter(Boolean);
  }

  function writeStore(items) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch (err) {
      showToast("브라우저 저장에 실패했어요. 시크릿 모드인지 확인해 주세요.");
      throw err;
    }
  }

  function loadWorkouts() {
    state.items = readStore();
    state.loaded = true;
  }

  async function saveWorkoutItem(item) {
    item.updatedAt = Date.now();
    const items = loadAllItems().slice();
    const idx = items.findIndex((x) => x.id === item.id);
    if (idx >= 0) items[idx] = item;
    else items.push(item);
    writeStore(items);
    state.items = items;
    if (cloud.session) {
      queueCloudOp({ kind: "upsert", id: item.id, item });
      await flushCloudQueue();
      renderAuth();
    }
    return item;
  }

  async function deleteWorkoutItem(id) {
    const items = loadAllItems().filter((x) => x.id !== id);
    writeStore(items);
    state.items = items;
    if (cloud.session) {
      queueCloudOp({ kind: "delete", id });
      await flushCloudQueue();
      renderAuth();
    }
  }

  /* ---------------------------------------------------------------
   * 클라우드 동기화 (Supabase) · 카카오 로그인
   *
   * - 로그인 전에는 지금까지처럼 이 브라우저(localStorage)에만 저장한다.
   * - 로그인하면 같은 기록을 Supabase `workouts` 테이블에도 넣고, 앱을 다시 열거나
   *   화면으로 돌아올 때 클라우드의 최신 기록을 받아 와 화면·로컬 캐시를 맞춘다.
   * - 처음 로그인할 때는 이 브라우저에 있던 기록을 클라우드에 먼저 올려(upsert)
   *   기존 기록이 사라지지 않게 합친다.
   * - supabase-js(CDN)를 못 불러오거나 오프라인이면 조용히 로컬 전용으로 동작한다.
   * ------------------------------------------------------------- */
  const SUPABASE_URL = "https://etfipzqwwraqyaeorfuj.supabase.co";
  const SUPABASE_ANON_KEY =
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV0ZmlwenF3d3JhcXlhZW9yZnVqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY3NzI0ODgsImV4cCI6MjExMjM0ODQ4OH0.ehPy7Q8Go1-RYzMZ10ga7mWXO1CLmEDV7UBq7daKYA0";
  const SUPABASE_CDN = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";
  const CLOUD_TABLE = "workouts";
  const PENDING_KEY = "sportsLog.pending.v1";
  const MERGED_KEY = "sportsLog.cloudMerged.v1";

  const cloud = {
    lib: null,
    client: null,
    session: null,
    user: null,
    status: "idle", // idle | loading | offline | unavailable | signedOut | signedIn
    syncing: false,
    lastSyncAt: 0,
    error: "",
    channel: null,
    pullTimer: null,
    initPromise: null,
    ticker: null
  };

  function cloudAvailable() {
    return !!(cloud.client && cloud.session && cloud.user);
  }

  function readFlag(key) {
    try { return localStorage.getItem(key) === "1"; } catch (e) { return false; }
  }

  function writeFlag(key) {
    try { localStorage.setItem(key, "1"); } catch (e) {}
  }

  // 로그인 직후 URL(#error=... / ?error=...)에 남은 카카오·Supabase 오류를 읽는다.
  function readAuthError() {
    try {
      const hash = new URLSearchParams(String(location.hash || "").replace(/^#/, ""));
      const query = new URLSearchParams(String(location.search || ""));
      const code = hash.get("error_code") || query.get("error_code") || hash.get("error") || query.get("error") || "";
      const desc = hash.get("error_description") || query.get("error_description") || "";
      if (!code && !desc) return null;
      return { code: String(code), desc: String(desc) };
    } catch (e) {
      return null;
    }
  }

  function authErrorMessage(err) {
    const code = (err && err.code) || "";
    const desc = (err && err.desc) || "";
    if (code === "KOE205" || /invalid_scope/i.test(desc) || /KOE205/.test(desc)) {
      return "카카오 로그인 동의항목이 아직 준비되지 않았어요 (KOE205). 카카오 개발자 콘솔에서 앱을 개인 비즈 앱으로 전환하면 이메일 동의항목을 켤 수 있어요.";
    }
    if (code === "access_denied" || /access_denied/.test(desc)) {
      return "카카오 로그인을 취소했어요.";
    }
    if (/redirect/i.test(desc)) {
      return "로그인 후 돌아올 주소가 허용되지 않았어요. 잠시 뒤 다시 시도해 주세요.";
    }
    const tail = code ? ` (${code})` : "";
    return "카카오 로그인에 실패했어요" + tail + ". 잠시 뒤 다시 시도해 주세요.";
  }

  function loadSupabaseScript() {
    return new Promise((resolve, reject) => {
      if (window.supabase && typeof window.supabase.createClient === "function") {
        resolve(window.supabase);
        return;
      }
      let settled = false;
      const done = (fn, value) => {
        if (settled) return;
        settled = true;
        fn(value);
      };
      const script = document.createElement("script");
      script.src = SUPABASE_CDN;
      script.async = true;
      script.crossOrigin = "anonymous";
      script.onload = () => {
        if (window.supabase && typeof window.supabase.createClient === "function") done(resolve, window.supabase);
        else done(reject, new Error("supabase_missing"));
      };
      script.onerror = () => done(reject, new Error("supabase_cdn_failed"));
      document.head.appendChild(script);
      // 오프라인이거나 CDN이 느릴 때 앱이 멈추지 않도록 스스로 포기한다.
      setTimeout(() => done(reject, new Error("supabase_timeout")), 8000);
    });
  }

  function itemRowId(item) {
    return String(item.id || "").trim();
  }

  // 화면 기록 → workouts 행. 화면이 아는 모든 필드는 data(jsonb)에 그대로 넣는다.
  function itemToRow(item) {
    const nowIso = new Date().toISOString();
    const created = Number(item.createdAt) || Date.now();
    const updated = Math.max(Number(item.updatedAt) || created, created);
    return {
      id: itemRowId(item),
      user_id: cloud.user.id,
      date: item.date || todayStr(),
      sport: item.sport || "other",
      mode: item.status === "plan" ? "plan" : "done",
      data: item,
      created_at: new Date(created).toISOString(),
      updated_at: new Date(updated).toISOString()
    };
  }

  // workouts 행 → 화면 기록. 예전 백업과 호환되도록 컬럼과 data 를 함께 읽는다.
  function rowToItem(row) {
    if (!row) return null;
    const data = row.data && typeof row.data === "object" ? row.data : {};
    return normalizeItem({
      ...data,
      id: row.id || data.id,
      date: row.date || data.date,
      sport: row.sport || data.sport,
      status: row.mode || data.status,
      updatedAt: row.updated_at ? Date.parse(row.updated_at) || data.updatedAt : data.updatedAt
    });
  }

  /* 오프라인에서 넣은 변경은 큐에 쌓아 두었다가 연결되면 올린다. */
  function readCloudQueue() {
    try {
      const raw = localStorage.getItem(PENDING_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function writeCloudQueue(list) {
    try {
      if (list.length) localStorage.setItem(PENDING_KEY, JSON.stringify(list));
      else localStorage.removeItem(PENDING_KEY);
    } catch (e) {}
  }

  function queueCloudOp(op) {
    const list = readCloudQueue().filter((x) => x && x.id !== op.id);
    list.push({ ...op, queuedAt: Date.now() });
    writeCloudQueue(list);
  }

  async function flushCloudQueue() {
    if (!cloudAvailable()) return false;
    const queued = readCloudQueue();
    if (!queued.length) {
      cloud.error = "";
      cloud.lastSyncAt = Date.now();
      return true;
    }
    const sent = new Set();
    const deletes = queued.filter((op) => op.kind === "delete");
    const upserts = queued.filter((op) => op.kind === "upsert" && op.item);

    for (const op of deletes) {
      try {
        const { error } = await cloud.client.from(CLOUD_TABLE).delete().eq("id", op.id);
        if (error) throw error;
        sent.add(`delete:${op.id}`);
      } catch (err) {
        // 못 지운 것은 큐에 남겨 두고 다음 기회에 다시 보낸다.
      }
    }

    if (upserts.length) {
      // 한 번에 묶어 보내고(빠름), 한 건이라도 거절되면 한 건씩 다시 시도한다.
      let bulkOk = false;
      try {
        const { error } = await cloud.client
          .from(CLOUD_TABLE)
          .upsert(upserts.map((op) => itemToRow(op.item)), { onConflict: "id" });
        if (error) throw error;
        bulkOk = true;
      } catch (err) {
        bulkOk = false;
      }
      if (bulkOk) {
        upserts.forEach((op) => sent.add(`upsert:${op.id}`));
      } else {
        for (const op of upserts) {
          try {
            const { error } = await cloud.client
              .from(CLOUD_TABLE)
              .upsert(itemToRow(op.item), { onConflict: "id" });
            if (error) throw error;
            sent.add(`upsert:${op.id}`);
          } catch (err) {
            // 남겨 둔다
          }
        }
      }
    }

    // 보내는 동안 새로 쌓인 변경이 지워지지 않도록 남은 큐를 다시 읽어 걸러 낸다.
    const remain = readCloudQueue().filter((op) => !sent.has(`${op.kind}:${op.id}`));
    writeCloudQueue(remain);
    if (remain.length) {
      cloud.error = navigator.onLine === false
        ? "오프라인이라 클라우드에 아직 못 올렸어요"
        : "일부 기록을 클라우드에 못 올렸어요. 다시 시도할게요";
      return false;
    }
    cloud.error = "";
    cloud.lastSyncAt = Date.now();
    return true;
  }

  // 이 브라우저에만 있던 기록을 클라우드로 올린다. 클라우드에 더 새 기록이 있으면 그대로 둔다.
  async function pushLocalRecords() {
    const local = readStore();
    if (!local.length) return;
    const { data, error } = await cloud.client.from(CLOUD_TABLE).select("id,updated_at");
    if (error) throw error;
    const cloudUpdated = new Map((data || []).map((row) => [row.id, Date.parse(row.updated_at) || 0]));
    const toPush = local.filter((item) => {
      const known = cloudUpdated.get(item.id);
      if (known === undefined) return true;
      return (Number(item.updatedAt) || Number(item.createdAt) || 0) >= known;
    });
    if (!toPush.length) return;
    const { error: upsertError } = await cloud.client
      .from(CLOUD_TABLE)
      .upsert(toPush.map(itemToRow), { onConflict: "id" });
    if (upsertError) throw upsertError;
  }

  async function pullCloudRecords() {
    if (!cloudAvailable()) return;
    const { data, error } = await cloud.client.from(CLOUD_TABLE).select("*");
    if (error) throw error;
    const items = (data || []).map(rowToItem).filter(Boolean);
    state.items = items;
    try {
      writeStore(items);
    } catch (e) {}
    render();
    scheduleReportModalCheck(600);
  }

  function syncStatusText() {
    if (cloud.error) return cloud.error;
    if (cloud.syncing) return "동기화 중…";
    if (!cloud.lastSyncAt) return "동기화 준비 중…";
    const sec = Math.max(0, Math.round((Date.now() - cloud.lastSyncAt) / 1000));
    if (sec < 10) return "방금 동기화했어요";
    if (sec < 60) return `마지막 동기화 ${sec}초 전`;
    const min = Math.floor(sec / 60);
    if (min < 60) return `마지막 동기화 ${min}분 전`;
    const hour = Math.floor(min / 60);
    if (hour < 24) return `마지막 동기화 ${hour}시간 전`;
    return `마지막 동기화 ${Math.floor(hour / 24)}일 전`;
  }

  function authDisplayName() {
    const meta = (cloud.user && cloud.user.user_metadata) || {};
    const candidates = [meta.nickname, meta.name, meta.preferred_username, meta.user_name, meta.full_name];
    for (const value of candidates) {
      if (typeof value === "string" && value.trim()) return value.trim();
    }
    const email = (cloud.user && cloud.user.email) || "";
    return email ? email.split("@")[0] : "내 기록";
  }

  function renderAuth() {
    const loginBtn = document.getElementById("kakaoLoginBtn");
    const chip = document.getElementById("authChip");
    const menu = document.getElementById("authMenu");
    if (!loginBtn || !chip) return;
    const signedIn = !!cloud.session;
    loginBtn.hidden = signedIn;
    chip.hidden = !signedIn;
    if (!signedIn) {
      if (menu && !menu.hidden) closeAuthMenu();
      return;
    }
    const name = authDisplayName();
    const nameEl = document.getElementById("authName");
    const menuNameEl = document.getElementById("authMenuName");
    if (nameEl) nameEl.textContent = name;
    if (menuNameEl) menuNameEl.textContent = name;
    const dotClass = cloud.error ? "auth-dot is-idle" : cloud.syncing ? "auth-dot is-sync" : "auth-dot";
    const dot = document.getElementById("authDot");
    const menuDot = document.getElementById("authMenuDot");
    if (dot) dot.className = dotClass;
    if (menuDot) menuDot.className = dotClass;
    const statusEl = document.getElementById("authMenuStatus");
    if (statusEl) statusEl.textContent = syncStatusText();
  }

  function startAuthTicker() {
    if (cloud.ticker) return;
    cloud.ticker = setInterval(() => {
      const statusEl = document.getElementById("authMenuStatus");
      if (statusEl) statusEl.textContent = syncStatusText();
    }, 15000);
  }

  function stopAuthTicker() {
    if (!cloud.ticker) return;
    clearInterval(cloud.ticker);
    cloud.ticker = null;
  }

  function openAuthMenu() {
    const menu = document.getElementById("authMenu");
    const chip = document.getElementById("authChip");
    if (!menu || !chip) return;
    renderAuth();
    menu.hidden = false;
    chip.setAttribute("aria-expanded", "true");
    startAuthTicker();
  }

  function closeAuthMenu() {
    const menu = document.getElementById("authMenu");
    const chip = document.getElementById("authChip");
    if (menu) menu.hidden = true;
    if (chip) chip.setAttribute("aria-expanded", "false");
    stopAuthTicker();
  }

  function toggleAuthMenu() {
    const menu = document.getElementById("authMenu");
    if (!menu) return;
    if (menu.hidden) openAuthMenu();
    else closeAuthMenu();
  }

  /* 로그인 후 처음 한 번: 이 브라우저 기록을 올려 합치고, 클라우드 전체를 받아 온다. */
  async function mergeAndSync(force) {
    if (!cloudAvailable() || cloud.syncing) return;
    cloud.syncing = true;
    cloud.error = "";
    renderAuth();
    try {
      const mergedKey = MERGED_KEY + "." + cloud.user.id;
      if (force || !readFlag(mergedKey)) {
        await pushLocalRecords();
        writeFlag(mergedKey);
      }
      await flushCloudQueue();
      await pullCloudRecords();
      if (!cloud.error) cloud.lastSyncAt = Date.now();
    } catch (err) {
      cloud.error = "클라우드 기록을 불러오지 못했어요. 잠시 뒤 다시 시도할게요";
    } finally {
      cloud.syncing = false;
      renderAuth();
    }
  }

  async function syncNow() {
    if (!cloudAvailable() || cloud.syncing) return;
    cloud.syncing = true;
    cloud.error = "";
    renderAuth();
    try {
      await flushCloudQueue();
      await pullCloudRecords();
      if (!cloud.error) cloud.lastSyncAt = Date.now();
    } catch (err) {
      cloud.error = "동기화하지 못했어요. 잠시 뒤 다시 시도할게요";
    } finally {
      cloud.syncing = false;
      renderAuth();
    }
  }

  function scheduleCloudPull() {
    if (!cloudAvailable()) return;
    if (cloud.pullTimer) clearTimeout(cloud.pullTimer);
    cloud.pullTimer = setTimeout(() => {
      cloud.pullTimer = null;
      syncNow();
    }, 500);
  }

  // 다른 기기에서 바뀐 기록을 바로 받아 온다. (Realtime 이 막혀 있어도 포커스 동기화가 받쳐 준다)
  function subscribeCloudRealtime() {
    if (!cloud.client || !cloud.session || typeof cloud.client.channel !== "function") return;
    try {
      if (cloud.channel) cloud.client.removeChannel(cloud.channel);
    } catch (e) {}
    try {
      cloud.channel = cloud.client
        .channel("sports-log-workouts")
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: CLOUD_TABLE, filter: "user_id=eq." + cloud.user.id },
          () => scheduleCloudPull()
        )
        .subscribe(() => {});
    } catch (e) {
      cloud.channel = null;
    }
  }

  function setCloudSession(session) {
    cloud.session = session || null;
    cloud.user = (session && session.user) || null;
    cloud.status = session ? "signedIn" : "signedOut";
  }

  async function startKakaoLogin() {
    if (!cloud.client) {
      if (cloud.status === "unavailable") {
        showToast("클라우드에 연결하지 못했어요. 인터넷을 확인하고 다시 눌러 주세요", 3600);
        return;
      }
      showToast("클라우드에 연결하는 중이에요. 잠시 뒤 다시 눌러 주세요", 3200);
      cloud.initPromise = null;
      initCloud();
      return;
    }
    if (navigator.onLine === false) {
      showToast("인터넷이 연결되면 카카오 로그인을 할 수 있어요", 3200);
      return;
    }
    try {
      const { error } = await cloud.client.auth.signInWithOAuth({
        provider: "kakao",
        options: { redirectTo: location.origin + location.pathname }
      });
      if (error) showToast("카카오 로그인을 시작하지 못했어요. " + (error.message || ""), 4000);
    } catch (err) {
      showToast("카카오 로그인을 시작하지 못했어요. 잠시 뒤 다시 시도해 주세요", 4000);
    }
  }

  async function signOutCloud() {
    closeAuthMenu();
    try {
      // 서버 호출 없이 이 기기의 로그인만 지운다. (오프라인에서도 로그아웃된다)
      if (cloud.client) await cloud.client.auth.signOut({ scope: "local" });
    } catch (e) {}
    setCloudSession(null);
    renderAuth();
    showToast("로그아웃했어요. 기록은 이 브라우저에 그대로 있어요", 3200);
  }

  function initCloud() {
    if (cloud.initPromise) return cloud.initPromise;
    cloud.initPromise = (async () => {
      if (navigator.onLine === false) {
        cloud.status = "offline";
        renderAuth();
        return;
      }
      cloud.status = "loading";
      let lib = null;
      try {
        lib = await loadSupabaseScript();
      } catch (err) {
        cloud.status = "unavailable";
        renderAuth();
        return;
      }
      cloud.lib = lib;
      try {
        cloud.client = lib.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
          auth: {
            storageKey: "sportsLog.auth.v1",
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true
          }
        });
      } catch (err) {
        cloud.client = null;
        cloud.status = "unavailable";
        renderAuth();
        return;
      }

      cloud.client.auth.onAuthStateChange((event, session) => {
        const hadSession = !!cloud.session;
        setCloudSession(session);
        if (event === "SIGNED_OUT") {
          if (cloud.channel) {
            try { cloud.client.removeChannel(cloud.channel); } catch (e) {}
            cloud.channel = null;
          }
          renderAuth();
          return;
        }
        if (session) {
          renderAuth();
          subscribeCloudRealtime();
          if (event === "SIGNED_IN" && !hadSession) {
            // 토큰 저장이 끝난 뒤에 동기화한다. (콜백 안에서 바로 호출하면 멈칫할 수 있다)
            setTimeout(() => mergeAndSync(true), 0);
          }
        }
      });

      let session = null;
      try {
        const { data } = await cloud.client.auth.getSession();
        session = data && data.session;
      } catch (e) {}
      if (session) {
        setCloudSession(session);
        renderAuth();
        subscribeCloudRealtime();
        setTimeout(() => mergeAndSync(false), 0);
      } else {
        setCloudSession(null);
        renderAuth();
      }
    })();
    return cloud.initPromise;
  }

  function exportBackup() {
    const items = loadAllItems();
    const payload = {
      app: "sports-log",
      version: 1,
      exportedAt: new Date().toISOString(),
      count: items.length,
      items
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sports-log-backup-${todayStr()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(items.length > 0 ? `${items.length}건을 백업 파일로 내보냈어요` : "빈 기록장을 백업 파일로 내보냈어요");
  }

  /* =================================================================
   * 파일 불러오기: JSON 백업 · CSV(스트라바/가민) · GPX · TCX 자동 판별
   *  - 버튼은 하나. 고른 파일의 확장자와 본문을 보고 형식을 알아낸다.
   *  - 파서는 브라우저 표준만 쓴다(외부 라이브러리 없음).
   * ================================================================= */

  // 기록장은 한국 시간(KST)으로 시각을 보여 준다. 파일마다 시간 표기가 달라서
  // 아래 parseDateCell이 모두 이 기준(epoch ms)으로 맞춰 준다.
  const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

  function pad2(n) { return String(n).padStart(2, "0"); }
  function round2(v) { return Math.round((Number(v) || 0) * 100) / 100; }

  function kstParts(ms) {
    const d = new Date(ms + KST_OFFSET_MS);
    return {
      y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate(),
      h: d.getUTCHours(), mi: d.getUTCMinutes(), s: d.getUTCSeconds()
    };
  }
  function kstDateStr(ms) {
    const p = kstParts(ms);
    return `${p.y}-${pad2(p.mo)}-${pad2(p.d)}`;
  }
  function kstTimeStr(ms) {
    const p = kstParts(ms);
    return `${pad2(p.h)}:${pad2(p.mi)}`;
  }

  const MONTH_NAMES = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

  /*
   * 파일에 적힌 날짜 문자열 → { ms: epoch(ms), hasTime: 시각이 적혀 있었는지 }
   *   "Dec 6, 2026, 4:56:00 AM"   스트라바 내보내기 → UTC로 적힌다
   *   "2026년 12월 6일 오후 1:56"  한글 내보내기 → UTC로 적힌다
   *   "2026-12-06 13:56:00"       가민·일반 CSV → 그 기기의 벽시계 시각(KST)으로 본다
   *   "2026-12-06T04:56:00Z"      타임존이 적혀 있으면 그대로 환산한다
   */
  function parseDateCell(raw) {
    const s = String(raw == null ? "" : raw).trim().replace(/^"|"$/g, "").replace(/\s+/g, " ");
    if (!s) return null;
    let y, mo, d, h = 0, mi = 0, se = 0, hasTime = false, zone = "";
    let m = s.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i);
    if (m) {
      y = Number(m[1]); mo = Number(m[2]); d = Number(m[3]);
      if (m[4] !== undefined) {
        h = Number(m[4]); mi = Number(m[5]); se = Number(m[6] || 0); hasTime = true;
      }
      zone = m[7] || "";
    } else if ((m = s.match(/^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})(?:,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([APap][Mm])?)?/))) {
      const mon = MONTH_NAMES[m[1].slice(0, 3).toLowerCase()];
      if (mon === undefined) return null;
      y = Number(m[3]); mo = mon + 1; d = Number(m[2]);
      if (m[4] !== undefined) {
        h = Number(m[4]); mi = Number(m[5]); se = Number(m[6] || 0); hasTime = true;
        const ap = (m[7] || "").toLowerCase();
        if (ap === "pm" && h < 12) h += 12;
        if (ap === "am" && h === 12) h = 0;
      }
      zone = "Z";
    } else if ((m = s.match(/^(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일(?:\s*(오전|오후|AM|PM)?\s*(\d{1,2})시(?:\s*(\d{1,2})분)?)?/))) {
      y = Number(m[1]); mo = Number(m[2]); d = Number(m[3]);
      if (m[5] !== undefined) {
        h = Number(m[5]); mi = Number(m[6] || 0); hasTime = true;
        if (/오후|PM/i.test(m[4] || "") && h < 12) h += 12;
        if (/오전|AM/i.test(m[4] || "") && h === 12) h = 0;
      }
      zone = "Z";
    } else if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([APap][Mm])?)?/))) {
      // 12/6/2026 13:56 (미국식) — 두 번째/세 번째가 12를 넘으면 날짜·달을 바꾼다
      const a = Number(m[1]), b = Number(m[2]);
      y = Number(m[3]);
      mo = a > 12 ? b : a;
      d = a > 12 ? a : b;
      if (m[4] !== undefined) {
        h = Number(m[4]); mi = Number(m[5]); se = Number(m[6] || 0); hasTime = true;
        const ap = (m[7] || "").toLowerCase();
        if (ap === "pm" && h < 12) h += 12;
        if (ap === "am" && h === 12) h = 0;
      }
      zone = "Z";
    } else {
      return null;
    }
    if (!(mo >= 1 && mo <= 12) || !(d >= 1 && d <= 31) || !(h >= 0 && h <= 23) || !(mi >= 0 && mi <= 59)) return null;
    let ms = Date.UTC(y, mo - 1, d, h, mi, se);
    if (zone && zone.toUpperCase() !== "Z") {
      const sign = zone.charAt(0) === "-" ? -1 : 1;
      const digits = zone.slice(1).replace(":", "");
      const oh = Number(digits.slice(0, 2)) || 0;
      const om = Number(digits.slice(2, 4)) || 0;
      ms -= sign * (oh * 60 + om) * 60000;
    } else if (!zone) {
      // 타임존 표기가 없는 수치 형식은 이미 KST 벽시계 시각이다.
      ms -= KST_OFFSET_MS;
    }
    return { ms, hasTime };
  }

  /* "37:09" / "1:02:03" / "2230"(초) / "1시간 2분" → 초 */
  function parseDurationSeconds(v) {
    const s = String(v == null ? "" : v).trim().replace(/^"|"$/g, "");
    if (!s) return 0;
    if (/^\d+(?:[.,]\d+)?$/.test(s)) return Math.round(Number(s.replace(",", ".")));
    const hms = s.match(/^(\d{1,3}):(\d{1,2})(?::(\d{1,2}))?$/);
    if (hms) {
      if (hms[3] !== undefined) return Number(hms[1]) * 3600 + Number(hms[2]) * 60 + Number(hms[3]);
      return Number(hms[1]) * 60 + Number(hms[2]);
    }
    const ko = s.match(/(?:(\d+)\s*시간)?\s*(?:(\d+)\s*분)?\s*(?:(\d+)\s*초)?/);
    if (ko && (ko[1] || ko[2] || ko[3])) {
      return (Number(ko[1]) || 0) * 3600 + (Number(ko[2]) || 0) * 60 + (Number(ko[3]) || 0);
    }
    return 0;
  }

  /* 러닝 페이스 표기: 6'07" (초는 내림 — 러닝 앱들이 보여 주는 방식) */
  function paceTextFrom(seconds, km) {
    const sec = Number(seconds) || 0;
    const d = Number(km) || 0;
    if (sec <= 0 || d <= 0) return "";
    const perKm = Math.floor(sec / d);
    return `${Math.floor(perKm / 60)}'${pad2(perKm % 60)}"`;
  }

  /* CSV의 거리 칸 → km. 스트라바는 첫 Distance가 km, 뒤쪽 Distance가 m다. */
  function distanceKmFromNumber(n, seconds) {
    const d = Number(n);
    if (!isFinite(d) || d <= 0) return 0;
    if (d >= 1000) return round2(d / 1000);           // 미터로 적힌 값
    if (d > 100) {
      const hrs = Number(seconds) > 0 ? Number(seconds) / 3600 : 0;
      if (!hrs || d / hrs > 60) return round2(d / 1000);  // 100km를 한 시간 안에? 미터로 본다
    }
    return round2(d);
  }
  function distanceKmFromCell(raw, seconds) {
    let s = String(raw == null ? "" : raw).trim().replace(/^"|"$/g, "");
    if (!s) return 0;
    s = s.replace(/\s*(km|mi|m)\s*$/i, "").replace(/\s/g, "");
    // 유럽식 소수 쉼표("4,97")만 쉼표를 소수점으로 본다.
    if (/^\d{1,3},\d{1,3}$/.test(s)) s = s.replace(",", ".");
    const n = Number(s);
    return distanceKmFromNumber(n, seconds);
  }

  const SPORT_BY_TYPE = {
    run: "running", running: "running", "trail run": "running", "trail running": "running",
    "virtual run": "running", "virtualrun": "running", "track run": "running", jogging: "running",
    "러닝": "running", "달리기": "running", "조깅": "running", "실외 달리기": "running", "실내 달리기": "running",
    tennis: "tennis", "테니스": "tennis",
    badminton: "badminton", "배드민턴": "badminton",
    soccer: "soccer", football: "soccer", "축구": "soccer",
    "weight training": "fitness", weighttraining: "fitness", workout: "fitness", "strength training": "fitness",
    strength: "fitness", crossfit: "fitness", "헬스": "fitness", "근력 운동": "fitness", "근력운동": "fitness",
    "웨이트 트레이닝": "fitness", "실내 근력 운동": "fitness",
    yoga: "yoga", "요가": "yoga", vinyasa: "yoga", hatha: "yoga", ashtanga: "yoga", "power yoga": "yoga",
    pilates: "pilates", "필라테스": "pilates", reformer: "pilates", "리포머": "pilates", "pilates reformer": "pilates"
  };

  function sportFromType(typeRaw) {
    const raw = String(typeRaw == null ? "" : typeRaw).trim().replace(/^"|"$/g, "");
    const key = raw.toLowerCase();
    if (SPORT_BY_TYPE[key]) return { sport: SPORT_BY_TYPE[key], customSport: "" };
    if (/run|달리기|러닝|조깅/.test(key)) return { sport: "running", customSport: "" };
    if (/tennis|테니스/.test(key)) return { sport: "tennis", customSport: "" };
    if (/badminton|배드민턴/.test(key)) return { sport: "badminton", customSport: "" };
    if (/yoga|요가|vinyasa|hatha|ashtanga/.test(key)) return { sport: "yoga", customSport: "" };
    if (/pilates|필라테스|reformer/.test(key)) return { sport: "pilates", customSport: "" };
    if (/soccer|football|축구/.test(key)) return { sport: "soccer", customSport: "" };
    if (/weight|strength|workout|헬스|근력|crossfit|circuit/.test(key)) return { sport: "fitness", customSport: "" };
    return { sport: "other", customSport: raw };
  }

  /* ---- CSV (RFC-4180: 따옴표·줄바꿈·쉼표가 값 안에 있어도 읽는다) ---- */
  function parseCsvRows(text) {
    const s = String(text == null ? "" : text).replace(/^\uFEFF/, "");
    const rows = [];
    let row = [], field = "", inQuotes = false;
    for (let i = 0; i < s.length; i++) {
      const c = s.charAt(i);
      if (inQuotes) {
        if (c === '"') {
          if (s.charAt(i + 1) === '"') { field += '"'; i++; }
          else inQuotes = false;
        } else {
          field += c;
        }
      } else if (c === '"') {
        inQuotes = true;
      } else if (c === ",") {
        row.push(field); field = "";
      } else if (c === "\n") {
        row.push(field); rows.push(row); row = []; field = "";
      } else if (c !== "\r") {
        field += c;
      }
    }
    if (field !== "" || row.length > 0) { row.push(field); rows.push(row); }
    return rows.filter((r) => r.some((v) => String(v).trim() !== ""));
  }

  function normHeader(v) {
    return String(v == null ? "" : v).toLowerCase().replace(/^\uFEFF/, "").replace(/^"|"$/g, "")
      .replace(/[\s_]+/g, " ").trim();
  }

  const CSV_HEADER_ALIASES = {
    id: ["activity id", "활동 id", "activityid", "id"],
    date: ["activity date", "date", "날짜", "활동 날짜", "시작 시간", "시작시간", "start time", "starttime"],
    name: ["activity name", "title", "name", "제목", "이름", "활동 이름"],
    type: ["activity type", "sport", "type", "종목", "활동 유형", "운동 종류", "활동 종류"],
    moving: ["moving time", "이동 시간", "움직인 시간", "movingtime"],
    elapsed: ["elapsed time", "time", "총 시간", "경과 시간", "시간", "duration", "소요 시간"],
    description: ["activity description", "description", "notes", "note", "설명", "메모", "비고"]
  };

  function findHeaderIndex(headers, names) {
    for (let i = 0; i < names.length; i++) {
      const at = headers.indexOf(names[i]);
      if (at >= 0) return at;
    }
    return -1;
  }
  function findHeaderPrefix(headers, prefix) {
    const out = [];
    for (let i = 0; i < headers.length; i++) {
      const h = headers[i];
      if (h === prefix || h.indexOf(prefix + ".") === 0 || h.indexOf(prefix + " ") === 0) out.push(i);
    }
    return out;
  }

  function parseCsvWorkouts(text) {
    const rows = parseCsvRows(text);
    if (rows.length < 2) return null;
    let headerRow = 0;
    let headers = rows[0].map(normHeader);
    const looksLikeHeader = (arr) => arr.some((h) => /activity|date|날짜|distance|거리|type|종목|time|시간/.test(h));
    for (let i = 0; i < Math.min(rows.length, 5); i++) {
      const cand = rows[i].map(normHeader);
      if (looksLikeHeader(cand) && cand.filter((v) => v !== "").length >= 3) {
        headerRow = i; headers = cand; break;
      }
    }
    const idx = {};
    Object.keys(CSV_HEADER_ALIASES).forEach((k) => { idx[k] = findHeaderIndex(headers, CSV_HEADER_ALIASES[k]); });
    if (idx.date < 0) return null;
    const distCols = findHeaderPrefix(headers, "distance");
    const isStrava = headers.indexOf("activity id") >= 0 || headers.indexOf("moving time") >= 0 || headers.indexOf("activity name") >= 0;
    const label = isStrava ? "스트라바 CSV" : "가민 CSV";
    const items = [];
    const usedIds = {};
    for (let r = headerRow + 1; r < rows.length; r++) {
      const row = rows[r];
      const cell = (i) => (i >= 0 && i < row.length ? String(row[i] == null ? "" : row[i]) : "");
      const dt = parseDateCell(cell(idx.date));
      if (!dt) continue;
      const typeRaw = cell(idx.type);
      const info = typeRaw ? sportFromType(typeRaw) : { sport: "running", customSport: "" };
      const elapsedSec = parseDurationSeconds(cell(idx.elapsed));
      const movingSec = parseDurationSeconds(cell(idx.moving));
      const windowSec = elapsedSec > 0 ? elapsedSec : movingSec;
      const paceSec = movingSec > 0 ? movingSec : elapsedSec;
      let km = 0;
      for (let k = 0; k < distCols.length; k++) {
        const v = distanceKmFromCell(cell(distCols[k]), paceSec);
        if (v > 0) { km = v; break; }
      }
      const dateStr = kstDateStr(dt.ms);
      const timeFrom = dt.hasTime ? kstTimeStr(dt.ms) : "";
      const timeTo = dt.hasTime && windowSec > 0 ? kstTimeStr(dt.ms + windowSec * 1000) : "";
      const duration = windowSec > 0 ? Math.max(1, Math.round(windowSec / 60)) : 0;
      const memoParts = [];
      const nm = cell(idx.name).trim();
      if (nm) memoParts.push(nm);
      const note = cell(idx.description).trim();
      if (note) memoParts.push(note);
      const actId = cell(idx.id).trim().replace(/[^0-9A-Za-z_-]/g, "");
      let id = actId ? `${isStrava ? "strava" : "garmin"}-${actId}` : "";
      if (!id) {
        id = `${isStrava ? "strava" : "csv"}-${dateStr.replace(/-/g, "")}-` +
          `${(timeFrom || "0000").replace(":", "")}-${info.sport}-${Math.round(km * 100)}`;
      }
      if (usedIds[id]) { usedIds[id] += 1; id = `${id}-${usedIds[id]}`; }
      else usedIds[id] = 1;
      items.push({
        id,
        status: "done",
        sport: info.sport,
        customSport: info.customSport,
        date: dateStr,
        timeFrom,
        timeTo,
        time: timeTo ? `${timeFrom}~${timeTo}` : timeFrom,
        duration,
        distance: info.sport === "running" ? km : 0,
        pace: info.sport === "running" ? paceTextFrom(paceSec, km) : "",
        matches: [],
        sets: [],
        place: "",
        intensity: "",
        memo: memoParts.join(" · "),
        createdAt: dt.ms || 0
      });
    }
    return { label, items };
  }

  /* ---- XML 도우미 (DOMParser 없이도 도는 정규식 기반) ---- */
  function decodeXmlText(s) {
    return String(s == null ? "" : s)
      .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
      .replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCharCode(parseInt(h, 16)))
      .replace(/&#(\d+);/g, (m, d) => String.fromCharCode(Number(d)))
      .replace(/&amp;/g, "&");
  }
  function xmlTagText(block, tag) {
    const m = String(block || "").match(new RegExp("<" + tag + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + tag + ">", "i"));
    return m ? decodeXmlText(m[1]).replace(/<[^>]*>/g, "").trim() : "";
  }
  function xmlAttr(attrs, name) {
    const m = String(attrs || "").match(new RegExp(name + "\\s*=\\s*[\"']([^\"']*)[\"']", "i"));
    return m ? decodeXmlText(m[1]) : "";
  }

  function haversineKm(a, b) {
    const R = 6371.0088;
    const rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad;
    const dLon = (b.lon - a.lon) * rad;
    const s1 = Math.sin(dLat / 2);
    const s2 = Math.sin(dLon / 2);
    const h = s1 * s1 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * s2 * s2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  /* ---- GPX ---- */
  function gpxSegments(text) {
    const segs = [];
    const re = /<trkseg\b[^>]*>([\s\S]*?)<\/trkseg>/gi;
    let m;
    while ((m = re.exec(text))) segs.push(m[1]);
    if (segs.length === 0) segs.push(text);
    return segs;
  }
  function gpxPoints(block) {
    const pts = [];
    const re = /<trkpt\b([^>]*)>([\s\S]*?)<\/trkpt>/gi;
    let m;
    while ((m = re.exec(block))) {
      const lat = Number(xmlAttr(m[1], "lat"));
      const lon = Number(xmlAttr(m[1], "lon"));
      if (!isFinite(lat) || !isFinite(lon)) continue;
      pts.push({ lat, lon, time: xmlTagText(m[2], "time") });
    }
    return pts;
  }

  function parseGpxWorkout(text) {
    const segs = gpxSegments(text);
    let km = 0;
    const times = [];
    let firstPoint = null, lastPoint = null, pointCount = 0;
    for (let i = 0; i < segs.length; i++) {
      const pts = gpxPoints(segs[i]);
      for (let j = 0; j < pts.length; j++) {
        const p = pts[j];
        if (!firstPoint) firstPoint = p;
        if (lastPoint) km += haversineKm(lastPoint, p);
        lastPoint = p;
        pointCount += 1;
        if (p.time) times.push(p.time);
      }
    }
    const head = text.slice(0, 12000);
    const name = xmlTagText(head, "name") || xmlTagText((text.match(/<trk\b[^>]*>[\s\S]*?<\/trk>/i) || [""])[0], "name");
    const typeRaw = xmlTagText((text.match(/<trk\b[^>]*>[\s\S]*?<\/trk>/i) || [""])[0], "type") || xmlTagText(head, "type");
    const info = typeRaw ? sportFromType(typeRaw) : { sport: "running", customSport: "" };
    let startMs = 0, endMs = 0;
    if (times.length > 0) {
      const a = parseDateCell(times[0]);
      const b = parseDateCell(times[times.length - 1]);
      if (a) startMs = a.ms;
      if (b) endMs = b.ms;
    }
    if (!startMs) {
      const meta = (text.match(/<metadata\b[^>]*>([\s\S]*?)<\/metadata>/i) || [])[1] || "";
      const mt = parseDateCell(xmlTagText(meta, "time"));
      if (mt) startMs = mt.ms;
    }
    const windowSec = startMs && endMs > startMs ? Math.round((endMs - startMs) / 1000) : 0;
    const kmR = round2(km);
    const item = {
      id: `gpx-${startMs ? Math.round(startMs / 1000) : `n${pointCount}-${Math.round(kmR * 100)}`}`,
      status: "done",
      sport: info.sport,
      customSport: info.customSport,
      date: startMs ? kstDateStr(startMs) : "",
      timeFrom: startMs ? kstTimeStr(startMs) : "",
      timeTo: startMs && windowSec > 0 ? kstTimeStr(endMs) : "",
      time: "",
      duration: windowSec > 0 ? Math.max(1, Math.round(windowSec / 60)) : 0,
      distance: info.sport === "running" ? kmR : 0,
      pace: info.sport === "running" ? paceTextFrom(windowSec, kmR) : "",
      matches: [],
      sets: [],
      place: "",
      intensity: "",
      memo: name || "",
      createdAt: startMs || 0
    };
    item.time = item.timeTo ? `${item.timeFrom}~${item.timeTo}` : item.timeFrom;
    return { label: "GPX", items: [item] };
  }

  /* ---- TCX ---- */
  function parseTcxWorkout(text) {
    const activity = (text.match(/<Activity\b([^>]*)>([\s\S]*?)<\/Activity>/i) || []);
    const actAttrs = activity[1] || "";
    const actBody = activity[2] || text;
    const sportRaw = xmlAttr(actAttrs, "Sport") || xmlTagText(actBody, "Sport");
    const info = sportRaw ? sportFromType(sportRaw) : { sport: "running", customSport: "" };
    const name = xmlTagText(actBody, "Notes") || "";
    let startMs = 0, endMs = 0, secs = 0, meters = 0, kmFromTrack = 0;
    const tpRe = /<Trackpoint\b[^>]*>([\s\S]*?)<\/Trackpoint>/gi;
    let m, prev = null;
    while ((m = tpRe.exec(actBody))) {
      const body = m[1];
      const t = parseDateCell(xmlTagText(body, "Time"));
      if (t) {
        if (!startMs) startMs = t.ms;
        endMs = t.ms;
      }
      const lat = Number(xmlTagText(body, "LatitudeDegrees"));
      const lon = Number(xmlTagText(body, "LongitudeDegrees"));
      if (isFinite(lat) && isFinite(lon) && lat !== 0 && lon !== 0) {
        const p = { lat, lon };
        if (prev) kmFromTrack += haversineKm(prev, p);
        prev = p;
      }
    }
    const lapRe = /<Lap\b[^>]*>([\s\S]*?)<\/Lap>/gi;
    while ((m = lapRe.exec(actBody))) {
      secs += Number(xmlTagText(m[1], "TotalTimeSeconds")) || 0;
      meters += Number(xmlTagText(m[1], "DistanceMeters")) || 0;
    }
    const idSeen = (actBody.match(/<Id>\s*([^<]+?)\s*<\/Id>/i) || [])[1] || "";
    const idDate = parseDateCell(idSeen);
    if (!startMs && idDate) startMs = idDate.ms;
    if (!endMs && startMs && secs > 0) endMs = startMs + secs * 1000;
    const windowSec = secs > 0 ? Math.round(secs) : (startMs && endMs > startMs ? Math.round((endMs - startMs) / 1000) : 0);
    const km = round2(meters > 0 ? meters / 1000 : kmFromTrack);
    const item = {
      id: `tcx-${startMs ? Math.round(startMs / 1000) : `n${Math.round(km * 100)}-${windowSec}`}`,
      status: "done",
      sport: info.sport,
      customSport: info.customSport,
      date: startMs ? kstDateStr(startMs) : "",
      timeFrom: startMs ? kstTimeStr(startMs) : "",
      timeTo: startMs && windowSec > 0 && endMs ? kstTimeStr(endMs) : "",
      time: "",
      duration: windowSec > 0 ? Math.max(1, Math.round(windowSec / 60)) : 0,
      distance: info.sport === "running" ? km : 0,
      pace: info.sport === "running" ? paceTextFrom(windowSec, km) : "",
      matches: [],
      sets: [],
      place: "",
      intensity: "",
      memo: name,
      createdAt: startMs || 0
    };
    item.time = item.timeTo ? `${item.timeFrom}~${item.timeTo}` : item.timeFrom;
    return { label: "TCX", items: [item] };
  }

  /* ---- 형식 판별 ---- */
  function detectImportKind(name, text) {
    const lower = String(name || "").toLowerCase();
    const ext = (lower.match(/\.([a-z0-9]+)$/) || [])[1] || "";
    const body = String(text == null ? "" : text).replace(/^\uFEFF/, "").replace(/^\s+/, "");
    const head = body.slice(0, 20000);
    if (ext === "json") return "json";
    if (ext === "gpx") return "gpx";
    if (ext === "tcx") return "tcx";
    if (ext === "csv" || ext === "tsv") return "csv";
    if (body.charAt(0) === "{" || body.charAt(0) === "[") return "json";
    if (/<gpx[\s>]/i.test(head)) return "gpx";
    if (/<TrainingCenterDatabase[\s>]/i.test(head)) return "tcx";
    if (/<trkpt[\s>]/i.test(head)) return "gpx";
    if (/<Trackpoint[\s>]/i.test(head)) return "tcx";
    const firstLines = head.split(/\r?\n/).slice(0, 3).join("\n");
    if (firstLines.indexOf(",") >= 0 && /(activity|date|distance|type|time|날짜|거리|종목|운동|시간)/i.test(firstLines)) return "csv";
    return "";
  }

  /*
   * 파일 하나 → { label: "스트라바 CSV" | "가민 CSV" | "GPX" | "TCX" | "JSON", items: [...], error: "" }
   * error: "" | "unknown" | "broken" | "empty"
   */
  function parseWorkoutFile(name, text) {
    const kind = detectImportKind(name, text);
    if (!kind) return { label: "파일", items: [], error: "unknown" };
    if (kind === "json") {
      let list = null;
      try {
        const data = JSON.parse(String(text || ""));
        list = Array.isArray(data) ? data : (data && Array.isArray(data.items) ? data.items : null);
      } catch (err) {
        return { label: "JSON", items: [], error: "broken" };
      }
      if (!list) return { label: "JSON", items: [], error: "broken" };
      const items = list.map(normalizeItem).filter(Boolean);
      return { label: "JSON", items, error: items.length ? "" : "empty" };
    }
    if (kind === "csv") {
      const parsed = parseCsvWorkouts(text);
      if (!parsed) return { label: "CSV", items: [], error: "broken" };
      return { label: parsed.label, items: parsed.items, error: parsed.items.length ? "" : "empty" };
    }
    if (kind === "gpx") {
      const parsed = parseGpxWorkout(text);
      const items = parsed.items.filter((x) => x && x.date);
      return { label: "GPX", items, error: items.length ? "" : "empty" };
    }
    if (kind === "tcx") {
      const parsed = parseTcxWorkout(text);
      const items = parsed.items.filter((x) => x && x.date);
      return { label: "TCX", items, error: items.length ? "" : "empty" };
    }
    return { label: "파일", items: [], error: "unknown" };
  }

  function importErrorMessage(res) {
    if (res.error === "unknown") {
      return "파일을 읽지 못했어요. JSON 백업 파일이나 스트라바·가민 CSV, GPX·TCX 파일인지 확인해 주세요.";
    }
    if (res.error === "broken") {
      return `${res.label} 파일을 읽지 못했어요. 파일이 손상되지 않았는지 확인해 주세요.`;
    }
    if (res.error === "empty") {
      return `${res.label}에서 운동 기록을 찾지 못했어요.`;
    }
    return "";
  }

  /* 브라우저에서 고른 파일 하나를 형식에 맞춰 읽어 지금 기록에 합친다. */
  function importWorkoutFile(file) {
    const fileName = String((file && file.name) || "");
    const reader = new FileReader();
    reader.onload = () => {
      const res = parseWorkoutFile(fileName, String(reader.result || ""));
      if (res.error) {
        alert(importErrorMessage(res));
        return;
      }
      const cleaned = res.items;
      const current = loadAllItems();
      const ok = window.confirm(
        `${res.label} 파일에서 ${cleaned.length}건을 불러옵니다.\n` +
        `지금 있는 ${current.length}건에 합쳐지고, 같은 기록(id)은 불러온 내용으로 바뀝니다.\n\n계속할까요?`
      );
      if (!ok) return;
      const map = new Map(current.map((x) => [x.id, x]));
      cleaned.forEach((x) => map.set(x.id, x));
      const merged = Array.from(map.values());
      try {
        writeStore(merged);
      } catch (err) {
        return;
      }
      state.items = merged;
      if (cloud.session) {
        cleaned.forEach((x) => {
          const item = normalizeItem(map.get(x.id));
          if (item) queueCloudOp({ kind: "upsert", id: item.id, item });
        });
        flushCloudQueue().then(() => renderAuth());
      }
      const dates = merged.map((x) => x.date).filter(Boolean).sort();
      if (dates.length > 0) {
        const last = dates[dates.length - 1];
        const [ny, nm] = last.split("-").map(Number);
        state.calYear = ny;
        state.calMonth = nm - 1;
        state.selectedDate = last;
      }
      render();
      showToast(`${res.label}에서 ${cleaned.length}건을 불러왔어요 (총 ${merged.length}건)`);
    };
    reader.onerror = () => alert("파일을 읽지 못했어요.");
    reader.readAsText(file);
  }

  function filterByPeriod(items) {
    if (state.period === "all") return items;
    const n = new Date();
    if (state.period === "month") {
      const ym = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}`;
      return items.filter((w) => (w.date || "").startsWith(ym));
    }
    const cutoff = new Date(n.getTime() - 30 * 24 * 60 * 60 * 1000);
    const cutoffStr = cutoff.toISOString().slice(0, 10);
    return items.filter((w) => (w.date || "") >= cutoffStr);
  }

  function formatDuration(mins) {
    if (!mins) return "0분";
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h === 0) return `${m}분`;
    if (m === 0) return `${h}시간`;
    return `${h}시간 ${m}분`;
  }

  function durShort(mins) {
    const m = Number(mins) || 0;
    if (!m) return "";
    if (m < 60) return `${m}m`;
    const h = m / 60;
    return `${Number(h.toFixed(h % 1 === 0 ? 0 : 1))}h`;
  }

  function formatPace(mins, km) {
    if (!mins || !km || km <= 0) return "";
    return formatSecondsPerKm((mins * 60) / km);
  }

  function formatSecondsPerKm(secPerKm) {
    if (!secPerKm || secPerKm <= 0) return "";
    const rounded = Math.round(secPerKm);
    const pMin = Math.floor(rounded / 60);
    const pSec = rounded % 60;
    return `${pMin}'${String(pSec).padStart(2, "0")}"/km`;
  }

  function parsePaceSeconds(paceStr) {
    const s = String(paceStr || "").trim().replace(/\/km$/i, "");
    if (!s) return 0;
    const m = s.match(/^(\d+)\s*[':분]\s*(\d{1,2})/);
    if (m) return Number(m[1]) * 60 + Number(m[2]);
    const minOnly = s.match(/^(\d+(?:\.\d+)?)$/);
    if (minOnly) return Math.round(Number(minOnly[1]) * 60);
    return 0;
  }

  function normalizePaceDisplay(paceStr, mins, km) {
    const p = String(paceStr || "").trim();
    if (p) {
      return p.includes("/km") ? p : `${p}/km`;
    }
    return formatPace(mins, km);
  }

  function getItemMatches(w) {
    if (Array.isArray(w.matches) && w.matches.length > 0) return w.matches;
    if (w.result || w.score) return [{ opponent: "", result: w.result || "", score: w.score || "" }];
    return [];
  }

  function getItemSets(w) {
    return Array.isArray(w.sets) ? w.sets : [];
  }

  /* v1.3.2 — 세트 휴식(초) · 시작/종료 시각 계산 도우미 */
  const REST_PRESET_SECS = [30, 60, 90, 120];
  function normRestSec(v) {
    const n = Math.round(Number(v));
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  // 휴식 칩·요약에 쓰는 글자: 120 → "2분", 그 외 "N초" (30초·60초·90초)
  function restSecLabel(sec) {
    const n = Math.round(Number(sec));
    if (!Number.isFinite(n) || n <= 0) return "";
    if (n >= 120 && n % 60 === 0) return `${n / 60}분`;
    return `${n}초`;
  }
  // "HH:MM" → 자정 기준 분. 형식이 틀리면 null.
  function hhmmMins(v) {
    const m = String(v || "").trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return null;
    const h = Number(m[1]), mi = Number(m[2]);
    if (h > 23 || mi > 59) return null;
    return h * 60 + mi;
  }
  // 시작·종료 시각 차이(분). 자정을 넘기면 다음 날로 센다. 시각이 없거나 같으면 0.
  function calcDurationFromRange(fromVal, toVal) {
    const a = hhmmMins(fromVal);
    const b = hhmmMins(toVal);
    if (a === null || b === null) return 0;
    let diff = b - a;
    if (diff < 0) diff += 24 * 60;
    return diff;
  }
  // v1.3.2 — 새 등록 기본 시각: 지금 시각 ~ 지금 + 1시간(자정 넘김 포함)
  function defaultTimeRange() {
    const d = new Date();
    const fmt = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    const from = d.getHours() * 60 + d.getMinutes();
    return { from: fmt(from), to: fmt(from + 60) };
  }

  // 세트 기록을 한 줄로: "벤치프레스 · 4세트" / "벤치프레스 외 1종 · 4세트" / "턱걸이 · 2세트 (맨몸)"
  function setSummaryText(w) {
    const sets = getItemSets(w);
    if (sets.length === 0) return "";
    const names = [];
    sets.forEach((s) => {
      const name = String(s.exercise || "").trim();
      if (name && names.indexOf(name) === -1) names.push(name);
    });
    // 맨몸 세트는 무게가 없으니 '0kg' 대신 (맨몸)으로 알려 준다.
    const bwText = sets.every((s) => s && s.bodyweight) ? " (맨몸)" : "";
    const countText = `${sets.length}세트`;
    // v1.3.2 — 휴식시간이 적힌 세트가 있으면 요약 끝에 함께 보여 준다. (예전 기록은 휴식이 없어 그대로)
    const rests = sets.map((s) => normRestSec(s && s.restSec)).filter((n) => n !== null);
    let restText = "";
    if (rests.length) {
      const lo = Math.min.apply(null, rests);
      const hi = Math.max.apply(null, rests);
      restText = lo === hi ? ` · 휴식 ${restSecLabel(lo)}` : ` · 휴식 ${restSecLabel(lo)}~${restSecLabel(hi)}`;
    }
    if (names.length === 0) return `${countText}${bwText}${restText}`;
    if (names.length === 1) return `${names[0]} · ${countText}${bwText}${restText}`;
    return `${names[0]} 외 ${names.length - 1}종 · ${countText}${bwText}${restText}`;
  }

  function totalSetCount(items) {
    return items.reduce((acc, w) => acc + getItemSets(w).length, 0);
  }

  function formatTimeRange(w) {
    if (w.timeFrom && w.timeTo) return `${w.timeFrom}~${w.timeTo}`;
    if (w.timeFrom) return w.timeFrom;
    return w.time || "";
  }

  function getMatchResult(m) {
    const ms = String(m.myScore ?? "").trim();
    const os = String(m.oppScore ?? "").trim();
    if (ms !== "" && os !== "" && !Number.isNaN(Number(ms)) && !Number.isNaN(Number(os))) {
      const mn = Number(ms);
      const on = Number(os);
      return mn > on ? "win" : (mn < on ? "loss" : "draw");
    }
    return m.result || "";
  }

  function matchScoreText(m) {
    const a = String(m.myScore ?? "").trim();
    const b = String(m.oppScore ?? "").trim();
    if (a !== "" && b !== "" && !Number.isNaN(Number(a)) && !Number.isNaN(Number(b))) return `${a}:${b}`;
    if (m.score) return String(m.score);
    return "vs";
  }

  function matchTagHtml(m) {
    const res = getMatchResult(m);
    const teams = [m.myTeam, m.opponent].filter(Boolean).join(" vs ");
    const label = `${escapeHtml(matchScoreText(m))}${res ? " " + RES_LABEL[res] : ""}`;
    return `<span class="tag ${res || "draw"}"${teams ? ` title="${escapeHtml(teams)}"` : ""}>${label}</span>`;
  }

  function matchTagList(w) {
    return getItemMatches(w).map(matchTagHtml).join("");
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function sportShortLabel(w) {
    if (w.sport === "other" && w.customSport) return w.customSport.slice(0, 2);
    return SPORT_SHORT[w.sport] || "기타";
  }

  function sportFullLabel(w) {
    const sp = sportMap[w.sport] || sportMap.other;
    return w.sport === "other" && w.customSport ? w.customSport : sp.name;
  }

  // 요가 목록 표기: '빈야사 · 코어, 골반·하체' — 고른 항목만 남긴다.
  function yogaTagText(w) {
    const style = String(w.yogaStyle || "").trim();
    const focus = (Array.isArray(w.yogaFocus) ? w.yogaFocus : []).filter(Boolean);
    return [style, focus.length ? focus.join(", ") : ""].filter(Boolean).join(" · ");
  }

  // 필라테스 표기: 수업 형태 / 기구 / 집중 부위를 각각 태그로 나눠 붙인다.
  function pilatesParts(w) {
    const cls = String(w.pilatesClassType || "").trim();
    const equip = (Array.isArray(w.pilatesEquipments) ? w.pilatesEquipments : [])
      .map((v) => String(v == null ? "" : v).trim()).filter(Boolean);
    const custom = String(w.pilatesEquipmentCustom || "").trim();
    if (custom && !equip.includes(custom)) equip.push(custom);
    const focus = (Array.isArray(w.pilatesFocus) ? w.pilatesFocus : [])
      .map((v) => String(v == null ? "" : v).trim()).filter(Boolean);
    return { cls, equip, focus };
  }

  function pilatesTagText(w) {
    const p = pilatesParts(w);
    return [p.cls, p.equip.join(", "), p.focus.join(", ")].filter(Boolean).join(" · ");
  }

  /* ---------------- 크로스핏 WOD ---------------- */
  // 크로스핏은 방식(AMRAP·FOR TIME·EMOM·TABATA)마다 기록하는 항목이 달라서,
  // 고른 방식의 입력 칸만 그린다. 저장은 item.crossfitType(방식)과
  // item.wod(방식별 세부 값) 두 곳에 하고, 나머지 종목은 예전 그대로 둔다.
  const WOD_TYPES = ["amrap", "fortime", "emom", "tabata"];
  const WOD_LABEL = { amrap: "AMRAP", fortime: "FOR TIME", emom: "EMOM", tabata: "TABATA" };
  const WOD_MOVE_HINT = {
    amrap: "이름 · 목표 횟수 · 중량(선택)",
    fortime: "이름 · 목표 횟수 · 중량(선택)",
    emom: "분 · 종목 · 횟수 · 중량(선택)",
    tabata: "이름 · 중량(선택)"
  };

  function emptyWodMove() {
    return { name: "", reps: "", weight: "", minute: "" };
  }

  function emptyWod() {
    return {
      minutes: "",     // AMRAP 운동 시간 · EMOM 총 운동 시간(분)
      cycle: "",       // EMOM 반복 주기(분)
      moves: [emptyWodMove()],
      rounds: "",      // AMRAP 완료 라운드
      extraReps: "",   // AMRAP 마지막 라운드 추가 수행 횟수
      completed: true, // FOR TIME 완료 여부 · EMOM 전체 완료 여부
      timeMin: "",     // FOR TIME 완료 시간(분)
      timeSec: "",     // FOR TIME 완료 시간(초)
      timeCap: "",     // FOR TIME 제한 시간(분, 선택)
      workSec: "20",   // TABATA 운동 시간(초)
      restSec: "10",   // TABATA 휴식 시간(초)
      setCount: "8",   // TABATA 총 세트 수
      setReps: ["", "", "", "", "", "", "", ""]
    };
  }

  // 저장된 값(백업 파일 · 클라우드 · 미니앱 SQLite)을 화면이 기대하는 모양으로 맞춘다.
  function normalizeWod(raw, typeRaw) {
    const src = raw && typeof raw === "object" ? raw : {};
    const typeText = String(typeRaw || src.type || "");
    const type = WOD_TYPES.includes(typeText) ? typeText : "";
    const text = (v) => (v === undefined || v === null ? "" : String(v)).trim();
    const moves = Array.isArray(src.moves)
      ? src.moves
          .filter((m) => m && typeof m === "object")
          .map((m) => ({ name: text(m.name), reps: text(m.reps), weight: text(m.weight), minute: text(m.minute) }))
          .filter((m) => m.name || m.reps || m.weight || m.minute)
      : [];
    const setReps = Array.isArray(src.setReps) ? src.setReps.map(text) : [];
    return {
      type,
      minutes: text(src.minutes),
      cycle: text(src.cycle),
      moves,
      rounds: text(src.rounds),
      extraReps: text(src.extraReps),
      completed: src.completed === false ? false : true,
      timeMin: text(src.timeMin),
      timeSec: text(src.timeSec),
      timeCap: text(src.timeCap),
      workSec: text(src.workSec) || (type === "tabata" ? "20" : ""),
      restSec: text(src.restSec) || (type === "tabata" ? "10" : ""),
      setCount: text(src.setCount) || (type === "tabata" ? "8" : ""),
      setReps
    };
  }

  function wodOf(w) {
    return w && w.wod && typeof w.wod === "object" ? w.wod : {};
  }

  // 종목 이름만 중복 없이 — 목록 태그에 쓴다.
  function wodMoveNames(w) {
    const out = [];
    const moves = Array.isArray(wodOf(w).moves) ? wodOf(w).moves : [];
    moves.forEach((m) => {
      const name = String(m && m.name ? m.name : "").trim();
      if (name && out.indexOf(name) === -1) out.push(name);
    });
    return out;
  }

  // 목록 태그용 종목 요약: "버피 10 · 푸시업 15 외 1종"
  function wodMoveSummary(w) {
    const moves = Array.isArray(wodOf(w).moves) ? wodOf(w).moves : [];
    const parts = [];
    moves.forEach((m) => {
      const name = String(m && m.name ? m.name : "").trim();
      if (!name) return;
      const reps = String(m.reps || "").trim();
      parts.push(reps ? `${name} ${reps}` : name);
    });
    if (!parts.length) return "";
    if (parts.length <= 2) return parts.join(" · ");
    return `${parts.slice(0, 2).join(" · ")} 외 ${parts.length - 2}종`;
  }

  function wodClockText(w) {
    const wod = wodOf(w);
    const hasMin = String(wod.timeMin || "").trim() !== "";
    const hasSec = String(wod.timeSec || "").trim() !== "";
    if (!hasMin && !hasSec) return "";
    return `${pad2(Number(wod.timeMin) || 0)}:${pad2(Number(wod.timeSec) || 0)}`;
  }

  function wodSetCountOf(w) {
    const wod = wodOf(w);
    const n = Number(wod.setCount);
    if (n > 0) return n;
    const reps = Array.isArray(wod.setReps) ? wod.setReps : [];
    return reps.filter((v) => String(v == null ? "" : v).trim() !== "").length || 8;
  }

  function wodSetTotal(w) {
    const reps = Array.isArray(wodOf(w).setReps) ? wodOf(w).setReps : [];
    const n = wodSetCountOf(w);
    return reps.slice(0, n).reduce((acc, v) => acc + (Number(v) || 0), 0);
  }

  // 목록 요약: 방식 + 핵심 결과 (AMRAP 5R+7 / FOR TIME 08:42 / EMOM 10분 / TABATA 8세트 77회)
  function wodSummaryText(w) {
    const type = String(w.crossfitType || "");
    const label = WOD_LABEL[type];
    if (!label) return "";
    const wod = wodOf(w);
    if (type === "amrap") {
      const rounds = String(wod.rounds || "").trim();
      const extra = String(wod.extraReps || "").trim();
      if (rounds) return `${label} ${rounds}R${extra ? `+${extra}` : ""}`;
      const mins = String(wod.minutes || "").trim();
      return mins ? `${label} ${mins}분` : label;
    }
    if (type === "fortime") {
      const clock = wodClockText(w);
      const missed = wod.completed === false ? " 미완료" : "";
      if (!clock) return `${label}${missed}`;
      return `${label} ${clock}${missed}`;
    }
    if (type === "emom") {
      const mins = String(wod.minutes || "").trim();
      const base = mins ? `${label} ${mins}분` : label;
      return wod.completed === false ? `${base} 일부 미완료` : base;
    }
    const total = wodSetTotal(w);
    return `${label} ${wodSetCountOf(w)}세트${total ? ` ${total}회` : ""}`;
  }

  // 달력 칸은 좁아서 핵심 결과만 (5R+7 / 08:42 / 10분 / 8세트)
  function wodCalText(w) {
    const type = String(w.crossfitType || "");
    if (!WOD_LABEL[type]) return "";
    const wod = wodOf(w);
    if (type === "amrap") {
      const rounds = String(wod.rounds || "").trim();
      const extra = String(wod.extraReps || "").trim();
      if (rounds) return `${rounds}R${extra ? `+${extra}` : ""}`;
      const mins = String(wod.minutes || "").trim();
      return mins ? `${mins}분` : "";
    }
    if (type === "fortime") return wodClockText(w);
    if (type === "emom") {
      const mins = String(wod.minutes || "").trim();
      return mins ? `${mins}분` : "";
    }
    return `${wodSetCountOf(w)}세트`;
  }

  /* ---------------- 크로스핏 입력 폼 ---------------- */
  // 값은 state.formWod 에 두고 화면은 그 값을 그린다. 글자를 칠 때는 다시 그리지 않아
  // 커서가 튀지 않고, 행을 더하거나 지울 때만 그 부분만 다시 그린다.
  const WOD_SET_PH = ["예: 12", "예: 11", "예: 10", "예: 10", "예: 9", "예: 9", "예: 8", "예: 8"];

  function wodVal(v) {
    return escapeHtml(v == null ? "" : String(v));
  }

  function wodBoxHtml(key, label, value, placeholder, unit, inputMode) {
    return `<label class="wod-box">
      <span class="wod-box-label">${escapeHtml(label)}</span>
      <span class="wod-box-line"><input class="wod-input" type="text" inputmode="${inputMode || "numeric"}" data-wod-field="${key}" value="${wodVal(value)}" placeholder="${escapeHtml(placeholder)}" maxlength="12" aria-label="${escapeHtml(label)}" />${unit ? `<i class="wod-unit">${escapeHtml(unit)}</i>` : ""}</span>
    </label>`;
  }

  function wodHeadHtml(title, hint, withAdd) {
    const right = withAdd
      ? `<button class="wod-add-link" type="button" data-wod-add="move">＋ 종목 추가</button>`
      : (hint ? `<span class="wod-head-hint">${escapeHtml(hint)}</span>` : "");
    return `<div class="wod-head"><span class="wod-head-title">${escapeHtml(title)}</span>${right}</div>`;
  }

  function wodMoveHtml(m, i, type) {
    const isEmom = type === "emom";
    const isTabata = type === "tabata";
    const minute = isEmom ? `<span class="wod-min">${escapeHtml(String(i + 1))}분</span>` : "";
    const nameAttr = `data-wod-move="${i}" data-wod-key="name"`;
    if (isTabata) {
      return `<div class="wod-move">
        <div class="wod-move-line">${minute}<input class="wod-inp" type="text" ${nameAttr} value="${wodVal(m.name)}" placeholder="예: 버피" maxlength="24" aria-label="종목 이름" /><label class="wod-inp-box wod-inp-w"><input class="wod-inp" type="text" data-wod-move="${i}" data-wod-key="weight" value="${wodVal(m.weight)}" placeholder="예: 40" maxlength="10" aria-label="중량(kg)" /><i class="wod-unit">kg</i></label><button class="wod-x" type="button" data-wod-del="${i}" aria-label="종목 삭제">✕</button></div>
      </div>`;
    }
    const repsPh = type === "fortime" ? "예: 21-15-9" : "예: 10회";
    return `<div class="wod-move">
      <div class="wod-move-line">${minute}<input class="wod-inp" type="text" ${nameAttr} value="${wodVal(m.name)}" placeholder="예: ${type === "fortime" && i === 0 ? "데드리프트" : "버피"}" maxlength="24" aria-label="종목 이름" /><button class="wod-x" type="button" data-wod-del="${i}" aria-label="종목 삭제">✕</button></div>
      <div class="wod-move-foot"><input class="wod-inp" type="text" data-wod-move="${i}" data-wod-key="reps" value="${wodVal(m.reps)}" placeholder="${escapeHtml(repsPh)}" maxlength="14" aria-label="목표 횟수" /><label class="wod-inp-box"><input class="wod-inp" type="text" data-wod-move="${i}" data-wod-key="weight" value="${wodVal(m.weight)}" placeholder="예: 40" maxlength="10" aria-label="중량(kg)" /><i class="wod-unit">kg</i></label></div>
    </div>`;
  }

  function renderWodModes() {
    const box = document.getElementById("wodModes");
    if (!box) return;
    box.innerHTML = WOD_TYPES.map((t) => {
      const on = state.formCrossfitType === t;
      return `<button class="wod-mode${on ? " active" : ""}" type="button" role="tab" aria-selected="${on ? "true" : "false"}" data-wod-mode="${t}">${WOD_LABEL[t]}</button>`;
    }).join("");
  }

  function renderWodMoves() {
    const box = document.getElementById("wodMoves");
    if (!box) return;
    const type = state.formCrossfitType;
    const moves = Array.isArray(state.formWod.moves) && state.formWod.moves.length
      ? state.formWod.moves
      : [emptyWodMove()];
    box.innerHTML = moves.map((m, i) => wodMoveHtml(m, i, type)).join("");
  }

  function renderWodSets() {
    const box = document.getElementById("wodSets");
    if (!box) return;
    const n = Math.max(1, Math.min(30, Number(state.formWod.setCount) || 8));
    const reps = Array.isArray(state.formWod.setReps) ? state.formWod.setReps : [];
    const cells = [];
    for (let i = 0; i < n; i++) {
      const ph = WOD_SET_PH[i] || "예: 10";
      cells.push(`<label class="wod-set"><span class="wod-set-label">${i + 1}세트</span><input class="wod-input" type="text" inputmode="numeric" data-wod-set="${i}" value="${wodVal(reps[i])}" placeholder="${escapeHtml(ph)}" maxlength="4" aria-label="${i + 1}세트 수행 횟수" /></label>`);
    }
    box.innerHTML = cells.join("");
    updateWodTotal();
  }

  function updateWodTotal() {
    const el = document.getElementById("wodSetTotal");
    if (!el) return;
    const n = Math.max(1, Math.min(30, Number(state.formWod.setCount) || 8));
    const reps = Array.isArray(state.formWod.setReps) ? state.formWod.setReps : [];
    const total = reps.slice(0, n).reduce((acc, v) => acc + (Number(v) || 0), 0);
    el.textContent = String(total);
    const cntEl = document.getElementById("wodSetCountTotal");
    if (cntEl) cntEl.textContent = String(n);
  }

  function renderWodUI() {
    renderWodModes();
    const panel = document.getElementById("wodPanel");
    if (!panel) return;
    const type = state.formCrossfitType;
    const wod = state.formWod;
    if (!WOD_LABEL[type]) {
      panel.innerHTML = `<p class="wod-empty">방식을 고르면 그 방식에 맞는 입력 칸이 열려요.</p>`;
      return;
    }
    const parts = [];
    if (type === "amrap") {
      parts.push(wodBoxHtml("minutes", "운동 시간", wod.minutes, "예: 12", "분"));
      parts.push(wodHeadHtml("운동 종목", WOD_MOVE_HINT.amrap, false));
      parts.push(`<div class="wod-moves" id="wodMoves"></div>`);
      parts.push(`<button class="wod-add" type="button" data-wod-add="move">＋ 종목 추가</button>`);
      parts.push(wodHeadHtml("수행 결과", "", false));
      parts.push(`<div class="wod-grid-2">${wodBoxHtml("rounds", "완료 라운드", wod.rounds, "예: 5", "R")}${wodBoxHtml("extraReps", "추가 수행 횟수", wod.extraReps, "예: 7", "회")}</div>`);
    } else if (type === "fortime") {
      parts.push(wodHeadHtml("운동 종목", WOD_MOVE_HINT.fortime, false));
      parts.push(`<div class="wod-moves" id="wodMoves"></div>`);
      parts.push(`<button class="wod-add" type="button" data-wod-add="move">＋ 종목 추가</button>`);
      parts.push(wodHeadHtml("완료 여부", "", false));
      parts.push(`<div class="wod-seg" role="group" aria-label="완료 여부">
        <button class="wod-seg-btn${wod.completed !== false ? " active" : ""}" type="button" data-wod-seg="done">완료</button>
        <button class="wod-seg-btn${wod.completed === false ? " active" : ""}" type="button" data-wod-seg="miss">시간 초과 (미완료)</button>
      </div>`);
      parts.push(`<div class="wod-grid-3">${wodBoxHtml("timeMin", "완료 분", wod.timeMin, "예: 08", "분")}${wodBoxHtml("timeSec", "완료 초", wod.timeSec, "예: 42", "초")}${wodBoxHtml("timeCap", "제한(선택)", wod.timeCap, "예: 12", "분")}</div>`);
    } else if (type === "emom") {
      parts.push(`<div class="wod-grid-2">${wodBoxHtml("minutes", "총 운동 시간", wod.minutes, "예: 10", "분")}${wodBoxHtml("cycle", "반복 주기", wod.cycle, "예: 2", "분")}</div>`);
      parts.push(wodHeadHtml("매분 수행 패턴", WOD_MOVE_HINT.emom, true));
      parts.push(`<div class="wod-moves" id="wodMoves"></div>`);
      parts.push(`<p class="wod-hint" id="wodCycleHint"></p>`);
      parts.push(wodHeadHtml("수행 완료 여부", "", false));
      parts.push(`<div class="wod-seg" role="group" aria-label="수행 완료 여부">
        <button class="wod-seg-btn${wod.completed !== false ? " active" : ""}" type="button" data-wod-seg="done">전체 완료</button>
        <button class="wod-seg-btn${wod.completed === false ? " active" : ""}" type="button" data-wod-seg="miss">일부 미완료</button>
      </div>`);
    } else {
      parts.push(wodHeadHtml("운동 종목", WOD_MOVE_HINT.tabata, true));
      parts.push(`<div class="wod-moves" id="wodMoves"></div>`);
      parts.push(`<div class="wod-grid-3">${wodBoxHtml("workSec", "운동", wod.workSec, "20", "초")}${wodBoxHtml("restSec", "휴식", wod.restSec, "10", "초")}${wodBoxHtml("setCount", "총 세트", wod.setCount, "8", "세트")}</div>`);
      parts.push(wodHeadHtml("세트별 수행 횟수", "", false));
      parts.push(`<div class="wod-sets" id="wodSets"></div>`);
      parts.push(`<div class="wod-total">총 <b id="wodSetTotal">0</b>회 · <span id="wodSetCountTotal">8</span>세트</div>`);
    }
    panel.innerHTML = parts.join("");
    renderWodMoves();
    if (type === "tabata") renderWodSets();
    if (type === "emom") renderWodCycleHint();
  }

  // EMOM 안내: "1~2분 패턴을 총 10분까지 반복해요"
  function renderWodCycleHint() {
    const el = document.getElementById("wodCycleHint");
    if (!el) return;
    const rows = Array.isArray(state.formWod.moves) ? state.formWod.moves.length : 0;
    const mins = String(state.formWod.minutes || "").trim();
    if (rows < 1) {
      el.textContent = "";
      return;
    }
    const pattern = rows === 1 ? "1분" : `1~${rows}분`;
    el.textContent = mins
      ? `${pattern} 패턴을 총 ${mins}분까지 반복해요`
      : `${pattern} 패턴을 총 운동 시간까지 반복해요`;
  }

  function selectWodMode(type) {
    if (!WOD_LABEL[type]) return;
    if (state.formCrossfitType !== type) {
      state.formCrossfitType = type;
      if (type === "tabata") {
        // 기본값: 운동 20초 · 휴식 10초 · 8세트 (사용자가 고칠 수 있다)
        if (!String(state.formWod.workSec || "").trim()) state.formWod.workSec = "20";
        if (!String(state.formWod.restSec || "").trim()) state.formWod.restSec = "10";
        if (!String(state.formWod.setCount || "").trim()) state.formWod.setCount = "8";
        resizeWodSets();
      }
    }
    renderWodUI();
  }

  // 세트 수를 바꾸면 세트 칸 수만 맞춘다. (이미 적어 둔 값은 지우지 않는다)
  function resizeWodSets() {
    const n = Math.max(1, Math.min(30, Number(state.formWod.setCount) || 8));
    const reps = Array.isArray(state.formWod.setReps) ? state.formWod.setReps.slice() : [];
    while (reps.length < n) reps.push("");
    state.formWod.setReps = reps;
  }

  function addWodMove() {
    if (!Array.isArray(state.formWod.moves)) state.formWod.moves = [];
    state.formWod.moves.push(emptyWodMove());
    renderWodMoves();
    renderWodCycleHint();
  }

  function deleteWodMove(idx) {
    const moves = Array.isArray(state.formWod.moves) ? state.formWod.moves : [];
    if (moves.length <= 1) {
      state.formWod.moves = [emptyWodMove()];
    } else if (idx >= 0 && idx < moves.length) {
      moves.splice(idx, 1);
    }
    renderWodMoves();
    renderWodCycleHint();
  }

  // 저장할 값: 빈 칸은 빈 문자열로 두고, 빈 종목 행은 버린다.
  function collectWod() {
    const type = state.formCrossfitType;
    if (!WOD_LABEL[type]) return null;
    const w = state.formWod;
    const text = (v) => String(v == null ? "" : v).trim();
    const moves = (Array.isArray(w.moves) ? w.moves : [])
      .map((m) => ({
        name: text(m.name),
        reps: text(m.reps),
        weight: text(m.weight),
        minute: text(m.minute)
      }))
      .filter((m) => m.name || m.reps || m.weight);
    const out = {
      type,
      minutes: "",
      cycle: "",
      moves,
      timeMin: "",
      timeSec: "",
      timeCap: "",
      workSec: "",
      restSec: "",
      setCount: "",
      setReps: []
    };
    if (type === "amrap") {
      out.minutes = text(w.minutes);
      out.rounds = text(w.rounds);
      out.extraReps = text(w.extraReps);
      out.completed = true;
    } else if (type === "fortime") {
      out.timeMin = text(w.timeMin);
      out.timeSec = text(w.timeSec);
      out.timeCap = text(w.timeCap);
      out.completed = w.completed !== false;
    } else if (type === "emom") {
      out.minutes = text(w.minutes);
      out.cycle = text(w.cycle);
      // 매분 배지는 순서대로 — 나중에 되살릴 수 있게 분도 함께 적어 둔다.
      out.moves = moves.map((m, i) => ({ ...m, minute: m.minute || String(i + 1) }));
      out.completed = w.completed !== false;
    } else {
      out.workSec = text(w.workSec) || "20";
      out.restSec = text(w.restSec) || "10";
      out.setCount = text(w.setCount) || "8";
      const n = Math.max(1, Math.min(30, Number(out.setCount) || 8));
      out.setReps = (Array.isArray(w.setReps) ? w.setReps : []).slice(0, n).map(text);
      out.completed = true;
    }
    return out;
  }

  /* ---------------- Calendar ---------------- */
  // 달력 칸에 들어갈 총 전적. 0인 항목은 빼고 띄어쓰기 없이 붙인다. (3승1패 / 2승 / 1승1무1패)
  function matchRecordShort(matches) {
    let wins = 0, losses = 0, draws = 0;
    matches.forEach((m) => {
      const res = getMatchResult(m);
      if (res === "win") wins++;
      else if (res === "loss") losses++;
      else if (res === "draw") draws++;
    });
    if (wins + losses + draws === 0) return "";
    return [wins ? `${wins}승` : "", draws ? `${draws}무` : "", losses ? `${losses}패` : ""].join("");
  }

  // 달력 칸 문구: 아이콘은 그리는 쪽에서 붙이고, 여기서는 글자만 돌려준다.
  function calEventText(w) {
    if (w.status === "plan") return { text: "예정", plan: true };
    if (w.sport === "crossfit") {
      const wodText = wodCalText(w);
      if (wodText) return { text: wodText, plan: false };
    }
    // 헬스는 세트 수 대신 운동 시간을 보여 준다. (아래 시간 표기로 내려간다)
    if (w.sport === "running") {
      const km = Number(w.distance) || 0;
      if (km > 0) return { text: `${Number(km.toFixed(2))}km`, plan: false };
    }
    if (w.sport === "tennis" || w.sport === "badminton") {
      const rec = matchRecordShort(getItemMatches(w));
      if (rec) return { text: rec, plan: false };
    }
    if (w.sport === "soccer") {
      const ms = getItemMatches(w);
      if (ms.length) {
        const txt = matchScoreText(ms[0]);
        if (txt && txt !== "vs") return { text: txt, plan: false };
      }
    }
    const d = durShort(w.duration);
    return { text: d || "", plan: false };
  }

  function renderCalendar(all) {
    const y = state.calYear;
    const m = state.calMonth;
    document.getElementById("calMonthTitle").textContent = `${y}년 ${m + 1}월`;
    const rangeEl = document.getElementById("monthRangeText");
    if (rangeEl) {
      const lastDay = new Date(y, m + 1, 0).getDate();
      rangeEl.textContent = `${m + 1}월 1일 - ${m + 1}월 ${lastDay}일`;
    }

    const byDate = {};
    all.forEach((w) => {
      if (!w.date) return;
      if (!byDate[w.date]) byDate[w.date] = [];
      byDate[w.date].push(w);
    });
    Object.keys(byDate).forEach((k) => {
      byDate[k].sort((a, b) => {
        if (a.status !== b.status) return a.status === "plan" ? 1 : -1;
        return (b.createdAt || 0) - (a.createdAt || 0);
      });
    });

    const firstDay = new Date(y, m, 1).getDay();
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const prevMonthDays = new Date(y, m, 0).getDate();
    const today = todayStr();

    const cells = [];
    for (let i = firstDay - 1; i >= 0; i--) {
      const day = prevMonthDays - i;
      const pm = m === 0 ? 11 : m - 1;
      const py = m === 0 ? y - 1 : y;
      cells.push({ date: fmtDateStr(py, pm, day), day, outside: true });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ date: fmtDateStr(y, m, d), day: d, outside: false });
    }
    const rem = (7 - (cells.length % 7)) % 7;
    for (let d = 1; d <= rem; d++) {
      const nm = m === 11 ? 0 : m + 1;
      const ny = m === 11 ? y + 1 : y;
      cells.push({ date: fmtDateStr(ny, nm, d), day: d, outside: true });
    }

    const selectedIndex = cells.findIndex((c) => c.date === state.selectedDate);
    const activeRow = selectedIndex >= 0 ? Math.floor(selectedIndex / 7) : -1;

    const calGrid = document.getElementById("calGrid");
    calGrid.innerHTML = cells.map((c, i) => {
      const items = byDate[c.date] || [];
      const eventHtml = (w) => {
        const sp = sportMap[w.sport] || sportMap.other;
        const ev = calEventText(w);
        const color = ev.plan ? "var(--accent)" : sp.color;
        const tail = ev.text ? ` ${escapeHtml(ev.text)}` : "";
        return `<span class="cal-ev${ev.plan ? " plan" : ""}" style="--c:${color}">${sportIconHtml(sp)}${tail}</span>`;
      };
      let evs = "";
      let more = "";
      if (items.length > 2) {
        evs = eventHtml(items[0]);
        more = `<span class="cal-more">+${items.length - 1}</span>`;
      } else {
        evs = items.map(eventHtml).join("");
      }

      const cls = [
        "cal-cell",
        c.outside ? "outside" : "",
        c.date === today ? "today" : "",
        c.date === state.selectedDate ? "selected" : "",
        (activeRow >= 0 && Math.floor(i / 7) === activeRow) ? "week-active" : ""
      ].filter(Boolean).join(" ");

      return `
        <button class="${cls}" type="button" data-cal-date="${c.date}" aria-label="${c.date}">
          <span class="cal-day"><span class="cal-day-num">${c.day}</span></span>
          <span class="cal-evs">${evs}${more}</span>
        </button>
      `;
    }).join("");

    calGrid.querySelectorAll("[data-cal-date]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.selectedDate = btn.dataset.calDate;
        const [ny, nm] = state.selectedDate.split("-").map(Number);
        state.calYear = ny;
        state.calMonth = nm - 1;
        render();
      });
    });

    // Day agenda
    const selItems = byDate[state.selectedDate] || [];
    const dParts = state.selectedDate.split("-").map(Number);
    const isToday = state.selectedDate === today;
    const wd = WEEKDAY_KO[new Date(dParts[0], dParts[1] - 1, dParts[2]).getDay()];
    document.getElementById("dayAgendaTitle").textContent =
      `${dParts[1]}월 ${dParts[2]}일 ${wd}요일`;

    const dayItemsEl = document.getElementById("dayItems");
    // 목록을 다시 그릴 때는 행이 모두 닫힌 상태로 시작한다.
    state.swipeOpenId = null;
    if (selItems.length === 0) {
      dayItemsEl.innerHTML = `<div class="day-empty">이 날 등록된 운동 일정이나 기록이 없어요.</div>`;
    } else {
      dayItemsEl.innerHTML = selItems.map((w) => entryHtml(w, true, false)).join("");
    }
  }

  /* ---------------- Entry rows ---------------- */
  function entryHtml(w, swipeable, showMemo) {
    const sp = sportMap[w.sport] || sportMap.other;
    const label = sportFullLabel(w);
    const isPlan = w.status === "plan";
    const tRange = formatTimeRange(w);
    const tags = [];

    if (isPlan) tags.push(`<span class="tag plan">예정</span>`);
    if (!isPlan) {
      // 여러 경기는 한 줄 전적으로, 한 경기면 그 스코어로 요약한다.
      const ms = getItemMatches(w);
      if (ms.length === 1) tags.push(matchTagHtml(ms[0]));
      else if (ms.length > 1) tags.push(`<span class="tag win">${escapeHtml(matchRecordShort(ms))}</span>`);
    }
    if (!isPlan && w.sport === "running") {
      const pace = normalizePaceDisplay(w.pace, Number(w.duration), Number(w.distance));
      if (pace) tags.push(`<span class="tag">${escapeHtml(pace)}</span>`);
    }
    if (!isPlan && w.sport === "fitness") {
      const setSum = setSummaryText(w);
      if (setSum) tags.push(`<span class="tag">${escapeHtml(setSum)}</span>`);
    }
    if (!isPlan && w.sport === "yoga") {
      const yogaTag = yogaTagText(w);
      if (yogaTag) tags.push(`<span class="tag">${escapeHtml(yogaTag)}</span>`);
    }
    if (!isPlan && w.sport === "crossfit") {
      const wodText = wodSummaryText(w);
      if (wodText) tags.push(`<span class="tag wod">${escapeHtml(wodText)}</span>`);
      const moveText = wodMoveSummary(w);
      if (moveText) tags.push(`<span class="tag">${escapeHtml(moveText)}</span>`);
    }
    if (!isPlan && w.sport === "pilates") {
      const p = pilatesParts(w);
      if (p.cls) tags.push(`<span class="tag">${escapeHtml(p.cls)}</span>`);
      if (p.equip.length) tags.push(`<span class="tag">${escapeHtml(p.equip.join(" · "))}</span>`);
      if (p.focus.length) tags.push(`<span class="tag">${escapeHtml(p.focus.join(" · "))}</span>`);
    }
    // 완료한 운동은 오른쪽에 상태(완료)를 두고, 시간대는 왼쪽 요약 줄로 옮긴다.
    if (!isPlan && tRange) tags.push(`<span class="tag">${escapeHtml(tRange)}</span>`);
    const tagsHtml = tags.length
      ? `<div class="entry-tags">${tags.join(`<span class="tag-sep">·</span>`)}</div>`
      : "";

    let val = "";
    let sub = "";
    if (isPlan) {
      val = tRange || "시간 미정";
      sub = "";
    } else if (w.sport === "running" && Number(w.distance) > 0) {
      val = `${Number(Number(w.distance).toFixed(2))}km`;
      sub = `<span class="entry-status">완료</span>`;
    } else {
      val = formatDuration(Number(w.duration) || 0);
      sub = `<span class="entry-status">완료</span>`;
    }

    const memoHtml = (showMemo && w.memo)
      ? `<p class="entry-memo">${escapeHtml(w.memo)}</p>`
      : "";

    const sideAction = isPlan
      ? `<button class="mini-done" type="button" data-complete="${escapeHtml(w.id)}">완료</button>`
      : "";

    const row = `
      <div class="entry" data-open="${escapeHtml(w.id)}" role="button" tabindex="0" style="--s:${sp.soft};--c:${isPlan ? "var(--text)" : sp.color}">
        <span class="entry-ico" aria-hidden="true">${sportIconHtml(sp)}</span>
        <div class="entry-main">
          <div class="entry-title">${escapeHtml(label)}${w.place ? `<span class="entry-place"> · ${escapeHtml(w.place)}</span>` : ""}</div>
          ${tagsHtml}
          ${memoHtml}
        </div>
        <div class="entry-side">
          <span class="entry-val">${escapeHtml(val)}</span>
          ${sub ? `<span class="entry-sub">${sub}</span>` : ""}
          ${sideAction}
        </div>
      </div>
    `;

    if (!swipeable) return row;
    return `
      <div class="swipe-wrap" data-swipe-id="${escapeHtml(w.id)}">
        <button class="swipe-del" type="button" data-swipe-delete="${escapeHtml(w.id)}" aria-label="삭제" title="삭제"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M3 6h18" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6" /><path d="M14 11v6" /></svg></button>
        ${row}
      </div>
    `;
  }

  /* ---------------- Month summary bar ---------------- */
  function renderMonthBar(all) {
    const ym = `${state.calYear}-${String(state.calMonth + 1).padStart(2, "0")}`;
    const done = all.filter((w) => w.status !== "plan" && (w.date || "").startsWith(ym));
    const mins = done.reduce((a, w) => a + (Number(w.duration) || 0), 0);
    const km = done.filter((w) => w.sport === "running").reduce((a, w) => a + (Number(w.distance) || 0), 0);
    const setText = (id, v) => {
      const el = document.getElementById(id);
      if (el) el.textContent = v;
    };
    setText("barSessions", String(done.length));
    setText("barTime", mins > 0 ? (mins / 60).toFixed(1) : "0");
    setText("barDist", km > 0 ? km.toFixed(1) : "0");
    const barDistEl = document.getElementById("barDist");
    if (barDistEl) barDistEl.classList.toggle("zero", !(km > 0));
  }

  /* ---------------- Views ---------------- */
  function applyView() {
    const v = state.view;
    document.querySelectorAll("[data-view-section]").forEach((el) => {
      el.hidden = el.dataset.viewSection !== v;
    });
    document.querySelectorAll(".nav-btn[data-nav]").forEach((b) => {
      b.classList.toggle("active", b.dataset.nav === v);
    });
    const monthRow = document.getElementById("monthRow");
    if (monthRow) monthRow.hidden = v !== "calendar";
  }

  function goView(v) {
    state.view = v;
    applyView();
    window.scrollTo(0, 0);
  }

  /* ---------------- Render ---------------- */
  function render() {
    const all = loadAllItems();
    const dataCountEl = document.getElementById("dataCount");
    if (dataCountEl) dataCountEl.textContent = `${all.length}건 저장됨`;

    applyView();
    renderCalendar(all);
    renderMonthBar(all);

    const logs = all
      .filter((w) => w.status !== "plan")
      .sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return (b.createdAt || 0) - (a.createdAt || 0);
      });

    const periodLogs = filterByPeriod(logs);

    // Hero stats (completed logs only)
    const totalSessions = periodLogs.length;
    const totalMins = periodLogs.reduce((acc, w) => acc + (Number(w.duration) || 0), 0);
    const totalKm = periodLogs
      .filter((w) => w.sport === "running")
      .reduce((acc, w) => acc + (Number(w.distance) || 0), 0);

    document.getElementById("totalSessions").textContent = totalSessions;
    if (totalMins >= 60) {
      document.getElementById("totalTime").textContent = (totalMins / 60).toFixed(1).replace(/\.0$/, "");
      document.getElementById("totalTimeUnit").textContent = "시간";
    } else {
      document.getElementById("totalTime").textContent = totalMins;
      document.getElementById("totalTimeUnit").textContent = "분";
    }
    document.getElementById("totalDist").textContent = Number(totalKm.toFixed(2));
    const totalDistBox = document.getElementById("totalDistBox");
    if (totalDistBox) totalDistBox.classList.toggle("zero", !(totalKm > 0));

    // Distribution bar
    const distBar = document.getElementById("distBar");
    if (totalSessions === 0) {
      distBar.innerHTML = "";
    } else {
      distBar.innerHTML = SPORTS.map((sp) => {
        const cnt = periodLogs.filter((w) => w.sport === sp.id).length;
        if (!cnt) return "";
        const pct = ((cnt / totalSessions) * 100).toFixed(1);
        return `<div class="dist-seg" style="width:${pct}%;background:${sp.color};"></div>`;
      }).join("");
    }

    // Sport summary grid: 기록이 많은 종목이 앞으로, 0회는 뒤로 (동률은 기본 순서)
    const cntBySport = {};
    periodLogs.forEach((w) => { cntBySport[w.sport] = (cntBySport[w.sport] || 0) + 1; });
    const orderedSports = SPORTS.slice().sort((a, b) => {
      const ca = cntBySport[a.id] || 0;
      const cb = cntBySport[b.id] || 0;
      if (ca !== cb) return cb - ca;
      return SPORTS.indexOf(a) - SPORTS.indexOf(b);
    });
    const sportGrid = document.getElementById("sportGrid");
    sportGrid.innerHTML = orderedSports.map((sp) => {
      const items = periodLogs.filter((w) => w.sport === sp.id);
      const cnt = items.length;
      const mins = items.reduce((a, w) => a + (Number(w.duration) || 0), 0);
      const km = items.reduce((a, w) => a + (Number(w.distance) || 0), 0);
      const lastDate = items.length ? items[0].date.slice(5).replace("-", "/") : "-";
      const isSelected = state.filterSport === sp.id;
      let detail = cnt ? `<strong>${formatDuration(mins)}</strong> · 최근 ${lastDate}` : "아직 기록 없음";
      if (sp.id === "running" && km > 0) {
        let runSecSum = 0;
        let runKmSum = 0;
        items.forEach((w) => {
          const d = Number(w.distance) || 0;
          if (d <= 0) return;
          const pSec = parsePaceSeconds(w.pace);
          if (pSec > 0) {
            runSecSum += pSec * d;
            runKmSum += d;
          } else if (Number(w.duration) > 0) {
            runSecSum += Number(w.duration) * 60;
            runKmSum += d;
          }
        });
        const avgPace = runKmSum > 0 ? formatSecondsPerKm(runSecSum / runKmSum) : "";
        detail = `<strong>${Number(km.toFixed(2))}km</strong>${avgPace ? ` · ${avgPace}` : ` · ${formatDuration(mins)}`}`;
      } else if ((sp.id === "tennis" || sp.id === "badminton" || sp.id === "soccer") && cnt > 0) {
        let wins = 0, losses = 0, draws = 0;
        items.forEach((w) => {
          getItemMatches(w).forEach((m) => {
            const res = getMatchResult(m);
            if (res === "win") wins++;
            else if (res === "loss") losses++;
            else if (res === "draw") draws++;
          });
        });
        const totalMatches = wins + losses + draws;
        if (totalMatches > 0) {
          const rec = [`${wins}승`, draws ? `${draws}무` : "", `${losses}패`].filter(Boolean).join(" ");
          const winRate = Math.round((wins / totalMatches) * 100);
          detail = `<strong>${rec}</strong> (${winRate}%) · ${formatDuration(mins)}`;
        }
      } else if (sp.id === "crossfit" && cnt > 0) {
        const wodCount = items.filter((w) => w.crossfitType).length;
        if (wodCount > 0) detail = `<strong>${wodCount} WOD</strong> · ${formatDuration(mins)}`;
      } else if (sp.id === "fitness" && cnt > 0) {
        const setCount = totalSetCount(items);
        if (setCount > 0) detail = `<strong>${setCount}세트</strong> · ${formatDuration(mins)}`;
      }
      return `
        <button class="sport-card ${isSelected ? "selected" : ""}${cnt === 0 ? " is-zero" : ""}" type="button" data-sport="${sp.id}" style="--sport-color:${sp.color};--sport-soft:${sp.soft};">
          <div class="sport-card-top">
            <span class="sport-card-name">${sportIconHtml(sp)} ${sp.name}</span>
            <span class="sport-card-cnt">${cnt}회</span>
          </div>
          <div class="sport-card-meta">${detail}</div>
        </button>
      `;
    }).join("");

    sportGrid.querySelectorAll(".sport-card").forEach((btn) => {
      btn.addEventListener("click", () => {
        const sp = btn.dataset.sport;
        state.filterSport = state.filterSport === sp ? "all" : sp;
        state.view = "all";
        render();
        window.scrollTo(0, 0);
      });
    });

    // Filter strip
    const allSorted = [...all].sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
    const periodAll = filterByPeriod(allSorted);

    // 전체 칩은 맨 앞 고정, 종목 칩은 지금 기간 안 기록이 많은 순서로 (동률은 기본 순서)
    const filterStrip = document.getElementById("filterStrip");
    const countBySport = {};
    periodAll.forEach((w) => { countBySport[w.sport] = (countBySport[w.sport] || 0) + 1; });
    const chips = [
      { id: "all", name: "전체", emoji: "📋" },
      ...SPORTS
        .map((sp, idx) => ({ sp, idx, cnt: countBySport[sp.id] || 0 }))
        .sort((a, b) => (b.cnt - a.cnt) || (a.idx - b.idx))
        .map((x) => x.sp)
    ];
    filterStrip.innerHTML = chips.map((c) => {
      const cnt = c.id === "all" ? periodAll.length : (countBySport[c.id] || 0);
      return `<button class="filter-chip ${state.filterSport === c.id ? "active" : ""}" type="button" data-filter="${c.id}">${sportIconHtml(c)} ${c.name} ${cnt}</button>`;
    }).join("");

    filterStrip.querySelectorAll(".filter-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.filterSport = btn.dataset.filter;
        render();
      });
    });

    // Filtered log & plan list
    let filtered = periodAll;
    if (state.filterSport !== "all") {
      filtered = filtered.filter((w) => w.sport === state.filterSport);
    }
    if (state.search.trim()) {
      const q = state.search.trim().toLowerCase();
      filtered = filtered.filter((w) => {
        const matchFields = getItemMatches(w).flatMap((m) => [m.myTeam, m.opponent, m.score]);
        const setFields = getItemSets(w).map((s) => s.exercise);
        return [w.memo, w.place, w.score, w.customSport, w.yogaStyle, ...(Array.isArray(w.yogaFocus) ? w.yogaFocus : []), w.pilatesClassType, ...(Array.isArray(w.pilatesEquipments) ? w.pilatesEquipments : []), w.pilatesEquipmentCustom, ...(Array.isArray(w.pilatesFocus) ? w.pilatesFocus : []), w.crossfitType, ...wodMoveNames(w), sportMap[w.sport]?.name, ...matchFields, ...setFields]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q));
      });
    }

    const logList = document.getElementById("logList");
    if (filtered.length === 0) {
      logList.innerHTML = `
        <div class="empty-state">
          <strong>${all.length === 0 ? "빈 기록장으로 시작합니다" : "아직 표시할 운동 기록이 없어요"}</strong>
          ${all.length === 0
            ? "아래 ＋ 버튼으로 첫 운동을 남겨 보세요. 기록은 이 브라우저에 저장됩니다."
            : "다른 종목을 고르거나 검색어를 지워 보세요."}
        </div>
      `;
    } else {
      const dates = [];
      const grouped = new Map();
      filtered.forEach((w) => {
        const d = w.date || "날짜 없음";
        if (!grouped.has(d)) {
          grouped.set(d, []);
          dates.push(d);
        }
        grouped.get(d).push(w);
      });

      logList.innerHTML = dates.map((d) => {
        const rows = grouped.get(d);
        let head = d;
        if (/^\d{4}-\d{2}-\d{2}$/.test(d)) {
          const [yy, mm, dd] = d.split("-").map(Number);
          head = `${mm}월 ${dd}일 (${WEEKDAY_KO[new Date(yy, mm - 1, dd).getDay()]})`;
        }
        return `
          <div class="list-day">
            <div class="list-day-head">
              <span>${escapeHtml(head)}</span>
              <span class="cnt">${rows.length}건</span>
            </div>
            <div class="list-day-rows">${rows.map((w) => entryHtml(w, true, true)).join("")}</div>
          </div>
        `;
      }).join("");
    }

    bindEntryActions();
  }

  function bindEntryActions() {
    document.querySelectorAll("[data-open]").forEach((el) => {
      el.addEventListener("click", () => openEditSheet(el.dataset.open));
    });
    document.querySelectorAll("[data-complete]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        if (e && e.stopPropagation) e.stopPropagation();
        openEditSheet(btn.dataset.complete, true);
      });
    });
  }

  /* ---------------- Calendar nav ---------------- */
  // 달 이동: 화살표 버튼과 달력 좌우 스와이프가 같이 쓴다.
  function shiftMonth(delta) {
    let m = state.calMonth + delta;
    if (m < 0) { state.calYear--; m = 11; }
    if (m > 11) { state.calYear++; m = 0; }
    state.calMonth = m;
    render();
  }

  // 달력 좌우 스와이프: 오른쪽으로 밀면 이전 달, 왼쪽으로 밀면 다음 달.
  // 세로 스크롤(|dy|가 더 큼)과 날짜 탭은 건드리지 않는다.
  const CAL_SWIPE_MIN = 48;

  function bindCalendarSwipe() {
    const grid = document.getElementById("calGrid");
    if (!grid) return;
    let sx = 0, sy = 0, pid = null, tracking = false, horizontal = false;

    grid.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      tracking = true;
      horizontal = false;
      sx = e.clientX;
      sy = e.clientY;
      pid = e.pointerId;
    }, { passive: true });

    grid.addEventListener("pointermove", (e) => {
      if (!tracking) return;
      const dx = e.clientX - sx;
      const dy = e.clientY - sy;
      if (!horizontal) {
        if (Math.abs(dx) < 12) return;
        if (Math.abs(dx) <= Math.abs(dy) * 1.2) { tracking = false; return; }
        horizontal = true;
        try { if (pid != null && grid.setPointerCapture) grid.setPointerCapture(pid); } catch (err) {}
      }
      if (e.cancelable) e.preventDefault();
    }, { passive: false });

    grid.addEventListener("pointerup", (e) => {
      if (!tracking) return;
      tracking = false;
      if (!horizontal) return;
      horizontal = false;
      const dx = e.clientX - sx;
      const dy = e.clientY - sy;
      if (Math.abs(dx) < CAL_SWIPE_MIN || Math.abs(dx) <= Math.abs(dy) * 1.2) return;
      shiftMonth(dx > 0 ? -1 : 1);
    });

    grid.addEventListener("pointercancel", () => {
      tracking = false;
      horizontal = false;
    });
  }

  function closeSwipeRows(exceptId) {
    document.querySelectorAll("#dayItems .swipe-wrap.open, #logList .swipe-wrap.open").forEach((wrap) => {
      if (exceptId && wrap.dataset.swipeId === exceptId) return;
      wrap.classList.remove("open");
      const ent = wrap.querySelector(".entry");
      if (ent) { ent.style.transition = ""; ent.style.transform = ""; }
    });
    if (state.swipeOpenId && state.swipeOpenId !== exceptId) state.swipeOpenId = null;
  }

  async function swipeDeleteItem(id) {
    if (!id) return;
    try {
      await deleteWorkoutItem(id);
      state.swipeOpenId = null;
      state.confirmDeleteId = null;
      render();
      showToast("삭제했어요");
    } catch (err) {
      state.swipeOpenId = null;
      render();
      showToast("삭제에 실패했어요. 다시 시도해 주세요.");
    }
  }

  // 선택일 행: 왼쪽으로 밀면 원형 휴지통 삭제 버튼이 나오고, 오른쪽으로 밀면 원복된다.
  const SWIPE_DEL_W = 70;
  const SWIPE_OPEN_MIN = 40;

  function bindSwipeList(list) {
    if (!list) return;
    let wrap = null, entry = null, sx = 0, sy = 0, dx = 0, tracking = false, horizontal = false, moved = false;

    const reset = () => {
      tracking = false;
      horizontal = false;
      wrap = null;
      entry = null;
    };

    list.addEventListener("pointerdown", (e) => {
      const w = e.target && e.target.closest ? e.target.closest(".swipe-wrap") : null;
      if (!w) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      wrap = w;
      entry = w.querySelector(".entry");
      sx = e.clientX;
      sy = e.clientY;
      dx = 0;
      tracking = true;
      horizontal = false;
      moved = false;
      if (entry) entry.style.transition = "none";
      closeSwipeRows(w.dataset.swipeId);
    }, { passive: true });

    list.addEventListener("pointermove", (e) => {
      if (!tracking || !wrap) return;
      const mx = e.clientX - sx;
      const my = e.clientY - sy;
      if (!horizontal) {
        if (Math.abs(mx) < 10) return;
        if (Math.abs(mx) <= Math.abs(my) * 1.2) {
          tracking = false;
          if (entry) { entry.style.transition = ""; entry.style.transform = ""; }
          wrap = null;
          entry = null;
          return;
        }
        horizontal = true;
      }
      moved = true;
      dx = mx;
      const base = wrap.classList.contains("open") ? -SWIPE_DEL_W : 0;
      const next = Math.max(-SWIPE_DEL_W - 24, Math.min(0, base + mx));
      if (entry) entry.style.transform = `translateX(${next}px)`;
      if (e.cancelable) e.preventDefault();
    }, { passive: false });

    list.addEventListener("pointerup", () => {
      if (!tracking && !horizontal) { reset(); return; }
      if (wrap && entry && horizontal) {
        entry.style.transition = "";
        const base = wrap.classList.contains("open") ? -SWIPE_DEL_W : 0;
        const next = base + dx;
        if (next <= -SWIPE_OPEN_MIN) {
          wrap.classList.add("open");
          entry.style.transform = `translateX(${-SWIPE_DEL_W}px)`;
          state.swipeOpenId = wrap.dataset.swipeId;
        } else {
          wrap.classList.remove("open");
          entry.style.transform = "";
          if (state.swipeOpenId === wrap.dataset.swipeId) state.swipeOpenId = null;
        }
      }
      reset();
    });

    list.addEventListener("pointercancel", () => {
      if (entry) { entry.style.transition = ""; entry.style.transform = ""; }
      reset();
    });

    // 스와이프 뒤의 click은 수정 시트를 열지 않고, 열린 행이 있으면 탭한 번은 닫기만 한다.
    list.addEventListener("click", (e) => {
      if (moved) {
        moved = false;
        if (e.cancelable) e.preventDefault();
        e.stopPropagation();
        return;
      }
      const delBtn = e.target && e.target.closest ? e.target.closest("[data-swipe-delete]") : null;
      if (delBtn) {
        e.preventDefault();
        e.stopPropagation();
        swipeDeleteItem(delBtn.dataset.swipeDelete);
        return;
      }
      if (state.swipeOpenId) {
        state.swipeOpenId = null;
        closeSwipeRows(null);
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);
  }

  document.getElementById("prevMonthBtn").addEventListener("click", () => {
    shiftMonth(-1);
  });

  document.getElementById("nextMonthBtn").addEventListener("click", () => {
    shiftMonth(1);
  });

  document.getElementById("todayBtn").addEventListener("click", () => {
    const n = new Date();
    state.calYear = n.getFullYear();
    state.calMonth = n.getMonth();
    state.selectedDate = todayStr();
    state.view = "calendar";
    render();
  });

  document.getElementById("dayAddBtn").addEventListener("click", () => {
    const defaultMode = state.selectedDate <= todayStr() ? "done" : "plan";
    openAddSheet(state.selectedDate, defaultMode);
  });

  // 하단 바 하나로 화면을 바꾼다 (상단 탭 없음)
  document.getElementById("jumpCalBtn").addEventListener("click", () => goView("calendar"));
  document.getElementById("jumpAllBtn").addEventListener("click", () => goView("all"));
  document.getElementById("jumpSummaryBtn").addEventListener("click", () => goView("summary"));

  // Header utilities
  document.getElementById("headerSearchBtn").addEventListener("click", () => {
    goView("all");
    const inp = document.getElementById("searchInput");
    if (inp && inp.focus) inp.focus();
  });

  // Period & search
  document.querySelectorAll(".period-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.period = btn.dataset.period;
      document.querySelectorAll(".period-pill").forEach((b) => {
        b.classList.toggle("active", b.dataset.period === state.period);
      });
      render();
    });
  });

  document.getElementById("searchInput").addEventListener("input", (e) => {
    state.search = e.target.value;
    render();
  });

  /* ---------------- Sheet helpers: 배경 스크롤 잠금 · 당겨서 닫기 ---------------- */
  let pageScrollLockY = 0;

  function anySheetOpen() {
    return !!document.querySelector(".sheet-backdrop.open");
  }

  function lockPageScroll() {
    if (document.body.classList.contains("sheet-open")) return;
    pageScrollLockY = window.scrollY || window.pageYOffset || 0;
    document.documentElement.classList.add("sheet-open");
    document.body.classList.add("sheet-open");
  }

  function unlockPageScroll() {
    if (!document.body.classList.contains("sheet-open")) return;
    document.body.classList.remove("sheet-open");
    document.documentElement.classList.remove("sheet-open");
    window.scrollTo(0, pageScrollLockY);
  }

  function openSheetModal(backdrop) {
    backdrop.classList.add("open");
    resetSheetScroll(backdrop);
    lockPageScroll();
  }

  // 시트를 열 때마다 안쪽 스크롤을 항상 맨 위(종목 고르는 곳)에서 시작한다.
  // display:none → flex 로 바뀐 직후에는 높이가 아직 계산되지 않아 첫 지정이 무시될 수 있어,
  // 다음 프레임과 잠깐 뒤(모바일 사파리·크롬)에 한 번씩 더 맞춘다.
  function resetSheetScroll(backdrop) {
    const scrollers = backdrop ? Array.prototype.slice.call(backdrop.querySelectorAll(".sheet")) : [];
    if (!scrollers.length) return;
    const setTop = () => scrollers.forEach((el) => { el.scrollTop = 0; });
    setTop();
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => {
        setTop();
        requestAnimationFrame(setTop);
      });
    }
    window.setTimeout(setTop, 60);
  }

  function closeSheetModal(backdrop) {
    backdrop.classList.remove("open");
    if (!anySheetOpen()) unlockPageScroll();
  }

  // 시트 본문이 맨 위일 때 아래로 당기면 시트가 따라 내려오고, 70px 넘게 당기면 닫힌다.
  const SHEET_PULL_CLOSE = 70;

  function bindSheetPull(sheetEl, backdrop) {
    let startY = 0, dy = 0, tracking = false, dragging = false;

    const settle = () => {
      sheetEl.style.transition = "transform 0.22s ease";
      sheetEl.style.transform = "";
      window.setTimeout(() => { sheetEl.style.transition = ""; }, 240);
      tracking = false;
      dragging = false;
      dy = 0;
    };

    sheetEl.addEventListener("touchstart", (e) => {
      if (e.touches.length !== 1) return;
      const target = e.target;
      // 입력칸을 만지는 중에는 당겨서 닫기가 끼어들지 않는다.
      if (target && target.closest && target.closest("input, textarea, select, option")) return;
      if (sheetEl.scrollTop > 0) return;
      tracking = true;
      dragging = false;
      dy = 0;
      startY = e.touches[0].clientY;
      sheetEl.style.transition = "none";
    }, { passive: true });

    sheetEl.addEventListener("touchmove", (e) => {
      if (!tracking || e.touches.length !== 1) return;
      dy = e.touches[0].clientY - startY;
      if (dy <= 0) {
        if (dragging) {
          sheetEl.style.transform = "";
          dragging = false;
        }
        return;
      }
      // 본문이 맨 위가 아니면 평소처럼 안쪽을 스크롤한다.
      if (sheetEl.scrollTop > 0) {
        if (dragging) { sheetEl.style.transform = ""; dragging = false; }
        tracking = false;
        return;
      }
      dragging = true;
      if (e.cancelable) e.preventDefault();
      sheetEl.style.transform = `translate3d(0, ${Math.min(dy * 0.6, 140)}px, 0)`;
    }, { passive: false });

    sheetEl.addEventListener("touchend", () => {
      if (!tracking) return;
      const shouldClose = dragging && dy >= SHEET_PULL_CLOSE;
      settle();
      if (shouldClose) {
        state.confirmSheetDelete = false;
        closeSheetModal(backdrop);
      }
    });

    sheetEl.addEventListener("touchcancel", () => {
      if (tracking) settle();
    });
  }

  function bindAllSheetPulls() {
    document.querySelectorAll(".sheet-backdrop").forEach((backdrop) => {
      const sheetEl = backdrop.querySelector(".sheet");
      if (sheetEl) bindSheetPull(sheetEl, backdrop);
    });
  }

  // 시트 바깥(어두운 배경)에서 시작한 스크롤은 막아 뒤쪽 페이지가 움직이지 않게 한다.
  document.addEventListener("touchmove", (e) => {
    if (!anySheetOpen()) return;
    const target = e.target;
    if (target && target.closest && target.closest(".sheet")) return;
    if (e.cancelable) e.preventDefault();
  }, { passive: false });

  /* ---------------- Backup sheet ---------------- */
  const backupBackdrop = document.getElementById("backupBackdrop");
  function openBackupSheet() {
    openSheetModal(backupBackdrop);
  }
  document.getElementById("navBackupBtn").addEventListener("click", openBackupSheet);
  document.getElementById("closeBackupBtn").addEventListener("click", () => closeSheetModal(backupBackdrop));
  backupBackdrop.addEventListener("click", (e) => {
    if (e.target === backupBackdrop) closeSheetModal(backupBackdrop);
  });

  /* ---------------- Workout sheet ---------------- */
  const sheetBackdrop = document.getElementById("sheetBackdrop");
  const sportPicker = document.getElementById("sportPicker");

  /* ---------------- 종목 버튼 순서: 최근 30일 많이 등록한 종목이 앞 ---------------- */
  // 최근 30일(오늘 포함, 오늘-29일부터) 기록에서 종목별 건수를 세어 내림차순으로 늘어놓는다.
  // 예정(plan)·완료(done)를 모두 세고, 오늘 이후 예정 일정도 함께 센다. 60일 전 기록처럼
  // 기간 밖의 기록은 세지 않으므로, 예전에 많이 하던 종목이 계속 앞자리를 차지하지 않는다.
  // 건수가 같으면 기본 순서(테니스 → 배드민턴 → 러닝 → 헬스 → 요가 → 축구 → 기타)를 따르므로,
  // 0건인 기타는 자연히 맨 뒤에 온다. 기록이 있으면 건수 순에 그대로 따른다.
  function recent30CutoffStr() {
    const d = new Date();
    d.setDate(d.getDate() - 29); // 오늘 포함 30일
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  // 기록 날짜를 YYYY-MM-DD로 맞춘다(0을 안 채운 날짜가 와도 문자열 비교가 어긋나지 않게).
  function normDateKey(v) {
    const m = String(v || "").match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    return m ? `${m[1]}-${pad2(m[2])}-${pad2(m[3])}` : "";
  }

  function sportCountsRecent30() {
    const cutoff = recent30CutoffStr();
    const counts = {};
    loadAllItems().forEach((w) => {
      if (!w || !w.sport) return;
      const key = normDateKey(w.date);
      if (!key || key < cutoff) return; // 최근 30일 이전 기록은 세지 않는다
      counts[w.sport] = (counts[w.sport] || 0) + 1;
    });
    return counts;
  }

  function orderedSportsByCount() {
    const counts = sportCountsRecent30();
    return SPORTS.slice().sort((a, b) => {
      const ca = counts[a.id] || 0;
      const cb = counts[b.id] || 0;
      if (ca !== cb) return cb - ca;
      return SPORTS.indexOf(a) - SPORTS.indexOf(b);
    });
  }

  // 새 운동 등록 시트에서 미리 골라 둘 종목: 최근 30일 가장 많이 등록한 종목(최근 30일 기록이 없으면 기본 1번 테니스).
  function defaultSheetSport() {
    const top = orderedSportsByCount()[0];
    if (top && sportMap[top.id]) return top.id;
    return "tennis";
  }

  function renderSportPicker() {
    sportPicker.innerHTML = orderedSportsByCount().map((sp) => `
      <button class="sport-opt ${state.formSport === sp.id ? "active" : ""}" type="button" data-sp="${sp.id}" style="--sport-color:${sp.color};--sport-soft:${sp.soft};">
        ${sportIconHtml(sp)} ${sp.name}
      </button>
    `).join("");

  }

  sportPicker.addEventListener("click", (e) => {
    const t = e && e.target;
    let btn = t && t.dataset && t.dataset.sp ? t : null;
    if (!btn && t && typeof t.closest === "function") btn = t.closest("[data-sp]");
    if (!btn) return;
    state.formSport = btn.dataset.sp;
    if (state.formSport === "fitness" && state.formSets.length === 0) {
      state.formSets = [emptySetRow()];
    }
    updateFormVisibility();
    // v1.3.3 — 다른 종목에서 시각을 맞춘 뒤 러닝으로 바꾸면 운동 시간(분)을 시각 차이에 맞춘다.
    //          (저장된 기록을 수정할 때는 그 기록의 운동 시간을 덮어쓰지 않는다)
    if (state.formSport === "running" && !document.getElementById("editId").value) {
      syncDurationFromTimeRange();
    }
    renderSportPicker();
    renderPlaceSuggestions();
  });

  /* ---------------- 요가 종류 · 집중 부위 ---------------- */
  const YOGA_STYLES = ["빈야사", "하타", "아쉬탕가", "인요가", "힐링·릴렉스", "파워요가", "필라테스요가"];
  const YOGA_CUSTOM = "__custom__";
  const YOGA_FOCUS_OPTIONS = ["전신", "코어", "골반·하체", "어깨·등", "유연성"];

  // 목록에 없는 값(직접 입력·백업에서 온 값)도 잃지 않고 칩으로 함께 보여 준다.
  function yogaFocusOptions() {
    const picked = Array.isArray(state.formYogaFocus) ? state.formYogaFocus : [];
    const extra = picked.filter((n) => !YOGA_FOCUS_OPTIONS.includes(n));
    return YOGA_FOCUS_OPTIONS.concat(extra);
  }

  function renderYogaFocusUI() {
    const box = document.getElementById("yogaFocusChips");
    if (!box) return;
    const picked = Array.isArray(state.formYogaFocus) ? state.formYogaFocus : [];
    box.innerHTML = yogaFocusOptions().map((name) => {
      const on = picked.includes(name);
      return `<button class="yoga-focus${on ? " active" : ""}" type="button" data-yoga-focus="${escapeHtml(name)}" aria-pressed="${on ? "true" : "false"}">${escapeHtml(name)}</button>`;
    }).join("");
  }

  // 드롭다운에서 '직접 입력'을 고르면 바로 아래 입력칸을 열고 커서를 넣는다.
  function syncYogaStyleUI() {
    const sel = document.getElementById("yogaStyleSelect");
    const inp = document.getElementById("yogaStyleCustom");
    if (!sel || !inp) return;
    const custom = sel.value === YOGA_CUSTOM;
    inp.style.display = custom ? "block" : "none";
    if (custom) {
      state.formYogaStyle = inp.value.trim();
      try { inp.focus(); } catch (err) {}
    } else {
      state.formYogaStyle = sel.value;
    }
  }

  /* ---------------- 필라테스 수업 형태 · 기구 · 집중 부위 ---------------- */
  const PILATES_CLASS_OPTIONS = ["1:1 개인", "듀엣", "그룹"];
  const PILATES_EQUIP_OPTIONS = ["리포머", "캐딜락", "체어", "바렐", "매트", "기구 복합"];
  const PILATES_FOCUS_OPTIONS = ["코어", "척추·자세", "골반·하체", "어깨·등", "전신"];
  const PILATES_CUSTOM = "__custom__";

  function pilatesChipHtml(kind, name, on, label) {
    const attr = kind === "class" ? "data-pilates-class" : (kind === "equip" ? "data-pilates-equip" : "data-pilates-focus");
    return `<button class="pilates-chip${on ? " active" : ""}" type="button" ${attr}="${escapeHtml(name)}" aria-pressed="${on ? "true" : "false"}">${escapeHtml(label || name)}</button>`;
  }

  function renderPilatesUI() {
    const clsBox = document.getElementById("pilatesClassChips");
    if (clsBox) {
      const picked = String(state.formPilatesClass || "");
      clsBox.innerHTML = PILATES_CLASS_OPTIONS.map((name) => pilatesChipHtml("class", name, picked === name)).join("");
    }

    const eqBox = document.getElementById("pilatesEquipChips");
    if (eqBox) {
      const picked = Array.isArray(state.formPilatesEquip) ? state.formPilatesEquip : [];
      const extra = picked.filter((n) => !PILATES_EQUIP_OPTIONS.includes(n));
      const customOpen = !!state.formPilatesCustomOpen || String(state.formPilatesEquipCustom || "").trim() !== "";
      eqBox.innerHTML = PILATES_EQUIP_OPTIONS.concat(extra)
        .map((name) => pilatesChipHtml("equip", name, picked.includes(name)))
        .join("") + pilatesChipHtml("equip", PILATES_CUSTOM, customOpen, "직접 입력");
      const inp = document.getElementById("pilatesEquipCustom");
      if (inp) inp.style.display = customOpen ? "block" : "none";
    }

    const focusBox = document.getElementById("pilatesFocusChips");
    if (focusBox) {
      const picked = Array.isArray(state.formPilatesFocus) ? state.formPilatesFocus : [];
      const extra = picked.filter((n) => !PILATES_FOCUS_OPTIONS.includes(n));
      focusBox.innerHTML = PILATES_FOCUS_OPTIONS.concat(extra)
        .map((name) => pilatesChipHtml("focus", name, picked.includes(name)))
        .join("");
    }
  }

  function setModeUI(mode) {
    state.formMode = mode;
    document.querySelectorAll(".mode-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.mode === mode);
    });
    updateFormVisibility();
  }

  function updateFormVisibility() {
    const isPlan = state.formMode === "plan";
    const isRun = state.formSport === "running";
    const isMatchSport = state.formSport === "tennis" || state.formSport === "badminton" || state.formSport === "soccer";
    const isFitness = state.formSport === "fitness";
    const isYoga = state.formSport === "yoga";
    const isPilates = state.formSport === "pilates";
    const isCrossfit = state.formSport === "crossfit";
    const isOther = state.formSport === "other";

    document.getElementById("timeRangeField").style.display = "grid";
    // v1.3.2 — 운동 총 시간 입력은 러닝(완료)만 남긴다. 다른 종목은 시작·종료 시각 차이로 자동 계산.
    const showDuration = !isPlan && isRun;
    document.getElementById("durationField").style.display = showDuration ? "block" : "none";
    document.getElementById("quickMinsRow").style.display = showDuration ? "flex" : "none";
    document.getElementById("runningRow").style.display = (!isPlan && isRun) ? "grid" : "none";
    document.getElementById("matchResultField").style.display = (!isPlan && isMatchSport) ? "block" : "none";
    document.getElementById("fitnessSetsField").style.display = (!isPlan && isFitness) ? "block" : "none";
    document.getElementById("yogaField").style.display = (!isPlan && isYoga) ? "block" : "none";
    document.getElementById("yogaFocusField").style.display = (!isPlan && isYoga) ? "block" : "none";
    document.getElementById("customSportField").style.display = isOther ? "block" : "none";
    document.getElementById("pilatesClassField").style.display = (!isPlan && isPilates) ? "block" : "none";
    document.getElementById("pilatesEquipmentField").style.display = (!isPlan && isPilates) ? "block" : "none";
    document.getElementById("pilatesFocusField").style.display = (!isPlan && isPilates) ? "block" : "none";
    document.getElementById("crossfitField").style.display = (!isPlan && isCrossfit) ? "block" : "none";
    renderWodUI();
    renderPilatesUI();
    // 러닝 사진 OCR 배너는 종목이 러닝일 때만 종목 칩 바로 아래에 보인다.
    const ocrBannerEl = document.getElementById("ocrBanner");
    if (ocrBannerEl) ocrBannerEl.hidden = !isRun;
    updateSheetActions();
    renderSetsUI();
    updatePaceHint();
    updateTimeTotal();
  }

  // 수정 모드(editId 있음)면 하단 버튼이 [삭제][수정] 반반이 된다. 삭제는 한 번 더 확인한다.
  function updateSheetActions() {
    const editing = !!document.getElementById("editId").value;
    const confirming = !!state.confirmSheetDelete;
    const isPlan = state.formMode === "plan";
    const delBtn = document.getElementById("deleteBtn");
    const saveBtn = document.getElementById("saveBtn");
    if (delBtn) delBtn.style.display = editing ? "block" : "none";
    if (saveBtn) saveBtn.textContent = editing ? "수정" : (isPlan ? "운동 일정 저장하기" : "운동 기록 저장하기");
    document.getElementById("sheetActions").style.display = confirming ? "none" : "flex";
    document.getElementById("delConfirmRow").style.display = confirming ? "flex" : "none";
    document.getElementById("delConfirmMsg").style.display = confirming ? "block" : "none";
  }

  function updatePaceHint() {
    const mins = Number(document.getElementById("durationInput").value);
    const km = Number(document.getElementById("distanceInput").value);
    const paceVal = document.getElementById("paceInput").value.trim();
    const calcPace = formatPace(mins, km);
    document.getElementById("paceHint").textContent = (!paceVal && calcPace) ? `자동 계산: ${calcPace}` : "";
  }

  function syncDurationFromTimeRange() {
    const fromVal = document.getElementById("timeFromInput").value;
    const toVal = document.getElementById("timeToInput").value;
    if (!fromVal || !toVal) return;
    const [fh, fm] = fromVal.split(":").map(Number);
    const [th, tm] = toVal.split(":").map(Number);
    if (Number.isNaN(fh) || Number.isNaN(fm) || Number.isNaN(th) || Number.isNaN(tm)) return;
    let diff = (th * 60 + tm) - (fh * 60 + fm);
    if (diff < 0) diff += 24 * 60;
    if (diff > 0 && diff <= 600) {
      document.getElementById("durationInput").value = String(diff);
      updatePaceHint();
    }
  }

  /* ---------------- v1.3.3 시간 UX ----------------
   * 1) 시작 시각을 종료 시각보다 뒤로 옮기면 종료 시각을 [시작 + 1시간]으로 자동 보정
   * 2) 시작·종료 시각 아래에 계산된 총 시간 한 줄(비정상 자정 넘김은 앰버 주의 배지)
   * 3) 러닝으로 종목을 바꾸면 시각 차이를 운동 시간(분)에 반영
   * -------------------------------------------------- */
  const TIME_TOTAL_CLOCK_SVG = '<svg class="time-total-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="8.3"/><path d="M12 7.7V12l2.7 1.7"/></svg>';
  const TIME_TOTAL_WARN_SVG = '<svg class="time-total-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 4.6 3.3 19.2h17.4L12 4.6Z"/><path d="M12 10.1v3.6"/><circle cx="12" cy="16.9" r="0.55" fill="currentColor" stroke="none"/></svg>';

  // 'HH:MM' → 자정부터의 분. 형식이 아니면 null.
  function hmMins(val) {
    const m = String(val || "").trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return null;
    const h = Number(m[1]);
    const mi = Number(m[2]);
    if (!Number.isFinite(h) || !Number.isFinite(mi) || h > 23 || mi > 59) return null;
    return h * 60 + mi;
  }

  // 분 → '1시간 10분' / '45분' / '2시간'
  function minsLabel(mins) {
    const h = Math.floor(mins / 60);
    const mi = mins % 60;
    if (h <= 0) return `${mi}분`;
    return mi ? `${h}시간 ${mi}분` : `${h}시간`;
  }

  // 시작·종료 시각 아래 계산된 총 시간 한 줄. 러닝(완료)은 운동 시간(분) 칸과 겹치므로 숨긴다.
  function updateTimeTotal() {
    const row = document.getElementById("timeTotalRow");
    if (!row) return;
    const from = hmMins(document.getElementById("timeFromInput").value);
    const to = hmMins(document.getElementById("timeToInput").value);
    const hide = (state.formSport === "running" && state.formMode !== "plan") || from === null || to === null;
    if (hide) {
      row.hidden = true;
      row.innerHTML = "";
      return;
    }
    // 실제 밤 운동 자정 넘김(시작 22:00 이후 ~ 종료 03:00 이전)은 의도한 새벽 종료로 본다.
    const nightWrap = from >= 22 * 60 && to <= 3 * 60;
    const warn = to < from && !nightWrap;
    let diff = to - from;
    if (diff < 0) diff += 24 * 60;
    if (diff === 0) {
      row.hidden = true;
      row.innerHTML = "";
      return;
    }
    const label = minsLabel(diff);
    if (warn) {
      row.innerHTML = `<div class="time-total warn" role="status">${TIME_TOTAL_WARN_SVG}<div class="time-total-lines"><span class="time-total-text">다음 날 새벽 종료로 계산됨 · 총 <b>${label}</b></span><span class="time-total-hint">시각 확인 필요</span></div></div>`;
    } else {
      const totalMins = diff >= 60 ? ` <em>(${diff}분)</em>` : "";
      row.innerHTML = `<div class="time-total" role="status">${TIME_TOTAL_CLOCK_SVG}<span class="time-total-text">총 <b>${label}</b>${totalMins}</span></div>`;
    }
    row.hidden = false;
  }

  // 시작 시각이 종료 시각보다 뒤면 종료 시각을 [시작 + 1시간]으로 맞춘다(자정 넘김 포함).
  function correctEndTimeFromStart() {
    const fromInput = document.getElementById("timeFromInput");
    const toInput = document.getElementById("timeToInput");
    if (!fromInput || !toInput) return;
    const from = hmMins(fromInput.value);
    const to = hmMins(toInput.value);
    if (from === null || to === null) return;
    if (from <= to) return;
    if (from >= 22 * 60 && to <= 3 * 60) return; // 의도한 새벽 종료는 그대로 둔다
    const total = (from + 60) % (24 * 60);
    toInput.value = `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
  }

  function onTimeFromChange() {
    correctEndTimeFromStart();
    syncDurationFromTimeRange();
    updateTimeTotal();
  }

  function onTimeToChange() {
    syncDurationFromTimeRange();
    updateTimeTotal();
  }

  /* v1.2.2 — 시작 시각 + 운동 시간으로 종료 시각 자동 계산
   * 시작 시각이 들어 있는 상태에서 운동 시간(분)을 직접 입력하거나 30·60·90·120분 버튼을 누르면
   * [시작 시각 + 운동 시간]으로 종료 시각을 다시 계산해 채운다.
   * 자정을 넘기면 다음 날로 넘어간 시각을 쓴다(예: 23:30 + 60분 → 00:30).
   * 값은 직접 대입만 하므로 input/change 이벤트가 다시 돌지 않아 위 함수와 부딪히지 않는다. */
  function syncEndTimeFromDuration() {
    const fromInput = document.getElementById("timeFromInput");
    const durationInput = document.getElementById("durationInput");
    const toInput = document.getElementById("timeToInput");
    if (!fromInput || !durationInput || !toInput) return;
    const fromVal = fromInput.value;
    const rawMins = String(durationInput.value || "").trim();
    if (!fromVal || !rawMins) return;
    const mins = Math.round(Number(rawMins));
    if (!Number.isFinite(mins) || mins <= 0) return;
    const parts = fromVal.split(":").map(Number);
    const [fh, fm] = parts;
    if (!Number.isFinite(fh) || !Number.isFinite(fm)) return;
    const total = ((fh * 60 + fm + mins) % (24 * 60) + 24 * 60) % (24 * 60);
    const next = `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
    if (toInput.value !== next) toInput.value = next;
  }

  /* ---------------- 러닝 사진 OCR 자동 채우기 ----------------
   * 사진은 브라우저 안에서만 읽는다(서버로 올리지 않음).
   * Tesseract.js v5 를 CDN 에서 그때 처음 한 번 받아오고, 숫자·단위는 eng 모델로 충분히 읽힌다.
   * 사진 안에서 못 찾은 값은 비워 두고, 사용자가 확인·수정한 뒤 평소처럼 저장한다.
   * ---------------------------------------------------------- */
  const OCR_DEFAULT_SUB = "애플 피트니스·나이키런 캡처 인식";
  const OCR_SUB = document.getElementById("ocrBannerSub");
  const OCR_BTN = document.getElementById("ocrPickBtn");
  const OCR_FILE = document.getElementById("ocrFileInput");
  const OCR_FIELDS = ["dateInput", "timeFromInput", "timeToInput", "durationInput", "distanceInput", "paceInput"];
  let ocrBusy = false;
  let ocrLast = null;
  let tesseractLoader = null;

  function ocrPad2(n) {
    return String(n).padStart(2, "0");
  }

  function ocrNormalize(raw) {
    return String(raw || "")
      .replace(/[\u2018\u2019\u2032`\u00B4]/g, "'")
      .replace(/[\u201C\u201D\u2033]/g, '"')
      .replace(/\uFF0C/g, ",")
      .replace(/[\u2013\u2014\u2212]/g, "-")
      .replace(/\u00A0/g, " ")
      .replace(/\r/g, "");
  }

  function ocrIsoDate(y, mo, d) {
    y = Number(y); mo = Number(mo); d = Number(d);
    if (!y || y < 2000 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return "";
    const dt = new Date(y, mo - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return "";
    return `${y}-${ocrPad2(mo)}-${ocrPad2(d)}`;
  }

  function ocrDateFromText(text) {
    let m = text.match(/(20\d{2})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})\s*일?/);
    if (m) {
      const iso = ocrIsoDate(m[1], m[2], m[3]);
      if (iso) return iso;
    }
    m = text.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
    if (m) {
      const iso = ocrIsoDate(new Date().getFullYear(), m[1], m[2]);
      if (iso) return iso;
    }
    m = text.match(/(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(20\d{2})/);
    if (m) {
      const iso = ocrIsoDate(m[3], m[1], m[2]);
      if (iso) return iso;
    }
    return "";
  }

  function ocrClockMins(h, m) {
    h = Number(h); m = Number(m);
    if (h > 23 || m > 59) return null;
    return h * 60 + m;
  }

  function ocrHm(mins) {
    return `${ocrPad2(Math.floor(mins / 60) % 24)}:${ocrPad2(mins % 60)}`;
  }

  // 시작~종료 시각: 한 줄에 13:56~14:27 처럼 있으면 그대로, 따로 읽혔으면 가까운 두 시각을 짝지어 읽는다.
  function ocrTimeRange(text) {
    const lines = text.split(/\n+/);
    for (const line of lines) {
      const m = line.match(/(\d{1,2})\s*:\s*(\d{2})\s*[~\-]\s*(\d{1,2})\s*:\s*(\d{2})/);
      if (m) {
        const a = ocrClockMins(m[1], m[2]);
        const b = ocrClockMins(m[3], m[4]);
        if (a !== null && b !== null) {
          let diff = b - a;
          if (diff < 0) diff += 24 * 60;
          if (diff > 0 && diff <= 600) return { from: ocrHm(a), to: ocrHm(b), mins: diff };
        }
      }
    }
    const times = [];
    lines.forEach((line) => {
      if (/(20\d{2})\s*[.\-/년]/.test(line)) return; // 날짜 줄에 딸린 촬영 시각은 제외
      if (/(오전|오후|\bam\b|\bpm\b)/i.test(line)) return;
      const re = /(\d{1,2})\s*:\s*(\d{2})/g;
      let m;
      while ((m = re.exec(line))) {
        const after = line.slice(m.index + m[0].length);
        if (/^\s*(\/|per)\s*km/i.test(after)) continue; // 페이스 표기
        const mins = ocrClockMins(m[1], m[2]);
        if (mins !== null) times.push(mins);
      }
    });
    let best = null;
    for (let i = 0; i < times.length; i++) {
      for (let j = 0; j < times.length; j++) {
        if (i === j) continue;
        let diff = times[j] - times[i];
        if (diff < 0) diff += 24 * 60;
        if (diff <= 0 || diff > 600) continue;
        if (!best || diff < best.diff) best = { i, j, diff };
      }
    }
    if (best) return { from: ocrHm(times[best.i]), to: ocrHm(times[best.j]), mins: best.diff };
    return null;
  }

  // 운동 시간: 27:09 / 1:02:15 / 28분 15초 → 분 단위
  function ocrDurationMins(text, range) {
    let m = text.match(/(\d{1,2})\s*:\s*(\d{2})\s*:\s*(\d{2})/);
    if (m) {
      const h = Number(m[1]);
      const mi = Number(m[2]);
      const s = Number(m[3]);
      if (mi < 60 && s < 60 && h <= 10) return Math.max(1, Math.round(h * 60 + mi + s / 60));
    }
    m = text.match(/(\d{1,3})\s*분\s*(\d{1,2})\s*초/);
    if (m) {
      const mi = Number(m[1]);
      const s = Number(m[2]);
      if (s < 60 && mi > 0 && mi <= 600) return Math.max(1, Math.round(mi + s / 60));
    }
    const used = range ? [range.from, range.to] : [];
    let bestSec = 0;
    text.split(/\n+/).forEach((line) => {
      if (/(20\d{2})\s*[.\-/년]/.test(line)) return; // 날짜 줄
      if (/(오전|오후|\bam\b|\bpm\b)/i.test(line)) return; // 촬영 시각
      const re = /(\d{1,3})\s*:\s*(\d{2})/g;
      let mm;
      while ((mm = re.exec(line))) {
        const after = line.slice(mm.index + mm[0].length);
        if (/^\s*(\/|per)\s*km/i.test(after)) continue; // 페이스
        const h = Number(mm[1]);
        const s = Number(mm[2]);
        if (s > 59) continue;
        const clock = ocrClockMins(mm[1], mm[2]);
        if (clock !== null && used.includes(ocrHm(clock))) continue; // 시작~종료 시각
        const mins = mm[1].length >= 3 ? 0 : h; // 3자리(523 등)는 시간이 아니다
        const total = mins * 60 + s;
        if (mins >= 1 && mins <= 600 && total > bestSec) bestSec = total;
      }
    });
    return Math.round(bestSec / 60);
  }

  // 거리(km): 5.24 km / 4.43km / 5.20 KM. 단위가 안 읽히면 소수점 숫자를 거리로 본다.
  function ocrDistance(text) {
    let m = text.match(/(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:km|킬로미터|키로미터|킬로|키로)(?!\s*\/\s*h)/i);
    if (m) {
      const v = Number(String(m[1]).replace(",", "."));
      if (v >= 0.1 && v <= 200) return Math.round(v * 100) / 100;
    }
    const clean = text
      .replace(/(20\d{2})\s*[.\-/년]\s*\d{1,2}\s*[.\-/월]\s*\d{1,2}\s*일?/g, " ")
      .replace(/\d{1,3}(?:[.,]\d{1,2})?\s*(?:km|킬로미터|키로)\s*\/\s*h/gi, " ")
      .replace(/\d{1,2}\s*:\s*\d{2}(?:\s*:\s*\d{2})?/g, " ")
      .replace(/\d{1,2}\s*'\s*\d{1,2}/g, " ")
      .replace(/\d{3,4}\s*"\s*\/\s*km/gi, " ");
    const re = /(\d{1,3}[.,]\d{1,2})/g;
    while ((m = re.exec(clean))) {
      const v = Number(String(m[1]).replace(",", "."));
      if (v >= 0.5 && v <= 100) return Math.round(v * 100) / 100;
    }
    return 0;
  }

  // 페이스(초/km): 5'43" / 6'07"/km / 5:43 /km, OCR 이 따옴표를 놓친 523"/km 까지
  function ocrPaceSec(text) {
    let m = text.match(/(\d{1,2})\s*'\s*(\d{1,2})/);
    if (m) {
      const sec = Number(m[1]) * 60 + Number(m[2]);
      if (Number(m[2]) < 60 && sec >= 120 && sec <= 1200) return sec;
    }
    m = text.match(/(\d{1,2})\s*:\s*(\d{2})\s*(?:\/|per)\s*km/i);
    if (m) {
      const sec = Number(m[1]) * 60 + Number(m[2]);
      if (Number(m[2]) < 60 && sec >= 120 && sec <= 1200) return sec;
    }
    m = text.match(/(\d{3,4})\s*"\s*\/\s*km/i);
    if (m) {
      const s = m[1];
      const sec = Number(s.slice(0, s.length - 2)) * 60 + Number(s.slice(-2));
      if (sec >= 120 && sec <= 1200) return sec;
    }
    return 0;
  }

  function ocrPaceText(sec) {
    return `${Math.floor(sec / 60)}'${ocrPad2(sec % 60)}"`;
  }

  function parseRunOcr(rawText, exifDate) {
    const text = ocrNormalize(rawText);
    const date = ocrDateFromText(text) || (exifDate && /^\d{4}-\d{2}-\d{2}$/.test(exifDate) ? exifDate : "");
    const range = ocrTimeRange(text);
    let durationMin = range ? range.mins : ocrDurationMins(text, range);
    const distance = ocrDistance(text);
    let paceSec = ocrPaceSec(text);
    if (!paceSec && distance > 0 && durationMin > 0) paceSec = Math.round((durationMin * 60) / distance);
    if (!durationMin && distance > 0 && paceSec > 0) durationMin = Math.max(1, Math.round((distance * paceSec) / 60));
    return {
      date,
      from: range ? range.from : "",
      to: range ? range.to : "",
      durationMin,
      distance,
      paceSec
    };
  }

  // JPEG EXIF DateTimeOriginal(0x9003) / DateTime(0x0132) → YYYY-MM-DD
  function readExifDate(buffer) {
    try {
      const dv = new DataView(buffer);
      if (dv.byteLength < 12 || dv.getUint16(0) !== 0xffd8) return "";
      let off = 2;
      while (off + 4 < dv.byteLength) {
        if (dv.getUint8(off) !== 0xff) { off++; continue; }
        const marker = dv.getUint8(off + 1);
        if (marker === 0xda) break;
        const size = dv.getUint16(off + 2);
        if (size < 2) break;
        if (marker === 0xe1 && off + 10 <= dv.byteLength) {
          const tag = String.fromCharCode(
            dv.getUint8(off + 4), dv.getUint8(off + 5), dv.getUint8(off + 6), dv.getUint8(off + 7)
          );
          if (tag === "Exif") {
            const iso = readExifTiffDate(dv, off + 10);
            if (iso) return iso;
          }
        }
        off += 2 + size;
      }
    } catch (e) {}
    return "";
  }

  function readExifTiffDate(dv, base) {
    const order = dv.getUint16(base);
    const little = order === 0x4949;
    if (!little && order !== 0x4d4d) return "";
    const u16 = (o) => dv.getUint16(o, little);
    const u32 = (o) => dv.getUint32(o, little);
    const readIfd = (ptr) => {
      const found = [];
      let exifPtr = 0;
      if (ptr <= 0 || ptr + 2 > dv.byteLength) return { found, exifPtr };
      const count = u16(ptr);
      for (let i = 0; i < count; i++) {
        const e = ptr + 2 + i * 12;
        if (e + 12 > dv.byteLength) break;
        const tag = u16(e);
        const type = u16(e + 2);
        const n = u32(e + 4);
        if (tag === 0x8769) { exifPtr = base + u32(e + 8); continue; }
        if ((tag === 0x9003 || tag === 0x0132) && type === 2) {
          const valOff = n > 4 ? base + u32(e + 8) : e + 8;
          let s = "";
          for (let k = 0; k < Math.min(n, 20); k++) {
            const c = dv.getUint8(valOff + k);
            if (!c) break;
            s += String.fromCharCode(c);
          }
          found.push({ tag, s });
        }
      }
      return { found, exifPtr };
    };
    const ifd0 = base + u32(base + 4);
    const first = readIfd(ifd0);
    const all = first.found.slice();
    if (first.exifPtr) all.push(...readIfd(first.exifPtr).found);
    const original = all.find((f) => f.tag === 0x9003);
    const pick = original || all.find((f) => f.tag === 0x0132);
    if (!pick) return "";
    const m = String(pick.s).match(/^(\d{4})[:\.\-](\d{2})[:\.\-](\d{2})/);
    return m ? ocrIsoDate(m[1], m[2], m[3]) : "";
  }

  function setOcrStatus(kind, text, btnText, disabled) {
    if (!OCR_SUB || !OCR_BTN) return;
    OCR_SUB.textContent = text || OCR_DEFAULT_SUB;
    OCR_SUB.classList.remove("is-busy", "is-done", "is-error");
    if (kind) OCR_SUB.classList.add(`is-${kind}`);
    OCR_BTN.textContent = btnText || "사진 선택";
    OCR_BTN.disabled = !!disabled;
  }

  function resetOcrBanner() {
    setOcrStatus("", OCR_DEFAULT_SUB, "사진 선택", false);
    if (OCR_FILE) OCR_FILE.value = "";
    OCR_FIELDS.forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.classList.remove("ocr-filled");
    });
  }

  function withTimeout(promise, ms) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timeout")), ms);
      Promise.resolve(promise).then(
        (v) => { clearTimeout(timer); resolve(v); },
        (e) => { clearTimeout(timer); reject(e); }
      );
    });
  }

  function loadTesseract() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    if (tesseractLoader) return tesseractLoader;
    tesseractLoader = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
      s.async = true;
      s.onload = () => {
        if (window.Tesseract) resolve(window.Tesseract);
        else { tesseractLoader = null; reject(new Error("tesseract unavailable")); }
      };
      s.onerror = () => { tesseractLoader = null; reject(new Error("tesseract load failed")); };
      document.head.appendChild(s);
    });
    return tesseractLoader;
  }

  async function recognizeRunText(file, onProgress) {
    const T = await withTimeout(loadTesseract(), 20000);
    const job = T.recognize(file, "eng", {
      logger: (m) => { if (m && onProgress) onProgress(m); }
    });
    const out = await withTimeout(job, 60000);
    return (out && out.data && out.data.text) || "";
  }

  function fillRunOcr(parsed) {
    OCR_FIELDS.forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.classList.remove("ocr-filled");
    });
    const applied = [];
    const put = (id, value) => {
      const el = document.getElementById(id);
      if (!el || value === "" || value === null || value === undefined) return;
      el.value = String(value);
      el.classList.add("ocr-filled");
      applied.push(id);
    };
    if (parsed.date) put("dateInput", parsed.date);
    if (parsed.from && parsed.to) {
      put("timeFromInput", parsed.from);
      put("timeToInput", parsed.to);
    }
    if (parsed.durationMin) put("durationInput", parsed.durationMin);
    if (parsed.distance) put("distanceInput", String(Math.round(parsed.distance * 100) / 100));
    if (parsed.paceSec) put("paceInput", ocrPaceText(parsed.paceSec));
    updatePaceHint();
    return applied;
  }

  async function handleRunPhoto(file) {
    if (ocrBusy || !file) return;
    ocrBusy = true;
    // 사진은 이미 달린 러닝 기록이므로, 예정 모드였다면 완료 모드로 바꿔 채운 값을 보이게 한다.
    if (state.formMode === "plan") setModeUI("done");
    setOcrStatus("busy", "인식 중…", "인식 중…", true);
    try {
      const buffer = await file.arrayBuffer();
      const exifDate = readExifDate(buffer);
      const text = await recognizeRunText(file, (m) => {
        const status = String(m.status || "");
        const pct = Math.max(0, Math.min(100, Math.round((m.progress || 0) * 100)));
        const label = status.indexOf("recognizing") >= 0 && pct > 0 ? `인식 중… ${pct}%` : "인식 중…";
        setOcrStatus("busy", label, "인식 중…", true);
      });
      const parsed = parseRunOcr(text, exifDate);
      const applied = fillRunOcr(parsed);
      ocrLast = { text, parsed, applied };
      if (applied.length === 0) {
        setOcrStatus("error", "사진에서 값을 읽지 못했어요 · 직접 입력해 주세요", "사진 선택", false);
        return;
      }
      setOcrStatus("done", "자동 입력 완료 · 값을 확인해 주세요", "다시 선택", false);
    } catch (err) {
      setOcrStatus(
        "error",
        navigator.onLine ? "사진을 읽지 못했어요 · 직접 입력해 주세요" : "오프라인이에요 · 연결한 뒤 다시 시도해 주세요",
        "사진 선택",
        false
      );
    } finally {
      ocrBusy = false;
      if (OCR_FILE) OCR_FILE.value = "";
    }
  }

  if (OCR_BTN && OCR_FILE) {
    OCR_BTN.addEventListener("click", () => {
      if (ocrBusy) return;
      OCR_FILE.value = "";
      OCR_FILE.click();
    });
    OCR_FILE.addEventListener("change", () => {
      const file = OCR_FILE.files && OCR_FILE.files[0];
      if (file) handleRunPhoto(file);
    });
    OCR_FIELDS.forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener("input", () => el.classList.remove("ocr-filled"));
    });
  }

  // 검증용(파싱 규칙을 밖에서 확인할 수 있게 열어 둔다)
  window.__sportsLogOcrParse = (text, exifDate) => parseRunOcr(text, exifDate || "");
  window.__sportsLogOcrLast = () => ocrLast;

  function renderMatchesUI() {
    const listEl = document.getElementById("matchesList");
    if (state.formMatches.length === 0) {
      state.formMatches.push({ myTeam: "", myScore: "", oppScore: "", opponent: "", result: "" });
    }
    listEl.innerHTML = state.formMatches.map((m, idx) => `
      <div class="match-row" data-idx="${idx}">
        <div class="match-board-row">
          <input class="match-team-inp" type="text" placeholder="우리팀명" maxlength="20" value="${escapeHtml(m.myTeam)}" data-myteam-idx="${idx}" />
          <input class="match-num-inp" type="text" inputmode="numeric" placeholder="0" maxlength="4" value="${escapeHtml(m.myScore)}" data-myscore-idx="${idx}" />
          <span class="match-colon">:</span>
          <input class="match-num-inp" type="text" inputmode="numeric" placeholder="0" maxlength="4" value="${escapeHtml(m.oppScore)}" data-oppscore-idx="${idx}" />
          <input class="match-team-inp" type="text" placeholder="상대팀명" maxlength="20" value="${escapeHtml(m.opponent)}" data-opp-idx="${idx}" />
        </div>
        ${state.formMatches.length > 1 ? `
        <div class="match-row-bottom">
          <button class="match-del-btn" type="button" data-mdel="${idx}" aria-label="경기 삭제">✕ 삭제</button>
        </div>` : ""}
      </div>
    `).join("");

    function autoJudgeResult(idx) {
      const item = state.formMatches[idx];
      const res = getMatchResult(item);
      if (res) item.result = res;
    }

    listEl.querySelectorAll("[data-myteam-idx]").forEach((inp) => {
      inp.addEventListener("input", () => {
        state.formMatches[Number(inp.dataset.myteamIdx)].myTeam = inp.value;
      });
    });

    listEl.querySelectorAll("[data-myscore-idx]").forEach((inp) => {
      inp.addEventListener("input", () => {
        const idx = Number(inp.dataset.myscoreIdx);
        state.formMatches[idx].myScore = inp.value;
        autoJudgeResult(idx);
      });
    });

    listEl.querySelectorAll("[data-oppscore-idx]").forEach((inp) => {
      inp.addEventListener("input", () => {
        const idx = Number(inp.dataset.oppscoreIdx);
        state.formMatches[idx].oppScore = inp.value;
        autoJudgeResult(idx);
      });
    });

    listEl.querySelectorAll("[data-opp-idx]").forEach((inp) => {
      inp.addEventListener("input", () => {
        state.formMatches[Number(inp.dataset.oppIdx)].opponent = inp.value;
      });
    });

    listEl.querySelectorAll("[data-mdel]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.mdel);
        state.formMatches.splice(idx, 1);
        renderMatchesUI();
      });
    });
  }

  /* ---------------- 헬스 운동명 자동완성 ----------------
   * 부위별 10개씩 60개를 포함해 둔다. 입력한 글자를 공백·대소문자 무시하고
   * 부분 일치시켜 실시간 드롭다운으로 보여 준다. (사본 1: 드롭다운 + 부위 배지)
   * ------------------------------------------------------------- */
  const EXERCISE_DB = [
    /* 가슴 */
    { name: "벤치프레스", part: "가슴" }, { name: "인클라인 벤치프레스", part: "가슴" },
    { name: "디클라인 벤치프레스", part: "가슴" }, { name: "덤벨 벤치프레스", part: "가슴" },
    { name: "인클라인 덤벨 프레스", part: "가슴" }, { name: "체스트 프레스", part: "가슴" },
    { name: "펙 덱 플라이", part: "가슴" }, { name: "케이블 플라이", part: "가슴" },
    { name: "딥스", part: "가슴" }, { name: "푸쉬업", part: "가슴" },
    /* 등 */
    { name: "데드리프트", part: "등" }, { name: "풀업(턱걸이)", part: "등" },
    { name: "랫 풀다운", part: "등" }, { name: "바벨 로우", part: "등" },
    { name: "덤벨 로우", part: "등" }, { name: "시티드 케이블 로우", part: "등" },
    { name: "티바 로우", part: "등" }, { name: "암 풀다운", part: "등" },
    { name: "백 익스텐션", part: "등" }, { name: "친업", part: "등" },
    /* 하체 */
    { name: "스쿼트", part: "하체" }, { name: "프론트 스쿼트", part: "하체" },
    { name: "레그 프레스", part: "하체" }, { name: "런지", part: "하체" },
    { name: "불가리안 스플릿 스쿼트", part: "하체" }, { name: "레그 익스텐션", part: "하체" },
    { name: "레그 컬", part: "하체" }, { name: "루마니안 데드리프트", part: "하체" },
    { name: "힙 쓰러스트", part: "하체" }, { name: "카프 레이즈", part: "하체" },
    /* 어깨 */
    { name: "오버헤드 프레스(OHP)", part: "어깨" }, { name: "덤벨 숄더 프레스", part: "어깨" },
    { name: "아놀드 프레스", part: "어깨" }, { name: "사이드 레터럴 레이즈", part: "어깨" },
    { name: "프론트 레이즈", part: "어깨" }, { name: "벤트오버 레터럴 레이즈", part: "어깨" },
    { name: "리어 델트 플라이", part: "어깨" }, { name: "페이스 풀", part: "어깨" },
    { name: "업라이트 로우", part: "어깨" }, { name: "슈러그", part: "어깨" },
    /* 팔 */
    { name: "바벨 컬", part: "팔" }, { name: "덤벨 컬", part: "팔" },
    { name: "해머 컬", part: "팔" }, { name: "프리처 컬", part: "팔" },
    { name: "케이블 컬", part: "팔" }, { name: "트라이셉스 푸쉬다운", part: "팔" },
    { name: "라잉 트라이셉스 익스텐션", part: "팔" }, { name: "오버헤드 트라이셉스 익스텐션", part: "팔" },
    { name: "덤벨 킥백", part: "팔" }, { name: "클로즈 그립 벤치프레스", part: "팔" },
    /* 복근 */
    { name: "크런치", part: "복근" }, { name: "레그 레이즈", part: "복근" },
    { name: "행잉 레그 레이즈", part: "복근" }, { name: "플랭크", part: "복근" },
    { name: "케이블 크런치", part: "복근" }, { name: "러시안 트위스트", part: "복근" },
    { name: "AB 롤아웃", part: "복근" }, { name: "버피", part: "복근" },
    { name: "케틀벨 스윙", part: "복근" }, { name: "파머스 워크", part: "복근" },
  ];

  const AC_MAX = 8;

  function acNormalize(s) {
    return String(s == null ? "" : s).toLowerCase().replace(/\s+/g, "");
  }

  // 원본 글자 위치를 기억한 채 공백만 지운 문자열을 만든다. (강조 표시용)
  function acFlat(s) {
    const raw = String(s == null ? "" : s);
    const chars = [];
    const map = [];
    for (let i = 0; i < raw.length; i += 1) {
      const ch = raw.charAt(i);
      if (/\s/.test(ch)) continue;
      chars.push(ch.toLowerCase());
      map.push(i);
    }
    return { text: chars.join(""), map };
  }

  function exerciseMatches(query) {
    const q = acNormalize(query);
    if (!q) return [];
    const hits = [];
    EXERCISE_DB.forEach((ex) => {
      const at = acNormalize(ex.name).indexOf(q);
      if (at < 0) return;
      hits.push({ ex, at, len: acNormalize(ex.name).length });
    });
    hits.sort((a, b) => (a.at - b.at) || (a.len - b.len));
    return hits.slice(0, AC_MAX).map((h) => h.ex);
  }

  function highlightExerciseName(name, query) {
    const q = acNormalize(query);
    const flat = acFlat(name);
    const at = q ? flat.text.indexOf(q) : -1;
    if (at < 0) return escapeHtml(name);
    const from = flat.map[at];
    const to = flat.map[at + q.length - 1];
    return escapeHtml(name.slice(0, from)) +
      `<mark class="ac-hit">${escapeHtml(name.slice(from, to + 1))}</mark>` +
      escapeHtml(name.slice(to + 1));
  }

  function hideExerciseSuggest(idx) {
    const listEl = document.querySelector('[data-ac-list="' + idx + '"]');
    if (!listEl) return;
    listEl.hidden = true;
    listEl.innerHTML = "";
  }

  function hideAllExerciseSuggest() {
    document.querySelectorAll("[data-ac-list]").forEach((el) => {
      el.hidden = true;
      el.innerHTML = "";
    });
  }

  function updateExerciseSuggest(idx, value) {
    const listEl = document.querySelector('[data-ac-list="' + idx + '"]');
    if (!listEl) return;
    const list = exerciseMatches(value);
    if (list.length === 0) {
      hideExerciseSuggest(idx);
      return;
    }
    listEl.innerHTML = list.map((ex) => `
      <button class="ac-item" type="button" data-ac-pick="${escapeHtml(ex.name)}" data-ac-idx="${idx}">
        <span class="ac-name">${highlightExerciseName(ex.name, value)}</span>
        <span class="ac-part">${escapeHtml(ex.part)}</span>
      </button>
    `).join("");
    listEl.hidden = false;
    // 아래로 펼칠 자리가 없으면 인풋 위로 펼친다. (마지막 세트·시트 아래쪽에서도 다 보이게)
    const wrap = listEl.parentElement;
    const sheet = typeof listEl.closest === "function" ? listEl.closest(".sheet") : null;
    if (wrap && sheet) {
      const wRect = wrap.getBoundingClientRect();
      const sRect = sheet.getBoundingClientRect();
      const room = sRect.bottom - wRect.bottom;
      const listH = listEl.getBoundingClientRect().height;
      listEl.classList.toggle("up", room < listH + 8 && (wRect.top - sRect.top) > room);
    }
  }

  function pickExercise(idx, name) {
    const row = state.formSets[idx];
    if (!row) return;
    row.exercise = setText(name);
    row.sameAsPrev = false;
    const chk = document.querySelector('[data-same-idx="' + idx + '"]');
    if (chk && chk.checked !== undefined) chk.checked = false;
    syncSetInputs(idx);
    hideAllExerciseSuggest();
    syncFollowingSets(idx);
    const inp = document.querySelector('[data-sex-idx="' + idx + '"]');
    if (inp) {
      try { inp.focus(); } catch (err) {}
    }
  }

  /* ---------------- 헬스 세트 기록 ---------------- */
  function emptySetRow() {
    // 새 세트는 언제나 '중량'으로 시작한다. (휴식은 아직 고르지 않은 상태)
    return { exercise: "", weight: "", reps: "", sameAsPrev: false, bodyweight: false, restSec: null, restCustom: false };
  }

  function setText(v) {
    return String(v === undefined || v === null ? "" : v);
  }

  function ensureFormSets() {
    if (!Array.isArray(state.formSets)) state.formSets = [];
    // 첫 세트 위에는 '위와 동일'이 가리킬 세트가 없다.
    if (state.formSets.length > 0) state.formSets[0].sameAsPrev = false;
  }

  // v1.3.2 — 세트 카드 안 휴식 줄(시안 1: 원터치 휴식 칩). 30초·60초·90초·2분·직접(초 입력)
  function restRowHtml(s, idx) {
    const cur = normRestSec(s.restSec);
    const customOn = !!s.restCustom || (cur !== null && REST_PRESET_SECS.indexOf(cur) === -1);
    const chips = REST_PRESET_SECS.map((sec) => {
      const on = !customOn && cur === sec;
      return `<button class="rest-chip${on ? " on" : ""}" type="button" data-srest-idx="${idx}" data-srest-sec="${sec}" aria-pressed="${on ? "true" : "false"}">${restSecLabel(sec)}</button>`;
    }).join("");
    return `
          <div class="rest-row">
            <span class="rest-lb">휴식</span>
            <div class="rest-chips" role="group" aria-label="${idx + 1}세트 휴식시간">
              ${chips}
              <button class="rest-chip${customOn ? " on" : ""}" type="button" data-srest-idx="${idx}" data-srest-custom="1" aria-pressed="${customOn ? "true" : "false"}">직접</button>
              <span class="rest-custom-wrap"${customOn ? "" : " hidden"}>
                <input class="rest-custom-inp" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="4" placeholder="초" value="${cur === null ? "" : cur}" data-srest-inp="${idx}" aria-label="${idx + 1}세트 휴식(초)" />
                <span class="rest-custom-unit">초</span>
              </span>
            </div>
          </div>`;
  }

  function renderSetsUI() {
    const listEl = document.getElementById("setsList");
    if (!listEl) return;
    ensureFormSets();
    if (state.formSets.length === 0) {
      listEl.innerHTML = `<div class="set-empty">아직 적은 세트가 없어요. 아래 ＋ 세트 추가로 한 세트씩 적어 보세요.</div>`;
      return;
    }
    listEl.innerHTML = state.formSets.map((s, idx) => {
      const bw = !!s.bodyweight;
      const sameHtml = idx > 0
        ? `
        <label class="same-prev">
          <input class="same-prev-chk" type="checkbox" data-same-idx="${idx}"${s.sameAsPrev ? " checked" : ""} />
          <span>위와 동일</span>
        </label>`
        : "";
      return `
        <div class="set-row${bw ? " bw" : ""}" data-sidx="${idx}">
          <div class="set-row-head">
            <span class="set-no">${idx + 1}세트</span>
            <div class="set-head-tools">
              <div class="bw-seg" role="group" aria-label="${idx + 1}세트 중량 또는 맨몸">
                <button class="bw-opt${bw ? "" : " active"}" type="button" data-sbw-idx="${idx}" data-sbw-val="0" aria-pressed="${bw ? "false" : "true"}">중량</button>
                <button class="bw-opt${bw ? " active" : ""}" type="button" data-sbw-idx="${idx}" data-sbw-val="1" aria-pressed="${bw ? "true" : "false"}">맨몸</button>
              </div>
              <button class="set-del-btn" type="button" data-sdel="${idx}" aria-label="${idx + 1}세트 삭제">✕</button>
            </div>
          </div>
          <div class="set-inputs${bw ? " is-bw" : ""}">
            <div class="ac-wrap">
              <input class="set-ex-inp" type="text" placeholder="운동명" maxlength="24" autocomplete="off" autocapitalize="off" spellcheck="false" value="${escapeHtml(s.exercise)}" data-sex-idx="${idx}" aria-label="${idx + 1}세트 운동명" aria-autocomplete="list" />
              <div class="ac-list" data-ac-list="${idx}" hidden></div>
            </div>
            <input class="set-num-inp set-wt-inp" type="text" inputmode="decimal" placeholder="kg" maxlength="6" value="${escapeHtml(setText(s.weight))}" data-swt-idx="${idx}" aria-label="${idx + 1}세트 무게" />
            <input class="set-num-inp" type="text" inputmode="numeric" placeholder="회" maxlength="4" value="${escapeHtml(setText(s.reps))}" data-srp-idx="${idx}" aria-label="${idx + 1}세트 횟수" />
          </div>
          ${restRowHtml(s, idx)}
          ${sameHtml}
        </div>
      `;
    }).join("");
  }

  // 다시 그리지 않고 그 세트의 입력칸 값만 맞춘다. (치는 중인 칸의 포커스를 잃지 않게)
  function syncSetInputs(idx) {
    const listEl = document.getElementById("setsList");
    const s = state.formSets[idx];
    if (!listEl || !s || typeof listEl.querySelector !== "function") return;
    [["data-sex-idx", setText(s.exercise)], ["data-swt-idx", setText(s.weight)], ["data-srp-idx", setText(s.reps)]].forEach((pair) => {
      const el = listEl.querySelector(`[${pair[0]}="${idx}"]`);
      if (el && el.value !== undefined && String(el.value) !== pair[1]) el.value = pair[1];
    });
  }

  // 토글만 눌렀을 때는 목록을 다시 그리지 않고 그 세트의 표시만 바꾼다. (치는 중인 칸을 건드리지 않게)
  function setBodyweightUI(idx, on) {
    const listEl = document.getElementById("setsList");
    if (!listEl || typeof listEl.querySelector !== "function") return;
    const row = listEl.querySelector(`.set-row[data-sidx="${idx}"]`);
    if (!row) return;
    row.classList.toggle("bw", !!on);
    const inputs = row.querySelector(".set-inputs");
    if (inputs) inputs.classList.toggle("is-bw", !!on);
    row.querySelectorAll("[data-sbw-idx]").forEach((btn) => {
      const val = btn.dataset && btn.dataset.sbwVal !== undefined
        ? btn.dataset.sbwVal
        : btn.getAttribute("data-sbw-val");
      const active = (val === "1") === !!on;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }

  // 휴식 칩·직접 입력칸의 선택 표시만 그 세트 안에서 맞춘다. (전체를 다시 그리지 않아 입력 중 포커스를 지킨다)
  function syncSetRestUI(idx) {
    const listEl = document.getElementById("setsList");
    const s = state.formSets[idx];
    if (!listEl || !s || typeof listEl.querySelector !== "function") return;
    const row = listEl.querySelector(`.set-row[data-sidx="${idx}"]`);
    if (!row) return;
    const cur = normRestSec(s.restSec);
    const customOn = !!s.restCustom || (cur !== null && REST_PRESET_SECS.indexOf(cur) === -1);
    row.querySelectorAll("[data-srest-sec]").forEach((btn) => {
      const sec = Number(btn.getAttribute("data-srest-sec"));
      const on = !customOn && cur === sec;
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
    const customBtn = row.querySelector("[data-srest-custom]");
    if (customBtn) {
      customBtn.classList.toggle("on", customOn);
      customBtn.setAttribute("aria-pressed", customOn ? "true" : "false");
    }
    const wrap = row.querySelector(".rest-custom-wrap");
    if (wrap) wrap.hidden = !customOn;
    const inp = row.querySelector(`[data-srest-inp="${idx}"]`);
    if (inp && document.activeElement !== inp) {
      const val = cur === null ? "" : String(cur);
      if (inp.value !== val) inp.value = val;
    }
  }

  // 이 세트에서 휴식을 직접 바꾸면 '위와 동일'은 풀린다. (다른 칸을 고쳤을 때와 같은 규칙)
  function clearSameAsPrevFlag(idx) {
    const row = state.formSets[idx];
    if (!row || !row.sameAsPrev) return;
    row.sameAsPrev = false;
    const listEl = document.getElementById("setsList");
    if (listEl && typeof listEl.querySelector === "function") {
      const chk = listEl.querySelector(`[data-same-idx="${idx}"]`);
      if (chk && chk.checked !== undefined) chk.checked = false;
    }
  }

  // '위와 동일'을 켜 둔 세트는 바로 위 세트 값을 따라간다. 위 세트를 고치면 연달아 함께 바뀐다.
  function syncFollowingSets(fromIdx) {
    for (let j = Math.max(1, fromIdx + 1); j < state.formSets.length; j += 1) {
      const s = state.formSets[j];
      const prev = state.formSets[j - 1];
      if (!s || !prev || !s.sameAsPrev) continue;
      s.exercise = setText(prev.exercise);
      s.weight = setText(prev.weight);
      s.reps = setText(prev.reps);
      s.bodyweight = !!prev.bodyweight;
      // v1.3.2 — '위와 동일'은 직전 세트의 휴식시간(칩/직접입력)도 함께 복사한다.
      s.restSec = prev.restSec;
      s.restCustom = !!prev.restCustom;
      syncSetInputs(j);
      setBodyweightUI(j, s.bodyweight);
      syncSetRestUI(j);
    }
  }

  function applySameAsPrev(idx) {
    const s = state.formSets[idx];
    if (!s) return;
    const prev = idx > 0 ? state.formSets[idx - 1] : null;
    if (!s.sameAsPrev || !prev) {
      s.sameAsPrev = false;
      return;
    }
    s.exercise = setText(prev.exercise);
    s.weight = setText(prev.weight);
    s.reps = setText(prev.reps);
    s.bodyweight = !!prev.bodyweight;
    // v1.3.2 — '위와 동일' 체크 시 직전 세트의 휴식시간도 복사한다.
    s.restSec = prev.restSec;
    s.restCustom = !!prev.restCustom;
    syncSetInputs(idx);
    setBodyweightUI(idx, s.bodyweight);
    syncSetRestUI(idx);
    syncFollowingSets(idx);
  }

  function addSetRow() {
    ensureFormSets();
    state.formSets.push(emptySetRow());
    renderSetsUI();
    const listEl = document.getElementById("setsList");
    const lastRow = listEl && listEl.lastElementChild;
    if (lastRow && typeof lastRow.scrollIntoView === "function") {
      lastRow.scrollIntoView({ block: "nearest" });
    }
  }

  function deleteSetRow(idx) {
    if (!state.formSets[idx]) return;
    state.formSets.splice(idx, 1);
    renderSetsUI();
  }

  const setsListEl = document.getElementById("setsList");
  if (setsListEl) {
    setsListEl.addEventListener("input", (e) => {
      const t = e && e.target;
      const ds = (t && t.dataset) || {};
      let idx = -1;
      let field = "";
      if (ds.sexIdx !== undefined) {
        idx = Number(ds.sexIdx);
        field = "exercise";
      } else if (ds.swtIdx !== undefined) {
        idx = Number(ds.swtIdx);
        field = "weight";
      } else if (ds.srpIdx !== undefined) {
        idx = Number(ds.srpIdx);
        field = "reps";
      } else if (ds.srestInp !== undefined) {
        idx = Number(ds.srestInp);
        field = "restSec";
      }
      const row = state.formSets[idx];
      if (idx < 0 || !row) return;
      if (field === "restSec") {
        // 초 단위 숫자만 남긴다. (빈칸이면 휴식 없음)
        const digits = setText(t.value).replace(/[^0-9]/g, "").slice(0, 4);
        if (t.value !== digits) t.value = digits;
        row.restSec = normRestSec(digits);
        row.restCustom = true;
      } else {
        row[field] = setText(t.value);
      }
      // 직접 고친 세트는 더 이상 위 세트와 같지 않다. 적은 값은 그대로 둔다.
      if (row.sameAsPrev) {
        row.sameAsPrev = false;
        if (typeof setsListEl.querySelector === "function") {
          const chk = setsListEl.querySelector(`[data-same-idx="${idx}"]`);
          if (chk && chk.checked !== undefined) chk.checked = false;
        }
      }
      syncFollowingSets(idx);
      // 운동명을 고칠 때만 자동완성을 연다. 무게·횟수 칸은 닫는다.
      if (field === "exercise") updateExerciseSuggest(idx, t.value);
      else hideExerciseSuggest(idx);
    });

    // 터치/클릭 모두 pointerdown 에서 바로 고른다. (input blur 로 선택이 취소되지 않게)
    setsListEl.addEventListener("pointerdown", (e) => {
      const t = e && e.target;
      const item = t && typeof t.closest === "function" ? t.closest("[data-ac-pick]") : null;
      if (!item) return;
      if (e.cancelable) e.preventDefault();
      pickExercise(Number(item.dataset.acIdx), item.dataset.acPick);
    });

    // pointerdown 이 없는 환경을 위한 보조 경로.
    setsListEl.addEventListener("mousedown", (e) => {
      const t = e && e.target;
      const item = t && typeof t.closest === "function" ? t.closest("[data-ac-pick]") : null;
      if (!item) return;
      if (e.cancelable) e.preventDefault();
      pickExercise(Number(item.dataset.acIdx), item.dataset.acPick);
    });

    // 다른 칸으로 옮기면 드롭다운을 닫는다.
    setsListEl.addEventListener("focusout", () => {
      hideAllExerciseSuggest();
    });

    setsListEl.addEventListener("change", (e) => {
      const t = e && e.target;
      const ds = (t && t.dataset) || {};
      if (ds.sameIdx === undefined) return;
      const idx = Number(ds.sameIdx);
      if (!state.formSets[idx]) return;
      state.formSets[idx].sameAsPrev = !!(t.checked);
      applySameAsPrev(idx);
    });

    setsListEl.addEventListener("click", (e) => {
      const t = e && e.target;
      // v1.3.2 — 원터치 휴식 칩 / 직접 입력 열기
      let restBtn = t && t.dataset && t.dataset.srestIdx !== undefined ? t : null;
      if (!restBtn && t && typeof t.closest === "function") restBtn = t.closest("[data-srest-idx]");
      if (restBtn) {
        const rIdx = Number(restBtn.dataset && restBtn.dataset.srestIdx !== undefined
          ? restBtn.dataset.srestIdx
          : restBtn.getAttribute("data-srest-idx"));
        const rRow = state.formSets[rIdx];
        if (!rRow) return;
        const isCustomBtn = !!(restBtn.dataset && restBtn.dataset.srestCustom !== undefined);
        clearSameAsPrevFlag(rIdx);
        if (isCustomBtn) {
          rRow.restCustom = true;
        } else {
          const secVal = restBtn.dataset && restBtn.dataset.srestSec !== undefined
            ? restBtn.dataset.srestSec
            : restBtn.getAttribute("data-srest-sec");
          rRow.restSec = normRestSec(secVal);
          rRow.restCustom = false;
        }
        syncSetRestUI(rIdx);
        syncFollowingSets(rIdx);
        if (isCustomBtn && typeof setsListEl.querySelector === "function") {
          const inp = setsListEl.querySelector(`[data-srest-inp="${rIdx}"]`);
          if (inp) { try { inp.focus(); } catch (err) {} }
        }
        return;
      }
      let bwBtn = t && t.dataset && t.dataset.sbwIdx !== undefined ? t : null;
      if (!bwBtn && t && typeof t.closest === "function") bwBtn = t.closest("[data-sbw-idx]");
      if (bwBtn) {
        const bIdx = Number(bwBtn.dataset && bwBtn.dataset.sbwIdx !== undefined
          ? bwBtn.dataset.sbwIdx
          : bwBtn.getAttribute("data-sbw-idx"));
        const bRow = state.formSets[bIdx];
        if (!bRow) return;
        const bVal = bwBtn.dataset && bwBtn.dataset.sbwVal !== undefined
          ? bwBtn.dataset.sbwVal
          : bwBtn.getAttribute("data-sbw-val");
        bRow.bodyweight = bVal === "1";
        setBodyweightUI(bIdx, bRow.bodyweight);
        syncFollowingSets(bIdx);
        return;
      }
      let btn = t && t.dataset && t.dataset.sdel !== undefined ? t : null;
      if (!btn && t && typeof t.closest === "function") btn = t.closest("[data-sdel]");
      if (btn) deleteSetRow(Number(btn.dataset.sdel));
    });
  }

  function getPlacesData(sport) {
    const all = loadAllItems().sort((a, b) => {
      if ((a.date || "") !== (b.date || "")) return (b.date || "").localeCompare(a.date || "");
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
    const sportPlaces = [];
    const seenSport = new Set();
    const allPlaces = [];
    const seenAll = new Set();

    all.forEach((w) => {
      const p = (w.place || "").trim();
      if (!p) return;
      if (w.sport === sport && !seenSport.has(p)) {
        seenSport.add(p);
        sportPlaces.push(p);
      }
      if (!seenAll.has(p)) {
        seenAll.add(p);
        allPlaces.push({ place: p, sport: w.sport });
      }
    });
    return { sportPlaces, allPlaces };
  }

  function renderPlaceSuggestions() {
    const inp = document.getElementById("placeInput");
    const chipsEl = document.getElementById("placeRecentChips");
    const acEl = document.getElementById("placeAcList");
    const q = inp.value.trim().toLowerCase();
    const { sportPlaces, allPlaces } = getPlacesData(state.formSport);

    const top3 = sportPlaces.slice(0, 3);
    if (top3.length > 0) {
      chipsEl.innerHTML = top3.map((p) =>
        `<button class="place-chip" type="button" data-pick-place="${escapeHtml(p)}">📍 ${escapeHtml(p)}</button>`
      ).join("");
      chipsEl.querySelectorAll("[data-pick-place]").forEach((btn) => {
        btn.addEventListener("click", () => {
          inp.value = btn.dataset.pickPlace;
          acEl.classList.remove("open");
        });
      });
    } else {
      chipsEl.innerHTML = "";
    }

    if (q.length > 0) {
      const prefixMatches = [];
      const subMatches = [];
      allPlaces.forEach((entry) => {
        const low = entry.place.toLowerCase();
        if (low === q) return;
        if (low.startsWith(q)) prefixMatches.push(entry);
        else if (low.includes(q)) subMatches.push(entry);
      });
      const sortSportFirst = (a, b) => (b.sport === state.formSport ? 1 : 0) - (a.sport === state.formSport ? 1 : 0);
      prefixMatches.sort(sortSportFirst);
      subMatches.sort(sortSportFirst);
      const matches = [...prefixMatches, ...subMatches].slice(0, 5);
      if (matches.length > 0) {
        acEl.innerHTML = matches.map((m) => {
          const sp = sportMap[m.sport] || sportMap.other;
          return `
            <button class="place-ac-item" type="button" data-ac-place="${escapeHtml(m.place)}">
              <span>${escapeHtml(m.place)}</span>
              <span class="place-ac-tag">${sportIconHtml(sp)} ${sp.name}</span>
            </button>
          `;
        }).join("");
        acEl.classList.add("open");
        acEl.querySelectorAll("[data-ac-place]").forEach((btn) => {
          btn.addEventListener("click", () => {
            inp.value = btn.dataset.acPlace;
            acEl.classList.remove("open");
          });
        });
        return;
      }
    }
    acEl.classList.remove("open");
    acEl.innerHTML = "";
  }

  function openAddSheet(presetDate, presetMode) {
    const targetDate = presetDate || state.selectedDate || todayStr();
    // v1.3.2 — 오늘 날짜도 기본은 '완료'. 내일 이후 미래 날짜만 '예정'으로 시작한다.
    const defaultMode = presetMode || (targetDate <= todayStr() ? "done" : "plan");
    document.getElementById("sheetTitle").textContent = "운동 등록";
    document.getElementById("editId").value = "";
    // 아직 저장 전인 새 기록은 공유할 것이 없다 → 공유 버튼을 숨긴다.
    const shareBtnNew = document.getElementById("sheetShareBtn");
    if (shareBtnNew) shareBtnNew.hidden = true;
    state.confirmSheetDelete = false;
    state.manualModePicked = false;
    // 종목 탭을 골라 둔 게 아니면 가장 많이 등록한 종목이 먼저 선택되게 한다.
    state.formSport = state.filterSport !== "all" ? state.filterSport : defaultSheetSport();
    document.getElementById("customSportInput").value = "";
    document.getElementById("dateInput").value = targetDate;
    // v1.3.2 — 새 등록은 지금 시각 ~ 지금 + 1시간으로 시작한다(자정 넘김 포함).
    const defRange = defaultTimeRange();
    document.getElementById("timeFromInput").value = defRange.from;
    document.getElementById("timeToInput").value = defRange.to;
    document.getElementById("durationInput").value = "60";
    document.getElementById("distanceInput").value = "";
    document.getElementById("paceInput").value = "";
    document.getElementById("placeInput").value = "";
    document.getElementById("memoInput").value = "";
    state.formMatches = [{ myTeam: "", myScore: "", oppScore: "", opponent: "", result: "" }];
    state.formSets = [emptySetRow()];
    state.formYogaStyle = "";
    state.formYogaFocus = [];
    document.getElementById("yogaStyleSelect").value = "";
    document.getElementById("yogaStyleCustom").value = "";
    document.getElementById("yogaStyleCustom").style.display = "none";
    renderYogaFocusUI();
    state.formPilatesClass = "";
    state.formPilatesEquip = [];
    state.formPilatesEquipCustom = "";
    state.formPilatesCustomOpen = false;
    state.formPilatesFocus = [];
    document.getElementById("pilatesEquipCustom").value = "";
    document.getElementById("pilatesEquipCustom").style.display = "none";
    renderPilatesUI();
    state.formCrossfitType = "";
    state.formWod = emptyWod();
    renderWodUI();
    renderMatchesUI();
    resetOcrBanner();
    setModeUI(defaultMode);
    renderSportPicker();
    renderPlaceSuggestions();
    openSheetModal(sheetBackdrop);
  }

  function openEditSheet(id, convertToDone = false) {
    const w = loadAllItems().find((x) => x.id === id);
    if (!w) return;
    document.getElementById("sheetTitle").textContent = convertToDone ? "운동 완료 기록" : "수정하기";
    document.getElementById("editId").value = w.id;
    // 저장된 기록을 열었을 때만 공유 아이콘을 보여 준다.
    const shareBtnEdit = document.getElementById("sheetShareBtn");
    if (shareBtnEdit) shareBtnEdit.hidden = false;
    state.confirmSheetDelete = false;
    state.manualModePicked = true;
    state.formSport = w.sport || "tennis";
    document.getElementById("customSportInput").value = w.customSport || "";
    document.getElementById("dateInput").value = w.date || todayStr();
    document.getElementById("timeFromInput").value = w.timeFrom || (w.time && w.time.split("~")[0]) || "19:00";
    document.getElementById("timeToInput").value = w.timeTo || (w.time && w.time.split("~")[1]) || "";
    document.getElementById("durationInput").value = w.duration || "60";
    document.getElementById("distanceInput").value = w.distance || "";
    document.getElementById("paceInput").value = w.pace || "";
    document.getElementById("placeInput").value = w.place || "";
    document.getElementById("memoInput").value = w.memo || "";
    const existingMatches = getItemMatches(w).map((m) => ({
      myTeam: m.myTeam || "",
      myScore: m.myScore ?? "",
      oppScore: m.oppScore ?? "",
      opponent: m.opponent || "",
      result: m.result || "",
      score: m.score || ""
    }));
    state.formMatches = existingMatches.length > 0 ? existingMatches : [{ myTeam: "", myScore: "", oppScore: "", opponent: "", result: "" }];
    state.formSets = getItemSets(w).map((s) => {
      const restSec = normRestSec(s.restSec);
      return {
        exercise: setText(s.exercise),
        weight: setText(s.weight),
        reps: setText(s.reps),
        bodyweight: !!s.bodyweight,
        restSec,
        // 저장된 휴식이 칩(30·60·90·120초)에 없으면 '직접' 입력 상태로 연다.
        restCustom: restSec !== null && REST_PRESET_SECS.indexOf(restSec) === -1,
        sameAsPrev: false
      };
    });
    if (state.formSets.length === 0) state.formSets = [emptySetRow()];
    // 요가: 목록에 있는 종류면 그대로, 없으면 '직접 입력'에 채워 둔다.
    const yogaStyle = String(w.yogaStyle || "").trim();
    const yogaStyleKnown = YOGA_STYLES.includes(yogaStyle);
    document.getElementById("yogaStyleSelect").value = yogaStyle ? (yogaStyleKnown ? yogaStyle : YOGA_CUSTOM) : "";
    document.getElementById("yogaStyleCustom").value = yogaStyle && !yogaStyleKnown ? yogaStyle : "";
    document.getElementById("yogaStyleCustom").style.display = (yogaStyle && !yogaStyleKnown) ? "block" : "none";
    state.formYogaStyle = yogaStyle;
    state.formYogaFocus = Array.isArray(w.yogaFocus) ? w.yogaFocus.slice() : [];
    renderYogaFocusUI();
    // 필라테스: 저장된 수업 형태 · 기구 · 직접 입력값 · 집중 부위를 그대로 되살린다.
    const pCustom = String(w.pilatesEquipmentCustom || "").trim();
    state.formPilatesClass = String(w.pilatesClassType || "").trim();
    state.formPilatesEquip = Array.isArray(w.pilatesEquipments) ? w.pilatesEquipments.slice() : [];
    state.formPilatesEquipCustom = pCustom;
    state.formPilatesCustomOpen = !!pCustom;
    state.formPilatesFocus = Array.isArray(w.pilatesFocus) ? w.pilatesFocus.slice() : [];
    document.getElementById("pilatesEquipCustom").value = pCustom;
    renderPilatesUI();
    // 크로스핏: 저장된 방식과 세부 값(종목 행·세트별 횟수)을 그대로 되살린다.
    state.formCrossfitType = WOD_TYPES.includes(String(w.crossfitType || "")) ? String(w.crossfitType) : "";
    state.formWod = normalizeWod(w.wod, w.crossfitType);
    if (!state.formWod.moves.length) state.formWod.moves = [emptyWodMove()];
    renderWodUI();
    renderMatchesUI();
    resetOcrBanner();
    setModeUI(convertToDone ? "done" : (w.status === "plan" ? "plan" : "done"));
    if (convertToDone) syncDurationFromTimeRange();
    renderSportPicker();
    renderPlaceSuggestions();
    openSheetModal(sheetBackdrop);
  }

  /* ---------------- 개별 운동 공유 (v1.3.1 · 시안 1) ---------------- */
  // 기록 하나를 애플 피트니스 다크 카드 한 장으로 만들어 사진 저장·기기 공유·텍스트 복사를 한다.
  // 카드 모양은 styles.css 의 .sh-* 블록에 있고, html2canvas 로 같은 마크업을 그대로 PNG 로 굽는다.
  const shareState = { item: null, busy: false, blob: null, blobUrl: "", name: "" };
  const SHARE_CARD_W = 358;
  const SHARE_PIN_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 21s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11Z" /><circle cx="12" cy="10" r="2.4" /></svg>';

  function shareDateLabel(w) {
    const m = String(w.date || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return String(w.date || "");
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return `${m[1]}.${m[2]}.${m[3]} (${WEEKDAY_KO[d.getDay()]})`;
  }

  function shareTimeLabel(w) {
    const legacy = String(w.time || "");
    const from = String(w.timeFrom || legacy.split("~")[0] || "").trim();
    const to = String(w.timeTo || legacy.split("~")[1] || "").trim();
    if (from && to) return `${from} – ${to}`;
    return from || to || "";
  }

  function shareMinsOf(w) {
    const d = Number(w.duration) || 0;
    if (d) return d;
    const clock = (t) => {
      const m = String(t || "").trim().match(/^(\d{1,2}):(\d{2})$/);
      return m ? Number(m[1]) * 60 + Number(m[2]) : null;
    };
    const a = clock(w.timeFrom), b = clock(w.timeTo);
    if (a !== null && b !== null && b > a) return b - a;
    return 0;
  }

  // 큰 숫자 옆에 작게 붙는 단위: 50<em>분</em> · 1<em>시간</em> 20<em>분</em>
  function shareBigDuration(mins) {
    const m = Number(mins) || 0;
    if (!m) return "";
    const h = Math.floor(m / 60), mm = m % 60;
    if (h && mm) return `${h}<em>시간</em> ${mm}<em>분</em>`;
    if (h) return `${h}<em>시간</em>`;
    return `${mm}<em>분</em>`;
  }

  function shareNum(v) {
    const n = Number(v) || 0;
    return String(Math.round(n * 100) / 100);
  }

  function shareTrunc(v, n) {
    const t = String(v == null ? "" : v).trim();
    return t.length > n ? `${t.slice(0, n - 1)}…` : t;
  }

  // 크로스핏 카드의 큰 숫자: AMRAP 5R+7 · FOR TIME 08:42 · EMOM 10분 · TABATA 8세트
  function shareWodBig(w) {
    const type = String(w.crossfitType || "");
    const wod = wodOf(w);
    if (type === "amrap") {
      const rounds = String(wod.rounds || "").trim();
      const extra = String(wod.extraReps || "").trim();
      if (rounds) return `${escapeHtml(rounds)}<em>R</em>${extra ? `+${escapeHtml(extra)}` : ""}`;
      const mins = String(wod.minutes || "").trim();
      return mins ? `${escapeHtml(mins)}<em>분</em>` : "AMRAP";
    }
    if (type === "fortime") {
      const clock = wodClockText(w);
      return clock ? escapeHtml(clock) : "FOR TIME";
    }
    if (type === "emom") {
      const mins = String(wod.minutes || "").trim();
      return mins ? `${escapeHtml(mins)}<em>분</em>` : "EMOM";
    }
    return `${wodSetCountOf(w)}<em>세트</em>`;
  }

  // 카드에 들어갈 값: 종목마다 큰 숫자·설명 줄·내부 블록이 다르다.
  // 값이 없는 항목은 빈칸을 두지 않고 아예 빼서 카드가 깔끔하게 남는다.
  function shareCardData(w) {
    const sp = sportMap[w.sport] || sportMap.other;
    const label = sportFullLabel(w);
    const isPlan = w.status === "plan";
    const mins = shareMinsOf(w);
    const durTxt = mins ? formatDuration(mins) : "";
    const memo = shareTrunc(w.memo, 90);
    const d = {
      sp,
      label,
      isPlan,
      date: shareDateLabel(w),
      time: shareTimeLabel(w),
      place: String(w.place || "").trim(),
      big: "",
      sub: [],
      innerTitle: "",
      innerRight: "",
      rows: [],
      note: "",
      keyText: ""
    };

    const matches = (isPlan ? [] : getItemMatches(w)).filter((m) =>
      String(m.myScore == null ? "" : m.myScore).trim() !== "" ||
      String(m.oppScore == null ? "" : m.oppScore).trim() !== "" ||
      String(m.result || "").trim() !== "" ||
      String(m.score || "").trim() !== ""
    );
    const racket = w.sport === "tennis" || w.sport === "badminton" || w.sport === "soccer";

    if (racket && matches.length) {
      let win = 0, draw = 0, loss = 0;
      matches.forEach((m) => {
        const r = getMatchResult(m);
        if (r === "win") win++;
        else if (r === "loss") loss++;
        else if (r === "draw") draw++;
      });
      const games = matches.length;
      const decided = win + draw + loss;
      const pct = decided ? Math.round((win / decided) * 100) : 0;
      d.big = [`${win}<em>승</em>`, draw ? `${draw}<em>무</em>` : "", `${loss}<em>패</em>`].filter(Boolean).join(" ");
      d.sub = [decided ? `승률 ${pct}%` : "", `${games}경기`, durTxt].filter(Boolean);
      d.innerTitle = "게임 스코어";
      d.innerRight = shareTrunc(matches[0] && matches[0].myTeam, 12) || `${games}게임`;
      const shown = matches.slice(0, 8);
      d.rows = shown.map((m, i) => {
        const res = getMatchResult(m);
        return {
          kind: "score",
          sc: matchScoreText(m).replace(":", " : "),
          nm: `${i + 1}게임${m.opponent ? ` · ${shareTrunc(m.opponent, 10)}` : ""}`,
          rs: RES_LABEL[res] || "",
          cls: res === "loss" ? "l" : (res === "draw" ? "d" : "")
        };
      });
      if (matches.length > shown.length) {
        d.rows.push({ kind: "kv", k: "그 외", v: `${matches.length - shown.length}게임` });
      }
      d.keyText = [`${win}승 ${loss}패`, decided ? `승률 ${pct}%` : ""].filter(Boolean).join(" · ");
      d.note = memo;
    } else if (!isPlan && w.sport === "running") {
      const km = Number(w.distance) || 0;
      const pace = normalizePaceDisplay(w.pace, mins, km);
      if (km > 0) {
        d.big = `${shareNum(km)}<em>km</em>`;
        d.sub = [pace ? `페이스 ${pace}` : "", durTxt].filter(Boolean);
        d.keyText = [`${shareNum(km)}km`, pace].filter(Boolean).join(" · ");
      } else {
        d.big = shareBigDuration(mins) || escapeHtml(label);
        d.sub = ["러닝"].filter(Boolean);
        if (pace || durTxt) {
          d.innerTitle = "러닝 기록";
          d.rows = [
            pace ? { kind: "kv", k: "페이스", v: pace } : null,
            durTxt ? { kind: "kv", k: "운동 시간", v: durTxt } : null
          ].filter(Boolean);
        }
        d.keyText = [durTxt, pace].filter(Boolean).join(" · ") || "러닝";
      }
      d.note = memo;
    } else if (!isPlan && w.sport === "fitness") {
      const sets = getItemSets(w).filter((s) =>
        String(s.exercise || "").trim() || String(s.reps || "").trim() || String(s.weight || "").trim()
      );
      const names = [];
      sets.forEach((s) => {
        const n = String(s.exercise || "").trim();
        if (n && names.indexOf(n) === -1) names.push(n);
      });
      if (sets.length) {
        const nameText = names.length ? (names.length === 1 ? names[0] : `${names[0]} 외 ${names.length - 1}종`) : "";
        d.big = `${sets.length}<em>세트</em>`;
        d.sub = [nameText, durTxt].filter(Boolean);
        d.innerTitle = "세트 기록";
        d.innerRight = `${sets.length}세트`;
        d.rows = sets.slice(0, 6).map((s) => {
          const weight = s.bodyweight ? "맨몸" : (String(s.weight || "").trim() ? `${String(s.weight).trim()}kg` : "");
          const reps = String(s.reps || "").trim() ? `× ${String(s.reps).trim()}` : "";
          const rest = restSecLabel(s.restSec);
          return { kind: "kv", k: String(s.exercise || "운동").trim(), v: [weight, reps, rest ? `휴식 ${rest}` : ""].filter(Boolean).join(" ") || "-" };
        });
        if (sets.length > 6) d.rows.push({ kind: "kv", k: "그 외", v: `${sets.length - 6}세트` });
        d.keyText = [`${sets.length}세트`, nameText].filter(Boolean).join(" · ");
      } else {
        d.big = shareBigDuration(mins) || escapeHtml(label);
        d.sub = ["헬스"].filter(Boolean);
        d.keyText = durTxt || "헬스";
      }
      d.note = memo;
    } else if (!isPlan && w.sport === "yoga") {
      const style = String(w.yogaStyle || "").trim();
      const focus = (Array.isArray(w.yogaFocus) ? w.yogaFocus : []).filter(Boolean);
      d.big = shareBigDuration(mins) || escapeHtml(label);
      d.sub = [style, focus.length ? focus.join(" · ") : ""].filter(Boolean);
      d.keyText = [durTxt, style, focus.length ? focus.join(", ") : ""].filter(Boolean).join(" · ") || "요가";
      d.note = memo;
    } else if (!isPlan && w.sport === "pilates") {
      const p = pilatesParts(w);
      d.big = shareBigDuration(mins) || escapeHtml(label);
      d.sub = [p.cls, p.equip.length ? p.equip.join(" · ") : "", p.focus.length ? p.focus.join(" · ") : ""].filter(Boolean);
      d.keyText = [durTxt, p.cls, p.equip.join(", "), p.focus.join(", ")].filter(Boolean).join(" · ") || "필라테스";
      d.note = memo;
    } else if (!isPlan && w.sport === "crossfit" && WOD_LABEL[String(w.crossfitType || "")]) {
      const type = String(w.crossfitType);
      const wod = wodOf(w);
      d.big = shareWodBig(w);
      d.sub = [WOD_LABEL[type], durTxt].filter(Boolean);
      const moves = (Array.isArray(wod.moves) ? wod.moves : [])
        .filter((m) => String(m && m.name || "").trim() || String(m && m.reps || "").trim());
      if (moves.length) {
        d.innerTitle = "WOD 종목";
        d.innerRight = `${moves.length}종목`;
        d.rows = moves.slice(0, 6).map((m) => ({
          kind: "kv",
          k: String(m.name || "종목").trim(),
          v: [
            String(m.reps || "").trim() ? `${String(m.reps).trim()}회` : "",
            String(m.weight || "").trim() ? `${String(m.weight).trim()}kg` : "",
            String(m.minute || "").trim() ? `${String(m.minute).trim()}분` : ""
          ].filter(Boolean).join(" ") || "-"
        }));
        if (moves.length > 6) d.rows.push({ kind: "kv", k: "그 외", v: `${moves.length - 6}종목` });
      }
      d.keyText = [wodSummaryText(w), wodMoveSummary(w)].filter(Boolean).join(" · ") || WOD_LABEL[type];
      d.note = memo;
    } else {
      const durBig = shareBigDuration(mins);
      d.big = durBig || escapeHtml(isPlan ? "예정" : label);
      d.sub = [isPlan ? "예정" : "", !durBig && !isPlan ? durTxt : ""].filter(Boolean);
      d.keyText = [isPlan ? "예정" : "", durTxt].filter(Boolean).join(" · ") || label;
      d.note = memo;
    }
    return d;
  }

  function shareRowHtml(r) {
    if (r.kind === "score") {
      return `<div class="sh-sr"><span class="sh-sc">${escapeHtml(r.sc)}</span><span class="sh-nm">${escapeHtml(r.nm || "")}</span><span class="sh-rs ${r.cls || ""}">${escapeHtml(r.rs || "")}</span></div>`;
    }
    return `<div class="sh-kv"><span class="sh-k">${escapeHtml(r.k || "")}</span><span class="sh-v">${escapeHtml(r.v || "")}</span></div>`;
  }

  function shareCardHtml(w) {
    const d = shareCardData(w);
    const badgeStyle = `--sh-color:${d.sp.color};--sh-soft:${d.sp.soft};`;
    const innerHtml = d.rows.length
      ? `<div class="sh-inner">${d.innerTitle || d.innerRight ? `<div class="sh-ih"><b>${escapeHtml(d.innerTitle)}</b><span>${escapeHtml(d.innerRight)}</span></div>` : ""}${d.rows.map(shareRowHtml).join("")}</div>`
      : "";
    return `<div class="sh-card">
      <div class="sh-top">
        <span class="sh-badge" style="${badgeStyle}"><span class="sh-em">${sportIconHtml(d.sp)}</span>${escapeHtml(d.label)}</span>
        <div class="sh-when">
          ${d.date ? `<div class="sh-d">${escapeHtml(d.date)}</div>` : ""}
          ${d.time ? `<div class="sh-t">${escapeHtml(d.time)}</div>` : ""}
        </div>
      </div>
      <div class="sh-rule"></div>
      <div class="sh-big">${d.big}</div>
      ${d.sub.length ? `<div class="sh-sub">${d.sub.map((s) => escapeHtml(s)).join("<i>·</i>")}</div>` : ""}
      ${innerHtml}
      ${d.note ? `<div class="sh-note">${escapeHtml(d.note)}</div>` : ""}
      <div class="sh-foot">
        <span class="sh-place">${SHARE_PIN_SVG}${d.place ? `<span>${escapeHtml(d.place)}</span>` : ""}</span>
        <span class="sh-brand">운동 기록장</span>
      </div>
    </div>`;
  }

  // 텍스트 복사용 한 줄: [12/14 배드민턴] 20:00 – 21:00 · 3승 1패 · 장소
  function shareTextOf(w) {
    const d = shareCardData(w);
    const m = String(w.date || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const stamp = m ? `${m[2]}/${m[3]}` : String(w.date || "");
    const rest = [d.time, d.keyText, d.place].filter(Boolean).join(" · ");
    return `[${stamp} ${d.label}]${rest ? ` ${rest}` : ""}`;
  }

  const shareBackdrop = document.getElementById("shareBackdrop");

  function openShareSheet(id) {
    const w = loadAllItems().find((x) => x.id === id);
    if (!w) return;
    shareState.item = w;
    shareState.blob = null;
    if (shareState.blobUrl) {
      try { URL.revokeObjectURL(shareState.blobUrl); } catch (e) {}
      shareState.blobUrl = "";
    }
    const wrap = document.getElementById("shareCardWrap");
    if (wrap) wrap.innerHTML = shareCardHtml(w);
    openSheetModal(shareBackdrop);
  }

  // 화면 밖에 같은 카드를 한 장 더 그려 html2canvas 로 굽는다(시트 스크롤·스티키 영향 없이).
  async function shareBuildCanvas() {
    if (!window.html2canvas) await reportLoadScript("./vendor/html2canvas.min.js");
    if (!window.html2canvas) throw new Error("html2canvas");
    if (!shareState.item) throw new Error("item");
    const host = document.createElement("div");
    host.setAttribute("aria-hidden", "true");
    host.style.cssText = `position:fixed;left:-12000px;top:0;width:${SHARE_CARD_W + 32}px;background:transparent;z-index:-1;`;
    host.innerHTML = `<div style="padding:16px;background:transparent;">${shareCardHtml(shareState.item)}</div>`;
    document.body.appendChild(host);
    try {
      if (typeof reportFontsReady === "function") await reportFontsReady();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const node = host.querySelector(".sh-card");
      if (!node) throw new Error("card");
      const rect = node.getBoundingClientRect();
      const canvas = await window.html2canvas(node, {
        scale: 3,
        backgroundColor: null,
        logging: false,
        useCORS: true,
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        windowWidth: 420,
        windowHeight: 1200
      });
      return canvas;
    } finally {
      host.remove();
    }
  }

  async function shareGetBlob(force) {
    if (!force && shareState.blob) return shareState.blob;
    const canvas = await shareBuildCanvas();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob || !blob.size) throw new Error("empty");
    shareState.blob = blob;
    shareState.name = `운동기록_${String(shareState.item.date || "").replace(/-/g, "")}_${sportFullLabel(shareState.item)}.png`;
    return blob;
  }

  function shareShowPreview(blob, name) {
    const wrap = document.getElementById("shareSaveSheet");
    const img = document.getElementById("shareSaveImg");
    if (!wrap || !img) return;
    if (shareState.blobUrl) URL.revokeObjectURL(shareState.blobUrl);
    shareState.blobUrl = URL.createObjectURL(blob);
    img.src = shareState.blobUrl;
    const nameEl = document.getElementById("shareSaveName");
    if (nameEl) nameEl.textContent = name || "";
    wrap.hidden = false;
  }

  function shareHidePreview() {
    const wrap = document.getElementById("shareSaveSheet");
    if (!wrap) return;
    wrap.hidden = true;
    const img = document.getElementById("shareSaveImg");
    if (img) img.removeAttribute("src");
    if (shareState.blobUrl) {
      const url = shareState.blobUrl;
      shareState.blobUrl = "";
      setTimeout(() => { try { URL.revokeObjectURL(url); } catch (e) {} }, 1000);
    }
  }

  async function shareCopyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) {}
    return reportCopyText(text);
  }

  // 사진 저장: 안드로이드·데스크톱은 내려받기, 아이폰은 길게 눌러 저장할 수 있게 미리보기.
  async function shareSaveImage() {
    if (shareState.busy) return;
    const btn = document.getElementById("shareSaveBtn");
    shareState.busy = true;
    if (btn) btn.disabled = true;
    try {
      const blob = await shareGetBlob();
      if (reportIsIOS()) {
        shareShowPreview(blob, shareState.name);
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = shareState.name;
        a.rel = "noopener";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 20000);
        showToast(`${shareState.name} 저장했어요`, 3200);
      }
    } catch (err) {
      showToast("이미지를 만들지 못했어요. 잠시 뒤 다시 눌러 주세요", 3600);
    } finally {
      shareState.busy = false;
      if (btn) btn.disabled = false;
    }
  }

  // 공유하기: 이미지 파일 공유 → 안 되면 텍스트 공유 → 그래도 안 되면 복사·미리보기.
  async function shareSendImage() {
    if (shareState.busy || !shareState.item) return;
    const btn = document.getElementById("shareSendBtn");
    shareState.busy = true;
    if (btn) btn.disabled = true;
    const w = shareState.item;
    const title = `${shareDateLabel(w)} ${sportFullLabel(w)} 기록`;
    const text = shareTextOf(w);
    try {
      let blob = null;
      try { blob = await shareGetBlob(); } catch (e) {}
      if (blob) {
        const file = new File([blob], shareState.name, { type: "image/png" });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          try {
            await navigator.share({ files: [file], title, text });
            return;
          } catch (e) {
            if (e && e.name === "AbortError") return;
          }
        }
      }
      if (navigator.share) {
        try {
          await navigator.share({ title, text });
          return;
        } catch (e) {
          if (e && e.name === "AbortError") return;
        }
      }
      if (blob) {
        shareShowPreview(blob, shareState.name);
        showToast("이 기기에서는 이미지 공유가 안 돼요. 길게 눌러 저장한 뒤 보내 주세요", 4200);
        return;
      }
      const copied = await shareCopyText(text);
      if (copied) {
        showToast("공유 문구를 복사했어요. 카톡에 붙여 넣어 주세요", 3600);
      } else {
        shareShowCopyPanel(text);
        showToast("문구를 길게 눌러 복사해 주세요", 3200);
      }
    } finally {
      shareState.busy = false;
      if (btn) btn.disabled = false;
    }
  }

  async function shareCopyOnly() {
    if (!shareState.item) return;
    const text = shareTextOf(shareState.item);
    const ok = await shareCopyText(text);
    if (ok) {
      showToast("공유 문구를 복사했어요", 2400);
      return;
    }
    // 복사가 막힌 화면(미니앱·일부 브라우저)에서는 문구를 그대로 보여주고 길게 눌러 복사하게 한다.
    shareShowCopyPanel(text);
    showToast("문구를 길게 눌러 복사해 주세요", 3200);
  }

  function shareShowCopyPanel(text) {
    const wrap = document.getElementById("shareCopySheet");
    const box = document.getElementById("shareCopyBox");
    if (!wrap || !box) return;
    box.textContent = text;
    wrap.hidden = false;
  }

  function shareHideCopyPanel() {
    const wrap = document.getElementById("shareCopySheet");
    if (wrap) wrap.hidden = true;
  }

  (function bindShareUI() {
    const shareBtn = document.getElementById("sheetShareBtn");
    if (shareBtn) {
      shareBtn.addEventListener("click", () => {
        const id = document.getElementById("editId").value;
        if (id) openShareSheet(id);
      });
    }
    if (shareBackdrop) {
      const closeBtn = document.getElementById("closeShareBtn");
      if (closeBtn) closeBtn.addEventListener("click", () => closeSheetModal(shareBackdrop));
      shareBackdrop.addEventListener("click", (e) => {
        if (e.target === shareBackdrop) closeSheetModal(shareBackdrop);
      });
    }
    const saveBtn = document.getElementById("shareSaveBtn");
    if (saveBtn) saveBtn.addEventListener("click", shareSaveImage);
    const sendBtn = document.getElementById("shareSendBtn");
    if (sendBtn) sendBtn.addEventListener("click", shareSendImage);
    const copyBtn = document.getElementById("shareCopyBtn");
    if (copyBtn) copyBtn.addEventListener("click", shareCopyOnly);
    const previewClose = document.getElementById("shareSaveClose");
    if (previewClose) previewClose.addEventListener("click", shareHidePreview);
    const previewShare = document.getElementById("shareSaveShare");
    if (previewShare) previewShare.addEventListener("click", shareSendImage);
    const copyClose = document.getElementById("shareCopyClose");
    if (copyClose) copyClose.addEventListener("click", shareHideCopyPanel);
    const copyDone = document.getElementById("shareCopyDone");
    if (copyDone) copyDone.addEventListener("click", shareHideCopyPanel);
  })();

  document.getElementById("openAddBtn").addEventListener("click", () => {
    const defaultMode = state.selectedDate <= todayStr() ? "done" : "plan";
    openAddSheet(state.selectedDate, defaultMode);
  });
  document.getElementById("closeSheetBtn").addEventListener("click", () => {
    state.confirmSheetDelete = false;
    closeSheetModal(sheetBackdrop);
  });
  sheetBackdrop.addEventListener("click", (e) => {
    if (e.target === sheetBackdrop) {
      state.confirmSheetDelete = false;
      closeSheetModal(sheetBackdrop);
    }
  });

  // 수정 시트의 [삭제] → 인라인 확인 → 삭제
  document.getElementById("deleteBtn").addEventListener("click", () => {
    if (!document.getElementById("editId").value) return;
    state.confirmSheetDelete = true;
    updateSheetActions();
  });
  document.getElementById("delCancelBtn").addEventListener("click", () => {
    state.confirmSheetDelete = false;
    updateSheetActions();
  });
  document.getElementById("delConfirmBtn").addEventListener("click", async () => {
    const id = document.getElementById("editId").value;
    if (!id) return;
    try {
      await deleteWorkoutItem(id);
      state.confirmSheetDelete = false;
      state.confirmDeleteId = null;
      document.getElementById("editId").value = "";
      closeSheetModal(sheetBackdrop);
      render();
      showToast("삭제했어요");
    } catch (err) {
      state.confirmSheetDelete = false;
      updateSheetActions();
      state.syncError = "삭제에 실패했어요. 다시 시도해 주세요.";
      render();
      showToast("삭제에 실패했어요. 다시 시도해 주세요.");
    }
  });

  const modeSwitchEl = document.getElementById("modeSwitch");
  if (modeSwitchEl) {
    modeSwitchEl.addEventListener("click", (e) => {
      const t = e && e.target;
      let btn = t && t.dataset && t.dataset.mode ? t : null;
      if (!btn && t && typeof t.closest === "function") btn = t.closest("[data-mode]");
      if (!btn) return;
      state.manualModePicked = true;
      setModeUI(btn.dataset.mode);
    });
  }

  document.getElementById("dateInput").addEventListener("change", (e) => {
    if (!document.getElementById("editId").value && !state.manualModePicked && e.target.value) {
      setModeUI(e.target.value <= todayStr() ? "done" : "plan");
    }
  });

  document.getElementById("placeInput").addEventListener("input", renderPlaceSuggestions);
  document.getElementById("placeInput").addEventListener("focus", renderPlaceSuggestions);

  // 30·60·90·120분 빠른 버튼: 운동 시간을 채운 뒤 시작 시각이 있으면 종료 시각도 함께 맞춘다.
  document.querySelectorAll("[data-min]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.getElementById("durationInput").value = btn.dataset.min;
      updatePaceHint();
      syncEndTimeFromDuration();
    });
  });

  // v1.3.3 — 시작 시각을 바꾸면 종료 시각 자동 보정 → 시간·총 시간 줄을 함께 갱신
  document.getElementById("timeFromInput").addEventListener("input", onTimeFromChange);
  document.getElementById("timeFromInput").addEventListener("change", onTimeFromChange);
  document.getElementById("timeToInput").addEventListener("input", onTimeToChange);
  document.getElementById("timeToInput").addEventListener("change", onTimeToChange);

  document.getElementById("durationInput").addEventListener("input", () => {
    updatePaceHint();
    syncEndTimeFromDuration();
  });
  document.getElementById("durationInput").addEventListener("change", () => {
    updatePaceHint();
    syncEndTimeFromDuration();
  });
  document.getElementById("distanceInput").addEventListener("input", updatePaceHint);
  document.getElementById("paceInput").addEventListener("input", updatePaceHint);

  document.getElementById("addMatchBtn").addEventListener("click", () => {
    state.formMatches.push({ myTeam: "", myScore: "", oppScore: "", opponent: "", result: "" });
    renderMatchesUI();
  });

  document.getElementById("addSetBtn").addEventListener("click", addSetRow);

  // 요가 종류: 드롭다운 / 직접 입력
  document.getElementById("yogaStyleSelect").addEventListener("change", syncYogaStyleUI);
  document.getElementById("yogaStyleCustom").addEventListener("input", (e) => {
    state.formYogaStyle = String(e.target.value || "").trim();
  });

  // 요가 집중 부위: 여러 개 토글
  document.getElementById("yogaFocusChips").addEventListener("click", (e) => {
    const t = e && e.target;
    let btn = t && t.dataset && t.dataset.yogaFocus ? t : null;
    if (!btn && t && typeof t.closest === "function") btn = t.closest("[data-yoga-focus]");
    if (!btn) return;
    const name = btn.dataset.yogaFocus;
    const picked = Array.isArray(state.formYogaFocus) ? state.formYogaFocus.slice() : [];
    const at = picked.indexOf(name);
    if (at >= 0) picked.splice(at, 1);
    else picked.push(name);
    // 저장·표시 순서는 칩 순서로 고정한다.
    const order = YOGA_FOCUS_OPTIONS.concat(picked.filter((n) => !YOGA_FOCUS_OPTIONS.includes(n)));
    state.formYogaFocus = order.filter((n) => picked.includes(n));
    renderYogaFocusUI();
  });

  // 필라테스 수업 형태: 하나만 선택, 다시 누르면 해제
  document.getElementById("pilatesClassChips").addEventListener("click", (e) => {
    const t = e && e.target;
    let btn = t && t.dataset && t.dataset.pilatesClass ? t : null;
    if (!btn && t && typeof t.closest === "function") btn = t.closest("[data-pilates-class]");
    if (!btn) return;
    const name = btn.dataset.pilatesClass;
    state.formPilatesClass = state.formPilatesClass === name ? "" : name;
    renderPilatesUI();
  });

  // 필라테스 기구 · 방식: 여러 개 토글 (직접 입력은 입력칸을 연다)
  document.getElementById("pilatesEquipChips").addEventListener("click", (e) => {
    const t = e && e.target;
    let btn = t && t.dataset && t.dataset.pilatesEquip ? t : null;
    if (!btn && t && typeof t.closest === "function") btn = t.closest("[data-pilates-equip]");
    if (!btn) return;
    const name = btn.dataset.pilatesEquip;
    const inp = document.getElementById("pilatesEquipCustom");
    if (name === PILATES_CUSTOM) {
      const open = !(state.formPilatesCustomOpen || String(state.formPilatesEquipCustom || "").trim() !== "");
      state.formPilatesCustomOpen = open;
      if (!open) {
        state.formPilatesEquipCustom = "";
        if (inp) inp.value = "";
      }
      // 칩을 다시 그려 입력칸을 먼저 보이게 한 뒤에 커서를 넣는다. (숨은 칸에는 포커스가 안 간다)
      renderPilatesUI();
      if (open && inp) {
        try { inp.focus(); } catch (err) {}
      }
      return;
    }
    const picked = Array.isArray(state.formPilatesEquip) ? state.formPilatesEquip.slice() : [];
    const at = picked.indexOf(name);
    if (at >= 0) picked.splice(at, 1);
    else picked.push(name);
    // 저장·표시 순서는 칩 순서로 고정한다.
    const order = PILATES_EQUIP_OPTIONS.concat(picked.filter((n) => !PILATES_EQUIP_OPTIONS.includes(n)));
    state.formPilatesEquip = order.filter((n) => picked.includes(n));
    renderPilatesUI();
  });

  document.getElementById("pilatesEquipCustom").addEventListener("input", (e) => {
    state.formPilatesEquipCustom = String(e.target.value || "").trim();
  });

  // 필라테스 집중 부위: 여러 개 토글
  document.getElementById("pilatesFocusChips").addEventListener("click", (e) => {
    const t = e && e.target;
    let btn = t && t.dataset && t.dataset.pilatesFocus ? t : null;
    if (!btn && t && typeof t.closest === "function") btn = t.closest("[data-pilates-focus]");
    if (!btn) return;
    const name = btn.dataset.pilatesFocus;
    const picked = Array.isArray(state.formPilatesFocus) ? state.formPilatesFocus.slice() : [];
    const at = picked.indexOf(name);
    if (at >= 0) picked.splice(at, 1);
    else picked.push(name);
    const order = PILATES_FOCUS_OPTIONS.concat(picked.filter((n) => !PILATES_FOCUS_OPTIONS.includes(n)));
    state.formPilatesFocus = order.filter((n) => picked.includes(n));
    renderPilatesUI();
  });

  // 크로스핏: 방식 선택 · 종목 행 추가/삭제 · 완료 여부 · 세트 수
  document.getElementById("wodModes").addEventListener("click", (e) => {
    const t = e && e.target;
    let btn = t && t.dataset && t.dataset.wodMode ? t : null;
    if (!btn && t && typeof t.closest === "function") btn = t.closest("[data-wod-mode]");
    if (!btn) return;
    selectWodMode(btn.dataset.wodMode);
  });

  document.getElementById("wodPanel").addEventListener("input", (e) => {
    const t = e && e.target;
    if (!t || !t.dataset) return;
    const wod = state.formWod;
    if (t.dataset.wodField) {
      wod[t.dataset.wodField] = t.value;
      if (t.dataset.wodField === "setCount") {
        resizeWodSets();
        renderWodSets();
      }
      if (t.dataset.wodField === "minutes" || t.dataset.wodField === "cycle") renderWodCycleHint();
      return;
    }
    if (t.dataset.wodSet !== undefined) {
      const idx = Number(t.dataset.wodSet);
      if (idx >= 0) {
        if (!Array.isArray(wod.setReps)) wod.setReps = [];
        wod.setReps[idx] = t.value;
        updateWodTotal();
      }
      return;
    }
    if (t.dataset.wodMove !== undefined && t.dataset.wodKey) {
      const idx = Number(t.dataset.wodMove);
      const row = Array.isArray(wod.moves) ? wod.moves[idx] : null;
      if (row) row[t.dataset.wodKey] = t.value;
    }
  });

  document.getElementById("wodPanel").addEventListener("click", (e) => {
    const t = e && e.target;
    const pick = (sel) => (t && typeof t.closest === "function" ? t.closest(sel) : null);
    const addBtn = pick("[data-wod-add]");
    if (addBtn) {
      addWodMove();
      return;
    }
    const delBtn = pick("[data-wod-del]");
    if (delBtn) {
      deleteWodMove(Number(delBtn.dataset.wodDel));
      return;
    }
    const segBtn = pick("[data-wod-seg]");
    if (segBtn) {
      state.formWod.completed = segBtn.dataset.wodSeg === "done";
      renderWodUI();
    }
  });

  document.getElementById("workoutForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const existingId = document.getElementById("editId").value;
    const id = existingId || `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    let createdAt = Date.now();
    let prevIntensity = "";
    if (existingId) {
      const old = loadAllItems().find((x) => x.id === existingId);
      if (old) {
        if (old.createdAt) createdAt = old.createdAt;
        prevIntensity = old.intensity || "";
      }
    }

    const isPlan = state.formMode === "plan";
    const isRun = state.formSport === "running";
    const isMatchSport = state.formSport === "tennis" || state.formSport === "badminton" || state.formSport === "soccer";
    const isFitness = state.formSport === "fitness";
    const isYoga = state.formSport === "yoga";
    const isPilates = state.formSport === "pilates";
    const isCrossfit = state.formSport === "crossfit";
    const yogaSelVal = document.getElementById("yogaStyleSelect").value;
    const yogaStyleVal = yogaSelVal === YOGA_CUSTOM
      ? document.getElementById("yogaStyleCustom").value.trim()
      : yogaSelVal;
    const dateVal = document.getElementById("dateInput").value;
    const tFrom = document.getElementById("timeFromInput").value;
    const tTo = document.getElementById("timeToInput").value;
    const cleanedMatches = (!isPlan && isMatchSport)
      ? state.formMatches
          .map((m) => ({
            myTeam: (m.myTeam || "").trim(),
            myScore: String(m.myScore ?? "").trim(),
            oppScore: String(m.oppScore ?? "").trim(),
            opponent: (m.opponent || "").trim(),
            result: getMatchResult(m),
            score: (m.score || "").trim()
          }))
          .filter((m) => m.myTeam || m.myScore || m.oppScore || m.opponent || m.result || m.score)
      : [];
    const cleanedSets = (!isPlan && isFitness)
      ? state.formSets
          .map((s) => ({
            exercise: setText(s.exercise).trim(),
            // 맨몸 세트는 무게를 남기지 않는다. (숨긴 칸에 남은 값은 버린다)
            weight: s.bodyweight ? "" : setText(s.weight).trim(),
            reps: setText(s.reps).trim(),
            bodyweight: !!s.bodyweight,
            restSec: normRestSec(s.restSec)
          }))
          .filter((s) => s.exercise || s.weight || s.reps)
      : [];
    // v1.3.2 — 러닝은 입력한 운동 총 시간, 그 외 종목은 시작·종료 시각 차이로 자동 계산(자정 넘김 포함).
    // 시각이 비어 있으면 숨긴 총 시간 칸에 남은 값(예전 기록 수정)을 그대로 쓴다.
    const savedDurationVal = Number(document.getElementById("durationInput").value) || 60;
    const durationMins = isPlan ? 0
      : (isRun ? savedDurationVal : (calcDurationFromRange(tFrom, tTo) || savedDurationVal));
    const item = {
      id,
      status: isPlan ? "plan" : "done",
      sport: state.formSport,
      customSport: state.formSport === "other" ? document.getElementById("customSportInput").value.trim() : "",
      date: dateVal,
      timeFrom: tFrom,
      timeTo: tTo,
      time: tTo ? `${tFrom}~${tTo}` : tFrom,
      duration: durationMins,
      distance: (!isPlan && isRun) ? (Number(document.getElementById("distanceInput").value) || 0) : 0,
      pace: (!isPlan && isRun) ? document.getElementById("paceInput").value.trim() : "",
      matches: cleanedMatches,
      sets: cleanedSets,
      yogaStyle: (!isPlan && isYoga) ? yogaStyleVal : "",
      yogaFocus: (!isPlan && isYoga) ? (Array.isArray(state.formYogaFocus) ? state.formYogaFocus.slice() : []) : [],
      pilatesClassType: (!isPlan && isPilates) ? String(state.formPilatesClass || "").trim() : "",
      pilatesEquipments: (!isPlan && isPilates) ? (Array.isArray(state.formPilatesEquip) ? state.formPilatesEquip.slice() : []) : [],
      pilatesEquipmentCustom: (!isPlan && isPilates) ? document.getElementById("pilatesEquipCustom").value.trim() : "",
      pilatesFocus: (!isPlan && isPilates) ? (Array.isArray(state.formPilatesFocus) ? state.formPilatesFocus.slice() : []) : [],
      crossfitType: (!isPlan && isCrossfit) ? String(state.formCrossfitType || "") : "",
      wod: (!isPlan && isCrossfit) ? collectWod() : null,
      place: document.getElementById("placeInput").value.trim(),
      intensity: isPlan ? "" : prevIntensity,
      memo: document.getElementById("memoInput").value.trim(),
      createdAt
    };

    try {
      await saveWorkoutItem(item);
      if (dateVal) {
        state.selectedDate = dateVal;
        const [ny, nm] = dateVal.split("-").map(Number);
        state.calYear = ny;
        state.calMonth = nm - 1;
      }
      closeSheetModal(sheetBackdrop);
      state.syncError = "";
      render();
      showToast(isPlan ? "일정을 저장했어요" : "기록을 저장했어요");
    } catch (err) {
      state.syncError = "저장에 실패했어요. 잠시 후 다시 시도해 주세요.";
      render();
    }
  });

  window.addEventListener("storage", (e) => {
    if (e.key === STORAGE_KEY) {
      state.items = readStore();
      render();
    }
  });

  document.getElementById("exportBtn").addEventListener("click", exportBackup);
  document.getElementById("importBtn").addEventListener("click", () => {
    document.getElementById("importFile").click();
  });
  document.getElementById("importFile").addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) importWorkoutFile(file);
    e.target.value = "";
  });

  // 카카오 로그인 / 동기화 메뉴
  const kakaoLoginBtn = document.getElementById("kakaoLoginBtn");
  if (kakaoLoginBtn) kakaoLoginBtn.addEventListener("click", startKakaoLogin);
  const authChipEl = document.getElementById("authChip");
  if (authChipEl) authChipEl.addEventListener("click", toggleAuthMenu);
  const authSyncNowBtn = document.getElementById("authSyncNowBtn");
  if (authSyncNowBtn) {
    authSyncNowBtn.addEventListener("click", async () => {
      closeAuthMenu();
      await syncNow();
      showToast(cloud.error ? cloud.error : "클라우드와 맞춰 뒀어요", 2600);
    });
  }
  const authLogoutBtn = document.getElementById("authLogoutBtn");
  if (authLogoutBtn) authLogoutBtn.addEventListener("click", signOutCloud);
  document.addEventListener("pointerdown", (e) => {
    const menu = document.getElementById("authMenu");
    if (!menu || menu.hidden) return;
    const t = e.target;
    if (menu.contains(t) || (authChipEl && authChipEl.contains(t))) return;
    closeAuthMenu();
  }, true);

  // 앱을 다시 열거나 화면으로 돌아오면 클라우드에서 최신 기록을 받아 온다.
  let lastBackgroundSync = 0;
  function backgroundSync(force) {
    if (!cloudAvailable()) return;
    const nowMs = Date.now();
    if (!force && nowMs - lastBackgroundSync < 4000) return;
    lastBackgroundSync = nowMs;
    syncNow();
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") backgroundSync(false);
  });
  window.addEventListener("focus", () => backgroundSync(false));
  window.addEventListener("online", () => {
    if (!cloud.client) {
      // 오프라인으로 열렸으면 연결이 돌아온 지금 다시 준비한다.
      cloud.initPromise = null;
      initCloud().then(() => backgroundSync(true));
      return;
    }
    backgroundSync(true);
  });
  window.addEventListener("offline", () => {
    if (!cloud.session) return;
    cloud.error = "오프라인이라 클라우드에 연결되지 않아요";
    renderAuth();
  });

  /* ===============================================================
   * 월간 리포트 (v1.3.0)
   *  - 매월 초 첫 화면 팝업: 지난달 리포트가 도착했다고 알려 준다
   *  - 월간 리포트 페이지: 흰 A4 1장 리포트 + 기기에 저장(PNG)·카톡 공유
   * =============================================================== */
  const REPORT_DISMISS_PREFIX = "sports_log_report_dismissed_";
  const REPORT_CARD_W = 793.7;   // 210mm @96dpi
  const REPORT_CARD_H = 1122.5;  // 297mm @96dpi
  // 리포트 카드에서 쓰는 종목 색 (흰 종이 위에서 잘 구분되는 색으로 따로 고른 값)
  const REPORT_COLORS = {
    tennis: "#FF453A", badminton: "#0A84FF", running: "#30D158", fitness: "#FF9F0A",
    yoga: "#BF5AF2", pilates: "#FF7EB6", crossfit: "#FF6B3D", soccer: "#5E5CE6", other: "#8E8E93"
  };
  // 카카오 JavaScript 키가 있으면 카카오톡 카드로 공유하고, 없으면 기기 공유 시트(카카오톡 포함)로 넘긴다.
  const KAKAO_JS_KEY = "";
  const REPORT_SHARE_URL = "https://movingyun.github.io/sports-log/";

  const reportState = { month: "", zoom: "fit", modalShown: false, busy: false, blob: null, blobName: "" };
  let reportModalTimer = null;

  function reportPad(n) { return String(n).padStart(2, "0"); }
  function reportKeyOf(dateStr) { return String(dateStr || "").slice(0, 7); }
  function reportKeyToday() {
    const d = new Date();
    return `${d.getFullYear()}-${reportPad(d.getMonth() + 1)}`;
  }
  function reportKeyShift(key, delta) {
    const p = String(key || "").split("-").map(Number);
    const d = new Date(p[0], (p[1] || 1) - 1 + delta, 1);
    return `${d.getFullYear()}-${reportPad(d.getMonth() + 1)}`;
  }
  function reportKeyLabel(key) {
    const p = String(key || "").split("-").map(Number);
    return `${p[0]}년 ${p[1]}월`;
  }
  function reportKeyShort(key) {
    const p = String(key || "").split("-").map(Number);
    return `${p[1]}월`;
  }
  function reportDaysInMonth(key) {
    const p = String(key || "").split("-").map(Number);
    return new Date(p[0], p[1], 0).getDate();
  }
  function reportHm(mins) { return formatDuration(Math.round(Number(mins) || 0)); }
  function reportHours1(mins) { return (Math.round(Number(mins) || 0) / 60).toFixed(1).replace(/\.0$/, ""); }
  function reportPaceShort(sec) {
    const r = Math.round(Number(sec) || 0);
    return `${Math.floor(r / 60)}'${reportPad(r % 60)}"`;
  }
  function reportSportName(id) {
    const s = sportMap[id];
    return s ? s.name : "기타";
  }
  function reportPaceSecOf(w) {
    const p = parsePaceSeconds(w.pace);
    if (p > 0) return p;
    const d = Number(w.distance) || 0;
    const m = Number(w.duration) || 0;
    if (d > 0 && m > 0) return Math.round((m * 60) / d);
    return 0;
  }
  function reportUserName() {
    if (cloud.user) {
      const n = authDisplayName();
      if (n && n !== "내 기록") return `${n}님`;
    }
    return "회원님";
  }

  /* ---------------- 집계 ---------------- */
  function reportMonthStats(items, key) {
    const out = {
      key, list: [], count: 0, mins: 0, km: 0, paceSec: 0,
      sports: [], weeks: [0, 0, 0, 0, 0], wins: 0, losses: 0, draws: 0,
      record: null, streakDays: 0, streakStart: 0, streakEnd: 0, streakMins: 0
    };
    const map = {};
    let paceSecKm = 0;
    let paceKm = 0;

    (items || []).forEach((w) => {
      if (!w || w.status === "plan") return;
      if (reportKeyOf(w.date) !== key) return;
      out.list.push(w);

      const mins = Number(w.duration) || 0;
      out.mins += mins;

      let e = map[w.sport];
      if (!e) {
        e = map[w.sport] = {
          id: w.sport, name: reportSportName(w.sport),
          color: REPORT_COLORS[w.sport] || REPORT_COLORS.other,
          count: 0, mins: 0, km: 0, paceSecKm: 0, paceKm: 0,
          wins: 0, losses: 0, draws: 0
        };
      }
      e.count += 1;
      e.mins += mins;

      getItemMatches(w).forEach((m) => {
        const res = getMatchResult(m);
        if (res === "win") { e.wins += 1; out.wins += 1; }
        else if (res === "loss") { e.losses += 1; out.losses += 1; }
        else if (res === "draw") { e.draws += 1; out.draws += 1; }
      });

      if (w.sport === "running") {
        const d = Number(w.distance) || 0;
        e.km += d;
        out.km += d;
        const p = reportPaceSecOf(w);
        if (p > 0 && d > 0) {
          e.paceSecKm += p * d;
          e.paceKm += d;
          paceSecKm += p * d;
          paceKm += d;
        }
      }

      const day = Number(String(w.date).slice(8, 10)) || 1;
      out.weeks[Math.min(4, Math.floor((day - 1) / 7))] += mins;
    });

    out.count = out.list.length;
    out.paceSec = paceKm > 0 ? paceSecKm / paceKm : 0;
    out.sports = Object.keys(map)
      .map((k) => {
        const e = map[k];
        e.paceSec = e.paceKm > 0 ? e.paceSecKm / e.paceKm : 0;
        return e;
      })
      .filter((e) => e.count > 0)
      .sort((a, b) => b.count - a.count || b.mins - a.mins);

    // 구기 전적: 경기가 가장 많은 종목 하나
    let record = null;
    out.sports.forEach((s) => {
      const games = s.wins + s.losses + s.draws;
      if (!games) return;
      if (!record || games > record.wins + record.losses + record.draws) {
        record = { id: s.id, name: s.name, wins: s.wins, losses: s.losses, draws: s.draws, games };
      }
    });
    out.record = record;

    // 가장 길게 이어진 연속 운동일
    const days = Array.from(new Set(out.list.map((w) => Number(String(w.date).slice(8, 10)) || 0).filter(Boolean))).sort((a, b) => a - b);
    let run = 0;
    let prevDay = -9;
    let best = { len: 0, start: 0, end: 0 };
    let cur2 = { len: 0, start: 0, end: 0 };
    days.forEach((day) => {
      if (day === prevDay + 1) {
        cur2.len += 1;
        cur2.end = day;
      } else {
        cur2 = { len: 1, start: day, end: day };
      }
      if (cur2.len > best.len) best = { len: cur2.len, start: cur2.start, end: cur2.end };
      prevDay = day;
    });
    out.streakDays = best.len;
    out.streakStart = best.start;
    out.streakEnd = best.end;
    if (best.len > 1) {
      out.streakMins = out.list
        .filter((w) => {
          const day = Number(String(w.date).slice(8, 10)) || 0;
          return day >= best.start && day <= best.end;
        })
        .reduce((a, w) => a + (Number(w.duration) || 0), 0);
    } else if (best.len === 1) {
      out.streakMins = out.list
        .filter((w) => (Number(String(w.date).slice(8, 10)) || 0) === best.start)
        .reduce((a, w) => a + (Number(w.duration) || 0), 0);
    }
    return out;
  }

  /* ---------------- 코멘트 (규칙 기반 분석) ---------------- */
  const REPORT_SPORT_ADVICE = {
    fitness: "근력은 코트 위 움직임과 부상 예방에 좋은 바탕이 될 거예요.",
    running: "거리와 페이스를 함께 남겨 두면 다음 달 변화가 더 잘 보여요.",
    yoga: "유연성과 호흡이 같이 잡히면 다른 운동의 회복에도 도움이 돼요.",
    pilates: "코어와 자세를 다지는 운동이라 다른 종목과 같이 하면 효과가 좋아요.",
    crossfit: "강도가 높은 운동이라 다음 날 컨디션을 보며 양을 조절해 보세요.",
    tennis: "경기 기록이 쌓이면 승률 변화까지 같이 정리해 드릴게요.",
    badminton: "경기마다 점수를 남기면 승률 흐름을 같이 볼 수 있어요.",
    soccer: "경기 결과를 남겨 두면 다음 달 전적에 함께 들어가요.",
    other: "새로 적은 종목도 다음 달 비교에 함께 넣어 드릴게요."
  };

  function reportWinRate(rec) {
    if (!rec) return 0;
    return rec.games > 0 ? Math.round((rec.wins / rec.games) * 100) : 0;
  }

  function reportComments(cur, prev, key) {
    const monthShort = reportKeyShort(key);
    const prevShort = reportKeyShort(reportKeyShift(key, -1));
    const out = [];

    /* 1. 성장 포인트 */
    const grown = [];
    const runCur = cur.sports.find((s) => s.id === "running" && s.paceSec > 0);
    const runPrev = prev ? prev.sports.find((s) => s.id === "running" && s.paceSec > 0) : null;
    if (runCur && runPrev) {
      const diff = Math.round(runPrev.paceSec - runCur.paceSec);
      if (diff >= 3) {
        grown.push(`러닝 평균 페이스가 ${prevShort} <span class="k">${reportPaceShort(runPrev.paceSec)}</span>에서 <span class="k">${reportPaceShort(runCur.paceSec)}</span>로 ${diff}초 빨라졌`);
      }
    }
    if (cur.record && prev && prev.record && prev.record.id === cur.record.id) {
      const before = reportWinRate(prev.record);
      const after = reportWinRate(cur.record);
      if (after - before >= 5) {
        grown.push(`${cur.record.name} 승률이 <span class="k">${before}%</span>에서 <span class="k">${after}%</span>로 ${after - before}%p 올랐`);
      }
    }
    if (prev && cur.count > prev.count) {
      grown.push(`총 운동이 ${prevShort} <span class="k">${prev.count}회</span>에서 <span class="k">${cur.count}회</span>로 ${cur.count - prev.count}회 늘었`);
    }
    if (grown.length < 2 && prev && cur.mins > 0 && cur.mins > prev.mins + 59) {
      grown.push(`운동 시간이 <span class="k">${reportHm(cur.mins)}</span>으로 늘었`);
    }
    let growthHtml;
    if (grown.length >= 2) {
      growthHtml = `${grown[0]}고, ${grown[1]}어요.`;
    } else if (grown.length === 1) {
      growthHtml = `${grown[0]}어요.`;
    } else if (prev && prev.count > 0) {
      growthHtml = `${prevShort}과 비슷한 흐름으로 <span class="k">${cur.count}회</span>·<span class="k">${reportHm(cur.mins)}</span>을 이어 갔어요. 꾸준함 자체가 가장 큰 성장이에요.`;
    } else {
      growthHtml = `${monthShort}에 <span class="k">${cur.count}회</span>·<span class="k">${reportHm(cur.mins)}</span>을 기록했어요. 다음 달 비교를 위해 이 기록이 기준이 돼요.`;
    }
    out.push({ tone: "g", title: "성장 포인트", html: growthHtml });

    /* 2. 새로운 시작 */
    const fresh = prev
      ? cur.sports
        .filter((s) => s.count > 0 && !prev.sports.some((p) => p.id === s.id))
        .sort((a, b) => b.count - a.count || b.mins - a.mins)
      : [];
    let newHtml;
    if (fresh.length > 0) {
      const f = fresh[0];
      const others = fresh.length > 1 ? ` ${fresh.slice(1).map((s) => s.name).join("·")}도 함께 시작했어요.` : "";
      newHtml = `${monthShort}에 ${f.name} <span class="k">${f.count}회</span>를 새로 시작하셨어요.${others} ${REPORT_SPORT_ADVICE[f.id] || REPORT_SPORT_ADVICE.other}`;
    } else if (prev) {
      const riser = cur.sports
        .map((s) => {
          const p = prev.sports.find((x) => x.id === s.id);
          return { s, diff: s.count - (p ? p.count : 0) };
        })
        .filter((x) => x.diff >= 2)
        .sort((a, b) => b.diff - a.diff)[0];
      if (riser) {
        newHtml = `${riser.s.name}를 ${prevShort}보다 <span class="k">${riser.diff}회</span> 더 챙기셨어요. 이 흐름이면 다음 달엔 더 자연스럽게 자리 잡을 거예요.`;
      } else if (cur.sports.length >= 2) {
        newHtml = `${monthShort}엔 <span class="k">${cur.sports.length}종목</span>을 함께 했어요. 아직 안 해 본 종목을 하나 더해 보면 기록이 더 넓어져요.`;
      } else {
        newHtml = `${monthShort}엔 <span class="k">${cur.sports[0] ? cur.sports[0].name : "한 종목"}</span>에 집중했어요. 한 종목을 깊게 파는 달도 좋은 선택이에요.`;
      }
    } else {
      newHtml = `${monthShort}에 <span class="k">${cur.sports.length}종목</span>으로 시작했어요. 다음 달엔 아직 안 해 본 종목을 하나 골라 보면 좋겠어요.`;
    }
    out.push({ tone: "b", title: "새로운 시작", html: newHtml });

    /* 3. 무리 주의 */
    let riskHtml;
    const weekMax = Math.max.apply(null, cur.weeks.concat([0]));
    const weekIdx = cur.weeks.indexOf(weekMax);
    const otherWeeks = cur.weeks.filter((v, i) => i !== weekIdx && v > 0);
    const otherAvg = otherWeeks.length ? otherWeeks.reduce((a, b) => a + b, 0) / otherWeeks.length : 0;
    if (cur.streakDays >= 3) {
      riskHtml = `${monthShort} ${cur.streakStart}~${cur.streakEnd}일에 <span class="k">${cur.streakDays}일 연속(${reportHm(cur.streakMins)})</span> 운동이 몰렸어요. 고강도 운동 다음 날은 하루 쉬어 가는 걸 추천해요.`;
    } else if (weekMax >= 180 && otherAvg > 0 && weekMax >= otherAvg * 1.6) {
      riskHtml = `${weekIdx + 1}주차에 <span class="k">${reportHours1(weekMax)}시간</span>이 몰렸어요. 다른 주보다 확 늘어난 만큼 그다음 주는 가볍게 조절해 보세요.`;
    } else if (cur.count === 0) {
      riskHtml = "이 달은 기록이 비어 있어요. 다음 달엔 가벼운 운동이라도 한 번씩 남겨 보면 좋겠어요.";
    } else {
      riskHtml = "연속으로 몰린 날 없이 잘 나눠 하셨어요. 무리한 구간이 없었으니 이 페이스 그대로 이어 가면 좋겠어요.";
    }
    out.push({ tone: "r", title: "무리 주의", html: riskHtml });

    return out;
  }

  /* ---------------- 카드 그리기 ---------------- */
  const REPORT_ICON = {
    g: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/></svg>',
    b: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/><path d="M18.5 16.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2z"/></svg>',
    r: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.3 3.9L2.4 17.4A2 2 0 004.1 20.4h15.8a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z"/><path d="M12 9v4.2"/><path d="M12 16.6h.01"/></svg>'
  };

  function reportKpiTime(mins) {
    const m = Math.round(Number(mins) || 0);
    if (m <= 0) return `0<span class="rp-u">분</span>`;
    const h = Math.floor(m / 60);
    const mm = m % 60;
    if (h === 0) return `${mm}<span class="rp-u">분</span>`;
    if (mm === 0) return `${h}<span class="rp-u tight">시간</span>`;
    return `${h}<span class="rp-u tight">시간</span> ${mm}<span class="rp-u">분</span>`;
  }

  // 종목 줄은 최대 5줄까지만 그리고, 넘는 종목은 '그 외 N종목'으로 합친다. (A4 한 장에 맞추기)
  function reportRows(st) {
    const rows = st.sports.slice();
    if (rows.length <= 5) return rows;
    const top = rows.slice(0, 4);
    const rest = rows.slice(4);
    const merged = {
      id: "__rest__", merged: true, name: `그 외 ${rest.length}종목`, color: REPORT_COLORS.other,
      count: rest.reduce((a, s) => a + s.count, 0),
      mins: rest.reduce((a, s) => a + s.mins, 0),
      km: rest.reduce((a, s) => a + s.km, 0),
      wins: 0, losses: 0, draws: 0, paceSec: 0
    };
    top.push(merged);
    return top;
  }

  function reportRowChip(s, prev) {
    if (!prev) return null;
    if (!s.merged) {
      const p = prev ? prev.sports.find((x) => x.id === s.id) : null;
      if (s.id === "running" && s.paceSec > 0 && p && p.paceSec > 0) {
        const diff = Math.round(p.paceSec - s.paceSec);
        if (diff >= 3) return { cls: "g", text: `페이스 ${diff}초↑` };
        if (diff <= -3) return { cls: "o", text: `페이스 ${-diff}초↓` };
      }
      if (!p || !p.count) return { cls: "b", text: "신규 시작" };
      const d = s.count - p.count;
      if (d > 0) return { cls: "g", text: `+${d}회` };
      if (d < 0) return { cls: "o", text: `${d}회` };
      return null;
    }
    return null;
  }

  function reportCardHtml(d) {
    const st = d.cur;
    const prev = d.prev;
    const prevShort = d.prevKey ? reportKeyShort(d.prevKey) : "";
    const monthShort = reportKeyShort(d.key);
    const days = reportDaysInMonth(d.key);
    const range = `${d.key.replace(/-/g, ".")}.01 – ${d.key.slice(5, 7)}.${reportPad(days)}`;
    const weeksActive = st.weeks.filter((v) => v > 0).length || 1;
    const perWeek = st.mins / weeksActive;

    /* KPI 1 · 총 운동 */
    let countSub;
    if (!prev) countSub = "지난달 기록 없음";
    else {
      const diff = st.count - prev.count;
      countSub = diff > 0
        ? `전월 대비 <span class="rp-sub-up">+${diff}회</span>`
        : diff < 0
          ? `전월 대비 <span class="rp-sub-down">${diff}회</span>`
          : "전월과 동일";
    }

    /* KPI 3 · 러닝 */
    const kmText = Number(st.km || 0).toFixed(1);
    const paceText = st.paceSec > 0 ? `평균 페이스 ${reportPaceShort(st.paceSec)}/km` : "러닝 기록 없음";

    /* KPI 4 · 구기 전적 또는 최다 종목 */
    let kpi4Label = "최다 종목";
    let kpi4Val = "-";
    let kpi4Sub = "";
    if (st.record) {
      const rate = reportWinRate(st.record);
      kpi4Label = `${st.record.name} 전적`;
      kpi4Val = `${st.record.wins}<span class="rp-u tight">승</span> ${st.record.losses}<span class="rp-u">패</span>`;
      kpi4Sub = `승률 <span class="rp-sub-accent">${rate}%</span>`;
    } else if (st.sports.length) {
      const top = st.sports[0];
      const share = st.count > 0 ? Math.round((top.count / st.count) * 100) : 0;
      kpi4Label = "최다 종목";
      kpi4Val = `${top.count}<span class="rp-u">회</span>`;
      kpi4Sub = `${top.name} · 전체의 ${share}%`;
    } else {
      kpi4Sub = "기록 없음";
    }

    /* 종목별 기록 줄 */
    const rows = reportRows(st);
    const maxRowMins = Math.max.apply(null, rows.map((r) => r.mins).concat([1]));
    const rowsHtml = rows
      .map((s) => {
        const chip = reportRowChip(s, prev);
        const metaParts = [`${s.count}회`, reportHm(s.mins)];
        if (s.km > 0) metaParts.push(`${Number(s.km.toFixed(1))}km`);
        const pct = Math.max(4, Math.round((s.mins / maxRowMins) * 100));
        return `
        <div class="rp-sport">
          <div class="rp-sport-top">
            <span class="rp-dot" style="background:${s.color}"></span>
            <span class="rp-sname">${escapeHtml(s.name)}</span>
            ${chip ? `<span class="rp-chip ${chip.cls}">${escapeHtml(chip.text)}</span>` : ""}
            <span class="rp-smeta rp-num">${metaParts.map(escapeHtml).join(" · ")}</span>
          </div>
          <div class="rp-bar"><i style="width:${pct}%;background:${s.color}"></i></div>
        </div>`;
      })
      .join("");

    /* 주차별 막대 */
    const maxWeek = Math.max.apply(null, st.weeks.concat([1]));
    const barsHtml = st.weeks
      .map((mins, i) => {
        const h = mins > 0 ? Math.max(14, Math.round((mins / maxWeek) * 113)) : 4;
        const peak = mins > 0 && mins === maxWeek;
        return `
        <div class="rp-wk${peak ? " peak" : ""}${mins > 0 ? "" : " zero"}">
          <div class="rp-wv rp-num">${mins > 0 ? `${reportHours1(mins)}h` : "–"}</div>
          <div class="rp-col" style="height:${h}px"></div>
          <div class="rp-wl">${i + 1}주차</div>
        </div>`;
      })
      .join("");

    /* 종목 비중 (운동 시간 기준, 시간이 없으면 횟수 기준) */
    const shareRows = rows.slice(0, 6);
    const shareTotalMins = shareRows.reduce((a, s) => a + s.mins, 0);
    const shareTotalCount = shareRows.reduce((a, s) => a + s.count, 0);
    const shareTotal = shareTotalMins || shareTotalCount || 1;
    const shareVal = (s) => (shareTotalMins ? s.mins : s.count);
    const shareBarHtml = shareRows
      .map((s) => `<i style="width:${Math.max(3, (shareVal(s) / shareTotal) * 100)}%;background:${s.color}"></i>`)
      .join("");
    const legendHtml = shareRows
      .map((s) => `<span><i style="background:${s.color}"></i>${escapeHtml(s.name)}<b>${Math.round((shareVal(s) / shareTotal) * 100)}%</b></span>`)
      .join("");

    /* 코멘트 */
    const toneCls = { g: "rp-b-g", b: "rp-b-b", r: "rp-b-r" };
    const notesHtml = d.comments
      .map(
        (c) => `
      <div class="rp-cnote">
        <div class="rp-badge ${toneCls[c.tone]}">${REPORT_ICON[c.tone]}</div>
        <div class="rp-note-body">
          <div class="rp-note-title">${escapeHtml(c.title)}</div>
          <p class="rp-note-text">${c.html}</p>
        </div>
      </div>`
      )
      .join("");

    return `
  <div class="rp-card${rows.length >= 5 ? " is-dense" : ""}">
    <header class="rp-hdr">
      <div>
        <div class="rp-eyebrow">MONTHLY REPORT</div>
        <h1 class="rp-h1">${reportKeyLabel(d.key)} 운동 리포트</h1>
      </div>
      <div class="rp-who">
        <div class="rp-who-name">${escapeHtml(d.name)}</div>
        <div class="rp-range">${range}</div>
      </div>
    </header>

    <section class="rp-kpis">
      <div class="rp-kpi">
        <div class="rp-kpi-label">총 운동</div>
        <div class="rp-kpi-val rp-num">${st.count}<span class="rp-u">회</span></div>
        <div class="rp-kpi-sub">${countSub}</div>
      </div>
      <div class="rp-kpi">
        <div class="rp-kpi-label">누적 시간</div>
        <div class="rp-kpi-val rp-num">${reportKpiTime(st.mins)}</div>
        <div class="rp-kpi-sub">주 평균 ${reportHm(perWeek)}</div>
      </div>
      <div class="rp-kpi">
        <div class="rp-kpi-label">러닝 거리</div>
        <div class="rp-kpi-val rp-num">${kmText}<span class="rp-u">km</span></div>
        <div class="rp-kpi-sub">${paceText}</div>
      </div>
      <div class="rp-kpi">
        <div class="rp-kpi-label">${kpi4Label}</div>
        <div class="rp-kpi-val rp-num">${kpi4Val}</div>
        <div class="rp-kpi-sub">${kpi4Sub}</div>
      </div>
    </section>

    <section class="rp-mid">
      <div class="rp-mcard">
        <div class="rp-mcard-h">
          <h2>종목별 기록</h2>
          <div class="rp-hint">${prev ? `${prevShort} 대비` : "첫 달 기록"}</div>
        </div>
        <div class="rp-sports">${rowsHtml}</div>
        <div class="rp-total">
          <span>합계</span>
          <b class="rp-num">${st.count}회 <i>·</i> ${reportHm(st.mins)}</b>
        </div>
      </div>

      <div class="rp-mcard">
        <div class="rp-mcard-h">
          <h2>주차별 운동 시간</h2>
          <div class="rp-hint">1–5주차</div>
        </div>
        <div class="rp-chart">${barsHtml}</div>
        <div class="rp-share">
          <div class="rp-share-t">종목 비중</div>
          <div class="rp-sharebar">${shareBarHtml}</div>
          <div class="rp-legend">${legendHtml}</div>
        </div>
      </div>
    </section>

    <section class="rp-comments">
      <div class="rp-sech">
        <h2>동클의 ${monthShort} 코멘트</h2>
        <div class="rp-hint">${st.count}건 기록 기준</div>
      </div>
      <div class="rp-notelist">${notesHtml}</div>
    </section>

    <footer class="rp-footer">
      <div class="rp-rule"></div>
      <div class="rp-foot">
        <div class="rp-brand">운동 기록장 <span>· 매달 말 동클이 정리해 드리는 월간 리포트</span></div>
        <div class="rp-num">${d.key.replace("-", ".")}</div>
      </div>
    </footer>
  </div>`;
  }

  /* ---------------- 데이터 묶음 ---------------- */
  function reportBuild(key) {
    const items = loadAllItems();
    const cur = reportMonthStats(items, key);
    const prevKey = reportKeyShift(key, -1);
    const prevStats = reportMonthStats(items, prevKey);
    const prev = prevStats.count > 0 ? prevStats : null;
    return {
      key,
      prevKey: prev ? prevKey : "",
      cur,
      prev,
      name: reportUserName(),
      comments: reportComments(cur, prev, key)
    };
  }

  function reportMonths() {
    const set = {};
    loadAllItems().forEach((w) => {
      if (w.status === "plan" || !w.date) return;
      const key = reportKeyOf(w.date);
      if (/^\d{4}-\d{2}$/.test(key)) set[key] = 1;
    });
    return Object.keys(set).sort().reverse();
  }

  /* ---------------- 페이지 열기·닫기 ---------------- */
  function reportApplyScale() {
    const scroll = document.getElementById("reportScroll");
    const scaler = document.getElementById("reportScaler");
    const frame = document.getElementById("reportFrame");
    if (!scroll || !scaler || !frame) return;
    const avail = Math.max(200, scroll.clientWidth - 24);
    const fit = Math.min(1, avail / REPORT_CARD_W);
    const scale = reportState.zoom === "zoom" ? Math.min(1.6, fit * 2) : fit;
    scaler.style.transform = `scale(${scale})`;
    frame.style.width = `${Math.round(REPORT_CARD_W * scale)}px`;
    frame.style.height = `${Math.round(REPORT_CARD_H * scale)}px`;
    scroll.classList.toggle("is-zoomed", reportState.zoom === "zoom");
  }

  // 내용이 A4 한 장을 넘칠 때만 여백을 한 단계 더 조여 잘리지 않게 한다.
  function reportFitCard(card) {
    if (!card) return;
    card.classList.remove("is-tight");
    if (card.scrollHeight > card.clientHeight + 1) card.classList.add("is-tight");
    if (card.scrollHeight > card.clientHeight + 1) card.classList.add("is-tighter");
  }

  function renderReportPage() {
    const page = document.getElementById("reportPage");
    if (!page || page.hidden) return;
    const key = reportState.month;
    const d = reportBuild(key);
    const host = document.getElementById("reportCardHost");
    if (host) {
      host.innerHTML = reportCardHtml(d);
      reportFitCard(host.querySelector(".rp-card"));
      requestAnimationFrame(() => reportFitCard(host.querySelector(".rp-card")));
    }
    const label = document.getElementById("reportMonthLabel");
    if (label) label.textContent = reportKeyLabel(key);
    const scroll = document.getElementById("reportScroll");
    if (scroll) { scroll.scrollTop = 0; scroll.scrollLeft = 0; }
    reportApplyScale();
    const tip = document.getElementById("reportTip");
    if (tip) tip.textContent = reportState.zoom === "zoom" ? "카드를 탭하면 원래 크기로 돌아가요" : "카드를 탭하면 크게 볼 수 있어요";
    reportRenderMonthMenu();
  }

  function reportToggleZoom() {
    reportState.zoom = reportState.zoom === "zoom" ? "fit" : "zoom";
    const scroll = document.getElementById("reportScroll");
    const keepTop = scroll ? scroll.scrollTop : 0;
    reportApplyScale();
    if (scroll) scroll.scrollTop = keepTop;
    const tip = document.getElementById("reportTip");
    if (tip) tip.textContent = reportState.zoom === "zoom" ? "카드를 탭하면 원래 크기로 돌아가요" : "카드를 탭하면 크게 볼 수 있어요";
  }

  function reportRenderMonthMenu() {
    const list = document.getElementById("reportMonthList");
    if (!list) return;
    const months = reportMonths();
    list.innerHTML = months
      .map(
        (key) =>
          `<button class="rp-menu-item${key === reportState.month ? " on" : ""}" type="button" data-report-month="${key}">
            ${reportKeyLabel(key)}
            ${key === reportState.month ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5l5 5L20 6.5"/></svg>' : ""}
          </button>`
      )
      .join("");
    list.querySelectorAll("[data-report-month]").forEach((btn) => {
      btn.addEventListener("click", () => {
        reportState.month = btn.dataset.reportMonth;
        reportState.zoom = "fit";
        closeReportMonthMenu();
        renderReportPage();
      });
    });
  }

  function openReportMonthMenu() {
    const menu = document.getElementById("reportMonthMenu");
    const btn = document.getElementById("reportMonthBtn");
    if (!menu || !btn) return;
    const open = menu.hidden;
    menu.hidden = !open;
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) reportRenderMonthMenu();
  }

  function closeReportMonthMenu() {
    const menu = document.getElementById("reportMonthMenu");
    const btn = document.getElementById("reportMonthBtn");
    if (menu) menu.hidden = true;
    if (btn) btn.setAttribute("aria-expanded", "false");
  }

  function releaseScrollLockIfIdle() {
    const modal = document.getElementById("reportModal");
    const page = document.getElementById("reportPage");
    const modalOpen = modal && !modal.hidden;
    const pageOpen = page && !page.hidden;
    if (!modalOpen && !pageOpen && !anySheetOpen()) unlockPageScroll();
  }

  function openReportPage(key) {
    const months = reportMonths();
    if (!months.length) {
      showToast("아직 월간 리포트로 만들 기록이 없어요", 3000);
      return;
    }
    const target = key && months.indexOf(key) >= 0 ? key : months[0];
    reportState.month = target;
    reportState.zoom = "fit";
    const page = document.getElementById("reportPage");
    if (!page) return;
    page.hidden = false;
    closeReportMonthMenu();
    lockPageScroll();
    renderReportPage();
    const scroll = document.getElementById("reportScroll");
    if (scroll) scroll.scrollTop = 0;
  }

  function closeReportPage() {
    const page = document.getElementById("reportPage");
    if (!page) return;
    page.hidden = true;
    closeReportMonthMenu();
    reportHideSaveSheet();
    releaseScrollLockIfIdle();
  }

  /* ---------------- 매월 초 도착 팝업 ---------------- */
  function reportIsDismissed(key) {
    try { return localStorage.getItem(REPORT_DISMISS_PREFIX + key) === "1"; } catch (e) { return false; }
  }
  function reportDismiss(key) {
    try { localStorage.setItem(REPORT_DISMISS_PREFIX + key, "1"); } catch (e) {}
  }

  function fillReportModal(key, st) {
    const badge = document.getElementById("rpModalBadge");
    if (badge) badge.textContent = `${reportKeyLabel(key)} 리포트`;
    const mCount = document.getElementById("rpModalCount");
    if (mCount) mCount.innerHTML = `${st.count}<u>회</u>`;
    const mTime = document.getElementById("rpModalTime");
    if (mTime) mTime.innerHTML = reportHm(st.mins);
    const mDist = document.getElementById("rpModalDist");
    if (mDist) mDist.innerHTML = `${Number(st.km || 0).toFixed(1)}<u>km</u>`;
    const btn = document.getElementById("rpModalOpen");
    if (btn) btn.dataset.month = key;
    const never = document.getElementById("rpModalNever");
    if (never) never.dataset.month = key;
  }

  function maybeShowReportModal() {
    if (reportState.modalShown) return;
    const page = document.getElementById("reportPage");
    const modal = document.getElementById("reportModal");
    if (!modal || !page) return;
    if (!page.hidden || !modal.hidden) return;
    if (document.body.classList.contains("sheet-open")) return;
    const items = loadAllItems();
    if (!items.length) return;
    const prevKey = reportKeyShift(reportKeyToday(), -1);
    const st = reportMonthStats(items, prevKey);
    if (!st.count) return;
    if (reportIsDismissed(prevKey)) return;
    reportState.modalShown = true;
    fillReportModal(prevKey, st);
    modal.hidden = false;
    lockPageScroll();
  }

  function scheduleReportModalCheck(delay) {
    if (reportState.modalShown) return;
    if (reportModalTimer) clearTimeout(reportModalTimer);
    reportModalTimer = setTimeout(() => {
      reportModalTimer = null;
      maybeShowReportModal();
    }, typeof delay === "number" ? delay : 800);
  }

  function closeReportModal() {
    const modal = document.getElementById("reportModal");
    if (modal) modal.hidden = true;
    releaseScrollLockIfIdle();
  }

  /* ---------------- PNG 저장 ---------------- */
  function reportIsIOS() {
    const ua = navigator.userAgent || "";
    return /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }

  function reportLoadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = () => resolve(true);
      s.onerror = () => reject(new Error("script"));
      document.head.appendChild(s);
    });
  }

  async function reportFontsReady() {
    if (!document.fonts || !document.fonts.load) return;
    const sample = "운동 리포트 2026년 12월 동클의 코멘트 성장 포인트 새로운 시작 무리 주의";
    const weights = [400, 500, 600, 700, 800];
    try {
      await Promise.all(weights.map((w) => document.fonts.load(`${w} 20px "Pretendard Variable"`, sample)));
    } catch (e) {}
    try { await document.fonts.ready; } catch (e) {}
  }

  async function reportBuildCanvas() {
    if (!window.html2canvas) await reportLoadScript("./vendor/html2canvas.min.js");
    if (!window.html2canvas) throw new Error("html2canvas");
    const d = reportBuild(reportState.month);
    const host = document.createElement("div");
    host.setAttribute("aria-hidden", "true");
    host.style.cssText = `position:fixed;left:-12000px;top:0;width:${REPORT_CARD_W}px;background:#ffffff;z-index:-1;`;
    host.innerHTML = reportCardHtml(d);
    document.body.appendChild(host);
    try {
      await reportFontsReady();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const node = host.firstElementChild;
      reportFitCard(node);
      await new Promise((r) => requestAnimationFrame(r));
      reportFitCard(node);
      const canvas = await window.html2canvas(node, {
        scale: 2,
        backgroundColor: "#ffffff",
        logging: false,
        useCORS: true,
        width: REPORT_CARD_W,
        height: REPORT_CARD_H,
        windowWidth: 900,
        windowHeight: 1400
      });
      return { canvas, data: d };
    } finally {
      host.remove();
    }
  }

  async function saveReportImage() {
    if (reportState.busy) return;
    reportState.busy = true;
    const btn = document.getElementById("reportSaveBtn");
    if (btn) { btn.disabled = true; btn.classList.add("is-busy"); }
    try {
      const { canvas, data } = await reportBuildCanvas();
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob || !blob.size) throw new Error("empty");
      const name = `운동리포트_${data.key}.png`;
      reportState.blob = blob;
      reportState.blobName = name;
      if (reportIsIOS()) {
        reportShowSaveSheet(blob, name);
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = name;
        a.rel = "noopener";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 20000);
        showToast(`${name} 저장했어요`, 3400);
      }
    } catch (err) {
      showToast("이미지를 만들지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요", 4000);
    } finally {
      reportState.busy = false;
      if (btn) { btn.disabled = false; btn.classList.remove("is-busy"); }
    }
  }

  // 아이폰(사파리·홈 화면 앱)은 파일 내려받기가 막혀 있어, 이미지를 띄우고 길게 눌러 저장하게 안내한다.
  function reportShowSaveSheet(blob, name) {
    const wrap = document.getElementById("rpSaveSheet");
    const img = document.getElementById("rpSaveImg");
    if (!wrap || !img) return;
    if (reportState.blobUrl) URL.revokeObjectURL(reportState.blobUrl);
    reportState.blobUrl = URL.createObjectURL(blob);
    img.src = reportState.blobUrl;
    const nameEl = document.getElementById("rpSaveName");
    if (nameEl) nameEl.textContent = name;
    wrap.hidden = false;
  }

  function reportHideSaveSheet() {
    const wrap = document.getElementById("rpSaveSheet");
    if (!wrap) return;
    wrap.hidden = true;
    const img = document.getElementById("rpSaveImg");
    if (img) img.removeAttribute("src");
    if (reportState.blobUrl) {
      setTimeout(() => {
        try { URL.revokeObjectURL(reportState.blobUrl); } catch (e) {}
      }, 1000);
      reportState.blobUrl = "";
    }
  }

  async function reportShareImage() {
    if (!reportState.blob) return;
    const file = new File([reportState.blob], reportState.blobName || "운동리포트.png", { type: "image/png" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: "운동 리포트" });
        return;
      } catch (e) {
        if (e && e.name === "AbortError") return;
      }
    }
    showToast("이미지를 길게 눌러 '사진에 저장'을 눌러 주세요", 3600);
  }

  /* ---------------- 카톡으로 공유 ---------------- */
  async function reportShareKakao() {
    const d = reportBuild(reportState.month);
    const st = d.cur;
    const title = `${reportKeyLabel(d.key)} 운동 리포트`;
    const desc = `${st.count}회 · ${reportHm(st.mins)} · ${Number(st.km || 0).toFixed(1)}km`;

    if (KAKAO_JS_KEY) {
      try {
        if (!window.Kakao) await reportLoadScript("https://t1.kakaocdn.net/kakao_js_sdk/2.7.2/kakao.min.js");
        if (window.Kakao) {
          if (!window.Kakao.isInitialized()) window.Kakao.init(KAKAO_JS_KEY);
          window.Kakao.Share.sendDefault({
            objectType: "feed",
            content: {
              title,
              description: desc,
              imageUrl: `${REPORT_SHARE_URL}icon-v2-512.png`,
              link: { mobileWebUrl: REPORT_SHARE_URL, webUrl: REPORT_SHARE_URL }
            },
            buttons: [{ title: "리포트 보기", link: { mobileWebUrl: REPORT_SHARE_URL, webUrl: REPORT_SHARE_URL } }]
          });
          return;
        }
      } catch (e) {}
    }

    const text = `${title}\n${desc}`;
    if (navigator.share) {
      try {
        await navigator.share({ title, text, url: REPORT_SHARE_URL });
        return;
      } catch (e) {
        if (e && e.name === "AbortError") return;
      }
    }
    let copied = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(`${text}\n${REPORT_SHARE_URL}`);
        copied = true;
      }
    } catch (e) {}
    if (!copied) copied = reportCopyText(`${text}\n${REPORT_SHARE_URL}`);
    if (copied) showToast("공유 문구를 복사했어요. 카카오톡에 붙여 넣어 주세요", 4000);
    else showToast("공유를 시작하지 못했어요. 화면을 캡처해 보내 주세요", 3400);
  }

  // 클립보드 API 를 못 쓰는 브라우저(구형 사파리·데스크톱)에서도 복사되게 한다.
  function reportCopyText(text) {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;";
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch (e) {
      return false;
    }
  }

  /* ---------------- 연결 ---------------- */
  function bindReportUI() {
    const openBtn = document.getElementById("reportBtn");
    if (openBtn) openBtn.addEventListener("click", () => openReportPage(reportMonths()[0]));

    const backBtn = document.getElementById("reportBackBtn");
    if (backBtn) backBtn.addEventListener("click", closeReportPage);

    const monthBtn = document.getElementById("reportMonthBtn");
    if (monthBtn) monthBtn.addEventListener("click", (e) => { e.stopPropagation(); openReportMonthMenu(); });

    const frame = document.getElementById("reportFrame");
    if (frame) {
      frame.addEventListener("click", (e) => {
        if (e.target.closest("a,button")) return;
        reportToggleZoom();
      });
    }

    const saveBtn = document.getElementById("reportSaveBtn");
    if (saveBtn) saveBtn.addEventListener("click", saveReportImage);
    const kakaoBtn = document.getElementById("reportKakaoBtn");
    if (kakaoBtn) kakaoBtn.addEventListener("click", reportShareKakao);

    const closeSave = document.getElementById("rpSaveSheetClose");
    if (closeSave) closeSave.addEventListener("click", reportHideSaveSheet);
    const shareImg = document.getElementById("rpSaveSheetShare");
    if (shareImg) shareImg.addEventListener("click", reportShareImage);

    const modalOpen = document.getElementById("rpModalOpen");
    if (modalOpen) {
      modalOpen.addEventListener("click", () => {
        const key = modalOpen.dataset.month || reportKeyShift(reportKeyToday(), -1);
        closeReportModal();
        openReportPage(key);
      });
    }
    const modalNever = document.getElementById("rpModalNever");
    if (modalNever) {
      modalNever.addEventListener("click", () => {
        const key = modalNever.dataset.month || reportKeyShift(reportKeyToday(), -1);
        reportDismiss(key);
        closeReportModal();
        showToast("이 달 리포트는 다시 띄우지 않을게요", 3000);
      });
    }
    const modalLater = document.getElementById("rpModalLater");
    if (modalLater) modalLater.addEventListener("click", closeReportModal);

    // 바깥을 눌러도 '나중에'와 같게 닫는다. (다음에 앱을 열면 다시 한 번 알려 준다)
    const scrim = document.getElementById("rpModalScrim");
    if (scrim) scrim.addEventListener("click", closeReportModal);

    document.addEventListener("click", (e) => {
      const menu = document.getElementById("reportMonthMenu");
      if (!menu || menu.hidden) return;
      if (e.target.closest("#reportMonthMenu") || e.target.closest("#reportMonthBtn")) return;
      closeReportMonthMenu();
    });

    window.addEventListener("resize", () => {
      const page = document.getElementById("reportPage");
      if (page && !page.hidden) reportApplyScale();
    });
  }

  bindCalendarSwipe();
  bindSwipeList(document.getElementById("dayItems"));
  bindSwipeList(document.getElementById("logList"));
  bindAllSheetPulls();
  checkStorage();
  loadWorkouts();
  render();

  // 첫 화면을 그렸으니 로딩 뼈대를 걷는다. (index.html 의 인라인 스크립트가 안전장치도 맡는다)
  if (typeof window.__hideBootSkeleton === "function") window.__hideBootSkeleton();

  // 카카오 로그인에서 돌아온 주소에 오류가 남아 있으면 그 이유를 알려 준다.
  const authError = readAuthError();
  if (authError) {
    showToast(authErrorMessage(authError), 9000);
    try {
      history.replaceState(null, "", location.pathname);
    } catch (e) {}
  }
  initCloud();
  bindReportUI();
  scheduleReportModalCheck(900);
})();

/* 홈 화면에 추가 안내: 인앱 브라우저 / iOS / Android 중 지금 기기에 맞는 방법 하나만 띄운다 */
(function () {
  const DISMISS_KEY = "sportsLog.installBanner.dismissed.v1";
  const banner = document.getElementById("installBanner");
  if (!banner) return;

  const titleEl = document.getElementById("installBannerTitle");
  const descEl = document.getElementById("installBannerDesc");
  const ctaEl = document.getElementById("installBannerCta");
  const closeEl = document.getElementById("installBannerClose");

  const ua = navigator.userAgent || "";
  const isIOS =
    /iPhone|iPad|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isMobile = isIOS || isAndroid || /Mobile|Windows Phone|BlackBerry|Opera Mini/i.test(ua);
  // 카카오톡·인스타그램·페이스북·라인·네이버 등 앱 안에서 열린 브라우저
  const inApp = /KAKAOTALK|Instagram|FBAN|FBAV|FB_IAB|Line\/|NAVER|Snapchat|Twitter/i.test(ua);
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;

  let deferredPrompt = null;
  let mode = null;

  // iOS 표준 공유 아이콘(네모 안에서 위로 나가는 화살표)
  const SHARE_ICON =
    '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#22C55E" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;display:inline-block"><path d="M12 15V3"/><path d="M8 7l4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>';

  function dismissed() {
    try { return localStorage.getItem(DISMISS_KEY) === "1"; } catch (e) { return false; }
  }
  function dismiss() {
    try { localStorage.setItem(DISMISS_KEY, "1"); } catch (e) {}
    banner.hidden = true;
  }

  function paint() {
    if (mode === "inapp-ios") {
      titleEl.textContent = "브라우저에서 열어 주세요";
      descEl.innerHTML =
        "오른쪽 아래 " + SHARE_ICON + " → <span class=\"hl\">Safari로 열기</span>를 눌러야 홈 화면에 추가할 수 있어요.";
      ctaEl.hidden = true;
    } else if (mode === "inapp-android") {
      titleEl.textContent = "브라우저에서 열어 주세요";
      descEl.innerHTML =
        '오른쪽 메뉴(⋮) → <span class="hl">다른 브라우저(Chrome)로 열기</span>를 눌러야 홈 화면에 추가할 수 있어요.';
      ctaEl.hidden = true;
    } else if (mode === "ios") {
      titleEl.textContent = "홈 화면에 앱으로 추가하기";
      descEl.innerHTML =
        '<span class="hl">공유 ' + SHARE_ICON + '</span> (안 보이면 주소창 옆 ≡) → <span class="hl">홈 화면에 추가</span>';
      ctaEl.hidden = true;
    } else if (mode === "android") {
      titleEl.textContent = "홈 화면에 앱으로 추가하기";
      if (deferredPrompt) {
        descEl.innerHTML = "아래 버튼을 누르면 바로 앱처럼 설치돼요.";
        ctaEl.hidden = false;
      } else {
        descEl.innerHTML = "브라우저 메뉴(⋮) → 홈 화면에 추가(앱 설치)";
        ctaEl.hidden = true;
      }
    }
  }

  function reveal() {
    if (dismissed()) return;
    paint();
    banner.hidden = false;
  }

  if (standalone || !isMobile || dismissed()) return;

  if (inApp) mode = isIOS ? "inapp-ios" : "inapp-android";
  else if (isIOS) mode = "ios";
  else if (isAndroid) mode = "android";
  else return;

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e;
    if (mode === "android" && !dismissed()) reveal();
  });

  window.addEventListener("appinstalled", () => {
    banner.hidden = true;
    try { localStorage.setItem(DISMISS_KEY, "1"); } catch (e) {}
  });

  ctaEl.addEventListener("click", async () => {
    if (!deferredPrompt) return;
    const prompt = deferredPrompt;
    deferredPrompt = null;
    try {
      prompt.prompt();
      await prompt.userChoice;
    } catch (e) {}
    dismiss();
  });

  closeEl.addEventListener("click", dismiss);

  if (mode === "android") {
    // Chrome은 로드 직후 beforeinstallprompt를 보낸다. 잠깐 기다렸다가 없으면 메뉴 안내로 보여 준다.
    let waitTimer = setTimeout(reveal, 1200);
    window.addEventListener("beforeinstallprompt", () => clearTimeout(waitTimer), { once: true });
  } else {
    reveal();
  }
})();

// 홈 화면 앱(PWA): 온라인이면 항상 최신 화면을, 오프라인이면 캐시된 화면을 연다.
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    // updateViaCache: "none" — sw.js 자체를 HTTP 캐시에서 재사용하지 않고 항상 새로 받는다.
    navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }).catch(() => {});
  });
}
