import React from 'react';
import { Upload, X, Film } from 'lucide-react';
import { 
  AspectRatio,
  CaptionSegment,
  CaptionStyle,
  FilterPreset,
  HighlightClip, 
  ReframeMode,
  SampleVideoOption,
  TransitionType,
  VideoClip
} from '../types/editor';

export interface EditedVideoMetrics {
  projectTitle: string;
  clips: VideoClip[];
  captions: CaptionSegment[];
  totalDuration: number;
  aspectRatio: AspectRatio;
  reframeMode: ReframeMode;
  activeCaptionStyle: CaptionStyle;
  activeFilter: FilterPreset;
  activeTransition: TransitionType;
  audioDuckingEnabled: boolean;
  activeBgmGenre: string;
}

interface AIHighlightFinderProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectHighlight: (sample: SampleVideoOption, highlight: HighlightClip) => void;
  onUploadCustomVideo: (file: File) => void;
  editedVideo: EditedVideoMetrics;
}

export const AIHighlightFinder: React.FC<AIHighlightFinderProps> = ({
  isOpen,
  onClose,
  onUploadCustomVideo,
}) => {
  if (!isOpen) return null;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadCustomVideo(file);
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#12141e] border border-[#262a3d] rounded-2xl w-full max-w-md flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#212536] flex items-center justify-between bg-[#151825]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#1d2133] border border-[#2d334d] flex items-center justify-center text-purple-400">
              <Film className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">Unggah Video</h2>
              <p className="text-[11px] text-slate-400">
                Pilih file video dari perangkat Anda
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#1f2334] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Clean Plain Upload Body */}
        <div className="p-6">
          <label className="flex flex-col items-center justify-center gap-3 p-8 rounded-xl border border-dashed border-[#343a56] bg-[#151826] hover:bg-[#1a1e30] hover:border-purple-500/60 cursor-pointer transition-colors text-center">
            <div className="w-11 h-11 rounded-full bg-purple-600/20 border border-purple-500/30 flex items-center justify-center text-purple-300">
              <Upload className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <span className="block text-xs font-bold text-white">
                Unggah Video Sendiri (MP4/WebM)
              </span>
              <span className="block text-[11px] text-slate-400">
                Klik untuk memilih file video dari komputer Anda
              </span>
            </div>
            <input
              type="file"
              accept="video/*"
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[#212536] bg-[#141624] flex items-center justify-end">
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-[#1d2030] hover:bg-[#262a40] text-slate-300 rounded-lg text-xs font-medium transition-colors"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
