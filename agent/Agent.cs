using System.Collections.Concurrent;
using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Win32;

namespace PulseAgent;

public sealed class OsStatic
{
    public string Name { get; set; } = "";
    public string Version { get; set; } = "";
    public string Build { get; set; } = "";
    public string Arch { get; set; } = "";
    public string InstallDate { get; set; } = "";
}

public sealed class CpuStatic
{
    public string Name { get; set; } = "";
    public string Manufacturer { get; set; } = "";
    public int PhysicalCores { get; set; }
    public int LogicalCores { get; set; }
    public int MaxSpeedMhz { get; set; }
}

public sealed class GpuStatic
{
    public string Name { get; set; } = "";
    public string Vendor { get; set; } = "";
    public string DriverVersion { get; set; } = "";
    public ulong VramTotal { get; set; }
    public bool IsVirtual { get; set; }
}

public sealed class BoardStatic
{
    public string Manufacturer { get; set; } = "";
    public string Product { get; set; } = "";
    public string Version { get; set; } = "";
}

public sealed class BiosStatic
{
    public string Vendor { get; set; } = "";
    public string Version { get; set; } = "";
    public string Date { get; set; } = "";
}

public sealed class DiskStatic
{
    public string Name { get; set; } = "";
    public string Label { get; set; } = "";
    public string FileSystem { get; set; } = "";
    public long Total { get; set; }
    public long Free { get; set; }
    public long Used { get; set; }
    public double Percent { get; set; }
    public string DriveType { get; set; } = "";
}

public sealed class StaticInfo
{
    public string Hostname { get; set; } = "";
    public string User { get; set; } = "";
    public bool IsAdmin { get; set; }
    public string AppVersion { get; set; } = "1.0.1";
    public int AgentPid { get; set; }
    public OsStatic Os { get; set; } = new();
    public CpuStatic Cpu { get; set; } = new();
    public ulong MemoryTotal { get; set; }
    public GpuStatic PrimaryGpu { get; set; } = new();
    public List<GpuStatic> Gpus { get; set; } = new();
    public BoardStatic Board { get; set; } = new();
    public BiosStatic Bios { get; set; } = new();
    public double BootTime { get; set; }
    public List<AdapterStat> NetworkAdapters { get; set; } = new();
    public List<DiskStatic> Disks { get; set; } = new();
}

public sealed class Agent : IDisposable
{
    private const int SeriesLength = 90;
    private static readonly bool DebugProfile = Environment.GetEnvironmentVariable("PULSE_DEBUG") == "1";

    private static readonly Regex GpuEngineRegex = new(@"^pid_(\d+)_.*luid_(0x[0-9a-fA-F]+_0x[0-9a-fA-F]+)_.*engtype_(.+)$", RegexOptions.Compiled);
    private static readonly Regex GpuPidRegex = new(@"^pid_(\d+)_", RegexOptions.Compiled);
    private static readonly Regex GpuLuidRegex = new(@"luid_(0x[0-9a-fA-F]+_0x[0-9a-fA-F]+)", RegexOptions.Compiled);
    private static readonly Regex VirtualGpuRegex = new("virtual|remote|basic render|basic display|oray|gameviewer|raylink|rayvision|parsec|idd|mirage|citrix", RegexOptions.IgnoreCase | RegexOptions.Compiled);

    private readonly object _snapLock = new();
    private readonly object _connLock = new();

    private readonly int _logical;
    private readonly int _physical;
    private readonly GpuMonitor _gpu;
    private readonly PdhCollector _pdh;
    private readonly ProcessCollector _processes;
    private readonly NetworkCollector _network;
    private readonly StartupManager _startup;
    private readonly List<DxgiAdapterInfo> _dxgiAdapters;

    private readonly ConcurrentDictionary<int, long> _suspended = new();
    private readonly ConcurrentDictionary<int, long> _eco = new();
    private readonly Dictionary<int, int> _connCounts = new();
    private double _lastConnTs;

    private double[] _prevIdle = Array.Empty<double>();
    private double[] _prevKernel = Array.Empty<double>();
    private double[] _prevUser = Array.Empty<double>();
    private long _lastTs;

    private readonly Dictionary<string, List<double>> _series = new()
    {
        ["cpu"] = new(), ["mem"] = new(), ["gpu"] = new(), ["diskRead"] = new(), ["diskWrite"] = new(),
        ["diskActive"] = new(), ["netRx"] = new(), ["netTx"] = new()
    };

    public StaticInfo StaticInfo { get; private set; } = new();

    public Agent()
    {
        _logical = Math.Max(1, Environment.ProcessorCount);
        _physical = CountPhysicalCores();
        StaticInfo = new StaticInfo { IsAdmin = CheckAdmin(), AgentPid = Environment.ProcessId };

        _gpu = new GpuMonitor();
        _dxgiAdapters = DxgiProbe.Enumerate();
        if (DebugProfile) Console.Error.WriteLine("DXGI " + string.Join(" | ", _dxgiAdapters.Select(a => $"{a.LuidKey}={a.Name}(0x{a.VendorId:X}) {a.DedicatedVideoMemory / 1048576}MB sw={a.IsSoftware}")));
        _pdh = new PdhCollector();
        _processes = new ProcessCollector(_logical);
        _network = new NetworkCollector();
        _startup = new StartupManager(() => StaticInfo.IsAdmin);

        // Seed CPU deltas.
        var ticks = ReadCoreTicks();
        _prevIdle = ticks.Idle;
        _prevKernel = ticks.Kernel;
        _prevUser = ticks.User;
        _processes.Seed();
        _network.Collect(0);
        _lastTs = Stopwatch.GetTimestamp();

        StaticInfo = BuildStaticInfo();
    }

    public void Dispose()
    {
        _gpu.Dispose();
        _pdh.Dispose();
    }

    private static bool CheckAdmin()
    {
        if (!Native.OpenProcessToken(Native.GetCurrentProcess(), Native.TOKEN_QUERY, out IntPtr token)) return false;
        try
        {
            Native.GetTokenInformation(token, 20, IntPtr.Zero, 0, out int len);
            if (len <= 0) return false;
            IntPtr buf = Marshal.AllocHGlobal(len);
            try
            {
                if (!Native.GetTokenInformation(token, 20, buf, len, out _)) return false;
                return Marshal.ReadInt32(buf, 0) != 0;
            }
            finally { Marshal.FreeHGlobal(buf); }
        }
        finally { Native.CloseHandle(token); }
    }

    private static string ReadRegString(RegistryKey? key, string name)
    {
        try { return (key?.GetValue(name) as string ?? "").Trim(); } catch { return ""; }
    }

    private static int CountPhysicalCores()
    {
        try
        {
            int len = 0;
            Native.GetLogicalProcessorInformation(IntPtr.Zero, ref len);
            if (len <= 0) return Environment.ProcessorCount;
            IntPtr buffer = Marshal.AllocHGlobal(len);
            try
            {
                if (!Native.GetLogicalProcessorInformation(buffer, ref len)) return Environment.ProcessorCount;
                int stride = IntPtr.Size == 8 ? 32 : 16;
                int count = 0;
                for (int offset = 0; offset + stride <= len; offset += stride)
                {
                    int relationship = Marshal.ReadInt32(buffer, offset + IntPtr.Size);
                    if (relationship == 0) count++;
                }
                return count > 0 ? count : Environment.ProcessorCount;
            }
            finally { Marshal.FreeHGlobal(buffer); }
        }
        catch { return Environment.ProcessorCount; }
    }

    private StaticInfo BuildStaticInfo()
    {
        var info = new StaticInfo
        {
            Hostname = Environment.MachineName,
            User = Environment.UserName,
            IsAdmin = StaticInfo.IsAdmin,
            AgentPid = Environment.ProcessId,
            AppVersion = "1.0.1",
            BootTime = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() - (long)Native.GetTickCount64()
        };

        try
        {
            using var cv = Registry.LocalMachine.OpenSubKey(@"SOFTWARE\Microsoft\Windows NT\CurrentVersion");
            string product = ReadRegString(cv, "ProductName");
            string display = ReadRegString(cv, "DisplayVersion");
            string buildNumber = ReadRegString(cv, "CurrentBuildNumber");
            int ubr = 0;
            try { ubr = Convert.ToInt32(cv?.GetValue("UBR") ?? 0); } catch { }
            if (int.TryParse(buildNumber, out int bn) && bn >= 22000 && product.Contains("Windows 10"))
                product = product.Replace("Windows 10", "Windows 11");
            if (product.Length == 0) product = "Windows";
            info.Os = new OsStatic
            {
                Name = product,
                Version = display.Length > 0 ? display : Environment.OSVersion.Version.ToString(),
                Build = ubr > 0 ? $"{buildNumber}.{ubr}" : buildNumber,
                Arch = RuntimeInformation.OSArchitecture.ToString(),
                InstallDate = ""
            };
            try
            {
                long install = Convert.ToInt64(cv?.GetValue("InstallTime") ?? 0L);
                if (install > 0) info.Os.InstallDate = DateTimeOffset.FromUnixTimeSeconds(install).ToString("yyyy-MM-dd");
            }
            catch { }
        }
        catch { info.Os = new OsStatic { Name = "Windows", Arch = "X64" }; }

        string cpuName = "", vendorId = "";
        int maxMhz = 0;
        try
        {
            using var ck = Registry.LocalMachine.OpenSubKey(@"HARDWARE\DESCRIPTION\System\CentralProcessor\0");
            cpuName = Regex.Replace(ReadRegString(ck, "ProcessorNameString"), @"\s+", " ").Trim();
            vendorId = ReadRegString(ck, "Identifier");
            try { maxMhz = Convert.ToInt32(ck?.GetValue("~MHz") ?? 0); } catch { }
        }
        catch { }
        string manufacturer = vendorId.Contains("Intel", StringComparison.OrdinalIgnoreCase) ? "Intel"
            : vendorId.Contains("AMD", StringComparison.OrdinalIgnoreCase) ? "AMD"
            : vendorId.Length > 0 ? vendorId : "Unknown";
        var (_, powerMax) = ReadFrequency();
        if (powerMax > maxMhz) maxMhz = powerMax;
        info.Cpu = new CpuStatic { Name = cpuName.Length > 0 ? cpuName : "Unknown CPU", Manufacturer = manufacturer, PhysicalCores = _physical, LogicalCores = _logical, MaxSpeedMhz = maxMhz };

        try
        {
            var ms = new Native.MEMORYSTATUSEX { dwLength = (uint)Marshal.SizeOf<Native.MEMORYSTATUSEX>() };
            if (Native.GlobalMemoryStatusEx(ref ms)) info.MemoryTotal = ms.ullTotalPhys;
        }
        catch { }

        try
        {
            info.Gpus = _gpu.Adapters.Select(a => new GpuStatic { Name = a.Name, Vendor = a.Vendor, DriverVersion = a.DriverVersion, VramTotal = a.VramTotal, IsVirtual = a.IsVirtual }).ToList();
            var primary = _gpu.PrimaryAdapter();
            info.PrimaryGpu = new GpuStatic { Name = primary.Name, Vendor = primary.Vendor, DriverVersion = primary.DriverVersion, VramTotal = primary.VramTotal, IsVirtual = primary.IsVirtual };
        }
        catch { }

        try
        {
            using var bk = Registry.LocalMachine.OpenSubKey(@"HARDWARE\DESCRIPTION\System\BIOS");
            string bbMfg = ReadRegString(bk, "BaseBoardManufacturer");
            string sysMfg = ReadRegString(bk, "SystemManufacturer");
            info.Board = new BoardStatic
            {
                Manufacturer = bbMfg.Length > 0 ? bbMfg : sysMfg,
                Product = ReadRegString(bk, "BaseBoardProduct").Length > 0 ? ReadRegString(bk, "BaseBoardProduct") : ReadRegString(bk, "SystemProductName"),
                Version = ReadRegString(bk, "SystemVersion")
            };
            info.Bios = new BiosStatic
            {
                Vendor = ReadRegString(bk, "BIOSVendor"),
                Version = ReadRegString(bk, "BIOSVersion"),
                Date = ReadRegString(bk, "BIOSReleaseDate")
            };
        }
        catch { }

        try { info.NetworkAdapters = _network.StaticAdapters(); } catch { }
        try
        {
            var disks = new List<DiskStatic>();
            foreach (var drive in DriveInfo.GetDrives())
            {
                try
                {
                    if (!drive.IsReady) continue;
                    if (drive.DriveType != DriveType.Fixed && drive.DriveType != DriveType.Removable) continue;
                    long total = drive.TotalSize;
                    long free = drive.TotalFreeSpace;
                    if (total <= 0) continue;
                    string label = "";
                    try { label = drive.VolumeLabel ?? ""; } catch { }
                    string fs = "";
                    try { fs = drive.DriveFormat ?? ""; } catch { }
                    disks.Add(new DiskStatic
                    {
                        Name = drive.Name.TrimEnd('\\'),
                        Label = label,
                        FileSystem = fs,
                        Total = total,
                        Free = free,
                        Used = total - free,
                        Percent = Math.Round(100.0 * (total - free) / total, 1),
                        DriveType = drive.DriveType.ToString()
                    });
                }
                catch { }
            }
            info.Disks = disks.OrderBy(d => d.Name).ToList();
        }
        catch { }
        return info;
    }

    private sealed class CoreTicks
    {
        public double[] Idle = Array.Empty<double>();
        public double[] Kernel = Array.Empty<double>();
        public double[] User = Array.Empty<double>();
    }

    private CoreTicks ReadCoreTicks()
    {
        try
        {
            int count = _logical;
            int size = count * 48;
            IntPtr buffer = Marshal.AllocHGlobal(size);
            try
            {
                int status = Native.NtQuerySystemInformation(8, buffer, size, out _);
                if (status == 0)
                {
                    var result = new CoreTicks { Idle = new double[count], Kernel = new double[count], User = new double[count] };
                    for (int i = 0; i < count; i++)
                    {
                        IntPtr p = buffer + i * 48;
                        result.Idle[i] = Marshal.ReadInt64(p, 0);
                        result.Kernel[i] = Marshal.ReadInt64(p, 8);
                        result.User[i] = Marshal.ReadInt64(p, 16);
                    }
                    return result;
                }
            }
            finally { Marshal.FreeHGlobal(buffer); }
        }
        catch { }

        if (Native.GetSystemTimes(out Native.FILETIME idle, out Native.FILETIME kernel, out Native.FILETIME user))
        {
            return new CoreTicks
            {
                Idle = new[] { (double)idle.ToUInt64() },
                Kernel = new[] { (double)kernel.ToUInt64() },
                User = new[] { (double)user.ToUInt64() }
            };
        }
        return new CoreTicks { Idle = new double[_logical], Kernel = new double[_logical], User = new double[_logical] };
    }

    private (double avgCurrent, int max) ReadFrequency()
    {
        try
        {
            int count = _logical;
            int size = count * 24;
            IntPtr buffer = Marshal.AllocHGlobal(size);
            try
            {
                int status = Native.CallNtPowerInformation(11, IntPtr.Zero, 0, buffer, size);
                if (status == 0)
                {
                    double sum = 0;
                    int max = 0;
                    for (int i = 0; i < count; i++)
                    {
                        IntPtr p = buffer + i * 24;
                        int maxMhz = Marshal.ReadInt32(p, 4);
                        int curMhz = Marshal.ReadInt32(p, 8);
                        if (maxMhz > max) max = maxMhz;
                        if (curMhz > 0) sum += curMhz;
                    }
                    return (count > 0 ? sum / count : 0, max);
                }
            }
            finally { Marshal.FreeHGlobal(buffer); }
        }
        catch { }
        return (0, 0);
    }

    private static ulong Clamp(double v, double min, double max) => (ulong)Math.Clamp(v, min, max);

    public object CollectSnapshot()
    {
        lock (_snapLock)
        {
            long nowTs = Stopwatch.GetTimestamp();
            double elapsed = (nowTs - _lastTs) / (double)Stopwatch.Frequency;
            _lastTs = nowTs;
            if (elapsed <= 0.02) elapsed = 0.5;

            long profStart = Stopwatch.GetTimestamp();
            long lapTs = profStart;
            var prof = new List<string>();
            double Lap(string name)
            {
                long n = Stopwatch.GetTimestamp();
                double ms = (n - lapTs) * 1000.0 / Stopwatch.Frequency;
                lapTs = n;
                if (DebugProfile && ms >= 2) prof.Add($"{name}={ms:F0}");
                return ms;
            }

            double[] perCore;
            double totalCpu, userPct, kernelPct;
            var ticks = ReadCoreTicks();
            int cores = Math.Min(ticks.Idle.Length, _logical);
            perCore = new double[cores];
            if (_prevIdle.Length != ticks.Idle.Length)
            {
                _prevIdle = ticks.Idle;
                _prevKernel = ticks.Kernel;
                _prevUser = ticks.User;
            }
            double sumIdle = 0, sumKernel = 0, sumUser = 0;
            for (int i = 0; i < cores; i++)
            {
                double dIdle = ticks.Idle[i] - _prevIdle[i];
                double dKernel = ticks.Kernel[i] - _prevKernel[i];
                double dUser = ticks.User[i] - _prevUser[i];
                double dTotal = dKernel + dUser;
                double usage = dTotal > 0 ? 100.0 * (1.0 - dIdle / dTotal) : 0;
                perCore[i] = Math.Round(Math.Clamp(usage, 0, 100), 1);
                sumIdle += dIdle;
                sumKernel += dKernel;
                sumUser += dUser;
            }
            _prevIdle = ticks.Idle;
            _prevKernel = ticks.Kernel;
            _prevUser = ticks.User;
            double sumTotal = sumKernel + sumUser;
            totalCpu = sumTotal > 0 ? Math.Clamp(100.0 * (1.0 - sumIdle / sumTotal), 0, 100) : 0;
            userPct = sumTotal > 0 ? Math.Clamp(100.0 * sumUser / sumTotal, 0, 100) : 0;
            kernelPct = sumTotal > 0 ? Math.Clamp(100.0 * (sumTotal - sumIdle - sumUser) / sumTotal, 0, 100) : 0;
            var (avgFreq, maxFreq) = ReadFrequency();
            Lap("cpu");

            // Memory
            ulong memTotal = 0, memAvailable = 0, memUsed = 0, cached = 0, committed = 0, commitLimit = 0, pagedPool = 0, nonPagedPool = 0;
            try
            {
                var ms = new Native.MEMORYSTATUSEX { dwLength = (uint)Marshal.SizeOf<Native.MEMORYSTATUSEX>() };
                if (Native.GlobalMemoryStatusEx(ref ms))
                {
                    memTotal = ms.ullTotalPhys;
                    memAvailable = ms.ullAvailPhys;
                    memUsed = memTotal > memAvailable ? memTotal - memAvailable : 0;
                }
                var pi = new Native.PERFORMANCE_INFORMATION { cb = (uint)Marshal.SizeOf<Native.PERFORMANCE_INFORMATION>() };
                if (Native.GetPerformanceInfo(out pi, pi.cb))
                {
                    ulong page = (ulong)pi.PageSize;
                    cached = (ulong)pi.SystemCache * page;
                    committed = (ulong)pi.CommitTotal * page;
                    commitLimit = (ulong)pi.CommitLimit * page;
                    pagedPool = (ulong)pi.KernelPaged * page;
                    nonPagedPool = (ulong)pi.KernelNonpaged * page;
                }
            }
            catch { }
            double memPct = memTotal > 0 ? 100.0 * memUsed / memTotal : 0;
            Lap("mem");

            // Disk / queue
            double diskRead = 0, diskWrite = 0, diskActive = 0, diskQueue = 0, cpuQueue = 0;
            try
            {
                _pdh.Collect();
                diskRead = Math.Max(0, _pdh.ReadSingle("diskRead"));
                diskWrite = Math.Max(0, _pdh.ReadSingle("diskWrite"));
                double idlePct = Math.Clamp(_pdh.ReadSingle("diskIdle"), 0, 100);
                diskActive = Math.Clamp(100.0 - idlePct, 0, 100);
                diskQueue = Math.Max(0, _pdh.ReadSingle("diskQueue"));
                cpuQueue = Math.Max(0, _pdh.ReadSingle("cpuQueue"));
            }
            catch { }

            Lap("pdh");

            // GPU counters (per adapter via LUID, per process via pid)
            var gpuByPid = new Dictionary<int, double>();
            var gpuMemByPid = new Dictionary<int, double>();
            var pdhAdapterUtil = new Dictionary<string, double>(StringComparer.OrdinalIgnoreCase);
            var pdhAdapterMem = new Dictionary<string, double>(StringComparer.OrdinalIgnoreCase);
            double pdhGpuUtil = 0, pdhGpuMem = 0;
            try
            {
                var engines = _pdh.ReadArray("gpuEngine");
                if (engines.Count > 0)
                {
                    var engineGroups = new Dictionary<string, double>(StringComparer.OrdinalIgnoreCase);
                    foreach (var (name, value) in engines)
                    {
                        if (value <= 0) continue;
                        Match m = GpuEngineRegex.Match(name);
                        if (!m.Success) continue;
                        int pid = int.TryParse(m.Groups[1].Value, out int p) ? p : 0;
                        string luid = "luid_" + m.Groups[2].Value;
                        string key = luid + "|" + m.Groups[3].Value;
                        engineGroups[key] = engineGroups.TryGetValue(key, out double existing) ? existing + value : value;
                        if (pid > 0) gpuByPid[pid] = (gpuByPid.TryGetValue(pid, out double cur) ? cur : 0) + value;
                    }
                    if (engineGroups.Count > 0) pdhGpuUtil = Math.Clamp(engineGroups.Values.Max(), 0, 100);
                    foreach (var kv in engineGroups)
                    {
                        int bar = kv.Key.IndexOf('|');
                        string luid = bar > 0 ? kv.Key.Substring(0, bar) : kv.Key;
                        double clamped = Math.Clamp(kv.Value, 0, 100);
                        pdhAdapterUtil[luid] = Math.Max(pdhAdapterUtil.TryGetValue(luid, out double cur) ? cur : 0, clamped);
                    }
                    foreach (int pid in gpuByPid.Keys.ToList()) gpuByPid[pid] = Math.Min(100, gpuByPid[pid]);
                }
                var adapterMem = _pdh.ReadArray("gpuMem");
                foreach (var (name, value) in adapterMem)
                {
                    if (value <= 0) continue;
                    pdhGpuMem += value;
                    Match lm = GpuLuidRegex.Match(name);
                    if (lm.Success)
                    {
                        string luid = "luid_" + lm.Groups[1].Value;
                        pdhAdapterMem[luid] = (pdhAdapterMem.TryGetValue(luid, out double cur) ? cur : 0) + value;
                    }
                }
                var procMem = _pdh.ReadArray("gpuProcMem");
                foreach (var (name, value) in procMem)
                {
                    if (value <= 0) continue;
                    Match m = GpuPidRegex.Match(name);
                    if (!m.Success) continue;
                    int pid = int.TryParse(m.Groups[1].Value, out int p) ? p : 0;
                    if (pid > 0) gpuMemByPid[pid] = (gpuMemByPid.TryGetValue(pid, out double cur) ? cur : 0) + value;
                }
                if (DebugProfile)
                    Console.Error.WriteLine($"GPU-ARRAYS engines={engines.Count} adapters={pdhAdapterUtil.Count} adapterMem={adapterMem.Count} procMem={procMem.Count} pdhUtil={pdhGpuUtil:F1} byAdapter=[{string.Join(",", pdhAdapterUtil.Select(kv => kv.Key.Substring(Math.Max(0, kv.Key.Length - 8)) + "=" + kv.Value.ToString("F1")))}]");
            }
            catch { }

            var gpuSample = _gpu.Sample();
            var gpuDevices = new List<Dictionary<string, object?>>();
            foreach (var group in _dxgiAdapters
                .Where(a => !a.IsSoftware && !VirtualGpuRegex.IsMatch(a.Name))
                .GroupBy(a => a.Name.Trim(), StringComparer.OrdinalIgnoreCase))
            {
                // DXGI can expose several stale/duplicate LUID aliases for one adapter; keep the busiest one.
                var da = group.OrderByDescending(a => pdhAdapterUtil.TryGetValue(a.LuidKey, out double u) ? u : 0).First();
                pdhAdapterUtil.TryGetValue(da.LuidKey, out double util);
                pdhAdapterMem.TryGetValue(da.LuidKey, out double mem);
                string vendor = da.VendorId switch { 0x10DE => "NVIDIA", 0x8086 => "Intel", 0x1002 => "AMD", _ => "" };
                gpuDevices.Add(new Dictionary<string, object?>
                {
                    ["name"] = da.Name,
                    ["vendor"] = vendor,
                    ["util"] = Math.Round(Math.Clamp(util, 0, 100), 1),
                    ["memUsed"] = mem,
                    ["memTotal"] = (double)da.DedicatedVideoMemory,
                    ["source"] = "pdh"
                });
            }
            if (gpuSample.Source == "nvml")
            {
                var nv = gpuDevices.FirstOrDefault(d => string.Equals(d["name"] as string, gpuSample.Name, StringComparison.OrdinalIgnoreCase));
                if (nv == null)
                {
                    nv = new Dictionary<string, object?> { ["name"] = gpuSample.Name, ["vendor"] = "NVIDIA", ["memUsed"] = 0d, ["memTotal"] = 0d };
                    gpuDevices.Insert(0, nv);
                }
                double pdhMemForNv = nv["memUsed"] is double dm ? dm : 0;
                double pdhTotalForNv = nv["memTotal"] is double dt ? dt : 0;
                nv["util"] = Math.Round(Math.Clamp(gpuSample.Util, 0, 100), 1);
                nv["memUsed"] = gpuSample.MemUsed > 0 ? gpuSample.MemUsed : pdhMemForNv;
                nv["memTotal"] = gpuSample.MemTotal > 0 ? gpuSample.MemTotal : pdhTotalForNv;
                nv["temp"] = gpuSample.Temp;
                nv["power"] = gpuSample.Power;
                nv["powerLimit"] = gpuSample.PowerLimit;
                nv["clockCore"] = gpuSample.ClockCore;
                nv["clockMem"] = gpuSample.ClockMem;
                nv["fan"] = gpuSample.Fan;
                nv["source"] = "nvml";
            }
            if (gpuDevices.Count == 0)
            {
                gpuDevices.Add(new Dictionary<string, object?>
                {
                    ["name"] = gpuSample.Name,
                    ["vendor"] = "",
                    ["util"] = Math.Round(gpuSample.Source == "nvml" ? gpuSample.Util : pdhGpuUtil, 1),
                    ["memUsed"] = gpuSample.Source == "nvml" ? gpuSample.MemUsed : pdhGpuMem,
                    ["memTotal"] = gpuSample.MemTotal,
                    ["temp"] = gpuSample.Temp,
                    ["power"] = gpuSample.Power,
                    ["powerLimit"] = gpuSample.PowerLimit,
                    ["clockCore"] = gpuSample.ClockCore,
                    ["clockMem"] = gpuSample.ClockMem,
                    ["fan"] = gpuSample.Fan,
                    ["source"] = gpuSample.Source
                });
            }
            var activeGpu = gpuDevices
                .OrderByDescending(d => d.TryGetValue("util", out var uv) ? Convert.ToDouble(uv) : 0)
                .ThenByDescending(d => d.TryGetValue("source", out var sv) && (sv as string) == "nvml")
                .First();
            bool activeIsNvml = activeGpu.TryGetValue("source", out var asv) && (asv as string) == "nvml";
            double gpuUtil = activeGpu.TryGetValue("util", out var au) ? Convert.ToDouble(au) : 0;
            double gpuMemUsed = activeGpu.TryGetValue("memUsed", out var am) ? Convert.ToDouble(am) : 0;
            double gpuMemTotal = activeGpu.TryGetValue("memTotal", out var at) ? Convert.ToDouble(at) : 0;
            string gpuName = activeGpu.TryGetValue("name", out var an) ? (an as string ?? gpuSample.Name) : gpuSample.Name;
            Lap("gpu");

            // Network
            NetworkSnapshot netSnap;
            try { netSnap = _network.Collect(elapsed); }
            catch { netSnap = new NetworkSnapshot(); }
            Lap("net");

            // Connections (every ~2s)
            if (nowTs - _lastConnTs > 2.0 * Stopwatch.Frequency)
            {
                _lastConnTs = nowTs;
                try
                {
                    var conns = ConnectionsCollector.Collect(pid => _processes.GetProcessName(pid));
                    var counts = new Dictionary<int, int>();
                    foreach (var c in conns)
                    {
                        if (c.Pid <= 0 || c.State == "TIME_WAIT" || c.State == "CLOSED" || c.State == "DELETE_TCB") continue;
                        counts[c.Pid] = counts.TryGetValue(c.Pid, out int n) ? n + 1 : 1;
                    }
                    lock (_connLock)
                    {
                        _connCounts.Clear();
                        foreach (var kv in counts) _connCounts[kv.Key] = kv.Value;
                    }
                }
                catch { }
            }
            Dictionary<int, int> connSnapshot;
            lock (_connLock) connSnapshot = new Dictionary<int, int>(_connCounts);
            Lap("conn");

            var processes = _processes.Collect(elapsed, gpuByPid, gpuMemByPid, _suspended, _eco, connSnapshot);
            int threadCount = processes.Sum(p => p.Threads);
            int handleCount = processes.Sum(p => p.Handles);
            Lap("proc");

            // Battery
            bool batteryPresent = false, batteryAc = true, batteryCharging = false;
            int? batteryPercent = null;
            long? batterySecondsLeft = null;
            try
            {
                if (Native.GetSystemPowerStatus(out Native.SYSTEM_POWER_STATUS ps))
                {
                    bool noBattery = (ps.BatteryFlag & 128) != 0 || ps.BatteryFlag == 255;
                    batteryPresent = !noBattery && ps.BatteryLifePercent != 255;
                    batteryAc = ps.ACLineStatus == 1;
                    batteryCharging = (ps.BatteryFlag & 8) != 0;
                    if (batteryPresent) batteryPercent = ps.BatteryLifePercent;
                    if (batteryPresent && ps.BatteryLifeTime > 0 && ps.BatteryLifeTime != uint.MaxValue && !batteryCharging)
                        batterySecondsLeft = ps.BatteryLifeTime;
                }
            }
            catch { }

            AppendSeries("cpu", totalCpu);
            AppendSeries("mem", memPct);
            AppendSeries("gpu", gpuUtil);
            AppendSeries("diskRead", diskRead);
            AppendSeries("diskWrite", diskWrite);
            AppendSeries("diskActive", diskActive);
            AppendSeries("netRx", netSnap.RxBps);
            AppendSeries("netTx", netSnap.TxBps);

            var seriesSnapshot = _series.ToDictionary(k => k.Key, v => new List<double>(v.Value));
            Lap("rest");
            if (DebugProfile)
            {
                double totalMs = (Stopwatch.GetTimestamp() - profStart) * 1000.0 / Stopwatch.Frequency;
                Console.Error.WriteLine($"PROFILE {DateTime.Now:HH:mm:ss.fff} {string.Join(" ", prof)} total={totalMs:F0}ms");
            }

            return new
            {
                ts = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
                uptimeSec = (long)(Native.GetTickCount64() / 1000),
                cpu = new
                {
                    total = Math.Round(totalCpu, 2),
                    perCore,
                    freqMhz = Math.Round(avgFreq),
                    maxFreqMhz = maxFreq,
                    user = Math.Round(userPct, 2),
                    kernel = Math.Round(kernelPct, 2),
                    processCount = processes.Count,
                    threadCount,
                    handleCount,
                    logicalCores = _logical,
                    physicalCores = _physical,
                    queue = Math.Round(cpuQueue, 1)
                },
                mem = new
                {
                    total = memTotal,
                    used = memUsed,
                    available = memAvailable,
                    cached,
                    committed,
                    commitLimit,
                    pagedPool,
                    nonPagedPool,
                    percent = Math.Round(memPct, 2)
                },
                gpu = new
                {
                    name = gpuName,
                    util = Math.Round(Math.Clamp(gpuUtil, 0, 100), 2),
                    memUsed = gpuMemUsed,
                    memTotal = gpuMemTotal,
                    temp = activeIsNvml ? gpuSample.Temp : null,
                    power = activeIsNvml ? gpuSample.Power : null,
                    powerLimit = activeIsNvml ? gpuSample.PowerLimit : null,
                    clockCore = activeIsNvml ? gpuSample.ClockCore : null,
                    clockMem = activeIsNvml ? gpuSample.ClockMem : null,
                    fan = activeIsNvml ? gpuSample.Fan : null,
                    source = activeGpu.TryGetValue("source", out var gpuSource) ? (gpuSource as string ?? gpuSample.Source) : gpuSample.Source,
                    devices = gpuDevices
                },
                disk = new
                {
                    active = Math.Round(diskActive, 2),
                    readBps = Math.Round(diskRead),
                    writeBps = Math.Round(diskWrite),
                    queue = Math.Round(diskQueue, 2)
                },
                net = new
                {
                    rxBps = netSnap.RxBps,
                    txBps = netSnap.TxBps,
                    adapters = netSnap.Adapters
                },
                battery = new
                {
                    present = batteryPresent,
                    percent = batteryPercent,
                    ac = batteryAc,
                    charging = batteryCharging,
                    timeRemainingSec = batterySecondsLeft
                },
                processes,
                system = new
                {
                    processCount = processes.Count,
                    threadCount,
                    handleCount
                },
                series = seriesSnapshot
            };
        }
    }

    private void AppendSeries(string key, double value)
    {
        if (!_series.TryGetValue(key, out var list)) return;
        list.Add(double.IsFinite(value) ? value : 0);
        if (list.Count > SeriesLength) list.RemoveAt(0);
    }

    public List<ConnectionInfo> GetConnections()
    {
        var list = ConnectionsCollector.Collect(pid => _processes.GetProcessName(pid));
        var counts = new Dictionary<int, int>();
        foreach (var c in list)
        {
            if (c.Pid <= 0 || c.State == "TIME_WAIT" || c.State == "CLOSED" || c.State == "DELETE_TCB") continue;
            counts[c.Pid] = counts.TryGetValue(c.Pid, out int n) ? n + 1 : 1;
        }
        lock (_connLock)
        {
            _connCounts.Clear();
            foreach (var kv in counts) _connCounts[kv.Key] = kv.Value;
        }
        return list;
    }

    public object Execute(string action, JsonElement payload)
    {
        if (action == "static") return StaticInfo;
        if (action == "connections-list") return GetConnections();
        if (action == "services-list") return ServicesManager.List();
        if (action == "service-action")
        {
            string name = GetString(payload, "name");
            string op = GetString(payload, "op");
            string? startType = payload.ValueKind == JsonValueKind.Object && payload.TryGetProperty("startType", out var st) && st.ValueKind == JsonValueKind.String ? st.GetString() : null;
            string message = ServicesManager.RunAction(name, op, startType);
            return new { message };
        }
        if (action == "startup-list") return _startup.List();
        if (action == "startup-toggle")
        {
            string id = GetString(payload, "id");
            return _startup.Toggle(id);
        }
        if (action == "detail")
        {
            int pid = GetInt(payload, "pid");
            return _processes.GetDetail(pid);
        }
        if (action == "icons")
        {
            var paths = new List<string>();
            if (payload.ValueKind == JsonValueKind.Object && payload.TryGetProperty("paths", out var arr) && arr.ValueKind == JsonValueKind.Array)
            {
                foreach (var el in arr.EnumerateArray()) { if (el.ValueKind == JsonValueKind.String) paths.Add(el.GetString() ?? ""); }
            }
            return IconProvider.GetIcons(paths);
        }
        if (action == "kill")
        {
            int pid = GetInt(payload, "pid");
            bool tree = GetBool(payload, "tree");
            return KillProcess(pid, tree);
        }
        if (action == "suspend")
        {
            int pid = GetInt(payload, "pid");
            bool resume = GetBool(payload, "resume");
            return SuspendProcess(pid, resume);
        }
        if (action == "priority")
        {
            int pid = GetInt(payload, "pid");
            string priority = GetString(payload, "priority");
            return SetPriority(pid, priority);
        }
        if (action == "efficiency")
        {
            int pid = GetInt(payload, "pid");
            bool enabled = GetBool(payload, "enabled");
            return SetEfficiency(pid, enabled);
        }
        throw new InvalidOperationException("未知操作: " + action);
    }

    private static string GetString(JsonElement payload, string name)
    {
        if (payload.ValueKind == JsonValueKind.Object && payload.TryGetProperty(name, out var el))
        {
            if (el.ValueKind == JsonValueKind.String) return el.GetString() ?? "";
            if (el.ValueKind == JsonValueKind.Number) return el.GetRawText();
        }
        return "";
    }

    private static int GetInt(JsonElement payload, string name)
    {
        if (payload.ValueKind == JsonValueKind.Object && payload.TryGetProperty(name, out var el))
        {
            if (el.ValueKind == JsonValueKind.Number && el.TryGetInt32(out int v)) return v;
            if (el.ValueKind == JsonValueKind.String && int.TryParse(el.GetString(), out int v2)) return v2;
        }
        throw new InvalidOperationException("缺少参数: " + name);
    }

    private static bool GetBool(JsonElement payload, string name)
    {
        if (payload.ValueKind == JsonValueKind.Object && payload.TryGetProperty(name, out var el))
        {
            if (el.ValueKind == JsonValueKind.True) return true;
            if (el.ValueKind == JsonValueKind.False) return false;
        }
        return false;
    }

    private object KillProcess(int pid, bool tree)
    {
        if (pid <= 0 || pid == 4) throw new InvalidOperationException("无法结束受保护的系统进程");
        if (pid == Environment.ProcessId) throw new InvalidOperationException("不能结束 Pulse 自身进程");
        var raw = _processes.GetRawMap();
        if (!raw.ContainsKey(pid)) throw new InvalidOperationException("进程已退出或不存在");

        var targets = new List<(int Pid, int Depth)>();
        if (tree)
        {
            var children = raw.Values.GroupBy(r => r.Ppid).ToDictionary(g => g.Key, g => g.Select(r => r.Pid).ToList());
            var visited = new HashSet<int>();
            var queue = new Queue<(int Pid, int Depth)>();
            queue.Enqueue((pid, 0));
            visited.Add(pid);
            while (queue.Count > 0)
            {
                var current = queue.Dequeue();
                targets.Add(current);
                if (!children.TryGetValue(current.Pid, out var kids)) continue;
                foreach (int kid in kids)
                {
                    if (kid <= 4 || kid == Environment.ProcessId || !visited.Add(kid)) continue;
                    queue.Enqueue((kid, current.Depth + 1));
                }
            }
        }
        else
        {
            targets.Add((pid, 0));
        }

        var killed = new List<int>();
        var errors = new List<string>();
        foreach (var target in targets.OrderByDescending(t => t.Depth))
        {
            string name = raw.TryGetValue(target.Pid, out RawProcess? r) ? r.Name : ("PID " + target.Pid);
            if (target.Pid <= 0 || target.Pid == 4)
            {
                errors.Add($"{name}: 受保护的系统进程");
                continue;
            }
            IntPtr h = Native.OpenProcess(Native.PROCESS_TERMINATE, false, target.Pid);
            if (h == IntPtr.Zero)
            {
                int openErr = Marshal.GetLastWin32Error();
                if (openErr == 87) continue; // already exited
                errors.Add($"{name} ({target.Pid}): {Native.DescribeWin32Error(openErr)}");
                continue;
            }
            try
            {
                if (Native.TerminateProcess(h, 1))
                {
                    killed.Add(target.Pid);
                    _suspended.TryRemove(target.Pid, out _);
                    _eco.TryRemove(target.Pid, out _);
                }
                else
                {
                    int err = Marshal.GetLastWin32Error();
                    if (err != 87) errors.Add($"{name} ({target.Pid}): {Native.DescribeWin32Error(err)}");
                }
            }
            finally { Native.CloseHandle(h); }
        }

        if (killed.Count == 0)
        {
            string detail = errors.Count > 0 ? string.Join("；", errors.Distinct().Take(3)) : "进程已退出或无法结束";
            throw new InvalidOperationException(detail);
        }
        string targetName = raw.TryGetValue(pid, out RawProcess? proc) ? proc.Name : ("PID " + pid);
        string message = tree ? $"已结束进程树（{killed.Count} 个进程）" : $"已结束 {targetName}";
        return new { message, killed, errors };
    }

    private object SuspendProcess(int pid, bool resume)
    {
        var raw = _processes.GetRawMap();
        if (!raw.TryGetValue(pid, out RawProcess? proc)) throw new InvalidOperationException("进程已退出或不存在");
        if (pid <= 4) throw new InvalidOperationException("无法挂起受保护的系统进程");
        IntPtr h = Native.OpenProcess(Native.PROCESS_SUSPEND_RESUME, false, pid);
        if (h == IntPtr.Zero) throw new InvalidOperationException(Native.DescribeWin32Error(Marshal.GetLastWin32Error()));
        try
        {
            if (resume)
            {
                if (!_suspended.ContainsKey(pid)) throw new InvalidOperationException("进程当前未处于挂起状态");
                int status = Native.NtResumeProcess(h);
                if (status != 0) throw new InvalidOperationException("恢复进程失败（可能需要管理员权限）");
                _suspended.TryRemove(pid, out _);
                return new { message = $"已恢复 {proc.Name}" };
            }
            if (_suspended.ContainsKey(pid)) return new { message = $"{proc.Name} 已处于挂起状态" };
            int result = Native.NtSuspendProcess(h);
            if (result != 0) throw new InvalidOperationException("挂起进程失败（可能需要管理员权限）");
            _suspended[pid] = proc.CreateTime;
            return new { message = $"已挂起 {proc.Name}" };
        }
        finally { Native.CloseHandle(h); }
    }

    private object SetPriority(int pid, string priority)
    {
        var raw = _processes.GetRawMap();
        if (!raw.TryGetValue(pid, out RawProcess? proc)) throw new InvalidOperationException("进程已退出或不存在");
        if (pid <= 4) throw new InvalidOperationException("无法修改受保护系统进程的优先级");
        uint cls = priority switch
        {
            "idle" => 0x00000040,
            "belowNormal" => 0x00004000,
            "normal" => 0x00000020,
            "aboveNormal" => 0x00008000,
            "high" => 0x00000080,
            "realtime" => 0x00000100,
            _ => throw new InvalidOperationException("不支持的优先级")
        };
        string label = priority switch
        {
            "idle" => "低", "belowNormal" => "低于正常", "normal" => "正常", "aboveNormal" => "高于正常", "high" => "高", _ => "实时"
        };
        IntPtr h = Native.OpenProcess(Native.PROCESS_SET_INFORMATION, false, pid);
        if (h == IntPtr.Zero) throw new InvalidOperationException(Native.DescribeWin32Error(Marshal.GetLastWin32Error()));
        try
        {
            if (!Native.SetPriorityClass(h, cls)) throw new InvalidOperationException(Native.DescribeWin32Error(Marshal.GetLastWin32Error()));
            return new { message = $"{proc.Name} 的优先级已设为「{label}」" };
        }
        finally { Native.CloseHandle(h); }
    }

    private object SetEfficiency(int pid, bool enabled)
    {
        var raw = _processes.GetRawMap();
        if (!raw.TryGetValue(pid, out RawProcess? proc)) throw new InvalidOperationException("进程已退出或不存在");
        if (pid <= 4) throw new InvalidOperationException("无法对受保护系统进程启用效率模式");
        IntPtr h = Native.OpenProcess(Native.PROCESS_SET_INFORMATION | Native.PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
        if (h == IntPtr.Zero) throw new InvalidOperationException(Native.DescribeWin32Error(Marshal.GetLastWin32Error()));
        try
        {
            var state = new Native.PROCESS_POWER_THROTTLING_STATE
            {
                Version = 1,
                ControlMask = 1,
                StateMask = enabled ? 1u : 0u
            };
            if (!Native.SetProcessInformation(h, 4, ref state, Marshal.SizeOf<Native.PROCESS_POWER_THROTTLING_STATE>()))
                throw new InvalidOperationException("无法切换效率模式（可能不支持该进程）: " + Native.DescribeWin32Error(Marshal.GetLastWin32Error()));
            if (enabled) _eco[pid] = proc.CreateTime;
            else _eco.TryRemove(pid, out _);
            return new { message = enabled ? $"已为 {proc.Name} 开启效率模式" : $"已关闭 {proc.Name} 的效率模式" };
        }
        finally { Native.CloseHandle(h); }
    }
}
