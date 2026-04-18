// onboarding.js — Prompt Guardian v1.1

document.addEventListener('DOMContentLoaded', () => {
  const step1 = document.getElementById('step-1');
  const step2 = document.getElementById('step-2');
  const successScreen = document.getElementById('success-screen');
  const progress = document.getElementById('progress');

  // Pre-fill from existing storage
  chrome.storage.local.get(['userProfile', 'apiKey'], (data) => {
    if (data.userProfile) {
      const p = data.userProfile;
      if (p.college) document.getElementById('college-select').value = p.college;
      if (p.major) document.getElementById('major-input').value = p.major;
      if (p.careerGoal) document.getElementById('career-goal').value = p.careerGoal;
      if (p.interests) document.getElementById('interests').value = p.interests;
    }
    if (data.apiKey) {
      document.getElementById('api-key-input').value = data.apiKey;
    }
  });

  // ── Step 1 → Step 2 ─────────────────────────────────────────────
  document.getElementById('btn-next-1')?.addEventListener('click', () => {
    const college = document.getElementById('college-select').value;
    const major   = document.getElementById('major-input').value.trim();
    const errEl   = document.getElementById('step1-error');

    if (!college || !major) {
      errEl.style.display = 'block';
      return;
    }
    errEl.style.display = 'none';

    const profile = {
      college,
      major,
      careerGoal: document.getElementById('career-goal').value.trim(),
      interests:  document.getElementById('interests').value.trim(),
    };

    chrome.storage.local.set({ userProfile: profile }, () => {
      step1.classList.remove('active');
      step2.classList.add('active');
      progress.style.width = '100%';
    });
  });

  // ── Finish with API key ──────────────────────────────────────────
  document.getElementById('btn-finish')?.addEventListener('click', () => {
    const key   = document.getElementById('api-key-input').value.trim();
    const errEl = document.getElementById('step2-error');

    if (key && !key.startsWith('sk-ant-')) {
      errEl.style.display = 'block';
      return;
    }
    errEl.style.display = 'none';

    const finish = () => {
      step2.classList.remove('active');
      successScreen.style.display = 'block';
    };

    if (key) chrome.storage.local.set({ apiKey: key }, finish);
    else finish();
  });

  // ── Skip API key ─────────────────────────────────────────────────
  document.getElementById('btn-skip-key')?.addEventListener('click', () => {
    step2.classList.remove('active');
    successScreen.style.display = 'block';
  });

  // ── Done → open ChatGPT ──────────────────────────────────────────
  document.getElementById('btn-done')?.addEventListener('click', () => {
    chrome.tabs.create({ url: 'https://chatgpt.com' });
    window.close();
  });
});
