/**
 * Next `next start` calls os.networkInterfaces() to print the LAN URL.
 * Some sandboxed environments reject that syscall and crash the process.
 * Smoke e2e only needs loopback — stub a minimal interface list.
 */
const os = require("node:os");

os.networkInterfaces = () => ({
  lo0: [
    {
      address: "127.0.0.1",
      netmask: "255.0.0.0",
      family: "IPv4",
      mac: "00:00:00:00:00:00",
      internal: true,
      cidr: "127.0.0.1/8",
    },
  ],
});
