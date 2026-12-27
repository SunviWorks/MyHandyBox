// MyHandyBox
// Developed by Aseem Sharma
//
// The bookmarks export file and its import (see ExportFile for what all export files share). The file keeps every id, holds the
// bookmarks as readable text and, when the sender asks for them, the secret values they ticked in one encrypted block. Import
// saves each secret under the receiver's own master password. A plain { "bookmarks": [ ... ] } file written by hand is read too.

using System.Text.Json;
using System.Text.Json.Nodes;

record ImportRequest(string Passphrase, bool DryRun, IReadOnlyDictionary<string, string>? Choices);

static class BookmarkShare
{
    const string Kind = "bookmarks";

    class FileValue
    {
        public string Id { get; set; } = "";
        public string Label { get; set; } = "";
        public bool IsSecret { get; set; }
        public string Value { get; set; } = "";
    }

    class FileBookmark
    {
        public string Id { get; set; } = "";
        public string Name { get; set; } = "";
        public string Description { get; set; } = "";
        public List<string> Tags { get; set; } = new();
        public List<FileValue> Values { get; set; } = new();
    }

    class SecretText
    {
        public string Value { get; set; } = "";
    }

    record Secrets(string Digest, SortedDictionary<string, SecretText> Values);

    static string Key(string bookmarkId, string valueId) => $"{bookmarkId}/{valueId}";

    // `secretKeys` are the "<bookmark id>/<field id>" of the secret fields to send along; none = no password and no vault needed.
    public static string Export(BookmarkStore store, IReadOnlyCollection<string> ids, IReadOnlyCollection<string> secretKeys, string passphrase, string? message)
    {
        var note = ExportFile.Message(message);
        if (secretKeys.Count > 0) ShareFile.CheckPassphrase(passphrase);
        var chosen = secretKeys.Count > 0 ? store.Open(ids) : store.List().Where(b => ids.Contains(b.Id)).ToList();
        if (chosen.Count == 0) throw new ArgumentException("Choose at least one bookmark.");

        var secrets = new SortedDictionary<string, SecretText>(StringComparer.Ordinal);
        var readable = chosen.OrderBy(b => b.Name, StringComparer.OrdinalIgnoreCase).ThenBy(b => b.Id, StringComparer.Ordinal).Select(b => new FileBookmark
        {
            Id = b.Id, Name = b.Name, Description = b.Description, Tags = b.Tags,
            Values = b.Values.Select(v =>
            {
                var value = new FileValue { Id = v.Id, Label = v.Label, IsSecret = v.IsSecret, Value = v.IsSecret ? "" : v.Value ?? "" };
                if (v.IsSecret && secretKeys.Contains(Key(b.Id, v.Id)) && Carried(v) is { } carried) secrets[Key(b.Id, v.Id)] = carried;
                return value;
            }).ToList(),
        }).ToList();

        var file = new JsonObject { ["format"] = ExportFile.Format, ["content"] = Kind, ["version"] = ExportFile.Version };
        if (note != "") file["message"] = note;
        var written = JsonSerializer.SerializeToNode(readable, ExportFile.Options)!;
        file["bookmarks"] = written;
        if (secrets.Count > 0)
            file["secrets"] = JsonSerializer.SerializeToNode(ExportFile.Seal(new Secrets(Digest(note, written), secrets), passphrase), ExportFile.Options);
        var text = file.ToJsonString(ExportFile.Options);
        ExportFile.CheckSize(text, "This export is");
        return text;
    }

    // The texts of one opened secret field that may leave this computer; null when there is nothing.
    static SecretText? Carried(BookmarkValue field)
    {
        var secret = new SecretText { Value = field.Value ?? "" };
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

        var secrets = new SortedDictionary<string, SecretText>(StringComparer.Ordinal);
        var needsPassword = false;
        var changed = false;
        if (root["secrets"] is { } block)
        {
            if (request.Passphrase == "")
            {
                if (!request.DryRun) throw new ArgumentException("This file holds secret values. Type its sharing password.");
                needsPassword = true;
            }
            else
            {
                var opened = ExportFile.Unseal<Secrets>(block, request.Passphrase);
                changed = opened.Digest != Digest(message, root["bookmarks"]);
                secrets = opened.Values ?? secrets;
            }
        }

        var incoming = readable.Select(b => Incoming(b, secrets.GetValueOrDefault)).ToList();
        return store.Import(incoming, request.Choices, request.DryRun) with { Message = message, NeedsPassword = needsPassword, ChangedFile = changed };
    }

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
        Id = from.Id, Name = from.Name.Trim(), Description = from.Description, Tags = from.Tags,
        Values = from.Values.Select(v =>
        {
            var secret = v.IsSecret ? secretOf(Key(from.Id, v.Id)) : null;
            var text = secret?.Value ?? v.Value;
            var value = new BookmarkValue { Id = v.Id, Label = v.Label, IsSecret = v.IsSecret, Value = v.IsSecret && text == "" ? null : text };
            return value;
        }).ToList(),
    };
}
