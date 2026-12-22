// MyHandyBox
// Developed by Aseem Sharma
//
// Who this program is: its name, the file names and environment variables that derive from it, its version, port and contacts.
// Every product built from this source differs in THIS file and in the launchers (which keep the
// same names as literals, because a launcher cannot read C#: a test checks that they agree), plus the features it ships.
// Nothing else says the product's name: the server's messages use Product.Name, the pages get it from <meta> tags the server fills in
// (__PRODUCT_NAME__ / __PRODUCT_SLUG__ / __PRODUCT_INITIAL__ in the HTML, the same way __TOKEN__ is) and from GET /api/info.

static class Product
{
    public const string Name = "MyHandyBox";                  // shown to people: titles, messages, About
    public const string Slug = "myhandybox";                  // file names (myhandybox.settings.json, myhandybox.log...), browser storage keys, autostart ids
    public const string Initial = "H";                       // the letter in the logo mark of the top bar
    public const string Tagline = "Your everyday handy tools";
    public const string Publisher = "SunviWorks";
    public const string Developer = "Aseem Sharma";
    public const string Version = "1.0.0";                     // a product release sets its number (for example 1.0.0)
    public const int DefaultPort = 8775;                     // the start and stop scripts know it too
    public const string SupportEmail = "myhandybox.support@gmail.com";
    public const string LinkedIn = "https://www.linkedin.com/in/aseem-sharma-96a91b23/";

    // Environment variables: the slug in capitals and an underscore, then the name (MYHANDYBOX_DATA, MYHANDYBOX_NO_BROWSER...).
    public const string EnvPrefix = "MYHANDYBOX_";
    public static string? Env(string name) => Environment.GetEnvironmentVariable(EnvPrefix + name);
    public static void SetEnv(string name, string? value) => Environment.SetEnvironmentVariable(EnvPrefix + name, value);

    // The file next to the program that holds this computer's settings.
    public const string SettingsFileName = Slug + ".settings.json";
}
