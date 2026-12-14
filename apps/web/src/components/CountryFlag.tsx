"use client";

import { Globe } from "lucide-react";

interface CountryFlagProps {
  code?: string | null;
  className?: string;
}

/**
 * Crisp inline SVG country flags so Windows Chrome never renders broken two-letter
 * regional indicator text ("IN IN" / "us US") in place of flag emojis.
 */
export function CountryFlag({ code, className = "h-3.5 w-5" }: CountryFlagProps) {
  const c = (code || "GLOBAL").trim().toUpperCase();

  switch (c) {
    case "IN":
      return (
        <svg viewBox="0 0 24 16" className={`inline-block shrink-0 rounded-[2px] shadow-sm ${className}`} aria-label="India">
          <rect width="24" height="5.33" fill="#FF9933" />
          <rect y="5.33" width="24" height="5.34" fill="#FFFFFF" />
          <rect y="10.67" width="24" height="5.33" fill="#138808" />
          <circle cx="12" cy="8" r="1.8" fill="none" stroke="#000080" strokeWidth="0.7" />
          <circle cx="12" cy="8" r="0.5" fill="#000080" />
        </svg>
      );
    case "US":
      return (
        <svg viewBox="0 0 24 16" className={`inline-block shrink-0 rounded-[2px] shadow-sm ${className}`} aria-label="United States">
          <rect width="24" height="16" fill="#FFFFFF" />
          <rect y="0" width="24" height="2" fill="#B22234" />
          <rect y="4" width="24" height="2" fill="#B22234" />
          <rect y="8" width="24" height="2" fill="#B22234" />
          <rect y="12" width="24" height="2" fill="#B22234" />
          <rect y="14.5" width="24" height="1.5" fill="#B22234" />
          <rect width="10.5" height="8.5" fill="#3C3B6E" />
          <circle cx="2.5" cy="2.3" r="0.6" fill="#FFFFFF" />
          <circle cx="5.2" cy="2.3" r="0.6" fill="#FFFFFF" />
          <circle cx="8" cy="2.3" r="0.6" fill="#FFFFFF" />
          <circle cx="3.8" cy="4.3" r="0.6" fill="#FFFFFF" />
          <circle cx="6.6" cy="4.3" r="0.6" fill="#FFFFFF" />
          <circle cx="2.5" cy="6.3" r="0.6" fill="#FFFFFF" />
          <circle cx="5.2" cy="6.3" r="0.6" fill="#FFFFFF" />
          <circle cx="8" cy="6.3" r="0.6" fill="#FFFFFF" />
        </svg>
      );
    case "CN":
      return (
        <svg viewBox="0 0 24 16" className={`inline-block shrink-0 rounded-[2px] shadow-sm ${className}`} aria-label="China">
          <rect width="24" height="16" fill="#DE2910" />
          <circle cx="5.2" cy="4.8" r="2.1" fill="#FFDE00" />
          <circle cx="9.2" cy="2.5" r="0.6" fill="#FFDE00" />
          <circle cx="10.5" cy="4.2" r="0.6" fill="#FFDE00" />
          <circle cx="10.2" cy="6.4" r="0.6" fill="#FFDE00" />
          <circle cx="8.8" cy="7.9" r="0.6" fill="#FFDE00" />
        </svg>
      );
    case "SG":
      return (
        <svg viewBox="0 0 24 16" className={`inline-block shrink-0 rounded-[2px] shadow-sm ${className}`} aria-label="Singapore">
          <rect width="24" height="8" fill="#EF3340" />
          <rect y="8" width="24" height="8" fill="#FFFFFF" />
          <circle cx="5.5" cy="4" r="2.3" fill="#FFFFFF" />
          <circle cx="6.4" cy="4" r="1.9" fill="#EF3340" />
        </svg>
      );
    case "JP":
      return (
        <svg viewBox="0 0 24 16" className={`inline-block shrink-0 rounded-[2px] shadow-sm ${className}`} aria-label="Japan">
          <rect width="24" height="16" fill="#FFFFFF" />
          <circle cx="12" cy="8" r="4.2" fill="#BC002D" />
        </svg>
      );
    case "KR":
      return (
        <svg viewBox="0 0 24 16" className={`inline-block shrink-0 rounded-[2px] shadow-sm ${className}`} aria-label="South Korea">
          <rect width="24" height="16" fill="#FFFFFF" />
          <path d="M12 4a4 4 0 0 1 0 8z" fill="#CD2E3A" />
          <path d="M12 12a4 4 0 0 1 0-8z" fill="#0047A0" />
        </svg>
      );
    case "AE":
      return (
        <svg viewBox="0 0 24 16" className={`inline-block shrink-0 rounded-[2px] shadow-sm ${className}`} aria-label="UAE">
          <rect x="6" width="18" height="5.33" fill="#00732F" />
          <rect x="6" y="5.33" width="18" height="5.34" fill="#FFFFFF" />
          <rect x="6" y="10.67" width="18" height="5.33" fill="#000000" />
          <rect width="6" height="16" fill="#FF0000" />
        </svg>
      );
    case "GB":
      return (
        <svg viewBox="0 0 24 16" className={`inline-block shrink-0 rounded-[2px] shadow-sm ${className}`} aria-label="United Kingdom">
          <rect width="24" height="16" fill="#012169" />
          <path d="M0 0L24 16M24 0L0 16" stroke="#FFFFFF" strokeWidth="3" />
          <path d="M0 0L24 16M24 0L0 16" stroke="#C8102E" strokeWidth="1.4" />
          <path d="M12 0V16M0 8H24" stroke="#FFFFFF" strokeWidth="4.2" />
          <path d="M12 0V16M0 8H24" stroke="#C8102E" strokeWidth="2.4" />
        </svg>
      );
    case "FR":
      return (
        <svg viewBox="0 0 24 16" className={`inline-block shrink-0 rounded-[2px] shadow-sm ${className}`} aria-label="France">
          <rect width="8" height="16" fill="#0055A4" />
          <rect x="8" width="8" height="16" fill="#FFFFFF" />
          <rect x="16" width="8" height="16" fill="#EF4135" />
        </svg>
      );
    default:
      return <Globe className="inline-block h-3.5 w-3.5 shrink-0 text-cyan-400" aria-label="Global" />;
  }
}
