// MyHandyBox
// Developed by Aseem Sharma
//
// The two things every data file needs, in one place:
//   Write  the new content goes to "<file>.tmp" first and is moved over the old file in one step, so a crash or a full disk
//          can never leave a half-written file; the temp file is removed when the move fails.
//   Read   a file that is not valid JSON is an InvalidOperationException that NAMES the file and says what to do (never a
//          raw parser error), and it is never overwritten by the caller: the person may be able to repair it by hand.
using System.Text;
using System.Text.Json;

// A problem with one of the person's data files that they can fix themselves, and whose message says which file and what to do
// (damaged JSON, a folder where a file should be). The server shows this message as it is; any OTHER unexpected exception is
// shown only as a reference, with the detail in the console (see WebServer).
sealed class DataFileProblemException(string message, Exception? inner = null) : InvalidOperationException(message, inner);

static class DataFile
{
    public static void WriteAllText(string path, string text) => WriteAllBytes(path, new UTF8Encoding(false).GetBytes(text));

    public static void WriteAllBytes(string path, byte[] bytes)
    {
        var temp = path + ".tmp";
        try
        {
            File.WriteAllBytes(temp, bytes);
            Replace(temp, path);
        }
        catch
        {
            try { File.Delete(temp); } catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { /* silent-ok: the original problem is the one to report */ }
            throw;
        }
    }

    // Windows refuses to replace a file that anything has open at that moment (another request reading it, a virus scanner),
    // so it is tried again for about a second before the person is told.
    internal static void Replace(string temp, string path)
    {
        for (var attempt = 1; ; attempt++)
        {
            try { File.Move(temp, path, overwrite: true); return; }
            catch (Exception ex) when (attempt < 20 && ex is IOException or UnauthorizedAccessException && !Directory.Exists(path))
            {
                Thread.Sleep(50);
            }
        }
    }

    // Windows refuses to move a folder while anything holds a file in it. Often that lasts only a moment (another request reading
    // it, a virus scanner, a build that is just ending), so it is tried again for a few seconds before the failure is passed on.
    internal static void MoveFolder(string from, string to)
    {
        for (var attempt = 1; ; attempt++)
        {
            try { Directory.Move(from, to); return; }
            catch (Exception ex) when (attempt < 12 && ex is IOException or UnauthorizedAccessException && Directory.Exists(from) && !Directory.Exists(to))
            {
                Thread.Sleep(250);
            }
        }
    }

    // For a folder that has to move because the person asked (delete, undo): when it stays in use, say so and what to do.
    internal static void MoveFolderOrSay(string from, string to, string what)
    {
        try { MoveFolder(from, to); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            throw new ArgumentException($"The {what} could not be moved ({ex.Message.TrimEnd('.')}). Something is using its folder: close any editor, terminal or Explorer window opened on it, then try again.");
        }
    }

    // A folder with everything in it, copied to where there is none (or over what is there).
    public static void CopyFolder(string from, string to)
    {
        Directory.CreateDirectory(to);
        foreach (var file in Directory.GetFiles(from)) File.Copy(file, Path.Combine(to, Path.GetFileName(file)), overwrite: true);
        foreach (var folder in Directory.GetDirectories(from)) CopyFolder(folder, Path.Combine(to, Path.GetFileName(folder)));
    }

    // Best-effort cleanup of a leftover temp folder / file. It never stops the work in progress, but it is never silent either:
    // the console names what could not be removed. Something already gone is fine.
    public static void TryDeleteFolder(string folder)
    {
        try { Directory.Delete(folder, recursive: true); }
        catch (DirectoryNotFoundException) when (!File.Exists(folder)) { /* silent-ok: already gone */ }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            Console.WriteLine($"  [warn] Could not remove the leftover folder {folder}: {ex.Message}");
        }
    }

    public static void TryDeleteFile(string path)
    {
        try { File.Delete(path); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            Console.WriteLine($"  [warn] Could not remove the leftover file {path}: {ex.Message}");
        }
    }

    // The file as T, or null when there is no file. options defaults to Json.Api.
    public static T? ReadJson<T>(string path, JsonSerializerOptions? options = null) where T : class
    {
        if (!File.Exists(path)) return null;
        try { return JsonSerializer.Deserialize<T>(File.ReadAllText(path), options ?? Json.Api); }
        catch (JsonException ex)
        {
            throw new DataFileProblemException($"{path} is not valid JSON ({ex.Message}). Fix it or move it away.", ex);
        }
    }
}
