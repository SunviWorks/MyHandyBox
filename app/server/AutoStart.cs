// MyHandyBox
// Developed by Aseem Sharma
//
// "Start when I log in to this computer": one small per-user entry that the operating system reads at login. No administrator rights.
//   Windows  a .bat file in the Startup folder          -> start.bat hidden
//   macOS    a LaunchAgent in ~/Library/LaunchAgents    -> start.sh
//   Linux    a .desktop file in ~/.config/autostart     -> start-hidden.sh
// The entry itself is the record of whether it is on (nothing is kept in a settings file). No browser tab opens at login
// (MYHANDYBOX_RESTARTED=1 means "do not open one this time"). MYHANDYBOX_AUTOSTART_DIR replaces the system's folder; the
// tests always set it, so they never touch a real one.

using System.Security;
using System.Text;

enum HostOs { Windows, Mac, Linux }

sealed record AutoStartState(bool On, string? OtherCopy);

sealed class AutoStart(HostOs os, string folder, string projectDir, string searchPath)
{
    const string FolderMark = $"{Product.Name} folder: ";           // the line that says which copy the entry starts

    public static HostOs ThisOs => OperatingSystem.IsWindows() ? HostOs.Windows : OperatingSystem.IsMacOS() ? HostOs.Mac : HostOs.Linux;

    public static AutoStart ForThisComputer()
    {
        var home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        var chosen = Product.Env("AUTOSTART_DIR");
        var folder = !string.IsNullOrWhiteSpace(chosen) ? chosen : ThisOs switch
        {
            HostOs.Windows => Environment.GetFolderPath(Environment.SpecialFolder.Startup),
            HostOs.Mac => Path.Combine(home, "Library", "LaunchAgents"),
            _ => Path.Combine(Environment.GetEnvironmentVariable("XDG_CONFIG_HOME") is { Length: > 0 } config ? config : Path.Combine(home, ".config"), "autostart"),
        };
        return new AutoStart(ThisOs, folder, Paths.RootDir, Environment.GetEnvironmentVariable("PATH") ?? "");
    }

    string EntryFile => Path.Combine(folder, os switch { HostOs.Windows => $"{Product.Name}.bat", HostOs.Mac => $"com.sunviworks.{Product.Slug}.plist", _ => $"{Product.Slug}.desktop" });

    public AutoStartState State()
    {
        var target = Target();
        if (target == null) return new(false, null);
        return SettingsCatalog.SameFolder(target, projectDir) ? new(true, null) : new(false, target);
    }

    public void Enable()
    {
        if (projectDir.Contains('\n') || os == HostOs.Windows && projectDir.Contains('%'))
            throw new ArgumentException($"Could not switch this on: the folder name of {Product.Name} contains a character (% or a line break) that the sign-in entry cannot hold. Move {Product.Name}: {projectDir}");
        try
        {
            Directory.CreateDirectory(folder);
            DataFile.WriteAllText(EntryFile, Content());
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            throw new ArgumentException($"Could not switch on the start at login ({EntryFile}): {ex.Message} Your computer's rules may not allow it.");
        }
    }

    public void Disable()
    {
        try { if (File.Exists(EntryFile)) File.Delete(EntryFile); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            throw new ArgumentException($"Could not switch off the start at login. Delete {EntryFile} yourself. ({ex.Message})");
        }
    }

    // After the MyHandyBox folder has been moved or renamed the entry points nowhere: point it here again.
    public void Repair()
    {
        var target = Target();
        if (target == null || File.Exists(Path.Combine(target, "app", "Program.cs"))) return;
        try { Enable(); }
        catch (ArgumentException ex) { Console.WriteLine($"  [warn] {ex.Message}"); }
    }

    // The MyHandyBox folder the existing entry starts, or null when there is no entry (or it cannot be read).
    string? Target()
    {
        try
        {
            if (!File.Exists(EntryFile)) return null;
            foreach (var line in File.ReadAllLines(EntryFile))
            {
                var at = line.IndexOf(FolderMark, StringComparison.Ordinal);
                if (at >= 0) return Unmark(line[(at + FolderMark.Length)..]);
            }
            return null;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            Console.WriteLine($"  [warn] Could not read {EntryFile}: {ex.Message}");
            return null;
        }
    }

    // The folder is written into a comment as Base64, so no character in it can upset a comment of any of the three formats.
    string Mark() => FolderMark + Convert.ToBase64String(Encoding.UTF8.GetBytes(projectDir));

    static string? Unmark(string text)
    {
        try { return Encoding.UTF8.GetString(Convert.FromBase64String(text.Split(' ')[0].Trim())); }
        catch (FormatException) { return null; }              // silent-ok: an entry edited by hand counts as not ours
    }

    string Script(string name) => Path.Combine(projectDir, name);

    string Content() => os switch
    {
        HostOs.Windows => string.Join("\r\n",
            "@echo off",
            $"rem {Product.Name} starts when you log in. Written by {Product.Name} (Settings); delete this file to switch it off.",
            "rem " + Mark(),
            "chcp 65001 >nul",
            $"set \"{Product.EnvPrefix}RESTARTED=1\"",
            $"start \"{Product.Name}\" /min cmd /c \"\"{Script("start.bat")}\" hidden\"",
            ""),
        HostOs.Mac => $"""
            <?xml version="1.0" encoding="UTF-8"?>
            <!-- {Mark()} -->
            <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
            <plist version="1.0">
            <dict>
              <key>Label</key><string>com.sunviworks.{Product.Slug}</string>
              <key>ProgramArguments</key>
              <array><string>/bin/bash</string><string>{SecurityElement.Escape(Script("start.sh"))}</string></array>
              <key>RunAtLoad</key><true/>
              <key>EnvironmentVariables</key>
              <dict>
                <key>PATH</key><string>{SecurityElement.Escape(searchPath)}</string>
                <key>{Product.EnvPrefix}RESTARTED</key><string>1</string>
                <key>{Product.EnvPrefix}HIDDEN</key><string>1</string>
              </dict>
              <key>StandardOutPath</key><string>/tmp/{Product.Slug}.log</string>
              <key>StandardErrorPath</key><string>/tmp/{Product.Slug}.log</string>
            </dict>
            </plist>

            """.Replace("\r\n", "\n"),
        _ => string.Join("\n",
            "[Desktop Entry]",
            "Type=Application",
            $"Name={Product.Name}",
            "# " + Mark(),
            $"Exec=env {Product.EnvPrefix}RESTARTED=1 {Quote("PATH=" + searchPath)} bash {Quote(Script("start-hidden.sh"))}",
            "Terminal=false",
            ""),
    };

    // One argument of a .desktop Exec line: quoted, with the characters the specification reserves escaped twice
    // (once for the quoting, once for the file's own string rules), and % doubled.
    static string Quote(string argument)
    {
        var quoted = new StringBuilder("\"");
        foreach (var c in argument)
        {
            if (c is '"' or '`' or '$') quoted.Append(@"\\").Append(c);
            else if (c == '\\') quoted.Append(@"\\\\");
            else if (c == '%') quoted.Append("%%");
            else quoted.Append(c);
        }
        return quoted.Append('"').ToString();
    }
}
