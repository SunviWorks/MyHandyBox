// MyHandyBox
// Developed by Aseem Sharma
//
// <data>/metadata.json: settings that describe the DATA (so they travel with it), not this machine.
// The product's own: the port this data set runs on ("port": each data folder can have its own, so two data sets can run side
// by side) and how many items each Home box lists. A feature keeps its own values here too (Feature.DataDefaults), for example how many
// items it keeps; their accessors are in DataMetadata.<Feature>.cs.
// It is created with the defaults when the data folder is set up; edit the numbers in the file to change them.
// The port is read once at start (a change needs a restart). Any setting missing from the file is added with its default.

using System.Text.Json;
using System.Text.Json.Nodes;

static partial class DataMetadata
{
    public const int DefaultHomeItems = 10, MaxHomeItems = 50;
    public const int DefaultPort = Product.DefaultPort, MinPort = 1024, MaxPort = 65535;

    // The port this run listens on (set at start by Program; written into a new or incomplete metadata.json).
    public static int RunningPort { get; set; } = DefaultPort;

    public static int HomeItems => Math.Min(ReadNumber("homeItems", DefaultHomeItems), MaxHomeItems);

    // Which port to use, in this order: "port" in <data>/metadata.json, "port" in myhandybox.settings.json, 8775.
    // In metadata.json, a "port" that is there but not a whole number from 1024 to 65535 is an ArgumentException naming the file.
    // The settings file never stops a start: what cannot be used in it is left out, and AppSettings.Load says so.
    public static int ResolvePort(out string source)
    {
        var fromData = Paths.DataDirChosen ? ReadPort(Paths.MetadataFile) : null;
        if (fromData != null) { source = "metadata.json in your data folder"; return fromData.Value; }
        var fromSettings = SettingsPort();
        if (fromSettings != null) { source = Product.SettingsFileName; return fromSettings.Value; }
        source = "default";
        return DefaultPort;
    }

    // The port a start with this data folder would use (the same order as ResolvePort).
    public static int ResolvePortFor(string folder) => ReadPort(Path.Combine(folder, "metadata.json")) ?? SettingsPort() ?? DefaultPort;

    // Sets the given keys in metadata.json and keeps every other one.
    public static void Save(IReadOnlyDictionary<string, JsonNode> values)
    {
        JsonObject root;
        try { root = File.Exists(Paths.MetadataFile) ? JsonNode.Parse(File.ReadAllText(Paths.MetadataFile))!.AsObject() : new JsonObject(); }
        catch (Exception ex) when (ex is JsonException or InvalidOperationException or NullReferenceException)
        {
            throw new ArgumentException($"{Paths.MetadataFile} is not valid JSON, so {Product.Name} cannot save into it. Fix it and try again.");
        }
        foreach (var (key, value) in values) root[key] = value.DeepClone();
        try { DataFile.WriteAllText(Paths.MetadataFile, root.ToJsonString(Json.Pretty)); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { throw new ArgumentException($"Could not save {Paths.MetadataFile}: {ex.Message}"); }
    }

    // What is wrong with "port" in the settings file, or null. (A file that cannot be read at all is AppSettings.Load's to say.)
    public static string? SettingsPortProblem()
    {
        try { ReadPort(Paths.SettingsFile); return null; }
        catch (ArgumentException ex) { return ex.Message; }
    }

    static int? SettingsPort()
    {
        try { return ReadPort(Paths.SettingsFile); }
        catch (ArgumentException) { return null; }      // silent-ok: AppSettings.Load has said it, on the console and to the pages
    }

    // null (use the next source) when the file is missing, or has no "port", or the "port" is null or empty: all normal.
    // A file that exists but is not valid JSON (or cannot be read) is an ArgumentException naming it: the user must fix it first.
    static int? ReadPort(string file)
    {
        JsonElement value;
        try
        {
            if (!File.Exists(file)) return null;
            using var doc = JsonDocument.Parse(File.ReadAllText(file));
            if (doc.RootElement.ValueKind != JsonValueKind.Object || !doc.RootElement.TryGetProperty("port", out value)) return null;
            if (value.ValueKind == JsonValueKind.Null) return null;
            if (value.ValueKind == JsonValueKind.String && string.IsNullOrWhiteSpace(value.GetString())) return null;
            if (value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var port) && port >= MinPort && port <= MaxPort) return port;
            value = value.Clone();
        }
        catch (JsonException ex) { throw new ArgumentException($"{file} is not valid JSON, so {Product.Name} cannot start. Fix the file (or delete it to start fresh), then start again. ({ex.Message})"); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { throw new ArgumentException($"{file} could not be read, so {Product.Name} cannot start: {ex.Message}"); }
        throw new ArgumentException($"\"port\" in {file} must be a whole number from {MinPort} to {MaxPort} (it is {value.GetRawText()}).");
    }

    // What a new file holds and what an old one is given when it lacks it: the product's own settings, then the features'.
    static List<(string Key, JsonNode Value)> Defaults() => [("port", RunningPort), ("homeItems", DefaultHomeItems), .. Features.All.SelectMany(f => f.DataDefaults)];

    // Creates metadata.json when missing; when it exists, adds any setting it lacks and keeps every other key.
    public static void EnsureFile()
    {
        try
        {
            var root = File.Exists(Paths.MetadataFile) ? JsonNode.Parse(File.ReadAllText(Paths.MetadataFile)) as JsonObject : new JsonObject();
            if (root == null) return;
            var changed = !File.Exists(Paths.MetadataFile) | root.Remove("editorHelp");       // older versions stored an explanation here; Settings shows it now
            foreach (var (key, value) in Defaults())
            {
                var existing = root[key];
                var empty = key == "port" && existing is JsonValue text && text.TryGetValue<string>(out var s) && string.IsNullOrWhiteSpace(s);   // an empty port counts as none
                if (existing != null && !empty) continue;
                root[key] = value.DeepClone();
                changed = true;
            }
            if (changed) DataFile.WriteAllText(Paths.MetadataFile, root.ToJsonString(Json.Pretty));
        }
        catch (Exception ex) { Console.WriteLine($"  [warn] Could not update {Paths.MetadataFile}: {ex.Message}"); }
    }

    // Read every time it is needed (cheap, and a hand edit applies at once). Missing, unreadable or not above 0: the default.
    static int ReadNumber(string name, int fallback) =>
        Read(name, fallback, value => value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var number) && number > 0 ? number : fallback);

    static T Read<T>(string name, T fallback, Func<JsonElement, T> convert)
    {
        try
        {
            if (!File.Exists(Paths.MetadataFile)) return fallback;
            using var doc = JsonDocument.Parse(File.ReadAllText(Paths.MetadataFile));
            return doc.RootElement.ValueKind == JsonValueKind.Object && doc.RootElement.TryGetProperty(name, out var value) ? convert(value) : fallback;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
        {
            var key = Paths.MetadataFile + ex.Message;
            if (key != lastWarning) Console.WriteLine($"  [warn] Could not read {Paths.MetadataFile}: {ex.Message} Using the default for \"{name}\".");
            lastWarning = key;                    // read on every use: say it once, not on every request
            return fallback;
        }
    }

    static string? lastWarning;
}
