/**
 * Aether Render Studio — Orquestrador Principal (app.js)
 * Responsável por: Autenticação local, controle de cota diária (3/dia),
 * fluxo de criação de roteiro/renderização, monetização por anúncios (30s/5s)
 * e liberação do Plano Pro via Pix Direto.
 */

// ============================================================================
// CONFIGURAÇÃO DE RECEBIMENTO DIRETO (PIX NA HORA) E CÓDIGOS PRO
// ============================================================================
const LINK_PAGAMENTO_PIX_NA_HORA = "COLE_SEU_LINK_PIX_DIRETO_AQUI";

// Códigos de ativação que você pode enviar ao cliente após confirmar o Pix
const CODIGOS_ATIVACAO_PRO = [
  "AETHER-PRO-2026",
  "STUDIO-VITALICIO-916",
  "PIX-LIBERADO-PRO"
];

// ============================================================================
// CONSTANTES DO SISTEMA E CHAVES DE ARMAZENAMENTO
// ============================================================================
const STORAGE_KEYS = {
  USER: "aether_studio_user_v1",
  QUOTA: "aether_studio_quota_v1",
  PRO_STATUS: "aether_studio_pro_v1"
};

const MAX_DAILY_VIDEOS = 3;
const TOTAL_DURATION_MS = 30000; // 30 segundos exatos (5 cenas x 6s)
const SCENE_DURATION_MS = 6000;

// ============================================================================
// ESTADO GLOBAL DA APLICAÇÃO
// ============================================================================
const AppState = {
  user: null,
  isPro: false,
  quota: {
    date: "",
    used: 0
  },
  currentScript: null,
  isRendering: false,
  renderAbortController: null,
  recordedBlob: null,
  recordedFilename: "video-studio-1080x1920.webm",
  adTimerId: null,
  quotaTimerId: null
};

// ============================================================================
// REFERÊNCIAS DE ELEMENTOS DO DOM
// (Ajuste aqui caso algum ID no seu index.html tenha nome diferente)
// ============================================================================
const DOM = {
  // Login
  loginScreen: document.getElementById("login-screen"),
  loginForm: document.getElementById("login-form"),
  loginEmail: document.getElementById("login-email"),
  loginPassword: document.getElementById("login-password"),
  loginError: document.getElementById("login-error"),

  // Workspace e Cabeçalho
  workspace: document.getElementById("studio-workspace"),
  userEmailDisplay: document.getElementById("user-email-display"),
  logoutBtn: document.getElementById("logout-btn"),
  quotaIndicator: document.getElementById("quota-indicator"),
  quotaResetTimer: document.getElementById("quota-reset-timer"),
  proBadge: document.getElementById("pro-badge"),
  upgradeBtn: document.getElementById("upgrade-btn"),

  // Controles de Criação
  topicInput: document.getElementById("topic-input"),
  visualModeSelect: document.getElementById("visual-mode-select"),
  executeBtn: document.getElementById("execute-btn"),
  cancelBtn: document.getElementById("cancel-btn"),
  reRenderBtn: document.getElementById("re-render-btn"),

  // Status, Progresso e Roteiro
  statusBadge: document.getElementById("status-badge"),
  renderProgressBar: document.getElementById("render-progress-bar"),
  renderProgressText: document.getElementById("render-progress-text"),
  currentSceneLabel: document.getElementById("current-scene-label"),
  scriptContainer: document.getElementById("script-container"),

  // Preview e Download
  previewCanvas: document.getElementById("preview-canvas"),
  downloadBtn: document.getElementById("download-btn"),
  downloadInfo: document.getElementById("download-info"),

  // Modal de Anúncios (30s / 5s)
  adModal: document.getElementById("ad-modal"),
  adStepLabel: document.getElementById("ad-step-label"),
  adCountdownText: document.getElementById("ad-countdown-text"),
  adProgressBar: document.getElementById("ad-progress-bar"),
  adFinalDownloadBtn: document.getElementById("ad-final-download-btn"),
  adCloseBtn: document.getElementById("ad-close-btn"),

  // Modal Plano Pro (Pix Direto)
  proModal: document.getElementById("pro-modal"),
  proCloseBtn: document.getElementById("pro-close-btn"),
  pixPayBtn: document.getElementById("pix-pay-btn"),
  activationCodeInput: document.getElementById("activation-code-input"),
  activateCodeBtn: document.getElementById("activate-code-btn"),
  activationFeedback: document.getElementById("activation-feedback")
};

// ============================================================================
// UTILITÁRIOS DE DATA E FORMATAÇÃO
// ============================================================================
function getLocalDateKey() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getTimeUntilMidnightFormatted() {
  const now = new Date();
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  const diffMs = Math.max(0, midnight.getTime() - now.getTime());

  const hours = Math.floor(diffMs / 3600000);
  const minutes = Math.floor((diffMs % 3600000) / 60000);
  const seconds = Math.floor((diffMs % 60000) / 1000);

  return (
    String(hours).padStart(2, "0") + ":" +
    String(minutes).padStart(2, "0") + ":" +
    String(seconds).padStart(2, "0")
  );
}

function showElement(el) {
  if (el) el.classList.remove("hidden");
}

function hideElement(el) {
  if (el) el.classList.add("hidden");
}

function setStatus(text, type = "neutral") {
  if (!DOM.statusBadge) return;
  DOM.statusBadge.textContent = text;
  DOM.statusBadge.dataset.status = type;
}

// ============================================================================
// GERENCIAMENTO DE LOGIN (LOCALSTORAGE + ESTRUTURA PRONTA PARA FIREBASE AUTH)
// ============================================================================
function initAuth() {
  const savedUserRaw = localStorage.getItem(STORAGE_KEYS.USER);
  if (savedUserRaw) {
    try {
      const parsed = JSON.parse(savedUserRaw);
      if (parsed && parsed.email) {
        AppState.user = parsed;
        enterStudio();
        return;
      }
    } catch (_) {
      localStorage.removeItem(STORAGE_KEYS.USER);
    }
  }
  showLoginScreen();
}

function showLoginScreen() {
  showElement(DOM.loginScreen);
  hideElement(DOM.workspace);
}

function enterStudio() {
  hideElement(DOM.loginScreen);
  showElement(DOM.workspace);

  if (DOM.userEmailDisplay && AppState.user) {
    DOM.userEmailDisplay.textContent = AppState.user.email;
  }

  loadProStatus();
  loadAndSyncDailyQuota();
  startQuotaMidnightWatcher();
}

async function handleLoginSubmit(event) {
  event.preventDefault();
  if (DOM.loginError) {
    DOM.loginError.textContent = "";
    hideElement(DOM.loginError);
  }

  const email = (DOM.loginEmail?.value || "").trim().toLowerCase();
  const password = DOM.loginPassword?.value || "";

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    displayLoginError("Informe um endereço de e-mail válido.");
    return;
  }

  if (password.length < 6) {
    displayLoginError("A senha deve conter pelo menos 6 caracteres.");
    return;
  }

  /*
   * PONTO DE INTEGRAÇÃO FIREBASE AUTH (GRATUITO):
   * Para conectar ao Firebase Auth futuramente, substitua o bloco local abaixo por:
   * const cred = await firebase.auth().signInWithEmailAndPassword(email, password);
   * AppState.user = { uid: cred.user.uid, email: cred.user.email };
   */
  AppState.user = {
    email,
    loggedAt: new Date().toISOString()
  };

  localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(AppState.user));
  enterStudio();
}

function displayLoginError(message) {
  if (!DOM.loginError) return;
  DOM.loginError.textContent = message;
  showElement(DOM.loginError);
}

function handleLogout() {
  if (AppState.isRendering) {
    cancelRender();
  }
  localStorage.removeItem(STORAGE_KEYS.USER);
  AppState.user = null;
  if (DOM.loginPassword) DOM.loginPassword.value = "";
  showLoginScreen();
}

// ============================================================================
// CONTROLE RIGOROSO DE COTA DIÁRIA (3 VÍDEOS/DIA COM RESET À MEIA-NOITE)
// ============================================================================
function loadAndSyncDailyQuota() {
  const today = getLocalDateKey();
  const raw = localStorage.getItem(STORAGE_KEYS.QUOTA);

  let quotaData = { date: today, used: 0 };
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.date === today && typeof parsed.used === "number") {
        quotaData = parsed;
      }
    } catch (_) {
      quotaData = { date: today, used: 0 };
    }
  }

  AppState.quota = quotaData;
  saveQuota();
  updateQuotaUI();
}

function saveQuota() {
  localStorage.setItem(STORAGE_KEYS.QUOTA, JSON.stringify(AppState.quota));
}

function getRemainingQuota() {
  if (AppState.isPro) return Infinity;
  const today = getLocalDateKey();
  if (AppState.quota.date !== today) {
    AppState.quota = { date: today, used: 0 };
    saveQuota();
  }
  return Math.max(0, MAX_DAILY_VIDEOS - AppState.quota.used);
}

function consumeOneQuotaCredit() {
  if (AppState.isPro) return;
  const today = getLocalDateKey();
  if (AppState.quota.date !== today) {
    AppState.quota = { date: today, used: 0 };
  }
  AppState.quota.used = Math.min(MAX_DAILY_VIDEOS, AppState.quota.used + 1);
  saveQuota();
  updateQuotaUI();
}

function updateQuotaUI() {
  if (AppState.isPro) {
    if (DOM.quotaIndicator) {
      DOM.quotaIndicator.textContent = "Cota diária: Ilimitada (Plano Pro)";
    }
    if (DOM.quotaResetTimer) {
      hideElement(DOM.quotaResetTimer);
    }
    if (DOM.executeBtn && !AppState.isRendering) {
      DOM.executeBtn.disabled = false;
    }
    return;
  }

  const remaining = getRemainingQuota();
  if (DOM.quotaIndicator) {
    DOM.quotaIndicator.textContent = `Cota diária: ${remaining}/${MAX_DAILY_VIDEOS} restantes`;
  }

  if (remaining <= 0) {
    if (DOM.executeBtn) DOM.executeBtn.disabled = true;
    if (DOM.reRenderBtn) DOM.reRenderBtn.disabled = true;
    if (DOM.quotaResetTimer) {
      DOM.quotaResetTimer.textContent = `Renova em ${getTimeUntilMidnightFormatted()}`;
      showElement(DOM.quotaResetTimer);
    }
    if (!AppState.isRendering) {
      setStatus("Limite diário atingido", "warning");
    }
  } else {
    if (DOM.executeBtn && !AppState.isRendering) DOM.executeBtn.disabled = false;
    if (DOM.reRenderBtn && !AppState.isRendering) DOM.reRenderBtn.disabled = false;
    if (DOM.quotaResetTimer) hideElement(DOM.quotaResetTimer);
  }
}

function startQuotaMidnightWatcher() {
  if (AppState.quotaTimerId) clearInterval(AppState.quotaTimerId);
  AppState.quotaTimerId = setInterval(() => {
    const today = getLocalDateKey();
    if (AppState.quota.date !== today) {
      loadAndSyncDailyQuota();
      if (!AppState.isRendering) {
        setStatus("Cota diária renovada", "neutral");
      }
    } else if (!AppState.isPro && getRemainingQuota() <= 0) {
      updateQuotaUI();
    }
  }, 1000);
}

// ============================================================================
// PLANO PRO E PAGAMENTO VIA PIX DIRETO NA HORA
// ============================================================================
function loadProStatus() {
  const saved = localStorage.getItem(STORAGE_KEYS.PRO_STATUS);
  AppState.isPro = saved === "ACTIVE";
  updateProUI();
}

function updateProUI() {
  if (AppState.isPro) {
    showElement(DOM.proBadge);
    if (DOM.upgradeBtn) {
      DOM.upgradeBtn.textContent = "Plano Pro Ativo";
      DOM.upgradeBtn.disabled = true;
    }
  } else {
    hideElement(DOM.proBadge);
    if (DOM.upgradeBtn) {
      DOM.upgradeBtn.textContent = "Fazer Upgrade";
      DOM.upgradeBtn.disabled = false;
    }
  }
  updateQuotaUI();
}

function openProModal() {
  if (!DOM.proModal) return;
  if (DOM.activationFeedback) {
    DOM.activationFeedback.textContent = "";
    hideElement(DOM.activationFeedback);
  }
  showElement(DOM.proModal);
}

function closeProModal() {
  if (DOM.proModal) hideElement(DOM.proModal);
}

function handlePixDirectPayment() {
  if (
    !LINK_PAGAMENTO_PIX_NA_HORA ||
    LINK_PAGAMENTO_PIX_NA_HORA === "COLE_SEU_LINK_PIX_DIRETO_AQUI"
  ) {
    showActivationFeedback(
      "Link Pix ainda não configurado no arquivo app.js (LINK_PAGAMENTO_PIX_NA_HORA).",
      true
    );
    return;
  }
  window.open(LINK_PAGAMENTO_PIX_NA_HORA, "_blank", "noopener,noreferrer");
}

function handleActivateProCode() {
  const code = (DOM.activationCodeInput?.value || "").trim().toUpperCase();
  if (!code) {
    showActivationFeedback("Digite o código de ativação recebido após o Pix.", true);
    return;
  }

  const isValid = CODIGOS_ATIVACAO_PRO.some(
    (validCode) => validCode.toUpperCase() === code
  );

  if (!isValid) {
    showActivationFeedback("Código inválido. Verifique e tente novamente.", true);
    return;
  }

  localStorage.setItem(STORAGE_KEYS.PRO_STATUS, "ACTIVE");
  AppState.isPro = true;
  updateProUI();
  showActivationFeedback("Plano Pro ativado com sucesso neste navegador.", false);

  setTimeout(() => {
    closeProModal();
  }, 1200);
}

function showActivationFeedback(message, isError) {
  if (!DOM.activationFeedback) return;
  DOM.activationFeedback.textContent = message;
  DOM.activationFeedback.style.color = isError ? "#F28B82" : "#81C995";
  showElement(DOM.activationFeedback);
}

// ============================================================================
// INTEGRAÇÃO COM OS MOTORES (AI-DIRECTOR, VIDEO-ENGINE, AUDIO-EXPORT)
// ============================================================================
function generateScriptFromDirector(topic, visualMode) {
  // Suporta múltiplos padrões de exportação global caso os outros módulos usem nomes próximos
  if (window.AIDirector && typeof window.AIDirector.generateScript === "function") {
    return window.AIDirector.generateScript(topic, visualMode);
  }
  if (window.AIDirector && typeof window.AIDirector.createScript === "function") {
    return window.AIDirector.createScript(topic, visualMode);
  }
  if (typeof window.generateProceduralScript === "function") {
    return window.generateProceduralScript(topic, visualMode);
  }
  throw new Error("Módulo ai-director.js não carregado ou incompatível.");
}

function renderScriptEditor(script) {
  if (!DOM.scriptContainer || !script || !Array.isArray(script.scenes)) return;
  DOM.scriptContainer.innerHTML = "";

  const metaBar = document.createElement("div");
  metaBar.className = "script-meta-bar";
  metaBar.textContent = `Categoria: ${script.category || "Geral"} | Paleta: ${script.tone || "Cinematográfico"}`;
  DOM.scriptContainer.appendChild(metaBar);

  script.scenes.forEach((scene, index) => {
    const card = document.createElement("div");
    card.className = "scene-card";
    card.dataset.sceneIndex = String(index);

    const header = document.createElement("div");
    header.className = "scene-card-header";

    const title = document.createElement("span");
    title.className = "scene-title";
    title.textContent = `Cena ${index + 1} (${index * 6}s - ${(index + 1) * 6}s)`;

    const cameraTag = document.createElement("span");
    cameraTag.className = "scene-camera";
    cameraTag.textContent = scene.cameraMove || scene.camera || "Panorâmica";

    header.appendChild(title);
    header.appendChild(cameraTag);

    const textarea = document.createElement("textarea");
    textarea.className = "scene-narration-input";
    textarea.rows = 2;
    textarea.value = scene.narration || scene.text || "";
    textarea.setAttribute("aria-label", `Narração da cena ${index + 1}`);

    textarea.addEventListener("input", (e) => {
      const updatedText = e.target.value;
      scene.narration = updatedText;
      scene.text = updatedText;
      if (AppState.currentScript && AppState.currentScript.scenes[index]) {
        AppState.currentScript.scenes[index].narration = updatedText;
        AppState.currentScript.scenes[index].text = updatedText;
      }
    });

    card.appendChild(header);
    card.appendChild(textarea);
    DOM.scriptContainer.appendChild(card);
  });

  if (DOM.reRenderBtn) {
    showElement(DOM.reRenderBtn);
  }
}

function highlightActiveScene(sceneIndex) {
  if (!DOM.scriptContainer) return;
  const cards = DOM.scriptContainer.querySelectorAll(".scene-card");
  cards.forEach((card, idx) => {
    if (idx === sceneIndex) {
      card.classList.add("active");
    } else {
      card.classList.remove("active");
    }
  });
}

// ============================================================================
// FLUXO DE EXECUÇÃO E RENDERIZAÇÃO EM TEMPO REAL (30 SEGUNDOS / 60 FPS)
// ============================================================================
async function handleExecuteClick() {
  if (AppState.isRendering) return;

  if (!AppState.isPro && getRemainingQuota() <= 0) {
    updateQuotaUI();
    openProModal();
    return;
  }

  const topic = (DOM.topicInput?.value || "").trim();
  if (topic.length < 3) {
    setStatus("Digite um tema válido", "warning");
    if (DOM.topicInput) DOM.topicInput.focus();
    return;
  }

  const visualMode = DOM.visualModeSelect?.value || "3d";

  try {
    setStatus("Gerando roteiro procedural...", "working");
    const script = generateScriptFromDirector(topic, visualMode);
    AppState.currentScript = script;
    renderScriptEditor(script);

    await startFullRenderPipeline(script, visualMode);
  } catch (err) {
    console.error("Erro ao executar geração:", err);
    setStatus("Erro no processamento", "error");
    resetRenderControls();
  }
}

async function handleReRenderClick() {
  if (AppState.isRendering || !AppState.currentScript) return;
  if (!AppState.isPro && getRemainingQuota() <= 0) {
    updateQuotaUI();
    openProModal();
    return;
  }
  const visualMode = DOM.visualModeSelect?.value || "3d";
  await startFullRenderPipeline(AppState.currentScript, visualMode);
}

async function startFullRenderPipeline(script, visualMode) {
  AppState.isRendering = true;
  AppState.recordedBlob = null;
  AppState.renderAbortController = new AbortController();
  const { signal } = AppState.renderAbortController;

  if (DOM.executeBtn) DOM.executeBtn.disabled = true;
  if (DOM.reRenderBtn) DOM.reRenderBtn.disabled = true;
  if (DOM.downloadBtn) DOM.downloadBtn.disabled = true;
  if (DOM.cancelBtn) showElement(DOM.cancelBtn);

  updateRenderProgress(0, 0);
  setStatus("Inicializando motor gráfico 1080x1920...", "working");

  const canvas = DOM.previewCanvas;
  if (!canvas) {
    throw new Error("Canvas de preview não encontrado no DOM.");
  }

  // Garante resolução Full HD vertical 9:16
  canvas.width = 1080;
  canvas.height = 1920;

  let videoEngineReady = false;
  let audioExportStarted = false;

  try {
    // 1. Inicializa o VideoEngine
    if (window.VideoEngine && typeof window.VideoEngine.init === "function") {
      await window.VideoEngine.init(canvas, script, visualMode);
      videoEngineReady = true;
    } else {
      throw new Error("Módulo video-engine.js não encontrado.");
    }

    // 2. Inicia captura de áudio + vídeo (8 Mbps) e narração
    let recordingPromise = null;
    if (window.AudioExport && typeof window.AudioExport.startRecording === "function") {
      recordingPromise = window.AudioExport.startRecording(canvas, script, {
        bitrate: 8000000,
        fps: 60,
        durationMs: TOTAL_DURATION_MS
      });
      audioExportStarted = true;
    } else {
      throw new Error("Módulo audio-export.js não encontrado.");
    }

    setStatus("Renderizando 60 FPS em tempo real...", "working");

    // 3. Loop de renderização sincronizado por 30 segundos exatos
    const startTime = performance.now();
    let lastSceneIndex = -1;

    await new Promise((resolve, reject) => {
      function frameLoop(now) {
        if (signal.aborted) {
          reject(new Error("RENDER_ABORTED"));
          return;
        }

        const elapsedMs = now - startTime;
        const clampedMs = Math.min(elapsedMs, TOTAL_DURATION_MS);
        const sceneIndex = Math.min(4, Math.floor(clampedMs / SCENE_DURATION_MS));

        if (sceneIndex !== lastSceneIndex) {
          lastSceneIndex = sceneIndex;
          highlightActiveScene(sceneIndex);

          // Dispara transição/efeito sonoro de cena se disponível no AudioExport
          if (
            window.AudioExport &&
            typeof window.AudioExport.onSceneChange === "function"
          ) {
            window.AudioExport.onSceneChange(sceneIndex, script.scenes[sceneIndex]);
          }
        }

        // Atualiza métricas de áudio reativo, se disponível
        const audioLevel =
          window.AudioExport && typeof window.AudioExport.getAudioLevel === "function"
            ? window.AudioExport.getAudioLevel()
            : 0;

        // Renderiza o quadro atual
        window.VideoEngine.renderFrame(clampedMs, sceneIndex, audioLevel);

        updateRenderProgress(clampedMs, sceneIndex + 1);

        if (elapsedMs >= TOTAL_DURATION_MS) {
          resolve();
        } else {
          requestAnimationFrame(frameLoop);
        }
      }

      requestAnimationFrame(frameLoop);
    });

    // 4. Finaliza gravação e gera Blob de alta qualidade
    setStatus("Finalizando codificação de vídeo...", "working");

    let finalBlob = null;
    if (typeof window.AudioExport.stopRecording === "function") {
      finalBlob = await window.AudioExport.stopRecording();
    } else if (recordingPromise) {
      finalBlob = await recordingPromise;
    }

    if (!finalBlob) {
      throw new Error("Falha ao gerar o arquivo de vídeo gravado.");
    }

    AppState.recordedBlob = finalBlob;
    const ext = finalBlob.type && finalBlob.type.includes("mp4") ? "mp4" : "webm";
    const slug = (script.topic || "video-studio")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 32);
    AppState.recordedFilename = `${slug || "video"}-1080x1920.${ext}`;

    // Desconta 1 crédito da cota diária somente após conclusão bem-sucedida
    consumeOneQuotaCredit();

    if (DOM.downloadBtn) DOM.downloadBtn.disabled = false;
    if (DOM.downloadInfo) {
      const sizeMb = (finalBlob.size / (1024 * 1024)).toFixed(2);
      DOM.downloadInfo.textContent = `Pronto para download (${sizeMb} MB | 1080x1920 | 60 FPS)`;
    }

    setStatus("Renderização concluída", "success");
  } catch (err) {
    if (err && err.message === "RENDER_ABORTED") {
      setStatus("Renderização cancelada", "warning");
    } else {
      console.error("Erro no pipeline de renderização:", err);
      setStatus("Falha na renderização", "error");
    }

    if (audioExportStarted && window.AudioExport && typeof window.AudioExport.abortRecording === "function") {
      window.AudioExport.abortRecording();
    }
  } finally {
    if (videoEngineReady && window.VideoEngine && typeof window.VideoEngine.dispose === "function") {
      window.VideoEngine.dispose();
    }
    resetRenderControls();
  }
}

function cancelRender() {
  if (!AppState.isRendering || !AppState.renderAbortController) return;
  AppState.renderAbortController.abort();
}

function resetRenderControls() {
  AppState.isRendering = false;
  AppState.renderAbortController = null;
  if (DOM.cancelBtn) hideElement(DOM.cancelBtn);
  if (DOM.reRenderBtn) DOM.reRenderBtn.disabled = !AppState.isPro && getRemainingQuota() <= 0;
  updateQuotaUI();
}

function updateRenderProgress(elapsedMs, sceneNumber) {
  const pct = Math.min(100, (elapsedMs / TOTAL_DURATION_MS) * 100);
  const secondsStr = (elapsedMs / 1000).toFixed(1).padStart(4, "0");

  if (DOM.renderProgressBar) {
    DOM.renderProgressBar.style.width = `${pct.toFixed(2)}%`;
  }
  if (DOM.renderProgressText) {
    DOM.renderProgressText.textContent = `${secondsStr}s / 30.0s`;
  }
  if (DOM.currentSceneLabel) {
    const labelScene = sceneNumber > 0 ? sceneNumber : "--";
    DOM.currentSceneLabel.textContent = `Cena: ${labelScene} / 5`;
  }
}

// ============================================================================
// FLUXO DE MONETIZAÇÃO NO DOWNLOAD (ANÚNCIOS DE 30s E 5s)
// ============================================================================
function handleDownloadClick() {
  if (!AppState.recordedBlob) return;

  // Usuários do Plano Pro baixam imediatamente sem anúncios
  if (AppState.isPro) {
    triggerDirectFileSave();
    return;
  }

  openAdMonetizationFlow();
}

function openAdMonetizationFlow() {
  if (!DOM.adModal) {
    triggerDirectFileSave();
    return;
  }

  if (AppState.adTimerId) {
    clearInterval(AppState.adTimerId);
    AppState.adTimerId = null;
  }

  // Regra de negócio:
  // 70% de chance -> 1 anúncio de 30 segundos
  // 30% de chance -> 2 anúncios em sequência (30s + 5s)
  const useTwoAds = Math.random() >= 0.7;
  const adQueue = useTwoAds ? [30, 5] : [30];

  if (DOM.adFinalDownloadBtn) {
    DOM.adFinalDownloadBtn.disabled = true;
    DOM.adFinalDownloadBtn.textContent = "Aguarde a conclusão...";
    hideElement(DOM.adFinalDownloadBtn);
  }
  if (DOM.adCloseBtn) {
    // Modal bloqueante durante a exibição obrigatória do anúncio
    DOM.adCloseBtn.disabled = true;
    hideElement(DOM.adCloseBtn);
  }

  showElement(DOM.adModal);
  runAdStep(adQueue, 0);
}

function runAdStep(adQueue, stepIndex) {
  const totalAds = adQueue.length;
  const durationSeconds = adQueue[stepIndex];
  const stepNumber = stepIndex + 1;

  if (DOM.adStepLabel) {
    DOM.adStepLabel.textContent =
      totalAds === 1
        ? "Anúncio patrocinado (30 segundos)"
        : `Anúncio ${stepNumber} de ${totalAds}`;
  }

  const startTime = Date.now();
  const totalMs = durationSeconds * 1000;

  const updateAdTick = () => {
    const elapsedMs = Date.now() - startTime;
    const remainingMs = Math.max(0, totalMs - elapsedMs);
    const remainingSeconds = Math.ceil(remainingMs / 1000);
    const progressPct = Math.min(100, (elapsedMs / totalMs) * 100);

    if (DOM.adCountdownText) {
      DOM.adCountdownText.textContent = `Liberando em ${remainingSeconds}s...`;
    }
    if (DOM.adProgressBar) {
      DOM.adProgressBar.style.width = `${progressPct.toFixed(2)}%`;
    }

    if (remainingMs <= 0) {
      clearInterval(AppState.adTimerId);
      AppState.adTimerId = null;

      if (stepIndex + 1 < totalAds) {
        // Inicia automaticamente o segundo anúncio (5 segundos)
        runAdStep(adQueue, stepIndex + 1);
      } else {
        unlockFinalDownloadButton();
      }
    }
  };

  updateAdTick();
  AppState.adTimerId = setInterval(updateAdTick, 100);
}

function unlockFinalDownloadButton() {
  if (DOM.adStepLabel) {
    DOM.adStepLabel.textContent = "Arquivo verificado e pronto";
  }
  if (DOM.adCountdownText) {
    DOM.adCountdownText.textContent = "Download liberado";
  }
  if (DOM.adProgressBar) {
    DOM.adProgressBar.style.width = "100%";
  }
  if (DOM.adFinalDownloadBtn) {
    DOM.adFinalDownloadBtn.disabled = false;
    DOM.adFinalDownloadBtn.textContent = "Salvar Vídeo no Dispositivo";
    showElement(DOM.adFinalDownloadBtn);
  }
  if (DOM.adCloseBtn) {
    DOM.adCloseBtn.disabled = false;
    showElement(DOM.adCloseBtn);
  }
}

function closeAdModal() {
  if (AppState.adTimerId) {
    clearInterval(AppState.adTimerId);
    AppState.adTimerId = null;
  }
  if (DOM.adModal) hideElement(DOM.adModal);
}

function triggerDirectFileSave() {
  if (!AppState.recordedBlob) return;

  const url = URL.createObjectURL(AppState.recordedBlob);
  const anchor = document.createElement("a");
  anchor.style.display = "none";
  anchor.href = url;
  anchor.download = AppState.recordedFilename;
  document.body.appendChild(anchor);
  anchor.click();

  setTimeout(() => {
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  }, 1000);
}

// ============================================================================
// REGISTRO DE EVENTOS E INICIALIZAÇÃO
// ============================================================================
function bindEvents() {
  if (DOM.loginForm) {
    DOM.loginForm.addEventListener("submit", handleLoginSubmit);
  }
  if (DOM.logoutBtn) {
    DOM.logoutBtn.addEventListener("click", handleLogout);
  }
  if (DOM.executeBtn) {
    DOM.executeBtn.addEventListener("click", handleExecuteClick);
  }
  if (DOM.cancelBtn) {
    DOM.cancelBtn.addEventListener("click", cancelRender);
  }
  if (DOM.reRenderBtn) {
    DOM.reRenderBtn.addEventListener("click", handleReRenderClick);
  }
  if (DOM.downloadBtn) {
    DOM.downloadBtn.addEventListener("click", handleDownloadClick);
  }

  // Modal de Anúncios
  if (DOM.adFinalDownloadBtn) {
    DOM.adFinalDownloadBtn.addEventListener("click", () => {
      triggerDirectFileSave();
      closeAdModal();
    });
  }
  if (DOM.adCloseBtn) {
    DOM.adCloseBtn.addEventListener("click", closeAdModal);
  }

  // Modal Plano Pro
  if (DOM.upgradeBtn) {
    DOM.upgradeBtn.addEventListener("click", openProModal);
  }
  if (DOM.proCloseBtn) {
    DOM.proCloseBtn.addEventListener("click", closeProModal);
  }
  if (DOM.pixPayBtn) {
    DOM.pixPayBtn.addEventListener("click", handlePixDirectPayment);
  }
  if (DOM.activateCodeBtn) {
    DOM.activateCodeBtn.addEventListener("click", handleActivateProCode);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  bindEvents();
  initAuth();
});
