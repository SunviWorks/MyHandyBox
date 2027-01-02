// MyHandyBox
// Developed by Aseem Sharma
//
// A feature is one thing the product offers to the person: Quick Notes, Bookmarks and so on. It owns its store, its API routes, its page, its entries in the recycle bin, the tags it uses, its settings and the
// scripts its pages load (js/feature-<id>.js tells the shared pages about it: the search, Home, the keyboard help).
//
// Features.cs lists the features of THIS product, in top-bar order. Everything that is not a feature (the web server, the recycle
// bin, the settings page, Home, the search) asks that list instead of naming them, so a product with fewer features is this
// source minus the files of the features it leaves out, minus their lines in Features.cs, minus the parts of shared files that sit between
// "@feature <id>" and "@end feature" comment lines (data a feature adds to a shared record, for example): nothing else changes. A check of the
// project's files (the static suite) keeps the shared files free of feature names.
//
// A feature that cannot work without another says so in Needs; Features.Check reports what is missing at the start.

using System.Net;
using System.Text.Json;
using System.Text.Json.Nodes;

// Where a run was started when it is not from the feature's own page: its name, and the folder its result is saved in.
record RunPlace(string Id, string ResultsDir);

// A request that cannot be done now because of the state of something else (something already running): HTTP 409 with a code the page tests for.
// The sharing password of an export cannot be used. The page says it at the box it was typed in.
class SharingPasswordException(string message) : ArgumentException(message);

class ConflictException(string message, string code) : InvalidOperationException(message)
{
    public string Code { get; } = code;
}

// One kind of thing in the recycle bin (Settings -> Deleted items).
record DeletedSource(string Kind, string Label, Func<List<string>> Names, Action Empty);

abstract class Feature
{
    public abstract string Id { get; }

    // True for a feature whose users are at home with commands and file paths: a product that has one shows them where it helps.
    public virtual bool ForTechnicalUsers => false;

    // The link in the top bar and in the ☰ menu. No page: not in the bar.
    public virtual string? Page => null;
    public virtual string NavLabel => "";
    // Other pages of this feature (not in the bar): on them its link is the current one.
    public virtual IReadOnlyList<string> MorePages => [];

    // Features this one cannot work without (their ids).
    public virtual IReadOnlyList<string> Needs => [];

    // The files in js/ that every page loads to tell the shared parts about this feature, and the ones only one page loads.
    public virtual IReadOnlyList<string> Scripts => [];
    public virtual IReadOnlyDictionary<string, string[]> PageScripts => new Dictionary<string, string[]>();

    // Creates the store(s) in the data folder (and the files and folders they keep); called once the folder is known.
    public virtual void Create(AppServices services) { }

    // The API routes of this feature: true when the route was one of them and has been answered.
    public virtual Task<bool> RouteAsync(WebServer server, HttpListenerRequest request, HttpListenerResponse response, string route) => Task.FromResult(false);

    public virtual IEnumerable<DeletedSource> DeletedSources(AppServices services) => [];

    // Every tag something of this feature carries (the Settings page offers to remove the others).
    public virtual IEnumerable<string> UsedTags(AppServices services) => [];

    // Folders under the data folder that hold the person's own files (not secrets of ours): changing the master password leaves them alone.
    public virtual IEnumerable<string> ContentFolders => [];

    // Folders where saved results are kept (the recycle bin's "Results" empties their _deleted folders).
    public virtual IEnumerable<string> ResultFolders(AppServices services) => [];

    // Settings this feature adds to the Settings page, and the values it keeps in metadata.json (with their defaults).
    public virtual IReadOnlyList<SettingEntry> Settings => [];
    public virtual IReadOnlyList<(string Key, JsonNode Value)> DataDefaults => [];

    // A request that names a place of its own (for example ?place=<id>): the notes it means, or null: not this feature's.
    public virtual NoteStore? NotesFor(AppServices services, HttpListenerRequest request) => null;
    public virtual string? ResultsDirFor(AppServices services, HttpListenerRequest request) => null;

    // The files (by name) in the data folder in which this feature keeps secrets encrypted with the master password.
    public virtual IReadOnlyList<string> SecretFiles => [];

    // Runs the action while this feature's secrets cannot change (changing the master password encrypts every one of them again).
    public virtual T Exclusive<T>(AppServices services, Func<T> action) => action();

    // Where this run is started from, when the request says so (what is run must belong there); null: the feature's own page. ArgumentException when it does not belong.
    public virtual RunPlace? PlaceOfRun(AppServices services, JsonElement body, string scriptId, string scriptName) => null;

    // Called every few seconds while the server runs, with its address: for something that happens by itself (a reminder).
    public virtual void Tick(AppServices services, string url) { }

    // The program is about to stop (Quit, Ctrl+C, a closed window): end what is still running.
    public virtual Task StoppingAsync(WebServer server) => Task.CompletedTask;

    // Why the program should not be restarted now (something is running), or null.
    public virtual string? BusyMessage(WebServer server) => null;

    // What the pages are told about this feature in GET /api/info (a switch that changes what they show).
    public virtual void Info(IDictionary<string, object?> info) { }

    // ---- the first-run Welcome page and the Settings page, when this feature asks something there
    public virtual bool NeedsSetup => false;
    public virtual void SetupStatus(IDictionary<string, object?> status) { }
    public virtual void ProbeFolder(string folder, IDictionary<string, object?> answer) { }
    // Checks what the person answered; the returned action saves it (null: nothing to save). Throws ArgumentException for a wrong answer.
    public virtual Action? PlanSetup(JsonElement body, string folder, bool folderIsNew) => null;
    public virtual void SettingsReply(IDictionary<string, object?> reply) { }
    public virtual Action? PlanSettings(JsonElement body) => null;
}

static partial class Features
{
    public static Feature? Find(string id) => All.FirstOrDefault(f => f.Id == id);
    public static bool Has(string id) => Find(id) != null;

    // The links of the top bar, in the order of the list, the one of the page being served marked as the current one.
    public static string NavHtml(string page = "") => string.Concat(All.Where(f => f.Page != null).Select(f =>
        $"<a href=\"{f.Page}\"{(page != "" && (f.Page == "/" + page || f.MorePages.Contains("/" + page)) ? " class=\"current\"" : "")}>{System.Net.WebUtility.HtmlEncode(f.NavLabel)}</a>"));

    // The <script> lines every page gets for the features: the registry first, then each feature's files in the order of the list.
    public static string ScriptTags(string page)
    {
        var files = new List<string> { "features.js" };
        files.AddRange(All.SelectMany(f => f.Scripts));
        files.AddRange(All.SelectMany(f => f.PageScripts.TryGetValue(page, out var more) ? more : []));
        return string.Concat(files.Distinct().Select(file => $"<script src=\"/js/{file}\"></script>"));
    }

    // A product that lists a feature without the one it needs would fail in a confusing place later: say it at the start.
    public static void Check(IReadOnlyList<Feature> list)
    {
        var ids = list.Select(f => f.Id).ToList();
        if (ids.Count != ids.Distinct().Count()) throw new InvalidOperationException($"Features.cs lists a feature twice: {string.Join(", ", ids.GroupBy(i => i).Where(g => g.Count() > 1).Select(g => g.Key))}.");
        foreach (var feature in list)
            foreach (var need in feature.Needs.Where(n => !ids.Contains(n)))
                throw new InvalidOperationException($"The feature '{feature.Id}' needs '{need}', which Features.cs does not list.");
    }
}
