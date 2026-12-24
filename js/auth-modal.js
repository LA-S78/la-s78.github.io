/**
 * js/auth-modal.js
 * Unified Proposal & Deferred Authentication Engine for Last Asylum Tools
 */

// Escape data before putting it into HTML (see js/escape-html.js).
const esc = (value) => window.escapeHtml(value);
// The pop-up's text in the page's language (proposals.* in _data/<lang>/tools.yml, js/i18n.js).
const t = (key, vars) => window.t(`proposals.${key}`, vars);

const STASH_KEY = 'la_pending_proposal_stash';

// Who may send proposals (checked again by the server): R4 and R5 leaders, and Stewards.
const PROPOSAL_ROLES = ['R4', 'R5'];

/** True if the stored login pass exists and hasn't expired (the server checks the signature). */
function loginPassIsUsable(pass) {
  try {
    const data = JSON.parse(atob(pass.split('.')[0].replace(/-/g, '+').replace(/_/g, '/')));
    return data.kind === 'session' && Number(data.exp) > Date.now() + 60 * 1000;
  } catch {
    return false;
  }
}

// ============================================================================
// 1. DYNAMIC MODAL INJECTION & STYLING
// ============================================================================

function ensureModalDOM() {
  if (document.getElementById('proposal-dialog')) return;

  const modalHtml = `
    <dialog id="proposal-dialog" class="auth-modal">
      <div class="auth-modal-frame">
        <div class="auth-modal-header">
          <div class="auth-modal-title-wrap">
            <span class="auth-modal-icon" aria-hidden="true"></span>
            <h3 id="auth-modal-title" class="auth-modal-title">${esc(t('title'))}</h3>
          </div>
          <button type="button" class="auth-modal-close" id="auth-modal-close-btn" aria-label="${esc(t('close'))}">&times;</button>
        </div>

        <div class="auth-modal-body">
          <div id="auth-modal-user-strip" class="auth-user-strip">
            <!-- Injected dynamically based on auth status -->
          </div>

          <div class="auth-modal-section">
            <label class="auth-modal-label">${esc(t('summary'))}</label>
            <div id="auth-modal-diff-summary" class="auth-diff-box">
              <!-- Diff list injected here -->
            </div>
          </div>

          <div class="auth-modal-section">
            <label for="auth-modal-notes" class="auth-modal-label">${esc(t('notes'))}</label>
            <textarea 
              id="auth-modal-notes" 
              class="auth-modal-textarea" 
              placeholder="${esc(t('notes_placeholder'))}"
              rows="3"
              maxlength="500"
            ></textarea>
          </div>

          <div id="auth-modal-error" class="auth-modal-error hidden"></div>
        </div>

        <div class="auth-modal-footer">
          <button type="button" class="btn-modal-cancel" id="auth-modal-cancel-btn">${esc(window.t('common.cancel'))}</button>
          <button type="button" class="btn-modal-action" id="auth-modal-action-btn">
            <span id="auth-btn-spinner" class="spinner hidden"></span>
            <span id="auth-btn-text">${esc(t('transmit'))}</span>
          </button>
        </div>
      </div>
    </dialog>
  `;

  document.body.insertAdjacentHTML('beforeend', modalHtml);

  // Bind close buttons
  const dialog = document.getElementById('proposal-dialog');
  document.getElementById('auth-modal-close-btn')?.addEventListener('click', () => closeModal());
  document.getElementById('auth-modal-cancel-btn')?.addEventListener('click', () => closeModal());

  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) closeModal();
  });
}

function closeModal() {
  const dialog = document.getElementById('proposal-dialog');
  if (dialog && typeof dialog.close === 'function') {
    if (window.closeDialogGracefully) {
      window.closeDialogGracefully(dialog);
    } else {
      dialog.close();
    }
  }
}

// ============================================================================
// 2. STASH & RETRIEVE (LOCALSTORAGE PERSISTENCE)
// ============================================================================

export function stashProposalDraft(type, payload, diffSummaryHtml = '') {
  try {
    const data = {
      type,
      payload,
      diffSummaryHtml,
      timestamp: Date.now(),
      path: window.location.pathname + window.location.search + window.location.hash,
    };
    localStorage.setItem(STASH_KEY, JSON.stringify(data));
  } catch (err) {
    console.warn('Failed to stash proposal in localStorage:', err);
  }
}

export function getStashedProposal() {
  try {
    const raw = localStorage.getItem(STASH_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    // Discard drafts older than 24 hours
    if (Date.now() - data.timestamp > 24 * 60 * 60 * 1000) {
      clearStashedProposal();
      return null;
    }
    return data;
  } catch (e) {
    return null;
  }
}

export function clearStashedProposal() {
  localStorage.removeItem(STASH_KEY);
}

// ============================================================================
// 3. CORE SUBMISSION ENGINE
// ============================================================================

/**
 * Triggers the unified submission flow.
 * Handles auth gating, deferred OAuth login, and direct API transmission.
 */
export async function submitProposalWithAuth({
  type, // 'map' | 'rewards' | 'alliance'
  title = t('title'),
  icon = 'crown', // the line icon beside the title (_data/ui_icons.yml)
  payload, // Object matching proposal schema
  diffSummaryHtml = `<p>${esc(t('pending_shifts'))}</p>`,
  onSuccess = () => {},
  onError = () => {},
}) {
  ensureModalDOM();

  const dialog = document.getElementById('proposal-dialog');
  const modalTitle = document.getElementById('auth-modal-title');
  const userStrip = document.getElementById('auth-modal-user-strip');
  const diffBox = document.getElementById('auth-modal-diff-summary');
  const notesInput = document.getElementById('auth-modal-notes');
  const errorBox = document.getElementById('auth-modal-error');
  const actionBtn = document.getElementById('auth-modal-action-btn');
  const btnText = document.getElementById('auth-btn-text');
  const btnSpinner = document.getElementById('auth-btn-spinner');

  // Populate static fields
  modalTitle.textContent = title;
  const iconBox = dialog.querySelector('.auth-modal-icon');
  if (iconBox) iconBox.innerHTML = window.uiIcon ? window.uiIcon(icon, 'solo') : '';
  diffBox.innerHTML = diffSummaryHtml; // HTML built by the caller; callers must escape data in it
  notesInput.value = payload.notes || '';
  errorBox.classList.add('hidden');
  errorBox.textContent = '';

  const currentUser = localStorage.getItem('auth-username');
  const currentAvatar = localStorage.getItem('auth-avatar');
  const currentRole = localStorage.getItem('auth-role') || 'public';
  const currentAlliance = localStorage.getItem('auth-alliance');

  const loginPass = localStorage.getItem('auth-session');
  const isSteward = localStorage.getItem('auth-steward') === 'true';

  // A valid login pass is needed to send (older logins without one must log in once more).
  const isAuthenticated = Boolean(
    currentUser && currentRole !== 'public' && loginPassIsUsable(loginPass || ''),
  );
  const canSend = isAuthenticated && (PROPOSAL_ROLES.includes(currentRole) || isSteward);
  // 'send' | 'login' | 'leaders-only'
  let mode = !isAuthenticated ? 'login' : canSend ? 'send' : 'leaders-only';

  function showSignedIn(noteHtml = '') {
    userStrip.innerHTML = `
      <div class="auth-logged-in">
        <img src="${esc(currentAvatar || '/images/default-avatar.png')}" class="auth-avatar-mini" alt="${esc(t('user_avatar'))}" />
        <div class="auth-user-meta">
          <span class="auth-username-label">${window.th('proposals.submitting_as', { name: `<strong>${esc(currentUser)}</strong>` })}</span>
          <span class="auth-badge-role ${esc(currentRole.toLowerCase())}">${esc(currentRole.toUpperCase())}${currentAlliance ? ` • [${esc(currentAlliance)}]` : ''}</span>
        </div>
      </div>
      ${noteHtml}
    `;
  }

  function showLogin(reason) {
    mode = 'login';
    userStrip.innerHTML = `
      <div class="auth-guest-notice">
        <span class="auth-guest-icon">${window.uiIcon ? window.uiIcon('warning', 'warn') : ''}</span>
        <div>
          <strong>${esc(t('auth_required'))}</strong>
          <p>${esc(reason || t('auth_reason'))}</p>
        </div>
      </div>
    `;
    actionBtn.disabled = false;
    btnText.textContent = t('log_in');
    actionBtn.onclick = () => {
      // Stash draft and payload first; the proposal reopens after logging in.
      payload.notes = notesInput.value.trim();
      stashProposalDraft(type, payload, diffSummaryHtml);

      // Trigger OAuth redirect
      if (typeof window.triggerDiscordLogin === 'function') {
        window.triggerDiscordLogin();
      } else {
        window.siteDialog.notice(t('oauth_unreachable'), { tone: 'bad' });
      }
    };
  }

  if (mode === 'send') {
    showSignedIn();
    actionBtn.disabled = false;
    btnText.textContent = t('transmit_discord');
    actionBtn.onclick = async () => {
      await performTransmission();
    };
  } else if (mode === 'leaders-only') {
    showSignedIn(`<p class="auth-modal-note">${esc(t('leaders_only_note'))}</p>`);
    actionBtn.disabled = true;
    btnText.textContent = t('leaders_only');
    actionBtn.onclick = null;
  } else {
    showLogin(currentUser && currentRole !== 'public' ? t('login_expired') : '');
  }

  dialog.showModal();

  async function performTransmission() {
    setLoading(true);
    errorBox.classList.add('hidden');

    try {
      payload.notes = notesInput.value.trim();
      payload.submittedBy = currentUser || 'Anonymous'; // display only; the server uses the login pass
      payload.type = type;

      const res = await fetch('/api/proposal', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('auth-session') || ''}`,
        },
        body: JSON.stringify(payload),
      });

      const resData = await res.json().catch(() => ({}));

      if (res.status === 401 && resData.code === 'login_required') {
        // The pass is missing, expired or no longer valid: log in again, then resume.
        localStorage.removeItem('auth-session');
        window.renderIdentityPill?.(); // header pill now shows "Expired"
        showLogin(resData.error);
        return;
      }
      if (!res.ok) {
        throw new Error(resData.error || t('server_error', { status: res.status }));
      }

      clearStashedProposal();
      // (a map plan is cleared by its own onSuccess: the right season's, and not a session's
      // board, which isn't saved on the device)
      closeModal();
      window.siteDialog.notice(t('transmitted'), { tone: 'good' });
      onSuccess(resData);
    } catch (err) {
      console.error('Proposal dispatch error:', err);
      errorBox.innerHTML = (window.uiIcon ? window.uiIcon('cross', 'bad') : '') + esc(err.message);
      errorBox.classList.remove('hidden');
      onError(err);
    } finally {
      setLoading(false);
    }
  }

  function setLoading(isLoading) {
    actionBtn.disabled = isLoading;
    btnSpinner.classList.toggle('hidden', !isLoading);
    if (isLoading) {
      btnText.textContent = t('transmitting');
    } else if (mode === 'send') {
      btnText.textContent = t('transmit_discord');
    } else if (mode === 'login') {
      btnText.textContent = t('log_in');
    }
  }
}

// ============================================================================
// 4. AUTO-RESUME LISTENER (TURBO / PAGE-LOAD)
// ============================================================================

/**
 * Checks if a pending proposal was stashed before an OAuth redirect and prompts to resume.
 */
export function checkAndResumePendingProposal(handlers = {}) {
  const stashed = getStashedProposal();
  if (!stashed) return;

  const currentUser = localStorage.getItem('auth-username');
  const currentRole = localStorage.getItem('auth-role') || 'public';

  // If user has returned and is authenticated
  if (currentUser && currentRole !== 'public') {
    const handler = handlers[stashed.type];

    // Allow tool-specific reconciliation if registered
    if (handler && typeof handler.onResumed === 'function') {
      handler.onResumed(stashed);
    } else {
      // Default: Pop modal immediately for final confirmation
      setTimeout(() => {
        // Offered once (2026-12-24): the draft stayed stashed until it was sent, so closing
        // this brought it back on every page for a day, one tap from sending an old proposal.
        // (Pressing "Log in" inside it stashes it again.)
        clearStashedProposal();
        submitProposalWithAuth({
          type: stashed.type,
          title: t('resume', { type: stashed.type.toUpperCase() }),
          payload: stashed.payload,
          diffSummaryHtml: stashed.diffSummaryHtml || `<p>${esc(t('draft_restored'))}</p>`,
          onSuccess: () => clearStashedProposal(),
        });
      }, 350);
    }
  }
}

// Automatic check on Turbo load
if (typeof document !== 'undefined') {
  document.addEventListener('turbo:load', () => checkAndResumePendingProposal());
  document.addEventListener('DOMContentLoaded', () => checkAndResumePendingProposal());
}
