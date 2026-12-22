// MyHandyBox
// Developed by Aseem Sharma
//
// "Back up my data": the whole data folder as one zip. Files go in as they are on disk, so secrets stay encrypted and the
// master passphrase is still needed to read them. Links to other places are not followed, half-written "*.tmp" files are left
// out, and a file that cannot be read fails the backup: a backup that silently misses something is worse than none.
using System.IO.Compression;

static class Backup
{
    // The zip as a temporary file that disappears when the caller closes it.
    public static FileStream Create()
    {
        var zipFile = new FileStream(Path.Combine(Path.GetTempPath(), $"{Product.Slug}-backup-{Guid.NewGuid():N}.tmp"),
            FileMode.CreateNew, FileAccess.ReadWrite, FileShare.None, 65536, FileOptions.DeleteOnClose | FileOptions.Asynchronous);
        try
        {
            using (var zip = new ZipArchive(zipFile, ZipArchiveMode.Create, leaveOpen: true))
                Add(zip, new DirectoryInfo(Paths.DataDir), "");
            zipFile.Position = 0;
            return zipFile;
        }
        catch
        {
            zipFile.Dispose();
            throw;
        }
    }

    static void Add(ZipArchive zip, DirectoryInfo folder, string inside)
    {
        foreach (var item in folder.EnumerateFileSystemInfos())
        {
            if (item.LinkTarget != null) continue;
            var name = inside + item.Name;
            if (item is DirectoryInfo sub)
            {
                zip.CreateEntry(name + "/");
                Add(zip, sub, name + "/");
            }
            else if (!name.EndsWith(".tmp", StringComparison.OrdinalIgnoreCase))
            {
                try
                {
                    using var from = new FileStream(item.FullName, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
                    using var to = zip.CreateEntry(name).Open();
                    from.CopyTo(to);
                }
                catch (FileNotFoundException) { /* silent-ok: deleted while the backup was being made */ }
                catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
                {
                    throw new ArgumentException($"No backup was made: {name} could not be read ({ex.Message}). Close whatever is using it and try again.");
                }
            }
        }
    }
}
