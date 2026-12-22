// MyHandyBox
// Developed by Aseem Sharma

using System.Text.Json;

static class Json
{
    // camelCase, case-insensitive: used for the API and for reading metadata files.
    public static readonly JsonSerializerOptions Api = new(JsonSerializerDefaults.Web);

    // Same, but indented so the data files stay pleasant to read and diff.
    public static readonly JsonSerializerOptions Pretty = new(JsonSerializerDefaults.Web) { WriteIndented = true };
    // Indented and with quotes, accents and symbols left readable (not \u0022 ...): the files people read and edit.
    public static readonly JsonSerializerOptions Relaxed = new() { WriteIndented = true, Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };
}

static class JsonRequest
{
    // A property a request must have. A missing one is the caller's mistake (400, naming it), not a "not found" (404) and not a
    // server error: JsonElement.GetProperty would throw KeyNotFoundException, which the API reports as 404.
    public static JsonElement Required(this JsonElement element, string name)
    {
        if (element.ValueKind != JsonValueKind.Object) throw new ArgumentException("The request must be a JSON object.");
        return element.TryGetProperty(name, out var value) ? value : throw new ArgumentException($"The request has no \"{name}\".");
    }
    // Optional values: a missing, null or wrongly typed one is just 'not given' (the same default the routes always used).
    public static string? OptionalString(this JsonElement element, string name) =>
        element.ValueKind == JsonValueKind.Object && element.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    public static bool OptionalBool(this JsonElement element, string name) =>
        element.ValueKind == JsonValueKind.Object && element.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.True;

    public static JsonElement? OptionalObject(this JsonElement element, string name) =>
        element.ValueKind == JsonValueKind.Object && element.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Object ? v : null;

    // The strings of an array (anything else in it is skipped); null when there is no array.
    public static List<string>? OptionalStrings(this JsonElement element, string name) =>
        element.ValueKind == JsonValueKind.Object && element.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Array
            ? v.EnumerateArray().Where(i => i.ValueKind == JsonValueKind.String).Select(i => i.GetString()!).ToList() : null;
}
