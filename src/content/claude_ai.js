// claude_ai.js — Prompt Guardian v1.1
// Intercepts prompt submission on claude.ai
//
// ── DOM SELECTOR NOTES ──────────────────────────────────────────────
// Claude.ai uses a ProseMirror contenteditable editor. If interception breaks:
//   1. DevTools → inspect the chat input area
//   2. Look for contenteditable="true" elements inside a fieldset or form
//   3. Update getInputEl() below
//
// Last verified: early 2025 (claude.ai redesign)

(function () {
  'use strict';

  let active   = false;
  let enabled  = true;
  let observer = null;
  let attachedInput = null;
  let attachedBtn   = null;

  // ── Selectors ──────────────────────────────────────────────────────

  function getInputEl() {
    return (
      document.querySelector('div.ProseMirror[contenteditable="true"]')           ||  // primary (2024-2025)
      document.querySelector('[data-testid="chat-input"]')                         ||
      document.querySelector('fieldset div[contenteditable="true"]')               ||
      document.querySelector('div[contenteditable="true"][class*="ProseMirror"]')  ||
      document.querySelector('div[contenteditable="true"]')                        // last resort
    );
  }

  function getSendBtn() {
    // Try explicit selectors first
    const byAttr = (
      document.querySelector('button[aria-label="Send message"]')  ||
      document.querySelector('[data-testid="send-button"]')
    );
    if (byAttr) return byAttr;

    // Heuristic: find a non-disabled button containing an SVG near the input
    const input = getInputEl();
    if (!input) return null;
    const container = input.closest('fieldset, form, [class*="chat"], [class*="input"]');
    if (!container) return null;
    for (const btn of container.querySelectorAll('button:not([disabled])')) {
      if (btn.querySelector('svg')) return btn;
    }
    return null;
  }

  // ── Text I/O ──────────────────────────────────────────────────────

  function readText(el) {
    return el ? (el.innerText || el.textContent || '').trim() : '';
  }

  function writeText(el, text) {
    if (!el) return;
    el.focus();

    // Attempt execCommand (works in most ProseMirror setups)
    document.execCommand('selectAll', false, null);
    document.execCommand('insertText', false, text);

    // Fallback: direct mutation + synthetic input event
    if (readText(el) !== text) {
      el.innerText = text;
      el.dispatchEvent(new InputEvent('input', { bubbles: true, data: text }));
    }

    // Place cursor at end
    const sel   = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    sel.removeAllRanges();
    sel.addRange(range);
  }

  // ── Attach interceptors ───────────────────────────────────────────

  function attach() {
    const input = getInputEl();
    const btn   = getSendBtn();
    if (!input) return;

    if (input !== attachedInput) {
      attachedInput?.removeEventListener('keydown', onKeydown, true);
      input.addEventListener('keydown', onKeydown, true);
      attachedInput = input;
    }

    if (btn && btn !== attachedBtn) {
      attachedBtn?.removeEventListener('click', onBtnClick, true);
      btn.addEventListener('click', onBtnClick, true);
      attachedBtn = btn;
    }
  }

  // ── Event handlers ─────────────────────────────────────────────────

  function onKeydown(e) {
    if (!enabled || active) return;
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    const text = readText(getInputEl());
    if (PromptGuardian.shouldIntercept(text)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      intercept(text);
    }
  }

  function onBtnClick(e) {
    if (!enabled || active) return;
    const text = readText(getInputEl());
    if (PromptGuardian.shouldIntercept(text)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      intercept(text);
    }
  }

  // ── Core intercept flow ───────────────────────────────────────────

  async function intercept(promptText) {
    if (active) return;
    active = true;

    try {
      const profile  = await PromptGuardian.loadProfile();
      const category = PromptGuardian.classifyPrompt(promptText);
      const envData  = PromptGuardian.getEnvironmentalData(category);

      PromptGuardianModal.show({
        promptText, envData, profile,

        onSendAnyway() {
          active = false;
          PromptGuardian.recordAction('sentAnyway');
          doSend(promptText);
        },
        onUseImproved(improved) {
          active = false;
          PromptGuardian.recordAction('improved');
          writeText(getInputEl(), improved);
          setTimeout(triggerSend, 150);
        },
        onCancel() {
          active = false;
          PromptGuardian.recordAction('cancelled');
        },
      });

      const analysis = await PromptGuardian.requestAnalysis(promptText, profile, category);
      PromptGuardianModal.updateAnalysis(analysis);

    } catch (err) {
      console.error('[PromptGuardian/Claude]', err.message);
      PromptGuardianModal.showError(err.message);
    }
  }

  function doSend(text) {
    writeText(getInputEl(), text);
    setTimeout(triggerSend, 60);
  }

  function triggerSend() {
    const btn = getSendBtn();
    if (!btn) return;
    btn.removeEventListener('click', onBtnClick, true);
    btn.click();
    setTimeout(() => btn.addEventListener('click', onBtnClick, true), 900);
  }

  // ── Enabled state sync ─────────────────────────────────────────────

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === 'ENABLED_CHANGED') enabled = msg.enabled;
  });

  // ── Observer ──────────────────────────────────────────────────────

  function startObserver() {
    observer?.disconnect();
    let debounce = null;
    observer = new MutationObserver(() => {
      if (active) return;
      clearTimeout(debounce);
      debounce = setTimeout(attach, 350);
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  // ── Init ──────────────────────────────────────────────────────────

  async function init() {
    enabled = await PromptGuardian.isEnabled();
    attach();
    startObserver();
    console.debug('[PromptGuardian] Claude.ai interceptor ready');
  }

  setTimeout(init, document.readyState === 'loading' ? 1800 : 1100);

})();
