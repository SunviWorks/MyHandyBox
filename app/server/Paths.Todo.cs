// MyHandyBox
// Developed by Aseem Sharma
//
// Where the To-Do feature keeps its things under the data folder (see Paths.cs).

static partial class Paths
{
    public static string TodoFile => Path.Combine(DataDir, "todo.json");                      // to-do items and their reminders
    public static string DeletedTodoFile => Path.Combine(DeletedDir, "todo.json");            // deleted ones wait here (Undo)
}
