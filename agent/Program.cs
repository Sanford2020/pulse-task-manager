using System.Diagnostics;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace PulseAgent;

internal static class Program
{
    private static readonly object OutputLock = new();
    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        DictionaryKeyPolicy = JsonNamingPolicy.CamelCase,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping
    };

    private static int Main(string[] args)
    {
        try
        {
            Console.InputEncoding = new UTF8Encoding(false);
            Console.OutputEncoding = new UTF8Encoding(false);
        }
        catch { }

        using var agent = new Agent();
        Send(new { type = "hello", data = agent.StaticInfo });

        bool watch = args.Contains("--watch");
        if (watch)
        {
            var thread = new Thread(() => WatchLoop(agent)) { IsBackground = true, Name = "PulseTelemetry" };
            thread.Start();
        }

        string? line;
        while ((line = Console.ReadLine()) != null)
        {
            if (string.IsNullOrWhiteSpace(line)) continue;
            string? id = null;
            try
            {
                using var doc = JsonDocument.Parse(line);
                var root = doc.RootElement;
                if (root.TryGetProperty("id", out var idEl) && idEl.ValueKind == JsonValueKind.String) id = idEl.GetString();
                if (!root.TryGetProperty("action", out var actEl) || actEl.ValueKind != JsonValueKind.String)
                    throw new InvalidOperationException("缺少 action");
                string action = actEl.GetString() ?? "";
                JsonElement payload = root.TryGetProperty("payload", out var p) ? p : default;
                object result = agent.Execute(action, payload);
                Send(new { type = "response", id, ok = true, result });
            }
            catch (Exception ex)
            {
                Send(new { type = "response", id, ok = false, error = ex.Message });
            }
        }
        return 0;
    }

    private static void WatchLoop(Agent agent)
    {
        Thread.Sleep(420);
        while (true)
        {
            var sw = Stopwatch.StartNew();
            try
            {
                object snap = agent.CollectSnapshot();
                Send(new { type = "snapshot", data = snap });
            }
            catch (Exception ex)
            {
                Send(new { type = "agent-error", error = ex.Message });
            }
            int wait = 1000 - (int)sw.ElapsedMilliseconds;
            if (wait > 0) Thread.Sleep(wait);
        }
    }

    private static void Send(object obj)
    {
        string json = JsonSerializer.Serialize(obj, JsonOpts);
        lock (OutputLock)
        {
            try
            {
                Console.Out.WriteLine(json);
                Console.Out.Flush();
            }
            catch
            {
                // Parent process closed the pipe; exit quietly.
                Environment.Exit(0);
            }
        }
    }
}
