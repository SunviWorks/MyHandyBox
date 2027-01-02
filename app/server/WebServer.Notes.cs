// MyHandyBox
// Developed by Aseem Sharma
//
// The web server's Quick Notes routes (a part of WebServer: see WebServer.cs for the request flow and the shared helpers).

using System.Net;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;

partial class WebServer
{
    NoteStore notes => Services.Notes;

    // Quick Notes, or the notes of the place the request names (a feature can have notes of its own: the same engine, another folder).
    NoteStore NotesFor(HttpListenerRequest request) => Features.All.Select(f => f.NotesFor(Services, request)).FirstOrDefault(n => n != null) ?? notes;

    // Answers the Quick Notes routes; false when the route is not one of them.
    internal async Task<bool> RouteNotesAsync(HttpListenerRequest request, HttpListenerResponse response, string route)
    {
        switch (route)
        {
            // ---- quick notes (see NoteStore.cs)
            case "GET /api/notes/diagrams":
                await SendJsonAsync(response, Diagrams.Describe(Features.All.Any(f => f.ForTechnicalUsers)));
                break;

            case "POST /api/notes/diagram-switch":
            {
                var body = await ReadBodyAsync(request);
                Diagrams.Switch(body.OptionalBool("on"));
                await SendJsonAsync(response, new { ok = true });
                break;
            }

            case "POST /api/notes/diagram-library":
            {
                var body = await ReadBodyAsync(request);
                Diagrams.Install(body.OptionalString("content") ?? "");
                await SendJsonAsync(response, new { ok = true });
                break;
            }

            case "POST /api/notes/diagram-library-remove":
                Diagrams.Remove();
                await SendJsonAsync(response, new { ok = true });
                break;

            case "GET /api/notes":
                await SendJsonAsync(response, NotesFor(request).List(request.QueryString["q"], request.QueryString["sort"], request.QueryString["pictures"] == "1"));
                break;

            case "GET /api/notes/get":
                await SendJsonAsync(response, NotesFor(request).Get(request.QueryString["id"] ?? ""));
                break;

            case "POST /api/notes":
            {
                var body = await ReadBodyAsync(request);
                var noteTags = body.OptionalStrings("tags") ?? new List<string>();
                var (id, duplicate) = NotesFor(request).Save(body.OptionalString("id"), body.OptionalString("name"), noteTags, body.OptionalString("text"));
                tags.Ensure(noteTags.Where(t => !string.IsNullOrWhiteSpace(t)).Select(t => t.Trim()));
                await SendJsonAsync(response, new { id, duplicate });
                break;
            }

            // The picture's bytes are the request body (not JSON); NoteStore checks what they really are.
            case "POST /api/notes/image":
            {
                var file = NotesFor(request).AddImage(request.QueryString["id"] ?? "", await ReadBytesAsync(request, NoteStore.MaxImageBytes));
                await SendJsonAsync(response, new { file });
                break;
            }

            // The page cannot put the session token on an <img>, so it fetches the picture here and shows it from a blob.
            case "GET /api/notes/image":
            {
                var (bytes, contentType) = NotesFor(request).ReadImage(request.QueryString["id"] ?? "", request.QueryString["file"] ?? "");
                await SendBytesAsync(response, bytes, contentType, 200);
                break;
            }

            case "POST /api/notes/pin":
            {
                var body = await ReadBodyAsync(request);
                NotesFor(request).SetPinned(body.Required("id").GetString() ?? "", body.Required("pinned").GetBoolean());
                await SendJsonAsync(response, new { ok = true });
                break;
            }

            // Pictures no longer used by the text. Without apply: only says how many (the page asks first); with apply: deletes them.
            case "POST /api/notes/cleanup":
            {
                var body = await ReadBodyAsync(request);
                var apply = body.OptionalBool("apply");
                var text = body.OptionalString("text");
                var (count, bytes) = NotesFor(request).UnusedPictures(body.Required("id").GetString() ?? "", text, apply);
                await SendJsonAsync(response, new { count, bytes });
                break;
            }

            case "POST /api/notes/delete":
            {
                var body = await ReadBodyAsync(request);
                NotesFor(request).Delete(body.Required("id").GetString() ?? "");
                await SendJsonAsync(response, new { ok = true });
                break;
            }

            case "POST /api/notes/restore":
            {
                var body = await ReadBodyAsync(request);
                NotesFor(request).Restore(body.Required("id").GetString() ?? "");
                await SendJsonAsync(response, new { ok = true });
                break;
            }
            default:
                return false;
        }
        return true;
    }
}
