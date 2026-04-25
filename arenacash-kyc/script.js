/* ============================================================
   ArenaCash KYC Prototype — Interaction Layer
   Navegação entre telas, modais, toasts, upload, validação
   ============================================================ */

// ── Analytics ────────────────────────────────────────────────
// Mock context — em produção, substitua pelos valores reais do usuário autenticado
const MOCK = {
  user_id:            'user_demo',
  kyc_protocol_id:    'KYC-482901',
  attempt_number:     1,
  remaining_attempts: 2,
};

// Mapeamento screen index → screen_name (propriedade obrigatória em eventos multi-tela)
const SCREEN_NAMES = { 1: 'kyc_pending', 2: 'kyc_rejected', 3: 'kyc_resubmit' };

// Mapeamento screen index → nome do evento de visualização de tela ({tela}_screen)
const SCREEN_EVENTS = {
  1: 'kyc_pending_screen',
  2: 'kyc_rejected_screen',
  3: 'kyc_resubmit_screen',
};

// Helper central — em produção, troque o console.log pelo SDK de analytics (Amplitude, Mixpanel, etc.)
function trackEvent(name, props = {}) {
  console.log(`[Analytics] ${name}`, { ...props, _timestamp: new Date().toISOString() });
}

// ── State ────────────────────────────────────────────────────
const state = {
  currentScreen:     1,
  history:           [],        // pilha para back-button
  selectedDoc:       'CNH',
  uploadedFile:      null,
  hasChangedDocType: false,     // para propriedade has_changed_document_type em document_submitted
};

// ── DOM refs ─────────────────────────────────────────────────
const screens      = [1, 2, 3].map(n => document.getElementById(`screen-${n}`));
const navBtns      = document.querySelectorAll('.proto-nav__btn');
const modalOverlay = document.getElementById('modal-overlay');
const modalBody    = document.getElementById('modal-body');
const modalClose   = document.getElementById('modal-close');
const toast        = document.getElementById('toast');
const fileInput    = document.getElementById('file-input');

// ── Navigation ───────────────────────────────────────────────
function goTo(n, pushHistory = true) {
  const prev = state.currentScreen;
  if (prev === n) return;

  const fromEl = document.getElementById(`screen-${prev}`);
  const toEl   = document.getElementById(`screen-${n}`);
  const dir    = n > prev ? 'forward' : 'back';

  if (pushHistory && dir === 'forward') state.history.push(prev);

  fromEl.classList.add(dir === 'forward' ? 'slide-out-left' : 'slide-out-right');

  toEl.style.display = 'flex';
  toEl.classList.add(dir === 'forward' ? 'slide-in-right' : 'slide-in-left');

  setTimeout(() => {
    fromEl.classList.remove('slide-out-left', 'slide-out-right');
    fromEl.style.display = 'none';
    toEl.classList.remove('slide-in-right', 'slide-in-left');
    toEl.classList.add('is-active');
  }, 260);

  state.currentScreen = n;
  updateProtoNav(n);

  // Evento de visualização de tela — denominador do funil KYC
  trackEvent(SCREEN_EVENTS[n], {
    user_id:         MOCK.user_id,
    entry_point:     SCREEN_NAMES[prev],
    kyc_protocol_id: MOCK.kyc_protocol_id,
    attempt_number:  MOCK.attempt_number,
  });

  const body = toEl.querySelector('.screen-body');
  if (body) body.scrollTop = 0;
}

function goBack() {
  // back_button_click — mapeado em todas as 3 telas; screen_name distingue a origem
  trackEvent('back_button_click', {
    user_id:     MOCK.user_id,
    screen_name: SCREEN_NAMES[state.currentScreen],
  });

  if (state.history.length > 0) {
    const prev = state.history.pop();
    goTo(prev, false);
  } else if (state.currentScreen > 1) {
    goTo(state.currentScreen - 1, false);
  } else {
    showToast('Você já está na tela inicial');
  }
}

// ── Proto nav (screen switcher fora do phone — apenas navegação de protótipo) ──
function updateProtoNav(n) {
  navBtns.forEach(btn => {
    btn.classList.toggle('proto-nav__btn--active', Number(btn.dataset.goto) === n);
  });
}

navBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    const target = Number(btn.dataset.goto);
    // [PROTO] — navegação interna do protótipo, não é evento de produto real
    console.log('[PROTO] proto_nav_click', { target_screen: target, _timestamp: new Date().toISOString() });
    state.history = [];
    goTo(target, false);
  });
});

// ── Bottom nav (ícones Home / Investir / Conta / Perfil) ─────
// bottom_nav_click — mapeado nas 3 telas; destination e screen_name distinguem contexto
const DEST_MAP = { home: 'home', investir: 'invest', conta: 'conta', perfil: 'perfil' };

document.querySelectorAll('.bottom-nav .nav-item').forEach(item => {
  item.addEventListener('click', () => {
    const label       = item.querySelector('.nav-item__label')?.textContent?.trim().toLowerCase() || '';
    const destination = DEST_MAP[label] || label;
    trackEvent('bottom_nav_click', {
      user_id:     MOCK.user_id,
      screen_name: SCREEN_NAMES[state.currentScreen],
      destination,
    });
  });
});

// ── Clock (live time in status bars) ─────────────────────────
function updateClocks() {
  const now = new Date();
  const h   = String(now.getHours()).padStart(2, '0');
  const m   = String(now.getMinutes()).padStart(2, '0');
  document.querySelectorAll('[data-clock]').forEach(el => {
    el.textContent = `${h}:${m}`;
  });
}
updateClocks();
setInterval(updateClocks, 30_000);

// ── Toast ─────────────────────────────────────────────────────
let toastTimer;
function showToast(msg, duration = 3000) {
  clearTimeout(toastTimer);
  toast.textContent = msg;
  toast.classList.add('toast--visible');
  toastTimer = setTimeout(() => toast.classList.remove('toast--visible'), duration);
}

// ── Modal ─────────────────────────────────────────────────────
function openModal(html) {
  modalBody.innerHTML = html;
  modalOverlay.classList.add('modal-overlay--visible');
  modalClose.focus();

  // Wires action buttons inside the modal
  modalBody.querySelectorAll('[data-modal-action]').forEach(btn => {
    btn.addEventListener('click', () => handleModalAction(btn.dataset.modalAction));
  });

  // support_channel_click — clique nos canais WhatsApp / E-mail dentro do modal de suporte
  // Não mapeado no mapeamento_eventos_kyc.md; segue padrão {objeto}_{ação} do guia ArenaCash
  modalBody.querySelectorAll('.modal-option').forEach(link => {
    link.addEventListener('click', () => {
      const channel = link.querySelector('.modal-option__label')?.textContent?.trim().toLowerCase() || 'unknown';
      trackEvent('support_channel_click', {
        user_id:         MOCK.user_id,
        screen_name:     SCREEN_NAMES[state.currentScreen],
        kyc_protocol_id: MOCK.kyc_protocol_id,
        channel,
      });
    });
  });
}

// closeModal recebe um `trigger` para distinguir gestos do usuário de fechamentos programáticos.
// Apenas gestos explícitos do usuário disparam modal_closed — fechamentos via handleModalAction não disparam.
function closeModal(trigger = 'programmatic') {
  if (trigger !== 'programmatic') {
    // modal_closed — não mapeado no mapeamento_eventos_kyc.md; segue padrão {objeto}_{estado}
    trackEvent('modal_closed', {
      user_id:     MOCK.user_id,
      screen_name: SCREEN_NAMES[state.currentScreen],
      trigger,     // 'x_button' | 'backdrop' | 'escape_key'
    });
  }
  modalOverlay.classList.remove('modal-overlay--visible');
}

function handleModalAction(action) {
  closeModal(); // programático — não loga modal_closed
  if (action === 'goto-1') {
    // track_analysis_click — botão "Acompanhar análise" no modal de sucesso
    // Não mapeado no mapeamento_eventos_kyc.md; segue padrão {objeto}_{ação}
    trackEvent('track_analysis_click', {
      user_id:         MOCK.user_id,
      kyc_protocol_id: MOCK.kyc_protocol_id,
    });
    state.history = [];
    goTo(1, false);
  }
}

// Botão X do modal
modalClose.addEventListener('click', () => closeModal('x_button'));

// Clique fora do modal (backdrop)
modalOverlay.addEventListener('click', e => {
  if (e.target === modalOverlay) closeModal('backdrop');
});

// Tecla Escape
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeModal('escape_key');
});

// ── Modal templates ───────────────────────────────────────────
const MODALS = {
  support: `
    <div class="modal-icon modal-icon--info">
      <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
    </div>
    <h2 class="modal-title" id="modal-title">Falar com o suporte</h2>
    <p class="modal-body-text">Nossa equipe está disponível de segunda a sexta, das 9h às 18h.</p>
    <div class="modal-options">
      <a class="modal-option" href="#">
        <div class="modal-option__icon modal-option__icon--green">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>
        </div>
        <div class="modal-option__text">
          <span class="modal-option__label">WhatsApp</span>
          <span class="modal-option__sub">(11) 91234-5678 · Resposta em até 2h</span>
        </div>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#D1D1D1" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
      </a>
      <a class="modal-option" href="#">
        <div class="modal-option__icon modal-option__icon--red">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>
        </div>
        <div class="modal-option__text">
          <span class="modal-option__label">E-mail</span>
          <span class="modal-option__sub">kyc@arenacash.com.br · Até 24h</span>
        </div>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#D1D1D1" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
      </a>
    </div>
    <p class="modal-protocol">Protocolo #KYC-482901 — mencione ao contatar o suporte.</p>`,

  success: `
    <div class="modal-icon modal-icon--success">
      <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>
    </div>
    <h2 class="modal-title" id="modal-title">Documento enviado!</h2>
    <p class="modal-body-text">Recebemos a foto da sua <span id="modal-doc-type">CNH</span>. A análise leva até <strong>24 horas</strong> — você será notificado quando estiver pronto.</p>
    <div class="modal-info-row">
      <span>Protocolo</span><span>#KYC-482901</span>
    </div>
    <div class="modal-info-row">
      <span>Prazo</span><span>até 28 abr, 9:41</span>
    </div>
    <button class="btn-primary" data-modal-action="goto-1" style="margin-top:8px">Acompanhar análise</button>`,
};

// ── Upload interaction ────────────────────────────────────────
const uploadArea  = document.getElementById('upload-area');
const uploadTitle = document.getElementById('upload-title');
const uploadHint  = document.getElementById('upload-hint');
const uploadError = document.getElementById('upload-error');

function setUploadSelected(file) {
  state.uploadedFile = file;
  uploadArea.classList.add('upload-area--selected');
  uploadError.style.display = 'none';

  const name = file ? file.name : 'foto-documento.jpg';
  const size = file ? `${(file.size / 1024).toFixed(0)} KB` : '248 KB';

  uploadTitle.innerHTML = `
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1FA05B" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;margin-right:6px"><path d="M20 6L9 17l-5-5"/></svg>
    Foto selecionada`;
  uploadHint.textContent = `${name} · ${size}`;
}

function clearUpload() {
  state.uploadedFile = null;
  uploadArea.classList.remove('upload-area--selected');
  uploadTitle.textContent = 'Toque para fotografar';
  uploadHint.innerHTML = 'JPG ou PNG · Máximo 10 MB<br>Resolução mínima: 720px';
}

uploadArea.addEventListener('click', () => {
  uploadError.style.display = 'none';
  if (state.uploadedFile) {
    clearUpload();
    showToast('Foto removida. Selecione outra.');
    // document_upload_cleared — não mapeado no mapeamento_eventos_kyc.md; segue padrão {objeto}_{estado}
    trackEvent('document_upload_cleared', {
      user_id:         MOCK.user_id,
      kyc_protocol_id: MOCK.kyc_protocol_id,
      document_type:   state.selectedDoc,
    });
  } else {
    // document_upload_click — mapeado na Tela 3
    trackEvent('document_upload_click', {
      user_id:         MOCK.user_id,
      kyc_protocol_id: MOCK.kyc_protocol_id,
      document_type:   state.selectedDoc,
    });
    fileInput.click();
  }
});

uploadArea.addEventListener('keydown', e => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    uploadArea.click();
  }
});

fileInput.addEventListener('change', () => {
  const file = fileInput.files[0];
  if (file) {
    setUploadSelected(file);
    fileInput.value = ''; // reset so same file can be re-selected
  }
});

// Drag-and-drop support
uploadArea.addEventListener('dragover', e => {
  e.preventDefault();
  uploadArea.classList.add('upload-area--dragover');
});
uploadArea.addEventListener('dragleave', () => {
  uploadArea.classList.remove('upload-area--dragover');
});
uploadArea.addEventListener('drop', e => {
  e.preventDefault();
  uploadArea.classList.remove('upload-area--dragover');
  const file = e.dataTransfer.files[0];
  if (file && file.type.startsWith('image/')) {
    setUploadSelected(file);
  } else {
    showToast('Use uma imagem JPG ou PNG.');
  }
});

// ── Doc pill selector ─────────────────────────────────────────
document.getElementById('doc-type-group').addEventListener('click', e => {
  const pill = e.target.closest('[data-action="select-doc"]');
  if (!pill) return;

  const previousDoc = state.selectedDoc;
  const selectedDoc = pill.dataset.doc;

  if (previousDoc === selectedDoc) return; // sem mudança real, não dispara evento

  document.querySelectorAll('[data-action="select-doc"]').forEach(p =>
    p.classList.remove('doc-pill--active')
  );
  pill.classList.add('doc-pill--active');
  state.selectedDoc      = selectedDoc;
  state.hasChangedDocType = true;

  // document_type_changed — mapeado na Tela 3
  trackEvent('document_type_changed', {
    user_id:                MOCK.user_id,
    previous_document_type: previousDoc,
    selected_document_type: selectedDoc,
    kyc_protocol_id:        MOCK.kyc_protocol_id,
  });

  if (state.uploadedFile) {
    clearUpload();
    showToast(`Tipo alterado para ${state.selectedDoc}. Reenvie a foto.`);
  }
});

// ── Submit with validation ────────────────────────────────────
function handleSubmit() {
  if (!state.uploadedFile) {
    uploadError.style.display = 'flex';
    uploadArea.classList.add('upload-area--error');
    uploadArea.scrollIntoView({ behavior: 'smooth', block: 'center' });

    // document_submit_error — não mapeado no mapeamento_eventos_kyc.md; segue padrão {objeto}_{estado}
    trackEvent('document_submit_error', {
      user_id:         MOCK.user_id,
      kyc_protocol_id: MOCK.kyc_protocol_id,
      document_type:   state.selectedDoc,
      error_type:      'missing_photo',
    });

    uploadArea.addEventListener('click', () => {
      uploadArea.classList.remove('upload-area--error');
    }, { once: true });
    return;
  }

  uploadError.style.display = 'none';

  const btn = document.querySelector('#screen-3 [data-action="submit"]');
  btn.textContent = 'Enviando…';
  btn.disabled    = true;

  // document_submitted — mapeado na Tela 3; has_changed_document_type permite A/B com conversão
  trackEvent('document_submitted', {
    user_id:                   MOCK.user_id,
    kyc_protocol_id:           MOCK.kyc_protocol_id,
    document_type:             state.selectedDoc,
    attempt_number:            MOCK.attempt_number,
    has_changed_document_type: state.hasChangedDocType,
  });

  setTimeout(() => {
    btn.textContent = 'Enviar para análise';
    btn.disabled    = false;

    const modal = MODALS.success.replace(
      `<span id="modal-doc-type">CNH</span>`,
      `<span id="modal-doc-type">${state.selectedDoc}</span>`
    );
    openModal(modal);
  }, 1400);
}

// ── Notify email (screen 1) ───────────────────────────────────
function handleNotifyEmail() {
  // notify_email_click — mapeado na Tela 1
  trackEvent('notify_email_click', {
    user_id:         MOCK.user_id,
    kyc_protocol_id: MOCK.kyc_protocol_id,
  });
  showToast('Abrindo e-mail… (simulado)');
}

// ── Global action dispatcher ──────────────────────────────────
document.addEventListener('click', e => {
  const el = e.target.closest('[data-action]');
  if (!el) return;

  switch (el.dataset.action) {
    case 'back':
      goBack(); // back_button_click é disparado dentro de goBack()
      break;

    case 'goto-3':
      // resubmit_document_click — mapeado na Tela 2
      trackEvent('resubmit_document_click', {
        user_id:            MOCK.user_id,
        kyc_protocol_id:    MOCK.kyc_protocol_id,
        rejection_reason:   'glare_on_document',
        remaining_attempts: MOCK.remaining_attempts,
      });
      goTo(3);
      break;

    case 'support':
      // support_click — mapeado nas Telas 1, 2 e 3; screen_name distingue a origem
      trackEvent('support_click', {
        user_id:         MOCK.user_id,
        screen_name:     SCREEN_NAMES[state.currentScreen],
        kyc_protocol_id: MOCK.kyc_protocol_id,
      });
      openModal(MODALS.support);
      break;

    case 'notify-email':
      handleNotifyEmail(); // notify_email_click é disparado dentro de handleNotifyEmail()
      break;

    case 'submit':
      handleSubmit(); // document_submitted ou document_submit_error disparados dentro de handleSubmit()
      break;

    case 'defer':
      // defer_photo_click — mapeado na Tela 3
      trackEvent('defer_photo_click', {
        user_id:         MOCK.user_id,
        kyc_protocol_id: MOCK.kyc_protocol_id,
        attempt_number:  MOCK.attempt_number,
      });
      showToast('Tudo salvo. Você pode retomar quando quiser.');
      goBack();
      break;

    // select-doc e upload são tratados pelos listeners dedicados acima
  }
});

// ── Init ──────────────────────────────────────────────────────
(function init() {
  screens.forEach((el, i) => {
    if (i === 0) {
      el.style.display = 'flex';
      el.classList.add('is-active');
    } else {
      el.style.display = 'none';
    }
  });
  updateProtoNav(1);

  // kyc_pending_screen — visualização inicial; entry_point 'app_open' indica abertura direta
  trackEvent('kyc_pending_screen', {
    user_id:         MOCK.user_id,
    entry_point:     'app_open',
    kyc_protocol_id: MOCK.kyc_protocol_id,
    attempt_number:  MOCK.attempt_number,
  });
})();
