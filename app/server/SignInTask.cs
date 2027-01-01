// MyHandyBox
// Developed by Aseem Sharma
//
// Windows: the second sign-in entry, a scheduled task of this person (no administrator rights). The Startup folder can be
// held back by Windows for a long time after signing in; a task is not in that queue. It goes through schtasks.exe.

using System.ComponentModel;
using System.Diagnostics;
using System.Text;

interface ISignInTask
{
    string Name { get; }
    string? Read();                 // the task as XML, or null when there is none (or it cannot be asked for)
    void Write(string xml);         // creates or replaces it
    void Delete();                  // does nothing when there is none
}

sealed class WindowsSignInTask(string name, Func<IReadOnlyList<string>, (int Code, string Output)>? schtasks = null) : ISignInTask
{
    readonly Func<IReadOnlyList<string>, (int Code, string Output)> run = schtasks ?? Run;

    public string Name => name;

    public string? Read()
    {
        var (code, output) = run(["/Query", "/TN", name, "/XML"]);
        return code == 0 ? output : null;
    }

    public void Write(string xml)
    {
        var file = Path.Combine(Path.GetTempPath(), $"{Product.Slug}-task-{Guid.NewGuid():N}.xml");
        try
        {
            File.WriteAllText(file, xml, Encoding.Unicode);
            Ask(["/Create", "/TN", name, "/XML", file, "/F"]);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { throw new ArgumentException(ex.Message); }
        finally { DataFile.TryDeleteFile(file); }
    }

    public void Delete()
    {
        if (Read() != null) Ask(["/Delete", "/TN", name, "/F"]);
    }

    void Ask(IReadOnlyList<string> arguments)
    {
        var (code, output) = run(arguments);
        if (code != 0) throw new ArgumentException(output.Trim());
    }

    // The full path, so that no program of the same name elsewhere is run instead.
    static (int Code, string Output) Run(IReadOnlyList<string> arguments)
    {
        var start = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "schtasks.exe"))
        {
            UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true,
        };
        foreach (var argument in arguments) start.ArgumentList.Add(argument);
        try
        {
            using var process = Process.Start(start)!;
            var output = process.StandardOutput.ReadToEndAsync();
            var error = process.StandardError.ReadToEndAsync();
            if (!process.WaitForExit(TimeSpan.FromSeconds(20)))
            {
                process.Kill();
                return (-1, "Task Scheduler did not answer.");
            }
            return (process.ExitCode, process.ExitCode == 0 ? output.Result : error.Result);
        }
        catch (Exception ex) when (ex is Win32Exception or InvalidOperationException) { return (-1, ex.Message); }
    }
}
