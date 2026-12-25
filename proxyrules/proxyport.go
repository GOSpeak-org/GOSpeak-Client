package proxyrules

// Loopback proxy port ranges. The port stays fixed across launches because the
// page origin (host:port) keys cookies and localStorage; both ranges sit below
// 49152 where macOS and Windows start their ephemeral ports. Desktop and mobile
// use separate ranges intentionally so both can run on one machine without
// competing for the same candidates.
func DesktopProxyPortFirst() int { return 47000 }
func DesktopProxyPortLast() int  { return 47099 }

// MobileProxyPortFirst returns the first port candidate for the mobile proxy.
func MobileProxyPortFirst() int { return 47900 }

// MobileProxyPortLast returns the last port candidate for the mobile proxy.
func MobileProxyPortLast() int { return 47919 }
