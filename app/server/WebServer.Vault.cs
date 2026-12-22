// MyHandyBox
// Developed by Aseem Sharma
//
// The web server's vault routes: is there a master passphrase, unlock, lock, and change it (a part of WebServer: see WebServer.cs for
// the request flow and the shared helpers). The vault itself is Vault.cs.

using System.Net;

partial class WebServer
{
    // Answers the vault routes; false when the route is not one of them.
    async Task<bool> RouteVaultAsync(HttpListenerRequest request, HttpListenerResponse response, string route)
    {
        switch (route)
        {
            case "GET /api/vault":
                await SendJsonAsync(response, new { exists = vault.Exists, unlocked = vault.IsUnlocked });
                return true;

            case "POST /api/vault/unlock":
            {
                var body = await ReadBodyAsync(request);
                var result = vault.Unlock(body.Required("passphrase").GetString() ?? "");
                await SendJsonAsync(response, new { result = result.ToString() });
                return true;
            }

            case "POST /api/vault/change":
            {
                var body = await ReadBodyAsync(request);
                var current = body.Required("current").GetString() ?? "";
                var next = body.Required("passphrase").GetString() ?? "";
                // no save of a secret may happen while the files are being encrypted again
                var changed = Features.All.Reverse().Aggregate(() => vault.ChangePassphrase(current, next),
                    (inner, feature) => () => feature.Exclusive(Services, inner))();
                await SendJsonAsync(response, changed);
                return true;
            }

            case "POST /api/vault/lock":
                vault.Lock();
                await SendJsonAsync(response, new { ok = true });
                return true;

            default:
                return false;
        }
    }
}
