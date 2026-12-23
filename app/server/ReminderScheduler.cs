// MyHandyBox
// Developed by Aseem Sharma
//
// Decides when the server itself has to get the person's attention: a reminder is ringing and nobody is looking at a page of
// the program (a page in view asks every 15 seconds; a hidden one says so), so a window is opened, once per reminder.
// It compares the clock with the stored moments at every tick, so sleep or a clock change cannot make it miss one.

using System.ComponentModel;

class ReminderScheduler(TodoStore store, Func<DateTime> clock, Action<string> openWindow)
{
    static readonly TimeSpan PageGone = TimeSpan.FromSeconds(35);
    DateTime lastAsked = clock().AddSeconds(55);         // at start-up the page that opens gets 90 seconds

    public DateTime StartedAt { get; } = clock();
    public DateTime Now => clock();

    public void PageAsked(bool canAlert = true)     // false: a page that is not in view
    {
        if (!canAlert) return;
        lastAsked = clock();
        var shown = store.Ringing(lastAsked).Where(i => i.Windowed != i.Due).Select(i => i.Id).ToList();      // seen there: no window later
        if (shown.Count > 0) store.MarkWindowed(shown);
    }

    // Were all of these set, and due, before this start? Then they were missed while the program was not running.
    public bool Missed(IReadOnlyCollection<TodoItem> ringing)
    {
        var start = StartedAt.ToString("yyyy-MM-ddTHH:mm:ss'Z'");
        return ringing.Count > 0 && ringing.All(i => string.CompareOrdinal(i.Due, start) < 0 && string.CompareOrdinal(i.SetAt ?? "", start) < 0);
    }

    public void Tick(string serverUrl)
    {
        var now = clock();
        if (!AppSettings.RemindInWindow || now - lastAsked < PageGone) return;
        var waiting = store.Ringing(now).Where(i => i.Windowed != i.Due).Select(i => i.Id).ToList();
        if (waiting.Count == 0) return;
        try { openWindow(serverUrl.TrimEnd('/') + "/reminder.html"); }
        catch (Exception ex) when (ex is Win32Exception or InvalidOperationException or IOException)
        {
            Console.WriteLine($"  [warn] Could not open the reminder window: {ex.Message}");
        }
        store.MarkWindowed(waiting);                     // also after a failure: not again every few seconds
        lastAsked = now;
    }
}
