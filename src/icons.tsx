import { forwardRef } from 'react';
import type { ReactNode } from 'react';
import type { LucideIcon, LucideProps } from 'lucide-react';

function glyph(name: string, drawing: ReactNode): LucideIcon {
  const Icon = forwardRef<SVGSVGElement, LucideProps>(({ size = 24, strokeWidth = 2.1, color = 'currentColor', className = '', children, ...props }, ref) => (
    <svg ref={ref} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={`ambient-icon ${className}`} aria-hidden="true" {...props}>{drawing}{children}</svg>
  ));
  Icon.displayName = name;
  return Icon;
}
export const AmbientMark = glyph('AmbientMark', <><ellipse cx="8.8" cy="12" rx="5.4" ry="6.7" fill="currentColor" stroke="none" /><ellipse cx="15.3" cy="12" rx="4.7" ry="5.7" fill="currentColor" stroke="none" opacity=".65" /></>);
export const AudioLines = glyph('AudioLines', <path d="M4 10v4m4-7v10m4-13v16m4-13v10m4-7v4" />);
export const Play = glyph('Play', <path d="M8 5.8c0-.7.8-1.1 1.4-.7l9 6.1a1 1 0 0 1 0 1.6l-9 6.1c-.6.4-1.4 0-1.4-.7Z" fill="currentColor" stroke="none" />);
export const Pause = glyph('Pause', <><rect x="6.7" y="5" width="3.6" height="14" rx="1.8" fill="currentColor" stroke="none" /><rect x="13.7" y="5" width="3.6" height="14" rx="1.8" fill="currentColor" stroke="none" /></>);
export const Radio = glyph('Radio', <><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" /><path d="M8.4 8.4a5.1 5.1 0 0 0 0 7.2m7.2-7.2a5.1 5.1 0 0 1 0 7.2M5.5 5.5a9.2 9.2 0 0 0 0 13m13-13a9.2 9.2 0 0 1 0 13" /></>);
export const Music2 = glyph('Music2', <><path d="M9 17V6l11-2v11M9 9l11-2" /><ellipse cx="6" cy="18" rx="3" ry="2.5" /><ellipse cx="17" cy="16" rx="3" ry="2.5" /></>);
export const Volume2 = glyph('Volume2', <><path d="M4 9h4l5-4v14l-5-4H4Z" /><path d="M16 9a4.3 4.3 0 0 1 0 6m3-9a8.5 8.5 0 0 1 0 12" /></>);
export const VolumeX = glyph('VolumeX', <><path d="M4 9h4l5-4v14l-5-4H4Z" /><path d="m17 9 5 6m0-6-5 6" /></>);
export const Settings2 = glyph('Settings2', <><path d="M4 7h7m5 0h4M4 17h3m5 0h8" /><circle cx="13.5" cy="7" r="2.5" /><circle cx="9.5" cy="17" r="2.5" /></>);
export const Heart = glyph('Heart', <path d="M12 20s-8-4.8-8-10.2C4 6.2 8.4 4.8 12 8c3.6-3.2 8-1.8 8 1.8C20 15.2 12 20 12 20Z" />);
export const Plus = glyph('Plus', <path d="M12 5v14M5 12h14" />);
export const MoreHorizontal = glyph('MoreHorizontal', <><circle cx="5" cy="12" r="1.35" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1.35" fill="currentColor" stroke="none" /><circle cx="19" cy="12" r="1.35" fill="currentColor" stroke="none" /></>);
export { ChevronDown, ChevronUp, Waves, BarChart3, ArrowUpRight, GripHorizontal, Minus, Power, LoaderCircle, RotateCcw, X, Check, ExternalLink, Pencil, Trash2, Upload } from 'lucide-react';
