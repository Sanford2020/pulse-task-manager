using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.Win32;

namespace PulseAgent;

public sealed class GpuAdapterInfo
{
    public string Name { get; set; } = "";
    public string Vendor { get; set; } = "";
    public string DriverVersion { get; set; } = "";
    public ulong VramTotal { get; set; }
    public bool IsVirtual { get; set; }
}

public sealed class GpuSample
{
    public string Name { get; set; } = "未检测到 GPU";
    public double Util { get; set; }
    public double MemUsed { get; set; }
    public double MemTotal { get; set; }
    public double? Temp { get; set; }
    public double? Power { get; set; }
    public double? PowerLimit { get; set; }
    public double? ClockCore { get; set; }
    public double? ClockMem { get; set; }
    public double? Fan { get; set; }
    public string Source { get; set; } = "none";
    public bool NvidiaAvailable { get; set; }
}

/// <summary>
/// GPU telemetry: NVML (in-process, no subprocess) for NVIDIA sensors and Windows registry for adapter metadata.
/// Utilization fallback comes from PDH GPU Engine counters in the agent.
/// </summary>
public sealed class GpuMonitor : IDisposable
{
    private static readonly Regex VirtualRegex = new("virtual|remote|basic display|oray|gameviewer|raylink|rayvision|parsec|idd|citrix|vmware|hyper-v|mirage|indirect display", RegexOptions.IgnoreCase | RegexOptions.Compiled);

    [StructLayout(LayoutKind.Sequential)]
    private struct NvmlMemory { public ulong Total; public ulong Free; public ulong Used; }

    [StructLayout(LayoutKind.Sequential)]
    private struct NvmlUtilization { public uint Gpu; public uint Memory; }

    [DllImport("nvml.dll", EntryPoint = "nvmlInit_v2")]
    private static extern int NvmlInit();

    [DllImport("nvml.dll", EntryPoint = "nvmlShutdown")]
    private static extern int NvmlShutdown();

    [DllImport("nvml.dll", EntryPoint = "nvmlDeviceGetCount_v2")]
    private static extern int NvmlDeviceGetCount(out uint count);

    [DllImport("nvml.dll", EntryPoint = "nvmlDeviceGetHandleByIndex_v2")]
    private static extern int NvmlDeviceGetHandleByIndex(uint index, out IntPtr device);

    [DllImport("nvml.dll", EntryPoint = "nvmlDeviceGetName", CharSet = CharSet.Ansi)]
    private static extern int NvmlDeviceGetName(IntPtr device, StringBuilder name, uint length);

    [DllImport("nvml.dll", EntryPoint = "nvmlDeviceGetMemoryInfo")]
    private static extern int NvmlDeviceGetMemoryInfo(IntPtr device, out NvmlMemory memory);

    [DllImport("nvml.dll", EntryPoint = "nvmlDeviceGetUtilizationRates")]
    private static extern int NvmlDeviceGetUtilizationRates(IntPtr device, out NvmlUtilization utilization);

    [DllImport("nvml.dll", EntryPoint = "nvmlDeviceGetTemperature")]
    private static extern int NvmlDeviceGetTemperature(IntPtr device, uint sensorType, out uint temperature);

    [DllImport("nvml.dll", EntryPoint = "nvmlDeviceGetPowerUsage")]
    private static extern int NvmlDeviceGetPowerUsage(IntPtr device, out uint milliwatts);

    [DllImport("nvml.dll", EntryPoint = "nvmlDeviceGetPowerManagementLimit")]
    private static extern int NvmlDeviceGetPowerManagementLimit(IntPtr device, out uint milliwatts);

    [DllImport("nvml.dll", EntryPoint = "nvmlDeviceGetClockInfo")]
    private static extern int NvmlDeviceGetClockInfo(IntPtr device, uint clockType, out uint mhz);

    [DllImport("nvml.dll", EntryPoint = "nvmlDeviceGetFanSpeed")]
    private static extern int NvmlDeviceGetFanSpeed(IntPtr device, out uint percent);

    private readonly object _lock = new();
    private readonly CancellationTokenSource _cts = new();
    private readonly List<GpuAdapterInfo> _adapters = new();

    private IntPtr _device;
    private bool _nvmlReady;
    private bool _nvmlTried;
    private string _name = "";
    private double _util;
    private double _memUsed;
    private double _memTotal;
    private double? _temp;
    private double? _power;
    private double? _powerLimit;
    private double? _clockCore;
    private double? _clockMem;
    private double? _fan;

    public GpuMonitor()
    {
        _adapters = DiscoverAdapters();
        TryInitNvml();
        RefreshNvml();
        _ = Task.Run(LoopAsync);
    }

    public List<GpuAdapterInfo> Adapters
    {
        get
        {
            lock (_lock)
            {
                var list = _adapters.Select(Clone).ToList();
                if (_nvmlReady && _name.Length > 0 && list.All(a => !a.Name.Equals(_name, StringComparison.OrdinalIgnoreCase)))
                {
                    list.Insert(0, new GpuAdapterInfo { Name = _name, Vendor = "NVIDIA", VramTotal = (ulong)Math.Max(0, _memTotal), IsVirtual = false });
                }
                return list;
            }
        }
    }

    private static GpuAdapterInfo Clone(GpuAdapterInfo a) => new()
    {
        Name = a.Name, Vendor = a.Vendor, DriverVersion = a.DriverVersion, VramTotal = a.VramTotal, IsVirtual = a.IsVirtual
    };

    public GpuAdapterInfo PrimaryAdapter()
    {
        lock (_lock)
        {
            if (_nvmlReady && _name.Length > 0)
            {
                var known = _adapters.FirstOrDefault(a => a.Name.Equals(_name, StringComparison.OrdinalIgnoreCase));
                return new GpuAdapterInfo
                {
                    Name = _name,
                    Vendor = "NVIDIA",
                    DriverVersion = known?.DriverVersion ?? "",
                    VramTotal = _memTotal > 0 ? (ulong)_memTotal : known?.VramTotal ?? 0,
                    IsVirtual = false
                };
            }
            if (_adapters.Count == 0) return new GpuAdapterInfo { Name = "未检测到 GPU" };
            var real = _adapters.Where(a => !a.IsVirtual).ToList();
            var pool = real.Count > 0 ? real : _adapters;
            return Clone(pool.OrderByDescending(a => Score(a)).First());
        }
    }

    private static int Score(GpuAdapterInfo a)
    {
        int score = 0;
        string n = a.Name.ToLowerInvariant();
        if (n.Contains("nvidia") || n.Contains("geforce") || n.Contains("rtx") || n.Contains("gtx")) score += 10000;
        else if (n.Contains("amd") || n.Contains("radeon")) score += 9000;
        else if (n.Contains("intel")) score += 8000;
        return score + (int)Math.Min(a.VramTotal / (1024 * 1024), 5000);
    }

    private static List<GpuAdapterInfo> DiscoverAdapters()
    {
        var list = new List<GpuAdapterInfo>();
        try
        {
            const string clsPath = @"SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}";
            using var cls = Registry.LocalMachine.OpenSubKey(clsPath);
            if (cls == null) return list;
            foreach (string sub in cls.GetSubKeyNames())
            {
                if (sub.Length != 4 || !sub.All(char.IsDigit)) continue;
                try
                {
                    using var k = cls.OpenSubKey(sub);
                    if (k == null) continue;
                    string desc = (k.GetValue("DriverDesc") as string ?? "").Trim();
                    if (desc.Length == 0) continue;
                    string vendor = (k.GetValue("ProviderName") as string ?? "").Trim();
                    string driver = (k.GetValue("DriverVersion") as string ?? "").Trim();
                    ulong vram = 0;
                    object? raw = k.GetValue("HardwareInformation.qwMemorySize");
                    if (raw is byte[] bytes && bytes.Length >= 8) vram = BitConverter.ToUInt64(bytes, 0);
                    else if (raw is long l) vram = (ulong)l;
                    else if (raw is int i) vram = (uint)i;
                    bool virt = VirtualRegex.IsMatch(desc) || VirtualRegex.IsMatch(vendor);
                    list.Add(new GpuAdapterInfo { Name = desc, Vendor = vendor, DriverVersion = driver, VramTotal = vram, IsVirtual = virt });
                }
                catch { }
            }
        }
        catch { }
        return list;
    }

    private void TryInitNvml()
    {
        if (_nvmlTried) return;
        _nvmlTried = true;
        try
        {
            if (NvmlInit() != 0) return;
            if (NvmlDeviceGetCount(out uint count) != 0 || count == 0) return;
            if (NvmlDeviceGetHandleByIndex(0, out IntPtr dev) != 0 || dev == IntPtr.Zero) return;
            _device = dev;
            var sb = new StringBuilder(96);
            if (NvmlDeviceGetName(dev, sb, (uint)sb.Capacity) == 0) _name = sb.ToString();
            if (NvmlDeviceGetMemoryInfo(dev, out NvmlMemory mem) == 0) _memTotal = mem.Total;
            _nvmlReady = true;
        }
        catch
        {
            _nvmlReady = false;
        }
    }

    private static double? NullIfBad(int status, double value) => status == 0 ? value : null;

    private void RefreshNvml()
    {
        if (!_nvmlReady) return;
        try
        {
            double util = 0, memUsed = 0, memTotal = _memTotal;
            double? temp = null, power = null, powerLimit = null, clockCore = null, clockMem = null, fan = null;
            if (NvmlDeviceGetMemoryInfo(_device, out NvmlMemory mem) == 0) { memUsed = mem.Used; memTotal = mem.Total; }
            if (NvmlDeviceGetUtilizationRates(_device, out NvmlUtilization u) == 0) util = u.Gpu;
            int st = NvmlDeviceGetTemperature(_device, 0, out uint t); if (st == 0) temp = t;
            st = NvmlDeviceGetPowerUsage(_device, out uint mw); if (st == 0) power = mw / 1000.0;
            st = NvmlDeviceGetPowerManagementLimit(_device, out uint limit); if (st == 0) powerLimit = limit / 1000.0;
            st = NvmlDeviceGetClockInfo(_device, 0, out uint cg); if (st == 0) clockCore = cg;
            st = NvmlDeviceGetClockInfo(_device, 2, out uint cm); if (st == 0) clockMem = cm;
            st = NvmlDeviceGetFanSpeed(_device, out uint f); if (st == 0) fan = f;
            lock (_lock)
            {
                _util = Clamp(util, 0, 100);
                _memUsed = memUsed;
                _memTotal = memTotal;
                _temp = temp;
                _power = power;
                _powerLimit = powerLimit;
                _clockCore = clockCore;
                _clockMem = clockMem;
                _fan = fan;
            }
        }
        catch { }
    }

    private async Task LoopAsync()
    {
        while (!_cts.IsCancellationRequested)
        {
            try { await Task.Delay(1200, _cts.Token).ConfigureAwait(false); } catch { break; }
            if (_nvmlReady) RefreshNvml();
        }
    }

    private static double Clamp(double v, double min, double max) => v < min ? min : v > max ? max : v;

    public GpuSample Sample()
    {
        lock (_lock)
        {
            if (_nvmlReady)
            {
                return new GpuSample
                {
                    Name = _name, Util = _util, MemUsed = _memUsed, MemTotal = _memTotal,
                    Temp = _temp, Power = _power, PowerLimit = _powerLimit, ClockCore = _clockCore, ClockMem = _clockMem, Fan = _fan,
                    Source = "nvml", NvidiaAvailable = true
                };
            }
            var primary = PrimaryAdapter();
            return new GpuSample
            {
                Name = primary.Name, MemTotal = primary.VramTotal, Source = primary.Name == "未检测到 GPU" ? "none" : "pdh", NvidiaAvailable = false
            };
        }
    }

    public void Dispose()
    {
        _cts.Cancel();
        _cts.Dispose();
        if (_nvmlReady)
        {
            try { NvmlShutdown(); } catch { }
        }
    }
}
