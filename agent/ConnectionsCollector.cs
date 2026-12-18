using System.Net;
using System.Runtime.InteropServices;

namespace PulseAgent;

public sealed class ConnectionInfo
{
    public string Protocol { get; set; } = "TCP";
    public string LocalAddress { get; set; } = "";
    public int LocalPort { get; set; }
    public string RemoteAddress { get; set; } = "";
    public int RemotePort { get; set; }
    public string State { get; set; } = "";
    public int Pid { get; set; }
    public string Name { get; set; } = "";
}

public static class ConnectionsCollector
{
    private const int AF_INET = 2;
    private const int AF_INET6 = 23;
    private const int TCP_TABLE_OWNER_PID_ALL = 5;
    private const int UDP_TABLE_OWNER_PID = 1;
    private const uint ERROR_INSUFFICIENT_BUFFER = 122;

    private static readonly string[] TcpStates =
    {
        "", "CLOSED", "LISTEN", "SYN_SENT", "SYN_RECEIVED", "ESTABLISHED", "FIN_WAIT1", "FIN_WAIT2",
        "CLOSE_WAIT", "CLOSING", "LAST_ACK", "TIME_WAIT", "DELETE_TCB"
    };

    private static ushort PortFromRaw(uint raw) => (ushort)IPAddress.NetworkToHostOrder((short)(raw & 0xFFFF));

    public static List<ConnectionInfo> Collect(Func<int, string> nameOfPid)
    {
        var list = new List<ConnectionInfo>();
        try { CollectTcp4(list, nameOfPid); } catch { }
        try { CollectTcp6(list, nameOfPid); } catch { }
        try { CollectUdp4(list, nameOfPid); } catch { }
        try { CollectUdp6(list, nameOfPid); } catch { }
        return list;
    }

    private static IntPtr QueryTable(int af, int tableClass, bool udp, out int count)
    {
        count = 0;
        int size = 0;
        uint ret = udp
            ? Native.GetExtendedUdpTable(IntPtr.Zero, ref size, false, af, tableClass, 0)
            : Native.GetExtendedTcpTable(IntPtr.Zero, ref size, false, af, tableClass, 0);
        if (size <= 0) return IntPtr.Zero;
        IntPtr buffer = Marshal.AllocHGlobal(size);
        ret = udp
            ? Native.GetExtendedUdpTable(buffer, ref size, false, af, tableClass, 0)
            : Native.GetExtendedTcpTable(buffer, ref size, false, af, tableClass, 0);
        if (ret != 0)
        {
            Marshal.FreeHGlobal(buffer);
            return IntPtr.Zero;
        }
        count = Marshal.ReadInt32(buffer, 0);
        return buffer;
    }

    private static void CollectTcp4(List<ConnectionInfo> list, Func<int, string> nameOfPid)
    {
        IntPtr buffer = QueryTable(AF_INET, TCP_TABLE_OWNER_PID_ALL, false, out int count);
        if (buffer == IntPtr.Zero) return;
        try
        {
            IntPtr row = buffer + 4;
            for (int i = 0; i < count; i++, row += 24)
            {
                int state = Marshal.ReadInt32(row, 0);
                uint localAddr = unchecked((uint)Marshal.ReadInt32(row, 4));
                uint localPort = unchecked((uint)Marshal.ReadInt32(row, 8));
                uint remoteAddr = unchecked((uint)Marshal.ReadInt32(row, 12));
                uint remotePort = unchecked((uint)Marshal.ReadInt32(row, 16));
                int pid = Marshal.ReadInt32(row, 20);
                string stateName = state >= 0 && state < TcpStates.Length ? TcpStates[state] : state.ToString();
                string remote = state == 2 ? "*" : new IPAddress(remoteAddr).ToString();
                int rport = state == 2 ? 0 : PortFromRaw(remotePort);
                list.Add(new ConnectionInfo
                {
                    Protocol = "TCP",
                    LocalAddress = new IPAddress(localAddr).ToString(),
                    LocalPort = PortFromRaw(localPort),
                    RemoteAddress = remote,
                    RemotePort = rport,
                    State = stateName,
                    Pid = pid,
                    Name = pid > 0 ? nameOfPid(pid) : ""
                });
            }
        }
        finally { Marshal.FreeHGlobal(buffer); }
    }

    private static void CollectTcp6(List<ConnectionInfo> list, Func<int, string> nameOfPid)
    {
        IntPtr buffer = QueryTable(AF_INET6, TCP_TABLE_OWNER_PID_ALL, false, out int count);
        if (buffer == IntPtr.Zero) return;
        try
        {
            IntPtr row = buffer + 4;
            for (int i = 0; i < count; i++, row += 56)
            {
                int localScope = Marshal.ReadInt32(row, 16);
                uint localPort = unchecked((uint)Marshal.ReadInt32(row, 20));
                int remoteScope = Marshal.ReadInt32(row, 40);
                uint remotePort = unchecked((uint)Marshal.ReadInt32(row, 44));
                int state = Marshal.ReadInt32(row, 48);
                int pid = Marshal.ReadInt32(row, 52);
                var localBytes = new byte[16];
                Marshal.Copy(row, localBytes, 0, 16);
                var remoteBytes = new byte[16];
                Marshal.Copy(row + 24, remoteBytes, 0, 16);
                string stateName = state >= 0 && state < TcpStates.Length ? TcpStates[state] : state.ToString();
                string remote = state == 2 ? "*" : new IPAddress(remoteBytes, remoteScope).ToString();
                int rport = state == 2 ? 0 : PortFromRaw(remotePort);
                list.Add(new ConnectionInfo
                {
                    Protocol = "TCP",
                    LocalAddress = new IPAddress(localBytes, localScope).ToString(),
                    LocalPort = PortFromRaw(localPort),
                    RemoteAddress = remote,
                    RemotePort = rport,
                    State = stateName,
                    Pid = pid,
                    Name = pid > 0 ? nameOfPid(pid) : ""
                });
            }
        }
        finally { Marshal.FreeHGlobal(buffer); }
    }

    private static void CollectUdp4(List<ConnectionInfo> list, Func<int, string> nameOfPid)
    {
        IntPtr buffer = QueryTable(AF_INET, UDP_TABLE_OWNER_PID, true, out int count);
        if (buffer == IntPtr.Zero) return;
        try
        {
            IntPtr row = buffer + 4;
            for (int i = 0; i < count; i++, row += 12)
            {
                uint localAddr = unchecked((uint)Marshal.ReadInt32(row, 0));
                uint localPort = unchecked((uint)Marshal.ReadInt32(row, 4));
                int pid = Marshal.ReadInt32(row, 8);
                list.Add(new ConnectionInfo
                {
                    Protocol = "UDP",
                    LocalAddress = new IPAddress(localAddr).ToString(),
                    LocalPort = PortFromRaw(localPort),
                    RemoteAddress = "*",
                    RemotePort = 0,
                    State = "UDP",
                    Pid = pid,
                    Name = pid > 0 ? nameOfPid(pid) : ""
                });
            }
        }
        finally { Marshal.FreeHGlobal(buffer); }
    }

    private static void CollectUdp6(List<ConnectionInfo> list, Func<int, string> nameOfPid)
    {
        IntPtr buffer = QueryTable(AF_INET6, UDP_TABLE_OWNER_PID, true, out int count);
        if (buffer == IntPtr.Zero) return;
        try
        {
            IntPtr row = buffer + 4;
            var addr = new byte[16];
            for (int i = 0; i < count; i++, row += 28)
            {
                Marshal.Copy(row, addr, 0, 16);
                int scope = Marshal.ReadInt32(row, 16);
                uint localPort = unchecked((uint)Marshal.ReadInt32(row, 20));
                int pid = Marshal.ReadInt32(row, 24);
                list.Add(new ConnectionInfo
                {
                    Protocol = "UDP",
                    LocalAddress = new IPAddress(addr, scope).ToString(),
                    LocalPort = PortFromRaw(localPort),
                    RemoteAddress = "*",
                    RemotePort = 0,
                    State = "UDP",
                    Pid = pid,
                    Name = pid > 0 ? nameOfPid(pid) : ""
                });
            }
        }
        finally { Marshal.FreeHGlobal(buffer); }
    }
}
