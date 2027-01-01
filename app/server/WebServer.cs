// MyHandyBox
// Developed by Aseem Sharma
//
// A tiny local web server: serves the pages in UI/ and a small JSON API.
//
// Protection against malicious websites open in the same browser:
//   - listens on 127.0.0.1 only
//   - rejects requests whose Host header is not 127.0.0.1/localhost (DNS rebinding)
//   - a random token is created at every start, written into each served page,
//     and every /api call must send it back in the X-Auth-Token header

using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

partial class WebServer
{
    // What the server fills in when it serves a page: this run's token (so the page's JavaScript can call the API) and who the product is.
    // The top bar's links and the page scripts of the features come from Features.cs, so no page names a feature.
    const string TokenPlaceholder = "__TOKEN__", ProductNamePlaceholder = "__PRODUCT_NAME__", ProductSlugPlaceholder = "__PRODUCT_SLUG__", ProductInitialPlaceholder = "__PRODUCT_INITIAL__",
        NavPlaceholder = "__NAV__", FeatureScriptsPlaceholder = "__FEATURE_SCRIPTS__";

    HttpListener listener = new();
    volatile AppServices? services;          // null until the data folder is chosen (the Welcome page creates them)
    AppServices Services => services ?? throw new SetupRequiredException();
    Vault vault => Services.Vault;
    TagStore tags => Services.Tags;
    readonly string token = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
    readonly int port;
    readonly Action requestStop;
    readonly Action<bool>? requestRestart;     // null: not started by a start script, so nothing would start it again
    readonly Action<string> openFolder;
    readonly TimeSpan tickEvery;

    public string Url { get; }

    public WebServer(int port, AppServices? services, Action requestStop, Action<bool>? requestRestart = null, Action<string>? openFolder = null, TimeSpan? tickEvery = null)
    {
        this.tickEvery = tickEvery ?? TimeSpan.FromSeconds(5);
        this.requestRestart = requestRestart;
        this.openFolder = openFolder ?? Launcher.OpenFolder;
        this.port = port;
        this.services = services;
        this.requestStop = requestStop;
        Url = $"http://127.0.0.1:{port}/";
        listener.Prefixes.Add(Url);
    }

    public bool TryStart(out string error)
    {
        return StartListening(() => listener.Start(), () => { listener = new HttpListener(); listener.Prefixes.Add(Url); }, out error);
    }

    // On Linux and macOS .NET's listener fails with ArgumentNullException when a browser connects at the very moment it starts
    // (an open page after Restart). It is tried again with a new one; collecting closes the socket the failed one left open.
    internal static bool StartListening(Action start, Action renew, out string error)
    {
        const int tries = 10;
        for (var attempt = 1; ; attempt++)
        {
            try { start(); error = ""; return true; }
            catch (Exception ex) when (ex is HttpListenerException or System.Net.Sockets.SocketException) { error = ex.Message; return false; }   // Linux and macOS may say it either way
            catch (ArgumentNullException) when (attempt < tries)
            {
                GC.Collect();
                GC.WaitForPendingFinalizers();
                Thread.Sleep(50);                  // wait-ok: the connection that got in the way has to be gone
                renew();
            }
            catch (ArgumentNullException) { error = "a browser kept connecting while it was starting; try again."; return false; }
        }
    }

    public async Task RunAsync(CancellationToken stop)
    {
        var ticking = TickAsync(stop);
        var answering = new System.Collections.Concurrent.ConcurrentDictionary<Task, bool>();      // the requests not yet answered
        while (!stop.IsCancellationRequested)
        {
            HttpListenerContext context;
            try { context = await listener.GetContextAsync().WaitAsync(stop); }
            catch (OperationCanceledException) { break; }
            catch (HttpListenerException) { break; }

            var handled = Task.Run(() => HandleAsync(context));
            answering[handled] = true;
            _ = handled.ContinueWith(done => answering.TryRemove(done, out _), TaskScheduler.Default);
        }
        // What is still running is ended first, and whoever waits for an answer (the result of a run) gets it before the door closes.
        await Task.WhenAll(Features.All.Select(f => f.StoppingAsync(this)));
        await Task.WhenAny(Task.WhenAll(answering.Keys), Task.Delay(TimeSpan.FromSeconds(5)));
        listener.Stop();
        await ticking;
    }

    // ---- request routing --------------------------------------------------

    async Task HandleAsync(HttpListenerContext context)
    {
        var request = context.Request;
        var response = context.Response;

        try
        {
            response.Headers["X-Content-Type-Options"] = "nosniff";
            response.Headers["Referrer-Policy"] = "no-referrer";
            response.Headers["Cache-Control"] = "no-store";
            response.Headers["Content-Security-Policy"] = ContentSecurityPolicy;

            if (!HostIsLocal(request))
            {
                await SendTextAsync(response, "Forbidden", 403);
                return;
            }

            var path = request.Url!.AbsolutePath;
            if (path.StartsWith("/api/"))
            {
                if (!ApiCallIsAllowed(request))
                {
                    await SendJsonAsync(response, new { error = "Invalid or missing session token." }, 403);
                    return;
                }
                await HandleApiAsync(request, response, path);
            }
            else
            {
                await ServeFileAsync(response, path);
            }
        }
        catch (Exception ex)
        {
            // Unexpected: the console gets everything, the browser only a reference (paths and exception text stay on this machine's console).
            var reference = Guid.NewGuid().ToString("N")[..8];
            Console.WriteLine($"  [error {reference}] {request.HttpMethod} {request.Url?.AbsolutePath}: {ex}");
            try { await SendJsonAsync(response, new { error = $"{Product.Name} hit an unexpected problem (reference {reference}). The details are in the {Product.Name} console window.", reference }, 500); }
            catch (Exception) { response.Abort(); }      // the error answer failed too (the browser went away): drop the connection
        }
    }

    // What the browser may load and run, on every response. The pages already have no inline script, no inline style attribute and no
    // eval (the project checks that on every change), so this is a second wall behind the "text only" rule: an injected tag would not run.
    // img-src allows data: and blob: for note pictures. frame-ancestors 'self': only the app's own pages may frame its pages (a page of
    // a feature can embed notes.html in an iframe; 'none' would block that), no other site may (clickjacking).
    const string ContentSecurityPolicy =
        "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; " +
        "object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'";

    bool HostIsLocal(HttpListenerRequest request)
    {
        var host = request.Headers["Host"];
        return host == $"127.0.0.1:{port}" || host == $"localhost:{port}";
    }

    bool ApiCallIsAllowed(HttpListenerRequest request)
    {
        var supplied = Encoding.UTF8.GetBytes(request.Headers["X-Auth-Token"] ?? "");
        return CryptographicOperations.FixedTimeEquals(supplied, Encoding.UTF8.GetBytes(token));
    }

    // ---- the API ----------------------------------------------------------

    // These work before the first-run setup is complete; everything else answers "setup-required".
    static readonly HashSet<string> SetupRoutes = ["GET /api/info", "GET /api/setup", "GET /api/setup/folder", "POST /api/setup", "POST /api/shutdown", "POST /api/restart", "POST /api/log", "GET /api/prompt"];

    async Task HandleApiAsync(HttpListenerRequest request, HttpListenerResponse response, string path)
    {
        try
        {
            await RouteApiAsync(request, response, path);
        }
        catch (SetupRequiredException)           // the Welcome page has not been completed yet
        {
            await SendJsonAsync(response, new { error = $"{Product.Name} needs its first-run setup.", code = "setup-required" }, 409);
        }
        catch (VaultLockedException)
        {
            await SendJsonAsync(response, new { error = "Secrets are locked.", code = "vault-locked" }, 423);
        }
        catch (ConflictException ex)
        {
            await SendJsonAsync(response, new { error = ex.Message, code = ex.Code }, 409);
        }
        catch (DataFileProblemException ex)      // a data file the person can repair: the message names it and says what to do
        {
            Console.WriteLine($"  [error] {ex.Message}");
            await SendJsonAsync(response, new { error = ex.Message }, 500);
        }
        catch (SharingPasswordException ex)      // said at the box it was typed in; nothing that was typed is logged
        {
            await SendJsonAsync(response, new { error = ex.Message, code = "sharing-password" }, 400);
        }
        catch (ArgumentException ex)             // the user typed something we cannot accept
        {
            Console.WriteLine($"  [refused] {request.HttpMethod} {request.Url?.AbsolutePath}: {ex.Message}");      // the reason only, never what was sent
            await SendJsonAsync(response, new { error = ex.Message }, 400);
        }
        catch (KeyNotFoundException ex)
        {
            await SendJsonAsync(response, new { error = ex.Message }, 404);
        }
    }

    async Task RouteApiAsync(HttpListenerRequest request, HttpListenerResponse response, string path)
    {
        var route = $"{request.HttpMethod} {path}";
        if (!Setup.Complete && !SetupRoutes.Contains(route)) throw new SetupRequiredException();

        if (await RouteSettingsAsync(request, response, route)) return;
        if (await RouteDeletedAsync(request, response, route)) return;
        if (await RouteShortcutAsync(request, response, route)) return;
        if (await RouteSupportAsync(request, response, route)) return;
        if (await RouteTagCleanupAsync(request, response, route)) return;
        if (await RouteVaultAsync(request, response, route)) return;

        switch (route)
        {
            case "GET /api/info":
            {
                var info = new Dictionary<string, object?>
                {
                    ["dataFolder"] = Paths.DataDirChosen ? Paths.DataDir : null, ["dataFolderSource"] = Paths.DataDirSource, ["needsSetup"] = !Setup.Complete,
                    ["appFolder"] = Paths.RootDir,       // which copy this is (About)
                    ["inDownloads"] = Setup.IsInDownloads(Paths.RootDir, Environment.GetFolderPath(Environment.SpecialFolder.UserProfile)),
                    ["quickStartSearch"] = AppSettings.QuickStartSearch,
                    ["homeItems"] = Paths.DataDirChosen ? DataMetadata.HomeItems : DataMetadata.DefaultHomeItems,
                    ["port"] = port, ["canRestart"] = requestRestart != null, ["version"] = Environment.Version.ToString(), ["features"] = Features.All.Select(f => f.Id),
                    ["product"] = new { name = Product.Name, slug = Product.Slug, tagline = Product.Tagline, publisher = Product.Publisher, developer = Product.Developer, version = Product.Version,
                        supportEmail = Product.SupportEmail, linkedIn = Product.LinkedIn },
                };
                foreach (var feature in Features.All) feature.Info(info);
                await SendJsonAsync(response, info);
                break;
            }

            // ---- first-run Welcome page (see Setup.cs)
            case "GET /api/setup":
                await SendJsonAsync(response, Setup.Status());
                break;

            case "GET /api/setup/folder":
                await SendJsonAsync(response, Setup.Probe(request.QueryString["path"]));
                break;

            case "POST /api/setup":
            {
                var body = await ReadBodyAsync(request);
                services = Setup.Apply(body) ?? services;
                await SendJsonAsync(response, new { ok = true });
                break;
            }

            case "POST /api/shutdown":
                await SendJsonAsync(response, new { ok = true });
                Console.WriteLine("  Quit requested from the browser.");
                requestStop();
                break;

            case "GET /api/tags":
                await SendJsonAsync(response, tags.Names());
                break;

            default:      // the features answer the rest (their routes are WebServer.<Feature>.cs); nobody does: not found
                foreach (var feature in Features.All)
                    if (await feature.RouteAsync(this, request, response, route)) return;
                await SendJsonAsync(response, new { error = "Not found." }, 404);
                break;
        }
    }

    static async Task<JsonElement> ReadBodyAsync(HttpListenerRequest request)
    {
        try
        {
            using var doc = JsonDocument.Parse(await ReadLimitedBodyAsync(request));
            return doc.RootElement.Clone();
        }
        catch (JsonException) { throw new ArgumentException(NotJson); }      // the person's request is wrong: 400, not a server error
    }

    // The raw body, refused as soon as it is bigger than the limit (nothing larger is ever held in memory).
    static async Task<byte[]> ReadBytesAsync(HttpListenerRequest request, long limit, string? tooBig = null)
    {
        tooBig ??= $"That is too big ({limit / 1024 / 1024} MB at most).";
        if (request.ContentLength64 > limit) { await DiscardBodyAsync(request); throw new ArgumentException(tooBig); }
        using var buffer = new MemoryStream();
        var chunk = new byte[81920];
        int read;
        while ((read = await request.InputStream.ReadAsync(chunk)) > 0)
        {
            buffer.Write(chunk, 0, read);
            if (buffer.Length > limit) { await DiscardBodyAsync(request); throw new ArgumentException(tooBig); }
        }
        return buffer.ToArray();
    }

    // Reads and drops what the browser is still sending (never kept), so it can receive the refusal instead of a broken connection
    // (Linux resets a connection that is answered before its body is read). Bounded: a gigantic body is simply left.
    static async Task DiscardBodyAsync(HttpListenerRequest request)
    {
        var chunk = new byte[81920];
        long dropped = 0;
        try { int read; while (dropped < 64L * 1024 * 1024 && (read = await request.InputStream.ReadAsync(chunk)) > 0) dropped += read; }
        catch (Exception ex) when (ex is IOException or HttpListenerException or ObjectDisposedException) { /* silent-ok: the browser gave up, nothing more to read */ }
    }

    // A JSON request body, refused when it is bigger than the "maxRequestMegabytes" setting (also when the browser declared no length).
    static Task<byte[]> ReadLimitedBodyAsync(HttpListenerRequest request) =>
        ReadBytesAsync(request, AppSettings.MaxRequestBytes,
            $"That request is too big ({AppSettings.MaxRequestMegabytes} MB at most). To allow more, raise the size limit in Settings, under Advanced.");

    static async Task<T> ReadBodyAsync<T>(HttpListenerRequest request)
    {
        try { return JsonSerializer.Deserialize<T>(await ReadLimitedBodyAsync(request), Json.Api) ?? throw new ArgumentException("Empty request."); }
        catch (JsonException) { throw new ArgumentException(NotJson); }
    }

    const string NotJson = "The request was not valid JSON.";

    // ---- pages and static files ------------------------------------------

    async Task ServeFileAsync(HttpListenerResponse response, string urlPath)
    {
        var relative = urlPath == "/" ? "index.html" : urlPath.TrimStart('/');
        var uiRoot = Path.GetFullPath(Paths.UiDir) + Path.DirectorySeparatorChar;
        var full = Path.GetFullPath(Path.Combine(uiRoot, relative));

        // Never serve anything outside the UI folder.
        if (!full.StartsWith(uiRoot, StringComparison.Ordinal))
        {
            await SendTextAsync(response, "Forbidden", 403);
            return;
        }
        if (!File.Exists(full))
        {
            await SendTextAsync(response, "Not found", 404);
            return;
        }

        var extension = Path.GetExtension(full).ToLowerInvariant();
        var contentType = extension switch
        {
            ".html" => "text/html; charset=utf-8",
            ".css" => "text/css; charset=utf-8",
            ".js" => "text/javascript; charset=utf-8",
            ".svg" => "image/svg+xml",
            ".webmanifest" => "application/manifest+json; charset=utf-8",
            _ => "application/octet-stream",
        };

        // Every page gets this run's token so its JavaScript can call the API; the app manifest and icon get the name the same way.
        var bytes = extension is ".html" or ".webmanifest" || Path.GetFileName(full) == "app-icon.svg"      // these carry the name too
            ? Encoding.UTF8.GetBytes(FillPage(await File.ReadAllTextAsync(full), Path.GetFileName(full)))
            : await File.ReadAllBytesAsync(full);

        await SendBytesAsync(response, bytes, contentType, 200);
    }

    string FillPage(string html, string page) => html
        .Replace(NavPlaceholder, Features.NavHtml(page)).Replace(FeatureScriptsPlaceholder, Features.ScriptTags(page))
        .Replace(TokenPlaceholder, token).Replace(ProductNamePlaceholder, Product.Name).Replace(ProductSlugPlaceholder, Product.Slug).Replace(ProductInitialPlaceholder, Product.Initial);

    // ---- responses --------------------------------------------------------

    static Task SendJsonAsync(HttpListenerResponse response, object value, int status = 200) =>
        SendBytesAsync(response, JsonSerializer.SerializeToUtf8Bytes(value, Json.Api), "application/json; charset=utf-8", status);

    static Task SendTextAsync(HttpListenerResponse response, string text, int status) =>
        SendBytesAsync(response, Encoding.UTF8.GetBytes(text), "text/plain; charset=utf-8", status);

    static async Task SendStreamAsync(HttpListenerResponse response, Stream content, string contentType)
    {
        response.StatusCode = 200;
        response.ContentType = contentType;
        response.ContentLength64 = content.Length;
        await content.CopyToAsync(response.OutputStream);
        response.Close();
    }

    static async Task SendBytesAsync(HttpListenerResponse response, byte[] bytes, string contentType, int status)
    {
        response.StatusCode = status;
        response.ContentType = contentType;
        response.ContentLength64 = bytes.Length;
        await response.OutputStream.WriteAsync(bytes);
        response.Close();
    }
}
