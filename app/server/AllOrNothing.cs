// MyHandyBox
// Developed by Aseem Sharma
//
// Writes several files of the data folder as one: all of them, or none. The originals are copied to a folder of their own with a
// list of them (the list is written last: without it nothing has been touched); then the files are written; then the list is
// removed and the copies with it. A failure, or a start that finds the list, puts the originals back and removes the files that
// were not there before. Used by a change of the master password (PassphraseChange) and by an import.

using System.Text.Json;

// Folder: where the copies wait, in the data folder. Task: what a person would call it, to begin a message.
record Journal(string Folder, string Task);

static class AllOrNothing
{
    public static readonly Journal PasswordChange = new("_passphrase-change", "A change of the master password");
    public static readonly Journal Import = new("_import", "An import");

    const char Made = '+';          // in the list, before a file that was not there: putting back means removing it

    public static string FolderOf(Journal journal) => Path.Combine(Paths.DataDir, journal.Folder);
    static string ListOf(Journal journal) => Path.Combine(FolderOf(journal), "manifest.json");

    // The order of `files` is the order of writing.
    public static void Write(Journal journal, IReadOnlyList<KeyValuePair<string, string>> files)
    {
        Recover(journal);
        var folder = FolderOf(journal);
        Directory.CreateDirectory(folder);
        try
        {
            var names = new List<string>();
            for (var i = 0; i < files.Count; i++)
            {
                var there = File.Exists(files[i].Key);
                if (there) File.Copy(files[i].Key, Path.Combine(folder, $"{i}.bak"));
                names.Add((there ? "" : Made.ToString()) + Path.GetRelativePath(Paths.DataDir, files[i].Key));
            }
            DataFile.WriteAllText(ListOf(journal), JsonSerializer.Serialize(names, Json.Pretty));
            foreach (var (path, text) in files)
            {
                Directory.CreateDirectory(Path.GetDirectoryName(path)!);
                DataFile.WriteAllText(path, text);
            }
            File.Delete(ListOf(journal));                              // from here on the new files are the ones
        }
        catch
        {
            Recover(journal);
            throw;
        }
        DataFile.TryDeleteFolder(folder);
    }

    // Puts the originals back when a write did not finish; also at every start.
    public static void Recover(Journal journal)
    {
        var folder = FolderOf(journal);
        if (!Directory.Exists(folder)) return;
        if (File.Exists(ListOf(journal)))
        {
            try
            {
                var names = DataFile.ReadJson<List<string>>(ListOf(journal)) ?? [];
                for (var i = 0; i < names.Count; i++)
                {
                    var made = names[i].StartsWith(Made);
                    var target = Path.Combine(Paths.DataDir, made ? names[i][1..] : names[i]);
                    if (made) { if (File.Exists(target)) File.Delete(target); continue; }
                    var copy = File.ReadAllBytes(Path.Combine(folder, $"{i}.bak"));
                    if (!File.Exists(target) || !File.ReadAllBytes(target).AsSpan().SequenceEqual(copy)) DataFile.WriteAllBytes(target, copy);
                }
                File.Delete(ListOf(journal));
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                throw new DataFileProblemException($"{journal.Task} did not finish and could not be undone ({ex.Message}). The original files are in {folder}: do not delete it.", ex);
            }
        }
        DataFile.TryDeleteFolder(folder);
    }
}
