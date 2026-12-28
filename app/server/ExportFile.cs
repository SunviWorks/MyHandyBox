// MyHandyBox
// Developed by Aseem Sharma
//
// What every export file has in common, whatever is in it: a readable header that says what it is, the sender's message, a size
// limit, and - only when secret values are included - one block holding those values encrypted with a SHARING password chosen for
// that file (AES-256-GCM, key from PBKDF2; a new salt and nonce every time). Everything else stays readable, so the file can be
// kept in version control. The same layout is read by every SunviWorks product.

using System.Security.Cryptography;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;

sealed record SealedSecrets(string Kdf, int Iterations, string Salt, string Data);

// What one import is going to write, gathered from each part of it and saved as one (see AllOrNothing).
sealed class ImportBatch
{
    public List<KeyValuePair<string, string>> Files { get; } = new();
    public List<(string From, string To)> Moves { get; } = new();
}

static class ExportFile
{
    public const string Format = "sunviworks-export";   // the same in every SunviWorks product, so a file made by one opens in another
    public const int Version = 1, MaxMessage = 2000, MinPasswordLength = 10;

    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web) { WriteIndented = true, Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    // Whether the sender unticked one value of a field: "<field key>@<at>", where "@" alone is the default or only value.
    public static bool Unticked(IReadOnlySet<string> without, string field, string at) => without.Contains($"{field}@{at}");

    // For the sharing password, which protects a file that leaves this computer.
    public static void CheckPassword(string password, Vault vault)
    {
        if ((password ?? "").Length < MinPasswordLength) throw new SharingPasswordException($"The sharing password needs at least {MinPasswordLength} characters.");
        if (vault.IsMasterPassword(password!)) throw new SharingPasswordException("That is your master password. Use a different one for this file.");
    }

    // The files an import changes, written as one (see AllOrNothing).
    public static void Save(IReadOnlyList<KeyValuePair<string, string>> files, IReadOnlyList<(string From, string To)>? moves = null)
    {
        try { AllOrNothing.Write(AllOrNothing.Import, files, moves); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            throw new DataFileProblemException($"The import could not be saved ({ex.Message}). Nothing was changed.", ex);
        }
    }

    // The start of an export file: what it is, and the sender's message.
    public static JsonObject Start(string kind, string message)
    {
        var file = new JsonObject { ["format"] = Format, ["content"] = kind, ["version"] = Version };
        if (message != "") file["message"] = message;
        return file;
    }

    // The text of a finished export file.
    public static string Finish(JsonObject file)
    {
        var text = file.ToJsonString(Options);
        CheckSize(text, "This export is");
        return text;
    }

    // The encrypted part of a file that is being imported, opened. Without its password a dry run goes on and says that one is
    // needed; anything else is refused.
    public static (T? Secrets, bool NeedsPassword) OpenSecrets<T>(JsonNode? block, ImportRequest request) where T : class
    {
        if (block == null) return (null, false);
        if (request.Passphrase != "") return (Unseal<T>(block, request.Passphrase), false);
        if (!request.DryRun) throw new ArgumentException("This file holds secret values. Type its sharing password.");
        return (null, true);
    }

    public static string Message(string? sent)
    {
        var message = (sent ?? "").Trim();
        if (message.Length > MaxMessage) throw new ArgumentException($"The message is too long ({MaxMessage} characters at most).");
        return message;
    }

    // `what` begins the sentence: "This export is" or "This file is".
    public static void CheckSize(string text, string what) => CheckSize(Encoding.UTF8.GetByteCount(text), what);

    public static void CheckSize(long bytes, string what)
    {
        if (bytes <= AppSettings.MaxExportBytes) return;
        throw new ArgumentException($"{what} {Math.Ceiling(bytes / 104857.6) / 10} MB; the limit is {AppSettings.MaxExportMegabytes} MB. Raise it in Settings, or choose fewer items.");
    }

    // The file as a JSON object, checked as far as every kind is alike. A file without "format" is returned as it is (some kinds
    // also read a plain hand-written file); one that says it is something else is refused. `what` names the content.
    public static JsonObject Read(string text, string kind, string what)
    {
        CheckSize(text, "This file is");
        JsonNode? node;
        try { node = JsonNode.Parse(text.TrimStart('\ufeff')); }
        catch (JsonException ex) { throw new ArgumentException($"This file is not valid JSON ({ex.Message})."); }
        var notOurs = $"This is not a {Product.Name} {what} file.";
        if (node is not JsonObject root) throw new ArgumentException(notOurs);
        if (root["format"] is not { } format) return root;
        if (Text(format) != Format) throw new ArgumentException(notOurs);
        var needed = Number(root["minReader"]) ?? Number(root["version"]) ?? Version;
        if (needed > Version) throw new ArgumentException($"This file was made by a newer {Product.Name}. Update {Product.Name} to open it.");
        var found = Text(root["content"]);
        if (found != kind) throw new ArgumentException($"This is a {found} export, not a {what} file. Import it on the page it was made on.");
        return root;
    }

    public static string Text(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) ? text : "";
    static int? Number(JsonNode? node) => node is JsonValue value && value.TryGetValue<int>(out var number) ? number : null;

    // A fingerprint of the readable part, kept inside the encrypted block: it tells an edited file from the one that was exported.
    public static string Digest(object readable) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(readable, Options))));

    public static SealedSecrets Seal<T>(T secrets, string passphrase)
    {
        var salt = Crypto.NewSalt();
        var data = Crypto.Encrypt(Crypto.DeriveKey(passphrase, salt), JsonSerializer.Serialize(secrets, Options));
        return new("PBKDF2-SHA256", Crypto.Iterations, Convert.ToBase64String(salt), data);
    }

    // A wrong password and a damaged block look the same (the encryption cannot tell them apart).
    public static T Unseal<T>(JsonNode block, string passphrase)
    {
        const string Damaged = "The encrypted part of this file is damaged.";
        try
        {
            var sealedSecrets = block.Deserialize<SealedSecrets>(Options) ?? throw new ArgumentException(Damaged);
            // checked before anything is computed: a file may not make the program work for minutes
            if (!Crypto.IterationsAreUsable(sealedSecrets.Iterations)) throw new ArgumentException($"This file uses a key strength {Product.Name} does not accept, so it was not opened.");
            var key = Crypto.DeriveKey(passphrase, Convert.FromBase64String(sealedSecrets.Salt ?? ""), sealedSecrets.Iterations);
            return JsonSerializer.Deserialize<T>(Crypto.Decrypt(key, sealedSecrets.Data ?? ""), Options) ?? throw new ArgumentException(Damaged);
        }
        catch (CryptographicException) { throw new ArgumentException("Wrong password, or the file has been changed."); }
        catch (Exception ex) when (ex is JsonException or FormatException or InvalidOperationException) { throw new ArgumentException(Damaged); }
    }
}
