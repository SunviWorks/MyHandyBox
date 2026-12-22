// MyHandyBox
// Developed by Aseem Sharma
//
// Secret encryption: AES-256-GCM, key derived from the master passphrase with
// PBKDF2. Only secrets are encrypted (the secret
// fields of the items that have them); everything else stays readable.

using System.Security.Cryptography;
using System.Text;

static class Crypto
{
    const string Prefix = "enc:v1:";
    const int NonceSize = 12;
    const int TagSize = 16;

    public static byte[] NewSalt() => RandomNumberGenerator.GetBytes(16);

    // How many rounds of PBKDF2 turn a passphrase into a key. Every vault.json and sharing file records the number it was made with,
    // so this can be raised later without locking anybody out. A stored number outside the limits is refused, so a damaged or
    // hostile file cannot make the program compute for minutes.
    public const int Iterations = 1_000_000;
    public const int MinIterations = 100_000, MaxIterations = 10_000_000;

    public static bool IterationsAreUsable(int iterations) => iterations is >= MinIterations and <= MaxIterations;

    public static byte[] DeriveKey(string passphrase, byte[] salt, int iterations = Iterations)
    {
        if (!IterationsAreUsable(iterations)) throw new ArgumentOutOfRangeException(nameof(iterations), $"The number of rounds must be from {MinIterations} to {MaxIterations}.");
        return Rfc2898DeriveBytes.Pbkdf2(passphrase, salt, iterations, HashAlgorithmName.SHA256, 32);
    }

    public static string Encrypt(byte[] key, string plainText)
    {
        var nonce = RandomNumberGenerator.GetBytes(NonceSize);
        var plain = Encoding.UTF8.GetBytes(plainText);
        var cipher = new byte[plain.Length];
        var tag = new byte[TagSize];

        using var aes = new AesGcm(key, TagSize);
        aes.Encrypt(nonce, plain, cipher, tag);

        // Stored layout: nonce | tag | ciphertext, base64 encoded.
        return Prefix + Convert.ToBase64String([.. nonce, .. tag, .. cipher]);
    }

    // Anything that is not a value this class wrote (no prefix, bad base64, too short) is a CryptographicException, the same
    // as a wrong key: callers only have to know one kind of failure.
    public static string Decrypt(byte[] key, string stored)
    {
        if (!stored.StartsWith(Prefix, StringComparison.Ordinal)) throw new CryptographicException("The stored value is not encrypted text.");
        byte[] data;
        try { data = Convert.FromBase64String(stored[Prefix.Length..]); }
        catch (FormatException) { throw new CryptographicException("The stored value is damaged (it is not valid base64)."); }
        if (data.Length < NonceSize + TagSize) throw new CryptographicException("The stored value is damaged (it is too short).");
        var nonce = data[..NonceSize];
        var tag = data[NonceSize..(NonceSize + TagSize)];
        var cipher = data[(NonceSize + TagSize)..];
        var plain = new byte[cipher.Length];

        using var aes = new AesGcm(key, TagSize);
        aes.Decrypt(nonce, cipher, tag, plain);
        return Encoding.UTF8.GetString(plain);
    }
}
