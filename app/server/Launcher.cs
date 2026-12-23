// MyHandyBox
// Developed by Aseem Sharma
//
// Opens a web address, file or folder with whatever the operating system uses by default.

using System.Diagnostics;

static class Launcher
{
    // Opening the data folder must bring it to the front. Windows may only flash a window that is already open, so a new
    // one is asked for; macOS and Linux hand it to the file manager, which raises its own window.
    public static ProcessStartInfo FolderStart(string folder, HostOs os) => os switch
    {
        HostOs.Windows => new ProcessStartInfo("explorer.exe", $"/n,\"{folder}\""),
        HostOs.Mac => new ProcessStartInfo("open", $"\"{folder}\""),
        _ => new ProcessStartInfo("xdg-open", $"\"{folder}\""),
    };

    public static void OpenFolder(string folder) => Process.Start(FolderStart(folder, AutoStart.ThisOs));

    // The program in a "shell\open\command" line of the registry: the quoted part, or up to the first space.
    public static string? ProgramOf(string command)
    {
        command = command.Trim();
        if (command == "") return null;
        if (command[0] != '"') return command.Split(' ')[0];
        var end = command.IndexOf('"', 1);
        return end > 1 ? command[1..end] : null;
    }

    // --new-window is understood by Edge, Chrome, Firefox and their relatives. Without a known browser: just open the address.
    public static ProcessStartInfo WindowStart(string? browser, string url) => browser == null
        ? new ProcessStartInfo(url) { UseShellExecute = true }
        : new ProcessStartInfo(browser, $"--new-window {url}");

    // Tells the page it was opened by the desktop shortcut (Home then follows the "quick start" setting).
    public static string QuickStartUrl(string url) => url.TrimEnd('/') + "/?quick=1";

    // The desktop shortcut: MyHandyBox in a window of its own (Windows; elsewhere as usual).
    // The task ends once the new window has been maximised (at once where that is not done).
    public static Task OpenInNewWindow(string url)
    {
        url = QuickStartUrl(url);
        if (!OperatingSystem.IsWindows()) { Open(url); return Task.CompletedTask; }
        var browser = DefaultBrowser();
        var before = NewWindow.Handles();
        Process.Start(WindowStart(browser, url));
        return NewWindow.MaximiseWhenItAppears(before);
    }

    // The program of the default browser (Windows), or null when it cannot be told.
    [System.Runtime.Versioning.SupportedOSPlatform("windows")]
    static string? DefaultBrowser()
    {
        string? browser = null;
        try
        {
            using var choice = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\Shell\Associations\UrlAssociations\http\UserChoice");
            if (choice?.GetValue("ProgId") is string id)
            {
                using var command = Microsoft.Win32.Registry.ClassesRoot.OpenSubKey(id + @"\shell\open\command");
                browser = ProgramOf(command?.GetValue(null) as string ?? "");
            }
        }
        catch (Exception ex) when (ex is System.Security.SecurityException or UnauthorizedAccessException or IOException)
        {
            Console.WriteLine($"  [warn] Could not find the default browser: {ex.Message}");
        }
        return browser != null && File.Exists(browser) ? browser : null;
    }

    // A small window for a reminder: without tabs or address bar (--app) in Edge, Chrome and their relatives (the page then
    // sizes itself: a browser already running ignores a size asked for here), an ordinary new window in Firefox, else a tab.
    public static ProcessStartInfo SmallWindowStart(string? browser, string url)
    {
        var name = browser == null ? "" : browser.Split('\\', '/')[^1].ToLowerInvariant().Replace(".exe", "");
        return name switch
        {
            "chrome" or "msedge" or "brave" or "vivaldi" or "opera" or "chromium" => new ProcessStartInfo(browser!, $"--app={url}"),
            "firefox" => new ProcessStartInfo(browser!, $"--new-window {url}"),
            _ => new ProcessStartInfo(url) { UseShellExecute = true },
        };
    }

    // macOS and Linux: a tab of the default browser.
    public static void OpenSmallWindow(string url)
    {
        if (!OperatingSystem.IsWindows()) { Open(url); return; }
        var before = NewWindow.Handles();
        Process.Start(SmallWindowStart(DefaultBrowser(), url));
        _ = NewWindow.KeepOnTopWhenItAppears(before, "Reminder");
    }

    public static void Open(string pathOrUrl)
    {
        if (OperatingSystem.IsWindows())
            Process.Start(new ProcessStartInfo(pathOrUrl) { UseShellExecute = true });
        else if (OperatingSystem.IsMacOS())
            Process.Start("open", pathOrUrl);
        else
            Process.Start("xdg-open", pathOrUrl);
    }
}
