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

static class NewWindow
{
    static readonly string[] BrowserClasses = ["Chrome_WidgetWin_1", "MozillaWindowClass"];      // Edge, Chrome and relatives; Firefox
    const int Maximise = 3;

    public static nint Pick(IReadOnlySet<nint> before, IEnumerable<DesktopWindow> now, string startsWith = "") =>
        now.FirstOrDefault(w => !before.Contains(w.Handle) && BrowserClasses.Contains(w.ClassName) && w.Title.Contains($"{Product.Name}") && w.Title.StartsWith(startsWith))?.Handle ?? 0;

    // The window stays above the others until it is closed, without taking the keyboard, and its taskbar button flashes.
    [SupportedOSPlatform("windows")]
    public static async Task KeepOnTopWhenItAppears(IReadOnlySet<nint> before, string startsWith)
    {
        const int NoSize = 0x1, NoMove = 0x2, NoActivate = 0x10, Show = 0x40;
        for (var attempt = 0; attempt < 100; attempt++)
        {
            await Task.Delay(150);
            var window = Pick(before, Visible(), startsWith);
            if (window == 0) continue;
            SetWindowPos(window, -1, 0, 0, 0, 0, NoSize | NoMove | NoActivate | Show);      // -1: topmost
            FlashWindow(window, true);
            return;
        }
        Console.WriteLine("  [warn] The reminder window was not found, so it may be behind other windows.");
    }

    [SupportedOSPlatform("windows")]
    public static HashSet<nint> Handles() => Visible().Select(w => w.Handle).ToHashSet();

    // Waits (a few seconds at most) for the new window to show its title.
    [SupportedOSPlatform("windows")]
    public static async Task MaximiseWhenItAppears(IReadOnlySet<nint> before)
    {
        for (var attempt = 0; attempt < 60; attempt++)
        {
            await Task.Delay(150);
            var window = Pick(before, Visible());
            if (window == 0) continue;
            ShowWindow(window, Maximise);
            SetForegroundWindow(window);
            return;
        }
        Console.WriteLine("  [warn] The new browser window was not found, so it was not maximised.");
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
