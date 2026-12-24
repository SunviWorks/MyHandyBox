// MyHandyBox
// Developed by Aseem Sharma
//
// The web server's To-Do routes (a part of WebServer: see WebServer.cs for the request flow and the shared helpers).

using System.Net;

partial class WebServer
{
    // Answers the To-Do routes; false when the route is not one of them.
    internal async Task<bool> RouteTodoAsync(HttpListenerRequest request, HttpListenerResponse response, string route)
    {
        switch (route)
        {
            case "GET /api/todo":
                await SendJsonAsync(response, Services.Todo.List());
                break;

            // What every open page asks now and then. Asking is also how the server knows that a page is there.
            case "GET /api/todo/due":
            {
                var reminders = Services.Get<ReminderScheduler>();
                reminders.PageAsked(request.QueryString["away"] != "1");     // 1: a page nobody is looking at
                var now = reminders.Now;
                var ringing = Services.Todo.Ringing(now);
                await SendJsonAsync(response, new
                {
                    items = ringing, count = Services.Todo.DueCount(now), missed = reminders.Missed(ringing),
                    notify = AppSettings.BrowserNotifications, showText = AppSettings.ReminderShowText,
                });
                break;
            }

            case "POST /api/todo":
            {
                var input = await ReadBodyAsync<TodoItem>(request);
                if (input.Tags is { } typed)                              // the shared list: suggestions, and one spelling per tag
                {
                    tags.Ensure(typed.Where(t => !string.IsNullOrWhiteSpace(t)).Select(t => t.Trim()));
                    input.Tags = tags.Canonical(typed.Where(t => !string.IsNullOrWhiteSpace(t)).Select(t => t.Trim()));
                }
                var id = Services.Todo.Save(input);
                await SendJsonAsync(response, new { id });
                break;
            }

            case "POST /api/todo/done":
            {
                var body = await ReadBodyAsync(request);
                var next = Services.Todo.SetDone(body.Required("id").GetString() ?? "", body.Required("done").GetBoolean());
                await SendJsonAsync(response, new { ok = true, next });
                break;
            }

            case "POST /api/todo/pin":
            {
                var body = await ReadBodyAsync(request);
                Services.Todo.SetPinned(body.Required("id").GetString() ?? "", body.Required("pinned").GetBoolean());
                await SendJsonAsync(response, new { ok = true });
                break;
            }

            case "POST /api/todo/sound":      // "Play" on the Settings page: the sound that is chosen there, saved or not
            {
                var name = ReminderAlerts.CleanSound((await ReadBodyAsync(request)).Required("value").GetString());
                if (name != ReminderAlerts.Off) Services.Get<ReminderAlerts>().Play(name);
                await SendJsonAsync(response, new { ok = true });
                break;
            }

            case "POST /api/todo/clear-done":
                await SendJsonAsync(response, new { ids = Services.Todo.ClearDone() });
                break;

            case "GET /api/todo/calendar":
                await SendJsonAsync(response, new { content = TodoCalendar.Build(Services.Todo.List(), DateTime.UtcNow) });
                break;

            case "POST /api/todo/snooze":
            {
                var body = await ReadBodyAsync(request);
                Services.Todo.SetDue(body.Required("id").GetString() ?? "", body.Required("due").GetString(), body.TryGetProperty("at", out var at) ? at.GetString() : null);
                await SendJsonAsync(response, new { ok = true });
                break;
            }

            case "POST /api/todo/dismiss":
            case "POST /api/todo/delete":
            case "POST /api/todo/restore":
            {
                var id = (await ReadBodyAsync(request)).Required("id").GetString() ?? "";
                if (route.EndsWith("dismiss")) Services.Todo.Dismiss(id);
                else if (route.EndsWith("delete")) Services.Todo.Delete(id);
                else Services.Todo.Restore(id);
                await SendJsonAsync(response, new { ok = true });
                break;
            }

            default:
                return false;
        }
        return true;
    }
}
