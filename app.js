/**
 * app.js — Controle de Login, Limite Diário (3/dia), Fluxo de Criação,
 * Monetização por Anúncios (30s / 5s) e Plano Pro via Pix Direto.
 */

// ============================================================================
// CONFIGURAÇÃO DE PAGAMENTO PIX DIRETO E CÓDIGOS DE ATIVAÇÃO PRO
// ============================================================================
const LINK_PAGAMENTO_PIX_NA_HORA = "COLE_SEU_LINK_PIX_DIRETO_AQUI";

const CODIGOS_ATIVACAO_PRO = [
  "STUDIO-PRO-2026",
  "PIX-LIBERADO-PRO",
  "VITALICIO-916-PRO"
];

// ============================================================================
// CONSTANTES E ESTADO
// ============================================================================
const STORAGE_KEYS = {
  USER: "studio_render_user_v1",
  QUOTA: "studio_render_quota_v1",
  PRO: "studio_render_pro_v1"
};

const MAX_DAILY_VIDEOS = 3;
const TOTAL_DURATION_MS = 30000;
const SCENE_DURATION_MS = 6000;

const AppState = {
  user: null,
  isPro: false,
  quota: { date: "", used: 0 },
  currentScript: null,
  isRendering: false,
  abortController: null,
  recordedBlob: null,
  recordedFilename: "video-1080x1920.webm",
  adTimerId: null,
  quotaTimerId: null
};

const DOM = {
  loginScreen: document.getElementById("login-screen"),
  loginForm: document.getElementById("login-form"),
  loginEmail: document.getElementById("login-email"),
  loginPassword: document.getElementById("login-password"),
  loginError: document.getElementById("login-error"),

  workspace: document.getElementById("studio-workspace"),
  userEmailDisplay: document.getElementById("user-email-display"),
  logoutBtn: document.getElementById("logout-btn"),
  quotaIndicator: document.getElementById("quota-indicator"),
  quotaResetTimer: document.getElementById("quota-reset-timer"),
  proBadge: document.getElementById("pro-badge"),
  upgradeBtn: document.getElementById("upgrade-btn"),

  topicInput: document.getElementById("topic-input"),
  visualModeSelect: document.getElementById("visual-mode-select"),
  executeBtn: document.getElementById("execute-btn"),
  cancelBtn: document.getElementById("cancel-btn"),
  reRenderBtn: document.getElementById("re-render-btn"),

  statusBadge: document.getElementById("status-badge"),
  renderProgressBar: document.getElementById("render-progress-bar"),
  renderProgressText: document.getElementById("render-progress-text"),
  currentSceneLabel: document.getElementById("current-scene-label"),
  scriptContainer: document.getElementById("script-container"),

  previewCanvas: document.getElementById("preview-canvas"),
  downloadBtn: document.getElementById("download-btn"),
  downloadInfo: document.getElementById("download-info"),

  adModal: document.getElementById("ad-modal"),
  adStepLabel: document.getElementById("ad-step-label"),
  adCountdownText: document.getElementById("ad-countdown-text"),
  adProgressBar: document.getElementById("ad-progress-bar"),
  adFinalDownloadBtn: document.getElementById("ad-final-download-btn"),
  adCloseBtn: document.getElementById("ad-close-btn"),

  proModal: document.getElementById("pro-modal"),
  proCloseBtn: document.getElementById("pro-close-btn"),
  pixPayBtn: document.getElementById("pix-pay-btn"),
  activationCodeInput: document.getElementById("activation-code-input"),
  activateCodeBtn: document.getElementById("activate-code-btn"),
  activationFeedback: document.getElementById("activation-feedback")
};

// ============================================================================
// UTILITÁRIOS
// ============================================================================
function show(el) {
  if (el) el.classList.remove("hidden");
}

function hide(el) {
  if (el) el.classList.add("hidden");
}

function setStatus(text, type = "neutral") {
  if (!DOM.statusBadge) return;
  DOM.statusBadge.textContent = text;
  DOM.statusBadge.dataset.status = type;
}

function getLocalDateKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getTimeUntilMidnight() {
  const now = new Date();
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  const diff = Math.max(0, midnight.getTime() - now.getTime());

  const h = String(Math.floor(diff / 3600000)).padStart(2, "0");
  const m = String(Math.floor((diff % 3600000) / 60000)).padStart(2, "0");
  const s = String(Math.floor((diff % 60000) / 1000)).padStart(2, "0");
  return `${h}:${m}:${s}`;
}

// ============================================================================
// LOGIN OBRIGATÓRIO (LOCALSTORAGE + PRONTO PARA FIREBASE AUTH)
// ============================================================================
function initAuth() {
  // Limpa parâmetros de URL caso tenha ocorrido recarregamento anterior
  if (window.location.search) {
    window.history.replaceState({}, document.title, window.location.pathname);
  }

  const raw = localStorage.getItem(STORAGE_KEYS.USER);
  if (raw) {
    try {
      const user = JSON.parse(raw);
      if (user && user.email) {
        AppState.user = user;
        enterStudio();
        return;
      }
    } catch (_) {
      localStorage.removeItem(STORAGE_KEYS.USER);
    }
  }
  show(DOM.loginScreen);
  hide(DOM.workspace);
}

function enterStudio() {
  hide(DOM.loginScreen);
  show(DOM.workspace);
  DOM.userEmailDisplay.textContent = AppState.user.email;

  loadProStatus();
  loadDailyQuota();
  startQuotaWatcher();
}

function handleLoginSubmit(event) {
  event.preventDefault();
  hide(DOM.loginError);

  const email = (DOM.loginEmail.value || "").trim().toLowerCase();
  const password = DOM.loginPassword.value || "";

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    DOM.loginError.textContent = "Informe um endereço de e-mail válido.";
    show(DOM.loginError);
    return;
  }

  if (password.length < 6) {
    DOM.loginError.textContent = "A senha deve conter no mínimo 6 caracteres.";
    show(DOM.loginError);
    return;
  }

  // Estrutura pronta para Firebase Auth:
  // const cred = await firebase.auth().signInWithEmailAndPassword(email, password);
  AppState.user = {
    email,
    loggedAt: new Date().toISOString()
  };

  localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(AppState.user));
  enterStudio();
}

function handleLogout() {
  if (AppState.isRendering) cancelRender();
  localStorage.removeItem(STORAGE_KEYS.USER);
  AppState.user = null;
  DOM.loginPassword.value = "";
  show(DOM.loginScreen);
  hide(DOM.workspace);
}

// ============================================================================
// COTA DIÁRIA DE 3 VÍDEOS (RESET AUTOMÁTICO À MEIA-NOITE)
// ============================================================================
function loadDailyQuota() {
  const today = getLocalDateKey();
  let data = { date: today, used: 0 };

  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.QUOTA) || "null");
    if (saved && saved.date === today && typeof saved.used === "number") {
      data = saved;
    }
  } catch (_) {}

  AppState.quota = data;
  localStorage.setItem(STORAGE_KEYS.QUOTA, JSON.stringify(AppState.quota));
  updateQuotaUI();
}

function getRemainingQuota() {
  if (AppState.isPro) return Infinity;
  const today = getLocalDateKey();
  if (AppState.quota.date !== today) {
    AppState.quota = { date: today, used: 0 };
    localStorage.setItem(STORAGE_KEYS.QUOTA, JSON.stringify(AppState.quota));
  }
  return Math.max(0, MAX_DAILY_VIDEOS - AppState.quota.used);
}

function consumeQuota() {
  if (AppState.isPro) return;
  const today = getLocalDateKey();
  if (AppState.quota.date !== today) {
    AppState.quota = { date: today, used: 0 };
  }
  AppState.quota.used = Math.min(MAX_DAILY_VIDEOS, AppState.quota.used + 1);
  localStorage.setItem(STORAGE_KEYS.QUOTA, JSON.stringify(AppState.quota));
  updateQuotaUI();
}

function updateQuotaUI() {
  if (AppState.isPro) {
    DOM.quotaIndicator.textContent = "Cota diária: Ilimitada (Pro)";
    hide(DOM.quotaResetTimer);
    if (!AppState.isRendering) DOM.executeBtn.disabled = false;
    return;
  }

  const remaining = getRemainingQuota();
  DOM.quotaIndicator.textContent = `Cota diária: ${remaining}/${MAX_DAILY_VIDEOS} restantes`;

  if (remaining <= 0) {
    DOM.executeBtn.disabled = true;
    DOM.reRenderBtn.disabled = true;
    DOM.quotaResetTimer.textContent = `Renova em ${getTimeUntilMidnight()}`;
    show(DOM.quotaResetTimer);
    if (!AppState.isRendering) {
      setStatus("Limite diário atingido", "warning");
    }
  } else {
    hide(DOM.quotaResetTimer);
    if (!AppState.isRendering) {
      DOM.executeBtn.disabled = false;
      DOM.reRenderBtn.disabled = false;
    }
  }
}

function startQuotaWatcher() {
  if (AppState.quotaTimerId) clearInterval(AppState.quotaTimerId);
  AppState.quotaTimerId = setInterval(() => {
    const today = getLocalDateKey();
    if (AppState.quota.date !== today) {
      loadDailyQuota();
      if (!AppState.isRendering) setStatus("Cota renovada", "neutral");
    } else if (!AppState.isPro && getRemainingQuota() <= 0) {
      updateQuotaUI();
    }
  }, 1000);
}

// ============================================================================
// PLANO PRO E PIX DIRETO
// ============================================================================
function loadProStatus() {
  AppState.isPro = localStorage.getItem(STORAGE_KEYS.PRO) === "ACTIVE";
  updateProUI();
}

function updateProUI() {
  if (AppState.isPro) {
    show(DOM.proBadge);
    DOM.upgradeBtn.textContent = "Pro Ativo";
    DOM.upgradeBtn.disabled = true;
  } else {
    hide(DOM.proBadge);
    DOM.upgradeBtn.textContent = "Fazer Upgrade";
    DOM.upgradeBtn.disabled = false;
  }
  updateQuotaUI();
}

function openProModal() {
  hide(DOM.activationFeedback);
  show(DOM.proModal);
}

function closeProModal() {
  hide(DOM.proModal);
}

function handlePixPayClick() {
  if (
    !LINK_PAGAMENTO_PIX_NA_HORA ||
    LINK_PAGAMENTO_PIX_NA_HORA === "COLE_SEU_LINK_PIX_DIRETO_AQUI"
  ) {
    DOM.activationFeedback.textContent =
      "Configure seu link Pix na variável LINK_PAGAMENTO_PIX_NA_HORA em app.js.";
    DOM.activationFeedback.style.color = "#FDD663";
    show(DOM.activationFeedback);
    return;
  }
  window.open(LINK_PAGAMENTO_PIX_NA_HORA, "_blank", "noopener,noreferrer");
}

function handleActivateCode() {
  const code = (DOM.activationCodeInput.value || "").trim().toUpperCase();
  const valid = CODIGOS_ATIVACAO_PRO.some((c) => c.toUpperCase() === code);

  if (!valid) {
    DOM.activationFeedback.textContent = "Código de ativação inválido.";
    DOM.activationFeedback.style.color = "#F28B82";
    show(DOM.activationFeedback);
    return;
  }

  localStorage.setItem(STORAGE_KEYS.PRO, "ACTIVE");
  AppState.isPro = true;
  updateProUI();

  DOM.activationFeedback.textContent = "Plano Pro liberado com sucesso.";
  DOM.activationFeedback.style.color = "#81C995";
  show(DOM.activationFeedback);

  setTimeout(closeProModal, 1100);
}

// ============================================================================
// ROTEIRO E RENDERIZAÇÃO 30 SEGUNDOS (1080x1920 @ 60 FPS)
// ============================================================================
function renderScriptCards(script) {
  DOM.scriptContainer.innerHTML = "";

  const meta = document.createElement("div");
  meta.className = "script-meta-bar";
  meta.textContent = `${script.category} • ${script.tone}`;
  DOM.scriptContainer.appendChild(meta);

  script.scenes.forEach((scene, index) => {
    const card = document.createElement("div");
    card.className = "scene-card";
    card.dataset.index = String(index);

    const head = document.createElement("div");
    head.className = "scene-card-header";

    const title = document.createElement("span");
    title.className = "scene-title";
    title.textContent = `Cena ${index + 1} (${index * 6}s - ${(index + 1) * 6}s)`;

    const cam = document.createElement("span");
    cam.className = "scene-camera";
    cam.textContent = scene.cameraMove;

    head.appendChild(title);
    head.appendChild(cam);

    const input = document.createElement("textarea");
    input.className = "scene-narration-input";
    input.rows = 2;
    input.value = scene.narration;

    input.addEventListener("input", (e) => {
      scene.narration = e.target.value;
      scene.text = e.target.value;
      window.AIDirector.refreshSceneWords(scene);
    });

    card.appendChild(head);
    card.appendChild(input);
    DOM.scriptContainer.appendChild(card);
  });

  show(DOM.reRenderBtn);
}

function highlightSceneCard(activeIndex) {
  const cards = DOM.scriptContainer.querySelectorAll(".scene-card");
  cards.forEach((card, idx) => {
    card.classList.toggle("active", idx === activeIndex);
  });
}

async function handleExecute() {
  if (AppState.isRendering) return;

  if (!AppState.isPro && getRemainingQuota() <= 0) {
    updateQuotaUI();
    openProModal();
    return;
  }

  const topic = (DOM.topicInput.value || "").trim();
  if (topic.length < 3) {
    setStatus("Informe um tema para o vídeo", "warning");
    DOM.topicInput.focus();
    return;
  }

  const mode = DOM.visualModeSelect.value;
  const script = window.AIDirector.generateScript(topic, mode);
  AppState.currentScript = script;
  renderScriptCards(script);

  await runRenderPipeline(script, mode);
}

async function handleReRender() {
  if (AppState.isRendering || !AppState.currentScript) return;
  if (!AppState.isPro && getRemainingQuota() <= 0) {
    updateQuotaUI();
    openProModal();
    return;
  }
  const mode = DOM.visualModeSelect.value;
  AppState.currentScript.visualMode = mode;
  await runRenderPipeline(AppState.currentScript, mode);
}

async function runRenderPipeline(script, mode) {
  AppState.isRendering = true;
  AppState.recordedBlob = null;
  AppState.abortController = new AbortController();
  const { signal } = AppState.abortController;

  DOM.executeBtn.disabled = true;
  DOM.reRenderBtn.disabled = true;
  DOM.downloadBtn.disabled = true;
  show(DOM.cancelBtn);
  DOM.downloadInfo.textContent = "Renderização em andamento...";

  updateProgress(0, 0);
  setStatus("Preparando motor gráfico...", "working");

  try {
    await window.VideoEngine.init(DOM.previewCanvas, script, mode);
    await window.AudioExport.startRecording(DOM.previewCanvas, script, {
      fps: 60,
      bitrate: 8000000
    });

    setStatus("Renderizando 1080x1920 @ 60fps", "working");

    const start = performance.now();
    let lastScene = -1;

    await new Promise((resolve, reject) => {
      function tick(now) {
        if (signal.aborted) {
          reject(new Error("ABORTED"));
          return;
        }

        const elapsed = now - start;
        const clamped = Math.min(elapsed, TOTAL_DURATION_MS);
        const sceneIdx = Math.min(4, Math.floor(clamped / SCENE_DURATION_MS));

        if (sceneIdx !== lastScene) {
          lastScene = sceneIdx;
          highlightSceneCard(sceneIdx);
          window.AudioExport.onSceneChange(sceneIdx, script.scenes[sceneIdx]);
        }

        const audioLevel = window.AudioExport.getAudioLevel();
        window.VideoEngine.renderFrame(clamped, sceneIdx, audioLevel);
        updateProgress(clamped, sceneIdx + 1);

        if (elapsed >= TOTAL_DURATION_MS) {
          resolve();
        } else {
          requestAnimationFrame(tick);
        }
      }

      requestAnimationFrame(tick);
    });

    setStatus("Codificando vídeo final...", "working");
    const blob = await window.AudioExport.stopRecording();
    if (!blob) throw new Error("Falha ao gerar vídeo");

    AppState.recordedBlob = blob;
    const ext = blob.type.includes("mp4") ? "mp4" : "webm";
    const slug = script.topic
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 28);
    AppState.recordedFilename = `${slug || "studio-video"}-1080x1920.${ext}`;

    consumeQuota();

    const sizeMb = (blob.size / (1024 * 1024)).toFixed(2);
    DOM.downloadInfo.textContent = `Arquivo pronto (${sizeMb} MB • 1080x1920 • 60 FPS)`;
    DOM.downloadBtn.disabled = false;
    setStatus("Renderização concluída", "success");
  } catch (err) {
    if (err && err.message === "ABORTED") {
      setStatus("Renderização cancelada", "warning");
      DOM.downloadInfo.textContent = "Renderização cancelada pelo usuário";
    } else {
      console.error(err);
      setStatus("Erro na renderização", "error");
      DOM.downloadInfo.textContent = "Erro ao codificar o vídeo";
    }
    window.AudioExport.abortRecording();
  } finally {
    window.VideoEngine.dispose();
    AppState.isRendering = false;
    AppState.abortController = null;
    hide(DOM.cancelBtn);
    updateQuotaUI();
  }
}

function cancelRender() {
  if (AppState.isRendering && AppState.abortController) {
    AppState.abortController.abort();
  }
}

function updateProgress(elapsedMs, sceneNumber) {
  const pct = Math.min(100, (elapsedMs / TOTAL_DURATION_MS) * 100);
  DOM.renderProgressBar.style.width = `${pct.toFixed(2)}%`;
  DOM.renderProgressText.textContent = `${(elapsedMs / 1000).toFixed(1).padStart(4, "0")}s / 30.0s`;
  DOM.currentSceneLabel.textContent = `Cena: ${sceneNumber > 0 ? sceneNumber : "--"} / 5`;
}

// ============================================================================
// MONETIZAÇÃO NO DOWNLOAD (70% -> 1 ANÚNCIO 30s | 30% -> 30s + 5s)
// ============================================================================
function handleDownloadClick() {
  if (!AppState.recordedBlob) return;

  if (AppState.isPro) {
    saveRecordedFile();
    return;
  }

  startAdFlow();
}

function startAdFlow() {
  if (AppState.adTimerId) {
    clearInterval(AppState.adTimerId);
    AppState.adTimerId = null;
  }

  // 70% de chance -> 1 anúncio de 30s; 30% de chance -> 2 anúncios (30s e depois 5s)
  const queue = Math.random() < 0.7 ? [30] : [30, 5];

  DOM.adFinalDownloadBtn.disabled = true;
  DOM.adFinalDownloadBtn.textContent = "Aguarde a conclusão do anúncio...";
  hide(DOM.adCloseBtn);
  show(DOM.adModal);

  runAdStep(queue, 0);
}

function runAdStep(queue, index) {
  const totalAds = queue.length;
  const durationSec = queue[index];
  const durationMs = durationSec * 1000;
  const start = Date.now();

  DOM.adStepLabel.textContent =
    totalAds === 1 ? "Anúncio 1 de 1" : `Anúncio ${index + 1} de ${totalAds}`;

  const tick = () => {
    const elapsed = Date.now() - start;
    const remainingMs = Math.max(0, durationMs - elapsed);
    const remainingSec = Math.ceil(remainingMs / 1000);
    const pct = Math.min(100, (elapsed / durationMs) * 100);

    DOM.adCountdownText.textContent = `${remainingSec}s`;
    DOM.adProgressBar.style.width = `${pct.toFixed(2)}%`;

    if (remainingMs <= 0) {
      clearInterval(AppState.adTimerId);
      AppState.adTimerId = null;

      if (index + 1 < totalAds) {
        runAdStep(queue, index + 1);
      } else {
        DOM.adStepLabel.textContent = "Verificação concluída";
        DOM.adCountdownText.textContent = "Liberado";
        DOM.adProgressBar.style.width = "100%";
        DOM.adFinalDownloadBtn.disabled = false;
        DOM.adFinalDownloadBtn.textContent = "Salvar Vídeo no Dispositivo";
        show(DOM.adCloseBtn);
      }
    }
  };

  tick();
  AppState.adTimerId = setInterval(tick, 100);
}

function closeAdModal() {
  if (AppState.adTimerId) {
    clearInterval(AppState.adTimerId);
    AppState.adTimerId = null;
  }
  hide(DOM.adModal);
}

function saveRecordedFile() {
  if (!AppState.recordedBlob) return;
  const url = URL.createObjectURL(AppState.recordedBlob);
  const a = document.createElement("a");
  a.href = url;
  a.download = AppState.recordedFilename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 1000);
}

// ============================================================================
// INICIALIZAÇÃO
// ============================================================================
function bindEvents() {
  DOM.loginForm.addEventListener("submit", handleLoginSubmit);
  DOM.logoutBtn.addEventListener("click", handleLogout);

  DOM.executeBtn.addEventListener("click", handleExecute);
  DOM.cancelBtn.addEventListener("click", cancelRender);
  DOM.reRenderBtn.addEventListener("click", handleReRender);
  DOM.downloadBtn.addEventListener("click", handleDownloadClick);

  DOM.adFinalDownloadBtn.addEventListener("click", () => {
    saveRecordedFile();
    closeAdModal();
  });
  DOM.adCloseBtn.addEventListener("click", closeAdModal);

  DOM.upgradeBtn.addEventListener("click", openProModal);
  DOM.proCloseBtn.addEventListener("click", closeProModal);
  DOM.pixPayBtn.addEventListener("click", handlePixPayClick);
  DOM.activateCodeBtn.addEventListener("click", handleActivateCode);
}

document.addEventListener("DOMContentLoaded", () => {
  bindEvents();
  initAuth();
});
