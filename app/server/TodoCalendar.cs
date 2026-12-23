// MyHandyBox
// Developed by Aseem Sharma
//
// Coming reminders as a calendar file (iCalendar, .ics) that a phone or a calendar program can import, so it can remind
// by itself. A one-time copy: nothing is kept in step afterwards.

using System.Text;

static class TodoCalendar
{
    public static string Build(IEnumerable<TodoItem> items, DateTime now)
    {
        var file = new StringBuilder();
        void Line(string text)
        {
            var bytes = 0;
            foreach (var rune in text.EnumerateRunes())        // a line is at most 75 bytes; the rest goes on, after a space
            {
                if (bytes + rune.Utf8SequenceLength > 75) { file.Append("\r\n "); bytes = 1; }
                file.Append(rune.ToString());
                bytes += rune.Utf8SequenceLength;
            }
            file.Append("\r\n");
        }

        Line("BEGIN:VCALENDAR");
        Line("VERSION:2.0");
        Line($"PRODID:-//{Product.Name}//To-Do//EN");
        foreach (var item in items.Where(i => !i.Done && i.Due != null))
        {
            var due = TodoStore.Moment(item.At ?? item.Due!);              // the time of the thing; the alarm may be before it
            if (item.Repeat == null && due <= now) continue;
            var text = item.Text.Replace("\\", "\\\\").Replace(";", "\\;").Replace(",", "\\,");
            Line("BEGIN:VEVENT");
            Line($"UID:{item.Id}@{Product.Slug}");
            Line($"DTSTAMP:{now:yyyyMMdd'T'HHmmss'Z'}");
            // A repeating one is a time on the clock ("9:00 wherever you are"), so it has no zone.
            Line(item.Repeat == null ? $"DTSTART:{due:yyyyMMdd'T'HHmmss'Z'}" : $"DTSTART:{due.ToLocalTime():yyyyMMdd'T'HHmmss}");
            Line("DURATION:PT15M");
            if (item.Repeat != null) Line("RRULE:FREQ=" + (item.Repeat == "weekdays" ? "WEEKLY;BYDAY=MO,TU,WE,TH,FR" : item.Repeat.ToUpperInvariant()));
            Line($"SUMMARY:{text}");
            Line("BEGIN:VALARM");
            Line("ACTION:DISPLAY");
            Line($"DESCRIPTION:{text}");
            Line(item.Lead is { } minutes ? $"TRIGGER:-PT{minutes}M" : "TRIGGER:PT0M");
            Line("END:VALARM");
            Line("END:VEVENT");
        }
        Line("END:VCALENDAR");
        return file.ToString();
    }
}
