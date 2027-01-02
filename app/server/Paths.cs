// MyHandyBox
// Developed by Aseem Sharma
//
// Where things live on disk. The launchers (start.* in the folder above this one)
// cd into the project folder before starting, so "current directory" = project.

static partial class Paths
{
    // The launchers start the program from app/ (Program.cs, server/, UI/, Prompts/: application code only). The folder above
    // it is MyHandyBox's own: what you unzipped, with the launchers in it.
    public static readonly string AppDir = Directory.GetCurrentDirectory();
    public static readonly string RootDir = Path.GetDirectoryName(Path.TrimEndingDirectorySeparator(AppDir)) ?? AppDir;
    public static readonly string UiDir = Path.Combine(AppDir, "UI");
    public static readonly string LogDir = Path.Combine(AppDir, "logs");           // the log of what the console shows (see LogFile.cs)
    public static readonly string PromptsDir = Path.Combine(AppDir, "Prompts");     // the LLM prompts (create, project, review, fix: see PromptBuilder.cs)

    // Your personal settings for this machine (created at the first start; the README shows every key).
    // It is not shared: it should not go into a zip with your own values in it.
    public static readonly string SettingsFile = Path.Combine(AppDir, Product.SettingsFileName);

    // All data (notes, bookmarks, tags and whatever the features keep). Where it lives is decided by, in this order:
    //   1. the MYHANDYBOX_DATA environment variable
    //   2. "dataFolder" in myhandybox.settings.json (written by the first-run Welcome page)
    //   3. nothing: the user has not chosen yet, and the Welcome page asks (there is no silent default any more)
    // A folder inside MyHandyBox's own folder is never used: updating or deleting MyHandyBox would take the data with it.
    // The folder can be chosen while the program runs, so it is not fixed at start.
    internal sealed record DataLocation(string Dir, string Source);
    static volatile DataLocation? data = Resolve(Product.Env("DATA"), ReadSettingsFolder());
    public static bool DataDirChosen => data != null;
    public static string DataDir => data?.Dir ?? throw new InvalidOperationException("The data folder has not been chosen yet.");
    public static string DataDirSource => data?.Source ?? "not chosen yet";
    // This computer's own folder, for what belongs to it and must not travel with the data.
    // Windows: %LocalAppData%\<name>. macOS: ~/Library/Application Support/<name>. Linux: ~/.local/share/<name>.
    public static string LocalDir => Product.Env("LOCAL_DIR") is { Length: > 0 } chosen ? chosen
        : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), Product.Name);

    public static bool DataDirFromEnvironment => Resolve(Product.Env("DATA"), null) != null;

    // Used once, when the Welcome page saves the folder the user typed.
    // Only the tests call this ("no data folder chosen yet" is the first-run state, which they must be able to recreate).
    internal static void ForgetDataDirForTests() => data = null;

    public static void SetDataDir(string typed) => data = new DataLocation(Expand(typed), Product.SettingsFileName);

    // What the Welcome page suggests: MyHandyBoxData beside MyHandyBox's folder, or in your profile when nothing can be made there
    // (company computers often restrict the drive root).
    public static string SuggestedDataDir => SuggestDataDir(RootDir, Environment.GetFolderPath(Environment.SpecialFolder.UserProfile));

    internal static string SuggestDataDir(string rootDir, string profile)
    {
        const string name = $"{Product.Name}Data";
        var parent = Path.GetDirectoryName(Path.TrimEndingDirectorySeparator(rootDir));
        if (parent == null) return Path.Combine(profile, name);
        var beside = Path.Combine(parent, name);
        try
        {
            if (!Directory.Exists(beside))
            {
                // a file that removes itself: nothing is left behind by looking
                using var probe = new FileStream(Path.Combine(parent, $".{Product.Slug}-write-test-{Guid.NewGuid():N}"), FileMode.CreateNew, FileAccess.Write, FileShare.None, 1, FileOptions.DeleteOnClose);
            }
            return beside;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return Path.Combine(profile, name);                       // silent-ok: it is only a suggestion
        }
    }

    // Everything below belongs to the user, never to the application code.
    public static string DeletedDir => Path.Combine(DataDir, "_deleted");                // what is deleted waits here (never scanned)
    public static string TagsFile => Path.Combine(DataDir, "tags.json");             // shared by all item types
    public static string VaultFile => Path.Combine(DataDir, "vault.json");           // master-passphrase check
    public static string MetadataFile => Path.Combine(DataDir, "metadata.json");     // settings about the data itself (see DataMetadata)

    // Lives next to the launchers (not in the data folder) so stop.bat / stop.sh
    // can find it without knowing where your data folder is.
    public static string PidFile => Path.Combine(AppDir, $"{Product.Slug}.pid");

    // Written beside it while MyHandyBox runs: the page address, then the program file. The start scripts open the address;
    // the stop scripts stop a process only if it runs that program file.
    public static string RunFile => Path.Combine(AppDir, $"{Product.Slug}.run");

    internal static DataLocation? Resolve(string? fromEnvironment, string? fromSettings) =>
        Usable(fromEnvironment, $"{Product.EnvPrefix}DATA environment variable") ?? Usable(fromSettings, Product.SettingsFileName);

    static DataLocation? Usable(string? typed, string source)
    {
        if (string.IsNullOrWhiteSpace(typed)) return null;
        string full;
        try { full = Expand(typed); }
        catch (Exception ex) when (ex is ArgumentException or NotSupportedException or IOException)
        {
            Console.WriteLine($"  [warn] The data folder from {source} is not a usable path ({ex.Message}).");
            return null;
        }
        if (!IsInsideApp(full)) return new DataLocation(full, source);
        Console.WriteLine($"  [warn] The data folder '{full}' (from {source}) is inside {Product.Name}'s own folder, so it is not used. Choose one outside {RootDir}.");
        return null;
    }

    // True for MyHandyBox's own folder and everything in it. "full" is a full path.
    public static bool IsInsideApp(string full)
    {
        var comparison = OperatingSystem.IsLinux() ? StringComparison.Ordinal : StringComparison.OrdinalIgnoreCase;
        var path = Path.TrimEndingDirectorySeparator(full) + Path.DirectorySeparatorChar;
        return path.StartsWith(Path.TrimEndingDirectorySeparator(RootDir) + Path.DirectorySeparatorChar, comparison);
    }

    static string? ReadSettingsFolder()
    {
        if (!File.Exists(SettingsFile)) return null;
        try
        {
            using var doc = System.Text.Json.JsonDocument.Parse(File.ReadAllText(SettingsFile));
            var folder = doc.RootElement.TryGetProperty("dataFolder", out var value) ? value.GetString() : null;
            return string.IsNullOrWhiteSpace(folder) ? null : folder;
        }
        catch (Exception ex)
        {
            Console.WriteLine($"  [warn] Could not read {SettingsFile}: {ex.Message}");
            Console.WriteLine($"         (In JSON, write Windows paths as C:/{Product.Name}Data or C:\\\\{Product.Name}Data.)");
            return null;
        }
    }

    // Accepts "~/MyHandyBoxData", a full path, or a path relative to MyHandyBox's own folder.
    public static string Expand(string path)
    {
        path = path.Trim();
        if (path == "~" || path.StartsWith("~/") || path.StartsWith("~\\"))
            path = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), path[1..].TrimStart('/', '\\'));
        return Path.GetFullPath(path, RootDir);
    }
}
