// MyHandyBox
// Developed by Aseem Sharma
//
// Quick Notes: one folder per note inside <data folder>/Notes/.
//   Notes/<title words>/note.json      name, tags, the list of images, who made / changed it and when (see Audit)
//   Notes/<title words>/note.md        the text, as Markdown (what the user typed, nothing else)
//   Notes/<title words>/images/<time>.png   pasted / dropped pictures; the text refers to them as ![](images/<time>.png)
// The FOLDER is named after the note's title (its first words, made safe for every OS; "-2", "-3" when taken) so a person
// can find it in the file explorer, and it follows the title when that changes. The note's ID is separate and never
// changes: made by MyHandyBox (time + random), kept in note.json, and the only name the browser uses. Folders are found by id.
//
// Notes are not encrypted and not for secrets (the page says so). Images are checked by their CONTENT (PNG, JPEG,
// GIF, WebP only, never SVG, size capped); the browser only ever names a note by id and an image by file name,
// both checked against a pattern before a path is built.
// Deleting moves the folder to <data folder>/_deleted/Notes/<id> (the page offers Undo); nothing is erased.

using System.Text.Json;
using System.Text.RegularExpressions;

class NoteImage
{
    public string File { get; set; } = "";
    public long Size { get; set; }
    public string AddedBy { get; set; } = "";
    public string AddedAt { get; set; } = "";
}

class NoteMeta : IAudited
{
    public string Id { get; set; } = "";                                 // never changes; empty in notes made before folders had readable names (the folder name was the id)
    public string Name { get; set; } = "";                               // empty = use the first line of the text
    public List<string> Tags { get; set; } = new();
    public List<NoteImage> Images { get; set; } = new();
    public bool Pinned { get; set; }                                     // pinned notes stay at the top of the list
    public string? CreatedBy { get; set; }
    public string? CreatedAt { get; set; }
    public string? UpdatedBy { get; set; }
    public string? UpdatedAt { get; set; }
}

// What the page gets, with who made / last changed the note and when (see Audit). The editor also uses UpdatedAt of the
// note it opens to tell whether the writer paused (for that, an old note without it gives its CreatedAt).
record NoteSummary(string Id, string Name, List<string> Tags, string Snippet, int Images, bool Pinned,
    string? CreatedBy, string? CreatedAt, string? UpdatedBy, string? UpdatedAt, bool Close = false);   // Close: a search found it only nearly
record NoteContent(string Id, string Name, List<string> Tags, string Text, bool Pinned,
    string? CreatedBy, string? CreatedAt, string? UpdatedBy, string? UpdatedAt);

partial class NoteStore
{
    public const long MaxImageBytes = 15 * 1024 * 1024;
    const int MaxTextChars = 1_000_000;
    const int MaxFolderWords = 6;
    const int MaxFolderChars = 40;
    const int MinFolderChars = 12;
    const int PathBudget = 240;                                          // under Windows' 260 limit, with room to spare

    static readonly Regex IdPattern = new(@"^\d{14}-[0-9a-f]{8}$", RegexOptions.Compiled);
    // For the patterns that read a note's whole text: this engine takes time in step with the length, whatever the text holds.
    const RegexOptions LinearTime = RegexOptions.NonBacktracking;

    static readonly Regex ImagePattern = new(@"^\d{17}-[0-9a-f]{4}\.(png|jpg|gif|webp)$", RegexOptions.Compiled);
    static readonly string[] ReservedNames = ["CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9"];
    const int LongestInnerPath = 1 + 6 + 1 + 24;                         // "/images/<yyyyMMddHHmmssfff>-<4 hex>.webp" after the folder name

    readonly object gate = new();
    readonly Dictionary<string, string> folders = new();                 // id -> folder path (a cache: rebuilt by scanning when it is wrong)

    // Quick Notes live in <data>/Notes. A feature can keep notes of its own in the same format, in a folder of
    // its own: it passes where (the folders are looked up every time, because the data folder can be chosen after start).
    readonly Func<string> notesDir, deletedNotesDir;
    string NotesDir => notesDir();
    string DeletedNotesDir => deletedNotesDir();

    // ---- what was read of each note, kept until its files change (a search looks at every note: reading them again each time is what was slow)
    readonly record struct FileStamp(long Written, long Length);
    sealed record Known(FileStamp MetaFile, FileStamp TextFile, NoteMeta Meta, string Name, string Plain, SearchText.Prepared Words, int Pictures, bool HasPictures);
    readonly Dictionary<string, Known> known = new();                   // folder path -> what was read there

    public int NotesRead { get; private set; }                          // how often a note's files were read for the list (the tests look)

    static FileStamp Stamp(string path)
    {
        var file = new FileInfo(path);
        return file.Exists ? new FileStamp(file.LastWriteTimeUtc.Ticks, file.Length) : default;
    }

    // The note in this folder, from memory while neither file has changed (by time or size, so hand edits are seen).
    Known Read(string folder)
    {
        FileStamp metaFile = Stamp(Path.Combine(folder, "note.json")), textFile = Stamp(Path.Combine(folder, "note.md"));
        if (known.TryGetValue(folder, out var last) && last.MetaFile == metaFile && last.TextFile == textFile) return last;
        var meta = ReadMeta(folder);
        var text = ReadText(folder);
        var name = NameOf(meta, text);
        NotesRead++;
        return known[folder] = new Known(metaFile, textFile, meta, name, PlainText(text), SearchText.Prepare(name, meta.Tags, Readable(text)), PictureFiles(text).Count, HasPictures(text));
    }

    // Every note by id. A damaged one is left out and said in the console: it must not hide the others.
    Dictionary<string, Known> ReadAll()
    {
        var notes = new Dictionary<string, Known>();
        var present = Directory.EnumerateDirectories(NotesDir).Where(f => !Path.GetFileName(f).StartsWith(AllOrNothing.Waiting, StringComparison.Ordinal)).ToList();
        folders.Clear();
        foreach (var folder in present)
        {
            try
            {
                var note = Read(folder);
                var id = string.IsNullOrEmpty(note.Meta.Id) ? Path.GetFileName(folder) : note.Meta.Id;
                if (!IdPattern.IsMatch(id)) continue;
                folders[id] = folder;
                notes[id] = note;
            }
            catch (Exception ex) when (ex is IOException or InvalidOperationException or UnauthorizedAccessException)
            {
                known.Remove(folder);
                Console.WriteLine($"  [warn] Skipping note folder {folder}: {ex.Message}");
            }
        }
        foreach (var gone in known.Keys.Except(present).ToList()) known.Remove(gone);
        return notes;
    }

    public NoteStore(Func<string>? notesDir = null, Func<string>? deletedNotesDir = null)
    {
        this.notesDir = notesDir ?? (() => Paths.NotesDir);
        this.deletedNotesDir = deletedNotesDir ?? (() => Paths.DeletedNotesDir);
    }

    public void EnsureFolder() => Directory.CreateDirectory(NotesDir);

    // ---- reading

    // Pinned notes first, then by title (sort "name") or newest first by the date asked for ("updated" or "created").
    // A search matches the name, tags and text (every word must appear); withPictures keeps only notes that have pictures.
    public List<NoteSummary> List(string? search, string? sort = null, bool withPictures = false)
    {
        var words = SearchText.Words(search);
        var found = new List<(string Stamp, NoteSummary Note)>();
        var byCreated = sort == "created";
        lock (gate)
        {
            if (!Directory.Exists(NotesDir)) return new();
            foreach (var (id, note) in ReadAll())
            {
                var level = SearchText.Matches(words, note.Words, out var shown);
                if (level == SearchText.Level.No) continue;
                if (withPictures && !note.HasPictures) continue;
                var meta = note.Meta;
                var stamp = byCreated ? meta.CreatedAt : meta.UpdatedAt ?? meta.CreatedAt;
                found.Add((stamp ?? "", new NoteSummary(id, note.Name, [.. meta.Tags], Snippet(note.Plain, shown), note.Pictures, meta.Pinned, meta.CreatedBy, meta.CreatedAt, meta.UpdatedBy, meta.UpdatedAt, level == SearchText.Level.Nearly)));
            }
        }
        var pinnedFirst = found.OrderBy(f => f.Note.Close).ThenByDescending(f => f.Note.Pinned);      // near-misses after the real matches
        var ordered = sort == "name"
            ? pinnedFirst.ThenBy(f => f.Note.Name, StringComparer.OrdinalIgnoreCase)
            : pinnedFirst.ThenByDescending(f => f.Stamp, StringComparer.Ordinal);
        return ordered.ThenByDescending(f => f.Note.Id, StringComparer.Ordinal).Select(f => f.Note).ToList();
    }

    public NoteContent Get(string id)
    {
        lock (gate)
        {
            var folder = FolderOf(id);
            var meta = ReadMeta(folder);
            return new NoteContent(id, meta.Name, meta.Tags, ReadText(folder), meta.Pinned, meta.CreatedBy, meta.CreatedAt, meta.UpdatedBy, meta.UpdatedAt ?? meta.CreatedAt);
        }
    }

    public (byte[] Bytes, string ContentType) ReadImage(string id, string file)
    {
        lock (gate)
        {
            var folder = FolderOf(id);
            if (!ImagePattern.IsMatch(file)) throw new ArgumentException("Not an image of this note.");
            var path = Path.Combine(folder, "images", file);
            if (!File.Exists(path)) throw new KeyNotFoundException("Image not found.");
            return (File.ReadAllBytes(path), ContentTypeOf(file));
        }
    }

    // ---- writing

    // Creates the note (input id empty) or updates it, and renames its folder when the title changed. The text may be empty.
    // Duplicate = another note has the same title (the page warns: duplicate titles make notes hard to tell apart).
    public (string Id, bool Duplicate) Save(string? id, string? name, List<string>? tags, string? text)
    {
        text = (text ?? "").Replace("\r\n", "\n");
        if (text.Length > MaxTextChars) throw new ArgumentException("This note is too long.");
        name = (name ?? "").Trim();
        if (name.Length > 200) throw new ArgumentException("The title is too long (200 characters at most).");
        var cleanTags = (tags ?? new()).Select(t => (t ?? "").Trim()).Where(t => t != "").Distinct(StringComparer.OrdinalIgnoreCase).ToList();

        lock (gate)
        {
            NoteMeta meta;
            string folder;
            if (string.IsNullOrEmpty(id))
            {
                id = NewId();
                meta = new NoteMeta { Id = id };
                Audit.StampNew(meta);
                Directory.CreateDirectory(NotesDir);                     // the folder may be gone (deleted by hand while running): saving must still work
                folder = Path.Combine(NotesDir, FreeFolderName(NameOf(new NoteMeta { Name = name }, text), null));
                Directory.CreateDirectory(folder);
            }
            else
            {
                folder = FolderOf(id);
                meta = ReadMeta(folder);
                meta.Id = id;                                            // a note made before readable folder names gets its id written now
                Audit.StampEdit(meta);
            }
            meta.Name = name;
            meta.Tags = cleanTags;

            WriteAtomic(Path.Combine(folder, "note.md"), text);
            WriteMeta(folder, meta);
            known.Remove(folder);                                        // a coarse file clock could miss a change made at once
            Rename(id, folder, FreeFolderName(NameOf(meta, text), folder));
            return (id, name != "" && OtherNoteHasTitle(id, name));
        }
    }

    // Saves the picture into the note's images folder and records it in note.json. Returns the file name.
    public string AddImage(string id, byte[] bytes)
    {
        if (bytes.Length == 0) throw new ArgumentException("The image is empty.");
        if (bytes.Length > MaxImageBytes) throw new ArgumentException($"The image is too big ({MaxImageBytes / 1024 / 1024} MB at most).");
        var extension = DetectImage(bytes) ?? throw new ArgumentException("Only PNG, JPEG, GIF and WebP pictures can be added.");

        lock (gate)
        {
            var noteFolder = FolderOf(id);
            var folder = Path.Combine(noteFolder, "images");
            Directory.CreateDirectory(folder);
            string file;
            do file = $"{DateTime.UtcNow:yyyyMMddHHmmssfff}-{Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(2)).ToLowerInvariant()}.{extension}";
            while (File.Exists(Path.Combine(folder, file)));

            File.WriteAllBytes(Path.Combine(folder, file), bytes);
            var meta = ReadMeta(noteFolder);
            meta.Images.Add(new NoteImage { File = file, Size = bytes.Length, AddedBy = AppSettings.UserName ?? "unknown", AddedAt = DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ss'Z'") });
            WriteMeta(noteFolder, meta);                                 // adding a picture is part of editing: not stamped separately
            known.Remove(noteFolder);
            return file;
        }
    }

    // Pinning is not an edit of the note: no audit stamp, and the note keeps its place in "recently updated".
    public void SetPinned(string id, bool pinned)
    {
        lock (gate)
        {
            var folder = FolderOf(id);
            var meta = ReadMeta(folder);
            meta.Pinned = pinned;
            WriteMeta(folder, meta);
            known.Remove(folder);
        }
    }

    // Pictures of the note that its text does not use any more. `text` is what the page shows right now (it may be newer
    // than note.md); a picture used by either is kept. With apply, the unused files are deleted for good.
    public (int Count, long Bytes) UnusedPictures(string id, string? text, bool apply)
    {
        lock (gate)
        {
            var folder = FolderOf(id);
            var used = PictureFiles(text ?? "");
            used.UnionWith(PictureFiles(ReadText(folder)));
            var imagesFolder = Path.Combine(folder, "images");
            if (!Directory.Exists(imagesFolder)) return (0, 0);

            var unused = Directory.EnumerateFiles(imagesFolder).Where(f => ImagePattern.IsMatch(Path.GetFileName(f)) && !used.Contains(Path.GetFileName(f))).ToList();
            var bytes = unused.Sum(f => new FileInfo(f).Length);
            if (apply && unused.Count > 0)
            {
                foreach (var file in unused) File.Delete(file);
                var meta = ReadMeta(folder);
                meta.Images.RemoveAll(i => !File.Exists(Path.Combine(imagesFolder, i.File)));
                WriteMeta(folder, meta);                                 // cleaning up is not an edit of the text: not stamped
            }
            return (unused.Count, bytes);
        }
    }

    public void Delete(string id)
    {
        lock (gate)
        {
            var folder = FolderOf(id);
            Directory.CreateDirectory(DeletedNotesDir);
            DataFile.MoveFolderOrSay(folder, UniquePath(DeletedNotesDir, Path.GetFileName(folder)), "note");
            folders.Remove(id);
        }
    }

    public void Restore(string id)
    {
        lock (gate)
        {
            if (!IdPattern.IsMatch(id)) throw new ArgumentException("Not a note.");
            var live = Directory.Exists(NotesDir) && ScanFolders(NotesDir).Any(f => f.Id == id);
            var deleted = Directory.Exists(DeletedNotesDir) ? ScanFolders(DeletedNotesDir).FirstOrDefault(f => f.Id == id) : default;
            if (deleted.Id == null)
            {
                if (live) return;                                          // already back
                throw new KeyNotFoundException("That note is not in the deleted list any more.");
            }
            var target = UniquePath(NotesDir, Path.GetFileName(deleted.Folder));
            DataFile.MoveFolderOrSay(deleted.Folder, target, "note");
            if (live)                              // an import brought another note under this id: this one gets its own
            {
                var meta = ReadMeta(target);
                meta.Id = id = NewId();
                WriteMeta(target, meta);
            }
            folders[id] = target;
        }
    }

    public List<string> DeletedNames()
    {
        lock (gate)
            return Directory.Exists(DeletedNotesDir) ? ScanFolders(DeletedNotesDir).Select(f => ReadMeta(f.Folder).Name).ToList() : [];
    }

    public void EmptyDeleted()
    {
        lock (gate)
            if (Directory.Exists(DeletedNotesDir))
                foreach (var found in ScanFolders(DeletedNotesDir).ToList()) DeletedItems.Remove(found.Folder);      // only the folders that are notes
    }

    static string NewId() => $"{DateTime.UtcNow:yyyyMMddHHmmss}-{Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(4)).ToLowerInvariant()}";

    // ---- folders

    // The folder of a note. The cache is checked first, then the Notes folder is scanned (a note can be renamed by hand).
    string FolderOf(string id)
    {
        if (string.IsNullOrEmpty(id) || !IdPattern.IsMatch(id)) throw new ArgumentException("Not a note.");
        if (folders.TryGetValue(id, out var cached) && Directory.Exists(cached)) return cached;
        Rescan();
        return folders.TryGetValue(id, out var found) ? found : throw new KeyNotFoundException("Note not found.");
    }

    void Rescan()
    {
        folders.Clear();
        if (Directory.Exists(NotesDir))
            foreach (var (id, folder) in ScanFolders(NotesDir)) folders[id!] = folder;
    }

    // Every note folder in a directory with its id: from note.json, or (older notes) the folder's own name.
    static List<(string? Id, string Folder)> ScanFolders(string directory)
    {
        var result = new List<(string? Id, string Folder)>();
        foreach (var folder in Directory.EnumerateDirectories(directory))
        {
            if (Path.GetFileName(folder).StartsWith(AllOrNothing.Waiting, StringComparison.Ordinal)) continue;      // one an import was preparing
            string? id = null;
            try { id = ReadMeta(folder).Id; }
            catch (Exception ex) when (ex is IOException or InvalidOperationException or UnauthorizedAccessException) { /* silent-ok: a damaged note.json is reported when that note is opened; here the folder name stands in for the id */ }
            if (string.IsNullOrEmpty(id)) id = Path.GetFileName(folder);
            if (IdPattern.IsMatch(id)) result.Add((id, folder));
        }
        return result;
    }

    // A folder name for this title that no other note uses (case-insensitive: Windows and macOS cannot tell "A" from "a").
    // `current` is this note's own folder, which stays as it is when it already fits.
    string FreeFolderName(string title, string? current, IReadOnlyCollection<string>? reserved = null)
    {
        var taken = Directory.EnumerateDirectories(NotesDir).Select(Path.GetFileName).Concat(reserved ?? []).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var own = current == null ? null : Path.GetFileName(current);
        var baseName = FolderBase(title);
        for (var n = 1; ; n++)
        {
            var candidate = n == 1 ? baseName : $"{baseName}-{n}";
            if (own != null && candidate.Equals(own, StringComparison.OrdinalIgnoreCase)) return own;
            if (!taken.Contains(candidate)) return candidate;
        }
    }

    // The first few words of the title, safe as a folder name on Windows, macOS and Linux, short enough that the longest
    // file inside (the pictures) stays under the path limit.
    string FolderBase(string title)
    {
        var room = PathBudget - (NotesDir.Length + 1) - LongestInnerPath - 5;      // 5 = room for a "-123" number
        if (room < MinFolderChars) throw new ArgumentException("The data folder's path is too long to keep notes in. Choose a shorter data folder.");
        var limit = Math.Min(MaxFolderChars, room);

        var safe = Regex.Replace(title, @"[<>:""/\\|?*\p{C}]+", " ");
        var words = safe.Split(' ', StringSplitOptions.RemoveEmptyEntries).Take(MaxFolderWords);
        var name = string.Join("-", words);
        if (name.Length > limit) name = name[..limit];
        name = name.Trim('-', '.', ' ');
        if (name == "") name = "Untitled-note";
        if (ReservedNames.Contains(name.Split('.')[0], StringComparer.OrdinalIgnoreCase)) name = "note-" + name;
        return name;
    }

    // Moves the note's folder to its new name (nothing when it already has it). A folder that is in use (an explorer window,
    // an antivirus scan) just keeps its old name: the note is saved either way and the next save tries again.
    void Rename(string id, string folder, string wanted)
    {
        var target = Path.Combine(NotesDir, wanted);
        if (string.Equals(Path.GetFileName(folder), wanted, StringComparison.Ordinal)) { folders[id] = folder; return; }
        try { Directory.Move(folder, target); folders[id] = target; }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            Console.WriteLine($"  [warn] Could not rename note folder {Path.GetFileName(folder)} to {wanted}: {ex.Message}");
            folders[id] = folder;
        }
    }

    internal static string UniquePath(string directory, string name)
    {
        var path = Path.Combine(directory, name);
        for (var n = 2; Directory.Exists(path); n++) path = Path.Combine(directory, $"{name}-{n}");
        return path;
    }

    bool OtherNoteHasTitle(string id, string title)
    {
        foreach (var folder in Directory.EnumerateDirectories(NotesDir))
        {
            try
            {
                var meta = Read(folder).Meta;
                var otherId = string.IsNullOrEmpty(meta.Id) ? Path.GetFileName(folder) : meta.Id;
                if (otherId != id && meta.Name.Equals(title, StringComparison.OrdinalIgnoreCase)) return true;
            }
            catch (Exception ex) when (ex is IOException or InvalidOperationException or UnauthorizedAccessException) { /* silent-ok: an unreadable note cannot clash; it is reported when opened */ }
        }
        return false;
    }

    // ---- helpers

    static readonly Regex PictureReference = new(@"images/(\d{17}-[0-9a-f]{4}\.(?:png|jpg|gif|webp))", RegexOptions.Compiled);
    static HashSet<string> PictureFiles(string text) => PictureReference.Matches(text).Select(m => m.Groups[1].Value).ToHashSet();
    static bool HasPictures(string text) => PictureReference.IsMatch(text);

    // The file type from the first bytes, or null when it is not one we accept. The browser's claim is never trusted.
    public static string? DetectImage(byte[] b)
    {
        if (b.Length >= 8 && b[0] == 0x89 && b[1] == 0x50 && b[2] == 0x4E && b[3] == 0x47 && b[4] == 0x0D && b[5] == 0x0A && b[6] == 0x1A && b[7] == 0x0A) return "png";
        if (b.Length >= 3 && b[0] == 0xFF && b[1] == 0xD8 && b[2] == 0xFF) return "jpg";
        if (b.Length >= 6 && b[0] == 'G' && b[1] == 'I' && b[2] == 'F' && b[3] == '8' && (b[4] == '7' || b[4] == '9') && b[5] == 'a') return "gif";
        if (b.Length >= 12 && b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F' && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P') return "webp";
        return null;
    }

    public static string ContentTypeOf(string file) => Path.GetExtension(file) switch
    {
        ".png" => "image/png",
        ".jpg" => "image/jpeg",
        ".gif" => "image/gif",
        _ => "image/webp",
    };

    // The title: what the user typed, else the first line of the text without Markdown marks, else "Untitled note".
    static string NameOf(NoteMeta meta, string text)
    {
        if (meta.Name != "") return meta.Name;
        foreach (var raw in text.Split('\n'))
        {
            var line = Regex.Replace(raw, @"!\[[^\]]*\]\([^)]*\)", "", LinearTime);          // pictures are not words
            line = Regex.Replace(line.Trim(), @"^(#{1,6}\s+|[-*+]\s+(\[[ xX]\]\s+)?|\d+[.)]\s+|>\s*)+", "");
            line = Regex.Replace(line, @"[*_~`=]+", "").Trim();
            if (line != "") return line.Length <= 60 ? line : line[..60] + "…";
        }
        return "Untitled note";
    }

    // The start of the note, 140 characters. During a search, when the first typed word found in the text is NOT within that start, the snippet is
    // the stretch of text around the match instead (with … in front), so the person sees why the note was found.
    // The text a search looks in: a picture is its description, not the name of its file. A link keeps its address.
    static string Readable(string text) => Regex.Replace(text, @"!\[([^\]]*)\]\([^)]*\)", " $1 ", LinearTime);

    // The text without its Markdown marks, on one line: what a snippet is cut from.
    static string PlainText(string text)
    {
        var plain = Regex.Replace(text, @"!\[[^\]]*\]\([^)]*\)|[#*_~`=>]|^\s*[-+]\s+(\[[ xX]\]\s+)?", " ", RegexOptions.Multiline | LinearTime);
        return Regex.Replace(plain, @"\s+", " ").Trim();
    }

    static string Snippet(string plain, string[]? words = null)
    {
        const int Length = 140, ContextBefore = 40, VisibleStart = 100;
        var at = words is { Length: > 0 } ? SearchText.FirstPlace(plain, words) : -1;   // the first typed word that is in the text
        if (at >= VisibleStart)
        {
            var start = Math.Max(0, at - ContextBefore);
            var piece = plain.Substring(start, Math.Min(Length, plain.Length - start));
            return "…" + piece + (start + piece.Length < plain.Length ? "…" : "");
        }
        return plain.Length <= Length ? plain : plain[..Length] + "…";
    }

    static NoteMeta ReadMeta(string folder)
    {
        var path = Path.Combine(folder, "note.json");
        if (!File.Exists(path)) return new NoteMeta();                  // a folder without note.json still opens
        try { return JsonSerializer.Deserialize<NoteMeta>(File.ReadAllText(path), Json.Api) ?? new NoteMeta(); }
        catch (JsonException ex)
        {
            // Never overwrite a file we cannot read: the person may be able to fix it by hand.
            throw new DataFileProblemException($"{path} is not valid JSON ({ex.Message}). Fix it or move it away.", ex);
        }
    }

    static string ReadText(string folder)
    {
        var path = Path.Combine(folder, "note.md");
        return File.Exists(path) ? File.ReadAllText(path) : "";
    }

    static void WriteMeta(string folder, NoteMeta meta) =>
        WriteAtomic(Path.Combine(folder, "note.json"), JsonSerializer.Serialize(meta, Json.Pretty));

    // Temp file first, so a crash can never leave a half-written file.
    static void WriteAtomic(string path, string content)
    {
        DataFile.WriteAllText(path, content);
    }
}
