// MyHandyBox
// Developed by Aseem Sharma
//
// Windows: "start.bat hidden" runs MyHandyBox without a window. A .bat cannot do that itself, so it asks the (already built)
// app, which starts start.bat again with no window, waits until MyHandyBox is up, and ends. No PowerShell, no VBScript.
// A failure is shown in the window the person started from.
// The Windows call is made directly because the hidden copy must inherit nothing from this one (ProcessStartInfo cannot
// say that): otherwise whoever started us would wait for as long as MyHandyBox runs.

using System.Runtime.InteropServices;
using System.Text;

static class HiddenStart
{
    const string Up = $"{Product.Name} is running at";

    public static int Run()
    {
        if (!OperatingSystem.IsWindows()) { Console.Error.WriteLine("Use ./start-hidden.sh on this system."); return 1; }

        var log = Path.Combine(Path.GetTempPath(), $"{Product.Slug}.log");
        try { File.Delete(log); }                                        // an old log must not look like success
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { log = Path.Combine(Path.GetTempPath(), $"{Product.Slug}-{Environment.ProcessId}.log"); }

        Product.SetEnv("HIDDEN", "1");
        // this process holds the program file "dotnet run" built: the next run must not rebuild it (a fast start copy is not that file)
        if (!FastStart.RunningBuiltCopy) Product.SetEnv("JUST_BUILT", "1");
        var command = new StringBuilder($"cmd.exe /s /c \"\"{Path.Combine(Paths.RootDir, "start.bat")}\" < nul > \"{log}\" 2>&1\"");
        var startup = new StartupInfo { Size = Marshal.SizeOf<StartupInfo>() };
        if (!CreateProcess(null, command, IntPtr.Zero, IntPtr.Zero, false, NoWindow, IntPtr.Zero, Paths.RootDir, ref startup, out var child))
        {
            Console.Error.WriteLine($"{Product.Name} could not start without a window (Windows error {Marshal.GetLastWin32Error()}).");
            return 1;
        }

        try
        {
            var giveUpAt = DateTime.UtcNow.AddMinutes(3);
            while (WaitForSingleObject(child.Process, 300) == StillRunning && DateTime.UtcNow < giveUpAt)
                if (Read(log).Contains(Up)) { Console.WriteLine($"{Product.Name} is running without a window. Log: {log}"); return 0; }
            Console.Error.WriteLine($"{Product.Name} could not start without a window. What it said:");
            Console.Error.WriteLine(Read(log));
            return 1;
        }
        finally { CloseHandle(child.Process); CloseHandle(child.Thread); }
    }

    static string Read(string file)
    {
        try
        {
            using var stream = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            return new StreamReader(stream).ReadToEnd();
        }
        catch (IOException) { return ""; }                  // silent-ok: not written yet; the loop looks again
    }

    const uint NoWindow = 0x08000000, StillRunning = 0x102;

    [StructLayout(LayoutKind.Sequential)]
    struct StartupInfo
    {
        public int Size;
        public IntPtr Reserved, Desktop, Title;
        public int X, Y, XSize, YSize, XCountChars, YCountChars, FillAttribute, Flags;
        public short ShowWindow, Reserved2Size;
        public IntPtr Reserved2, StandardInput, StandardOutput, StandardError;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct ProcessInformation { public IntPtr Process, Thread; public int ProcessId, ThreadId; }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool CreateProcess(string? application, StringBuilder commandLine, IntPtr processAttributes, IntPtr threadAttributes,
        bool inheritHandles, uint flags, IntPtr environment, string directory, ref StartupInfo startup, out ProcessInformation information);

    [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr handle, int milliseconds);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
}
