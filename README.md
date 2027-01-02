# MyHandyBox

**Your everyday handy tools: bookmarks you can find again, notes you can write in a moment, and passwords kept safe.**

MyHandyBox is an independently developed, source-available productivity application. Its source code is publicly
accessible for transparency, independent review and personal customisation.

It is a small program that runs on your own computer and opens in your web browser. You save your things in a folder you
choose. There is no account to make, and MyHandyBox does not send your things to anyone. This version is free to use: see
[what you may and may not do](#what-you-may-and-may-not-do).

MyHandyBox is independently designed, developed and maintained by Aseem Sharma with the assistance of AI-powered
development tools. It is published under the SunviWorks brand.

## What is in it

- **Bookmarks.** Keep links, things to copy (an account number, a Wi-Fi name) and passwords together, with a name and tags so you can find them again.
  Click a link to open it; click a text to copy it. Lock a field (the 🔒 button) and it is stored encrypted.
  You can bring in the bookmarks of your browser, and share some with another person.
- **Quick Notes.** Write a note and it saves itself. Paste a screenshot straight into it. Make lists with boxes to tick.
- **To-Do.** Type what you need to do and press Enter. Add tags, pin what matters to the top, or **Select** several to delete together. Add a reminder if you want one, once or repeating: see [To-Do and reminders](#to-do-and-reminders).
- **Keyboard:** press **?** (while not typing in a box) to see the shortcuts of the page you are on. **/** jumps to a page's search box, and **↓** from there goes into the list (**↑ ↓** move through it).
- **Themes:** at the bottom of the **☰** menu choose Auto (follow the computer), Light, Dark, Purple, Orange or Midnight.
- **Search.** One search box (press **Ctrl+K**, or **⌘+K** on a Mac) finds your bookmarks, notes and to-dos, and forgives typing mistakes. See [Finding things](#finding-things).

## Finding things

**Ctrl+K** (**⌘+K** on a Mac) searches your bookmarks, notes and to-dos together. Each page also has its own search box at the top right.

- **Type any words you remember**, in any order. Capitals and accents do not matter, and a plural finds the singular. A word of four letters or
  more also finds a title or tag that writes it apart ("ordermove" finds "Order Move").
- **A typing mistake is forgiven** ("insurance" also finds "insurence"), in words of five letters or more. Such near-misses come after the real matches.
- **First letters** of a title's words find it too ("phc" for *Production Health Check*, three letters or more).
- Put words in **"quotes"** to find them exactly. **created:** and **updated:** search by date, for example `updated:2026-12`.
- **In Search everything** the best matches come first, then pinned items, then the most recently changed. **Show more** lists the rest, a line
  under a result says why it is there, and the **✕** in the box clears it. While the box is empty it lists what you opened from it lately
  (kept in your browser).
- **Carry on where you left off:** close the search and open it again on the same page, and your words and chosen kinds are still there,
  selected so that typing replaces them; they are not saved. Coming back to the tab reads the lists again, so what you renamed or deleted
  elsewhere shows as it is now.
- **Open a result your way:** right-click it or use its **⋯** to open it here or in a new tab, or to **☆ Pin** / **★ Unpin** it. What you have opened is
  greyed; **Clear opened marks** undoes that.
- **Find in a note:** the **Find in this note** box above the title (**Ctrl+Shift+F**, **⌘⇧F** on a Mac) marks every place; **Enter** and the
  arrows move between them.

On Home, **Pinned** is one list, the most recently changed first.

**One item opened from elsewhere.** A pinned or recent item on Home, or a result of Search everything, opens its page showing just that one
bookmark, note or to-do. A bar over the list says so: **✕ Show all** (with the number, or **Esc**) brings the rest back, and so does
searching, filtering or adding something.

## Handy to know while working

- **Notes:** Preview also draws `<svg>` graphics (with a white backing on the dark themes), Base64 pictures, footnotes, callouts and folding sections. When you import Markdown files, **SVG files are saved as PNG for your safety**: an SVG file can carry scripts, so a note never stores one.
- **Flowcharts and charts in notes (optional):** notes written with ```` ```mermaid ```` blocks can show them as drawings, if you add the free Mermaid library. MyHandyBox does not include it. Open **Settings → Quick Notes → Flowcharts and charts**. Either press **Copy install command** and run it in PowerShell (Windows) or a terminal (macOS, Linux) — it downloads version 13.0.0, from jsDelivr, a public copy of the official package — or press **Choose a file…** and pick a `mermaid.min.js` you already have. **Turn off** on the same page stops drawing and keeps the file; **Delete MyHandyBox's copy** then removes it. Mermaid is made by others, not by MyHandyBox. If you use MyHandyBox at work, please check your organisation's policies before adding third-party libraries. Ensuring compliance is your responsibility. Without it a diagram simply shows as its text. Diagrams take a moment to draw, so a note with many or large ones may feel slower; notes without diagrams are not affected.
- **Notes:** one Enter is a new line in Preview. The title and toolbar stay at the top of a long note, **Pin** and **Copy** at the bottom.
- **Bookmarks:** **Export** saves the ticked bookmarks, or all that are shown when none is ticked, as a file you can give to someone; **Choose what to send** lists every bookmark with each of its values, and you can untick any of them. Secret values are left out unless you tick **Include secret values** (they are then protected by a sharing password, which cannot be your master password). Whoever imports a bookmark you sent only in part keeps their own other values, even with **Update mine**. **Import** shows what would change before it does anything: new bookmarks have a tick each, so you can leave some out; for one that differs from yours you see what differs (a secret's text is never shown) and keep yours, take theirs or add it as a copy; and it says how many values come in empty (for example a password that was not sent). **Delete** removes the ticked ones together, with one **Undo**; **Select** does the same for notes and to-dos.
- **Your browser's bookmarks:** an empty Bookmarks page has **Bring from your browser**, which says how to get the file and then takes it in; folders become tags, and pages with the same title are all kept.
- **Tags:** above a list is one line of your most used tags; **＋ N more** opens all of them, with a filter.
- **Desktop shortcut** (Settings > General > Create desktop shortcut…), with Ctrl+Alt and a letter on Windows: a MyHandyBox window that is already open comes to the front on the page you left it on; otherwise the MyHandyBox app is opened if you installed it from Chrome or Edge, else a new browser window, and MyHandyBox is started first when needed. A MyHandyBox tab behind another tab cannot be seen from outside the browser. On Windows no command window appears (MyHandyBox builds a small program for the shortcut on your computer, in `quiet-start/`; where that is not allowed the shortcut still works, with a command window for a moment). On a Mac the icon is a small app, and on Linux it opens a browser tab.
- **Changing the port** (Settings > Data & network): what your browser remembered for the old one, such as the theme and recent searches, starts again, and browser favourites and an installed app still point at the old one. Your things are not affected.
- **Data folder:** when you type another one, you are told whether it holds your data or is new and empty.
- The browser tab shows how many reminders are due.
- **☰ > About** shows which folder is running, in amber when it is under Downloads.
- The Bookmarks heading and its buttons stay in view while you scroll.

## To-Do and reminders

Type what you need to do and press **Enter**. For a reminder, first choose **In 30 min**, **In 2 hours**, **Tomorrow 9:00**, **Next week** or
**Pick date and time**. **Alert me** can remind you earlier (5 minutes to a week before), and **Repeat** makes it daily, on weekdays, weekly,
monthly or yearly. **Remind me** on a bookmark or a note adds a to-do linked to it; a passport or licence bookmark with an expiry date can remind
you three months before.

- **Tags:** add them as you add a to-do, or later with **⋯ > Edit**. The tags above the list show one at a time, and search finds them.
- **Pin:** **⋯ > Pin** keeps a to-do at the top under **Pinned**, whenever it is due. It is in the Pinned box on Home too.
- **Delete several:** choose **Select**, tick them and choose **Delete**. One **Undo** brings them all back. Quick Notes has the same button.
- **A number on the app's icon (optional):** in Edge choose **⋯ > Apps > Install this site as an app** (Chrome: **⋮ > Cast, save and share >
  Install page as app**; Safari: **File > Add to Dock**) and use that icon. It carries the number of due to-dos while the app is open,
  minimised or not; how it looks is up to your browser and computer. MyHandyBox itself must be running. In Chrome the number shows while the
  app is open; Edge was seen to keep it after the app was closed. No number on Windows 11? In **Settings > Personalisation > Taskbar > Taskbar
  behaviours** switch **Show badges on taskbar apps** on and set **Show smaller taskbar buttons** to **Never**; in **Settings > System > Focus**
  switch **Hide badges on taskbar apps** off.

When a reminder is due:

| Where you are | What you see |
|---|---|
| Looking at MyHandyBox | A card at the bottom right of the page, with **Done**, **Snooze** and **✕** |
| Anywhere else (another program or tab), with MyHandyBox running | A small window at the bottom right, on top of your other windows (your browser may open it larger for a moment; on macOS and Linux it is a browser tab) |
| MyHandyBox not running (also after **Quit**), or the computer off or asleep | Nothing at that moment. You are told when it next starts |

- To be reminded also after you switch your computer on, turn on **Start MyHandyBox when I log in to this computer** (the Welcome page offers it, and it is in **☰ > Settings**).
  - **Switch it on and off only in Settings.** On Windows it adds two things, a file in your Startup folder and a task in Task Scheduler (`MyHandyBox sign-in - <your user name>`), and either one alone starts MyHandyBox. If you remove or disable only one of them yourself (for example in Task Manager), MyHandyBox still starts through the other, and a removed one is put back the next time MyHandyBox starts.
  - Switch it off in Settings **before you delete the MyHandyBox folder**.
  - Starting MyHandyBox yourself works as usual, whether or not the start at log in worked.
  - A data folder on a network drive that is not connected yet is waited for, for up to two minutes, by the start at log in. A start you make yourself does not wait: connect the drive and start again.
- **Browser notifications** are an extra pop-up while a MyHandyBox tab is open behind others. Your browser asks your permission; the Welcome page
  and the To-Do page have an **Allow** button.
- **📅 Calendar file** saves your coming reminders for the calendar on your phone, which can then remind you while this computer is off. It is a one-time copy.
- **Sound:** MyHandyBox plays a short sound when a reminder comes due, with or without a page open, once for each one. Choose **Soft chime**,
  **Bell**, **Two beeps** or **Off** in **Settings > To-Do**, and press **Play** to hear it. There is no sound while MyHandyBox is not running or
  the computer sleeps. Do Not Disturb may not silence it. On Linux it needs `paplay` or `aplay`; without them it is silent.
- **Mac notification** (on a Mac only): a notification from macOS when a reminder comes due, also with the browser closed. It appears under the name
  **Script Editor**, and clicking it does not open the to-do. If none appears, allow notifications for Script Editor in **System Settings > Notifications**.
- **Settings > To-Do** switches the window, the browser notifications, the sound and the Mac notification on or off, each by itself, so you may get
  more than one notice if you leave several on. It can also keep your words out of the notifications.

**Turning notifications on.** If your browser blocks them (Edge may say *Automatically blocked*), click the icon at the left of the address
bar, switch **Notifications** on, and reload the page. More from the makers:
[Edge](https://support.microsoft.com/en-us/microsoft-edge/manage-website-notifications-in-microsoft-edge-0c555609-5bf2-479d-a59d-fb30a0b80b2b),
[Chrome](https://support.google.com/chrome/answer/3220216), [Safari](https://support.apple.com/guide/safari/customize-website-notifications-sfri40734/mac).

**"Not secure" in the address bar** is expected: MyHandyBox's address starts with `http`, not `https`. The page comes from your own computer and
this traffic does not leave it. A certificate made at home would only bring bigger warnings.

## What you need

One thing: the **.NET 10 SDK** (the SDK, not only the "runtime"). It is a free download from Microsoft:
<https://dotnet.microsoft.com/download/dotnet/10.0>

**You do not have to check first.** If it is missing when you start MyHandyBox, a page opens with one **Download** button for your computer.
Then:

1. Click **Download**.
2. Open the downloaded file and click **Install**. Say **Yes** if your computer asks for permission.
3. Go back to the MyHandyBox folder and double-click **`start-hidden.bat`** again (a Mac: double-click **`start-hidden.command`**; Linux: open a new terminal window and run **`./start-hidden.sh`** again).

Or download it yourself:

| Your computer | Direct download of the newest .NET 10 SDK |
|---|---|
| Windows (most PCs) | <https://aka.ms/dotnet/10.0/dotnet-sdk-win-x64.exe> |
| Windows on an ARM processor | <https://aka.ms/dotnet/10.0/dotnet-sdk-win-arm64.exe> |
| Mac with an Apple chip (M1 or later) | <https://aka.ms/dotnet/10.0/dotnet-sdk-osx-arm64.pkg> |
| Mac with an Intel chip | <https://aka.ms/dotnet/10.0/dotnet-sdk-osx-x64.pkg> |
| Linux | `sudo apt-get install -y dotnet-sdk-10.0` (Ubuntu), or [Microsoft's instructions](https://learn.microsoft.com/dotnet/core/install/linux) |

MyHandyBox needs nothing else. Details: [docs/03-prerequisites.md](docs/03-prerequisites.md).

## Start it

1. **Extract the zip** (Windows: right-click it, **Extract All**). Then move the folder somewhere you will keep it, not Downloads: your user folder is a good place, such as `C:\Users\<you>\MyHandyBox` (Windows), `/Users/<you>/MyHandyBox` (macOS) or `/home/<you>/MyHandyBox` (Linux).
2. **Windows:** double-click **`start-hidden.bat`**. **Mac:** double-click **`start-hidden.command`** (if the Mac
   refuses, see **On a Mac, the first time** below). **Linux:** open a terminal in the folder
   and run **`./start-hidden.sh`** (if it says "permission denied", run `chmod +x *.sh *.command` once).
3. Your browser opens MyHandyBox at **<http://127.0.0.1:8775>**. The first start takes a little longer, because the program is being prepared.

**It starts fast after that.** The first time, MyHandyBox prepares a ready-to-run copy of itself on your computer, in the folder
`fast-start`, and uses it from then on. You do not have to do anything: it prepares a new one by itself after an update.

The first time, a **Welcome** page asks two small things: your name, and where to keep your things (a folder; it suggests one and creates it for you).
It also offers, if you like, to put a MyHandyBox icon on your desktop (then you never need the start file again), to start MyHandyBox when you log in, and asks whether you want browser notifications for reminders. Whenever the Welcome page appears, it shows
what is set now, so you can keep or change it. To stop MyHandyBox, choose **☰ > Quit** in the page.

Want it to start by itself when you log in to your computer, or to have an icon on your desktop? Both are one click in **☰ > Settings**.
To pin MyHandyBox to the Windows taskbar, make the desktop icon, right-click it, choose **Show more options**, then **Pin to taskbar**.

## Your passwords and secrets

**Your data stays on your computer.** MyHandyBox is designed to work only on your computer. It does not send your bookmarks,
notes, to-dos or secrets to us or to anyone else. It has no telemetry, online account, cloud storage or automatic updates, and it
answers only your own computer.

Other things work on their own, outside MyHandyBox: your web browser and its extensions, your operating system, the .NET
software, websites you open from your bookmarks, and cloud copy services. For example, if your data folder is inside
OneDrive or Dropbox, that service copies your files.

No program can promise complete safety. Read what is and is not protected in the
[security overview](docs/04-security-overview.md).

The first time you lock a field, MyHandyBox asks you to make a **master password** (at least 10 characters). It locks every secret you keep.

- The master password is **never saved anywhere**. **MyHandyBox has no way to recover your locked secrets if you forget it**, and neither do we. Write it down and keep it in a safe place.
- MyHandyBox locks your secrets again by itself after some minutes without use, and whenever you press **Lock**.
- Notes, to-dos and the other fields of a bookmark are **not** encrypted. Keep passwords in a locked bookmark field, not in a note.
- You can change the master password in **Settings**.

More: [docs/02-secret-management.md](docs/02-secret-management.md) and [docs/04-security-overview.md](docs/04-security-overview.md).

## Your things are yours

| | |
|---|---|
| **The program** | this folder (with `fast-start`, the ready-to-run copy it makes). You can replace it with a newer version at any time. |
| **Your things** | your data folder, somewhere else on your computer. Nothing you make is saved in the program folder. |

- To see where the data folder is, hover over the **MyHandyBox** logo, or choose **☰ > Open data folder**.
- **Back up:** choose **☰ > Back up my data** and save the file somewhere safe. Secrets stay encrypted in it; the rest is readable, so keep it private.
- **Move to another computer:** copy the data folder, install MyHandyBox there, and choose that folder in the Welcome page (or in **Settings**).
- **Deleted something by mistake?** Bookmarks, notes and to-dos go to a recycle bin first (**Settings > Deleted items**); you can also press **Undo** right after.

## If something goes wrong

| What you see | What to do |
|---|---|
| "The .NET 10 SDK is required" | Install the .NET 10 SDK, then open a **new** window and start again. |
| "MyHandyBox is already running from another folder" | You started a second copy. Open the running one; to switch, choose **☰ > Quit** there and start the other again. |
| "Could not start on port 8775" | MyHandyBox may already be running (open <http://127.0.0.1:8775>), or another program uses that port. Stop it with `stop.bat` / `./stop.sh`, or choose another port in **Settings > Data & network**. |
| The page says it has stopped | Start it again with `start-hidden.bat` / `./start-hidden.sh`. |
| "... holds port 8775 but does not answer", or the page never loads and starting again only opens it | MyHandyBox is stuck. Stop it with `stop.bat` / `./stop.sh`, then start it again. |
| A band at the top of the page says `myhandybox.settings.json` could not be read | The file was changed by hand and has a mistake, so MyHandyBox started with the default settings. Your things are not affected. Correct the file (write folders with `/`), or delete it, restart MyHandyBox and answer the first questions again. |
| Something is wrong after moving the folder to another computer, or you just want a clean start | Stop MyHandyBox, delete the `fast-start` folder and start again. It is prepared again; nothing of yours is in it. |
| A problem with a file in your data folder | MyHandyBox says which file. Nothing is overwritten; fix the file or restore your backup. |

**Switching fast start off.** Delete the file `fast-start.txt` and the folder `fast-start`. MyHandyBox then prepares itself at every
start, which takes a little longer. *Start when I log in to this computer* and the desktop icon keep working. (Unzipping a new version puts the file
back.) If your computer does not allow the ready-to-run copy, MyHandyBox simply starts the slower way by itself.

**Log file.** MyHandyBox keeps none unless you ask for one. To find out why something fails, you can switch it on: open
`app/myhandybox.settings.json` in a text editor, change `"keepLogFile": false` to `"keepLogFile": true`, then stop MyHandyBox
and start it again. What it does is then written to `app/logs/myhandybox.log`. It does not record your master password or your locked secrets. It can contain names of your items and folders, so read it before you send it to anyone.

Questions or problems: **myhandybox.support@gmail.com**

**On a Mac, the first time.** A downloaded folder may not be allowed to run yet. If double-clicking `start-hidden.command` or
`start.command` says you lack access privileges, open **Terminal**, type `cd ` (with the space), drag the MyHandyBox folder into the window,
press **Enter**, then run:

```bash
chmod +x *.command *.sh
```

If the Mac says it cannot check the file, choose **Open Anyway** in **System Settings > Privacy & Security**. If it still refuses, this
removes the "downloaded from the internet" mark from the folder (run it in the same window, and only on a copy of MyHandyBox you got from us):

```bash
xattr -dr com.apple.quarantine .
```

**Keys on a Mac.** Where this page says **Ctrl**, use **⌘** (Command); where it says **Alt**, use **Option** (⌥). The app itself shows the Mac keys.

## Updating to a new version

Your things are in your data folder, which an update does not touch. What this computer remembers (your name, where the data folder is,
the port) is in one file in the program folder, so keep that file:

1. Choose **☰ > Quit**.
2. Rename your MyHandyBox folder, for example to `MyHandyBox-old`.
3. Unzip the new download **to the same place** and give the folder the **same name** as before. If the unzipped folder holds another folder
   with the files in it, use that inner one.
4. Copy `app/myhandybox.settings.json` from the old folder into the new folder's `app` folder.
5. Start MyHandyBox with its start file, as in "Start it" above (the desktop icon works again once it has started), and check the version in **☰ > About**. When all is well, delete the old folder.

Because the folder has the same place and name, the desktop icon and *Start when I log in to this computer* keep working. Do not unzip the new
version over the old folder: files that are no longer used would stay behind, and on a Mac replacing a folder removes what was in it.

If you had switched fast start off, the download brings `fast-start.txt` back: delete it again.

## Good to know

- MyHandyBox listens on your own computer only (`127.0.0.1`). Do not make that address reachable from a network.
- It is made for one person on one computer. Anyone who can use your computer while you are logged in can open MyHandyBox.
- It runs on Windows, macOS and Linux.
- MyHandyBox does not update itself and does not check for new versions. New versions are on the official page (how to move to one: [Updating to a new version](#updating-to-a-new-version)):
  <https://github.com/SunviWorks/MyHandyBox>

## Check it for yourself

- **MyHandyBox downloads nothing.** It uses no third-party packages and never fetches one from the internet, not on
  the first start and not later. The only thing you need to download is the .NET SDK, from Microsoft. (The Mermaid library for diagrams in notes is optional, and you download it yourself.)
- **You have the complete source code.** It is all in this folder, as plain text. Read it, or scan it with any tool of your choice.
- The start files also tell Microsoft's .NET tool to send no usage data and to look for no updates while it prepares MyHandyBox.

## What you may and may not do

| You may, without asking | You need our written permission first |
|---|---|
| Download and use this version, free | Give copies to anyone outside your organisation |
| Use it at work, inside your organisation (employees and contractors) | Give a changed version to anyone outside your organisation |
| Read and check the source code | Sell it, rent it, or include it in something you sell |
| Change it for yourself, or for use inside your organisation | Offer it to others as an online service |
| Share the link to the official download page | Use its code or artwork in a product you give to others |

- **Source-available is not open source.** You can see the code, but you may not pass MyHandyBox on to others without permission.
- **GitHub.** GitHub's own terms let GitHub users view this repository and copy it ("fork" it) on GitHub. That does not give
  anyone permission to share or sell MyHandyBox in any other way.
- **Free for now.** This version is free. Later we may offer paid versions, subscriptions, commercial licences or other paid
  offers, or ask for an optional payment to support the work.
- **Ownership.** The copyright stays with Aseem (also known as Aseem Sharma). Publishing the code on GitHub does not give
  anyone else ownership.
- **Ideas and bug reports are welcome.** For now, we do not accept code written by others.

This is a short summary. The full rules are in the [licence](LICENSE) and the [terms of use](TERMS.md). If this summary and
those documents say different things, the licence and the terms apply.

## More

- [Documentation](docs/README.md): how it works inside, secrets, requirements, security
- [Licence](LICENSE) · [Terms](TERMS.md) · [Security policy](SECURITY.md)
