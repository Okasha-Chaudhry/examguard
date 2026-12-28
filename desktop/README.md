# ExamGuard desktop app (Electron)

Opens the ExamGuard website in a locked full-screen window and, during an exam:

| Check | Violation type | What happens |
|---|---|---|
| Banned apps (ChatGPT, Claude, Ollama, AnyDesk, Discord ...) | `blocked_app` | closed (if the admin's `closeBannedApps` is on) and reported |
| Local AI model running (Ollama, LM Studio, GPT4All, Jan, llama.cpp) | `local_llm` | reported |
| Running inside a virtual machine (VMware, VirtualBox, QEMU ...) | `vm_detected` | reported |
| AI extensions or built-in AI chat in VS Code | `ai_in_editor` | reported |
| Second monitor | `second_screen` | reported |

It also blocks other websites and pop-ups, DevTools keys, closing the window during the exam, and screenshots or screen sharing of the window.
The ban lists come from the server (`GET /api/client/policy`), so the admin can change them without rebuilding the app.

## Run

```
cd desktop
npm install
npm start          # real exam mode (kiosk)
npm run dev        # normal window + DevTools, for building the frontend
```

Set the website and server links in `config.json` (the live site by default). To test against a local copy without editing it, set `EXAMGUARD_FRONTEND_URL` and `EXAMGUARD_API_URL`. Press Alt+F4 to quit when no exam is running.

## Build an .exe for students (optional)

```
npx electron-builder --win portable
```

## Limits (be honest in the viva)
- Ctrl+Alt+Del and Alt+Tab cannot be blocked by any normal app. The window comes back to the front, and leaving it is reported by the page as `window_blur`.
- Programs run as administrator may not be closable. They are still reported.
- A student who renames `ChatGPT.exe` can avoid the name check.

## Windows installer

```
cd desktop
npm install
npm run dist
```

This builds `dist/ExamGuard-Secure-Setup-1.0.0.exe`, an installer with the ExamGuard shield logo (`build/icon.ico`). It lets the student choose the folder, and creates Desktop and Start Menu shortcuts plus an uninstaller. The installer is not code-signed, so Windows SmartScreen may show "Windows protected your PC": click **More info → Run anyway**.
