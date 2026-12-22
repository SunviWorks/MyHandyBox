// MyHandyBox
// Developed by Aseem Sharma
//
// Sharing bookmarks together with their passwords: one file, encrypted as a whole with a sharing passphrase (see ShareFile).
// Import saves every secret under the receiver's own master passphrase. Bookmarks without passwords are exported by the page
// itself as readable JSON (bookmarks-pure.js).

static class BookmarkShare
{
    const string Format = "sunviworks-bookmarks";        // the same in every SunviWorks product, so a file made by one opens in another

    record Payload(List<Bookmark> Bookmarks);

    public static string Export(BookmarkStore store, IReadOnlyCollection<string> ids, string passphrase)
    {
        ShareFile.CheckPassphrase(passphrase);
        var chosen = store.Open(ids);
        if (chosen.Count == 0) throw new ArgumentException("Choose at least one bookmark.");
        // only what a bookmark IS: the id, the pin and who made or changed it and when belong to this copy of the app
        var portable = chosen.Select(b => new Bookmark { Name = b.Name, Description = b.Description, Tags = b.Tags, Values = b.Values }).ToList();
        return ShareFile.Seal(Format, new Payload(portable), passphrase);
    }

    public static (int Added, int Skipped, int Secrets, int Empty) Import(BookmarkStore store, string fileText, string passphrase, bool dryRun) =>
        store.Import(ShareFile.Open<Payload>(Format, "bookmarks", fileText, passphrase).Bookmarks ?? new(), dryRun);
}
