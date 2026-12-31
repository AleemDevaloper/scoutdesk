// Lightweight inline icon set (24px grid, 1.8 stroke) so the site has no icon-font dependency.
const ICONS = {
  arrow: <><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></>,
  arrowUpRight: <><path d="M7 17 17 7" /><path d="M8 7h9v9" /></>,
  chevronDown: <path d="m6 9 6 6 6-6" />,
  chevronLeft: <path d="m15 18-6-6 6-6" />,
  chevronRight: <path d="m9 18 6-6-6-6" />,
  check: <path d="m4.5 12.5 5 5L19.5 7" />,
  checkCircle: <><circle cx="12" cy="12" r="9" /><path d="m8.5 12.3 2.4 2.4 4.6-5" /></>,
  sparkle: <><path d="M12 3.5 13.9 9l5.6 2-5.6 2L12 18.5 10.1 13 4.5 11l5.6-2L12 3.5Z" /><path d="M19 16.5v3M17.5 18h3" /></>,
  sparkles: <><path d="m11 3 1.7 4.8L17.5 9.5l-4.8 1.7L11 16l-1.7-4.8L4.5 9.5l4.8-1.7L11 3Z" /><path d="m18.5 14 .9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9.9-2.6Z" /></>,
  shield: <><path d="M12 3 5 6v5.5c0 4.2 2.8 7.6 7 9.5 4.2-1.9 7-5.3 7-9.5V6l-7-3Z" /><path d="m9 12 2.2 2.2L15.2 10" /></>,
  lock: <><rect x="5" y="10.5" width="14" height="9.5" rx="2.2" /><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" /><path d="M12 14.5v2" /></>,
  key: <><circle cx="8" cy="15" r="3.2" /><path d="m10.4 12.6 8.1-8.1M15.5 7.5l2.3 2.3M18 5l2.3 2.3" /></>,
  database: <><ellipse cx="12" cy="5.5" rx="7" ry="2.8" /><path d="M5 5.5v6c0 1.6 3.1 2.8 7 2.8s7-1.2 7-2.8v-6" /><path d="M5 11.5v6c0 1.6 3.1 2.8 7 2.8s7-1.2 7-2.8v-6" /></>,
  monitor: <><rect x="3" y="4.5" width="18" height="12" rx="2.2" /><path d="M8.5 20h7M12 16.5V20" /></>,
  message: <><path d="M20 11.5a7.6 7.6 0 0 1-8 7.5 8.7 8.7 0 0 1-3.3-.7L4 20l1.5-4A7 7 0 0 1 4 11.5 7.6 7.6 0 0 1 12 4a7.6 7.6 0 0 1 8 7.5Z" /><path d="M8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01" /></>,
  users: <><path d="M16 20v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 18.5V20" /><circle cx="10" cy="8" r="3.4" /><path d="M20 20v-1.6a3.4 3.4 0 0 0-2.6-3.3M15.5 5.1a3.4 3.4 0 0 1 0 6" /></>,
  search: <><circle cx="10.8" cy="10.8" r="6.6" /><path d="m16 16 4.2 4.2" /></>,
  send: <><path d="M20.5 3.5 3.5 10.2l6.8 2.9 2.9 6.8 7.3-16.4Z" /><path d="m10.3 13.1 4.3-4.3" /></>,
  inbox: <><path d="M4 13.5 6.5 5h11L20 13.5V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-5.5Z" /><path d="M4 13.5h5l1.2 2.2h3.6l1.2-2.2h5" /></>,
  bell: <><path d="M6 9a6 6 0 1 1 12 0c0 5.5 2.5 7 2.5 7h-17S6 14.5 6 9Z" /><path d="M10.3 20a1.9 1.9 0 0 0 3.4 0" /></>,
  backup: <><path d="M4 12a8 8 0 0 1 13.8-5.5L20 8.5" /><path d="M20 4v4.5h-4.5" /><path d="M20 12a8 8 0 0 1-13.8 5.5L4 15.5" /><path d="M4 20v-4.5h4.5" /></>,
  layers: <><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 12 9 5 9-5" /><path d="m3 16 9 5 9-5" /></>,
  bolt: <path d="M13 2.5 4.5 13.5H11l-1 8 9-11.5h-6.5l.5-7.5Z" />,
  globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18" /><path d="M12 3a14 14 0 0 1 0 18 14 14 0 0 1 0-18Z" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5.3l3.4 2" /></>,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  download: <><path d="M12 4v11" /><path d="m7.5 11 4.5 4.5 4.5-4.5" /><path d="M5 20h14" /></>,
  copy: <><rect x="9" y="9" width="11" height="11" rx="2.2" /><path d="M15 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h3" /></>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2.4" /><path d="m4 7 8 6 8-6" /></>,
  phone: <path d="M6.5 3.5h3l1.4 4.2-2 1.4a12.5 12.5 0 0 0 6 6l1.4-2 4.2 1.4v3a1.8 1.8 0 0 1-2 1.8C10.6 18.6 5.4 13.4 4.7 5.5a1.8 1.8 0 0 1 1.8-2Z" />,
  alert: <><path d="M12 4 3.5 19h17L12 4Z" /><path d="M12 10v4.2M12 17h.01" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.6h.01" /></>,
  eye: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="3" /></>,
  eyeOff: <><path d="M3 3l18 18" /><path d="M10.6 10.6a2.5 2.5 0 0 0 3.4 3.4" /><path d="M9.9 5.2A10.4 10.4 0 0 1 12 5c6.5 0 9.5 7 9.5 7a16.5 16.5 0 0 1-3.1 4.1" /><path d="M6.6 6.6C4.1 8.3 2.5 12 2.5 12S5.5 18.5 12 18.5c1.5 0 2.9-.3 4.1-.8" /></>,
  filter: <path d="M4 6h16M7 12h10M10 18h4" />,
  grid: <><rect x="4" y="4" width="6.5" height="6.5" rx="1.6" /><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6" /><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6" /><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6" /></>,
  cpu: <><rect x="7" y="7" width="10" height="10" rx="2" /><path d="M10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4" /></>,
  hardDrive: <><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="M3 13h18" /><path d="M7 16.5h.01M11 16.5h.01" /></>,
  wifiOff: <><path d="m3 3 18 18" /><path d="M8.5 14.5a5 5 0 0 1 7 0" /><path d="M5.5 11a9.5 9.5 0 0 1 5-2.5M13.5 8.6a9.5 9.5 0 0 1 5 2.4" /><path d="M12 19h.01" /></>,
  fileText: <><path d="M6 3h8l4 4v14H6V3Z" /><path d="M14 3v4h4M9 12h6M9 16h6" /></>,
  book: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5v-15Z" /><path d="M4 20.5A2.5 2.5 0 0 1 6.5 18H20v3H6.5A2.5 2.5 0 0 1 4 20.5Z" /></>,
  lifeBuoy: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4" /><path d="m5.6 5.6 3.6 3.6M14.8 14.8l3.6 3.6M18.4 5.6l-3.6 3.6M9.2 14.8l-3.6 3.6" /></>,
  card: <><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="M3 10h18M7 15h4" /></>,
  target: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.2" /></>,
  workflow: <><rect x="3" y="4" width="7" height="6" rx="1.8" /><rect x="14" y="14" width="7" height="6" rx="1.8" /><path d="M6.5 10v4.5A2.5 2.5 0 0 0 9 17h5" /></>,
  hand: <><path d="M8 11V5.5a1.7 1.7 0 0 1 3.4 0V10" /><path d="M11.4 9.5V4.2a1.7 1.7 0 0 1 3.4 0V10" /><path d="M14.8 10V6a1.7 1.7 0 0 1 3.4 0v8.5a7 7 0 0 1-7 7h-.7a6.6 6.6 0 0 1-5.2-2.5L3 15.3a1.8 1.8 0 0 1 2.8-2.3L8 15.5V11" /></>,
  settings: <><circle cx="12" cy="12" r="3.2" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-4V21a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.1 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H2.8v-4H3a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.1 7 7 4.2l.1.1a1.7 1.7 0 0 0 1.9.3A1.7 1.7 0 0 0 10 3V2.8h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.9 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v4H21a1.7 1.7 0 0 0-1.6 1Z" /></>,
  logout: <><path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4" /><path d="M14.5 8 19 12l-4.5 4M19 12H9" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  refresh: <><path d="M20 11a8 8 0 0 0-14.8-4L4 9" /><path d="M4 4v5h5" /><path d="M4 13a8 8 0 0 0 14.8 4L20 15" /><path d="M20 20v-5h-5" /></>,
  edit: <><path d="M4 20h4l11-11-4-4L4 16v4Z" /><path d="m13.5 6.5 4 4" /></>,
  x: <path d="m6 6 12 12M18 6 6 18" />,
  external: <><path d="M14 4h6v6" /><path d="m20 4-9 9" /><path d="M18 13.5V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5.5" /></>,
  trendUp: <><path d="m3 17 6-6 4 4 8-8" /><path d="M15 7h6v6" /></>,
  barChart: <><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>,
  activity: <path d="M3 12h4l2.5-7 5 14 2.5-7h4" />,
  globe2: <><circle cx="12" cy="12" r="9" /><path d="M3.5 9h17M3.5 15h17" /><path d="M12 3a15 15 0 0 1 0 18 15 15 0 0 1 0-18Z" /></>,
  user: <><circle cx="12" cy="8" r="3.6" /><path d="M5 20v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1" /></>,
  building: <><rect x="5" y="3.5" width="14" height="17" rx="1.8" /><path d="M9 8h2M13 8h2M9 12h2M13 12h2M9 16h2M13 16h2" /></>,
  pause: <><rect x="6" y="5" width="4" height="14" rx="1.2" /><rect x="14" y="5" width="4" height="14" rx="1.2" /></>,
  play: <path d="M8 5.5v13l10.5-6.5L8 5.5Z" />,
  star: <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z" />,
};

export function Icon({ name, size = 20, strokeWidth = 1.8, className = '', ...rest }) {
  const content = ICONS[name] || ICONS.sparkle;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
      {...rest}
    >
      {content}
    </svg>
  );
}
