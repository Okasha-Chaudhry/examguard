# ExamGuard Chrome extension (Manifest V3)

While an exam is running in the ExamGuard website:
- AI websites (ChatGPT, Claude, Gemini, Copilot, Perplexity, DeepSeek ...) are blocked. Already-open tabs are replaced. Reported as `ai_website`.
- AI browser extensions (ChatGPT sidebars, Monica, Merlin, Grammarly ...) are turned off and turned back on after the exam. Reported as `ai_extension`.
- Requests to the API carry `X-ExamGuard-Client: extension/1.0.0`, so exams set to `requiredClient: "extension"` can be started.

Everything is undone when the exam ends, when the exam tab is closed, or when the browser restarts.

## Install (for testing)
1. Open `chrome://extensions` and turn on **Developer mode**
2. Click **Load unpacked** and pick this `extension` folder
3. Click the ExamGuard icon and set the website and server links (optional: the live site `https://examguard-web-qbn4.onrender.com` and a local copy on `localhost:5173` already work without any setting)

## Limits
- Chrome's own built-in AI (Gemini in Chrome) is part of the browser and cannot be switched off by an extension. Use the desktop app for strict exams.
- Students can disable the extension, but then exams that require it will not start.
