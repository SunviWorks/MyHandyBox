# 03 - Prerequisites: what you need to run MyHandyBox

## 1. The checklist

| # | You need | Why |
|---|---|---|
| 1 | **The .NET 10 SDK** (the SDK, not only the "runtime"), version 10.0.100 or later | MyHandyBox is a .NET 10 *file-based* app started with `dotnet run`. The SDK contains the compiler that does this. A newer .NET alone (for example 11) is not enough, and preview versions are not chosen over released ones. |
| 2 | **A current web browser** (Edge, Chrome, Firefox, Safari) | The screens are web pages. |
| 3 | **The MyHandyBox folder** (unzipped) | It holds `app/` and the start and stop files. |
| 4 | **A folder you can write to** for your data | The Welcome page suggests one and creates it. |
| 5 | **Port 8775** free | The address is `http://127.0.0.1:8775`. You can choose another port in **Settings > Data & network**. |

You do **not** need: Visual Studio, a project file, Node.js, Docker, a database, or an internet connection (except to download the SDK).

## 2. Installing the .NET 10 SDK

If it is missing, the start script opens a page with one download button for your computer (`app/help/`). Or use these direct links:

| Your computer | Direct download of the newest .NET 10 SDK |
|---|---|
| Windows (most PCs) | <https://aka.ms/dotnet/10.0/dotnet-sdk-win-x64.exe> |
| Windows on an ARM processor | <https://aka.ms/dotnet/10.0/dotnet-sdk-win-arm64.exe> |
| Mac with an Apple chip (M1 or later) | <https://aka.ms/dotnet/10.0/dotnet-sdk-osx-arm64.pkg> |
| Mac with an Intel chip | <https://aka.ms/dotnet/10.0/dotnet-sdk-osx-x64.pkg> |
| Linux | `sudo apt-get install -y dotnet-sdk-10.0` (Ubuntu), or [Microsoft's instructions](https://learn.microsoft.com/dotnet/core/install/linux) |

Install it, and open a **new** terminal window. Check with:

```
dotnet --version
```

It should print `10.0.100` or higher. `app/global.json` asks for that, so the start scripts can tell you clearly when the right SDK is missing, list the ones they found, and offer the download page.

## 3. Starting and stopping

| | Windows | macOS and Linux |
|---|---|---|
| Start | double-click `start.bat` | `./start.sh` |
| Start with no window | double-click `start-hidden.bat` | `./start-hidden.sh` |
| Stop | **☰ > Quit** in the page, or `stop.bat` | **☰ > Quit** in the page, or `./stop.sh` |

On a Mac you can double-click `start.command`, `start-hidden.command` and `stop.command` instead. If `./start.sh` says "permission denied", or the Mac says you lack access privileges, run `chmod +x *.sh *.command` once (see also "On a Mac, the first time" in the README). Starting again while it runs opens the page of the running copy and stops nothing.
While it runs, MyHandyBox keeps two small files in `app/` (`myhandybox.pid`, `myhandybox.run`). The stop scripts stop that process only if it really is this copy, so a number left over from a crash never ends another program.

Environment variables you can set before starting (all optional): `MYHANDYBOX_DATA` (the data folder; then the Welcome page does not ask for it) and `MYHANDYBOX_NO_BROWSER=1` (do not open the browser).

## 4. System notes

### Fast start

While the file `fast-start.txt` is in the MyHandyBox folder (it is, unless you delete it), MyHandyBox prepares a ready-to-run copy of
itself once, in the folder `fast-start`, and starts from it. It prepares a new one after an update. This needs a folder you can write
to. To switch it off, delete `fast-start.txt` and the `fast-start` folder.

Keep the folder somewhere it can stay, such as your user folder (`C:\Users\<you>\MyHandyBox`, `/Users/<you>/MyHandyBox` or `/home/<you>/MyHandyBox`), not Downloads: the desktop icon and start at login point to it.

**Windows.** `start.bat` works in a plain Command Prompt and needs neither PowerShell nor VBScript.
"Could not copy ... being used by another process" means an older copy is still running: stop it first (`stop.bat`).
Paths in settings files need forward slashes or doubled backslashes (`C:/MyData` or `C:\\MyData`).
Windows limits a path to about 260 characters; a very long data folder path can make MyHandyBox ask for a shorter one.

**macOS.** Use Terminal. Apple Silicon and Intel Macs both work; install the SDK that matches your Mac. If `./start.sh` says "permission denied", run `bash start.sh`, or `chmod +x *.sh` once. After installing .NET, open a new terminal window.

**Linux.** Tested on Ubuntu. Opening a file or folder uses `xdg-open`.

## 5. Browsers

Any current browser works for everything. For reminder pop-ups from an open tab, allow notifications for `127.0.0.1:8775`. The reminder sound needs `paplay` or `aplay` on Linux; the Mac notification needs notifications allowed for Script Editor. On Windows the small reminder
window has no address bar with Edge or Chrome; on macOS and Linux it is a browser tab. If you open several bookmarks at once, your browser may ask you to allow pop-ups for `127.0.0.1:8775`.

## 6. Networks

MyHandyBox needs no internet connection to run and listens on `127.0.0.1` only. MyHandyBox itself does not connect to the internet and downloads no packages.

## 7. Quick troubleshooting

First look at what the MyHandyBox window shows. If it runs without a window, or you need to look later, switch on the log file:
set `"keepLogFile": true` in `app/myhandybox.settings.json`, start MyHandyBox again and repeat what went wrong. Then read
`app/logs/myhandybox.log` around that time.

| Symptom | Likely cause | Fix |
|---|---|---|
| "The .NET 10 SDK is required but 'dotnet' was not found" | The SDK is not installed, or the terminal was opened before | Install it, open a **new** terminal |
| `dotnet run` complains about the SDK version | The SDK is older than 10.0.100 | Install the .NET 10 SDK |
| "MyHandyBox is already running from another folder" | A second copy was started | Open the running one; to switch, **☰ > Quit** there and start the other again |
| "Could not start on port 8775" | Already running, or another program uses the port | Run `stop.bat` / `./stop.sh`, or choose another port |
| "... holds port 8775 but does not answer", or the page never loads and starting again only opens it | A copy from this folder is stuck | Run `stop.bat` / `./stop.sh`, then start it again |
| "... is still inside the zip file" | The start file was run without extracting the zip | Right-click the zip, **Extract All**, and start it from the new folder |
| The page says setup is needed | The Welcome page was not finished | Finish it (your name and a data folder) |
| Something is wrong after moving the folder to another computer | The ready-to-run copy does not suit this computer | Delete the `fast-start` folder; it is prepared again |
| "Secrets are locked" | The vault is locked | Enter your master password |
