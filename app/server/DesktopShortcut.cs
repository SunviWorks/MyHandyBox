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

sealed class DesktopShortcut(HostOs os, string folder, string projectDir)
{
    public static DesktopShortcut ForThisComputer()
    {
        var chosen = Product.Env("DESKTOP_DIR");
        var desktop = string.IsNullOrWhiteSpace(chosen) ? Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory) : chosen;
        return new DesktopShortcut(AutoStart.ThisOs, desktop, Paths.RootDir);
    }

    string ShortcutFile => Path.Combine(folder, os switch { HostOs.Windows => $"{Product.Name}.lnk", HostOs.Mac => $"{Product.Name}.command", _ => $"{Product.Name}.desktop" });

    public bool Exists => File.Exists(ShortcutFile);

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
                lock (OneAtATime) ShellLink.Write(ShortcutFile, Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), "cmd.exe"), $"/c \"\"{script}\" window\"", projectDir, key, Icon("app.ico"));
                return;
            }
            var quoted = "'" + script.Replace("'", "'\\''") + "'";
            DataFile.WriteAllText(ShortcutFile, os == HostOs.Mac
                ? $"#!/bin/bash\n# {Product.Name}. Written by {Product.Name} (Settings).\nexport {Product.EnvPrefix}WINDOW=1\nexec /bin/bash {quoted}\n"
                : $"[Desktop Entry]\nType=Application\nName={Product.Name}\nExec=env {Product.EnvPrefix}WINDOW=1 bash \"{script}\"\nIcon={Icon("app.png")}\nTerminal=false\n");
            if (!OperatingSystem.IsWindows()) File.SetUnixFileMode(ShortcutFile, File.GetUnixFileMode(ShortcutFile) | UnixFileMode.UserExecute);
            if (os == HostOs.Mac && OperatingSystem.IsMacOS()) SetMacIcon();
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or COMException)
        {
            throw new ArgumentException($"Could not create the shortcut ({ShortcutFile}): {ex.Message} Your computer's rules may not allow it.");
        }
    }

    string Icon(string name) => Path.Combine(projectDir, "app", "icons", name);

    // A Mac keeps a file's own icon beside its contents; a tool of the system sets it. Without it the shortcut still works.
    public static ProcessStartInfo MacIconCommand(string icon, string file)
    {
        var start = new ProcessStartInfo("osascript") { UseShellExecute = false, RedirectStandardOutput = true, RedirectStandardError = true };
        foreach (var argument in new[] { "-l", "JavaScript",
            "-e", "function run(argv) { ObjC.import('AppKit'); $.NSWorkspace.sharedWorkspace.setIconForFileOptions($.NSImage.alloc.initWithContentsOfFile(argv[0]), argv[1], 0); }",
            icon, file }) start.ArgumentList.Add(argument);
        return start;
    }

    void SetMacIcon()
    {
        try
        {
            using var running = Process.Start(MacIconCommand(Icon("app.png"), ShortcutFile))!;
            if (!running.WaitForExit(10_000) || running.ExitCode != 0) Console.WriteLine("  [warn] The shortcut was made, but its icon could not be set.");
        }
        catch (Exception ex) when (ex is System.ComponentModel.Win32Exception or InvalidOperationException)
        {
            Console.WriteLine($"  [warn] The shortcut was made, but its icon could not be set: {ex.Message}");
        }
    }

    public void Remove()
    {
        try { lock (OneAtATime) { if (Exists) File.Delete(ShortcutFile); } }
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
