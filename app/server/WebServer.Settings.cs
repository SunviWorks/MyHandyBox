// MyHandyBox
// Developed by Aseem Sharma
//
// The API of the Settings page and of the menu: read and save settings, restart, open the data folder.

using System.Net;

partial class WebServer
{
    async Task<bool> RouteSettingsAsync(HttpListenerRequest request, HttpListenerResponse response, string route)
    {
        switch (route)
        {
            case "GET /api/settings":
            {
                var reply = new Dictionary<string, object?> { ["settings"] = SettingsCatalog.Describe(), ["restartNeeded"] = RestartNeeded(), ["url"] = NextUrl(), ["canRestart"] = requestRestart != null };
                foreach (var feature in Features.All) feature.SettingsReply(reply);
                await SendJsonAsync(response, reply);
                return true;
            }

            case "POST /api/settings":
            {
                var body = await ReadBodyAsync(request);
                SettingsCatalog.Save(body, port);
                await SendJsonAsync(response, new { restartNeeded = RestartNeeded(), url = NextUrl() });
                return true;
            }

            case "POST /api/restart":
            {
                if (requestRestart == null)
                    throw new ArgumentException($"{Product.Name} cannot restart itself because it was not started by a start script. Quit it, then start it again.");
                if (Features.All.Select(f => f.BusyMessage(this)).FirstOrDefault(m => m != null) is { } busy) throw new ArgumentException(busy);
                var newAddress = SettingsCatalog.NextPort() != port;
                await SendJsonAsync(response, new { url = NextUrl() });
                Console.WriteLine($"Restarting {Product.Name}...");
                requestRestart(newAddress);
                return true;
            }

            case "POST /api/open-data-folder":
                try { openFolder(Paths.DataDir); }
                catch (Exception ex) { throw new ArgumentException($"Could not open {Paths.DataDir}: {ex.Message}"); }
                await SendJsonAsync(response, new { ok = true });
                return true;

            default:
                return false;
        }
    }

    // Saved settings that only a restart puts into use.
    bool RestartNeeded() => Paths.DataDirChosen
        && (SettingsCatalog.NextPort() != port || !SettingsCatalog.SameFolder(SettingsCatalog.NextDataFolder(), Paths.DataDir));

    string NextUrl() => Paths.DataDirChosen ? $"http://127.0.0.1:{SettingsCatalog.NextPort()}/" : Url;
}
