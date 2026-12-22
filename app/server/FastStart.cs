// MyHandyBox
// Developed by Aseem Sharma
//
// Fast start: with fast-start.txt beside them, the start scripts build the program once into fast-start/ and run that copy,
// instead of building at every start. Before using it they ask it "--fast-start check": is the source still what you were built
// from? Only the files' names and CONTENTS answer that. Their dates cannot: an unzipped update may carry older ones.
// The UI and the prompts are read from disk at every start, so they play no part in it.
using System.Security.Cryptography;
using System.Text;

static class FastStart
{
    public const string FolderName = "fast-start";
    public const int OutOfDate = 10;                   // the start scripts build again on anything but 0
    const string StampName = "built-from.txt";

    public static string Folder => Path.Combine(Paths.RootDir, FolderName);

    // True when this program is the built copy (and so holds those files open).
    public static bool RunningBuiltCopy => string.Equals(Path.TrimEndingDirectorySeparator(AppContext.BaseDirectory), Folder,
        OperatingSystem.IsLinux() ? StringComparison.Ordinal : StringComparison.OrdinalIgnoreCase);

    // "check": 0 when the build in "folder" was made from the source in "appDir" as it is now. "stamp": records that it was
    // (right after building).
    public static int Run(string step, string appDir, string folder)
    {
        var stamp = Path.Combine(folder, StampName);
        switch (step)
        {
            case "check":
                return File.Exists(stamp) && File.ReadAllText(stamp) == Fingerprint(appDir) ? 0 : OutOfDate;
            case "stamp":
                Directory.CreateDirectory(folder);
                File.WriteAllText(stamp, Fingerprint(appDir));
                return 0;
            default:
                return 2;
        }
    }

    // SHA-256 over the name and content of everything a build is made of.
    static string Fingerprint(string appDir)
    {
        var files = Directory.EnumerateFiles(appDir, "*.cs", SearchOption.AllDirectories)
            .Select(file => Path.GetRelativePath(appDir, file).Replace('\\', '/'))
            .Where(name => !name.Split('/').SkipLast(1).Any(folder => folder is "bin" or "obj"))
            .Concat(new[] { "global.json", "nuget.config" }.Where(name => File.Exists(Path.Combine(appDir, name))))
            .Order(StringComparer.Ordinal);
        using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        foreach (var name in files)
        {
            var content = File.ReadAllBytes(Path.Combine(appDir, name));
            hash.AppendData(Encoding.UTF8.GetBytes($"{name}\n{content.Length}\n"));
            hash.AppendData(content);
        }
        return Convert.ToHexString(hash.GetHashAndReset());
    }
}
