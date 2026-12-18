using System.Runtime.InteropServices;

namespace PulseAgent;

/// <summary>
/// Thin wrapper around PDH using English counter names, which works on localized Windows installs.
/// </summary>
public sealed class PdhCollector : IDisposable
{
    private const uint PDH_FMT_DOUBLE = 0x00000200;
    private const uint PDH_FMT_NOCAP100 = 0x00008000;
    private const uint PDH_MORE_DATA = 0x800007D2;

    private readonly struct Counter
    {
        public readonly IntPtr Handle;
        public readonly bool Ok;
        public Counter(IntPtr handle, bool ok) { Handle = handle; Ok = ok; }
    }

    private readonly IntPtr _query;
    private readonly bool _open;
    private readonly Dictionary<string, Counter> _singles = new();
    private readonly Dictionary<string, Counter> _arrays = new();

    public PdhCollector()
    {
        if (Native.PdhOpenQueryW(null, IntPtr.Zero, out _query) != 0)
        {
            _open = false;
            return;
        }
        _open = true;

        AddSingle("diskRead", @"\PhysicalDisk(_Total)\Disk Read Bytes/sec");
        AddSingle("diskWrite", @"\PhysicalDisk(_Total)\Disk Write Bytes/sec");
        AddSingle("diskIdle", @"\PhysicalDisk(_Total)\% Idle Time");
        AddSingle("diskQueue", @"\PhysicalDisk(_Total)\Current Disk Queue Length");
        AddSingle("cpuQueue", @"\System\Processor Queue Length");

        AddArray("gpuEngine", @"\GPU Engine(*)\Utilization Percentage");
        AddArray("gpuMem", @"\GPU Adapter Memory(*)\Dedicated Usage");
        AddArray("gpuProcMem", @"\GPU Process Memory(*)\Dedicated Usage");

        // Prime the query so the first real sample already yields rates.
        Native.PdhCollectQueryData(_query);
    }

    private void AddSingle(string key, string path)
    {
        uint status = Native.PdhAddEnglishCounterW(_query, path, IntPtr.Zero, out IntPtr handle);
        _singles[key] = new Counter(handle, status == 0);
    }

    private void AddArray(string key, string path)
    {
        uint status = Native.PdhAddEnglishCounterW(_query, path, IntPtr.Zero, out IntPtr handle);
        _arrays[key] = new Counter(handle, status == 0);
    }

    public void Collect()
    {
        if (_open) Native.PdhCollectQueryData(_query);
    }

    public double ReadSingle(string key)
    {
        if (!_open || !_singles.TryGetValue(key, out Counter counter) || !counter.Ok) return 0;
        uint status = Native.PdhGetFormattedCounterValue(counter.Handle, PDH_FMT_DOUBLE | PDH_FMT_NOCAP100, out _, out Native.PDH_FMT_COUNTERVALUE value);
        if (status != 0) return 0;
        if (value.CStatus != 0 && value.CStatus != 1) return 0;
        double d = value.DoubleValue;
        return double.IsFinite(d) ? d : 0;
    }

    public List<(string Name, double Value)> ReadArray(string key)
    {
        var result = new List<(string, double)>();
        if (!_open || !_arrays.TryGetValue(key, out Counter counter) || !counter.Ok) return result;
        uint format = PDH_FMT_DOUBLE | PDH_FMT_NOCAP100;
        uint size = 0;
        uint count = 0;
        uint status = Native.PdhGetFormattedCounterArrayW(counter.Handle, format, ref size, ref count, IntPtr.Zero);
        if (count == 0 || size == 0 || (status != PDH_MORE_DATA && status != 0)) return result;

        IntPtr buffer = Marshal.AllocHGlobal((int)size);
        try
        {
            status = Native.PdhGetFormattedCounterArrayW(counter.Handle, format, ref size, ref count, buffer);
            if (status != 0) return result;
            int stride = Marshal.SizeOf<Native.PDH_FMT_COUNTERVALUE_ITEM_W>();
            for (int i = 0; i < count; i++)
            {
                var item = Marshal.PtrToStructure<Native.PDH_FMT_COUNTERVALUE_ITEM_W>(buffer + i * stride);
                if (item.szName == IntPtr.Zero) continue;
                uint cs = item.FmtValue.CStatus;
                if (cs != 0 && cs != 1) continue;
                double d = item.FmtValue.DoubleValue;
                if (!double.IsFinite(d)) continue;
                string name = Marshal.PtrToStringUni(item.szName) ?? "";
                if (name.Length > 0) result.Add((name, d));
            }
        }
        finally
        {
            Marshal.FreeHGlobal(buffer);
        }
        return result;
    }

    public void Dispose()
    {
        if (_open) Native.PdhCloseQuery(_query);
    }
}
