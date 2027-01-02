// MyHandyBox
// Developed by Aseem Sharma
//
// What keeps the local server to this app alone, against other websites open in the same browser:
//   - it listens on 127.0.0.1 only (see WebServer.cs)
//   - a request whose Host header is not 127.0.0.1 / localhost is refused (a foreign name pointed at this machine, "DNS rebinding")
//   - a random token is created at every start, written into each served page, and every /api call must send it back
//   - no other site is given leave to read an answer, to load what is served here or to keep a hold on the app's window
//   - the browser is told what a page may load and run (Content-Security-Policy)
// SecurityTests.cs holds all of this. The frame that draws diagrams has rules of its own: Diagrams.cs.

using System.Net;
using System.Security.Cryptography;
using System.Text;

partial class WebServer
{
    // What the browser may load and run, on every response. The pages already have no inline script, no inline style attribute and no
    // eval (the project checks that on every change), so this is a second wall behind the "text only" rule: an injected tag would not run.
    // img-src allows data: and blob: for note pictures. frame-ancestors 'self': only the app's own pages may frame its pages (a page of
    // a feature can embed notes.html in an iframe; 'none' would block that), no other site may (clickjacking).
    const string ContentSecurityPolicy =
        "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; " +
        "object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'";

    // On every response, also a refused one.
    static void SetSecurityHeaders(HttpListenerResponse response, string path)
    {
        response.Headers["X-Content-Type-Options"] = "nosniff";
        response.Headers["Referrer-Policy"] = "no-referrer";
        response.Headers["Cache-Control"] = "no-store";
        response.Headers["Content-Security-Policy"] = ContentSecurityPolicy;
        response.Headers["Cross-Origin-Opener-Policy"] = "same-origin-allow-popups";   // a page that opened the app gets no hold on it
        // No other site may load what is served here into its own page. The frame that draws diagrams has no origin of its own,
        // so the two scripts it asks for cannot be held to "the same origin"; they hold no secret.
        if (!Diagrams.IsLoadedByTheFrame(path)) response.Headers["Cross-Origin-Resource-Policy"] = "same-origin";
    }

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
}
