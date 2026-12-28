// MyHandyBox
// Developed by Aseem Sharma
//
// Bookmarks: <data folder>/bookmarks.json = { "bookmarks": [ ... ] }.
//
// A bookmark has a name, a description, tags and one or more VALUES. A value has a label (optional), a kind
//   "link" = something to open (http or https: the browser opens it in a new tab), or
//   "text" = something to copy (a name, an id, a command ...), and the text itself.
// Most bookmarks have one link; a Service Bus has a text (the namespace) and a link (its portal page).
//
// A value can be marked SECRET (a password and the like). Its text (and every other text of the value) is encrypted with the
// vault (the same vault.json as every other secret of the product) and are never listed: the page gets
// a mask and asks for the real text with Reveal. A save that sends null for a text means "leave what is stored", so an edit
// that does not touch a password needs no unlock. Everything else is readable (Save warns when it looks like a secret).
// Deleting moves the bookmark to <data folder>/_deleted/bookmarks.json (the page offers Undo); nothing is erased.

using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;

class BookmarkValue
{
    public string Id { get; set; } = "";                                 // stays with the field, so "unchanged" can be told apart
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)]
    public bool IsSecret { get; set; }                                   // encrypted on disk, masked in lists
    public string Label { get; set; } = "";
    public string Kind { get; set; } = "link";                          // "link" or "text"
    public string? Value { get; set; } = "";                             // the value (null = keep)
}

class Bookmark : IAudited
{
    public string Id { get; set; } = "";                                 // empty = not saved yet (Save creates the id)
    public string Name { get; set; } = "";
    public string Description { get; set; } = "";
    public List<string> Tags { get; set; } = new();
    public bool Pinned { get; set; }
    public List<BookmarkValue> Values { get; set; } = new();

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public DateTime? DeletedAt { get; set; }                             // only in the _deleted file

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? CopyFrom { get; set; }                                // sent by Duplicate: untouched secrets come from there; never stored

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)]
    public bool Imported { get; set; }                                   // sent when it comes from a file: a value without text is kept empty (and reported); never stored

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)]
    public bool Partial { get; set; }                                    // of a file only: the sender left values out, so taking theirs keeps what did not come; never stored

    // Who made / last changed it and when (see Audit). Absent in files made before they existed.
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public string? CreatedBy { get; set; }
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public string? CreatedAt { get; set; }
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public string? UpdatedBy { get; set; }
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public string? UpdatedAt { get; set; }
}

class BookmarkFile
{
    public List<Bookmark> Bookmarks { get; set; } = new();
}

sealed record RevealedValue(string Value)
{
}

class BookmarkStore(Vault vault)
{
    public Vault Vault => vault;

    public const string Mask = "••••••••";
    const int KeepDeleted = 200;                                          // the _deleted file keeps the most recent ones

    // "...?sig=abc123", "password=...", "AccountKey=..." and the like: a hint that a value holds a secret.
    static readonly Regex SecretLooking = new(
        @"\b(sig|token|access_token|api[_-]?key|accountkey|sharedaccesskey|password|pwd|secret|client_secret)\s*=\s*[^&\s;]{6,}",
        RegexOptions.IgnoreCase | RegexOptions.Compiled);

    readonly object gate = new();

    // Runs something while nothing can be saved here (changing the master passphrase).
    public T Exclusive<T>(Func<T> action) { lock (gate) return action(); }

    public void EnsureFile()
    {
        lock (gate)
            if (!File.Exists(Paths.BookmarksFile)) Write(Paths.BookmarksFile, new());
    }

    // What the pages get: every secret text replaced by the mask (an empty one stays empty, so the page can say "not set").
    public List<Bookmark> List()
    {
        lock (gate)
        {
            var all = Read(Paths.BookmarksFile);
            foreach (var value in all.SelectMany(b => b.Values).Where(v => v.IsSecret))
            {
                value.Value = string.IsNullOrEmpty(value.Value) ? "" : Mask;
            }
            return all;
        }
    }

    // The real text of one secret field. VaultLockedException while locked.
    public RevealedValue Reveal(string id, string valueId)
    {
        lock (gate)
        {
            var value = Read(Paths.BookmarksFile).FirstOrDefault(b => b.Id == id)?.Values.FirstOrDefault(v => v.Id == valueId)
                        ?? throw new KeyNotFoundException("That field is not there any more. Reload the page.");
            return new RevealedValue(Plain(value, value.Value))
            {
            };
        }
    }

    string Plain(BookmarkValue field, string? stored)
    {
        if (!field.IsSecret || string.IsNullOrEmpty(stored)) return stored ?? "";
        try { return vault.Decrypt(stored); }
        catch (CryptographicException ex)
        {
            throw new DataFileProblemException($"{Paths.BookmarksFile} has a secret that cannot be opened with your password ({ex.Message}). Restore the file, and vault.json, from a backup.", ex);
        }
    }

    // The chosen bookmarks with their secrets readable, for the encrypted export. Needs the vault unlocked.
    public List<Bookmark> Open(IReadOnlyCollection<string> ids)
    {
        lock (gate)
        {
            var chosen = Read(Paths.BookmarksFile).Where(b => ids.Contains(b.Id)).ToList();
            foreach (var value in chosen.SelectMany(b => b.Values).Where(v => v.IsSecret))
            {
                value.Value = Plain(value, value.Value);
            }
            return chosen;
        }
    }

    static readonly string[] Choices = ["keep", "update", "copy"];       // for an imported bookmark that differs from one of mine

    // Takes in the bookmarks of an export file, all in one write, encrypting their secrets with THIS vault. A secret text that is
    // null is one the file does not carry: an update keeps what is stored, a new bookmark gets an empty field. A bookmark with the
    // same id (or the same name and readable fields) and the same content is left alone. One that differs is kept as it is unless
    // the decision for it (by the incoming id) says "update" (mine goes to the deleted list) or "copy". dryRun only counts.
    // Secrets = secret texts that come in. Empty = fields that came without any text (another product can hold what this one cannot).
    // placeName gives the words a person knows a place of a value by, for the lines that say what differs.
    public ImportPlan Import(IReadOnlyList<Bookmark> incoming, IReadOnlyDictionary<string, string>? choices, bool dryRun, IReadOnlyList<KeyValuePair<string, string>>? alsoWrite = null,
        Func<string, string>? placeName = null, ImportBatch? batch = null)
    {
        lock (gate)
        {
            var all = Read(Paths.BookmarksFile);
            var mine = all.ToList();                                      // what was here before this import
            var setAside = new List<Bookmark>();
            var run = new ImportRun(choices);

            for (var i = 0; i < incoming.Count; i++)
            {
                var theirs = incoming[i];
                if (run.Take(theirs.Id, i) is not { } key) continue;      // twice in the file
                var match = mine.FirstOrDefault(b => b.Id == theirs.Id) ?? mine.FirstOrDefault(b => Key(b) == Key(theirs));
                var changes = match == null ? null : Differences(match, theirs, placeName ?? (id => id));
                if (changes is { Count: 0 }) { run.StandsFor(theirs.Id, match!.Id); run.Same(); continue; }
                if (run.LeftOut(key)) continue;

                var reason = match != null ? "changed" : "name";
                match ??= mine.FirstOrDefault(b => SameName(b.Name, theirs.Name));
                var choice = "add";
                if (match != null)
                {
                    changes ??= Differences(match, theirs, placeName ?? (id => id));
                    choice = run.Choose(key, theirs.Name, reason, Choices, reason == "changed" ? "keep" : "copy",
                        new Dictionary<string, List<ValueChange>> { ["update"] = changes });
                    if (choice == "keep") { run.StandsFor(theirs.Id, match.Id); continue; }
                }

                var brings = theirs.Values.Where(v => v.IsSecret).Sum(v => Texts(v).Count(text => !string.IsNullOrEmpty(text)));
                var kept = choice == "update" ? match : null;             // a secret that was not sent stays as it is here
                var lacks = theirs.Values.Count(v => HasNoText(v) || SecretStillMissing(v, kept));
                if (choice == "add") run.Add(key, theirs.Name, brings, lacks); else run.Apply(choice, brings, lacks);
                if (dryRun) { run.StandsFor(theirs.Id, choice == "add" ? theirs.Id : choice == "copy" ? "" : match!.Id); continue; }

                var old = choice == "update" ? all.First(b => b.Id == match!.Id) : null;
                var idIsFree = ImportRun.IsUsableId(theirs.Id) && choice != "copy" && all.All(b => b == old || b.Id != theirs.Id);
                var made = Clean(Prepared(theirs, old, idIsFree ? theirs.Id : old?.Id ?? Guid.NewGuid().ToString("N")), old);
                made.Name = FreeName(made.Name, all.Where(b => b != old).ToList());
                if (old == null)
                {
                    made.Pinned = false;
                    Audit.StampNew(made);
                    all.Add(made);
                    run.StandsFor(theirs.Id, made.Id);
                    continue;
                }
                made.Pinned = old.Pinned;
                made.CreatedBy = old.CreatedBy;
                made.CreatedAt = old.CreatedAt;
                Audit.StampEdit(made);
                all[all.IndexOf(old)] = made;
                run.StandsFor(theirs.Id, made.Id);
                old.Id = Guid.NewGuid().ToString("N");                    // theirs has the id now; Undo of the set-aside one adds it beside
                old.DeletedAt = DateTime.UtcNow;
                setAside.Add(old);
            }

            if (!dryRun)
            {
                var files = (alsoWrite ?? []).ToList();
                if (run.ChangesAnything) files.Add(new(Paths.BookmarksFile, FileText(all)));
                if (setAside.Count > 0) files.Add(new(Paths.DeletedBookmarksFile, FileText(Read(Paths.DeletedBookmarksFile).Concat(setAside).TakeLast(KeepDeleted).ToList())));
                if (batch != null) batch.Files.AddRange(files);               // the caller saves them with the rest of its import
                else if (files.Count > 0) ExportFile.Save(files);             // all of them, or none
            }
            return run.Plan();
        }
    }

    // The incoming bookmark made ready for Clean. With `old` (an update) its fields take the ids of the stored ones, so that a text
    // the file does not carry can be kept; without, such a text is empty.
    static Bookmark Prepared(Bookmark theirs, Bookmark? old, string id)
    {
        var pairs = Paired(old, theirs);
        var values = pairs.Select(pair =>
        {
            var (v, stored) = pair;
            var value = new BookmarkValue { Id = stored?.Id ?? v.Id, Label = v.Label, IsSecret = v.IsSecret, Value = v.Value ?? (stored == null ? "" : null) };
            if (theirs.Partial && stored != null)                           // nothing that did not come is wiped
            {
                if (value.Value == "") value.Value = null;
            }
            return value;
        }).ToList();
        if (theirs.Partial && old != null)                                  // and a field that did not come stays where it was
            values = old.Values.Select(mine => pairs.FindIndex(p => p.Mine == mine) is var at && at >= 0 ? values[at] : Unsent(mine))
                .Concat(values.Where((_, i) => pairs[i].Mine == null)).ToList();
        return new Bookmark { Id = id, Name = theirs.Name, Description = theirs.Description, Tags = theirs.Tags, Values = values, Imported = true };
    }

    // A stored field as the store takes it when nothing of it comes in: every text kept.
    static BookmarkValue Unsent(BookmarkValue mine)
    {
        var value = new BookmarkValue { Id = mine.Id, Label = mine.Label, IsSecret = mine.IsSecret, Value = null };
        return value;
    }

    // Each of their fields beside the field of mine it would go into: the one with its id, or else one of the same kind and name.
    static List<(BookmarkValue Theirs, BookmarkValue? Mine)> Paired(Bookmark? mine, Bookmark theirs)
    {
        var taken = new HashSet<string>(theirs.Values.Select(v => v.Id));
        return theirs.Values.Select(v =>
        {
            var stored = mine?.Values.FirstOrDefault(o => o.Id == v.Id)
                         ?? mine?.Values.FirstOrDefault(o => !taken.Contains(o.Id) && o.IsSecret == v.IsSecret && o.Label == v.Label);
            if (stored != null) taken.Add(stored.Id);
            return (v, stored);
        }).ToList();
    }

    static string FieldName(BookmarkValue v) => v.Label.Trim() != "" ? v.Label.Trim() : v.IsSecret ? "Secret" : "Website or text";

    // What taking theirs would change, a line each, as the person reads it; none = it is already here like that. Secrets are
    // compared only where the file carries them, and no line holds the text of one.
    List<ValueChange> Differences(Bookmark mine, Bookmark theirs, Func<string, string> placeName)
    {
        var changes = new List<ValueChange>();
        void Compare(string where, string? before, string? after)
        {
            var (a, b) = ((before ?? "").Trim(), (after ?? "").Trim());
            if (a != b) changes.Add(new ValueChange(where, a, b));
        }
        Compare("Name", mine.Name, theirs.Name);
        Compare("Description", mine.Description, theirs.Description);
        var tags = theirs.Tags.Select(t => t.Trim()).Where(t => t != "").ToList();
        if (!mine.Tags.ToHashSet(StringComparer.OrdinalIgnoreCase).SetEquals(tags)) Compare("Tags", string.Join(", ", mine.Tags), string.Join(", ", tags));

        var pairs = Paired(mine, theirs);
        foreach (var (field, stored) in pairs)
            changes.AddRange(stored == null ? NewField(field, placeName) : FieldDifferences(stored, field, placeName, theirs.Partial));
        if (theirs.Partial) return changes;             // what did not come is kept: nothing goes, and the order stays mine
        foreach (var gone in mine.Values.Where(v => pairs.All(p => p.Mine != v)))
            changes.Add(new ValueChange(FieldName(gone), gone.IsSecret ? null : gone.Value, null) { Removed = true });
        var order = pairs.Where(p => p.Mine != null).Select(p => mine.Values.IndexOf(p.Mine!)).ToList();
        if (!order.SequenceEqual(order.Order())) changes.Add(new ValueChange("Order of the fields", null, "changed"));
        return changes;
    }

    static IEnumerable<ValueChange> NewField(BookmarkValue field, Func<string, string> placeName)
    {
        var name = $"{FieldName(field)} (new)";
        string? Said(string? text) => !field.IsSecret ? text ?? "" : string.IsNullOrEmpty(text) ? "" : null;
        yield return new ValueChange(name, null, Said(field.Value));
    }

    IEnumerable<ValueChange> FieldDifferences(BookmarkValue mine, BookmarkValue theirs, Func<string, string> placeName, bool partial)
    {
        var name = FieldName(theirs);
        if (mine.Label != theirs.Label.Trim()) yield return new ValueChange("Field name", FieldName(mine), name);
        if (mine.IsSecret != theirs.IsSecret)
            yield return new ValueChange($"{name} kind", mine.IsSecret ? "secret" : "not secret", theirs.IsSecret ? "secret" : "not secret");
        if (Line(name, mine.Value, theirs.Value) is { } line) yield return line;

        // The line for one text of the field; null when taking theirs would leave it as it is.
        ValueChange? Line(string where, string? kept, string? sent)
        {
            if (mine.IsSecret)
                return string.IsNullOrEmpty(sent) || Plain(mine, kept) == sent ? null : new ValueChange(where, null, theirs.IsSecret ? null : sent);
            var (before, after) = ((kept ?? "").Trim(), (sent ?? "").Trim());
            if (partial && after == "") return null;
            if (theirs.IsSecret) return string.IsNullOrEmpty(sent) || before == sent ? null : new ValueChange(where, before, null);
            return before == after ? null : new ValueChange(where, before, after);
        }
    }

    // Two bookmarks never share a name: search would show them as the same thing. Where one comes in by itself (import,
    // Undo of a delete) it gets a number; where a person types it, Save says so.
    static bool SameName(string a, string b) => a.Trim().Equals(b.Trim(), StringComparison.OrdinalIgnoreCase);

    static string FreeName(string name, List<Bookmark> others)
    {
        var free = name;
        for (var n = 2; others.Any(b => SameName(b.Name, free)); n++) free = $"{name} ({n})";
        return free;
    }

    // Two bookmarks with the same key are the same one (a number this class added to the name does not count). Secret texts are left out (they cannot be compared without unlocking).
    static string Key(Bookmark b) => JsonSerializer.Serialize(new object[] { Regex.Replace((b.Name ?? "").Trim(), @" \(\d+\)$", "").ToLowerInvariant(),
        (b.Values ?? new()).Select(v => new object[] { (v.Label ?? "").Trim(), v.IsSecret, v.IsSecret ? "" : (v.Value ?? "").Trim(),
        }).ToArray() });

    // Every text a value holds.
    static IEnumerable<string?> Texts(BookmarkValue v)
    {
        yield return v.Value;
    }

    static bool HasNoText(BookmarkValue v) => !v.IsSecret && Texts(v).All(string.IsNullOrEmpty);

    static bool SecretStillMissing(BookmarkValue theirs, Bookmark? kept) => theirs.IsSecret && Texts(theirs).All(string.IsNullOrEmpty)
        && !(kept?.Values.Any(mine => mine.IsSecret && (mine.Id == theirs.Id || mine.Label == theirs.Label) && Texts(mine).Any(t => !string.IsNullOrEmpty(t))) ?? false);

    // Creates the bookmark, or updates it when input.Id matches an existing one. Returns the id and any warnings
    // (a warning never stops the save: pattern matching only guesses).
    public (string Id, List<string> Warnings) Save(Bookmark input)
    {
        lock (gate)
        {
            var all = Read(Paths.BookmarksFile);
            var existing = string.IsNullOrEmpty(input.Id) ? null : all.FirstOrDefault(b => b.Id == input.Id);
            if (!string.IsNullOrEmpty(input.Id) && existing == null) throw new KeyNotFoundException("Bookmark not found.");

            var bookmark = Clean(input, existing ?? all.FirstOrDefault(b => b.Id == input.CopyFrom));
            // browsers give different pages one title: a new one out of a file is numbered, never refused and lost
            if (existing == null && input.Imported) bookmark.Name = FreeName(bookmark.Name, all);
            var renamed = existing == null || !SameName(existing.Name, bookmark.Name);       // an old pair of twins can still be edited
            if (renamed && all.FirstOrDefault(b => b != existing && SameName(b.Name, bookmark.Name)) is { } twin)
                throw new ArgumentException($"Another bookmark is already called '{bookmark.Name}'{(twin.Name == bookmark.Name ? "" : $" (written '{twin.Name}')")}. Choose another name.");
            var warnings = new List<string>();
            var secretWord = bookmark.Values.Where(v => !v.IsSecret)
                .SelectMany(Texts)
                .Select(text => SecretLooking.Match(text ?? ""))
                .FirstOrDefault(match => match.Success)?.Groups[1].Value;
            if (secretWord != null)
                warnings.Add($"“{bookmark.Name}” has a value that looks like it contains a secret ({secretWord}=…). " +
                             "Lock that field (🔒) to keep it encrypted.");

            if (input.Imported && bookmark.Values.Any(HasNoText))
                warnings.Add($"“{bookmark.Name}” has a value with no text. Open it and fill it in, or remove it.");

            if (existing == null) { Audit.StampNew(bookmark); all.Add(bookmark); }
            else
            {
                bookmark.Id = existing.Id;
                bookmark.Pinned = existing.Pinned;                       // pinning has its own call; an edit never changes it
                bookmark.CreatedBy = existing.CreatedBy;                 // who made it never changes (what the browser sent is ignored)
                bookmark.CreatedAt = existing.CreatedAt;
                Audit.StampEdit(bookmark);
                all[all.IndexOf(existing)] = bookmark;
            }
            Write(Paths.BookmarksFile, all);
            return (bookmark.Id, warnings);
        }
    }

    public void SetPinned(string id, bool pinned)
    {
        lock (gate)
        {
            var all = Read(Paths.BookmarksFile);
            (all.FirstOrDefault(b => b.Id == id) ?? throw new KeyNotFoundException("Bookmark not found.")).Pinned = pinned;
            Write(Paths.BookmarksFile, all);
        }
    }

    // Moves it to the _deleted file (so Undo, or a person, can bring it back).
    public void Delete(string id)
    {
        lock (gate)
        {
            var all = Read(Paths.BookmarksFile);
            var bookmark = all.FirstOrDefault(b => b.Id == id) ?? throw new KeyNotFoundException("Bookmark not found.");

            Directory.CreateDirectory(Paths.DeletedDir);
            var deleted = Read(Paths.DeletedBookmarksFile);
            bookmark.DeletedAt = DateTime.UtcNow;
            deleted.Add(bookmark);
            Write(Paths.DeletedBookmarksFile, deleted.TakeLast(KeepDeleted).ToList());     // written first: a crash never loses it

            all.Remove(bookmark);
            Write(Paths.BookmarksFile, all);
        }
    }

    public void Restore(string id)
    {
        lock (gate)
        {
            var deleted = Read(Paths.DeletedBookmarksFile);
            var bookmark = deleted.FirstOrDefault(b => b.Id == id) ?? throw new KeyNotFoundException("That bookmark is not in the deleted list any more.");
            var all = Read(Paths.BookmarksFile);
            if (all.Any(b => b.Id == id)) return;

            deleted.Remove(bookmark);
            var waiting = deleted.ToList();
            bookmark.DeletedAt = null;
            bookmark.Name = FreeName(bookmark.Name, all);
            all.Add(bookmark);
            Write(Paths.BookmarksFile, all);
            Write(Paths.DeletedBookmarksFile, waiting);
        }
    }

    public List<string> DeletedNames() { lock (gate) return Read(Paths.DeletedBookmarksFile).Select(b => b.Name).ToList(); }

    public void EmptyDeleted() { lock (gate) if (File.Exists(Paths.DeletedBookmarksFile)) File.Delete(Paths.DeletedBookmarksFile); }

    // What the browser sent, checked and tidied. User-fixable problems throw ArgumentException (HTTP 400). `before` is the
    // bookmark that untouched (null) texts come from.
    Bookmark Clean(Bookmark input, Bookmark? before)
    {
        var name = (input.Name ?? "").Trim();
        if (name == "") throw new ArgumentException("Name is required.");
        input.Values ??= new();
        if (input.Values.Count == 0) throw new ArgumentException("Add at least one value (a link or a text to copy).");

        var values = new List<BookmarkValue>();
        var ids = new HashSet<string>();
        for (var i = 0; i < input.Values.Count; i++)
        {
            var source = input.Values[i];
            var position = input.Values.Count == 1 ? "The value" : $"Value {i + 1}";
            var stored = before?.Values.FirstOrDefault(v => v.Id == source.Id);
            var id = string.IsNullOrWhiteSpace(source.Id) || source.Id.Length > 40 || ids.Contains(source.Id) ? Guid.NewGuid().ToString("N")[..8] : source.Id;
            ids.Add(id);

            // What goes in the file for one text the page sent; null means "as it is stored now".
            string Keep(string? sent, string? kept)
            {
                if (sent != null)
                {
                    if (!source.IsSecret) return sent.Trim();
                    return sent == "" ? "" : vault.Encrypt(sent);      // a password is taken exactly as typed, spaces and all
                }
                if (kept == null)
                {
                    if (source.IsSecret) throw new ArgumentException($"{position} could not be kept. Type it again.");
                    return "";
                }
                if (kept == "" || source.IsSecret == stored!.IsSecret) return kept;
                return source.IsSecret ? vault.Encrypt(kept) : Plain(stored, kept);
            }

            var value = new BookmarkValue { Id = id, Label = (source.Label ?? "").Trim(), Kind = "text", IsSecret = source.IsSecret,
                Value = Keep(source.Value, stored?.Value) };

            var texts = Texts(value).Where(t => !string.IsNullOrEmpty(t)).ToList();
            // A secret may be left empty, to be filled in later (an export without passwords makes such fields).
            // A value from a file may be empty too: what it had was meant for something this product does not have (Save says so).
            if (texts.Count == 0 && !value.IsSecret && !input.Imported) throw new ArgumentException($"{position} is empty. Type it, or remove this value.");
            // The kind is never asked for: it is a link when every text is an http(s) address, otherwise text to copy.
            value.Kind = !value.IsSecret && texts.All(t => IsOpenable(t!)) ? "link" : "text";
            values.Add(value);
        }

        return new Bookmark
        {
            Id = string.IsNullOrEmpty(input.Id) ? Guid.NewGuid().ToString("N") : input.Id,
            Name = name,
            Description = (input.Description ?? "").Trim(),
            Tags = (input.Tags ?? new()).Select(t => (t ?? "").Trim()).Where(t => t != "").Distinct(StringComparer.OrdinalIgnoreCase).ToList(),
            Pinned = input.Pinned,
            Values = values,
        };
    }

    // Only these can be clicked: never javascript:, data: and the like.
    // An address that starts with "www." counts too (the page opens it with https://): webAddress in bookmarks-pure.js.
    public static bool IsOpenable(string text) =>
        Uri.TryCreate(WwwAddress.IsMatch(text.Trim()) ? "https://" + text.Trim() : text, UriKind.Absolute, out var uri) && uri.Scheme is "http" or "https";

    static readonly Regex WwwAddress = new(@"^www\.[^\s/?#.]+\.[^\s]+$", RegexOptions.IgnoreCase);


    static List<Bookmark> Read(string path)
    {
        if (!File.Exists(path)) return new();
        try
        {
            var list = JsonSerializer.Deserialize<BookmarkFile>(File.ReadAllText(path), Json.Api)?.Bookmarks ?? new();
            foreach (var bookmark in list)                                // files from before fields had ids: by position, so stable
                for (var i = 0; i < bookmark.Values.Count; i++)
                    if (bookmark.Values[i].Id == "") bookmark.Values[i].Id = $"v{i + 1}";
            return list;
        }
        catch (JsonException ex)
        {
            // Never overwrite a file we cannot read: the person may be able to fix it by hand.
            throw new DataFileProblemException($"{path} is not valid JSON ({ex.Message}). Fix it or move it away.", ex);
        }
    }

    // Temp file first, so a crash can never leave a half-written bookmarks file.
    static string FileText(List<Bookmark> bookmarks) => JsonSerializer.Serialize(new BookmarkFile { Bookmarks = bookmarks }, Json.Pretty);

    static void Write(string path, List<Bookmark> bookmarks) => DataFile.WriteAllText(path, FileText(bookmarks));
}
