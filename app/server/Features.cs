// MyHandyBox
// Developed by Aseem Sharma
//
// THE LIST OF FEATURES OF THIS PRODUCT, in the order everything shows them: the top bar, Home's "New" buttons and first steps,
// Search everything, Settings (see Feature.cs). A product that has fewer features lists fewer here and
// does not contain the files of the others (Feature files are named <Name>Feature.cs); no other shared file changes.

static partial class Features
{
    public static readonly IReadOnlyList<Feature> All =
    [
        new NotesFeature(),
        new BookmarksFeature(),
        new TodoFeature(),
    ];
}
