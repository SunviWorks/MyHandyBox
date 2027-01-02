// MyHandyBox
// Developed by Aseem Sharma
//
// Windows: the desktop shortcut's own copy of MyHandyBox, built without a console window, so that pressing the shortcut
// flashes no command window. It is this same program (Program.cs, "--shortcut"), built on this computer into quiet-start\
// only for people who have the shortcut. When it cannot be built or may not run here, the shortcut stays as it was.

using System.ComponentModel;
using System.Diagnostics;

static class QuietStart
{
    public const string CannotRun = "cannot-run.txt";

    public static string Folder => Path.Combine(Paths.RootDir, DesktopShortcut.QuietFolder);

    static readonly Lock OneBuild = new();

    // Brings the shortcut up to date (at a start, and after it was made): the copy is built beside what is running, so
    // neither waits for it.
    public static void LookAfter(DesktopShortcut shortcut)
    {
        shortcut.Repair();
        if (!shortcut.Ours) return;                    // Windows only, and only for a shortcut that starts this folder
        _ = Task.Run(() =>
        {
            lock (OneBuild)
            {
                Build(Paths.AppDir, Folder, Run);
                shortcut.Repair();                    // to the copy when there is a good one, else back to start.bat
            }
        });
    }

    // True when there is a current copy that runs on this computer. Built only when it is missing or the source changed.
    public static bool Build(string appDir, string folder, Func<ProcessStartInfo, bool> run)
    {
        if (!File.Exists(Path.Combine(appDir, "Program.cs")) || File.Exists(Path.Combine(folder, CannotRun))) return false;
        var program = Path.Combine(folder, DesktopShortcut.QuietName);
        try
        {
            if (File.Exists(program) && FastStart.Run("check", appDir, folder) == 0) return true;

            var build = new ProcessStartInfo("dotnet") { WorkingDirectory = appDir };
            foreach (var argument in new[] { "build", "Program.cs", "--no-incremental", "-o", folder, "-p:OutputType=WinExe",
                "-p:AssemblyName=" + Path.GetFileNameWithoutExtension(DesktopShortcut.QuietName),
                // its working files are its own: sharing them with "dotnet run" could spoil a Restart that comes while it builds
                "-p:ArtifactsPath=" + Path.Combine(folder, "work"), "-v:q", "-nologo" }) build.ArgumentList.Add(argument);
            if (run(build))
            {
                if (run(Trial(program)))
                {
                    FastStart.Run("stamp", appDir, folder);
                    return true;
                }
                File.WriteAllText(Path.Combine(folder, CannotRun), "The built program could not run on this computer. Delete this folder to try again.");
            }
            else Console.WriteLine($"  [warn] The desktop shortcut's own program could not be built; the shortcut keeps using start.bat.");
            File.Delete(program);                     // half built, or never going to run: nothing must point at it
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or Win32Exception or InvalidOperationException)
        {
            Console.WriteLine($"  [warn] The desktop shortcut's own program could not be built: {ex.Message}");
        }
        return false;
    }

    // Does it run the way a shortcut will run it: with what the person's own account sets, not what the start script added?
    static ProcessStartInfo Trial(string program)
    {
        var trial = new ProcessStartInfo(program);
        trial.ArgumentList.Add("--shortcut-check");
        var own = Environment.GetEnvironmentVariable("DOTNET_ROOT", EnvironmentVariableTarget.User)
            ?? Environment.GetEnvironmentVariable("DOTNET_ROOT", EnvironmentVariableTarget.Machine);
        if (own == null) trial.EnvironmentVariables.Remove("DOTNET_ROOT");
        else trial.EnvironmentVariables["DOTNET_ROOT"] = own;
        return trial;
    }

    // Runs one of the system's tools out of sight; true when it ended well.
    public static bool Run(ProcessStartInfo start) => Run(start, TimeSpan.FromMinutes(3));

    public static bool Run(ProcessStartInfo start, TimeSpan patience)
    {
        start.UseShellExecute = false;
        start.CreateNoWindow = true;
        start.RedirectStandardOutput = start.RedirectStandardError = true;
        using var process = Process.Start(start)!;
        process.OutputDataReceived += (_, _) => { };         // read, so that it never waits for a reader
        process.ErrorDataReceived += (_, _) => { };
        process.BeginOutputReadLine();
        process.BeginErrorReadLine();
        if (process.WaitForExit(patience)) return process.ExitCode == 0;
        process.Kill(entireProcessTree: true);
        return false;
    }
}
