// MyHandyBox
// Developed by Aseem Sharma
//
// The stores that work on the data folder, created together once the folder is known: at start when it is already
// chosen, or right after the first-run Welcome page saved it (so no restart is needed).
// The vault and the tags are the product's own; every other store belongs to a feature (Feature.cs) that creates it here and gives
// the code that uses it a typed way to get it (for example services.Bookmarks, defined next to the Bookmarks feature).

sealed class AppServices
{
    readonly Dictionary<Type, object> stores = [];

    public Vault Vault { get; }
    public TagStore Tags { get; }

    // Throws when the data folder cannot be created or used; the caller says so in its own words.
    public AppServices()
    {
        Directory.CreateDirectory(Paths.DataDir);
        Vault = new Vault();
        Tags = new TagStore();
        foreach (var feature in Features.All) feature.Create(this);
        DataMetadata.EnsureFile();                           // creates metadata.json (result limits) when it is missing
        AppSettings.EnsureDefaults();                        // and every setting of this computer is written out too
    }

    public void Add<T>(T store) where T : notnull => stores[typeof(T)] = store;

    // The store of a feature. A product that does not have the feature has no such store: the question is a mistake in the code.
    public T Get<T>() => stores.TryGetValue(typeof(T), out var store) ? (T)store
        : throw new InvalidOperationException($"This product has no {typeof(T).Name}: the feature that creates it is not in Features.cs.");
}
