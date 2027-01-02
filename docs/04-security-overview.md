# 04 - Security overview

> What MyHandyBox does, what protects you, and what it does **not** protect. More on passwords: [02 - Secret management](02-secret-management.md).

## What MyHandyBox is

A small web app that runs on one person's computer and keeps bookmarks, notes and to-dos in files there. There is no MyHandyBox server, account or cloud service,
and the program does not send your data to anyone: no telemetry and no update checks. MyHandyBox itself does not connect to the internet. It uses no third-party packages and never downloads one.
The complete source code comes with it, so you can read it or scan it with any tool of your choice.

## What protects you

| Area | Protection |
|---|---|
| Web app | Listens on `127.0.0.1` only; checks the Host header; every API call needs a random token made at each start; a Content-Security-Policy allows only the app's own scripts |
| Secrets at rest | AES-256-GCM, key derived from your master password (PBKDF2-SHA256, 1,000,000 rounds). The password is never stored; the key is held in memory only |
| Secrets in use | Shown in the browser only when you ask, and hidden again after 30 seconds and when secrets lock. Locked again after minutes without use |
| Sharing | Secret values are left out of an export unless you include them; then only those values are encrypted with a sharing password (at least 10 characters). The rest of the file is readable |
| Log | No log file is kept unless you set `"keepLogFile": true`; then `app/logs/myhandybox.log` repeats what the window shows. Started without a window, the same text goes to a temporary file (Windows: `%TEMP%\myhandybox.log`; macOS and Linux: `myhandybox.log` or `myhandybox-<number>.log` in the temporary folder, and `/tmp/myhandybox-<your user name>.log` for a start at log in on macOS). Neither contains secrets or what you typed into a refused request, but they name folders and items, so read them before sharing |
| Reminders | A to-do is not encrypted. Its text shows in the reminder card and in the small reminder window, so others who can see your screen can read it. On a Mac the Mac notification shows the text too. **Settings** can keep the text out of notifications, or switch the window, the notifications and the sound off. For the sound and the Mac notification MyHandyBox uses what your computer already has (Windows' own sound function, `afplay`, `paplay` or `aplay`, `osascript`); the sounds are made by the program itself. A calendar file you save holds the text of your coming reminders and leaves this computer only if you move it |
| Start at login | Off unless you switch it on; for your user only, with no administrator rights. Windows: a file in your Startup folder and a task in Task Scheduler. macOS: a LaunchAgent. Linux: an autostart file |
| Desktop shortcut | Made only when you ask. When pressed, MyHandyBox looks on your computer for its own open window (by window titles) or for the app your browser installed; nothing about them is kept or sent. On Windows it builds a small program on your computer from the source in this folder (`quiet-start`), so that no command window appears |
| Backup | "Back up my data" downloads the data folder as a zip: secrets stay encrypted, everything else in it is readable, so treat the file like the data folder |
| Data and code | Your data lives in a separate folder, outside the program folder |
| Diagrams in notes | The drawing library (Mermaid) is a file you add yourself, if you want it. It is third-party code: you choose its source and keep it updated. It runs in a sandboxed frame with no origin: it gets a diagram's text and returns a drawing, and cannot read the app or call it; the browser blocks its requests (including WebRTC, switched off before it runs). Not every way of signalling out can be blocked (a browser connection hint, for example), so a hostile copy could leak the text of the diagrams it draws |
| SVG pictures | An SVG file can carry scripts, so a note never stores one: an import draws it in your browser, where nothing in it runs, and saves the drawing as a PNG. SVG written into a note’s text stays text, and is only ever shown as a picture, which runs no script and loads nothing from outside |
| Ready-to-run copy | For a fast start, MyHandyBox builds a copy on your computer from the source in this folder (`fast-start`), and builds it again when the source changes. If you have read or scanned the source and want to run exactly that, delete `fast-start.txt` and the `fast-start` folder |

Your master password is turned into a key with PBKDF2-HMAC-SHA256, using 1,000,000 rounds.
[OWASP's Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
recommends at least 600,000 rounds for this method (checked December 2026). MyHandyBox has not been audited or certified
by OWASP or anyone else.

## What it does not protect (please read)

1. **Anyone who can reach your loopback address can use the app.** There is no sign-in, so other users or programs on the same computer (for example a shared or terminal server) could open it and, while secrets are unlocked, reveal them. Use it on a computer only you use.
2. **Not encrypted:** notes and their pictures, and the readable parts of bookmarks (everything except the fields you lock), and your to-dos.
3. **A weak master password is the weak point.** `vault.json` lets an attacker test guesses offline. Use a long, unique password and never share `vault.json`.
4. **No tamper-proof record.** "Created / changed by" is the name typed on the Welcome page.
5. **Unlocked means readable.** Lock when you step away.
6. **Your browser and your computer.** A browser extension that may read web pages, or harmful software on your computer, can see what you see and type, including your master password.
7. **Copied text.** A copied secret stays on the clipboard, and in your computer's clipboard history if that is switched on.

## What we recommend

- Use a long master password that you use nowhere else, and write it down safely: MyHandyBox cannot recover it.
- Keep passwords in locked bookmark fields, never in notes.
- Keep the data folder out of Git and uncontrolled cloud folders.
- Do not make the program's port reachable from a network.
