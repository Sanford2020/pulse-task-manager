using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;

namespace PulseAgent;

public sealed class AdapterStat
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string Description { get; set; } = "";
    public string Type { get; set; } = "";
    public string Status { get; set; } = "";
    public double SpeedMbps { get; set; }
    public string Mac { get; set; } = "";
    public string Ipv4 { get; set; } = "";
    public string Ipv6 { get; set; } = "";
    public bool IsVirtual { get; set; }
    public bool Up { get; set; }
    public double RxBps { get; set; }
    public double TxBps { get; set; }
    public double RxTotal { get; set; }
    public double TxTotal { get; set; }
}

public sealed class NetworkSnapshot
{
    public double RxBps { get; set; }
    public double TxBps { get; set; }
    public List<AdapterStat> Adapters { get; set; } = new();
}

/// <summary>
/// Network throughput comes from GetIfTable2 (single fast syscall, 64-bit octet counters).
/// Friendly names and unicast addresses are resolved from NetworkInterface and cached.
/// </summary>
public sealed class NetworkCollector
{
    private static readonly Regex VirtualRegex = new(
        "virtual|vmware|hyper-v|vethernet|wsl|tap-windows|tap adapter|tun\\b|tailscale|zerotier|wireguard|vpn|oray|gameviewer|raylink|rayvision|bluetooth|pseudo|npcap|kernel debug|teredo|isatap|loopback|sangfor|easyconnect|clash|meta\\b|anyconnect|fortinet|cisco|openvpn|softether|wintun|pangu|feilian|virtualbox|wan miniport|wfp|lightweight filter|native mac layer|native wifi filter|packet scheduler|qos packet",
        RegexOptions.IgnoreCase | RegexOptions.Compiled);

    private readonly Dictionary<string, (long rx, long tx)> _prev = new();
    private readonly Dictionary<string, (string ipv4, string ipv6)> _ips = new(StringComparer.OrdinalIgnoreCase);
    private double _lastIpRefresh;
    private readonly object _ipLock = new();

    public NetworkCollector()
    {
        RefreshIps();
    }

    private void RefreshIps()
    {
        lock (_ipLock)
        {
            _ips.Clear();
            try
            {
                foreach (var nic in NetworkInterface.GetAllNetworkInterfaces())
                {
                    if (nic.NetworkInterfaceType == NetworkInterfaceType.Loopback || nic.NetworkInterfaceType == NetworkInterfaceType.Tunnel) continue;
                    try
                    {
                        string ipv4 = "", ipv6 = "";
                        foreach (var ua in nic.GetIPProperties().UnicastAddresses)
                        {
                            if (ua.Address.AddressFamily == AddressFamily.InterNetwork && ipv4.Length == 0 && !ua.Address.ToString().StartsWith("169.254."))
                                ipv4 = ua.Address.ToString();
                            else if (ua.Address.AddressFamily == AddressFamily.InterNetworkV6 && ipv6.Length == 0 && !ua.Address.IsIPv6LinkLocal)
                                ipv6 = ua.Address.ToString();
                        }
                        var val = (ipv4, ipv6);
                        if (!string.IsNullOrEmpty(nic.Description)) _ips[nic.Description] = val;
                        if (!string.IsNullOrEmpty(nic.Name)) _ips[nic.Name] = val;
                        if (!string.IsNullOrEmpty(nic.Id)) _ips[nic.Id] = val;
                    }
                    catch { }
                }
            }
            catch { }
            _lastIpRefresh = Environment.TickCount64;
        }
    }

    public NetworkSnapshot Collect(double elapsedSec)
    {
        var snap = new NetworkSnapshot();
        if (elapsedSec <= 0.001) elapsedSec = 1.0;
        var adapters = new List<AdapterStat>();
        IntPtr table = IntPtr.Zero;
        try
        {
            uint status = Native.GetIfTable2(out table);
            if (status != 0 || table == IntPtr.Zero) return snap;
            int count = Marshal.ReadInt32(table, 0);
            int rowSize = Marshal.SizeOf<Native.MIB_IF_ROW2>();
            for (int i = 0; i < count; i++)
            {
                try
                {
                    IntPtr ptr = table + 8 + i * rowSize;
                    var stat = DescribeRow(ptr);
                    if (stat == null) continue;
                    if (!_ips.TryGetValue(stat.Description, out var ips) && !_ips.TryGetValue(stat.Name, out ips))
                    {
                        if (Environment.TickCount64 - _lastIpRefresh > 10000) RefreshIps();
                        _ips.TryGetValue(stat.Description, out ips);
                    }
                    if (ips.ipv4 != null) { stat.Ipv4 = ips.ipv4; stat.Ipv6 = ips.ipv6 ?? ""; }

                    long rxTotal = 0, txTotal = 0;
                    unsafe
                    {
                        var row = (Native.MIB_IF_ROW2*)ptr;
                        rxTotal = unchecked((long)row->InOctets);
                        txTotal = unchecked((long)row->OutOctets);
                    }

                    double rxBps = 0, txBps = 0;
                    if (_prev.TryGetValue(stat.Id, out var prev))
                    {
                        if (stat.Up)
                        {
                            long dr = rxTotal - prev.rx;
                            long dt = txTotal - prev.tx;
                            if (dr > 0) rxBps = dr / elapsedSec;
                            if (dt > 0) txBps = dt / elapsedSec;
                        }
                    }
                    _prev[stat.Id] = (rxTotal, txTotal);
                    stat.RxBps = Math.Round(rxBps);
                    stat.TxBps = Math.Round(txBps);
                    stat.RxTotal = rxTotal;
                    stat.TxTotal = txTotal;
                    if (stat.Up || rxBps > 0 || txBps > 0) adapters.Add(stat);
                }
                catch { }
            }
        }
        catch { }
        finally
        {
            if (table != IntPtr.Zero) Native.FreeMibTable(table);
        }

        var physicalUp = adapters.Where(a => a.Up && !a.IsVirtual).ToList();
        var totalPool = physicalUp.Count > 0 ? physicalUp : adapters.Where(a => a.Up).ToList();
        snap.RxBps = Math.Round(totalPool.Sum(a => a.RxBps));
        snap.TxBps = Math.Round(totalPool.Sum(a => a.TxBps));
        snap.Adapters = adapters
            .OrderByDescending(a => a.Up)
            .ThenBy(a => a.IsVirtual)
            .ThenByDescending(a => a.RxBps + a.TxBps)
            .Take(16)
            .ToList();
        return snap;
    }

    private static unsafe string FixedString(char* ptr, int maxChars)
    {
        int len = 0;
        while (len < maxChars && ptr[len] != '\0') len++;
        return new string(ptr, 0, len);
    }

    private static unsafe string TypeName(uint type) => type switch
    {
        6 => "Ethernet",
        23 => "Ppp",
        24 => "Loopback",
        71 => "Wireless80211",
        131 => "Tunnel",
        _ => "IfType " + type
    };

    private static string StatusName(uint operStatus) => operStatus switch
    {
        1 => "Up",
        2 => "Down",
        3 => "Testing",
        4 => "Unknown",
        5 => "Dormant",
        6 => "NotPresent",
        7 => "LowerLayerDown",
        _ => "Unknown"
    };

    private static unsafe AdapterStat? DescribeRow(IntPtr ptr)
    {
        var row = (Native.MIB_IF_ROW2*)ptr;
        // Skip NDIS lightweight filter / virtual filter interfaces (e.g. "WLAN-WFP ... Filter-0000").
        if ((row->InterfaceAndOperStatusFlags & 2) != 0) return null;
        string alias = FixedString(row->Alias, 257).Trim();
        string desc = FixedString(row->Description, 257).Trim();
        uint type = row->Type;
        if (type == 24 || type == 131) return null;
        string haystack = desc + " " + alias;
        if (haystack.Contains("Loopback", StringComparison.OrdinalIgnoreCase)) return null;
        if (desc.Length == 0 && alias.Length == 0) return null;

        var stat = new AdapterStat
        {
            Id = row->InterfaceGuid.ToString(),
            Name = alias.Length > 0 ? alias : desc,
            Description = desc.Length > 0 ? desc : alias,
            Type = TypeName(type),
            Status = StatusName(row->OperStatus),
            Up = row->OperStatus == 1,
            SpeedMbps = Math.Round(Math.Max(row->TransmitLinkSpeed, row->ReceiveLinkSpeed) / 1_000_000.0, 0),
            IsVirtual = VirtualRegex.IsMatch(haystack)
        };
        int macLen = (int)Math.Min(row->PhysicalAddressLength, 32u);
        if (macLen > 0)
        {
            var parts = new List<string>(macLen);
            for (int i = 0; i < macLen; i++) parts.Add(row->PhysicalAddress[i].ToString("X2"));
            stat.Mac = string.Join(":", parts);
        }
        return stat;
    }

    public List<AdapterStat> StaticAdapters()
    {
        var list = new List<AdapterStat>();
        RefreshIps();
        IntPtr table = IntPtr.Zero;
        try
        {
            if (Native.GetIfTable2(out table) != 0 || table == IntPtr.Zero) return list;
            int count = Marshal.ReadInt32(table, 0);
            int rowSize = Marshal.SizeOf<Native.MIB_IF_ROW2>();
            for (int i = 0; i < count; i++)
            {
                try
                {
                    IntPtr ptr = table + 8 + i * rowSize;
                    var stat = DescribeRow(ptr);
                    if (stat == null) continue;
                    if (_ips.TryGetValue(stat.Description, out var ips) || _ips.TryGetValue(stat.Name, out ips))
                    {
                        stat.Ipv4 = ips.ipv4;
                        stat.Ipv6 = ips.ipv6;
                    }
                    if (!string.IsNullOrEmpty(stat.Ipv4) || !string.IsNullOrEmpty(stat.Ipv6) || stat.Up) list.Add(stat);
                }
                catch { }
            }
        }
        catch { }
        finally
        {
            if (table != IntPtr.Zero) Native.FreeMibTable(table);
        }
        return list.OrderBy(a => a.IsVirtual).ThenByDescending(a => a.Up).ToList();
    }
}
