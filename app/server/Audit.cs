// MyHandyBox
// Developed by Aseem Sharma
//
// Who created and who last changed something, and when: four fields on every item (bookmark, note ...). They are sent to the pages with the item, for sorting, filtering and searching. Only the
// server writes them (what a browser sends is ignored). This file holds the stamps of typed records (bookmarks and the like);
// a feature that keeps its items in other shapes has the stamping for them in its own files.
//   createdBy / createdAt   set once, when the item is made (imported, cloned, saved for the first time)
//   updatedBy / updatedAt   set when the user changes it (also when it is made)
// "By" is the name chosen on the Welcome page (myhandybox.settings.json). Time is UTC, like 2026-11-28T09:30:00Z.
// Not stamped, because the user did not edit the item: pinning, delete / restore, moving an item,
// or anything else that only organises what is there.
// Items made before this existed have no created* fields (nobody knows who made them); updated* appears on their next edit.

interface IAudited
{
    string? CreatedBy { get; set; }
    string? CreatedAt { get; set; }
    string? UpdatedBy { get; set; }
    string? UpdatedAt { get; set; }
}

static partial class Audit
{
    static readonly string[] Keys = ["createdBy", "createdAt", "updatedBy", "updatedAt"];

    static string User => AppSettings.UserName ?? "unknown";
    static string Now => DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ss'Z'");

    // ---- typed records (ConfigItem, Bookmark)
    public static void StampNew(IAudited item)
    {
        item.CreatedBy = item.UpdatedBy = User;
        item.CreatedAt = item.UpdatedAt = Now;
    }

    public static void StampEdit(IAudited item)
    {
        item.UpdatedBy = User;
        item.UpdatedAt = Now;
    }
}
