import React, { useState } from 'react';
import { 
  Monitor, 
  Download, 
  Check, 
  X, 
  Zap, 
  ShieldCheck, 
  Cpu, 
  ArrowRight,
  ExternalLink
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface DesktopInstallModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const DesktopInstallModal: React.FC<DesktopInstallModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const [installing, setInstalling] = useState(false);
  const [installedSuccess, setInstalledSuccess] = useState(false);

  if (!isOpen) return null;

  const handleInstallClick = async () => {
    setInstalling(true);
    const success = await install();
    setInstalling(false);
    if (success) {
      setInstalledSuccess(true);
      setTimeout(() => {
        onClose();
      }, 2000);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
      <div className="bg-[#12141f] border border-[#272b3f] rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#212536] flex items-center justify-between bg-[#151725]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-cyan-500 via-blue-600 to-purple-600 flex items-center justify-center text-white shadow-lg shadow-blue-500/25">
              <Monitor className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                Download ClipCraft untuk Desktop Windows
                <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  Ultra Ringan 60 FPS
                </span>
              </h3>
              <p className="text-[11px] text-slate-400">
                Aplikasi Desktop Standalone tanpa beban tab browser & rendering GPU terakselerasi
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#1f2334] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-5">
          {/* Performance Highlights Banner */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="p-3 rounded-xl bg-[#161828] border border-[#262a40] space-y-1">
              <div className="flex items-center gap-1.5 text-cyan-400 text-xs font-bold">
                <Cpu className="w-3.5 h-3.5" />
                <span>Zero Lag</span>
              </div>
              <p className="text-[10px] text-slate-400 leading-tight">
                Memanfaatkan WebGL & Hardware Acceleration GPU Windows asli.
              </p>
            </div>

            <div className="p-3 rounded-xl bg-[#161828] border border-[#262a40] space-y-1">
              <div className="flex items-center gap-1.5 text-purple-400 text-xs font-bold">
                <Zap className="w-3.5 h-3.5" />
                <span>Hemat RAM</span>
              </div>
              <p className="text-[10px] text-slate-400 leading-tight">
                Hanya ~45 MB RAM (jauh lebih ringan dibanding browser dengan banyak tab).
              </p>
            </div>

            <div className="p-3 rounded-xl bg-[#161828] border border-[#262a40] space-y-1">
              <div className="flex items-center gap-1.5 text-emerald-400 text-xs font-bold">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Offline Ready</span>
              </div>
              <p className="text-[10px] text-slate-400 leading-tight">
                Bisa dibuka langsung dari Start Menu & Desktop Icon Windows tanpa internet.
              </p>
            </div>
          </div>

          {/* Windows Desktop Install Action Card */}
          <div className="p-5 rounded-2xl bg-gradient-to-br from-blue-950/40 via-purple-950/30 to-[#141626] border border-blue-500/40 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h4 className="text-sm font-bold text-white flex items-center gap-2">
                  <span>Instal Aplikasi Windows (PWA Standalone)</span>
                </h4>
                <p className="text-xs text-slate-300 mt-1">
                  Klik tombol di bawah untuk memasang ClipCraft ke Taskbar dan Desktop Windows secara instan.
                </p>
              </div>
              <div className="px-2 py-1 rounded bg-blue-500/20 text-blue-300 border border-blue-500/40 text-[11px] font-mono font-bold">
                Windows 10/11
              </div>
            </div>

            {installedSuccess || isInstalled ? (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-2.5 text-emerald-300 text-xs font-bold">
                <Check className="w-4 h-4 stroke-[3]" />
                <span>File ClipCraft-AI-Windows.exe berhasil diunduh! Jalankan file .exe tersebut untuk membuka ClipCraft AI secara langsung di Windows.</span>
              </div>
            ) : (
              <div className="space-y-3">
                <button
                  onClick={async () => {
                    setInstalling(true);
                    try {
                      const targetUrl = encodeURIComponent(window.location.href);
                      const resp = await fetch(`/api/download/windows-exe?url=${targetUrl}`);
                      if (!resp.ok) {
                        throw new Error('Gagal mengunduh file .exe');
                      }
                      const blob = await resp.blob();
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = 'ClipCraft-AI-Windows.exe';
                      document.body.appendChild(a);
                      a.click();
                      document.body.removeChild(a);
                      URL.revokeObjectURL(url);
                      setInstalledSuccess(true);
                    } catch {
                      if (isInstallable) {
                        await handleInstallClick();
                      }
                    } finally {
                      setInstalling(false);
                    }
                  }}
                  disabled={installing}
                  className="w-full py-3.5 px-4 bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 text-white rounded-xl text-xs font-bold shadow-xl shadow-blue-600/30 flex items-center justify-center gap-2 transition-all hover:scale-[1.01] active:scale-[0.99] cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>{installing ? 'Menyiapkan .exe...' : 'Download (.exe)'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <div className="p-3 rounded-xl bg-[#171a2a] border border-[#282d44] text-xs text-slate-300 space-y-2">
                  <div className="font-bold text-white flex items-center gap-1.5">
                    <span>💡 Dua Cara Download & Jalankan di Windows:</span>
                  </div>
                  <ul className="space-y-1.5 text-[11px] text-slate-400">
                    <li className="flex items-start gap-1.5">
                      <span className="text-cyan-400 font-bold">1.</span>
                      <span><strong>Tombol "Download (.exe)" di atas:</strong> Mengunduh aplikasi executable Windows (.exe) yang langsung membuka ClipCraft AI dalam jendela mandiri berakselerasi GPU.</span>
                    </li>
                    <li className="flex items-start gap-1.5">
                      <span className="text-purple-400 font-bold">2.</span>
                      <span><strong>Ikon Install Browser:</strong> Klik ikon komputer di pojok kanan address bar Chrome/Edge untuk memasangnya langsung ke Start Menu dan Taskbar Windows.</span>
                    </li>
                  </ul>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-[#212536] bg-[#141624] flex items-center justify-between text-xs text-slate-400">
          <span>Kompatibel dengan Windows 10, Windows 11, dan browser berbasis Chromium.</span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-[#1d2030] hover:bg-[#262a40] text-slate-300 rounded-lg font-medium transition-colors"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
