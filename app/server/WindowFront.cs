// MyHandyBox
// Developed by Aseem Sharma
//
// Windows: the calls that move the keyboard to a window. Windows lets a program do that only when it may (it was started by
// a key press or a click, as the desktop shortcut is), so there are three ways, tried in turn (BrowserWindows.Front). When all are
// refused, Windows itself leaves the window flashing in the taskbar.
// Not measured by the tests, on purpose: running these takes the focus from whatever the person is doing.

using System.Runtime.InteropServices;
using System.Runtime.Versioning;

[SupportedOSPlatform("windows")]
static class WindowFront
{
    const int Restore = 9;

    public static FrontSteps Steps() => new(IsIconic, window => ShowWindow(window, Restore), [Ask, Joined, AfterKey]);

    // Simply ask.
    static bool Ask(nint window)
    {
        SetForegroundWindow(window);
        return InFront(window);
    }

    // Ask while sharing input with the program that is in front now.
    static bool Joined(nint window)
    {
        var ahead = GetWindowThreadProcessId(GetForegroundWindow(), out _);
        var mine = GetCurrentThreadId();
        var joined = ahead != 0 && ahead != mine && AttachThreadInput(mine, ahead, true);
        BringWindowToTop(window);
        SetForegroundWindow(window);
        if (joined) AttachThreadInput(mine, ahead, false);
        return InFront(window);
    }

    // Ask right after a key of our own (Alt, pressed and let go), which Windows counts as input from this program.
    static bool AfterKey(nint window)
    {
        const byte Alt = 0x12;
        const uint KeyUp = 2;
        keybd_event(Alt, 0, 0, 0);
        keybd_event(Alt, 0, KeyUp, 0);
        return Ask(window);
    }

    // The change takes a moment: looked for a few times rather than waited for in one go.
    static bool InFront(nint window)
    {
        for (var look = 0; look < 10; look++)
        {
            if (GetForegroundWindow() == window) return true;
            Thread.Sleep(15);                                       // wait-ok: Windows gives no signal for this
        }
        return false;
    }

    [DllImport("user32.dll")] static extern bool IsIconic(nint window);
    [DllImport("user32.dll")] static extern bool ShowWindow(nint window, int command);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(nint window);
    [DllImport("user32.dll")] static extern bool BringWindowToTop(nint window);
    [DllImport("user32.dll")] static extern nint GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(nint window, out uint process);
    [DllImport("user32.dll")] static extern bool AttachThreadInput(uint thread, uint to, bool attach);
    [DllImport("user32.dll")] static extern void keybd_event(byte key, byte scan, uint flags, nuint extra);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
}
