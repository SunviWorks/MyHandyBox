// MyHandyBox
// Developed by Aseem Sharma
//
// The API of the things that look after the person's data and MyHandyBox itself: "Back up my data" (see Backup.cs) and the log
// (see LogFile.cs), where a page tells about an error it hit.

using System.Net;

partial class WebServer
{
    string pageLogMinute = "";
    int pageLogCount;
    internal Func<DateTime> Clock = () => DateTime.Now;          // the tests set the minute

    async Task<bool> RouteSupportAsync(HttpListenerRequest request, HttpListenerResponse response, string route)
    {
        switch (route)
        {
            case "POST /api/backup":
                using (var zip = Backup.Create()) await SendStreamAsync(response, zip, "application/zip");
                return true;

            // A page that hit an error tells the log (what and where, no more than 500 characters; at most 30 a minute).
            case "POST /api/log":
            {
                var body = await ReadBodyAsync(request);
                var page = (body.OptionalString("page") ?? "").Trim();
                var message = (body.OptionalString("message") ?? "").Trim();
                var minute = Clock().ToString("HH:mm");
                if (pageLogMinute != minute) { pageLogMinute = minute; pageLogCount = 0; }
                if (++pageLogCount <= 30)
                    Console.WriteLine($"  [page {(page.Length > 80 ? page[..80] : page)}] {(message.Length > 500 ? message[..500] : message)}");
                await SendJsonAsync(response, new { ok = true });
                return true;
            }

            default:
                return false;
        }
    }
}
