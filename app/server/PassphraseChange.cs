// MyHandyBox
// Developed by Aseem Sharma
//
// Changing the master passphrase means encrypting every stored secret again: each file a feature lists in SecretFiles (also what waits
// in _deleted) and bookmarks.json (also the deleted ones). It is all or nothing. First the new content of every file is worked
// out; then the originals are copied to <data>/_passphrase-change with a list of them (the list is written last: without it
// nothing has been touched); then the files are written; then the list is removed and the copies with it. A failure, or a start
// that finds the list, puts the originals back. No copy made with the old passphrase stays.

using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;

record PassphraseChanged(int Secrets, int Unreadable);

static class PassphraseChange
{
    public static string JournalDir => Path.Combine(Paths.DataDir, "_passphrase-change");
    static string ListFile => Path.Combine(JournalDir, "manifest.json");

    // The new content of every file that holds a secret. A text that does not open with the old key was unreadable already:
    // it is left as it is and counted.
    public static (Dictionary<string, string> Files, PassphraseChanged Counts) Rewrite(byte[] oldKey, byte[] newKey)
    {
        var files = new Dictionary<string, string>();
        int secrets = 0, unreadable = 0;
        var everywhere = new EnumerationOptions { RecurseSubdirectories = true, AttributesToSkip = FileAttributes.ReparsePoint };
        // the folders of the person's own files (notes and what a feature lists in ContentFolders): a file there that looks like ours is theirs
        var skipped = Features.All.SelectMany(f => f.ContentFolders).Select(d => d + Path.DirectorySeparatorChar).ToArray();
        var secretFiles = Features.All.SelectMany(f => f.SecretFiles).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var path in Directory.EnumerateFiles(Paths.DataDir, "*.json", everywhere))
        {
            if (!secretFiles.Contains(Path.GetFileName(path)) || skipped.Any(d => path.StartsWith(d, StringComparison.OrdinalIgnoreCase))) continue;
            var found = 0;
            JsonNode? root;
            try { root = JsonNode.Parse(File.ReadAllText(path)); }
            catch (JsonException ex) { throw new DataFileProblemException($"{path} is not valid JSON ({ex.Message}). Nothing was changed. Fix it or move it away.", ex); }

            string Again(string stored)
            {
                try
                {
                    var next = Crypto.Encrypt(newKey, Crypto.Decrypt(oldKey, stored));
                    found++;
                    return next;
                }
                catch (CryptographicException) { unreadable++; return stored; }
            }

            Walk(root, Again);
            if (found > 0) files[path] = root!.ToJsonString(Json.Pretty);
            secrets += found;
        }
        return (files, new PassphraseChanged(secrets, unreadable));
    }

    static void Walk(JsonNode? node, Func<string, string> again)
    {
        if (node is JsonObject map)
            foreach (var key in map.Select(p => p.Key).ToList())
            {
                if (Encrypted(map[key]) is string stored) map[key] = again(stored);
                else Walk(map[key], again);
            }
        else if (node is JsonArray list)
            for (var i = 0; i < list.Count; i++)
            {
                if (Encrypted(list[i]) is string stored) list[i] = again(stored);
                else Walk(list[i], again);
            }
    }

    static string? Encrypted(JsonNode? node) =>
        node is JsonValue value && value.TryGetValue(out string? text) && text.StartsWith("enc:v1:", StringComparison.Ordinal) ? text : null;

    // Writes all of them, or none. The order of `files` is the order of writing.
    public static void Write(IReadOnlyList<KeyValuePair<string, string>> files)
    {
        Recover();
        Directory.CreateDirectory(JournalDir);
        try
        {
            for (var i = 0; i < files.Count; i++) File.Copy(files[i].Key, Path.Combine(JournalDir, $"{i}.bak"));
            DataFile.WriteAllText(ListFile, JsonSerializer.Serialize(files.Select(f => Path.GetRelativePath(Paths.DataDir, f.Key)), Json.Pretty));
            foreach (var (path, text) in files) DataFile.WriteAllText(path, text);
            File.Delete(ListFile);                                 // from here on the new passphrase is the one
        }
        catch
        {
            Recover();
            throw;
        }
        DataFile.TryDeleteFolder(JournalDir);
    }

    // Puts the originals back when a change did not finish; also at every start.
    public static void Recover()
    {
        if (!Directory.Exists(JournalDir)) return;
        if (File.Exists(ListFile))
        {
            try
            {
                var names = DataFile.ReadJson<List<string>>(ListFile) ?? [];
                for (var i = 0; i < names.Count; i++)
                {
                    var target = Path.Combine(Paths.DataDir, names[i]);
                    var copy = File.ReadAllBytes(Path.Combine(JournalDir, $"{i}.bak"));
                    if (!File.Exists(target) || !File.ReadAllBytes(target).AsSpan().SequenceEqual(copy)) DataFile.WriteAllBytes(target, copy);
                }
                File.Delete(ListFile);
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                throw new DataFileProblemException($"A change of the master password did not finish and could not be undone ({ex.Message}). The original files are in {JournalDir}: do not delete it.", ex);
            }
        }
        DataFile.TryDeleteFolder(JournalDir);
    }
}
