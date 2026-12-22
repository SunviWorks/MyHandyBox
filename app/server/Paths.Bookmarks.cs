// MyHandyBox
// Developed by Aseem Sharma
//
// Where the Bookmarks feature keeps its things under the data folder (see Paths.cs).

static partial class Paths
{
    public static string BookmarksFile => Path.Combine(DataDir, "bookmarks.json");   // bookmarks (secret fields encrypted, the rest readable)
    public static string DeletedBookmarksFile => Path.Combine(DeletedDir, "bookmarks.json");   // deleted bookmarks wait here (Undo)
}
