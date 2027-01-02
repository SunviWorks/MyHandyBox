// MyHandyBox
// Developed by Aseem Sharma
//
// The first-run Welcome page: what is still missing, and saving the answers.
// Independent things can be missing, and the page asks only for those:
//   1. your name         (the settings file: "userName")
//   2. your data folder  (the settings file: "dataFolder"; not asked when the DATA environment variable is set)
//   3. whatever a feature asks (Feature.NeedsSetup: a feature that is asked something knows when it was answered)
// While something is missing the page shows EVERYTHING with what is set now, to keep or change.
// Until all are settled the API answers "setup-required" (WebServer) and the pages send the user to /setup.html.

using System.Text.Json;

sealed class SetupRequiredException : Exception { }

static class Setup
{
    public static bool NeedsName => AppSettings.UserName == null;
    public static bool NeedsFolder => !Paths.DataDirChosen;
    public static bool NeedsMore => Features.All.Any(f => f.NeedsSetup);
    public static bool Complete => !NeedsName && !NeedsFolder && !NeedsMore;

    public static object Status()
    {
        var status = new Dictionary<string, object?>
        {
            ["needsSetup"] = !Complete,
            ["needsName"] = NeedsName,
            ["needsFolder"] = NeedsFolder,
            ["folderFromEnvironment"] = Paths.DataDirFromEnvironment,
            ["suggestedFolder"] = Paths.SuggestedDataDir,
            ["dataFolder"] = Paths.DataDirChosen ? Paths.DataDir : null,
            ["startAtLogin"] = AutoStart.ForThisComputer().State().On,
            ["desktopShortcut"] = DesktopShortcut.ForThisComputer().Exists,
            ["canPin"] = OperatingSystem.IsWindows(),
            ["inDownloads"] = IsInDownloads(Paths.RootDir, Environment.GetFolderPath(Environment.SpecialFolder.UserProfile)),
            ["moveTo"] = MoveTarget(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile)),
            ["userName"] = AppSettings.UserName,
            ["suggestedName"] = SuggestedName(),
            ["minNameLength"] = AppSettings.MinNameLength, ["maxNameLength"] = AppSettings.MaxNameLength,
        };
        foreach (var feature in Features.All) feature.SetupStatus(status);
        return status;
    }

    // The name signed in to this computer, when it is one MyHandyBox would accept: the person can change it.
    static string SuggestedName()
    {
        var name = Environment.UserName.Trim();
        return name.Length >= AppSettings.MinNameLength && name.Length <= AppSettings.MaxNameLength ? name : "";
    }

    // For the "Found existing data here" hint while the user types a folder. Creates nothing.
    public static object Probe(string? typed)
    {
        if (string.IsNullOrWhiteSpace(typed)) return new { fullPath = "", foundExisting = false };
        string full;
        try { full = Paths.Expand(typed); }
        catch (Exception ex) { return new { fullPath = "", foundExisting = false, problem = $"That is not a usable path: {ex.Message}" }; }
        if (File.Exists(full)) return new { fullPath = full, foundExisting = false, problem = "That path is a file, not a folder." };
        if (Paths.IsInsideApp(full)) return new { fullPath = full, foundExisting = false, problem = $"That is inside {Product.Name}'s own folder. Choose a folder outside it." };
        var found = new Dictionary<string, object?> { ["fullPath"] = full, ["foundExisting"] = false, ["current"] = InUse(full) };
        foreach (var feature in Features.All) feature.ProbeFolder(full, found);
        found["contents"] = Contents(full, found["foundExisting"] is true);
        return found;
    }

    // What the person will find there: their data, nothing at all, or other files with no data of ours among them.
    static string Contents(string folder, bool foundByAFeature)
    {
        if (foundByAFeature || File.Exists(Path.Combine(folder, "metadata.json"))) return "data";      // every data folder has one
        try { return !Directory.Exists(folder) || !Directory.EnumerateFileSystemEntries(folder).Any() ? "empty" : "other"; }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { return "other"; }      // silent-ok: not readable is not empty; saving says what is wrong
    }

    static bool InUse(string folder) => Paths.DataDirChosen && SettingsCatalog.SameFolder(folder, Paths.DataDir);

    // Saves what the page sent. Everything is checked before anything is written. Returns new stores when a folder was set
    // in this call (otherwise the running ones stay: replacing them would lock the vault again).
    public static AppServices? Apply(JsonElement body)
    {
        if (Complete) throw new ArgumentException($"{Product.Name} is already set up.");
        string? Text(string name) => body.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

        // A name or folder that is missing has to be sent; one that is set changes only when another one is sent.
        var name = NeedsName || Text("userName") != null ? AppSettings.CleanUserName(Text("userName")) : null;
        if (name == AppSettings.UserName) name = null;

        string? folderTyped = null;
        var folderFull = NeedsFolder ? "" : Paths.DataDir;
        if (NeedsFolder || (!Paths.DataDirFromEnvironment && Text("dataFolder") != null))
        {
            var typed = (Text("dataFolder") ?? "").Trim();
            if (typed == "") throw new ArgumentException($"Choose where {Product.Name} should keep your data.");
            string full;
            try { full = Paths.Expand(typed); }
            catch (Exception ex) { throw new ArgumentException($"That is not a usable folder path: {ex.Message}"); }
            if (!InUse(full)) (folderTyped, folderFull) = (typed, full);
        }
        if (name != null || folderTyped != null) AppSettings.CheckFile();     // before anything is created: can the choices be saved?

        var features = Features.All.Select(f => f.PlanSetup(body, folderFull, folderTyped != null)).OfType<Action>().ToList();      // what the features asked: checked now, saved below

        if (folderTyped != null) CheckWritable(folderFull);      // last check: it is the only one that creates anything (the folder)

        // Everything is valid: write. The start at login and the desktop icon first (the computer may refuse them), then the settings, so a failure leaves nothing half done.
        StartAtLogin(body);
        DesktopIcon(body);
        if (name != null || folderTyped != null) AppSettings.Save(name, folderTyped);
        if (folderTyped != null) Paths.SetDataDir(folderTyped);
        try
        {
            Directory.CreateDirectory(Paths.DataDir);
            features.ForEach(save => save());
            return folderTyped != null ? new AppServices() : null;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            throw new ArgumentException($"Could not set up the data folder {Paths.DataDir}: {ex.Message}");
        }
    }

    internal static void StartAtLogin(JsonElement body)
    {
        if (!body.TryGetProperty("startAtLogin", out var wanted) || wanted.ValueKind is not (JsonValueKind.True or JsonValueKind.False)) return;
        var start = AutoStart.ForThisComputer();
        if (wanted.GetBoolean() == start.State().On) return;         // also leaves the entry of another copy alone when unticked
        if (wanted.GetBoolean()) start.Enable();
        else start.Disable();
    }

    // Made without a keyboard shortcut (Settings offers one); one that is there is left as it is.
    static void DesktopIcon(JsonElement body)
    {
        if (!body.TryGetProperty("desktopShortcut", out var wanted) || wanted.ValueKind is not (JsonValueKind.True or JsonValueKind.False)) return;
        var shortcut = DesktopShortcut.ForThisComputer();
        if (wanted.GetBoolean() == shortcut.Exists) return;
        if (wanted.GetBoolean())
        {
            shortcut.Create("");
            QuietStart.LookAfter(shortcut);          // Windows: its own windowless program, built meanwhile
        }
        else shortcut.Remove();
    }

    // Where a copy run from Downloads is told to move: a folder of the product's name in the user folder. It is the same kind of
    // place on Windows, macOS and Linux, is not synced away like Documents often is, and only that account can change it.
    internal static string MoveTarget(string home) => Path.Combine(home, Product.Name);

    // People tidy Downloads away, so the Welcome page suggests moving a copy that runs from there. A moved Downloads folder is not known.
    internal static bool IsInDownloads(string folder, string home)
    {
        var comparison = OperatingSystem.IsLinux() ? StringComparison.Ordinal : StringComparison.OrdinalIgnoreCase;
        var downloads = Path.GetFullPath(Path.Combine(home, "Downloads")) + Path.DirectorySeparatorChar;
        return (Path.GetFullPath(folder) + Path.DirectorySeparatorChar).StartsWith(downloads, comparison);
    }

    internal static void CheckWritable(string folder)
    {
        if (Paths.IsInsideApp(folder))
            throw new ArgumentException($"Choose a data folder outside {Product.Name}'s own folder ({Paths.RootDir}): updating or removing {Product.Name} would take your data with it.");
        try
        {
            if (File.Exists(folder)) throw new IOException("that path is a file, not a folder");
            Directory.CreateDirectory(folder);
            var probe = Path.Combine(folder, $".{Product.Slug}-write-test-{Guid.NewGuid():N}");
            File.WriteAllText(probe, "");
            File.Delete(probe);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or NotSupportedException)
        {
            throw new ArgumentException($"{Product.Name} cannot use “{folder}”: {ex.Message.TrimEnd('.')}. Choose another folder.");
        }
    }
}
