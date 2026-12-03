import React from 'react';
import { Download, Monitor } from 'lucide-react';
import { AspectRatio } from '../types/editor';

interface NavbarProps {
  title: string;
  setTitle: (title: string) => void;
  activeRatio: AspectRatio;
  setActiveRatio: (ratio: AspectRatio) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onOpenHighlightFinder: () => void;
  onOpenUpload: () => void;
  onOpenExport: () => void;
  onOpenDesktopInstall: () => void;
  audioDuckingEnabled: boolean;
  onToggleAudioDucking: () => void;
  activeTab: string;
  setActiveTab: (tab: string) => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  title,
  setTitle,
  onOpenExport,
  onOpenDesktopInstall,
}) => {
  return (
    <header className="h-11 bg-[#0b0b0c] px-3 flex items-center justify-between shrink-0 z-30 select-none">
      {/* Left: Minimal Brand Mark + Editable Project Name */}
      <div className="flex items-center gap-2.5 min-w-0">
        <div
          className="w-6 h-6 rounded-md bg-white flex items-center justify-center shrink-0"
          title="ClipCraft Studio"
        >
          <svg
            viewBox="0 0 24 24"
            className="w-4 h-4 text-[#0b0b0c]"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M5 7h9l4 5-4 5H5z" />
            <path d="M10 12h8" />
          </svg>
        </div>

        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="bg-transparent hover:bg-[#1a1a1d] focus:bg-[#1a1a1d] text-[13px] font-medium text-zinc-100 px-2 py-1 rounded-md transition-colors border border-transparent focus:border-[#34343a] outline-none max-w-[240px] truncate"
          title="Klik untuk mengubah nama proyek"
        />
      </div>

      {/* Right: Primary Cyan Export CTA + Windows Desktop Launcher */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          onClick={onOpenExport}
          className="flex items-center gap-1.5 px-3.5 py-1.5 bg-[#1e96ea] hover:bg-[#1886d4] text-white rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export</span>
        </button>

        <button
          onClick={onOpenDesktopInstall}
          className="p-1.5 text-zinc-400 hover:text-zinc-100 hover:bg-[#1e1e22] rounded-lg transition-colors cursor-pointer"
          title="Download Aplikasi Windows (.exe)"
        >
          <Monitor className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
};
