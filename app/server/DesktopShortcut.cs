// MyHandyBox
// Developed by Aseem Sharma
//
// The desktop shortcut (Settings): opens MyHandyBox in a browser window of its own, starting it first when it is not running.
//   Windows  MyHandyBox.lnk       -> start.bat window; may carry Ctrl+Alt+<letter> (a Windows feature of shortcuts)
//   macOS    MyHandyBox.command   -> start.sh
//   Linux    MyHandyBox.desktop   -> start-hidden.sh
// MYHANDYBOX_DESKTOP_DIR replaces the desktop; the tests always set it, so they never touch a real one.

using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using System.Text;

sealed class DesktopShortcut(HostOs os, string folder, string projectDir, Func<ProcessStartInfo, bool>? run = null)
{
    public const string QuietFolder = "quiet-start", QuietName = "ShortcutStart.exe";

    public static DesktopShortcut ForThisComputer()
    {
        var chosen = Product.Env("DESKTOP_DIR");
        var desktop = string.IsNullOrWhiteSpace(chosen) ? Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory) : chosen;
        return new DesktopShortcut(AutoStart.ThisOs, desktop, Paths.RootDir);
    }

    string ShortcutFile => Path.Combine(folder, os switch { HostOs.Windows => $"{Product.Name}.lnk", HostOs.Mac => $"{Product.Name}.command", _ => $"{Product.Name}.desktop" });

    // A Mac gets a small app, so that no Terminal window opens; the script file above is what it gets when that cannot be made.
    string MacApp => Path.Combine(folder, $"{Product.Name}.app");

    public bool Exists => File.Exists(ShortcutFile) || (os == HostOs.Mac && Directory.Exists(MacApp));

    // Windows: the windowless copy when it has been built (see QuietStart), else start.bat in a minimised command window.
    string Quiet => Path.Combine(projectDir, QuietFolder, QuietName);

    (string Target, string Arguments) WindowsStart(string script) => File.Exists(Quiet)
        ? (Quiet, $"--shortcut \"{(projectDir.EndsWith('\\') ? projectDir + "\\" : projectDir)}\"")
        : (Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), "cmd.exe"), $"/c \"\"{script}\" window\"");

    // Windows: is there a shortcut that starts THIS folder (through start.bat or the windowless copy)? One of another copy of
    // the app is not this one's to look after.
    public bool Ours
    {
        get
        {
            if (os != HostOs.Windows || !OperatingSystem.IsWindows()) return false;
            try
            {
                lock (OneAtATime) return Exists && StartsHere(ShellLink.Read(ShortcutFile));
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or COMException or ArgumentException)
            {
                Console.WriteLine($"  [warn] Could not read the desktop shortcut: {ex.Message}");
                return false;
            }
        }
    }

    [System.Runtime.Versioning.SupportedOSPlatform("windows")]
    bool StartsHere((string Target, string Arguments, string Key, string Icon) made) => made.Target.Equals(Quiet, StringComparison.OrdinalIgnoreCase)
        || made.Arguments.Contains($"\"{Path.Combine(projectDir, "start.bat")}\"", StringComparison.OrdinalIgnoreCase);

    // At a start: a shortcut of this folder is pointed at what it should run now. One of another folder is left alone, and
    // nothing here may stop a start.
    public void Repair()
    {
        if (os != HostOs.Windows || !OperatingSystem.IsWindows()) return;
        try
        {
            lock (OneAtATime)
            {
                if (!Exists) return;
                var made = ShellLink.Read(ShortcutFile);
                if (!StartsHere(made)) return;
                var (target, arguments) = WindowsStart(Path.Combine(projectDir, "start.bat"));
                if (made.Target.Equals(target, StringComparison.OrdinalIgnoreCase) && made.Arguments == arguments) return;
                ShellLink.Write(ShortcutFile, target, arguments, projectDir, made.Key, Icon("app.ico"));
            }
        }
        catch (Exception ex) { Console.WriteLine($"  [warn] Could not look after the desktop shortcut: {ex.Message}"); }
    }

    // The page can ask for the shortcut while another request changes it, and Windows refuses to delete a file being read.
    static readonly Lock OneAtATime = new();

    // The letter of Ctrl+Alt+<letter> on the existing shortcut, "" when it has none.
    public string Key
    {
        get
        {
            if (os != HostOs.Windows || !OperatingSystem.IsWindows() || !Exists) return "";
            try { lock (OneAtATime) return Exists ? ShellLink.Read(ShortcutFile).Key : ""; }
            catch (Exception ex) when (ex is IOException or COMException or UnauthorizedAccessException)
            {
                Console.WriteLine($"  [warn] Could not read {ShortcutFile}: {ex.Message}");
                return "";
            }
        }
    }

    public void Create(string key)
    {
        key = key.Trim().ToUpperInvariant();
        if (key != "" && (key.Length != 1 || key[0] is < 'A' or > 'Z')) throw new ArgumentException("The keyboard shortcut is Ctrl+Alt and one letter from A to Z.");
        if (projectDir.Contains('%') || projectDir.Contains('\n'))
            throw new ArgumentException($"A shortcut cannot hold the folder name of {Product.Name} (it has a % or a line break). Move {Product.Name}: {projectDir}");
        try
        {
            Directory.CreateDirectory(folder);
            var script = Path.Combine(projectDir, os switch { HostOs.Windows => "start.bat", HostOs.Mac => "start.sh", _ => "start-hidden.sh" });
            if (os == HostOs.Windows)
            {
                if (!OperatingSystem.IsWindows()) throw new ArgumentException("A Windows shortcut can only be made on Windows.");
                var (target, arguments) = WindowsStart(script);
                lock (OneAtATime) ShellLink.Write(ShortcutFile, target, arguments, projectDir, key, Icon("app.ico"));
                return;
            }
            if (os == HostOs.Mac && MakeMacApp())
            {
                File.Delete(ShortcutFile);                  // the script file an earlier version made
                if (OperatingSystem.IsMacOS()) SetMacIcon(MacApp);
                return;
            }
            var quoted = "'" + script.Replace("'", "'\\''") + "'";
            DataFile.WriteAllText(ShortcutFile, os == HostOs.Mac
                ? $"#!/bin/bash\n# {Product.Name}. Written by {Product.Name} (Settings).\nexport {Product.EnvPrefix}WINDOW=1\nexec /bin/bash {quoted}\n"
                : $"[Desktop Entry]\nType=Application\nName={Product.Name}\nExec=env {Product.EnvPrefix}WINDOW=1 bash \"{script}\"\nIcon={Icon("app.png")}\nTerminal=false\n");
            if (!OperatingSystem.IsWindows()) File.SetUnixFileMode(ShortcutFile, File.GetUnixFileMode(ShortcutFile) | UnixFileMode.UserExecute);
            if (os == HostOs.Mac && OperatingSystem.IsMacOS()) SetMacIcon(ShortcutFile);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or COMException)
        {
            throw new ArgumentException($"Could not create the shortcut ({ShortcutFile}): {ex.Message} Your computer's rules may not allow it.");
        }
    }

    string Icon(string name) => Path.Combine(projectDir, "app", "icons", name);

    // An app made by the system's own tool: it runs start-hidden.sh out of sight and shows its message when that fails.
    // An app is started with a bare PATH, so the one MyHandyBox runs with (which found .NET) is written into it.
    bool MakeMacApp()
    {
        static string Shell(string text) => "'" + text.Replace("'", "'\\''") + "'";
        var path = Environment.GetEnvironmentVariable("PATH") ?? "/usr/bin:/bin";
        var dotnet = Environment.GetEnvironmentVariable("DOTNET_ROOT");
        var command = $"export PATH={Shell(path)}; " + (string.IsNullOrEmpty(dotnet) ? "" : $"export DOTNET_ROOT={Shell(dotnet)}; ")
            + $"export {Product.EnvPrefix}WINDOW=1; /bin/bash {Shell(Path.Combine(projectDir, "start-hidden.sh"))} 1>&2";
        var start = new ProcessStartInfo("osacompile");
        foreach (var argument in new[] { "-o", MacApp, "-e", $"do shell script \"{command.Replace("\\", "\\\\").Replace("\"", "\\\"")}\"" })
            start.ArgumentList.Add(argument);
        try
        {
            if ((run ?? QuietStart.Run)(start) && Directory.Exists(MacApp)) return true;
        }
        catch (Exception ex) when (ex is System.ComponentModel.Win32Exception or InvalidOperationException)
        {
            Console.WriteLine($"  [warn] The shortcut app could not be made: {ex.Message}");
        }
        if (Directory.Exists(MacApp)) Directory.Delete(MacApp, recursive: true);      // half made
        return false;
    }

    // A Mac keeps a file's own icon beside its contents; a tool of the system sets it. Without it the shortcut still works.
    public static ProcessStartInfo MacIconCommand(string icon, string file)
    {
        var start = new ProcessStartInfo("osascript") { UseShellExecute = false, RedirectStandardOutput = true, RedirectStandardError = true };
        foreach (var argument in new[] { "-l", "JavaScript",
            "-e", "function run(argv) { ObjC.import('AppKit'); $.NSWorkspace.sharedWorkspace.setIconForFileOptions($.NSImage.alloc.initWithContentsOfFile(argv[0]), argv[1], 0); }",
            icon, file }) start.ArgumentList.Add(argument);
        return start;
    }

    void SetMacIcon(string file)
    {
        try
        {
            using var running = Process.Start(MacIconCommand(Icon("app.png"), file))!;
            if (!running.WaitForExit(10_000) || running.ExitCode != 0) Console.WriteLine("  [warn] The shortcut was made, but its icon could not be set.");
        }
        catch (Exception ex) when (ex is System.ComponentModel.Win32Exception or InvalidOperationException)
        {
            Console.WriteLine($"  [warn] The shortcut was made, but its icon could not be set: {ex.Message}");
        }
    }

    public void Remove()
    {
        try
        {
            lock (OneAtATime)
            {
                if (File.Exists(ShortcutFile)) File.Delete(ShortcutFile);
                if (os == HostOs.Mac && Directory.Exists(MacApp)) Directory.Delete(MacApp, recursive: true);
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            throw new ArgumentException($"Could not remove the shortcut. Delete {ShortcutFile} yourself. ({ex.Message})");
        }
    }
}

// Windows .lnk files, through the shell's own COM object (no PowerShell or VBScript: company computers often block them).
static class ShellLink
{
    const int Minimised = 7;                       // the console window of start.bat must not get in the way
    const int ControlAlt = 0x06;

    public static void Write(string file, string target, string arguments, string workingFolder, string key, string icon)
    {
        var link = (IShellLinkW)new ShellLinkObject();
        // released at once: until then Windows keeps the file open, and Remove says it is in use
        using var release = new Released(link);
        link.SetPath(target);
        link.SetArguments(arguments);
        link.SetWorkingDirectory(workingFolder);
        link.SetDescription($"{Product.Name} - {Product.Tagline}");
        link.SetShowCmd(Minimised);
        link.SetIconLocation(icon, 0);
        link.SetHotkey(key == "" ? (short)0 : (short)(ControlAlt << 8 | key[0]));
        ((IPersistFile)link).Save(file, true);
    }

    public static (string Target, string Arguments, string Key, string Icon) Read(string file)
    {
        var link = (IShellLinkW)new ShellLinkObject();
        using var release = new Released(link);
        ((IPersistFile)link).Load(file, 0);
        var target = new StringBuilder(1024);
        var arguments = new StringBuilder(2048);
        link.GetPath(target, target.Capacity, IntPtr.Zero, 0);
        link.GetArguments(arguments, arguments.Capacity);
        link.GetHotkey(out var hotkey);
        var icon = new StringBuilder(1024);
        link.GetIconLocation(icon, icon.Capacity, out _);
        return (target.ToString(), arguments.ToString(), hotkey == 0 ? "" : ((char)(hotkey & 0xFF)).ToString(), icon.ToString());
    }

    sealed class Released(object com) : IDisposable
    {
        public void Dispose() { if (OperatingSystem.IsWindows()) Marshal.FinalReleaseComObject(com); }
    }

    [ComImport, Guid("00021401-0000-0000-C000-000000000046")]
    class ShellLinkObject { }

    // The order of the methods is the order in Windows' own interface: none may be left out or moved.
    [ComImport, Guid("000214F9-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IShellLinkW
    {
        void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder file, int size, IntPtr findData, int flags);
        void GetIDList(out IntPtr list);
        void SetIDList(IntPtr list);
        void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder name, int size);
        void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string name);
        void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder folder, int size);
        void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string folder);
        void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder arguments, int size);
        void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string arguments);
        void GetHotkey(out short hotkey);
        void SetHotkey(short hotkey);
        void GetShowCmd(out int show);
        void SetShowCmd(int show);
        void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder path, int size, out int index);
        void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string path, int index);
        void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string path, int reserved);
        void Resolve(IntPtr window, int flags);
        void SetPath([MarshalAs(UnmanagedType.LPWStr)] string file);
    }
}
