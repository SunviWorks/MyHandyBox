// MyHandyBox
// Developed by Aseem Sharma
//
// What a start must survive: a data folder on a drive that is not connected yet, an app folder that cannot be written, and a
// program holding the port that may or may not be answering. A start by hand must always get as far as it possibly can.

static class Startup
{
    // True once the folder is there; one that can be made is made at once (a folder just chosen in Settings). While it cannot
    // be made (a network or USB drive that is not connected yet, as happens right after sign-in) it is tried again.
    public static bool WaitForFolder(string folder, TimeSpan patience, TimeSpan pause)
    {
        var giveUpAt = DateTime.UtcNow + patience;
        var said = false;
        while (true)
        {
            try { Directory.CreateDirectory(folder); return true; }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                if (DateTime.UtcNow >= giveUpAt) return false;                 // the start goes on, and says what is wrong
                if (!said) Console.WriteLine($"  Waiting for the data folder {folder} ({ex.Message})");
                said = true;
            }
            Thread.Sleep(pause);                                              // wait-ok: the drive is being connected
        }
    }

    // Whether anything answers web requests on that port of this computer (no other address can be asked). A copy that holds the port but is stuck does not.
    public static bool Answers(int port, TimeSpan patience)
    {
        try
        {
            using var client = new HttpClient(new SocketsHttpHandler { UseProxy = false }) { Timeout = patience };
            using var reply = client.Send(new HttpRequestMessage(HttpMethod.Get, $"http://127.0.0.1:{port}/"), HttpCompletionOption.ResponseHeadersRead);
            return true;
        }
        catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException) { return false; }   // silent-ok: no answer is the answer
    }

    // The two files by which the stop and start scripts find this process. A folder that refuses them must not stop MyHandyBox.
    public static void WriteMarks(string pidFile, string runFile, string url)
    {
        try
        {
            File.WriteAllText(pidFile, Environment.ProcessId.ToString());
            File.WriteAllLines(runFile, [url, Environment.ProcessPath ?? "", Paths.RootDir]);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            Console.WriteLine($"  [warn] The start and stop scripts will not see this copy ({ex.Message}). Use the Quit button in the page to stop it.");
        }
    }

    public static void Remove(params string[] files)
    {
        foreach (var file in files)
        {
            try { File.Delete(file); }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Console.WriteLine($"  [warn] Could not remove {file} after the stop: {ex.Message}"); }
        }
    }
}
