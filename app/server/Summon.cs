// MyHandyBox
// Developed by Aseem Sharma
//
// A note from the desktop shortcut to the page it brings up: "you were called". The shortcut runs in a program of its own,
// so the note is a small file beside myhandybox.run. The page that gets the focus asks for it once (POST /api/summoned),
// and Home's search opens there when Settings says so. A note nobody takes soon no longer counts.

static class Summon
{
    static readonly TimeSpan Fresh = TimeSpan.FromSeconds(15);

    static string FileIn(string folder) => Path.Combine(folder, $"{Product.Slug}.summoned");

    public static void Mark(string folder)
    {
        try { File.WriteAllText(FileIn(folder), ""); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            Console.WriteLine($"  [warn] Could not write {FileIn(folder)}: {ex.Message}");      // the window still comes forward
        }
    }

    // True once for a note written a moment ago.
    public static bool Take(string folder, DateTime nowUtc)
    {
        var file = FileIn(folder);
        try
        {
            if (!File.Exists(file)) return false;
            var written = File.GetLastWriteTimeUtc(file);
            File.Delete(file);
            return nowUtc - written < Fresh;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            Console.WriteLine($"  [warn] Could not read {file}: {ex.Message}");
            return false;
        }
    }
}
