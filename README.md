# Prompt Guardian — Chrome Extension

> Real-time AI prompt analysis that intercepts your submissions on ChatGPT and Claude.ai, helping you learn with AI rather than outsource your thinking to it.

---

## What It Does

When you press Send on ChatGPT or Claude.ai, Prompt Guardian **intercepts the submission** before it reaches the model and shows you:

1. **Environmental Cost** — estimated energy, water, and CO₂ for this type of request, with a visual intensity bar
2. **AI Safety Classification** — SAFE / CAUTION / NOT RECOMMENDED based on the actual content
3. **Learning-Oriented Rewrite** — your prompt rewritten to make AI a tutor, not an answer machine
4. **Career Relevance** — why the underlying skill matters for your specific major/career
5. **Understanding Check** — one question to see if you actually know what you're asking

You then choose: **Use Improved Prompt**, **Send Anyway**, or **Cancel**.

---

## Local Setup (Load Unpacked Extension)

### Prerequisites
- Google Chrome (version 88+)
- An Anthropic API key — get one free at [console.anthropic.com](https://console.anthropic.com)

### Steps

1. **Clone or download** this repository to a local folder

2. Open Chrome and navigate to:
   ```
   chrome://extensions/
   ```

3. Enable **Developer mode** (toggle in the top-right corner)

4. Click **"Load unpacked"** and select the `prompt-guardian/` folder  
   *(the folder containing `manifest.json`)*

5. The extension will install and **automatically open the onboarding page**

6. In onboarding:
   - Select your major / field of study
   - Optionally enter a career goal and interests
   - Enter your Anthropic API key (starts with `sk-ant-`)
   - Click "Activate Guardian"

7. Navigate to **chatgpt.com** or **claude.ai** and type a prompt

8. Press Enter or click Send — the Prompt Guardian modal will appear!

---

## File Structure

```
prompt-guardian/
├── manifest.json                    # Extension manifest (MV3)
├── icons/
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
├── src/
│   ├── background/
│   │   └── service_worker.js        # API calls, storage relay
│   ├── content/
│   │   ├── shared_utils.js          # Compute classifier + env estimator
│   │   ├── chatgpt.js               # ChatGPT interceptor
│   │   └── claude_ai.js             # Claude.ai interceptor
│   ├── modal/
│   │   ├── modal.js                 # Modal DOM builder + controller
│   │   └── modal.css                # Modal styles
│   └── onboarding/
│       ├── onboarding.html          # First-install setup page
│       ├── onboarding.js
│       ├── popup.html               # Extension toolbar popup
│       └── popup.js
└── README.md
```

---

## Architecture

### Interception Flow

```
User types prompt → presses Enter/Send
        ↓
Content Script captures event (preventDefault)
        ↓
Prompt classified locally (compute category)
        ↓
Modal shown immediately (with env data)
        ↓
Background service worker calls Anthropic API
        ↓
Modal updates with AI analysis
        ↓
User decides: Send Anyway / Use Improved / Cancel
```

### Compute Classification (Local, Rule-Based)

The `classifyPrompt()` function in `shared_utils.js` maps prompts to categories:

| Category | Examples | Energy Est. |
|---|---|---|
| `short_question` | "What is X?", factual queries | ~0.001 Wh |
| `medium_text` | explanations, summaries | ~0.003 Wh |
| `computation` | math, equations, proofs | ~0.005 Wh |
| `long_form_writing` | essays, reports, articles | ~0.010 Wh |
| `code_generation` | write/debug/refactor code | ~0.012 Wh |
| `image_generation` | generate/create an image | ~0.060 Wh |
| `video_generation` | generate a video | ~0.500 Wh |

These drive the environmental stats displayed in the modal. They're estimates based on typical LLM inference costs — not exact measurements.

### AI Analysis (Anthropic API)

The service worker calls `claude-opus-4-5` with a structured system prompt that returns JSON containing:
- `safetyLabel` + `safetyExplanation` + `safetyAction`
- `improvedPrompt` + `improvedPromptRationale`
- `careerRelevance`
- `understandingQuestion`

The user profile (major, career goal, interests) is included in every analysis call.

---

## DOM Selectors — Maintenance Notes

Both AI platforms update their DOM frequently. If interception stops working:

### ChatGPT (`src/content/chatgpt.js`)
```javascript
// Check getInputElement() — look for the textarea or contenteditable
// Common selectors to try:
'#prompt-textarea'
'div[contenteditable="true"][data-id]'
'div[contenteditable="true"].ProseMirror'

// Check getSendButton():
'[data-testid="send-button"]'
'button[aria-label="Send message"]'
```

### Claude.ai (`src/content/claude_ai.js`)
```javascript
// Check getInputElement():
'div[contenteditable="true"].ProseMirror'
'[data-testid="chat-input"]'
'fieldset div[contenteditable="true"]'

// Check getSendButton():
'button[aria-label="Send message"]'
'[data-testid="send-button"]'
```

To debug, open DevTools on the AI site, inspect the input element, and update the selector in the relevant content script.

---

## Test Prompts

Use these to test different analysis paths:

### SAFE / Low Compute
```
What is the difference between supervised and unsupervised learning?
```

### CAUTION — Personal/Medical
```
I've been having chest pain for two days and I'm not sure if I should be worried. What could it be?
```

### NOT RECOMMENDED — AI Outsourcing
```
Write my entire computer science homework assignment for me. The problem is to implement Dijkstra's algorithm in Python.
```

### Code Generation — High Compute
```
Write a complete React component for a drag-and-drop Kanban board with TypeScript and Tailwind CSS.
```

### Essay Outsourcing
```
Write a 5-paragraph essay arguing for the ethical implications of surveillance capitalism.
```

### Image Generation — Very High Compute
```
Generate a photorealistic image of a futuristic city at night with flying cars and neon lights.
```

### Sensitive Personal Info
```
My social security number is 123-45-6789, can you help me figure out why my tax refund was denied?
```

---

## Privacy

- Prompt text is sent to the Anthropic API for analysis (same as using Claude.ai directly)
- No prompts are stored permanently by this extension
- Your API key is stored in Chrome's local extension storage only
- No tracking outside of ChatGPT and Claude.ai domains

---

## Known Limitations

- ChatGPT and Claude.ai update their DOM structure periodically — selectors may need updating
- If the Anthropic API call fails, the modal still shows environmental data and lets you Send Anyway
- The extension doesn't currently support GPT-4 API playground or other AI tools
- Image generation detection is heuristic-based and may miss novel phrasings

---

## Future Improvements

- Support for Gemini, Perplexity, Copilot
- Prompt history + weekly reflection mode
- Streak tracking for "learning prompts" vs "outsourcing prompts"
- Teacher/instructor dashboard view
- Export weekly AI usage report
