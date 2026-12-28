// MyHandyBox
// Developed by Aseem Sharma
//
// The bookmarks export file and its import (see ExportFile for what all export files share). The file keeps every id, holds the
// bookmarks as readable text and, when the sender asks for them, the secret values they ticked in one encrypted block. Import
// saves each secret under the receiver's own master password. A plain { "bookmarks": [ ... ] } file written by hand is read too.

using System.Text.Json;
using System.Text.Json.Nodes;

static class BookmarkShare
{
    const string Kind = "bookmarks";

    internal class FileValue
    {
        public string Id { get; set; } = "";
        public string Label { get; set; } = "";
        public bool IsSecret { get; set; }
        public string Value { get; set; } = "";
    }

    internal class FileBookmark
    {
        public string Id { get; set; } = "";
        public string Name { get; set; } = "";
        public string Description { get; set; } = "";
        public List<string> Tags { get; set; } = new();
        public List<FileValue> Values { get; set; } = new();

        [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)]
        public bool Partial { get; set; }                                // the sender left some of it out (see Bookmark.Partial)
    }

    internal class SecretText
    {
        public string Value { get; set; } = "";
    }

    record Secrets(string Digest, SortedDictionary<string, SecretText> Values);

    static string Key(string bookmarkId, string valueId) => $"{bookmarkId}/{valueId}";

    // `secretKeys` are the "<bookmark id>/<field id>" of the secret fields to send along; none = no password and no vault needed.
    // `without` is what the sender unticked: a whole field by that same key, or one value of it (ExportFile.Unticked).
    public static string Export(BookmarkStore store, IReadOnlyCollection<string> ids, IReadOnlyCollection<string> secretKeys, string passphrase, string? message,
        IReadOnlyCollection<string>? without = null)
    {
        var note = ExportFile.Message(message);
        if (secretKeys.Count > 0) ExportFile.CheckPassword(passphrase, store.Vault);
        var secrets = new SortedDictionary<string, SecretText>(StringComparer.Ordinal);
        var (readable, chosen) = Written(store, ids, secretKeys, secrets, (without ?? []).ToHashSet());
        if (chosen.Count == 0) throw new ArgumentException("Choose at least one bookmark.");

        var file = ExportFile.Start(Kind, note);
        var written = JsonSerializer.SerializeToNode(readable, ExportFile.Options)!;
        file["bookmarks"] = written;
        if (secrets.Count > 0)
            file["secrets"] = JsonSerializer.SerializeToNode(ExportFile.Seal(new Secrets(Digest(note, written), secrets), passphrase), ExportFile.Options);
        return ExportFile.Finish(file);
    }

    // The chosen bookmarks as a file holds them; the ticked secrets go into `secrets`.
    internal static (List<FileBookmark> Readable, List<Bookmark> Chosen) Written(BookmarkStore store, IReadOnlyCollection<string> ids,
        IReadOnlyCollection<string> secretKeys, SortedDictionary<string, SecretText> secrets, IReadOnlySet<string> without)
    {
        var chosen = secretKeys.Count > 0 ? store.Open(ids) : store.List().Where(b => ids.Contains(b.Id)).ToList();
        var readable = chosen.OrderBy(b => b.Name, StringComparer.OrdinalIgnoreCase).ThenBy(b => b.Id, StringComparer.Ordinal).Select(b =>
        {
            var partial = false;
            var values = new List<FileValue>();
            foreach (var v in b.Values)
            {
                var key = Key(b.Id, v.Id);
                if (without.Contains(key)) { partial = true; continue; }
                bool Sent(string at)
                {
                    if (!ExportFile.Unticked(without, key, at)) return true;
                    partial = true;
                    return false;
                }
                var value = new FileValue { Id = v.Id, Label = v.Label, IsSecret = v.IsSecret, Value = v.IsSecret || !Sent("") ? "" : v.Value ?? "" };
                if (v.IsSecret && secretKeys.Contains(key) && Carried(v, Sent) is { } carried) secrets[key] = carried;
                values.Add(value);
            }
            return new FileBookmark { Id = b.Id, Name = b.Name, Description = b.Description, Tags = b.Tags, Values = values, Partial = partial };
        }).ToList();
        return (readable, chosen);
    }


    // The texts of one opened secret field that may leave this computer; null when there is nothing.
    static SecretText? Carried(BookmarkValue field, Func<string, bool> sent)
    {
        var secret = new SecretText { Value = sent("") ? field.Value ?? "" : "" };
        var any = secret.Value != "";
        return any ? secret : null;
    }

    // Of the list as it stands in the file, not of what is read from it: a product that knows fewer fields than the one that made
    // the file (or more) must come to the same fingerprint.
    static string Digest(string message, JsonNode? bookmarks) => ExportFile.Digest(new { message, bookmarks });

    public static ImportPlan Import(BookmarkStore store, string fileText, ImportRequest request)
    {
        var root = ExportFile.Read(fileText, Kind, "bookmarks");
        var message = ExportFile.Message(ExportFile.Text(root["message"]));
        var readable = Bookmarks(root["bookmarks"]);

        var (opened, needsPassword) = ExportFile.OpenSecrets<Secrets>(root["secrets"], request);
        var changed = opened != null && opened.Digest != Digest(message, root["bookmarks"]);
        var secrets = opened?.Values ?? new();

        var incoming = readable.Select(b => Incoming(b, secrets.GetValueOrDefault)).ToList();
        var also = new List<KeyValuePair<string, string>>();       // what else is written with the bookmarks
        Func<string, string>? placeName = null;
        var plan = store.Import(incoming, request.Choices, request.DryRun, also, placeName) with { Message = message, NeedsPassword = needsPassword, ChangedFile = changed };
        return plan;
    }

    // The bookmarks of a list as a file holds them, ready for the store.
    internal static List<Bookmark> Arriving(JsonNode? list, Func<string, SecretText?> secretOf) => Bookmarks(list).Select(b => Incoming(b, secretOf)).ToList();



    // The entries that are bookmarks (a name and at least one value), with nothing left null.
    static List<FileBookmark> Bookmarks(JsonNode? list)
    {
        List<FileBookmark?> read;
        try { read = list is JsonArray array ? array.Deserialize<List<FileBookmark?>>(ExportFile.Options)! : new(); }
        catch (JsonException ex) { throw new ArgumentException($"A bookmark in this file cannot be read ({ex.Message})."); }
        var found = read.OfType<FileBookmark>().Where(b => !string.IsNullOrWhiteSpace(b.Name) && b.Values is { Count: > 0 }).ToList();
        if (found.Count == 0) throw new ArgumentException("There are no bookmarks in this file. Choose a file made with Export on the Bookmarks page.");
        foreach (var bookmark in found)
        {
            bookmark.Id ??= "";
            bookmark.Description ??= "";
            bookmark.Tags = (bookmark.Tags ?? new()).Where(t => t != null).ToList();
            bookmark.Values = bookmark.Values.Where(v => v != null).ToList();
            foreach (var value in bookmark.Values)
            {
                value.Id ??= "";
                value.Label ??= "";
                value.Value ??= "";
            }
        }
        return found;
    }

    // As the store takes it: a secret text the file does not carry is null ("leave what is there").
    static Bookmark Incoming(FileBookmark from, Func<string, SecretText?> secretOf) => new()
    {
        Id = from.Id, Name = from.Name.Trim(), Description = from.Description, Tags = from.Tags, Partial = from.Partial,
        Values = from.Values.Select(v =>
        {
            var secret = v.IsSecret ? secretOf(Key(from.Id, v.Id)) : null;
            var text = secret?.Value ?? v.Value;
            var value = new BookmarkValue { Id = v.Id, Label = v.Label, IsSecret = v.IsSecret, Value = v.IsSecret && text == "" ? null : text };
            return value;
        }).ToList(),
    };
}
