// MyHandyBox
// Developed by Aseem Sharma
//
// Windows only: what is done to browser windows, which a page cannot do itself.
// - The desktop shortcut brings an open MyHandyBox window forward (PickOpen), or maximises the one it just opened (a browser
//   that is already running ignores "start maximised"): found by title, among browser windows that were not there before.
// - The reminder window is found the same way and kept ON TOP: Windows does not let a program in the background take the
//   front, so it would otherwise open behind whatever the person is doing.
// Nothing happens when a window cannot be found: it then keeps the size and place the browser gave it.
// Only a window's TITLE shows which page is in it, so a MyHandyBox tab behind another tab cannot be seen.

using System.Runtime.InteropServices;
using System.Runtime.Versioning;
using System.Text;

// The ways Windows offers to put a window in front (WindowFront), passed in so that their order can be tested.
record FrontSteps(Func<nint, bool> Minimised, Action<nint> Restore, IReadOnlyList<Func<nint, bool>> Ways);

record DesktopWindow(nint Handle, string Title, string ClassName, string AppId = "", string Program = "");

// What is on screen, and what is done to a window found there: the real desktop, or a test's stand-in.
record Desktop(Func<IReadOnlyList<DesktopWindow>> Windows, Action<nint> Maximise, Action<nint> KeepOnTop, int PauseMs = 150, Func<nint, bool>? BringForward = null);

static class BrowserWindows
{
    static readonly string[] BrowserClasses = ["Chrome_WidgetWin_1", "MozillaWindowClass"];      // Edge, Chrome and relatives; Firefox
    // other programs are built the same way as a browser (editors, chat), so the program's name counts too
    static readonly string[] BrowserPrograms = ["chrome", "msedge", "firefox", "brave", "vivaldi", "opera", "chromium", "arc", "zen", "thorium", "librewolf", "waterfox"];
    const int Maximise = 3;

    public static nint Pick(IReadOnlySet<nint> before, IEnumerable<DesktopWindow> now, string startsWith = "") =>
        now.FirstOrDefault(w => !before.Contains(w.Handle) && BrowserClasses.Contains(w.ClassName) && w.Title.Contains($"{Product.Name}") && w.Title.StartsWith(startsWith))?.Handle ?? 0;

    // The window already open with one of MyHandyBox's pages: the installed app's own window first, else the one on top
    // (the windows are listed top first). 0 when there is none.
    public static nint PickOpen(IEnumerable<DesktopWindow> now) =>
        now.Where(ShowsOurPage).OrderByDescending(IsAppWindow).FirstOrDefault()?.Handle ?? 0;

    static bool IsAppWindow(DesktopWindow w) => w.AppId.Contains("_crx_", StringComparison.Ordinal);      // an installed web app

    // Every page is titled "<page> · <product>"; the installed app's window may be titled with the product alone. A window
    // merely called the same is not taken (another site may be).
    static bool ShowsOurPage(DesktopWindow w)
    {
        if (!BrowserClasses.Contains(w.ClassName)) return false;
        if (w.Program != "" && !BrowserPrograms.Contains(w.Program, StringComparer.OrdinalIgnoreCase)) return false;
        if (w.Title.Contains($"Reminder \u00b7 {Product.Name}", StringComparison.Ordinal)) return false;
        if (IsAppWindow(w) && w.Title == Product.Name) return true;
        var mark = $"\u00b7 {Product.Name}";
        for (var at = w.Title.IndexOf(mark, StringComparison.Ordinal); at >= 0; at = w.Title.IndexOf(mark, at + 1, StringComparison.Ordinal))
            if (at + mark.Length == w.Title.Length || !char.IsLetterOrDigit(w.Title[at + mark.Length])) return true;
        return false;
    }

    // Puts a window in front, trying each way until one works. A minimised window is brought back first; any other is left
    // at its size (restoring a maximised one would shrink it).
    public static bool Front(nint window, FrontSteps steps)
    {
        if (window == 0) return false;
        if (steps.Minimised(window)) steps.Restore(window);
        return steps.Ways.Any(way => way(window));
    }

    // The window stays above the others until it is closed, without taking the keyboard, and its taskbar button flashes.
    [SupportedOSPlatform("windows")]
    public static async Task KeepOnTopWhenItAppears(IReadOnlySet<nint> before, string startsWith, Desktop? desktop = null)
    {
        desktop ??= Real();
        var window = await WaitFor(before, startsWith, desktop, attempts: 100);
        if (window != 0) desktop.KeepOnTop(window);
        else Console.WriteLine("  [warn] The reminder window was not found, so it may be behind other windows.");
    }

    public static async Task<nint> WaitFor(IReadOnlySet<nint> before, string startsWith, Desktop desktop, int attempts)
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
        }, PauseMs: 100, BringForward: window => Front(window, WindowFront.Steps()));

    [SupportedOSPlatform("windows")]
    public static HashSet<nint> Handles() => Visible().Select(w => w.Handle).ToHashSet();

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
            var window = new DesktopWindow(handle, title.ToString(), className.ToString());
            // which program and which app it belongs to is asked only of windows that could be MyHandyBox's
            if (BrowserClasses.Contains(window.ClassName) && window.Title.Contains(Product.Name))
                window = window with { AppId = AppIdOf(handle), Program = ProgramOf(handle) };
            windows.Add(window);
            return true;
        }, 0);
        return windows;
    }

    [SupportedOSPlatform("windows")]
    static string ProgramOf(nint window)
    {
        GetWindowThreadProcessId(window, out var id);
        return ProgramName((int)id);
    }

    public static string ProgramName(int id)
    {
        try
        {
            using var process = System.Diagnostics.Process.GetProcessById(id);
            return process.ProcessName;
        }
        catch (Exception ex) when (ex is ArgumentException or InvalidOperationException) { return ""; }      // silent-ok: it has just ended
    }

    // The identity a window shows itself under on the taskbar; an installed web app has one of its own.
    [SupportedOSPlatform("windows")]
    static string AppIdOf(nint window)
    {
        var storeId = new Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99");                       // IPropertyStore
        var key = new PropertyKey { Format = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), Id = 5 };      // System.AppUserModel.ID
        if (SHGetPropertyStoreForWindow(window, ref storeId, out var store) != 0 || store == null) return "";
        try
        {
            if (store.GetValue(ref key, out var value) != 0) return "";
            try { return value.Type == 31 ? Marshal.PtrToStringUni(value.Pointer) ?? "" : ""; }         // 31: text
            finally { PropVariantClear(ref value); }
        }
        finally { Marshal.ReleaseComObject(store); }
    }

    [StructLayout(LayoutKind.Sequential)]
    struct PropertyKey { public Guid Format; public int Id; }

    [StructLayout(LayoutKind.Sequential)]
    struct PropertyValue { public ushort Type, Reserved1, Reserved2, Reserved3; public nint Pointer, Pointer2; }

    [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IPropertyStore
    {
        [PreserveSig] int GetCount(out uint count);
        [PreserveSig] int GetAt(uint index, out PropertyKey key);
        [PreserveSig] int GetValue(ref PropertyKey key, out PropertyValue value);
        [PreserveSig] int SetValue(ref PropertyKey key, ref PropertyValue value);
        [PreserveSig] int Commit();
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
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(nint window, out uint process);
    [DllImport("shell32.dll")] static extern int SHGetPropertyStoreForWindow(nint window, ref Guid interfaceId, [MarshalAs(UnmanagedType.Interface)] out IPropertyStore? store);
    [DllImport("ole32.dll")] static extern int PropVariantClear(ref PropertyValue value);
}
