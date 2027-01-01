// MyHandyBox
// Developed by Aseem Sharma
//
// "Start when I log in to this computer": one small per-user entry that the operating system reads at login. No administrator rights.
//   Windows  a .bat file in the Startup folder          -> start.bat signin
//            and a scheduled task (SignInTask.cs)      -> start.bat signin   (Windows can hold the Startup folder back for long;
//                                                                             start.bat lets one of the two go ahead at a time)
//   macOS    a LaunchAgent in ~/Library/LaunchAgents    -> start.sh
//   Linux    a .desktop file in ~/.config/autostart     -> start-hidden.sh
// The entries themselves are the record of whether it is on (nothing is kept in a settings file). No browser tab opens at login
// (MYHANDYBOX_RESTARTED=1 means "do not open one this time"). MYHANDYBOX_AUTOSTART_DIR replaces the system's folder; the
// tests always set it, so they never touch a real one.

using System.Security;
using System.Text;
using System.Xml;
using System.Xml.Linq;

enum HostOs { Windows, Mac, Linux }

sealed record AutoStartState(bool On, string? OtherCopy);

sealed class AutoStart(HostOs os, string folder, string projectDir, string searchPath, ISignInTask? task = null, string user = "")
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
        // a folder chosen for the entries is a test copy: it never gets a real task
        var task = ThisOs == HostOs.Windows && string.IsNullOrWhiteSpace(chosen) ? new WindowsSignInTask($"{Product.Name} sign-in - {Environment.UserName}") : null;
        return new AutoStart(ThisOs, folder, Paths.RootDir, Environment.GetEnvironmentVariable("PATH") ?? "", task, $"{Environment.UserDomainName}\\{Environment.UserName}");
    }

    string EntryFile => Path.Combine(folder, os switch { HostOs.Windows => $"{Product.Name}.bat", HostOs.Mac => $"com.sunviworks.{Product.Slug}.plist", _ => $"{Product.Slug}.desktop" });

    ISignInTask? Task => os == HostOs.Windows ? task : null;

    public AutoStartState State()
    {
        var target = Owner(Target(), TaskEntry());
        if (target == null) return new(false, null);
        return Here(target) ? new(true, null) : new(false, target);
    }

    // The copy the sign-in starts: the file says; without one, a task that has not been disabled in Task Scheduler.
    static string? Owner(string? file, (string Folder, bool Enabled)? entry) => file ?? (entry is { Enabled: true } on ? on.Folder : null);

    bool Here(string folder) => SettingsCatalog.SameFolder(folder, projectDir);

    // Two entries on Windows, so that one of them is enough: it is refused only when neither can be made.
    public void Enable()
    {
        if (projectDir.Contains('\n') || os == HostOs.Windows && projectDir.Contains('%'))
            throw new ArgumentException($"Could not switch this on: the folder name of {Product.Name} contains a character (% or a line break) that the sign-in entry cannot hold. Move {Product.Name}: {projectDir}");
        var fileProblem = Attempt(WriteFile);
        var taskProblem = Task == null ? null : Attempt(WriteTask);
        if (fileProblem != null && (Task == null || taskProblem != null)) throw new ArgumentException(fileProblem);
        Warn(fileProblem);
        Warn(taskProblem);
    }

    void WriteFile()
    {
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

    void WriteTask()
    {
        try { Task!.Write(TaskXml()); }
        catch (ArgumentException ex) { throw new ArgumentException($"Could not switch on the start at login (scheduled task “{Task!.Name}”): {ex.Message}"); }
    }

    static string? Attempt(Action action)
    {
        try { action(); return null; }
        catch (Exception ex) { return ex.Message; }                 // whatever it is: the other entry, and MyHandyBox, carry on
    }

    static void Warn(string? problem)
    {
        if (problem != null) Console.WriteLine($"  [warn] {problem}");
    }

    public void Disable()
    {
        var problems = new List<string>();
        try { if (File.Exists(EntryFile)) File.Delete(EntryFile); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { problems.Add($"Delete {EntryFile} yourself. ({ex.Message})"); }
        if (Task != null && Attempt(Task.Delete) is { } refused) problems.Add($"Delete the task “{Task.Name}” in Task Scheduler yourself. ({refused})");
        if (problems.Count > 0) throw new ArgumentException($"Could not switch off the start at login. {string.Join(" ", problems)}");
    }

    // At each start: after the folder was moved or renamed the entries point nowhere, so they are pointed here again. On Windows
    // an entry from an earlier version (or a missing one of the two) is also brought up to date. Never when it is switched off,
    // and never when it starts another copy that is still there.
    // Nothing here may stop MyHandyBox from starting: a start by hand must work when the sign-in entries cannot be looked after.
    public void Repair()
    {
        try { Mend(); }
        catch (Exception ex) { Console.WriteLine($"  [warn] Could not look after the start at login: {ex.Message}"); }
    }

    void Mend()
    {
        var file = Target();
        var entry = TaskEntry();
        var owner = Owner(file, entry);
        if (owner == null) return;
        var here = Here(owner);
        if (!here && File.Exists(Path.Combine(owner, "app", "Program.cs"))) return;
        if (Task == null)
        {
            if (!here) Warn(Attempt(Enable));
            return;
        }
        if (file == null || ReadFile() != Content()) Warn(Attempt(WriteFile));
        if (entry == null || !Here(entry.Value.Folder)) Warn(Attempt(WriteTask));
    }

    string? ReadFile()
    {
        try { return File.ReadAllText(EntryFile); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { return null; }   // silent-ok: Target() has said so; writing is tried next
    }

    // The folder the task starts and whether it is enabled, or null when there is no task of ours.
    (string Folder, bool Enabled)? TaskEntry()
    {
        string? xml;
        try { xml = Task?.Read(); }
        catch (Exception ex)
        {
            Console.WriteLine($"  [warn] Could not ask Task Scheduler for the start at login: {ex.Message}");
            return null;
        }
        if (xml == null) return null;
        try
        {
            var root = XDocument.Parse(xml).Root!;
            var ns = root.Name.Namespace;
            var description = root.Element(ns + "RegistrationInfo")?.Element(ns + "Description")?.Value ?? "";
            var at = description.IndexOf(FolderMark, StringComparison.Ordinal);
            var target = at < 0 ? null : Unmark(description[(at + FolderMark.Length)..]);
            return target == null ? null : (target, root.Element(ns + "Settings")?.Element(ns + "Enabled")?.Value != "false");
        }
        catch (XmlException ex)
        {
            Console.WriteLine($"  [warn] Could not understand the scheduled task “{Task!.Name}”: {ex.Message}");
            return null;
        }
    }

    // What both Windows entries run. No path is inside the inner quotes, so no character of the folder's name can break them.
    string StartLine() => $"start \"{Product.Name}\" /min /d \"{projectDir}\" cmd /c \".\\start.bat signin\"";

    // Runs at this person's log on, without raised rights. The defaults of Task Scheduler would hold it back on battery
    // and end it after three days.
    string TaskXml()
    {
        XNamespace ns = "http://schemas.microsoft.com/windows/2004/02/mit/task";
        XElement E(string name, params object[] content) => new(ns + name, content);
        return E("Task", new XAttribute("version", "1.2"),
            E("RegistrationInfo", E("Description", $"Starts {Product.Name} when you log in; switch it off in {Product.Name}'s Settings. {Mark()}")),
            E("Triggers", E("LogonTrigger", E("Enabled", "true"), E("UserId", user))),
            E("Principals", E("Principal", new XAttribute("id", "Author"), E("UserId", user), E("LogonType", "InteractiveToken"), E("RunLevel", "LeastPrivilege"))),
            E("Settings", E("MultipleInstancesPolicy", "IgnoreNew"), E("DisallowStartIfOnBatteries", "false"), E("StopIfGoingOnBatteries", "false"),
                E("ExecutionTimeLimit", "PT0S"), E("Priority", "5"), E("Enabled", "true")),
            E("Actions", new XAttribute("Context", "Author"), E("Exec", E("Command", "cmd.exe"), E("Arguments", $"/d /c {StartLine()}")))).ToString();
    }

    // The MyHandyBox folder the existing file starts, or null when there is no file (or it cannot be read).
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
            $"rem {Product.Name} starts when you log in. Written by {Product.Name}: switch it off in Settings (a scheduled task starts it too).",
            "rem " + Mark(),
            "chcp 65001 >nul",
            StartLine(),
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
              <key>StandardOutPath</key><string>/tmp/{Product.Slug}-{SecurityElement.Escape(Environment.UserName)}.log</string>
              <key>StandardErrorPath</key><string>/tmp/{Product.Slug}-{SecurityElement.Escape(Environment.UserName)}.log</string>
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
