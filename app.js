(function (global) {
  'use strict';

  // =========================================================================
  // CONFIGURAÇÃO DE PAGAMENTO PIX NA HORA E ATIVAÇÃO PRO
  // =========================================================================
  const LINK_PAGAMENTO_PIX_NA_HORA = "COLE_SEU_LINK_PIX_DIRETO_AQUI";
  const CODIGOS_ATIVACAO_PRO = ["PRO-STUDIO-2026", "PIX-LIBERADO-PRO", "STUDIO-PRO-99"];

  const DAILY_QUOTA_LIMIT = 3;
  const VIDEO_DURATION_SEC = 30;

  const STORAGE_KEYS = {
    USER: 'studio_auth_user_v1',
    QUOTA: 'studio_daily_quota_v1',
    PRO: 'studio_pro_status_v1'
  };

  // =========================================================================
  // ESTADO DA APLICAÇÃO
  // =========================================================================
  const state = {
    user: null,
    isPro: false,
    quotaUsed: 0,
    quotaDate: '',
    currentProject: null,
    isRendering: false,
    recordedBlob: null,
    recordedUrl: null,
    videoEngine: null,
    audioEngine: null,
    renderRafId: null,
    quotaTimerId: null,
    adIntervalId: null
  };

  // =========================================================================
  // REFERÊNCIAS DOM
  // =========================================================================
  const dom = {};

  function cacheDom() {
    dom.loginView = document.getElementById('loginView');
    dom.loginForm = document.getElementById('loginForm');
    dom.loginEmail = document.getElementById('loginEmail');
    dom.loginPassword = document.getElementById('loginPassword');
    dom.loginError = document.getElementById('loginError');

    dom.studioWorkspace = document.getElementById('studioWorkspace');
    dom.userEmailLabel = document.getElementById('userEmailLabel');
    dom.logoutBtn = document.getElementById('logoutBtn');
    dom.quotaBadge = document.getElementById('quotaBadge');
    dom.quotaText = document.getElementById('quotaText');
    dom.upgradeBtn = document.getElementById('upgradeBtn');

    dom.topicInput = document.getElementById('topicInput');
    dom.visualModeSelect = document.getElementById('visualModeSelect');
    dom.runBtn = document.getElementById('runBtn');
    dom.previewScriptBtn = document.getElementById('previewScriptBtn');
    dom.quotaBlockedNotice = document.getElementById('quotaBlockedNotice');
    dom.quotaResetTimer = document.getElementById('quotaResetTimer');

    dom.detectedCategoryBadge = document.getElementById('detectedCategoryBadge');
    dom.scriptList = document.getElementById('scriptList');

    dom.studioCanvas = document.getElementById('studioCanvas');
    dom.engineStatusText = document.getElementById('engineStatusText');
    dom.downloadBtn = document.getElementById('downloadBtn');
    dom.renderPhaseLabel = document.getElementById('renderPhaseLabel');
    dom.renderTimeLabel = document.getElementById('renderTimeLabel');
    dom.renderProgressFill = document.getElementById('renderProgressFill');

    // Modal de Anúncios no Download
    dom.downloadAdModal = document.getElementById('downloadAdModal');
    dom.adSequenceSubtitle = document.getElementById('adSequenceSubtitle');
    dom.adStepBadge = document.getElementById('adStepBadge');
    dom.adStatusText = document.getElementById('adStatusText');
    dom.adTimerValue = document.getElementById('adTimerValue');
    dom.adProgressFill = document.getElementById('adProgressFill');
    dom.closeAdModalBtn = document.getElementById('closeAdModalBtn');
    dom.finalSaveVideoBtn = document.getElementById('finalSaveVideoBtn');

    // Modal Pro
    dom.proModal = document.getElementById('proModal');
    dom.closeProModalBtn = document.getElementById('closeProModalBtn');
    dom.payPixBtn = document.getElementById('payPixBtn');
    dom.pixStatusNote = document.getElementById('pixStatusNote');
    dom.activationForm = document.getElementById('activationForm');
    dom.proActivationCode = document.getElementById('proActivationCode');
    dom.activationFeedback = document.getElementById('activationFeedback');
  }

  // =========================================================================
  // UTILITÁRIOS DE DATA E COTA DIÁRIA
  // =========================================================================
  function getTodayKey() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function getTimeUntilMidnight() {
    const now = new Date();
    const midnight = new Date(now);
    midnight.setHours(24, 0, 0, 0);
    const diffMs = Math.max(0, midnight.getTime() - now.getTime());
    const hrs = String(Math.floor(diffMs / 3600000)).padStart(2, '0');
    const mins = String(Math.floor((diffMs % 3600000) / 60000)).padStart(2, '0');
    const secs = String(Math.floor((diffMs % 60000) / 1000)).padStart(2, '0');
    return `${hrs}:${mins}:${secs}`;
  }

  function loadProAndQuotaState() {
    state.isPro = localStorage.getItem(STORAGE_KEYS.PRO) === 'active';

    const today = getTodayKey();
    let storedQuota = null;
    try {
      storedQuota = JSON.parse(localStorage.getItem(STORAGE_KEYS.QUOTA) || 'null');
    } catch (e) {
      storedQuota = null;
    }

    if (!storedQuota || storedQuota.date !== today) {
      state.quotaDate = today;
      state.quotaUsed = 0;
      saveQuotaState();
    } else {
      state.quotaDate = storedQuota.date;
      state.quotaUsed = Number(storedQuota.used) || 0;
    }
  }

  function saveQuotaState() {
    localStorage.setItem(
      STORAGE_KEYS.QUOTA,
      JSON.stringify({
        date: state.quotaDate,
        used: state.quotaUsed
      })
    );
  }

  function getRemainingQuota() {
    const today = getTodayKey();
    if (state.quotaDate !== today) {
      state.quotaDate = today;
      state.quotaUsed = 0;
      saveQuotaState();
    }
    return Math.max(0, DAILY_QUOTA_LIMIT - state.quotaUsed);
  }

  function updateQuotaUI() {
    const remaining = getRemainingQuota();

    dom.quotaBadge.classList.remove('exhausted', 'pro');

    if (state.isPro) {
      dom.quotaBadge.classList.add('pro');
      dom.quotaText.textContent = 'Plano Pro:
