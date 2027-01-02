// MyHandyBox
// Developed by Aseem Sharma
//
// Entry point. Run it with start.bat (Windows) or start.sh (macOS/Linux) in the folder above,
// which change to this folder (app/) and call:  dotnet run --no-cache Program.cs
// (--no-cache matters: without it, editing only the files in server/ can start a stale build.)
//
// The C# files in server/ are compiled together with this one (see the
// #:property lines). Anything else that is not the app is outside this folder, so
// they can never be compiled into the app.
#:property TargetFramework=net10.0
#:property PublishAot=false
#:property EnableDefaultCompileItems=true
#:property DefaultItemExcludes=$(DefaultItemExcludes);Program.cs

using System.Runtime.InteropServices;

// The start scripts ask a built copy whether it is still current, or tell it that it was just built (see FastStart).
if (args is ["--fast-start", var step]) return FastStart.Run(step, Paths.AppDir, FastStart.Folder);

// "start.bat hidden": start MyHandyBox without a window, then end (see HiddenStart).
if (args.Contains("--hidden")) return HiddenStart.Run();

// The desktop shortcut's windowless copy of this program (see QuietStart and ShortcutStart). It has no console.
if (args is ["--shortcut", var root]) return await ShortcutStart.Run(root);
if (args is ["--shortcut-check"]) return 0;

// The desktop shortcut while MyHandyBox already runs: a start script asks the running program's file to show its window.
if (args is ["--window", var address] && address.StartsWith("http://"))
{
    try
    {
        await ShortcutWindow.Show(address, ShortcutParts.Real(Paths.AppDir, address), bringOpen: true);     // stays until the window is arranged
        return 0;
    }
    catch (Exception ex)
    {
        Console.Error.WriteLine($"Could not open the browser ({ex.Message}). Open {address} yourself.");
        return 1;
    }
}

if (!Directory.Exists(Paths.UiDir))
{
    Console.Error.WriteLine($"Could not find the UI folder at {Paths.UiDir}");
    Console.Error.WriteLine($"Start {Product.Name} with start.bat / start.sh from {Product.Name}'s folder.");
    return 1;
}

AppSettings.EnsureFile();                            // the first start (or a deleted file): myhandybox.settings.json with every default; an existing one is never touched
AppSettings.Load();                                  // your name, from myhandybox.settings.json
if (AppSettings.KeepLogFile) LogFile.Install();          // off unless the person asked for a log file in the settings file
Console.WriteLine("==================================================");
Console.WriteLine($"            {Product.Name} - {Product.Tagline}");
Console.WriteLine($"            Developed by {Product.Developer}");
Console.WriteLine("==================================================");
AutoStart.ForThisComputer().Repair();                // the start at login still points here after a move

// A start nobody is watching (at sign-in, or Restart) may come before the drive of the data folder is connected: wait for it,
// because the port is read from that folder too.
if (Paths.DataDirChosen && Product.Env("RESTARTED") == "1") Startup.WaitForFolder(Paths.DataDir, TimeSpan.FromMinutes(2), TimeSpan.FromSeconds(1));

// The port: "port" in <data>/metadata.json, else in myhandybox.settings.json, else 8775. Read once; a change needs a restart.
int port;
string portSource;
try { port = DataMetadata.ResolvePort(out portSource); }
catch (ArgumentException ex)
{
    Console.Error.WriteLine(ex.Message);
    return 1;
}
DataMetadata.RunningPort = port;

try { Features.Check(Features.All); }          // a product that lists a feature without its partner is told at once, not at the first click
catch (InvalidOperationException ex)
{
    Console.Error.WriteLine(ex.Message);
    return 1;
}

// With a data folder already chosen the stores start now; otherwise the first-run Welcome page creates them.
AppServices? services = null;
if (Paths.DataDirChosen)
{
    try { services = new AppServices(); }
    catch (Exception ex)
    {
        Console.Error.WriteLine($"Could not set up the data folder {Paths.DataDir} (from {Paths.DataDirSource}): {ex.Message}");
        Console.Error.WriteLine($"Check the path in {Product.SettingsFileName}.");
        return 1;
    }
}

using var stop = new CancellationTokenSource();
// Restart from the page: the launcher runs MyHandyBox again when it ends with 42 (same address) or 43 (new address).
// Only a launcher sets MYHANDYBOX_LAUNCHER; started any other way, nothing would start it again.
var exitCode = 0;
Action<bool>? restart = Product.Env("LAUNCHER") == "1"
    ? newAddress => { exitCode = newAddress ? 43 : 42; stop.Cancel(); }
    : null;
var server = new WebServer(port, services, stop.Cancel, restart);

if (!server.TryStart(out var startError))
{
    if (OtherCopy.Running(port) is { } running)
    {
        if (!OtherCopy.IsThisFolder(running))
        {
            OtherCopy.Tell(running, server.Url);
            return 1;
        }
        if (!Startup.Answers(port, TimeSpan.FromSeconds(10)))
        {
            Console.Error.WriteLine($"{Product.Name} from this folder holds port {port} but does not answer. Run stop.bat / stop.sh, then start it again.");
            return 1;
        }
        // this copy is already up (two starts at about the same time): what was asked for is there, so this is no failure
        Console.WriteLine($"  {Product.Name} is running at {server.Url} already.");
        await OpenPage();
        return 0;
    }
    Console.Error.WriteLine($"Could not start on port {port}: {startError}");
    Console.Error.WriteLine($"Is {Product.Name} already running? Run stop.bat / stop.sh, or change \"port\" (now from {portSource}) to another number.");
    return 1;
}

// stop.bat / stop.sh find this process through the pid file.
Startup.WriteMarks(Paths.PidFile, Paths.RunFile, server.Url);
OtherCopy.Remember(port);

Console.CancelKeyPress += (_, e) => { e.Cancel = true; stop.Cancel(); };
using var sigterm = PosixSignalRegistration.Create(PosixSignal.SIGTERM, c => { c.Cancel = true; stop.Cancel(); });
// Windows, the console window is closed: what MyHandyBox started has hidden consoles of its own and would carry on. Windows ends this
// process soon after the handler returns, so it waits until everything has been stopped. (On macOS and Linux a closing terminal
// sends the signal to those programs as well, and start-hidden.sh relies on it staying ignored.)
var stopped = new ManualResetEventSlim();
using var windowClosed = OperatingSystem.IsWindows()
    ? PosixSignalRegistration.Create(PosixSignal.SIGHUP, c => { c.Cancel = true; stop.Cancel(); stopped.Wait(TimeSpan.FromSeconds(4)); })
    : null;

Console.WriteLine();
Console.WriteLine($"  {Product.Name} is running at {server.Url}  (port from {portSource})");
if (Paths.DataDirChosen) Console.WriteLine($"  Your data folder:      {Paths.DataDir}  (from {Paths.DataDirSource})");
if (!Setup.Complete) Console.WriteLine("  First run: the Welcome page in your browser asks a few questions.");
Console.WriteLine("  Keep this window open. Press Ctrl+C, use the Quit button in the page, or run stop to quit.");
Console.WriteLine();

_ = OpenPage();
QuietStart.LookAfter(DesktopShortcut.ForThisComputer());     // the desktop shortcut runs this version (does not delay anything)

await server.RunAsync(stop.Token);

Startup.Remove(Paths.PidFile, Paths.RunFile);
OtherCopy.Forget(port);
Console.WriteLine($"{Product.Name} stopped.");
stopped.Set();
return exitCode;

// After a restart on the same address the open page reloads itself, and a start at login opens nothing.
Task OpenPage()
{
    if (Product.Env("NO_BROWSER") == "1" || Product.Env("RESTARTED") == "1") return Task.CompletedTask;
    return Opened();

    async Task Opened()
    {
        try
        {
            // from the desktop shortcut: the installed app or a window of its own (a window still open belongs to an earlier start)
            if (Product.Env("WINDOW") == "1") await ShortcutWindow.Show(server.Url, ShortcutParts.Real(Paths.AppDir, server.Url), bringOpen: false);
            else Launcher.Open(server.Url);
        }
        catch (Exception ex) { Console.WriteLine($"  Could not open the browser ({ex.Message}). Open {server.Url} yourself."); }
    }
}
