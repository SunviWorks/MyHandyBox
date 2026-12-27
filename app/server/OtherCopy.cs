// MyHandyBox
// Developed by Aseem Sharma
//
// A second copy (another folder, a newer download) cannot use the address of the running one. Each running copy leaves a
// small note in this person's temporary folder, named after its port, so the second one can say WHERE the first runs from
// and how to get to it, instead of showing a technical error.

using System.Diagnostics;
using System.Net;

static class OtherCopy
{
    public static string NoteFile(int port) => Path.Combine(Path.GetTempPath(), $"{Product.Slug}-{port}.where");

    public static void Remember(int port)
    {
        try { File.WriteAllText(NoteFile(port), $"{Environment.ProcessId}\n{Paths.RootDir}"); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            Console.WriteLine($"  [warn] A second copy will not be able to say where this one runs: {ex.Message}");
        }
    }

    public static void Forget(int port)
    {
        try { File.Delete(NoteFile(port)); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Console.WriteLine($"  [warn] Could not remove {NoteFile(port)}: {ex.Message}"); }
    }

    // The folder of the running program that left the note, or null when there is none (or it has ended).
    public static string? Running(int port)
    {
        try
        {
            if (!File.Exists(NoteFile(port))) return null;
            var lines = File.ReadAllLines(NoteFile(port));
            if (lines.Length < 2 || !int.TryParse(lines[0], out var id)) return null;
            using var process = Process.GetProcessById(id);
            return lines[1];
        }
        catch (Exception ex) when (ex is ArgumentException or IOException or UnauthorizedAccessException) { return null; }   // silent-ok: no usable note is the normal case
    }

    public static bool IsThisFolder(string folder) =>
        string.Equals(folder, Paths.RootDir, OperatingSystem.IsLinux() ? StringComparison.Ordinal : StringComparison.OrdinalIgnoreCase);

    public static string Page(string running, string started, string url)
    {
        static string Text(string value) => WebUtility.HtmlEncode(value);
        return $$"""
            <!doctype html>
            <html lang="en">
            <head>
              <meta charset="utf-8">
              <meta name="viewport" content="width=device-width, initial-scale=1">
              <title>Already running - {{Product.Name}}</title>
              <style>
                :root { color-scheme: light dark; }
                body { font: 17px/1.6 system-ui, sans-serif; max-width: 36rem; margin: 3rem auto; padding: 0 1.2rem; background: light-dark(#f6f8fb, #111a27); color: light-dark(#1b2433, #e6ebf3); }
                h1 { font-size: 1.4rem; }
                code { overflow-wrap: anywhere; }
                .button { display: inline-block; padding: .6rem 1.4rem; border-radius: 10px; background: #2357d2; color: #fff; font-weight: 700; text-decoration: none; }
              </style>
            </head>
            <body>
              <h1>{{Product.Name}} is already running from another folder</h1>
              <p>Running now, from:<br><code>{{Text(running)}}</code></p>
              <p>The one you just started is in:<br><code>{{Text(started)}}</code></p>
              <p><a class="button" href="{{Text(url)}}">Open the running one</a></p>
              <p><strong>To use the one you just started instead:</strong> open the running one, choose <strong>☰ &gt; Quit</strong>, then start this one again.</p>
            </body>
            </html>
            """;
    }

    // Says it in the window and, unless no browser is wanted, on a page.
    public static void Tell(string running, string url, Action<string>? open = null)
    {
        Console.Error.WriteLine($"{Product.Name} is already running from another folder: {running}");
        Console.Error.WriteLine($"Open it at {url}. To use this copy instead, quit that one first (Menu > Quit), then start this one again.");
        if (Product.Env("NO_BROWSER") == "1") return;
        try
        {
            var page = Path.Combine(Path.GetTempPath(), $"{Product.Slug}-already-running.html");
            File.WriteAllText(page, Page(running, Paths.RootDir, url));
            (open ?? Launcher.Open)(page);
        }
        catch (Exception ex) { Console.Error.WriteLine($"  Could not open the browser ({ex.Message})."); }
    }
}
