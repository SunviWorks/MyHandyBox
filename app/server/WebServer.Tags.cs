// MyHandyBox
// Developed by Aseem Sharma
//
// Unused tags, for the Settings page: the ones in tags.json that no item carries any more. Removing them only tidies the
// suggestions; items are not touched. Deleted items that can still be restored keep their own tags, so they do not count.

using System.Net;

partial class WebServer
{
    async Task<bool> RouteTagCleanupAsync(HttpListenerRequest request, HttpListenerResponse response, string route)
    {
        switch (route)
        {
            case "GET /api/tags/unused":
                await SendJsonAsync(response, UnusedTags());
                return true;

            case "POST /api/tags/remove-unused":
            {
                var body = await ReadBodyAsync(request);
                var asked = (body.OptionalStrings("names") ?? []).ToHashSet(StringComparer.OrdinalIgnoreCase);
                // checked again now: a tag that was put on something since the list was shown stays
                await SendJsonAsync(response, new { removed = tags.Remove(UnusedTags().Where(asked.Contains)) });
                return true;
            }

            default:
                return false;
        }
    }

    // Every feature says which tags its things carry (one that cannot tell, because something is unreadable, says so and nothing is removed).
    List<string> UnusedTags()
    {
        var used = Features.All.SelectMany(f => f.UsedTags(Services)).ToHashSet(StringComparer.OrdinalIgnoreCase);

        return tags.Names().Where(name => !used.Contains(name)).ToList();
    }
}
