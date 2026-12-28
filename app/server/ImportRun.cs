// MyHandyBox
// Developed by Aseem Sharma
//
// What every import is asked and what it answers, whatever is imported, and the bookkeeping in between: the key an item is
// decided by, what the person chose for it, which are new, which differ, and the counts. A kind's own store says whether two
// items are the same, and writes them; a new kind of export adds no bookkeeping of its own.

using System.Text.Json.Serialization;
using System.Text.RegularExpressions;

record ImportRequest(string Passphrase, bool DryRun, IReadOnlyDictionary<string, string>? Choices)
{
}

// One item of a file that clashes with one that is here. Reason: "changed" (the same item, different content) or "name" (another
// item of the same name). Choice: "keep" mine, "update" mine with theirs, "fill" only what mine leaves empty, or add theirs as a
// "copy". Options = the choices this item has. Changes = for a choice, what it would do, where the page shows that.
sealed record ImportConflict(string Id, string Name, string Reason, string Choice)
{
    public IReadOnlyList<string> Options { get; init; } = [];
    public IReadOnlyDictionary<string, List<ValueChange>> Changes { get; init; } = new Dictionary<string, List<ValueChange>>();
}

// One thing a choice would change. Before and After are null for a secret: its text never goes to the page (a Before that is null
// also means there was nothing before). UsesDefault: the place is empty here today, so the default value is what is used.
sealed record ValueChange(string Where, string? Before, string? After, bool UsesDefault = false)
{
    public bool Removed { get; init; }          // the whole field goes
}

// Something that is not here yet: it is added unless the person leaves it out. Secrets: secret values it brings;
// Empty: values it would arrive without.
sealed record NewItem(string Id, string Name, int Secrets, int Empty);

// What an import would do (a dry run) or did.
sealed record ImportPlan(int Added, int Same, int Updated, int Copied, int Secrets, int Empty, List<ImportConflict> Conflicts)
{
    public string Message { get; init; } = "";
    public List<NewItem> NewItems { get; init; } = new();
    public bool NeedsPassword { get; init; }          // the file holds secret values and no password was given yet
    public bool ChangedFile { get; init; }            // the readable part was edited after the file was exported
    [JsonIgnore] public Dictionary<string, string> KnownAs { get; init; } = new();      // name in the file -> the name it has here
    [JsonIgnore] public Dictionary<string, string> Here { get; init; } = new();         // id in the file -> id of what stands for it here
}

// The bookkeeping of one import. What the person decided comes in per key; "skip" leaves a new item out.
sealed class ImportRun(IReadOnlyDictionary<string, string>? choices)
{
    static readonly Regex UsableId = new("^[A-Za-z0-9_-]{1,40}$", RegexOptions.Compiled);

    readonly HashSet<string> seen = new();
    readonly List<NewItem> added = new();
    readonly List<ImportConflict> conflicts = new();
    int same, updated, copied, secrets, empty;
    readonly Dictionary<string, string> here = new(StringComparer.Ordinal);

    // Which item here stands for one of the file: what pointed at theirs points at this now. "" = not known yet (a dry run
    // of a copy, which has no id until it is made).
    public void StandsFor(string theirs, string mine)
    {
        if (theirs != "") here.TryAdd(theirs, mine);
    }

    // Whether an id from a file may become an id here.
    public static bool IsUsableId(string id) => UsableId.IsMatch(id);

    // The key an item of the file (the index-th) is decided by; null when the file holds that id a second time.
    public string? Take(string id, int index)
    {
        var key = IsUsableId(id) ? id : $"#{index + 1}";
        return seen.Add(key) ? key : null;
    }

    public bool LeftOut(string key) => choices?.GetValueOrDefault(key) == "skip";

    // Already here just like this.
    public void Same() => same++;

    public void Add(string key, string name, int brings, int lacks)
    {
        added.Add(new NewItem(key, name, brings, lacks));
        secrets += brings;
        empty += lacks;
    }

    // One that differs: what the person said, or else the unsaid choice. It is listed with the choices it has.
    public string Choose(string key, string name, string reason, IReadOnlyList<string> options, string unsaid,
        IReadOnlyDictionary<string, List<ValueChange>>? changes = null)
    {
        var choice = choices?.GetValueOrDefault(key) ?? unsaid;
        if (!options.Contains(choice)) throw new ArgumentException($"'{choice}' is not a choice for '{name}'. Use {string.Join(", ", options)}.");
        conflicts.Add(new ImportConflict(key, name, reason, choice) { Options = options, Changes = changes ?? new Dictionary<string, List<ValueChange>>() });
        return choice;
    }

    // One of mine that theirs goes into ("update", "fill") or beside ("copy").
    public void Apply(string choice, int brings, int lacks)
    {
        if (choice == "copy") copied++; else updated++;
        secrets += brings;
        empty += lacks;
    }

    public bool ChangesAnything => added.Count + updated + copied > 0;

    public ImportPlan Plan() => new(added.Count, same, updated, copied, secrets, empty, conflicts) { NewItems = added, Here = here };
}
