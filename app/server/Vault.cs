// MyHandyBox
// Developed by Aseem Sharma
//
// The vault protects secrets. It holds the master-passphrase check (never the
// passphrase itself) in <data folder>/vault.json and, while unlocked, the
// encryption key in memory only. It locks itself when no secret has been encrypted or decrypted for
// "vaultAutoLockMinutes" (see AppSettings): one vault, so this covers every feature that keeps secrets.
//
//   vault.json = { "salt": "...", "kdf": "PBKDF2-SHA256", "iterations": 1000000, "check": "enc:v1:..." }
//   salt       : random, used to turn the passphrase into a key
//   kdf, iterations : how the key was made (Crypto). The file keeps its own number, so a later version can use more rounds
//                for new vaults and still open this one.
//   check      : a known text encrypted with that key, so we can tell if a
//                passphrase is right without storing the passphrase. The text is CheckText: it never changes (a vault made
//                with another text would answer "wrong passphrase" to the right one), and it is not derived from the product's name.

using System.Security.Cryptography;
using System.Text.Json;

enum UnlockResult { Unlocked, Created, WrongPassphrase, TooShort }

class VaultLockedException() : Exception("Secrets are locked. Unlock them with your master password first.");

class VaultFile
{
    public string Salt { get; set; } = "";
    public string Kdf { get; set; } = Vault.KdfName;
    public int Iterations { get; set; }
    public string Check { get; set; } = "";
}

class Vault
{
    public const string KdfName = "PBKDF2-SHA256";
    const string CheckText = "SunviWorks";                    // the same in every SunviWorks product, for ever
    public const int MinPassphraseLength = 10;

    readonly object gate = new();
    VaultFile? file;
    byte[]? key;
    DateTime lastUsed;
    readonly Func<DateTime> now;
    readonly Timer expiry;                                   // drops the key from memory even when nothing asks

    public Vault(Func<DateTime>? clock = null)
    {
        now = clock ?? (() => DateTime.UtcNow);
        expiry = new Timer(_ => ExpireIfIdle(), null, TimeSpan.FromSeconds(30), TimeSpan.FromSeconds(30));
        PassphraseChange.Recover();                          // a change that was cut off is undone before anything is read
        AllOrNothing.Recover(AllOrNothing.Import);           // and an import that was cut off
        file = DataFile.ReadJson<VaultFile>(Paths.VaultFile);
    }

    public bool Exists { get { lock (gate) return file != null; } }
    public bool IsUnlocked { get { lock (gate) { ExpireIfIdle(); return key != null; } } }

    void ExpireIfIdle()
    {
        lock (gate)
        {
            var minutes = AppSettings.VaultAutoLockMinutes;
            if (key != null && minutes > 0 && now() - lastUsed >= TimeSpan.FromMinutes(minutes)) key = null;
        }
    }

    // The key, for one use of a secret: that use starts the idle time again.
    byte[] Use()
    {
        ExpireIfIdle();
        var current = key ?? throw new VaultLockedException();
        lastUsed = now();
        return current;
    }

    // First call (no vault yet) creates the vault with this passphrase.
    public UnlockResult Unlock(string passphrase)
    {
        lock (gate)
        {
            if (file == null)
            {
                if (passphrase.Length < MinPassphraseLength) return UnlockResult.TooShort;

                var salt = Crypto.NewSalt();
                var newKey = Crypto.DeriveKey(passphrase, salt);
                file = new VaultFile { Salt = Convert.ToBase64String(salt), Iterations = Crypto.Iterations, Check = Crypto.Encrypt(newKey, CheckText) };
                DataFile.WriteAllText(Paths.VaultFile, JsonSerializer.Serialize(file, Json.Pretty));
                key = newKey;
                lastUsed = now();
                return UnlockResult.Created;
            }

            byte[] storedSalt;
            try { storedSalt = Convert.FromBase64String(file.Salt); }
            catch (FormatException) { throw new DataFileProblemException($"{Paths.VaultFile} is damaged (its salt is not valid). Restore it from a backup; secrets cannot be opened without it."); }
            if (file.Kdf != KdfName || !Crypto.IterationsAreUsable(file.Iterations))
                throw new DataFileProblemException($"{Paths.VaultFile} is damaged (it does not say how its key was made, or in a way this version cannot use). Restore it from a backup; secrets cannot be opened without it.");
            var candidate = Crypto.DeriveKey(passphrase, storedSalt, file.Iterations);
            try
            {
                if (Crypto.Decrypt(candidate, file.Check) != CheckText) return UnlockResult.WrongPassphrase;
            }
            catch (CryptographicException)
            {
                return UnlockResult.WrongPassphrase;
            }

            key = candidate;
            lastUsed = now();
            return UnlockResult.Unlocked;
        }
    }

    public void Lock() { lock (gate) key = null; }

    // Asked before a file leaves this computer: one password must not open both it and the secrets here. Opens and changes nothing.
    public bool IsMasterPassword(string text)
    {
        lock (gate)
        {
            if (file == null || text == "" || !Crypto.IterationsAreUsable(file.Iterations)) return false;
            try { return Crypto.Decrypt(Crypto.DeriveKey(text, Convert.FromBase64String(file.Salt), file.Iterations), file.Check) == CheckText; }
            catch (Exception ex) when (ex is CryptographicException or FormatException) { return false; }
        }
    }

    // Encrypts every stored secret with a new passphrase (PassphraseChange: all or nothing). The current one is asked for even
    // while unlocked. The caller holds the stores that write secrets, so none of them saves in between.
    public PassphraseChanged ChangePassphrase(string current, string next)
    {
        lock (gate)
        {
            if (file == null) throw new ArgumentException("There is no master password yet: you create it when you first save a secret.");
            var wasUnlocked = key;
            if (Unlock(current) != UnlockResult.Unlocked) throw new ArgumentException("The current password is not right.");
            var oldKey = key!;
            try
            {
                if (next.Length < MinPassphraseLength) throw new ArgumentException($"Use at least {MinPassphraseLength} characters for the new password.");
                if (next == current) throw new ArgumentException("The new password must be different from the current one.");

                var salt = Crypto.NewSalt();
                var newKey = Crypto.DeriveKey(next, salt);
                var newFile = new VaultFile { Salt = Convert.ToBase64String(salt), Iterations = Crypto.Iterations, Check = Crypto.Encrypt(newKey, CheckText) };
                var (files, counts) = PassphraseChange.Rewrite(oldKey, newKey);
                PassphraseChange.Write([.. files, new(Paths.VaultFile, JsonSerializer.Serialize(newFile, Json.Pretty))]);

                file = newFile;
                key = newKey;
                lastUsed = now();
                return counts;
            }
            catch
            {
                key = wasUnlocked;                            // a refused or failed change leaves it as it was
                throw;
            }
        }
    }

    public string Encrypt(string plainText)
    {
        lock (gate) return Crypto.Encrypt(Use(), plainText);
    }

    public string Decrypt(string stored)
    {
        lock (gate) return Crypto.Decrypt(Use(), stored);
    }
}
