# 02 - Secret management

## 1. The idea in one minute

Think of your secrets as things in a **safe**:

- The safe is the locked fields of your bookmarks, stored scrambled (encrypted) in `bookmarks.json`.
- The **key** that opens it is made from your **master password**.
- You type the password when you first need a secret, and again after it has locked (the **Lock** button, quitting, or some minutes without any secret being used; the time is in **Settings > Security**). MyHandyBox keeps the key **only in memory**.
- The password is **never saved** anywhere. There is no reset: MyHandyBox has no way to recover your locked secrets if you forget it.

## 2. Which file holds what

| File | Holds | Encrypted? |
|---|---|---|
| `vault.json` | a random salt, the key method and number of rounds, and a check (the word "SunviWorks" encrypted with your key) | the check only; it never contains the password |
| `bookmarks.json` | your bookmarks | only the fields you locked |

`vault.json` is how MyHandyBox knows a password is right without storing it: it makes a key from what you typed and tries to open the check.

## 3. The algorithms

![How a secret is locked and unlocked](images/vault-flow.svg)

| Step | Algorithm | Settings |
|---|---|---|
| Make a key from the password | **PBKDF2** with **HMAC-SHA-256** | 1,000,000 rounds (written into the file), 16-byte random salt, 32-byte (256-bit) key |
| Encrypt and decrypt a value | **AES-256-GCM** (authenticated encryption) | 12-byte random nonce per value, 16-byte tag |
| Random numbers | .NET `RandomNumberGenerator` | salt, nonce |

Both come from .NET's own `System.Security.Cryptography`. No third-party crypto library is used.

In simple words: PBKDF2 is a deliberate slow step (about a million small calculations), so guessing passwords is very slow for an attacker and unnoticeable for you.
AES-256-GCM both scrambles the value and adds a tamper check: if one bit of the stored text changes, opening it fails instead of giving wrong data.
A new random nonce for every value means two equal secrets look completely different on disk.

An encrypted value looks like this on disk: `enc:v1:<base64 of nonce | tag | scrambled bytes>`. The prefix is a version, so the format can change later without breaking old files.

## 4. The life of a secret

- **Saving.** A locked field's text is encrypted with your key before it is written. The first time, you are asked to make the master password (at least 10 characters).
- **Showing.** Lists show dots. The real text is sent to the page only when you press the eye (it hides itself again after 30 seconds, and when secrets lock) or the copy button.
  Both ask for the password when secrets are locked. A copied secret stays on the clipboard until you copy something else. If your computer keeps a clipboard history, it may be kept there too.
- **Editing.** Changing a bookmark without touching a secret needs no password: the page says "unchanged" and the stored text is kept.
- **Searching and sharing.** Secrets are never searched, never part of **Copy for sharing**, and left out of an export unless you include them.
- **Deleting.** A deleted bookmark keeps its encrypted text in `_deleted/bookmarks.json` until you empty the recycle bin.
- **Changing the master password** (**Settings > Security**): every stored secret is encrypted again, all or nothing, and no copy under the old password is kept in the data folder. Copies you made yourself (a backup) still need the old one.

## 5. Sharing bookmarks with their secrets

Your secrets are encrypted with **your** key, so they are useless to anyone else. To give someone some bookmarks with their passwords,
tick them on the Bookmarks page, choose **Export** and tick **Include secret values** (off at first). **Choose what to send** then lists every value, so you can untick any that
should stay with you. You type a **sharing password** (at least 10 characters; your master password is refused; it is never stored). **Only the secret values are encrypted**: names, addresses, labels and your message stay readable in the file ([the layout](01-architecture.md)).
Without that tick the secret fields go empty, and the person importing is told how many values they have to type. Importing a file with secret values asks for the password and saves them under the receiver's own master password.
A wrong password and a damaged file give the same message on purpose. Send the sharing password by another route than the file, and delete the file afterwards.

## 6. Other protections

| Protection | Where |
|---|---|
| The server listens on `127.0.0.1` only, checks the Host header, and needs a random token on every call | the web server |
| A Content-Security-Policy on every response | the web server |
| Your data folder is separate from the program folder, so secrets are never inside the folder you zip or share | the data folder |
| A bookmark value that looks like a secret (for example `password=...`) is saved with a warning to lock it | the bookmark store |
| Notes warn "not stored encrypted: keep secrets in bookmarks" | the notes page |

## 7. What is NOT protected

1. **There is no "forgot password".** Lose it and the secrets are gone.
2. **A weak password is the weak point, and these files must stay private.** `vault.json` alone lets an attacker guess your password offline; together with `bookmarks.json` the right guess opens every secret. Slowing guesses cannot save "password1". Never share `vault.json`, by email, chat, a shared drive or Git. Use a long password.
3. **Unlocked means readable.** While secrets are unlocked, anyone who can use your session can press the eye button. Lock when you walk away.
4. **Memory.** The key and decrypted values are in the memory of the running program. A memory dump could expose them.
5. **Not encrypted at all:** notes and their pictures, and the readable fields of bookmarks (name, description, tags, unlocked values), by design.
6. **The sharing file** is only as strong as its password. Anyone holding the file can try guesses offline.
7. **No record of who revealed a secret.** The "created / changed by" name is only what was typed on the Welcome page.
