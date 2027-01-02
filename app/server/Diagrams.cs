// MyHandyBox
// Developed by Aseem Sharma
//
// Diagrams in notes (Mermaid). The app ships and downloads no drawing library: the person adds a mermaid.min.js from the Settings
// page, by a command they run themselves or by choosing a file, and it is kept in this computer's folder. It is third-party code, so
// it only ever runs in a frame of its own (UI/diagram-frame.html) that gets a diagram's text and gives back a drawing: Policy() is
// what keeps that frame from reaching the app or the network.

using System.Security.Cryptography;

sealed record DiagramStatus(string? Path, bool On, bool? Tested, string Version, bool Technical, string Command);

static class Diagrams
{
    public const string TestedVersion = "13.0.0";
    const string TestedSha256 = "bf855332d909c8a5ec994c173e012110dea009ff1fc5d562cd736a76d4971bc5";

    // Where the file is, added from the Settings page or by the command shown there: this computer's own folder.
    public static string DefaultPath => Path.Combine(Paths.LocalDir, "libraries", "mermaid.min.js");
    public const string DownloadUrl = $"https://cdn.jsdelivr.net/npm/mermaid@{TestedVersion}/dist/mermaid.min.js";
    public const int MaxBytes = 10 * 1024 * 1024;

    public static string Command => CommandFor(OperatingSystem.IsWindows(), Has("curl"), Has("wget"), DefaultPath);

    // A look along PATH of its own, kept small: this file has to build in every product.
    static bool Has(string program) => (Environment.GetEnvironmentVariable("PATH") ?? "").Split(Path.PathSeparator)
        .Any(folder => File.Exists(Path.Combine(folder.Trim().Trim('"'), OperatingSystem.IsWindows() ? program + ".exe" : program)));

    // curl, or the second way where it is missing: PowerShell's own download (older Windows and Windows Server), or wget (some
    // Linux installs). wget leaves an empty file when it fails, so it writes beside the place and the file is moved when whole.
    public static string CommandFor(bool windows, bool curl, bool wget, string path)
    {
        var file = Quote(path, windows);
        var folder = Quote(path[..path.LastIndexOfAny(['/', '\\'])], windows);
        if (windows && !curl)
            return $"New-Item -ItemType Directory -Force {folder} | Out-Null; Invoke-WebRequest -UseBasicParsing -OutFile {file} {DownloadUrl}";
        if (!windows && !curl && wget)
        {
            var part = Quote(path + ".part", windows);
            return $"mkdir -p {folder} && wget -O {part} {DownloadUrl} && mv {part} {file}";
        }
        return $"{(windows ? "curl.exe" : "curl")} -fL --create-dirs -o {file} {DownloadUrl}";
    }

    // For the shell the command is pasted into. Windows: double quotes serve PowerShell and cmd, unless PowerShell would read into them.
    public static string Quote(string path, bool windows) =>
        windows ? path.IndexOfAny(['$', '`']) < 0 ? $"\"{path}\"" : $"'{path.Replace("'", "''")}'"
        : $"'{path.Replace("'", "'\\''")}'";

    // Put in front of the library. The frame's Content-Security-Policy does not hold WebRTC, which can send data to any address, so
    // it is taken away before the library runs. In front of the file, so also where the library loads itself into a frame of its own.
    static readonly byte[] Guard =
        ";(() => { for (const name of ['RTCPeerConnection', 'webkitRTCPeerConnection']) Object.defineProperty(window, name, { value: undefined, writable: false, configurable: false }); })();\n"u8.ToArray();

    // The content of the file; a comment when there is none, it is turned off or it cannot be read, so the frame then reports that there is none.
    public static async Task<byte[]> LibraryAsync()
    {
        if (!AppSettings.DiagramsOff && File.Exists(DefaultPath))
        {
            try { return [.. Guard, .. await File.ReadAllBytesAsync(DefaultPath)]; }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Console.WriteLine($"  [warn] Could not read the diagram library {DefaultPath}: {ex.Message}"); }
        }
        return "/* no diagram library */"u8.ToArray();
    }

    // What the Settings page shows: the file in use, if any, and the command that puts one there. Technical: which warning fits.
    public static DiagramStatus Describe(bool technical)
    {
        var path = File.Exists(DefaultPath) ? DefaultPath : null;
        bool? tested = null;
        if (path != null)
        {
            try { using var stream = File.OpenRead(path); tested = Convert.ToHexStringLower(SHA256.HashData(stream)) == TestedSha256; }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Console.WriteLine($"  [warn] Could not read the diagram library {path}: {ex.Message}"); }
        }
        return new(path, path != null && !AppSettings.DiagramsOff, tested, TestedVersion, technical, Command);
    }

    // The file chosen on the Settings page, copied into the default place. A page is never told where a chosen file lies.
    public static void Install(string content)
    {
        if (content.Length > MaxBytes || content.TrimStart().StartsWith('<') || !content.Contains("mermaid", StringComparison.Ordinal))
            throw new ArgumentException("This is not the Mermaid library. Choose the file mermaid.min.js.");
        Directory.CreateDirectory(Path.GetDirectoryName(DefaultPath)!);
        DataFile.WriteAllText(DefaultPath, content);
        Switch(true);
    }

    // Deleting the copy also ends "turned off", so that a file added later is used at once.
    public static void Remove()
    {
        if (File.Exists(DefaultPath)) File.Delete(DefaultPath);     // another tab may have deleted it (and Delete() minds a missing folder)
        Switch(true);
    }

    // Turned off keeps the file, so that diagrams come back without adding it again.
    public static void Switch(bool on)
    {
        if (AppSettings.DiagramsOff == !on) return;
        AppSettings.SaveValues(new Dictionary<string, System.Text.Json.Nodes.JsonNode> { ["diagramsOff"] = !on });
        AppSettings.Load();
    }

    // The two scripts the frame asks for.
    public static bool IsLoadedByTheFrame(string path) => path is "/diagram-library.js" or "/js/diagram-frame.js";

    // The frame's rules: it may run these two files and nothing else, may connect to nothing, and has no origin of its own
    // ("sandbox" holds also when the address is opened by itself).
    public static string Policy(string origin) =>
        $"default-src 'none'; script-src {origin}/diagram-library.js {origin}/js/diagram-frame.js; style-src 'unsafe-inline'; " +
        "img-src data:; font-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox allow-scripts";
}
