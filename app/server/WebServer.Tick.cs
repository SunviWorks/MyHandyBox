// MyHandyBox
// Developed by Aseem Sharma
//
// What runs by itself while the server is up: every few seconds each feature gets its Tick (a reminder coming due).

partial class WebServer
{
    // What features do by themselves (Feature.Tick), every few seconds once the data folder is known.
    async Task TickAsync(CancellationToken stop)
    {
        var said = new HashSet<string>();
        using var timer = new PeriodicTimer(tickEvery);
        try
        {
            while (await timer.WaitForNextTickAsync(stop))
                if (services is { } ready) TickFeatures(Features.All, ready, Url, said, Console.WriteLine);
        }
        catch (OperationCanceledException) { /* silent-ok: the server is stopping */ }
    }

    // One tick. A feature's problem is said once, not every few seconds, and does not stop the others.
    internal static void TickFeatures(IEnumerable<Feature> features, AppServices ready, string url, ISet<string> said, Action<string> warn)
    {
        foreach (var feature in features)
            try { feature.Tick(ready, url); }
            catch (Exception ex)
            {
                if (said.Add(feature.Id + ex.Message)) warn($"  [warn] {feature.Id}: {ex.Message}");
            }
    }
}
