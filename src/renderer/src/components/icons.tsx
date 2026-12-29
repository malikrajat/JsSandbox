import { useId, type SVGProps } from 'react'

type IconProps = SVGProps<SVGSVGElement>

export function PlayIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" {...props}>
      <path d="M4.5 2.9c0-.8.9-1.3 1.5-.8l7 4.9c.6.4.6 1.3 0 1.7l-7 4.9c-.6.5-1.5 0-1.5-.8V2.9Z" />
    </svg>
  )
}

export function StopIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 16 16" width="12" height="12" fill="currentColor" {...props}>
      <rect x="3.5" y="3.5" width="9" height="9" rx="1.4" />
    </svg>
  )
}

export function FolderIcon(props: IconProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="14"
      height="14"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M2 4.4c0-.8.6-1.4 1.4-1.4h2.4l1.4 1.7h4.4c.8 0 1.4.6 1.4 1.4v4.5c0 .8-.6 1.4-1.4 1.4H3.4c-.8 0-1.4-.6-1.4-1.4V4.4Z" />
    </svg>
  )
}

export function TrashIcon(props: IconProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="14"
      height="14"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M2.8 4.4h10.4M6.4 4.4V3.2c0-.4.3-.7.7-.7h1.8c.4 0 .7.3.7.7v1.2M4.2 4.4l.6 8.1c0 .5.4.8.8.8h4.8c.4 0 .8-.3.8-.8l.6-8.1" />
      <path d="M6.7 6.6v4.2M9.3 6.6v4.2" />
    </svg>
  )
}

export function TerminalIcon(props: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="m5 7 4.5 4.5L5 16" />
      <path d="M12.5 17H19" />
    </svg>
  )
}

export function LogoMark(props: IconProps) {
  const prefix = useId().replace(/:/g, '')
  const backgroundId = `jssandbox-bg-${prefix}`
  const windowId = `jssandbox-window-${prefix}`
  const glossId = `jssandbox-gloss-${prefix}`
  const jsId = `jssandbox-js-${prefix}`

  return (
    <svg viewBox="0 0 512 512" width="30" height="30" fill="none" {...props}>
      <defs>
        <linearGradient
          id={backgroundId}
          x1="86"
          y1="24"
          x2="430"
          y2="492"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#57b6ff" />
          <stop offset="0.48" stopColor="#1e90ff" />
          <stop offset="1" stopColor="#0755c4" />
        </linearGradient>
        <linearGradient
          id={windowId}
          x1="256"
          y1="118"
          x2="256"
          y2="394"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#0d2138" />
          <stop offset="1" stopColor="#06101f" />
        </linearGradient>
        <linearGradient
          id={glossId}
          x1="256"
          y1="18"
          x2="256"
          y2="270"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#ffffff" stopOpacity="0.28" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <linearGradient
          id={jsId}
          x1="188"
          y1="214"
          x2="332"
          y2="356"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#fff36b" />
          <stop offset="1" stopColor="#f7df1e" />
        </linearGradient>
      </defs>
      <rect x="20" y="20" width="472" height="472" rx="116" fill={`url(#${backgroundId})`} />
      <rect x="20" y="20" width="472" height="236" rx="116" fill={`url(#${glossId})`} />
      <rect
        x="21.5"
        y="21.5"
        width="469"
        height="469"
        rx="114.5"
        stroke="#ffffff"
        strokeOpacity="0.24"
        strokeWidth="3"
      />
      <rect
        x="98"
        y="118"
        width="316"
        height="276"
        rx="46"
        fill="#021027"
        opacity="0.28"
        transform="translate(0 12)"
      />
      <rect
        x="98"
        y="118"
        width="316"
        height="276"
        rx="46"
        fill={`url(#${windowId})`}
        stroke="#ffffff"
        strokeOpacity="0.22"
        strokeWidth="4"
      />
      <path d="M98 180H414" stroke="#ffffff" strokeOpacity="0.14" strokeWidth="3" />
      <circle cx="132" cy="149" r="8" fill="#57b6ff" />
      <circle cx="158" cy="149" r="8" fill="#ffffff" fillOpacity="0.55" />
      <circle cx="184" cy="149" r="8" fill="#f7df1e" />
      <path d="M374 139.5 392 149l-18 9.5v-19Z" fill="#57b6ff" />
      <text
        x="256"
        y="344"
        textAnchor="middle"
        fontFamily="'Arial Black', 'Segoe UI Black', Arial, sans-serif"
        fontSize="168"
        fontWeight="900"
        letterSpacing="-8"
        fill={`url(#${jsId})`}
      >
        JS
      </text>
    </svg>
  )
}

export function SparkIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" {...props}>
      <path d="M8 1.2 9.3 5l3.8 1.3-3.8 1.3L8 11.4 6.7 7.6 2.9 6.3 6.7 5 8 1.2ZM12.7 9.8l.6 1.7 1.7.6-1.7.6-.6 1.7-.6-1.7-1.7-.6 1.7-.6.6-1.7Z" />
    </svg>
  )
}

export function PlusIcon(props: IconProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="14"
      height="14"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      {...props}
    >
      <path d="M8 3v10M3 8h10" />
    </svg>
  )
}

export function CloseIcon(props: IconProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="12"
      height="12"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      {...props}
    >
      <path d="m4 4 8 8M12 4l-8 8" />
    </svg>
  )
}

export function SettingsIcon(props: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="15"
      height="15"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <circle cx="12" cy="12" r="3.1" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 8.97 19.3a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.61 15a1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.7 8.94a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.61a1.7 1.7 0 0 0 1.03-1.56V3a2 2 0 1 1 4 0v.09A1.7 1.7 0 0 0 15.06 4.7a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.39 9c.14.38.5.68.94.84.2.07.4.1.61.1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1.06Z" />
    </svg>
  )
}

export function LibraryIcon(props: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="15"
      height="15"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M5 4.5h3.5v15H5zM10.5 4.5H14v15h-3.5zM16.5 5.6l2.8-.8 4 14.4-2.8.8z" />
    </svg>
  )
}

export function GlobeIcon(props: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="14"
      height="14"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.5 2.6 3.8 5.8 3.8 9S14.5 18.4 12 21c-2.5-2.6-3.8-5.8-3.8-9S9.5 5.6 12 3Z" />
    </svg>
  )
}

export function PackageIcon(props: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="15"
      height="15"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z" />
      <path d="M4 7.5 12 12l8-4.5M12 12v9" />
    </svg>
  )
}

export function KeyIcon(props: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="15"
      height="15"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <circle cx="8" cy="15" r="4" />
      <path d="m11 12 8-8M16 4l2 2M19 7l2 2" />
    </svg>
  )
}

export function EyeIcon(props: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="15"
      height="15"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  )
}

export function EyeOffIcon(props: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="15"
      height="15"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="m3 3 18 18M10.6 6.1A10.8 10.8 0 0 1 12 6c6 0 9.5 6 9.5 6a17 17 0 0 1-3 3.7M6.6 6.7A16.7 16.7 0 0 0 2.5 12S6 18 12 18c1.5 0 2.8-.4 4-1" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    </svg>
  )
}

export function RefreshIcon(props: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="15"
      height="15"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M20 11a8 8 0 0 0-14.9-4M4 5v6h6M4 13a8 8 0 0 0 14.9 4M20 19v-6h-6" />
    </svg>
  )
}

export function MenuIcon(props: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      {...props}
    >
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  )
}

export function PencilIcon(props: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="15"
      height="15"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="m4 20 4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10L4 20Z" />
      <path d="m13.5 6.5 4 4" />
    </svg>
  )
}

export function FormatIcon(props: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="15"
      height="15"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M8 4H6a2 2 0 0 0-2 2v3a2 2 0 0 1-2 2 2 2 0 0 1 2 2v3a2 2 0 0 0 2 2h2M16 4h2a2 2 0 0 1 2 2v3a2 2 0 0 0 2 2 2 2 0 0 0-2 2v3a2 2 0 0 1-2 2h-2" />
      <path d="M9.5 9.5h5M9.5 14.5h5" />
    </svg>
  )
}

export function TextIcon(props: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="15"
      height="15"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M4 6h16M12 6v14M8 20h8" />
    </svg>
  )
}

export function SlidersIcon(props: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="15"
      height="15"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M4 7h7M15 7h5M4 17h3M11 17h9" />
      <circle cx="13" cy="7" r="2" />
      <circle cx="9" cy="17" r="2" />
    </svg>
  )
}

export function BookmarkIcon(props: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M6 4.5h12v16l-6-4-6 4v-16Z" />
    </svg>
  )
}

export function InfoIcon(props: IconProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <circle cx="8" cy="8" r="6.2" />
      <path d="M8 7.2v4M8 4.7h.01" />
    </svg>
  )
}

export function DownloadIcon(props: IconProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M8 2.2v7.4M4.9 6.6 8 9.7l3.1-3.1M3 12.8h10" />
    </svg>
  )
}

export function ExternalLinkIcon(props: IconProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="14"
      height="14"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M6.4 3.2H3.2v9.6h9.6V9.6M9.2 3.2h3.6v3.6M7.6 8.4l4.8-4.8" />
    </svg>
  )
}

export function HeartIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" {...props}>
      <path d="M12 21.35 10.55 20.03C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35Z" />
    </svg>
  )
}

export function MailIcon(props: IconProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="15"
      height="15"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <rect x="2.2" y="3.4" width="11.6" height="9.2" rx="1.8" />
      <path d="m3 4.6 5 4 5-4" />
    </svg>
  )
}

export function HistoryIcon(props: IconProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="15"
      height="15"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M3 8a5 5 0 1 0 1.5-3.5" />
      <path d="M2.6 2.8v2.7h2.7" />
      <path d="M8 5.2v3l2 1.2" />
    </svg>
  )
}
