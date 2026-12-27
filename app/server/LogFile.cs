// MyHandyBox
// Developed by Aseem Sharma
//
// The log file, off unless "keepLogFile" is true in the settings file (see AppSettings): then everything the console window shows is
// also kept in app/logs/myhandybox.log, every line with its time, so that a failure can be looked at afterwards (the window may be
// hidden or already closed). The previous log is kept as myhandybox.log.old once
// the file is over 2 MB. Nothing secret is ever written to the console, so nothing secret is in the log; the log belongs to this
// computer and is git-ignored: do not send it to anyone without reading it first.
using System.Text;

static class LogFile
{
    const long MaxBytes = 2 * 1024 * 1024;

    // Console output and errors are written to the log too. A log that cannot be opened is only mentioned: MyHandyBox starts anyway.
    // Returns the log that was opened (the program keeps it until it ends), or null.
    public static IDisposable? Install(string? folder = null)
    {
        folder ??= Paths.LogDir;
        try
        {
            var file = Path.Combine(folder, $"{Product.Slug}.log");
            Directory.CreateDirectory(folder);
            Roll(file, MaxBytes);
            var writer = TextWriter.Synchronized(new StreamWriter(new FileStream(file, FileMode.Append, FileAccess.Write, FileShare.ReadWrite | FileShare.Delete), new UTF8Encoding(false)) { AutoFlush = true });
            Console.SetOut(new LogTee(Console.Out, writer));
            Console.SetError(new LogTee(Console.Error, writer));
            Console.WriteLine($"  Log file: {file}");
            return writer;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            Console.WriteLine($"  [warn] No log file is kept ({ex.Message}).");
            return null;
        }
    }

    // A log over maxBytes becomes "<file>.old" (the one before it is replaced).
    public static void Roll(string file, long maxBytes)
    {
        if (!File.Exists(file) || new FileInfo(file).Length <= maxBytes) return;
        File.Move(file, file + ".old", overwrite: true);
    }
}

// Passes everything to the console writer unchanged and writes it to the log with the time at the start of every line.
sealed class LogTee(TextWriter console, TextWriter log) : TextWriter
{
    bool atLineStart = true;
    readonly object gate = new();

    public override Encoding Encoding => console.Encoding;

    public override void Write(char value)
    {
        lock (gate)
        {
            console.Write(value);
            if (atLineStart && value is not ('\r' or '\n')) { log.Write($"{DateTime.Now:yyyy-MM-dd HH:mm:ss.fff} "); atLineStart = false; }
            log.Write(value);
            if (value == '\n') atLineStart = true;
        }
    }

    public override void Flush() { console.Flush(); log.Flush(); }
}
