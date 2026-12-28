# 01 - Architecture of MyHandyBox

## 1. In plain words

MyHandyBox is a small web server that runs on your own computer, and a few web pages it serves to your browser. The pages talk to the server;
the server reads and writes plain files in your **data folder**. There is no database, no cloud, no account.

```
 your browser  <--- http://127.0.0.1:8775 --->  MyHandyBox (a .NET program)  <--->  your data folder (files)
```

It has three features, **Bookmarks**, **Quick Notes** and **To-Do**, and what they share: search, tags, the recycle bin, the vault for secrets, Settings, backup.

A web app manifest and an icon let a browser install the page as an app; the number of due to-dos is then also shown on that icon.

## 2. Technology

| Choice | Why |
|---|---|
| **.NET 10, a file-based app** (`dotnet run Program.cs`, no project file) | One command starts it; the source is the program. Nothing compiled is shipped (your computer builds its own ready-to-run copy, so that it starts fast). |
| **Plain C#** on the built-in `HttpListener` | No framework to learn or update. |
| **Plain HTML, CSS and JavaScript** | No build step, no packages. Anyone can read a page's code. |
| **Files in a folder** | You can see, copy and back up your things with any file manager. |

The program uses no third-party library.

## 3. What happens when you click

1. The page calls the server (`/api/...`), always with a random **token** that the server made when it started and put in the page. A call without it is refused, so another website cannot drive MyHandyBox.
2. The server accepts only requests for `127.0.0.1` (the Host header is checked) and only on your computer.
3. The server does the work (reads or writes a file) and answers with JSON. Mistakes you can fix (an empty name) come back as a clear message; anything unexpected is shown in the program's window with a reference number.
4. Every answer carries a Content-Security-Policy: only the program's own scripts and styles run, and the page can only talk to its own server.

## 4. The data folder

```
<data folder>/
  bookmarks.json      your bookmarks (readable, except the fields you locked: those are encrypted)
  Notes/<title>/      one folder per note: note.md (the text), note.json, images/
  todo.json           your to-dos, their tags, pins and reminders (not encrypted)
  vault.json          what is needed to check your master password (never the password itself)
  tags.json           the shared list of tags
  metadata.json       settings about the data (the port, how many items Home lists)
  _deleted/           what you deleted, for Undo
```

Your name and the data folder's place are in `app/myhandybox.settings.json`, which belongs to this computer, not to the data.
Never share `vault.json` or `bookmarks.json` with locked fields together with a weak master password: see [02](02-secret-management.md).

## 5. Bookmark files (one layout for every SunviWorks product)

A bookmark file made by one SunviWorks product opens in another, so the layout is fixed and versioned. The file's name does not matter: the content says what it is.

```json
{ "format": "sunviworks-export", "content": "bookmarks", "version": 1,
  "message": "Optional words from the sender",
  "bookmarks": [ {
    "id": "b1f0…", "name": "Orders dashboard", "description": "", "tags": ["work"],
    "values": [ { "id": "v1", "label": "URL", "value": "https://example.com", "isSecret": false },
                { "id": "v2", "label": "Password", "value": "", "isSecret": true } ] } ],
  "secrets": { "kdf": "PBKDF2-SHA256", "iterations": 1000000, "salt": "<base64>", "data": "enc:v1:<…>" } }
```

Everything is readable except the secret values. `secrets` is there only when the sender included some; they are encrypted (AES-256-GCM) with a key made from the sharing password
(at least 10 characters) by PBKDF2-SHA256, and an import warns when the readable part was edited afterwards. A reader refuses another `format` or `content`, a newer `version`,
a wrong password and a file over its size limit (20 MB by default, changed in **Settings**). It keeps a bookmark that has a name and at least one value, ignores every key it does not
know, and treats a missing key as empty. The sender may leave out single fields of a bookmark; it then says `"partial": true`, and updating your copy keeps what did not come. A file from a product that can keep a different value per situation has more keys; MyHandyBox uses the `value` of a field and ignores the rest.

## 6. Known limits

- One person, one computer. There is no sign-in: whoever can open the page on your computer can use it.
- Notes and the readable parts of bookmarks are not encrypted (by design: only secrets are).
- It does not sync between computers. Copy the data folder or use a backup.
