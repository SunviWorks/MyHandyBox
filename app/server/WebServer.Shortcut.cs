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
                await SendJsonAsync(response, new { exists = shortcut.Exists, key = shortcut.Key, keysWork = OperatingSystem.IsWindows() });
                return true;

            case "POST /api/shortcut":
            {
                var body = await ReadBodyAsync(request);
                shortcut.Create(body.OptionalString("key") ?? "");
                await SendJsonAsync(response, new { ok = true });
                return true;
            }

            case "POST /api/shortcut/remove":
                shortcut.Remove();
                await SendJsonAsync(response, new { ok = true });
                return true;

            default:
                return false;
        }
    }
}
