// MyHandyBox
// Developed by Aseem Sharma
//
// Tags are shared by every kind of item (notes, bookmarks and whatever
// else the features keep), so the list of known tags lives in its own file:
//   <data folder>/tags.json = { "tags": [ { "name": "database", "description": "" } ] }
//
// Items refer to a tag by its NAME (not an id). That way a shared item
// still makes sense when you share it with someone whose tags.json is
// different; unknown tags are simply added to their list the first time they appear.

using System.Text.Json;

class Tag
{
    public string Name { get; set; } = "";
    public string Description { get; set; } = "";
}

class TagFile
{
    public List<Tag> Tags { get; set; } = new();
}

class TagStore
{
    readonly object gate = new();
    TagFile file = new();

    public TagStore()
    {
        if (File.Exists(Paths.TagsFile))
            file = JsonSerializer.Deserialize<TagFile>(File.ReadAllText(Paths.TagsFile), Json.Api) ?? new();
        else
            Save();
    }

    public List<string> Names()
    {
        lock (gate) return file.Tags.Select(t => t.Name).OrderBy(n => n, StringComparer.OrdinalIgnoreCase).ToList();
    }

    // Tags are not case-sensitive: "api", "API" and "Api" are one tag. The spelling in tags.json
    // is the official one, and this returns each name spelled that way (without duplicates).
    public List<string> Canonical(IEnumerable<string> names)
    {
        lock (gate)
            return names
                .Select(n => n.Trim())
                .Where(n => n != "")
                .Select(n => file.Tags.FirstOrDefault(t => t.Name.Equals(n, StringComparison.OrdinalIgnoreCase))?.Name ?? n)
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToList();
    }

    // Adds any tag we have not seen before.
    public void Ensure(IEnumerable<string> names)
    {
        lock (gate)
        {
            var added = false;
            foreach (var name in names.Select(n => n.Trim()).Where(n => n != ""))
            {
                if (file.Tags.Any(t => t.Name.Equals(name, StringComparison.OrdinalIgnoreCase))) continue;
                file.Tags.Add(new Tag { Name = name });
                added = true;
            }
            if (added) Save();
        }
    }

    // -> how many were there and are gone
    public int Remove(IEnumerable<string> names)
    {
        var gone = names.ToHashSet(StringComparer.OrdinalIgnoreCase);
        lock (gate)
        {
            var removed = file.Tags.RemoveAll(t => gone.Contains(t.Name));
            if (removed > 0) Save();
            return removed;
        }
    }

    void Save()
    {
        DataFile.WriteAllText(Paths.TagsFile, JsonSerializer.Serialize(file, Json.Pretty));
    }
}
