// MyHandyBox - developed by Aseem Sharma
//
// What the server's note search counts as a match. The same rules as the page's search (UI/js/search-core.js), and both are
// held to one list of cases: no accents, no upper case, a word of four letters or more may be written apart in the
// title or a tag, a plural finds its singular, words in quotes are an exact phrase, three letters or more find a title by its initials, and a typing slip is forgiven (such a near-miss comes after the real matches).
// Only what .NET brings with it: no search package.
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

static partial class SearchText
{
    [GeneratedRegex("\"[^\"]*\"?|[^\\s\"]+")]
    private static partial Regex Term();

    const int ForgiveFrom = 4;

    // The words of a search, folded. A phrase ("a b", also before its closing quote is typed) keeps its quotes.
    public static string[] Words(string? search) =>
        Term().Matches(search ?? "").Select(m => m.Value.StartsWith('"') ? $"\"{m.Value.Replace("\"", "").Trim()}\"" : m.Value)
            .Where(word => word != "\"\"").Select(Fold).ToArray();

    static bool IsPhrase(string word) => word.StartsWith('"');

    // The text as it is compared.
    public static string Fold(string text)
    {
        if (Ascii.IsValid(text)) return text.ToLowerInvariant();            // most text: nothing to take apart
        string apart;
        try { apart = text.Normalize(NormalizationForm.FormKD); }
        catch (ArgumentException) { apart = string.Concat(text.EnumerateRunes().Select(Apart)); }   // a character that is none: the others still count
        var folded = new StringBuilder(apart.Length);
        foreach (var c in apart)
            if (CharUnicodeInfo.GetUnicodeCategory(c) is not (UnicodeCategory.NonSpacingMark or UnicodeCategory.SpacingCombiningMark or UnicodeCategory.EnclosingMark))
                folded.Append(char.ToLowerInvariant(c));
        return folded.Replace('ς', 'σ').ToString();
    }

    static string Apart(Rune rune)
    {
        try { return rune.ToString().Normalize(NormalizationForm.FormKD); }
        catch (ArgumentException) { return rune.ToString(); }
    }

    static string Join(string folded) => string.Concat(folded.Where(c => !char.IsWhiteSpace(c) && c is not ('-' or '_' or '.' or '/')));

    static IEnumerable<string> Forms(string word) => word.Length >= ForgiveFrom && word.EndsWith('s') ? [word, word[..^1]] : [word];

    // What words are looked for in, made once for a note: all of it as written, and the title and each tag written as one.
    public sealed record Prepared(string Plain, string[] Joined, string Initials)
    {
        string[]? words;
        public string[] Words => words ??= WordsOf(Plain).Distinct().ToArray();   // taken apart only when a near-miss is looked for
    }

    static IEnumerable<string> WordsOf(string folded)
    {
        var start = 0;
        for (var i = 0; i <= folded.Length; i++)
        {
            if (i < folded.Length && char.IsLetterOrDigit(folded[i])) continue;
            if (i > start) yield return folded[start..i];
            start = i + 1;
        }
    }

    static int SlipsAllowed(string word) => IsPhrase(word) || word.Any(char.IsDigit) || word.Length < 5 ? 0 : word.Length < 10 ? 1 : 2;

    // Are the two words at most `most` slips apart? A slip is a letter wrong, missing, extra, or two swapped.
    static bool Within(string a, string b, int most)
    {
        if (Math.Abs(a.Length - b.Length) > most) return false;
        var before = new int[b.Length + 1];
        var row = Enumerable.Range(0, b.Length + 1).ToArray();
        var next = new int[b.Length + 1];
        for (var i = 1; i <= a.Length; i++)
        {
            next[0] = i;
            var best = i;
            for (var j = 1; j <= b.Length; j++)
            {
                var cost = Math.Min(Math.Min(row[j] + 1, next[j - 1] + 1), row[j - 1] + (a[i - 1] == b[j - 1] ? 0 : 1));
                if (i > 1 && j > 1 && a[i - 1] == b[j - 2] && a[i - 2] == b[j - 1]) cost = Math.Min(cost, before[j - 2] + 1);
                next[j] = cost;
                best = Math.Min(best, cost);
            }
            if (best > most) return false;
            (before, row, next) = (row, next, before);
        }
        return row[b.Length] <= most;
    }

    public static Prepared Prepare(string name, IReadOnlyList<string> tags, string text) =>
        new(Fold($"{name}\n{string.Join('\n', tags)}\n{text}"), tags.Prepend(name).Select(part => Join(Fold(part))).ToArray(), InitialsOf(name));

    [GeneratedRegex(@"(?<=[\p{Ll}\p{N}])(?=\p{Lu})")]
    private static partial Regex CamelCase();

    // The first letter of every word of a title; spaces, punctuation and CamelCase start a new word.
    static string InitialsOf(string name)
    {
        var plain = string.Concat(name.Normalize(NormalizationForm.FormKD).Where(c => CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark));
        return string.Concat(WordsOf(Fold(CamelCase().Replace(plain, " "))).Select(word => word[0]));
    }

    static bool ByInitials(Prepared note, string word) =>
        word.Length >= 3 && !IsPhrase(word) && !word.Any(char.IsDigit) && note.Initials.StartsWith(word, StringComparison.Ordinal);

    // Are all the words (from Words) there? Words are joined only across the title and each tag, never across the text.
    static bool Has(Prepared note, string word) => IsPhrase(word) ? note.Plain.Contains(word.Trim('"'), StringComparison.Ordinal) : Forms(word).Any(form =>
    {
        var one = Join(form);
        return note.Plain.Contains(form, StringComparison.Ordinal) || (one.Length >= ForgiveFrom && note.Joined.Any(part => part.Contains(one, StringComparison.Ordinal)));
    });

    public enum Level { No, Yes, Nearly }

    // `shown` is what to look for in the text to show why: the words themselves, or the near words that were found.
    public static Level Matches(string[] words, Prepared note, out string[] shown)
    {
        var level = Level.Yes;
        shown = words;
        List<string>? near = null;
        foreach (var word in words)
        {
            if (Has(note, word) || ByInitials(note, word)) continue;
            var most = SlipsAllowed(word);
            var found = most == 0 ? null : note.Words.FirstOrDefault(other => Within(word, other, most));
            if (found == null) return Level.No;
            (near ??= []).Add(found);
            level = Level.Nearly;
        }
        if (near != null) shown = [.. near, .. words];
        return level;
    }

    // Where in `text` the first of the words (from Words) that is in it begins, or -1. Folding changes lengths, so the place is kept.
    public static int FirstPlace(string text, string[] words)
    {
        var folded = new StringBuilder(text.Length);
        var places = new List<int>(text.Length);
        var at = 0;
        foreach (var rune in text.EnumerateRunes())
        {
            foreach (var c in Fold(rune.ToString())) { folded.Append(c); places.Add(at); }
            at += rune.Utf16SequenceLength;
        }
        var whole = folded.ToString();
        foreach (var word in words)
            foreach (var form in IsPhrase(word) ? [word.Trim('"')] : Forms(word))
            {
                var found = whole.IndexOf(form, StringComparison.Ordinal);
                if (found >= 0 && found < places.Count) return places[found];
            }
        return -1;
    }
}
