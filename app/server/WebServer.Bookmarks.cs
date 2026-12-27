// MyHandyBox
// Developed by Aseem Sharma
//
// The web server's bookmark routes (a part of WebServer: see WebServer.cs for the request flow and the shared helpers).

using System.Net;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;

partial class WebServer
{
    BookmarkStore bookmarks => Services.Bookmarks;

    // Answers the bookmark routes; false when the route is not one of them.
    internal async Task<bool> RouteBookmarksAsync(HttpListenerRequest request, HttpListenerResponse response, string route)
    {
        switch (route)
        {
            // ---- bookmarks (see BookmarkStore.cs)
            case "GET /api/bookmarks":
            {
                var list = bookmarks.List();
                tags.Ensure(list.SelectMany(b => b.Tags));   // keep tags.json in step (suggestions in the tag boxes)
                foreach (var bookmark in list) { bookmark.Tags = tags.Canonical(bookmark.Tags); }
                await SendJsonAsync(response, list);
                break;
            }

            case "POST /api/bookmarks":
            {
                var input = await ReadBodyAsync<Bookmark>(request);
                var (id, warnings) = bookmarks.Save(input);
                tags.Ensure((input.Tags ?? new()).Where(t => !string.IsNullOrWhiteSpace(t)).Select(t => t.Trim()));
                await SendJsonAsync(response, new { id, warnings });
                break;
            }

            case "POST /api/bookmarks/reveal":
            {
                var body = await ReadBodyAsync(request);
                var shown = bookmarks.Reveal(body.Required("id").GetString() ?? "", body.Required("valueId").GetString() ?? "");
                await SendJsonAsync(response, shown);
                break;
            }

            case "POST /api/bookmarks/export":
            {
                var body = await ReadBodyAsync(request);
                var ids = body.Required("ids").EnumerateArray().Select(i => i.GetString() ?? "").ToList();
                var file = BookmarkShare.Export(bookmarks, ids, body.OptionalStrings("secrets") ?? [], body.OptionalString("passphrase") ?? "", body.OptionalString("message"));
                await SendJsonAsync(response, new { file });
                break;
            }

            case "POST /api/bookmarks/import":
            {
                var body = await ReadImportBodyAsync(request);
                var choices = body.OptionalObject("decisions")?.EnumerateObject().ToDictionary(p => p.Name, p => p.Value.ToString());
                var plan = BookmarkShare.Import(bookmarks, body.Required("file").GetString() ?? "",
                    new ImportRequest(body.OptionalString("passphrase") ?? "", body.Required("dryRun").GetBoolean(), choices));
                tags.Ensure(bookmarks.List().SelectMany(b => b.Tags));
                await SendJsonAsync(response, plan);
                break;
            }

            case "POST /api/bookmarks/pin":
            {
                var body = await ReadBodyAsync(request);
                bookmarks.SetPinned(body.Required("id").GetString() ?? "", body.Required("pinned").GetBoolean());
                await SendJsonAsync(response, new { ok = true });
                break;
            }

            case "POST /api/bookmarks/delete":
            {
                var body = await ReadBodyAsync(request);
                bookmarks.Delete(body.Required("id").GetString() ?? "");
                await SendJsonAsync(response, new { ok = true });
                break;
            }

            case "POST /api/bookmarks/restore":
            {
                var body = await ReadBodyAsync(request);
                bookmarks.Restore(body.Required("id").GetString() ?? "");
                await SendJsonAsync(response, new { ok = true });
                break;
            }
            default:
                return false;
        }
        return true;
    }
}
