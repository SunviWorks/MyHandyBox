// MyHandyBox
// Developed by Aseem Sharma
//
// The first-run Welcome page: what is still missing, and saving the answers.
// Independent things can be missing, and the page asks only for those:
//   1. your name         (the settings file: "userName")
//   2. your data folder  (the settings file: "dataFolder"; not asked when the DATA environment variable is set)
//   3. whatever a feature asks (Feature.NeedsSetup: a feature that is asked something knows when it was answered)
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
            ["needsName"] = NeedsName,
            ["needsFolder"] = NeedsFolder,
            ["folderFromEnvironment"] = Paths.DataDirFromEnvironment,
            ["suggestedFolder"] = Paths.SuggestedDataDir,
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
        var found = new Dictionary<string, object?> { ["fullPath"] = full, ["foundExisting"] = false };
        foreach (var feature in Features.All) feature.ProbeFolder(full, found);
        return found;
    }

    // Saves what the page sent. Everything is checked before anything is written. Returns new stores when a folder was set
    // in this call (otherwise the running ones stay: replacing them would lock the vault again).
    public static AppServices? Apply(JsonElement body)
    {
        if (Complete) throw new ArgumentException($"{Product.Name} is already set up.");
        string? Text(string name) => body.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

        var name = NeedsName ? AppSettings.CleanUserName(Text("userName")) : null;
        if (name != null || NeedsFolder) AppSettings.CheckFile();     // before anything is created: can the choices be saved?

        string? folderTyped = null, folderFull;
        if (NeedsFolder)
        {
            folderTyped = (Text("dataFolder") ?? "").Trim();
            if (folderTyped == "") throw new ArgumentException($"Choose where {Product.Name} should keep your data.");
            try { folderFull = Paths.Expand(folderTyped); }
            catch (Exception ex) { throw new ArgumentException($"That is not a usable folder path: {ex.Message}"); }
        }
        else folderFull = Paths.DataDir;

        var features = Features.All.Select(f => f.PlanSetup(body, folderFull, NeedsFolder)).OfType<Action>().ToList();      // what the features asked: checked now, saved below

        if (folderTyped != null) CheckWritable(folderFull);      // last check: it is the only one that creates anything (the folder)

        // Everything is valid: write. Settings first, so a failure there leaves nothing half done.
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
