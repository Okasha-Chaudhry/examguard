// Virtual machine check: is the exam running inside VMware, VirtualBox, Hyper-V ...?
// It reads the computer's maker and model. A real laptop says e.g. "Dell Inc. / Latitude 5420",
// a virtual machine says e.g. "innotek GmbH / VirtualBox" or "VMware, Inc. / VMware7,1".
const fs = require('fs/promises');
const { run } = require('./run');

const VM_WORDS = [
  'vmware', 'virtualbox', 'innotek', 'qemu', 'kvm', 'xen', 'parallels', 'bochs', 'bhyve',
  'virtual machine', 'hvm domu', 'openstack', 'proxmox', 'utm',
];

async function readMachineInfo() {
  if (process.platform === 'win32') {
    const script = [
      '$c = Get-CimInstance Win32_ComputerSystem',
      '$b = Get-CimInstance Win32_BIOS',
      '"$($c.Manufacturer) | $($c.Model) | $($b.Manufacturer) | $($b.SerialNumber)"',
    ].join('; ');
    return run('powershell', ['-NoProfile', '-NonInteractive', '-Command', script]);
  }
  if (process.platform === 'darwin') {
    // kern.hv_vmm_present is 1 inside a virtual machine
    const [model, vmm] = await Promise.all([
      run('sysctl', ['-n', 'hw.model']).catch(() => ''),
      run('sysctl', ['-n', 'kern.hv_vmm_present']).catch(() => '0'),
    ]);
    return `${model.trim()}${vmm.trim() === '1' ? ' | virtual machine' : ''}`;
  }
  // Linux
  const files = ['sys_vendor', 'product_name', 'board_vendor'];
  const parts = await Promise.all(files.map((f) => fs.readFile(`/sys/class/dmi/id/${f}`, 'utf8').catch(() => '')));
  return parts.map((p) => p.trim()).join(' | ');
}

// { isVm: true/false, detail: "innotek GmbH | VirtualBox | ..." }
async function detectVm() {
  const info = (await readMachineInfo()).trim();
  const lower = info.toLowerCase();
  const isVm = VM_WORDS.some((word) => lower.includes(word));
  return { isVm, detail: info };
}

module.exports = { detectVm, VM_WORDS };
