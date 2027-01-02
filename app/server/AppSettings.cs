// MyHandyBox
// Developed by Aseem Sharma
//
// The settings of THIS machine and THIS user, in myhandybox.settings.json next to the launchers (never in the data folder):
//   "userName"   who you are, a name of your choice (2-32 characters); stamped on what you create or edit
//   "dataFolder" where your data lives
// The first start creates the file with both empty; the first-run Welcome page fills them in. Other keys in the file are left alone.
//   "keepLogFile"                false (default) / true: also write what the console shows to app/logs (see LogFile.cs).
//                                Only ever set by hand in this file: the Settings page does not show it. Needs a restart.
// Optional keys (the Settings page writes them; see SettingsCatalog):
//   "quickStartSearch"           false (default) / true: Home opened by the desktop shortcut has the search ready.
//   "noteTimestamps"             true (default) / false: Quick Notes adds a divider and a date-time line when you type at the
//                                END of a note after a pause; false turns that off (the Timestamp button still works)
//   "noteTimestampPauseMinutes"  how long a pause must be (1-1440, default 10)
//   "maxExportMegabytes"         the largest export file that can be made or imported (1-1024, default 20)
//   "maxRequestMegabytes"        the biggest JSON request body the server accepts (1-1024, default 32). A bigger one is refused
//                                with a message naming this key (pictures have their own 15 MB limit)
//   "diagramsOff"                true: the Mermaid library that was added is kept, but notes show diagrams as text (Settings)
//   "vaultAutoLockMinutes"       secrets lock again after this long without one being used (0-1440, default 10; 0 = never)
//   "port"                       the port when the data folder's metadata.json has none (1024-65535, default 8775;
//                                read by DataMetadata.ResolvePort)

using System.Text.Json;
using System.Text.Json.Nodes;

static class AppSettings
{
    public const int MinNameLength = 2, MaxNameLength = 32;

    public const int DefaultPauseMinutes = 10, MaxPauseMinutes = 1440;

    public const int DefaultRequestMegabytes = 32, MaxRequestMegabytesLimit = 1024;
    public const int DefaultExportMegabytes = 20, MaxExportMegabytesLimit = 1024;

    public const int DefaultAutoLockMinutes = 10, MaxAutoLockMinutes = 1440;

    // What is wrong with the file, in words for the person (null: nothing). The start goes on without it, and every page says this.
    public static string? Problem { get; private set; }
    public static string? UserName { get; private set; }
    public static bool DiagramsOff { get; private set; }
    public static bool KeepLogFile { get; private set; }
    public static bool NoteTimestamps { get; private set; } = true;
    public static bool QuickStartSearch { get; private set; }
    public static bool RemindInWindow { get; private set; } = true;
    public static bool ReminderShowText { get; private set; } = true;
    public static bool BrowserNotifications { get; private set; } = true;
    public static string ReminderSound { get; private set; } = "chime";
    public static bool MacNotification { get; private set; } = true;
    public static int NoteTimestampPauseMinutes { get; private set; } = DefaultPauseMinutes;
    public static int MaxRequestMegabytes { get; private set; } = DefaultRequestMegabytes;
    public static int VaultAutoLockMinutes { get; private set; } = DefaultAutoLockMinutes;
    public static long MaxRequestBytes => MaxRequestMegabytes * 1024L * 1024L;
    public static int MaxExportMegabytes { get; private set; } = DefaultExportMegabytes;
    public static long MaxExportBytes => MaxExportMegabytes * 1024L * 1024L;

    // What the pages say about a settings file that cannot be used: short, and what to do (the console has the details).
    static string PageNotice(string wrong) =>
        $"{Product.SettingsFileName} in the app folder {wrong} Check its format, or delete it and restart {Product.Name}, which creates a new one with the default settings.";

    // Reads the settings from the file (called at start, and again after the Welcome page saved).
    public static void Load()
    {
        UserName = null;
        KeepLogFile = false;
        DiagramsOff = false;
        NoteTimestamps = true;
        QuickStartSearch = false;
        RemindInWindow = ReminderShowText = BrowserNotifications = MacNotification = true;
        ReminderSound = "chime";
        NoteTimestampPauseMinutes = DefaultPauseMinutes;
        MaxRequestMegabytes = DefaultRequestMegabytes;
        MaxExportMegabytes = DefaultExportMegabytes;
        VaultAutoLockMinutes = DefaultAutoLockMinutes;
        Problem = null;
        if (!File.Exists(Paths.SettingsFile)) return;
        try
        {
            using var doc = JsonDocument.Parse(File.ReadAllText(Paths.SettingsFile));
            if (doc.RootElement.ValueKind != JsonValueKind.Object) throw new JsonException("It does not hold settings between { and }.");
            var name = doc.RootElement.TryGetProperty("userName", out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;
            UserName = string.IsNullOrWhiteSpace(name) ? null : name.Trim();
            // A wrong type or an out-of-range number is ignored: the default stays.
            if (doc.RootElement.TryGetProperty("keepLogFile", out var keep) && keep.ValueKind is JsonValueKind.True or JsonValueKind.False)
                KeepLogFile = keep.GetBoolean();
            if (doc.RootElement.TryGetProperty("diagramsOff", out var off) && off.ValueKind is JsonValueKind.True or JsonValueKind.False)
                DiagramsOff = off.GetBoolean();
            if (doc.RootElement.TryGetProperty("noteTimestamps", out var on) && on.ValueKind is JsonValueKind.True or JsonValueKind.False)
                NoteTimestamps = on.GetBoolean();
            if (doc.RootElement.TryGetProperty("quickStartSearch", out var quick) && quick.ValueKind is JsonValueKind.True or JsonValueKind.False)
                QuickStartSearch = quick.GetBoolean();
            if (doc.RootElement.TryGetProperty("remindInWindow", out var window) && window.ValueKind is JsonValueKind.True or JsonValueKind.False)
                RemindInWindow = window.GetBoolean();
            if (doc.RootElement.TryGetProperty("reminderShowText", out var shown) && shown.ValueKind is JsonValueKind.True or JsonValueKind.False)
                ReminderShowText = shown.GetBoolean();
            if (doc.RootElement.TryGetProperty("browserNotifications", out var notices) && notices.ValueKind is JsonValueKind.True or JsonValueKind.False)
                BrowserNotifications = notices.GetBoolean();
            if (doc.RootElement.TryGetProperty("macNotification", out var mac) && mac.ValueKind is JsonValueKind.True or JsonValueKind.False)
                MacNotification = mac.GetBoolean();
            if (doc.RootElement.TryGetProperty("reminderSound", out var sound) && sound.ValueKind == JsonValueKind.String
                && ReminderAlerts.Sounds.Any(s => s.Value == sound.GetString()))
                ReminderSound = sound.GetString()!;
            if (doc.RootElement.TryGetProperty("noteTimestampPauseMinutes", out var minutes) && minutes.ValueKind == JsonValueKind.Number
                && minutes.TryGetInt32(out var n) && n >= 1 && n <= MaxPauseMinutes)
                NoteTimestampPauseMinutes = n;
            if (doc.RootElement.TryGetProperty("maxRequestMegabytes", out var megabytes) && megabytes.ValueKind == JsonValueKind.Number
                && megabytes.TryGetInt32(out var mb) && mb >= 1 && mb <= MaxRequestMegabytesLimit)
                MaxRequestMegabytes = mb;
            if (doc.RootElement.TryGetProperty("maxExportMegabytes", out var exported) && exported.ValueKind == JsonValueKind.Number
                && exported.TryGetInt32(out var largest) && largest >= 1 && largest <= MaxExportMegabytesLimit)
                MaxExportMegabytes = largest;
            if (doc.RootElement.TryGetProperty("vaultAutoLockMinutes", out var idle) && idle.ValueKind == JsonValueKind.Number
                && idle.TryGetInt32(out var after) && after >= 0 && after <= MaxAutoLockMinutes)
                VaultAutoLockMinutes = after;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException or InvalidOperationException)
        {
            // The defaults stay (the Welcome page then asks again). Say why, so a hand-edit mistake is not a mystery: all of it on
            // the console, and simply what to do on the pages. The file is left as it is, for the person to repair.
            Console.WriteLine($"  [warn] Could not read {Paths.SettingsFile}: {ex.Message} Using the defaults.");
            Problem = PageNotice("could not be read.");
            return;
        }
        if (DataMetadata.SettingsPortProblem() is { } port)
        {
            Console.WriteLine($"  [warn] {port}");
            Problem = PageNotice($"has a \"port\" that is not a whole number from {DataMetadata.MinPort} to {DataMetadata.MaxPort}.");
        }
    }

    // The trimmed name, or ArgumentException with a message the user can act on.
    public static string CleanUserName(string? typed)
    {
        var name = (typed ?? "").Trim();
        if (name.Length < MinNameLength || name.Length > MaxNameLength)
            throw new ArgumentException($"Your name must be {MinNameLength} to {MaxNameLength} characters (it is {name.Length}).");
        return name;
    }

    // The file as an object (empty when there is none). A file that is not valid JSON is an error the user can act on.
    static JsonObject ReadRoot()
    {
        try
        {
            return File.Exists(Paths.SettingsFile) && File.ReadAllText(Paths.SettingsFile).Trim() != ""
                ? JsonNode.Parse(File.ReadAllText(Paths.SettingsFile))?.AsObject() ?? new JsonObject()
                : new JsonObject();
        }
        catch (Exception ex) when (ex is JsonException or InvalidOperationException)
        {
            throw new ArgumentException($"{Paths.SettingsFile} is not valid JSON, so {Product.Name} cannot save your choices into it. Fix or delete that file and try again ({ex.Message}).");
        }
    }

    // Lets the first-run page find out before it creates anything that the file can be saved.
    public static void CheckFile() => ReadRoot();

    // One value as it is in the file now (null when missing). Used for values that take effect at the next start.
    public static JsonNode? ReadValue(string key) => ReadRoot()[key];

    // Sets the given keys and keeps every other one, then reads the file again so they apply at once.
    public static void SaveValues(IReadOnlyDictionary<string, JsonNode> values)
    {
        var root = ReadRoot();
        foreach (var (key, value) in values) root[key] = value.DeepClone();
        Write(root);
    }

    // Every setting that has a default, as it is written into the file.
    static (string Key, JsonNode Value)[] Defaults() =>
    [
        ("remindInWindow", true), ("reminderShowText", true), ("browserNotifications", true), ("reminderSound", "chime"), ("macNotification", true),
        ("noteTimestamps", true), ("quickStartSearch", false), ("noteTimestampPauseMinutes", DefaultPauseMinutes), ("maxRequestMegabytes", DefaultRequestMegabytes),
        ("maxExportMegabytes", DefaultExportMegabytes),
        ("vaultAutoLockMinutes", DefaultAutoLockMinutes), ("keepLogFile", false), ("diagramsOff", false),
    ];

    // At every start: when there is no settings file (the first start, or it was deleted) it is created with no name, no data
    // folder (the Welcome page asks for both) and every other setting at its default. A file that is there is never touched, so an
    // update (new program files unzipped over the old ones) keeps the person's choices. A file that cannot be created is a warning:
    // the Welcome page then reports it when it needs to save.
    public static void EnsureFile()
    {
        if (File.Exists(Paths.SettingsFile)) return;
        try
        {
            var root = new JsonObject { ["userName"] = "", ["dataFolder"] = "" };
            foreach (var (key, value) in Defaults()) root[key] = value;
            Write(root);
        }
        catch (ArgumentException ex) { Console.WriteLine($"  [warn] {ex.Message}"); }
    }

    // Writes the settings that are not in the file yet with their defaults, so that everything that can be set is there to
    // see. A missing file is not created here (EnsureFile does that at start), and one that cannot be read is left alone (Load says why).
    public static void EnsureDefaults()
    {
        try
        {
            if (!File.Exists(Paths.SettingsFile)) return;
            var root = ReadRoot();
            var missing = Defaults().Where(setting => !root.ContainsKey(setting.Key)).ToList();
            if (missing.Count == 0) return;
            foreach (var (key, value) in missing) root[key] = value;
            Write(root);
        }
        catch (Exception ex) when (ex is ArgumentException or IOException or UnauthorizedAccessException) { Console.WriteLine($"  [warn] {ex.Message}"); }
    }

    // Sets the given keys (null = leave as is) and keeps every other key. Written to a temp file first, then moved into place.
    public static void Save(string? userName, string? dataFolder)
    {
        var root = ReadRoot();
        if (userName != null) root["userName"] = userName;
        if (dataFolder != null) root["dataFolder"] = dataFolder;
        Write(root);
    }

    static void Write(JsonObject root)
    {
        try
        {
            DataFile.WriteAllText(Paths.SettingsFile, root.ToJsonString(Json.Pretty));
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            throw new ArgumentException($"Could not save {Paths.SettingsFile}: {ex.Message}. Is the {Product.Name} folder read-only?");
        }
        Load();
    }
}
