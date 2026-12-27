// MyHandyBox
// Developed by Aseem Sharma
//
// What the export and import routes of the features share.

using System.Net;
using System.Text.Json;

partial class WebServer
{
    // For an import: the file travels as text inside the request, so the request may be bigger than the file's own limit.
    static async Task<JsonElement> ReadImportBodyAsync(HttpListenerRequest request)
    {
        var limit = Math.Max(AppSettings.MaxRequestBytes, AppSettings.MaxExportBytes * 3 / 2 + 1024 * 1024);
        try { return JsonDocument.Parse(await ReadBytesAsync(request, limit, $"That file is too big ({AppSettings.MaxExportMegabytes} MB at most). The limit is in Settings.")).RootElement.Clone(); }
        catch (JsonException) { throw new ArgumentException(NotJson); }
    }
}
