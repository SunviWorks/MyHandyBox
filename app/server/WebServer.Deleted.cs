// MyHandyBox
// Developed by Aseem Sharma
//
// The API of the recycle bin (see DeletedItems.cs).

using System.Net;

partial class WebServer
{
    async Task<bool> RouteDeletedAsync(HttpListenerRequest request, HttpListenerResponse response, string route)
    {
        switch (route)
        {
            case "GET /api/deleted":
                await SendJsonAsync(response, Deleted().List());
                return true;

            case "POST /api/deleted/empty":
            {
                var body = await ReadBodyAsync(request);
                var removed = Deleted().Empty(body.OptionalStrings("kinds")?.ToList() ?? []);
                Console.WriteLine($"  Removed {removed} deleted item(s) for good.");
                await SendJsonAsync(response, new { removed });
                return true;
            }

            default:
                return false;
        }
    }

    DeletedItems Deleted() => new(Services);
}
