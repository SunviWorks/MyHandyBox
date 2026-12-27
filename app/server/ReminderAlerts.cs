// MyHandyBox
// Developed by Aseem Sharma
//
// What the program itself does when a reminder starts to ring, beside the card and the window: a sound, and on a Mac a
// notification of the system. Each has its own setting. The sounds are made here, so there is no sound file to ship.
// Windows plays from memory; macOS and Linux play a file written to the temp folder. A failure is only said in the console.

using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Runtime.Versioning;

class ReminderAlerts(HostOs os, Action<ProcessStartInfo> start, Action<byte[]> playBytes)
{
    public const string Off = "off";
    const int Rate = 22050;

    public static readonly (string Value, string Label)[] Sounds = [(Off, "Off"), ("chime", "Soft chime"), ("bell", "Bell"), ("beep", "Two beeps")];

    // The tones of each sound: pitch in hertz, when it starts and how long it lasts, in seconds.
    static (double Pitch, double At, double Length)[] Tones(string name) => name switch
    {
        "bell" => [(880, 0, 1.2), (1760, 0, 0.6), (2637, 0, 0.3)],
        "beep" => [(1000, 0, 0.15), (1000, 0.25, 0.15)],
        _ => [(659.25, 0, 0.6), (523.25, 0.3, 0.8)],
    };

    // A sound as a WAV file: 16 bit, one channel.
    public static byte[] Wave(string name)
    {
        var tones = Tones(name);
        var samples = new double[(int)(tones.Max(t => t.At + t.Length) * Rate)];
        foreach (var (pitch, at, length) in tones)
            for (int i = 0, from = (int)(at * Rate); i < (int)(length * Rate) && from + i < samples.Length; i++)
            {
                var seconds = (double)i / Rate;
                var shape = Math.Min(1, seconds / 0.01) * Math.Exp(-4 * seconds / length) * Math.Min(1, (length - seconds) / 0.02);      // no clicks at either end
                samples[from + i] += 0.3 * shape * Math.Sin(2 * Math.PI * pitch * seconds);
            }
        using var stream = new MemoryStream();
        using var writer = new BinaryWriter(stream);
        var bytes = samples.Length * 2;
        writer.Write("RIFF"u8); writer.Write(36 + bytes); writer.Write("WAVEfmt "u8);
        writer.Write(16); writer.Write((short)1); writer.Write((short)1); writer.Write(Rate); writer.Write(Rate * 2); writer.Write((short)2); writer.Write((short)16);
        writer.Write("data"u8); writer.Write(bytes);
        foreach (var sample in samples) writer.Write((short)(Math.Clamp(sample, -1, 1) * short.MaxValue));
        writer.Flush();
        return stream.ToArray();
    }

    public static string CleanSound(string? name) =>
        Sounds.Any(s => s.Value == name) ? name! : throw new ArgumentException("That sound is not known. Choose one from the list.");

    // Called once for the reminders that have just started to ring: one sound and one notification, however many they are.
    public void Announce(IReadOnlyList<TodoItem> items)
    {
        if (items.Count == 0) return;
        if (AppSettings.ReminderSound != Off) Play(AppSettings.ReminderSound);
        if (os == HostOs.Mac && AppSettings.MacNotification) Notify(items);
    }

    public void Play(string name)
    {
        var wave = Wave(name);
        if (os == HostOs.Windows) { playBytes(wave); return; }
        var file = Path.Combine(Path.GetTempPath(), $"{Product.Slug}-{Environment.UserName}-{name}.wav");
        // written under a new name first, so whatever is already at that name is replaced, never written into
        var fresh = file + "." + Guid.NewGuid().ToString("N")[..8];
        try
        {
            File.WriteAllBytes(fresh, wave);
            File.Move(fresh, file, overwrite: true);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            DataFile.TryDeleteFile(fresh);
            Warn($"Could not prepare the reminder sound: {ex.Message}");
            return;
        }
        string[] players = os == HostOs.Mac ? ["afplay"] : ["paplay", "aplay"];
        if (!players.Any(player => TryStart(new ProcessStartInfo(player) { ArgumentList = { file } })))
            Warn($"No program to play the reminder sound was found ({string.Join(" or ", players)}).");
    }

    // The words are handed to the script as arguments, never put into its text.
    void Notify(IReadOnlyList<TodoItem> items)
    {
        var text = items.Count > 1 ? $"{items.Count} reminders are due" : AppSettings.ReminderShowText ? items[0].Text : "You have a reminder";
        var command = new ProcessStartInfo("osascript")
        {
            ArgumentList = { "-e", "on run argv", "-e", "display notification (item 1 of argv) with title (item 2 of argv)", "-e", "end run", "--", text, Product.Name },
        };
        if (!TryStart(command)) Warn("The Mac notification could not be shown.");
    }

    bool TryStart(ProcessStartInfo command)
    {
        command.UseShellExecute = false;
        command.RedirectStandardOutput = command.RedirectStandardError = true;      // the player's own messages stay out of the console
        try { start(command); return true; }
        catch (Exception ex) when (ex is Win32Exception or InvalidOperationException or IOException) { return false; }     // silent-ok: the caller says it
    }

    static void Warn(string message) => Console.WriteLine($"  [warn] {message}");

    // ---- the real computer -------------------------------------------------------------------------------------------

    public static void StartProcess(ProcessStartInfo command)
    {
        var process = Process.Start(command) ?? throw new InvalidOperationException("not started");
        process.BeginOutputReadLine();
        process.BeginErrorReadLine();
        process.EnableRaisingEvents = true;
        process.Exited += (_, _) => process.Dispose();
    }

    // Plays without making anything wait for it.
    [SupportedOSPlatform("windows")]
    public static void PlayOnWindows(byte[] wave) => _ = Task.Run(() =>
    {
        const uint FromMemory = 0x0004, NoDefaultSound = 0x0002;
        if (!PlaySound(wave, 0, FromMemory | NoDefaultSound)) Warn("Windows could not play the reminder sound.");
    });

    [DllImport("winmm.dll")] static extern bool PlaySound(byte[] sound, nint module, uint flags);
}
