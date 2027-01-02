// MyHandyBox
// Developed by Aseem Sharma
//
// The API of the desktop shortcut (see DesktopShortcut.cs).

using System.Net;

partial class WebServer
{
    async Task<bool> RouteShortcutAsync(HttpListenerRequest request, HttpListenerResponse response, string route)
    {
        var shortcut = DesktopShortcut.ForThisComputer();
        switch (route)
        {
            case "GET /api/shortcut":
                await SendJsonAsync(response, new { exists = shortcut.Exists, key = shortcut.Key, keysWork = OperatingSystem.IsWindows(),
                    inDownloads = Setup.IsInDownloads(Paths.RootDir, Environment.GetFolderPath(Environment.SpecialFolder.UserProfile)),
                    moveTo = Setup.MoveTarget(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile)) });
                return true;

            case "POST /api/shortcut":
            {
                var body = await ReadBodyAsync(request);
                shortcut.Create(body.OptionalString("key") ?? "");
                QuietStart.LookAfter(shortcut);
                await SendJsonAsync(response, new { ok = true });
                return true;
            }

            case "POST /api/shortcut/remove":
                shortcut.Remove();
                await SendJsonAsync(response, new { ok = true });
                return true;

            // the page that got the focus asks whether the desktop shortcut brought it there (see Summon)
            case "POST /api/summoned":
                await SendJsonAsync(response, new { search = Summon.Take(Paths.AppDir, DateTime.UtcNow) && AppSettings.QuickStartSearch });
                return true;

            default:
                return false;
        }
    }
}
