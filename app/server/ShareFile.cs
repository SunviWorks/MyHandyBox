// MyHandyBox
// Developed by Aseem Sharma
//
// The one format of a file meant to be handed to another person: the content is encrypted with a SHARING passphrase chosen for
// that file (AES-256-GCM, key from PBKDF2, the same as the vault; a new random salt and nonce every time). Nothing in it is
// readable without the passphrase, not even the names, and the passphrase is never stored. Used for secrets (SecretShare) and
// bookmarks with passwords (BookmarkShare).

using System.Security.Cryptography;
using System.Text.Json;

static class ShareFile
{
    public const int MinPassphraseLength = 10;

    public static string Seal<T>(string format, T payload, string passphrase)
    {
        var salt = Crypto.NewSalt();
        var data = Crypto.Encrypt(Crypto.DeriveKey(passphrase, salt), JsonSerializer.Serialize(payload, Json.Api));
        return JsonSerializer.Serialize(new { format, version = 1, kdf = "PBKDF2-SHA256", iterations = Crypto.Iterations, salt = Convert.ToBase64String(salt), data }, Json.Pretty);
    }

    public static void CheckPassphrase(string passphrase)
    {
        if (passphrase.Length < MinPassphraseLength) throw new ArgumentException($"The sharing password needs at least {MinPassphraseLength} characters.");
    }

    // Opens a file with its passphrase. A wrong passphrase and a damaged file look the same (the encryption cannot tell them apart).
    // `what` is the word for the content, used in the message for a file that is something else.
    public static T Open<T>(string format, string what, string fileText, string passphrase)
    {
        var notOurs = $"This is not a {Product.Name} {what} file.";
        try
        {
            using var doc = JsonDocument.Parse(fileText);
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Object || root.GetProperty("format").GetString() != format) throw new ArgumentException(notOurs);
            if (root.GetProperty("version").GetInt32() != 1) throw new ArgumentException($"This file was made by a newer {Product.Name}. Update {Product.Name} to open it.");
            var rounds = root.GetProperty("iterations").GetInt32();
            // checked before anything is computed: a file may not make the program work for minutes
            if (!Crypto.IterationsAreUsable(rounds)) throw new ArgumentException($"This file uses a key strength {Product.Name} does not accept, so it was not opened.");
            var key = Crypto.DeriveKey(passphrase, Convert.FromBase64String(root.GetProperty("salt").GetString() ?? ""), rounds);
            var json = Crypto.Decrypt(key, root.GetProperty("data").GetString() ?? "");
            return JsonSerializer.Deserialize<T>(json, Json.Api) ?? throw new ArgumentException("The file is empty.");
        }
        catch (CryptographicException) { throw new ArgumentException("Wrong password, or the file has been changed."); }
        catch (Exception ex) when (ex is JsonException or KeyNotFoundException or FormatException or InvalidOperationException or ArgumentOutOfRangeException)
        { throw new ArgumentException(notOurs); }
    }
}
