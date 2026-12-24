// MyHandyBox
// Developed by Aseem Sharma
//
// To-Do items: <data folder>/todo.json = { "items": [ ... ] }.
//
// An item is one line of text, optionally tags and a pin, optionally a moment to be reminded ("due", UTC, like 2026-12-22T09:30:00Z) and optionally a
// link to one other thing ({ type, id }: the pages know what the types are and what each thing is called).
// An item RINGS while it is due, not done and not dismissed. Dismissing and "the window was opened" are remembered by the due
// moment they were about, so a new moment (snooze, edit) rings again by itself.
// A REPEATING item is never "done": ticking it moves it to the next time. The times are counted from the one chosen (Anchor), on
// this computer's clock, so 9:00 stays 9:00 and "monthly on the 31st" does not creep to the 28th.
// A reminder can be some minutes BEFORE the thing itself: Due is when to remind, At the time of the thing, Lead the minutes between.
// Deleting moves the item to <data folder>/_deleted/todo.json (the page offers Undo); nothing is erased.

using System.Globalization;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;

class TodoLink
{
    public string Type { get; set; } = "";
    public string Id { get; set; } = "";
}

class TodoItem : IAudited
{
    public string Id { get; set; } = "";                                 // empty = not saved yet
    public string Text { get; set; } = "";
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public string? Due { get; set; }
    public bool Done { get; set; }
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public List<string>? Tags { get; set; }     // none = not written
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] public bool Pinned { get; set; }         // stays at the top of the list
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public string? At { get; set; }             // the time of the thing, when the reminder is before it
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public int? Lead { get; set; }              // how many minutes before
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public string? Repeat { get; set; }         // one of TodoStore.Repeats
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public string? Anchor { get; set; }         // the time the repeats are counted from
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public string? SetAt { get; set; }          // when the reminder time was last chosen
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public string? DoneAt { get; set; }
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public TodoLink? Link { get; set; }
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public string? Dismissed { get; set; }      // the due moment whose reminder was closed
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public string? Windowed { get; set; }       // the due moment a window was opened for
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public string? Announced { get; set; }      // the due moment the program's sound and notification were for
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public DateTime? DeletedAt { get; set; }    // only in the _deleted file

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public string? CreatedBy { get; set; }
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public string? CreatedAt { get; set; }
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public string? UpdatedBy { get; set; }
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public string? UpdatedAt { get; set; }
}

class TodoFile
{
    public List<TodoItem> Items { get; set; } = new();
}

class TodoStore
{
    public const int MaxText = 500;
    const int MaxLinkId = 200, KeepDeleted = 1000;
    public static readonly string[] Repeats = ["daily", "weekdays", "weekly", "monthly", "yearly"];
    const string Format = "yyyy-MM-ddTHH:mm:ss'Z'";
    static readonly Regex LinkType = new(@"^[a-z]{1,20}$", RegexOptions.Compiled);
    static readonly Regex HasZone = new(@"(Z|[+-]\d\d:\d\d)$", RegexOptions.Compiled);

    readonly object gate = new();

    public void EnsureFile() { lock (gate) if (!File.Exists(Paths.TodoFile)) Write(Paths.TodoFile, new()); }

    public List<TodoItem> List() { lock (gate) return Read(Paths.TodoFile); }

    public string Save(TodoItem input)
    {
        var text = string.Join(' ', (input.Text ?? "").Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
        if (text == "") throw new ArgumentException("Type what you need to do.");
        if (text.Length > MaxText) throw new ArgumentException($"Keep it to {MaxText} characters. Put the details in a note and link it.");
        var due = CleanDue(input.Due);
        var link = CleanLink(input.Link);
        var repeat = string.IsNullOrEmpty(input.Repeat) ? null : input.Repeat;
        if (repeat != null && !Repeats.Contains(repeat)) throw new ArgumentException("That way of repeating is not known.");
        if (repeat != null && due == null) throw new ArgumentException("Choose when the reminder starts, so that it can repeat.");
        var at = CleanDue(input.At);
        int? lead = null;
        if (due != null && at != null && string.CompareOrdinal(at, due) > 0) lead = (int)Math.Round((Moment(at) - Moment(due)).TotalMinutes);
        else at = null;
        lock (gate)
        {
            var all = Read(Paths.TodoFile);
            var item = string.IsNullOrEmpty(input.Id) ? null : Find(all, input.Id);
            if (item == null)
            {
                item = new TodoItem { Id = Guid.NewGuid().ToString("N") };
                Audit.StampNew(item);
                all.Add(item);
            }
            else Audit.StampEdit(item);
            // the same time and repeat: the count goes on from where it started (also when it was snoozed)
            item.Anchor = repeat == null ? null : item.Repeat == repeat && item.Due == due && item.At == at ? item.Anchor ?? at ?? due : at ?? due;
            if (item.Due != due) item.SetAt = DateTime.UtcNow.ToString(Format);
            (item.Text, item.Due, item.Link, item.Repeat, item.At, item.Lead) = (text, due, link, repeat, at, lead);
            if (input.Tags != null) item.Tags = CleanTags(input.Tags);          // not sent = as they were; sent empty = none
            Write(Paths.TodoFile, all);
            return item.Id;
        }
    }

    public void SetPinned(string id, bool pinned) => Change(id, item => item.Pinned = pinned);

    static List<string>? CleanTags(IEnumerable<string> tags)
    {
        var clean = tags.Select(t => (t ?? "").Trim()).Where(t => t != "").Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        return clean.Count == 0 ? null : clean;
    }

    // Returns the next time of a repeating item that was ticked (it stays open), otherwise null.
    public string? SetDone(string id, bool done, DateTime? now = null)
    {
        string? next = null;
        Change(id, item =>
        {
            if (done && item.Repeat != null && item.Due != null)
            {
                var current = Moment(item.At ?? item.Due);                  // the repeats are of the thing, not of its reminder
                var after = now ?? DateTime.UtcNow;
                var following = Next(Moment(item.Anchor ?? item.At ?? item.Due), item.Repeat, current > after ? current : after);
                item.At = item.Lead == null ? null : following;
                item.Due = next = item.Lead is { } minutes ? Moment(following).AddMinutes(-minutes).ToString(Format) : following;
            }
            else (item.Done, item.DoneAt) = (done, done ? DateTime.UtcNow.ToString(Format) : null);
        });
        return next;
    }

    public static DateTime Moment(string due) => DateTimeOffset.Parse(due, CultureInfo.InvariantCulture).UtcDateTime;

    // The first time after "after", counted from the anchor on this computer's clock.
    static string Next(DateTime anchor, string repeat, DateTime after)
    {
        var start = anchor.ToLocalTime();
        var step = 0;
        while (true)
        {
            step++;
            var local = repeat switch
            {
                "weekly" => start.AddDays(7 * step),
                "monthly" => start.AddMonths(step),
                "yearly" => start.AddYears(step),
                _ => start.AddDays(step),
            };
            if (repeat == "weekdays" && local.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday) continue;
            local = DateTime.SpecifyKind(local, DateTimeKind.Unspecified);
            if (TimeZoneInfo.Local.IsInvalidTime(local)) local = local.AddHours(1);            // the hour that daylight saving skips
            var moment = TimeZoneInfo.ConvertTimeToUtc(local);
            if (moment > after) return moment.ToString(Format);
        }
    }

    // Snooze: a new moment.
    public void SetDue(string id, string? due, string? at = null)
    {
        var moment = CleanDue(due);
        var thing = CleanDue(at);
        Change(id, item => (item.Due, item.At, item.SetAt) = (moment, thing ?? item.At, DateTime.UtcNow.ToString(Format)));
    }

    // Moves every done item to the deleted ones; returns their ids, for Undo.
    public List<string> ClearDone()
    {
        lock (gate)
        {
            var ids = Read(Paths.TodoFile).Where(i => i.Done).Select(i => i.Id).ToList();
            foreach (var id in ids) Delete(id);
            return ids;
        }
    }

    public void Dismiss(string id) => Change(id, item => item.Dismissed = item.Due);

    public void MarkWindowed(IReadOnlyCollection<string> ids) => Mark(ids, item => item.Windowed = item.Due);

    public void MarkAnnounced(IReadOnlyCollection<string> ids) => Mark(ids, item => item.Announced = item.Due);

    void Mark(IReadOnlyCollection<string> ids, Action<TodoItem> mark)
    {
        lock (gate)
        {
            var all = Read(Paths.TodoFile);
            foreach (var item in all.Where(i => ids.Contains(i.Id))) mark(item);
            Write(Paths.TodoFile, all);
        }
    }

    // Due and not done, whether or not its reminder was closed.
    public int DueCount(DateTime now) => List().Count(i => IsDue(i, now));

    public List<TodoItem> Ringing(DateTime now) => List().Where(i => IsDue(i, now) && i.Dismissed != i.Due).OrderBy(i => i.Due, StringComparer.Ordinal).ToList();

    // Every stored moment has one shape, so text order is time order.
    static bool IsDue(TodoItem item, DateTime now) => !item.Done && item.Due != null && string.CompareOrdinal(item.Due, now.ToString(Format)) <= 0;

    public void Delete(string id)
    {
        lock (gate)
        {
            var all = Read(Paths.TodoFile);
            var item = Find(all, id);
            Directory.CreateDirectory(Paths.DeletedDir);
            var deleted = Read(Paths.DeletedTodoFile);
            item.DeletedAt = DateTime.UtcNow;
            deleted.Add(item);
            Write(Paths.DeletedTodoFile, deleted.TakeLast(KeepDeleted).ToList());      // written first: a crash never loses it
            all.Remove(item);
            Write(Paths.TodoFile, all);
        }
    }

    public void Restore(string id)
    {
        lock (gate)
        {
            var deleted = Read(Paths.DeletedTodoFile);
            var item = Find(deleted, id);
            var all = Read(Paths.TodoFile);
            if (all.Any(i => i.Id == id)) return;
            deleted.Remove(item);
            item.DeletedAt = null;
            all.Add(item);
            Write(Paths.TodoFile, all);
            Write(Paths.DeletedTodoFile, deleted);
        }
    }

    public List<string> DeletedNames() { lock (gate) return Read(Paths.DeletedTodoFile).Select(i => i.Text).ToList(); }

    public void EmptyDeleted() { lock (gate) if (File.Exists(Paths.DeletedTodoFile)) File.Delete(Paths.DeletedTodoFile); }

    void Change(string id, Action<TodoItem> change)
    {
        lock (gate)
        {
            var all = Read(Paths.TodoFile);
            change(Find(all, id));
            Write(Paths.TodoFile, all);
        }
    }

    static TodoItem Find(List<TodoItem> items, string id) =>
        items.FirstOrDefault(i => i.Id == id) ?? throw new KeyNotFoundException("That to-do is not there any more. Reload the page.");

    static string? CleanDue(string? due)
    {
        if (string.IsNullOrWhiteSpace(due)) return null;
        if (!HasZone.IsMatch(due) || !DateTimeOffset.TryParse(due, CultureInfo.InvariantCulture, DateTimeStyles.None, out var moment))
            throw new ArgumentException("The reminder time could not be read. Choose it again.");
        return moment.UtcDateTime.ToString(Format);
    }

    static TodoLink? CleanLink(TodoLink? link)
    {
        if (link == null) return null;
        var (type, id) = (link.Type ?? "", link.Id ?? "");
        if (!LinkType.IsMatch(type) || id == "" || id.Length > MaxLinkId || id.Any(char.IsControl))
            throw new ArgumentException("The linked item could not be read. Choose it again.");
        return new TodoLink { Type = type, Id = id };
    }

    static List<TodoItem> Read(string path) => DataFile.ReadJson<TodoFile>(path)?.Items ?? new();

    static void Write(string path, List<TodoItem> items) => DataFile.WriteAllText(path, System.Text.Json.JsonSerializer.Serialize(new TodoFile { Items = items }, Json.Pretty));
}
