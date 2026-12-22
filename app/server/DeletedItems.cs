// MyHandyBox
// Developed by Aseem Sharma
//
// The recycle bin: what was deleted and can still be brought back, and removing it for good (Settings -> Deleted items).
// Only what the product itself put aside is touched: a folder in _deleted that it does not recognise stays where it is.
// What can be brought back is the features' to say (Feature.DeletedSources): this class only lists and empties them.

using System.Text.Json.Nodes;

record DeletedGroup(string Kind, string Label, List<string> Names);

class DeletedItems(AppServices services)
{
    IEnumerable<DeletedSource> Sources() => Features.All.SelectMany(f => f.DeletedSources(services));

    public List<DeletedGroup> List() =>
        Sources().Select(s => new DeletedGroup(s.Kind, s.Label, s.Names())).Where(g => g.Names.Count > 0).ToList();

    // Returns how many items were removed for good.
    public int Empty(IReadOnlyCollection<string> kinds)
    {
        var all = Sources().ToList();
        var chosen = all.Where(s => kinds.Contains(s.Kind)).ToList();
        if (kinds.Count == 0 || chosen.Count != kinds.Distinct().Count())
            throw new ArgumentException("Choose what to remove: " + string.Join(", ", all.Select(s => s.Kind)) + ".");

        var removed = 0;
        foreach (var source in chosen)
        {
            var count = source.Names().Count;
            try { source.Empty(); }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                throw new ArgumentException($"Not everything could be removed from {source.Label}: {ex.Message.TrimEnd('.')}. Close any program that has it open and try again.");
            }
            removed += count;
        }
        return removed;
    }

    // The folders of a parent that hold the given file (a deleted item that is a folder has a file of its own in it).
    public static List<string> FoldersWith(string parent, string file) => Directory.Exists(parent)
        ? Directory.GetDirectories(parent).Where(d => File.Exists(Path.Combine(d, file))).ToList()
        : [];

    public static string? TextOf(string file, string property)
    {
        try { return JsonNode.Parse(File.ReadAllText(file))?[property]?.ToString() is { Length: > 0 } text ? text : null; }
        catch (Exception ex) when (ex is IOException or System.Text.Json.JsonException or InvalidOperationException)
        {
            Console.WriteLine($"  [warn] Could not read {file}: {ex.Message}");
            return null;
        }
    }

    // A whole folder, read-only files included. A link inside it is removed as a link: what it points to is not touched.
    public static void Remove(string folder)
    {
        if (!Directory.Exists(folder)) return;
        var inside = new EnumerationOptions { RecurseSubdirectories = true, AttributesToSkip = FileAttributes.ReparsePoint };
        foreach (var file in Directory.EnumerateFiles(folder, "*", inside)) File.SetAttributes(file, FileAttributes.Normal);
        Directory.Delete(folder, recursive: true);
    }
}
