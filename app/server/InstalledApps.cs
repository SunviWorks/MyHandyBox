// MyHandyBox
// Developed by Aseem Sharma
//
// Finds the app that Chrome, Edge or a relative installed from THIS address, so that the desktop shortcut can open it.
// Such a browser names an installed app after the address it came from (a hash of it), and writes that name into the
// entry it makes: the Start menu shortcut on Windows, the app bundle on a Mac. Linux is not looked at: opening the app
// there would open another window at every press, which is no better than the tab it opens today.

using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;

static class InstalledApps
{
    // The browser's name for the app installed from "url": 32 letters from a to p, from a hash of a hash of the address.
    public static string IdFor(string url)
    {
        var hash = SHA256.HashData(SHA256.HashData(Encoding.UTF8.GetBytes(url)));
        return string.Concat(hash.Take(16).Select(b => $"{(char)('a' + (b >> 4))}{(char)('a' + (b & 15))}"));
    }

    // Where this computer's browsers put installed apps. MYHANDYBOX_APPS_DIR (the product's prefix) names another folder, so that
    // tests never read the real Start menu.
    public static IEnumerable<string> Folders() => Product.Env("APPS_DIR") is { Length: > 0 } named ? [named] : Folders(AutoStart.ThisOs);

    public static IEnumerable<string> Folders(HostOs os) => os switch
    {
        HostOs.Windows => [Environment.GetFolderPath(Environment.SpecialFolder.Programs)],
        HostOs.Mac => [Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Applications")],
        _ => [],
    };

    // What opens the installed app, or null when there is none. "browser" is the default browser's program: its app wins.
    public static ProcessStartInfo? Find(HostOs os, IEnumerable<string> folders, string url, string? browser)
    {
        if (os == HostOs.Linux) return null;
        // installed from either of the two names the address can be opened under
        string[] ids = [IdFor(url), IdFor(url.Replace("127.0.0.1", "localhost"))];
        var found = folders.Where(Directory.Exists).SelectMany(folder => os == HostOs.Windows ? Shortcuts(folder, ids) : Bundles(folder, ids)).ToList();
        if (found.Count == 0) return null;

        var preferred = browser == null ? "" : browser.Split('\\', '/')[^1].Replace(".exe", "", StringComparison.OrdinalIgnoreCase);
        var chosen = found.OrderByDescending(app => preferred != "" && app.MadeBy.StartsWith(preferred, StringComparison.OrdinalIgnoreCase)).First();
        if (os == HostOs.Windows) return new ProcessStartInfo(chosen.Path) { UseShellExecute = true };
        var open = new ProcessStartInfo("open");
        open.ArgumentList.Add(chosen.Path);
        return open;
    }

    static readonly EnumerationOptions Readable = new() { RecurseSubdirectories = true, IgnoreInaccessible = true, MaxRecursionDepth = 3 };

    static IEnumerable<(string Path, string MadeBy)> Shortcuts(string folder, string[] ids)
    {
        if (!OperatingSystem.IsWindows()) yield break;
        foreach (var file in Directory.EnumerateFiles(folder, "*.lnk", Readable))
        {
            (string Target, string Arguments, string Key, string Icon) link;
            try { link = ShellLink.Read(file); }
            catch (Exception ex) when (ex is IOException or COMException or UnauthorizedAccessException or ArgumentException) { continue; }     // silent-ok: another program's broken shortcut
            if (ids.Any(id => link.Arguments.Contains("--app-id=" + id, StringComparison.Ordinal)))
                yield return (file, Path.GetFileName(link.Target));                  // chrome_proxy.exe, msedge_proxy.exe
        }
    }

    static IEnumerable<(string Path, string MadeBy)> Bundles(string folder, string[] ids)
    {
        foreach (var bundle in Directory.EnumerateDirectories(folder, "*.app", Readable))
        {
            string about;
            try { about = File.ReadAllText(System.IO.Path.Combine(bundle, "Contents", "Info.plist")); }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { continue; }                                          // silent-ok: not an app of this kind
            if (ids.Any(id => about.Contains(id, StringComparison.Ordinal))) yield return (bundle, "");
        }
    }
}
