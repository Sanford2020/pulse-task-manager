using System.Collections.Concurrent;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;

namespace PulseAgent;

public static class IconProvider
{
    private static readonly ConcurrentDictionary<string, string?> Cache = new(StringComparer.OrdinalIgnoreCase);

    public static List<object> GetIcons(IEnumerable<string> paths)
    {
        var result = new List<object>();
        foreach (string raw in paths.Where(p => !string.IsNullOrWhiteSpace(p)).Distinct(StringComparer.OrdinalIgnoreCase).Take(96))
        {
            string path = raw.Trim();
            string? icon = GetIcon(path);
            result.Add(new { path, icon });
        }
        return result;
    }

    private static string? GetIcon(string path)
    {
        if (Cache.TryGetValue(path, out string? cached)) return cached;
        string? data = null;
        try
        {
            if (File.Exists(path))
            {
                using var icon = Icon.ExtractAssociatedIcon(path);
                if (icon != null)
                {
                    using var bmp = new Bitmap(32, 32);
                    using (var g = Graphics.FromImage(bmp))
                    {
                        g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                        g.SmoothingMode = SmoothingMode.AntiAlias;
                        g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                        g.Clear(Color.Transparent);
                        g.DrawIcon(icon, new Rectangle(0, 0, 32, 32));
                    }
                    using var ms = new MemoryStream();
                    bmp.Save(ms, ImageFormat.Png);
                    data = "data:image/png;base64," + Convert.ToBase64String(ms.ToArray());
                }
            }
        }
        catch
        {
            data = null;
        }
        if (Cache.Count > 3000) Cache.Clear();
        Cache[path] = data;
        return data;
    }
}
