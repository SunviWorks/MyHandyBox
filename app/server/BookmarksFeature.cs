// MyHandyBox
// Developed by Aseem Sharma
//
// The Bookmarks feature (see Feature.cs): its store, page, routes, recycle-bin entry and tags.

using System.Net;

sealed class BookmarksFeature : Feature
{
    public override string Id => "bookmarks";
    public override string? Page => "/bookmarks.html";
    public override string NavLabel => "Bookmarks";
    public override IReadOnlyList<string> Scripts => ["bookmarks-pure.js", "feature-bookmarks.js"];     // the helpers the feature (and the pages) use come first

    public override void Create(AppServices services)
    {
        var bookmarks = new BookmarkStore(services.Vault);
        bookmarks.EnsureFile();                              // creates bookmarks.json on first start
        services.Add(bookmarks);
    }

    public override Task<bool> RouteAsync(WebServer server, HttpListenerRequest request, HttpListenerResponse response, string route) =>
        server.RouteBookmarksAsync(request, response, route);

    public override IEnumerable<DeletedSource> DeletedSources(AppServices services) =>
        [new("bookmarks", "Bookmarks", services.Bookmarks.DeletedNames, services.Bookmarks.EmptyDeleted)];

    public override IReadOnlyList<string> SecretFiles => [Path.GetFileName(Paths.BookmarksFile)];

    public override T Exclusive<T>(AppServices services, Func<T> action) => services.Bookmarks.Exclusive(action);

    public override IEnumerable<string> UsedTags(AppServices services) => services.Bookmarks.List().SelectMany(b => b.Tags);
}

static class BookmarksServices
{
    extension(AppServices services)
    {
        public BookmarkStore Bookmarks => services.Get<BookmarkStore>();
    }
}
