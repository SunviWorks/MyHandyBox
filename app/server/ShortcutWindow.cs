// MyHandyBox
// Developed by Aseem Sharma
//
// What the desktop shortcut does while MyHandyBox runs, in this order:
//   1. a window already showing MyHandyBox comes forward, on the page it is on;
//   2. else the app installed from this address is opened (InstalledApps);
//   3. else a new browser window is opened.
// A new window is maximised (Windows). Elsewhere windows cannot be looked at, so it is 2 (Mac), else the address is opened.

using System.ComponentModel;
using System.Diagnostics;

// The parts it works with, passed in so that tests can stand in for the desktop and the programs.
sealed record ShortcutParts(Desktop? Desktop, Func<ProcessStartInfo?> InstalledApp, Func<string, ProcessStartInfo> BrowserWindow, Action<ProcessStartInfo> Start, Action Summoned)
{
    // appDir: where myhandybox.run is (and the note for the page goes).
    public static ShortcutParts Real(string appDir, string url)
    {
        var browser = OperatingSystem.IsWindows() ? Launcher.DefaultBrowser() : null;
        return new(
            OperatingSystem.IsWindows() ? BrowserWindows.Real() : null,
            () => InstalledApps.Find(AutoStart.ThisOs, InstalledApps.Folders(), url, browser),
            address => OperatingSystem.IsWindows() ? Launcher.WindowStart(browser, address) : Launcher.OpenStart(address, AutoStart.ThisOs),
            Run,
            () => Summon.Mark(appDir));
    }

    // "open" (Mac) says by its exit code that nothing was opened; other programs are left to run.
    public static void Run(ProcessStartInfo start)
    {
        using var process = Process.Start(start);
        if (Path.GetFileNameWithoutExtension(start.FileName) == "open" && process != null && process.WaitForExit(5000) && process.ExitCode != 0)
            throw new InvalidOperationException($"\"open\" ended with {process.ExitCode}");
    }
}

static class ShortcutWindow
{
    // bringOpen: false right after a start, when a window already open belongs to the program that ran before.
    public static async Task Show(string url, ShortcutParts parts, bool bringOpen)
    {
        parts.Summoned();                                              // before the window gets the focus, so the page finds it
        var desktop = parts.Desktop;
        var now = desktop?.Windows();
        if (bringOpen && desktop?.BringForward != null && BrowserWindows.PickOpen(now!) is var open && open != 0)
        {
            desktop.BringForward(open);                                // refused: Windows flashes it, and a second window would not help
            return;
        }

        var app = parts.InstalledApp();
        if (app != null)
        {
            try { parts.Start(app); }
            catch (Exception ex) when (ex is Win32Exception or InvalidOperationException or IOException)
            {
                Console.WriteLine($"  [warn] Could not open the installed app ({ex.Message}). Opening a browser window instead.");
                app = null;
            }
        }
        if (app == null) parts.Start(parts.BrowserWindow(Launcher.QuickStartUrl(url)));
        if (desktop == null) return;

        var made = await BrowserWindows.WaitFor(now!.Select(w => w.Handle).ToHashSet(), "", desktop, attempts: 100);
        if (made == 0) { Console.WriteLine("  [warn] The new browser window was not found, so it was not maximised."); return; }
        desktop.Maximise(made);
        desktop.BringForward?.Invoke(made);
    }
}
