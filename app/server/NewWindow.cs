// MyHandyBox
// Developed by Aseem Sharma
//
// Windows only: maximises the browser window the desktop shortcut just opened. A page cannot do that itself, and a browser
// that is already running ignores "start maximised", so the new window is found (by title, among browser windows that were
// not there before) and maximised. The reminder window is found the same way and kept ON TOP: Windows does not let a
// program in the background take the front, so it would otherwise open behind whatever the person is doing. Nothing happens when it cannot be found: the window then keeps the size the browser chose.

using System.Runtime.InteropServices;
using System.Runtime.Versioning;
using System.Text;

record DesktopWindow(nint Handle, string Title, string ClassName);

// What is on screen, and what is done to a window found there: the real desktop, or a test's stand-in.
record Desktop(Func<IReadOnlyList<DesktopWindow>> Windows, Action<nint> Maximise, Action<nint> KeepOnTop, int PauseMs = 150);

static class NewWindow
{
    static readonly string[] BrowserClasses = ["Chrome_WidgetWin_1", "MozillaWindowClass"];      // Edge, Chrome and relatives; Firefox
    const int Maximise = 3;

    public static nint Pick(IReadOnlySet<nint> before, IEnumerable<DesktopWindow> now, string startsWith = "") =>
        now.FirstOrDefault(w => !before.Contains(w.Handle) && BrowserClasses.Contains(w.ClassName) && w.Title.Contains($"{Product.Name}") && w.Title.StartsWith(startsWith))?.Handle ?? 0;

    // The window stays above the others until it is closed, without taking the keyboard, and its taskbar button flashes.
    [SupportedOSPlatform("windows")]
    public static async Task KeepOnTopWhenItAppears(IReadOnlySet<nint> before, string startsWith, Desktop? desktop = null)
    {
        desktop ??= Real();
        var window = await WaitFor(before, startsWith, desktop, attempts: 100);
        if (window != 0) desktop.KeepOnTop(window);
        else Console.WriteLine("  [warn] The reminder window was not found, so it may be behind other windows.");
    }

    static async Task<nint> WaitFor(IReadOnlySet<nint> before, string startsWith, Desktop desktop, int attempts)
    {
        for (var attempt = 0; attempt < attempts; attempt++)
        {
            await Task.Delay(desktop.PauseMs);
            var window = Pick(before, desktop.Windows(), startsWith);
            if (window != 0) return window;
        }
        return 0;
    }

    [SupportedOSPlatform("windows")]
    public static Desktop Real() => new(Visible,
        window => { ShowWindow(window, Maximise); SetForegroundWindow(window); },
        window =>
        {
            const int NoSize = 0x1, NoMove = 0x2, NoActivate = 0x10, Show = 0x40;
            SetWindowPos(window, -1, 0, 0, 0, 0, NoSize | NoMove | NoActivate | Show);      // -1: topmost
            FlashWindow(window, true);
        });

    [SupportedOSPlatform("windows")]
    public static HashSet<nint> Handles() => Visible().Select(w => w.Handle).ToHashSet();

    // Waits (a few seconds at most) for the new window to show its title.
    [SupportedOSPlatform("windows")]
    public static async Task MaximiseWhenItAppears(IReadOnlySet<nint> before, Desktop? desktop = null)
    {
        desktop ??= Real();
        var window = await WaitFor(before, "", desktop, attempts: 60);
        if (window != 0) desktop.Maximise(window);
        else Console.WriteLine("  [warn] The new browser window was not found, so it was not maximised.");
    }

    [SupportedOSPlatform("windows")]
    static List<DesktopWindow> Visible()
    {
        var windows = new List<DesktopWindow>();
        EnumWindows((handle, _) =>
        {
            if (!IsWindowVisible(handle)) return true;
            var title = new StringBuilder(512);
            var className = new StringBuilder(256);
            GetWindowText(handle, title, title.Capacity);
            GetClassName(handle, className, className.Capacity);
            windows.Add(new DesktopWindow(handle, title.ToString(), className.ToString()));
            return true;
        }, 0);
        return windows;
    }

    delegate bool EachWindow(nint handle, nint parameter);
    [DllImport("user32.dll")] static extern bool EnumWindows(EachWindow callback, nint parameter);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(nint window);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(nint window, StringBuilder text, int size);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(nint window, StringBuilder text, int size);
    [DllImport("user32.dll")] static extern bool ShowWindow(nint window, int command);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(nint window);
    [DllImport("user32.dll")] static extern bool SetWindowPos(nint window, nint after, int x, int y, int width, int height, int flags);
    [DllImport("user32.dll")] static extern bool FlashWindow(nint window, bool invert);
}
