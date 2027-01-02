// MyHandyBox
// Developed by Aseem Sharma
//
// Every setting the Settings page offers, in one list: where it is kept, its type, limits, wording and how to read its value. The page
// draws itself from this list, so a new setting is one entry (plus reading it where it is used). The product's own settings are here;
// a feature adds its own (Feature.Settings), so a product without the feature does not offer them.
// "computer" settings live in myhandybox.settings.json next to the app; "data" settings live in <data>/metadata.json.
// Saving checks every value before it writes anything, and keeps every key it does not know. A feature that has more than values
// to save (a list of its own) checks and saves that too (Feature.PlanSettings).

using System.Text.Json;
using System.Text.Json.Nodes;

enum SettingType { Text, Number, Switch, Folder, List }

sealed record SettingEntry(string Key, string Group, bool InData, SettingType Type, string Label, string Help,
    int Min = 0, int Max = 0, bool Restart = false, Func<object?>? Read = null)
{
    public IReadOnlyList<(string Value, string Label)> Options { get; init; } = [];      // of a List
    public string? TryRoute { get; init; }      // where the page sends the chosen value to try it out (a button beside it)
    public Func<bool>? Shown { get; init; }     // not offered where it cannot do anything
    public Func<string, string>? Check { get; init; }     // of a Text: the value to keep, or ArgumentException saying what is wrong
}

static class SettingsCatalog
{
    const string General = "General", Storage = "Data & network", Security = "Security", Advanced = "Advanced";

    // The order the groups appear in on the page (a group of a feature is placed by this list too).
    // General first, then Storage, then the groups the features bring (in the order of the feature list), then Security and Advanced.
    static IEnumerable<string> GroupOrder => new[] { General, Storage }.Concat(Features.All.SelectMany(f => f.Settings).Select(e => e.Group).Except([Security, Advanced])).Concat([Security, Advanced]).Distinct();

    static readonly SettingEntry[] Core =
    [
        new("userName", General, false, SettingType.Text, "Your name", "Recorded against what you create or change.", AppSettings.MinNameLength, AppSettings.MaxNameLength, Read: () => AppSettings.UserName),
        new("startAtSignIn", General, false, SettingType.Switch, $"Start {Product.Name} when I log in to this computer", $"Starts it without a window when you log in to this computer. No browser tab opens: use your bookmark, or start it again to open the page. Switch it on or off here, not in your computer's own startup lists.", Read: () => AutoStart.ForThisComputer().State().On),
        new("quickStartSearch", General, false, SettingType.Switch, "Open search on a quick start", $"When the desktop shortcut opens {Product.Name}, or brings its window to the front, the search is ready to type in.", Read: () => AppSettings.QuickStartSearch),
        new("homeItems", General, true, SettingType.Number, "Items in each Home box", "How many items each box on Home lists. A box scrolls when they do not fit.", 1, DataMetadata.MaxHomeItems, Read: () => DataMetadata.HomeItems),
        new("dataFolder", Storage, false, SettingType.Folder, "Data folder", "Where your data is kept. Changing it moves nothing: move the files yourself, or start fresh. Save it on its own.", Restart: true, Read: () => NextDataFolder()),
        new("port", Storage, true, SettingType.Number, "Port", "The number in the page address. A new port also forgets what this browser remembered for the old one (such as view choices), and browser favourites and an installed app keep the old one.", DataMetadata.MinPort, DataMetadata.MaxPort, Restart: true, Read: () => NextPort()),
        new("maxExportMegabytes", Storage, false, SettingType.Number, "Largest export file (MB)", "The biggest file that Export makes and Import takes.", 1, AppSettings.MaxExportMegabytesLimit, Read: () => AppSettings.MaxExportMegabytes),
        new("vaultAutoLockMinutes", Security, false, SettingType.Number, "Lock secrets and passwords after (minutes)", "Counted from the last time one was used. You then type your master password again. 0 means never.", 0, AppSettings.MaxAutoLockMinutes, Read: () => AppSettings.VaultAutoLockMinutes),
        new("maxRequestMegabytes", Advanced, false, SettingType.Number, "Size limit for one save or import (MB)", "For example a very long note or a large import. Raise it only if one is refused as too big. Pictures have their own 15 MB limit.", 1, AppSettings.MaxRequestMegabytesLimit, Read: () => AppSettings.MaxRequestMegabytes),
    ];

    // The features' settings first, so inside a group they come before the product's own; then by group.
    public static readonly IReadOnlyList<SettingEntry> All = InOrder();

    static List<SettingEntry> InOrder()
    {
        var order = GroupOrder.ToArray();
        return [.. Features.All.SelectMany(f => f.Settings).Concat(Core).OrderBy(e => { var at = Array.IndexOf(order, e.Group); return at < 0 ? order.Length - 1 : at; })];
    }

    // Where the next start would look for the data, and the port it would use.
    public static string NextDataFolder()
    {
        if (Paths.DataDirFromEnvironment) return Paths.DataDir;
        var saved = AppSettings.ReadValue("dataFolder") is JsonValue v && v.TryGetValue<string>(out var text) && text.Trim() != "" ? Paths.Expand(text) : null;
        return saved ?? Paths.DataDir;
    }

    public static int NextPort() => DataMetadata.ResolvePortFor(NextDataFolder());

    public static bool SameFolder(string a, string b) => string.Equals(Path.TrimEndingDirectorySeparator(a), Path.TrimEndingDirectorySeparator(b),
        OperatingSystem.IsWindows() ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal);

    public static List<object> Describe() => [.. All.Where(e => e.Shown?.Invoke() != false).Select(e => (object)new
    {
        key = e.Key, group = e.Group, where = e.InData ? "data" : "computer", type = e.Type.ToString().ToLowerInvariant(),
        label = e.Label, help = e.Help, min = e.Min, max = e.Max, options = e.Options.Select(o => new { value = o.Value, label = o.Label }), tryRoute = e.TryRoute, restart = e.Restart, value = e.Read?.Invoke(),
        readOnly = e.Key == "dataFolder" && Paths.DataDirFromEnvironment ? $"Set by the {Product.EnvPrefix}DATA environment variable." : null,
    })];

    // Saves the values the page changed. ArgumentException (and nothing written) when any of them cannot be accepted.
    public static void Save(JsonElement body, int runningPort)
    {
        var values = body.TryGetProperty("values", out var sent) ? sent : default;
        if (values.ValueKind != JsonValueKind.Object) throw new ArgumentException("There is nothing to save.");
        var computer = new Dictionary<string, JsonNode>();
        var data = new Dictionary<string, JsonNode>();
        string? newFolder = null;

        foreach (var property in values.EnumerateObject())
        {
            var entry = All.FirstOrDefault(e => e.Key == property.Name) ?? throw new ArgumentException($"There is no setting called {property.Name}.");
            var value = Clean(entry, property.Value, runningPort);
            if (entry.Type == SettingType.Folder) newFolder = value.GetValue<string>();
            (entry.InData ? data : computer)[entry.Key] = value;
        }
        var more = Features.All.Select(f => f.PlanSettings(body)).OfType<Action>().ToList();      // what features save beside the values, checked now
        if (newFolder != null && (data.Count > 0 || more.Count > 0))
            throw new ArgumentException("Save the new data folder on its own: the other values belong to the folder in use now.");

        // the folder is created only now, when everything else is known to be fine
        if (newFolder != null) Setup.CheckWritable(newFolder);
        // the sign-in entry is kept by the computer, not in a file of ours; first, so a refusal leaves nothing half saved
        if (computer.Remove("startAtSignIn", out var signIn))
        {
            if (signIn.GetValue<bool>()) AutoStart.ForThisComputer().Enable();
            else AutoStart.ForThisComputer().Disable();
        }
        more.ForEach(save => save());
        if (data.Count > 0) DataMetadata.Save(data);
        if (computer.Count > 0) AppSettings.SaveValues(computer);
    }

    static JsonNode Clean(SettingEntry entry, JsonElement value, int runningPort)
    {
        switch (entry.Type)
        {
            case SettingType.Switch:
                if (value.ValueKind is not (JsonValueKind.True or JsonValueKind.False)) throw new ArgumentException($"“{entry.Label}” is either on or off.");
                return JsonValue.Create(value.GetBoolean());

            case SettingType.Number:
                if (value.ValueKind != JsonValueKind.Number || !value.TryGetInt32(out var number) || number < entry.Min || number > entry.Max)
                    throw new ArgumentException($"“{entry.Label}” must be a whole number from {entry.Min} to {entry.Max}.");
                if (entry.Key == "port" && number != runningPort && !PortIsFree(number))
                    throw new ArgumentException($"Port {number} is already in use on this computer. Choose another one.");
                return JsonValue.Create(number);

            case SettingType.List:
                var chosen = value.ValueKind == JsonValueKind.String ? value.GetString() : null;
                if (!entry.Options.Any(o => o.Value == chosen)) throw new ArgumentException($"Choose “{entry.Label}” from the list.");
                return JsonValue.Create(chosen)!;

            default:
                if (value.ValueKind != JsonValueKind.String) throw new ArgumentException($"“{entry.Label}” must be text.");
                var text = value.GetString()!.Trim();
                if (entry.Key == "userName") return JsonValue.Create(AppSettings.CleanUserName(text))!;
                if (entry.Check != null) text = entry.Check(text);
                return entry.Type == SettingType.Folder ? JsonValue.Create(CleanFolder(text))! : JsonValue.Create(text)!;
        }
    }

    // The full path of a folder MyHandyBox could start from next time (nothing is created here).
    static string CleanFolder(string typed)
    {
        if (Paths.DataDirFromEnvironment) throw new ArgumentException($"The data folder is set by the {Product.EnvPrefix}DATA environment variable and cannot be changed here.");
        if (typed == "") throw new ArgumentException("Choose a folder for your data.");
        string full;
        try { full = Paths.Expand(typed); }
        catch (Exception ex) { throw new ArgumentException($"That is not a usable folder path: {ex.Message}"); }
        if (File.Exists(full)) throw new ArgumentException($"{full} is a file, not a folder.");
        DataMetadata.ResolvePortFor(full);             // a broken metadata.json there would stop the next start: say so now
        return full;
    }

    static bool PortIsFree(int port)
    {
        using var probe = new System.Net.HttpListener();
        probe.Prefixes.Add($"http://127.0.0.1:{port}/");
        try { probe.Start(); probe.Stop(); return true; }
        catch (System.Net.HttpListenerException) { return false; }
        catch (System.Net.Sockets.SocketException) { return false; }      // how macOS and Linux report it
    }
}
