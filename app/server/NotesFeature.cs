// MyHandyBox
// Developed by Aseem Sharma
//
// The Quick Notes feature (see Feature.cs): its store, page, routes, recycle-bin entry and tags.

using System.Net;

sealed class NotesFeature : Feature
{
    public override string Id => "notes";
    public override string? Page => "/notes.html";
    public override string NavLabel => "Quick Notes";
    public override IReadOnlyList<string> Scripts => ["feature-notes.js"];
    public override IReadOnlyDictionary<string, string[]> PageScripts { get; } = new Dictionary<string, string[]> { ["settings.html"] = ["settings-diagrams.js"] };

    public override void Create(AppServices services)
    {
        var notes = new NoteStore();
        notes.EnsureFolder();                                // creates the Notes folder on first start
        services.Add(notes);
    }

    public override Task<bool> RouteAsync(WebServer server, HttpListenerRequest request, HttpListenerResponse response, string route) =>
        server.RouteNotesAsync(request, response, route);

    public override IEnumerable<DeletedSource> DeletedSources(AppServices services) =>
        [new("notes", "Quick Notes", services.Notes.DeletedNames, services.Notes.EmptyDeleted)];

    public override IEnumerable<string> UsedTags(AppServices services) => services.Notes.List(null).SelectMany(n => n.Tags);

    public override IEnumerable<string> ContentFolders => [Paths.NotesDir];

    public override void Info(IDictionary<string, object?> info)
    {
        info["noteTimestamps"] = AppSettings.NoteTimestamps;
        info["noteTimestampPauseMinutes"] = AppSettings.NoteTimestampPauseMinutes;
    }

    public override IReadOnlyList<SettingEntry> Settings { get; } =
    [
        new("noteTimestamps", "Quick Notes", false, SettingType.Switch, "Add a date and time after a pause", "When you type at the end of a note after a pause.", Read: () => AppSettings.NoteTimestamps),
        new("noteTimestampPauseMinutes", "Quick Notes", false, SettingType.Number, "Length of that pause (minutes)", "", 1, AppSettings.MaxPauseMinutes, Read: () => AppSettings.NoteTimestampPauseMinutes),
    ];
}

static class NotesServices
{
    extension(AppServices services)
    {
        public NoteStore Notes => services.Get<NoteStore>();
    }
}
