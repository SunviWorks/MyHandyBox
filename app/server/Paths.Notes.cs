// MyHandyBox
// Developed by Aseem Sharma
//
// Where the Notes feature keeps its things under the data folder (see Paths.cs).

static partial class Paths
{
    public static string NotesDir => Path.Combine(DataDir, "Notes");                 // Quick Notes: one folder per note (see NoteStore)
    public static string DeletedNotesDir => Path.Combine(DeletedDir, "Notes");       // deleted notes wait here (Undo)
}
