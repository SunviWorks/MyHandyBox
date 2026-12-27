// MyHandyBox
// Developed by Aseem Sharma
//
// Changing the master passphrase means encrypting every stored secret again: each file a feature lists in SecretFiles (also what waits
// in _deleted) and bookmarks.json (also the deleted ones). It is all or nothing. First the new content of every file is worked
// out; then they are written as one (AllOrNothing). A failure, or a start that finds the write cut off, puts the originals
// back. No copy made with the old passphrase stays.

using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;

record PassphraseChanged(int Secrets, int Unreadable);

static class PassphraseChange
{
    public static string JournalDir => AllOrNothing.FolderOf(AllOrNothing.PasswordChange);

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

    // Writes all of them, or none (see AllOrNothing). The order of `files` is the order of writing.
    public static void Write(IReadOnlyList<KeyValuePair<string, string>> files) => AllOrNothing.Write(AllOrNothing.PasswordChange, files);

    // Puts the originals back when a change did not finish; also at every start.
    public static void Recover() => AllOrNothing.Recover(AllOrNothing.PasswordChange);
}
