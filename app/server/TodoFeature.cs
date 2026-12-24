// MyHandyBox
// Developed by Aseem Sharma
//
// The To-Do feature (see Feature.cs): its store, page, routes, reminders, settings and recycle-bin entry.

using System.Net;
using System.Text.Json;
using System.Text.Json.Nodes;

sealed class TodoFeature : Feature
{
    public override string Id => "todo";
    public override string? Page => "/todo.html";
    public override string NavLabel => "To-Do";
    // todo-everywhere.js is on every page: it shows a due reminder wherever the person is.
    public override IReadOnlyList<string> Scripts => ["todo-pure.js", "todo-picker.js", "feature-todo.js", "todo-badge.js", "todo-everywhere.js"];

    public override void Create(AppServices services)
    {
        var store = new TodoStore();
        store.EnsureFile();                                  // creates todo.json on first start
        services.Add(store);
        // a test copy (NO_BROWSER) opens no window, makes no sound and shows no notification
        var quiet = Product.Env("NO_BROWSER") == "1";
        var alerts = new ReminderAlerts(AutoStart.ThisOs,
            start => { if (!quiet) ReminderAlerts.StartProcess(start); },
            wave => { if (!quiet && OperatingSystem.IsWindows()) ReminderAlerts.PlayOnWindows(wave); });
        services.Add(alerts);
        services.Add(new ReminderScheduler(store, () => DateTime.UtcNow, url =>
        {
            if (!quiet) Launcher.OpenSmallWindow(url);
        }, alerts.Announce));
    }

    public override IEnumerable<string> UsedTags(AppServices services) => services.Todo.List().SelectMany(i => i.Tags ?? []);

    public override void Tick(AppServices services, string url) => services.Get<ReminderScheduler>().Tick(url);

    public override Task<bool> RouteAsync(WebServer server, HttpListenerRequest request, HttpListenerResponse response, string route) =>
        server.RouteTodoAsync(request, response, route);

    public override IEnumerable<DeletedSource> DeletedSources(AppServices services) =>
        [new("todo", "To-Do", services.Todo.DeletedNames, services.Todo.EmptyDeleted)];

    // The Welcome page shows the choice about browser notifications (feature-todo.js: welcome).
    public override void SetupStatus(IDictionary<string, object?> status) => status["browserNotifications"] = AppSettings.BrowserNotifications;

    public override Action? PlanSetup(JsonElement body, string folder, bool folderIsNew)
    {
        if (!body.TryGetProperty("browserNotifications", out var wanted) || wanted.ValueKind is not (JsonValueKind.True or JsonValueKind.False)) return null;
        var on = wanted.GetBoolean();
        if (on == AppSettings.BrowserNotifications) return null;
        AppSettings.CheckFile();
        return () => AppSettings.SaveValues(new Dictionary<string, JsonNode> { ["browserNotifications"] = on });
    }

    public override IReadOnlyList<SettingEntry> Settings { get; } =
    [
        new("remindInWindow", "To-Do", false, SettingType.Switch, "Open a window for a due reminder", $"When no {Product.Name} page is in front of you (none open, another tab or another program): a small window at the bottom right, on top of the others until you close it.", Read: () => AppSettings.RemindInWindow),
        new("browserNotifications", "To-Do", false, SettingType.Switch, "Browser notifications", $"A pop-up from your browser while a {Product.Name} tab is open behind other tabs or programs. Your browser must give permission first: until it has, the To-Do page shows an Allow button.", Read: () => AppSettings.BrowserNotifications),
        new("reminderSound", "To-Do", false, SettingType.List, "Reminder sound", $"Played by {Product.Name} itself when a reminder comes due, with or without an open page. Your browser’s notification may make a sound of its own.", Read: () => AppSettings.ReminderSound) { Options = ReminderAlerts.Sounds, TryRoute = "/api/todo/sound" },
        new("macNotification", "To-Do", false, SettingType.Switch, "Mac notification", $"A notification from macOS when a reminder comes due, also with the browser closed. It appears under the name Script Editor: if none shows, allow that in System Settings → Notifications.", Read: () => AppSettings.MacNotification) { Shown = () => OperatingSystem.IsMacOS() },
        new("reminderShowText", "To-Do", false, SettingType.Switch, "Show the to-do’s words in notifications", "On: the pop-up says what the reminder is. Off: it only says that you have one, for when others can see your screen.", Read: () => AppSettings.ReminderShowText),
    ];
}

static class TodoServices
{
    extension(AppServices services)
    {
        public TodoStore Todo => services.Get<TodoStore>();
    }
}
