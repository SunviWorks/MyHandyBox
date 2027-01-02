// MyHandyBox
// Developed by Aseem Sharma
//
// What one press of the desktop shortcut does, in the windowless copy (see QuietStart):
//   MyHandyBox runs: show its window (ShortcutWindow), without running any script, so that it is quick.
//   It does not: run "start.bat window" out of sight.
// There is no console, so whatever goes wrong is said in a message box. One press is dealt with at a time: pressing again
// while the first is still working would open a second window.

using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;

// The parts it works with, passed in so that tests can stand in for the windows and the start script.
sealed record StartParts(Func<string?> RunningUrl, Func<string, Task> Show, Func<(int Code, string Said)> Start, Action<string> Tell);

static class ShortcutStart
{
    public static Task<int> Run(string root)
    {
        if (OperatingSystem.IsWindows()) PeekMessage(out _, 0, 0, 0, 0);          // ends the "busy" pointer of a program that shows no window
        var appDir = Path.Combine(root, "app");
        return Run(root, Parts(root, url => ShortcutWindow.Show(url, ShortcutParts.Real(appDir, url), bringOpen: true)), Path.GetTempPath());
    }

    // The real parts, with the way of showing the window passed in: it is not used when no browser is wanted.
    public static StartParts Parts(string root, Func<string, Task> show) => new(
        () => RunningUrl(root),
        url => Product.Env("NO_BROWSER") == "1" ? Task.CompletedTask : show(url),
        () => StartFrom(root),
        Say);

    public static async Task<int> Run(string root, StartParts parts, string lockFolder)
    {
        var hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(root.ToUpperInvariant())))[..12];
        FileStream held;
        try { held = new FileStream(Path.Combine(lockFolder, $"{Product.Slug}-shortcut-{hash}.lock"), FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None, 1, FileOptions.DeleteOnClose); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { return 0; }      // silent-ok: another press is being dealt with
        using (held)
        {
            try
            {
                if (parts.RunningUrl() is { } url)
                {
                    await parts.Show(url);
                    return 0;
                }
                var (code, said) = parts.Start();
                if (code == 0) return 0;
                var lines = said.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
                parts.Tell($"{Product.Name} could not start.\n\n{string.Join('\n', lines.TakeLast(12))}\n\nRun start.bat in {root} to see more.");
            }
            catch (Exception ex)
            {
                parts.Tell($"{Product.Name} could not be opened: {ex.Message}\n\nRun start.bat in {root} instead.");
            }
            return 1;
        }
    }

    // The address of this copy when it is running: the process number and (address, program, folder) it leaves, checked
    // as stop.bat checks them, so that a number now used by another program, or files copied from another folder, count
    // for nothing.
    public static string? RunningUrl(string root)
    {
        var appDir = Path.Combine(root, "app");
        try
        {
            if (!int.TryParse(File.ReadAllText(Path.Combine(appDir, $"{Product.Slug}.pid")).Trim(), out var id)) return null;
            var left = File.ReadAllLines(Path.Combine(appDir, $"{Product.Slug}.run"));
            if (left.Length < 3 || !left[0].StartsWith("http://", StringComparison.Ordinal)) return null;
            if (!Same(left[2], root)) return null;
            using var process = Process.GetProcessById(id);
            return Same(process.MainModule?.FileName ?? "", left[1]) ? left[0] : null;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException or InvalidOperationException or System.ComponentModel.Win32Exception)
        {
            return null;               // silent-ok: no such files or process; start.bat then decides for itself
        }

        static bool Same(string one, string other) => string.Equals(one.TrimEnd('\\', '/'), other.TrimEnd('\\', '/'), StringComparison.OrdinalIgnoreCase);
    }

    // "start.bat window" out of sight, and what it said. Programs it leaves running may keep its output open, so the
    // end of start.bat itself is waited for, not theirs.
    public static (int Code, string Said) StartFrom(string root)
    {
        var start = new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), "cmd.exe"),
            $"/c \"\"{Path.Combine(root, "start.bat")}\" window\"")
        {
            UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = root,
            RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true,
        };
        var said = new StringBuilder();
        var open = new CountdownEvent(2);
        void Keep(object _, DataReceivedEventArgs e)
        {
            if (e.Data == null) { open.Signal(); return; }
            lock (said) said.AppendLine(e.Data);
        }
        using var process = Process.Start(start)!;
        process.OutputDataReceived += Keep;
        process.ErrorDataReceived += Keep;
        process.BeginOutputReadLine();
        process.BeginErrorReadLine();
        process.StandardInput.Close();                          // a "press any key" goes on by itself
        var ended = process.WaitForExit(TimeSpan.FromMinutes(5));
        if (ended) open.Wait(TimeSpan.FromSeconds(2));
        lock (said) return (ended ? process.ExitCode : 1, said.ToString());
    }

    static void Say(string message)
    {
        if (OperatingSystem.IsWindows()) MessageBox(0, message, Product.Name, 0x10 | 0x40000);        // an error mark, on top
    }

    [StructLayout(LayoutKind.Sequential)]
    struct Message { public nint Window; public uint Id; public nint First, Second; public uint Time; public int X, Y; }

    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int MessageBox(nint owner, string text, string title, uint kind);
    [DllImport("user32.dll")] static extern bool PeekMessage(out Message message, nint window, uint first, uint last, uint remove);
}
