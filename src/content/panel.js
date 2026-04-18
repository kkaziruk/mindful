// panel.js — Prompt Guardian v2.0
// Injects a persistent live side panel into AI platforms.
// Updates in real time as the user types. No API calls.

(function () {
  'use strict';

  // ── State ──────────────────────────────────────────────────────────
  let panelEl       = null;
  let enabled       = true;
  let profile       = null;
  let debounceTimer = null;
  let lastText      = '';
  let observer      = null;
  let inputObserver = null;

  const DEBOUNCE_MS = 320;
  const MIN_LEN     = 4;

  // ── Font injection ─────────────────────────────────────────────────
  function injectFonts() {
    if (document.getElementById('pg-fonts')) return;
    const base = chrome.runtime.getURL('src/fonts/');
    const faces = [
      ['Instrument Sans', 400, 'normal',  'instrument-sans-400.woff2'],
      ['Instrument Sans', 500, 'normal',  'instrument-sans-500.woff2'],
      ['Instrument Sans', 600, 'normal',  'instrument-sans-600.woff2'],
      ['DM Mono',         400, 'normal',  'dm-mono-400.woff2'],
      ['DM Mono',         500, 'normal',  'dm-mono-500.woff2'],
    ];
    const css = faces.map(([fam, wt, sty, file]) =>
      `@font-face{font-family:'${fam}';font-weight:${wt};font-style:${sty};src:url('${base}${file}') format('woff2');font-display:swap;}`
    ).join('');
    const s = document.createElement('style');
    s.id = 'pg-fonts';
    s.textContent = css;
    (document.head || document.documentElement).appendChild(s);
  }

  // ── Panel HTML scaffold ────────────────────────────────────────────
  function buildPanelHTML() {
    return `
<div id="pg-panel">
  <div id="pg-panel-header">
    <div id="pg-ph-left">
      <svg id="pg-shield-icon" width="18" height="21" viewBox="0 0 18 21" fill="none">
        <path d="M9 0L18 3.82V9.55C18 14.86 14.1 19.83 9 21C3.9 19.83 0 14.86 0 9.55V3.82L9 0Z" fill="#C99700"/>
        <path d="M9 2L16 5.1V9.55C16 13.8 12.9 17.8 9 19C5.1 17.8 2 13.8 2 9.55V5.1L9 2Z" fill="#0C2340"/>
      </svg>
      <span id="pg-panel-title">Guardian</span>
    </div>
    <div id="pg-ph-right">
      <span id="pg-nd-tag">Notre Dame</span>
      <button id="pg-minimize-btn" title="Minimize">−</button>
    </div>
  </div>

  <div id="pg-panel-body">

    <!-- Idle state -->
    <div id="pg-idle-state">
      <div id="pg-idle-brain">
        <svg id="pg-brain-idle" viewBox="0 0 80 60" width="56" height="42">
          <ellipse cx="40" cy="30" rx="28" ry="22" fill="#E8EDF5" stroke="#C4CDD8" stroke-width="1.5"/>
          <ellipse cx="30" cy="26" rx="10" ry="9" fill="#D4DCE8" stroke="#B8C4D0" stroke-width="1"/>
          <ellipse cx="50" cy="26" rx="10" ry="9" fill="#D4DCE8" stroke="#B8C4D0" stroke-width="1"/>
          <line x1="40" y1="15" x2="40" y2="45" stroke="#B8C4D0" stroke-width="1"/>
          <path d="M25 22 Q30 18 35 22" stroke="#B8C4D0" stroke-width="1" fill="none"/>
          <path d="M45 22 Q50 18 55 22" stroke="#B8C4D0" stroke-width="1" fill="none"/>
        </svg>
      </div>
      <p id="pg-idle-text">Start typing to see live analysis</p>
    </div>

    <!-- Live analysis state -->
    <div id="pg-live-state" style="display:none">

      <!-- Brain visual -->
      <div id="pg-brain-section">
        <div id="pg-brain-label-row">
          <span class="pg-sec-label">Cognitive Impact</span>
          <span id="pg-brain-pct">0%</span>
        </div>
        <div id="pg-brain-container">
          <!-- Brain SVG — filled/drained based on outsourcing score -->
          <svg id="pg-brain-svg" viewBox="0 0 100 75" width="100%" preserveAspectRatio="xMidYMid meet">
            <defs>
              <clipPath id="pg-brain-clip">
                <ellipse cx="50" cy="37" rx="36" ry="28"/>
              </clipPath>
              <!-- Drain mask — the "fill level" rect that moves down -->
              <mask id="pg-drain-mask">
                <rect id="pg-drain-rect" x="0" y="0" width="100" height="75" fill="white"/>
              </mask>
            </defs>
            <!-- Background brain shape (drained — gray) -->
            <g clip-path="url(#pg-brain-clip)">
              <ellipse cx="50" cy="37" rx="36" ry="28" fill="#E8EDF5"/>
              <!-- Brain folds -->
              <path d="M32 26 Q38 18 44 24 Q38 30 32 26Z" fill="#D0D8E8" stroke="#C0C8D8" stroke-width="0.5"/>
              <path d="M56 26 Q62 18 68 24 Q62 30 56 26Z" fill="#D0D8E8" stroke="#C0C8D8" stroke-width="0.5"/>
              <path d="M28 36 Q34 28 40 34" stroke="#C0C8D8" stroke-width="1" fill="none"/>
              <path d="M60 36 Q66 28 72 34" stroke="#C0C8D8" stroke-width="1" fill="none"/>
              <path d="M35 46 Q40 40 45 46" stroke="#C0C8D8" stroke-width="1" fill="none"/>
              <path d="M55 46 Q60 40 65 46" stroke="#C0C8D8" stroke-width="1" fill="none"/>
              <line x1="50" y1="10" x2="50" y2="64" stroke="#C8D0E0" stroke-width="1"/>
            </g>
            <!-- Healthy brain fill — clipped and masked -->
            <g clip-path="url(#pg-brain-clip)" mask="url(#pg-drain-mask)">
              <ellipse id="pg-brain-fill-bg" cx="50" cy="37" rx="36" ry="28" fill="#3B6FC4"/>
              <path d="M32 26 Q38 18 44 24 Q38 30 32 26Z" fill="#2E5CA8" stroke="#2A5099" stroke-width="0.5"/>
              <path d="M56 26 Q62 18 68 24 Q62 30 56 26Z" fill="#2E5CA8" stroke="#2A5099" stroke-width="0.5"/>
              <path d="M28 36 Q34 28 40 34" stroke="#2A5099" stroke-width="1" fill="none"/>
              <path d="M60 36 Q66 28 72 34" stroke="#2A5099" stroke-width="1" fill="none"/>
              <path d="M35 46 Q40 40 45 46" stroke="#2A5099" stroke-width="1" fill="none"/>
              <path d="M55 46 Q60 40 65 46" stroke="#2A5099" stroke-width="1" fill="none"/>
              <line x1="50" y1="10" x2="50" y2="64" stroke="#3060B0" stroke-width="1"/>
              <!-- Activity sparks when healthy -->
              <circle id="pg-spark1" cx="34" cy="30" r="2.5" fill="#7EB8FF" opacity="0.8"/>
              <circle id="pg-spark2" cx="66" cy="30" r="2.5" fill="#7EB8FF" opacity="0.8"/>
              <circle id="pg-spark3" cx="50" cy="46" r="2"   fill="#7EB8FF" opacity="0.6"/>
            </g>
            <!-- Brain outline -->
            <ellipse cx="50" cy="37" rx="36" ry="28" fill="none" stroke="#0C2340" stroke-width="1.2" opacity="0.25"/>
            <!-- Drain animation drips -->
            <g id="pg-drip-group" opacity="0">
              <circle id="pg-drip1" cx="50" cy="66" r="3" fill="#3B6FC4" opacity="0.7"/>
              <circle id="pg-drip2" cx="44" cy="70" r="2" fill="#3B6FC4" opacity="0.5"/>
              <circle id="pg-drip3" cx="56" cy="69" r="1.5" fill="#3B6FC4" opacity="0.4"/>
            </g>
          </svg>
          <div id="pg-brain-status-text">Your thinking is intact</div>
        </div>
      </div>

      <!-- Safety badge -->
      <div id="pg-safety-row">
        <div id="pg-safety-badge" class="pg-badge-safe">
          <span id="pg-safety-dot" class="pg-dot"></span>
          <span id="pg-safety-text">Safe</span>
        </div>
        <span id="pg-safety-reason"></span>
      </div>

      <!-- Safety resource (only shown for unsafe) -->
      <div id="pg-resource-banner" style="display:none">
        <div id="pg-resource-icon">⚠</div>
        <div id="pg-resource-content">
          <div id="pg-resource-title"></div>
          <a id="pg-resource-link" target="_blank" rel="noopener">Get real help →</a>
        </div>
      </div>

      <!-- Environmental visual -->
      <div id="pg-env-section">
        <div id="pg-env-label-row">
          <span class="pg-sec-label">Environmental Cost</span>
          <span id="pg-env-level-tag">Low</span>
        </div>
        <div id="pg-env-visual">
          <!-- Water drop -->
          <div id="pg-water-container" title="Cooling water">
            <svg id="pg-water-svg" viewBox="0 0 32 44" width="28" height="38">
              <defs>
                <clipPath id="pg-drop-clip">
                  <path d="M16 2 C16 2 2 20 2 30 C2 38 8.3 43 16 43 C23.7 43 30 38 30 30 C30 20 16 2 16 2Z"/>
                </clipPath>
              </defs>
              <!-- Drop outline (empty) -->
              <path d="M16 2 C16 2 2 20 2 30 C2 38 8.3 43 16 43 C23.7 43 30 38 30 30 C30 20 16 2 16 2Z"
                    fill="#EEF3F8" stroke="#B8C8D8" stroke-width="1.5"/>
              <!-- Water fill -->
              <g clip-path="url(#pg-drop-clip)">
                <rect id="pg-water-fill" x="0" y="43" width="32" height="43" fill="#4A90D9" opacity="0.85"/>
              </g>
            </svg>
            <span id="pg-water-val" class="pg-env-val">5mL</span>
          </div>
          <!-- Energy bar -->
          <div id="pg-energy-container">
            <div id="pg-energy-bar-track">
              <div id="pg-energy-bar-fill"></div>
            </div>
            <div id="pg-energy-stats">
              <span id="pg-energy-val" class="pg-env-val">1mWh</span>
              <span id="pg-co2-val" class="pg-env-val-sm">0.4g CO₂</span>
            </div>
          </div>
          <!-- CO₂ smoke visual -->
          <div id="pg-smoke-container">
            <svg id="pg-smoke-svg" viewBox="0 0 28 44" width="24" height="38">
              <ellipse id="pg-smoke1" cx="14" cy="38" rx="5" ry="4" fill="#8899AA" opacity="0"/>
              <ellipse id="pg-smoke2" cx="10" cy="30" rx="4" ry="3.5" fill="#8899AA" opacity="0"/>
              <ellipse id="pg-smoke3" cx="18" cy="22" rx="5" ry="4" fill="#8899AA" opacity="0"/>
              <ellipse id="pg-smoke4" cx="12" cy="15" rx="4" ry="3" fill="#8899AA" opacity="0"/>
              <ellipse id="pg-smoke5" cx="16" cy="8"  rx="3" ry="2.5" fill="#8899AA" opacity="0"/>
            </svg>
            <span id="pg-smoke-label" class="pg-env-val-sm">CO₂</span>
          </div>
        </div>
        <div id="pg-env-note"></div>
      </div>

      <!-- Improved prompt -->
      <div id="pg-improve-section">
        <div class="pg-sec-label">Smarter Prompt</div>
        <div id="pg-improved-text"></div>
        <button id="pg-use-improved-btn">Use this instead</button>
      </div>

      <!-- Understanding question -->
      <div id="pg-question-section">
        <div class="pg-sec-label">Before you send…</div>
        <div id="pg-question-text"></div>
      </div>

      <!-- Resources -->
      <div id="pg-resources-section" style="display:none">
        <div class="pg-sec-label">Real Alternatives</div>
        <div id="pg-resources-list"></div>
      </div>

    </div><!-- /pg-live-state -->
  </div><!-- /pg-panel-body -->

  <!-- Send / Cancel row -->
  <div id="pg-panel-footer" style="display:none">
    <button id="pg-footer-send">Send original</button>
    <button id="pg-footer-improved">↑ Send improved</button>
  </div>
</div>`;
  }

  // ── Create and inject panel ────────────────────────────────────────
  function createPanel() {
    if (document.getElementById('pg-panel-host')) return;
    injectFonts();

    const host = document.createElement('div');
    host.id = 'pg-panel-host';
    host.innerHTML = buildPanelHTML();
    document.body.appendChild(host);
    panelEl = host;

    // Wire minimize
    document.getElementById('pg-minimize-btn')?.addEventListener('click', toggleMinimize);

    // Restore minimized state
    const minimized = localStorage.getItem('pg-minimized') === '1';
    if (minimized) document.getElementById('pg-panel')?.classList.add('pg-minimized');

    console.debug('[PromptGuardian] Panel injected');
  }

  let _minimized = false;
  function toggleMinimize() {
    _minimized = !_minimized;
    const panel = document.getElementById('pg-panel');
    const btn   = document.getElementById('pg-minimize-btn');
    if (!panel) return;
    panel.classList.toggle('pg-minimized', _minimized);
    if (btn) btn.textContent = _minimized ? '+' : '−';
    localStorage.setItem('pg-minimized', _minimized ? '1' : '0');
  }

  // ── Watch the input ────────────────────────────────────────────────
  function getInputEl() {
    return (
      document.querySelector('#prompt-textarea')                         ||
      document.querySelector('div.ProseMirror[contenteditable="true"]')  ||
      document.querySelector('div[contenteditable="true"][data-id]')     ||
      document.querySelector('fieldset div[contenteditable="true"]')     ||
      document.querySelector('textarea[placeholder*="Message"]')         ||
      document.querySelector('div[contenteditable="true"]')
    );
  }

  function readText(el) {
    return el ? (el.value || el.innerText || el.textContent || '').trim() : '';
  }

  function attachInputListener() {
    const input = getInputEl();
    if (!input) return;

    // Use an InputEvent observer (avoids polling)
    if (inputObserver) inputObserver.disconnect();
    inputObserver = new MutationObserver(() => onInputChange(input));
    inputObserver.observe(input, { characterData: true, childList: true, subtree: true });

    // Also listen to keyup for textareas
    input.addEventListener('input', () => onInputChange(input));
    input.addEventListener('keyup', () => onInputChange(input));
  }

  function onInputChange(inputEl) {
    const text = readText(inputEl);
    if (text === lastText) return;
    lastText = text;

    clearTimeout(debounceTimer);

    if (!text || text.length < MIN_LEN) {
      showIdle();
      return;
    }

    debounceTimer = setTimeout(() => runAnalysis(text, inputEl), DEBOUNCE_MS);
  }

  // ── Analysis → render ──────────────────────────────────────────────
  function runAnalysis(text, inputEl) {
    if (!enabled) return;
    const result = PGAnalyzer.analyze(text, profile);
    if (!result) { showIdle(); return; }
    renderLive(result, inputEl);
  }

  function showIdle() {
    const idle = document.getElementById('pg-idle-state');
    const live = document.getElementById('pg-live-state');
    const foot = document.getElementById('pg-panel-footer');
    if (idle) idle.style.display = 'flex';
    if (live) live.style.display = 'none';
    if (foot) foot.style.display = 'none';
  }

  // ── Main render function ────────────────────────────────────────────
  function renderLive(r, inputEl) {
    const idle = document.getElementById('pg-idle-state');
    const live = document.getElementById('pg-live-state');
    if (idle) idle.style.display = 'none';
    if (live) live.style.display = 'block';

    renderBrain(r.brainDrain);
    renderSafety(r.safety);
    renderEnv(r.envData);
    renderImproved(r.improved, r.outsource, inputEl);
    renderQuestion(r.question);
    renderResources(r.resources);
  }

  // ── Brain animation ────────────────────────────────────────────────
  // brainDrain: 0 = full (healthy) → 1 = empty (drained)
  function renderBrain(drain) {
    const pct    = Math.round(drain * 100);
    const health = 1 - drain; // 1 = healthy, 0 = dead

    // Update percentage text
    const pctEl = document.getElementById('pg-brain-pct');
    if (pctEl) {
      pctEl.textContent = pct + '% outsourced';
      pctEl.style.color = drain > 0.65 ? '#B83232' : drain > 0.35 ? '#B07800' : '#2E7D52';
    }

    // Brain status text
    const statusEl = document.getElementById('pg-brain-status-text');
    if (statusEl) {
      if (drain >= 0.85)     statusEl.textContent = 'Thinking outsourced entirely';
      else if (drain >= 0.65) statusEl.textContent = 'Heavy cognitive outsourcing';
      else if (drain >= 0.40) statusEl.textContent = 'Moderate outsourcing detected';
      else if (drain >= 0.20) statusEl.textContent = 'Mostly your own thinking';
      else                   statusEl.textContent = 'Your thinking is intact';
      statusEl.style.color = drain > 0.65 ? '#B83232' : drain > 0.35 ? '#B07800' : '#2E7D52';
    }

    // Animate the drain rect — it starts at y=0 (full) and goes to y=75 (empty)
    // y position of the fill rect top = 75 * drain (0 = full brain, 75 = empty)
    const drainRect = document.getElementById('pg-drain-rect');
    if (drainRect) {
      const fillTop = 75 * drain; // where the fill starts
      drainRect.setAttribute('y', fillTop);
      drainRect.setAttribute('height', 75 - fillTop);
    }

    // Color brain fill based on drain level
    const fillBg = document.getElementById('pg-brain-fill-bg');
    if (fillBg) {
      if (drain >= 0.65)      fillBg.setAttribute('fill', '#B83232');
      else if (drain >= 0.40) fillBg.setAttribute('fill', '#B07800');
      else                   fillBg.setAttribute('fill', '#3B6FC4');
    }

    // Activity sparks — fade out as brain drains
    ['pg-spark1','pg-spark2','pg-spark3'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.setAttribute('opacity', Math.max(0, health - 0.1).toFixed(2));
    });

    // Drip group — appears when heavily drained
    const dripGroup = document.getElementById('pg-drip-group');
    if (dripGroup) {
      dripGroup.setAttribute('opacity', drain > 0.50 ? Math.min(1, (drain - 0.50) * 3).toFixed(2) : '0');
    }

    // Animate the fill change with CSS transition via style
    const brainSvg = document.getElementById('pg-brain-svg');
    if (brainSvg) {
      brainSvg.style.filter = drain > 0.65
        ? `grayscale(${Math.min(80, (drain - 0.65) * 220).toFixed(0)}%)`
        : 'none';
    }
  }

  // ── Safety render ──────────────────────────────────────────────────
  function renderSafety(safety) {
    const badge   = document.getElementById('pg-safety-badge');
    const dot     = document.getElementById('pg-safety-dot');
    const text    = document.getElementById('pg-safety-text');
    const reason  = document.getElementById('pg-safety-reason');
    const banner  = document.getElementById('pg-resource-banner');

    if (!badge) return;

    const labels = { safe: 'Safe', caution: 'Caution', unsafe: '⚠ Do Not Send to AI' };
    const classes = { safe: 'pg-badge-safe', caution: 'pg-badge-caution', unsafe: 'pg-badge-unsafe' };

    badge.className = classes[safety.level] || 'pg-badge-safe';
    if (text) text.textContent = labels[safety.level];
    if (reason) reason.textContent = safety.reason || '';
    if (reason) reason.style.display = safety.reason ? 'block' : 'none';

    // Resource banner
    if (banner) {
      if (safety.resource) {
        banner.style.display = 'flex';
        const titleEl = document.getElementById('pg-resource-title');
        const linkEl  = document.getElementById('pg-resource-link');
        if (titleEl) titleEl.textContent = safety.resource.title;
        if (linkEl)  linkEl.href = safety.resource.url;
      } else {
        banner.style.display = 'none';
      }
    }
  }

  // ── Environmental render ───────────────────────────────────────────
  function renderEnv(env) {
    // Level tag
    const tag = document.getElementById('pg-env-level-tag');
    if (tag) {
      tag.textContent = env.label;
      tag.style.background = env.color + '22';
      tag.style.color       = env.color;
      tag.style.borderColor = env.color + '55';
    }

    // Water drop fill — fills from bottom
    // bar: 0=low → 1=max. Fill rect moves up: y = 43 - (43 * bar)
    const waterFill = document.getElementById('pg-water-fill');
    if (waterFill) {
      const fillH = 43 * env.bar;
      waterFill.setAttribute('y', (43 - fillH).toFixed(1));
      waterFill.setAttribute('height', (fillH + 1).toFixed(1));
      // Color gets darker / more saturated as usage increases
      const blueShift = Math.round(80 + (1 - env.bar) * 100);
      waterFill.setAttribute('fill', `rgb(30, ${blueShift}, ${180 + Math.round(env.bar * 50)})`);
    }

    // Water value
    const waterVal = document.getElementById('pg-water-val');
    if (waterVal) waterVal.textContent = env.ml < 1000 ? env.ml + 'mL' : (env.ml/1000).toFixed(1) + 'L';

    // Energy bar
    const ebar = document.getElementById('pg-energy-bar-fill');
    if (ebar) {
      ebar.style.width = Math.round(env.bar * 100) + '%';
      ebar.style.background = env.color;
    }

    const eVal = document.getElementById('pg-energy-val');
    if (eVal) {
      const wh = env.wh;
      eVal.textContent = wh < 0.001 ? (wh*1e6).toFixed(0)+'µWh' : wh < 1 ? (wh*1000).toFixed(1)+'mWh' : wh.toFixed(2)+'Wh';
    }

    const co2Val = document.getElementById('pg-co2-val');
    if (co2Val) co2Val.textContent = env.co2 + 'g CO₂';

    // Smoke column — more smoke = higher bar
    const smokeIds = ['pg-smoke1','pg-smoke2','pg-smoke3','pg-smoke4','pg-smoke5'];
    const threshold = [0.10, 0.28, 0.50, 0.70, 0.88];
    smokeIds.forEach((id, i) => {
      const el = document.getElementById(id);
      if (!el) return;
      const visible = env.bar >= threshold[i];
      const opacity = visible ? Math.min(0.65, (env.bar - threshold[i]) * 2.5 + 0.15) : 0;
      el.setAttribute('opacity', opacity.toFixed(2));
    });

    // Note
    const note = document.getElementById('pg-env-note');
    if (note) {
      if (env.bar >= 0.85) note.textContent = 'Extreme energy load — equivalent to powering an appliance for minutes.';
      else if (env.bar >= 0.60) note.textContent = 'High compute request — consider whether this is necessary.';
      else if (env.bar >= 0.30) note.textContent = 'Moderate cost — part of AI\'s growing infrastructure footprint.';
      else note.textContent = 'Low compute — relatively efficient query.';
    }
  }

  // ── Improved prompt render ─────────────────────────────────────────
  function renderImproved(improved, outsource, inputEl) {
    const el  = document.getElementById('pg-improved-text');
    const btn = document.getElementById('pg-use-improved-btn');
    const sec = document.getElementById('pg-improve-section');

    if (!el || !sec) return;

    if (outsource < 0.15) {
      sec.style.display = 'none';
      return;
    }
    sec.style.display = 'block';
    el.textContent = improved;

    if (btn) {
      btn.onclick = () => {
        if (!inputEl) return;
        // Write improved text into input
        if (inputEl.tagName === 'TEXTAREA') {
          const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
          setter.call(inputEl, improved);
          inputEl.dispatchEvent(new Event('input', { bubbles: true }));
        } else {
          inputEl.focus();
          document.execCommand('selectAll', false, null);
          document.execCommand('insertText', false, improved);
          if ((inputEl.value || inputEl.innerText || '').trim() !== improved) {
            inputEl.innerText = improved;
            inputEl.dispatchEvent(new InputEvent('input', { bubbles: true }));
          }
        }
        // Flash confirmation
        btn.textContent = '✓ Replaced!';
        btn.style.background = '#2E7D52';
        setTimeout(() => { btn.textContent = 'Use this instead'; btn.style.background = ''; }, 1800);
      };
    }
  }

  // ── Understanding question ─────────────────────────────────────────
  function renderQuestion(question) {
    const el = document.getElementById('pg-question-text');
    if (el) el.textContent = question;
  }

  // ── Resources ──────────────────────────────────────────────────────
  function renderResources(resources) {
    const sec  = document.getElementById('pg-resources-section');
    const list = document.getElementById('pg-resources-list');
    if (!sec || !list) return;

    if (!resources || resources.length === 0) {
      sec.style.display = 'none';
      return;
    }
    sec.style.display = 'block';
    list.innerHTML = resources.map(r => `
      <a class="pg-resource-item" href="${r.url}" target="_blank" rel="noopener">
        <span class="pg-res-type">${r.type}</span>
        <span class="pg-res-title">${esc(r.title)}</span>
        <span class="pg-res-arrow">→</span>
      </a>`
    ).join('');
  }

  // ── Helpers ────────────────────────────────────────────────────────
  function esc(s) {
    return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  }

  // ── Observer — re-attach on SPA navigation ──────────────────────────
  function startDOMObserver() {
    if (observer) observer.disconnect();
    let debounce = null;
    observer = new MutationObserver(() => {
      clearTimeout(debounce);
      debounce = setTimeout(attachInputListener, 400);
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  // ── Enabled message from popup ─────────────────────────────────────
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === 'ENABLED_CHANGED') {
      enabled = msg.enabled;
      const panel = document.getElementById('pg-panel');
      if (panel) panel.style.display = enabled ? 'flex' : 'none';
      if (!enabled) showIdle();
    }
  });

  // ── Init ────────────────────────────────────────────────────────────
  async function init() {
    try {
      const res = await new Promise(resolve =>
        chrome.runtime.sendMessage({ type: 'GET_PROFILE' }, r => resolve(r || {}))
      );
      profile = res.profile || null;
      enabled = res.enabled !== false;
    } catch (e) { /* extension context may not be ready */ }

    createPanel();
    if (!enabled) {
      const panel = document.getElementById('pg-panel');
      if (panel) panel.style.display = 'none';
    }
    attachInputListener();
    startDOMObserver();
  }

  const delay = document.readyState === 'loading' ? 1800 : 1000;
  setTimeout(init, delay);

})();
