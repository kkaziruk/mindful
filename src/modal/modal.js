// modal.js — Prompt Guardian v1.1
// Injects bundled fonts, builds the intervention modal, manages all state.
// Loaded after shared_utils.js, before the site-specific interceptor.

(function () {
  'use strict';

  // ── Font injection ──────────────────────────────────────────────────
  // Content-script CSS cannot resolve relative font URLs.
  // We inject @font-face rules via JS using chrome.runtime.getURL().

  function injectFonts() {
    if (document.getElementById('pg-fonts')) return;
    const base  = chrome.runtime.getURL('src/fonts/');
    const faces = [
      ['DM Serif Display', 400, 'normal',  'dm-serif-400.woff2'],
      ['DM Serif Display', 400, 'italic',  'dm-serif-400-italic.woff2'],
      ['DM Mono',          400, 'normal',  'dm-mono-400.woff2'],
      ['DM Mono',          500, 'normal',  'dm-mono-500.woff2'],
      ['Instrument Sans',  400, 'normal',  'instrument-sans-400.woff2'],
      ['Instrument Sans',  400, 'italic',  'instrument-sans-400-italic.woff2'],
      ['Instrument Sans',  500, 'normal',  'instrument-sans-500.woff2'],
      ['Instrument Sans',  600, 'normal',  'instrument-sans-600.woff2'],
    ];
    const css = faces.map(([fam, wt, sty, file]) =>
      `@font-face{font-family:'${fam}';font-weight:${wt};font-style:${sty};` +
      `src:url('${base}${file}') format('woff2');font-display:swap;}`
    ).join('');
    const s = document.createElement('style');
    s.id = 'pg-fonts';
    s.textContent = css;
    (document.head || document.documentElement).appendChild(s);
  }

  // ── Module state ────────────────────────────────────────────────────
  let hostEl    = null;
  let callbacks = null;
  let currentImprovedText = '';

  // ── Environmental scale context messages ────────────────────────────

  function scaleContext(bar) {
    if (bar >= 0.85) return 'This request category drives some of the highest per-query energy costs in AI. At scale, usage like this places measurable strain on power grids — data centers already exceed the electricity consumption of many mid-sized nations.';
    if (bar >= 0.60) return 'High-compute requests like this contribute disproportionately to AI infrastructure load. A single query is small — but this category scales to significant energy and water costs across millions of users.';
    if (bar >= 0.30) return 'Even moderate AI inference has a real footprint. Globally, AI inference energy use is doubling roughly every 18 months.';
    return 'Light queries like this are on the lower end of AI compute cost — though the aggregate infrastructure still runs continuously.';
  }

  // ── HTML builder ────────────────────────────────────────────────────

  function buildHTML(promptText, envData, profile) {
    const PG     = window.PromptGuardian;
    const energy = PG.formatEnergy(envData.energyWh);
    const water  = PG.formatWater(envData.waterMl);
    const equiv  = PG.getEnergyEquivalent(envData.energyWh);
    const ctx    = scaleContext(envData.bar);
    const icon   = envData.bar >= 0.60 ? '⚡' : '💡';

    const careerTitle = profile?.major
      ? `Career Relevance &mdash; <em>${esc(profile.major)}</em>`
      : 'Career Relevance';

    return `<div id="pg-overlay" role="dialog" aria-modal="true" aria-label="Prompt Guardian — pre-send analysis">
  <div id="pg-modal">

    <div id="pg-header">
      <div id="pg-hl">
        <div class="pg-logo">🛡</div>
        <span class="pg-name">Prompt <strong>Guardian</strong></span>
      </div>
      <div id="pg-hr">
        <span class="pg-nd-wordmark">Notre Dame</span>
        <span class="pg-tag">Intercepted</span>
        <button class="pg-x" id="pg-close" aria-label="Cancel and dismiss">✕</button>
      </div>
    </div>

    <div id="pg-prompt-strip">
      <div class="pg-micro">Your prompt</div>
      <div id="pg-prompt-preview">${esc(promptText)}</div>
    </div>

    <div id="pg-body">

      <!-- § Environmental Cost -->
      <section class="pg-s" id="pg-s-env">
        <div class="pg-sh">
          <div class="pg-si" style="background:#d1fae5">🌍</div>
          <span class="pg-sl">Environmental Cost</span>
        </div>

        <div class="pg-brow">
          <span class="pg-blabel" style="color:${envData.color}">${esc(envData.label)}</span>
          <span class="pg-btokens">${esc(envData.tokens)} tokens</span>
        </div>
        <div class="pg-btrack"><div id="pg-bfill" class="pg-bfill" style="background:${envData.color}"></div></div>

        <div class="pg-sgrid">
          <div class="pg-sc"><div class="pg-sv">${energy}</div><div class="pg-sk">Energy</div></div>
          <div class="pg-sc"><div class="pg-sv">${water}</div><div class="pg-sk">Cooling Water</div></div>
          <div class="pg-sc"><div class="pg-sv">${envData.co2g}g</div><div class="pg-sk">CO₂ est.</div></div>
          <div class="pg-sc"><div class="pg-sv pg-sv-sm">${equiv}</div><div class="pg-sk">Equivalent</div></div>
        </div>

        <div class="pg-ctx">
          <span class="pg-ctx-icon">${icon}</span>
          <span>${ctx}</span>
        </div>
      </section>

      <!-- § Safety -->
      <section class="pg-s" id="pg-s-safety">
        <div class="pg-sh">
          <div class="pg-si" style="background:#fef9c3">🔍</div>
          <span class="pg-sl">AI Safety Classification</span>
        </div>
        <div id="pg-badge" class="pg-badge pg-badge-safe">
          <span class="pg-bdot"></span>
          <span id="pg-badge-label">Analyzing…</span>
        </div>
        <div id="pg-safety-exp" class="pg-body-text pg-loading">Evaluating prompt content…</div>
        <div id="pg-safety-act" class="pg-safety-act"></div>
      </section>

      <!-- § Rewrite -->
      <section class="pg-s" id="pg-s-rewrite">
        <div class="pg-sh">
          <div class="pg-si" style="background:#dbeafe">✏️</div>
          <span class="pg-sl">Learning-Oriented Rewrite</span>
          <button class="pg-copy-btn" id="pg-copy-btn" title="Copy improved prompt" style="display:none">Copy</button>
        </div>
        <div id="pg-improved" class="pg-improved pg-loading">Generating learning-oriented version…</div>
        <div id="pg-rationale" class="pg-rationale"></div>
      </section>

      <!-- § Career -->
      <section class="pg-s" id="pg-s-career">
        <div class="pg-sh">
          <div class="pg-si" style="background:#ede9fe">🎓</div>
          <span class="pg-sl">${careerTitle}</span>
        </div>
        <div id="pg-career" class="pg-body-text pg-loading">Connecting to your field…</div>
      </section>

      <!-- § Understanding Check -->
      <section class="pg-s pg-s-last" id="pg-s-check">
        <div class="pg-sh">
          <div class="pg-si" style="background:#fce7f3">💡</div>
          <span class="pg-sl">Understanding Check</span>
        </div>
        <div id="pg-question" class="pg-question pg-loading" style="font-family:'Instrument Sans',sans-serif;font-size:12px;color:rgba(255,255,255,0.4)">
          Generating comprehension question…
        </div>
        <div class="pg-question-hint">Answer this before sending — it means you understand what you're asking.</div>
      </section>

    </div>

    <div id="pg-footer">
      <button class="pg-btn pg-btn-use" id="pg-btn-use" disabled>↑ Use improved prompt</button>
      <button class="pg-btn pg-btn-send" id="pg-btn-send">Send anyway</button>
      <button class="pg-btn pg-btn-cancel" id="pg-btn-cancel">Cancel</button>
    </div>

  </div>
</div>`;
  }

  // ── Show ────────────────────────────────────────────────────────────

  function show(opts) {
    injectFonts();
    dismiss();   // clean up any stale modal

    const { promptText, envData, profile, onSendAnyway, onUseImproved, onCancel } = opts;
    callbacks = { onSendAnyway, onUseImproved, onCancel };

    // Create host element
    hostEl = document.createElement('div');
    hostEl.id = 'pg-host';
    hostEl.innerHTML = buildHTML(promptText, envData, profile);
    document.body.appendChild(hostEl);

    // Animate bar on next frame
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const fill = document.getElementById('pg-bfill');
      if (fill) fill.style.width = Math.round(envData.bar * 100) + '%';
    }));

    // No-profile notice
    if (!profile?.major) {
      const notice = document.createElement('div');
      notice.className = 'pg-notice pg-notice-info';
      notice.textContent = '💡 Add your major via the Prompt Guardian popup for personalized career analysis.';
      document.getElementById('pg-body')?.prepend(notice);
    }

    // Wire footer buttons
    id('pg-btn-use').addEventListener('click', onUseClick);
    id('pg-btn-send').addEventListener('click', () => { dismiss(); onSendAnyway(); });
    id('pg-btn-cancel').addEventListener('click', () => { dismiss(); onCancel(); });
    id('pg-close').addEventListener('click', () => { dismiss(); onCancel(); });

    // Copy improved prompt button
    id('pg-copy-btn')?.addEventListener('click', () => {
      if (currentImprovedText) {
        navigator.clipboard.writeText(currentImprovedText).then(() => {
          const btn = id('pg-copy-btn');
          if (btn) { btn.textContent = 'Copied!'; setTimeout(() => { btn.textContent = 'Copy'; }, 1800); }
        }).catch(() => {});
      }
    });

    // Click-outside dismiss
    id('pg-overlay')?.addEventListener('click', (e) => {
      if (e.target.id === 'pg-overlay') { dismiss(); onCancel(); }
    });

    document.addEventListener('keydown', onEsc);
  }

  function onUseClick() {
    if (!currentImprovedText) return;
    const saved = currentImprovedText;
    dismiss();
    callbacks?.onUseImproved(saved);
  }

  function onEsc(e) {
    if (e.key === 'Escape') { dismiss(); callbacks?.onCancel(); }
  }

  // ── Update with analysis ────────────────────────────────────────────

  function updateAnalysis(a) {
    if (!hostEl) return;

    // Safety
    const badgeEl = id('pg-badge');
    const labelEl = id('pg-badge-label');
    const expEl   = id('pg-safety-exp');
    const actEl   = id('pg-safety-act');

    if (badgeEl && labelEl && a.safetyLabel) {
      const cls = { 'SAFE': 'pg-badge-safe', 'CAUTION': 'pg-badge-caution', 'NOT RECOMMENDED': 'pg-badge-danger' };
      badgeEl.className = 'pg-badge ' + (cls[a.safetyLabel] || 'pg-badge-safe');
      labelEl.textContent = a.safetyLabel;
    }
    if (expEl && a.safetyExplanation) {
      expEl.classList.remove('pg-loading');
      expEl.textContent = a.safetyExplanation;
    }
    if (actEl && a.safetyAction) {
      actEl.style.display = 'block';
      actEl.textContent   = a.safetyAction;
    }

    // Improved prompt
    const impEl = id('pg-improved');
    const ratEl = id('pg-rationale');
    const cpyEl = id('pg-copy-btn');
    if (impEl && a.improvedPrompt) {
      impEl.classList.remove('pg-loading');
      impEl.textContent     = a.improvedPrompt;
      currentImprovedText   = a.improvedPrompt;
      if (cpyEl) cpyEl.style.display = 'inline-block';
      const useBtn = id('pg-btn-use');
      if (useBtn) useBtn.disabled = false;
    }
    if (ratEl && a.improvedPromptRationale) {
      ratEl.textContent = a.improvedPromptRationale;
    }

    // Career
    const careerEl = id('pg-career');
    if (careerEl && a.careerRelevance) {
      careerEl.classList.remove('pg-loading');
      careerEl.textContent = a.careerRelevance;
    }

    // Question
    const qEl = id('pg-question');
    if (qEl && a.understandingQuestion) {
      qEl.classList.remove('pg-loading');
      qEl.style.cssText = "font-family:Georgia,'Times New Roman',serif;font-size:15px;color:#E8B800;font-weight:400;";
      qEl.textContent   = a.understandingQuestion;
    }
  }

  // ── Error state ─────────────────────────────────────────────────────

  function showError(msg) {
    if (!hostEl) return;
    const isNoKey = msg === 'NO_API_KEY';

    ['pg-safety-exp', 'pg-improved', 'pg-career'].forEach(elId => {
      const el = id(elId);
      if (!el) return;
      el.classList.remove('pg-loading');
      el.style.cssText = 'color:#6a6560;font-style:italic;font-size:12px;';
      el.textContent   = 'Analysis unavailable';
    });

    const qEl = id('pg-question');
    if (qEl) {
      qEl.classList.remove('pg-loading');
      qEl.style.cssText = "font-family:'Instrument Sans',sans-serif;font-size:12px;color:rgba(255,255,255,0.35);";
      qEl.textContent   = 'Analysis unavailable';
    }

    if (isNoKey) {
      const notice = document.createElement('div');
      notice.className = 'pg-notice pg-notice-warn';
      notice.innerHTML =
        '<strong>API key required.</strong> Click the Prompt Guardian icon in your toolbar ' +
        'to add your Anthropic key (<a href="https://console.anthropic.com" target="_blank" ' +
        'rel="noopener" style="color:inherit;font-weight:600">console.anthropic.com</a>). ' +
        'You can still Send Anyway or Cancel.';
      document.getElementById('pg-body')?.prepend(notice);
    }

    // Even on error, send button should be clearly available
    const sendBtn = id('pg-btn-send');
    if (sendBtn) sendBtn.style.opacity = '1';
  }

  // ── Dismiss ─────────────────────────────────────────────────────────

  function dismiss() {
    document.removeEventListener('keydown', onEsc);
    hostEl?.remove();
    hostEl              = null;
    callbacks           = null;
    currentImprovedText = '';
  }

  // ── Helpers ──────────────────────────────────────────────────────────

  function id(elId) { return document.getElementById(elId); }

  function esc(s) {
    return String(s || '')
      .replace(/&/g,  '&amp;')
      .replace(/</g,  '&lt;')
      .replace(/>/g,  '&gt;')
      .replace(/"/g,  '&quot;')
      .replace(/'/g,  '&#039;');
  }

  // ── Export ────────────────────────────────────────────────────────────
  window.PromptGuardianModal = { show, updateAnalysis, showError, dismiss };

})();
