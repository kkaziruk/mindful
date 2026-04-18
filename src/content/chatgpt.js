// chatgpt.js — Prompt Guardian v1.1
// Intercepts prompt submission on chatgpt.com / chat.openai.com
//
// ── DOM SELECTOR NOTES ──────────────────────────────────────────────
// ChatGPT updates its DOM structure frequently. If interception breaks:
//   1. DevTools → inspect the textarea / rich text input
//   2. Inspect the send button (look for data-testid attributes)
//   3. Update getInputEl() and getSendBtn() below accordingly
//
// Last verified: early 2025 (GPT-4o interface)

(function () {
  'use strict';

  let active   = false;   // true while modal is showing
  let enabled  = true;    // mirrors storage — updated on message from popup
  let observer = null;
  let attachedInput = null;
  let attachedBtn   = null;

  // ── Selector helpers ──────────────────────────────────────────────

  function getInputEl() {
    return (
      document.querySelector('#prompt-textarea')                          ||   // MV (2024-2025)
      document.querySelector('div[contenteditable="true"].ProseMirror')  ||
      document.querySelector('div[contenteditable="true"][data-id]')     ||
      document.querySelector('textarea[placeholder*="Message"]')         ||
      document.querySelector('div[contenteditable="true"]')
    );
  }

  function getSendBtn() {
    return (
      document.querySelector('[data-testid="send-button"]')              ||   // primary (2024-2025)
      document.querySelector('button[aria-label="Send message"]')        ||
      document.querySelector('button[aria-label*="Send"]')               ||
      document.querySelector('form button[type="submit"]')
    );
  }

  // ── Text I/O ──────────────────────────────────────────────────────

  function readText(el) {
    return el ? (el.value || el.innerText || el.textContent || '').trim() : '';
  }

  function writeText(el, text) {
    if (!el) return;
    if (el.tagName === 'TEXTAREA') {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')
        .set.call(el, text);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    } else {
      el.focus();
      // execCommand is deprecated but still works in Chrome for contenteditable
      document.execCommand('selectAll', false, null);
      document.execCommand('insertText', false, text);
      if (readText(el) !== text) {
        el.innerText = text;
        el.dispatchEvent(new InputEvent('input', { bubbles: true }));
      }
    }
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
      // Load profile + check enabled state in one round-trip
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
          setTimeout(triggerSend, 120);
        },
        onCancel() {
          active = false;
          PromptGuardian.recordAction('cancelled');
        },
      });

      // Kick off AI analysis — updates modal when it arrives
      const analysis = await PromptGuardian.requestAnalysis(promptText, profile, category);
      PromptGuardianModal.updateAnalysis(analysis);

    } catch (err) {
      console.error('[PromptGuardian/ChatGPT]', err.message);
      PromptGuardianModal.showError(err.message);
      if (err.message === 'Extension context invalidated') {
        // Extension was reloaded — clean up
        observer?.disconnect();
      }
    }
  }

  // Send the original (unmodified) prompt
  function doSend(text) {
    const input = getInputEl();
    writeText(input, text);
    setTimeout(triggerSend, 60);
  }

  // Click the send button while bypassing our listener
  function triggerSend() {
    const btn = getSendBtn();
    if (!btn) return;
    btn.removeEventListener('click', onBtnClick, true);
    btn.click();
    // Re-attach after a short delay so we don't miss the next prompt
    setTimeout(() => btn.addEventListener('click', onBtnClick, true), 900);
  }

  // ── Enabled state sync ────────────────────────────────────────────
  // Listen for messages from the popup toggling the extension

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === 'ENABLED_CHANGED') enabled = msg.enabled;
  });

  // ── MutationObserver — handles React re-mounts ────────────────────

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
    // Read current enabled state from storage
    enabled = await PromptGuardian.isEnabled();
    attach();
    startObserver();
    console.debug('[PromptGuardian] ChatGPT interceptor ready');
  }

  setTimeout(init, document.readyState === 'loading' ? 1800 : 1100);

})();
